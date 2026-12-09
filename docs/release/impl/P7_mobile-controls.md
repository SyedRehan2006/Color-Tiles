# P7: Mobile controls (layout A) + screen sizes + fair camera

From: #8. Design doc: `docs/release/09_mobile-controls-screens.md` (read all of it, especially "Answers so far"). Mockup: `mockups/ui-styles.html`, Screen = **Mobile A** (open with `npm run dev` at `/Color-Tiles/mockups/ui-styles.html?screen=mob-a&size=800x450`, both styles). The mockup is the approved base.

## Decisions

- **Layout A:** manual **GAS** (big, bottom-right) and **BRAKE/REVERSE**, plus **DRIFT** and **JUMP**. The user wants full gas control so players can ram others off the platform.
- **Steering:** a **floating joystick** by default (it appears where the left thumb lands, in the left ~40% of the screen); **arrow buttons** as an option.
- **Drift** has its own button.
- Small changes and exact sizes may be tuned at implementation (the user will playtest on phones).
- Tablets count as mobile for now.

## What exists

- `src/game/touchInput.ts`: builds DOM buttons (fixed px), a fixed horizontal slide joystick or arrows, GAS/BRAKE (or auto pedals), JUMP, DRIFT, Blur's FIRE/BACK/NEXT. Visibility from `settings.touchControls` (`auto` = coarse pointer). P1 added `setActive(on)` (only shown in a match) and `refresh()`.
- `src/game/settings.ts`: `touchControls` (auto/on/off), `touchSteer` (joystick/arrows), `touchPedals` (manual/auto). **The release build never stores settings** (`if (POKI) return;`), so player choices need their own save.
- `src/platform/device.ts` (shared stub): `isTouchDevice()`, `getDeviceType()`, `onDeviceType()`; the UI style comes from `<html data-ui-style="neon|juicy">` (`getUiStyle()`, dev `?ui=juicy`). P3 fills in the real device type from the SDK in parallel.
- `src/render/chaseCamera.ts`: vertical `fov: 60` plus extras (speed FOV, punch).

## What to build

**1. New touch controls** (rewrite `touchInput.ts`, keeping its `DriveInput` / `readCombat()` outputs and `setActive` / `refresh`):
- Positions and sizes from the Mobile A mockup (CSS px, sized for phones: GAS 92, BRAKE 72, DRIFT 68, JUMP 80, safe-area insets added), with the **SVG icons from the mockup** (gas pedal, brake pedal, jump arrow, drift arrow, ◀ ▶). No text on buttons.
- **Touch areas bigger than the drawn buttons** (about 20-30% padding), without overlapping each other.
- **Floating joystick:** touching anywhere in the left zone (left ~40% width, below the HUD top area) places the stick base there; the knob follows the thumb horizontally (steer -1..1, with a small dead zone and a tunable range); lifting resets. Draw the base + knob only while touched (a faint hint of the zone when idle is optional).
- Fixed joystick and arrows as options.
- **Multi-touch:** each control tracks its own pointer ID (steer + gas + jump at once). Releasing everything on `blur`/`visibilitychange`/`pointercancel`.
- **Pressed state** on every button (mockup styles). Optional short vibration on press (`navigator.vibrate`, Android only; setting).
- **First-match hints:** small labels next to each control ("STEER", "GAS", "BRAKE", "DRIFT", "JUMP", as in the mockup) that fade out once that control has been used; remembered per device so they show only in the first match(es).
- **Both UI styles** (neon / juicy) from the mockup CSS, switching on `data-ui-style`. Controls stay see-through so tiles show under them, and never use colors that look like a tile color call.
- Blur's FIRE/BACK/NEXT still work (style them the same way; placement above the right cluster as now).
- **Visibility:** shown in a match on touch devices (`isTouchDevice()`), or when the dev setting forces them on. Hidden in the menu (P1 already does this via `setActive`).

**2. Player control settings** (saved per device in localStorage under their own key, e.g. `neo-rider-controls`, also in the release build): steering (floating joystick / fixed joystick / arrows), button size (small / medium / large), button opacity, left-handed mirror, vibration on/off. Pedals: keep manual as the only release option (the old `auto` pedals stay a dev-only setting). Expose a small API (`getControlPrefs`, `setControlPrefs`, `onControlPrefs`) for the Settings screen that P5 builds; for now add the options to the dev settings panel too.

**3. Browser gestures off** in a match on touch devices: no pinch-zoom, double-tap zoom, scroll/pull-to-refresh, long-press menus or text selection (`touch-action: none` on the controls and canvas, viewport already disables user scaling; check iOS Safari specifics like `gesturestart`).

**4. Fair camera per aspect** (`chaseCamera.ts`, and the menu camera in `main.ts` only if trivial): keep a **minimum horizontal field of view** equal to what a 16:9 screen sees at the current vertical FOV. On narrower screens (4:3 tablets) widen the vertical FOV so the sides stay visible; on wider screens (20:9 phones, 21:9 monitors) keep the vertical FOV. Apply it on top of the existing extra FOV terms.

**5. HUD vs controls at phone sizes:** check the current HUD (`src/ui/hud.ts`) at 800×450, 915×412 and 1024×768 with the controls up: nothing important may sit under the controls (e.g. the bottom notice, spectate/respawn line). Make only minimal position fixes; the HUD redesign itself is P5.

## Watch out

- P3 (platform layer) and P4 (performance) run in parallel. P3 renames `POKI` → `RELEASE` and `pokiConfig.ts` → `releaseConfig.ts` and edits `main.ts` state functions; P4 edits `main.ts` renderer/loop, `postFx.ts`, `ui/menus.ts`. **Keep using `POKI` as it is now**, don't touch `menus.ts`/`postFx.ts`, and keep `main.ts` edits minimal (ideally none, or only the menu camera FOV if needed).
- `settings.ts` is shared with dev panels; add the dev options there but keep the player prefs in the new per-device save.

## Done when

- [ ] `npx tsc --noEmit`, `npm run build`, `npm run build:poki` pass.
- [ ] With touch emulated (Chrome DevTools Protocol `Emulation.setTouchEmulationEnabled` + `setDeviceMetricsOverride`, or `?device=mobile`), screenshots at 800×450, 915×412 and 1024×768 in both styles match the Mobile A mockup.
- [ ] Floating joystick appears where the touch starts and steers; arrows option works; multi-touch (steer + gas + jump together) works (verify with CDP `Input.dispatchTouchEvent` with several touch points, checking the `DriveInput` values via a dev hook).
- [ ] Size / opacity / left-handed / vibration settings work and persist per device (also in the release build).
- [ ] Hints show on the first match and fade per control once used.
- [ ] No zoom/scroll/long-press on touch devices.
- [ ] 4:3 screens see the platform sides like 16:9 (screenshots); 20:9 unchanged.
- [ ] HUD not covered by controls at the three sizes.
- [ ] Blur's combat buttons still work.
- [ ] Short report: files, the controls API, settings, how each item was verified, and what needs testing on the real phones.
