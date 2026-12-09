import * as THREE from "three";
import type { Racer } from "../game/racer";
import { groundAt } from "../game/ground";

// Low graphics: no shadow map, just a soft dark spot under each car (one InstancedMesh, so one draw call for all
// cars). It fades as the car rises and is hidden over a gap, so it never floats in the air.
// Unity comparison: the old "blob shadow projector", done as a flat quad.
const MAX = 32;
// Darkness in the middle. Stronger than the shadow catcher (0.4): on Low the final pass brightens the picture to make
// up for the missing bloom, which washes a light shadow out on the bright glass tiles.
const STRENGTH = 0.7;

const vertex = /* glsl */ `
varying vec2 vUv;
varying float vFade;
void main() {
  vUv = uv;
  #ifdef USE_INSTANCING_COLOR
    vFade = instanceColor.r;
  #else
    vFade = 1.0;
  #endif
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
}
`;
const fragment = /* glsl */ `
uniform float uStrength;
varying vec2 vUv;
varying float vFade;
void main() {
  // A rounded rectangle with a soft edge, a bit darker in the middle
  vec2 p = abs(vUv - 0.5) * 2.0;
  vec2 q = max(p - 0.55, 0.0) / 0.45;
  float d = length(q);
  float a = (1.0 - smoothstep(0.0, 1.0, d)) * (0.8 + 0.2 * (1.0 - max(p.x, p.y)));
  gl_FragColor = vec4(0.0, 0.0, 0.0, a * uStrength * vFade);
}
`;

export class BlobShadows {
  private mesh: THREE.InstancedMesh;
  private dummy = new THREE.Object3D();
  private euler = new THREE.Euler();
  private fade = new THREE.Color();
  private solidAt: (x: number, z: number) => boolean;
  private on = false;

  constructor(scene: THREE.Scene, solidAt: (x: number, z: number) => boolean) {
    this.solidAt = solidAt;
    const geo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const mat = new THREE.ShaderMaterial({
      vertexShader: vertex,
      fragmentShader: fragment,
      uniforms: { uStrength: { value: STRENGTH } },
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.mesh = new THREE.InstancedMesh(geo, mat, MAX);
    this.mesh.frustumCulled = false; // the instances move around: the bounds of the base quad would be wrong
    this.mesh.renderOrder = 3; // after the see-through glass tiles, like the shadow catcher
    this.mesh.count = 0;
    for (let i = 0; i < MAX; i++) this.mesh.setColorAt(i, this.fade.setRGB(1, 1, 1));
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  // For the dev checks: how many blobs were drawn last frame
  get count() {
    return this.on ? this.mesh.count : 0;
  }

  setVisible(on: boolean) {
    this.on = on;
    this.mesh.visible = on;
  }

  // Once per drawn frame, after the cars took their interpolated poses
  update(racers: Racer[]) {
    if (!this.on) return;
    let n = 0;
    for (const r of racers) {
      if (n >= MAX) break;
      const p = r.mesh.position;
      if (r.eliminated || r.fallen || !r.mesh.visible || !this.solidAt(p.x, p.z)) continue;
      const ground = groundAt(p.x, p.z);
      const h = p.y - ground;
      const k = 1 - Math.min(1, Math.max(0, h) / (6 * Math.max(r.halfWidth, 0.5)));
      if (k <= 0.02) continue;
      const q = r.mesh.quaternion;
      this.euler.setFromQuaternion(q, "YXZ");
      this.dummy.position.set(p.x, ground + 0.03, p.z);
      this.dummy.rotation.set(0, this.euler.y, 0);
      this.dummy.scale.set(r.halfWidth * 3.2, 1, r.halfLength * 2.8); // a little bigger than the car, so it shows around it
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(n, this.dummy.matrix);
      this.mesh.setColorAt(n, this.fade.setRGB(k, k, k));
      n++;
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}
