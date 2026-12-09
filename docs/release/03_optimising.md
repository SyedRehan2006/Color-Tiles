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
