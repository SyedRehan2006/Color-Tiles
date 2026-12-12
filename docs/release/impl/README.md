# Implementation packages (release track)

Build specs for the agents. Each package has its own file with its scope, the files involved, the steps and a "done" checklist. Branch: `crazygames-final-run`. Each agent works in its own git worktree, and its work is merged back one package at a time.

| Wave | Package | Spec | Status |
| --- | --- | --- | --- |
| 1 | P1 Single page (menu + game on one page) | `P1_single-page.md` | Done, playtested 2026-12-09 |
| 1 | P2 Car effects | `P2_car-effects.md` | Done, playtested 2026-12-09 |
| 2 | P3 Platform layer (CrazyGames SDK) + compliance | `P3_platform-layer.md` | Done, awaiting playtest |
| 2 | P4 Performance tools + Graphics levels | `P4_performance.md` | Done, awaiting playtest |
| 2 | P7 Mobile controls (layout A) + screen sizes + fair camera | `P7_mobile-controls.md` | Done, awaiting playtest |
| 3 | P5a UI theme layer + menu screens (loading, menu, settings, pause, how to play, popups) | `P5a_ui-theme-menus.md` | Done, awaiting playtest |
| 3 | P5b HUD, lives-left, eliminated, results screen, personal bests | `P5b_hud-results.md` | Done, awaiting playtest |
| 3 | P6 Drivable menu + transition + 3D podium | `P6_drivable-menu-podium.md` | Done, awaiting playtest |

**Rule:** after each wave the user playtests and gives feedback, fixes are made, and only then does the next wave start.

**Not in these packages (parked):** #2 multiplayer, #6 sound (real files, last), #9 monetization/progression (still being planned).

## Rules for every package

- Read `CLAUDE.md`, `docs/design-decisions.md` and the release doc the package comes from before coding.
- Color Tiles is the release mode. **Blur must keep working** in dev (`?mode=blur`), but it isn't polished here.
- **Tile and platform colors must stay clearly visible** on every device and quality level. No effect may wash them out.
- **Multiplayer-ready:** effects and UI read from car state (position, speed, steer, throttle, grounded, drifting), never from the local keyboard directly, so other players' cars will look the same later.
- **No allocations per frame** in effect code: pools, as `tireFx.ts` does.
- Keep code comments in the existing style (plain words, Unity comparisons where helpful).
- Must pass `npx tsc --noEmit` and `npm run build`. Also `npm run build:crazygames` (the release build).
- Don't commit; the main session reviews and merges.
- `node_modules` isn't in a fresh worktree: link it with `cmd /c mklink /J node_modules "D:\Rehans stuff\Poki\car-color-tiles\node_modules"` from the worktree root.
