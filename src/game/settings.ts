// Tunable game settings, edited live from the settings panel (src/ui/settingsPanel.ts).
// No Three.js or DOM code here except the localStorage save, which is wrapped in try/catch.
import { RELEASE } from "../build";
import { RELEASE_SETTINGS } from "../releaseConfig";
import { readModeSave, storageKey } from "./mode";

export interface RoundSettings {
  roamTime: number; // "get ready": s of free driving between rounds
  firstRoundTime: number; // "get to color": s to reach a target tile in round 1
  timeStep: number; // s taken off the timer each round
  minRoundTime: number; // s: the timer never goes below this
  resultPause: number; // s to watch the tiles vanish before the roam starts
  targetTiles: number; // tiles of the called color on the platform
  shrinking: boolean; // the outer ring of tiles falls for good as the match goes on
  roundsPerRing: number; // rounds between one ring falling and the next (director off only)
  // The difficulty director (docs/mechanics/04_rounds.md). Off = the fixed rules above.
  director: boolean;
  shrinkEveryRound: boolean; // experiment: a ring falls after every round (ignores the car-count rule and spacing)
  startCoverage: number; // share of the platform's tiles that are the called color at pressure 0
  minCoverage: number; // ... the lowest it goes
  levelTimeStep: number; // s taken off the countdown per pressure level
  expectedFalls: number; // share of cars that should fall per round; fewer than this = too easy
  heavyFalls: number; // share of cars falling that counts as a brutal round
  forceShrinkAfter: number; // a ring falls after this many rounds without one, whatever the car count
  suddenDeathAt: number; // with this many cars or fewer left, the next fall eliminates
}

// Changing these rebuilds the platform and restarts the match
export interface PlatformSettings {
  gridSize: number; // tiles per side
  tileSize: number; // meters
  colorCount: number; // different tile colors in play
}

// botCount restarts the match; botSkill is read live
export interface MatchSettings {
  botCount: number; // computer cars next to you (0 = drive alone)
  botSkill: number; // 1 (clumsy, slow to react) .. 10 (sharp)
  botMix: number; // 0 mostly clumsy bots, 1 mixed, 2 mostly sharp (applies live)
  botRespawn: boolean; // off = a bot's first fall eliminates it (applies live)
}

// Read live by CarController
export interface DriveSettings {
  reverseDelay: number; // s: after stopping, S must be held this long before the car reverses
  bumpStrength: number; // m/s: extra push apart when cars bump (only used when collisions are on)
  coastSteerSpeed: number; // m/s: while coasting (no W), steering only reaches full strength at this speed (3 = as strong as with W)
  coastBrake: number; // m/s^2: extra steady slowdown while coasting (0 = only the gentle rolling drag)
  edgeSupport: number; // fraction of the car that must be over tiles to stand (0.5 = falls at half; higher = less hang time)
  edgePull: number; // m/s^2 slide toward the void at full overhang (0 = none; higher = hanging at the edge slips off sooner)
  carScale: number; // size multiplier for every car: model, collider and footprint (1 = 1 x 2 m)
}

// Blur mode only (docs/mechanics/06_blur_mode.md). Size rebuilds the platform; the rest apply live.
export interface BlurSettings {
  blurSize: number; // m across the glass platform (the mountains start at 2 x mountainDistance across)
  blurRespawnDelay: number; // s after a fall before the car drops back in
  blurSpawnRadius: number; // m around the middle where cars drop in
  blurBotSpeed: number; // bots cruise at this share of top speed (skill adds a little on top)
  // Clear platform: fully see-through, only the edge outline shows (off = the tinted glass with grid lines)
  blurOutlineColor: number; // 0xRRGGBB
  blurOutlineBrightness: number;
  blurOutlineWidth: number; // m, the solid line at the very edge
  blurOutlineGlow: number; // m, how far the glow reaches in from the edge
  blurOutlineGlowStrength: number; // 0 = no glow, just the line
  blurOutlinePulse: number; // 0 = steady, 1 = strong slow pulse
  blurSurfaceHaze: number; // 0 = the surface is invisible, higher = a faint hint of glass
  // Bowl platform (Platform shape = bowl). The outer radius is half of blurSize. Rebuild + restart.
  blurBowlTrack: number; // m, width of the flat ring track around the edge
  blurBowlDepth: number; // m, how high the track sits above the bowl floor
  blurBowlFloor: number; // m, radius of the flat bottom
  blurBowlGuides: number; // brightness of the lip line and height rings in the clear look (0 = none)
  // Power-up combat (docs/mechanics/07_blur_combat.md)
  blurMatchTime: number; // s per match; most points when it runs out wins (restart to apply)
  blurPickupCount: number; // pickups on the glass (restart to apply)
  blurPickupRespawn: number; // s before a taken pickup comes back
  blurDamage: number; // multiplier on all power-up damage
  blurKnock: number; // multiplier on all power-up knock-backs
  blurPickupSize: number; // size of the pickup cards (and how close you must drive to take one)
  // Cyberpunk 7 boost (docs/mechanics/08_c7_powerups.md)
  c7BoostPeak: number; // peak speed as a multiple of top speed
  c7BoostBurst: number; // s of hard push
  c7BoostAccel: number; // m/s^2 of the push
  c7BoostFade: number; // s for the extra speed to ease back to normal
  // Cyberpunk 7 darts (power-up panel)
  c7DartShots: number; // darts per card (one per press)
  c7DartGap: number; // s before the next dart can be fired
  c7DartSpeed: number; // m/s of the dart (plus the shooter's speed)
  c7DartRange: number; // m a dart flies before it is gone
  c7DartSize: number; // x the plain dart model (0.18 x 0.18 x 1.3 m); looks only, the hit area doesn't change
  c7DartAim: number;
  c7TwinTurns: number; // twin tails look: turns of the spiral along the tails
  c7TwinRoll: number; // twin tails look: turns per second the spiral rolls
  c7TwinSpread: number; // twin tails look: m from the flight line to each tail
  c7TwinHead: number; // twin tails look: share of the length that stays one single head before splitting // 0 = fired along the car's nose, 1 = along the way the car is travelling
  c7DartSlow: number; // 0..1: share of its forward speed a hit car loses
  c7DartShiver: number; // s the hit car shivers (every hit)
  c7DartKnock: number; // m/s a side hit knocks the car sideways
  c7DartSpin: number; // rad/s the car spins at when a hit spins it out
  c7DartSpinTime: number; // s a spin-out lasts (no control, little grip)
  c7DartStack: number; // s: a second hit within this time always spins the car out
  c7DartFastSpin: number; // x top speed: above this a side hit spins the car out instead of knocking it
  // Cyberpunk 7 test targets (until bots are added)
  c7Dummies: number; // parked cars
  c7Drivers: number; // cars slowly driving around, never attacking
  c7DriverSpeed: number; // share of top speed they cruise at
  // Look of the pickup cards (live; each Blur theme keeps its own)
  blurCardFloat: number; // m from the floor to the card's middle, at card size 1
  blurCardWidth: number; // width stretch (1 = the art's own shape)
  blurCardTall: number; // height stretch, up and down (1 = the art's own shape)
  blurCardBright: number; // brightness (above 1 glows more with bloom)
  blurCardOpacity: number; // 0 = invisible .. 1 = solid
  blurCardBob: number; // m up and down
  blurCardSway: number; // how much it rocks side to side (1 = default)
}

// Pick-one settings. The panel builds a drop-down from each list.
export const CHOICES = {
  theme: ["candy", "cyberpunk", "cyberpunk2", "cyberpunk3", "cyberpunk4", "cyberpunk5", "cyberpunk6", "newblur"], // newblur: Blur mode only
  timeOfDay: ["day", "night"],
  tilePalette: ["classic", "themed"], // classic = the original tile colors, themed = colors tuned to the theme
  carShape: ["mixed", "sedan", "truck", "buggy"],
  touchControls: ["auto", "on", "off"], // auto = only on touch devices; on = also on desktop (for testing)
  // Not used any more: steering is a player choice now, saved per device (src/game/controlPrefs.ts). Kept so the
  // release config (src/releaseConfig.ts) and old saves still fit.
  touchSteer: ["joystick", "arrows"],
  touchPedals: ["manual", "auto"], // dev only: manual = GAS + BRAKE buttons; auto = always accelerating, BRAKE only (the release build is always manual)
  // What the camera does when you have no car to drive: orbit = slow circle around the platform, watch a car = follow a survivor
  fallenCamera: ["orbit", "watch a car"], // you fell and wait for the next round to respawn
  eliminatedCamera: ["watch a car", "orbit"], // you are out of lives
  blurShape: ["square", "bowl"], // Blur mode platform: the flat square, or a round bowl with a flat track around the edge
  // Dev server only: "test images" swaps the pickup cards for local reference images in dev-art/ (git-ignored, never shipped)
  blurCardArt: ["ours", "test images"],
  // Cyberpunk 7: how a dart looks in flight (to compare; c7Darts.ts)
  c7DartLook: ["tracer", "twin tails", "shard", "chevron", "dashes", "shard + tracer"],
} as const;
export type ChoiceKey = keyof typeof CHOICES;

// Look of the world. Applies live (see applyVisuals in main.ts).
export interface VisualSettings {
  theme: (typeof CHOICES.theme)[number];
  timeOfDay: (typeof CHOICES.timeOfDay)[number];
  tilePalette: (typeof CHOICES.tilePalette)[number];
  carShape: (typeof CHOICES.carShape)[number];
  shadows: boolean;
}

export interface TouchSettings {
  touchControls: (typeof CHOICES.touchControls)[number];
  touchSteer: (typeof CHOICES.touchSteer)[number];
  touchPedals: (typeof CHOICES.touchPedals)[number];
}

export interface CameraSettings {
  fallenCamera: (typeof CHOICES.fallenCamera)[number];
  eliminatedCamera: (typeof CHOICES.eliminatedCamera)[number];
}

export interface BlurToggles {
  blurClearPlatform: boolean; // Blur mode: clear platform (outline only) instead of the tinted glass
  blurShape: (typeof CHOICES.blurShape)[number];
  blurCardArt: (typeof CHOICES.blurCardArt)[number];
  // The Blur platform values of the other themes (each theme keeps its own; see THEME_KEYS and switchTheme)
  blurThemeSaves: Record<string, Partial<GameSettings>>;
}

export interface GameSettings extends BlurToggles, RoundSettings, PlatformSettings, MatchSettings, DriveSettings, BlurSettings, VisualSettings, TouchSettings, CameraSettings {
  showTimer: boolean; // show the countdown number on screen
  collisions: boolean; // cars bump into each other (off = they drive through each other)
  slowMo: boolean; // slow motion for a moment when the car you watch falls off an edge
  c7DartLook: (typeof CHOICES.c7DartLook)[number];
  c7DartCamAim: boolean; // cyberpunk 7: your darts fly where the camera looks (off = along the car, c7DartAim)
  knockOffCars: boolean; // a car tumbling off an edge can hit and shove cars that are still driving (off = it passes through them)
}

// Defaults match docs/design-decisions.md: rounds of 6, 5, 4, then 3 seconds
export const DEFAULT_SETTINGS: GameSettings = {
  roamTime: 6,
  firstRoundTime: 6,
  timeStep: 1,
  minRoundTime: 3,
  resultPause: 1.5,
  targetTiles: 12,
  shrinking: true,
  botCount: 7,
  botSkill: 5,
  botMix: 1,
  botRespawn: true,
  roundsPerRing: 1,
  director: true,
  shrinkEveryRound: true,
  startCoverage: 0.12,
  minCoverage: 0.04,
  levelTimeStep: 0.5,
  expectedFalls: 0.2,
  heavyFalls: 0.4,
  forceShrinkAfter: 3,
  suddenDeathAt: 3,
  gridSize: 10,
  tileSize: 6,
  colorCount: 6,
  reverseDelay: 0.5,
  bumpStrength: 4,
  carScale: 1,
  coastSteerSpeed: 12,
  coastBrake: 3,
  edgeSupport: 0.7,
  edgePull: 25,
  blurSize: 280,
  blurRespawnDelay: 1,
  blurSpawnRadius: 30,
  blurBotSpeed: 0.55,
  blurClearPlatform: true,
  blurOutlineColor: 0xff2bd6,
  blurOutlineBrightness: 2.2,
  blurOutlineWidth: 0.35,
  blurOutlineGlow: 5,
  blurOutlineGlowStrength: 0.5,
  blurOutlinePulse: 0.15,
  blurSurfaceHaze: 0,
  blurShape: "square",
  blurCardArt: "ours",
  blurThemeSaves: {},
  blurBowlTrack: 24,
  blurBowlDepth: 14,
  blurBowlFloor: 45,
  blurBowlGuides: 1,
  blurMatchTime: 180,
  blurPickupCount: 30,
  blurPickupRespawn: 6,
  blurDamage: 1,
  blurKnock: 1,
  blurPickupSize: 1,
  c7BoostPeak: 1.5,
  c7BoostBurst: 0.35,
  c7BoostAccel: 120,
  c7BoostFade: 1.5,
  c7DartShots: 3,
  c7DartGap: 0.15,
  c7DartSpeed: 75,
  c7DartRange: 90,
  c7DartSize: 2.3,
  c7DartAim: 1,
  c7TwinTurns: 1.5,
  c7TwinRoll: 1.5,
  c7TwinSpread: 0.35,
  c7TwinHead: 0.3,
  c7DartSlow: 0.3,
  c7DartShiver: 0.4,
  c7DartKnock: 8,
  c7DartSpin: 9,
  c7DartSpinTime: 0.9,
  c7DartStack: 1.5,
  c7DartFastSpin: 0.6,
  c7Dummies: 2,
  c7Drivers: 2,
  c7DriverSpeed: 0.35,
  blurCardFloat: 3,
  blurCardWidth: 1,
  blurCardTall: 1,
  blurCardBright: 1,
  blurCardOpacity: 1,
  blurCardBob: 0.22,
  blurCardSway: 1,
  showTimer: true,
  collisions: false,
  knockOffCars: true,
  slowMo: true,
  c7DartCamAim: false,
  c7DartLook: "twin tails",
  theme: "candy",
  timeOfDay: "day",
  tilePalette: "themed",
  carShape: "mixed",
  shadows: true,
  touchControls: "auto",
  touchSteer: "joystick",
  touchPedals: "manual",
  fallenCamera: "orbit",
  eliminatedCamera: "watch a car",
};

// The one live copy that the game reads. The panel changes it, the game reads it when it needs it.
export const settings: GameSettings = { ...DEFAULT_SETTINGS };

// Allowed range for each number, used by the panel and when loading saved values
export type NumberSettingKey =
  | Exclude<keyof RoundSettings, "shrinking" | "director" | "shrinkEveryRound">
  | keyof PlatformSettings
  | Exclude<keyof MatchSettings, "botRespawn">
  | keyof DriveSettings
  | keyof BlurSettings;

export const SETTING_LIMITS: Record<NumberSettingKey, { min: number; max: number }> = {
  roamTime: { min: 1, max: 30 },
  firstRoundTime: { min: 1, max: 30 },
  timeStep: { min: 0, max: 5 },
  minRoundTime: { min: 0.5, max: 30 },
  resultPause: { min: 0.5, max: 5 },
  targetTiles: { min: 1, max: 100 },
  roundsPerRing: { min: 1, max: 10 },
  startCoverage: { min: 0.02, max: 0.5 },
  minCoverage: { min: 0.01, max: 0.5 },
  levelTimeStep: { min: 0, max: 2 },
  expectedFalls: { min: 0.05, max: 0.9 },
  heavyFalls: { min: 0.1, max: 1 },
  forceShrinkAfter: { min: 2, max: 10 },
  suddenDeathAt: { min: 0, max: 8 },
  botCount: { min: 0, max: 15 },
  botSkill: { min: 1, max: 10 },
  botMix: { min: 0, max: 2 },
  gridSize: { min: 3, max: 20 },
  tileSize: { min: 2, max: 20 },
  colorCount: { min: 2, max: 8 },
  reverseDelay: { min: 0, max: 3 },
  bumpStrength: { min: 0, max: 12 },
  carScale: { min: 0.5, max: 4 },
  coastSteerSpeed: { min: 3, max: 30 },
  coastBrake: { min: 0, max: 15 },
  edgeSupport: { min: 0.3, max: 0.95 },
  edgePull: { min: 0, max: 60 },
  blurSize: { min: 60, max: 600 },
  blurRespawnDelay: { min: 0.2, max: 10 },
  blurSpawnRadius: { min: 5, max: 150 },
  blurBotSpeed: { min: 0.1, max: 1 },
  blurOutlineColor: { min: 0, max: 0xffffff },
  blurOutlineBrightness: { min: 0, max: 6 },
  blurOutlineWidth: { min: 0, max: 3 },
  blurOutlineGlow: { min: 0, max: 30 },
  blurOutlineGlowStrength: { min: 0, max: 2 },
  blurOutlinePulse: { min: 0, max: 1 },
  blurSurfaceHaze: { min: 0, max: 0.6 },
  blurBowlTrack: { min: 6, max: 80 },
  blurBowlDepth: { min: 0, max: 60 },
  blurBowlFloor: { min: 0, max: 200 },
  blurBowlGuides: { min: 0, max: 2 },
  blurMatchTime: { min: 30, max: 900 },
  blurPickupCount: { min: 0, max: 80 },
  blurPickupRespawn: { min: 1, max: 60 },
  blurDamage: { min: 0, max: 3 },
  blurKnock: { min: 0, max: 3 },
  blurPickupSize: { min: 0.4, max: 3 },
  c7BoostPeak: { min: 1, max: 3 },
  c7BoostBurst: { min: 0.05, max: 2 },
  c7BoostAccel: { min: 10, max: 400 },
  c7BoostFade: { min: 0.1, max: 5 },
  c7DartShots: { min: 1, max: 8 },
  c7DartGap: { min: 0, max: 1 },
  c7DartSpeed: { min: 20, max: 200 },
  c7DartRange: { min: 10, max: 300 },
  c7DartSize: { min: 0.5, max: 5 },
  c7DartAim: { min: 0, max: 1 },
  c7TwinTurns: { min: 0, max: 5 },
  c7TwinRoll: { min: 0, max: 6 },
  c7TwinSpread: { min: 0, max: 1.5 },
  c7TwinHead: { min: 0, max: 0.8 },
  c7DartSlow: { min: 0, max: 1 },
  c7DartShiver: { min: 0, max: 2 },
  c7DartKnock: { min: 0, max: 30 },
  c7DartSpin: { min: 0, max: 25 },
  c7DartSpinTime: { min: 0.1, max: 3 },
  c7DartStack: { min: 0, max: 5 },
  c7DartFastSpin: { min: 0, max: 1.5 },
  c7Dummies: { min: 0, max: 6 },
  c7Drivers: { min: 0, max: 6 },
  c7DriverSpeed: { min: 0.1, max: 1 },
  blurCardFloat: { min: 0.5, max: 12 },
  blurCardWidth: { min: 0.4, max: 2.5 },
  blurCardTall: { min: 0.4, max: 2.5 },
  blurCardBright: { min: 0.2, max: 4 },
  blurCardOpacity: { min: 0, max: 1 },
  blurCardBob: { min: 0, max: 2 },
  blurCardSway: { min: 0, max: 4 },
};

// How long the player has to reach a target tile in a given round (1 = the first round)
export function roundTime(s: RoundSettings, round: number) {
  return Math.max(s.minRoundTime, s.firstRoundTime - (round - 1) * s.timeStep);
}

const STORAGE_KEY = "car-color-tiles-settings";

export function saveSettings() {
  if (RELEASE) return; // the release build never stores or reads settings
  try {
    localStorage.setItem(storageKey(STORAGE_KEY), JSON.stringify(settings)); // one save per game mode
  } catch {
    // Storage can be blocked (private window, etc). The settings just won't be remembered.
  }
}

export function loadSettings() {
  if (RELEASE) {
    // Release build: the exact values in src/releaseConfig.ts, never anything saved in the browser
    Object.assign(settings, RELEASE_SETTINGS);
    return;
  }
  try {
    const raw = readModeSave(STORAGE_KEY);
    if (!raw) return;
    const saved = JSON.parse(raw) as Partial<GameSettings>;
    for (const key of Object.keys(SETTING_LIMITS) as NumberSettingKey[]) {
      const value = saved[key];
      if (typeof value === "number" && Number.isFinite(value)) {
        const { min, max } = SETTING_LIMITS[key];
        settings[key] = Math.min(max, Math.max(min, value));
      }
    }
    // These are counts of whole things
    settings.gridSize = Math.round(settings.gridSize);
    settings.colorCount = Math.round(settings.colorCount);
    settings.targetTiles = Math.round(settings.targetTiles);
    settings.roundsPerRing = Math.round(settings.roundsPerRing);
    settings.forceShrinkAfter = Math.round(settings.forceShrinkAfter);
    settings.suddenDeathAt = Math.round(settings.suddenDeathAt);
    if (typeof saved.director === "boolean") settings.director = saved.director;
    if (typeof saved.shrinkEveryRound === "boolean") settings.shrinkEveryRound = saved.shrinkEveryRound;
    settings.botCount = Math.round(settings.botCount);
    settings.botSkill = Math.round(settings.botSkill);
    settings.botMix = Math.round(settings.botMix);
    if (typeof saved.shrinking === "boolean") settings.shrinking = saved.shrinking;
    if (typeof saved.botRespawn === "boolean") settings.botRespawn = saved.botRespawn;
    if (typeof saved.showTimer === "boolean") settings.showTimer = saved.showTimer;
    if (typeof saved.collisions === "boolean") settings.collisions = saved.collisions;
    if (typeof saved.knockOffCars === "boolean") settings.knockOffCars = saved.knockOffCars;
    if (typeof saved.slowMo === "boolean") settings.slowMo = saved.slowMo;
    if (typeof saved.c7DartCamAim === "boolean") settings.c7DartCamAim = saved.c7DartCamAim;
    if (typeof saved.blurClearPlatform === "boolean") settings.blurClearPlatform = saved.blurClearPlatform;
    if (saved.blurThemeSaves && typeof saved.blurThemeSaves === "object") settings.blurThemeSaves = saved.blurThemeSaves;
    settings.blurOutlineColor = Math.round(settings.blurOutlineColor);    if (typeof saved.shadows === "boolean") settings.shadows = saved.shadows;
    for (const key of Object.keys(CHOICES) as ChoiceKey[]) {
      const v = saved[key];
      if (typeof v === "string" && (CHOICES[key] as readonly string[]).includes(v)) {
        (settings as unknown as Record<string, string>)[key] = v;
      }
    }
  } catch {
    // Ignore a missing or damaged save
  }
}

export function resetSettings() {
  Object.assign(settings, DEFAULT_SETTINGS);
  settings.blurThemeSaves = {}; // a fresh object, never the shared default
  saveSettings();
}

// ---- Per-theme settings (Blur mode) ----
// These belong to the theme: the Blur platform (shape, size, bowl, drop-in, respawn, bot cruise) and its
// look (clear/glass, outline, haze, guides). Switching themes stores them for the old theme and brings back
// the new theme's own (or the defaults, the first time). Everything else is shared by all themes.
export const THEME_KEYS = [
  "blurShape", "blurSize", "blurBowlTrack", "blurBowlDepth", "blurBowlFloor",
  "blurSpawnRadius", "blurRespawnDelay", "blurBotSpeed",
  "blurClearPlatform", "blurOutlineColor", "blurOutlineBrightness", "blurOutlineWidth", "blurOutlineGlow",
  "blurOutlineGlowStrength", "blurOutlinePulse", "blurSurfaceHaze", "blurBowlGuides",
  "blurPickupSize", "blurCardFloat", "blurCardWidth", "blurCardTall", "blurCardBright", "blurCardOpacity", "blurCardBob", "blurCardSway",
] as const satisfies readonly (keyof GameSettings)[];

// Other code with per-theme values (the visual panel's glass look) listens here
const themeListeners: ((from: string, to: string) => void)[] = [];
export function onThemeSwitch(fn: (from: string, to: string) => void) {
  themeListeners.push(fn);
}

export function switchTheme(next: GameSettings["theme"]) {
  const from = settings.theme;
  if (from === next) return;
  const own: Record<string, unknown> = {};
  const s = settings as unknown as Record<string, unknown>;
  for (const k of THEME_KEYS) own[k] = s[k];
  settings.blurThemeSaves = { ...settings.blurThemeSaves, [from]: own as Partial<GameSettings> };
  const back = settings.blurThemeSaves[next] ?? {};
  const d = DEFAULT_SETTINGS as unknown as Record<string, unknown>;
  for (const k of THEME_KEYS) s[k] = k in back ? (back as Record<string, unknown>)[k] : d[k];
  settings.theme = next;
  for (const fn of themeListeners) fn(from, next);
  saveSettings();
}
