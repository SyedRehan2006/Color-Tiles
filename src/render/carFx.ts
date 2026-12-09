import * as THREE from "three";
import { Particles } from "./tireFx";
import { carfx } from "./fxParams";
import { rigOf, type CarRig } from "./carRig";
import { groundAt } from "../game/ground";
import { settings } from "../game/settings";
import { isNeonTheme } from "./theme";
import type { Racer } from "../game/racer";

// Per-car effects for every theme (docs/release/06_car-effects.md, built in docs/release/impl/P2_car-effects.md):
//   - wheels: spin with speed (backward in reverse), front wheels steer, rear wheelspin in drifts, keep
//     spinning in the air, a blur disc instead of the spokes at speed
//   - body motion: a small roll in turns, nose up/down on speeding up/braking, a dip on landing, a faint
//     engine shake. Damped springs (frame-rate independent), on the body only, so the wheels stay planted.
//   - brake lights flare; a soft headlight glow on the floor
//   - light trails from the tail lights and exhaust flame pops (both "try once", behind switches)
//   - impact sparks when two cars hit, half in each car's color
// Everything reads the car's state (CarController's steerNow/throttleNow/speedNow/braking/reversing, the body's
// velocity, grounded, drifting), never the keyboard, so bots and (later) other players' cars look the same.
// Pools only: nothing is allocated per frame. Decoration only: nothing here touches physics.
// Unity comparison: like one manager MonoBehaviour that drives every car's wheel and body transforms in
// LateUpdate, plus a few pooled particle systems and one instanced decal mesh.
//
// Call update() once per rendered frame after the cars are placed (racer.render), and impact() from the
// resolveBumps callback.

export type FxQuality = "low" | "medium" | "high";

const NEAR = 45; // m: only cars this close to the camera target make particles and trails
const DEG = Math.PI / 180;
const ROLL_CENTER_Y = -0.12; // model space: the body leans around a point a little below its middle (near the axles)
const MAX_SUB = 1 / 240; // s: the body springs are stepped at least this finely (same result at 30, 60 or 144 fps)
// Exhaust tips in model space (retroCars.ts)
const EXHAUSTS: [number, number, number][] = [[-0.25, -0.1, 1.08], [0.25, -0.1, 1.08]];
const DEFAULT_TAILS: number[][] = [[-0.3, 0.1, 1.02], [0.3, 0.1, 1.02]];

const TRAIL_PTS = 28; // points per ribbon (the live head + stored points)
const RIBBONS = 40; // ribbon slots (2 per car)
const GLOW_MAX = 40;
const HALO_MAX = 48; // brake light halos (2 per car)
const GLOW_SAMPLES = [0.1, 0.5, 0.9]; // where along the glow the floor must be solid
const SPARK_MAX = 500;
const POP_MAX = 240;

interface CarState {
  model: THREE.Object3D | null;
  rig: CarRig | null;
  frame: number;
  // wheels
  spinF: number; // wheel angles (rad)
  spinR: number;
  wF: number; // wheel spin speeds (rad/s, + = rolling forward)
  wR: number;
  blurF: boolean; // spokes swapped for the blurred look
  blurR: boolean;
  // body springs: value and velocity per axis
  roll: number;
  rollV: number;
  pitch: number;
  pitchV: number;
  heave: number;
  heaveV: number;
  accel: number; // smoothed forward acceleration (m/s²)
  prevSpeed: number;
  wasGrounded: boolean;
  prevVy: number;
  phase: number; // idle shake offset, so the cars don't shake in step
  bodyReset: boolean; // the body transform is at rest (so a switched-off effect writes it once)
  // lights
  brake: number; // current brake light multiplier
  glow: number; // headlight glow fade 0..1
  // trails: two ribbon slots (-1 = none free)
  ribbon: [number, number];
  // exhaust pops
  prevThrottle: number;
  popsLeft: number;
  popTimer: number;
  popCool: number;
  // impact sparks
  lastImpact: number;
}

// Dev-only overrides for screenshots and checks (window.__carfx.force, or ?carfx=brake,steer:1,speed:30,drift,impact)
interface DevForce {
  brake?: boolean;
  steer?: number;
  speed?: number;
  drift?: boolean;
  impact?: boolean; // a test burst at the followed car's nose every 0.6 s
}

export class CarFx {
  readonly group = new THREE.Group();
  private time = 0;
  private frameNo = 0;
  private states = new Map<Racer, CarState>();
  private quality: FxQuality = "high";
  private focus = new THREE.Vector3();
  private solidAt: (x: number, z: number) => boolean;

  // pools
  private sparks = new Particles(SPARK_MAX, -14, 0.8, -0.5, 3);
  private flames = new Particles(POP_MAX, 1.5, 6, 0.9, 1.4);
  private glowMesh: THREE.InstancedMesh;
  private glowMat: THREE.MeshBasicMaterial;
  private haloMesh: THREE.InstancedMesh;
  private haloN = 0;
  private hot = new THREE.Color(0.2, 0.035, 0.035); // added to a flaring brake light, so it reads hotter (red alone just saturates)
  private haloColor = new THREE.Color(0xff2a3a);
  private ribbonGeo = new THREE.BufferGeometry();
  private ribbonPos: Float32Array;
  private ribbonCol: Float32Array;
  private ribbonMesh: THREE.Mesh;
  private ribbonFree: number[] = [];
  private ribbonDirty = new Uint8Array(RIBBONS); // 1 = drawn last frame (must be written or collapsed)
  // stored trail points per ribbon slot: a ring of TRAIL_PTS - 1 points (x, y, z, time, brightness)
  private tp = new Float32Array(RIBBONS * TRAIL_PTS * 5);
  private tHead = new Int16Array(RIBBONS);
  private tCount = new Int16Array(RIBBONS);
  private lin = new Float32Array(TRAIL_PTS * 3); // one ribbon's points in order (scratch)
  private linF = new Float32Array(TRAIL_PTS); // ... and their brightness

  // scratch (no allocations per frame)
  private v = new THREE.Vector3();
  private v2 = new THREE.Vector3();
  private v3 = new THREE.Vector3();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();
  private m = new THREE.Matrix4();
  private s = new THREE.Vector3();
  private up = new THREE.Vector3(0, 1, 0);
  private colA = new THREE.Color();
  private colB = new THREE.Color();
  private red = new THREE.Color(0xff1030);
  private flameCore = new THREE.Color(0xfff0c0);
  private flameOuter = new THREE.Color(0xff5a1a);
  private flameBlue = new THREE.Color(0x4a7bff);
  private black = new THREE.Color(0, 0, 0);
  private avgVel = { x: 0, y: 0, z: 0 };
  private dev: DevForce | null = null;
  private devTimer = 0;

  // solidAt: is there a tile under this point (TileGrid.isSolidAt), for the headlight glow
  constructor(scene: THREE.Scene, solidAt: (x: number, z: number) => boolean) {
    this.solidAt = solidAt;

    // Headlight glow: one flat quad per car, drawn as one instanced mesh. The quad's near edge sits at the
    // nose and it reaches forward (-Z); the texture is a soft cone.
    const plane = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0, -0.5);
    this.glowMat = new THREE.MeshBasicMaterial({
      map: glowTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    this.glowMesh = new THREE.InstancedMesh(plane, this.glowMat, GLOW_MAX);
    this.glowMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.glowMesh.setColorAt(0, this.black); // creates the per-instance color (brightness) buffer
    this.glowMesh.instanceColor!.setUsage(THREE.DynamicDrawUsage);
    this.glowMesh.count = 0;
    this.glowMesh.frustumCulled = false;
    this.glowMesh.renderOrder = 4; // with the skid marks: after the glass tiles

    // Brake light halos: soft red camera-facing quads, one instanced mesh for every car
    this.haloMesh = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ map: haloTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
      HALO_MAX,
    );
    this.haloMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.haloMesh.setColorAt(0, this.black);
    this.haloMesh.instanceColor!.setUsage(THREE.DynamicDrawUsage);
    this.haloMesh.count = 0;
    this.haloMesh.frustumCulled = false;
    this.haloMesh.renderOrder = 7;

    // Trails: every ribbon in one buffer, one draw call
    const verts = RIBBONS * TRAIL_PTS * 2;
    this.ribbonPos = new Float32Array(verts * 3);
    this.ribbonCol = new Float32Array(verts * 3);
    this.ribbonGeo.setAttribute("position", new THREE.BufferAttribute(this.ribbonPos, 3).setUsage(THREE.DynamicDrawUsage));
    this.ribbonGeo.setAttribute("color", new THREE.BufferAttribute(this.ribbonCol, 3).setUsage(THREE.DynamicDrawUsage));
    const idx: number[] = [];
    for (let r = 0; r < RIBBONS; r++) {
      for (let i = 0; i < TRAIL_PTS - 1; i++) {
        const a = (r * TRAIL_PTS + i) * 2;
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    this.ribbonGeo.setIndex(idx);
    this.ribbonMesh = new THREE.Mesh(
      this.ribbonGeo,
      new THREE.MeshBasicMaterial({
        vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      }),
    );
    this.ribbonMesh.frustumCulled = false;
    this.ribbonMesh.renderOrder = 7;
    for (let r = RIBBONS - 1; r >= 0; r--) this.ribbonFree.push(r);

    this.sparks.points.renderOrder = 6;
    this.flames.points.renderOrder = 6;
    this.group.add(this.glowMesh, this.haloMesh, this.ribbonMesh, this.sparks.points, this.flames.points);
    scene.add(this.group);

    if (import.meta.env.DEV) this.setupDev();
  }

  // Graphics level (P4 drives this). Low: wheels (no blur discs), body motion and brake lights only. Medium: adds the skid
  // marks/smoke (see tireFxAllowed) and fewer impact sparks. High: everything.
  setQuality(q: FxQuality) {
    this.quality = q;
  }
  get qualityLevel() {
    return this.quality;
  }
  // main.ts gates tireFx (skid marks + smoke) with this
  get tireFxAllowed() {
    return this.quality !== "low";
  }

  // focus: the car the camera follows (particles and trails only near it); cam: the camera position (trails face it)
  update(dt: number, racers: Racer[], focus: THREE.Vector3, cam: THREE.Vector3) {
    this.time += dt;
    this.frameNo++;
    this.focus.copy(focus);
    const high = this.quality === "high";
    // The headlight glow and light trails are lights in the dark: only in the neon (night) themes. On the bright
    // daylight tiles an additive glow just washes the tile colors out.
    const night = isNeonTheme(settings.theme);
    const p = carfx;
    this.sparks.material.uniforms.uTime.value = this.time;
    this.flames.material.uniforms.uTime.value = this.time;
    this.sparks.material.uniforms.uBright.value = p.impactBrightness;
    this.flames.material.uniforms.uBright.value = p.popBrightness;
    this.glowMat.color.setHex(p.headGlowColor).multiplyScalar(p.headGlowStrength);
    const dev = import.meta.env.DEV ? this.dev : null;

    let glowN = 0;
    let ribbonsUsed = false;
    this.haloN = 0;
    for (const r of racers) {
      const st = this.stateOf(r);
      st.frame = this.frameNo;
      const model = r.mesh.children[0] ?? null;
      if (model !== st.model) {
        // A new model (setLook / theme change): its own rig, wheels back to the sharp look
        st.model = model;
        st.rig = rigOf(model);
        st.blurF = st.blurR = false;
        st.bodyReset = false;
        st.brake = 1; // the new tail material starts at its normal color
      }
      const rig = st.rig;
      const c = r.controller;
      const live = !r.fallen && r.mesh.visible;
      const vel = r.body.linvel();
      const scale = r.carScale;
      let speed = c.speedNow;
      let steer = c.steerNow;
      let drifting = c.drifting;
      let braking = c.braking || c.reversing;
      if (dev && r.isPlayer) {
        if (dev.speed !== undefined) speed = dev.speed;
        if (dev.steer !== undefined) steer = dev.steer;
        if (dev.drift !== undefined) drifting = dev.drift;
        if (dev.brake !== undefined) braking = dev.brake;
      }
      const grounded = c.grounded && !r.tumbling;

      if (rig && live) {
        this.wheels(st, rig, dt, speed, steer, drifting, grounded, scale);
        this.body(st, rig, r, dt, speed, grounded);
        this.brakeLights(st, rig, dt, braking);
      }
      st.wasGrounded = grounded;
      st.prevVy = vel.y;

      const near = live && Math.hypot(r.mesh.position.x - focus.x, r.mesh.position.z - focus.z) < NEAR;
      // Headlight glow on the floor (high only)
      if (high && night && p.headGlow && glowN < GLOW_MAX) {
        if (this.headGlow(st, r, dt, grounded && live, glowN)) glowN++;
      } else st.glow = 0;

      // Trails and pops need the body's world matrix (the tail lights and exhausts move with the lean)
      const wantTrail = high && night && p.trails && near && rig !== null;
      const wantPops = high && p.pops && near && rig !== null;
      const wantHalo = rig !== null && live && p.brakeLights && p.brakeGlow > 0 && st.brake > 1.02;
      if (wantTrail || wantPops || wantHalo) r.mesh.updateMatrixWorld(true);
      if (wantHalo) this.halos(st, r, rig!, cam);
      if (wantTrail) {
        this.trails(st, r, rig!, Math.hypot(vel.x, vel.z), cam);
        ribbonsUsed = true;
      } else this.dropTrails(st);
      if (wantPops) this.pops(st, r, rig!, dt, speed, grounded);
      else st.prevThrottle = c.throttleNow;
    }
    this.haloMesh.count = this.haloN;
    if (this.haloN > 0) {
      this.haloMesh.instanceMatrix.needsUpdate = true;
      this.haloMesh.instanceColor!.needsUpdate = true;
    }
    this.glowMesh.count = glowN;
    if (glowN > 0) {
      this.glowMesh.instanceMatrix.needsUpdate = true;
      this.glowMesh.instanceColor!.needsUpdate = true;
    }

    // Cars that left (match restart makes new ones): free their ribbon slots
    this.states.forEach(this.sweep);
    this.flushRibbons(ribbonsUsed);

    if (dev?.impact && racers.length > 0) {
      this.devTimer -= dt;
      if (this.devTimer <= 0) {
        this.devTimer = 0.6;
        const a = racers.find((x) => x.isPlayer) ?? racers[0];
        const b = racers.find((x) => x !== a) ?? a;
        const y = a.yaw;
        const fx = -Math.sin(y);
        const fz = -Math.cos(y);
        this.burst(a.x + fx * a.halfLength * 1.05, a.z + fz * a.halfLength * 1.05, fx, fz, a.carColor, b.carColor, 20, a.carScale, a.body.linvel());
      }
    }
    this.sparks.flush();
    this.flames.flush();
  }

  // Two cars hit (from resolveBumps): sparks at the contact, half in each car's color, more for a harder hit
  impact(a: Racer, b: Racer, closingSpeed: number) {
    if (!carfx.impact || this.quality === "low") return;
    const mx = (a.x + b.x) / 2;
    const mz = (a.z + b.z) / 2;
    if (Math.hypot(mx - this.focus.x, mz - this.focus.z) > NEAR) return;
    // One burst per hit: cars pushing against each other would otherwise fire every tick
    const sa = this.stateOf(a);
    const sb = this.stateOf(b);
    if (this.time - sa.lastImpact < 0.12 && this.time - sb.lastImpact < 0.12) return;
    sa.lastImpact = sb.lastImpact = this.time;
    let nx = b.x - a.x;
    let nz = b.z - a.z;
    const len = Math.hypot(nx, nz) || 1;
    nx /= len;
    nz /= len;
    const va = a.body.linvel();
    const vb = b.body.linvel();
    this.avgVel.x = (va.x + vb.x) / 2;
    this.avgVel.z = (va.z + vb.z) / 2;
    this.burst(mx, mz, nx, nz, a.carColor, b.carColor, closingSpeed, (a.carScale + b.carScale) / 2, this.avgVel);
  }

  // The spark burst itself. (nx, nz): direction from car A to car B.
  private burst(x: number, z: number, nx: number, nz: number, colorA: number, colorB: number, speed: number, scale: number, carVel: { x: number; y: number; z: number }) {
    const p = carfx;
    const t = Math.min(1, Math.max(0, (speed - 1.5) / Math.max(0.1, p.impactFullSpeed - 1.5)));
    const qMul = this.quality === "medium" ? 0.5 : 1;
    const count = Math.max(2, Math.round((3 + (p.impactCount - 3) * t * t) * qMul));
    const y = groundAt(x, z) + 0.18 * scale; // bumper height
    const sx = -nz; // sideways from the contact
    const sz = nx;
    const spd = p.impactSpeed * (0.35 + 0.65 * t);
    this.colA.setHex(colorA);
    this.colB.setHex(colorB);
    for (let i = 0; i < count; i++) {
      const fromA = i % 2 === 0;
      const side = Math.random() < 0.5 ? -1 : 1;
      const out = spd * (0.4 + Math.random() * 0.8);
      const back = (fromA ? -1 : 1) * spd * 0.3 * Math.random(); // each car's sparks lean back toward its own side
      this.sparks.spawn(
        x + (Math.random() - 0.5) * 0.3 * scale, y, z + (Math.random() - 0.5) * 0.3 * scale,
        carVel.x * 0.5 + sx * side * out + nx * back,
        (1.5 + Math.random() * 3.5) * (0.6 + 0.6 * t),
        carVel.z * 0.5 + sz * side * out + nz * back,
        this.time, 0.3 + Math.random() * 0.35, p.impactSize * (0.7 + 0.6 * t) * Math.sqrt(scale), fromA ? this.colA : this.colB,
      );
    }
  }

  // Remove everything on screen (not needed between rounds: all of it fades within a second)
  clear() {
    this.sparks.clear();
    this.flames.clear();
    for (const st of this.states.values()) this.dropTrails(st);
  }

  // (a stored callback, so the per-frame sweep allocates nothing)
  private sweep = (st: CarState, r: Racer) => {
    if (st.frame !== this.frameNo) {
      this.dropTrails(st);
      this.states.delete(r);
    }
  };

  private stateOf(r: Racer): CarState {
    let st = this.states.get(r);
    if (!st) {
      st = {
        model: null, rig: null, frame: 0,
        spinF: 0, spinR: 0, wF: 0, wR: 0, blurF: false, blurR: false,
        roll: 0, rollV: 0, pitch: 0, pitchV: 0, heave: 0, heaveV: 0, accel: 0, prevSpeed: 0,
        wasGrounded: true, prevVy: 0, phase: Math.random() * 100, bodyReset: false,
        brake: 1, glow: 0, ribbon: [-1, -1],
        prevThrottle: 0, popsLeft: 0, popTimer: 0, popCool: 0, lastImpact: -1,
      };
      this.states.set(r, st);
    }
    return st;
  }

  // ---- Wheels ----
  private wheels(st: CarState, rig: CarRig, dt: number, speed: number, steer: number, drifting: boolean, grounded: boolean, scale: number) {
    const p = carfx;
    const R = rig.radius * scale; // wheel radius in the world
    if (!p.wheels) {
      st.wF = st.wR = 0;
      st.spinF = st.spinR = 0;
      steer = 0;
    } else if (grounded) {
      // On the ground the wheels roll with the car (eased a little so a landing or a drift doesn't snap)
      const roll = speed / R;
      const k = 1 - Math.exp(-25 * dt);
      st.wF += (roll - st.wF) * k;
      st.wR += (roll * (drifting ? p.wheelspin : 1) - st.wR) * k;
    } else {
      // In the air they keep turning and slowly run down
      const k = Math.exp(-p.airSpinDown * dt);
      st.wF *= k;
      st.wR *= k;
    }
    // Rolling forward turns the top of the wheel toward the nose (-Z): a negative turn about the axle (X)
    st.spinF = (st.spinF - st.wF * dt) % (Math.PI * 2);
    st.spinR = (st.spinR - st.wR * dt) % (Math.PI * 2);
    const steerAngle = -steer * p.steerMax * DEG; // steering right turns the wheels clockwise seen from above (-Y)

    // Blur at speed: the disc fades in, the spokes go once it's mostly there
    // (the blur discs are extra draw calls, so not on Low; the spokes then just spin)
    const blurOn = p.wheels && p.wheelBlur && this.quality !== "low" && rig.blurMats.length === 2;
    const bF = blurOn ? smooth(p.blurStart, p.blurFull, Math.abs(st.wF) * R) : 0;
    const bR = blurOn ? smooth(p.blurStart, p.blurFull, Math.abs(st.wR) * R) : 0;
    if (rig.blurMats.length === 2) {
      rig.blurMats[0].opacity = bF * p.blurOpacity;
      rig.blurMats[1].opacity = bR * p.blurOpacity;
    }
    const wantF = bF > 0.5;
    const wantR = bR > 0.5;
    for (const w of rig.wheels) {
      w.spin.rotation.x = w.front ? st.spinF : st.spinR;
      w.pivot.rotation.y = w.front ? steerAngle : 0;
      const b = w.front ? bF : bR;
      if (w.blur) w.blur.visible = b > 0.01;
      const want = w.front ? wantF : wantR;
      if (rig.sharpMats && rig.blurredMats && want !== (w.front ? st.blurF : st.blurR)) {
        w.spin.material = want ? rig.blurredMats : rig.sharpMats;
      }
    }
    st.blurF = wantF;
    st.blurR = wantR;
  }

  // ---- Body motion ----
  private body(st: CarState, rig: CarRig, r: Racer, dt: number, speed: number, grounded: boolean) {
    const p = carfx;
    const b = rig.body;
    if (!p.body || r.tumbling || dt <= 0) {
      // Off (or tumbling: the whole car is a rigid body then): the body sits still on the wheels
      if (!st.bodyReset || r.tumbling) {
        st.roll = st.rollV = st.pitch = st.pitchV = st.heave = st.heaveV = st.accel = 0;
        b.position.set(0, 0, 0);
        b.rotation.set(0, 0, 0);
        st.bodyReset = true;
      }
      st.prevSpeed = speed;
      return;
    }
    st.bodyReset = false;

    // Forward acceleration, smoothed (the speed only changes on physics ticks, so per frame it is lumpy)
    const raw = Math.max(-80, Math.min(80, (speed - st.prevSpeed) / dt));
    st.prevSpeed = speed;
    st.accel += (raw - st.accel) * (1 - Math.exp(-dt / 0.12));

    let rollT = 0;
    let pitchT = 0;
    if (grounded) {
      // Sideways pull in a turn = speed x turn rate. The body leans away from the turn (outward).
      const yawRate = r.body.angvel().y; // + = turning left
      // Turning right (yawRate < 0 going forward) pulls the body to the left: left side down, which is a
      // positive roll about Z (racer.ts uses the same axes). Reversing flips the speed, so it stays right.
      const lat = speed * yawRate; // m/s² toward the inside of the turn, signed
      rollT = soft((-lat / 10) * p.rollPerG, p.rollMax) * DEG;
      pitchT = soft(st.accel / 10 * p.pitchPerG, p.pitchMax) * DEG; // + = nose up when speeding up
    }
    // Landing: a quick dip of the whole body, then it settles
    if (grounded && !st.wasGrounded && st.prevVy < -3) {
      const w = 2 * Math.PI * p.springHz;
      st.heaveV -= Math.min(1, -st.prevVy / 15) * p.landDip * w * 1.6;
    }

    // Damped springs, stepped in small fixed slices so 30, 60 and 144 fps give the same motion
    const w = 2 * Math.PI * p.springHz;
    const k = w * w;
    const c = 2 * p.springDamping * w;
    const n = Math.min(40, Math.ceil(dt / MAX_SUB));
    const h = dt / n;
    for (let i = 0; i < n; i++) {
      st.rollV += (k * (rollT - st.roll) - c * st.rollV) * h;
      st.roll += st.rollV * h;
      st.pitchV += (k * (pitchT - st.pitch) - c * st.pitchV) * h;
      st.pitch += st.pitchV * h;
      st.heaveV += (k * (0 - st.heave) - c * st.heaveV) * h;
      st.heave += st.heaveV * h;
    }

    // Engine shake: a faint, slow-ish tremble (two mixed tones, under 15 Hz so 30 fps doesn't turn it into jitter)
    const t = this.time + st.phase;
    const shake = p.idleShake * 0.001 * (1 + 0.5 * Math.abs(r.controller.throttleNow));
    const sy = shake * (0.6 * Math.sin(t * 2 * Math.PI * 9) + 0.4 * Math.sin(t * 2 * Math.PI * 13.3));
    const sr = shake * 0.8 * Math.sin(t * 2 * Math.PI * 11.1 + 1.3);

    // Lean around the roll center (near the axles), so the body tips instead of swinging around its middle
    this.e.set(st.pitch, 0, st.roll + sr);
    b.quaternion.setFromEuler(this.e);
    this.v.set(0, ROLL_CENTER_Y, 0);
    this.v2.copy(this.v).applyQuaternion(b.quaternion);
    b.position.copy(this.v).sub(this.v2);
    b.position.y += st.heave + sy;
  }

  // ---- Lights ----
  private brakeLights(st: CarState, rig: CarRig, dt: number, braking: boolean) {
    if (!rig.tailMat) return;
    const target = carfx.brakeLights && braking ? carfx.brakeFlare : 1;
    const next = st.brake + (target - st.brake) * (1 - Math.exp(-18 * dt));
    if (Math.abs(next - st.brake) < 1e-4) return;
    st.brake = next;
    rig.tailMat.color.copy(rig.tailBase).multiplyScalar(next);
    if (next > 1) {
      const c = rig.tailMat.color;
      c.setRGB(c.r + this.hot.r * (next - 1), c.g + this.hot.g * (next - 1), c.b + this.hot.b * (next - 1));
    }
  }

  // A soft halo at each tail light while braking, facing the camera (hidden by the car's own body from the front)
  private halos(st: CarState, r: Racer, rig: CarRig, cam: THREE.Vector3) {
    const p = carfx;
    const lights: number[][] = (st.model!.userData.tailLights as number[][] | undefined) ?? DEFAULT_TAILS;
    const k = Math.min(1, (st.brake - 1) / Math.max(0.01, p.brakeFlare - 1)); // 0 .. 1 with the flare
    const size = p.brakeGlow * r.carScale;
    for (let i = 0; i < lights.length && this.haloN < HALO_MAX; i++) {
      const L = lights[i];
      const pos = this.v.set(L[0], L[1], L[2] + 0.04).applyMatrix4(rig.body.matrixWorld);
      this.m.lookAt(cam, pos, this.up); // the quad's +Z toward the camera
      this.m.setPosition(pos);
      this.m.scale(this.s.set(size, size * 0.7, 1));
      this.haloMesh.setMatrixAt(this.haloN, this.m);
      this.colA.copy(this.haloColor).multiplyScalar(k * 0.75);
      this.haloMesh.setColorAt(this.haloN, this.colA);
      this.haloN++;
    }
  }

  // Writes this car's glow instance at slot i; returns false if there is nothing to draw
  private headGlow(st: CarState, r: Racer, dt: number, onFloor: boolean, i: number) {
    const p = carfx;
    const scale = r.carScale;
    const yaw = r.yaw;
    const fx = -Math.sin(yaw);
    const fz = -Math.cos(yaw);
    const len = p.headGlowLength * scale;
    const noseX = r.mesh.position.x + fx * r.halfLength * 0.95;
    const noseZ = r.mesh.position.z + fz * r.halfLength * 0.95;
    // Only over solid tiles (all of it), and only on flat floor (the Blur bowl's wall would cut through a flat quad)
    let want = onFloor;
    if (want) {
      const g0 = groundAt(noseX, noseZ);
      for (const d of GLOW_SAMPLES) {
        const x = noseX + fx * len * d;
        const z = noseZ + fz * len * d;
        if (!this.solidAt(x, z) || Math.abs(groundAt(x, z) - g0) > 0.05) {
          want = false;
          break;
        }
      }
    }
    st.glow += ((want ? 1 : 0) - st.glow) * (1 - Math.exp(-(want ? 6 : 14) * dt));
    if (st.glow < 0.01) return false;
    this.q.setFromAxisAngle(this.up, yaw);
    this.v.set(noseX, groundAt(noseX, noseZ) + 0.035, noseZ);
    this.s.set(p.headGlowWidth * scale, 1, len);
    this.m.compose(this.v, this.q, this.s);
    this.glowMesh.setMatrixAt(i, this.m);
    this.colA.setScalar(st.glow);
    this.glowMesh.setColorAt(i, this.colA);
    return true;
  }

  // ---- Light trails ----
  private trails(st: CarState, r: Racer, rig: CarRig, speed: number, cam: THREE.Vector3) {
    const p = carfx;
    const model = st.model!;
    const lights: number[][] = (model.userData.tailLights as number[][] | undefined) ?? DEFAULT_TAILS;
    const bright = smooth(p.trailMinSpeed * 0.85, p.trailMinSpeed * 1.15, speed);
    const color = p.trailCarColor ? this.colB.setHex(r.carColor) : this.colB.copy(this.red);
    const spacing = 0.35 * r.carScale;
    for (let k = 0; k < 2; k++) {
      let slot = st.ribbon[k];
      if (slot < 0) {
        if (bright <= 0) continue; // no slot needed until the car is fast
        slot = this.ribbonFree.pop() ?? -1;
        if (slot < 0) continue;
        st.ribbon[k] = slot;
        this.tCount[slot] = 0;
      }
      const L = lights[Math.min(k, lights.length - 1)];
      const head = this.v.set(L[0], L[1], L[2]).applyMatrix4(rig.body.matrixWorld);
      const base = slot * TRAIL_PTS * 5;
      const cap = TRAIL_PTS - 1;
      // Drop points that have faded out
      while (this.tCount[slot] > 0) {
        const oldest = (this.tHead[slot] - this.tCount[slot] + 1 + cap) % cap;
        if (this.time - this.tp[base + oldest * 5 + 3] < p.trailTime) break;
        this.tCount[slot]--;
      }
      // A respawn jump is not a trail: start over
      if (this.tCount[slot] > 0) {
        const n = base + this.tHead[slot] * 5;
        const d = Math.hypot(head.x - this.tp[n], head.y - this.tp[n + 1], head.z - this.tp[n + 2]);
        if (d > 8 * r.carScale) this.tCount[slot] = 0;
      }
      // Store a point every `spacing` meters while fast
      if (bright > 0) {
        let add = this.tCount[slot] === 0;
        if (!add) {
          const n = base + this.tHead[slot] * 5;
          add = Math.hypot(head.x - this.tp[n], head.y - this.tp[n + 1], head.z - this.tp[n + 2]) > spacing;
        }
        if (add) {
          const h = (this.tHead[slot] + 1) % cap;
          this.tHead[slot] = h;
          this.tCount[slot] = Math.min(cap, this.tCount[slot] + 1);
          const n = base + h * 5;
          this.tp[n] = head.x;
          this.tp[n + 1] = head.y;
          this.tp[n + 2] = head.z;
          this.tp[n + 3] = this.time;
          this.tp[n + 4] = bright;
        }
      }
      if (this.tCount[slot] === 0 && bright <= 0) {
        this.freeSlot(st, k);
        continue;
      }
      this.writeRibbon(slot, head.x, head.y, head.z, bright, color, p.trailWidth * Math.sqrt(r.carScale), cam);
    }
  }

  // Fill one ribbon's vertices: the live head, then the stored points from newest to oldest
  private writeRibbon(slot: number, hx: number, hy: number, hz: number, headBright: number, color: THREE.Color, width: number, cam: THREE.Vector3) {
    const p = carfx;
    const cap = TRAIL_PTS - 1;
    const base = slot * TRAIL_PTS * 5;
    const count = this.tCount[slot] + 1;
    const vb = slot * TRAIL_PTS * 2 * 3;
    // Lay the points out in order: 0 = the live head, then the stored points from newest to oldest
    const L = this.lin;
    const F = this.linF;
    L[0] = hx;
    L[1] = hy;
    L[2] = hz;
    F[0] = headBright;
    for (let j = 1; j < count; j++) {
      const n = base + ((this.tHead[slot] - j + 1 + cap) % cap) * 5;
      L[j * 3] = this.tp[n];
      L[j * 3 + 1] = this.tp[n + 1];
      L[j * 3 + 2] = this.tp[n + 2];
      const age = (this.time - this.tp[n + 3]) / p.trailTime;
      F[j] = this.tp[n + 4] * Math.max(0, 1 - age) * (1 - age * 0.3);
    }
    F[count - 1] = 0; // the tail end fades to nothing
    let lx = hx;
    let ly = hy;
    let lz = hz;
    for (let j = 0; j < TRAIL_PTS; j++) {
      const o = vb + j * 6;
      if (j >= count) {
        // Unused: collapse onto the last point, black (draws nothing)
        this.ribbonPos[o] = this.ribbonPos[o + 3] = lx;
        this.ribbonPos[o + 1] = this.ribbonPos[o + 4] = ly;
        this.ribbonPos[o + 2] = this.ribbonPos[o + 5] = lz;
        this.ribbonCol.fill(0, o, o + 6);
        continue;
      }
      const x = L[j * 3];
      const y = L[j * 3 + 1];
      const z = L[j * 3 + 2];
      const a = Math.max(0, j - 1) * 3;
      const b = Math.min(count - 1, j + 1) * 3;
      this.v2.set(L[a] - L[b], L[a + 1] - L[b + 1], L[a + 2] - L[b + 2]); // along the trail
      this.v3.set(cam.x - x, cam.y - y, cam.z - z); // toward the camera
      this.v2.cross(this.v3);
      const l = this.v2.length();
      if (l > 1e-6) this.v2.multiplyScalar(width / 2 / l);
      else this.v2.set(0, width / 2, 0);
      this.ribbonPos[o] = x - this.v2.x;
      this.ribbonPos[o + 1] = y - this.v2.y;
      this.ribbonPos[o + 2] = z - this.v2.z;
      this.ribbonPos[o + 3] = x + this.v2.x;
      this.ribbonPos[o + 4] = y + this.v2.y;
      this.ribbonPos[o + 5] = z + this.v2.z;
      const s = F[j] * p.trailBrightness;
      this.ribbonCol[o] = this.ribbonCol[o + 3] = color.r * s;
      this.ribbonCol[o + 1] = this.ribbonCol[o + 4] = color.g * s;
      this.ribbonCol[o + 2] = this.ribbonCol[o + 5] = color.b * s;
      lx = x;
      ly = y;
      lz = z;
    }
    this.ribbonDirty[slot] = 2; // written this frame
  }

  private freeSlot(st: CarState, k: number) {
    const slot = st.ribbon[k];
    if (slot < 0) return;
    this.tCount[slot] = 0;
    this.ribbonFree.push(slot);
    st.ribbon[k] = -1;
    if (this.ribbonDirty[slot]) this.collapse(slot);
  }

  private dropTrails(st: CarState) {
    this.freeSlot(st, 0);
    this.freeSlot(st, 1);
  }

  private collapse(slot: number) {
    const vb = slot * TRAIL_PTS * 2 * 3;
    this.ribbonPos.fill(0, vb, vb + TRAIL_PTS * 6);
    this.ribbonCol.fill(0, vb, vb + TRAIL_PTS * 6);
    this.ribbonDirty[slot] = 3; // must be uploaded once more
  }

  private flushRibbons(used: boolean) {
    let upload = used;
    for (let s = 0; s < RIBBONS; s++) {
      const d = this.ribbonDirty[s];
      if (d === 3) {
        upload = true;
        this.ribbonDirty[s] = 0;
      } else if (d === 2) {
        upload = true;
        this.ribbonDirty[s] = 1; // drawn; next frame either written again or collapsed when freed
      }
    }
    if (upload) {
      this.ribbonGeo.attributes.position.needsUpdate = true;
      this.ribbonGeo.attributes.color.needsUpdate = true;
    }
  }

  // ---- Exhaust pops ----
  private pops(st: CarState, r: Racer, rig: CarRig, dt: number, speed: number, grounded: boolean) {
    const p = carfx;
    const thr = r.controller.throttleNow;
    st.popCool = Math.max(0, st.popCool - dt);
    if (st.popCool <= 0 && grounded) {
      // Flooring it from (nearly) standing, or letting off at high speed: a few quick pops
      if (st.prevThrottle <= 0 && thr > 0.5 && Math.abs(speed) < p.popLaunchSpeed) {
        st.popsLeft = 2 + Math.floor(Math.random() * 2);
        st.popTimer = 0.05;
        st.popCool = 1.2;
      } else if (st.prevThrottle > 0 && thr <= 0 && speed > p.popLiftSpeed) {
        st.popsLeft = 3 + Math.floor(Math.random() * 3);
        st.popTimer = 0.04;
        st.popCool = 1.2;
      }
    }
    st.prevThrottle = thr;
    if (st.popsLeft <= 0) return;
    st.popTimer -= dt;
    if (st.popTimer > 0) return;
    st.popsLeft--;
    st.popTimer = 0.05 + Math.random() * 0.07;
    const vel = r.body.linvel();
    const m = rig.body.matrixWorld;
    // Backward out of the pipes: the car's +Z in the world
    this.v3.set(0, 0, 1).transformDirection(m);
    const size = p.popSize * Math.sqrt(r.carScale);
    for (const [ex, ey, ez] of EXHAUSTS) {
      if (Math.random() < 0.25) continue; // not every pipe every time
      const tip = this.v.set(ex, ey, ez).applyMatrix4(m);
      const out = 2 + Math.random() * 3;
      const vx = vel.x * 0.85 + this.v3.x * out;
      const vz = vel.z * 0.85 + this.v3.z * out;
      this.flames.spawn(tip.x, tip.y, tip.z, vx, 0.2, vz, this.time, 0.07 + Math.random() * 0.05, size * (0.8 + Math.random() * 0.5), this.flameOuter);
      this.flames.spawn(tip.x, tip.y, tip.z, vx, 0.1, vz, this.time, 0.05 + Math.random() * 0.03, size * 0.5, Math.random() < 0.3 ? this.flameBlue : this.flameCore);
    }
  }

  // ---- Dev ----
  private setupDev() {
    const q = new URLSearchParams(location.search).get("carfx");
    const force: DevForce = {};
    if (q) {
      for (const part of q.split(",")) {
        const [k, v] = part.split(":");
        if (k === "brake") force.brake = v !== "0";
        else if (k === "drift") force.drift = v !== "0";
        else if (k === "impact") force.impact = v !== "0";
        else if (k === "steer") force.steer = parseFloat(v);
        else if (k === "speed") force.speed = parseFloat(v);
      }
      this.dev = force;
    }
    (window as unknown as { __carfx: unknown }).__carfx = {
      fx: this,
      force: (f: DevForce | null) => (this.dev = f),
      quality: (q2: FxQuality) => this.setQuality(q2),
    };
  }
}

// 0 below a, 1 above b, smooth in between
function smooth(a: number, b: number, x: number) {
  const t = Math.min(1, Math.max(0, (x - a) / Math.max(1e-6, b - a)));
  return t * t * (3 - 2 * t);
}

// A soft cap: about x for small values, never more than max (tanh), so the lean eases into its limit
function soft(x: number, max: number) {
  return max > 0 ? max * Math.tanh(x / max) : 0;
}

// A round soft glow (brake light halo). Drawn once.
let haloTex: THREE.Texture | null = null;
function haloTexture() {
  if (haloTex) return haloTex;
  const n = 64;
  const c = document.createElement("canvas");
  c.width = c.height = n;
  const ctx = c.getContext("2d")!;
  const g = ctx.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.25, "rgba(255,255,255,0.45)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, n, n);
  haloTex = new THREE.CanvasTexture(c);
  haloTex.colorSpace = THREE.SRGBColorSpace;
  return haloTex;
}

// The headlight cone on the floor: narrow and bright at the nose, wider and fading with distance. Drawn once.
let glowTex: THREE.Texture | null = null;
function glowTexture() {
  if (glowTex) return glowTex;
  const w = 64;
  const h = 128;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d")!;
  const img = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    const v = 1 - (y + 0.5) / h; // canvas row 0 is the far end (v = 1)
    const half = 0.22 + 0.78 * v; // the cone widens away from the car
    const along = smooth(0, 0.08, v) * Math.pow(1 - v, 1.4);
    for (let x = 0; x < w; x++) {
      const u = Math.abs((x + 0.5) / w * 2 - 1); // 0 middle .. 1 edge
      const across = 1 - smooth(half * 0.45, half, u);
      const val = Math.max(0, Math.min(1, along * across));
      const i = (y * w + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = Math.round(val * 255);
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  glowTex = new THREE.CanvasTexture(c);
  glowTex.colorSpace = THREE.SRGBColorSpace;
  return glowTex;
}
