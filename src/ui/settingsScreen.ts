// The player's Settings screen (P5a): one card with tabs, opened from the main menu and from the pause menu.
//   Graphics: the Auto/Low/Medium/High and Max frame rate selects, exactly as before (graphicsSelects.ts).
//   Audio:    Master, Music, Effects (audioUi.ts).
//   Controls: the key list on desktop; on phones/tablets the touch options (controlPrefs.ts). No rebinding.
//   Dev:      the UI style toggle and a popup demo. Not in the release build.
// Not to be confused with src/ui/settingsPanel.ts, the dev tuning panel behind the gear (dev only).
// Unity comparison: a tabbed options menu; each tab is a child panel switched on and off.
import { RELEASE } from "../build";
import { createVolumeSliders } from "../audio/audioUi";
import {
  BUTTON_SIZES,
  OPACITY_MIN,
  STEER_MODES,
  getControlPrefs,
  resetControlHints,
  resetControlPrefs,
  setControlPrefs,
  type ButtonSize,
  type SteerMode,
} from "../game/controlPrefs";
import { getUiStyle, isTouchDevice, onDeviceType, setUiStyle, type UiStyle } from "../platform/device";
import { createGraphicsSelects } from "./graphicsSelects";
import { HowToPlay, createKeyList, releaseFocus } from "./howToPlay";
import { showPopup } from "./popup";
import { t, type StringKey } from "./strings";
import { UI_ICON, h, uiButton, uiIconButton, uiRow, uiSegmented, uiSlider, uiToggle } from "./theme";

const STYLE = `
.set { width: min(94cqw, max(320px, 112cqh)); height: min(94cqh, max(300px, 86cqh)); }
.set .ui-card-head { gap: max(6px, 1.2cqh); }
.set .ui-tabs { align-self: stretch; }
.set .ui-card-body { flex: 1; }
.set-pane { display: none; flex-direction: column; gap: max(4px, 1cqh); }
.set-pane.on { display: flex; }
.set-pane .ui-btn { align-self: flex-start; font-size: max(14px, 2.6cqh); }
@container (max-aspect-ratio: 3/2) { .set { height: min(94cqh, 70cqh); } }
`;

type Tab = "graphics" | "audio" | "controls" | "dev";

export class SettingsScreen {
  private modal: HTMLDivElement;
  private tabs = new Map<Tab, [HTMLButtonElement, HTMLDivElement]>();
  private gfx: HTMLDivElement;
  private keyList: HTMLDivElement;
  private touchPane: HTMLDivElement;
  private refreshTouch: (() => void)[] = [];
  private onClose: (() => void) | null = null;

  constructor() {
    const style = h("style");
    style.textContent = STYLE;
    document.head.appendChild(style);

    this.modal = h("div", "ui-modal ui-layer");
    const card = h("div", "ui-card set");
    const head = h("div", "ui-card-head");
    const tabRow = h("div", "ui-tabs");
    const body = h("div", "ui-card-body");
    head.append(tabRow, uiIconButton(UI_ICON.close, t("close"), () => this.close()));
    card.append(head, body);
    this.modal.appendChild(card);
    // A tap on the dimmed area around the card closes it too
    this.modal.addEventListener("click", (e) => {
      if (e.target === this.modal) this.close();
    });

    const addTab = (id: Tab, label: StringKey) => {
      const b = h("button", "ui-tab");
      b.type = "button";
      b.textContent = t(label);
      b.addEventListener("click", () => this.show(id));
      const pane = h("div", "set-pane");
      tabRow.appendChild(b);
      body.appendChild(pane);
      this.tabs.set(id, [b, pane]);
      return pane;
    };

    // Graphics: unchanged behaviour, only the look
    this.gfx = createGraphicsSelects();
    addTab("graphics", "tabGraphics").appendChild(this.gfx);

    // Audio
    addTab("audio", "tabAudio").appendChild(createVolumeSliders());

    // Controls: key list (desktop) or touch options (phones/tablets), switched by the device type
    const controls = addTab("controls", "tabControls");
    this.keyList = createKeyList();
    this.touchPane = this.buildTouchOptions();
    controls.append(this.keyList, this.touchPane);
    this.syncDevice();
    onDeviceType(() => this.syncDevice());

    // Dev only: the style toggle (both looks are tried in the real game) and a popup demo
    if (!RELEASE) {
      const dev = addTab("dev", "tabDev");
      const styleSeg = uiSegmented<UiStyle>([["neon", t("styleNeon")], ["juicy", t("styleJuicy")]], getUiStyle, (s) => setUiStyle(s));
      dev.appendChild(uiRow(t("uiStyle"), styleSeg.el));
      dev.appendChild(
        uiButton(t("popupDemo"), "", () =>
          showPopup({
            title: t("popupDemoTitle"),
            text: t("popupDemoText"),
            buttons: [{ label: t("cancel") }, { label: t("ok"), primary: true }],
          }),
        ),
      );
      dev.appendChild(uiButton(t("onboardingAgain"), "", () => HowToPlay.markOnboarded(false)));
    }

    document.body.appendChild(this.modal);
    this.show("graphics");
  }

  private buildTouchOptions(): HTMLDivElement {
    const box = h("div", "ui-col");
    const p = getControlPrefs;
    const steerLabels: Record<SteerMode, StringKey> = { floating: "steerFloating", fixed: "steerFixed", arrows: "steerArrows" };
    const sizeLabels: Record<ButtonSize, StringKey> = { small: "sizeSmall", medium: "sizeMedium", large: "sizeLarge" };
    const steer = uiSegmented<SteerMode>(STEER_MODES.map((m) => [m, t(steerLabels[m])]), () => p().steer, (v) => setControlPrefs({ steer: v }));
    const size = uiSegmented<ButtonSize>(BUTTON_SIZES.map((m) => [m, t(sizeLabels[m])]), () => p().size, (v) => setControlPrefs({ size: v }));
    let opacity = uiSlider(p().opacity, (v) => setControlPrefs({ opacity: v }), OPACITY_MIN, 1);
    let left = uiToggle(p().leftHanded, (v) => setControlPrefs({ leftHanded: v }));
    let vib = uiToggle(p().vibration, (v) => setControlPrefs({ vibration: v }));
    const opacityRow = uiRow(t("opacity"), opacity);
    const leftRow = uiRow(t("leftHanded"), left);
    const vibRow = uiRow(t("vibration"), vib);
    box.append(uiRow(t("steering"), steer.el), uiRow(t("buttonSize"), size.el), opacityRow, leftRow, vibRow);
    box.appendChild(uiButton(t("showHints"), "", () => resetControlHints()));
    box.appendChild(
      uiButton(t("resetControls"), "", () => {
        resetControlPrefs();
        this.refreshTouchUi();
      }),
    );
    // Rebuild the slider/toggles from the saved values (after a reset)
    this.refreshTouch.push(() => {
      steer.refresh();
      size.refresh();
      const o = uiSlider(p().opacity, (v) => setControlPrefs({ opacity: v }), OPACITY_MIN, 1);
      opacity.replaceWith(o);
      opacity = o;
      const l = uiToggle(p().leftHanded, (v) => setControlPrefs({ leftHanded: v }));
      left.replaceWith(l);
      left = l;
      const v2 = uiToggle(p().vibration, (v) => setControlPrefs({ vibration: v }));
      vib.replaceWith(v2);
      vib = v2;
    });
    return box;
  }

  private refreshTouchUi() {
    for (const fn of this.refreshTouch) fn();
  }

  private syncDevice() {
    const touch = isTouchDevice();
    this.keyList.style.display = touch ? "none" : "";
    this.touchPane.style.display = touch ? "" : "none";
  }

  private show(tab: Tab) {
    for (const [id, [b, pane]] of this.tabs) {
      b.classList.toggle("on", id === tab);
      pane.classList.toggle("on", id === tab);
    }
  }

  get isOpen() {
    return this.modal.classList.contains("show");
  }

  /** Open the screen. `then` runs when it closes (back to the menu or the pause menu). */
  open(then?: () => void) {
    this.onClose = then ?? null;
    this.gfx.dispatchEvent(new Event("pointerenter")); // the selects re-read the current values
    this.syncDevice();
    this.modal.classList.add("show");
  }

  close() {
    if (!this.isOpen) return;
    this.modal.classList.remove("show");
    releaseFocus(this.modal);
    const cb = this.onClose;
    this.onClose = null;
    cb?.();
  }

  /** Close without running the callback (e.g. P resumed the match from under it) */
  dismiss() {
    this.onClose = null;
    this.close();
  }
}
