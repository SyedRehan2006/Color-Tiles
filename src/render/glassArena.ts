import * as THREE from "three";
import type { TileGrid } from "../game/tileGrid";
import type { ThemeId } from "./theme";
import { scenery } from "./sceneryParams";
import { settings } from "../game/settings";
import { LINE_GLSL, lineScaleUniform } from "./lineScale";

// The Blur mode platform: one huge slab of tinted glass instead of colored tiles. Visuals only, like
// tilePlatform.ts: whether a car stands on it is still decided by the TileGrid rule (CarController).
// Two looks, switched in the settings panel ("Clear platform"):
//   clear: fully see-through, only the glowing outline along the edge shows (values from the settings panel)
//   glass: tinted glass with faint grid lines (they give a sense of speed), the sky reflected at shallow
//          angles, and the same neon rim (values from GLASS below, edited in the visual panel)
const THICKNESS = 1; // m, same as the tiles: top at y = 0

// The glass look, edited live from the visual panel in Blur mode (saved with the Blur visual settings)
export const GLASS = {
  tint: 0x0b1440, // glass color
  opacity: 0.5, // 0 = clear, 1 = solid
  skyTint: 0.8, // how much the sky shows in the glass at shallow angles
  lineColor: 0x3d7bff, // grid lines
  lineBrightness: 0.9,
  majorEvery: 5, // every Nth line is brighter
  majorBrightness: 1.8,
  lineWidth: 1.2, // pixels
  lineSpacing: 7, // m between the grid lines
  rimColor: 0xff2bd6, // neon edge
  rimBrightness: 2.2,
  rimWidth: 0.35, // m, the solid line at the very edge
  rimGlow: 5, // m, how far the glow reaches in from the edge
  sideColor: 0x050510,
};

const vertex = /* glsl */ `
#include <common>
#include <fog_pars_vertex>
varying vec3 vWorld;
varying float vTop;
varying vec3 vView;
void main() {
  vTop = step(0.3, normal.y); // the bowl's walls count as top surface too
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xyz;
  vView = cameraPosition - world.xyz;
  vec4 mvPosition = viewMatrix * world;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

const fragment = /* glsl */ `
#include <common>
#include <fog_pars_fragment>
uniform vec3 uTint, uSky, uLine, uRim, uSide;
uniform float uOpacity, uSkyTint, uLineB, uMajor, uMajorB, uLineW, uRimB, uRimW, uRimGlow;
uniform float uHalf, uSpacing, uTime;
uniform float uClear, uHaze, uGlowAmt, uPulse;
uniform float uRound, uLip, uGuide, uContour, uDepth;
${LINE_GLSL}
varying vec3 vWorld;
varying float vTop;
varying vec3 vView;

// 1 on a grid line, 0 between lines; lines fade out far away where they would shimmer
float gridLine(vec2 g) {
  vec2 fw = fwidth(g);
  vec2 f = abs(fract(g - 0.5) - 0.5) / max(fw, vec2(1e-5));
  vec2 lw = linePx(uLineW); // screen pixels on every graphics level (lineScale.ts)
  float line = (1.0 - smoothstep(0.0, lw.x, min(f.x, f.y))) * lw.y;
  return line * (1.0 - smoothstep(0.25, 0.6, max(fw.x, fw.y)));
}

void main() {
  // m in from the platform edge: square, or round for the bowl
  float edge = uRound > 0.5 ? uHalf - length(vWorld.xz) : uHalf - max(abs(vWorld.x), abs(vWorld.z));
  float pulse = 1.0 - uPulse * (0.5 - 0.5 * sin(uTime * 2.0));
  vec3 col;
  float alpha;
  float aa = max(fwidth(edge), 1e-4);
  float rim = 1.0 - smoothstep(uRimW - aa, uRimW + aa, edge);
  float glow = exp(-max(edge, 0.0) / max(uRimGlow, 0.01)) * uGlowAmt;
  if (uClear > 0.5) {
    // Clear: nothing but the outline (on the top) and its thin continuation down the slab's top edge
    float top = vTop > 0.5 ? 1.0 : 1.0 - smoothstep(0.0, 0.12, -vWorld.y);
    float shape = vTop > 0.5 ? rim + glow : top;
    // Bowl guide lines: where the wall meets the track, and height rings up the wall
    if (uRound > 0.5 && vTop > 0.5 && uGuide > 0.0) {
      float lipD = abs(length(vWorld.xz) - uLip);
      float lipAa = max(fwidth(lipD), 1e-4);
      float lip = 1.0 - smoothstep(0.15 - lipAa, 0.15 + lipAa, lipD);
      float c = vWorld.y / uContour;
      float cf = abs(fract(c - 0.5) - 0.5) / max(fwidth(c), 1e-5);
      // only on the wall itself, not on the flat floor or the flat track (they sit exactly on ring heights)
      vec2 rw = linePx(1.2);
      float ring = (1.0 - smoothstep(0.0, rw.x, cf)) * rw.y * step(uContour * 0.5, vWorld.y) * step(vWorld.y, uDepth - uContour * 0.5);
      shape = max(shape, (lip * 0.9 + ring * 0.5) * uGuide);
    }
    col = uTint * uHaze + uRim * uRimB * shape * pulse;
    alpha = clamp(max(shape, uHaze), 0.0, 1.0);
  } else if (vTop < 0.5) {
    // Slab sides: dark, with the rim color glowing along the top edge
    float top = 1.0 - smoothstep(0.0, 0.25, -vWorld.y);
    col = uSide + uRim * uRimB * top * pulse;
    alpha = max(0.7, top);
  } else {
    vec2 g = vWorld.xz / uSpacing;
    float minor = gridLine(g);
    float major = gridLine(g / uMajor);
    float fres = pow(1.0 - clamp(abs(normalize(vView).y), 0.0, 1.0), 2.0);
    col = uTint + uSky * uSkyTint * fres;
    col += uLine * max(minor * uLineB, major * uMajorB);
    alpha = uOpacity + max(minor * uLineB, major * uMajorB) * 0.5;
    // Neon rim: a hard line at the edge plus a soft glow inward
    col += uRim * uRimB * (rim + glow) * pulse;
    alpha = max(alpha, max(rim, glow * 0.8));
  }
  gl_FragColor = vec4(col, clamp(alpha, 0.0, 1.0));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`;

// The bowl's surface as one round mesh (center, rings out to the edge), heights from TileGrid.heightAt so
// it matches the floor rule exactly. withSide: also a 1 m skirt down the outside of the track.
function bowlGeometry(grid: TileGrid, withSide: boolean) {
  const R = grid.bowl!.radius;
  const RINGS = 120;
  const SEGS = 160;
  const pos: number[] = [0, 0, 0];
  for (let i = 1; i <= RINGS; i++) {
    const r = (R * i) / RINGS;
    for (let j = 0; j < SEGS; j++) {
      const a = (j / SEGS) * Math.PI * 2;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      pos.push(x, grid.heightAt(x, z), z);
    }
  }
  const idx: number[] = [];
  const at = (i: number, j: number) => 1 + (i - 1) * SEGS + (j % SEGS);
  for (let j = 0; j < SEGS; j++) idx.push(0, at(1, j + 1), at(1, j));
  for (let i = 1; i < RINGS; i++) {
    for (let j = 0; j < SEGS; j++) idx.push(at(i, j), at(i, j + 1), at(i + 1, j), at(i, j + 1), at(i + 1, j + 1), at(i + 1, j));
  }
  const geo = new THREE.BufferGeometry();
  if (withSide) {
    // Skirt: the outer ring again, and a copy 1 m lower, with outward normals
    const top = pos.length / 3;
    const depth = grid.bowl!.depth;
    for (const dy of [0, -THICKNESS]) {
      for (let j = 0; j < SEGS; j++) {
        const a = (j / SEGS) * Math.PI * 2;
        pos.push(Math.cos(a) * R, depth + dy, Math.sin(a) * R);
      }
    }
    for (let j = 0; j < SEGS; j++) {
      const a0 = top + j, a1 = top + ((j + 1) % SEGS), b0 = top + SEGS + j, b1 = top + SEGS + ((j + 1) % SEGS);
      idx.push(a0, a1, b0, a1, b1, b0); // facing outward
    }
  }
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  if (withSide) {
    // computeVertexNormals blends the track edge with the skirt: give the skirt clean outward normals
    const n = geo.getAttribute("normal") as THREE.BufferAttribute;
    const start = pos.length / 3 - 2 * SEGS;
    for (let k = 0; k < 2 * SEGS; k++) {
      const a = ((k % SEGS) / SEGS) * Math.PI * 2;
      n.setXYZ(start + k, Math.cos(a), 0, Math.sin(a));
    }
  }
  return geo;
}

export function createGlassArena(scene: THREE.Scene, grid: TileGrid) {
  const f = (v = 0) => ({ value: v });
  const c = () => ({ value: new THREE.Color() });
  const material = new THREE.ShaderMaterial({
    vertexShader: vertex,
    fragmentShader: fragment,
    fog: true,
    transparent: true, // see-through: drawn after the cars and their reflections
    depthWrite: false,
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uTint: c(), uSky: c(), uLine: c(), uRim: c(), uSide: c(),
        uOpacity: f(), uSkyTint: f(), uLineB: f(), uMajor: f(5), uMajorB: f(), uLineW: f(1), uRimB: f(), uRimW: f(), uRimGlow: f(),
        uHalf: f(), uSpacing: f(7), uTime: f(),
        uClear: f(1), uHaze: f(), uGlowAmt: f(0.5), uPulse: f(0.15),
        uRound: f(), uLip: f(), uGuide: f(), uContour: f(2), uDepth: f(),
      },
    ]),
  });
  material.uniforms.uLineScale = lineScaleUniform; // shared, not copied
  // The glass can't show shadows (it is unlit), so an invisible floor on top of it catches the cars' shadows
  const catcherMaterial = new THREE.ShadowMaterial({ opacity: 0.4 });
  let slab: THREE.Mesh | null = null;
  let catcher: THREE.Mesh | null = null;
  let clock = 0;

  function build() {
    if (slab) {
      scene.remove(slab);
      slab.geometry.dispose();
    }
    if (catcher) {
      scene.remove(catcher);
      catcher.geometry.dispose();
    }
    const side = grid.size * grid.tileSize;
    if (grid.bowl) {
      slab = new THREE.Mesh(bowlGeometry(grid, true), material);
      catcher = new THREE.Mesh(bowlGeometry(grid, false), catcherMaterial);
      catcher.position.y = 0.02; // below the tire marks (MARK_Y = 0.03 in tireFx.ts), or it hides them on the flat bottom
    } else {
      slab = new THREE.Mesh(new THREE.BoxGeometry(side, THICKNESS, side), material);
      slab.position.y = -THICKNESS / 2;
      catcher = new THREE.Mesh(new THREE.PlaneGeometry(side, side).rotateX(-Math.PI / 2), catcherMaterial);
      catcher.position.y = 0.02;
    }
    slab.renderOrder = 2;
    catcher.receiveShadow = true;
    catcher.renderOrder = 3; // after the see-through glass
    scene.add(slab, catcher);
    updateNeon();
  }

  // Copy the current look into the shader: the clear outline (settings panel) or GLASS (visual panel).
  // Cheap, so update() calls it every frame and the panels apply live.
  function updateNeon() {
    const u = material.uniforms;
    u.uHalf.value = grid.extent;
    u.uRound.value = grid.bowl ? 1 : 0;
    u.uLip.value = grid.bowl ? grid.bowl.radius - grid.bowl.track : 0;
    u.uGuide.value = grid.bowl ? settings.blurBowlGuides : 0;
    u.uContour.value = grid.bowl ? Math.max(0.5, grid.bowl.depth / 5) : 2; // 4 rings up the wall
    u.uDepth.value = grid.bowl ? grid.bowl.depth : 0;
    if (settings.blurClearPlatform) {
      u.uClear.value = 1;
      u.uRim.value.setHex(settings.blurOutlineColor);
      u.uRimB.value = settings.blurOutlineBrightness;
      u.uRimW.value = settings.blurOutlineWidth;
      u.uRimGlow.value = settings.blurOutlineGlow;
      u.uGlowAmt.value = settings.blurOutlineGlowStrength;
      u.uPulse.value = settings.blurOutlinePulse;
      u.uHaze.value = settings.blurSurfaceHaze;
      u.uTint.value.setHex(GLASS.tint);
      return;
    }
    u.uClear.value = 0;
    u.uGlowAmt.value = 0.5;
    u.uPulse.value = 0.15;
    u.uTint.value.setHex(GLASS.tint);
    u.uSky.value.setHex(scenery.skyHorizon);
    u.uLine.value.setHex(GLASS.lineColor);
    u.uRim.value.setHex(GLASS.rimColor);
    u.uSide.value.setHex(GLASS.sideColor);
    u.uOpacity.value = GLASS.opacity;
    u.uSkyTint.value = GLASS.skyTint;
    u.uLineB.value = GLASS.lineBrightness;
    u.uMajor.value = GLASS.majorEvery;
    u.uMajorB.value = GLASS.majorBrightness;
    u.uLineW.value = GLASS.lineWidth;
    u.uRimB.value = GLASS.rimBrightness;
    u.uRimW.value = GLASS.rimWidth;
    u.uRimGlow.value = GLASS.rimGlow;
    u.uSpacing.value = GLASS.lineSpacing;
  }

  build();

  // Same functions as createTilePlatform, so main.ts can use either. The tile-only ones do nothing here.
  return {
    update(dt: number) {
      clock += dt;
      material.uniforms.uTime.value = clock;
      updateNeon(); // the settings panel's outline fields and the switch apply live
    },
    rebuild: build,
    updateNeon,
    setTheme(_theme: ThemeId) {},
    refreshColors() {},
    vanish(_tiles: number[]) {},
    restore(_tiles: number[]) {},
    setWarning(_on: boolean, _targetColor: number) {},
  };
}
