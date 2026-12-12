import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Racer } from "../game/racer";

// The results podium (P6, docs/release/05_game-over-leaderboard.md): three neon blocks in the arena, with the
// real top-3 cars standing on them while the results screen is up. The camera frames it inside the part of the
// screen the results UI leaves free (left side).
//   - 1st in the middle (tallest), 2nd on the camera's left, 3rd on the right
//   - the winner hops, flashes its headlights and gets a confetti burst; 2nd and 3rd idle with their engines
//     running (revs: a little wheelspin and a nod of the body, done by the normal car effects in carFx.ts)
//   - no physics: the cars' bodies are switched off and the cars are placed (Racer.placeStill); the next match's
//     drop puts them back into play
// Cheap: the blocks are one mesh and the neon edges another (two materials), plus a small confetti pool and two
// headlight flares. Everything is made once and reused, nothing is allocated per frame.
// Unity comparison: a prefab that sits disabled in the scene and is switched on for the results screen.

const BLOCK_W = 3; // m, each block's width and depth
const BLOCK_BOTTOM = -1.2; // m: the blocks reach below the tile tops, so they look solid even over a gap
const STEPS = [
  { x: 0, top: 1.25 }, // 1st
  { x: -3.3, top: 0.85 }, // 2nd (camera's left)
  { x: 3.3, top: 0.55 }, // 3rd (camera's right)
];
const NEON_T = 0.07; // m: thickness of the glowing edges

// Camera
const FOV = 40; // degrees, vertical: narrower than the chase camera, so the cars look less stretched
const ELEVATION = 0.3; // rad the camera sits above the podium's middle
const FRAME_RADIUS = 5.3; // m: a ball around the podium and the cars (with a hop) that must fit the free area
const FRAME_Y = 1.4; // m: the middle of that ball above the floor
const SWAY = 0.12; // rad: the camera drifts slowly from side to side
const SWAY_SPEED = 0.3; // rad/s

// Winner
const HOP_EVERY = 1.7; // s between hops
const HOP_TIME = 0.55; // s in the air
const HOP_HEIGHT = 1.1; // m
const FLASH_TIME = 0.16; // s each headlight flash lasts (two per hop)
// Runners-up: engine revs
const REV_EVERY = [0, 2.1, 2.6]; // s between revs (index = place)
const REV_START = [0, 0.5, 1.4]; // s: first rev (so 2nd and 3rd don't rev together)
const REV_TIME = 0.6; // s

const CONFETTI = 180;
const CONFETTI_COLORS = [0xff2a6d, 0x3df5ff, 0xfff200, 0x39ff14, 0xb025ff, 0xffffff];

export interface ScreenRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export class Podium {
  readonly group = new THREE.Group();
  private cars: Racer[] = [];
  private time = 0;
  private camTime = 0;
  private yaw = 0; // the podium's facing (rad): the camera looks along -Z of the group, the cars face it
  private bodyMat = new THREE.MeshStandardMaterial({ color: 0x160c2c, emissive: 0x12062a, roughness: 0.55, metalness: 0.3 });
  private neonMat = new THREE.MeshBasicMaterial({ color: 0x3df5ff });
  private flareMat: THREE.MeshBasicMaterial;
  private flares: THREE.Mesh[] = [];
  private confetti: THREE.InstancedMesh;
  private cPos = new Float32Array(CONFETTI * 3);
  private cVel = new Float32Array(CONFETTI * 3);
  private cRot = new Float32Array(CONFETTI * 3);
  private cSpin = new Float32Array(CONFETTI * 3);
  private cLife = new Float32Array(CONFETTI);
  private cAlive = 0; // pieces still in the air (0 = nothing to update)
  private nextBurst = 0; // confetti burst index (round robin over the pool)
  private hops = 0;
  private vel = { x: 0, y: 0, z: 0 }; // reused for setLinvel (no new object each frame)
  // scratch
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();
  private v = new THREE.Vector3();
  private s = new THREE.Vector3();
  private center = new THREE.Vector3();
  private spinQ = new THREE.Quaternion();
  private upAxis = new THREE.Vector3(0, 1, 0);
  private color = new THREE.Color();

  constructor(scene: THREE.Scene) {
    this.group.visible = false;
    scene.add(this.group);

    // The blocks: one merged mesh
    const blocks = STEPS.map((s) => {
      const h = s.top - BLOCK_BOTTOM;
      return new THREE.BoxGeometry(BLOCK_W, h, BLOCK_W).translate(s.x, BLOCK_BOTTOM + h / 2, 0);
    });
    const body = new THREE.Mesh(mergeGeometries(blocks), this.bodyMat);
    body.receiveShadow = true;
    this.group.add(body);
    for (const g of blocks) g.dispose();

    // The neon: the top edges of each block, a line along the floor in front, and the place as Roman numerals
    // (I, II, III) on the front faces. One merged mesh.
    const neon: THREE.BufferGeometry[] = [];
    const bar = (w: number, h: number, d: number, x: number, y: number, z: number) =>
      neon.push(new THREE.BoxGeometry(w, h, d).translate(x, y, z));
    const half = BLOCK_W / 2;
    STEPS.forEach((s, i) => {
      const y = s.top + NEON_T / 2 - 0.02;
      bar(BLOCK_W + NEON_T, NEON_T, NEON_T, s.x, y, half); // front
      bar(BLOCK_W + NEON_T, NEON_T, NEON_T, s.x, y, -half); // back
      bar(NEON_T, NEON_T, BLOCK_W, s.x - half, y, 0); // sides
      bar(NEON_T, NEON_T, BLOCK_W, s.x + half, y, 0);
      bar(BLOCK_W + NEON_T, NEON_T, NEON_T, s.x, 0.04, half + 0.01); // along the floor
      const n = i + 1; // the numeral: n upright bars in the middle of the front face
      const numH = Math.min(0.42, s.top * 0.55);
      for (let k = 0; k < n; k++) bar(0.11, numH, 0.04, s.x + (k - (n - 1) / 2) * 0.24, s.top * 0.5, half + 0.02);
    });
    this.group.add(new THREE.Mesh(mergeGeometries(neon), this.neonMat));
    for (const g of neon) g.dispose();

    // Headlight flares: two soft glows at the winner's headlights, facing the camera
    this.flareMat = new THREE.MeshBasicMaterial({
      map: flareTexture(), color: 0xfff6d0, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0,
    });
    const quad = new THREE.PlaneGeometry(1, 1);
    for (let i = 0; i < 2; i++) {
      const f = new THREE.Mesh(quad, this.flareMat);
      f.renderOrder = 3;
      f.frustumCulled = false;
      this.flares.push(f);
      this.group.add(f);
    }

    // Confetti: one instanced mesh of small paper quads, colored per piece
    this.confetti = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(0.13, 0.2),
      new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }),
      CONFETTI,
    );
    this.confetti.frustumCulled = false;
    this.m.makeScale(0, 0, 0);
    for (let i = 0; i < CONFETTI; i++) {
      this.confetti.setMatrixAt(i, this.m);
      this.confetti.setColorAt(i, this.color.setHex(CONFETTI_COLORS[i % CONFETTI_COLORS.length]));
    }
    this.group.add(this.confetti);
  }

  get visible() {
    return this.group.visible;
  }

  // The results are up: put the top cars (best first, up to 3) on the podium at (x, z), facing yaw (rad).
  // accent: the neon color (the UI style's accent).
  show(cars: Racer[], x: number, z: number, yaw: number, accent: number) {
    this.cars.length = 0;
    for (let i = 0; i < Math.min(3, cars.length); i++) this.cars.push(cars[i]);
    this.yaw = yaw;
    this.group.position.set(x, 0, z);
    this.group.rotation.set(0, yaw, 0);
    this.group.updateMatrixWorld(true);
    this.neonMat.color.setHex(accent);
    this.time = 0;
    this.camTime = 0;
    this.hops = 0;
    this.cAlive = 0;
    this.m.makeScale(0, 0, 0);
    for (let i = 0; i < CONFETTI; i++) {
      this.cLife[i] = 0;
      this.confetti.setMatrixAt(i, this.m);
    }
    this.confetti.instanceMatrix.needsUpdate = true;
    this.flareMat.opacity = 0;
    const c = Math.cos(yaw);
    const sn = Math.sin(yaw);
    this.cars.forEach((r, i) => {
      // Step position in the group's space, turned into the world (rotation about Y)
      const lx = STEPS[i].x;
      r.placeStill(x + lx * c, z - lx * sn, STEPS[i].top, yaw + Math.PI); // facing the camera (+Z of the group)
      r.controller.grounded = true;
    });
    this.group.visible = true;
    if (this.cars.length > 0) this.burst(90);
  }

  hide() {
    if (!this.group.visible) return;
    this.group.visible = false;
    this.cars.length = 0;
  }

  // Every frame while shown, after the cars were drawn (Racer.render): the winner's hop and flashes, the
  // runners-up's revs, the confetti. Writes the car state the car effects read (grounded, throttle, speed),
  // the same fields a driving car sets, so carFx animates the wheels and body as usual.
  update(dt: number, camera: THREE.Camera) {
    if (!this.group.visible) return;
    this.time += dt;
    const t = this.time;
    let flash = 0;
    for (let i = 0; i < this.cars.length; i++) {
      const r = this.cars[i];
      const c = r.controller;
      c.steerNow = 0;
      c.braking = false;
      c.reversing = false;
      c.drifting = false;
      if (i === 0) {
        // Winner: a hop every HOP_EVERY s (a full turn on every second one), two headlight flashes per hop
        const phase = t % HOP_EVERY;
        const hop = Math.floor(t / HOP_EVERY);
        let lift = 0;
        let vy = 0;
        if (phase < HOP_TIME) {
          const u = phase / HOP_TIME;
          lift = 4 * HOP_HEIGHT * u * (1 - u);
          vy = (4 * HOP_HEIGHT * (1 - 2 * u)) / HOP_TIME;
          if (hop % 2 === 1) {
            const k = u * u * (3 - 2 * u);
            this.spinQ.setFromAxisAngle(this.upAxis, k * Math.PI * 2);
            r.mesh.quaternion.premultiply(this.spinQ);
          }
        }
        if (hop !== this.hops) {
          this.hops = hop;
          if (hop % 3 === 0) this.burst(45); // a smaller burst now and then
        }
        r.mesh.position.y += lift;
        c.grounded = lift === 0;
        c.throttleNow = phase < 0.15 ? 1 : 0;
        c.speedNow = 0;
        this.vel.y = vy;
        r.body.setLinvel(this.vel, false); // carFx reads it: the landing dips the body
        const f1 = phase < FLASH_TIME ? 1 - phase / FLASH_TIME : 0;
        const p2 = phase - FLASH_TIME * 1.8;
        const f2 = p2 > 0 && p2 < FLASH_TIME ? 1 - p2 / FLASH_TIME : 0;
        flash = Math.max(f1, f2);
      } else {
        // Runners-up: engines running, a rev now and then (a little wheelspin, the body nods)
        const since = t - REV_START[i];
        const phase = since > 0 ? since % REV_EVERY[i] : REV_TIME;
        const u = phase / REV_TIME;
        c.grounded = true;
        c.throttleNow = u < 1 ? 1 : 0;
        c.speedNow = u < 1 ? 2.2 * Math.sin(Math.PI * u) : 0;
      }
    }

    // Headlight flares at the winner's nose
    const w = this.cars[0];
    this.flareMat.opacity = flash * 0.85;
    for (let k = 0; k < 2; k++) {
      const f = this.flares[k];
      f.visible = flash > 0.01 && w !== undefined;
      if (!f.visible) continue;
      w!.mesh.updateMatrixWorld(true);
      this.v.set(k === 0 ? -0.3 : 0.3, 0.02, -1.05).applyMatrix4(w!.mesh.matrixWorld);
      this.group.worldToLocal(this.v);
      f.position.copy(this.v);
      // face the camera: the camera's rotation in the group's space
      f.quaternion.copy(this.group.quaternion).invert().multiply(camera.quaternion);
      f.scale.setScalar(0.3 + 0.5 * flash);
    }

    this.updateConfetti(dt);
  }

  // The camera framing for this frame: the podium fits the free screen area `rect` (css px, of a W x H window).
  // Sets the camera's position, view and field of view, and writes into `shift` how far the picture must move
  // (fractions of the window) so the podium sits in the middle of that area (main.ts applies it with
  // setViewOffset, which moves the picture without turning the camera).
  aim(camera: THREE.PerspectiveCamera, dt: number, rect: ScreenRect, W: number, H: number, shift: { x: number; y: number }) {
    this.camTime += dt;
    if (camera.fov !== FOV) {
      camera.fov = FOV;
      camera.updateProjectionMatrix();
    }
    const tanV = Math.tan((FOV * Math.PI) / 360);
    const aspect = W / H;
    const aV = Math.atan((tanV * rect.h) / H);
    const aH = Math.atan((tanV * aspect * rect.w) / W);
    const dist = FRAME_RADIUS / Math.sin(Math.max(0.05, Math.min(aV, aH)));
    const yaw = this.yaw + Math.sin(this.camTime * SWAY_SPEED) * SWAY;
    const p = this.group.position;
    this.center.set(p.x, FRAME_Y, p.z);
    const ce = Math.cos(ELEVATION) * dist;
    camera.position.set(p.x + Math.sin(yaw) * ce, FRAME_Y + Math.sin(ELEVATION) * dist, p.z + Math.cos(yaw) * ce);
    camera.lookAt(this.center);
    shift.x = (W / 2 - (rect.x + rect.w / 2)) / W;
    shift.y = (H / 2 - (rect.y + rect.h / 2)) / H;
  }

  // Throw `n` pieces of confetti up from the winner
  private burst(n: number) {
    const w = this.cars[0];
    if (!w) return;
    const lx = STEPS[0].x;
    for (let k = 0; k < n; k++) {
      const i = this.nextBurst;
      this.nextBurst = (this.nextBurst + 1) % CONFETTI;
      const a = Math.random() * Math.PI * 2;
      const out = 1.5 + Math.random() * 3.5;
      this.cPos[i * 3] = lx + (Math.random() - 0.5) * 1.2;
      this.cPos[i * 3 + 1] = STEPS[0].top + 0.8 + Math.random() * 0.5;
      this.cPos[i * 3 + 2] = (Math.random() - 0.5) * 1.2;
      this.cVel[i * 3] = Math.cos(a) * out;
      this.cVel[i * 3 + 1] = 6 + Math.random() * 5;
      this.cVel[i * 3 + 2] = Math.sin(a) * out;
      for (let j = 0; j < 3; j++) {
        this.cRot[i * 3 + j] = Math.random() * Math.PI * 2;
        this.cSpin[i * 3 + j] = (Math.random() - 0.5) * 14;
      }
      if (this.cLife[i] <= 0) this.cAlive++;
      this.cLife[i] = 2.6 + Math.random() * 1.4;
    }
  }

  private updateConfetti(dt: number) {
    if (this.cAlive === 0) return;
    const drag = Math.exp(-2.2 * dt);
    for (let i = 0; i < CONFETTI; i++) {
      if (this.cLife[i] <= 0) continue;
      this.cLife[i] -= dt;
      const o = i * 3;
      if (this.cLife[i] <= 0) {
        this.cAlive--;
        this.m.makeScale(0, 0, 0);
        this.confetti.setMatrixAt(i, this.m);
        continue;
      }
      // Paper: falls slowly (strong air drag), flutters sideways
      this.cVel[o] *= drag;
      this.cVel[o + 2] *= drag;
      this.cVel[o + 1] = Math.max(-2.2, this.cVel[o + 1] * drag - 9 * dt);
      this.cPos[o] += (this.cVel[o] + Math.sin(this.cLife[i] * 5 + i) * 0.6) * dt;
      this.cPos[o + 1] += this.cVel[o + 1] * dt;
      this.cPos[o + 2] += this.cVel[o + 2] * dt;
      for (let j = 0; j < 3; j++) this.cRot[o + j] += this.cSpin[o + j] * dt;
      const fade = Math.min(1, this.cLife[i] / 0.4); // shrinks away at the end
      this.e.set(this.cRot[o], this.cRot[o + 1], this.cRot[o + 2]);
      this.q.setFromEuler(this.e);
      this.v.set(this.cPos[o], this.cPos[o + 1], this.cPos[o + 2]);
      this.s.setScalar(fade);
      this.m.compose(this.v, this.q, this.s);
      this.confetti.setMatrixAt(i, this.m);
    }
    this.confetti.instanceMatrix.needsUpdate = true;
  }
}

// A soft round glow, white in the middle. Drawn once.
function flareTexture() {
  const n = 64;
  const c = document.createElement("canvas");
  c.width = c.height = n;
  const ctx = c.getContext("2d")!;
  const g = ctx.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.25, "rgba(255,250,220,0.75)");
  g.addColorStop(1, "rgba(255,240,200,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, n, n);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
