import { POWERS, type PowerKind } from "../game/combat";
import { CHOICES, SETTING_LIMITS, saveSettings, settings, type NumberSettingKey } from "../game/settings";
import { boostfx, dartfx, pickupfx, type BoostFxParams, type DartFxParams, type PickupFxParams } from "../render/fxParams";
import { cardImage } from "../render/powerCards";
import { saveVisualConfig } from "./visualPanel";

// Power-up tuning (dev server only, cyberpunk 7 only): a column of cards on the left under the debug readout.
// One card for the pickup effect (the same for every power-up, only the color changes), then one card per
// power-up. Clicking a card opens that power-up's own panel with everything about it: how it works and its
// effects. Unbuilt power-ups are dimmed. Values are the same ones the game uses and are saved the same way
// (effects: per theme with the look, behaviour: with the settings). Docs: docs/mechanics/08_c7_powerups.md.

const STYLE = `
.pp-col { position: fixed; left: 8px; top: 230px; display: none; flex-direction: column; gap: 6px; z-index: 19; }
.pp-col.show { display: flex; }
.pp-card { width: 46px; height: 36px; border-radius: 6px; cursor: pointer; display: flex; align-items: center; justify-content: center;
  background: rgba(20, 24, 40, 0.7); border: 1px solid rgba(255,255,255,0.18); padding: 0; overflow: hidden; }
.pp-card img { width: 100%; height: 100%; object-fit: contain; pointer-events: none; }
.pp-card.off { opacity: 0.35; }
.pp-card.sel { border-color: #fff; box-shadow: 0 0 8px rgba(255,255,255,0.6); }
.pp-card .pp-glyph { color: #fff; font: 600 9px system-ui, sans-serif; letter-spacing: 0.5px; text-align: center; line-height: 1.1; }
.pp-card .pp-glyph b { display: block; font-size: 15px; }
.pp-panel { position: fixed; left: 62px; top: 230px; width: 330px; max-height: calc(100vh - 244px); overflow-y: auto; padding: 12px 14px;
  border-radius: 14px; display: none; z-index: 20; background: rgba(20, 24, 40, 0.93); color: #fff;
  font-family: system-ui, "Segoe UI", sans-serif; font-size: 13px; box-shadow: 0 4px 16px rgba(0,0,0,0.5); }
.pp-panel.open { display: block; }
.pp-panel h2 { margin: 0 0 2px; font-size: 16px; }
.pp-panel .pp-note { margin: 0 0 8px; font-size: 12px; opacity: 0.65; }
.pp-panel h3 { margin: 10px 0 2px; padding-top: 6px; border-top: 1px solid rgba(255,255,255,0.15); font-size: 12px; letter-spacing: 1px;
  text-transform: uppercase; font-weight: 600; opacity: 0.9; }
`;

const BUILT: PowerKind[] = ["surge", "darts"]; // power-ups with their own panel so far

export class PowerPanel {
  private col: HTMLDivElement;
  private panel: HTMLDivElement;
  private cards = new Map<string, HTMLButtonElement>();
  private open: string | null = null;
  private refreshers: (() => void)[] = [];
  private onLookChange: () => void;
  private onRestart: () => void;

  // onLookChange: called after an effect value changes (the game re-applies the look)
  // onRestart: called after the test targets change (the cars are rebuilt and the match starts over)
  constructor(onLookChange: () => void, onRestart: () => void) {
    this.onLookChange = onLookChange;
    this.onRestart = onRestart;
    const style = document.createElement("style");
    style.textContent = STYLE;
    document.head.appendChild(style);
    this.col = document.createElement("div");
    this.col.className = "pp-col";
    this.panel = document.createElement("div");
    this.panel.className = "pp-panel";

    const pick = this.card("pickup", "Pickup effect (all cards)");
    pick.innerHTML = `<span class="pp-glyph"><b>✦</b>PICKUP</span>`;
    for (const kind of Object.keys(POWERS) as PowerKind[]) {
      const c = this.card(kind, POWERS[kind].name + (BUILT.includes(kind) ? "" : " (not built yet)"));
      if (!BUILT.includes(kind)) c.classList.add("off");
      c.appendChild(document.createElement("img"));
    }
    document.body.append(this.col, this.panel);
    window.addEventListener("keydown", (e) => {
      if (e.code === "Escape" && this.open) this.show(null);
    });
    // Shown only in cyberpunk 7; the card art can change with the dev art switch
    const tick = () => {
      this.col.classList.toggle("show", settings.theme === "newblur");
      if (settings.theme !== "newblur" && this.open) this.show(null);
      if (this.open) this.refresh(); // values swap when the theme changes
      for (const [key, c] of this.cards) {
        const img = c.querySelector("img");
        if (img) {
          const src = cardImage(key as PowerKind);
          if (img.getAttribute("src") !== src) img.src = src;
        }
      }
    };
    tick();
    setInterval(tick, 500);
  }

  // Show the current values again (after a theme switch or a reset)
  refresh() {
    for (const r of this.refreshers) r();
  }

  private card(key: string, title: string) {
    const c = document.createElement("button");
    c.type = "button";
    c.className = "pp-card";
    c.title = title;
    c.tabIndex = -1;
    c.addEventListener("click", () => {
      this.show(this.open === key ? null : key);
      c.blur(); // hand the keyboard back to the game
    });
    this.cards.set(key, c);
    this.col.appendChild(c);
    return c;
  }

  private show(key: string | null) {
    this.open = key;
    for (const [k, c] of this.cards) c.classList.toggle("sel", k === key);
    this.panel.classList.toggle("open", key !== null);
    this.panel.innerHTML = "";
    this.refreshers = [];
    if (key === "pickup") this.buildPickup();
    else if (key === "surge") this.buildBoost();
    else if (key === "darts") this.buildDarts();
    else if (key) {
      this.panel.innerHTML = `<h2>${POWERS[key as PowerKind].name}</h2><p class="pp-note">Not built yet.</p>`;
    }
    this.refresh();
  }

  private buildPickup() {
    this.head("Pickup effect", "When any car takes any card. The same for every power-up, in that card's color.");
    const fs = (label: string, k: keyof PickupFxParams, min: number, max: number, step: number) =>
      this.fxSlider(label, () => pickupfx[k] as number, (v) => ((pickupfx as unknown as Record<string, number>)[k] = v), min, max, step);
    const ft = (label: string, k: keyof PickupFxParams) =>
      this.fxToggle(label, () => pickupfx[k] as boolean, (v) => ((pickupfx as unknown as Record<string, boolean>)[k] = v));
    this.section("Screen edge flash (you only)");
    ft("Screen edge flash", "edgeFlash");
    fs("Flash strength", "flashStrength", 0, 1, 0.05);
    fs("Flash fade time (s)", "flashTime", 0.1, 2, 0.05);
    fs("Flash reach from the edges (px)", "flashSize", 20, 500, 5);
    fs("Flash solid edge band (px)", "flashSpread", 0, 200, 2);
    this.section("Car tint");
    ft("Car tinted in the card color", "tintOn");
    fs("Tint amount", "tintAmount", 0, 1, 0.05);
    fs("Tint: how long (s)", "auraTime", 0.2, 3, 0.05);
    fs("Tint: flicker", "auraPulse", 0, 1, 0.05);
  }

  private buildBoost() {
    this.head("Boost", "E or R fires the selected boost card. Applies right away.");
    this.section("How it drives");
    const ss = (label: string, k: NumberSettingKey, step: number) => this.setting(label, k, step);
    ss("Peak speed (x top speed)", "c7BoostPeak", 0.05);
    ss("Burst time (s)", "c7BoostBurst", 0.05);
    ss("Burst strength (m/s²)", "c7BoostAccel", 5);
    ss("Fade time (s)", "c7BoostFade", 0.1);
    const bs = (label: string, k: keyof BoostFxParams, min: number, max: number, step: number) =>
      this.fxSlider(label, () => boostfx[k] as number, (v) => ((boostfx as unknown as Record<string, number>)[k] = v), min, max, step);
    const bt = (label: string, k: keyof BoostFxParams) =>
      this.fxToggle(label, () => boostfx[k] as boolean, (v) => ((boostfx as unknown as Record<string, boolean>)[k] = v));
    this.section("When you press E (you only)");
    bt("FOV kick", "fovOn");
    bs("FOV kick amount (deg)", "fovAmount", 0, 40, 0.5);
    bs("FOV kick: time to widen (s)", "fovIn", 0.01, 0.5, 0.01);
    bs("FOV kick: time back to normal (s)", "fovOut", 0.05, 2, 0.05);
    bt("Camera shake", "shakeOn");
    bs("Camera shake strength", "shakeAmount", 0, 3, 0.05);
    bs("Camera shake time (s)", "shakeTime", 0.05, 1.5, 0.05);
    bt("Flash from the middle to the edges", "waveOn");
    bs("Flash strength", "waveStrength", 0, 1, 0.05);
    bs("Flash time from the middle to the edges (s)", "waveTime", 0.1, 2, 0.05);
    bs("Flash reach from the edges at the end (px)", "waveSize", 20, 500, 5);
    bs("Flash solid edge band at the end (px)", "waveSpread", 0, 200, 2);
    this.section("Light trails while boosting");
    bt("Light trails from the tail lights", "trailOn");
    bs("Trail length (s of path)", "trailTime", 0.05, 1.5, 0.05);
    bs("Trail width (m)", "trailWidth", 0.01, 0.4, 0.01);
    bs("Trail glow at the sides (0 = sharp line only)", "trailGlow", 0, 1, 0.05);
    bs("Trail brightness", "trailStrength", 0, 4, 0.05);
    bs("Trail shows above this speed (m/s)", "trailMinSpeed", 0, 60, 1);
  }

  private buildDarts() {
    this.head("Darts", "A card holds a few darts, one per press: E forward, R backward. Applies right away.");
    const ss = (label: string, k: NumberSettingKey, step: number) => this.setting(label, k, step);
    this.section("Firing");
    ss("Darts per card", "c7DartShots", 1);
    ss("Time before the next dart (s)", "c7DartGap", 0.05);
    ss("Dart speed (m/s, plus your speed)", "c7DartSpeed", 5);
    ss("Range (m)", "c7DartRange", 5);
    this.select("Dart look", CHOICES.c7DartLook, () => settings.c7DartLook, (v) => (settings.c7DartLook = v));
    ss("Dart size (x, looks only)", "c7DartSize", 0.1);
    ss("Twin tails: single head before splitting (share of length)", "c7TwinHead", 0.05);
    ss("Twin tails: spiral turns along the tails", "c7TwinTurns", 0.1);
    ss("Twin tails: roll (turns per second)", "c7TwinRoll", 0.1);
    ss("Twin tails: spread (m)", "c7TwinSpread", 0.05);
    this.settingToggle("Aim where the camera looks (your darts)", () => settings.c7DartCamAim, (v) => (settings.c7DartCamAim = v));
    ss("Camera off: 0 = car's nose, 1 = way you travel", "c7DartAim", 0.05);
    this.section("When a dart hits (depends on the hit car)");
    ss("Speed lost on every hit (0..1)", "c7DartSlow", 0.05);
    ss("Shiver on every hit (s)", "c7DartShiver", 0.05);
    ss("Side hit: knocked sideways (m/s)", "c7DartKnock", 0.5);
    ss("Side hit spins out above (x top speed)", "c7DartFastSpin", 0.05);
    ss("Hit again within (s) = spin out", "c7DartStack", 0.1);
    ss("Spin-out: spin speed (rad/s)", "c7DartSpin", 0.5);
    ss("Spin-out: how long (s)", "c7DartSpinTime", 0.05);
    const note = document.createElement("p");
    note.className = "pp-note";
    note.textContent = "Also spun out: a car hit while drifting or in the air.";
    this.panel.appendChild(note);
    const ds = (label: string, k: keyof DartFxParams, min: number, max: number, step: number) =>
      this.fxSlider(label, () => dartfx[k] as number, (v) => ((dartfx as unknown as Record<string, number>)[k] = v), min, max, step);
    const dt = (label: string, k: keyof DartFxParams) =>
      this.fxToggle(label, () => dartfx[k] as boolean, (v) => ((dartfx as unknown as Record<string, boolean>)[k] = v));
    this.section("Effects: sparks (saved with the look)");
    dt("Sparks where a dart hits a car", "hitSparksOn");
    ds("How many (car hit)", "hitSparks", 0, 80, 1);
    dt("Sparks where a dart ends in the floor", "floorSparksOn");
    ds("How many (floor)", "floorSparks", 0, 60, 1);
    ds("Spark speed (m/s)", "sparkSpeed", 1, 40, 0.5);
    ds("Spark life (s)", "sparkLife", 0.05, 1.5, 0.05);
    ds("Spark width (m)", "sparkWidth", 0.01, 0.3, 0.01);
    ds("Spark streak length (s x speed)", "sparkStreak", 0, 0.1, 0.005);
    ds("Spark gravity (m/s²)", "sparkGravity", 0, 60, 1);
    ds("Spark brightness", "sparkBright", 0, 5, 0.1);
    this.section("Effects: when you fire (saved with the look)");
    dt("Muzzle flash at the nose", "flashOn");
    ds("Flash size (m)", "flashSize", 0.2, 6, 0.1);
    ds("Flash time (s)", "flashTime", 0.02, 0.4, 0.01);
    ds("Flash brightness", "flashBright", 0, 6, 0.1);
    dt("Recoil on the car (looks only)", "recoilOn");
    ds("Recoil kick back (m)", "recoilKick", 0, 1, 0.01);
    ds("Recoil nose up (deg)", "recoilTilt", 0, 10, 0.1);
    ds("Recoil time (s)", "recoilTime", 0.05, 0.8, 0.01);
    dt("Camera kick (you only)", "camKickOn");
    ds("Camera kick (m back)", "camKick", 0, 2, 0.05);
    ds("Camera kick time (s)", "camKickTime", 0.05, 0.8, 0.01);
    dt("Darts card pops on the HUD", "hudPopOn");
    this.section("Test targets (restarts the match)");
    const restart = (label: string, k: NumberSettingKey) => this.setting(label, k, 1, true);
    restart("Parked cars", "c7Dummies");
    restart("Slow drivers (never attack)", "c7Drivers");
    ss("Slow drivers' speed (x top speed)", "c7DriverSpeed", 0.05);
  }

  // A number from the game settings (saved with the settings). restart: rebuild the cars when it is let go.
  private setting(label: string, k: NumberSettingKey, step: number, restart = false) {
    this.slider(label, () => settings[k], (v) => {
      settings[k] = v;
      saveSettings();
    }, SETTING_LIMITS[k].min, SETTING_LIMITS[k].max, step, restart ? () => this.onRestart() : undefined);
  }

  private head(title: string, note: string) {
    const h = document.createElement("div");
    h.innerHTML = `<h2>${title}</h2><p class="pp-note">${note}</p>`;
    this.panel.appendChild(h);
  }

  private section(title: string) {
    const h = document.createElement("h3");
    h.textContent = title;
    this.panel.appendChild(h);
  }

  // Effect values live with the look (saved per theme by the appearance panel's save)
  private fxSlider(label: string, get: () => number, set: (v: number) => void, min: number, max: number, step: number) {
    this.slider(label, get, (v) => {
      set(v);
      saveVisualConfig();
      this.onLookChange();
    }, min, max, step);
  }

  // A pick-one from the game settings (saved with the settings)
  private select<T extends string>(label: string, options: readonly T[], get: () => T, set: (v: T) => void) {
    const row = this.row(label);
    const input = document.createElement("select");
    for (const o of options) {
      const opt = document.createElement("option");
      opt.value = opt.textContent = o;
      input.appendChild(opt);
    }
    input.addEventListener("change", () => {
      set(input.value as T);
      saveSettings();
      input.blur(); // so the keys keep driving the car
    });
    row.appendChild(input);
    this.refreshers.push(() => (input.value = get()));
  }

  // An on/off from the game settings (saved with the settings)
  private settingToggle(label: string, get: () => boolean, set: (v: boolean) => void) {
    const row = this.row(label);
    const input = document.createElement("input");
    input.type = "checkbox";
    input.addEventListener("change", () => {
      set(input.checked);
      saveSettings();
      input.blur();
    });
    row.appendChild(input);
    this.refreshers.push(() => (input.checked = get()));
  }

  private fxToggle(label: string, get: () => boolean, set: (v: boolean) => void) {
    const row = this.row(label);
    const input = document.createElement("input");
    input.type = "checkbox";
    input.addEventListener("change", () => {
      set(input.checked);
      saveVisualConfig();
      this.onLookChange();
      input.blur();
    });
    row.appendChild(input);
    this.refreshers.push(() => (input.checked = get()));
  }

  // Same rows as the appearance panel (its vp-row styles)
  private row(label: string) {
    const row = document.createElement("label");
    row.className = "vp-row";
    const text = document.createElement("span");
    text.className = "vp-label";
    text.textContent = label;
    row.appendChild(text);
    this.panel.appendChild(row);
    return row;
  }

  private slider(label: string, get: () => number, set: (v: number) => void, min: number, max: number, step: number, onDone?: () => void) {
    const row = this.row(label);
    const input = document.createElement("input");
    input.type = "range";
    input.min = String(min);
    input.max = String(max);
    input.step = String(step);
    const val = document.createElement("span");
    val.className = "vp-val";
    const shown = () => String(Math.round(get() * 1000) / 1000);
    input.addEventListener("input", () => {
      set(parseFloat(input.value));
      val.textContent = shown();
    });
    input.addEventListener("change", () => {
      input.blur(); // so the arrow keys keep driving the car
      onDone?.();
    });
    row.append(input, val);
    this.refreshers.push(() => {
      input.value = String(get());
      val.textContent = shown();
    });
  }
}
