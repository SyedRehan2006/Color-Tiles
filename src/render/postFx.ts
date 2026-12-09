import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import type { NeonParams } from "./neonParams";
import type { GradeParams, SpeedFxParams } from "./fxParams";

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
    uFxaa: { value: 0 },
    uLift: { value: 0 }, // bloom off (Low): brightness the bloom would have added, see bloomLift()
    uLiftTh: { value: 0 },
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
    uniform float uFxaa, uSpeedOn, uGradeOn, uTime, uLift, uLiftTh;
    uniform float uLevel, uBlur, uClear, uAspect, uLines, uLineAmt, uLineCount, uLineInner, uFringe, uSVig;
    uniform vec3 uColA; uniform vec3 uColB;
    uniform vec3 uShadow; uniform vec3 uHigh;
    uniform float uTint, uContrast, uSat, uGVig, uVigSize, uCA, uGrain;
    varying vec2 vUv;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

    // One scene pixel in screen colors (Clean + Output)
    vec3 src(vec2 uv) {
      vec3 c = texture2D(tDiffuse, uv).rgb;
      if (any(isnan(c)) || any(isinf(c))) c = vec3(0.0);
      c = clamp(c, 0.0, 64.0);
      // Low (no bloom): add back the brightness the bloom adds to a flat area, without the blur (no extra taps)
      if (uLift > 0.0) c *= 1.0 + uLift * smoothstep(uLiftTh, uLiftTh + 0.01, dot(c, vec3(0.2126, 0.7152, 0.0722)));
      return sRGBTransferOETF(vec4(c, 1.0)).rgb;
    }

    // FXAA (the small "FXAA 3 console" version): 5 brightness taps to find an edge and its direction, then a few taps
    // along it. Flat areas return after the first 5 taps.
    float lum(vec3 c) { return dot(min(c, vec3(1.0)), vec3(0.299, 0.587, 0.114)); }
    vec3 fxaa(vec2 uv) {
      vec3 m = src(uv);
      float lM = lum(m);
      float lNW = lum(src(uv + vec2(-1.0, -1.0) * uTexel));
      float lNE = lum(src(uv + vec2(1.0, -1.0) * uTexel));
      float lSW = lum(src(uv + vec2(-1.0, 1.0) * uTexel));
      float lSE = lum(src(uv + vec2(1.0, 1.0) * uTexel));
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
      return (lB < lMin || lB > lMax) ? a : b;
    }
    vec3 base(vec2 uv) { return uFxaa > 0.5 ? fxaa(uv) : src(uv); }

    void main() {
      vec2 gc = vUv - 0.5;
      float gr = length(gc);
      // Grade color fringing offset (only used when it moves the channels by more than half a pixel)
      vec2 caOff = gc * gr * uCA * uGradeOn;
      bool caOn = length(caOff / uTexel) > 0.5;
      vec3 col;
      if (uSpeedOn > 0.5) {
        vec2 center = vec2(0.5, 0.46);
        vec2 d = vUv - center;
        vec2 p = d * vec2(uAspect, 1.0);
        float r = length(p);
        float edge = smoothstep(uClear, uClear + 0.5, r);
        // Radial blur: average along the line toward the middle (stronger toward the edges). Where the smear is
        // under a pixel (the sharp middle) all 8 taps would land on the same pixel: one (anti-aliased) tap instead.
        vec2 smear = d * uBlur * uLevel * 0.14 * edge;
        if (length(smear / uTexel) < 0.75) {
          col = base(vUv);
        } else {
          col = vec3(0.0);
          for (int i = 0; i < 8; i++) {
            float t = float(i) / 7.0;
            col += src(vUv - smear * t);
          }
          col /= 8.0;
        }
        // Color fringing: red and blue pulled apart toward the edges (plus the grade's fringing, if any)
        vec2 off = d * uFringe * uLevel * edge + caOff;
        if (length(off / uTexel) > 0.5) {
          col.r = mix(col.r, src(vUv - off).r, 0.6);
          col.b = mix(col.b, src(vUv + off).b, 0.6);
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
        col = base(vUv);
        if (caOn) {
          col.r = src(vUv - caOff).r;
          col.b = src(vUv + caOff).b;
        }
      }
      if (uGradeOn > 0.5) {
        float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
        col *= mix(vec3(1.0), mix(uShadow, uHigh, clamp(l, 0.0, 1.0)) * 1.2, uTint);
        col = mix(vec3(l), col, uSat);
        col = (col - 0.5) * uContrast + 0.5;
        col *= 1.0 - uGVig * smoothstep(uVigSize, uVigSize + 0.5, gr);
        col += (hash(vUv * 1000.0 + fract(uTime)) - 0.5) * uGrain;
        col = max(col, 0.0);
      }
      gl_FragColor = vec4(col, 1.0);
    }
  `,
};

// The bloom's bright-pass reads the raw scene: clean bad pixels there too (what the old Clean pass did for the bloom)
function cleanBloomInput(bloom: UnrealBloomPass) {
  const m = bloom.materialHighPassFilter;
  m.fragmentShader = m.fragmentShader.replace(
    "vec4 texel = texture2D( tDiffuse, vUv );",
    "vec4 texel = texture2D( tDiffuse, vUv );\n" +
      "if (any(isnan(texel.rgb)) || any(isinf(texel.rgb))) texel.rgb = vec3(0.0);\n" +
      "texel.rgb = min(texel.rgb, vec3(64.0));",
  );
  m.needsUpdate = true;
}

// With the bloom off (Low), how much brighter a pixel above the threshold would have been: the bloom adds
// strength x (sum of its five mip weights) x the blurred picture, and on a flat area the blurred picture is the
// picture itself. The release look (cyberpunk 6: strength 0.15, threshold 0) is a soft lift of everything, so
// without this Low would look clearly darker than Medium/High. Capped for the dev themes with strong bloom.
// UnrealBloomPass: 3 x (1 + 0.8 + 0.6 + 0.4 + 0.2), its fixed 3x times the five mip factors (the radius re-shapes the
// factors but keeps their sum). So the release bloom (strength 0.15) adds 1.35 x the picture: more than doubles it.
const BLOOM_WEIGHTS = 9;
function bloomLift(p: NeonParams) {
  return Math.min(1.5, p.bloomStrength * BLOOM_WEIGHTS);
}

// Graphics-level parts of the post chain (set from src/render/quality.ts through main.ts)
export interface PostQuality {
  msaa: number; // samples on the scene image (0 = none; 4 = High)
  fxaa: boolean; // FXAA in the final pass (Low/Medium)
  bloomScale: number; // 0 = bloom off, 0.5 = half resolution, 1 = full
}

// Post-processing: the scene is drawn into an off-screen HDR image (with MSAA on High), bloom makes the
// over-bright pixels glow, then one final pass does the screen conversion, anti-aliasing, speed effects and
// the color grade. The canvas itself has no anti-aliasing (it can't be changed after creation), so this chain is
// always used: it is where the anti-aliasing happens.
export function createPostFx(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) {
  let width = window.innerWidth;
  let height = window.innerHeight;
  let ratio = renderer.getPixelRatio();
  // HalfFloat keeps colors above 1.0 (needed for bloom)
  const target = new THREE.WebGLRenderTarget(width * ratio, height * ratio, { type: THREE.HalfFloatType, samples: 4 });
  const composer = new EffectComposer(renderer, target);
  composer.setSize(width, height);
  const bloom = new UnrealBloomPass(new THREE.Vector2(width, height), 0.9, 0.5, 0.9);
  cleanBloomInput(bloom);
  // Half-resolution bloom (Medium): the composer hands every pass the full size; the bloom takes a fraction of it
  let bloomScale = 1;
  const bloomSetSize = bloom.setSize.bind(bloom);
  bloom.setSize = (w: number, h: number) => bloomSetSize(Math.max(2, Math.round(w * bloomScale)), Math.max(2, Math.round(h * bloomScale)));
  const finalPass = new ShaderPass(FinalShader);
  finalPass.needsSwap = false; // always the last pass, drawn to the screen: the second buffer is never needed
  const u = finalPass.uniforms;
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(bloom);
  composer.addPass(finalPass);

  let bloomWanted = false;
  let speedOn = false;
  let lift = 0;
  let liftTh = 0;
  const applyLift = () => {
    u.uLift.value = bloomWanted && bloomScale === 0 ? lift : 0;
    u.uLiftTh.value = liftTh;
  };
  // No color conversion: the grade works in screen colors
  const raw = (c: THREE.Color, hex: number) => c.setHex(hex, THREE.LinearSRGBColorSpace);

  function resize() {
    composer.setPixelRatio(ratio); // also resizes every pass
    composer.setSize(width, height);
    u.uTexel.value.set(1 / Math.max(1, Math.floor(width * ratio)), 1 / Math.max(1, Math.floor(height * ratio)));
  }
  resize();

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
      lift = bloomLift(p);
      liftTh = p.bloomThreshold;
      applyLift();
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
      if (q.bloomScale !== bloomScale) {
        bloomScale = q.bloomScale;
        if (bloomScale > 0) resize();
      }
      bloom.enabled = bloomWanted && bloomScale > 0;
      applyLift();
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
    // Size in CSS pixels plus the render pixel ratio (the renderer's own ratio, see main.ts applyRenderSize)
    setSize(w: number, h: number, pixelRatio = renderer.getPixelRatio()) {
      width = w;
      height = h;
      ratio = pixelRatio;
      resize();
    },
    render(time: number) {
      u.uTime.value = time;
      composer.render();
    },
  };
}
