import * as THREE from "three";

// The moving parts of a car model, for the car effects (carFx.ts). Built once per car by retroCars.ts and
// carModels.ts; look it up with rigOf(model). (Not kept in userData: Object3D.clone() copies userData as
// JSON, which would serialize the whole car every time a model is cloned.)
//
//   model (Group, the car's root: racer.ts moves it and adds the edge lean / tumbling)
//   ├── body (Group): every part except the wheels, so it can roll and pitch while the wheels stay planted
//   └── 4 x wheel pivot (Group, turns left/right to steer)
//         └── wheel mesh (spins around its axle)
//               (+ a blur disc on the pivot, retro cars only: shown instead of the spokes at speed)
//
// Unity comparison: like a car prefab with a "Body" child and "WheelPivot > WheelMesh" children, where a
// script rotates the pivots for steering and the meshes for rolling.
export interface WheelRig {
  pivot: THREE.Group;
  spin: THREE.Mesh;
  front: boolean;
  blur: THREE.Mesh | null; // semi-transparent disc with a radial blur, faded in at speed
}

export interface CarRig {
  body: THREE.Group;
  wheels: WheelRig[];
  radius: number; // wheel radius at car scale 1 (m)
  tailMat: THREE.MeshBasicMaterial | null; // this car's own tail light material (brake lights flare it)
  tailBase: THREE.Color; // its normal color
  blurMats: THREE.MeshBasicMaterial[]; // [front, rear]: this car's blur disc materials (opacity per axle)
  sharpMats: THREE.Material | THREE.Material[] | null; // the wheel's normal material(s), and ...
  blurredMats: THREE.Material | THREE.Material[] | null; // ... the same with the spokes hidden (swapped in while blurred)
}

const rigs = new WeakMap<THREE.Object3D, CarRig>();
export function rigOf(model: THREE.Object3D | undefined | null): CarRig | null {
  return (model && rigs.get(model)) || null;
}

// The blur on a spinning wheel: a soft ring with faint rings in it (the spokes smeared round). Drawn once, shared.
let blurTex: THREE.Texture | null = null;
export function wheelBlurTexture() {
  if (blurTex) return blurTex;
  const n = 128;
  const c = document.createElement("canvas");
  c.width = c.height = n;
  const ctx = c.getContext("2d")!;
  const img = ctx.createImageData(n, n);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const dx = (x + 0.5) / n * 2 - 1;
      const dy = (y + 0.5) / n * 2 - 1;
      const r = Math.hypot(dx, dy);
      const a = Math.atan2(dy, dx);
      // Brightest where the spokes and rim were (r 0.6 .. 1), faint toward the hub, gone outside the rim
      const band = Math.max(0, 1 - Math.abs(r - 0.8) / 0.32);
      const streak = 0.9 + 0.08 * Math.sin(r * 38) + 0.04 * Math.sin(a * 3); // soft rings (spokes smeared round)
      const v = r > 1 ? 0 : (0.25 + 0.75 * band) * streak * (1 - Math.max(0, (r - 0.95) / 0.05));
      const i = (y * n + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = 255;
      img.data[i + 3] = Math.round(Math.max(0, Math.min(1, v)) * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  blurTex = new THREE.CanvasTexture(c);
  blurTex.colorSpace = THREE.SRGBColorSpace;
  return blurTex;
}

// Split a finished car group into body + wheel pivots. `wheels` are the wheel meshes already added to `g`
// (at their wheel positions). Everything else in `g` moves into the body group.
export function rigCar(
  g: THREE.Group,
  wheels: THREE.Mesh[],
  radius: number,
  tailMat: THREE.MeshBasicMaterial | null,
  blur: { color: THREE.Color; sharp: THREE.Material | THREE.Material[]; blurred: THREE.Material | THREE.Material[]; width: number } | null,
): CarRig {
  const body = new THREE.Group();
  body.name = "body";
  for (const child of [...g.children]) {
    if (wheels.includes(child as THREE.Mesh)) continue;
    body.add(child); // moves it (an Object3D has one parent)
  }
  g.add(body);

  const blurMats: THREE.MeshBasicMaterial[] = [];
  if (blur) {
    for (let k = 0; k < 2; k++) {
      blurMats.push(new THREE.MeshBasicMaterial({
        map: wheelBlurTexture(), color: blur.color, transparent: true, opacity: 0, depthWrite: false,
      }));
    }
  }
  const discGeo = blur ? getDiscGeo(radius * 0.82) : null;
  const wheelRigs: WheelRig[] = wheels.map((w) => {
    const pivot = new THREE.Group();
    pivot.position.copy(w.position);
    w.position.set(0, 0, 0);
    g.add(pivot);
    pivot.add(w);
    const front = pivot.position.z < 0; // the car faces -Z
    let disc: THREE.Mesh | null = null;
    if (blur && discGeo) {
      // On the outer face of the wheel, facing out sideways
      const side = Math.sign(pivot.position.x) || 1;
      disc = new THREE.Mesh(discGeo, blurMats[front ? 0 : 1]);
      disc.rotation.y = side * Math.PI / 2;
      disc.position.x = side * (blur.width / 2 + 0.018);
      disc.visible = false;
      disc.renderOrder = 1;
      pivot.add(disc);
    }
    return { pivot, spin: w, front, blur: disc };
  });

  const rig: CarRig = {
    body,
    wheels: wheelRigs,
    radius,
    tailMat,
    tailBase: tailMat ? tailMat.color.clone() : new THREE.Color(),
    blurMats,
    sharpMats: blur?.sharp ?? null,
    blurredMats: blur?.blurred ?? null,
  };
  rigs.set(g, rig);
  return rig;
}

const discCache = new Map<number, THREE.BufferGeometry>();
function getDiscGeo(r: number) {
  let g = discCache.get(r);
  if (!g) {
    g = new THREE.CircleGeometry(r, 24);
    discCache.set(r, g);
  }
  return g;
}
