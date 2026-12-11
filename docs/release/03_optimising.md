# #1 Optimising: smooth on every device

Status: **built (P4, 2026-12-09), needs real-device testing.** See "Built in P4" below.

## Goal

Smooth play on low- to high-end phones, tablets, laptops and PCs. CrazyGames tests:
- 4 GB RAM Chromebooks: the game is switched off on Chromebook if it doesn't run smoothly
- Safari and iOS: the game is switched off on Safari if it runs badly
- 144/165 Hz monitors: physics must behave the same as at 60 Hz
- devicePixelRatio 1 down to an 800×450 iframe on mobile

Phones heat up and slow down after a few minutes of play, so tests must last a full match or longer.

## Findings (code reading 2026-12-08, not yet measured)

| Area | Current | Cost |
| --- | --- | --- |
| Pixel ratio | `min(devicePixelRatio, 2)` (`main.ts`, `menu.ts`) | High on phones: up to 4× the pixels of ratio 1 |
| Anti-aliasing | Canvas `antialias: true` **plus** a 4× MSAA HalfFloat render target in `postFx.ts` | High |
| Bloom | `UnrealBloomPass` (about 10 extra full-screen passes) | High |
| Other post passes | Clean, Output, Speed, Grade: 4 separate full-screen passes | Medium; can be merged into one |
| Shadows | `PCFSoftShadowMap`, 2048 map | Medium |
| Tiles | One `InstancedMesh` | Already good |
| Physics | Fixed 60 Hz (`FIXED_DT`) | Good; verify at 144 Hz |
| Loading | One 4.5 MB JS chunk; menu and game are separate pages (Play reloads everything) | Medium (time to gameplay) |

## Decisions

- **2026-12-08: Graphics setting, with Auto as the default.** Players get a Graphics option: **Auto / Low / Medium / High**. Proposed details (not yet confirmed):
  - **Confirmed 2026-12-08:** manual levels stay fixed, and the choice is saved per device.
  - **Auto** picks a starting level from the device type (CrazyGames `systemInfo.device.type`) and GPU. While playing, it adjusts the resolution up or down to hold the frame rate (dynamic resolution).
  - **Low / Medium / High** are fixed: no automatic changes, so the player gets exactly what they chose.
  - The menu shows what Auto picked, for example "Auto (Medium)".
  - The choice is saved **per device** (localStorage). It does not go through the CrazyGames account sync, because a phone and a PC need different settings.
  - The setting lives in the pause menu and the settings screen. Its exact placement is decided in the UI redesign (#3).

- **2026-12-08: what never drops, and what scales.**
  - **Must hold on every device and level:** the tile and platform colors are always clearly visible. That is the core of the game.
  - **Scales with the device:** every other visual (bloom, shadows, particles, reflections, grade, scenery) is there to make the game beautiful. If the device can render it, the player gets it; only devices that struggle get less.
  - So Auto must also **step up** on strong devices, not just down on weak ones.
  - Low must be tested to confirm the tile colors are just as clear without bloom (fake glow / emissive instead).

- **2026-12-08: frame rate.**
  - Browsers draw at the screen's refresh rate (vsync is always on), so the screen sets the ceiling.
  - CrazyGames has no cap; it only requires the same gameplay at 60/144/165 Hz. Our fixed 60 Hz physics plus interpolation covers that (to be verified).
  - **Defaults:** desktop runs uncapped (follows the monitor); phones and tablets are capped at 60 (heat and battery); never below 30 (Auto lowers quality first).
  - **"Max frame rate" option (30 / 60 / Unlimited): added for testing.** Whether it stays in the final build is decided later.
  - To confirm on the iPhone 17: Safari held at 60 on 120 Hz screens, and Low Power Mode at 30.

## Draft quality levels (to discuss)

| | Low | Medium | High |
| --- | --- | --- | --- |
| Resolution | ratio 1 or a bit lower | up to 1.5 | up to 2 |
| Anti-aliasing | none / cheap (FXAA) | cheap | full MSAA |
| Bloom | off (fake glow on tiles) | half resolution | full |
| Shadows | blob under the car | hard, 1024 | soft, 2048 |
| Particles | reduced | normal | full |
| Post passes | merged into one | merged into one | merged into one |

## Built in P4 (2026-12-09)

(Superseded in part by W2F below: Low's ratio, Low's bloom, outlines, merged cars.)

Code: `src/render/quality.ts` (levels, Auto, frame cap, saved per device under `neo-rider-graphics`), `src/render/postFx.ts`
(one merged final pass), `src/render/blobShadows.ts` (Low), `src/ui/perfOverlay.ts` (`?perf`), `src/ui/graphicsSelects.ts`
(temporary selects in the pause menu), wiring in `main.ts` (`applyQuality`, `applyShadowQuality`, `applyRenderSize`, frame
limiter in `animate`).

| | Low | Medium | High |
| --- | --- | --- | --- |
| Pixel ratio (top, never above devicePixelRatio) | 1.0 | 1.5 | 2.0 |
| Auto's dynamic resolution floor | 0.6 | 0.75 | 1.0 |
| Anti-aliasing | FXAA (in the final pass) | FXAA | 4x MSAA on the scene image |
| Bloom | off, its brightness added back in the final pass (no blur) | half resolution | full |
| Shadows | blob under each car (one draw call), no shadow map | PCF shadow map, 1024 | PCF shadow map, 2048 (the old look) |
| Car effects (`carFx.setQuality`) | low (no skid marks/smoke) | medium | high |

- The canvas is created with `antialias: false` (it can't change later); anti-aliasing is done in the post chain, which now always runs.
- **Merged post pass:** Clean + Output + Speed + Grade are one shader (switches are uniforms, no recompiles). The bloom's
  bright-pass cleans bad pixels itself. High looks the same as before (screenshot diff: mean 0.05 of 255).
- **Low without bloom:** the release bloom (strength 0.15, threshold 0) more than doubles the picture's brightness
  (UnrealBloomPass adds 3 x strength x 3 x the blurred picture). Low adds that brightness back without the blur, so
  the tiles are as bright and clear as on High, just without the soft haze.
- **Auto:** starts from device type + GPU name (`guessLevel`; software/integrated -> Low, strong desktop GPU -> High,
  strong phone GPU -> Medium, other phones -> Low, other desktops -> Medium; 4 GB or less memory -> Low), or from the level it
  learned last time on the same GPU. Then every 1 s window of frames: below 90% of the target (60, or 30 with the 30 cap)
  twice in a row -> resolution -10%; at the floor for 3 windows -> one level down. 97% or more for 5 windows -> resolution
  +10% (waits twice as long after each failed rise); at full resolution for 15 windows -> tries the next level up, and gives
  up on that level for the visit if it has to drop back within 24 s. Level changes only happen outside a round (roam, menu,
  pause, end screen), because switching the shadow map on/off (Low <-> Medium) recompiles shaders.
- **Max frame rate:** 30 / 60 / Unlimited, a frame limiter in `animate` (physics stays fixed 60 Hz). Default: desktop
  Unlimited, phones/tablets 60.
- **Frame-rate independence:** the slow-mo's game clock is now the exact integral of the eased speed, split where the
  slow-mo ends (it was frame time x speed at the end of each frame).
- `?perf` (every build): live readout (fps, frame time avg/worst, 1% low, draw calls, triangles, programs, heap, level,
  render size, dpr, screen, device type, GPU) and a report after each match (plus a Report button) with fps per 10 s
  and a Copy button. Nothing is sent anywhere.

### Measurements (headless Chrome, SwiftShader software rendering, 1280x720, dpr 1; relative numbers only)

| | Low | Medium | High |
| --- | --- | --- | --- |
| Draw calls (release build, 9 cars) | 271 | 772 | 773 |
| Triangles | 32k | 74k | 74k |
| Shader programs | 21 | 30 | 30 |

- About 450 of High/Medium's draw calls are the shadow pass: each car is ~50 separate meshes and all of them cast
  shadows. Merging each car's meshes (by material) would be the next big saving on every level.
- Bundle (release build): 5,193 kB raw, 1,908 kB gzip (before P4: 5,177 / 1,902). Rapier is 4,340 kB of it
  (`rapier3d-compat` inlines its 3.08 MB WASM as base64; 1.65 MB gzip). The plain `@dimforge/rapier3d` package with a
  separate `.wasm` file would gzip to about 1.17 MB (saves ~0.5 MB); not done here. The dev panels are already left out of
  the release build.
- **60/144/165 Hz test** (dev: fake clock, same key presses at the same real times, compared at the same physics tick):
  the player car is bit-identical at 60, 144 and 165 fps after 2, 4, 6, 8 and 10 s, also through a fall with slow-mo.
  With bots, their positions drift apart from the third second: bots draw from `Math.random`, which per-frame visual
  effects (particles, camera shake) also use, so a different frame count gives the bots different (equally random)
  choices. That is not a frame-rate advantage; a separate random generator for the game logic would make it exact
  (worth doing with multiplayer).

## Built in W2F (2026-12-10): graphics fixes after the wave 2 playtest

Spec: `docs/release/impl/W2F_graphics-fixes.md`. Level table now:

| | Low | Medium | High |
| --- | --- | --- | --- |
| Pixel ratio (top) | **1.5** (was 1.0) | 1.5 | 2.0 |
| Bloom | **quarter resolution, 3 blur levels** (was: no bloom, picture x2.35) | half resolution, 5 levels | full, 5 levels |
| Everything else | as in P4 | as in P4 | as in P4 |

- **Car outlines in the paint shader** (`src/render/carParts.ts`: `withEdges`, `addOutline`). The `LineSegments`
  outlines are gone. Each vertex carries its distance to the outlined edges of its triangle (the same edges
  `EdgesGeometry` picked: 35° crease, open edges), and the fragment shader draws a 1 px anti-aliased line in the
  accent colour (`fwidth`-style, so it never breaks into dashes). Silhouette edges get the full width, folds half on
  each side, so all edges look equally thin. Bevel strips are handled (the line sits on the real crease). Edges are part
  of the triangles, so hidden inner edges can't show through. Works on merged cars, the wheel rig, brake flare, menu and
  podium cars.
- **Line widths in screen pixels on every level** (`src/render/lineScale.ts`). One shared uniform = render ratio /
  min(dpr, 2); every pixel-sized line (mountains, floor grid, glass arena grid and bowl rings, C7 shards, car outlines)
  multiplies its width by it, so a line is as wide on screen as on High today. Under 1 render pixel it stays 1 px and
  fades instead. Updated in `applyRenderSize` (level change, Auto's resolution, resize).
- **Cars merged by material** (`retroCars.ts`, `carModels.ts`, `carParts.ts`). Per car: paint (body, cabin, mirrors,
  wing...), parts (glass and trim in one material: roughness/metalness/emissive as vertex data), lights (unlit, vertex
  colours), tail lights (own material, the brake flare changes it), and 4 wheels (one mesh each; spokes are a second
  group that the blur hides). Geometry is built once per car kind and shared; per-car geometry/materials are disposed with
  the car. The older themes' simple cars are merged the same way.
- **Low bloom:** `UnrealBloomPass` with `nMips` 3 at quarter resolution (the blur weights are rescaled so the glow keeps
  the same total brightness). The x2.35 lift is removed. Low's picture now averages within ~0.5 of 255 of Medium
  (before: ~14 darker, no haze).
- **Auto counts stutter** (`quality.ts`). A frame over 1.5x the target frame time (25 ms at 60 fps, 50 ms with the 30
  cap) is a "long" frame. A 1 s window is **slow** if the average is under 90% of the target or it has 2+ long frames;
  **good** only if the average is 97%+ and it has no long frame. Rising needs 5 (resolution) / 15 (level) good windows in
  a row, so a GPU that stutters every few seconds never climbs. Simulated: steady 60 fps climbs Low -> Medium (16 s) ->
  High (33 s); the 780M pattern (avg 67, 1 frame in 100 at 38 ms) stays on Medium for 400 s (before: High after 16 s).
- **Auto start:** strong phone GPUs (Mali-G610 and newer, Immortalis, Adreno 7xx+, Xclipse, Apple) start at Medium.
  If the browser hides the GPU name (Brave), a learned level is not reused and the report says "GPU: hidden by browser".
- **`?perf` report:** draw calls/triangles are the last drawn frame's (were 0); Auto's resolution scale only shows when
  Auto is on; Device line says cores/memory are unreliable on Brave.
- **Program growth fixed:** three.js keeps every compiled version of a material. Switching shadows on/off (Low <->
  Medium) built a second set (31 -> 51). The old versions are now disposed on that switch: programs stay at 31-32 after
  6 switches.
- **Round-start freeze fixed:** objects hidden at load (the wheel blur discs, their texture) were compiled and uploaded
  the first time they showed, which is the first round start (Nothing 2a: 436 ms; SwiftShader: a 5-7 s frame).
  `warmUp()` in `main.ts` compiles every hidden part inside visible objects and uploads their textures during loading and
  after each level change. In the trace (all three levels) the round start, result and roam frames are now within
  1.6-3x of a normal frame (SwiftShader; HUD text and tile colour updates), no multi-second frame.

### W2F measurements (headless Chrome, SwiftShader, 979x360 css px like the Nothing 2a, 9 cars; relative only)

| | Low | Medium | High |
| --- | --- | --- | --- |
| Draw calls before -> after | 126 -> 59 | 623 -> 213 | 631 -> 214 |
| Triangles before -> after | 20.4k -> 20.4k | 62.1k -> 62.1k | 62.8k -> 62.1k |
| Shader programs after | 28 | 32 | 32 |

Time per frame (ms, SwiftShader on the CPU, so only the before/after ratio means anything; lower is better):

| | Low | Medium | High |
| --- | --- | --- | --- |
| dpr 1, before -> after | 84 -> 79 | 103 -> 87 | 198 -> 157 |
| dpr 2, before -> after | 83 -> 137 | 200 -> 166 | 603 -> 519 |

- At dpr 1 every level is faster (fewer draw calls), Low included even with its new bloom. Low at dpr 2 is slower
  because it now renders at ratio 1.5 (2.25x the pixels) as decided; Auto lowers the resolution if a phone can't hold it.
  The quarter-resolution 3-level bloom itself is small next to that (at the same ratio Low is still 6% faster than before).
- Screenshots (979x360 at dpr 1, 2, 2.34): High looks the same apart from the outlines; Low now has Medium's haze and
  brightness (full-frame average within 0.5 of 255 of Medium; before: about 14 darker).
- Program count: 31-32 on every level, unchanged after 6 level switches (before: 31 -> 51 after the first Low <-> Medium switch).

## Built in W2G (2026-12-11): even car outlines and glow

Spec: `docs/release/impl/W2G_outline-shimmer.md`. Problem (Nothing 2a, Medium): the thin car outlines were bright in some
stretches and dim in others, and the glow shimmered a little even with the car standing still. Measured first, then
fixed what the numbers showed, one cause at a time:

- **Bloom skipped pixels (the main cause of the uneven, shimmering glow).** `UnrealBloomPass` draws its bright image at
  half the size it is given, and Medium/Low give it half/a quarter of the screen, so one bright texel stands for 4x4
  (Medium) or 8x8 (Low) scene pixels, but it was read with one bilinear tap (the middle 2x2 only). A 1-pixel outline
  counted fully, partly or not at all depending on where it fell. Now the bright pass averages a grid of bilinear taps
  that covers the whole block (`fixBloomInput` in `postFx.ts`): 1 tap on High (unchanged), 2x2 on Medium, 4x4 on Low.
  The smaller blur levels were fine (they read an already blurred image).
- **FXAA re-smoothed the outline** (Low/Medium). It blurred the already anti-aliased line differently along its length
  (it took ~15% of the line's light and made it wider). The paint shader now marks outline pixels in the scene image's
  alpha (`addOutline` in `carParts.ts`), the bloom keeps that alpha when it adds its glow, and the final pass fades FXAA
  out on and next to marked pixels. No extra taps: the alpha comes with the 5 taps FXAA reads anyway. Checked: nothing
  else in the scene writes alpha below 1 (only the car outline pixels are marked).
- **Silhouette lines changed brightness with the sub-pixel position.** On a silhouette only the car's own pixels exist,
  so the old line's total light swung between about 0.5x and 1.5x as the edge slid across a pixel. Now the line is the
  band one pixel wide inside the edge, and the part a missing pixel would have drawn goes to the first pixel inside: the
  same light at any position. Only without MSAA: on High (MSAA draws the pixels past the edge) the line is as before
  (`outlineMsaaUniform`, set per level, a uniform so no shader changes).
- **Blending in linear light (spec cause 3): not a cause here.** Tested by halving the outline colour (so nothing clips):
  the variation along lines stayed the same (0.048 vs 0.052), so the blending was left as it is.
- **Sill stripe and underglow dashes.** These thin glowing boxes are drawn like the outlines now
  (`keepThinPartsVisible` in `retroCars.ts`): each box is widened by a pixel on each side across its length, and each
  pixel shows only the part of the real box it covers, so the line is unbroken and its light stays the same at any
  distance. They are also marked so FXAA leaves them alone. The render size for this comes in a shared uniform
  (`viewportUniform` in `lineScale.ts`, set in `applyRenderSize`).

### W2G measurements (headless Chrome, SwiftShader, 975x462 css px at dpr 2.34375 like the Nothing 2a; render 1462x693 on Low/Medium)

Dev-only test (`__app.camera/racers/postFx` hooks): the player's car standing still, 4 camera views (rear, side, front,
and a far side view where the sill stripe is under a pixel thick), each moved in 16 sub-pixel steps across one render
pixel. Each frame is drawn with and without the outlines, the lights and the bloom, so the outline, its glow and the
stripe are measured on their own, along 15-24 outline edges per level. Numbers are the coefficient of variation
(std/mean, lower = more even): **along** a line (per 6-pixel segment; per pixel column for the stripe) and **across** the
16 steps (the same segment as the car moves by a fraction of a pixel: the shimmer).

| | Low before -> after | Medium before -> after | High before -> after |
| --- | --- | --- | --- |
| Outline light, along | 0.086 -> 0.063 | 0.089 -> 0.063 | 0.047 -> 0.046 |
| Outline light, across steps | 0.075 -> 0.061 | 0.080 -> 0.061 | 0.040 -> 0.039 |
| - silhouettes, along | 0.099 -> 0.080 | 0.113 -> 0.080 | 0.071 -> 0.071 |
| - folds, along | 0.080 -> 0.049 | 0.080 -> 0.049 | 0.035 -> 0.035 |
| Outline peak, along | 0.075 -> 0.065 | 0.077 -> 0.065 | 0.052 -> 0.052 |
| Glow, along | 0.159 -> 0.072 | 0.164 -> 0.099 | 0.094 -> 0.094 |
| Glow, across steps | 0.115 -> 0.029 | 0.087 -> 0.036 | 0.016 -> 0.016 |
| Glow, whole line across steps | 0.092 -> 0.017 | 0.050 -> 0.017 | 0.007 -> 0.007 |
| Sill stripe, along (per column) | 0.209 -> 0.071 | 0.209 -> 0.071 | 0.066 -> 0.043 |
| Sill stripe far away, along (max/min) | 0.303 -> 0.128 (6.3 -> 1.9) | 0.303 -> 0.128 (6.3 -> 1.9) | 0.075 -> 0.062 |

Look kept:
- Outline width and brightness: the line's total brightness on screen (sum of screen values across it) is unchanged
  (Medium 0.675 -> 0.679, Low 0.682 -> 0.680). Without FXAA's extra blur it is a bit crisper: width (spread) 0.57 ->
  0.37 render px, peak 0.39 -> 0.48. High's own line is 0.37 High px wide, so Low/Medium are now closer to High.
- Glow brightness: the bloom's share of the picture around the car is unchanged within 2% (Medium 0.152 -> 0.149,
  Low 0.205 -> 0.202, High 0.156 -> 0.155, linear light).
- Draw calls and shader programs unchanged (Low 51 / 28, Medium 160 / 32, High 161 / 32 in this scene).

Frame cost (ms per frame, SwiftShader on the CPU, so only before/after means anything; median of 30 frames at the chase
view, the old and new build run in turn): Medium 206 -> 207, High 668 -> 654, Low 170 -> 183 in the first set but
182 -> 182 in a second set (two more runs each, in which the bloom and FXAA were also switched off in turn: the bloom
costs Low 0-6 ms in both builds). All within the run-to-run noise (about +-7%).

Left as it is (needs the phone to judge): silhouettes still vary more than folds on Low/Medium (0.080 vs 0.049 along a
line; High 0.071), partly because the car's edge itself is not anti-aliased without MSAA, and FXAA is now kept off the
outline pixels. Seen in the far-view crops but not part of this fix: small speckles on the car's lower side panel
(look like shadow-map acne; they are not the outline or the stripe).

## Code audit: the four techniques across the whole game (2026-12-11)

Checked system by system: proximity-based activation, event-driven work, conditional execution, lazy evaluation.
Context: on the Nothing 2a our own code takes 2-7 ms of a 16.7 ms frame; most of the cost is the GPU (pixels).

| System | Prox. | Event | Cond. | Lazy | How |
|---|---|---|---|---|---|
| Rounds (`round.ts`) | - | yes | yes | yes | A timer per tick; all work at phase changes, told to others by callbacks (`onRoundStart`, `onTilesVanish`, `onTilesReturn`, `onRoamStart`). Target count, round time, shrink decided when the round starts. |
| Floor (`tileGrid.ts`) | - | yes | yes | - | No colliders while driving: "is there floor here" is an array lookup, not a raycast. |
| Falling off (`tumbleFloor.ts`) | yes | - | yes | yes | Tile colliders exist only around a car that is tumbling off an edge; none otherwise. Since 2026-12-11 it does nothing at all on ticks with no tumbling car. |
| Driving (`carController.ts`) | - | - | yes | - | Every tick (must). Fallen cars' bodies are switched off. |
| Bumps (`bump.ts`) | yes | - | yes | - | 36 pairs; a distance reject first, the box test (SAT) only for cars that nearly touch. |
| Falls / lives (`main.ts`) | - | yes | yes | - | Height check per car per tick; life loss, match end, HUD only when it happens. |
| Bots (`bot.ts`) | - | yes | yes | yes | Pick a tile once at round start (+ one possible change of mind); steer toward it the rest of the time. |
| Camera | - | partly | yes | - | Follows every frame (must); the fall shake triggers once. |
| Engine sounds (`carAudio.ts`) | yes | - | - | - | Your car + the 4 nearest others only; farther cars make no engine sound. Since 2026-12-11: updates at most 60/s, no new objects per frame. |
| Music, sound effects | yes | yes | yes | yes | Music timer only while playing; intensity changes with "cars left"; effects only on events, quieter/panned by distance; all audio suspended while the tab is hidden. |
| HUD (`hud.ts`) | - | yes | yes | - | Writes to the page only when a value changes (timer once a second). |
| Input | - | yes | - | - | Browser key/touch events, no polling of every key. |
| SDK (`platform/`) | - | yes | yes | yes | Loaded only on CrazyGames; nothing per frame. |
| Effects (`carFx`, `tireFx`, `edgeFx`) | yes | yes | yes | - | Only near the camera (45 m / 30 m); per graphics level. LOD rule for cosmetics: `10_monetization.md`. |
| Release build | - | - | yes | - | Dev panels, debug text, Blur mode and combat are not in the release file (checked). |

Deliberate exceptions: the tile display re-checks its 100 tiles every frame (self-healing, cheap); car size / knock
settings are read every tick but return at once when unchanged; driving cars never sleep in physics (a sleeping car
would not fall when its tile vanishes); hidden effect shaders are compiled during loading on purpose (`warmUp`).

Fixed 2026-12-11 (no new objects every physics tick, so less work for the browser's memory clean-up): the bots' view of the match and
each bot's own car and driving input are reused objects (`main.ts`, `bot.ts`); the tumble floor reuses its set; the
car lean check uses shared arrays (`racer.ts`); engine sound entries are reused (`carAudio.ts`).

## Loading (measured 2026-12-11)

Stages are marked in `main.ts` (`boot:*` performance marks) and listed in the `?perf` report ("Loading" line), so real
devices report them too. Release build served locally, headless Chrome (SwiftShader), ms since the page opened:

| Stage | No throttle | 4G (9 Mbps, 60 ms) + CPU 4x | Slow 4G (1.6 Mbps, 150 ms) + CPU 4x | Revisit (cached), no throttle |
|---|---|---|---|---|
| Page (HTML) | 28 | 158 | 339 | 10 |
| Game file downloaded (1.85 MB gzip) | 209 | 1982 | 9931 | from cache |
| Game file running | 240 | 2055 | 10016 | (+6 after page) |
| Physics (Rapier WASM) ready | 324 | 2398 | 10397 | +118 |
| CrazyGames SDK ready | 1595 | 2658 | 10910 | +330 |
| World built (+ hidden shaders compiled) | 1875 | 3317 | 11711 | +497 |
| First picture on screen | 2580 | 4067 | 12529 | +664 |

What the game file is: 5.2 MB unpacked, of which **4.1 MB is the Rapier physics engine as base64 text** (a 3.08 MB
WASM inside the JS). Three.js + the game itself are only 1.1 MB (289 KB gzip). Gzip: the inline physics is 1.60 MB,
the same WASM as its own file 1.18 MB (brotli 0.85 MB).

The order before W2H: HTML -> game file (everything in one) -> it starts the SDK download and the physics start-up ->
**waits for both** (SDK up to 3 s) -> builds the scene, cars, platform -> compiles the hidden effects' shaders ->
first frame (compiles the visible shaders) -> loading text off, SDK `loadingStop`.

**The order today (since W2H, see "Built in W2H" below):** HTML -> game file, physics .wasm and (only on CrazyGames and
localhost) the SDK script all download at once -> the game file starts the SDK and the physics -> **waits for the
physics only** -> builds the scene, cars, platform -> compiles the shaders (in parallel where the browser can) while
the SDK finishes (up to 3 s from the start, as before) -> first frame -> loading text off, SDK `loadingStop`. On
other sites (GitHub Pages) the SDK is not loaded at all and nothing waits for it.

The four improvements below were built in W2H:
1. **Physics as its own .wasm file** (`@dimforge/rapier3d` instead of `-compat`, or load the compat WASM from a file):
   about 0.4 MB less to download (gzip), compiled while it downloads, cached separately from game updates.
2. **Start the SDK and physics downloads with the page** (`<link rel="preload">` / the SDK script tag in the HTML of the
   CrazyGames build), instead of after the game file has run.
3. **Don't wait for the SDK before building the world:** build after physics is ready, wait for the SDK only before the
   first frame. Saves up to the SDK's load time (0.3-1.3 s measured).
4. **Compile the scene's shaders in parallel** (`renderer.compileAsync`, the browser's parallel shader compile) so the
   first picture comes sooner.

## Built in W2H (2026-12-12): faster loading

Spec: `docs/release/impl/W2H_faster-loading.md`. Same Rapier version (0.21.0), same physics, same looks, same loading
order on screen (LOADING text, then the menu).

1. **Physics as its own .wasm file** (`rapierWasmFile` in `vite.config.ts`, no new packages). The `-compat` package
   ships its WASM twice: as base64 inside `rapier.mjs` (what `init()` used) and as `rapier_wasm3d_bg.wasm`. A small
   Vite plugin swaps the base64 for a URL to that file (`?url` import: hashed name, relative in the CrazyGames build);
   Rapier's own loader then fetches it with `WebAssembly.instantiateStreaming` (compiled while it downloads). The
   plugin checks on every build and dev start that the file is byte-identical to the inlined copy and stops the build
   if Rapier's code changes shape. Chosen over `@dimforge/rapier3d` (non-compat): that one needs two new Vite plugins
   (WASM + top-level await) and has a different start-up API, and its WASM build is a separate artifact, so "same
   physics" could not be shown by a byte compare. Rapier is no longer pre-bundled on the dev server (`optimizeDeps.
   exclude`), so dev loads the same file the same way.
2. **Downloads start with the page** (`earlyDownloads` in `vite.config.ts`, builds only): `index.html` preloads the
   .wasm (`<link rel="preload" as="fetch" crossorigin>`, the same request Rapier makes, so it downloads once). The SDK
   script is preloaded by a tiny inline script that runs the same decision the game uses (below), so it is only
   fetched where the game will load it.
   **Where the SDK is loaded** (one function, `wantsCrazyGamesSdk` in `src/platform/sdkConfig.ts`, used by
   `initPlatform()` and copied as text into the inline script): release build only on `crazygames.com` and its
   subdomains (the game runs from `<game>.game-files.crazygames.com`; CrazyGames' own sitelock check is
   `hostname === "crazygames.com" || hostname.endsWith(".crazygames.com")`, docs.crazygames.com/resources/html5/sitelock),
   CrazyGames' other domains to be safe (`crazygames.<tld>`, `crazygames.com.br`-style, `1001juegos.com`), and
   `localhost` / `127.0.0.1` / `?useLocalSdk=true` (the SDK's local mode, docs.crazygames.com/sdk/intro). `?sdk=crazygames`
   forces it in any build (dev testing). Everywhere else (GitHub Pages) the SDK is not loaded and the game is on "none"
   at once: before, the SDK loaded there, only said "disabled" after 7 s, and every load waited the full 3 s for it
   (seen on the Nothing 2a: "SDK" 3.0 s after physics on both loads).
3. **The world doesn't wait for the SDK** (`main.ts`): only physics is awaited before the build; the first frame (and
   the menu) waits for the SDK with the same 3 s limit counted from the start, so `loadingStart` is as early as before,
   `loadingStop` still comes with the first picture and no SDK call happens before it is ready. `initTestFullscreen()`
   moved after that wait (it needs to know the backend).
4. **Shaders in parallel** (`compileForFirstFrame` in `main.ts`, start-up only): where the browser has
   `KHR_parallel_shader_compile` (e.g. Chrome/Edge on a real GPU), `renderer.compileAsync` starts every
   shader the first picture needs plus warmUp's hidden parts (the wheel blur discs etc.) at once, while the SDK
   finishes; the first frame finds them ready. One object per kind of shader (same materials, same kind of object),
   because each compile call also gathers the scene's lights. Without the extension (Firefox, software rendering) it
   is warmUp as before (compileAsync could not check without blocking, and three.js warns). Level changes still use
   the old synchronous `warmUp()`. Checked: every hidden part has its shader before the first frame on both paths, so
   the W2F round-start hitch stays fixed.

### W2H measurements

Release build (`build:crazygames`) served by a local gzip server (gzip for js/wasm/html like GitHub Pages and CDNs, ETag
+ no-cache like `vite preview`, whose built-in compression skips .wasm), headless Chrome, the loading script
(`load.mjs`), **medians of 3** (base: 6), ms since the page opened. "First picture" = `boot:frame`. Each fix was built
and measured on top of the previous ones. CrazyGames-like = served on localhost, so the SDK loads (local mode).

Downloads (gzip -9 / brotli; the server above used gzip -6):

| File | Before | After |
|---|---|---|
| Game file (`main-*.js`) | 5105 KB raw, **1847 KB gzip**, 1367 KB br | 1092 KB raw, **281 KB gzip**, 229 KB br |
| Physics (`rapier_wasm3d_bg-*.wasm`) | (inside the game file) | 3010 KB raw, **1148 KB gzip**, 832 KB br |
| Total first download | **1848 KB gzip** / 1367 KB br | **1431 KB gzip** / 1062 KB br |

First picture per fix (SwiftShader, CrazyGames-like):

| Build | No throttle (cold) | Revisit (cached), after script | 4G 9 Mbps/60 ms + CPU 4x | Slow 4G 1.6 Mbps/150 ms + CPU 4x |
|---|---|---|---|---|
| Before | 1539 | 715 | 4805 | 12713 |
| 1. wasm file | 1300 | 1173 | 3172 | 9725 |
| 2. + preloads | 1498 | 591 | 3204 | 9416 |
| 3. + no SDK wait for the world | 1686 | 482 | 3276 | 9356 |
| 4. + parallel shaders (= 3 here: no extension in SwiftShader) | 1788 | 621 | 3179 | 9522 |
| Final (+ hostname rule) | 1670 | 458 | 3269 | 9715 |

Stages, final vs before (SwiftShader, CrazyGames-like, medians):

| Stage | No throttle before -> after | 4G + CPU 4x before -> after | Slow 4G + CPU 4x before -> after |
|---|---|---|---|
| Game file running | 206 -> 75 | 1987 -> 763 | 9885 -> 3398 |
| Physics ready | 281 -> 118 | 2323 -> 1570 | 10312 -> 7795 |
| SDK ready | 501 -> 663 | 2579 -> 1149 | 10756 -> 3739 |
| World built + shaders compiled | 708 -> 641 | 3545 -> 2404 | 11494 -> 8513 |
| First picture | 1539 -> 1670 | 4805 -> 3269 | 12713 -> 9715 |

GitHub Pages-like (same builds served on 127.0.0.2, which is not a CrazyGames/localhost address: before, the SDK loaded
and timed out after 3 s; after, it is not requested at all):

| | No throttle | Revisit, after script | 4G + CPU 4x | Slow 4G + CPU 4x |
|---|---|---|---|---|
| Before | 4190 | 3329 | 7448 | 15141 |
| After | 1477 | 481 | 3122 | 9301 |

Real GPU (headless Chrome on the dev laptop's RTX 4060 via D3D11, which has `KHR_parallel_shader_compile`; this is
where fix 4 runs), CrazyGames-like:

| Build | No throttle | Revisit, after script | 4G + CPU 4x | Slow 4G + CPU 4x |
|---|---|---|---|---|
| Before | 1967 | 588 | 4861 | 12983 |
| Fixes 1-3 | 1891 | 341 | 3664 | 9965 |
| Fixes 1-4 | 1435 | 303 | 3657 | 9671 |
| Final | 1558 | 316 | 3488 | 9803 |

What this shows:
- Throttled cases (what phones see): first picture 1.5 s (4G) to 3 s (slow 4G) sooner, from the smaller download and the
  parallel downloads. GitHub Pages: 2.7-5.8 s sooner (the 3 s SDK wait is gone).
- Fix 3 changes nothing measurable locally: with the preload the SDK is ready before the physics anyway, and in local
  mode `SDK.init()` is quick. It is for the real CrazyGames site, where the SDK talks to CrazyGames' servers before it
  is ready; there it no longer holds the world build back.
- No throttle on SwiftShader (fast desktop, software rendering) is the one case that is not faster: 1.54 -> ~1.67 s
  (7-run check: 1535 vs 1745 before the hostname rule). The SDK's own start-up work now runs on the main thread at the
  same time as the world build instead of before it (measured with extra marks: the build took 0.45-0.6 s instead of
  0.2 s while the SDK started). On the real GPU the same case is faster (1.97 -> 1.44-1.56 s), and on Pages-like 4.2 ->
  1.5 s.
- Fix 4 on the real GPU: shaders compile in ~0.27 s in the background; first picture 1.89 -> 1.44 s (no throttle).
- Physics identical: seeded, stepped dev run (fake clock, seeded `Math.random`, reseeded at Play, bots only, 1410 ticks
  after Play), all 8 cars' position/yaw/lives and the round state: 3 runs before and 3 after, all the same hash
  (`778f011233`). Also with keyboard driving, fix 1 alone gives exactly the same 8 cars as before. (With keys the run
  also starts the audio, which draws from `Math.random` at moments that depend on real time, so those runs are not
  repeatable even before W2H; and fixes 3-4 move one async step in the start-up, which shifts which random numbers
  the bots get, not the physics.)

## Built in W2I (2026-12-12): big frame spikes in our code

Spec: `docs/release/impl/W2I_frame-spikes.md`. No change to gameplay, physics, looks or Auto's decisions.

1. **Events in the `?perf` hitch log** (`perfOverlay.ts`). Any code can call `perfNote("text")`. It does nothing
   without `?perf` (the notes in `main.ts` that build a string are also behind `if (PERF)`). Each slow frame in the
   log now ends with `| events: before ...; this ...`: what happened in the frame before and in the slow frame itself.
   The same note twice in one frame shows as `x2`. Notes added:
   - resolution step: `res scale 0.70->0.60 (ratio ...)`
   - `level -> Medium`
   - `tiles vanish (n)`, `ring falls (n tiles)`, `tiles return (n)`
   - `respawn`, `life lost`, `car tumbles off`, `car out`
   - `end screen`, `window resize`
   - round state changes: `round 3 running` / `result` / `roam`
   - first-time things, detected generally: three.js's own counters are checked each frame, giving
     `1 new shader(s)`, `4 new texture(s)` or `1 new geometry(s)`. This covers every first-time effect without a list
     to keep up to date.

   The log also keeps the **10 slowest frames of the match**, printed as "Slowest 10 frames of the match" when there
   were more slow frames than the 60 listed. The live overlay and the report show the picture's real size and ratio.
2. **Resolution steps no longer resize anything** (`postFx.ts`, `main.ts` `applyRenderSize`, `quality.ts`
   `getTopRatio`). Measured first (below): in a resolution step, our code's time was mostly the **canvas resize**
   (`renderer.setPixelRatio` -> `setSize`, ~20 ms at CPU 4x). Setting the canvas's width/height makes the browser
   wait for the GPU process. The post chain's own resize (both passes twice) was only ~0.4 ms of JS; its GPU-side
   reallocation was not visible from JS. So "resize once instead of twice" would not have removed the spike. The
   preferred fix was built instead, which works like Unity's dynamic resolution (`ScalableBufferManager`):
   - The canvas and every post image (2 scene images, the bloom's bright image and 5x2 blur images) are made once
     for the **level's top ratio**. They are only made again when the window size, the level, or the bloom size
     changes.
   - At a lower ratio, every pass draws into the bottom-left part of its image, with the same size and rounding the
     image had before (viewport + scissor, so clears also stay inside). Every shader reads only that part. A small
     shared GLSL function maps "uv in the part" to "uv in the image" and clamps to the part's edge pixel centers,
     which gives exactly the old clamp-to-edge. This covers FXAA, chromatic aberration, the speed smear, the bloom's
     bright pass, the separable blurs, the composite and the blend. The texel sizes stay those of the part.
   - The final pass draws the picture into the canvas's top-left part. It also draws one extra column and row that
     repeat the edge pixels, so the browser's smooth scaling past the edge reads the same as before. The canvas is
     scaled by CSS so that exactly that part fills the window. A window-sized box (`overflow: hidden`) cuts off the
     rest.
   - Car outlines / `setLineScale` get the picture's size and ratio as before. Stars use the picture ratio as
     before. three.js sizes `PointsMaterial` points (the dust, the Blur-mode sparks) by the renderer's ratio, which
     is now the top ratio, so their size is scaled back (`synthWorld.setPixelRatio`, `CombatFx.setPixelRatio`).
   - The composer's pixel ratio is set directly once before one `setSize`, instead of
     `composer.setPixelRatio` + `setSize` (two resizes), on the remaining resizes (window or level changes).
3. **Round start: no forced layout in the HUD** (`hud.ts`). `showRound`, `notify` and `flashMessage` restarted their
   pop-in animations with `void el.offsetWidth`. That forces the browser to lay out the whole page in the middle of
   the frame: 5-12 ms at CPU 4x, the largest part of the round-start spike. Now each animation has two names with the
   same keyframes, and a restart switches between them (`restartAnimation`). Changing the animation name restarts
   it without a layout read. It looks the same.
4. **Not changed:**
   - **Level changes** (30-620 ms, below) recompile shaders. They happen only on Auto's level steps (only in the
     roam or the menu) and in the pause menu, which is the existing W2F/W2H rule. Making them cheaper would mean
     keeping every level's shaders compiled, which is a bigger change. The new hitch log will show if they ever land
     mid-round.
   - **The first wheel-blur disc** (`1 new geometry(s)`, 8-20 ms at 4-6x) is a geometry upload on first draw.
     Its shader is already warmed. It is within the frame-to-frame noise and shows once per page load, so it is
     left alone.
   - **Car tumbles off / life lost** frames: their extra time is Rapier's step (the car's contacts and the fall), which
     is physics and is not to be touched.

### W2I measurements

Headless Chrome on the dev laptop's real GPU (RTX 4060 via D3D11; software rendering hides the canvas-resize wait),
dev server with the fake clock and dev hooks (`__app.setAutoScale` forces Auto's scale; a match is seeded and stepped),
975x462 css px at dpr 2.34 like the Nothing 2a, CPU slowed 4x and 6x. **Our code's time (JS ms) of the frame**.
Plain = median of all frames without an event. Laptop GPU timings vary run to run by about +-30%. Treat single frames
as rough numbers.

Resolution steps (17 forced steps between 0.5 and 1.0, mid-roam and mid-round), JS ms, plain median -> step median / max:

| Level, CPU | Before | After |
|---|---|---|
| Low 4x | 7.1 -> 14.0 / 24.1 | 6.9 -> **8.5 / 15.7** |
| Low 6x | 12.6 -> 20.1 / 39.5 | 13.1 -> **15.1 / 20.7** |
| Medium 4x | 8.5 -> 14.3 / 26.2 | 9.6 -> **11.0 / 19.4** |
| Medium 4x, interleaved re-run x2 | 9.8 / 10.5 -> 16.2 / 17.6 | 8.3 / 7.7 -> **10.5 / 9.4** |
| Medium 6x | 18.2 -> 24.7 / 54.7 | 16.5 -> **18.5 / 25.4** |
| High 4x | 11.5 -> 18.1 / 35.9 | 11.0 -> **12.5 / 32.4** |
| High 6x | 19.3 -> 28.4 / 77.0 | 17.1 -> **19.7 / 52.2** |
| Medium 4x, software rendering | 11.9 -> 41.3 / 66.4 | 10.2 -> **20.0 / 24.2** |

A step now costs about 1-3 ms over a plain frame, against 6-9 ms before (step medians). The worst steps are a third to
a half lower. With software rendering, where the canvas resize is very slow, the step is half.

A seeded bots-only match (4940 frames, Medium, rounds with a ring fall), JS ms of the event frames:

| Event | Before 4x | After 4x | Before 6x | After 6x |
|---|---|---|---|---|
| Plain frame (median) | 6.7 | 6.0 | 13.7 | 11.1 |
| Round start (`round N running`), rounds 1-4 | 22.3, 21.3, 15.0, 11.5 | **11.6, 9.8, 10.0, 9.2** | 39.5, 29.8, 31.7, 30.1 | **13.6, 33.0, 18.6, 16.6** |
| Tiles vanish + round result | 8.7-16.3 | 5.9-13.2 | 13.7-29.8 | 11.7-15.7 |
| Roam start (ring falls + tiles return + respawn) | 7.4-50.3 | 6.8-12.4 | 13.0-88.5 | 14.1-20.6 |
| Car tumbles off (median / max) | 10.1 / 21.2 | 8.2 / 21.8 | 17.6 / 50.5 | 14.8 / 54.9 |
| Life lost (median) | 8.7 | 8.9 | 18.5 | 19.0 |
| End screen | 15.3 | 12.5 | 19.9 | 18.1 |
| First wheel-blur disc (`1 new geometry`) | 12.5 | 8.4 | 19.7 | 17.5 |

The 50 / 88 ms roam-start frames in the before run were not repeatable: a profiled re-run of the same frame took
19 ms. They are noise from the laptop, not that event.

Level changes (pause menu, Medium start, JS ms, 4x / 6x), unchanged by design:

| Change | Before | After |
|---|---|---|
| -> Low (first time) | 552 / 625 | 451 / 522 |
| -> Medium (first time back) | 122 / 217 | 108 / 153 |
| -> High | 28 / 108 | 24 / 50 |
| -> Medium | 36 / 75 | 39 / 46 |
| -> Low | 125 / 194 | 97 / 134 |

Checks:
- **Physics identical:** the seeded, stepped bots-only run (as W2H, 1410 ticks after Play) gives `778f011233` before
  and after, 2 runs each.
- **Looks the same:** the picture's pixels were read straight from the canvas (`readPixels`, real GPU), before vs
  after, at scale 1.0, 0.7 and 0.5 on Low, Medium and High.
  - Scale 1.0: identical (max difference 1 of 255).
  - Scales 0.7 / 0.5: mean difference 1-2.5 of 255, max 8, and it was all film grain. The grain is a random hash
    of the pixel's position, and the position comes out of a slightly different float sum. With grain off in both,
    every case is identical to within 1 of 255, apart from a few single pixels (max 18 on one).
  - Full page screenshots (what the browser shows, grain off), fractional scales: mean 0.2-0.3 of 255, max ~40 on
    0.001% of pixels. The browser's upscale samples at very slightly different points, because the canvas's css
    size is no longer a whole number of pixels. Scale 0.5 on High (an exact 2x): identical.
  - The first comparison found the dust specks 1.4x too big at lowered scales (three.js sizes `PointsMaterial` by the
    renderer's ratio). Fixed (item 2) and re-checked.
- **W2F/W2G still hold:** the picture is unchanged, so the car outlines are unchanged too (they are drawn before the
  post chain with the same `setLineScale` values). The round start is faster than before (above), and `warmUp` and
  `compileForFirstFrame` are not changed.
- **No new per-frame garbage:** the new code runs only on events (resolution/level/window changes, notes). Notes are
  stored in two arrays that swap each frame. The renderer-counter check reads numbers only, and only with `?perf`.
- `tsc`, `npm run build`, `npm run build:crazygames` pass.

**What to look for in the next phone report (`?perf`, Nothing 2a):**
- In the hitch log, each slow frame now names its events. A frame marked `res scale ...` should now cost about the
  same as its neighbours in "our code". Before, a step added the canvas resize: on the phone probably 10-30 ms.
- Frames with `round N running` should no longer stand out (the HUD layout is gone).
- If a big frame shows `level -> ...`, a level step happened. That is a shader recompile and is expected only in the
  roam. If it shows mid-round, tell me.
- If a big frame shows `N new shader(s)` / `texture(s)` mid-match, something was not warmed up. Report which events
  were next to it.
- A big frame with no event at all is outside our code: the GPU, the browser, or garbage collection.
- Check that the picture looks right at a lowered scale (Auto on Medium usually sits at 0.6-0.7). Check the screen
  edges in particular: no stretched or repeated strip on the right or bottom, and the stars and dust look as before.
  Also check that touch/drag look-around still works.
- "Slowest 10 frames of the match" at the end of the report: the 214 ms frame (or its like) can no longer get lost.

## Plan shape

1. Add a dev-only performance readout (fps, frame time, draw calls, memory) and measure a baseline on real devices.
2. Build the quality levels, Auto, the Graphics setting and dynamic resolution.
3. Load faster: a single page, and check compression.
4. Build later features (UI, car effects, sound) within the budget.
5. Do a final pass at the end, and again after multiplayer.

**Who does what:**
- **Me (code):** the readout, the quality levels, Auto, dynamic resolution, merged post passes, loading.
- **You:** test on real devices and report the numbers, judge how Low looks, and do a remote-debug session on a phone.

## Test devices (2026-12-08)

| Device | Class | Stands in for |
| --- | --- | --- |
| Nothing Phone 2a (Dimensity 7200 Pro) | Mid-range Android | The most common CrazyGames phone class |
| Motorola Edge 50 Fusion (Snapdragon 7s Gen 2) | Mid-range Android, Qualcomm GPU | Second GPU vendor (Adreno vs Mali) |
| iPhone 17 | High-end iOS | Safari/WebKit, iOS audio and memory rules |
| Laptop, RTX 4060 | High-end PC | High tier, 144 Hz if the screen supports it |
| Laptop, GTX 1050 | Old/low-mid PC | Medium/Low on desktop |
| **Integrated GPU on either laptop** (Chrome forced to "Power saving" in Windows Graphics settings) | Low-end laptop / Chromebook stand-in | School laptops and Chromebooks, very common on CrazyGames |

**Gaps, to fill through friends:** a cheap Android (3-4 GB RAM), a tablet (iPad or Android), a Chromebook, a Mac with Safari, and an iPhone a few years old.

**Remote testers are fine.** Nobody needs to send the device. Plan:
- The test build goes on the existing GitHub Pages link.
- A `?perf` URL flag shows the readout. After a match it produces a short **report**: device and GPU name, quality level, resolution, average fps, worst 1% of frames, and how fps changed over the match (heat throttling).
- A **Copy report** button lets the tester paste the report to the user, who pastes it to Claude. No data is sent anywhere automatically.

## Open questions

1. ~~Which devices can be tested?~~ Answered above.
2. What may Low drop? Bloom and soft shadows, as long as tile colors stay bright?
3. Frame-rate target: suggested 60 fps everywhere, never below 30 on the weakest devices, and high-refresh screens uncapped.
4. Confirm the Graphics setting details above (manual levels fixed, saved per device).
