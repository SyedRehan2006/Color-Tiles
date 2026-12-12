import { RELEASE } from "../build";
import { isTouchDevice, onDeviceType } from "../platform/device";
import { getControlPrefs, hintSeen, markHintSeen, onControlPrefs, type HintKey } from "./controlPrefs";
import type { CombatInput, DriveInput } from "./input";
import { settings } from "./settings";

// On-screen controls for phones and tablets (layout A, docs/release/09_mobile-controls-screens.md and the
// "Mobile A" mockup in mockups/ui-styles.html). They produce the same DriveInput as the keyboard, so the car
// and the bots need no changes. Unity comparison: an on-screen stick + buttons feeding the same input actions.
//
//   Left:  steering. Floating joystick (appears where the thumb lands in the left 40%), fixed joystick, or arrows.
//   Right: GAS (big, bottom right), BRAKE/REVERSE, DRIFT, JUMP. Blur mode adds FIRE / BACK / NEXT.
//
// The player's choices (steering, size, opacity, left-handed, vibration) come from controlPrefs.ts, saved per
// device. Dev settings: touchControls (auto = touch devices only / on = also on desktop / off) and touchPedals
// (manual, or the old dev-only "auto" where the car always drives). The release build always uses manual pedals.
//
// Every control tracks its own pointer ID, so steering + gas + jump work at the same time. The touch circle of a
// button is bigger than the drawn button; where two touch circles meet, the nearer button wins.

// Tunable. Sizes are CSS px at "medium" (touch targets have a physical minimum, so not sized by screen height).
export const TOUCH_PARAMS = {
  deadZone: 0.1, // joystick: this much of the range around the middle counts as straight
  stickRange: 46, // px the knob travels for full steer
  hitPad: 1.28, // touch circle diameter = drawn diameter x this (about 28% bigger)
  sizes: { small: 0.85, medium: 1, large: 1.15 },
  topReserve: 150, // px kept free at the top right (round, lives, cars left, pause and sound buttons)
  vibrateMs: 12,
};

// Icons from the mockup (no text on buttons: readable at a glance and nothing to translate).
// Exported for the How to play card (src/ui/howToPlay.ts), so it shows the very same icons.
export const ICON = {
  gas: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M10 7h4M10 11h4M10 15h4"/></svg>',
  brake: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><rect x="3.5" y="7" width="17" height="11" rx="2.5"/><path d="M8 10.5v4M12 10.5v4M16 10.5v4"/></svg>',
  jump: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 3 L4.5 11.5 H9.3 V17 H14.7 V11.5 H19.5 Z"/><rect x="5" y="19.5" width="14" height="2.4" rx="1.2"/></svg>',
  drift: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 19.5 C4.5 11 9.5 7 18 7"/><path d="M14.5 3.5 L18.5 7 L14.5 10.5"/><path d="M8.5 20.5h3M13.5 20.5h3" opacity=".7"/></svg>',
  left: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M16 4 L6 12 L16 20 Z"/></svg>',
  right: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 4 L18 12 L8 20 Z"/></svg>',
  // Blur mode (not in the mockup): fire = crosshair, back = arrow backward, next = cycle
  fire: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="12" cy="12" r="7"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5"/></svg>',
  back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v16M5 13l7 7 7-7"/></svg>',
  next: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M19 8a8 8 0 1 0 1 6"/><path d="M20 3v5h-5"/></svg>',
};

// Both UI styles from the mockup (html[data-ui-style]). Everything stays see-through so the tiles show under it.
// Neon pressed = a faint tint of its own outline glow. Juicy pressed = white (the mockup's yellow is a tile color).
const STYLE = `
.ti-root { position: fixed; inset: 0; z-index: 4; pointer-events: none; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none;
  touch-action: none; font-family: "Rajdhani", system-ui, "Segoe UI", sans-serif; font-weight: 700; }
.ti-root * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
.ti-root > * { position: absolute; }
.ti-hit, .ti-zone { pointer-events: auto; touch-action: none; }
.ti-hit { border-radius: 50%; }
.ti-root .tb { display: grid; place-items: center; border-radius: 50%; pointer-events: none; transition: scale .06s, translate .06s; }
.ti-root .tb svg { width: 44%; height: 44%; }
.ti-zone { left: 0; bottom: 0; width: 40%; height: 68%; border-radius: 0 3vh 0 0; border: 1.5px dashed transparent; transition: opacity .6s; }
.ti-zone.mirror { left: auto; right: 0; border-radius: 3vh 0 0 0; }
.ti-zone.gone { opacity: 0; }
.ti-root .stick { left: 0; top: 0; border-radius: 50%; pointer-events: none; }
.ti-root .stick.float { display: none; }
.ti-root .stick.float.on { display: block; }
.ti-root .knob { position: absolute; left: 50%; top: 50%; width: 56px; height: 56px; margin: -28px 0 0 -28px; border-radius: 50%; }
.ti-root .hint { font-size: 11px; letter-spacing: .14em; padding: 3px 8px; border-radius: 99px; white-space: nowrap; pointer-events: none;
  transition: opacity .6s; }
.ti-root .hint.gone { opacity: 0; }

.ti-root .tb, .ti-root .stick { background: #0d042473; border: 2px solid #3df5ffb3; box-shadow: 0 0 12px #3df5ff55, inset 0 0 10px #3df5ff22; color: #fff; }
.ti-root .tb svg { filter: drop-shadow(0 0 4px #3df5ff); }
.ti-root .tb.down { background: #3df5ff55; box-shadow: 0 0 22px #3df5ff; scale: .94; }
.ti-root .knob { background: #3df5ffcc; box-shadow: 0 0 16px #3df5ff; }
.ti-root .ti-zone.show { border-color: #3df5ff55; background: #3df5ff0a; }
.ti-root .hint { background: #0d0424cc; color: #3df5ff; border: 1px solid #3df5ff88; }

html[data-ui-style="juicy"] .ti-root { font-family: "Lilita One", system-ui, "Segoe UI", sans-serif; }
html[data-ui-style="juicy"] .ti-root .tb { background: #ffffffb8; color: #1a0f3a; border: 0; box-shadow: 0 5px 0 #1a0f3a66; }
html[data-ui-style="juicy"] .ti-root .tb svg { filter: none; }
html[data-ui-style="juicy"] .ti-root .tb.down { translate: 0 4px; scale: 1; box-shadow: 0 1px 0 #1a0f3a66; background: #ffffff; }
html[data-ui-style="juicy"] .ti-root .stick { background: #ffffff55; border: 0; box-shadow: inset 0 0 0 4px #ffffffaa; }
html[data-ui-style="juicy"] .ti-root .knob { background: #fff; box-shadow: 0 4px 0 #1a0f3a88; }
html[data-ui-style="juicy"] .ti-root .ti-zone.show { border: 2px dashed #ffffff77; background: #ffffff0d; }
html[data-ui-style="juicy"] .ti-root .hint { background: #fff; color: #1a0f3a; border: 0; box-shadow: 0 3px 0 #1a0f3a88; letter-spacing: .06em; }

/* While the controls are up: no browser gestures (pinch/double-tap zoom, scroll, pull-to-refresh, long-press
   menus, text selection). Panels that scroll are their own scroll container, so they still scroll. */
html.ti-on, html.ti-on body { touch-action: none; overscroll-behavior: none; -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; }
/* The sound button moves next to the pause button, so the right-hand column stays above the JUMP button */
html.ti-on .snd-btn { top: 108px !important; right: 64px !important; }
`;

type Action = "gas" | "brake" | "drift" | "jump" | "left" | "right" | "fire" | "back" | "next";

interface Btn {
  action: Action;
  el: HTMLDivElement; // drawn button
  hit: HTMLDivElement; // the bigger touch circle
  pointer: number; // -1 = not pressed
  hint: HintKey | null;
}

// [action, icon, x from the side edge, bottom, size, hint] (layout A from the mockup, at size "medium")
type Place = [Action, keyof typeof ICON, number, number, number, HintKey | null];
const PEDALS: Place[] = [
  ["gas", "gas", 22, 22, 92, "gas"],
  ["brake", "brake", 128, 18, 72, "brake"],
  ["drift", "drift", 112, 112, 68, "drift"],
  ["jump", "jump", 24, 150, 80, "jump"],
];
// Blur mode: to the left of JUMP and above DRIFT, clear of the top-right column
const COMBAT: Place[] = [
  ["fire", "fire", 120, 196, 68, null],
  ["back", "back", 196, 124, 56, null],
  ["next", "next", 204, 194, 56, null],
];
const CLUSTER_TOP = 236; // px from the bottom to the top of JUMP (+ a little), at size 1
const FIXED_STICK = { x: 48, b: 34, size: 128 };
const ARROWS: Place[] = [
  ["left", "left", 22, 22, 84, "steer"],
  ["right", "right", 120, 22, 84, "steer"],
];

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export class TouchInput {
  private root: HTMLDivElement | null = null;
  private btns: Btn[] = [];
  private hints = new Map<HintKey, HTMLDivElement>();
  private zone: HTMLDivElement | null = null;
  private stick: HTMLDivElement | null = null;
  private knob: HTMLDivElement | null = null;

  // What the layout was built with (rebuild when any of these change)
  private builtShow = false;
  private builtSteer = "";
  private builtScale = 0;
  private builtMirror = false;
  private builtCombat = false;
  private builtPedals = "";
  private built = false;

  // Control state
  private held = { gas: false, brake: false, drift: false, left: false, right: false };
  private jumpLatched = false;
  private fireLatched = false;
  private backLatched = false;
  private cycleLatched = false;
  private steerValue = 0; // joystick: -1..1
  private steerPointer = -1;
  private stickX = 0; // joystick centre on screen (px)
  private stickRange = TOUCH_PARAMS.stickRange;
  private stickSize = 0; // px, drawn diameter of the joystick base
  private out: DriveInput = { throttle: 0, steer: 0, handbrake: false, jumpPressed: false };
  private combatOut: CombatInput = { fire: false, fireBack: false, cycle: false };
  private jumps = 0; // dev hook: jump presses read so far

  // False in the main menu: the controls only show during a match (main.ts switches this)
  private active = true;
  // Blur mode: FIRE / BACK / NEXT buttons (main.ts sets this every tick; only a change rebuilds)
  private combatOn = false;
  get combat() {
    return this.combatOn;
  }
  set combat(on: boolean) {
    if (on === this.combatOn) return;
    this.combatOn = on;
    this.refresh();
  }

  constructor() {
    const style = document.createElement("style");
    style.textContent = STYLE;
    document.head.appendChild(style);
    window.addEventListener("blur", () => this.releaseAll());
    document.addEventListener("visibilitychange", () => this.releaseAll());
    window.addEventListener("resize", () => this.refresh());
    onControlPrefs(() => this.refresh(true));
    onDeviceType(() => this.refresh());
    blockGestures();
    // Dev only: lets a test script read what the controls send (window.__touch)
    if (import.meta.env.DEV) {
      (window as unknown as Record<string, unknown>).__touch = {
        last: () => ({ ...this.out }),
        jumps: () => this.jumps,
        input: this,
      };
    }
  }

  private visible() {
    const m = settings.touchControls;
    return this.active && (m === "on" || (m === "auto" && isTouchDevice()));
  }

  private pedals(): "manual" | "auto" {
    return RELEASE ? "manual" : settings.touchPedals; // auto pedals are a dev-only option
  }

  setActive(on: boolean) {
    this.active = on;
    this.refresh();
  }

  // Button scale: the player's size choice, made smaller on short screens so the cluster stays below the HUD
  private scale() {
    const want = TOUCH_PARAMS.sizes[getControlPrefs().size];
    const fit = (window.innerHeight - TOUCH_PARAMS.topReserve) / CLUSTER_TOP;
    return Math.round(clamp(Math.min(want, fit), 0.7, 2) * 100) / 100;
  }

  // Rebuild the layout when something it depends on changed. Returns whether the controls show.
  refresh(force = false) {
    const show = this.visible();
    const prefs = getControlPrefs();
    const s = this.scale();
    if (
      force ||
      !this.built ||
      show !== this.builtShow ||
      prefs.steer !== this.builtSteer ||
      s !== this.builtScale ||
      prefs.leftHanded !== this.builtMirror ||
      this.combatOn !== this.builtCombat ||
      this.pedals() !== this.builtPedals
    ) {
      this.built = true;
      this.builtShow = show;
      this.builtSteer = prefs.steer;
      this.builtScale = s;
      this.builtMirror = prefs.leftHanded;
      this.builtCombat = this.combatOn;
      this.builtPedals = this.pedals();
      this.build(show, s);
    }
    if (this.root) this.root.style.opacity = String(prefs.opacity);
    return show;
  }

  // Call once per physics tick
  read(): DriveInput {
    // The dev panel changes these without telling anyone: a cheap check, no rebuild unless they changed
    const show = this.builtShow === this.visible() && this.builtPedals === this.pedals() ? this.builtShow : this.refresh();
    const o = this.out;
    if (!show) {
      o.throttle = o.steer = 0;
      o.handbrake = o.jumpPressed = false;
      return o;
    }
    const h = this.held;
    o.throttle = this.pedals() === "auto" ? (h.brake ? -1 : 1) : (h.gas ? 1 : 0) - (h.brake ? 1 : 0);
    o.steer = getControlPrefs().steer === "arrows" ? (h.right ? 1 : 0) - (h.left ? 1 : 0) : this.steerValue;
    o.handbrake = h.drift;
    o.jumpPressed = this.jumpLatched;
    if (this.jumpLatched) this.jumps++;
    this.jumpLatched = false;
    return o;
  }

  // Blur mode: the power-up buttons, one-shot presses (call once per physics tick)
  readCombat(): CombatInput {
    const c = this.combatOut;
    c.fire = this.fireLatched;
    c.fireBack = this.backLatched;
    c.cycle = this.cycleLatched;
    this.fireLatched = this.backLatched = this.cycleLatched = false;
    return c;
  }

  // Everything up: used on blur, tab hidden, and before a rebuild (no stuck gas after a phone call)
  private releaseAll() {
    for (const b of this.btns) this.release(b);
    this.endSteer();
    this.jumpLatched = this.fireLatched = this.backLatched = this.cycleLatched = false;
  }

  private vibrate() {
    if (!getControlPrefs().vibration) return;
    try {
      navigator.vibrate?.(TOUCH_PARAMS.vibrateMs);
    } catch {
      // Not allowed here (iframe policy): no buzz
    }
  }

  private useHint(k: HintKey | null) {
    if (!k || hintSeen(k)) return;
    markHintSeen(k);
    this.hints.get(k)?.classList.add("gone");
    if (k === "steer") this.zone?.classList.add("gone");
  }

  private press(b: Btn, pointerId: number) {
    b.pointer = pointerId;
    b.el.classList.add("down");
    const a = b.action;
    if (a === "gas" || a === "brake" || a === "drift" || a === "left" || a === "right") this.held[a] = true;
    else if (a === "jump") this.jumpLatched = true;
    else if (a === "fire") this.fireLatched = true;
    else if (a === "back") this.backLatched = true;
    else if (a === "next") this.cycleLatched = true;
    this.vibrate();
    this.useHint(b.hint);
  }

  private release(b: Btn) {
    if (b.pointer === -1) return;
    b.pointer = -1;
    b.el.classList.remove("down");
    const a = b.action;
    if (a === "gas" || a === "brake" || a === "drift" || a === "left" || a === "right") this.held[a] = false;
  }

  // ---- Joystick (floating or fixed) ----
  private startSteer(e: PointerEvent, floating: boolean) {
    if (!this.stick) return;
    this.steerPointer = e.pointerId;
    const r = this.stickSize / 2; // (not offsetWidth: the floating stick is display:none until now)
    if (floating) {
      // The base appears under the thumb, kept fully on screen
      const cx = clamp(e.clientX, r + 4, window.innerWidth - r - 4);
      const cy = clamp(e.clientY, r + 4, window.innerHeight - r - 4);
      this.stick.style.transform = `translate(${cx - r}px, ${cy - r}px)`;
      this.stick.classList.add("on");
      this.stickX = cx;
    } else {
      const rect = this.stick.getBoundingClientRect();
      this.stickX = rect.left + rect.width / 2;
    }
    this.stick.classList.add("down");
    this.moveSteer(e);
    this.vibrate();
    this.useHint("steer");
  }

  private moveSteer(e: PointerEvent) {
    const range = this.stickRange;
    const v = clamp((e.clientX - this.stickX) / range, -1, 1);
    const dz = TOUCH_PARAMS.deadZone;
    // Outside the dead zone the value grows from 0 again, so there is no jump at its edge
    this.steerValue = Math.abs(v) < dz ? 0 : Math.sign(v) * ((Math.abs(v) - dz) / (1 - dz));
    if (this.knob) this.knob.style.transform = `translateX(${v * range}px)`;
  }

  private endSteer() {
    this.steerPointer = -1;
    this.steerValue = 0;
    if (this.knob) this.knob.style.transform = "";
    this.stick?.classList.remove("down");
    if (this.stick?.classList.contains("float")) this.stick.classList.remove("on");
  }

  // ---- Pointer routing: one set of listeners on the root, each pointer ID belongs to one control ----
  private onDown = (e: PointerEvent) => {
    const t = e.target as HTMLElement;
    const kind = t.dataset.ti;
    if (!kind) return;
    e.preventDefault();
    if (kind === "zone" || kind === "stick") {
      if (this.steerPointer !== -1) return; // a second finger in the steering area is ignored
      t.setPointerCapture(e.pointerId);
      this.startSteer(e, kind === "zone");
      return;
    }
    // A button's touch circle: the nearest button whose circle holds the touch wins (circles may meet)
    let best: Btn | null = null;
    let bestD = Infinity;
    for (const b of this.btns) {
      const r = b.el.getBoundingClientRect();
      const reach = (r.width / 2) * TOUCH_PARAMS.hitPad;
      const d = Math.hypot(e.clientX - (r.left + r.width / 2), e.clientY - (r.top + r.height / 2)) / reach;
      if (d <= 1 && d < bestD) {
        best = b;
        bestD = d;
      }
    }
    if (!best || best.pointer !== -1) return;
    t.setPointerCapture(e.pointerId);
    this.press(best, e.pointerId);
  };

  private onMove = (e: PointerEvent) => {
    if (e.pointerId === this.steerPointer) this.moveSteer(e);
  };

  private onUp = (e: PointerEvent) => {
    if (e.pointerId === this.steerPointer) {
      this.endSteer();
      return;
    }
    for (const b of this.btns) if (b.pointer === e.pointerId) this.release(b);
  };

  private build(show: boolean, s: number) {
    this.releaseAll();
    this.root?.remove();
    this.root = null;
    this.btns = [];
    this.hints.clear();
    this.zone = this.stick = this.knob = null;
    document.documentElement.classList.toggle("ti-on", show);
    if (!show) return;

    const prefs = getControlPrefs();
    const main = prefs.leftHanded ? "left" : "right"; // the side the buttons sit on
    const steerSide = prefs.leftHanded ? "right" : "left";
    const root = document.createElement("div");
    root.className = "ti-root";
    root.addEventListener("contextmenu", (e) => e.preventDefault());
    root.addEventListener("pointerdown", this.onDown);
    root.addEventListener("pointermove", this.onMove);
    root.addEventListener("pointerup", this.onUp);
    root.addEventListener("pointercancel", this.onUp);
    root.addEventListener("lostpointercapture", this.onUp);

    const at = (side: string, x: number, b: number) =>
      `${side}:calc(${(x * s).toFixed(1)}px + env(safe-area-inset-${side}));bottom:calc(${(b * s).toFixed(1)}px + env(safe-area-inset-bottom));`;
    const add = (cls: string, css: string, html = "") => {
      const el = document.createElement("div");
      el.className = cls;
      el.style.cssText = css;
      el.innerHTML = html;
      root.appendChild(el);
      return el;
    };
    // A first-match label above a control, centred on it
    const hint = (k: HintKey, text: string, side: string, x: number, b: number) => {
      if (hintSeen(k) || this.hints.has(k)) return;
      const shift = side === "right" ? "50%" : "-50%";
      this.hints.set(k, add("hint", `${at(side, x, b)}translate:${shift} 0`, text));
    };
    const button = ([action, icon, x, b, size, hintKey]: Place, side: string, label?: string) => {
      const pad = (size * (TOUCH_PARAMS.hitPad - 1)) / 2;
      const hit = add("ti-hit", `${at(side, x - pad, b - pad)}width:${(size + 2 * pad) * s}px;height:${(size + 2 * pad) * s}px`);
      hit.dataset.ti = "btn";
      const el = add("tb", `${at(side, x, b)}width:${size * s}px;height:${size * s}px`, ICON[icon]);
      this.btns.push({ action, el, hit, pointer: -1, hint: hintKey });
      if (hintKey && label) hint(hintKey, label, side, x + size / 2, b + size + 6);
    };

    // Steering
    const steer = prefs.steer;
    this.stickRange = TOUCH_PARAMS.stickRange * s;
    if (steer === "arrows") {
      for (const p of ARROWS) button(p, steerSide);
      hint("steer", "STEER", steerSide, 113, 116);
    } else {
      const st = FIXED_STICK;
      const size = st.size * s;
      this.stickSize = size;
      if (steer === "floating") {
        // The whole left 40% (below the HUD's top area) is the touch zone. Its outline shows only with the hint.
        const zone = add(`ti-zone${prefs.leftHanded ? " mirror" : ""}${hintSeen("steer") ? "" : " show"}`, "");
        zone.dataset.ti = "zone";
        this.zone = zone;
        if (!hintSeen("steer")) {
          const h = add("hint", `${steerSide}:20%;bottom:52%;translate:${prefs.leftHanded ? "50%" : "-50%"} 0`, "TOUCH ANYWHERE HERE TO STEER");
          this.hints.set("steer", h);
        }
        this.stick = add("stick float", `width:${size}px;height:${size}px`);
      } else {
        const pad = (st.size * (TOUCH_PARAMS.hitPad - 1)) / 2;
        const hit = add("ti-hit", `${at(steerSide, st.x - pad, st.b - pad)}width:${(st.size + 2 * pad) * s}px;height:${(st.size + 2 * pad) * s}px`);
        hit.dataset.ti = "stick";
        this.stick = add("stick", `left:auto;top:auto;${at(steerSide, st.x, st.b)}width:${size}px;height:${size}px`);
        hint("steer", "STEER", steerSide, st.x + st.size / 2, st.b + st.size + 6);
      }
      this.knob = document.createElement("div");
      this.knob.className = "knob";
      this.knob.style.cssText = `width:${56 * s}px;height:${56 * s}px;margin:${-28 * s}px 0 0 ${-28 * s}px`;
      this.stick.appendChild(this.knob);
    }

    // Pedals, drift and jump (auto pedals, dev only: no GAS button, the car always drives)
    const labels: Record<string, string> = { gas: "GAS", brake: "BRAKE", drift: "DRIFT", jump: "JUMP" };
    for (const p of PEDALS) {
      if (p[0] === "gas" && this.builtPedals === "auto") continue;
      button(p, main, labels[p[0]]);
    }
    if (this.combatOn) for (const p of COMBAT) button(p, main);

    document.body.appendChild(root);
    this.root = root;
  }
}

// Browser gestures off while the controls are up (html.ti-on). The CSS above (touch-action: none) covers
// Chrome/Android; iOS Safari ignores user-scalable=no and needs its own gesture events stopped.
let gesturesBlocked = false;
function blockGestures() {
  if (gesturesBlocked) return;
  gesturesBlocked = true;
  const on = () => document.documentElement.classList.contains("ti-on");
  const stop = (e: Event) => {
    if (on()) e.preventDefault();
  };
  for (const g of ["gesturestart", "gesturechange", "gestureend"]) document.addEventListener(g, stop, { passive: false });
  document.addEventListener("dblclick", stop, { passive: false });
  // Pinch (two fingers) anywhere, and any drag that starts on the game view or the controls. Dev panels that
  // scroll keep their one-finger scroll.
  document.addEventListener(
    "touchmove",
    (e) => {
      if (!on()) return;
      const t = e.target as Element | null;
      if (e.touches.length > 1 || t?.closest?.(".ti-root, canvas")) e.preventDefault();
    },
    { passive: false },
  );
  document.addEventListener("contextmenu", (e) => {
    const t = e.target as Element | null;
    if (on() && t?.closest?.(".ti-root, canvas")) e.preventDefault();
  });
}
