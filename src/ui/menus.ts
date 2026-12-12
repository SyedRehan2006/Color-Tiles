// Pause menu and the pause button (P5a: theme layer, src/ui/theme.ts). Plain HTML over the canvas, like the HUD.
// Pause: Resume, Restart, Settings, How to play, Leave to menu. P (desktop) and the "II" button (touch) open it;
// never Escape (on CrazyGames it exits fullscreen). The main menu is src/ui/mainMenu.ts, an overlay on the same page.
import type { HowToPlay } from "./howToPlay";
import { releaseFocus } from "./howToPlay";
import type { SettingsScreen } from "./settingsScreen";
import { t } from "./strings";
import { UI_ICON, h, uiButton } from "./theme";

// The pause button sits in the top-right corner of the HUD (P5b: same corner anchor as the HUD, theme.ts --ui-edge /
// --ui-side, inside the 16:9 stage on wide screens), at least 48 px for fingers. The sound button sits under it.
const STYLE = `
.mn-pause .ui-card { width: min(94cqw, max(280px, 58cqh)); align-items: stretch; text-align: center; }
.mn-pause .ui-h { font-size: max(28px, 9cqh); margin-bottom: max(2px, 1cqh); }
.mn-pause .ui-btn { width: 100%; }
.mn-pause .ui-btn.primary { font-size: max(20px, 5cqh); min-height: max(52px, 10cqh); }
.mn-pausebtn { position: fixed; top: calc(var(--ui-edge) + env(safe-area-inset-top)); right: calc(var(--ui-side) + var(--ui-edge) + env(safe-area-inset-right));
  z-index: 5; width: var(--ui-corner-btn); height: var(--ui-corner-btn); border-radius: 50%; border: 0; padding: 0; cursor: pointer;
  background: var(--ui-chip-bg); color: var(--ui-chip-fg); display: grid; place-items: center; -webkit-tap-highlight-color: transparent; }
.mn-pausebtn svg { width: 42%; height: 42%; }
html[data-ui-style="neon"] .mn-pausebtn { border: 1.5px solid #3df5ffb3; box-shadow: 0 0 10px #3df5ff55; color: #fff; }
html[data-ui-style="juicy"] .mn-pausebtn { background: #ffffffd9; color: var(--ui-ink); box-shadow: 0 4px 0 #1a0f3a66; }
.mn-pausebtn:hover { filter: brightness(1.25); }
`;

export interface MenuCallbacks {
  onPause: () => void; // the small pause button during play
  onResume: () => void; // pause menu: Resume
  onRestart: () => void; // pause menu: Restart match
  onQuitToMenu: () => void; // pause menu: Leave to menu (back to the menu overlay, no reload)
}

export class Menus {
  private pause: HTMLDivElement;
  private pauseButton: HTMLButtonElement;
  private paused = false;

  private settings: SettingsScreen;
  private howTo: HowToPlay;

  constructor(cb: MenuCallbacks, settings: SettingsScreen, howTo: HowToPlay) {
    this.settings = settings;
    this.howTo = howTo;
    const style = document.createElement("style");
    style.textContent = STYLE;
    document.head.appendChild(style);

    this.pause = h("div", "ui-modal ui-layer mn-pause");
    const card = h("div", "ui-card");
    const title = h("h2", "ui-h");
    title.textContent = t("paused");
    const col = h("div", "ui-col");
    col.append(
      uiButton(t("resume"), "primary", cb.onResume),
      uiButton(t("restart"), "", cb.onRestart),
      uiButton(t("settings"), "", () => this.sub(() => this.settings.open(() => this.back()))),
      uiButton(t("howToPlay"), "", () => this.sub(() => this.howTo.open(() => this.back()))),
      uiButton(t("leave"), "", cb.onQuitToMenu),
    );
    card.append(title, col);
    this.pause.appendChild(card);

    // Small pause button for mouse and touch players
    this.pauseButton = h("button", "mn-pausebtn", UI_ICON.pause);
    this.pauseButton.type = "button";
    this.pauseButton.title = t("pauseTip");
    this.pauseButton.setAttribute("aria-label", t("pauseTip"));
    this.pauseButton.addEventListener("click", cb.onPause);

    document.body.append(this.pause, this.pauseButton);
  }

  // Settings / How to play open over the pause menu, which hides meanwhile and comes back when they close
  private sub(open: () => void) {
    this.pause.classList.remove("show");
    open();
  }
  private back() {
    if (this.paused) this.pause.classList.add("show");
  }

  showPause() {
    this.paused = true;
    this.pause.classList.add("show");
    this.pauseButton.style.display = "none";
  }

  // Back to the game: hide the pause menu (and Settings / How to play opened from it), show the pause button.
  // pauseButton false: also hide the pause button (in the main menu there is nothing to pause).
  hideAll(pauseButton = true) {
    const wasPaused = this.paused;
    this.paused = false;
    this.pause.classList.remove("show");
    releaseFocus(this.pause);
    if (wasPaused) {
      this.settings.dismiss();
      this.howTo.dismiss();
    }
    this.pauseButton.style.display = pauseButton ? "" : "none";
  }
}
