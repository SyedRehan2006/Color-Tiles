# Blur mode: power-up combat (step 2)

Decided with the user on 2026-11-21. The core loop of Blur-style power-up racing (pickups, three slots you cycle, attacks you can fire forward or backward, counter-play, health and wrecks, points), moved onto our open glass arena. Our own names, icons, sounds and look: nothing is copied from Blur. The driving feel stays ours: drift, jump and the deadly edge are the heart of it, and most power-ups exist to knock rivals around and off the platform.

## Match

- **Win rule:** a timed match (default 3:00, setting `blurMatchTime`). Most points when the timer runs out wins. Ties go to more wrecks + knock-offs, then the player.
- **Health:** 100 per car. Hits cost health; at 0 the car is **wrecked** (explodes, drops back in after the respawn delay with full health and empty slots).
- **Edge:** falling off still happens and still feels the same (tumble, slow-mo). It costs points unless a rival pushed you, in which case the rival scores a knock-off.

## Points (our version of Blur's fans)

| Event | Points |
| --- | --- |
| Damage dealt | 1 per health point |
| Wreck a rival | +100 |
| Knock-off (a rival falls within 5 s of your last hit on it) | +150 |
| Drift | +8 per second drifting |
| Big air (land after 0.6 s or more in the air) | +15 |
| Fall off by yourself | -50 (never below 0) |

## Pickups

- Glowing pickups spread over the glass (default 30, setting `blurPickupCount`). Each shows the color of the power-up it gives. Taken pickups come back after 6 s (setting `blurPickupRespawn`) with a new random power-up.
- A car carries up to **3**. With full slots you drive through pickups without taking them.
- Weights: Surge 16, Darts 16, Seeker 14, Pulse 14, Trap 14, Barrier 12, Patch 8, Storm 6.

## Pickup look (2026-11-24)

Each pickup is a **card**: a glowing, see-through rounded card in the power-up's color with a bold white symbol and the name (our own symbols, drawn in code in `src/render/powerCards.ts`; style inspired by the genre's glowing icon cards, nothing copied from Blur's art). In the world the card floats 3 m up (3.3 m tall), always turns toward the camera with a slow sway and bob, and has a soft halo, a light beam and a ring on the floor so it can be spotted from far away; sparkles rise from the ring. It pops in with an overshoot when it comes back and bursts (scale up, fade, sparks) when taken. The HUD slots show the same cards; the selected one is lifted and glows. Settings, Power-ups, **Pickup card size** scales the card and how close you must drive to take it (`blurPickupSize`).

Card colors and symbols: Surge cyan (arrow with speed streaks), Seeker red (reticle), Pulse purple (core with rings), Darts orange (three bolts), Trap yellow (spiked mine), Storm blue (lightning bolt), Barrier green (hexagon shield), Patch pink (repair cross).

## Power-ups

| Ours | Role | Forward (E) | Backward (R) |
| --- | --- | --- | --- |
| **Surge** | Boost | Speed burst: up to 1.5x top speed for 0.9 s | Air brake: speed drops to a quarter |
| **Seeker** | Homing shot | Locks the nearest car in front (70° cone, 90 m), homes in at 42 m/s; on hit 30 damage, the car flips up (spin) and is thrown sideways | Same, at the nearest car behind |
| **Pulse** | Shockwave | After 0.35 s: a 13 m blast around you. Shoves cars away (up to 26 m/s), up to 22 damage, destroys enemy shots and traps in range (counter to Seeker / Darts / Trap) | Same |
| **Darts** | 3 quick shots | 3 straight shots 0.12 s apart at 75 m/s, 10 damage and a small shove each | Same, backward |
| **Trap** | Mine | Thrown 18 m ahead | Dropped behind you. Arms after 0.6 s, lasts 25 s, at most 3 per car; on hit 30 damage and the car is thrown up. Shots that hit a trap destroy it (a trap behind you blocks a Seeker) |
| **Storm** | Hazard on the leader | 3 electric domes appear ahead of the points leader (you skip yourself if you lead). They warn for 0.8 s, then for 3.5 s any car inside takes 25 damage and is stunned for 1.2 s (no control) | Same |
| **Barrier** | Shield | 5 s: blocks all damage, knock-backs drop to 25% | Same |
| **Patch** | Repair | +50 health | Same |

Damage and knock-back have multipliers in the settings panel (`blurDamage`, `blurKnock`).

## Controls

- **E** fire forward, **R** fire backward, **Q** cycle to the next slot. The selected slot is the one that fires.
- Touch: FIRE, BACK and NEXT buttons next to jump/drift (Blur mode only).

## Bots

Same DriveInput and controller as before. Each bot thinks every 0.25-0.9 s (faster with skill):
- With free slots it heads for a nearby pickup; with an attack it heads for a rival.
- Seeker/Darts when a rival is in front (or behind, for backward fire), Pulse when a rival is within 9 m or a shot is coming, Trap when a rival is close behind, Storm when it is not the leader, Barrier when hurt or a shot is coming, Patch below 60 health, Surge on a clear straight.

## HUD

Top: timer and your points with your place. Right: top 5 leaderboard. Bottom: health bar and the 3 slots (the selected one lit) with key hints. Pop-up feed for points ("+100 WRECKED BLUE"). End: results table with Play Again.

## Not in this step (ideas for later)

Progression and unlocks (Blur had fans and mods), car health shown over other cars, power-up tuning per kind in a panel, an on-screen arrow at incoming shots.
