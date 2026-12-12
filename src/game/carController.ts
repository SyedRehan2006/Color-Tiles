import type { RigidBody } from "@dimforge/rapier3d-compat";
import type { DriveInput } from "./input";
import type { TileGrid } from "./tileGrid";
import { settings } from "./settings";

const FIXED_STEP = 1 / 60; // the physics tick (same as FIXED_DT in main.ts)

// Starting values from docs/mechanics/01_driving.md. All are placeholders to tune by feel.
// The world's gravity must be 36 m/s^2 for the jump numbers below to make sense.
export const CAR_PARAMS = {
  maxForward: 60, // m/s
  maxReverse: 10, // m/s
  accel: 40, // m/s^2
  brake: 40, // m/s^2 (W while rolling backward)
  stopBrake: 35, // m/s^2 (S while moving forward): gradual, 15 m/s takes about 1 s to stop
  drag: 0.5, // 1/s, rolling resistance when no throttle
  gripNormal: 5, // 1/s, how fast sideways sliding dies out
  maxYaw: 2.6, // rad/s at full steering
  steerSmoothing: 12, // 1/s, makes keyboard steering ease in and out
  yawFullSpeed: 3, // m/s: at or above this speed steering is at full strength

  // Handbrake: lower grip so the car slides, faster turning, and a speed cost
  gripHandbrake: 1.5, // 1/s
  maxYawHandbrake: 3.6, // rad/s
  dragHandbrake: 1.0, // 1/s extra forward drag while sliding
  handbrakeMinSpeed: 5, // m/s: below this the handbrake does nothing (no spinning in place)

  // Jump (only from the ground)
  jumpVelocity: 12,  // m/s up. With gravity 36: about 1.1 m high, 0.5 s in the air
  coyoteTime: 0.08, // s: can still jump this long after leaving the ground
  jumpBuffer: 0.1, // s: a Space press this long before landing still counts

  // In the air
  airSteer: 0.4, // fraction of ground turning
  airThrottle: 0.2, // fraction of ground acceleration
  airGrip: 0.3, // 1/s

  // Height of the car body's center when resting on the floor (half the car's height)
  rideHeight: 0.25,

  // Car footprint (half sizes at scale 1, matches the collider and the model)
  halfWidth: 0.5,
  halfLength: 1,
  // The car stands while at least this fraction of its footprint is over solid tiles, and falls
  // below it (0.5 = it falls once half of it hangs over the void)
  minSupport: 0.5,
};

// Reads DriveInput and drives one Rapier body. Per physics tick, call:
//   update(input, dt)  ->  world.step()  ->  resolveGround()
//
// The floor is NOT a physics collider. Rapier floors (one box per tile, or a voxel grid) made the
// car stutter at tile seams (measured in tests), so the floor is a rule instead: if the tile under
// the whole car (all four corners) is over solid tiles it rests on them; if any corner hangs over
// a gap the car falls. This is the same rule the server will use. Rapier still does gravity and the car body.
export class CarController {
  private steer = 0; // smoothed steering
  private coyote = 0; // seconds of "still counts as grounded" left
  private jumpBuffered = 0; // seconds of "jump was pressed" left
  private reverseHold = 0; // seconds S has been held while stopped
  private yawFullAt = CAR_PARAMS.yawFullSpeed; // m/s where steering reaches full strength right now (eased)
  private sample = { coverage: 1, voidX: 0, voidZ: 0 };
  private body: RigidBody;
  private grid: TileGrid;
  private p: typeof CAR_PARAMS;

  grounded = false;
  drifting = false;
  slip = 0; // sideways speed before grip acts on it, m/s (for the tire effects)
  hardBraking = false; // braking from a fast speed (for the tire effects)
  jumpCount = 0; // jumps this car has made since it was built (only counted: read by the match stats, src/game/matchStats.ts)
  topBoost = 1; // multiplier on the top speed the car eases back to (a cyberpunk 7 boost raises it for a moment)
  // What the car is doing, for the car effects (carFx.ts: wheels, body lean, brake lights). Set every tick by
  // update(); read them, don't write them. With multiplayer, other players' cars get these from the server.
  steerNow = 0; // smoothed steering, -1 (left) .. 1 (right)
  throttleNow = 0; // throttle as driven this tick, -1 .. 1
  speedNow = 0; // forward speed, m/s (negative = rolling backward)
  braking = false; // the throttle works against the motion (S while rolling forward, W while rolling back)
  reversing = false; // driving backward under power

  // Hit reactions (cyberpunk 7 darts): a spin-out (no control, little grip, the car turns on its own, fading
  // out) and a shiver (a quick side-to-side wobble of the heading). Started by spinOut() / shiver().
  private spinRate = 0; // rad/s at the start of the spin (+ = counterclockwise seen from above)
  private spinLeft = 0;
  private spinTotal = 1;
  private shiverLeft = 0;
  private shiverTotal = 1;
  private clock = 0;
  spinOut(rate: number, seconds: number) {
    this.spinRate = rate;
    this.spinLeft = this.spinTotal = Math.max(0.01, seconds);
  }
  shiver(seconds: number) {
    this.shiverLeft = this.shiverTotal = Math.max(0.01, seconds);
  }
  clearHits() {
    this.spinLeft = this.shiverLeft = 0;
  }
  get spinning() {
    return this.spinLeft > 0;
  }

  constructor(body: RigidBody, grid: TileGrid, params = CAR_PARAMS) {
    this.body = body;
    this.grid = grid;
    this.p = { ...params }; // own copy, so one car's scale doesn't change the others
    this.base = { rideHeight: params.rideHeight, halfWidth: params.halfWidth, halfLength: params.halfLength };
  }

  private base: { rideHeight: number; halfWidth: number; halfLength: number };

  // ---- Main menu (P6): the menu cars drive, but a match must start as if they had stood parked ----
  // Before P6 the cars stood parked in the menu (update() with no input every tick), and that slowly eased the
  // smoothed values below. Now they drive in the menu, so: saveParked() when the menu starts, and restoreParked(n)
  // when Play is pressed, which puts back what n parked ticks would have left. The match then starts exactly as
  // before P6, whatever was done in the menu. Unity comparison: like restoring a saved component state instead of
  // reloading the scene.
  private parked = { steer: 0, yawFullAt: CAR_PARAMS.yawFullSpeed, jumpBuffered: 0, clock: 0 };
  saveParked() {
    this.parked.steer = this.steer;
    this.parked.yawFullAt = this.yawFullAt;
    this.parked.jumpBuffered = this.jumpBuffered;
    this.parked.clock = this.clock;
  }
  restoreParked(ticks: number, dt: number) {
    const p = this.p;
    this.steer = this.parked.steer;
    this.yawFullAt = this.parked.yawFullAt;
    this.jumpBuffered = this.parked.jumpBuffered;
    this.clock = this.parked.clock;
    // The same sums update() does with no input (same order, so the numbers come out bit for bit the same).
    // After a few thousand ticks nothing changes any more (both have settled), so the loop stops there.
    const fullAt = Math.max(p.yawFullSpeed, settings.coastSteerSpeed);
    const n = Math.min(ticks, 5000);
    for (let i = 0; i < n; i++) {
      this.clock += dt;
      this.steer += (0 - this.steer) * (1 - Math.exp(-p.steerSmoothing * dt));
      this.yawFullAt += (fullAt - this.yawFullAt) * (1 - Math.exp(-8 * dt));
      this.jumpBuffered = Math.max(0, this.jumpBuffered - dt);
    }
    if (ticks > 0) this.reverseHold = 0;
    // The match drops every car from the sky: its first tick is in the air, with no jump left over
    this.coyote = 0;
    this.grounded = false;
    this.drifting = false;
    this.spinLeft = this.shiverLeft = 0;
  }

  // Scale the footprint and ride height (the car's size multiplier from the settings panel)
  setScale(s: number) {
    this.p.rideHeight = this.base.rideHeight * s;
    this.p.halfWidth = this.base.halfWidth * s;
    this.p.halfLength = this.base.halfLength * s;
  }

  // Call right after world.step(). Holds the car on the floor, or lets it fall.
  // Returns the footprint sample (coverage and the direction of the void) when the car just lost its
  // footing at floor height: that is the moment it starts to tumble off the edge. Otherwise null.
  resolveGround(): { coverage: number; voidX: number; voidZ: number } | null {
    const pos = this.body.translation();
    const v = this.body.linvel();
    const q = this.body.rotation();
    const yaw = 2 * Math.atan2(q.y, q.w);
    const s = this.grid.footprintSample(pos.x, pos.z, yaw, this.p.halfWidth, this.p.halfLength, this.sample);
    const solid = s.coverage >= settings.edgeSupport;
    // The floor under the car: flat (y = 0) on the tile platform, curved in the Blur bowl
    const h = this.grid.heightAt(pos.x, pos.z);
    const g = this.grid.gradAt(pos.x, pos.z, this.grad);
    const inv = 1 / Math.hypot(g.gx, 1, g.gz);
    const nx = -g.gx * inv;
    const ny = inv;
    const nz = -g.gz * inv;
    const floorY = h + this.p.rideHeight;
    const vn = v.x * nx + v.y * ny + v.z * nz; // speed away from the surface (negative = into it)
    // Bowl only: a car that was on the floor stays on it over gentle crests instead of hopping off
    // (a real jump moves away from the surface much faster than this, so it still takes off)
    const curved = this.grid.bowl !== null;
    const stick = curved && this.grounded && pos.y - floorY < 0.35 && vn < 1.5;
    // Below about half a meter the car has dropped past the edge and can't climb back onto it
    if (solid && (pos.y <= floorY || stick) && pos.y > h - 0.5 && (vn <= 0 || stick)) {
      // Landed (or resting): put the car exactly on the floor and take away the speed into the surface,
      // so on a slope it keeps rolling along it (gravity pulls it down the bowl's wall)
      this.body.setTranslation({ x: pos.x, y: floorY, z: pos.z }, true);
      let vx = v.x - nx * vn;
      let vy = v.y - ny * vn;
      let vz = v.z - nz * vn;
      if (!curved) vy = 0; // flat: exactly as before
      // Edge pull: a car with part of itself over the void slides toward it, harder the more is out.
      // This is what makes hanging at the edge costly. 0 = no pull (the car just sits there).
      if (settings.edgePull > 0 && s.coverage < 1) {
        const pull = settings.edgePull * (1 - s.coverage) * FIXED_STEP;
        vx += s.voidX * pull;
        vz += s.voidZ * pull;
      }
      this.body.setLinvel({ x: vx, y: vy, z: vz }, true);
      this.grounded = true;
      return null;
    }
    this.grounded = false;
    // Lost its footing while at floor height (or lower, still within reach of the edge): tumble
    return !solid && pos.y <= floorY + 0.05 && pos.y > h - 0.5 ? s : null;
  }
  private grad = { gx: 0, gz: 0 };

  update(input: DriveInput, dt: number) {
    const p = this.p;
    this.clock += dt;
    // Spun out: the driver has lost control while it lasts (fading back in toward the end)
    const spin = this.spinLeft > 0 ? this.spinLeft / this.spinTotal : 0;
    if (spin > 0) {
      const keep = 1 - spin;
      input = { throttle: input.throttle * keep, steer: input.steer * keep, handbrake: false, jumpPressed: false };
    }
    const q = this.body.rotation();
    const v = this.body.linvel();

    // The car only rotates around Y, so its heading comes straight from the quaternion.
    // Forward is -Z at yaw 0. sin(yaw) = 2*qy*qw, cos(yaw) = qw^2 - qy^2.
    const sinYaw = 2 * q.y * q.w;
    const cosYaw = q.w * q.w - q.y * q.y;
    const fx = -sinYaw;
    const fz = -cosYaw;
    const rx = cosYaw;
    const rz = -sinYaw;

    // Split velocity into forward and sideways parts
    let vF = v.x * fx + v.z * fz;
    let vL = v.x * rx + v.z * rz;

    // Handbrake only works on the ground and above a minimum speed
    const speed = Math.hypot(vF, vL);
    this.drifting = input.handbrake && this.grounded && speed >= p.handbrakeMinSpeed;

    // Throttle, brake, drag. In the air there is less push and no rolling drag.
    const air = this.grounded ? 1 : p.airThrottle;
    if (input.throttle > 0) {
      const a = vF < 0 ? p.brake : p.accel * air;
      vF = Math.min(vF + a * dt, Math.max(p.maxForward, vF));
    } else if (input.throttle < 0) {
      if (vF > 0) {
        // Moving forward: S is a brake. It stops at zero and does not roll on into reverse.
        vF = Math.max(vF - p.stopBrake * dt, 0);
        this.reverseHold = 0;
      } else {
        // Stopped (or already rolling back): reverse only starts after S has been held for reverseDelay
        this.reverseHold += dt;
        if (this.reverseHold >= settings.reverseDelay) {
          vF = Math.max(vF - p.accel * air * dt, Math.min(-p.maxReverse, vF));
        }
      }
    } else if (this.grounded) {
      vF *= Math.exp(-p.drag * dt);
      // Coasting: an extra steady slowdown, so the slow creep at the end of a coast doesn't last for seconds
      if (input.throttle === 0) vF = Math.sign(vF) * Math.max(0, Math.abs(vF) - settings.coastBrake * dt);
    }
    if (this.drifting) vF *= Math.exp(-p.dragHandbrake * dt);
    // Above top speed (a boost in Blur mode): ease back down instead of holding the extra speed forever
    const top = p.maxForward * this.topBoost;
    if (vF > top && this.grounded) vF -= (vF - top) * 1.6 * dt;
    if (input.throttle >= 0) this.reverseHold = 0; // S released: the next reverse waits again

    this.slip = Math.abs(vL);
    this.hardBraking = input.throttle < 0 && vF > 8;

    // Grip: sideways speed fades. exp() keeps this the same at any frame rate.
    const grip = (!this.grounded ? p.airGrip : this.drifting ? p.gripHandbrake : p.gripNormal) * (1 - 0.85 * spin); // spinning: slides
    vL *= Math.exp(-grip * dt);

    // Steering eases toward the input, and is weaker at low speed. Reversing flips it.
    this.steer += (input.steer - this.steer) * (1 - Math.exp(-p.steerSmoothing * dt));
    // While coasting (no throttle, not drifting) steering only reaches full strength at a higher speed, so a
    // slowly rolling car turns gently instead of swinging round. Eased, so letting go of W doesn't jolt.
    const coasting = input.throttle === 0 && !this.drifting;
    const fullAt = coasting ? Math.max(p.yawFullSpeed, settings.coastSteerSpeed) : p.yawFullSpeed;
    this.yawFullAt += (fullAt - this.yawFullAt) * (1 - Math.exp(-8 * dt));
    const speedFactor = Math.min(Math.abs(vF) / this.yawFullAt, 1) * Math.sign(vF);
    const maxYaw = (this.drifting ? p.maxYawHandbrake : p.maxYaw) * (this.grounded ? 1 : p.airSteer);
    let yawRate = -this.steer * maxYaw * speedFactor; // +steer = turn right = clockwise = negative Y
    // Hit reactions: the spin fades out over its time; the shiver is a fast wobble that dies down
    if (spin > 0) {
      yawRate += this.spinRate * spin;
      this.spinLeft = Math.max(0, this.spinLeft - dt);
    }
    if (this.shiverLeft > 0) {
      yawRate += Math.sin(this.clock * 45) * 3 * (this.shiverLeft / this.shiverTotal);
      this.shiverLeft = Math.max(0, this.shiverLeft - dt);
    }

    // Jump: Space press is remembered briefly (buffer), and the car can jump for a
    // brief moment after leaving the ground (coyote time).
    this.coyote = this.grounded ? p.coyoteTime : Math.max(0, this.coyote - dt);
    this.jumpBuffered = input.jumpPressed ? p.jumpBuffer : Math.max(0, this.jumpBuffered - dt);
    let vy = v.y;
    if (this.jumpBuffered > 0 && this.coyote > 0) {
      vy = p.jumpVelocity;
      this.jumpBuffered = 0;
      this.coyote = 0;
      this.jumpCount++;
    }

    // Put it back together
    const vx = fx * vF + rx * vL;
    const vz = fz * vF + rz * vL;
    // Bowl: on the floor (and not jumping) the velocity runs exactly along the surface. Without this, upward
    // speed left over from a wall would turn into extra forward speed at the top.
    if (this.grounded && this.grid.bowl && vy !== p.jumpVelocity) {
      const g = this.grid.gradAt(this.body.translation().x, this.body.translation().z, this.grad);
      vy = g.gx * vx + g.gz * vz;
    }
    this.body.setLinvel({ x: vx, y: vy, z: vz }, true);
    this.body.setAngvel({ x: 0, y: yawRate, z: 0 }, true);

    // For the effects
    this.steerNow = this.steer;
    this.throttleNow = input.throttle;
    this.speedNow = vF;
    this.braking = (input.throttle < 0 && vF > 0.5) || (input.throttle > 0 && vF < -0.5);
    this.reversing = input.throttle < 0 && vF < -0.3;
  }

  // Speed along the facing direction, for the debug readout
  get forwardSpeed() {
    const q = this.body.rotation();
    const v = this.body.linvel();
    return v.x * -(2 * q.y * q.w) + v.z * -(q.w * q.w - q.y * q.y);
  }
}
