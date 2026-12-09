import { CAR_PARAMS } from "./carController";
import type { Fighter } from "./combat";
import { groundAt } from "./ground";
import { settings } from "./settings";

// Cyberpunk 7 power-ups (docs/mechanics/08_c7_powerups.md), built one at a time. Separate from the
// cyberpunk 3-6 combat in combat.ts, which stays as it is. Uses the same Fighter slots and pickups.
//
// Built so far:
// - Boost (the "surge" card): E or R. A strong burst to above top speed, then the extra speed fades.
//   Works in the air (pushes along the heading). A second boost while one runs starts it over.
// - Darts: a card holds a few darts (3), one per press: E forward, R backward. Straight, fast, skimming the
//   floor. Aimed along the way the car travels (c7DartAim), not just its nose, so drifting doesn't throw it off;
//   or, for the player with c7DartCamAim on, exactly where the camera looks. A hit always slows the car and makes it shiver; what else happens depends on the hit car's state
//   (like Blur's Bolt): hit from the side = knocked sideways; hit from the side while fast, while drifting, in
//   the air, or hit again soon after = spun out. The card leaves the slot when its last dart is fired.
//
// Call order per physics tick: fire() on input, then update() after world.step() (like Combat.update).

const SHOT_HEIGHT = 0.7; // m above the floor (same as the cyberpunk 3-6 shots)
const HIT_RADIUS = 1.8;

export interface Dart {
  owner: Fighter;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  life: number; // s left
  x0: number; // where it was fired (the look's streak never reaches back past it)
  z0: number;
}

export class C7Powers {
  private boosts = new Map<Fighter, number>(); // s since the boost started
  fired: Fighter[] = []; // boosts fired this tick (main.ts turns them into effects, then empties it)
  readonly darts: Dart[] = []; // darts in flight (drawn by c7Darts.ts)
  // Where darts hit a car or ended in the floor this tick (main.ts turns them into sparks, then empties it)
  readonly impacts: { x: number; y: number; z: number; dx: number; dz: number; car: boolean }[] = [];
  // Darts fired this tick (main.ts turns them into the firing feedback, then empties it)
  readonly shots: { f: Fighter; dx: number; dz: number; off: number }[] = [];
  private ammo = new Map<Fighter, number>(); // darts left in the darts card in use
  private cooldown = new Map<Fighter, number>(); // s until the next dart can be fired
  private lastHit = new Map<Fighter, number>(); // when a car was last hit by a dart (clock)
  private clock = 0;

  // How strong a car's boost is right now, for the effects: 1 during the burst, fading to 0 with the speed
  level(f: Fighter) {
    const t = this.boosts.get(f);
    if (t === undefined) return 0;
    if (t < settings.c7BoostBurst) return 1;
    return Math.max(0, 1 - (t - settings.c7BoostBurst) / settings.c7BoostFade);
  }

  // Darts left on the card in use (for the HUD): the full count until the first one is fired
  dartsLeft(f: Fighter) {
    return this.ammo.get(f) ?? settings.c7DartShots;
  }

  // Fire the selected power-up (back = R). Returns false if it was not used (not built yet, or the car can't).
  // aim: a direction to fire darts along instead of the car's own aim (the camera's look direction); only its
  // flat part is used, and R fires the opposite way
  fire(f: Fighter, back = false, aim: { x: number; z: number } | null = null): boolean {
    if (!f.alive || f.racer.tumbling || f.racer.controller.spinning || f.slots.length === 0) return false;
    const kind = f.slots[f.sel];
    if (kind === "surge") {
      this.boosts.set(f, 0); // a running boost starts over at full strength
      this.fired.push(f);
      this.useCard(f);
      return true;
    }
    if (kind === "darts") {
      if ((this.cooldown.get(f) ?? 0) > 0) return false;
      this.shootDart(f, back, aim);
      this.cooldown.set(f, settings.c7DartGap);
      const left = this.dartsLeft(f) - 1;
      if (left <= 0) {
        this.ammo.delete(f);
        this.useCard(f);
      } else this.ammo.set(f, left);
      return true;
    }
    return false; // the others are not built yet: they stay in the slot
  }

  private useCard(f: Fighter) {
    f.slots.splice(f.sel, 1);
    f.sel = Math.min(f.sel, Math.max(0, f.slots.length - 1));
  }

  private shootDart(f: Fighter, back: boolean, aim: { x: number; z: number } | null) {
    const r = f.racer;
    const sign = back ? -1 : 1;
    const nx = -Math.sin(r.yaw), nz = -Math.cos(r.yaw); // the car's nose
    const v = r.body.linvel();
    const flat = Math.hypot(v.x, v.z);
    // Aim: between the nose and the way the car is travelling (c7DartAim). Barely moving = the nose.
    // Travelling backward (reversing) counts as the nose too, so E never fires behind you.
    let ax = nx, az = nz;
    const aimLen = aim ? Math.hypot(aim.x, aim.z) : 0;
    if (aim && aimLen > 0.01) {
      ax = aim.x / aimLen; // where the camera looks
      az = aim.z / aimLen;
    } else if (flat > 3 && v.x * nx + v.z * nz > 0) {
      const k = settings.c7DartAim * Math.min(1, (flat - 3) / 5);
      ax = nx + (v.x / flat - nx) * k;
      az = nz + (v.z / flat - nz) * k;
      const len = Math.hypot(ax, az) || 1;
      ax /= len;
      az /= len;
    }
    const fx = ax * sign, fz = az * sign;
    const off = r.halfLength + 0.8; // starts just past the car's nose (or tail)
    const x = r.x + fx * off;
    const z = r.z + fz * off;
    // Flies straight along the aim: the dart's speed plus the car's speed along it (never slower than the dart's own)
    const speed = settings.c7DartSpeed + Math.max(0, v.x * fx + v.z * fz);
    this.shots.push({ f, dx: fx, dz: fz, off: r.halfLength + 0.3 });
    this.darts.push({
      owner: f, x, y: groundAt(x, z) + SHOT_HEIGHT, z, x0: x, z0: z,
      vx: fx * speed, vz: fz * speed,
      life: settings.c7DartRange / speed, // exactly the range, however fast
    });
  }

  boosting(f: Fighter) {
    return this.boosts.has(f);
  }

  update(fighters: Fighter[], dt: number) {
    this.clock += dt;
    for (const [f, c] of this.cooldown) this.cooldown.set(f, c - dt);
    this.updateBoosts(fighters, dt);
    this.updateDarts(fighters, dt);
  }

  private updateBoosts(fighters: Fighter[], dt: number) {
    const top = CAR_PARAMS.maxForward;
    const peak = top * settings.c7BoostPeak;
    const burst = settings.c7BoostBurst;
    const fade = settings.c7BoostFade;
    for (const f of fighters) {
      let t = this.boosts.get(f);
      if (t === undefined) continue;
      const r = f.racer;
      if (!f.alive || r.tumbling) {
        this.stop(f);
        continue;
      }
      t += dt;
      this.boosts.set(f, t);
      const fx = -Math.sin(r.yaw);
      const fz = -Math.cos(r.yaw);
      const v = r.body.linvel();
      const vF = v.x * fx + v.z * fz;
      if (t < burst) {
        // Burst: a hard push along the heading up to the peak speed (on the ground and in the air)
        r.controller.topBoost = peak / top;
        if (vF < peak) {
          const add = Math.min(settings.c7BoostAccel * dt, peak - vF);
          r.body.setLinvel({ x: v.x + fx * add, y: v.y, z: v.z + fz * add }, true);
        }
      } else if (t < burst + fade) {
        // Fade: the allowed top speed eases from the peak back to normal; the controller slows the car to it
        const k = (t - burst) / fade;
        const allowed = top + (peak - top) * (1 - k * k * (3 - 2 * k));
        r.controller.topBoost = allowed / top;
        // In the air the controller doesn't slow the car, so cap it here
        if (!r.controller.grounded && vF > allowed) {
          const cut = vF - allowed;
          r.body.setLinvel({ x: v.x - fx * cut, y: v.y, z: v.z - fz * cut }, true);
        }
      } else this.stop(f);
    }
  }

  private updateDarts(fighters: Fighter[], dt: number) {
    for (let i = this.darts.length - 1; i >= 0; i--) {
      const d = this.darts[i];
      d.life -= dt;
      const x0 = d.x, z0 = d.z;
      d.x += d.vx * dt;
      d.z += d.vz * dt;
      d.y = groundAt(d.x, d.z) + SHOT_HEIGHT; // skims the floor, up the bowl's walls too
      let gone = d.life <= 0;
      if (!gone) {
        for (const f of fighters) {
          const r = f.racer;
          if (f === d.owner || !f.alive || r.tumbling) continue;
          // Swept: the closest the dart came to the car during this tick (relative to the car, which moved
          // too), so a fast dart can't step past a car between two checks
          const cv = r.body.linvel();
          const sx = x0 - (r.x - cv.x * dt), sz = z0 - (r.z - cv.z * dt); // start, relative to the car
          const ex = d.x - r.x, ez = d.z - r.z; // end, relative to the car
          const mx = ex - sx, mz = ez - sz;
          const t = Math.max(0, Math.min(1, -(sx * mx + sz * mz) / (mx * mx + mz * mz || 1)));
          if (Math.hypot(sx + mx * t, sz + mz * t) > HIT_RADIUS + r.halfWidth) continue;
          if (Math.abs(r.y - d.y) > 2) continue;
          const len = Math.hypot(d.vx, d.vz) || 1;
          // The sparks go on the car's body: the closest point, pulled in to the car's footprint
          const qx = x0 + (d.x - x0) * t - r.x, qz = z0 + (d.z - z0) * t - r.z;
          const fx = -Math.sin(r.yaw), fz = -Math.cos(r.yaw), rx = Math.cos(r.yaw), rz = -Math.sin(r.yaw);
          const lf = Math.max(-r.halfLength, Math.min(r.halfLength, qx * fx + qz * fz));
          const lr = Math.max(-r.halfWidth, Math.min(r.halfWidth, qx * rx + qz * rz));
          this.impacts.push({ x: r.x + fx * lf + rx * lr, y: d.y, z: r.z + fz * lf + rz * lr, dx: d.vx / len, dz: d.vz / len, car: true });
          this.hit(f, d.vx / len, d.vz / len);
          gone = true;
          break;
        }
      }
      if (gone && d.life <= 0) {
        // Out of range: it ends in the floor
        const len = Math.hypot(d.vx, d.vz) || 1;
        this.impacts.push({ x: d.x, y: groundAt(d.x, d.z) + 0.05, z: d.z, dx: d.vx / len, dz: d.vz / len, car: false });
      }
      if (gone) this.darts.splice(i, 1);
    }
  }

  // A dart hit this car, flying along (dx, dz). What happens depends on the car's state (see the top).
  private hit(f: Fighter, dx: number, dz: number) {
    const r = f.racer;
    const c = r.controller;
    const fx = -Math.sin(r.yaw), fz = -Math.cos(r.yaw); // the car's forward
    const rx = Math.cos(r.yaw), rz = -Math.sin(r.yaw); // the car's right
    const side = dx * rx + dz * rz; // + = the dart flies toward the car's right (it came from the left)
    const v = r.body.linvel();
    let vF = v.x * fx + v.z * fz;
    let vL = v.x * rx + v.z * rz;
    const fromSide = Math.abs(side) > 0.5;
    const fast = Math.abs(vF) > CAR_PARAMS.maxForward * settings.c7DartFastSpin;
    const again = this.clock - (this.lastHit.get(f) ?? -99) < settings.c7DartStack;
    const spin = c.drifting || !c.grounded || again || (fromSide && fast);
    this.lastHit.set(f, this.clock);

    // Every hit: loses speed and shivers
    vF *= 1 - settings.c7DartSlow;
    c.shiver(settings.c7DartShiver);
    if (fromSide) vL += Math.sign(side) * settings.c7DartKnock; // knocked sideways, the way the dart flew
    if (spin) {
      // Spun out: away from the side it was hit on (a straight hit spins either way)
      const dir = fromSide ? -Math.sign(side) : Math.random() < 0.5 ? 1 : -1;
      c.spinOut(dir * settings.c7DartSpin, settings.c7DartSpinTime);
      this.stop(f); // a spin ends a boost
    }
    r.body.setLinvel({ x: fx * vF + rx * vL, y: v.y, z: fz * vF + rz * vL }, true);
  }

  private stop(f: Fighter) {
    f.racer.controller.topBoost = 1;
    this.boosts.delete(f);
  }

  // New match, or the cars were rebuilt
  reset(fighters: Fighter[]) {
    for (const f of fighters) {
      f.racer.controller.topBoost = 1;
      f.racer.controller.clearHits();
    }
    this.boosts.clear();
    this.fired.length = 0;
    this.darts.length = 0;
    this.impacts.length = 0;
    this.shots.length = 0;
    this.ammo.clear();
    this.cooldown.clear();
    this.lastHit.clear();
  }
}
