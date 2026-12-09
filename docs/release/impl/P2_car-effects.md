# P2: Car effects

From: #5. Design doc: `docs/release/06_car-effects.md` (read its Decisions section). Release theme: **cyberpunk6** (`src/pokiConfig.ts`), with collisions on.

## Car facts (from the code)

- Car meshes: `src/render/retroCars.ts` `makeRetroCar()` for the neon themes (the release), `src/render/carModels.ts` for the others. The **front is -Z** (headlights at z ≈ -0.99, tail at +0.99). Wheels are 4 separate meshes at `±WHEEL_X, WHEEL_Y, ±WHEEL_Z` (radius `WHEEL_R` = 0.2), added straight to the car group. `tailMat` / `headMat` are **shared** by all cars. `userData.tailLights` holds the tail light positions.
- `src/game/racer.ts` owns the car's mesh and applies the edge lean (`leanPitch`, `leanRoll`) and tumbling to the mesh root.
- `src/game/carController.ts`: `grounded`, `drifting`, `slip`, `hardBraking`, `topBoost`; `update(input, dt)` reads a `DriveInput` (`throttle`, `steer`, `handbrake`, `jumpPressed`). The smoothed steer and throttle aren't stored publicly yet.
- `src/render/tireFx.ts`: skid marks, smoke, sparks, landing puff, pooled, with a `Particles` class. **Only enabled for cyberpunk 5** (`main.ts`: `tireFx.setEnabled(c5 && tirefx.enabled)`).
- `src/render/edgeFx.ts`: edge dust/sparks, all themes, reuses `Particles`, only for cars near the camera.
- `src/game/bump.ts`: `resolveBumps(racers, strength, onHit(a, b, closingSpeed))`, called for hits above 1.5 m/s. `main.ts` uses it for `sfx.bump`.
- Tunables live in `src/render/fxParams.ts` and are edited in the dev visual panel `src/ui/visualPanel.ts` (saved to localStorage; the release build uses baked values).

## What to build

Put the new per-car effect code in a new `src/render/carFx.ts` (and a new `carfx` params block in `fxParams.ts` with a panel section "Car effects" in `visualPanel.ts`). Every effect has an on/off switch and its key numbers in the panel.

**0. Car state for effects.** Store on `CarController` (public, read-only use): the smoothed steer (-1..1), the throttle (-1..1), forward speed (signed, m/s), and whether it's braking (throttle opposing motion) and reversing. Effects read only these + body velocity + grounded/drifting, so they'll also work for networked cars later.

**1. Wheels (A, all of it):**
- Restructure each wheel as `pivot (yaw) > wheel mesh (spin)` so steering and spin combine. Front pivots steer with the smoothed steer (max ~0.45 rad, tunable).
- Spin from forward speed: `angle += v * dt / (WHEEL_R * carScale)`, backwards in reverse.
- While drifting or handbraking, the rear wheels spin faster than the car moves (tunable multiplier).
- In the air they keep spinning and slow down gently.
- Motion blur at speed: at high speed swap the rim/spoke look for a blurred version (e.g. a semi-transparent disc with a radial blur texture, or fade the spokes and show a blur disc). Tunable threshold.
- Do the same for `carModels.ts` cars where wheels exist (simple spin is enough there).

**2. Body motion (B), stable and realistic, NOT cartoony:**
- Add a `body` group between the car root and the body parts (everything except the wheels) so the body can lean while the wheels stay planted.
- Roll outward in turns/drifts (from yaw rate × speed, capped small, e.g. ≤ 4°), pitch: nose up a little on acceleration, down on braking (≤ 2-3°), a gentle spring settle on landing (a small dip, no squash and stretch), and a very subtle idle vibration while the engine runs.
- Use a damped spring per axis so it's smooth at any frame rate (frame-rate independent).
- Must combine cleanly with the existing edge lean and tumbling in `racer.ts` (those act on the root; this acts on the body child). During a tumble, body motion is off.

**3. Lights (C):**
- **Brake lights flare** when braking or reversing (per-car material, so clone the tail material per car and add it to `userData.disposables`). Bright enough to bloom.
- **Headlight glow on the floor:** a soft additive decal (a ground quad with a cone/radial gradient texture) in front of each car, following its yaw, only while grounded over solid tiles. Low opacity, warm white, so it **never hides tile colors**.
- **No underglow** (decided).

**4. Tyres and trails (D):**
- **Turn the existing skid marks + smoke on for cyberpunk6** (and the other neon themes if it's just the theme check). Check marks sit correctly on the cyberpunk6 tiles (height, glass look), and retune defaults for this theme: shorter life and lower brightness so tiles stay clearly readable. Keep both looks (glowing car color / dark rubber) selectable; the choice is made in playtests.
- **Light trails from the tail lights at speed (TRY):** ribbon trails from `userData.tailLights`, in the tail-light red or car color (option), fading quickly, only above a speed. Behind a panel switch, **on by default in dev** so the user can judge it.
- **Exhaust flame pops (TRY):** small additive flame sprites at the exhausts (`±0.25, -0.1, 1.03`) on hard acceleration from low speed and on throttle lift at high speed. Behind a switch, on by default in dev.
- **No landing ring** (decided).

**5. Impact sparks ("dash effects"):**
- New burst in `carFx.ts` (reuse `Particles`): on every `resolveBumps` hit, spawn glowing sparks at the contact point between the two cars (midpoint along the line between them, at bumper height), **half in car A's color and half in car B's color**, thrown out sideways from the contact and upward.
- Count, speed and size scale with the closing speed (a gentle touch = a few, a head-on hit = a big burst). Tunable.
- Hook: one call added to the existing `resolveBumps` callback in `main.ts`.

**6. Moments (E): none.** (Decided.)

## Performance

- All pooled, no per-frame allocations. Particles only for cars near the camera (like `edgeFx`'s `NEAR`).
- Expose a simple quality hook (e.g. `carFx.setQuality("low" | "medium" | "high")`) that P4 will drive: Low = wheels + body motion + brake lights only; Medium adds skid marks/smoke and impact sparks (fewer); High = everything. Wheels and body motion stay on everywhere.
- Check with 8 cars that the frame time cost is small (note numbers in the report).

## Watch out

- `main.ts` is also being changed by P1 (single page) in parallel. Keep your `main.ts` edits **minimal and local** (creating `carFx`, calling its update per frame next to `tireFx`/`edgeFx`, the bump callback line, the theme enable line). Don't restructure `main.ts`.
- `racer.ts` mesh replacement (`setLook`/theme changes) must keep working: new structure must be rebuilt/disposed correctly.
- The reflections in Blur's glass arena and the cyberpunk 7 boost beams use `userData.tailLights` and the mesh: keep them working.
- Ghost look (cars overlapping with collisions off) must still apply to the new materials.

## Done when

- [ ] `npx tsc --noEmit`, `npm run build`, `npm run build:poki` pass.
- [ ] Wheels spin with speed (backwards in reverse), front wheels steer, rear wheelspin in drifts, blur at speed.
- [ ] Body rolls/pitches subtly and settles on landing; nothing looks cartoony; no jitter at 30, 60 or 144 fps.
- [ ] Brake lights flare; headlight glow on the floor; tiles stay clearly readable under it.
- [ ] Skid marks + smoke work in cyberpunk6 and look right on its tiles.
- [ ] Tail-light trails and exhaust pops exist behind switches (on in dev) for the user to judge.
- [ ] Two cars colliding throw sparks in both their colors, scaled by impact.
- [ ] Every effect has a switch + key numbers in the visual panel "Car effects" section; `setQuality()` exists.
- [ ] Bots get all the same effects; Blur mode still works.
- [ ] Short report: what was built, the panel settings, performance numbers, anything that needs the user's eye.
