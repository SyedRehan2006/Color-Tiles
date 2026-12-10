import * as THREE from "three";
import type { Dart } from "../game/c7Powers";
import type { Racer } from "../game/racer";
import { groundAt } from "../game/ground";
import type { CHOICES } from "../game/settings";
import { dartfx } from "./fxParams";
import { LINE_GLSL, lineScaleUniform } from "./lineScale";

// How cyberpunk 7's darts look in flight (docs/mechanics/08_c7_powerups.md, "Dart look"). Decoration only.
// Several looks to compare, picked on the Darts card (c7DartLook); all in the darts card's own color:
// - tracer: a long thin streak of light, white-hot at the head, fading to nothing at the tail (like the boost trails)
// - shard: a long faceted crystal with glowing edges, drawn like the mountains (dark faces, bright edges)
// - chevron: a flat glowing ">" lying on its back, pointing the way it flies
// - dashes: a row of short sharp dashes that fly as one dart
// - shard + tracer: the crystal with a thinner tracer behind it
// - twin tails: one white-hot head that splits into two thin tails winding around each other behind it like a
//   twisted rope (a double spiral), the spiral rolling as the dart flies (the dart itself flies straight)
// The streaks are camera-facing ribbons (like a Unity TrailRenderer); they follow the floor up the bowl walls.
// Effects (dartfx, Darts card): sparks where a dart hits a car or ends in the floor. Firing feedback: a muzzle
// flash at the nose, a recoil of the car's body (looks only), a camera kick (you only); the HUD pop is in blurHud.

export type DartLook = (typeof CHOICES.c7DartLook)[number];

const ribbonVertex = /* glsl */ `
attribute float aSide;
attribute float aAlong;
attribute float aBright;
varying float vSide;
varying float vAlong;
varying float vBright;
void main() {
  vBright = aBright; // the whole streak's brightness (a young dart fades in)
  vSide = aSide; // -1 .. 1 across
  vAlong = aAlong; // 0 at the head .. 1 at the tail
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;
const ribbonFragment = /* glsl */ `
uniform vec3 uColor;
uniform float uStrength;
uniform float uFade; // 0 = same brightness all along, 1 = fades out toward the tail
uniform float uWhite; // how white-hot the core is at the head
uniform float uDash; // 0 = solid, else the number of dashes along it
varying float vSide;
varying float vAlong;
varying float vBright;
void main() {
  float d = abs(vSide);
  // A hard-edged core in the middle third and a faint glow outside it (same as the boost trails)
  float core = 1.0 - smoothstep(0.28, 0.36, d);
  // max(0): just past the edge (anti-aliasing) these go slightly negative, and pow of a negative is undefined
  // on GPUs (NaN): it showed as a white tick at the tail (2026-12-06)
  float glow = pow(max(1.0 - d, 0.0), 3.0) * 0.35;
  float a = (core + glow) * mix(1.0, pow(max(1.0 - vAlong, 0.0), 1.3), uFade);
  if (uDash > 0.5) a *= 1.0 - step(0.55, fract(vAlong * uDash));
  vec3 c = mix(uColor, vec3(1.0), core * uWhite * (1.0 - vAlong));
  gl_FragColor = vec4(c * a * vBright * uStrength, 1.0);
  #include <colorspace_fragment>
}
`;

// The shard: flat faces with their edges drawn as glowing lines (the mountains' shader, without the fog)
const shardVertex = /* glsl */ `
attribute vec3 bary;
varying vec3 vBary;
void main() {
  vBary = bary;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;
const shardFragment = /* glsl */ `
uniform vec3 uFill;
uniform vec3 uEdge;
uniform float uEdgeW;
${LINE_GLSL}
varying vec3 vBary;
void main() {
  vec2 lw = linePx(uEdgeW); // screen pixels on every graphics level (lineScale.ts)
  vec3 w = max(fwidth(vBary) * lw.x, vec3(1e-5));
  vec3 a = smoothstep(vec3(0.0), w, vBary);
  float line = (1.0 - min(min(a.x, a.y), a.z)) * lw.y;
  gl_FragColor = vec4(mix(uFill, uEdge, line), 1.0);
  #include <colorspace_fragment>
}
`;

const SEG = 10; // segments along a streak (enough to follow the floor's curve)
const TWIN_SEG = 40; // the twin tails curl, so they need more
const SHARD_LEN = 1.5; // m at size 1 (tip to tip)

// A long diamond along +Z (the way it flies): a sharp front tip, its widest point near the front, a long back tip
function shardGeometry() {
  const F = [0, 0, 0.75], B = [0, 0, -0.75];
  const ring = [[0.14, 0, 0.2], [0, 0.1, 0.2], [-0.14, 0, 0.2], [0, -0.1, 0.2]];
  const pos: number[] = [];
  const bary: number[] = [];
  for (let i = 0; i < 4; i++) {
    const a = ring[i], b = ring[(i + 1) % 4];
    pos.push(...F, ...a, ...b, ...B, ...b, ...a);
    for (let k = 0; k < 2; k++) bary.push(1, 0, 0, 0, 1, 0, 0, 0, 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("bary", new THREE.Float32BufferAttribute(bary, 3));
  return g;
}

// A streak: seg+1 pairs of vertices, filled in every frame
function ribbonGeometry(seg = SEG) {
  const n = (seg + 1) * 2;
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  const side = new Float32Array(n);
  const along = new Float32Array(n);
  for (let i = 0; i <= seg; i++) {
    side[i * 2] = -1;
    side[i * 2 + 1] = 1;
    along[i * 2] = along[i * 2 + 1] = i / seg;
  }
  g.setAttribute("aSide", new THREE.BufferAttribute(side, 1));
  g.setAttribute("aAlong", new THREE.BufferAttribute(along, 1));
  g.setAttribute("aBright", new THREE.BufferAttribute(new Float32Array(n).fill(1), 1));
  const idx: number[] = [];
  for (let i = 0; i < seg; i++) {
    const a = i * 2;
    idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  g.setIndex(idx);
  return g;
}

// The chevron: two flat bars from the tip back to each side, lying flat (in the car's floor plane), along +Z
function chevronGeometry() {
  const pos: number[] = [];
  const side: number[] = [];
  const along: number[] = [];
  const idx: number[] = [];
  const half = 0.09; // half width of a bar at size 1
  for (const sx of [-1, 1]) {
    // from the tip (0, 0, 0) back to (sx * 0.5, 0, -0.55)
    const ex = sx * 0.5, ez = -0.55;
    const len = Math.hypot(ex, ez);
    const nx = -ez / len, nz = ex / len; // across the bar
    const base = pos.length / 3;
    for (const [px, pz, al] of [[0, 0, 0], [ex, ez, 1]]) {
      pos.push(px - nx * half, 0, pz - nz * half, px + nx * half, 0, pz + nz * half);
      side.push(-1, 1);
      along.push(al, al);
    }
    idx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("aSide", new THREE.Float32BufferAttribute(side, 1));
  g.setAttribute("aAlong", new THREE.Float32BufferAttribute(along, 1));
  g.setAttribute("aBright", new THREE.Float32BufferAttribute(new Array(along.length).fill(1), 1));
  g.setIndex(idx);
  return g;
}

function ribbonMaterial(fade: number, white: number, dash: number, strength: number) {
  return new THREE.ShaderMaterial({
    vertexShader: ribbonVertex,
    fragmentShader: ribbonFragment,
    uniforms: {
      uColor: { value: new THREE.Color() },
      uStrength: { value: strength },
      uFade: { value: fade },
      uWhite: { value: white },
      uDash: { value: dash },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}

// Reuses meshes from frame to frame (one per dart in flight)
class Pool {
  private items: THREE.Mesh[] = [];
  private used = 0;
  private group: THREE.Group;
  private make: () => THREE.Mesh;
  constructor(group: THREE.Group, make: () => THREE.Mesh) {
    this.group = group;
    this.make = make;
  }
  begin() {
    this.used = 0;
  }
  next() {
    let m = this.items[this.used];
    if (!m) {
      m = this.make();
      m.frustumCulled = false;
      this.group.add(m);
      this.items.push(m);
    }
    this.used++;
    m.visible = true;
    return m;
  }
  end() {
    for (let i = this.used; i < this.items.length; i++) this.items[i].visible = false;
  }
}

const tmpT = new THREE.Vector3();
const tmpC = new THREE.Vector3();
const tmpB = new THREE.Vector3();
const px = new Float32Array(TWIN_SEG + 1);
const py = new Float32Array(TWIN_SEG + 1);
const pz = new Float32Array(TWIN_SEG + 1);

// The twin tails' curl (from the Darts card)
export interface TwinParams {
  turns: number; // turns of the spiral along the tails
  roll: number; // turns per second the spiral rolls around the flight line
  spread: number; // m from the flight line to each tail, once split
  head: number; // share of the length that stays one single head before it splits
}
interface Twist {
  phase: number; // radians
  turns: number;
  radius: number;
  head: number;
}

// ---- Impact sparks (2026-12-06) ----
// Where a dart hits a car, or ends its flight in the floor: a burst of small sparks in the card's color. Each spark
// is a thin streak stretched along the way it flies (a sharp line of light, not a dot or a cube), white-hot when
// new, falling with gravity and skipping off the floor. All drawn as one mesh.

const sparkVertex = /* glsl */ `
attribute vec2 aUv; // x: 0 at the spark's head .. 1 at its tail; y: -1 .. 1 across
attribute vec2 aLife; // x: brightness, y: how white-hot
varying vec2 vUv;
varying vec2 vLife;
void main() {
  vUv = aUv;
  vLife = aLife;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;
const sparkFragment = /* glsl */ `
uniform vec3 uColor;
uniform float uBright;
varying vec2 vUv;
varying vec2 vLife;
void main() {
  float d = min(abs(vUv.y), 1.0);
  float core = 1.0 - smoothstep(0.35, 1.0, d);
  float along = 1.0 - 0.8 * clamp(vUv.x, 0.0, 1.0); // brightest at the head
  vec3 c = mix(uColor, vec3(1.0), vLife.y * 0.7);
  gl_FragColor = vec4(c * core * along * vLife.x * uBright, 1.0);
  #include <colorspace_fragment>
}
`;
const MAX_SPARKS = 600;

interface Spark {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  age: number;
  life: number;
}

class Sparks {
  readonly mesh: THREE.Mesh;
  private list: Spark[] = [];
  private mat: THREE.ShaderMaterial;
  constructor(group: THREE.Group) {
    const g = new THREE.BufferGeometry();
    const n = MAX_SPARKS * 4;
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    const uv = new Float32Array(n * 2);
    for (let i = 0; i < MAX_SPARKS; i++) uv.set([0, -1, 0, 1, 1, -1, 1, 1], i * 8);
    g.setAttribute("aUv", new THREE.BufferAttribute(uv, 2));
    g.setAttribute("aLife", new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    const idx: number[] = [];
    for (let i = 0; i < MAX_SPARKS; i++) {
      const a = i * 4;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    g.setIndex(idx);
    g.setDrawRange(0, 0);
    this.mat = new THREE.ShaderMaterial({
      vertexShader: sparkVertex,
      fragmentShader: sparkFragment,
      uniforms: { uColor: { value: new THREE.Color() }, uBright: { value: 2 } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 9;
    group.add(this.mesh);
  }

  // A burst of `count` sparks at (x, y, z), thrown around direction (bx, by, bz) (unit) with `spread` (0 = a tight
  // jet, 1 = every way on that side)
  burst(x: number, y: number, z: number, bx: number, by: number, bz: number, spread: number, count: number) {
    const f = dartfx;
    for (let i = 0; i < count && this.list.length < MAX_SPARKS; i++) {
      // A random direction near the base direction
      let rx = Math.random() * 2 - 1, ry = Math.random() * 2 - 1, rz = Math.random() * 2 - 1;
      const rl = Math.hypot(rx, ry, rz) || 1;
      rx /= rl; ry /= rl; rz /= rl;
      let ux = bx + rx * spread, uy = by + ry * spread, uz = bz + rz * spread;
      const ul = Math.hypot(ux, uy, uz) || 1;
      ux /= ul; uy /= ul; uz /= ul;
      const sp = f.sparkSpeed * (0.4 + Math.random() * 0.9);
      this.list.push({
        x, y, z,
        vx: ux * sp, vy: Math.abs(uy) * sp * 0.8 + 1, vz: uz * sp,
        age: 0,
        life: f.sparkLife * (0.5 + Math.random() * 0.8),
      });
    }
  }

  update(dt: number, color: THREE.Color, cam: THREE.Camera | null) {
    const f = dartfx;
    this.mat.uniforms.uColor.value.copy(color);
    this.mat.uniforms.uBright.value = f.sparkBright;
    const drag = Math.exp(-2.5 * dt);
    for (let i = this.list.length - 1; i >= 0; i--) {
      const s = this.list[i];
      s.age += dt;
      if (s.age >= s.life) {
        this.list[i] = this.list[this.list.length - 1];
        this.list.pop();
        continue;
      }
      s.vy -= f.sparkGravity * dt;
      s.vx *= drag; s.vy *= drag; s.vz *= drag;
      s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
      const floor = groundAt(s.x, s.z);
      if (s.y < floor && s.y > floor - 1.5) {
        // Skips off the floor, losing most of its bounce
        s.y = floor;
        if (s.vy < 0) s.vy = -s.vy * 0.3;
        s.vx *= 0.7; s.vz *= 0.7;
      }
    }
    const g = this.mesh.geometry;
    const pos = g.getAttribute("position") as THREE.BufferAttribute;
    const life = g.getAttribute("aLife") as THREE.BufferAttribute;
    const n = this.list.length;
    for (let i = 0; i < n; i++) {
      const s = this.list[i];
      const k = s.age / s.life;
      // Tail: where it was a moment ago (longer when faster), never shorter than it is wide
      const sp = Math.hypot(s.vx, s.vy, s.vz) || 1;
      const len = Math.max(f.sparkWidth * 2, sp * f.sparkStreak);
      const tx = s.x - (s.vx / sp) * len, ty = s.y - (s.vy / sp) * len, tz = s.z - (s.vz / sp) * len;
      tmpT.set(s.vx, s.vy, s.vz);
      if (cam) tmpC.set(cam.position.x - s.x, cam.position.y - s.y, cam.position.z - s.z);
      else tmpC.set(0, 1, 0);
      tmpB.crossVectors(tmpT, tmpC);
      const l = tmpB.length();
      if (l < 1e-6) tmpB.set(0, 1, 0);
      else tmpB.multiplyScalar(1 / l);
      const w = f.sparkWidth * (1 - 0.5 * k);
      const a = i * 4;
      pos.setXYZ(a, s.x - tmpB.x * w, s.y - tmpB.y * w, s.z - tmpB.z * w);
      pos.setXYZ(a + 1, s.x + tmpB.x * w, s.y + tmpB.y * w, s.z + tmpB.z * w);
      pos.setXYZ(a + 2, tx - tmpB.x * w * 0.3, ty - tmpB.y * w * 0.3, tz - tmpB.z * w * 0.3);
      pos.setXYZ(a + 3, tx + tmpB.x * w * 0.3, ty + tmpB.y * w * 0.3, tz + tmpB.z * w * 0.3);
      const bright = (1 - k) * (1 - k);
      const heat = Math.max(0, 1 - k * 2.5);
      for (let j = 0; j < 4; j++) life.setXY(a + j, bright, heat);
    }
    pos.needsUpdate = life.needsUpdate = true;
    g.setDrawRange(0, n * 6);
  }

  clear() {
    this.list.length = 0;
    this.mesh.geometry.setDrawRange(0, 0);
  }
}

// ---- Firing feedback (2026-12-06) ----
// Muzzle flash: a short sharp star of light at the car's nose (or tail) where a dart leaves, in the card's color,
// white in the middle; it rides along with the car for its short life. Camera-facing.
const flashVertex = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;
const flashFragment = /* glsl */ `
uniform vec3 uColor;
uniform float uAlpha;
uniform float uRot;
varying vec2 vUv;
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  float th = atan(p.y, p.x) + uRot;
  // Four long thin rays, four shorter ones between them, and a small hot core
  float rays = pow(abs(cos(th * 2.0)), 80.0) * max(0.0, 1.0 - r);
  float rays2 = pow(abs(cos(th * 2.0 + 0.785398)), 80.0) * max(0.0, 1.0 - r * 1.8);
  float core = 1.0 - smoothstep(0.0, 0.2, r);
  float a = rays + rays2 * 0.6 + core;
  vec3 c = mix(uColor, vec3(1.0), clamp(core * 0.8 + rays * 0.3, 0.0, 1.0));
  gl_FragColor = vec4(c * a * uAlpha, 1.0);
  #include <colorspace_fragment>
}
`;

interface Flash {
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  racer: Racer;
  dx: number;
  dz: number;
  off: number; // m from the car's center along (dx, dz)
  t: number;
}

// A recoil running on one car
interface Recoil {
  t: number;
  sign: number; // 1 = fired forward (kicks back, nose up), -1 = fired backward
}

function recoilEnvelope(k: number) {
  // A sharp kick in the first 20%, then it eases back
  if (k >= 1) return 0;
  if (k < 0.2) return k / 0.2;
  const b = 1 - (k - 0.2) / 0.8;
  return b * b;
}

// A dart hit a car or ended in the floor (C7Powers.impacts)
export interface DartImpact {
  x: number;
  y: number;
  z: number;
  dx: number; // the way the dart flew (flat, unit)
  dz: number;
  car: boolean;
}

export class C7Darts {
  readonly group = new THREE.Group();
  camera: THREE.Camera | null = null; // set by main.ts: the streaks turn to face it
  private tracerMat = ribbonMaterial(1, 0.7, 0, 2.2);
  private thinMat = ribbonMaterial(1, 0.5, 0, 1.8); // the tracer behind the shard
  private dashMat = ribbonMaterial(0.5, 0.5, 4, 2.2);
  private twinMat = ribbonMaterial(1, 0.7, 0, 1.8);
  private chevronMat = ribbonMaterial(0.35, 0.6, 0, 2.4);
  private shardMat = new THREE.ShaderMaterial({
    vertexShader: shardVertex,
    fragmentShader: shardFragment,
    uniforms: { uFill: { value: new THREE.Color() }, uEdge: { value: new THREE.Color() }, uEdgeW: { value: 1.6 }, uLineScale: lineScaleUniform },
  });
  private tracers: Pool;
  private thins: Pool;
  private dashes: Pool;
  private chevrons: Pool;
  private shards: Pool;
  private twins: Pool;
  private sparks: Sparks;
  private flashes: Flash[] = [];
  private flashGeo = new THREE.PlaneGeometry(1, 1);
  private recoils = new Map<Racer, Recoil>();
  private kickT = 99; // s since your last dart (camera kick)
  camKick = 0; // m the camera is pushed back right now (main.ts gives it to the chase camera)
  private time = 0;

  constructor(scene: THREE.Scene) {
    scene.add(this.group);
    this.tracers = new Pool(this.group, () => this.ribbonMesh(this.tracerMat));
    this.thins = new Pool(this.group, () => this.ribbonMesh(this.thinMat));
    this.dashes = new Pool(this.group, () => this.ribbonMesh(this.dashMat));
    this.twins = new Pool(this.group, () => this.ribbonMesh(this.twinMat, TWIN_SEG));
    const chevron = chevronGeometry();
    this.chevrons = new Pool(this.group, () => {
      const m = new THREE.Mesh(chevron, this.chevronMat);
      m.renderOrder = 8;
      return m;
    });
    const shard = shardGeometry();
    this.shards = new Pool(this.group, () => new THREE.Mesh(shard, this.shardMat));
    this.sparks = new Sparks(this.group);
  }

  // Sparks where a dart hit a car (thrown back off it and up) or ended in the floor (skidding on forward)
  impact(e: DartImpact) {
    const f = dartfx;
    if (e.car) {
      if (f.hitSparksOn) this.sparks.burst(e.x, e.y, e.z, -e.dx * 0.8, 0.6, -e.dz * 0.8, 0.9, f.hitSparks);
    } else if (f.floorSparksOn) {
      this.sparks.burst(e.x, e.y, e.z, e.dx, 0.35, e.dz, 0.45, f.floorSparks);
    }
  }

  // A car fired a dart along (dx, dz), from `off` m in front of its center. mine: you fired it (camera kick).
  onShot(r: Racer, dx: number, dz: number, off: number, mine: boolean) {
    const f = dartfx;
    if (f.flashOn) {
      let fl = this.flashes.find((x) => x.t >= f.flashTime);
      if (!fl) {
        const mat = new THREE.ShaderMaterial({
          vertexShader: flashVertex,
          fragmentShader: flashFragment,
          uniforms: { uColor: { value: new THREE.Color() }, uAlpha: { value: 0 }, uRot: { value: 0 } },
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        });
        const mesh = new THREE.Mesh(this.flashGeo, mat);
        mesh.frustumCulled = false;
        mesh.renderOrder = 9;
        this.group.add(mesh);
        fl = { mesh, mat, racer: r, dx, dz, off, t: 0 };
        this.flashes.push(fl);
      }
      Object.assign(fl, { racer: r, dx, dz, off, t: 0 });
      fl.mat.uniforms.uRot.value = Math.random() * Math.PI; // a different star each shot
    }
    if (f.recoilOn) {
      // Forward shot kicks the car back (nose up), a backward one the other way
      const fwd = -Math.sin(r.yaw) * dx - Math.cos(r.yaw) * dz;
      this.recoils.set(r, { t: 0, sign: fwd >= 0 ? 1 : -1 });
    }
    if (mine && f.camKickOn) this.kickT = 0;
  }

  // Before the cars are drawn: the recoil on each car's body (looks only)
  private updateRecoils(dt: number) {
    const f = dartfx;
    for (const [r, rc] of this.recoils) {
      rc.t += dt;
      const e = f.recoilOn ? recoilEnvelope(rc.t / f.recoilTime) : 0;
      r.recoilBack = f.recoilKick * e * rc.sign;
      r.recoilPitch = ((f.recoilTilt * Math.PI) / 180) * e * rc.sign;
      if (e === 0 && rc.t > f.recoilTime) this.recoils.delete(r);
    }
  }

  private updateFlashes(dt: number, color: THREE.Color) {
    const f = dartfx;
    for (const fl of this.flashes) {
      fl.t += dt;
      const k = fl.t / f.flashTime;
      if (k >= 1 || !f.flashOn || !fl.racer.mesh.visible) {
        fl.mesh.visible = false;
        continue;
      }
      const p = fl.racer.mesh.position;
      const x = p.x + fl.dx * fl.off, z = p.z + fl.dz * fl.off;
      fl.mesh.visible = true;
      fl.mesh.position.set(x, groundAt(x, z) + 0.7, z);
      if (this.camera) fl.mesh.quaternion.copy(this.camera.quaternion);
      fl.mesh.scale.setScalar(f.flashSize * (0.7 + 0.5 * k));
      fl.mat.uniforms.uColor.value.copy(color);
      fl.mat.uniforms.uAlpha.value = f.flashBright * (1 - k) * (1 - k);
    }
  }

  clear() {
    this.sparks.clear();
    for (const fl of this.flashes) {
      fl.t = 99;
      fl.mesh.visible = false;
    }
    for (const [r] of this.recoils) r.recoilBack = r.recoilPitch = 0;
    this.recoils.clear();
    this.kickT = 99;
    this.camKick = 0;
  }

  private ribbonMesh(mat: THREE.Material, seg = SEG) {
    const m = new THREE.Mesh(ribbonGeometry(seg), mat);
    m.renderOrder = 8;
    return m;
  }

  // Every rendered frame. lead: s since the last physics tick (the darts are drawn that far along, so they move
  // smoothly at any frame rate). size: c7DartSize.
  update(darts: readonly Dart[], color: number, look: DartLook, size: number, lead: number, dt: number, twin: TwinParams) {
    this.time += dt;
    const col = new THREE.Color(color);
    for (const m of [this.tracerMat, this.thinMat, this.dashMat, this.chevronMat, this.twinMat]) m.uniforms.uColor.value.copy(col);
    this.shardMat.uniforms.uFill.value.copy(col).multiplyScalar(0.3);
    this.shardMat.uniforms.uEdge.value.copy(col).lerp(new THREE.Color(1, 1, 1), 0.35).multiplyScalar(1.6);

    for (const p of [this.tracers, this.thins, this.dashes, this.chevrons, this.shards, this.twins]) p.begin();
    for (const d of darts) {
      const speed = Math.hypot(d.vx, d.vz) || 1;
      const dx = d.vx / speed, dz = d.vz / speed;
      const hx = d.x + d.vx * lead, hz = d.z + d.vz * lead;
      const h = d.y - groundAt(d.x, d.z); // height above the floor
      const hy = groundAt(hx, hz) + h;
      const flown = Math.hypot(hx - d.x0, hz - d.z0); // a streak never reaches back past where the dart started
      const yaw = Math.atan2(dx, dz);
      if (look === "tracer") {
        this.streak(this.tracers.next(), hx, hz, h, dx, dz, 4 * size, flown, 0.1 * size);
      } else if (look === "twin tails") {
        // Two tails half a turn apart around the flight line; each dart starts at its own angle
        const phase = this.time * twin.roll * Math.PI * 2 + d.x0 * 1.7;
        for (let k = 0; k < 2; k++) {
          const tw = { phase: phase + k * Math.PI, turns: twin.turns, radius: twin.spread, head: twin.head };
          this.streak(this.twins.next(), hx, hz, h, dx, dz, 4 * size, flown, 0.07 * size, tw);
        }
      } else if (look === "dashes") {
        this.streak(this.dashes.next(), hx, hz, h, dx, dz, 3 * size, flown, 0.1 * size);
      } else if (look === "chevron") {
        const m = this.chevrons.next();
        m.position.set(hx, hy, hz);
        m.rotation.set(0, yaw, 0);
        m.scale.setScalar(size);
      } else {
        // shard, or shard + tracer: the crystal turns slowly around its length so its edges catch the eye
        const m = this.shards.next();
        m.position.set(hx, hy, hz);
        m.rotation.set(0, yaw, this.time * 6 + d.x0, "YXZ");
        m.scale.setScalar(size);
        if (look === "shard + tracer") {
          const back = (SHARD_LEN / 2) * size; // the tracer starts at the shard's back tip
          if (flown - back > 0.1) this.streak(this.thins.next(), hx - dx * back, hz - dz * back, h, dx, dz, 3.5 * size, flown - back, 0.06 * size);
        }
      }
    }
    for (const p of [this.tracers, this.thins, this.dashes, this.chevrons, this.shards, this.twins]) p.end();
    this.sparks.update(dt, col, this.camera);
    this.updateFlashes(dt, col);
    this.updateRecoils(dt);
    this.kickT += dt;
    this.camKick = dartfx.camKickOn ? dartfx.camKick * recoilEnvelope(this.kickT / dartfx.camKickTime) : 0;
  }

  // Fill one streak: from the head back along the flight line, on the floor's curve, facing the camera
  // len: the streak's full length. reach: how far back it may go (to where the dart was fired). A dart that has
  // flown less than its length shows just the front of its full streak, cut where it was fired. (Squeezing the
  // whole streak into the short distance made a short white-hot blob that glowed into a ring, 2026-12-06.)
  // twist: wind it around the flight line (the twin tails): no offset at the head, opening out to the radius
  private streak(mesh: THREE.Mesh, hx: number, hz: number, h: number, dx: number, dz: number, len: number, reach: number, half: number, twist?: Twist) {
    const alongAttr = mesh.geometry.getAttribute("aAlong") as THREE.BufferAttribute;
    const brightAttr = mesh.geometry.getAttribute("aBright") as THREE.BufferAttribute;
    const young = Math.min(1, Math.max(0, reach) / len); // fades in while it grows to full length
    const seg = alongAttr.count / 2 - 1;
    for (let i = 0; i <= seg; i++) {
      brightAttr.setX(i * 2, young);
      brightAttr.setX(i * 2 + 1, young);
      const s = Math.min((i / seg) * len, Math.max(0, reach));
      const al = s / len;
      alongAttr.setX(i * 2, al);
      alongAttr.setX(i * 2 + 1, al);
      px[i] = hx - dx * s;
      pz[i] = hz - dz * s;
      py[i] = groundAt(px[i], pz[i]) + h;
      if (twist) {
        // Around the flight line: sideways (dz, -dx) and up. One single head first (twist.head of the length),
        // then the tails open out over the next 20%.
        const k = Math.min(1, Math.max(0, (al - twist.head) / 0.2));
        const r = twist.radius * k * k * (3 - 2 * k);
        const ang = twist.phase + al * twist.turns * Math.PI * 2;
        const c = Math.cos(ang) * r, sn = Math.sin(ang) * r;
        px[i] += dz * c;
        pz[i] -= dx * c;
        py[i] += sn;
      }
    }
    const pos = mesh.geometry.getAttribute("position") as THREE.BufferAttribute;
    const cam = this.camera;
    for (let i = 0; i <= seg; i++) {
      const a = Math.max(0, i - 1), b = Math.min(seg, i + 1);
      tmpT.set(px[a] - px[b], py[a] - py[b], pz[a] - pz[b]);
      if (cam) tmpC.set(cam.position.x - px[i], cam.position.y - py[i], cam.position.z - pz[i]);
      else tmpC.set(0, 1, 0);
      tmpB.crossVectors(tmpT, tmpC);
      const l = tmpB.length();
      if (l < 1e-6) tmpB.set(0, 1, 0);
      else tmpB.multiplyScalar(1 / l);
      const w = half * (1 - 0.5 * alongAttr.getX(i * 2)); // tapers toward the tail
      pos.setXYZ(i * 2, px[i] - tmpB.x * w, py[i] - tmpB.y * w, pz[i] - tmpB.z * w);
      pos.setXYZ(i * 2 + 1, px[i] + tmpB.x * w, py[i] + tmpB.y * w, pz[i] + tmpB.z * w);
    }
    pos.needsUpdate = alongAttr.needsUpdate = brightAttr.needsUpdate = true;
  }
}
