// Temporary Graphics + Max frame rate selects for the pause menu (P4). P5 moves them into the real Settings screen;
// all the logic stays in src/render/quality.ts, this is only the two <select> boxes.
import {
  LEVEL_NAMES,
  getActiveLevel,
  getFrameCap,
  getQualityChoice,
  onQualityChange,
  setFrameCap,
  setQualityChoice,
  type FrameCap,
  type QualityChoice,
} from "../render/quality";

const STYLE = `
.gfx-selects { display: flex; flex-direction: column; gap: 8px; margin-top: 4px; font-size: 16px; font-weight: 700; letter-spacing: 1px; }
.gfx-selects label { display: flex; align-items: center; justify-content: space-between; gap: 14px; min-width: 240px; }
.gfx-selects select { width: 140px; padding: 4px 6px; border-radius: 6px; border: 0; font: 600 14px system-ui, sans-serif;
  background: rgba(255,255,255,0.15); color: #fff; cursor: pointer; }
.gfx-selects option { color: #111; }
`;

export function createGraphicsSelects() {
  if (!document.getElementById("gfx-style")) {
    const style = document.createElement("style");
    style.id = "gfx-style";
    style.textContent = STYLE;
    document.head.appendChild(style);
  }
  const box = document.createElement("div");
  box.className = "gfx-selects";
  const row = (label: string, options: [string, string][], value: string, onChange: (v: string) => void) => {
    const l = document.createElement("label");
    l.textContent = label;
    const sel = document.createElement("select");
    for (const [v, text] of options) {
      const o = document.createElement("option");
      o.value = v;
      o.textContent = text;
      sel.appendChild(o);
    }
    sel.value = value;
    sel.addEventListener("change", () => onChange(sel.value));
    l.appendChild(sel);
    box.appendChild(l);
    return sel;
  };
  const gfx = row(
    "GRAPHICS",
    [["auto", "Auto"], ["low", "Low"], ["medium", "Medium"], ["high", "High"]],
    getQualityChoice(),
    (v) => setQualityChoice(v as QualityChoice),
  );
  // "Auto (Medium)": the Auto option shows what it picked, kept up to date as Auto steps
  const autoOption = gfx.options[0];
  const refresh = () => {
    autoOption.textContent = getQualityChoice() === "auto" ? `Auto (${LEVEL_NAMES[getActiveLevel()]})` : "Auto";
  };
  refresh();
  onQualityChange(refresh);
  gfx.addEventListener("change", refresh);
  const fps = row(
    "MAX FPS",
    [["0", "Unlimited"], ["60", "60"], ["30", "30"]],
    String(getFrameCap()),
    (v) => setFrameCap(Number(v) as FrameCap),
  );
  // The default depends on the device type, which the platform SDK may only report after startup
  box.addEventListener("pointerenter", () => {
    fps.value = String(getFrameCap());
    refresh();
  });
  return box;
}
