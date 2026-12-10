import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { LINE_GLSL, lineScaleUniform } from "./lineScale";

// Helpers for building a car as a few merged meshes instead of ~50 small ones (W2F). Each mesh is one draw call
// (plus one in the shadow pass), so a car is now about 8 draws instead of ~50.
// - Parts that used to have their own material but differ only in color / roughness / metalness / glow (glass, trim,
//   tyres, rims) share one lit material: those values ride along on every vertex (vertex attributes) instead.
// - The car outlines are drawn by the paint shader itself (anti-aliased, the same width on screen at every graphics
//   level) instead of a separate line mesh that broke into dashes without MSAA.
// Unity comparison: like combining a car's child meshes into one mesh per material at import, with the per-part
// colors baked into the vertex colors.

// One lit surface type, written onto a part's vertices (what used to be a MeshStandardMaterial per part)
export interface Surf {
  color: number;
  rough: number;
  metal: number;
  emissive: number;
}

// A part ready to merge: its own copy, moved into place, non-indexed, only position + normal (all parts must have
// the same attributes to merge)
export function placed(geo: THREE.BufferGeometry, x = 0, y = 0, z = 0): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  for (const name of Object.keys(g.attributes)) if (name !== "position" && name !== "normal") g.deleteAttribute(name);
  g.clearGroups();
  g.morphAttributes = {};
  if (x || y || z) g.translate(x, y, z);
  return g;
}

function fill(n: number, values: number[]) {
  const a = new Float32Array(n * values.length);
  for (let i = 0; i < n; i++) a.set(values, i * values.length);
  return a;
}

// Writes a surface onto every vertex of a part (vertex color, roughness/metalness, glow). Colors are stored the way
// the material's own color would be (linear), so the result looks the same as the old separate material.
const tmpColor = new THREE.Color();
export function withSurf(g: THREE.BufferGeometry, s: Surf) {
  const n = g.getAttribute("position").count;
  tmpColor.setHex(s.color);
  g.setAttribute("color", new THREE.BufferAttribute(fill(n, [tmpColor.r, tmpColor.g, tmpColor.b]), 3));
  g.setAttribute("aSurf", new THREE.BufferAttribute(fill(n, [s.rough, s.metal]), 2));
  tmpColor.setHex(s.emissive);
  g.setAttribute("aEmis", new THREE.BufferAttribute(fill(n, [tmpColor.r, tmpColor.g, tmpColor.b]), 3));
  return g;
}

// Writes a plain color onto every vertex of a part (for the unlit lights mesh)
export function withColor(g: THREE.BufferGeometry, c: THREE.Color) {
  const n = g.getAttribute("position").count;
  g.setAttribute("color", new THREE.BufferAttribute(fill(n, [c.r, c.g, c.b]), 3));
  return g;
}

export function merge(parts: THREE.BufferGeometry[], groups = false): THREE.BufferGeometry {
  const g = mergeGeometries(parts, groups);
  if (!g) throw new Error("car parts could not be merged");
  for (const p of parts) p.dispose();
  return g;
}

// ---- Outlines ----
// Marks the crease edges of a part for the outline shader: per triangle, per corner, a "distance to each edge"
// coordinate (like barycentric coordinates). Component i runs from 1 at corner i to 0 on the edge opposite it,
// but only for the edges that get a line; on the others it stays 1 everywhere, so that edge never shows.
// The edges are chosen exactly like THREE.EdgesGeometry (the old line meshes): where the faces meet at more than
// `angle` degrees, plus open edges. Hidden inner edges (between flat triangles) get no line.
// Also stored per edge: the normal of the face on the other side of the line (aNb0..2). The shader uses it to tell
// an outer silhouette (that face is turned away from the camera, so only this face can draw the line: it draws all
// of it) from a fold between two visible faces (each draws half).
// `outline` false: a part without lines. `bevel`: the widest rounded edge (m) on the part, see below.
export function withEdges(g: THREE.BufferGeometry, outline: boolean, bevel = 0, angle = 35) {
  const pos = g.getAttribute("position");
  const n = pos.count;
  const out = new Float32Array(n * 3).fill(1);
  const nb = [new Float32Array(n * 3), new Float32Array(n * 3), new Float32Array(n * 3)];
  if (outline) {
    const tris = Math.floor(n / 3);
    const crease = new Uint8Array(tris * 3); // [triangle * 3 + corner]: the edge opposite that corner gets a line
    const across: THREE.Vector3[] = []; // [triangle * 3 + corner]: normal of the face on the other side of that edge
    const thresholdDot = Math.cos((angle * Math.PI) / 180);
    const precision = 1e4;
    const hash = (i: number) =>
      `${Math.round(pos.getX(i) * precision)},${Math.round(pos.getY(i) * precision)},${Math.round(pos.getZ(i) * precision)}`;
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const c = new THREE.Vector3();
    const normals: THREE.Vector3[] = [];
    const edgeData = new Map<string, { slot: number; normal: THREE.Vector3 } | null>();
    const h = ["", "", ""];
    for (let t = 0; t < tris; t++) {
      for (let j = 0; j < 3; j++) h[j] = hash(t * 3 + j);
      if (h[0] === h[1] || h[1] === h[2] || h[2] === h[0]) continue; // degenerate: no lines (EdgesGeometry skips it too)
      a.fromBufferAttribute(pos, t * 3);
      b.fromBufferAttribute(pos, t * 3 + 1);
      c.fromBufferAttribute(pos, t * 3 + 2);
      const normal = new THREE.Triangle(a, b, c).getNormal(new THREE.Vector3());
      normals[t] = normal;
      for (let j = 0; j < 3; j++) {
        const jNext = (j + 1) % 3;
        const slot = t * 3 + ((j + 2) % 3); // the edge j -> jNext lies opposite the third corner
        const key = `${h[j]}_${h[jNext]}`;
        const reverse = `${h[jNext]}_${h[j]}`;
        const other = edgeData.get(reverse);
        if (other) {
          if (normal.dot(other.normal) <= thresholdDot) {
            crease[slot] = 1;
            crease[other.slot] = 1;
            across[slot] = other.normal;
            across[other.slot] = normal;
          }
          edgeData.set(reverse, null);
        } else if (!edgeData.has(key)) {
          edgeData.set(key, { slot, normal });
        }
      }
    }
    for (const e of edgeData.values()) {
      if (!e) continue;
      crease[e.slot] = 1; // open edge: nothing on the other side, so always drawn whole
      across[e.slot] = normals[Math.floor(e.slot / 3)].clone().negate();
    }

    // The crease lines as segments, for the bevel search below
    const segs: { c0: THREE.Vector3; c1: THREE.Vector3; own: THREE.Vector3; far: THREE.Vector3 }[] = [];
    const corner = (t: number, k: number) => new THREE.Vector3().fromBufferAttribute(pos, t * 3 + k);
    for (let t = 0; t < tris; t++) {
      if (!normals[t]) continue;
      for (let i = 0; i < 3; i++) {
        if (crease[t * 3 + i]) segs.push({ c0: corner(t, (i + 1) % 3), c1: corner(t, (i + 2) % 3), own: normals[t], far: across[t * 3 + i] });
      }
    }

    // Bevels: the rounded edges are narrow strips of faces, and the crease runs between two of them. Far away those
    // strips are thinner than a pixel and only some of their pixels get drawn, which broke the line into dots on
    // Low/Medium (no MSAA). So the big faces on either side of a bevel (the flat side, the top) draw the line too: for
    // their edge along the bevel, the zero of the "distance to edge" coordinate is moved out to where the crease runs
    // (`offset`, up to `bevel` m away). All faces then draw one line in the same place, wherever their pixels land.
    const p = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    const u = new THREE.Vector3();
    const w = new THREE.Vector3();
    const tmp = new THREE.Vector3();
    const cu = new THREE.Vector3();
    const cMid = new THREE.Vector3();
    for (let t = 0; t < tris; t++) {
      const nrm = normals[t];
      if (!nrm) continue; // degenerate: no lines
      for (let k = 0; k < 3; k++) p[k].fromBufferAttribute(pos, t * 3 + k);
      for (let i = 0; i < 3; i++) {
        const e0 = p[(i + 1) % 3];
        const e1 = p[(i + 2) % 3];
        const len = u.subVectors(e1, e0).length();
        u.divideScalar(Math.max(len, 1e-9));
        w.crossVectors(u, nrm).normalize(); // in the face's plane, at right angles to the edge
        if (tmp.subVectors(p[i], e0).dot(w) > 0) w.negate(); // pointing away from the corner (out of the triangle)
        const height = -tmp.subVectors(p[i], e0).dot(w); // corner to edge
        let offset = Infinity;
        let far: THREE.Vector3 | null = null;
        if (crease[t * 3 + i]) {
          offset = 0;
          far = across[t * 3 + i];
        } else if (bevel > 0) {
          let bestOwn = -2;
          for (const sg of segs) {
            const clen = cu.subVectors(sg.c1, sg.c0).length();
            cu.divideScalar(Math.max(clen, 1e-9));
            if (Math.abs(cu.dot(u)) < 0.97) continue; // not along this edge
            cMid.addVectors(sg.c0, sg.c1).multiplyScalar(0.5);
            const beyond = tmp.subVectors(cMid, e0).dot(w); // how far beyond the edge, in the face's plane
            // Also a crease that runs through this triangle's corner (a thin bevel triangle that only touches the
            // crease at one corner: its sibling has the crease as an edge). Its line goes through that corner.
            const throughCorner = Math.abs(beyond + height) < 1e-5 && tmp.subVectors(p[i], sg.c0).cross(cu).length() < 1e-5;
            if (!throughCorner && (beyond <= 1e-5 || beyond > bevel)) continue;
            if (Math.abs(beyond) > Math.abs(offset) + 1e-6) continue;
            // the crease must run alongside this edge (overlap along it), and lie close (also out of the plane)
            const s0 = tmp.subVectors(sg.c0, e0).dot(u);
            const s1 = tmp.subVectors(sg.c1, e0).dot(u);
            if (Math.min(Math.max(s0, s1), len) - Math.max(Math.min(s0, s1), 0) < 0.3 * Math.min(len, clen)) continue;
            if (Math.abs(tmp.subVectors(cMid, e0).dot(nrm)) > bevel) continue;
            // Each crease is listed twice (once from each face); keep the copy from the face turned most like this one
            // (the near side), whose `far` face is the one beyond the line
            const own = sg.own.dot(nrm);
            if (Math.abs(beyond) < Math.abs(offset) - 1e-6 || own > bestOwn) {
              offset = beyond;
              far = sg.far;
              bestOwn = own;
            }
          }
        }
        // The coordinate is the signed distance to the line, scaled to at most 1: at corner i height + offset, on the
        // edge `offset` (negative inside the triangle; the shader uses its size). No line: 1 everywhere.
        let cornerValue = 1;
        let edgeValue = 1;
        if (offset !== Infinity) {
          const m = Math.max(Math.abs(height + offset), Math.abs(offset), 1e-9);
          cornerValue = (height + offset) / m;
          edgeValue = offset / m;
        }
        for (let k = 0; k < 3; k++) {
          const v = (t * 3 + k) * 3;
          out[v + i] = k === i ? cornerValue : edgeValue;
          if (far) nb[i].set([far.x, far.y, far.z], v);
        }
      }
    }
  }
  g.setAttribute("aEdge", new THREE.BufferAttribute(out, 3));
  for (let i = 0; i < 3; i++) g.setAttribute(`aNb${i}`, new THREE.BufferAttribute(nb[i], 3));
  return g;
}

// Outline width in pixels at High's resolution: 1, like the old line meshes. Where two visible faces meet, each draws
// half of it; on an outer silhouette the one visible face draws all of it.
export const OUTLINE_PX = 1;

// 1 when the scene image has MSAA (High), set by main.ts on each level change. Shared by every paint material, so
// switching levels changes no shader. With MSAA the pixels just outside a silhouette are drawn too (partly covered), so
// the silhouette keeps the plain line there (see addOutline).
export const outlineMsaaUniform = { value: 0 };

// The car outline, for a lit material's shader: call from onBeforeCompile with the line color (a Color object the
// caller keeps). Mixes the line over the finished surface color (before fog, like the old line meshes).
export function addOutline(shader: THREE.WebGLProgramParametersWithUniforms, accent: THREE.Color) {
  shader.uniforms.uAccent = { value: accent };
  shader.uniforms.uOutlineW = { value: OUTLINE_PX };
  shader.uniforms.uLineScale = lineScaleUniform;
  shader.uniforms.uOutlineMsaa = outlineMsaaUniform;
  shader.vertexShader = shader.vertexShader
    .replace(
      "#include <common>",
      "#include <common>\nattribute vec3 aEdge;\nattribute vec3 aNb0;\nattribute vec3 aNb1;\nattribute vec3 aNb2;\nvarying vec3 vEdge;\nvarying vec3 vSil;",
    )
    .replace(
      "#include <project_vertex>",
      `#include <project_vertex>
      vEdge = aEdge;
      // 1 where the face beyond that edge is turned away from the camera (an outer silhouette) or seen so edge-on
      // that it covers next to no pixels (the far side of a bevel); 0 where it faces the camera
      vec3 toCam = normalize(-mvPosition.xyz);
      vSil = 1.0 - smoothstep(0.0, 0.5, vec3(
        dot(normalize(normalMatrix * aNb0 + 1e-6), toCam),
        dot(normalize(normalMatrix * aNb1 + 1e-6), toCam),
        dot(normalize(normalMatrix * aNb2 + 1e-6), toCam)));`,
    );
  shader.fragmentShader = shader.fragmentShader
    .replace(
      "#include <common>",
      "#include <common>\nuniform vec3 uAccent;\nuniform float uOutlineW;\nuniform float uOutlineMsaa;\nvarying vec3 vEdge;\nvarying vec3 vSil;\n" + LINE_GLSL,
    )
    .replace(
      "#include <opaque_fragment>",
      `#include <opaque_fragment>
      {
        // distance to each outlined edge in render pixels (the coordinate over its screen-space slope)
        vec3 ex = dFdx(vEdge);
        vec3 ey = dFdy(vEdge);
        vec3 ed = abs(vEdge) / max(sqrt(ex * ex + ey * ey), vec3(1e-6));
        vec2 lw = linePx(uOutlineW);
        // Fold: each face draws half the width; the two halves always add up to one line wherever it falls between
        // pixel centres (the two smoothstep ramps sum to 1).
        vec3 covFold = 1.0 - smoothstep(vec3(lw.x * 0.5 - 0.5), vec3(lw.x * 0.5 + 0.5), ed);
        // Silhouette (W2G): only this face's pixels exist, so the line is the band [0, width] inside the edge, each
        // pixel getting the part of the band it covers. The part a pixel beyond the edge would have covered (that pixel
        // isn't drawn: its centre is outside the face) goes to the first pixel inside (distance under 1). Then the
        // line's total light is the same at any sub-pixel position. (Before, it swung between 0.5x and 1.5x as the edge
        // slid across a pixel: bright and dim stretches along one slanted line, shimmer when the car moved slightly.)
        // With MSAA (High) the pixels beyond the edge are drawn too, partly covered: there the line is as it was.
        vec3 band = min(ed + 0.5, vec3(lw.x));
        vec3 covSil = mix(clamp(band - ed + 0.5, 0.0, 1.0), min(band, 1.0), 1.0 - step(1.0, ed));
        covSil = mix(covSil, 1.0 - smoothstep(vec3(lw.x - 0.5), vec3(lw.x + 0.5), ed), uOutlineMsaa);
        vec3 cov = mix(covFold, covSil, vSil);
        float covMax = max(max(cov.x, cov.y), cov.z);
        float line = covMax * lw.y;
        gl_FragColor.rgb = mix(gl_FragColor.rgb, uAccent, line);
        // Mark the outline in the alpha (1 = none): the final pass then keeps FXAA off this already smooth line
        gl_FragColor.a = min(gl_FragColor.a, 1.0 - covMax);
      }`,
    );
}

// The shared lit material for glass, trim and wheels: color, roughness, metalness and glow come from the vertices
export const partsMaterial = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 1, metalness: 0 });
partsMaterial.onBeforeCompile = (shader) => {
  shader.vertexShader = shader.vertexShader
    .replace("#include <common>", "#include <common>\nattribute vec2 aSurf;\nattribute vec3 aEmis;\nvarying vec2 vSurf;\nvarying vec3 vEmis;")
    .replace("#include <begin_vertex>", "#include <begin_vertex>\nvSurf = aSurf;\nvEmis = aEmis;");
  shader.fragmentShader = shader.fragmentShader
    .replace("#include <common>", "#include <common>\nvarying vec2 vSurf;\nvarying vec3 vEmis;")
    .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = vSurf.x;")
    .replace("#include <metalnessmap_fragment>", "#include <metalnessmap_fragment>\nmetalnessFactor = vSurf.y;")
    .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += vEmis;");
};
