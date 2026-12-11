import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import type { NeonParams } from "./neonParams";
import type { GradeParams, SpeedFxParams } from "./fxParams";

// Dynamic resolution without new buffers (W2I). Every post image (the scene image, the bloom's bright image and blur
// levels) is made once at the size of the level's top pixel ratio. When Auto lowers the resolution, each pass draws into
// the bottom-left part of its image (viewport + scissor) and reads only that part: `region(uv, m)` turns the 0..1
// coordinates a shader uses for "the whole picture" into coordinates of that part, and clamps them half a pixel inside
// its edge, which gives exactly what the texture's own edge clamping gave when the image was that small. The canvas
// keeps its size too: the final pass draws the picture into its top-left part and the page stretches the canvas so that
// part fills the window (see main.ts applyRenderSize). Before, each step resized the canvas and freed and remade 12
// images, a ~10-50 ms freeze on a phone (the canvas resize waits for the GPU to finish its queued work).
// Unity comparison: dynamic resolution with ScalableBufferManager (render targets keep their size, the viewport scales).
// m = (part width, part height, image width, image height) in pixels.
const REGION_GLSL = /* glsl */ `
  vec2 region(vec2 uv, vec4 m) { return clamp(uv * m.xy, vec2(0.5), m.xy - 0.5) / m.zw; }
`;

// Replace one piece of a three.js shader; stops loudly if three.js changed it (a silent miss would sample the wrong part)
function patch(src: string, from: string | RegExp, to: string): string {
  const out = src.replace(from, to);
  if (out === src) throw new Error(`postFx: shader patch not found: ${from}`);
  return out;
}

// The one full-screen pass after the bloom (P4: it replaces the four passes Clean, Output, Speed and Grade, which each
// read and wrote the whole screen). In order, per pixel:
//   1. Clean + Output: a bad pixel (NaN or infinity) becomes black, very large values are capped, and the HDR scene
//      color is turned into screen (sRGB) color. This is what OutputPass did. (The bloom's own input is cleaned in its
//      bright-pass, see cleanBloomInput below, so one bad pixel still can't smear into a black patch.)
//   2. FXAA (Low/Medium, instead of MSAA): smooths jagged edges by blending along them.
//   3. Speed effects (cyberpunk 6, only while fast): radial blur that leaves the middle sharp, neon speed lines,
//      extra color fringing and dark corners.
//   4. Color grade: split tint, contrast, saturation, vignette, color fringing and grain.
// Switches are uniforms (not #defines), so turning an effect on or off never recompiles the shader.
// Unity comparison: like folding several URP post-processing effects into one uber shader.
const FinalShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uTexel: { value: new THREE.Vector2(1 / 1280, 1 / 720) }, // one pixel in uv units
    uSrc: { value: new THREE.Vector4(1, 1, 1, 1) }, // the part of the scene image in use (REGION_GLSL)
    uOut: { value: new THREE.Vector4(1, 1, 0, 0) }, // drawn area -> picture uv: uv = vUv * xy + zw (the canvas edge column, see setSize)
    uFxaa: { value: 0 },
    uSpeedOn: { value: 0 },
    uGradeOn: { value: 0 },
    uTime: { value: 0 },
    // speed
    uLevel: { value: 0 },
    uBlur: { value: 0.5 },
    uClear: { value: 0.22 },
    uAspect: { value: 1 },
    uLines: { value: 1 },
    uLineAmt: { value: 0.8 },
    uLineCount: { value: 90 },
    uLineInner: { value: 0.42 },
    uColA: { value: new THREE.Color() },
    uColB: { value: new THREE.Color() },
    uFringe: { value: 0.01 },
    uSVig: { value: 0.2 },
    // grade
    uShadow: { value: new THREE.Color() },
    uHigh: { value: new THREE.Color() },
    uTint: { value: 0 },
    uContrast: { value: 1 },
    uSat: { value: 1 },
    uGVig: { value: 0 },
    uVigSize: { value: 0.35 },
    uCA: { value: 0 },
    uGrain: { value: 0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 uTexel;
    uniform vec4 uSrc, uOut;
    uniform float uFxaa, uSpeedOn, uGradeOn, uTime;
    uniform float uLevel, uBlur, uClear, uAspect, uLines, uLineAmt, uLineCount, uLineInner, uFringe, uSVig;
    uniform vec3 uColA; uniform vec3 uColB;
    uniform vec3 uShadow; uniform vec3 uHigh;
    uniform float uTint, uContrast, uSat, uGVig, uVigSize, uCA, uGrain;
    varying vec2 vUv;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    ${REGION_GLSL}
    vec4 tex(vec2 uv) { return texture2D(tDiffuse, region(uv, uSrc)); }

    // One scene pixel in screen colors (Clean + Output)
    vec3 toScreen(vec3 c) {
      if (any(isnan(c)) || any(isinf(c))) c = vec3(0.0);
      c = clamp(c, 0.0, 64.0);
      return sRGBTransferOETF(vec4(c, 1.0)).rgb;
    }
    vec3 src(vec2 uv) { return toScreen(tex(uv).rgb); }

    // FXAA (the small "FXAA 3 console" version): 5 brightness taps to find an edge and its direction, then a few taps
    // along it. Flat areas return after the first 5 taps.
    // The car outlines are already anti-aliased in the paint shader, which marks their pixels in the scene image's alpha
    // (1 = no outline, 0 = full outline, see addOutline in carParts.ts). Where any of the 5 first taps is an outline
    // pixel, FXAA is faded out, so it doesn't smear the line a second time (W2G: that made the line's brightness change
    // along its length and from frame to frame). Costs nothing: the alpha comes with taps that are read anyway.
    float lum(vec3 c) { return dot(min(c, vec3(1.0)), vec3(0.299, 0.587, 0.114)); }
    vec3 fxaa(vec2 uv) {
      vec4 tM = tex(uv);
      vec4 tNW = tex(uv + vec2(-1.0, -1.0) * uTexel);
      vec4 tNE = tex(uv + vec2(1.0, -1.0) * uTexel);
      vec4 tSW = tex(uv + vec2(-1.0, 1.0) * uTexel);
      vec4 tSE = tex(uv + vec2(1.0, 1.0) * uTexel);
      vec3 m = toScreen(tM.rgb);
      float minA = min(tM.a, min(min(tNW.a, tNE.a), min(tSW.a, tSE.a)));
      float keep = clamp(1.0 - (1.0 - minA) * 4.0, 0.0, 1.0); // 0 on or next to an outline (a quarter covered is enough)
      if (keep <= 0.0) return m;
      float lM = lum(m);
      float lNW = lum(toScreen(tNW.rgb));
      float lNE = lum(toScreen(tNE.rgb));
      float lSW = lum(toScreen(tSW.rgb));
      float lSE = lum(toScreen(tSE.rgb));
      float lMin = min(lM, min(min(lNW, lNE), min(lSW, lSE)));
      float lMax = max(lM, max(max(lNW, lNE), max(lSW, lSE)));
      if (lMax - lMin < max(0.0312, lMax * 0.125)) return m;
      vec2 dir = vec2(-((lNW + lNE) - (lSW + lSE)), (lNW + lSW) - (lNE + lSE));
      float reduce = max((lNW + lNE + lSW + lSE) * 0.03125, 1.0 / 128.0);
      float rcpMin = 1.0 / (min(abs(dir.x), abs(dir.y)) + reduce);
      dir = clamp(dir * rcpMin, -8.0, 8.0) * uTexel;
      vec3 a = 0.5 * (src(uv + dir * (1.0 / 3.0 - 0.5)) + src(uv + dir * (2.0 / 3.0 - 0.5)));
      vec3 b = a * 0.5 + 0.25 * (src(uv - dir * 0.5) + src(uv + dir * 0.5));
      float lB = lum(b);
      return mix(m, (lB < lMin || lB > lMax) ? a : b, keep);
    }
    vec3 base(vec2 uv) { return uFxaa > 0.5 ? fxaa(uv) : src(uv); }

    void main() {
      vec2 pUv = vUv * uOut.xy + uOut.zw; // where in the picture this pixel is (0..1)
      vec2 gc = pUv - 0.5;
      float gr = length(gc);
      // Grade color fringing offset (only used when it moves the channels by more than half a pixel)
      vec2 caOff = gc * gr * uCA * uGradeOn;
      bool caOn = length(caOff / uTexel) > 0.5;
      vec3 col;
      if (uSpeedOn > 0.5) {
        vec2 center = vec2(0.5, 0.46);
        vec2 d = pUv - center;
        vec2 p = d * vec2(uAspect, 1.0);
        float r = length(p);
        float edge = smoothstep(uClear, uClear + 0.5, r);
        // Radial blur: average along the line toward the middle (stronger toward the edges). Where the smear is
        // under a pixel (the sharp middle) all 8 taps would land on the same pixel: one (anti-aliased) tap instead.
        vec2 smear = d * uBlur * uLevel * 0.14 * edge;
        if (length(smear / uTexel) < 0.75) {
          col = base(pUv);
        } else {
          col = vec3(0.0);
          for (int i = 0; i < 8; i++) {
            float t = float(i) / 7.0;
            col += src(pUv - smear * t);
          }
          col /= 8.0;
        }
        // Color fringing: red and blue pulled apart toward the edges (plus the grade's fringing, if any)
        vec2 off = d * uFringe * uLevel * edge + caOff;
        if (length(off / uTexel) > 0.5) {
          col.r = mix(col.r, src(pUv - off).r, 0.6);
          col.b = mix(col.b, src(pUv + off).b, 0.6);
        }
        // Neon speed lines
        if (uLines > 0.5) {
          float lvl = smoothstep(0.12, 0.85, uLevel);
          float ang = atan(p.y, p.x + 1e-5);
          float u = (ang / 6.2831853 + 0.5) * uLineCount;
          float cell = floor(u);
          float f = fract(u) - 0.5;
          float h = hash(vec2(cell, 7.0));
          float h2 = hash(vec2(cell, 19.0));
          float on = step(1.0 - 0.15 - lvl * 0.5, h); // more lines the faster you go
          float width = mix(0.05, 0.16, h2);
          float line = 1.0 - smoothstep(width * 0.4, width, abs(f));
          float dash = fract(r * 1.6 - uTime * (1.2 + h * 2.2) + h2 * 5.0);
          float seg = smoothstep(0.0, 0.12, dash) * (1.0 - smoothstep(0.35, 0.6, dash));
          float radial = smoothstep(uLineInner, uLineInner + 0.35, r);
          float k = lvl * uLineAmt * line * on * seg * radial;
          vec3 lc = mix(uColA, uColB, step(0.5, fract(h * 3.7)));
          col += mix(lc, vec3(1.0), 0.35) * k * 1.4;
        }
        col *= 1.0 - uSVig * uLevel * smoothstep(0.3, 0.95, r);
        col = max(col, 0.0);
      } else {
        col = base(pUv);
        if (caOn) {
          col.r = src(pUv - caOff).r;
          col.b = src(pUv + caOff).b;
        }
      }
      if (uGradeOn > 0.5) {
        float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
        col *= mix(vec3(1.0), mix(uShadow, uHigh, clamp(l, 0.0, 1.0)) * 1.2, uTint);
        col = mix(vec3(l), col, uSat);
        col = (col - 0.5) * uContrast + 0.5;
        col *= 1.0 - uGVig * smoothstep(uVigSize, uVigSize + 0.5, gr);
        col += (hash(pUv * 1000.0 + fract(uTime)) - 0.5) * uGrain;
        col = max(col, 0.0);
      }
      gl_FragColor = vec4(col, 1.0);
    }
  `,
};

// The bloom's bright-pass reads the raw scene, and two fixes go into it:
// 1. Clean bad pixels (what the old Clean pass did for the bloom), so one NaN can't smear into a black patch.
// 2. Read every scene pixel (W2G). UnrealBloomPass draws its bright image at half of the size it is given, and Medium
//    / Low give it half / a quarter of the screen: one bright texel then stands for 4x4 (Medium) or 8x8 (Low) scene
//    pixels, but the original reads it with one bilinear tap, which only sees the middle 2x2. A 1-pixel car outline fell
//    on rows that counted fully, partly or not at all, so its glow went bright and dim along the line and shimmered when
//    the car moved by a fraction of a pixel. Now each bright texel averages an n x n grid of bilinear taps (each tap
//    averages 2x2 pixels) that covers its whole block: 1 tap on High (unchanged), 2x2 on Medium, 4x4 on Low.
//    The bright image is small (Medium 366x174 on a phone), so the extra taps cost next to nothing.
// (W2I: the sizes are those of the parts in use, uBrightSize and uSrc.xy, see REGION_GLSL.)
function fixBloomInput(bloom: UnrealBloomPass) {
  const m = bloom.materialHighPassFilter;
  m.uniforms.uBrightSize = { value: new THREE.Vector2(1, 1) }; // the bright image's size in texels (set in setSize)
  m.uniforms.uSrc = { value: new THREE.Vector4(1, 1, 1, 1) }; // the part of the scene image in use
  m.fragmentShader = patch(
    patch(m.fragmentShader, "varying vec2 vUv;", `varying vec2 vUv;\nuniform vec2 uBrightSize;\nuniform vec4 uSrc;\n${REGION_GLSL}`),
    "vec4 texel = texture2D( tDiffuse, vUv );",
    `vec4 texel = vec4(0.0);
      {
        vec2 srcSize = uSrc.xy;
        vec2 n = clamp(ceil(srcSize / uBrightSize * 0.5 - 0.05), 1.0, 4.0); // bilinear taps per axis
        for (int j = 0; j < 4; j++) {
          if (float(j) >= n.y) break;
          for (int i = 0; i < 4; i++) {
            if (float(i) >= n.x) break;
            vec2 o = (vec2(float(i), float(j)) + 0.5) / n - 0.5; // -0.5..0.5 across this bright texel
            vec4 t = texture2D(tDiffuse, region(vUv + o / uBrightSize, uSrc));
            if (any(isnan(t.rgb)) || any(isinf(t.rgb))) t.rgb = vec3(0.0);
            t.rgb = min(t.rgb, vec3(64.0));
            texel += t;
          }
        }
        texel /= n.x * n.y;
      }`,
  );
  m.needsUpdate = true;
}

// The bloom's other passes read only the part in use of their input images (W2I, REGION_GLSL): the blurs (input:
// the image one level up for the horizontal blur, the horizontal result for the vertical one, told apart by the blur
// direction), the mix of the blur levels, and the copy that adds the glow onto the scene image.
function fixBloomRegions(bloom: UnrealBloomPass) {
  for (const m of bloom.separableBlurMaterials) {
    m.uniforms.uMapH = { value: new THREE.Vector4(1, 1, 1, 1) };
    m.uniforms.uMapV = { value: new THREE.Vector4(1, 1, 1, 1) };
    let s = patch(m.fragmentShader, "uniform vec2 direction;", `uniform vec2 direction;\nuniform vec4 uMapH;\nuniform vec4 uMapV;\n${REGION_GLSL}`);
    s = patch(s, /texture2D\( colorTexture, ([^)]*) \)/g, "texture2D( colorTexture, region( $1, direction.x > 0.5 ? uMapH : uMapV ) )");
    m.fragmentShader = s;
    m.needsUpdate = true;
  }
  const c = bloom.compositeMaterial;
  let s = patch(c.fragmentShader, "uniform float bloomStrength;", `uniform float bloomStrength;\nuniform vec4 uMap[5];\n${REGION_GLSL}`);
  for (let i = 0; i < 5; i++) s = patch(s, `texture2D( blurTexture${i + 1}, vUv )`, `texture2D( blurTexture${i + 1}, region( vUv, uMap[${i}] ) )`);
  c.uniforms.uMap = { value: [0, 1, 2, 3, 4].map(() => new THREE.Vector4(1, 1, 1, 1)) };
  c.fragmentShader = s;
  c.needsUpdate = true;
  const b = bloom.blendMaterial;
  b.uniforms.uMap = { value: new THREE.Vector4(1, 1, 1, 1) };
  b.fragmentShader = patch(
    patch(b.fragmentShader, "uniform float opacity;", `uniform float opacity;\nuniform vec4 uMap;\n${REGION_GLSL}`),
    "texture2D( tDiffuse, vUv )",
    "texture2D( tDiffuse, region( vUv, uMap ) )",
  );
  b.needsUpdate = true;
}

// Fewer bloom mips (Low): UnrealBloomPass blurs the bright picture into 5 ever smaller images (mips) and adds them up,
// each times a factor mix(f, 1.2 - f, radius) with f = 1, 0.8, 0.6, 0.4, 0.2 (the five factors always add up to 3).
// Low only blurs the first `mips` of them (the smallest, widest ones are skipped) and scales those up so they add up
// to 3 as well: the same overall brightness and haze, a little less spread. The skipped ones get a weight of 0.
const MIP_FACTORS = [1.0, 0.8, 0.6, 0.4, 0.2];
function applyMips(bloom: UnrealBloomPass, mips: number) {
  bloom.nMips = mips; // its blur loop only runs this many
  let sum = 0;
  for (let i = 0; i < mips; i++) sum += MIP_FACTORS[i] + bloom.radius * (1.2 - 2 * MIP_FACTORS[i]);
  const k = sum > 1e-3 ? 3 / sum : 1;
  for (let i = 0; i < MIP_FACTORS.length; i++) bloom.bloomTintColors[i].setScalar(i < mips ? k : 0);
}

// Graphics-level parts of the post chain (set from src/render/quality.ts through main.ts)
export interface PostQuality {
  msaa: number; // samples on the scene image (0 = none; 4 = High)
  fxaa: boolean; // FXAA in the final pass (Low/Medium)
  bloomScale: number; // 0 = bloom off, 0.25 = quarter resolution, 0.5 = half, 1 = full
  bloomMips: number; // blur levels (5 = the full bloom; Low uses fewer)
}

// Post-processing: the scene is drawn into an off-screen HDR image (with MSAA on High), bloom makes the
// over-bright pixels glow, then one final pass does the screen conversion, anti-aliasing, speed effects and
// the color grade. The canvas itself has no anti-aliasing (it can't be changed after creation), so this chain is
// always used: it is where the anti-aliasing happens.
export function createPostFx(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) {
  let width = window.innerWidth;
  let height = window.innerHeight;
  let ratio = renderer.getPixelRatio(); // the render pixel ratio in use (Auto's dynamic resolution lowers it)
  let topRatio = ratio; // the ratio the images are made for: the level's top ratio (REGION_GLSL)
  // HalfFloat keeps colors above 1.0 (needed for bloom)
  const target = new THREE.WebGLRenderTarget(width * ratio, height * ratio, { type: THREE.HalfFloatType, samples: 4 });
  const composer = new EffectComposer(renderer, target);
  const bloom = new UnrealBloomPass(new THREE.Vector2(width, height), 0.9, 0.5, 0.9);
  fixBloomInput(bloom);
  fixBloomRegions(bloom);
  // The bloom is added onto the scene image: add the color only and keep the image's alpha, which marks the car
  // outline pixels for the final pass (FXAA leaves them alone)
  const bm = bloom.blendMaterial;
  bm.blending = THREE.CustomBlending;
  bm.blendEquation = THREE.AddEquation;
  bm.blendSrc = THREE.OneFactor;
  bm.blendDst = THREE.OneFactor;
  bm.blendSrcAlpha = THREE.ZeroFactor;
  bm.blendDstAlpha = THREE.OneFactor;
  // Half-resolution bloom (Medium): the composer hands every pass the full size; the bloom takes a fraction of it.
  // All five blur levels are sized even when Low uses three, so going back to five never finds one with an old size.
  let bloomScale = 1;
  const bloomSetSize = bloom.setSize.bind(bloom);
  bloom.setSize = (w: number, h: number) => {
    const n = bloom.nMips;
    bloom.nMips = 5;
    bloomSetSize(Math.max(2, Math.round(w * bloomScale)), Math.max(2, Math.round(h * bloomScale)));
    bloom.nMips = n;
  };
  const finalPass = new ShaderPass(FinalShader);
  finalPass.needsSwap = false; // always the last pass, drawn to the screen: the second buffer is never needed
  const u = finalPass.uniforms;
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(bloom);
  composer.addPass(finalPass);

  let bloomWanted = false;
  let speedOn = false;
  let mips = 5;
  // No color conversion: the grade works in screen colors
  const raw = (c: THREE.Color, hex: number) => c.setHex(hex, THREE.LinearSRGBColorSpace);

  // Make every image for the top ratio: only when the window size, the level's top ratio or the bloom size changes,
  // never on Auto's resolution steps. One resize of every pass (composer.setPixelRatio would resize them all once at
  // the old size and setSize again at the new one).
  const comp = composer as unknown as { _pixelRatio: number };
  function allocate() {
    comp._pixelRatio = topRatio;
    composer.setSize(width, height); // resizes the two scene images and every pass (bloom: see bloom.setSize)
  }

  // The part of each image the passes use at the current ratio: the sizes each image had before W2I made them fixed
  // (same rounding), drawn at the bottom-left, and the matching shader uniforms (REGION_GLSL).
  const part = (t: THREE.WebGLRenderTarget, w: number, h: number) => {
    t.viewport.set(0, 0, w, h);
    t.scissor.set(0, 0, w, h);
    t.scissorTest = w < Math.floor(t.width) || h < Math.floor(t.height); // also keeps clears inside the part
  };
  // WebGL makes an image of width * ratio pixels as floor(width * ratio)
  const map = (m: THREE.Vector4, t: THREE.WebGLRenderTarget, w: number, h: number) => m.set(w, h, Math.floor(t.width), Math.floor(t.height));
  const blurs = bloom.separableBlurMaterials;
  const compositeMaps = bloom.compositeMaterial.uniforms.uMap.value as THREE.Vector4[];
  let outW = 1; // the picture's size in pixels at the current ratio
  let outH = 1;
  function applyParts() {
    const sw = Math.max(1, Math.floor(width * ratio));
    const sh = Math.max(1, Math.floor(height * ratio));
    outW = sw;
    outH = sh;
    part(composer.renderTarget1, sw, sh);
    part(composer.renderTarget2, sw, sh);
    map(u.uSrc.value, composer.renderTarget1, sw, sh); // both scene images have the same size
    bloom.materialHighPassFilter.uniforms.uSrc.value.copy(u.uSrc.value);
    u.uTexel.value.set(1 / sw, 1 / sh);
    if (bloomScale > 0) {
      // as UnrealBloomPass.setSize, given round(size * bloomScale): the bright image at half that, each level half again
      let rx = Math.round(Math.max(2, Math.round(width * ratio * bloomScale)) / 2);
      let ry = Math.round(Math.max(2, Math.round(height * ratio * bloomScale)) / 2);
      part(bloom.renderTargetBright, rx, ry);
      bloom.materialHighPassFilter.uniforms.uBrightSize.value.set(rx, ry);
      let prev = bloom.renderTargetBright;
      let px = rx;
      let py = ry;
      for (let i = 0; i < 5; i++) {
        const th = bloom.renderTargetsHorizontal[i];
        const tv = bloom.renderTargetsVertical[i];
        part(th, rx, ry);
        part(tv, rx, ry);
        const bu = blurs[i].uniforms;
        bu.invSize.value.set(1 / rx, 1 / ry);
        map(bu.uMapH.value, prev, px, py);
        map(bu.uMapV.value, th, rx, ry);
        map(compositeMaps[i], tv, rx, ry);
        if (i === 0) map(bloom.blendMaterial.uniforms.uMap.value, th, rx, ry);
        prev = tv;
        px = rx;
        py = ry;
        rx = Math.round(rx / 2);
        ry = Math.round(ry / 2);
      }
    }
    applyOutput();
  }

  // The canvas is made for the top ratio too (main.ts). The final pass draws the picture into its top-left part, plus
  // one more column on the right and row below that repeat the edge pixels: the page shows exactly the picture's part,
  // stretched to the window, and the browser's smooth scaling reads up to half a pixel past its edge (before, that was
  // the canvas edge, which repeats itself the same way).
  function applyOutput() {
    const cw = renderer.domElement.width;
    const ch = renderer.domElement.height;
    const gx = outW < cw ? 1 : 0;
    const gy = outH < ch ? 1 : 0;
    const pr = renderer.getPixelRatio(); // setViewport takes css pixels
    renderer.setViewport(0, (ch - outH - gy) / pr, (outW + gx) / pr, (outH + gy) / pr);
    u.uOut.value.set((outW + gx) / outW, (outH + gy) / outH, 0, -gy / outH);
  }
  allocate();
  applyParts();

  return {
    // Always on (the anti-aliasing lives here). Kept so main.ts can still ask.
    get enabled() {
      return true;
    },
    // bloomOn / grade (null = off) / speed: which effects run
    configure(bloomOn: boolean, p: NeonParams, grade: GradeParams | null, speed = false) {
      speedOn = speed;
      bloomWanted = bloomOn;
      if (!speed) u.uSpeedOn.value = 0;
      bloom.enabled = bloomOn && bloomScale > 0;
      bloom.strength = p.bloomStrength;
      bloom.radius = p.bloomRadius;
      bloom.threshold = p.bloomThreshold;
      applyMips(bloom, mips); // the mip weights depend on the radius
      u.uGradeOn.value = grade !== null ? 1 : 0;
      if (grade) {
        raw(u.uShadow.value, grade.shadowColor);
        raw(u.uHigh.value, grade.highlightColor);
        u.uTint.value = grade.tint;
        u.uContrast.value = grade.contrast;
        u.uSat.value = grade.saturation;
        u.uGVig.value = grade.vignette;
        u.uVigSize.value = grade.vignetteSize;
        u.uCA.value = grade.chromatic;
        u.uGrain.value = grade.grain;
      }
    },
    // Graphics level: MSAA samples, FXAA, bloom resolution (0 = off)
    setQuality(q: PostQuality) {
      if (composer.renderTarget1.samples !== q.msaa) {
        // A render target can't change its sample count in place: free it, it is rebuilt on next use
        composer.renderTarget1.samples = q.msaa;
        composer.renderTarget2.samples = q.msaa;
        composer.renderTarget1.dispose();
        composer.renderTarget2.dispose();
      }
      u.uFxaa.value = q.fxaa ? 1 : 0;
      if (q.bloomScale !== bloomScale || q.bloomMips !== mips) {
        bloomScale = q.bloomScale;
        mips = q.bloomMips;
        if (bloomScale > 0) {
          allocate(); // the bloom's images get their new size (the scene images keep theirs)
          applyParts();
        }
        applyMips(bloom, mips);
      }
      bloom.enabled = bloomWanted && bloomScale > 0;
    },
    // Speed effects: call every frame in cyberpunk 6 (level 0..1 from SpeedFx; skipped near 0)
    setSpeed(level: number, sp: SpeedFxParams) {
      const on = speedOn && sp.enabled && level > 0.01;
      u.uSpeedOn.value = on ? 1 : 0;
      if (!on) return;
      u.uLevel.value = level;
      u.uBlur.value = sp.blur;
      u.uClear.value = sp.blurClear;
      u.uAspect.value = width / Math.max(height, 1);
      u.uLines.value = sp.lines ? 1 : 0;
      u.uLineAmt.value = sp.lineAmount;
      u.uLineCount.value = Math.max(8, Math.round(sp.lineCount));
      u.uLineInner.value = sp.lineInner;
      raw(u.uColA.value, sp.lineColorA);
      raw(u.uColB.value, sp.lineColorB);
      u.uFringe.value = sp.fringe;
      u.uSVig.value = sp.vignette;
    },
    // Size in CSS pixels, the render pixel ratio in use and the level's top ratio (the renderer's own ratio: the canvas
    // is made for it, see main.ts applyRenderSize). Only a new size or top ratio makes new images; a new render ratio
    // (Auto's dynamic resolution) only moves the parts in use.
    setSize(w: number, h: number, pixelRatio: number, top = pixelRatio) {
      const remake = w !== width || h !== height || top !== topRatio;
      width = w;
      height = h;
      ratio = pixelRatio;
      topRatio = top;
      if (remake) allocate();
      applyParts();
    },
    // The picture's size in pixels at the current render ratio (the canvas itself is made for the top ratio)
    get pictureWidth() {
      return outW;
    },
    get pictureHeight() {
      return outH;
    },
    render(time: number) {
      u.uTime.value = time;
      composer.render();
    },
  };
}
