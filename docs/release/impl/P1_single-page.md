# P1: Single page (menu and game on one page)

From: #1 (loading speed), #3 (drivable menu, seamless transition), #7 (1 click to gameplay, multiplayer joins without reload). Design docs: `docs/release/03_optimising.md`, `04_ui-redesign.md`, `08_sdk-integration.md`.

## Why

Today `index.html` + `src/menu.ts` is the main menu with its **own** scene, and Play navigates to `game.html` (`src/main.ts`). That reloads everything (Rapier, the scene, shaders), which slows the time to gameplay, breaks the planned seamless Play → match transition, and won't work for multiplayer invites (no reload allowed). P1 makes **one page**: the game world loads once, and the menu is an overlay on top of it.

This package is **only the structure**. The real menu look comes in P5, and the drivable menu, the swoop-and-drop transition and the podium in P6. Keep the visuals simple here, but build the states so P5/P6 can plug in.

## What to build

1. **One entry page:** `index.html` loads `src/main.ts`. `vite.config.ts` builds only `index.html` (+ keep `preview.html` dev-only, out of the build as now). Remove `game.html` from the build inputs. Keep a tiny `game.html` that redirects to `index.html` + the same query string, so old links/bookmarks still work (dev only, not in the release build if possible).
2. **App states** in `main.ts` (or a small new module, e.g. `src/game/appState.ts`):
   - `"loading"`: until Rapier and the world are ready. Show a minimal loading line. Leave one clear place where P3 calls the SDK's `loadingStart` / `loadingStop` (a comment + empty hook functions is fine).
   - `"menu"`: the world renders, with the tile platform and the cars visible. **No match runs**: rounds not started, no lives lost, no falls counted, HUD hidden. Camera: a slow cinematic orbit/drift around the platform (simple; P6 replaces it). The player's car and the bots can sit parked on the platform. Menu music intensity low (as `menu.ts` uses now).
   - `"playing"` and `"paused"`: exactly as today.
   - Results/end screen stays as today (`overlayUp`).
3. **Menu overlay:** move the current menu DOM from `index.html` (title, MODE selector, Play button, key hints) into a small module, e.g. `src/ui/mainMenu.ts`, shown in `"menu"`. Keep the current look for now.
   - **Play** (and Enter) → hide the menu, show the HUD, `restartMatch()` + `startPlaying()`. **No page reload.** The camera blends from the menu shot to the chase camera over about 0.6-1 s (simple lerp; P6 does the real swoop).
   - **Mode selector:** Color Tiles plays. **Blur** in a release build (`POKI` mode) is shown as "coming soon" and can't be picked (decision `04_ui-redesign.md` #4). In dev (non-POKI), picking Blur reloads the page with `?mode=blur` (Blur boots straight into its match, as today, because `BLUR` is decided at load). That reload is fine: Blur isn't in the release.
   - Remove the A/D keys switching modes in the menu (they are drive keys and the menu will be drivable in P6). Arrow keys may stay.
4. **Pause → "Main menu"**: back to `"menu"` **without reload**: stop the match (rounds stop, end screen hidden, cars parked/reset, HUD hidden, slow-mo/time scale reset), show the menu. The end screen (game over) also gets a "Menu" path that does the same (the results screen redesign itself is P5; just make sure the state change exists and works).
5. **Delete `src/menu.ts`'s separate scene** (its own renderer, wireframe mountains, sun, grid). The menu now shows the game's own world (cyberpunk 6 + synth mountains). Remove `menu.ts` once nothing uses it.
6. **URL params:** `?mode=blur` still works. Dev params used today (`?speed=` etc.) keep working. Add `?play=1` (dev only) to skip the menu and start a match straight away, for quick testing.
7. **Sound:** the music starts on the first key/click as today (`audio.install()`), menu music intensity in the menu, the match intensity in a match. Button click sounds work on the menu.
8. **Settings, gear panel and dev panels** keep working from the menu and in a match.

## Watch out

- `main.ts` runs `buildRacers(); restartMatch();` at load: in the new flow, build the racers at load but **don't start the match** until Play.
- The fixed-step loop must not simulate match logic in `"menu"`. Rendering, the platform's `update`, and the camera keep running. Simplest: in menu, skip the physics step and rounds entirely, keep the cars as parked meshes.
- Make sure going menu → match → menu → match many times doesn't leak (no growing listeners, meshes, or audio nodes). Check `renderer.info.memory` / `renderer.info.programs` stay flat.
- `location.href = "index.html"` in `onQuitToMenu` must go.
- The GitHub Pages build (`base: '/Color-Tiles/'`) and the Poki build (`base: './'`) both use the single page.

## Done when

- [ ] `npx tsc --noEmit` and `npm run build` and `npm run build:poki` pass; `dist/` and `dist-poki/` contain only `index.html` as the game page.
- [ ] Loading the page shows the menu over the live 3D game world (platform, cars, mountains), with no match running.
- [ ] Play/Enter starts a Color Tiles match in under a second, **with no page reload** (no network requests for the game bundle again).
- [ ] Pause → Main menu returns to the menu without reload; Play again starts a fresh match. Repeat 10× with no leaks (memory/program counts flat) and no doubled sounds or listeners.
- [ ] The end screen can go back to the menu too.
- [ ] Release build: Blur shows "coming soon" and can't be picked. Dev: Blur reloads into `?mode=blur` and works as before.
- [ ] `?play=1` (dev) skips the menu.
- [ ] Touch controls don't show in the menu, only in a match.
- [ ] Short report: what changed, any behavior that differs from before, anything left for P5/P6.
