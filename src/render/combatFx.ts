import * as THREE from "three";
import { POWERS, type Combat, type CombatEvent, type PowerKind } from "../game/combat";
import { groundAt } from "../game/ground";
import { settings } from "../game/settings";
import { CARD_ASPECT, cardAspect, cardTexture, testArt } from "./powerCards";

// One pickup in the world: the floating card, a soft halo behind it, a light beam and a ring on the floor
interface PickupLook {
  group: THREE.Group;
  card: THREE.Mesh;
  cardMat: THREE.MeshBasicMaterial;
  halo: THREE.Mesh;
  haloMat: THREE.MeshBasicMaterial;
  beam: THREE.Mesh;
  beamMat: THREE.MeshBasicMaterial;
  ring: THREE.Mesh;
  ringMat: THREE.MeshBasicMaterial;
  kind: PowerKind | null;
  test: boolean; // showing the dev-only test art (see powerCards.ts)
  up: boolean; // shown last frame
  appear: number; // 0..1 pop-in after it comes back
  pop: number; // s since it was taken (-1 = not popping)
}
const CARD_HEIGHT = 3.3; // m at size 1 (a car is 2 m long at scale 1)
const APPEAR_TIME = 0.45; // s
const POP_TIME = 0.35; // s

// A white radial glow and a bottom-to-top fade, for the halo and the beam (tinted per power-up)
function glowTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const ctx = c.getContext("2d")!;
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.35, "rgba(255,255,255,0.45)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}
function fadeTexture() {
  const c = document.createElement("canvas");
  c.width = 4;
  c.height = 128;
  const ctx = c.getContext("2d")!;
  const g = ctx.createLinearGradient(0, 128, 0, 0);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 4, 128);
  return new THREE.CanvasTexture(c);
}

// Everything you see of the Blur mode combat: pickups, shots, traps, storm domes, pulse rings, shields and
// spark bursts. It owns no game state: each frame it mirrors what combat.ts says. Bright unlit colors so the
// bloom picks them up. Meshes are pooled (created once, shown/hidden), so nothing is allocated per shot.
const PARTICLES = 900;
const SPARK_SIZE = 0.35;

function glow(color: number, opacity = 1, additive = true) {
  return new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity,
    depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    side: THREE.DoubleSide,
  });
}

class Pool<T extends THREE.Object3D> {
  private items: T[] = [];
  private used = 0;
  private parent: THREE.Object3D;
  private make: () => T;
  constructor(parent: THREE.Object3D, make: () => T) {
    this.parent = parent;
    this.make = make;
  }
  begin() {
    this.used = 0;
  }
  next(): T {
    if (this.used >= this.items.length) {
      const o = this.make();
      this.parent.add(o);
      this.items.push(o);
    }
    const o = this.items[this.used++];
    o.visible = true;
    return o;
  }
  end() {
    for (let i = this.used; i < this.items.length; i++) this.items[i].visible = false;
  }
}

export class CombatFx {
  private group = new THREE.Group();
  private pickupLooks: PickupLook[] = [];
  private cardGeo = new THREE.PlaneGeometry(CARD_HEIGHT * CARD_ASPECT, CARD_HEIGHT);
  private haloGeo = new THREE.PlaneGeometry(CARD_HEIGHT * 2.2, CARD_HEIGHT * 2.2);
  private beamGeo = new THREE.CylinderGeometry(0.35, 0.8, 14, 16, 1, true).translate(0, 7, 0);
  private ringGeo = new THREE.RingGeometry(1.5, 1.9, 40).rotateX(-Math.PI / 2);
  private glowTex = glowTexture();
  private fadeTex = fadeTexture();
  private seekerPool: Pool<THREE.Mesh>;
  private dartPool: Pool<THREE.Mesh>;
  private trapPool: Pool<THREE.Group>;
  private domePool: Pool<THREE.Mesh>;
  private blastPool: Pool<THREE.Mesh>;
  private shieldPool: Pool<THREE.Mesh>;
  private flashPool: Pool<THREE.Mesh>;
  private flashes: { x: number; y: number; z: number; t: number; life: number; size: number; color: number }[] = [];
  private time = 0;

  // Particles: one Points cloud, additive, faded by darkening the color
  private pPos = new Float32Array(PARTICLES * 3);
  private pCol = new Float32Array(PARTICLES * 3);
  private pVel = new Float32Array(PARTICLES * 3);
  private pBase = new Float32Array(PARTICLES * 3);
  private pLife = new Float32Array(PARTICLES);
  private pMax = new Float32Array(PARTICLES);
  private pNext = 0;
  private pGeo = new THREE.BufferGeometry();
  private pMat = new THREE.PointsMaterial({ size: SPARK_SIZE, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  private tmpColor = new THREE.Color();

  constructor(scene: THREE.Scene) {
    scene.add(this.group);
    const ball = new THREE.SphereGeometry(0.45, 12, 8);
    this.seekerPool = new Pool(this.group, () => new THREE.Mesh(ball, glow(POWERS.seeker.color)));
    const dart = new THREE.BoxGeometry(0.18, 0.18, 1.3);
    this.dartPool = new Pool(this.group, () => new THREE.Mesh(dart, glow(POWERS.darts.color)));
    const spike = new THREE.IcosahedronGeometry(0.55, 0);
    const trapRing = new THREE.RingGeometry(1.6, 1.8, 24).rotateX(-Math.PI / 2);
    this.trapPool = new Pool(this.group, () => {
      const g = new THREE.Group();
      g.add(new THREE.Mesh(spike, glow(POWERS.trap.color)), new THREE.Mesh(trapRing, glow(POWERS.trap.color, 0.4)));
      return g;
    });
    const dome = new THREE.SphereGeometry(1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2);
    this.domePool = new Pool(this.group, () => new THREE.Mesh(dome, glow(POWERS.storm.color, 0.3)));
    const blast = new THREE.RingGeometry(0.85, 1, 48).rotateX(-Math.PI / 2);
    this.blastPool = new Pool(this.group, () => new THREE.Mesh(blast, glow(POWERS.pulse.color, 0.8)));
    const bubble = new THREE.SphereGeometry(1, 20, 14);
    this.shieldPool = new Pool(this.group, () => new THREE.Mesh(bubble, glow(POWERS.barrier.color, 0.22)));
    this.flashPool = new Pool(this.group, () => new THREE.Mesh(bubble, glow(0xffffff, 0.8)));

    this.pGeo.setAttribute("position", new THREE.BufferAttribute(this.pPos, 3));
    this.pGeo.setAttribute("color", new THREE.BufferAttribute(this.pCol, 3));
    for (let i = 0; i < PARTICLES; i++) this.pPos[i * 3 + 1] = -9999;
    const points = new THREE.Points(this.pGeo, this.pMat);
    points.frustumCulled = false;
    this.group.add(points);
  }

  // three.js sizes points by the renderer's pixel ratio, which is the level's top ratio while the picture is drawn at
  // `ratio` (W2I, main.ts applyRenderSize): scale the sparks back to `ratio`
  setPixelRatio(ratio: number, rendererRatio: number) {
    this.pMat.size = (SPARK_SIZE * ratio) / rendererRatio;
  }

  setVisible(on: boolean) {
    this.group.visible = on;
  }

  // React to what happened this tick: bursts and flashes
  onEvent(e: CombatEvent) {
    switch (e.type) {
      case "pickup": {
        if (!this.takeBurst) break;
        const y = groundAt(e.x, e.z) + settings.blurCardFloat * settings.blurPickupSize;
        this.burst(e.x, y, e.z, POWERS[e.kind].color, 36, 9, 0.55);
        this.burst(e.x, y, e.z, 0xffffff, 14, 5, 0.35);
        break;
      }
      case "hit":
        this.burst(e.x, e.y, e.z, POWERS[e.kind].color, e.damage > 15 ? 40 : 16, 10, 0.6);
        break;
      case "blocked":
        this.burst(e.x, e.y, e.z, POWERS.barrier.color, 24, 8, 0.4);
        break;
      case "boom":
        this.burst(e.x, e.y, e.z, POWERS[e.kind].color, 40, 12, 0.7);
        this.flash(e.x, e.y, e.z, e.kind === "pulse" ? 3 : 2.2, POWERS[e.kind].color, 0.25);
        break;
      case "wreck":
        this.burst(e.x, e.y + 0.3, e.z, 0xffa040, 90, 16, 1.1);
        this.burst(e.x, e.y + 0.3, e.z, 0xffffff, 40, 9, 0.6);
        this.flash(e.x, e.y + 0.3, e.z, 4, 0xffc070, 0.35);
        break;
    }
  }

  // Once per rendered frame. carPos: where each fighter's car is drawn (interpolated mesh positions).
  update(dt: number, combat: Combat, camPos: THREE.Vector3) {
    this.time += dt;
    const t = this.time;
    this.updatePickups(dt, combat, camPos);

    this.seekerPool.begin();
    this.dartPool.begin();
    for (const s of combat.shots) {
      if (s.kind === "seeker") {
        const m = this.seekerPool.next();
        m.position.set(s.x, s.y, s.z);
        m.scale.setScalar(1 + Math.sin(t * 30) * 0.15);
        this.emit(s.x, s.y, s.z, POWERS.seeker.color, 0.35, 1.5); // trail
      } else {
        const m = this.dartPool.next();
        m.position.set(s.x, s.y, s.z);
        m.rotation.set(0, Math.atan2(s.vx, s.vz), 0);
      }
    }
    this.seekerPool.end();
    this.dartPool.end();

    this.trapPool.begin();
    for (const tr of combat.traps) {
      const g = this.trapPool.next();
      g.position.set(tr.x, groundAt(tr.x, tr.z), tr.z);
      const [spike, ring] = g.children as THREE.Mesh[];
      spike.position.y = 0.55;
      spike.rotation.y = t * 2;
      const armed = tr.arm <= 0;
      const blink = armed ? 0.5 + 0.5 * Math.sin(t * 9) : 0.2;
      (spike.material as THREE.MeshBasicMaterial).opacity = 0.6 + 0.4 * blink;
      (ring.material as THREE.MeshBasicMaterial).opacity = 0.15 + 0.4 * blink;
      ring.position.y = 0.04;
    }
    this.trapPool.end();

    this.domePool.begin();
    for (const d of combat.domes) {
      const m = this.domePool.next();
      m.position.set(d.x, groundAt(d.x, d.z), d.z);
      const warning = d.warn > 0;
      const r = 3.5 * (warning ? 0.6 + 0.4 * (1 - d.warn / 0.8) : 1);
      m.scale.set(r, r * (warning ? 0.4 : 1), r);
      const mat = m.material as THREE.MeshBasicMaterial;
      mat.opacity = warning ? 0.12 + 0.12 * Math.sin(t * 25) : 0.28 + 0.1 * Math.sin(t * 18);
      if (!warning && Math.random() < 0.6) {
        const a = Math.random() * Math.PI * 2;
        this.emit(d.x + Math.cos(a) * 3.3, groundAt(d.x, d.z) + Math.random() * 2.5, d.z + Math.sin(a) * 3.3, POWERS.storm.color, 0.3, 3);
      }
    }
    this.domePool.end();

    this.blastPool.begin();
    for (const b of combat.blasts) {
      const m = this.blastPool.next();
      const k = b.t / 0.6;
      m.position.set(b.x, groundAt(b.x, b.z) + 0.2, b.z);
      m.scale.setScalar(Math.max(0.1, b.radius * (0.2 + 0.8 * Math.sqrt(k))));
      (m.material as THREE.MeshBasicMaterial).opacity = 0.9 * (1 - k);
    }
    this.blastPool.end();

    this.shieldPool.begin();
    for (const f of combat.fighters) {
      const mp = f.racer.mesh.position;
      if (f.shield > 0 && f.alive) {
        const m = this.shieldPool.next();
        m.position.copy(mp);
        m.scale.setScalar(f.racer.halfLength * 1.5 * (1 + Math.sin(t * 6) * 0.04));
        // Blinks in the last second so you know it is about to drop
        (m.material as THREE.MeshBasicMaterial).opacity = f.shield < 1 && Math.sin(t * 30) < 0 ? 0.05 : 0.22;
      }
      if (f.stun > 0 && f.alive && Math.random() < 0.7) {
        this.emit(mp.x + (Math.random() - 0.5) * 2, mp.y + Math.random(), mp.z + (Math.random() - 0.5) * 2, POWERS.storm.color, 0.25, 2);
      }
      if (f.surge > 0 && f.alive) {
        const b = f.racer.halfLength;
        this.emit(mp.x + Math.sin(f.racer.yaw) * b, mp.y, mp.z + Math.cos(f.racer.yaw) * b, POWERS.surge.color, 0.3, 1);
      }
    }
    this.shieldPool.end();

    this.flashPool.begin();
    this.flashes = this.flashes.filter((fl) => (fl.t += dt) < fl.life);
    for (const fl of this.flashes) {
      const m = this.flashPool.next();
      const k = fl.t / fl.life;
      m.position.set(fl.x, fl.y, fl.z);
      m.scale.setScalar(fl.size * (0.4 + k));
      const mat = m.material as THREE.MeshBasicMaterial;
      mat.color.setHex(fl.color);
      mat.opacity = 0.8 * (1 - k);
    }
    this.flashPool.end();

    this.updateParticles(dt);
  }

  // The pickup cards: always turned toward the camera with a gentle sway, bobbing, a pop-in when they come
  // back and a burst when taken. One look per pickup (same index), so a taken card can finish its pop.
  // Cyberpunk 7: just the card (no light beam, halo, floor ring or sparkles)
  plainCards = false;
  // Off = a taken card vanishes at once, without growing, fading or sparks (cyberpunk 7 pickup effects)
  takeBurst = true;

  private updatePickups(dt: number, combat: Combat, cam: THREE.Vector3) {
    const t = this.time;
    const size = settings.blurPickupSize;
    while (this.pickupLooks.length < combat.pickups.length) this.pickupLooks.push(this.makePickupLook());
    this.pickupLooks.forEach((l, i) => {
      const p = combat.pickups[i];
      if (!p) {
        l.group.visible = false;
        return;
      }
      const up = p.cooldown <= 0;
      if (up && !l.up) l.appear = 0; // came back: pop in
      if (!up && l.up) l.pop = this.takeBurst ? 0 : POP_TIME; // just taken: burst (or vanish at once)
      l.up = up;
      const test = testArt();
      if ((l.kind !== p.kind || l.test !== test) && (up || l.pop < 0 || l.pop >= POP_TIME)) {
        l.kind = p.kind;
        l.test = test;
        const c = POWERS[p.kind].color;
        l.cardMat.map = cardTexture(p.kind);
        l.cardMat.needsUpdate = true;
        l.haloMat.color.setHex(c);
        l.beamMat.color.setHex(c);
        l.ringMat.color.setHex(c);
      }
      const popping = !up && l.pop >= 0 && l.pop < POP_TIME;
      l.group.visible = up || popping;
      if (!l.group.visible) return;
      const floor = groundAt(p.x, p.z);
      l.group.position.set(p.x, floor, p.z);
      l.group.scale.setScalar(size);
      // Face the camera (around the vertical axis only), plus a slow sway so it feels alive
      const sway = settings.blurCardSway;
      const yaw = Math.atan2(cam.x - p.x, cam.z - p.z) + Math.sin(t * 1.4 + i) * 0.22 * sway;
      l.card.rotation.set(0, yaw, Math.sin(t * 1.1 + i * 2) * 0.05 * sway);
      l.halo.rotation.y = yaw;
      let s = 1;
      let fade = 1;
      let lift = 0;
      if (up) {
        l.appear = Math.min(1, l.appear + dt / APPEAR_TIME);
        const k = l.appear;
        s = k < 1 ? 1 + 2.70158 * Math.pow(k - 1, 3) + 1.70158 * Math.pow(k - 1, 2) : 1; // overshoot pop
      } else {
        l.pop += dt;
        const k = Math.min(1, l.pop / POP_TIME);
        s = 1 + 1.1 * k;
        fade = 1 - k;
        lift = 1.6 * k;
      }
      const bob = Math.sin(t * 2.2 + i * 1.7) * settings.blurCardBob;
      l.card.position.y = settings.blurCardFloat + bob + lift;
      l.card.scale.setScalar(Math.max(0.01, s));
      l.card.scale.x *= (cardAspect() / CARD_ASPECT) * settings.blurCardWidth; // the test art is wider than our cards
      l.card.scale.y *= settings.blurCardTall;
      l.cardMat.opacity = fade * settings.blurCardOpacity;
      l.cardMat.color.setScalar(settings.blurCardBright);
      l.halo.position.y = settings.blurCardFloat + bob + lift;
      l.halo.scale.setScalar(Math.max(0.01, s) * (1 + Math.sin(t * 3 + i) * 0.06));
      l.haloMat.opacity = 0.55 * fade;
      l.beamMat.opacity = (up ? 0.22 + 0.06 * Math.sin(t * 4 + i) : 0.22 * fade) * Math.min(1, s);
      l.ring.scale.setScalar(Math.max(0.01, s) * (1 + Math.sin(t * 3 + i) * 0.07));
      l.ringMat.opacity = 0.7 * fade;
      l.halo.visible = l.beam.visible = l.ring.visible = !this.plainCards;
      // A few sparkles rising from the ring
      if (up && !this.plainCards && Math.random() < dt * 6) {
        const a = Math.random() * Math.PI * 2;
        this.emit(p.x + Math.cos(a) * 1.6 * size, floor + 0.2, p.z + Math.sin(a) * 1.6 * size, POWERS[p.kind].color, 0.7, 1.2);
      }
    });
  }

  private makePickupLook(): PickupLook {
    const add = (opacity: number, map?: THREE.Texture) =>
      new THREE.MeshBasicMaterial({ map, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
    const cardMat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide });
    const haloMat = add(0.55, this.glowTex);
    const beamMat = add(0.22, this.fadeTex);
    const ringMat = add(0.7);
    const group = new THREE.Group();
    const halo = new THREE.Mesh(this.haloGeo, haloMat);
    const beam = new THREE.Mesh(this.beamGeo, beamMat);
    const ring = new THREE.Mesh(this.ringGeo, ringMat);
    const card = new THREE.Mesh(this.cardGeo, cardMat);
    ring.position.y = 0.06;
    halo.renderOrder = 5;
    card.renderOrder = 6; // over its halo
    group.add(beam, ring, halo, card);
    this.group.add(group);
    return { group, card, cardMat, halo, haloMat, beam, beamMat, ring, ringMat, kind: null, test: false, up: false, appear: 1, pop: -1 };
  }

  // Clear everything left from the last match
  clear() {
    this.flashes.length = 0;
    this.pLife.fill(0);
    for (let i = 0; i < PARTICLES; i++) this.pPos[i * 3 + 1] = -9999;
  }

  private flash(x: number, y: number, z: number, size: number, color: number, life: number) {
    this.flashes.push({ x, y, z, t: 0, life, size, color });
  }

  private burst(x: number, y: number, z: number, color: number, count: number, speed: number, life: number) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const up = Math.random();
      const s = speed * (0.3 + 0.7 * Math.random());
      this.spawn(x, y, z, Math.cos(a) * s * (1 - up * 0.5), up * s, Math.sin(a) * s * (1 - up * 0.5), color, life * (0.6 + 0.4 * Math.random()));
    }
  }

  private emit(x: number, y: number, z: number, color: number, life: number, spread: number) {
    this.spawn(x, y, z, (Math.random() - 0.5) * spread, (Math.random() - 0.5) * spread, (Math.random() - 0.5) * spread, color, life);
  }

  private spawn(x: number, y: number, z: number, vx: number, vy: number, vz: number, color: number, life: number) {
    const i = this.pNext;
    this.pNext = (this.pNext + 1) % PARTICLES;
    this.pPos.set([x, y, z], i * 3);
    this.pVel.set([vx, vy, vz], i * 3);
    this.tmpColor.setHex(color);
    this.pBase.set([this.tmpColor.r, this.tmpColor.g, this.tmpColor.b], i * 3);
    this.pLife[i] = life;
    this.pMax[i] = life;
  }

  private updateParticles(dt: number) {
    for (let i = 0; i < PARTICLES; i++) {
      if (this.pLife[i] <= 0) continue;
      this.pLife[i] -= dt;
      const j = i * 3;
      if (this.pLife[i] <= 0) {
        this.pPos[j + 1] = -9999;
        continue;
      }
      this.pVel[j + 1] -= 18 * dt; // gravity
      this.pVel[j] *= 1 - 2 * dt;
      this.pVel[j + 2] *= 1 - 2 * dt;
      this.pPos[j] += this.pVel[j] * dt;
      this.pPos[j + 1] = Math.max(groundAt(this.pPos[j], this.pPos[j + 2]) + 0.02, this.pPos[j + 1] + this.pVel[j + 1] * dt);
      this.pPos[j + 2] += this.pVel[j + 2] * dt;
      const k = this.pLife[i] / this.pMax[i];
      this.pCol[j] = this.pBase[j] * k * 1.6;
      this.pCol[j + 1] = this.pBase[j + 1] * k * 1.6;
      this.pCol[j + 2] = this.pBase[j + 2] * k * 1.6;
    }
    (this.pGeo.getAttribute("position") as THREE.BufferAttribute).needsUpdate = true;
    (this.pGeo.getAttribute("color") as THREE.BufferAttribute).needsUpdate = true;
  }
}
