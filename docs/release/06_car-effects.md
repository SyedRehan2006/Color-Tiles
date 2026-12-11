# #5 Car Effects

Status: **designed** (2026-12-08). No code yet. Tuning happens in playtests.

The list item names "rotating tyres" and "car dash effects". This doc covers both, plus everything else that makes a car feel alive, so nothing is left loose. It also covers the podium cars from #4.

## What already exists (code reading 2026-12-08)

| Effect | Where | Notes |
| --- | --- | --- |
| Skid marks (glowing in the car's color, or dark rubber) | `render/tireFx.ts` | Drift / hard brake. **Only in the cyberpunk 5 theme**, so they are **off in the release theme** (cyberpunk 6) |
| Tyre smoke, slide sparks, landing puff | `render/tireFx.ts` | Same: cyberpunk 5 only |
| Edge dust + sparks when a car scrapes a tile edge, burst when it goes over | `render/edgeFx.ts` | All themes |
| Edge lean (a car tips toward the edge it hangs over), tumble when falling | `game/racer.ts` | All themes |
| Speed feel: blur, speed lines, FOV, camera roll, landing shake | `render/speedFx.ts`, `postFx.ts` | Cyberpunk 6 (the release theme) |
| Boost light trails, pickup flash | `render/c7Fx.ts` | Blur mode only |
| Engine hum | `audio/carAudio.ts` | Sound is #6 |

**Missing:**
- **The wheels never turn.** They are fixed meshes merged into the car (`retroCars.ts`). They neither roll with speed nor steer.
- **The body never moves on its own.** There is no lean in turns, no dip when braking, and no squash on landing.
- **No lights react:** brake lights don't flare, there are no headlight beams, and no exhaust effects.
- **Tyre effects are off** in the release theme.

## Proposal: effects, grouped

**A. Wheels ("rotating tyres")**
1. Wheels **spin** with the car's speed, backwards when reversing.
2. Front wheels **steer** with the input.
3. While drifting or doing a handbrake turn, the rear wheels spin faster than the car moves (wheelspin look).
4. In the air, the wheels keep spinning and slowly slow down.
5. Optional: **motion blur on the wheels at speed** (a blurred rim texture swapped in), the cheap trick racing games use.

**B. Body motion (no physics change, purely visual)**
1. **Body roll** in turns and drifts (leans outward).
2. **Pitch:** the nose lifts when accelerating and dips when braking.
3. **Jump:** squash before take-off, stretch in the air, squash + bounce on landing. Arcade/juicy, Rocket League style.
4. **Idle shake** while the engine runs (subtle; nice on the podium and in the menu).

**C. Lights**
1. Brake lights flare when braking or reversing.
2. Headlights get a soft glow cone on the floor (cheap: a textured decal, not a real light).
3. Underglow in the car's color (fits the neon world, and makes each car readable from above).

**D. Tyre and trail effects** (turn the existing ones on for the release theme)
1. Skid marks + smoke when drifting (exists, needs enabling and tuning in cyberpunk 6).
2. Light trails from the tail lights at high speed (Tron-like streaks in the car's color).
3. Landing puff/ring when coming down from a jump.
4. Exhaust: small flame pops on hard acceleration or gear shifts.

**E. "Dash effects": to clarify with the user**

Color Tiles has no dash/boost ability today. It could mean:
- (a) effects that make **driving fast** look exciting (speed lines, trails, wind streaks): partly exists;
- (b) a new **dash ability** (a short burst of speed with its own effect), which would be a gameplay change;
- (c) something else, e.g. the **dashboard** (an in-car view).

**F. Moments**
1. Respawn drop: a glowing beam/ring where the car will land, and a landing shockwave.
2. Elimination: the car's final fall gets a burst/flash in its color.
3. Winner: a hop, headlight flash and confetti (on the podium, #4).
4. Ghost look when cars overlap (exists, with collisions off).

## Decisions (2026-12-08)

**"Dash effects" = impact sparks when two cars hit each other.** When a red car and a green car collide, **glowing red and green sparks** burst out at the point of impact, each car throwing sparks in its own color.
- Hook: `resolveBumps()` in `game/bump.ts` already calls `onHit(a, b, closingSpeed)` for every hit above 1.5 m/s (used today for the bump sound in `main.ts`). The burst spawns at the contact point between the two cars.
- The amount, size and speed of the sparks scale with the impact speed: a gentle touch gives a few, a head-on hit a big burst.
- Uses the existing pooled `Particles` from `tireFx.ts`, the same as the edge sparks.
- Only happens with collisions on (the release config `pokiConfig.ts` has `collisions: true`).

**Chosen:**
- **A. Wheels: all of it.** Spin with speed, steer, wheelspin in drifts, keep spinning in the air, motion blur at speed.
- **B. Body motion: all of it, but stable and realistic, not extreme.** Small body roll, small pitch on accelerating and braking, gentle settle on landing (no cartoon squash and stretch), subtle idle shake.
- **C. Lights:** brake lights flare **yes**; headlight glow on the floor **yes**; underglow **no** (not needed).
- **D. Tyre and trails:**
  - skid marks + smoke: **yes** (already built; enable and tune for the release theme)
  - light trails from the tail lights: **try once**, keep only if it looks good
  - exhaust flame pops: **try once**, keep only if it looks good
  - landing ring after jumps: **no**
- **F. Moments: none** (no respawn marker, no elimination burst, no extra winner moment). The winner celebration on the podium (#4) is kept as a small hop, since the user only skipped the in-match moments; to confirm when the podium is built.

## Things that shape the build

- **Performance (#1):** every effect gets a place on the Low / Medium / High levels. Wheels and body motion cost almost nothing and stay on everywhere. Particles, trails and decals scale down or turn off on Low. The **tile colors stay most visible**: car effects must never hide or wash out the tiles (skid marks fade fast, smoke stays thin).
- **Multiplayer (#2, later):** effects must run from what every client knows about every car (position, speed, steer, drifting, grounded), not from the local player's input. So other players' cars look the same as yours. Most of the existing effects already work this way.
- **All 8 cars at once:** effects are pooled (no new objects while playing), as `tireFx.ts` already does. Only cars near the camera make particles.
- **LOD rule for cosmetic effects (decided 2026-12-11), strictly like Unity's LOD Group:** what a player owns always shows;
  the graphics level and the distance only decide how detailed it is. Every effect that can be a cosmetic (skid color,
  smoke, trails, sparks, boost flames...) gets a version per level: full (High), reduced (Medium), lite (Low), never "off"
  for the player's own car. Other cars step down with distance (full -> lite -> off). The garage preview always shows the
  full version. Each lite version is measured on the weakest test phone before shipping. Full rule and reasons:
  `10_monetization.md`, "Cosmetics on every graphics level".

## Who does what

- **Claude (code):** all effects, the quality-level wiring, and a dev panel to tune them (like the existing visual panel).
- **User:** judge the feel in playtests and tune the numbers in the panel. Optionally a reference video of how they want it to feel.

## Open questions

1. Skid mark look: glowing in the car's color, or dark rubber? (Tried in playtests.)
