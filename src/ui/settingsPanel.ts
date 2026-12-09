import {
  CHOICES,
  SETTING_LIMITS,
  resetSettings,
  saveSettings,
  settings,
  switchTheme,
  type ChoiceKey,
  type GameSettings,
  type NumberSettingKey,
} from "../game/settings";
import { modeFromUrl } from "../game/mode";
import { BUTTON_SIZES, OPACITY_MIN, STEER_MODES, getControlPrefs, resetControlHints, setControlPrefs } from "../game/controlPrefs";

// Blur mode shows only what applies to it (no timers, tiles, shrinking or lives)
const BLUR = modeFromUrl() === "blur";

const STYLE = `
.sp-gear { position: fixed; right: 14px; bottom: 14px; width: 44px; height: 44px; border-radius: 50%; border: 0; cursor: pointer;
  background: rgba(20, 24, 40, 0.7); color: #fff; font-size: 24px; line-height: 1; box-shadow: 0 2px 6px rgba(0,0,0,0.4); }
.sp-gear:hover { background: rgba(40, 48, 80, 0.85); }
.sp-panel { position: fixed; right: 14px; bottom: 68px; width: 320px; max-height: calc(100vh - 90px); overflow-y: auto; padding: 14px 16px; border-radius: 14px; display: none;
  background: rgba(20, 24, 40, 0.92); color: #fff; font-family: system-ui, "Segoe UI", sans-serif; font-size: 14px; box-shadow: 0 4px 16px rgba(0,0,0,0.5); }
.sp-panel.open { display: block; }
.sp-panel h2 { margin: 0 0 4px; font-size: 16px; }
.sp-panel h3 { margin: 12px 0 2px; font-size: 13px; letter-spacing: 1px; text-transform: uppercase; opacity: 0.85; }
.sp-panel .sp-note { margin: 0 0 6px; font-size: 12px; opacity: 0.65; }
.sp-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin: 7px 0; }
.sp-row input[type=number] { width: 70px; padding: 4px 6px; border-radius: 6px; border: 1px solid #556; background: #12152a; color: #fff; font-size: 14px; }
.sp-row select { padding: 4px 6px; border-radius: 6px; border: 1px solid #556; background: #12152a; color: #fff; font-size: 14px; }
.sp-row input[type=checkbox] { width: 20px; height: 20px; }
.sp-row .sp-unit { display: inline-block; width: 14px; opacity: 0.6; font-size: 12px; margin-left: 4px; }
@media (pointer: coarse) { .sp-gear { top: 14px; bottom: auto; } .sp-panel { top: 66px; bottom: auto; max-height: calc(100vh - 80px); width: 300px; } }
.sp-gear, .sp-panel { z-index: 20; }
.sp-sep { height: 1px; background: rgba(255,255,255,0.15); margin: 10px 0; }
.sp-reset { width: 100%; margin-top: 6px; padding: 7px; border: 0; border-radius: 8px; cursor: pointer; background: #3b4266; color: #fff; font-size: 13px; }
.sp-reset:hover { background: #4b5486; }
`;

interface Field {
  key: NumberSettingKey;
  label: string;
  step: number;
  unit: string;
  integer?: boolean;
}

// Timer fields apply as you type. Platform fields rebuild the platform, so they apply when you press
// Enter or click away from the box (not on every keystroke).
const TIMER_FIELDS: Field[] = [
  { key: "roamTime", label: "Get ready time", step: 0.5, unit: "s" },
  { key: "firstRoundTime", label: "Get to color time, round 1", step: 0.5, unit: "s" },
  { key: "timeStep", label: "Get to color time shrinks by", step: 0.5, unit: "s" },
  { key: "minRoundTime", label: "Shortest get to color time", step: 0.5, unit: "s" },
  { key: "resultPause", label: "Pause after tiles vanish", step: 0.5, unit: "s" },
];
// Shrinking applies from the next round, no restart needed
const SHRINK_FIELDS: Field[] = [
  { key: "roundsPerRing", label: "Rounds per ring that falls", step: 1, unit: "", integer: true },
];
// Bots: the count restarts the match, the skill applies live
const BOT_FIELDS: Field[] = [
  { key: "botCount", label: "Bot cars", step: 1, unit: "", integer: true },
  { key: "botSkill", label: "Bot skill (1 clumsy - 10 sharp)", step: 1, unit: "", integer: true },
  { key: "botMix", label: "Bot mix (0 clumsy, 1 mixed, 2 sharp)", step: 1, unit: "", integer: true },
];
// Driving applies live
const DRIVE_FIELDS: Field[] = [
  { key: "reverseDelay", label: "Reverse delay after stopping", step: 0.1, unit: "s" },
  { key: "carScale", label: "Car scale (1 = default size)", step: 0.1, unit: "x" },
  { key: "coastSteerSpeed", label: "Coasting: full steering only above", step: 1, unit: "m/s" },
  { key: "coastBrake", label: "Coasting: extra slowdown", step: 0.5, unit: "m/s²" },
  { key: "edgeSupport", label: "Edge: share of car on tiles to stay up", step: 0.05, unit: "" },
  { key: "edgePull", label: "Edge: slide toward the void", step: 2, unit: "m/s²" },
];
const COLLISION_FIELDS: Field[] = [
  { key: "bumpStrength", label: "Bump push strength", step: 1, unit: "m/s" },
];
// Blur mode only. The size rebuilds the platform; the others apply live.
const BLUR_FIELDS: Field[] = [
  { key: "blurSize", label: "Platform size (across)", step: 10, unit: "m" },
  { key: "blurSpawnRadius", label: "Drop-in area around the middle", step: 5, unit: "m" },
  { key: "blurRespawnDelay", label: "Respawn delay after a fall", step: 0.1, unit: "s" },
  { key: "blurBotSpeed", label: "Bot cruise speed (share of top speed)", step: 0.05, unit: "" },
];
// Clear platform outline (used while "Clear platform" is on). Apply live.
const OUTLINE_FIELDS: Field[] = [
  { key: "blurOutlineBrightness", label: "Outline brightness", step: 0.1, unit: "" },
  { key: "blurOutlineWidth", label: "Outline line width", step: 0.05, unit: "m" },
  { key: "blurOutlineGlow", label: "Outline glow reach (inward)", step: 0.5, unit: "m" },
  { key: "blurOutlineGlowStrength", label: "Outline glow strength (0 = line only)", step: 0.05, unit: "" },
  { key: "blurOutlinePulse", label: "Outline pulse (0 = steady)", step: 0.05, unit: "" },
  { key: "blurSurfaceHaze", label: "Surface haze (0 = invisible)", step: 0.02, unit: "" },
  { key: "blurBowlGuides", label: "Bowl guide lines (lip + height rings)", step: 0.05, unit: "" },
];

// Blur power-up combat (docs/mechanics/07_blur_combat.md). Match time and pickup count apply from the next match.
const COMBAT_FIELDS: Field[] = [
  { key: "blurMatchTime", label: "Match length (next match)", step: 10, unit: "s" },
  { key: "blurPickupCount", label: "Pickups on the glass (next match)", step: 1, unit: "", integer: true },
  { key: "blurPickupRespawn", label: "Pickup comes back after", step: 0.5, unit: "s" },
  { key: "blurDamage", label: "Damage multiplier", step: 0.1, unit: "x" },
  { key: "blurKnock", label: "Knock-back multiplier", step: 0.1, unit: "x" },
  { key: "blurPickupSize", label: "Pickup card size (also how close to take it)", step: 0.1, unit: "x" },
];
// Cyberpunk 7 boost (only shown in cyberpunk 7). Live.
// Look of the pickup cards: live, saved per Blur theme
const CARD_FIELDS: Field[] = [
  { key: "blurCardFloat", label: "Card height above the floor", step: 0.25, unit: "m" },
  { key: "blurCardWidth", label: "Card width stretch (side to side)", step: 0.05, unit: "x" },
  { key: "blurCardTall", label: "Card height stretch (up and down)", step: 0.05, unit: "x" },
  { key: "blurCardBright", label: "Card brightness", step: 0.1, unit: "x" },
  { key: "blurCardOpacity", label: "Card opacity (0 clear .. 1 solid)", step: 0.05, unit: "" },
  { key: "blurCardBob", label: "Card bob up and down", step: 0.05, unit: "m" },
  { key: "blurCardSway", label: "Card sway", step: 0.1, unit: "x" },
];
// Bowl platform sizes (Platform shape = bowl). Rebuild the platform and restart.
const BOWL_FIELDS: Field[] = [
  { key: "blurBowlTrack", label: "Bowl: flat track width", step: 1, unit: "m" },
  { key: "blurBowlDepth", label: "Bowl: track height above the floor", step: 1, unit: "m" },
  { key: "blurBowlFloor", label: "Bowl: flat bottom radius", step: 1, unit: "m" },
];
// Theme choices in Blur mode: only the themes with the synthwave mountains
const BLUR_THEMES = ["cyberpunk3", "cyberpunk4", "cyberpunk5", "cyberpunk6", "newblur"];
// Names shown in the drop-downs when they differ from the stored value
const OPTION_LABELS: Record<string, string> = { newblur: "cyberpunk7" }; // shown name; the id stays "newblur" so saves are kept

const PLATFORM_FIELDS: Field[] = [
  { key: "gridSize", label: "Grid size (tiles per side)", step: 1, unit: "", integer: true },
  { key: "tileSize", label: "Tile size", step: 1, unit: "m" },
  { key: "colorCount", label: "Number of tile colors", step: 1, unit: "", integer: true },
  { key: "targetTiles", label: "Tiles of the called color", step: 1, unit: "", integer: true },
];

// A gear button (bottom right) that opens a panel for tuning the timers and the platform.
export class SettingsPanel {
  private panel: HTMLDivElement;
  private inputs = new Map<NumberSettingKey, HTMLInputElement>();
  // Tile-mode only controls: not created in Blur mode
  private showTimerBox?: HTMLInputElement;
  private shrinkBox?: HTMLInputElement;
  private collisionsBox!: HTMLInputElement;
  private knockBox!: HTMLInputElement;
  private slowBox!: HTMLInputElement;
  private botRespawnBox?: HTMLInputElement;
  private clearBox?: HTMLInputElement;
  private outlineColor?: HTMLInputElement;
  private onShowTimerChange: (show: boolean) => void;
  private onPlatformChange: () => void;
  private onVisualChange: () => void;
  private selects = new Map<ChoiceKey, HTMLSelectElement>();
  private shadowsBox!: HTMLInputElement;
  // Blur: rows hidden while the cyberpunk 7 theme is picked (it has no combat and no bots)
  private combatRows: Element[] = [];
  // Blur: rows only shown while cyberpunk 7 is picked (its own power-ups)
  private c7Rows: Element[] = [];

  // Runs `build` and remembers the rows it added, so they can be hidden for cyberpunk 7
  private combatOnly(build: () => void) {
    const before = this.panel.children.length;
    build();
    this.combatRows.push(...Array.from(this.panel.children).slice(before));
  }

  constructor(onShowTimerChange: (show: boolean) => void, onPlatformChange: () => void, onVisualChange: () => void) {
    this.onVisualChange = onVisualChange;
    this.onShowTimerChange = onShowTimerChange;
    this.onPlatformChange = onPlatformChange;

    const style = document.createElement("style");
    style.textContent = STYLE;
    document.head.appendChild(style);

    const gear = document.createElement("button");
    gear.className = "sp-gear";
    gear.type = "button";
    gear.textContent = "⚙";
    gear.title = "Settings";
    gear.tabIndex = -1; // keep Space/Enter for driving, not for pressing this button

    this.panel = document.createElement("div");
    this.panel.className = "sp-panel";
    this.panel.innerHTML = `<h2>Settings${BLUR ? " - Blur" : " - Color Tiles"}</h2>
      <p class="sp-note">Saved in this browser, separately for each mode.</p>`;

    if (BLUR) {
      const blurTitle = document.createElement("div");
      blurTitle.innerHTML = `<h3>Blur platform</h3>
        <p class="sp-note">Shape, size and the bowl fields rebuild the platform and restart (press Enter or click away). The rest apply right away. Bowl: the size is its diameter.</p>`;
      this.panel.appendChild(blurTitle);
      this.addSelect("blurShape", "Platform shape", false, undefined, () => this.onPlatformChange());
      for (const f of BLUR_FIELDS) this.addField(f, f.key === "blurSize");
      for (const f of BOWL_FIELDS) this.addField(f, true);
      this.addOutline();
      const combatTitle = document.createElement("div");
      combatTitle.innerHTML = `<div class="sp-sep"></div><h3>Power-ups</h3>
        <p class="sp-note">E fire, R fire back, Q next slot. Pause menu: Restart to start a new match.</p>`;
      this.panel.appendChild(combatTitle);
      // Cyberpunk 7 (power-ups step 1) only has the pickups: the fight settings are hidden there
      const pickupKeys = ["blurPickupCount", "blurPickupRespawn", "blurPickupSize"];
      for (const f of COMBAT_FIELDS) {
        if (pickupKeys.includes(f.key)) this.addField(f, false);
        else this.combatOnly(() => this.addField(f, false));
      }
      const cardTitle = document.createElement("div");
      cardTitle.innerHTML = `<div class="sp-sep"></div><h3>Pickup cards</h3>
        <p class="sp-note">How the cards look. Apply right away; each theme keeps its own.</p>`;
      this.panel.appendChild(cardTitle);
      for (const f of CARD_FIELDS) this.addField(f, false);
      // Dev server only: try local reference images on the cards (dev-art/, git-ignored, never shipped)
      if (import.meta.env.DEV) this.addSelect("blurCardArt", "Pickup card art (dev only)", false);
    } else this.addTimers();

    const lookTitle = document.createElement("div");
    lookTitle.innerHTML = `<div class="sp-sep"></div><h3>Look</h3>
      <p class="sp-note">${BLUR ? "Theme, time of day and car shapes" : "Theme, time of day, tile colors and car shapes"}. Applies right away.</p>`;
    this.panel.appendChild(lookTitle);
    if (BLUR) {
      // Each Blur theme keeps its own platform settings: swap them, then rebuild the platform for the new theme
      this.addSelect("theme", "Theme", false, BLUR_THEMES, undefined, (value) => {
        switchTheme(value as GameSettings["theme"]);
        this.refresh();
        this.onPlatformChange();
        this.onVisualChange();
      });
    } else {
      this.addSelect("theme", "Theme", true, CHOICES.theme.filter((t) => t !== "newblur"));
    }
    this.addSelect("timeOfDay", "Time of day");
    if (!BLUR) this.addSelect("tilePalette", "Tile colors");
    this.addSelect("carShape", "Car shapes");
    this.buildRest(gear);
  }

  // Blur: the clear-platform switch and its outline color and values
  private addOutline() {
    const title = document.createElement("div");
    title.innerHTML = `<div class="sp-sep"></div><h3>Platform look</h3>
      <p class="sp-note">Clear = fully see-through, only the edge outline. Off = the tinted glass with grid lines (tuned in the visual panel 🎨). Applies right away.</p>`;
    this.panel.appendChild(title);
    const row = document.createElement("label");
    row.className = "sp-row";
    const text = document.createElement("span");
    text.textContent = "Clear platform (outline only)";
    this.clearBox = document.createElement("input");
    this.clearBox.type = "checkbox";
    this.clearBox.addEventListener("change", () => {
      settings.blurClearPlatform = this.clearBox!.checked;
      saveSettings();
      this.clearBox!.blur(); // so Space doesn't toggle the box while driving
    });
    row.append(text, this.clearBox);
    this.panel.appendChild(row);

    const colorRow = document.createElement("label");
    colorRow.className = "sp-row";
    const colorText = document.createElement("span");
    colorText.textContent = "Outline color";
    this.outlineColor = document.createElement("input");
    this.outlineColor.type = "color";
    this.outlineColor.addEventListener("input", () => {
      settings.blurOutlineColor = parseInt(this.outlineColor!.value.slice(1), 16);
      saveSettings();
    });
    this.outlineColor.addEventListener("change", () => this.outlineColor!.blur());
    colorRow.append(colorText, this.outlineColor);
    this.panel.appendChild(colorRow);
    for (const f of OUTLINE_FIELDS) this.addField(f, false);
  }

  // Color Tiles: the round timers and the on-screen timer switch
  private addTimers() {
    const title = document.createElement("div");
    title.innerHTML = `<h3>Timers</h3><p class="sp-note">Apply to the next round or roam.</p>`;
    this.panel.appendChild(title);
    for (const f of TIMER_FIELDS) this.addField(f, false);

    const timerRow = document.createElement("label");
    timerRow.className = "sp-row";
    const timerText = document.createElement("span");
    timerText.textContent = "Show timer on screen";
    this.showTimerBox = document.createElement("input");
    this.showTimerBox.type = "checkbox";
    this.showTimerBox.addEventListener("change", () => {
      settings.showTimer = this.showTimerBox!.checked;
      saveSettings();
      this.onShowTimerChange(settings.showTimer);
      this.showTimerBox!.blur(); // so Space doesn't toggle the box while driving
    });
    timerRow.append(timerText, this.showTimerBox);
    this.panel.appendChild(timerRow);
  }

  // Everything after the Look drop-downs
  private buildRest(gear: HTMLButtonElement) {
    const shadowRow = document.createElement("label");
    shadowRow.className = "sp-row";
    const shadowText = document.createElement("span");
    shadowText.textContent = "Shadows";
    this.shadowsBox = document.createElement("input");
    this.shadowsBox.type = "checkbox";
    this.shadowsBox.addEventListener("change", () => {
      settings.shadows = this.shadowsBox.checked;
      saveSettings();
      this.onVisualChange();
      this.shadowsBox.blur();
    });
    shadowRow.append(shadowText, this.shadowsBox);
    this.panel.appendChild(shadowRow);

    const touchTitle = document.createElement("div");
    touchTitle.innerHTML = `<div class="sp-sep"></div><h3>Touch controls</h3>
      <p class="sp-note">On-screen buttons for phones. "on" shows them on desktop too, for testing.</p>`;
    this.panel.appendChild(touchTitle);
    this.addSelect("touchControls", "Show controls", false);
    this.addSelect("touchPedals", "Pedals (dev only)", false);
    this.addControlPrefs();

    const camTitle = document.createElement("div");
    camTitle.innerHTML = `<div class="sp-sep"></div><h3>Camera</h3>
      <p class="sp-note">What the camera does while you have no car. Orbit = slow circle around the platform. Applies right away.</p>`;
    this.panel.appendChild(camTitle);
    this.addSelect("fallenCamera", "After a fall (waiting to respawn)", false);
    if (!BLUR) this.addSelect("eliminatedCamera", "When eliminated", false); // Blur has no lives yet

    const driveTitle = document.createElement("div");
    driveTitle.innerHTML = `<div class="sp-sep"></div><h3>Driving</h3>
      <p class="sp-note">S brakes first, then reverses after this delay. Applies right away.</p>`;
    this.panel.appendChild(driveTitle);
    for (const f of DRIVE_FIELDS) {
      // Blur has no tiles: the same rule applies at the glass platform's edge
      const label = BLUR ? f.label.replace("share of car on tiles", "share of car on the platform") : f.label;
      this.addField({ ...f, label }, false);
    }

    const collTitle = document.createElement("div");
    collTitle.innerHTML = `<div class="sp-sep"></div><h3>Collisions</h3>
      <p class="sp-note">Cars bump each other. Off = they drive through each other. Applies right away.</p>`;
    this.panel.appendChild(collTitle);
    const collRow = document.createElement("label");
    collRow.className = "sp-row";
    const collText = document.createElement("span");
    collText.textContent = "Car collisions";
    this.collisionsBox = document.createElement("input");
    this.collisionsBox.type = "checkbox";
    this.collisionsBox.addEventListener("change", () => {
      settings.collisions = this.collisionsBox.checked;
      saveSettings();
      this.collisionsBox.blur(); // so Space doesn't toggle the box while driving
    });
    collRow.append(collText, this.collisionsBox);
    this.panel.appendChild(collRow);

    const knockRow = document.createElement("label");
    knockRow.className = "sp-row";
    const knockText = document.createElement("span");
    knockText.textContent = "Falling cars knock others";
    knockRow.title = "A car tumbling off an edge hits and shoves cars still driving. Off = it passes through them. Applies right away.";
    this.knockBox = document.createElement("input");
    this.knockBox.type = "checkbox";
    this.knockBox.addEventListener("change", () => {
      settings.knockOffCars = this.knockBox.checked;
      saveSettings();
      this.knockBox.blur();
    });
    knockRow.append(knockText, this.knockBox);
    this.panel.appendChild(knockRow);

    const slowRow = document.createElement("label");
    slowRow.className = "sp-row";
    const slowText = document.createElement("span");
    slowText.textContent = "Slow-mo when a car falls";
    this.slowBox = document.createElement("input");
    this.slowBox.type = "checkbox";
    this.slowBox.addEventListener("change", () => {
      settings.slowMo = this.slowBox.checked;
      saveSettings();
      this.slowBox.blur();
    });
    slowRow.append(slowText, this.slowBox);
    this.panel.appendChild(slowRow);    for (const f of COLLISION_FIELDS) this.addField(f, false);

    if (!BLUR) this.addTilePlatform();
    if (BLUR) this.combatOnly(() => this.addBots());
    else this.addBots();
    if (!BLUR) this.addShrinking();
    this.addReset(gear);
  }

  // Color Tiles: grid size, tile size, colors, target tiles
  private addTilePlatform() {
    const platformTitle = document.createElement("div");
    platformTitle.innerHTML = `<div class="sp-sep"></div><h3>Platform</h3>
      <p class="sp-note">Changing these rebuilds the platform and restarts the match. Press Enter or click away to apply.</p>`;
    this.panel.appendChild(platformTitle);

    for (const f of PLATFORM_FIELDS) this.addField(f, true);
  }

  private addBots() {
    const botTitle = document.createElement("div");
    botTitle.innerHTML = `<div class="sp-sep"></div><h3>Bots</h3>
      <p class="sp-note">Bot count restarts the match. ${BLUR ? "Skill and mix apply right away." : "Skill applies from the next round."}</p>`;
    this.panel.appendChild(botTitle);
    for (const f of BOT_FIELDS) this.addField(f, f.key === "botCount");
    if (BLUR) return; // no lives in Blur yet, so no bot respawn switch
    const botRespawnRow = document.createElement("label");
    botRespawnRow.className = "sp-row";
    const botRespawnText = document.createElement("span");
    botRespawnText.textContent = "Bots respawn";
    botRespawnRow.title = "Off = a bot that falls is out immediately, whatever lives it has left. Applies right away.";
    this.botRespawnBox = document.createElement("input");
    this.botRespawnBox.type = "checkbox";
    this.botRespawnBox.addEventListener("change", () => {
      settings.botRespawn = this.botRespawnBox!.checked;
      saveSettings();
      this.botRespawnBox!.blur();
    });
    botRespawnRow.append(botRespawnText, this.botRespawnBox);
    this.panel.appendChild(botRespawnRow);
  }

  // Color Tiles: the outer ring falling
  private addShrinking() {
    const shrinkTitle = document.createElement("div");
    shrinkTitle.innerHTML = `<div class="sp-sep"></div><h3>Shrinking</h3>
      <p class="sp-note">The outer ring of tiles falls when a round ends. Applies from the next round.</p>`;
    this.panel.appendChild(shrinkTitle);

    const shrinkRow = document.createElement("label");
    shrinkRow.className = "sp-row";
    const shrinkText = document.createElement("span");
    shrinkText.textContent = "Platform shrinks";
    this.shrinkBox = document.createElement("input");
    this.shrinkBox.type = "checkbox";
    this.shrinkBox.addEventListener("change", () => {
      settings.shrinking = this.shrinkBox!.checked;
      saveSettings();
      this.shrinkBox!.blur();
    });
    shrinkRow.append(shrinkText, this.shrinkBox);
    this.panel.appendChild(shrinkRow);
    for (const f of SHRINK_FIELDS) this.addField(f, false);
  }

  private addReset(gear: HTMLButtonElement) {

    const reset = document.createElement("button");
    reset.className = "sp-reset";
    reset.type = "button";
    reset.tabIndex = -1;
    reset.textContent = "Reset all to defaults";
    reset.addEventListener("click", () => {
      resetSettings();
      this.refresh();
      this.onShowTimerChange(settings.showTimer);
      this.onPlatformChange();
      this.onVisualChange();
      reset.blur();
    });
    this.panel.appendChild(reset);

    gear.addEventListener("click", () => {
      this.panel.classList.toggle("open");
      if (this.panel.classList.contains("open")) this.refresh();
      gear.blur(); // hand the keyboard back to the game
    });

    document.body.append(gear, this.panel);
    this.refresh();
  }

  // The player's own control choices (saved per device in controlPrefs.ts, also in the release build). The real
  // Settings screen (P5) uses the same API; these rows are here for testing until then.
  private addControlPrefs() {
    const row = (label: string, input: HTMLElement) => {
      const r = document.createElement("label");
      r.className = "sp-row";
      const t = document.createElement("span");
      t.textContent = label;
      r.append(t, input);
      this.panel.appendChild(r);
    };
    const select = <T extends string>(label: string, options: readonly T[], get: () => T, set: (v: T) => void) => {
      const sel = document.createElement("select");
      for (const o of options) sel.add(new Option(o, o));
      sel.value = get();
      sel.addEventListener("change", () => {
        set(sel.value as T);
        sel.blur();
      });
      row(label, sel);
    };
    const check = (label: string, get: () => boolean, set: (v: boolean) => void) => {
      const box = document.createElement("input");
      box.type = "checkbox";
      box.checked = get();
      box.addEventListener("change", () => {
        set(box.checked);
        box.blur();
      });
      row(label, box);
    };
    const p = getControlPrefs;
    select("Steering", STEER_MODES, () => p().steer, (steer) => setControlPrefs({ steer }));
    select("Button size", BUTTON_SIZES, () => p().size, (size) => setControlPrefs({ size }));
    const opacity = document.createElement("input");
    opacity.type = "range";
    opacity.min = String(OPACITY_MIN);
    opacity.max = "1";
    opacity.step = "0.05";
    opacity.value = String(p().opacity);
    opacity.addEventListener("input", () => setControlPrefs({ opacity: Number(opacity.value) }));
    row("Button opacity", opacity);
    check("Left-handed (mirror)", () => p().leftHanded, (leftHanded) => setControlPrefs({ leftHanded }));
    check("Vibration on press", () => p().vibration, (vibration) => setControlPrefs({ vibration }));
    const hints = document.createElement("button");
    hints.type = "button";
    hints.className = "sp-reset";
    hints.textContent = "Show the first-match hints again";
    hints.addEventListener("click", () => {
      resetControlHints();
      hints.blur();
    });
    this.panel.appendChild(hints);
  }

  // `only`: limit the options to these (Blur mode only offers the themes with mountains)
  // `apply`: handle the change yourself instead of writing the setting (used for the theme switch)
  private addSelect(key: ChoiceKey, label: string, notify = true, only?: readonly string[], onChange?: () => void, apply?: (value: string) => void) {
    const row = document.createElement("label");
    row.className = "sp-row";
    const text = document.createElement("span");
    text.textContent = label;
    const select = document.createElement("select");
    for (const option of CHOICES[key]) {
      if (only && !only.includes(option)) continue;
      const o = document.createElement("option");
      o.value = option;
      o.textContent = OPTION_LABELS[option] ?? option;
      select.appendChild(o);
    }
    select.addEventListener("change", () => {
      if (apply) {
        apply(select.value);
        select.blur();
        return;
      }
      (settings as unknown as Record<string, string>)[key] = select.value;
      saveSettings();
      if (notify) this.onVisualChange();
      onChange?.();
      select.blur(); // hand the keyboard back to the game
    });
    row.append(text, select);
    this.panel.appendChild(row);
    this.selects.set(key, select);
  }

  private addField(f: Field, rebuildsPlatform: boolean) {
    const row = document.createElement("label");
    row.className = "sp-row";
    const text = document.createElement("span");
    text.textContent = f.label;
    const right = document.createElement("span");
    const input = document.createElement("input");
    input.type = "number";
    input.step = String(f.step);
    input.min = String(SETTING_LIMITS[f.key].min);
    input.max = String(SETTING_LIMITS[f.key].max);

    if (rebuildsPlatform) {
      // Apply when the box is committed (Enter, click away, or the arrow buttons)
      input.addEventListener("change", () => {
        if (this.commit(f, input)) this.onPlatformChange();
        this.refresh();
      });
      input.addEventListener("keydown", (e) => {
        if (e.key === "Enter") input.blur();
      });
    } else {
      input.addEventListener("input", () => this.commit(f, input)); // live as you type
      input.addEventListener("change", () => this.refresh()); // snap a bad value back into range
    }

    const unit = document.createElement("span");
    unit.className = "sp-unit";
    unit.textContent = f.unit;
    right.append(input, unit);
    row.append(text, right);
    this.panel.appendChild(row);
    this.inputs.set(f.key, input);
  }

  // Take what is typed, if it is a valid number in range. Returns true if the setting changed.
  private commit(f: Field, input: HTMLInputElement) {
    let value = parseFloat(input.value);
    if (!Number.isFinite(value)) return false; // an empty or half-typed box is left alone
    if (f.integer) value = Math.round(value);
    const { min, max } = SETTING_LIMITS[f.key];
    if (value < min || value > max) return false;
    if (settings[f.key] === value) return false;
    settings[f.key] = value;
    saveSettings();
    return true;
  }

  // Show the current settings in the boxes
  private refresh() {
    for (const [key, input] of this.inputs) input.value = String(settings[key]);
    if (this.showTimerBox) this.showTimerBox.checked = settings.showTimer;
    if (this.shrinkBox) this.shrinkBox.checked = settings.shrinking;    this.collisionsBox.checked = settings.collisions;
    this.knockBox.checked = settings.knockOffCars;
    this.slowBox.checked = settings.slowMo;
    if (this.botRespawnBox) this.botRespawnBox.checked = settings.botRespawn;
    if (this.clearBox) this.clearBox.checked = settings.blurClearPlatform;
    if (this.outlineColor) this.outlineColor.value = "#" + settings.blurOutlineColor.toString(16).padStart(6, "0");    this.shadowsBox.checked = settings.shadows;
    for (const [key, select] of this.selects) select.value = settings[key];
    const plain = settings.theme === "newblur"; // cyberpunk 7: no power-ups, no bots
    for (const row of this.combatRows) (row as HTMLElement).style.display = plain ? "none" : "";
    for (const row of this.c7Rows) (row as HTMLElement).style.display = plain ? "" : "none";
  }
}
