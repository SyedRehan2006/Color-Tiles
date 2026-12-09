# Blur mode

A second game mode, picked on the main menu. Inspired by power-up car combat racers (in the spirit of Blur, 2010, Bizarre Creations), but its own game: no names, icons or look copied from it. "Blur" is a working name.

## Step 1: the arena (built 2026-11-21)

Everything is the same as the tile game (cars, driving feel, jump, drift, edge falls and tumbling, speed effects, tire effects, reflections, audio) except the platform:

- **Platform:** one huge transparent glass slab between the synthwave mountains instead of colored tiles. 280 m across by default (`blurSize` in the settings panel), which leaves 30 m of open space before the mountains at the default mountain distance of 170 m.
- **Look:** tinted glass with faint grid lines every 7 m (brighter every 35 m) so speed reads on the open floor, the sky reflected at shallow angles, and a pink neon rim along the edge so the drop is visible. Values in `GLASS` at the top of `src/render/glassArena.ts`.
- **Floor rule:** unchanged. Under the hood it is still a `TileGrid` (40 x 40 cells of 7 m, all solid, never vanishing), so `CarController.resolveGround`, edge tumbling, `TumbleFloor`, edge sparks and reflections work without changes.
- **No rounds yet:** no color call, no timer, no vanishing, no shrinking, no lives. The HUD hides the round bar, hearts and car count.
- **Falling off the edge:** costs nothing for now. The car drops back in from the sky after 1 s.
- **Spawns:** cars drop in within 30 m of the middle, as far from the other cars as possible.
- **Bots:** cruise at speed between random points on the inner 70% of the platform (`BotBrain.cruise`). Faster bots with higher skill.
- **Theme:** needs the synthwave mountains, so a non-synth theme switches to cyberpunk 6 in this mode.
- **Shadows:** the shadow area (90 m across) follows the watched car, because one shadow map cannot cover 280 m sharply.

## How it is wired

- Menu (`index.html`, `src/menu.ts`): mode buttons above Play (click, or Left/Right, A/D). The choice is remembered and Play opens `game.html?mode=blur`.
- `src/game/mode.ts`: mode list, URL read, arena sizes.
- `src/main.ts`: `const BLUR` switches the grid, the platform visual (`createGlassArena`), spawns, falls, rounds, HUD, bots and shadow follow.

## Clear platform (decided 2026-11-23)

The platform is fully transparent by default: only the glowing outline along the edge shows (and the car shadows on the invisible floor). Settings panel, Blur, "Platform look": the switch **Clear platform (outline only)** (on by default; off = the tinted glass with grid lines from the visual panel), plus outline color, brightness, line width, glow reach, glow strength, pulse, and surface haze (0 = invisible). All apply live and are saved with the Blur settings (`blurClearPlatform`, `blurOutline*`, `blurSurfaceHaze`). Shader: the `uClear` branch in `src/render/glassArena.ts`.

## Bowl platform (built 2026-11-23)

A second platform shape for Blur mode (Settings, Blur platform, **Platform shape**: square or bowl). The bowl is round: a flat bottom, a smooth S-curved wall rising to a flat ring track around the edge, and an open edge outside the track (fall off it like any edge).

- **Sizes** (rebuild + restart): diameter = Platform size (280 m), flat track width 24 m, track height above the floor 14 m, flat bottom radius 45 m (`blurBowlTrack`, `blurBowlDepth`, `blurBowlFloor`).
- **Floor rule:** still a rule, not a collider. `TileGrid.bowl` makes `heightAt`/`gradAt` return the bowl's surface; `CarController.resolveGround` rests the car on that height and removes only the speed into the surface, so gravity rolls cars down the wall and they climb it under throttle. While on the bowl the velocity is kept exactly along the surface (no free speed from walls), and the car sticks over gentle crests (a jump still takes off). Flat ground behaves exactly as before.
- **Feel:** the car tilts with the slope (visual only, separate from the edge lean so walls don't throw edge sparks). Tumbling off the edge uses a bowl-shaped triangle-mesh collider (`TumbleFloor.syncBowl`).
- **Everything else follows the floor height** through `src/game/ground.ts` (`groundAt`): spawns drop 8 m above the local floor, skid marks, smoke, sparks, shots (they skim up the walls), pickups, traps, storm domes, particles, and the camera (never below the floor). Car reflections show everywhere on the bowl: the car is mirrored across the surface right under it (flat bottom, wall slope or track; `Racer.mirrorAcross`). Tire effects and reflections allow for the car size when they check whether a car is on the floor (fixed 2026-11-26: a fixed 0.6 m limit hid tire effects on big cars). On the wall, tire marks, smoke and sparks only come from a drift (gravity slides the car sideways there all the time); on the flat bottom and the track also from a hard brake or a slide, as on the square platform.
- **Look:** clear (outline only) shows the round outline plus **bowl guide lines** (a line at the lip where the wall meets the track and 4 height rings up the wall; brightness `blurBowlGuides`, default 1, 0 = none). The glass look shows the curve through its grid lines.

## Blur themes and per-theme settings (decided 2026-11-24)

Blur mode has its own theme list: cyberpunk 3-6 and **cyberpunk 7** (called "new blur" until 2026-11-26; Settings, Look, Theme; stored as `newblur` so saves are kept, never offered in Color Tiles).

- **New blur** = the Color Tiles cyberpunk 6 look + the Blur platforms. It works exactly like cyberpunk 6 (same scenery, bloom, color grade, reflections, neon tire trails, edge sparks, speed effects, camera feel, retro cars; `C6()` in `src/render/theme.ts`). The first time it is opened it copies the values saved in **Color Tiles** (its visual panel and camera, not Blur's); after that it is fully independent. Its platforms are Blur's: the flat transparent platform (the default) and the bowl, switched with Platform shape.
- **Every Blur theme keeps its own copy of everything it can tune:** the whole visual panel (sky, sun, mountains, floor, haze, bloom, grade, reflections, tire and edge effects, speed effects, camera, glass) in `lookByTheme` (`src/ui/visualPanel.ts`, saved as `car-color-tiles-visual-themes-blur`), and the Blur platform + Platform look settings in `blurThemeSaves` (`switchTheme` + `THEME_KEYS` in `src/game/settings.ts`). Switching themes stores the old theme's values and brings back the new theme's. The first switch gives each cyberpunk theme a copy of the look they shared until then.
- Shared by all themes (gameplay): power-ups, bots, driving, collisions, touch controls.
- Color Tiles is not affected: its themes and saves work as before.

## Cyberpunk 7: plain drive, no combat (decided 2026-11-26)

Cyberpunk 7 is being turned into its own experience, step by step. Step 1: everything from the combat step is switched off for this theme only: no power-ups or pickups, no health or wrecks, no bots, no match timer, no points, no leaderboard or results screen, and no FIRE/BACK/NEXT touch buttons. Just your car on the platform; a fall drops you back in after the respawn delay. The settings panel hides the Power-ups and Bots sections while it is picked. Cyberpunk 3-6 in Blur mode keep the combat. (Since then the cyberpunk 7 power-ups are being designed: `docs/mechanics/08_c7_powerups.md`; the pickup cards are back there for review.) The code is untouched, only switched off: `combatOn()` / `fighting` in `src/main.ts` (set at each restart; a theme switch rebuilds the cars and restarts).

## Settings per mode (decided 2026-11-21)

The settings, gameplay and visual panels (including the camera) save separately for each mode, so tuning Blur never changes Color Tiles and the other way round. Color Tiles keeps the original save names; Blur saves under the same names with `-blur` added (`storageKey()` in `src/game/mode.ts`). Until Blur has saved anything, it starts from a copy of the Color Tiles values. Global on purpose: sound volume/mute and the last mode picked on the menu. The Poki build ignores saves entirely (fixed values in `src/pokiConfig.ts`, shared by both modes for now).

## What the panels show in Blur mode (2026-11-21)

Tile-only settings are left out in Blur; Color Tiles is unchanged.

- **Removed:** the whole gameplay (difficulty) panel; in Settings: Timers + show timer, Tile colors, the tile Platform section, Shrinking, Bots respawn, "When eliminated" camera; in Visual: the tile groups (cyberpunk 2/3 tiles, tile colors, cyberpunk 4 platform, cyberpunk 5/6 glass tiles). Theme only offers cyberpunk 3-6 (the ones with mountains). The debug readout drops the round lines.
- **Added to Settings, "Blur platform":** platform size across (`blurSize`, default 280 m, rebuilds and restarts), drop-in area around the middle (`blurSpawnRadius`, 30 m), respawn delay after a fall (`blurRespawnDelay`, 1 s), bot cruise speed as a share of top speed (`blurBotSpeed`, 0.55).
- **Added to Visual, "Blur glass platform":** glass color, opacity, sky reflection, grid line color/brightness/spacing/width, bright line every N and its brightness, edge rim color/brightness/width, edge glow reach, slab side color (the `GLASS` values in `src/render/glassArena.ts`, saved with the Blur visual settings).
- **Kept (apply to both modes):** Look (time of day, car shapes, shadows), touch controls, camera after a fall, driving, collisions, bots count/skill/mix, and the visual groups for sky, sun, mountains, floor, haze, bloom, reflections, color grade, tire effects, edge sparks, speed effects and camera.

Note: the platform size can be set larger than the space inside the mountains (2 x mountain distance across); the glass then runs into the mountains.

## Step 2: power-up combat (built 2026-11-21)

Pickups, 8 power-ups, health and wrecks, points and a timed match: see `docs/mechanics/07_blur_combat.md`. Code: `src/game/combat.ts` (rules + bot combat brain), `src/render/combatFx.ts` (visuals), `src/ui/blurHud.ts` (HUD + results), sounds in `src/audio/sfx.ts`, keys in `src/game/input.ts` (E/R/Q) and touch buttons in `src/game/touchInput.ts`.
