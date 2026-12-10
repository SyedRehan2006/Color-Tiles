import * as THREE from "three";
import { isNeonTheme, type ThemeId } from "./theme";
import { makeRetroCar, type RetroKind } from "./retroCars";
import { rigCar } from "./carRig";
import { merge, placed } from "./carParts";

// Low-poly cars built from boxes and cylinders (no model files, so no download). Every car faces -Z and
// fits the 1 x 0.5 x 2 m collider: the model's origin is the collider's center, so the wheels' bottoms
// sit at y = -0.25 (the floor).
export type CarShape = "sedan" | "truck" | "buggy";
export const CAR_SHAPES: CarShape[] = ["sedan", "truck", "buggy"];

// Shared by all cars (never disposed)
const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
const wheelCache = new Map<string, THREE.BufferGeometry>();
const GEO = {
  wheel: (r: number, w: number) => {
    const key = `${r}x${w}`;
    let geo = wheelCache.get(key);
    if (!geo) {
      geo = new THREE.CylinderGeometry(r, r, w, 14).rotateZ(Math.PI / 2);
      wheelCache.set(key, geo);
    }
    return geo;
  },
};
const glass = new THREE.MeshStandardMaterial({ color: 0x1b2a41, roughness: 0.15, metalness: 0.2 });
const tyre = new THREE.MeshStandardMaterial({ color: 0x1a1a1f, roughness: 0.9 });
const headlight = new THREE.MeshBasicMaterial({ color: 0xfff6c2 });
const taillight = new THREE.MeshBasicMaterial({ color: 0xff3030 });
const trim = new THREE.MeshStandardMaterial({ color: 0x2b2d3a, roughness: 0.7 });

// Parts are collected per material and merged into one mesh each (W2F: a car is a few draw calls, not ~15)
type PartKey = "body" | "glass" | "trim" | "head" | "tail" | "glow";
type PartList = Record<PartKey, THREE.BufferGeometry[]>;
function part(parts: PartList, key: PartKey, geo: THREE.BufferGeometry, x: number, y: number, z: number) {
  parts[key].push(placed(geo, x, y, z));
}

// Wheel positions: [x, y, z] of the four wheels (carRig.ts turns them into steerable, spinning wheels)
function wheelSpots(r: number, x: number, zFront: number, zBack: number) {
  const y = -0.25 + r;
  const out: [number, number, number][] = [];
  for (const sx of [-1, 1]) {
    out.push([sx * x, y, zFront]);
    out.push([sx * x, y, zBack]);
  }
  return out;
}

function lights(parts: PartList, width: number, yFront: number, zFront: number, zBack: number) {
  const geo = box(0.2, 0.1, 0.06);
  for (const sx of [-1, 1]) {
    part(parts, "head", geo, sx * width * 0.32, yFront, zFront);
    part(parts, "tail", geo, sx * width * 0.32, yFront, zBack);
  }
  return [-1, 1].map((sx) => [sx * width * 0.32, yFront, zBack + 0.03]);
}

// One shape's merged meshes, shared by every car of that shape (never disposed)
interface ShapeGeos {
  meshes: Partial<Record<PartKey, THREE.BufferGeometry>>;
  wheel: { r: number; w: number; spots: [number, number, number][] };
  tailLights: number[][];
}
const shapeCache = new Map<CarShape, ShapeGeos>();
function buildShape(shape: CarShape): ShapeGeos {
  const parts: PartList = { body: [], glass: [], trim: [], head: [], tail: [], glow: [] };
  let wheel: ShapeGeos["wheel"];
  let tailLights: number[][];
  if (shape === "sedan") {
    part(parts, "body", box(1, 0.36, 2), 0, -0.02, 0);
    part(parts, "glass", box(0.82, 0.3, 1.05), 0, 0.31, 0.12);
    part(parts, "body", box(0.86, 0.06, 1.0), 0, 0.48, 0.12); // roof
    wheel = { r: 0.22, w: 0.16, spots: wheelSpots(0.22, 0.5, -0.65, 0.65) };
    tailLights = lights(parts, 1, 0, -1.0, 1.0);
  } else if (shape === "truck") {
    part(parts, "body", box(1, 0.34, 2), 0, 0, 0);
    part(parts, "body", box(0.92, 0.4, 0.75), 0, 0.34, -0.5); // cab
    part(parts, "glass", box(0.8, 0.18, 0.04), 0, 0.42, -0.89); // windshield
    part(parts, "trim", box(0.92, 0.16, 0.9), 0, 0.25, 0.5); // bed
    wheel = { r: 0.26, w: 0.2, spots: wheelSpots(0.26, 0.5, -0.65, 0.65) };
    tailLights = lights(parts, 1, 0.03, -1.0, 1.0);
  } else {
    part(parts, "body", box(0.9, 0.2, 1.7), 0, -0.07, 0);
    part(parts, "trim", box(0.5, 0.2, 0.4), 0, 0.1, 0.1); // seat
    const bar = box(0.05, 0.42, 0.05);
    for (const sx of [-1, 1]) for (const sz of [-0.35, 0.5]) part(parts, "trim", bar, sx * 0.4, 0.2, sz);
    part(parts, "trim", box(0.85, 0.05, 0.95), 0, 0.43, 0.08); // roll cage roof
    part(parts, "body", box(1, 0.05, 0.28), 0, 0.3, 0.92); // wing
    wheel = { r: 0.27, w: 0.22, spots: wheelSpots(0.27, 0.52, -0.62, 0.62) };
    tailLights = lights(parts, 0.9, -0.02, -0.85, 0.85);
  }
  // Glowing underlight in the car's own color (cyber themes only)
  part(parts, "glow", box(0.92, 0.02, 1.8), 0, -0.235, 0);
  const meshes: ShapeGeos["meshes"] = {};
  for (const key of Object.keys(parts) as PartKey[]) if (parts[key].length) meshes[key] = merge(parts[key]);
  return { meshes, wheel, tailLights };
}

// The neon themes (cyberpunk 2 to 5) use the retro JDM cars (retroCars.ts); the older themes keep these simple ones.
// The same three choices map onto both sets: sedan = hatch, truck = wedge, buggy = fastback.
const RETRO: Record<CarShape, RetroKind> = { sedan: "hatch", truck: "wedge", buggy: "fastback" };

// Returns a Group; userData.bodyMaterial is the one material made per car (dispose it when replacing)
export function makeCarMesh(shape: CarShape, color: number, theme: ThemeId): THREE.Group {
  if (isNeonTheme(theme)) return makeRetroCar(RETRO[shape], color);
  let geos = shapeCache.get(shape);
  if (!geos) {
    geos = buildShape(shape);
    shapeCache.set(shape, geos);
  }
  const g = new THREE.Group();
  const cyber = theme !== "candy";
  const body = new THREE.MeshStandardMaterial({
    color,
    roughness: cyber ? 0.3 : 0.55,
    metalness: cyber ? 0.5 : 0,
  });
  g.userData.bodyMaterial = body;
  const tail = taillight.clone(); // this car's own copy, so its brake lights can flare
  g.userData.disposables = [tail];
  const mats: Record<PartKey, THREE.Material | null> = { body, glass, trim, head: headlight, tail, glow: null };
  if (cyber) {
    mats.glow = new THREE.MeshBasicMaterial({ color });
    g.userData.glowMaterial = mats.glow;
  }
  for (const key of Object.keys(geos.meshes) as PartKey[]) {
    const mat = mats[key];
    const geo = geos.meshes[key];
    if (mat && geo) g.add(new THREE.Mesh(geo, mat));
  }
  g.userData.tailLights = geos.tailLights;
  const wheelGeo = GEO.wheel(geos.wheel.r, geos.wheel.w);
  const wheelMeshes = geos.wheel.spots.map(([x, y, z]) => {
    const m = new THREE.Mesh(wheelGeo, tyre);
    m.position.set(x, y, z);
    g.add(m);
    return m;
  });
  g.userData.wheelR = geos.wheel.r;

  g.traverse((o) => {
    if (o instanceof THREE.Mesh) o.castShadow = true;
  });
  rigCar(g, wheelMeshes, geos.wheel.r, tail, null); // plain tyres: spin and steer, no blur
  return g;
}

export function disposeCarMesh(g: THREE.Group) {
  (g.userData.bodyMaterial as THREE.Material | undefined)?.dispose();
  (g.userData.glowMaterial as THREE.Material | undefined)?.dispose();
  for (const m of (g.userData.disposables as { dispose(): void }[] | undefined) ?? []) m.dispose(); // materials and per-car geometry
}
