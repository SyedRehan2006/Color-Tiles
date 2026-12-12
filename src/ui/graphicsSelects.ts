// Graphics + Max frame rate selects (P4), shown in Settings -> Graphics (P5a, src/ui/settingsScreen.ts);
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
import { uiRow } from "./theme";
import { t } from "./strings";

// Styled by the theme layer (src/ui/theme.ts: .ui-row, .ui-select). Only the look moved here (P5a); the options and
// what they do are exactly as before (user decision 2026-12-12: no new labels or options).
export function createGraphicsSelects() {
  const box = document.createElement("div");
  box.className = "ui-col gfx-selects";
  const row = (label: string, options: [string, string][], value: string, onChange: (v: string) => void) => {
    const sel = document.createElement("select");
    sel.className = "ui-select";
    for (const [v, text] of options) {
      const o = document.createElement("option");
      o.value = v;
      o.textContent = text;
      sel.appendChild(o);
    }
    sel.value = value;
    sel.addEventListener("change", () => onChange(sel.value));
    box.appendChild(uiRow(label, sel));
    return sel;
  };
  const gfx = row(
    t("tabGraphics"),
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
