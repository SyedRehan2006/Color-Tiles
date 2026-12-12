# P5b: HUD, lives-left, eliminated card, results screen, personal bests (Wave 3)

Source decisions: `docs/release/04_ui-redesign.md` (screen inventory items 6-8 and 10, "Decisions", "Remaining screens:
accepted", "Built in P5a"), `docs/release/05_game-over-leaderboard.md` ("Game over screen: proposal", "Decided"),
`docs/release/09_mobile-controls-screens.md` Part 2 (screen sizes), `docs/release/08_sdk-integration.md`. Look:
`mockups/ui-styles.html` screens HUD, Lives-left, Game over (win), Game over (4th), both styles, both sizes. Build on
P5a's theme layer (`src/ui/theme.ts`, `src/ui/strings.ts`): no new one-off styles, both styles must work.

P6 runs in parallel and builds the **3D podium** for the results screen and the drivable menu. Boundaries below.

## Scope

1. **In-game HUD** (`src/ui/hud.ts`, redo the layout): colour call (shows the colour itself, not only the word),
   countdown, round, **hearts** (lives, always on screen), **cars left**, notices (ring falls, etc.), the touch pause
   button and the sound button in the same top-right group (sound button at least 48 px on touch). Anchored as in
   `09_mobile-controls-screens.md` Part 2; must not overlap the touch controls (`touchInput.ts` `topReserve`) or
   the CrazyGames safe areas. Readable at 800×450 DPR 1, fits 20:9 and 4:3.
2. **Lives-left moment:** big "2 LIVES LEFT" when you fall (not when eliminated), plus the respawn countdown. Short,
   doesn't block driving for long.
3. **Eliminated card:** "You placed 5th" + Spectate (default, keeps watching) + Play again. Doesn't cover the middle of
   the view. Replaces today's mid-match placing screen.
4. **Results screen** (match over, layout approved in the mockup):
   - left: title ("VICTORY!" / "4TH PLACE") and the **podium area** (left empty and transparent for P6's 3D podium;
     until P6 is merged, show nothing there, no 2D stand-ins).
   - right: standings table for all cars (#, colour chip + name + BOT / YOU tags, rounds survived, lives left, result
     "WINNER" / "OUT R7"), your row highlighted.
   - **four stat cards: rounds survived, close calls, jumps, falls** (user decision 2026-12-12), each with a
     "NEW BEST" tag when a personal best is beaten.
   - buttons: Menu + Play again (primary, Enter).
   - confetti on a win only (CSS/DOM, cheap; no per-frame allocations), and `portal.happytime()` on a win (as today).
   - Midgame ad timing unchanged (`portal` decides when Play again shows one).
   - 4:3: stacked/tighter layout; ultrawide: inside the 16:9 area; phones: fits 800×450 and 915×412.
5. **Match stats** (a small module, e.g. `src/game/matchStats.ts`): per car rounds survived, lives left, out round;
   for the player also close calls (landed on/stayed on the target tile only in the last 0.5 s of the countdown;
   define it precisely in the code comment), jumps, falls. Read from car/racer state, never from the keyboard
   (multiplayer-ready rule).
6. **Personal bests** (localStorage now; the SDK Data module later via `src/platform/`, keep one place for it): wins,
   matches played, best placing, most rounds survived, win streak, plus bests for the stat cards. Shown in the main
   menu's "Your stats" card (`mainMenu.slots.stats`, from P5a) and as "NEW BEST" tags on the results screen.
7. All new text in `strings.ts`.

## Boundaries with P6 (running at the same time)

- P6 owns: the menu world and driving in the menu, the Play → match transition, the 3D podium scene and the camera
  during the results screen. P5b must not change the camera, `appState` flow or `startPlaying`/`toMenu` beyond
  wiring its screens.
- P5b exposes the results data and the podium area so P6 can plug in: export a function/event like
  `onResultsShown(ranking)` / `onResultsHidden()` from the results screen, and give the podium area a known element
  id so P6 knows where the UI leaves room. Document both in the code and the doc section.
- Don't edit `quality.ts`, `postFx.ts`, `perfOverlay.ts`, `lineScale.ts`, `chaseCamera.ts`.

## Checks

- Screenshots of HUD, lives-left, eliminated, results (win and 4th) in both styles at 800×450 (DPR 1), 915×412
  (`?device=mobile`), 1024×768 (`?device=tablet`), 1366×768, 1920×1080, 3440×1440 (headless harness
  `scratchpad\p4\cdp.mjs`). List the folder paths in the report.
- A full seeded bots match runs to the results screen with no errors; Play again and Menu work; Enter = Play again;
  driving keys never press a button.
- No allocations per frame from HUD code (only touch the DOM when a value changes, as today); no forced layouts.
- Physics unchanged (seeded bots-only hash `778f011233`).
- Blur mode still runs in dev (`?mode=blur`, its own HUD `blurHud.ts` untouched).
- tsc, `npm run build`, `npm run build:crazygames` pass.
- Write a "Built in P5b" section in `04_ui-redesign.md` and update `05_game-over-leaderboard.md` status.
