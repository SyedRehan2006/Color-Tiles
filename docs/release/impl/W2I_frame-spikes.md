# W2I: big frame spikes in our code (Wave 2)

## The problem (Nothing 2a reports, 2026-12-11)

The `?perf` hitch log shows a few single frames where **our code** (the JS time of one frame, not the GPU) takes
30-57 ms at once, during roam and running rounds: 39.7, 39.4, 29.6, 34.2, 57.0, 27.7 ms, and one 214 ms frame (not
listed: the log keeps only the first 60 slow frames). Normal frames take 2-7 ms of our code. The many 25-35 ms frames
with only 3-5 ms of our code are the phone's GPU/compositor stutter, already investigated and locked
(`wave2-playtest.md`); they are not part of this task.

## Suspects

1. **Auto's dynamic resolution** (`quality.ts`, `qualityFrame`): steps the scale by 0.1 at any moment, mid-round too.
   Each step calls `applyRenderSize()` in `main.ts`, which resizes the renderer, the whole post chain and
   `synthWorld`. `postFx.ts` `resize()` resizes every pass twice (`composer.setPixelRatio` then `composer.setSize`).
   Every screen-sized target (bloom mips, FXAA, etc.) is freed and allocated again: expensive on a phone GPU.
   Report 2 shows the scale went 0.70 → 0.60 during the match.
2. Things appearing for the first time (an effect, material or texture not warmed up by `warmUp()`).
3. Round events: tiles vanishing/falling at the result, the outer ring falling, respawns from the sky, HUD/DOM work.
4. Anything else the measurement finds.

## The work

1. **Events in the hitch log.** `perfOverlay.ts`: a cheap way for code to note an event in the current frame
   (e.g. `perf?.note("res 0.70→0.60")`). Each slow frame lists the events of that frame and the frame before. Add notes
   for: resolution change, level change, tile vanish, ring fall, respawn, first time an effect kind shows, round state
   changes. Also: keep the **worst 10 frames** of the match listed even after the first 60 (the 214 ms one was lost).
   No cost when `?perf` is off.
2. **Measure** on the headless harness (`scratchpad\p4\cdp.mjs`, CPU slowdown 4x and 6x, release build): time each
   suspect directly (e.g. time `applyRenderSize()` at a scale step; time round events). Report a table: event → ms.
3. **Fix** what costs the most. For resolution: no reallocation on scale steps. Preferred: allocate the targets for the
   level's top ratio once and draw into a smaller viewport (scissor) at lower scales, sampling only that region
   (Unity's dynamic resolution / `ScalableBufferManager` does this). If that is too risky with the EffectComposer
   passes (bloom mips, FXAA texel size, the outline `viewportUniform`, `setLineScale`), at least resize once instead
   of twice, and explain the choice. The picture at each scale must look the same as today (screenshots before/after
   at 1.0, 0.7 and 0.5 scale on Low, Medium, High).
   For first-time effects: add them to the warm-up. For round events: spread or precompute the work.
4. Verify: physics identical (seeded bots-only run, same hash as before), no visual change, no new garbage per frame,
   the W2F/W2G fixes still hold (no round-start freeze, outline shimmer numbers unchanged).

## Rules

- No change to gameplay, physics, looks or Auto's decisions (same thresholds and timing).
- tsc, `npm run build`, `npm run build:crazygames` pass.
- Write a "Built in W2I" section in `docs/release/03_optimising.md`: what was measured (table), what was fixed, before/
  after numbers, and what the user should look for in the next phone report.
