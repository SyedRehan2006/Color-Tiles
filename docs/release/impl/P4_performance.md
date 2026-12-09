# P4: Performance tools + Graphics levels

From: #1. Design doc: `docs/release/03_optimising.md` (read all of it: findings, decisions, draft levels, the `?perf` report plan).

## What exists

- `main.ts`: `renderer = new THREE.WebGLRenderer({ antialias: true })`, `setPixelRatio(Math.min(devicePixelRatio, 2))`, `PCFSoftShadowMap` with a 2048 map (`fitShadow`), fixed 60 Hz physics with an accumulator + interpolation (`FIXED_DT`), a resize handler, a dev-only debug readout (`debugText`, fps).
- `src/render/postFx.ts`: HalfFloat render target with `samples: 4` (MSAA), `UnrealBloomPass`, then separate Clean, Output, Speed and Grade passes. Configured by `postFx.configure(...)` in `applyLook()`.
- `src/render/carFx.ts` (P2): `carFx.setQuality("low"|"medium"|"high")`; `applyLook()` must run after it (tire effects are gated inside).
- `src/platform/device.ts`: `getDeviceType()` / `onDeviceType()` (P3 fills in the real SDK value; the stub guesses until then).
- Release theme: cyberpunk6 (`pokiConfig.ts`, being renamed to `releaseConfig.ts` by P3 in parallel).

## What to build

**1. The `?perf` readout and report** (works in **every** build, including the release/GitHub Pages one, only when `?perf` is in the URL):
- A small overlay: fps, frame time (avg + worst), 1% low, draw calls, triangles, shader programs, JS heap (if available), quality level (and what Auto picked), render resolution + pixel ratio, devicePixelRatio, screen size + aspect, device type, GPU name (`WEBGL_debug_renderer_info` where allowed).
- A **report** after each match (and on a "Report" button): the above plus fps per 10-second bucket over the match (shows heat throttling) and the match length. A **Copy report** button (clipboard, with a textarea fallback). Nothing is sent anywhere.
- Keep the existing dev debug readout separate (dev only).

**2. Quality levels** in a new `src/render/quality.ts`:
- Levels **Low / Medium / High**, plus **Auto** (default). Start from the draft table in `03_optimising.md`:
  - Resolution: Low ≤ 1.0 (may go a bit lower), Medium ≤ 1.5, High ≤ 2.
  - Anti-aliasing: Low none or FXAA, Medium FXAA, High MSAA. The canvas can't change `antialias` at runtime, so create it with `antialias: false` and do AA in the post chain (MSAA samples on the target for High, FXAA pass for Low/Medium), or document a better option.
  - Bloom: Low off (tiles must stay clearly glowing: use emissive/fake glow, and **check tile colors are as clear as with bloom**), Medium half resolution, High full.
  - Shadows: Low a blob under each car (no shadow map), Medium hard 1024, High soft 2048.
  - Particles/effects: `carFx.setQuality(level)` + `applyLook()`.
- **Never drop:** tile and platform colors clearly visible at every level (the core rule).
- **Auto:** picks a starting level from the device type + GPU name (simple heuristics: known weak GPUs/integrated → Low/Medium; mobile → Medium or Low; strong desktop → High), then runs **dynamic resolution**: lowers/raises the render scale within the level's range to hold the frame-rate target, with hysteresis (no flicker). If the scale is at its floor for a while, step down a level; if fps is comfortably above target at the top for a while, step up (Auto must also go **up** on strong devices). Manual levels are fixed (no automatic changes).
- The menu shows what Auto picked, e.g. "Auto (Medium)".
- Saved **per device** in localStorage (its own key, e.g. `neo-rider-graphics`, not the dev settings save, and it must be stored in the release build too).

**3. Merge the post passes:** Clean + Output + Speed + Grade into **one** full-screen pass (one shader with switches/uniforms), keeping the look identical. Bloom stays separate. Compare screenshots before/after.

**4. Max frame rate option (testing):** 30 / 60 / Unlimited. Defaults: desktop Unlimited (follows the monitor), phones/tablets 60. Implement as a frame limiter in the `requestAnimationFrame` loop (skip frames until the interval has passed); physics stays at fixed 60 Hz. Saved per device with the graphics choice.

**5. 144/165 Hz check:** prove the gameplay is identical at 60/144/165 Hz: e.g. a dev test that runs the fixed-step loop with frame times of 1/60, 1/144, 1/165 for the same input sequence and compares car positions after N seconds (they must match: the fixed step makes it so; also check anything frame-based outside the fixed step, like `timeScale` easing, slow-mo, camera, effects using frameDt). Fix what isn't frame-rate independent. Report the result.

**6. Temporary UI:** a **Graphics** select (Auto / Low / Medium / High, showing "Auto (Medium)") and a **Max frame rate** select in the pause menu (`src/ui/menus.ts`), next to the volume sliders. P5 later moves them into the real Settings screen; keep the logic in `quality.ts` with a small API (`getQualityChoice`, `setQualityChoice`, `getActiveLevel`, `onQualityChange`, `getFrameCap`, `setFrameCap`).

**7. Loading check:** report the release bundle size (raw + gzip). If cheap, move dev-only panels out of the release bundle (they should already be tree-shaken behind `POKI`/`RELEASE` checks; verify) and note the Rapier WASM size. No big code-splitting work here; just measure and report.

## Watch out

- P3 runs in parallel: it renames `POKI` → `RELEASE` and `pokiConfig.ts` → `releaseConfig.ts` everywhere, and edits `main.ts` state functions (`play`, `toMenu`, `pauseGame`, keydown, startup). **Keep using `POKI` / `pokiConfig` as they are now** (the merge will rename them), and keep your `main.ts` edits to the renderer setup, resize, `fitShadow`/shadows, `applyLook` (quality wiring), and the animation loop.
- P7 runs in parallel and edits `touchInput.ts`, `chaseCamera.ts`, `settings.ts`. Don't touch those.
- Bloom and the tile glass look in cyberpunk6 are what make the tiles readable: test Low carefully against High in screenshots.

## Done when

- [ ] `npx tsc --noEmit`, `npm run build`, `npm run build:poki` pass.
- [ ] `?perf` overlay + report + Copy work in dev and in the release build.
- [ ] Low / Medium / High visibly differ as specified; tiles clearly readable on Low (screenshots Low vs High side by side).
- [ ] Auto picks a level, dynamic resolution works with no flicker, steps up and down; manual levels stay fixed; the choice persists per device (also in the release build).
- [ ] One merged post pass, same look as before (before/after screenshots).
- [ ] Max frame rate 30/60/Unlimited works; defaults by device type.
- [ ] 60/144/165 Hz test result reported, issues fixed.
- [ ] Graphics + frame rate selects in the pause menu.
- [ ] Short report: files, the quality API, the level table as built, measurements (draw calls, frame times in software rendering, bundle sizes), and what needs real-device testing.
