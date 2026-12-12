import { audio } from "./audio";
import { uiRow, uiSlider } from "../ui/theme";
import { t } from "../ui/strings";

// The on-screen sound controls: a speaker button (also the M key) and the volume sliders
// (Settings -> Audio). Plain HTML like the rest of the UI.

// Colours and font come from the theme layer (src/ui/theme.ts). Position (P5b): the HUD's top-right corner group, under
// the pause button (in the main menu: under the Settings button), at least 48 px for fingers. Same corner anchor as
// the HUD (theme.ts --ui-edge / --ui-side). 7.5vh = the menu's icon buttons, so it lines up under them there.
const STYLE = `
.snd-btn { position: fixed; top: calc(var(--ui-edge) + env(safe-area-inset-top) + max(48px, 7.5vh) + 8px);
  right: calc(var(--ui-side) + var(--ui-edge) + env(safe-area-inset-right)); width: var(--ui-corner-btn); height: var(--ui-corner-btn);
  border-radius: 50%; border: 0; cursor: pointer; z-index: 5; display: grid; place-items: center; -webkit-tap-highlight-color: transparent;
  background: var(--ui-chip-bg, rgba(20, 24, 40, 0.55)); color: var(--ui-chip-fg, #fff); font-size: calc(var(--ui-corner-btn) * .4); line-height: 1; padding: 0; }
.snd-btn:hover { filter: brightness(1.4); }
html[data-ui-style="neon"] .snd-btn { border: 1.5px solid #3df5ffb3; box-shadow: 0 0 10px #3df5ff55; }
html[data-ui-style="juicy"] .snd-btn { background: #ffffffd9; box-shadow: 0 4px 0 #1a0f3a66; }
`;

function addStyle() {
  if (document.getElementById("snd-style")) return;
  const style = document.createElement("style");
  style.id = "snd-style";
  style.textContent = STYLE;
  document.head.appendChild(style);
}

/** The speaker button in the top-right corner group (under the pause button). M toggles it too. */
export function mountMuteButton() {
  addStyle();
  const b = document.createElement("button");
  b.type = "button";
  b.className = "snd-btn";
  b.title = t("soundTip");
  b.setAttribute("aria-label", t("soundTip"));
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
