// How to play (P5a): one card with the rule and the controls. Keyboard keys on desktop, the touch buttons' own
// icons on phones/tablets. Opened from the main menu and the pause menu; on phones/tablets it also shows once
// before the first match (remembered per device). Unity comparison: a modal panel prefab.
import { ICON } from "../game/touchInput";
import { isTouchDevice } from "../platform/device";
import { t, type StringKey } from "./strings";
import { h, uiButton } from "./theme";

const STYLE = `
.htp { width: min(94cqw, max(320px, 150cqh)); }
.htp-rules { display: grid; grid-template-columns: repeat(4, 1fr); gap: max(8px, 1.6cqh); }
.htp-rule { display: flex; flex-direction: column; align-items: center; text-align: center; gap: max(4px, 1cqh); font-size: max(12px, 2.4cqh); line-height: 1.2; }
.htp-rule i { position: relative; display: grid; place-items: center; width: max(34px, 8cqh); height: max(34px, 8cqh); border-radius: 22%;
  font-style: normal; font-family: var(--ui-font-display); font-size: max(16px, 3.6cqh); }
.htp-rule i svg { width: 60%; height: 60%; }
.htp-rule .n { font-family: var(--ui-font-display); font-size: max(11px, 2cqh); opacity: .7; }
.htp-keys { display: grid; grid-template-columns: repeat(auto-fill, minmax(max(170px, 34cqh), 1fr)); gap: max(4px, 1cqh) max(10px, 2.4cqh); }
.htp-key { display: flex; align-items: center; gap: max(8px, 1.4cqh); min-height: max(30px, 5.6cqh); font-size: max(13px, 2.6cqh); }
.htp-key .k { flex: none; min-width: max(64px, 13cqh); display: flex; gap: 4px; justify-content: flex-end; }
.htp-key .ico { flex: none; width: max(36px, 6.4cqh); height: max(36px, 6.4cqh); border-radius: 50%; display: grid; place-items: center; }
.htp-key .ico svg { width: 50%; height: 50%; }
.htp-foot { display: flex; justify-content: center; }
@container (max-aspect-ratio: 3/2) { .htp-rules { grid-template-columns: repeat(2, 1fr); } }
html[data-ui-style="neon"] .htp-rule i { border: 2px solid var(--ui-accent); color: #fff; box-shadow: 0 0 1.2cqh #3df5ff66; background: rgba(13,4,36,.6); }
html[data-ui-style="neon"] .htp-key .ico { border: 2px solid #3df5ffb3; color: #fff; box-shadow: 0 0 10px #3df5ff55; background: #0d042473; }
html[data-ui-style="juicy"] .htp-rule i { background: var(--ui-ink); color: #fff; box-shadow: 0 .5cqh 0 #00000044; }
html[data-ui-style="juicy"] .htp-key .ico { background: var(--ui-ink); color: #fff; }
`;

// The rule in four steps. The swatch shows the colour itself, not only the word (colour comes first in this game).
const RULE_ICONS = [
  '<span style="width:56%;height:56%;border-radius:18%;background:#ff1744;box-shadow:0 0 10px #ff1744"></span>',
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><circle cx="12" cy="13" r="8"/><path d="M12 13V9M9.5 2.5h5"/></svg>',
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"><rect x="3" y="3" width="8" height="8" rx="1.5" fill="currentColor"/><rect x="13" y="3" width="8" height="8" rx="1.5" stroke-dasharray="2 2"/><rect x="3" y="13" width="8" height="8" rx="1.5" stroke-dasharray="2 2"/><rect x="13" y="13" width="8" height="8" rx="1.5" stroke-dasharray="2 2"/></svg>',
  '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M6 3h12v3a6 6 0 0 1-4.5 5.8V15h2.5v2.5H8V15h2.5v-3.2A6 6 0 0 1 6 6zM3 4h2.5v2.5a2.5 2.5 0 0 1-2.5-2.5zM21 4h-2.5v2.5A2.5 2.5 0 0 0 21 4zM7 19h10v2H7z"/></svg>',
];
const RULES: StringKey[] = ["rule1", "rule2", "rule3", "rule4"];

// Desktop keys: [key labels (data-keys = physical key codes, shown as the player's own letters where possible), text]
const KEYS: [string, StringKey][] = [
  ['<kbd class="ui-key" data-keys="KeyW">W</kbd><kbd class="ui-key">↑</kbd>', "keyAccelerate"],
  ['<kbd class="ui-key" data-keys="KeyS">S</kbd><kbd class="ui-key">↓</kbd>', "keyBrake"],
  ['<kbd class="ui-key" data-keys="KeyA">A</kbd><kbd class="ui-key" data-keys="KeyD">D</kbd>', "keySteer"],
  [`<kbd class="ui-key">${t("keySpace")}</kbd>`, "keyDrift"],
  [`<kbd class="ui-key">${t("keyShift")}</kbd>`, "keyJump"],
  ['<kbd class="ui-key" data-keys="KeyP">P</kbd>', "keyPause"],
  ['<kbd class="ui-key" data-keys="KeyM">M</kbd>', "keyMute"],
];
const STICK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><circle cx="15" cy="12" r="4" fill="currentColor"/></svg>';
const PAUSE = '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>';
const TOUCH: [string, StringKey][] = [
  [STICK, "touchSteer"],
  [ICON.gas, "touchGas"],
  [ICON.brake, "touchBrake"],
  [ICON.drift, "touchDrift"],
  [ICON.jump, "touchJump"],
  [PAUSE, "touchPause"],
];

/** The desktop key list (also used by Settings -> Controls) */
export function createKeyList(): HTMLDivElement {
  const box = h("div", "htp-keys");
  for (const [keys, text] of KEYS) {
    const row = h("div", "htp-key", `<span class="k">${keys}</span><span></span>`);
    row.lastElementChild!.textContent = t(text);
    box.appendChild(row);
  }
  void showRealKeys(box);
  return box;
}

function createTouchList(): HTMLDivElement {
  const box = h("div", "htp-keys");
  for (const [icon, text] of TOUCH) {
    const row = h("div", "htp-key", `<span class="ico">${icon}</span><span></span>`);
    row.lastElementChild!.textContent = t(text);
    box.appendChild(row);
  }
  return box;
}

const SEEN_KEY = "neo-rider-howto-seen";

export class HowToPlay {
  private modal: HTMLDivElement;
  private keys: HTMLDivElement;
  private touchKeys: HTMLDivElement;
  private button: HTMLButtonElement;
  private onClose: (() => void) | null = null;

  constructor() {
    const style = h("style");
    style.textContent = STYLE;
    document.head.appendChild(style);

    this.modal = h("div", "ui-modal ui-layer");
    const card = h("div", "ui-card htp");
    const title = h("h2", "ui-h");
    title.textContent = t("howTitle");
    const rules = h("div", "htp-rules");
    RULES.forEach((k, i) => {
      const r = h("div", "htp-rule", `<i>${RULE_ICONS[i]}</i><span class="n">${i + 1}</span><span></span>`);
      r.lastElementChild!.textContent = t(k);
      rules.appendChild(r);
    });
    this.keys = createKeyList();
    this.touchKeys = createTouchList();
    const body = h("div", "ui-card-body");
    body.append(rules, this.keys, this.touchKeys);
    this.button = uiButton(t("gotIt"), "primary", () => this.close());
    const foot = h("div", "htp-foot");
    foot.appendChild(this.button);
    card.append(title, body, foot);
    this.modal.appendChild(card);
    document.body.appendChild(this.modal);
  }

  get isOpen() {
    return this.modal.classList.contains("show");
  }

  /** Show the card. `then` runs when it is closed (e.g. start the first match). */
  open(then?: () => void, firstTime = false) {
    const touch = isTouchDevice();
    this.keys.style.display = touch ? "none" : "";
    this.touchKeys.style.display = touch ? "" : "none";
    this.button.textContent = firstTime ? t("letsGo") : t("gotIt");
    this.onClose = then ?? null;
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

  /** Close without running the "then" callback (pause menu closed by P, etc.) */
  dismiss() {
    this.onClose = null;
    this.close();
  }

  // Phones/tablets: the card shows once before the first match
  static needsOnboarding() {
    if (!isTouchDevice()) return false;
    try {
      return localStorage.getItem(SEEN_KEY) !== "1";
    } catch {
      return false;
    }
  }
  static markOnboarded(seen = true) {
    try {
      if (seen) localStorage.setItem(SEEN_KEY, "1");
      else localStorage.removeItem(SEEN_KEY);
    } catch {
      // storage blocked: it may show again next time
    }
  }
}

/** Take the keyboard focus away from anything inside `root` (a screen that is closing) */
export function releaseFocus(root: HTMLElement) {
  const a = document.activeElement;
  if (a instanceof HTMLElement && root.contains(a)) a.blur();
}

// The game reads physical keys (e.code), so on AZERTY the keys in the W/A/S/D spots are Z/Q/S/D. Show the
// letters printed on the player's own keyboard where the browser can tell (Chrome/Edge: navigator.keyboard);
// elsewhere the labels stay WASD.
export async function showRealKeys(root: HTMLElement) {
  const kb = (navigator as Navigator & { keyboard?: { getLayoutMap?: () => Promise<Map<string, string>> } }).keyboard;
  if (!kb?.getLayoutMap) return;
  try {
    const map = await kb.getLayoutMap();
    for (const el of root.querySelectorAll<HTMLElement>("[data-keys]")) {
      const keys = el.dataset.keys!.split(" ").map((code) => map.get(code)?.toUpperCase());
      if (keys.every((k) => k)) el.textContent = keys.join(" ");
    }
  } catch {
    // not allowed here (e.g. inside some cross-origin iframes): keep WASD
  }
}
