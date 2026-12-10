# W2F: Wave 2 graphics fixes (from the 2026-12-10 playtest)

Read first: `docs/release/impl/README.md` (rules), `docs/release/impl/wave2-playtest.md` (what the user saw, with
causes), `docs/release/impl/P4_performance.md` and the "Built in P4" section of `docs/release/03_optimising.md`.
All decisions below are the user's (2026-12-10). Don't change anything else.

Branch: work in your worktree, based on `crazygames-final-run` (check `git log -1`; if your worktree is on `main`,
`git reset --hard crazygames-final-run`). Link `node_modules` as a junction to the main checkout. Don't commit.
Use `RELEASE` / `src/releaseConfig.ts` (the old `POKI` / `pokiConfig` names are gone).

## 1. Car outlines inside the car's shader (option B)

Today: `src/render/retroCars.ts` adds `THREE.LineSegments(EdgesGeometry, LineBasicMaterial)` for body and cabin.
1 render pixel wide; without MSAA (Low/Medium) it breaks into dashes and blinks as the car moves.

- Remove the `LineSegments`. Draw the same edges (same crease angle, 35°) in the paint material's shader,
  anti-aliased with `fwidth` (like the mountains in `synthWorld.ts`), in the same accent colour.
- **Look: thin and crisp, like High (4x MSAA) shows the current lines today.** Same width on screen on every level
  and every pixel ratio (see 2). No glow, no thicker lines.
- Must work with the merged meshes (3) and with the car rig / body motion (`carRig.ts`), brake flare
  (per-car tail material) and every car kind in `retroCars.ts` and `carModels.ts`. Check the menu / podium uses too.
- Way to get edge data into the shader is your call (e.g. per-vertex edge distance / barycentric-style attribute
  built from the EdgesGeometry creases, or a non-indexed geometry with edge flags). Hidden inner edges must not show.

## 2. Line widths in screen pixels on every level

Today the mountain edges (`synthWorld.ts`, `fwidth(vBary) * uEdgeW`) and the floor grid (`uLineW`) are sized in
render pixels, so Low (pixel ratio 1.0 on a dpr 2.34 phone) draws them 2.3x too thick, Medium 1.5x.
- Make every pixel-sized line keep the **same on-screen (CSS pixel) width on every level**: mountains, floor grid,
  car outlines, and anything else sized with `fwidth` or in pixels (check `wireTileMaterial.ts`, `glassArena.ts`,
  scenery). **Reference = how High looks today** at the same screen. Feed the current render ratio as a uniform and
  update it whenever the pixel ratio changes (Auto's dynamic resolution, level changes, resize).
- When a line would be under 1 render pixel, keep it 1 px wide and fade it instead, so it never flickers.

## 3. Merge each car's meshes

Each car is ~50 meshes (≈450 draws for 9 cars, doubled by the shadow pass: 800-900 draws on Medium phones).
- At car creation, merge all parts that share a material into one mesh (BufferGeometryUtils). Target ~4-6 meshes
  per car: paint (body+cabin), glass, accent strips/stripes, glow, per-car tail lights (brake flare needs its own
  material), wheels.
- Wheels spin and steer (`carRig.ts` pivot > wheel): keep them separate, or instance them, your call, as long as
  wheel motion is unchanged.
- No visual change. Body motion, brake flare, headlight glow, car effects (`carFx.ts`), menu cars, blob shadows,
  car colours per player, Blur mode cars: all unchanged. Dispose merged geometry correctly on rebuild.
- Report draw calls before/after (9 cars, Low/Medium/High).

## 4. Low level

- Replace the "x2.35 brightness without blur" with a **small bloom**: same bloom look at quarter resolution with
  fewer mip levels. Measure its cost; if it's clearly too expensive, report back before choosing something else.
  Low's average brightness and haze should be close to Medium.
- Low pixel ratio: **up to 1.5** (was 1.0). Auto's dynamic resolution still lowers it. Blob shadows and low car
  effects stay.

## 5. Auto

- A window also counts as **slow** when it stutters, not only when the average is low: use the 1% low and/or the
  share of frames over 25 ms (pick thresholds; document them). Stepping up needs both a good average and no stutter.
  Case to cover: Radeon 780M, Auto climbed to High at avg 66 / 1% low 26 → it must stay on Medium.
- Start level: count recent Mali (G610 and newer, Immortalis) and Adreno 7xx as **strong phone GPUs** → start Medium.
- When the GPU name is hidden (Brave reports "Brave" / generic names): don't reuse a learned level; report says
  "GPU: hidden by browser".

## 6. `?perf` report

- Draw calls / triangles show 0 in the report: keep the last rendered frame's counts.
- Show Auto's resolution scale only when Auto is on.
- Shader programs grow 31 → 51 after level switches: free the old programs (or explain why they stay).
- Mark cores / memory as unreliable on Brave ("browser hides this").

## 7. Round-start freeze

A 436 ms freeze at a round start on Medium (Nothing 2a). Find what compiles or uploads the first time (shaders,
textures, the big HUD word?) and do it during loading instead (`renderer.compile`/warm-up). Check all levels.

## Done when

1. `npx tsc --noEmit`, `npm run build`, `npm run build:crazygames` pass.
2. Screenshots, same seeded scene, Low / Medium / High at dpr 1, 2 and 2.34 (mobile 979x360): lines (mountains,
   grid, car outlines) the same thickness on screen across levels; car outlines solid and steady while driving
   (take 2 frames a few ms apart); Low has haze close to Medium. Before/after pairs.
3. Draw calls before/after per level with 9 cars; fps comparison in headless Chrome (relative only).
4. Auto simulation: the 780M case (avg 66, 1% low 26) does not climb to High; a steady 60 still climbs.
5. Report shows real draw counts; no program growth after 3 level switches (or explained).
6. No round-start freeze in a warm-up trace (or the cause and what's left explained).
7. High looks the same as before except the outline (diff screenshot).
8. Update `docs/release/03_optimising.md` (what changed) and tick items 1-5, 8, 10-12 in
   `docs/release/impl/wave2-playtest.md`.

Report: files changed, how each item was checked, numbers, screenshot paths, and what needs testing on real devices.
Stop any servers / Chrome you start. The P4 test harness is in the scratchpad `p4` folder (`cdp.mjs`).
