# P6: drivable menu, Play → match transition, 3D podium (Wave 3)

Source decisions: `docs/release/04_ui-redesign.md` ("Drivable main menu" with its answers, "Mobile menu: decided",
"Seamless transition idea", "Transition: agreed", tablets decision, "Built in P5a"), `docs/release/05_game-over-
leaderboard.md` (podium: real 3D cars, winner celebrates), `docs/release/06_car-effects.md`. Read them first.

P5b runs in parallel (HUD, lives-left, eliminated, results screen UI, personal bests). Boundaries below.

## Scope

1. **Drivable menu, desktop only** (device type from the SDK, `src/platform/device.ts`): when the main menu is up, the
   player's car can be driven right away in the synthwave world with the mountains, on the arena's tile platform,
   with the normal controls and chase camera. Bots cruise around too (they already do in the menu; keep them gentle
   and never ram the player hard).
   - No rounds, no lives, no tiles vanishing. Falling off the platform: the car drops back in from the sky (the
     respawn drop), no penalty.
   - Camera: a slow cinematic shot while the player hasn't touched a drive key; the chase camera from the first drive
     key; back to the cinematic shot after about 20 s idle.
   - Keys: driving keys must never press menu buttons (P5a already returns focus to the page); Enter = Play as today.
   - Same graphics levels and costs as the match (it is the first thing on screen; loading time must not get worse).
2. **Phones and tablets** (option A, decided): normal menu buttons over the live world. The car idles, bots cruise,
   no control. No touch controls in the menu.
3. **Play → match transition, no loading cut** (swoop and drop, decided; judge it in the real game): the menu UI slides
   out, the camera swoops up over the platform, the cars are placed for the match, and the player's car drops onto the
   platform like the respawn drop; then the first roam/round starts as today. About 1.5-2.5 s; skippable is not needed.
   Must work from the drivable state (car anywhere, even mid-air or falling) and from the phone menu. Play again from
   the results screen: same swoop-and-drop.
4. **3D podium for the results screen:** a podium inside the arena scene (a few simple meshes in the theme's neon look,
   cheap: one or two materials), the **real top-3 cars** in their colours on it, the camera framing it in the area
   the results UI leaves free (P5b's podium element, left side). The winner hops, flashes its headlights and gets a
   confetti burst; 2nd and 3rd idle with engines running (wheel spin / small body motion from the existing car effects).
   Physics doesn't run for the podium cars (place their meshes; restore them for the next match).
   Fits 800×450, 20:9, 4:3 (the camera adapts so the podium stays in the free area) and ultrawide.

## Boundaries with P5b

- P5b owns the HUD and all results-screen HTML. P6 owns the menu world, the transition, the podium scene and the
  camera for menu/transition/results.
- P5b will export from the results screen something like `onResultsShown(ranking)` / `onResultsHidden()` and give the
  podium area a known element id. If it isn't merged yet when you need it, add a small temporary stand-in hook in
  `main.ts` at `showEnd()` (where the results appear today) with the same shape, and say so in the report; the main
  session joins them at merge time.
- Don't edit `quality.ts`, `postFx.ts`, `perfOverlay.ts`, `lineScale.ts`, or the HUD/results UI files.

## Checks

- Headless (`scratchpad\p4\cdp.mjs`): driving in the menu (keys move the car, fall → drop back), idle → cinematic,
  Play → transition → round 1 starts normally; results → podium shows the right top 3; Play again → transition again;
  Menu → back to the drivable menu. Screenshots/short frame sequences of each in a scratchpad folder, paths in the
  report. Phone (`?device=mobile`) and tablet sizes: menu world with no control, transition works.
- Seeded bots-only match hash unchanged (`778f011233`): the menu world must not change match physics once a match
  starts (reset everything the menu driving touched).
- Loading time not worse (`scratchpad\p4\load.mjs`, release build, median of 3, no throttle and `9000 60 4`).
- No per-frame allocations; frame time in the menu no higher than in a match (perf numbers in the report).
- Blur mode still runs in dev (`?mode=blur`).
- tsc, `npm run build`, `npm run build:crazygames` pass.
- Write a "Built in P6" section in `04_ui-redesign.md`.
