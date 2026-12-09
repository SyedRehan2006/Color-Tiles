# #1 Optimising: smooth on every device

Status: **discussing** (started 2026-12-08). No code yet.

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
