import { audio } from "./audio";
import { uiRow, uiSlider } from "../ui/theme";
import { t } from "../ui/strings";

// The on-screen sound controls: a speaker button (also the M key) and the volume sliders
// (Settings -> Audio). Plain HTML like the rest of the UI.

// Colours and font come from the theme layer (src/ui/theme.ts); the position is unchanged (P5b redoes the HUD).
const STYLE = `
.snd-btn { position: fixed; right: 16px; width: 40px; height: 40px; border-radius: 50%; border: 0; cursor: pointer; z-index: 5;
  background: var(--ui-chip-bg, rgba(20, 24, 40, 0.55)); color: var(--ui-chip-fg, #fff); font-size: 18px; line-height: 40px; padding: 0; }
.snd-btn:hover { filter: brightness(1.4); }
`;

function addStyle() {
  if (document.getElementById("snd-style")) return;
  const style = document.createElement("style");
  style.id = "snd-style";
  style.textContent = STYLE;
  document.head.appendChild(style);
}

/** The speaker button, `top` pixels from the top right corner. M toggles it too. */
export function mountMuteButton(top: number) {
  addStyle();
  const b = document.createElement("button");
  b.className = "snd-btn";
  b.style.top = `${top}px`;
  b.title = "Sound on/off (M)";
  const refresh = () => (b.textContent = audio.muted ? "🔇" : "🔊");
  refresh();
  b.addEventListener("click", () => {
    audio.toggleMuted();
    refresh();
    b.blur(); // so Space and Enter keep going to the game
  });
  window.addEventListener("keydown", (e) => {
    if (e.code !== "KeyM" || e.repeat) return;
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || e.target instanceof HTMLTextAreaElement) return;
    audio.toggleMuted();
    refresh();
  });
  document.body.appendChild(b);
}

/** Master, music and effects volume rows for Settings -> Audio (theme rows, src/ui/theme.ts) */
export function createVolumeSliders() {
  addStyle();
  const box = document.createElement("div");
  box.className = "ui-col snd-sliders";
  const row = (label: string, value: number, onInput: (v: number) => void) => box.appendChild(uiRow(label, uiSlider(value, onInput)));
  row(t("volMaster"), audio.masterVolume, (v) => audio.setMasterVolume(v));
  row(t("volMusic"), audio.musicVolume, (v) => audio.setMusicVolume(v));
  row(t("volEffects"), audio.sfxVolume, (v) => audio.setSfxVolume(v));
  return box;
}

/** Every button press makes a click sound (menus, Play Again, settings panels), with no per-button code */
export function installButtonClicks(sfxClick: () => void) {
  document.addEventListener(
    "click",
    (e) => {
      if (e.target instanceof Element && e.target.closest("button")) sfxClick();
    },
    true,
  );
}
