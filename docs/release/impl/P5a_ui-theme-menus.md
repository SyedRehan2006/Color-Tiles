# P5a: UI theme layer + menu screens (Wave 3, first job)

Source decisions: `docs/release/04_ui-redesign.md` (screen inventory, decisions, "Remaining screens: accepted",
"Two styles", "Wave 3 answers 2026-12-12"), `docs/release/09_mobile-controls-screens.md` Part 2 (every screen size),
`docs/release/08_sdk-integration.md` (CrazyGames rules). Look reference: `mockups/ui-styles.html` (styles A Neon and
B Juicy; open with `npm run dev` at `/Color-Tiles/mockups/ui-styles.html`). Read them first.

P5b (HUD, lives-left, eliminated, results, personal bests) and P6 (drivable menu, transition, 3D podium) come after
this job and build on its theme layer. Don't build their screens here, but leave clean hooks for them.

## Scope

1. **Theme layer.** One shared set of CSS variables and base components (panel, button primary/secondary, tabs,
   toggle, slider, select, card, popup, title text) for both styles, switched by `<html data-ui-style="neon|juicy">`
   (already exists: `src/platform/device.ts` `uiStyle`, and `touchInput.ts` already styles itself from it).
   - Style toggle for testing only: a URL parameter (`?ui=juicy`) plus a dev-only control (not shown in the release
     build), saved in localStorage. Default style: Neon.
   - Fonts: ship the font files in the build (no Google Fonts requests in the release build). Check the licences
     (OFL is fine) and note them in the doc.
   - Sizing: "match height" (Unity Canvas Scaler), anchored to edges, safe areas (`env(safe-area-inset-*)`), readable
     at DPR 1 in 800×450, works on 20:9 phones, 4:3 tablets (stacked/tighter layout below about 1.5:1) and ultrawide
     (panels stay in a 16:9 area). Touch targets at least 48 CSS px.
   - Existing UI modules (`touchInput.ts`, `hud.ts`, `testFullscreen.ts`, audio mute button) keep working; switch
     their colours/fonts to the theme variables where it is cheap, without changing their layout (P5b redoes the HUD).
2. **String table.** All new UI text in one module (`src/ui/strings.ts` or similar), English only, keyed, so
   translations are cheap later. Move the menu/pause/settings texts there.
3. **Loading screen.** Title + progress bar in the chosen style, shown from the first moment (in `index.html`, before
   the game file runs, so it appears instantly) and removed when the first picture is drawn. Real progress from the
   `boot:*` stages. Must not slow loading (no big images; measure with `scratchpad\p4\load.mjs`, before/after).
4. **Main menu** (over the live 3D world, layout from the mockup: middle kept free for the car). Play (primary, Enter),
   mode selector (Blur shown as "upcoming", not playable, short description), Settings, How to play, the CrazyGames
   user name/avatar + login as today, and a reserved spot for a "Your stats" card (filled in P5b) and for multiplayer
   buttons later (nothing visible yet). Phones and tablets: same live world, buttons sized for touch.
5. **Settings**, one panel with tabs, opened from the main menu and from pause:
   - Graphics: the existing Auto/Low/Medium/High and Max frame rate selects (`graphicsSelects.ts`) **exactly as they
     behave today** (user decision: no new labels or options).
   - Audio: Master, Music, Effects (the existing sliders, `audioUi.ts`).
   - Controls: key list on desktop; on phones/tablets the existing touch options (`controlPrefs.ts`). No rebinding.
6. **Pause:** Resume, Settings, How to play, Leave to menu (and Restart if it is there today). P on desktop, the "II"
   button on touch. No Escape (CrazyGames rule).
7. **How to play:** one card with control icons (keyboard on desktop, touch on phones/tablets) and the rule ("reach
   the called colour"). On phones/tablets shown once before the first match (saved), and always from menu/pause.
8. **Popup component:** one shared style (title, text, buttons) for later messages; used now for nothing new, but
   demo it in a dev hook.
9. **Portrait on phones:** landscape only. CrazyGames shows its own rotate prompt; outside CrazyGames show a simple
   "rotate your phone" note in portrait. Nothing may break or stretch while in portrait.

## Leave alone

- The dev tuning panels (gear `settingsPanel.ts`, `visualPanel.ts`, `gameplayPanel.ts`, `powerPanel.ts`): dev only,
  keep working, hidden in the release build as today.
- Rendering and performance code (`quality.ts`, `postFx.ts`, `perfOverlay.ts`, `lineScale.ts`): another job (W2I) is
  changing them right now. Touch `main.ts` only where the UI must be wired in, and keep those edits small.
- Gameplay, physics, camera, Blur mode (must still run in dev with `?mode=blur`).
- CrazyGames rules: keyboard events must not scroll the page; Space/Enter/arrows must not press focused buttons while
  driving; no SDK call before it is ready; `gameplayStart/Stop` timing unchanged.

## Checks

- Screenshots of every screen in both styles at 800×450 (DPR 1), 915×412, 1024×768, 1366×768, 1920×1080, 3440×1440,
  and a phone in portrait. Use the headless harness (`scratchpad\p4\cdp.mjs`). Put them in a scratchpad folder and
  list the paths in the report.
- Keyboard flow: Enter plays from the menu, P pauses/resumes, driving keys never press a UI button.
- Touch flow on a phone size with `?device=mobile`, tablet with `?device=tablet`.
- Loading time not worse (load.mjs, no throttle and `9000 60 4`, median of 3).
- No allocations per frame from UI code during play; no layout thrash per frame.
- tsc, `npm run build`, `npm run build:crazygames` pass.
- Write a "Built in P5a" section in `04_ui-redesign.md`: what was built, the files, how to switch the style, what the
  user should test.
