// The main menu (P5a), as plain HTML over the live 3D world (the middle stays free for the car; P6 makes it drivable).
// Layout from mockups/ui-styles.html: title top left, player + Settings + How to play top right, Play and the mode
// cards bottom left, the key hint bottom centre (desktop). Phones/tablets: the same, sized for fingers.
// The look comes from the theme layer (src/ui/theme.ts), so both UI styles work. Unity comparison: a screen-space
// Canvas you enable/disable.
//
// Hooks for later packages (nothing visible yet):
//   slots.stats       P5b's "Your stats" card (under the mode cards)
//   slots.multiplayer the multiplayer buttons (private room: create / join / invite)
import { MODES, type GameMode } from "../game/mode";
import { RELEASE } from "../build";
import { platform, type PlatformUser } from "../platform/platform";
import { HowToPlay, releaseFocus, showRealKeys } from "./howToPlay";
import type { SettingsScreen } from "./settingsScreen";
import { popupOpen } from "./popup";
import { t, type StringKey } from "./strings";
import { UI_ICON, h, uiIconButton } from "./theme";

const STYLE = `
.mm { z-index: 4; display: none; }
.mm.show { display: block; }
/* P6: on Play the menu slides out (title and top row up, the Play column left, the hint fades) while the camera
   swoops into the match. Coming back, it is simply there. */
.mm-title, .mm-tr, .mm-left, .mm-hint { transition: transform .38s cubic-bezier(.5,0,.9,.4), opacity .38s ease-in; }
.mm.leaving { pointer-events: none; }
.mm.leaving .ui-in * { pointer-events: none !important; }
.mm.leaving .mm-title, .mm.leaving .mm-tr { transform: translateY(-160%); opacity: 0; }
.mm.leaving .mm-left { transform: translateX(-130%); opacity: 0; }
.mm.leaving .mm-hint { opacity: 0; }
.mm-title { left: 5cqh; top: 5cqh; }
.mm-title small { display: block; margin-top: 1.6cqh; font-size: max(12px, 2.6cqh); letter-spacing: .35em; }
.mm-tr { right: 4cqh; top: 4cqh; display: flex; gap: max(8px, 1.6cqh); align-items: center; }
.mm-profile { display: flex; gap: max(8px, 1.2cqh); align-items: center; padding: max(4px, .8cqh) max(10px, 1.6cqh) max(4px, .8cqh) max(4px, .8cqh);
  min-height: max(48px, 7.5cqh); max-width: max(180px, 36cqh); pointer-events: auto; }
.mm-avatar { flex: none; width: max(32px, 6cqh); height: max(32px, 6cqh); display: grid; place-items: center; overflow: hidden;
  font-family: var(--ui-font-display); font-size: max(15px, 3cqh); }
.mm-avatar img { width: 100%; height: 100%; object-fit: cover; display: none; }
.mm-profile b { display: block; font-size: max(13px, 2.4cqh); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mm-login { pointer-events: auto; cursor: pointer; font: inherit; border: 0; padding: 2px 0; background: none; display: none;
  font-size: max(11px, 1.9cqh); letter-spacing: .1em; text-decoration: underline; text-underline-offset: 3px; }
.mm-left { left: 5cqh; bottom: 7cqh; display: flex; flex-direction: column; gap: max(8px, 1.8cqh); width: max(220px, 46cqh); }
.mm-left .ui-btn.big { width: 100%; }
.mm-mode { pointer-events: auto; cursor: pointer; font: inherit; color: inherit; text-align: left; display: flex; gap: max(8px, 1.6cqh); align-items: center;
  padding: max(6px, 1.4cqh) max(10px, 1.8cqh); min-height: var(--ui-touch-min); }
.mm-mode b { display: block; font-family: var(--ui-font-display); font-weight: var(--ui-display-w); font-size: max(13px, 2.6cqh); }
.mm-mode small { display: block; font-size: max(11px, 1.9cqh); opacity: .85; margin-top: .3cqh; line-height: 1.25; }
.mm-mode .ui-badge { margin-left: .6em; }
.mm-mode:disabled { cursor: default; }
.mm-mode.soon { opacity: .72; }
.mm-ico { flex: none; width: max(28px, 6cqh); height: max(28px, 6cqh); display: grid; grid-template-columns: 1fr 1fr; gap: 3px; }
.mm-ico i { border-radius: 2px; }
.mm-hint { left: 50%; bottom: 3cqh; transform: translateX(-50%); font-size: max(11px, 2cqh); white-space: nowrap; display: flex; gap: max(6px, 1.2cqh); align-items: center; }
html.ui-touch .mm-hint { display: none; }
.mm-slot:empty { display: none; }
/* 4:3 tablets and other near-square screens: a tighter layout (smaller title, the cards a bit narrower) */
@container (max-aspect-ratio: 3/2) {
  .mm-title .ui-logo { font-size: max(28px, 8cqh); }
  .mm-left { width: max(220px, 42cqh); bottom: 5cqh; }
}
/* Portrait (only seen under the rotate prompt, but it must not break): title under the top row, cards full width */
@container (max-aspect-ratio: 1/1) {
  .mm-title { top: calc(6cqh + 48px); }
  .mm-title .ui-logo { font-size: max(24px, 11cqw); }
  .mm-left { width: calc(100cqw - 10cqh); }
}
html[data-ui-style="neon"] .mm-title small { color: var(--ui-accent); text-shadow: 0 0 1cqh var(--ui-accent); }
html[data-ui-style="neon"] .mm-avatar { border-radius: 50%; background: linear-gradient(135deg, var(--ui-accent-2), #6a3dff); color: #fff; }
html[data-ui-style="neon"] .mm-login { color: var(--ui-accent); }
html[data-ui-style="neon"] .mm-mode.active { border-color: var(--ui-accent); box-shadow: 0 0 1.6cqh #3df5ff88, inset 0 0 1.2cqh #3df5ff33; }
html[data-ui-style="neon"] .mm-mode:not(:disabled):hover { background: rgba(30, 10, 70, .9); }
html[data-ui-style="neon"] .mm-hint { color: #e6d6ff; text-shadow: 0 0 1cqh #000; }
html[data-ui-style="juicy"] .mm-title small { color: var(--ui-yellow); text-shadow: 0 .4cqh 0 var(--ui-ink); }
html[data-ui-style="juicy"] .mm-avatar { border-radius: 1cqh; background: #ff4f9a; color: #fff; }
html[data-ui-style="juicy"] .mm-login { color: #ff4f9a; }
html[data-ui-style="juicy"] .mm-mode { transform: skewX(-8deg); }
html[data-ui-style="juicy"] .mm-mode > * { transform: skewX(8deg); }
html[data-ui-style="juicy"] .mm-mode.active { outline: .6cqh solid var(--ui-yellow); }
html[data-ui-style="juicy"] .mm-hint { color: #fff; text-shadow: 0 .3cqh 0 var(--ui-ink); }
`;

// The mode cards' little tile icons and texts
const MODE_INFO: Record<GameMode, { name: StringKey; desc: StringKey; colors: string[] }> = {
  tiles: { name: "modeTiles", desc: "modeTilesDesc", colors: ["#ff1744", "#3d7bff", "#39ff14", "#fff200"] },
  blur: { name: "modeBlur", desc: "modeBlurDesc", colors: ["#b025ff", "#3df5ff", "#3df5ff", "#b025ff"] },
};

export interface MainMenuCallbacks {
  onPlay: () => void; // start a match (after the first-time How to play card on phones/tablets)
  onPickMode: (mode: GameMode) => void; // a different mode than the one loaded was picked (dev only)
}

export class MainMenu {
  private root: HTMLDivElement;
  /** Reserved spots for later packages (empty = hidden) */
  readonly slots: { stats: HTMLDivElement; multiplayer: HTMLDivElement };

  // current: the mode this page was loaded with (lit in the selector)
  private cb: MainMenuCallbacks;
  private settings: SettingsScreen;
  private howTo: HowToPlay;
  private leaveTimer = 0;

  constructor(current: GameMode, cb: MainMenuCallbacks, settings: SettingsScreen, howTo: HowToPlay) {
    this.cb = cb;
    this.settings = settings;
    this.howTo = howTo;
    const style = document.createElement("style");
    style.textContent = STYLE;
    document.head.appendChild(style);

    this.root = h("div", "mm ui-layer");
    const stage = h("div", "ui-stage");
    const inner = h("div", "ui-in");
    stage.appendChild(inner);
    this.root.appendChild(stage);
    inner.innerHTML = `
      <div class="mm-title"><span class="ui-logo">${t("titleA")}<span>-</span>${t("titleB")}</span><small>${t("subtitle")}</small></div>
      <div class="mm-tr">
        <div class="mm-profile ui-panel"><div class="mm-avatar"><img alt=""><span class="mm-initial"></span></div>
          <div style="min-width:0"><b class="mm-name"></b><button type="button" class="mm-login">${t("logIn")}</button></div></div>
      </div>
      <div class="mm-left">
        <button type="button" class="ui-btn primary big pulse mm-play">${t("play")}</button>
        <div class="mm-modes ui-col"></div>
        <div class="mm-slot mm-stats"></div>
        <div class="mm-slot mm-mp"></div>
      </div>
      <div class="mm-hint"><kbd class="ui-key" data-keys="KeyW KeyA KeyS KeyD">W A S D</kbd> ${t("menuHintDrive")}
        <kbd class="ui-key">${t("keyShift")}</kbd> ${t("menuHintJump")} <kbd class="ui-key">${t("keySpace")}</kbd> ${t("menuHintDrift")}
        <kbd class="ui-key">${t("keyEnter")}</kbd> ${t("menuHintPlay")}</div>`;
    this.slots = { stats: inner.querySelector(".mm-stats")!, multiplayer: inner.querySelector(".mm-mp")! };

    // Top right: How to play and Settings next to the player
    const tr = inner.querySelector(".mm-tr")!;
    tr.append(
      uiIconButton(UI_ICON.help, t("howToPlay"), () => this.howTo.open()),
      uiIconButton(UI_ICON.gear, t("settings"), () => this.settings.open()),
    );

    // Mode cards: the loaded one is lit. Modes that aren't released show "coming soon" and can't be picked in the
    // release build; on the dev server they still load (Blur must keep working there).
    const box = inner.querySelector(".mm-modes")!;
    for (const m of MODES) {
      const info = MODE_INFO[m.id];
      const b = h("button", "mm-mode ui-panel");
      b.type = "button";
      b.classList.toggle("active", m.id === current);
      const badge = m.release ? "" : `<span class="ui-badge">${t("upcoming")}</span>`;
      b.innerHTML = `<span class="mm-ico">${info.colors.map((c) => `<i style="background:${c}"></i>`).join("")}</span>
        <span><b>${t(info.name)}${badge}</b><small>${t(info.desc)}</small></span>`;
      if (!m.release) b.classList.add("soon");
      if (RELEASE && !m.release) b.disabled = true;
      b.addEventListener("click", () => {
        if (m.id !== current) cb.onPickMode(m.id);
      });
      box.appendChild(b);
    }

    inner.querySelector<HTMLButtonElement>(".mm-play")!.addEventListener("click", () => this.pressPlay());

    // Player name (top-right): the CrazyGames username + avatar, or a guest name. A small login link for guests
    // when the portal has accounts, never the main button (CrazyGames rule).
    const img = inner.querySelector<HTMLImageElement>(".mm-avatar img")!;
    const initial = inner.querySelector<HTMLSpanElement>(".mm-initial")!;
    const name = inner.querySelector<HTMLElement>(".mm-name")!;
    const login = inner.querySelector<HTMLButtonElement>(".mm-login")!;
    login.addEventListener("click", () => void platform.showLogin());
    img.addEventListener("error", () => {
      img.style.display = "none";
      initial.style.display = "";
    });
    const showUser = (u: PlatformUser) => {
      name.textContent = u.name;
      name.title = u.name;
      initial.textContent = (u.name.trim()[0] ?? "?").toUpperCase();
      img.style.display = u.avatarUrl ? "block" : "none";
      initial.style.display = u.avatarUrl ? "none" : "";
      if (u.avatarUrl) img.src = u.avatarUrl;
      login.style.display = platform.canLogin() ? "block" : "none";
    };
    showUser(platform.user);
    platform.onUser(showUser);
    void platform.ready.then(() => showUser(platform.user)); // the login link appears once the SDK is ready

    void showRealKeys(inner);
    document.body.appendChild(this.root);
  }

  /** Play (the button and Enter): phones/tablets see How to play once before their first match */
  pressPlay() {
    if (this.blocked()) return;
    if (HowToPlay.needsOnboarding()) {
      this.howTo.open(() => {
        HowToPlay.markOnboarded();
        this.cb.onPlay();
      }, true);
      return;
    }
    this.cb.onPlay();
  }

  /** A screen is open over the menu (Settings, How to play, a popup): Enter must not start a match */
  blocked() {
    return this.settings.isOpen || this.howTo.isOpen || popupOpen();
  }

  show() {
    clearTimeout(this.leaveTimer);
    this.root.classList.remove("leaving");
    this.root.classList.add("show");
  }

  /** slide: slide out (Play, P6) instead of vanishing at once */
  hide(slide = false) {
    clearTimeout(this.leaveTimer);
    if (slide && this.root.classList.contains("show")) {
      this.root.classList.add("leaving");
      this.leaveTimer = window.setTimeout(() => this.root.classList.remove("show", "leaving"), 420);
    } else {
      this.root.classList.remove("show", "leaving");
    }
    releaseFocus(this.root);
    this.settings.dismiss();
    this.howTo.dismiss();
  }
}
