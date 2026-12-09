# Release Track: Color Tiles on CrazyGames

The "final run" for the Color Tiles mode of Neo-Rider: finish and polish everything, then release on CrazyGames (Poki is closed to new developers). The game is released only when it is complete, with no loose ends. Each item is researched, discussed and fully designed before any code is written.

## The task list (from the user, 2026-12-07; #8 and #9 added 2026-12-08; more may be added)

| # | Item | Status |
| --- | --- | --- |
| 1 | Optimising: smooth on low- to high-end mobile, tablets, laptops and PCs | Planned (`03_optimising.md`); details wait for baseline numbers |
| 2 | Online multiplayer, suitable for all web platforms | **Parked until just before release** (2026-12-08). Research done; decisions open |
| 3 | UI redesign: main menu, pause menu, in-game HUD, lives, lives left, cars left | Designed (`04_ui-redesign.md`); Figma looks to come |
| 4 | Game over screen and leaderboard (= match results) | Designed (`05_game-over-leaderboard.md`); podium cars to improve |
| 5 | Car effects: rotating tyres, car dash (impact) effects | Designed (`06_car-effects.md`) |
| 6 | Sound: music, effects, car sounds | **Parked until everything else is done** (`07_sound.md`); real files (e.g. Epidemic Sound), full sound list first |
| 7 | CrazyGames SDK integration | Designed (`08_sdk-integration.md`); ads placement moved to #9 |
| 8 | Mobile controls: UI buttons redesign and placement; UI for every screen size | Designed (`09_mobile-controls-screens.md`): layout A (manual pedals); details + phone resizing of game over / lives screens at implementation |
| 9 | Monetization: strategy, where ads go, rewarded ads, making ads worth watching | Discussing (`10_monetization.md`) |

## Docs

- `10_monetization.md`: item #9 ad formats + rules, rewards, proposed coins/garage layer
- `09_mobile-controls-screens.md`: item #8 touch controls, layouts, screen sizes, camera per aspect
- `08_sdk-integration.md`: item #7 platform layer, every SDK touchpoint, compliance fixes, testing
- `07_sound.md`: item #6 existing audio, new sounds needed, CrazyGames rules, synth vs files
- `06_car-effects.md`: item #5 existing effects, proposal, open questions
- `05_game-over-leaderboard.md`: item #4 game over screen, CrazyGames leaderboard facts, score options
- `04_ui-redesign.md`: item #3 screens, styles, drivable menu
- `03_optimising.md`: item #1 findings, decisions, draft quality levels
- `00_crazygames-research.md`: how CrazyGames works (launch stages, rules, SDK, submission), and what the current code means for it
- `01_multiplayer-explained.md`: how online multiplayer works (server, rooms, lag, movement models, bots, matchmaking, regions); includes the open multiplayer decisions
- `02_multiplayer-hosting-options.md`: every hosting platform checked, with prices, plus Colyseus vs Photon

## Multiplayer: where we stopped (2026-12-08)

- **Decided:**
  - The game launches with online multiplayer, and bots fill empty seats in every match (for example 6 humans + 2 bots).
  - The server decides survival (already in `design-decisions.md`).
- **Leaning, not decided:**
  - Colyseus as the framework (Photon can't run bots or rules on the server for a JS game).
  - Hosting: Colyseus Cloud (~$15/mo per region) or a self-run VPS (~$20-25/mo). The user is still deciding.
- **Open decisions**, in this order:
  1. Movement model
  2. Car bumping online
  3. Quick Play rules
  4. Private rooms
  5. Leaving, joining and reconnecting mid-match
  6. Region and host
- **Keep in mind while doing the other items:**
  - UI (item 3) and game over (item 4) need room for the multiplayer screens: lobby, invite, rematch and player names.
  - Optimising (item 1) must be checked again once the network code is in.
  - Game code should stay easy to split into "simulation" and "graphics" so the server can reuse it; `racer.ts` mixes the two today.
