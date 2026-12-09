import type { DriveInput } from "./input";
import type { Racer } from "./racer";
import { CAR_PARAMS } from "./carController";
import { settings } from "./settings";
import type { TileGrid } from "./tileGrid";

// Blur mode power-up combat (docs/mechanics/07_blur_combat.md): pickups on the glass, three slots per car,
// eight power-ups fired forward or backward, health and wrecks, points. Game logic only: no Three.js or
// DOM. The visuals (combatFx.ts), sounds and HUD read `events` and the state below.
// Unity comparison: a GameManager MonoBehaviour that owns all projectiles as plain data, not GameObjects.

export type PowerKind = "surge" | "seeker" | "pulse" | "darts" | "trap" | "storm" | "barrier" | "patch";

export const POWERS: Record<PowerKind, { name: string; color: number; glyph: string; weight: number }> = {
  surge: { name: "Surge", color: 0x00e5ff, glyph: "»", weight: 16 },
  darts: { name: "Darts", color: 0xff8a1a, glyph: "⁝", weight: 16 },
  seeker: { name: "Seeker", color: 0xff2a4d, glyph: "◎", weight: 14 },
  pulse: { name: "Pulse", color: 0xb04dff, glyph: "✺", weight: 14 },
  trap: { name: "Trap", color: 0xfff23a, glyph: "✱", weight: 14 },
  barrier: { name: "Barrier", color: 0x39ff88, glyph: "⬡", weight: 12 },
  patch: { name: "Patch", color: 0xff4fd8, glyph: "+", weight: 8 },
  storm: { name: "Storm", color: 0x3d7bff, glyph: "ϟ", weight: 6 },
};
const KINDS = Object.keys(POWERS) as PowerKind[];

// All numbers from the design doc. Damage and knock-back are also scaled by settings.blurDamage / blurKnock.
export const MAX_HEALTH = 100;
export const MAX_SLOTS = 3;
const C = {
  surgeTime: 0.9, surgeAccel: 70, surgeTop: 1.5, brakeKeep: 0.25,
  seekerSpeed: 42, seekerTurn: 3.2, seekerLife: 4, seekerDamage: 30, seekerCone: Math.cos((70 * Math.PI) / 180), seekerRange: 90,
  dartCount: 3, dartGap: 0.12, dartSpeed: 75, dartLife: 1.1, dartDamage: 10,
  pulseCharge: 0.35, pulseRadius: 13, pulseDamage: 22, pulsePush: 26,
  trapThrow: 18, trapArm: 0.6, trapLife: 25, trapMax: 3, trapDamage: 30, trapRadius: 2.2,
  stormWarn: 0.8, stormLife: 3.5, stormRadius: 3.5, stormDamage: 25, stormStun: 1.2,
  shieldTime: 5, shieldKnock: 0.25, patchHeal: 50,
  hitRadius: 1.8, knockoffWindow: 5,
  ptsWreck: 100, ptsKnockoff: 150, ptsDrift: 8, ptsAir: 15, airMin: 0.6, ptsSelfFall: -50,
  shotHeight: 0.7,
};

export class Fighter {
  slots: PowerKind[] = [];
  sel = 0; // selected slot
  health = MAX_HEALTH;
  shield = 0; // s left
  stun = 0; // s left
  surge = 0; // s left
  score = 0;
  wrecks = 0;
  knockoffs = 0;
  lastHitBy: Fighter | null = null;
  lastHitAt = -99;
  dartsLeft = 0;
  dartsTimer = 0;
  dartsBack = false;
  pulseCharge = -1; // s until the pulse goes off (-1 = none)
  airTime = 0;
  drift = 0;
  think = Math.random(); // bot: s until it thinks again
  readonly racer: Racer;
  readonly name: string;
  readonly color: number;
  constructor(racer: Racer, name: string, color: number) {
    this.racer = racer;
    this.name = name;
    this.color = color;
  }
  get alive() {
    return !this.racer.fallen && !this.racer.eliminated;
  }
  get canBeHit() {
    return this.alive && !this.racer.tumbling;
  }
  get selected(): PowerKind | null {
    return this.slots[this.sel] ?? null;
  }
}

export interface Pickup { x: number; z: number; kind: PowerKind; cooldown: number }
export interface Shot { kind: "seeker" | "dart"; owner: Fighter; target: Fighter | null; x: number; y: number; z: number; vx: number; vz: number; life: number }
export interface Trap { owner: Fighter; x: number; z: number; arm: number; life: number }
export interface Dome { owner: Fighter; x: number; z: number; warn: number; life: number; hit: Set<Fighter> }
export interface Blast { x: number; z: number; t: number; color: number; radius: number }

export type CombatEvent =
  | { type: "pickup"; who: Fighter; kind: PowerKind; x: number; z: number }
  | { type: "fire"; who: Fighter; kind: PowerKind; back: boolean }
  | { type: "hit"; who: Fighter; by: Fighter; kind: PowerKind; damage: number; x: number; y: number; z: number }
  | { type: "blocked"; who: Fighter; x: number; y: number; z: number }
  | { type: "wreck"; who: Fighter; by: Fighter; x: number; y: number; z: number }
  | { type: "boom"; kind: PowerKind; x: number; y: number; z: number }
  | { type: "points"; who: Fighter; points: number; text: string }
  | { type: "storm"; target: Fighter; by: Fighter };

const fwdX = (yaw: number) => -Math.sin(yaw);
const fwdZ = (yaw: number) => -Math.cos(yaw);

export class Combat {
  fighters: Fighter[] = [];
  pickups: Pickup[] = [];
  shots: Shot[] = [];
  traps: Trap[] = [];
  domes: Dome[] = [];
  blasts: Blast[] = [];
  events: CombatEvent[] = [];
  active = true; // false after the match ends: nothing scores any more
  playerPickupsOnly = false; // cyberpunk 7: only you take cards (the test cars drive through them)
  private clock = 0;
  private grid!: TileGrid; // the platform: square or bowl (shape, edge and floor height)

  // One fighter per car (the first is the player). Call again when the cars are rebuilt.
  setup(racers: Racer[], names: string[], colors: number[]) {
    this.fighters = racers.map((r, i) => new Fighter(r, names[i], colors[i]));
  }

  fighterOf(r: Racer) {
    return this.fighters.find((f) => f.racer === r)!;
  }

  // New match: scores and slots cleared, pickups spread over the glass
  reset(grid: TileGrid) {
    this.grid = grid;
    this.clock = 0;
    this.active = true;
    this.shots.length = 0;
    this.traps.length = 0;
    this.domes.length = 0;
    this.blasts.length = 0;
    this.events.length = 0;
    for (const f of this.fighters) {
      f.score = f.wrecks = f.knockoffs = 0;
      f.slots = [];
      f.sel = 0;
      this.onRespawn(f);
    }
    this.placePickups(Math.round(settings.blurPickupCount));
  }

  // Best-candidate spread (like the tile spawns): each pickup is the farthest of a few random spots
  private placePickups(n: number) {
    this.pickups = [];
    for (let i = 0; i < n; i++) {
      let bx = 0, bz = 0, best = -1;
      for (let t = 0; t < 10; t++) {
        const { x, z } = this.grid.randomPoint(0.85);
        let near = Infinity;
        for (const p of this.pickups) near = Math.min(near, Math.hypot(p.x - x, p.z - z));
        if (near > best) { best = near; bx = x; bz = z; }
      }
      this.pickups.push({ x: bx, z: bz, kind: randomKind(), cooldown: 0 });
    }
  }

  // A car dropped back in: full health, no effects running (slots are kept unless it was wrecked)
  onRespawn(f: Fighter) {
    f.health = MAX_HEALTH;
    f.shield = f.stun = f.surge = 0;
    f.dartsLeft = 0;
    f.pulseCharge = -1;
    f.airTime = -999; // the drop from the sky is not a stunt: ignored until the car first lands
    f.drift = 0;
    f.lastHitBy = null;
  }

  // A car went off the edge: a knock-off for whoever hit it last (if recent), else a penalty
  onFall(f: Fighter) {
    if (!this.active) return;
    const by = f.lastHitBy;
    if (by && by !== f && this.clock - f.lastHitAt < C.knockoffWindow) {
      by.knockoffs++;
      this.addPoints(by, C.ptsKnockoff, `KNOCK-OFF ${f.name}`);
    } else if (f.score > 0) {
      this.addPoints(f, Math.max(C.ptsSelfFall, -f.score), "FELL OFF");
    }
    f.lastHitBy = null;
    f.pulseCharge = -1;
    f.dartsLeft = 0;
  }

  cycle(f: Fighter) {
    if (f.slots.length > 1) f.sel = (f.sel + 1) % f.slots.length;
  }

  // Fire the selected power-up. back = fire it backward (R).
  fire(f: Fighter, back: boolean) {
    if (!f.alive || f.racer.tumbling || f.stun > 0 || f.slots.length === 0 || !this.active) return;
    const kind = f.slots[f.sel];
    const r = f.racer;
    const yaw = r.yaw;
    const dir = back ? -1 : 1;
    const fx = fwdX(yaw) * dir;
    const fz = fwdZ(yaw) * dir;
    switch (kind) {
      case "surge":
        if (back) {
          const v = r.body.linvel();
          r.body.setLinvel({ x: v.x * C.brakeKeep, y: v.y, z: v.z * C.brakeKeep }, true);
        } else f.surge = C.surgeTime;
        break;
      case "seeker": {
        const target = this.pickTarget(f, fx, fz, C.seekerCone, C.seekerRange);
        const off = r.halfLength + 1;
        this.shots.push({ kind: "seeker", owner: f, target, x: r.x + fx * off, y: r.y + C.shotHeight - 0.25, z: r.z + fz * off, vx: fx * C.seekerSpeed, vz: fz * C.seekerSpeed, life: C.seekerLife });
        break;
      }
      case "darts":
        f.dartsLeft = C.dartCount;
        f.dartsTimer = 0;
        f.dartsBack = back;
        break;
      case "trap": {
        const mine = this.traps.filter((t) => t.owner === f);
        if (mine.length >= C.trapMax) this.traps.splice(this.traps.indexOf(mine[0]), 1);
        const d = back ? r.halfLength + 1.5 : C.trapThrow;
        this.traps.push({ owner: f, x: r.x + fx * d, z: r.z + fz * d, arm: C.trapArm, life: C.trapLife });
        break;
      }
      case "storm": {
        const target = this.leader(f);
        if (!target) return; // nobody to hit: keep it
        const v = target.racer.body.linvel();
        const sp = Math.hypot(v.x, v.z);
        const hx = sp > 3 ? v.x / sp : fwdX(target.racer.yaw);
        const hz = sp > 3 ? v.z / sp : fwdZ(target.racer.yaw);
        for (const d of [14, 24, 34]) {
          this.domes.push({ owner: f, x: target.racer.x + hx * d, z: target.racer.z + hz * d, warn: C.stormWarn, life: C.stormLife, hit: new Set() });
        }
        this.events.push({ type: "storm", target, by: f });
        break;
      }
      case "barrier":
        f.shield = C.shieldTime;
        break;
      case "patch":
        f.health = Math.min(MAX_HEALTH, f.health + C.patchHeal);
        break;
      case "pulse":
        f.pulseCharge = C.pulseCharge;
        break;
    }
    f.slots.splice(f.sel, 1);
    f.sel = Math.min(f.sel, Math.max(0, f.slots.length - 1));
    this.events.push({ type: "fire", who: f, kind, back });
  }

  // While stunned the car has no control: no throttle, the wheel shakes
  driveOverride(f: Fighter, d: DriveInput): DriveInput {
    if (f.stun <= 0) return d;
    return { throttle: 0, steer: Math.sin(this.clock * 14), handbrake: false, jumpPressed: false };
  }

  // The car with the most points that is still driving (not `except`)
  leader(except?: Fighter) {
    let best: Fighter | null = null;
    for (const f of this.fighters) {
      if (f === except || !f.alive) continue;
      if (!best || f.score > best.score) best = f;
    }
    return best;
  }

  // Best first: points, then wrecks + knock-offs, then the player
  ranking() {
    return [...this.fighters].sort(
      (a, b) => b.score - a.score || b.wrecks + b.knockoffs - (a.wrecks + a.knockoffs) || (a.racer.isPlayer ? -1 : b.racer.isPlayer ? 1 : 0),
    );
  }

  // Once per physics tick, after world.step() and the floor rule
  update(dt: number) {
    this.clock += dt;
    for (const f of this.fighters) this.updateFighter(f, dt);
    this.updatePickups(dt);
    this.updateShots(dt);
    this.updateTraps(dt);
    this.updateDomes(dt);
    for (const b of this.blasts) b.t += dt;
    this.blasts = this.blasts.filter((b) => b.t < 0.6);
  }

  private updateFighter(f: Fighter, dt: number) {
    f.shield = Math.max(0, f.shield - dt);
    f.stun = Math.max(0, f.stun - dt);
    if (!f.alive) return;
    const r = f.racer;
    // Surge: push forward up to 1.5x top speed (the controller eases the extra speed off afterward)
    if (f.surge > 0) {
      f.surge -= dt;
      if (!r.tumbling) {
        const fx = fwdX(r.yaw), fz = fwdZ(r.yaw);
        const v = r.body.linvel();
        const vF = v.x * fx + v.z * fz;
        const top = CAR_PARAMS.maxForward * C.surgeTop;
        if (vF < top) {
          const add = Math.min(C.surgeAccel * dt, top - vF);
          r.body.setLinvel({ x: v.x + fx * add, y: v.y, z: v.z + fz * add }, true);
        }
      }
    }
    if (f.dartsLeft > 0) {
      f.dartsTimer -= dt;
      if (f.dartsTimer <= 0) {
        f.dartsTimer = C.dartGap;
        f.dartsLeft--;
        const dir = f.dartsBack ? -1 : 1;
        const fx = fwdX(r.yaw) * dir, fz = fwdZ(r.yaw) * dir;
        const v = r.body.linvel();
        const off = r.halfLength + 0.8;
        this.shots.push({ kind: "dart", owner: f, target: null, x: r.x + fx * off, y: r.y + C.shotHeight - 0.25, z: r.z + fz * off, vx: fx * C.dartSpeed + v.x, vz: fz * C.dartSpeed + v.z, life: C.dartLife });
      }
    }
    if (f.pulseCharge >= 0) {
      f.pulseCharge -= dt;
      if (f.pulseCharge < 0) this.pulse(f);
    }
    // Stunt points: drifting and big air (our version of Blur's fans)
    if (!this.active || r.tumbling) return;
    const c = r.controller;
    if (c.drifting) f.drift += dt;
    else if (f.drift > 0) {
      if (f.drift >= 0.5) this.addPoints(f, Math.round(f.drift * C.ptsDrift), "DRIFT");
      f.drift = 0;
    }
    if (!c.grounded) f.airTime += dt;
    else {
      if (f.airTime >= C.airMin) this.addPoints(f, C.ptsAir, "BIG AIR");
      f.airTime = 0;
    }
  }

  private updatePickups(dt: number) {
    for (const p of this.pickups) {
      if (p.cooldown > 0) {
        p.cooldown -= dt;
        if (p.cooldown <= 0) p.kind = randomKind();
        continue;
      }
      for (const f of this.fighters) {
        if (!f.canBeHit || f.slots.length >= MAX_SLOTS) continue;
        if (this.playerPickupsOnly && f.racer.brain) continue;
        // Take it by driving through the card (the reach grows with the card size setting)
        if (Math.hypot(f.racer.x - p.x, f.racer.z - p.z) > 1.8 * settings.blurPickupSize + f.racer.halfLength) continue;
        f.slots.push(p.kind);
        if (f.slots.length === 1) f.sel = 0;
        p.cooldown = settings.blurPickupRespawn;
        this.events.push({ type: "pickup", who: f, kind: p.kind, x: p.x, z: p.z });
        break;
      }
    }
  }

  private updateShots(dt: number) {
    const keep: Shot[] = [];
    for (const s of this.shots) {
      s.life -= dt;
      // Seeker: turn toward the target, at most seekerTurn rad/s
      if (s.kind === "seeker" && s.target && s.target.canBeHit) {
        const want = Math.atan2(s.target.racer.z - s.z, s.target.racer.x - s.x);
        const now = Math.atan2(s.vz, s.vx);
        let d = want - now;
        d = Math.atan2(Math.sin(d), Math.cos(d));
        const turn = Math.max(-C.seekerTurn * dt, Math.min(C.seekerTurn * dt, d));
        const a = now + turn;
        s.vx = Math.cos(a) * C.seekerSpeed;
        s.vz = Math.sin(a) * C.seekerSpeed;
      }
      s.x += s.vx * dt;
      s.y = this.grid.heightAt(s.x, s.z) + C.shotHeight; // shots skim the floor (up the bowl's walls too)
      s.z += s.vz * dt;
      let gone = s.life <= 0;
      // A trap in the way: both are destroyed (dropping a trap behind you blocks a Seeker)
      if (!gone) {
        for (let i = 0; i < this.traps.length; i++) {
          const t = this.traps[i];
          if (t.owner !== s.owner && Math.hypot(t.x - s.x, t.z - s.z) < 1.5) {
            this.traps.splice(i, 1);
            this.events.push({ type: "boom", kind: "trap", x: t.x, y: this.grid.heightAt(t.x, t.z) + 0.5, z: t.z });
            gone = true;
            break;
          }
        }
      }
      if (!gone) {
        for (const f of this.fighters) {
          if (f === s.owner || !f.canBeHit) continue;
          if (Math.hypot(f.racer.x - s.x, f.racer.z - s.z) > C.hitRadius + f.racer.halfWidth) continue;
          if (Math.abs(f.racer.y - s.y) > 2) continue;
          const len = Math.hypot(s.vx, s.vz) || 1;
          const dx = s.vx / len, dz = s.vz / len;
          if (s.kind === "seeker") {
            // Flip: thrown up, and sideways off the shot's line
            const side = Math.random() < 0.5 ? 1 : -1;
            if (this.damage(f, s.owner, C.seekerDamage, "seeker", s.x, s.z)) {
              this.push(f, dx * 6 - dz * 14 * side, dz * 6 + dx * 14 * side, 11);
              f.racer.flip(0.8, side);
            }
          } else if (this.damage(f, s.owner, C.dartDamage, "darts", s.x, s.z)) {
            this.push(f, dx * 7, dz * 7, 2);
          }
          gone = true;
          break;
        }
      }
      if (!gone) keep.push(s);
    }
    this.shots = keep;
  }

  private updateTraps(dt: number) {
    const keep: Trap[] = [];
    for (const t of this.traps) {
      t.arm -= dt;
      t.life -= dt;
      let gone = t.life <= 0;
      if (!gone && t.arm <= 0) {
        for (const f of this.fighters) {
          if (!f.canBeHit) continue;
          if (f === t.owner) continue; // your own traps never hit you
          if (Math.hypot(f.racer.x - t.x, f.racer.z - t.z) > C.trapRadius + f.racer.halfWidth) continue;
          this.events.push({ type: "boom", kind: "trap", x: t.x, y: this.grid.heightAt(t.x, t.z) + 0.5, z: t.z });
          if (this.damage(f, t.owner, C.trapDamage, "trap", t.x, t.z)) {
            const a = Math.random() * Math.PI * 2;
            this.push(f, Math.cos(a) * 6, Math.sin(a) * 6, 12);
          }
          gone = true;
          break;
        }
      }
      if (!gone) keep.push(t);
    }
    this.traps = keep;
  }

  private updateDomes(dt: number) {
    const keep: Dome[] = [];
    for (const d of this.domes) {
      if (d.warn > 0) d.warn -= dt;
      else {
        d.life -= dt;
        for (const f of this.fighters) {
          if (!f.canBeHit || d.hit.has(f)) continue;
          if (Math.hypot(f.racer.x - d.x, f.racer.z - d.z) > C.stormRadius + f.racer.halfWidth) continue;
          d.hit.add(f);
          if (this.damage(f, d.owner, C.stormDamage, "storm", d.x, d.z)) {
            f.stun = C.stormStun;
            this.push(f, 0, 0, 4);
          }
        }
      }
      if (d.life > 0) keep.push(d);
    }
    this.domes = keep;
  }

  // Pulse goes off: shove everyone around, and wipe out enemy shots and traps in range
  private pulse(f: Fighter) {
    if (!f.alive) return;
    const r = f.racer;
    const R = C.pulseRadius;
    this.blasts.push({ x: r.x, z: r.z, t: 0, color: POWERS.pulse.color, radius: R });
    this.events.push({ type: "boom", kind: "pulse", x: r.x, y: r.y + 0.25, z: r.z });
    for (const o of this.fighters) {
      if (o === f || !o.canBeHit) continue;
      const dx = o.racer.x - r.x, dz = o.racer.z - r.z;
      const d = Math.hypot(dx, dz);
      if (d > R) continue;
      const k = 1 - d / R;
      const nx = d > 0.01 ? dx / d : 1, nz = d > 0.01 ? dz / d : 0;
      if (this.damage(o, f, 6 + (C.pulseDamage - 6) * k, "pulse", o.racer.x, o.racer.z)) {
        this.push(o, nx * (10 + (C.pulsePush - 10) * k), nz * (10 + (C.pulsePush - 10) * k), 4 + 4 * k);
      }
    }
    this.shots = this.shots.filter((s) => s.owner === f || Math.hypot(s.x - r.x, s.z - r.z) > R);
    this.traps = this.traps.filter((t) => t.owner === f || Math.hypot(t.x - r.x, t.z - r.z) > R);
  }

  // Returns false if a shield blocked it (the shield also cuts the knock-back, in push())
  private damage(f: Fighter, by: Fighter, amount: number, kind: PowerKind, x: number, z: number) {
    if (!this.active) return false;
    if (f.shield > 0) {
      this.events.push({ type: "blocked", who: f, x, y: 0.8, z });
      return false;
    }
    const dmg = Math.round(Math.min(f.health, amount * settings.blurDamage));
    f.health -= dmg;
    f.lastHitBy = by;
    f.lastHitAt = this.clock;
    this.events.push({ type: "hit", who: f, by, kind, damage: dmg, x: f.racer.x, y: f.racer.y + 0.4, z: f.racer.z });
    if (by !== f && dmg > 0) this.addPoints(by, dmg, `HIT ${f.name}`);
    if (f.health <= 0) this.wreck(f, by);
    return true;
  }

  // Health hit zero: the car explodes and drops back in after the respawn delay, with empty slots
  private wreck(f: Fighter, by: Fighter) {
    const r = f.racer;
    this.events.push({ type: "wreck", who: f, by, x: r.x, y: r.y, z: r.z });
    if (by !== f) {
      by.wrecks++;
      this.addPoints(by, C.ptsWreck, `WRECKED ${f.name}`);
    }
    f.slots = [];
    f.sel = 0;
    f.lastHitBy = null; // a wreck is not also a knock-off
    r.markFallen();
    r.respawnDelay = settings.blurRespawnDelay + 0.5;
  }

  // Knock-back: add velocity (up = upward speed). A shield cuts it to a quarter.
  private push(f: Fighter, vx: number, vz: number, up: number) {
    if (!f.canBeHit) return;
    const k = settings.blurKnock * (f.shield > 0 ? C.shieldKnock : 1);
    const v = f.racer.body.linvel();
    f.racer.body.setLinvel({ x: v.x + vx * k, y: Math.max(v.y, up * k), z: v.z + vz * k }, true);
  }

  private addPoints(f: Fighter, points: number, text: string) {
    if (!this.active || points === 0) return;
    f.score = Math.max(0, f.score + points);
    this.events.push({ type: "points", who: f, points, text });
  }

  // The nearest car within `range` inside the cone around (dx, dz); if none, the nearest in range
  private pickTarget(f: Fighter, dx: number, dz: number, cone: number, range: number) {
    let best: Fighter | null = null, bestD = Infinity;
    let any: Fighter | null = null, anyD = Infinity;
    for (const o of this.fighters) {
      if (o === f || !o.canBeHit) continue;
      const ox = o.racer.x - f.racer.x, oz = o.racer.z - f.racer.z;
      const d = Math.hypot(ox, oz);
      if (d > range || d < 0.01) continue;
      if (d < anyD) { anyD = d; any = o; }
      if ((ox * dx + oz * dz) / d >= cone && d < bestD) { bestD = d; best = o; }
    }
    return best ?? any;
  }

  // ---- bots ----

  // Every tick for each bot: pick where to drive (brain.goal) and, every so often, use a power-up.
  // skill 1..10 makes it think faster.
  botThink(f: Fighter, dt: number, skill: number) {
    const brain = f.racer.brain;
    if (!brain) return;
    if (!f.alive || f.racer.tumbling) {
      brain.goal = null;
      return;
    }
    f.think -= dt;
    if (f.think > 0) return;
    const s = Math.min(1, Math.max(0, (skill - 1) / 9));
    f.think = 0.9 - 0.6 * s + Math.random() * 0.3;
    const r = f.racer;
    const fx = fwdX(r.yaw), fz = fwdZ(r.yaw);
    // Where are the rivals relative to us?
    let near = Infinity; // nearest rival
    let ahead: Fighter | null = null, aheadD = Infinity, aheadDot = 0;
    let behind: Fighter | null = null, behindD = Infinity, behindDot = 0;
    for (const o of this.fighters) {
      if (o === f || !o.canBeHit) continue;
      const ox = o.racer.x - r.x, oz = o.racer.z - r.z;
      const d = Math.hypot(ox, oz);
      near = Math.min(near, d);
      const dot = (ox * fx + oz * fz) / Math.max(d, 0.01);
      if (dot > 0.5 && d < aheadD) { ahead = o; aheadD = d; aheadDot = dot; }
      if (dot < -0.5 && d < behindD) { behind = o; behindD = d; behindDot = -dot; }
    }
    const incoming = this.shots.some((sh) => sh.owner !== f && (sh.target === f || sh.kind === "dart") && Math.hypot(sh.x - r.x, sh.z - r.z) < 22);
    const leader = this.leader(f);
    const clearAhead = this.grid.insideFrac(r.x + fx * 45, r.z + fz * 45, 0.8);

    // Use the first slot that fits the moment (select it, then fire)
    for (let i = 0; i < f.slots.length; i++) {
      const k = f.slots[i];
      let use = false, back = false;
      if (k === "patch") use = f.health < 60;
      else if (k === "barrier") use = incoming || (f.health < 50 && near < 15);
      else if (k === "pulse") use = near < 9 || (incoming && Math.random() < 0.6);
      else if (k === "trap") {
        if (behind && behindD < 25) { use = true; back = true; }
        else if (ahead && aheadD < 24 && aheadDot > 0.9) use = true;
        else if (incoming) { use = true; back = true; }
      } else if (k === "seeker") {
        if (ahead && aheadD < 80) use = true;
        else if (behind && behindD < 40) { use = true; back = true; }
      } else if (k === "darts") {
        if (ahead && aheadD < 45 && aheadDot > 0.96) use = true;
        else if (behind && behindD < 25 && behindDot > 0.96) { use = true; back = true; }
      } else if (k === "storm") use = leader !== null && leader.score >= f.score;
      else if (k === "surge") use = clearAhead && r.controller.forwardSpeed > 12 && Math.random() < 0.35;
      if (use) {
        f.sel = i;
        this.fire(f, back);
        break;
      }
    }

    // Where to drive: a pickup when there is room, a rival when armed, else cruise
    const armed = f.slots.some((k) => k === "seeker" || k === "darts" || k === "pulse" || k === "trap");
    let goal: { x: number; z: number } | null = null;
    if (f.slots.length < MAX_SLOTS) {
      let bestD = 70;
      for (const p of this.pickups) {
        if (p.cooldown > 0) continue;
        const d = Math.hypot(p.x - r.x, p.z - r.z);
        if (d < bestD) { bestD = d; goal = { x: p.x, z: p.z }; }
      }
    }
    if (!goal && armed) {
      const target = ahead ?? this.pickTarget(f, fx, fz, -1, 80);
      if (target) goal = { x: target.racer.x, z: target.racer.z };
    }
    if (goal) {
      this.grid.clampInside(goal, 0.8); // never chase anything right up to the edge
    }
    brain.goal = goal;
  }
}

function randomKind(): PowerKind {
  let total = 0;
  for (const k of KINDS) total += POWERS[k].weight;
  let roll = Math.random() * total;
  for (const k of KINDS) {
    roll -= POWERS[k].weight;
    if (roll <= 0) return k;
  }
  return "surge";
}
