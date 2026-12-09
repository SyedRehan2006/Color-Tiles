import * as THREE from "three";
import type { Racer } from "../game/racer";
import { boostfx, pickupfx } from "./fxParams";

// Cyberpunk 7 power-up effects (docs/mechanics/08_c7_powerups.md). Decoration only, nothing here touches physics.
// Switches and sliders in the appearance panel ("Pickup effects (cyberpunk 7)", pickupfx, saved per theme).
//
// Pickup (the taken card just vanishes):
// - screen edge flash in the card's color (you only)
// - tint: the car is washed in the card's color for a moment (auraTime), with a little flicker. Drawn as a
//   copy of the car's surfaces in the card's color, mixed over it.
// The color comes from the card art itself (cardColor in powerCards.ts), so it matches the card exactly.
// Boost (you only): FOV kick, camera shake, the flash from the middle out to the edges.
// Light trails (while a car boosts): a thin, sharp streak in the card's color from each tail light along the
// path it took, showing above a minimum speed. (An always-on red trail was tried and removed, 2026-12-02.) Drawn
// additive (light only adds, like a Unity additive particle shader).
// Tried and replaced (2026-12-02): nitrous beams fixed on the car (soft bending cones) and round sparks: too
// cartoonish next to the sharp low-poly world. Sparks removed for now, to be looked at again later.
// Tried and removed after testing (2026-12-02): card burst, ring around the car, all boost use/during effects,
// and from the energy aura the flare, the glowing shell, the wisps and the floor glow.

const tintVertex = /* glsl */ `
void main() {
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;
const tintFragment = /* glsl */ `
uniform vec3 uColor;
uniform float uAmount;
void main() {
  gl_FragColor = vec4(uColor, uAmount); // mixed over the car's paint (not added), so the car really takes the card's color
  #include <colorspace_fragment>
}
`;

// Light trails: a thin camera-facing ribbon per tail light, laid along the path the light took (like a
// Unity TrailRenderer). Crisp bright core with only a faint glow at the sides, so it reads as a sharp line
// like the mountain edges, not a soft flame.
const trailVertex = /* glsl */ `
attribute vec3 aColor;
attribute float aAlpha;
attribute float aSide;
varying vec3 vColor;
varying float vAlpha;
varying float vSide;
void main() {
  vColor = aColor;
  vAlpha = aAlpha;
  vSide = aSide; // -1 .. 1 across the ribbon
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;
const trailFragment = /* glsl */ `
uniform float uStrength;
uniform float uGlow;
varying vec3 vColor;
varying float vAlpha;
varying float vSide;
void main() {
  float d = abs(vSide);
  // The ribbon is 3x the core's width: a hard-edged core in the middle third, a faint falloff outside it
  float core = 1.0 - smoothstep(0.28, 0.34, d);
  float glow = pow(max(1.0 - d, 0.0), 3.0) * uGlow; // max(0): pow of a negative is undefined on GPUs (see c7Darts.ts)
  vec3 c = mix(vColor, vec3(1.0), core * 0.35); // a little white-hot in the core
  gl_FragColor = vec4(c * (core + glow) * vAlpha * uStrength, 1.0);
  #include <colorspace_fragment>
}
`;
const TRAIL_MAX = 120; // samples kept per tail light

function makeTrailGeo() {
  const g = new THREE.BufferGeometry();
  const n = (TRAIL_MAX + 2) * 2;
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  g.setAttribute("aColor", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  g.setAttribute("aAlpha", new THREE.BufferAttribute(new Float32Array(n), 1));
  const side = new Float32Array(n);
  for (let i = 0; i < n; i++) side[i] = i % 2 === 0 ? -1 : 1;
  g.setAttribute("aSide", new THREE.BufferAttribute(side, 1));
  const idx: number[] = [];
  for (let i = 0; i < TRAIL_MAX + 1; i++) {
    const a = i * 2;
    idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  g.setIndex(idx);
  g.setDrawRange(0, 0);
  return g;
}

// One point the tail light passed
interface TrailPt {
  x: number;
  y: number;
  z: number;
  t: number; // when (C7Fx time)
  color: THREE.Color; // red, or the card's color while boosting
  bright: number; // brightness at that moment (faded at low speed, brighter while boosting)
}

// One car's boost trails
interface Trail {
  boost: number; // boost level this frame (0..1, C7Powers.level)
  color: THREE.Color; // the boost card's color
  pts: TrailPt[][]; // per tail light, newest first
  meshes: THREE.Mesh[];
  mat: THREE.ShaderMaterial;
  source: THREE.Object3D | null;
  lastLit: number; // when a lit trail point was last laid (the trail hides once those have all aged out)
}
const tmpA = new THREE.Vector3();
const tmpB = new THREE.Vector3();
const tmpT = new THREE.Vector3();
const tmpC = new THREE.Vector3();
const tmpS = new THREE.Vector3();
const tmpCol = new THREE.Color();

// One car's tint
interface Tint {
  t: number; // s since the pickup (>= auraTime = off)
  color: THREE.Color;
  copy: THREE.Object3D | null;
  mat: THREE.ShaderMaterial;
  source: THREE.Object3D | null; // the car model the copy was made from (made again when it changes)
}

export class C7Fx {
  readonly group = new THREE.Group();
  private flash: HTMLDivElement;
  private time = 0;
  private tints = new Map<Racer, Tint>();
  // Boost (you only): FOV kick and the flash spreading from the car to the screen edges
  private kickT = 99; // s since the boost (FOV kick)
  private wave: HTMLDivElement;
  fov = 0; // degrees of extra view widening right now (main.ts adds it to the camera)
  shake = 0; // camera shake right now (main.ts adds it to the camera's shake)
  private shakeT = 99; // s since the boost (camera shake)
  private trails = new Map<Racer, Trail>();
  camera: THREE.Camera | null = null; // set by main.ts: the trails turn to face it

  constructor(scene: THREE.Scene) {
    scene.add(this.group);
    this.flash = document.createElement("div");
    this.flash.style.cssText = "position:fixed;inset:0;pointer-events:none;opacity:0;z-index:5;transition:none;";
    document.body.appendChild(this.flash);
    this.wave = document.createElement("div");
    this.wave.style.cssText = "position:fixed;inset:0;pointer-events:none;opacity:0;z-index:5;";
    document.body.appendChild(this.wave);
  }

  // You fired a boost: the FOV kick and the flash outward from the car, in the card's color
  onBoost(color: number) {
    if (boostfx.fovOn) this.kickT = 0;
    if (boostfx.shakeOn) this.shakeT = 0;
    if (boostfx.waveOn) {
      // The pickup edge flash in reverse: the inset glow starts so wide it covers the middle of the screen,
      // then pulls back out to the edges and fades there
      const b = boostfx;
      const c = "#" + color.toString(16).padStart(6, "0");
      const cover = Math.max(window.innerWidth, window.innerHeight) / 2;
      this.wave.animate(
        [
          { boxShadow: `inset 0 0 ${b.waveSize}px ${cover}px ${c}`, opacity: b.waveStrength * 0.6, offset: 0 },
          { boxShadow: `inset 0 0 ${b.waveSize}px ${b.waveSpread}px ${c}`, opacity: b.waveStrength, offset: 0.6 },
          { boxShadow: `inset 0 0 ${b.waveSize}px ${b.waveSpread}px ${c}`, opacity: 0, offset: 1 },
        ],
        { duration: b.waveTime * 1000, easing: "ease-out" },
      );
    }
  }

  // Every frame for every car: how strong its boost is now (0 = none, C7Powers.level) and the card's color
  setBoost(r: Racer, level: number, color: number) {
    let tr = this.trails.get(r);
    if (!tr) {
      const mat = new THREE.ShaderMaterial({
        vertexShader: trailVertex,
        fragmentShader: trailFragment,
        uniforms: { uStrength: { value: 1 }, uGlow: { value: 0.35 } },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });
      tr = { boost: 0, color: new THREE.Color(), pts: [], meshes: [], mat, source: null, lastLit: -99 };
      this.trails.set(r, tr);
    }
    tr.boost = level;
    tr.color.setHex(color);
  }

  private updateTrails() {
    const bf = boostfx;
    const cam = this.camera;
    for (const [r, tr] of this.trails) {
      const model = r.mesh.children[0] ?? null;
      const live = bf.trailOn && model !== null && !r.fallen && !r.tumbling && r.mesh.visible;
      if (!live) {
        for (const m of tr.meshes) m.visible = false;
        for (const p of tr.pts) p.length = 0;
        continue;
      }
      if (tr.source !== model) {
        for (const p of tr.pts) p.length = 0; // new car model: tail lights moved
        tr.source = model;
      }
      model!.updateMatrixWorld();
      const mw = model!.matrixWorld;
      const scale = tmpS.setFromMatrixScale(mw).x;
      const v = r.body.linvel();
      const speed = Math.hypot(v.x, v.y, v.z);
      // Fades in with speed: nothing when crawling, full above the minimum speed
      const x = Math.min(1, Math.max(0, (speed - bf.trailMinSpeed * 0.4) / (bf.trailMinSpeed * 0.6)));
      const speedFade = x * x * (3 - 2 * x);
      // While boosting: the card's color (switching back to red near the end of the fade), brighter, longer
      // Only while boosting, in the card's color: full for most of the boost, dimming over its last part.
      // Points already laid keep their brightness, so after the boost the trail drains away behind the car.
      const bright = speedFade * Math.min(1, tr.boost * 3);
      const duration = bf.trailTime;
      tmpCol.copy(tr.color);
      if (bright > 0) tr.lastLit = this.time;
      if (this.time - tr.lastLit > duration) {
        // Nothing lit is left: hide until the next boost
        for (const m of tr.meshes) m.visible = false;
        for (const p of tr.pts) p.length = 0;
        continue;
      }

      const lights: number[][] = model!.userData.tailLights ?? [[-0.3, 0.3, 1.02], [0.3, 0.3, 1.02]];
      while (tr.meshes.length < lights.length) {
        const m = new THREE.Mesh(makeTrailGeo(), tr.mat);
        m.frustumCulled = false;
        m.renderOrder = 8;
        this.group.add(m);
        tr.meshes.push(m);
        tr.pts.push([]);
      }
      lights.forEach(([lx, ly, lz], li) => {
        const head = tmpA.set(lx, ly, lz).applyMatrix4(mw);
        const pts = tr.pts[li];
        // A jump of more than 30 m in one frame is a respawn, not driving: start the trail over
        if (pts.length && Math.hypot(head.x - pts[0].x, head.y - pts[0].y, head.z - pts[0].z) > 30) pts.length = 0;
        // Record a point every 0.25 m or 1/60 s, whichever comes later (a smooth curve without too many points)
        const last = pts[0];
        if (!last || (Math.hypot(head.x - last.x, head.y - last.y, head.z - last.z) > 0.25 * scale && this.time - last.t > 1 / 60)) {
          const p = pts.length >= TRAIL_MAX ? pts.pop()! : { x: 0, y: 0, z: 0, t: 0, color: new THREE.Color(), bright: 0 };
          p.x = head.x; p.y = head.y; p.z = head.z; p.t = this.time; p.color.copy(tmpCol); p.bright = bright;
          pts.unshift(p);
        }
        // Forget points older than the trail (keep one past the end to cut the tail exactly)
        while (pts.length > 2 && this.time - pts[pts.length - 2].t > duration) pts.pop();
        this.buildTrail(tr.meshes[li], head, tmpCol, bright, pts, duration, bf.trailWidth * scale, cam);
      });
      for (let i = lights.length; i < tr.meshes.length; i++) tr.meshes[i].visible = false;
      tr.mat.uniforms.uStrength.value = bf.trailStrength;
      tr.mat.uniforms.uGlow.value = bf.trailGlow;
    }
  }

  // Fill one ribbon: the light now, then the recorded points back to `duration` seconds ago
  private buildTrail(mesh: THREE.Mesh, head: THREE.Vector3, headCol: THREE.Color, headBright: number, pts: TrailPt[], duration: number, width: number, cam: THREE.Camera | null) {
    const g = mesh.geometry;
    const pos = g.getAttribute("position") as THREE.BufferAttribute;
    const col = g.getAttribute("aColor") as THREE.BufferAttribute;
    const alp = g.getAttribute("aAlpha") as THREE.BufferAttribute;
    // The spine: head first, then points younger than the trail, then one cut exactly at the end
    const sx: number[] = [head.x], sy: number[] = [head.y], sz: number[] = [head.z], sAge: number[] = [0];
    const sCol: THREE.Color[] = [headCol], sBright: number[] = [headBright];
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const age = this.time - p.t;
      if (age <= duration) {
        sx.push(p.x); sy.push(p.y); sz.push(p.z); sAge.push(age); sCol.push(p.color); sBright.push(p.bright);
      } else {
        const prevAge = sAge[sAge.length - 1];
        const k = (duration - prevAge) / Math.max(1e-6, age - prevAge);
        const j = sx.length - 1;
        sx.push(sx[j] + (p.x - sx[j]) * k); sy.push(sy[j] + (p.y - sy[j]) * k); sz.push(sz[j] + (p.z - sz[j]) * k);
        sAge.push(duration); sCol.push(p.color); sBright.push(p.bright);
        break;
      }
    }
    const n = sx.length;
    if (n < 2) {
      mesh.visible = false;
      return;
    }
    mesh.visible = true;
    const half = width * 1.5; // the ribbon is 3x the core
    for (let i = 0; i < n; i++) {
      // Along the path here, and sideways to it as seen from the camera (so the ribbon always faces you)
      const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1);
      tmpT.set(sx[a] - sx[b], sy[a] - sy[b], sz[a] - sz[b]);
      if (cam) tmpC.set(cam.position.x - sx[i], cam.position.y - sy[i], cam.position.z - sz[i]);
      else tmpC.set(0, 1, 0);
      tmpB.crossVectors(tmpT, tmpC);
      const len = tmpB.length();
      if (len < 1e-6) tmpB.set(0, 1, 0);
      else tmpB.multiplyScalar(1 / len);
      const s = sAge[i] / duration; // 0 at the light, 1 at the end
      const w = half * (1 - 0.6 * s);
      pos.setXYZ(i * 2, sx[i] - tmpB.x * w, sy[i] - tmpB.y * w, sz[i] - tmpB.z * w);
      pos.setXYZ(i * 2 + 1, sx[i] + tmpB.x * w, sy[i] + tmpB.y * w, sz[i] + tmpB.z * w);
      const c = sCol[i];
      col.setXYZ(i * 2, c.r, c.g, c.b);
      col.setXYZ(i * 2 + 1, c.r, c.g, c.b);
      const al = sBright[i] * Math.pow(1 - s, 1.2);
      alp.setX(i * 2, al);
      alp.setX(i * 2 + 1, al);
    }
    pos.needsUpdate = col.needsUpdate = alp.needsUpdate = true;
    g.setDrawRange(0, (n - 1) * 6);
  }

  setVisible(on: boolean) {
    this.group.visible = on;
    if (!on) this.clear();
  }

  // A car took a pickup card of this color
  onPickup(r: Racer, color: number, isPlayer: boolean) {
    const p = pickupfx;
    if (p.edgeFlash && isPlayer) {
      const c = "#" + color.toString(16).padStart(6, "0");
      this.flash.style.boxShadow = `inset 0 0 ${p.flashSize}px ${p.flashSpread}px ${c}`;
      this.flash.animate([{ opacity: p.flashStrength }, { opacity: 0 }], { duration: p.flashTime * 1000, easing: "ease-out" });
    }
    let a = this.tints.get(r);
    if (!a) {
      const mat = new THREE.ShaderMaterial({
        vertexShader: tintVertex,
        fragmentShader: tintFragment,
        uniforms: { uColor: { value: new THREE.Color() }, uAmount: { value: 0 } },
        transparent: true,
        depthWrite: false,
      });
      a = { t: 99, color: new THREE.Color(), copy: null, mat, source: null };
      this.tints.set(r, a);
    }
    a.t = 0; // a new pickup starts it over
    a.color.setHex(color);
  }

  // Once per rendered frame (dt follows the slow-mo)
  update(dt: number) {
    this.time += dt;
    this.updateBoost(dt);
    this.updateTrails();
    const p = pickupfx;
    for (const [r, a] of this.tints) {
      if (a.t < p.auraTime) a.t += dt;
      const k = a.t / p.auraTime;
      // Fades in fast (0.1 s), holds a little, then fades out; flickers on top
      const env = r.fallen || !r.mesh.visible || k >= 1 ? 0 : Math.min(1, a.t / 0.1) * (1 - Math.pow(Math.max(0, (k - 0.2) / 0.8), 1.5));
      const level = env * (1 - p.auraPulse * 0.5 + p.auraPulse * 0.5 * Math.sin(this.time * 31 + r.x));
      this.updateTint(r, a, p.tintOn ? level : 0);
    }
  }

  private updateTint(r: Racer, a: Tint, level: number) {
    const model = r.mesh.children[0] ?? null;
    if (a.source !== model && a.copy) {
      this.group.remove(a.copy); // the car's model changed: copy it again when needed
      a.copy = null;
    }
    const want = level > 0.001 && model !== null;
    if (want && !a.copy) {
      const obj = model!.clone(true);
      obj.traverse((o) => {
        if (o instanceof THREE.LineSegments) o.visible = false; // surfaces only
        else if (o instanceof THREE.Mesh) {
          o.material = a.mat;
          o.renderOrder = 7;
        }
      });
      obj.matrixAutoUpdate = false;
      this.group.add(obj);
      a.copy = obj;
      a.source = model;
    }
    if (!a.copy) return;
    a.copy.visible = want;
    if (!want) return;
    model!.updateMatrixWorld();
    a.copy.matrix.copy(model!.matrixWorld);
    a.copy.matrixWorldNeedsUpdate = true;
    a.mat.uniforms.uColor.value.copy(a.color);
    a.mat.uniforms.uAmount.value = pickupfx.tintAmount * level;
  }

  private updateBoost(dt: number) {
    const b = boostfx;
    // FOV kick: eases out to the peak, then smoothly back
    this.kickT += dt;
    if (!b.fovOn || this.kickT >= b.fovIn + b.fovOut) this.fov = 0;
    else if (this.kickT < b.fovIn) {
      const k = this.kickT / b.fovIn;
      this.fov = b.fovAmount * (1 - (1 - k) * (1 - k));
    } else {
      const k = (this.kickT - b.fovIn) / b.fovOut;
      this.fov = b.fovAmount * (1 - k * k * (3 - 2 * k));
    }
    // Camera shake: strongest at the start, dying down smoothly
    this.shakeT += dt;
    const sk = this.shakeT / b.shakeTime;
    this.shake = b.shakeOn && sk < 1 ? b.shakeAmount * (1 - sk) * (1 - sk) : 0;
  }

  clear() {
    this.kickT = this.shakeT = 99;
    this.fov = this.shake = 0;
    for (const [, a] of this.tints) {
      a.t = 99;
      if (a.copy) a.copy.visible = false;
    }
    for (const [, tr] of this.trails) {
      for (const m of tr.meshes) m.visible = false;
      for (const p of tr.pts) p.length = 0;
    }
  }
}
