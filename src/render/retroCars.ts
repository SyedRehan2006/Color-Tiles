import * as THREE from "three";
import { rigCar } from "./carRig";
import { viewportUniform } from "./lineScale";
import { addOutline, merge, partsMaterial, placed, withColor, withEdges, withSurf, type Surf } from "./carParts";

// Retro-futuristic JDM cars for the neon themes, built in code (no model files, so no download).
// Each body is a side profile pulled out sideways (with a small bevel), with real wheel arches cut into
// the profile, a dark glass greenhouse, a roof panel, spoked wheels, lights and a glowing sill stripe.
// Paint is two-tone: the car's color on top, a shifted version below. Thin glowing edge lines trace the
// shapes, like the mountains in the scenery (drawn by the paint shader, see carParts.ts).
// Like carModels.ts: the car faces -Z, the origin is the collider's center (1 x 0.5 x 2 m), the floor is y = -0.25.
// The finished group is split into a body and four wheel pivots (carRig.ts) so carFx.ts can steer, spin and lean.
//
// To keep draw calls low (W2F), each car is only a few meshes, built from parts merged at creation:
//   paint (body, cabin, mirrors, wing...)  one per car material (its colors and outline color)
//   parts (glass and trim)                 the shared parts material (surface values per vertex)
//   lights (headlights, sill stripes, underglow)  unlit, colors per vertex (this car's own geometry)
//   tail lights                            this car's own material (the brake lights flare it)
//   4 wheels                               the shared parts material, separate so they can spin and steer
export type RetroKind = "hatch" | "wedge" | "fastback";

// Profile coordinates: x runs along the car (+1 = nose, -1 = tail), y is height. In 3D, z = -x.
type Pt = [number, number];

interface Spec {
  top: Pt[]; // upper outline of the lower body, nose to tail (the bottom is added, with the arches)
  cabin: Pt[]; // the greenhouse outline: front base, front top, rear top, rear base
}

const WHEEL_R = 0.2;
const WHEEL_W = 0.22;
const WHEEL_X = 0.43; // sideways offset of the wheel centers
const WHEEL_Z = 0.62; // wheel centers sit at x = +-0.62 along the car
const BODY_BOTTOM = -0.15;
const WHEEL_Y = -0.25 + WHEEL_R;
const ARCH_R = 0.25;
const BODY_W = 0.9; // pulled-out width (plus bevel)
const CABIN_W = 0.8;

const SPECS: Record<RetroKind, Spec> = {
  // 80s hatchback coupe: short nose, long sloping rear window
  hatch: {
    top: [[1, 0.1], [0.96, 0.2], [0.88, 0.25], [0.45, 0.28], [-0.3, 0.29], [-0.8, 0.29], [-0.97, 0.25], [-1, 0.1]],
    cabin: [[0.42, 0.28], [0.1, 0.56], [-0.52, 0.56], [-0.9, 0.28]],
  },
  // Wedge: low pointed nose, rising to a high tail with a big wing
  wedge: {
    top: [[1, 0.02], [0.97, 0.12], [0.88, 0.2], [0.45, 0.26], [0, 0.3], [-0.6, 0.33], [-0.97, 0.36], [-1, 0.2]],
    cabin: [[0.4, 0.27], [-0.02, 0.57], [-0.5, 0.59], [-0.92, 0.35]],
  },
  // Fastback coupe: long hood, cabin set back, sloping roof to the tail
  fastback: {
    top: [[1, 0.08], [0.96, 0.18], [0.9, 0.24], [0.3, 0.28], [-0.2, 0.29], [-0.8, 0.3], [-0.96, 0.32], [-1, 0.18]],
    cabin: [[0.28, 0.28], [-0.06, 0.55], [-0.38, 0.57], [-0.88, 0.3]],
  },
};

// The surfaces that used to be separate shared materials (now per-vertex values on the parts material)
const GLASS: Surf = { color: 0x1b1650, rough: 0.1, metal: 0.6, emissive: 0x1a1450 };
const TYRE: Surf = { color: 0x15141c, rough: 0.9, metal: 0, emissive: 0 };
const RIM: Surf = { color: 0xd6ccff, rough: 0.3, metal: 0.5, emissive: 0x2a2060 };
const DISH: Surf = { color: 0x14121f, rough: 0.6, metal: 0, emissive: 0 };
const TRIM: Surf = { color: 0x1b1830, rough: 0.6, metal: 0.2, emissive: 0 };
const HEAD_COLOR = new THREE.Color(0xfff2d0).multiplyScalar(1.5);
const TAIL_COLOR = new THREE.Color(0xff1030).multiplyScalar(1.7);

// Wheel: tyre, rim and dish in one draw, then the spokes as a second group. Sharp: the parts material on the whole
// wheel (one draw). At speed the spokes are hidden and a blur disc shows instead (carFx.ts swaps in the material
// pair, which draws only the first group).
let wheelGeo: THREE.BufferGeometry | null = null;
function getWheelGeo() {
  if (wheelGeo) return wheelGeo;
  const r = WHEEL_R;
  const w = WHEEL_W;
  const tire = withSurf(placed(new THREE.CylinderGeometry(r, r, w, 18).rotateZ(Math.PI / 2)), TYRE);
  const rim = withSurf(placed(new THREE.CylinderGeometry(r * 0.78, r * 0.78, w + 0.01, 18).rotateZ(Math.PI / 2)), RIM);
  const dish = withSurf(placed(new THREE.CylinderGeometry(r * 0.6, r * 0.6, w + 0.02, 18).rotateZ(Math.PI / 2)), DISH);
  const spokes: THREE.BufferGeometry[] = [];
  for (let k = 0; k < 5; k++) {
    const s = new THREE.BoxGeometry(w + 0.03, r * 0.62, 0.045).translate(0, r * 0.31, 0).rotateX((k * Math.PI * 2) / 5);
    spokes.push(withSurf(placed(s), RIM));
  }
  // Same drawing order as before: tire, rim, dish, spokes
  wheelGeo = merge([merge([tire, rim, dish]), merge(spokes)], true);
  return wheelGeo;
}
const hiddenMat = new THREE.MeshBasicMaterial({ visible: false });
const wheelMatsBlurred = [partsMaterial, hiddenMat];
const blurColor = new THREE.Color(0x7068dc).multiplyScalar(0.8); // unlit, so darker than the rim to match how the lit rim looks

// Thin glowing parts (the sill stripes, the underglow plate seen edge-on): a long box whose cross-section can be
// around a pixel or less on screen (a car across the platform on Low/Medium, no MSAA). Then some columns of pixels get
// it twice and some not at all, and it breaks into dashes. So the lights shader (keepThinPartsVisible) draws it like
// the outlines: the box is widened across its length by a pixel on each side, and each pixel shows only the part of
// the real (unwidened) box it covers. The same light in every column, an unbroken line at any distance (W2G).
// Each vertex carries aThin = (x, y offset from the box's long axis, which runs along z; 0 = not a thin part) and
// aThinHalf = the cross-section's half size (x, y).
function withThin(g: THREE.BufferGeometry, cx = 0, cy = 0, hx = 0, hy = 0) {
  const pos = g.getAttribute("position");
  const thin = new Float32Array(pos.count * 2);
  const half = new Float32Array(pos.count * 2);
  if (hx > 0) {
    for (let i = 0; i < pos.count; i++) {
      thin[i * 2] = pos.getX(i) - cx;
      thin[i * 2 + 1] = pos.getY(i) - cy;
      half[i * 2] = hx;
      half[i * 2 + 1] = hy;
    }
  }
  g.setAttribute("aThin", new THREE.BufferAttribute(thin, 2));
  g.setAttribute("aThinHalf", new THREE.BufferAttribute(half, 2));
  return g;
}

// The lights material's shader addition (one function for all cars, so they share one program). In the vertex shader:
// how thick the box's cross-section looks across its length on screen (in render pixels, uViewport); the offset from
// the long axis is scaled so it is 2 pixels thicker, and each vertex passes its distance across the box in pixels. The
// fragment shader keeps the part of its pixel that lies inside the real thickness.
function keepThinPartsVisible(shader: THREE.WebGLProgramParametersWithUniforms) {
  shader.uniforms.uViewport = viewportUniform;
  shader.vertexShader = shader.vertexShader
    .replace(
      "#include <common>",
      `#include <common>
      attribute vec2 aThin;
      attribute vec2 aThinHalf;
      uniform vec2 uViewport;
      varying vec2 vThin;
      vec2 thinPx(vec3 p, vec2 c) { vec4 q = projectionMatrix * modelViewMatrix * vec4(p, 1.0); return (q.xy / q.w - c) * 0.5 * uViewport; }`,
    )
    .replace(
      "#include <begin_vertex>",
      `#include <begin_vertex>
      vThin = vec2(0.0, 1e4); // (pixels across the box, the box's real thickness in pixels); not a thin part: all in
      if (aThinHalf.x > 0.0) {
        vec3 axisP = transformed - vec3(aThin, 0.0); // the point on the long axis
        vec4 c4 = projectionMatrix * modelViewMatrix * vec4(axisP, 1.0);
        vec2 c = c4.xy / c4.w;
        vec2 along = thinPx(axisP + vec3(0.0, 0.0, 0.1), c);
        vec2 n = normalize(vec2(-along.y, along.x) + 1e-6); // across the box on screen
        float thick = 2.0 * (abs(dot(thinPx(axisP + vec3(aThinHalf.x, 0.0, 0.0), c), n)) + abs(dot(thinPx(axisP + vec3(0.0, aThinHalf.y, 0.0), c), n)));
        float grow = (thick + 2.0) / max(thick, 1e-3);
        transformed = axisP + vec3(aThin * grow, 0.0);
        vThin = vec2(dot(thinPx(transformed, c), n), thick);
      }`,
    );
  shader.fragmentShader = shader.fragmentShader
    .replace("#include <common>", "#include <common>\nvarying vec2 vThin;")
    .replace(
      "#include <color_fragment>",
      // the part of this pixel (1 px across) inside the box's real thickness
      "#include <color_fragment>\ndiffuseColor.rgb *= clamp(min(vThin.x + 0.5, vThin.y * 0.5) - max(vThin.x - 0.5, -vThin.y * 0.5), 0.0, 1.0);",
    )
    // already smooth: marked in the alpha so the final pass keeps FXAA off it (like the outlines, see postFx.ts)
    .replace("#include <opaque_fragment>", "#include <opaque_fragment>\nif (vThin.y < 1e3) gl_FragColor.a = 0.0;");
}

// The merged meshes of one car kind (shared by every car of that kind, never disposed)
interface KindGeos {
  paint: THREE.BufferGeometry; // with the outline data (aEdge)
  parts: THREE.BufferGeometry; // glass + trim
  head: THREE.BufferGeometry[]; // the light parts, split by color, merged per car (their colors are per car)
  stripes: THREE.BufferGeometry[];
  glow: THREE.BufferGeometry[];
  tail: THREE.BufferGeometry;
  tailY: number;
}
const geoCache = new Map<RetroKind, KindGeos>();

// Pull a side-view shape out sideways, centered, and turn it so the nose points to -Z
function extrudeSide(shape: THREE.Shape, width: number, bevel: number) {
  const depth = Math.max(0.01, width - 2 * bevel);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 10,
  });
  geo.translate(0, 0, -depth / 2);
  geo.rotateY(Math.PI / 2);
  return geo;
}

const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);

// The two-tone split is measured in each paint part's own height (as when every part was its own mesh): a part
// placed `y` up gets its vertices' height minus y. So the mirrors, wing and ducktail keep the lower color they had.
function paintY(g: THREE.BufferGeometry, y: number) {
  const pos = g.getAttribute("position");
  const a = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) a[i] = pos.getY(i) - y;
  g.setAttribute("aPaintY", new THREE.BufferAttribute(a, 1));
  return g;
}

function buildKind(kind: RetroKind): KindGeos {
  const s = SPECS[kind];

  // Lower body: nose bottom, up the nose, along the top, down the tail, then back along the bottom
  // with an arch over each wheel
  const body = new THREE.Shape();
  const xNose = s.top[0][0];
  const xTail = s.top[s.top.length - 1][0];
  body.moveTo(xNose, BODY_BOTTOM);
  for (const [x, y] of s.top) body.lineTo(x, y);
  body.lineTo(xTail, BODY_BOTTOM);
  const dy = BODY_BOTTOM - WHEEL_Y;
  const dx = Math.sqrt(ARCH_R * ARCH_R - dy * dy);
  const aStart = Math.atan2(dy, -dx);
  const aEnd = Math.atan2(dy, dx);
  for (const wx of [-WHEEL_Z, WHEEL_Z]) {
    body.lineTo(wx - dx, BODY_BOTTOM);
    body.absarc(wx, WHEEL_Y, ARCH_R, aStart, aEnd, true); // clockwise: over the top of the wheel
  }
  body.lineTo(xNose, BODY_BOTTOM);

  const cabin = new THREE.Shape(s.cabin.map(([x, y]) => new THREE.Vector2(x, y)));

  // Side windows: the cabin outline shrunk toward its middle, pulled out a hair wider than the paint
  const cx = s.cabin.reduce((a, p) => a + p[0], 0) / s.cabin.length;
  const cy = s.cabin.reduce((a, p) => a + p[1], 0) / s.cabin.length;
  const win = new THREE.Shape(s.cabin.map(([x, y]) => new THREE.Vector2(cx + (x - cx) * 0.84, cy + (y - cy) * 0.72)));
  const parts: THREE.BufferGeometry[] = [withSurf(placed(extrudeSide(win, CABIN_W + 0.02, 0.004)), GLASS)];
  // Windshield and rear window: thin panes lying on the sloped faces
  for (const [a, b] of [[s.cabin[0], s.cabin[1]], [s.cabin[2], s.cabin[3]]] as [Pt, Pt][]) {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy);
    const ang = Math.atan2(-dy, -dx);
    const pane = new THREE.BoxGeometry(CABIN_W * 0.88, 0.014, len * 0.86).toNonIndexed();
    pane.rotateX(ang);
    pane.translate(0, (a[1] + b[1]) / 2 + Math.cos(ang) * 0.008, -(a[0] + b[0]) / 2 + Math.sin(ang) * 0.008);
    parts.push(withSurf(placed(pane), GLASS));
  }

  // Paint: body and cabin carry the outlines (the old line meshes traced exactly these two)
  const paint: THREE.BufferGeometry[] = [
    paintY(withEdges(placed(extrudeSide(body, BODY_W, 0.03)), true, 0.04), 0),
    paintY(withEdges(placed(extrudeSide(cabin, CABIN_W, 0.012)), true, 0.016), 0),
  ];
  const paintPart = (g: THREE.BufferGeometry, x: number, y: number, z: number) => paint.push(paintY(withEdges(placed(g, x, y, z), false), y));
  const trimPart = (g: THREE.BufferGeometry, x: number, y: number, z: number) => parts.push(withSurf(placed(g, x, y, z), TRIM));

  // Glowing stripe along the paint split, between the wheels
  const stripes = [-1, 1].map((sx) => withThin(placed(box(0.02, 0.022, 0.62), sx * 0.455, 0.05, 0), sx * 0.455, 0.05, 0.01, 0.011));

  // Mirrors
  const mirrorZ = -(s.cabin[0][0] - 0.06);
  for (const sx of [-1, 1]) paintPart(box(0.08, 0.06, 0.1), sx * 0.47, 0.34, mirrorZ);

  // Lights, tail bar, exhausts
  const noseY = s.top[0][1] + 0.05;
  const tailY = s.top[s.top.length - 1][1] + 0.05;
  const head: THREE.BufferGeometry[] = [];
  const tail: THREE.BufferGeometry[] = [];
  if (kind === "fastback") {
    for (const sx of [-1, 1]) {
      head.push(placed(new THREE.CylinderGeometry(0.075, 0.075, 0.05, 12).rotateX(Math.PI / 2), sx * 0.3, noseY + 0.03, -1.0));
      tail.push(placed(box(0.2, 0.09, 0.04), sx * 0.3, tailY, 1.0));
    }
  } else {
    for (const sx of [-1, 1]) head.push(placed(box(0.28, 0.06, 0.05), sx * 0.28, noseY + 0.02, -0.99));
    tail.push(placed(box(0.82, 0.07, 0.04), 0, tailY, 1.01)); // light bar across the tail (at 0.99 it was hidden inside the bodywork)
  }
  const exhaust = new THREE.CylinderGeometry(0.035, 0.035, 0.1, 8).rotateX(Math.PI / 2);
  for (const sx of [-1, 1]) trimPart(exhaust, sx * 0.25, -0.1, 1.03);

  // Extras per car
  if (kind === "wedge") {
    // Big rear wing on two struts, with end plates
    paintPart(box(1.0, 0.03, 0.3), 0, 0.62, 0.9);
    for (const sx of [-1, 1]) {
      paintPart(box(0.03, 0.14, 0.32), sx * 0.5, 0.58, 0.9);
      trimPart(box(0.03, 0.26, 0.08), sx * 0.25, 0.48, 0.92);
    }
  } else if (kind === "fastback") {
    trimPart(box(0.28, 0.05, 0.36), 0, 0.31, -0.62); // hood scoop
    paintPart(box(0.88, 0.04, 0.2), 0, 0.37, 0.9); // ducktail
  } else {
    trimPart(box(0.7, 0.03, 0.1), 0, 0.3, 0.88); // small rear lip
  }
  trimPart(box(0.9, 0.03, 0.12), 0, -0.14, -1.0); // front splitter

  // Underglow in the car's color
  const glow = [withThin(placed(box(0.9, 0.02, 1.8), 0, -0.235, 0), 0, -0.235, 0.45, 0.01)];

  return { paint: merge(paint), parts: merge(parts), head: head.map((h) => withThin(h)), stripes, glow, tail: merge(tail), tailY };
}

// Two-tone paint: `upper` above the split line (just above the sill), `lower` below it, plus the outlines in `accent`
function paintMaterial(upper: THREE.Color, lower: THREE.Color, accent: THREE.Color) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35, metalness: 0.15 });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uUpper = { value: upper };
    shader.uniforms.uLower = { value: lower };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float aPaintY;\nvarying float vPaintY;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvPaintY = aPaintY;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying float vPaintY;\nuniform vec3 uUpper;\nuniform vec3 uLower;")
      .replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.rgb = mix(uLower, uUpper, smoothstep(0.02, 0.08, vPaintY));")
      // A little self-glow so the paint stays rich in the dark scenes
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * 0.3;");
    addOutline(shader, accent);
  };
  return m;
}

function mesh(parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material | THREE.Material[], x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}

// Returns a Group like makeCarMesh. userData.disposables: materials and geometry made for this car (dispose when replacing)
export function makeRetroCar(kind: RetroKind, color: number): THREE.Group {
  let geos = geoCache.get(kind);
  if (!geos) {
    geos = buildKind(kind);
    geoCache.set(kind, geos);
  }
  const g = new THREE.Group();
  const upper = new THREE.Color(color);
  const lower = upper.clone().lerp(new THREE.Color(0x6a2bd0), 0.5).multiplyScalar(0.8); // pulled toward violet, a bit darker
  const accent = upper.clone().lerp(new THREE.Color(1, 1, 1), 0.45).multiplyScalar(1.6); // glowing lines
  const paint = paintMaterial(upper, lower, accent);
  const tail = new THREE.MeshBasicMaterial({ color: TAIL_COLOR }); // its own, so this car's brake lights can flare on their own
  // Headlights, sill stripes and underglow: one unlit mesh, each part's color on its vertices (this car's colors)
  const glowColor = upper.clone().multiplyScalar(1.5);
  const lightsGeo = merge([
    ...geos.head.map((p) => withColor(p.clone(), HEAD_COLOR)),
    ...geos.stripes.map((p) => withColor(p.clone(), accent)),
    ...geos.glow.map((p) => withColor(p.clone(), glowColor)),
  ]);
  const lightsMat = new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: true });
  lightsMat.onBeforeCompile = keepThinPartsVisible;
  g.userData.disposables = [paint, tail, lightsMat, lightsGeo];

  mesh(g, geos.paint, paint);
  mesh(g, geos.parts, partsMaterial);
  mesh(g, lightsGeo, lightsMat);
  mesh(g, geos.tail, tail);
  // Where the tail lights are (model space), for effects such as the cyberpunk 7 boost beams
  g.userData.tailLights = [-1, 1].map((sx) => [sx * 0.3, geos.tailY, 1.02]);

  // Wheels
  const wg = getWheelGeo();
  const wheels: THREE.Mesh[] = [];
  for (const sx of [-1, 1]) for (const z of [-WHEEL_Z, WHEEL_Z]) wheels.push(mesh(g, wg, partsMaterial, sx * WHEEL_X, WHEEL_Y, z));

  g.traverse((o) => {
    if (o instanceof THREE.Mesh) o.castShadow = true;
  });
  const rig = rigCar(g, wheels, WHEEL_R, tail, { color: blurColor, sharp: partsMaterial, blurred: wheelMatsBlurred, width: WHEEL_W });
  for (const m of rig.blurMats) g.userData.disposables.push(m);
  return g;
}
