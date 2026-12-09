# P3: Platform layer (CrazyGames SDK) + compliance fixes

From: #7. Design doc: `docs/release/08_sdk-integration.md` (read all of it) and `00_crazygames-research.md` sections 2 and 4.

## What exists

- P1 made one page with app states (`src/game/appState.ts`: `loading` / `menu` / `playing` / `paused`) and empty hooks `sdkLoadingStart()` / `sdkLoadingStop()`. `main.ts` has `play()`, `toMenu()`, `pauseGame()`, `startPlaying()`, `showEnd()`.
- `src/build.ts`: `export const POKI = import.meta.env.MODE === "poki"` (26 uses in `src/`). `src/pokiConfig.ts`: the release settings + visual values. `npm run build:poki` → `dist-poki/` with `base: './'`. **`.github/workflows/deploy.yml` deploys `build:poki` / `dist-poki` to GitHub Pages** on pushes to `main`.
- `src/platform/device.ts` (shared stub, already in the repo): `getDeviceType()`, `setDeviceType()`, `onDeviceType()`, `isTouchDevice()`, plus the UI style attribute. **You fill in the real device type from the SDK** via `setDeviceType()`.
- Audio: `src/audio/audio.ts` (mixer, `setMuted`, suspends on tab hidden, `install()` unlocks on first input).
- Keyboard: `src/game/input.ts` already uses `e.code` (physical keys, so AZERTY's ZQSD works by itself).

## What to build

**1. Release build rename (Poki → CrazyGames).**
- `POKI` → `RELEASE` (`src/build.ts`: `RELEASE = import.meta.env.MODE === "crazygames"`), `pokiConfig.ts` → `releaseConfig.ts` (`RELEASE_SETTINGS`, `RELEASE_VISUAL`, ...). Update all uses and comments.
- `package.json`: `build:crazygames` (`tsc && vite build --mode crazygames`) → `dist-crazygames/`, `preview:crazygames`. Remove the Poki scripts. `vite.config.ts`: base `./` for that mode.
- Update `.github/workflows/deploy.yml` to the new script and folder (the GitHub Pages copy stays the friends' test copy).
- Update `CLAUDE.md`'s mentions of Poki where they describe the build (keep history notes short).

**2. The platform layer `src/platform/`** (Unity comparison: an `IPlatformService` with two implementations):
- `platform.ts`: the interface + the active instance (`export const platform`), chosen at startup by `initPlatform()`.
- `none.ts`: no SDK. Ads resolve immediately as "not shown", user = guest, storage = localStorage, mute never forced.
- `crazygames.ts`: loads `https://sdk.crazygames.com/crazygames-sdk-v3.js` (script tag, with a timeout), `await CrazyGames.SDK.init()`, reads `SDK.environment` (`local` / `crazygames` / `disabled`). On `disabled` or any failure (adblock, offline, timeout) it falls back to `none`. The game must work in all cases.
- When to use which: the release build (`RELEASE`) tries CrazyGames. The dev server uses `none` unless `?sdk=crazygames` (then the SDK runs in its `local` mode on localhost with fake ads and demo users).
- Add minimal TypeScript types for the SDK parts we use (a `crazygames-sdk.d.ts`), no `any` sprawl.

**3. Wire every non-ad touchpoint** (table in `08_sdk-integration.md`):
- `loadingStart` / `loadingStop` (fill P1's hooks).
- `gameplayStart` when a match starts or resumes; `gameplayStop` on pause, the end screen, back to menu, and while an ad runs. **The menu (also the drivable menu later) is not gameplay.**
- `happytime()` when the player wins a match.
- `settings.muteAudio` + the settings listener → force-mute the mixer while set (on top of the player's own mute).
- `user.getUser()` → username/avatar; a guest name otherwise (e.g. `Guest_4821`, kept per device). Show the name small in the main menu (top-right, plain for now; P5 restyles). Optional login button → `showAuthPrompt()`, small, never the main button; auth listener updates the name.
- `systemInfo.device.type` → `setDeviceType()` (map CrazyGames' values to desktop/tablet/mobile); `systemInfo.locale` stored for later.
- `data` module → `platform.storage` (`getItem`/`setItem`/`removeItem`) for account-synced saves (personal bests, later coins). **Per-device settings stay in localStorage** (graphics, frame rate, controls).
- Multiplayer calls (`updateRoom`, invites, `getUserToken`, `disableChat`, ...): add them to the interface as **stubs with a comment**, not wired (built with #2).

**4. Ads, ready but not placed** (placements are decided in #9):
- `platform.showMidgame(): Promise<void>` and `platform.showRewarded(): Promise<boolean>` (true only on `adFinished`; **never** reward on `adError`), `platform.adsAvailable()` (false in Basic Launch / `adsDisabled` / adblock / none), `platform.hasAdblock()`.
- One central ad handler: on `adStarted` pause the game (if playing) and mute; on `adFinished` **or** `adError` unmute and resume. Implement it via callbacks the game registers (`platform.onAdStart(fn)`, `platform.onAdEnd(fn)`), so `main.ts` decides how to pause.
- Banners: `platform.showBanner(containerId)` (responsive) / `clearBanners()`. Not placed anywhere yet.
- Dev only: `window.__platform` exposes these so the main session can test ads in `?sdk=crazygames` local mode.

**5. Compliance fixes:**
- **Escape no longer pauses** (it exits fullscreen on CrazyGames). P keeps pausing; the pause button stays. Update the pause button's tooltip.
- `user-select: none` with `-webkit-` / `-moz-` / `-ms-` prefixes on the page; no long-press callout (`-webkit-touch-callout: none`).
- Confirm there is no fullscreen button of our own (remove any).
- **iOS audio:** resume the AudioContext inside every `pointerdown` / `touchend` / `keydown` when its state isn't `running` (covers iOS "interrupted" after calls/backgrounding), in `audio.ts`.
- **AZERTY:** keys already use `e.code`. Make the menu's key hints show the player's real letters where the browser allows (`navigator.keyboard.getLayoutMap()`, Chrome/Edge), falling back to WASD.
- Check the release build uses only relative paths.

## Watch out

- P4 (performance/graphics) and P7 (mobile controls) run in parallel. P4 edits `main.ts` around the renderer setup, resize and the animation loop, plus `postFx.ts` and `ui/menus.ts`; P7 edits `touchInput.ts`, `chaseCamera.ts` and `settings.ts` (touch settings). Keep your `main.ts` edits to the state functions (`play`, `toMenu`, `pauseGame`, `startPlaying`, `showEnd`, the keydown handler, startup), and keep them small.
- `RELEASE` rename touches many files lightly. That's fine, but do it as a pure rename (no other changes in those lines) so merges stay easy.
- `settings.ts` has `if (POKI) return;` (the release never stores dev settings). Keep that behavior.

## Done when

- [ ] `npx tsc --noEmit`, `npm run build`, `npm run build:crazygames` pass. No "poki" left in scripts/config (history mentions in docs are fine).
- [ ] Dev server: the game runs with the `none` platform, no SDK request.
- [ ] `?sdk=crazygames` on localhost: SDK loads in local mode; loading start/stop, gameplay start/stop (match yes, menu no, pause stops), happytime on a win, the username shown, device type set. Log each call in dev (`console.info("[platform] ...")`) so it can be checked.
- [ ] A test midgame and rewarded ad via `window.__platform` in local mode pause + mute the game and resume on finish and on error; rewarded returns false on error.
- [ ] SDK blocked (simulate a failed load): the game still starts with `none`.
- [ ] `?muteAudio=true` (SDK flag) mutes the game.
- [ ] Escape doesn't pause; P does. Text can't be selected; long-press shows nothing.
- [ ] `deploy.yml` uses the new build.
- [ ] Short report: files, the platform API, how each item was verified, and what's left for #2 / #9.
