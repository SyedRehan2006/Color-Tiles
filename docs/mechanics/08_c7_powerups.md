# Cyberpunk 7: power-ups

A new power-up system for the cyberpunk 7 theme in Blur mode, designed one step at a time with the user (started 2026-11-26). Cyberpunk 3-6 keep the existing combat (`docs/mechanics/07_blur_combat.md`) untouched. Code from that combat can be reused where it fits.

Process for every step: stop, think, research, design, implement, test, finalise.

1. **Look:** how pickups and carried power-ups look ← in progress
2. **What each power-up does:** the list and their properties
3. **Balancing:** how many are on the platform and carried at once, which kinds appear more often
4. **Effects:** each power-up's own visual style and effects when picked up, used, hitting

No bots for now (added later). Cyberpunk 7 is a solo drive on the platform until then.

## Step 1: look

### Research (genre references)

- **Mystery box** (Mario Kart): every pickup looks the same, the item is random. Surprise and catch-up, but no route choice.
- **Known glowing icons** (Blur): color and symbol show what the pickup gives, readable from far, you pick your target.
- **Floor pads** (Wipeout): pads in the track floor. Clean, but flat and hard to see from far.
- **Glowing pads and orbs** (Rocket League boost): extremely simple shapes read in a split second.

Our constraints: a 280 m open arena (pickups must read from about 100 m and on the bowl wall), a neon synthwave look on glass, and under a second to read a pickup at 40 m/s, so color carries most of it and the symbol comes second.

### Decided (2026-11-26)

- **Known pickups:** each pickup shows which power-up it gives (color + symbol). Players choose their route.
- **Floating cards:** the card style from cyberpunk 3-6 is the starting point: a see-through glowing card in the power-up's color, white symbol and name, always facing the camera, with a light beam and a ring on the floor (`src/render/powerCards.ts`, `src/render/combatFx.ts`).
- **HUD:** the carried power-ups show as the same cards, so there is one look to learn.

### Built for review (2026-11-26)

The existing cards are in cyberpunk 7 so the user can judge them in the arena: pickups spread over the platform (drive through to take one, up to 3 carried, a taken pickup comes back after the respawn time), and the HUD shows only the 3 slots with Q to cycle. No firing, health, timer, points or leaderboard; no touch buttons for it yet. The 8 cards are the old stand-ins until step 2. Settings, Power-ups: pickup count, respawn time and card size show in cyberpunk 7 (the fight settings stay hidden). Code: `cardsOnly` / `combatRun` in `src/main.ts`, `BlurHud.setSlotsOnly`.

### Card only (decided 2026-11-26)

In cyberpunk 7 the pickup is just the floating card: no light beam, no halo behind it, no floor ring, no rising sparkles (`CombatFx.plainCards`). Cyberpunk 3-6 keep them.

### Card look settings (2026-11-26)

Settings, **Pickup cards** (live, each Blur theme keeps its own): height above the floor (3 m), width stretch (1), height stretch (1), brightness (1; above 1 glows with bloom), opacity (1), bob (0.22 m), sway (1). The card size (Power-ups, 1) is per theme too and also sets how close you must drive to take a card.

### Test art switch (dev only, 2026-11-26)

To compare looks, Settings, Power-ups, **Pickup card art (dev only)**: "ours" (our cards) or "test images" (local reference images the user supplied, in `dev-art/powerups/`, one per power-up kind). Only for looking: `dev-art/` is git-ignored, and the switch only works on the dev server (`import.meta.env.DEV`), so these images are never committed, pushed or in any build. They are another game's art and must not ship. Code: `testArt()` in `src/render/powerCards.ts`.

### Open

- What to change on the cards for cyberpunk 7 (after seeing them in the arena).
- The symbols and colors follow from the power-up list in step 2.

## Power-ups, one at a time (from 2026-11-27)

The cards from step 1 stay until the user's own card designs are ready. Each power-up goes through: pick it, give it properties and functionality, decide what it does, then its pickup and use effects. Code: `src/game/c7Powers.ts` (separate from the cyberpunk 3-6 combat). Cards not built yet stay in their slot when fired.

### 1. Boost (the Surge card for now)

Decided 2026-11-27:
- **Push:** a strong burst to above top speed, then the extra speed fades out.
- **E and R** both boost (no backward version).
- **Works in the air:** pushes along the heading (fly farther off a jump or the bowl wall).
- **A second boost while one runs** starts it over at full strength (no stacking, so two boosts can't send you twice as fast).

Values (Settings, Boost (cyberpunk 7), live): peak speed 1.5x top speed (top speed is 60 m/s), burst 0.35 s, burst strength 120 m/s^2 (normal acceleration is 40), fade 1.5 s. During the fade the controller's top speed is raised (`CarController.topBoost`) and eases back to normal; in the air the boost caps the speed itself.

Status: functionality built and playtested (feels good, 2026-12-02). Touch has no use button yet.

#### Boost effects (built 2026-12-02, to compare)

Ideas were offered per moment; the user picked these to try, each with its own on/off switch so they can be compared:

- **Pickup** (any card, appearance panel, "Pickup effects (cyberpunk 7)", saved per theme): card burst (the existing grow, fade and sparks), a color ring pulsing out around the car, a soft flash of the card's color at the screen edges.
- **Use** (settings panel, Boost section): exhaust flare (neon particles thrown back from the car), shock ring (a ring spreading over the floor behind the car, tilted with the bowl wall), camera punch (thrown back 18% and the view widens up to 12 degrees, settling over 0.45 s), screen pulse (a quick burst of radial blur and color split, 0.35 s).
- **During** (settings panel): light trails (two camera-facing neon ribbons from the tail lights, 0.55 s long), afterimages (glowing see-through copies of the car every 0.05 s, fading over 0.3 s), stronger speed effects (more blur and speed lines with the boost), car glow (the car's own neon lines and stripes lean toward the boost color).
- **End:** trails, afterimages and glow fade out with the boost.
- **Pickup, after testing (2026-12-02):** card burst and the ring around the car removed; a taken card just vanishes. Kept: the screen edge flash, with sliders in the appearance panel: strength (0.85), fade time (0.42 s), reach from the edges (140 px), solid edge band (30 px).
- **Use and during, after testing (2026-12-02):** all removed (flare, shock ring, camera punch, screen pulse, trails, afterimages, stronger speed effects, car glow), code included. The user wants a different effect for using the boost; to be designed next.
- **Pickup energy aura (built 2026-12-02, from the user's reference screenshots):** when a car takes a card it soaks up the card's energy for about a second. Parts, each with a switch and sliders in the appearance panel (saved per theme): flare (a burst of light and a short column where the card was, 0.3 s), energy shell (a 6% bigger copy of the car glowing at its edges, a fresnel / rim-light shader), tint (the car washed in the card's color, the shell's inner fill), wisps (soft glowing energy streaming back off the car), floor glow (the floor under the car lit in the card's color). Shared: aura length (1 s) and flicker. The edge flash stays. Not built: the held cards shown floating next to the car (the reference game's HUD; maybe later).
- **Energy aura, after testing (2026-12-02):** the user didn't like the full aura. Removed (code included): flare, energy shell, wisps, floor glow. Kept: the screen edge flash and the car tint (the car washed in the card's color; sliders: tint amount, how long, flicker). The user's tuned values stay in their saved settings (flash strength 0.5, solid edge band 200 px, tint 0.5 s).
- **Effect colors match the card (2026-12-02):** the effects used the fixed code color of each power-up, which didn't match custom card art. Now the color is read from the card art itself: the average of its colored pixels, leaving out white, grey and see-through parts (`cardColor` in `src/render/powerCards.ts`, cached per art). The tint is mixed over the car's paint instead of added, so a red car under a green card really turns green, not white-ish.
- **Boost use effects, second try (2026-12-02, the user's design):** the moment you press E: (1) an FOV kick, the view widens fast (14 degrees in 0.08 s) and eases back (0.5 s); separate from the speed FOV kick; (2) the pickup edge flash in reverse: the same soft inset glow in the boost card's color starts so wide it covers the middle of the screen, pulls back out to the edges and fades there (0.45 s, strength 0.5, reach 140 px, solid edge band 200 px). A first version (a ring spreading from the car) was replaced the same day: it didn't look like the pickup flash. (3) a slight camera shake (strength 0.5, dying down over 0.35 s), on top of the speed shake. Appearance panel, "Boost effects (cyberpunk 7)", saved per theme (`boostfx`). Only for your own car.
- **Nitrous beams (built 2026-12-02, the user's idea):** while the boost runs, a glowing beam comes out of each tail light, pointing straight back like a nitrous jet (fixed to the car, not trails left behind). Longest during the burst, shrinking as the boost fades, snapping on fast and with a flicker so the two beams never move together. Each is a soft cone in the boost card's color with a white-hot core near the light, plus a glow ball on the light, drawn additive. Shown on every boosting car (bots later too). Appearance panel, Boost effects: on/off, length at full boost (3.5 m), width (0.16 m), brightness (1.5), flicker (0.35), white-hot core (0.6), glow at the lights (0.7 m). Tail light spots come from the car models (`userData.tailLights` in `retroCars.ts`). Code: `C7Fx.setBoost` / `updateBeams`.
- **Nitrous beams, after testing (2026-12-02):** the glow balls at the tail lights removed (code and slider). The beams now bend: each is a tube rebuilt every frame, its start fixed on the light and each piece further back pointing where the car's tail pointed a little longer ago, so the tip lags behind turns and drifts and the beam curves. Slider **Beam bend in turns** (0.3 s of lag at the tip; 0 = straight).
- **Beam sparks (built 2026-12-02, picked from the beam ideas):** small glowing dots thrown off along each beam (more near the light), in the card's color with some nearly white, white-hot in the middle. Each keeps part of the car's speed so it falls behind, is thrown back along the beam with a random scatter, slows down, sinks a little, twinkles, shrinks and fades. One pooled particle system for all cars (600 max, one draw call), additive. Appearance panel, Boost effects: on/off, sparks per second per beam (60), life (0.45 s), size (0.12 m), scatter (2 m/s), how much of the car's speed they keep (0.7). Code: `Sparks` and `C7Fx.spawnSparks`. Other beam ideas not picked yet: two-layer beam, energy flowing back, color fade along the beam, tip breaking up, floor glow and reflection, tail lights taking the card color, ignition overshoot, sputter out, length following speed.
- **Beams and sparks too cartoonish (2026-12-02):** next to the sharp low-poly world (mountains with hard edges and glowing lines) the soft flickering cones and round dots looked cartoonish. Reference: NFS tail-light streaks: hair-thin, crisp, steady, long, in the tail lights' own red, left behind along the path, with the softness only in the road's reflection.
- **Light trails (built 2026-12-02, replacing the beams):** decided: trails left behind (not fixed on the car), red even without a boost, the card's color while boosting, no wind streaks. Every car leaves a thin camera-facing ribbon from each tail light along the path the light took (like a Unity TrailRenderer): a hard-edged bright core with a slight white-hot center and only a faint glow at its sides, tapering and fading toward the end. Shows above a minimum speed (fades out when slow). While boosting, new trail points take the card's color (back to red near the end of the fade) and the trail gets brighter and longer, so a boost leaves a colored section behind in the red. A respawn starts the trail over. Appearance panel, Boost effects: on/off, length (0.35 s of path, about 21 m at top speed), core width (0.05 m), glow at the sides (0.3), brightness (1.6), shows above (15 m/s), longer while boosting (1.6x), brighter while boosting (1.6x). The beam code and sliders are removed. Sparks stay (now from the tail lights while boosting) but are off by default; redoing them as sharp shards is open. Not built: the trails' reflection in the glass floor. Code: `C7Fx.updateTrails` / `buildTrail`.
- **Trails only while boosting (2026-12-02):** the always-on red trail removed. The trail now appears only during a boost, in the card's color: full for most of the boost, dimming over its last part, and the laid trail drains away behind the car after it ends. The "longer / brighter while boosting" sliders went with it; their effect is folded into the defaults (length 0.55 s, brightness 2.5).
- **Boost sparks removed (2026-12-02):** code and sliders gone. To be looked at again later (idea: sharp shards or streaks instead of round dots, to fit the low-poly world).
- Not picked: whoosh sound, card flying to the HUD, engine pitch, a release puff.

Color: the boost card's color (cyan). The screen pulse and stronger speed effects need Speed effects on (appearance panel). Code: `src/render/c7Fx.ts`, `C7Powers.level()` and `fired`, `ChaseCamera.punch`, `CombatFx.takeBurst`; settings `c7Fx*`, fx params `pickupfx`.

### 2. Darts

**Reference (2026-12-05):** Blur's Bolt (the wiki itself blocks automated reading; from search results quoting it): 3 straight, fast shots per pickup, one per press, forward or backward (hold back); the icon shows the shots left; each hit does a little damage and makes the car slow down and swerve; bolts can shoot down mines and incoming homing missiles; mods add a 4th shot (Overbolt) or fire all 3 at once (Scatter Shot).

**Our cyberpunk 3-6 Darts before this:** one press fires all 3 automatically (0.12 s apart), 75 m/s plus the car's speed, about 80-100 m range, 10 damage of 100 plus a small shove, can't shoot anything down.

**Decided (2026-12-05):**
- One dart per press, like Blur: E forward, R backward. A card holds 3; the HUD card shows how many are left; the card leaves the slot after its last dart.
- No health in cyberpunk 7, so a hit is a driving reaction, the same idea as Blur, depending on the hit car's state:
  - every hit: loses 30% of its forward speed and shivers (a fast wobble of the heading, 0.4 s);
  - hit from the side: also knocked sideways (8 m/s, the way the dart flew);
  - spun out (9 rad/s fading over 0.9 s, no control and little grip while it lasts, a running boost ends) when hit from the side while fast (above 0.6x top speed), while drifting, in the air, or hit again within 1.5 s.
- Straight shots that skim the floor (up the bowl walls too), 75 m/s plus the shooter's speed, 90 m range, 0.15 s before the next dart.
- Test targets until bots come: 2 parked cars and 2 slow drivers (0.35x top speed) that never attack and don't take cards.
- No effects yet for firing or for hits (to be designed later); only the shared pickup effect. The dart in flight uses the plain dart model from cyberpunk 3-6 so it can be seen.

All values in the power-up panel, Darts card (dev only): firing, hit reaction, test targets (changing the number of cars restarts the match). Code: `C7Powers.fire` / `shootDart` / `updateDarts` / `hit`, `CarController.spinOut` / `shiver`, `CombatFx.extraShots`, `Combat.playerPickupsOnly`, `BlurHud.dartsLeft`, settings `c7Dart*`, `c7Dummies`, `c7Drivers`, `c7DriverSpeed`.

**Aiming fixes (2026-12-06):** darts felt hard to aim. Causes found: the model was tiny (0.18 m thick) and fast, so you couldn't see where a shot went; a fast dart could step past a car between two physics checks (2.3 m per tick at 135 m/s); and it left along the car's nose plus the car's velocity, so in a drift it went somewhere between the nose and the travel direction. The hit area itself was already wider than the car. Changes: dart model 2.3x bigger (setting, looks only); hit test is now swept (closest approach during the tick, relative to the moving car); aimed along the way the car travels (setting 0..1, 1 = travel; barely moving or reversing = the nose) and flies straight along that aim at dart speed plus the car's speed along it; range is now exact. Parked idea: light aim assist (a narrow cone that snaps the aim to a car).

**Camera aim, to compare (2026-12-06):** a toggle on the Darts card, "Aim where the camera looks" (off by default). On: your darts fly along the camera's look direction, flat along the floor (R = the opposite way), so they head for the middle of the screen; orbiting the camera with the mouse moves the aim too. Off: the car aim above (nose to travel, c7DartAim). Bots always use the car aim. Pick one after playtesting and remove the other.

**Dart look, to compare (2026-12-06):** the plain box looked like a cuboid bullet. A "Dart look" drop-down on the Darts card picks between five looks, all in the darts card's own color (no yellow), drawn by `src/render/c7Darts.ts`: tracer (a long thin streak, white-hot head fading to nothing, like the boost trails), shard (a long faceted crystal with glowing edges, drawn with the mountains' edge shader), chevron (a flat glowing ">" lying on its back), dashes (four short sharp dashes flying as one), and shard + tracer (the crystal with a thinner tracer behind it; the default). The streaks face the camera, follow the floor up the bowl walls, never reach back past where the dart was fired, and are drawn a little past the last physics tick so they move smoothly. Dart size scales every look. This is only how the dart looks in flight, not a firing or hit effect. Pick one after playtesting and remove the rest.

**Tracer tail ring (2026-12-06):** the user liked the tracer but not a white ring at its back end. Cause: right after firing, the whole streak (white-hot part included) was squeezed into the short distance the dart had flown, a short bright blob the glow rounded into a ring, sitting just behind the previous dart's streak. Fix: a young dart shows only the front of its full-length streak, cut where it was fired. It also fades in as it grows (dim when fired, full once the streak is full length), so the short bright front piece doesn't glow into a spot either. The ring stayed (a small white tick travelling at the tail of every dart). Real cause: the tail fade is pow(1 - along, 1.3) in the shader; with anti-aliasing, pixels just past the end get along slightly above 1, and pow of a negative number is undefined on GPUs (NaN), which showed bright and glowed. Fixed by clamping to 0 (same fix in the boost trail shader's side glow).

**Twin tails (2026-12-06):** the user liked the tracer and wanted more life: one head that splits into two tails moving around it. Two ways offered: the pair spinning as one piece, or the tails winding around each other like a twisted rope; the user picked the rope. New look "twin tails" (now the default): one white-hot head, two thin tails (0.07 m x size) that split over the first 30% of the length and wind around the flight line half a turn apart, 1.5 turns along the tails, the spiral rolling 1.5 turns per second, 0.35 m out from the line; same fade and pink as the tracer, same length (4 m x size). The dart itself still flies straight. Turns, roll and spread are sliders on the Darts card. The plain tracer stays in the drop-down to compare. Then (user): it split too early, wanted a longer single front first. Now the first 30% of the length is one single head, then the tails open out over the next 20% (slider "single head before splitting").

#### Darts effects

**Impact sparks (2026-12-06):** the user asked for sparks where a dart hits a car, and where it hits the platform; particles in the card's color, not cube shaped. Darts skim the floor and never touch it in flight, so "hits the platform" = where a dart ends its flight (out of range): it ends in the floor there. Each spark is a thin streak of light stretched along the way it flies (sharp like the rest of the world, not a round dot, which looked cartoonish on the boost), white-hot when new, fading to the card color, falling with gravity and skipping off the floor. Car hit: 26 sparks thrown back off the car and up, placed on the car's body (the closest point, pulled in to its footprint). Floor: 14 sparks skidding on forward and up. Speed 14 m/s, life 0.45 s, width 0.05 m, streak 0.03 s x speed, gravity 22, brightness 2.2. All on the Darts card ("Effects: sparks"), saved with the look like the boost effects (`dartfx` in fxParams.ts). One mesh for all sparks (up to 600). The user tuned the spark values in the browser; to be baked as defaults when darts are finalised.

**Firing feedback (2026-12-06):** ideas offered: muzzle flash, recoil, camera kick, HUD pop, muzzle sparks, sound, edge flash (skipped: pickup and boost already use it, three in a row would be noisy), phone vibration (later). Kept small and short since you fire three in a row. The user picked four, each with an on/off on the Darts card ("Effects: when you fire", saved with the look): (1) muzzle flash: a sharp star of light (4 long thin rays, 4 shorter, a hot core) at the nose, card color, white in the middle, 1.8 m, 0.09 s, a different angle each shot, rides with the car; (2) recoil: the car's body kicks back 0.15 m and tips nose up 2.5 degrees around the rear wheels, 0.2 s, looks only (`Racer.recoilBack/recoilPitch`), a backward shot tips it the other way, every car that fires; (3) camera kick: the camera pushed straight back 0.3 m once and settling, 0.18 s, you only (a single push, unlike the boost's rumble); (4) HUD pop: the darts card in use flashes and pops, its count badge bumps. (A pointed head was tried first by mistake and undone.)

Open: whether darts can shoot down other power-ups (traps, missiles) once those exist; bots using darts.

## Power-up tuning panel (dev only, 2026-12-05)

Until all power-ups are done, their values live in their own panel instead of the appearance and settings panels. A column of cards on the left under the debug readout (dev server only, cyberpunk 7 only): first a **Pickup** card (the pickup effect is the same for every power-up, only the color changes: edge flash and car tint), then one card per power-up in its card art. Unbuilt power-ups are dimmed and say "Not built yet". Clicking a card opens its panel (click again or Esc to close).

- **Boost** panel: how it drives (peak speed, burst time, burst strength, fade time; moved from Settings), when you press E (FOV kick, camera shake, flash to the edges; moved from the appearance panel), light trails while boosting (moved from the appearance panel).
- **Pickup** panel: screen edge flash and car tint (moved from the appearance panel).

Saving is unchanged: effect values are saved with the look (per theme), the boost behaviour with the settings. The appearance panel keeps Camera (cyberpunk 7). Code: `src/ui/powerPanel.ts` (`PowerPanel`, created in `main.ts` only when `import.meta.env.DEV`); `saveVisualConfig` in `visualPanel.ts`.

**Boost finalised (2026-12-05):** the user's browser values are final and are now the defaults: FOV kick 6 degrees (0.25 s in, 1 s back), camera shake 3 for 0.35 s, flash to the edges strength 0.45, 0.3 s, reach 320 px, edge band 58 px; trails 0.55 s, 0.05 m, glow 0.3, brightness 2.5, above 15 m/s; driving unchanged (1.5x, 0.35 s, 120 m/s², 1.5 s). Pickup effect too: flash strength 1, fade 0.42 s, reach 140 px, edge band 200 px; tint 0.35 for 0.5 s, flicker 0.25. Full browser save: `docs/saved-values/2026-12-05.json` (contains old leftover keys from removed effects; ignore those).

## Camera: no pull-away at speed (cyberpunk 7, 2026-12-02)

The car seemed to drive away from the camera when accelerating and come back when slowing, even with the speed FOV kick off. Cause: the chase camera's position smoothing (`positionFollow: 8`) lags behind its spot by about speed / 8 (7.5 m extra at top speed, on top of the 10 m distance). Not an FOV change. Fix, cyberpunk 7 only: appearance panel, "Camera (cyberpunk 7)", **Camera pulls back at speed**: 0 (default) = the car stays the same distance away at any speed (the camera is carried along with the car's movement; turns, bumps and jumps stay smoothed), 1 = the old pull-away. Other themes keep the old camera.

Changed the same day: the slider became a switch plus controls. **Camera pulls back at speed** (off by default = fixed distance). On: the camera pulls back by **Pull-back distance at top speed** (5 m at 60 m/s, more during a boost, up to 1.6x), smoothed by **Pull-back smoothness** (0.6 s to catch up with the speed; higher = softer). The pull-back is its own smoothed distance, not the old lag, so it is controlled and never jerky. Code: `ChaseCamera.carryWithCar` + `extraDistance`, `pullNow` in `main.ts`, params `c7cam` (saved per theme).
