// Thin lines drawn in shaders (mountain edges, the floor grid, car outlines, the Blur glass grid) are sized in pixels.
// A shader only knows *render* pixels (fwidth), and a render pixel is bigger on screen when the render resolution is
// lower (Low on a phone draws at pixel ratio 1.5 on a 2.34 screen). So every such width is multiplied by this scale:
// the render pixel ratio now / the ratio High draws at on this screen (min(devicePixelRatio, 2)). The lines then keep
// the width they have on High at full resolution, on every level and through Auto's dynamic resolution.
// A line that would end up under 1 render pixel stays 1 pixel wide and fades instead (LINE_GLSL), so it never
// breaks up into flickering dashes.
// Unity comparison: like feeding a global shader property (Shader.SetGlobalFloat) that every line shader reads.
import { LEVELS } from "./quality";

// One uniform object shared by every line material (put this same object in each material's uniforms)
export const lineScaleUniform = { value: 1 };

// The render size in pixels (x, y), for vertex shaders that keep thin parts at least a pixel thick (the cars' sill
// stripes and underglow, retroCars.ts). Shared like lineScaleUniform.
export const viewportUniform = { value: { x: 1, y: 1 } };

// main.ts calls this whenever the render pixel ratio changes (level, dynamic resolution, resize)
export function setLineScale(renderRatio: number, dpr: number, renderWidth = 1, renderHeight = 1) {
  const high = Math.min(dpr, LEVELS.high.maxRatio);
  lineScaleUniform.value = renderRatio / Math.max(0.1, high);
  viewportUniform.value.x = Math.max(1, renderWidth);
  viewportUniform.value.y = Math.max(1, renderHeight);
}

// GLSL: declares uLineScale and linePx(px): x = the width to draw in this frame's render pixels (never under 1),
// y = how much to fade the line (1 = full, below 1 for a line that would be thinner than a pixel)
export const LINE_GLSL = /* glsl */ `
uniform float uLineScale;
vec2 linePx(float px) {
  float w = px * uLineScale;
  return w < 1.0 ? vec2(1.0, max(w, 0.0)) : vec2(w, 1.0);
}
`;
