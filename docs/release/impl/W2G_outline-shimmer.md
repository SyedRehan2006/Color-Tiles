# W2G: even car outlines and glow (Wave 2, last graphics fix)

Playtest 2026-12-10, Nothing 2a, Medium (render 1462x693 at ratio 1.5 on a dpr 2.34 screen): the W2F shader outlines no
longer flicker on and off, but their brightness and glow are uneven. Along one line some stretches are bright and some
dim, and with the car standing still the glow changes slightly from frame to frame. Screenshots:
`C:\Users\syedr\Downloads\Test Pcs\Outline Glow\` (five PNGs, 2026-12-10).

## Likely causes (measure first, then fix what the numbers show)

1. **Bloom downsample skips rows.** `postFx.ts` runs `UnrealBloomPass` at `bloomScale` (Medium 0.5, Low 0.25). Its bright-pass
   renders at the reduced size with one bilinear tap per pixel. At exactly half size that tap averages a 2x2 block, but the
   size is rounded (693 rows -> 347) and at quarter size one tap covers only 2x2 of 4x4 pixels, so a 1-pixel line falls on a
   row that counts fully, partly or not at all. Same for each mip step down. Release `bloomThreshold` is 0, so the
   bright-pass is otherwise linear.
   Fix idea: a downsample that covers every source pixel at any ratio (e.g. 4 bilinear taps at +-0.5 destination texel,
   "dual filter" / 13-tap style), for the bright-pass and, if needed, each mip step.
2. **FXAA re-processes the outline** (Low and Medium, final pass in `postFx.ts`). It softens a 1-pixel line differently
   along its length. Check whether this is visible; if it is, find a way to keep the already anti-aliased outline from
   being processed twice (without losing FXAA on the rest of the car).
3. **Coverage blended in linear light.** `addOutline` in `carParts.ts` mixes `gl_FragColor.rgb` toward the accent by the
   coverage in linear color, so a line split over two pixels (0.5 + 0.5) looks brighter and wider than one centered on a
   pixel. Fix idea: blend in perceptual (sRGB-like) space or correct the coverage, so the perceived line is the same at any
   sub-pixel position. `LINE_GLSL` (`lineScale.ts`) feeds the width and fade; keep the W2F screen-pixel widths.
4. **Also:** the thin glowing sill stripe under the cars dashes on Low and Medium (left over from W2F, a thin box, not an
   outline). Fix it in the same spirit (e.g. a minimum on-screen thickness or a soft edge in its shader).

## Rules

- The look stays: thin, crisp outlines (the user chose option B, "thin and crisp"), same width and same overall glow
  brightness as now on every level. No wider lines as the fix.
- No new draw calls, no new full-screen passes on Low/Medium unless the measured cost on the software renderer is tiny and
  argued. Low must stay cheap.
- High (MSAA 4x, full-res bloom) must not get worse.

## Measuring

Headless harness: `C:\Users\syedr\AppData\Local\Temp\claude\s\907634916104\scratchpad\p4\cdp.mjs` (see its header).
Make a dev-only test: a still car, camera at the Medium phone setup (window 975x462, dpr 2.34375, ratio 1.5, Medium; and
Low), moved in about 16 sub-pixel steps across one render pixel. For each step, read back the image and measure along
the main outline edges: (a) the peak/total outline brightness per short segment along each edge, (b) the bloom glow
around it. Report the variation (max/min or std/mean) along a line and across steps, before and after each fix. Add the
sill stripe to the measurement. Save crops of before/after at 4x zoom for the user.

## Done when

- Variation along a line and across sub-pixel steps is clearly lower (give the numbers) on Low and Medium; High no worse.
- Outline width and overall glow brightness match the current build (numbers).
- Draw calls and shader program count unchanged; frame cost on Low/Medium unchanged within noise.
- tsc, `npm run build`, `npm run build:crazygames` pass. A "Built in W2G" note in `docs/release/03_optimising.md`.
