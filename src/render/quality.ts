// Graphics levels (Low / Medium / High, plus Auto) and the frame-rate cap. Design: docs/release/03_optimising.md.
//
// This module only decides; main.ts applies the result to the renderer, shadows, post chain and car effects.
// Unity comparison: like QualitySettings (named levels with a table of settings) plus a dynamic resolution
// controller, with the player's choice saved per device (localStorage, like PlayerPrefs, but not account-synced:
// a phone and a PC need different settings).
//
// Auto (the default): picks a starting level from the device type and GPU name, then adjusts the render resolution
// within the level's range to hold the frame-rate target, and steps the level down (or up) when the resolution is
// at the end of its range for a while. Manual levels are fixed: no automatic changes at all.
import type { FxQuality } from "./carFx";
import { getDeviceType, onDeviceType } from "../platform/device";

export type QualityLevel = FxQuality; // "low" | "medium" | "high"
export type QualityChoice = "auto" | QualityLevel;
export type FrameCap = 30 | 60 | 0; // 0 = unlimited (follows the screen's refresh rate)

export interface LevelSpec {
  maxRatio: number; // highest render pixel ratio (never above the screen's devicePixelRatio)
  minRatio: number; // Auto's dynamic resolution never goes below this
  msaa: number; // MSAA samples on the scene image (0 = none)
  fxaa: boolean; // FXAA in the final post pass instead
  bloomScale: number; // 0 = bloom off, 0.5 = half resolution, 1 = full
  shadows: "blob" | "map"; // blob = a dark spot under each car, no shadow map; map = the sun's shadow map (PCF)
  shadowMapSize: number;
  shadowRadius: number; // PCF filter radius in shadow-map texels
  fx: FxQuality; // car effects level (carFx.setQuality)
}

// The level table as built (P4). The tile and platform colors look the same at every level: the tiles are unlit
// (their color comes from the shader, not from lights, shadows or bloom).
export const LEVELS: Record<QualityLevel, LevelSpec> = {
  low: { maxRatio: 1, minRatio: 0.6, msaa: 0, fxaa: true, bloomScale: 0, shadows: "blob", shadowMapSize: 0, shadowRadius: 0, fx: "low" },
  medium: { maxRatio: 1.5, minRatio: 0.75, msaa: 0, fxaa: true, bloomScale: 0.5, shadows: "map", shadowMapSize: 1024, shadowRadius: 1, fx: "medium" },
  high: { maxRatio: 2, minRatio: 1, msaa: 4, fxaa: false, bloomScale: 1, shadows: "map", shadowMapSize: 2048, shadowRadius: 1, fx: "high" },
};
const ORDER: QualityLevel[] = ["low", "medium", "high"];
export const LEVEL_NAMES: Record<QualityLevel, string> = { low: "Low", medium: "Medium", high: "High" };

// ---- Saved choice (per device) ----
const STORAGE_KEY = "neo-rider-graphics";
interface Saved {
  choice: QualityChoice;
  cap: FrameCap | null; // null = the default for this device type
  autoLevel: QualityLevel | null; // where Auto ended up last time (used again if the GPU is the same)
  gpu: string;
}
function load(): Saved {
  const def: Saved = { choice: "auto", cap: null, autoLevel: null, gpu: "" };
  try {
    const s = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
    if (!s || typeof s !== "object") return def;
    return {
      choice: s.choice === "low" || s.choice === "medium" || s.choice === "high" ? s.choice : "auto",
      cap: s.cap === 30 || s.cap === 60 || s.cap === 0 ? s.cap : null,
      autoLevel: ORDER.includes(s.autoLevel) ? s.autoLevel : null,
      gpu: typeof s.gpu === "string" ? s.gpu : "",
    };
  } catch {
    return def;
  }
}
const saved = load();
function save() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
  } catch {
    // storage blocked (private mode, iframe rules): the choice just lasts for this visit
  }
}

// ---- GPU name and the starting guess ----
let gpuName = "unknown";
let autoPick: QualityLevel = "medium"; // what the heuristics chose at startup
let autoReason = "";

// Read the GPU name once the renderer exists (WEBGL_debug_renderer_info where the browser allows it)
export function initQuality(gl: WebGLRenderingContext | WebGL2RenderingContext) {
  try {
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    gpuName = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || "unknown");
  } catch {
    gpuName = "unknown";
  }
  pickStart();
  onDeviceType(() => {
    // The platform SDK told us the real device type: guess again (only matters while Auto hasn't learned a level)
    if (!(saved.autoLevel && saved.gpu === gpuName)) pickStart();
    resetDynamic();
    emit();
  });
}
export function getGpuName() {
  return gpuName;
}

// Simple rules from the device type and the GPU name. They only pick where Auto starts: it moves up or down from
// there while playing.
function guessLevel(): { level: QualityLevel; reason: string } {
  const g = gpuName.toLowerCase();
  const device = getDeviceType();
  const nav = navigator as Navigator & { deviceMemory?: number };
  const mem = nav.deviceMemory ?? 8;
  if (/swiftshader|llvmpipe|software|basic render|microsoft basic/.test(g)) return { level: "low", reason: "software rendering" };
  if (device !== "desktop") {
    // Phones and tablets: Medium for the strong GPUs, Low for the rest
    if (mem <= 3) return { level: "low", reason: `${device}, ${mem} GB memory` };
    if (/apple gpu|apple m\d|adreno.*\b(7[3-9]\d|8\d\d)\b|immortalis|mali-g7[1-9]\d|mali-g(615|715|720|925)|xclipse/.test(g))
      return { level: "medium", reason: `${device}, strong mobile GPU` };
    return { level: "low", reason: `${device}` };
  }
  // Desktop and laptop
  if (mem <= 4) return { level: "low", reason: `desktop, ${mem} GB memory` };
  if (/rtx|radeon rx ?[5-9]\d{3}|rx ?[67]\d{2}0|radeon pro|apple m\d (pro|max|ultra)|arc a[57]|gtx (10[6-8]0|16\d0|9[78]0|titan)|quadro rtx/.test(g))
    return { level: "high", reason: "desktop, strong GPU" };
  if (/intel|uhd|iris|hd graphics|mali|adreno|powervr|vega \d\b|radeon\(tm\) graphics|radeon graphics/.test(g))
    return { level: "low", reason: "desktop, integrated GPU" };
  return { level: "medium", reason: "desktop" };
}

function pickStart() {
  const g = guessLevel();
  autoPick = g.level;
  autoReason = g.reason;
  if (saved.autoLevel && saved.gpu === gpuName) {
    autoLevel = saved.autoLevel;
    autoReason += `; learned ${LEVEL_NAMES[saved.autoLevel]}`;
  } else autoLevel = autoPick;
}

// ---- State ----
let autoLevel: QualityLevel = "medium"; // Auto's current level
let ratioScale = 1; // Auto's dynamic resolution: fraction of the level's top ratio (1 = full)
const listeners = new Set<(level: QualityLevel) => void>();
function emit() {
  const l = getActiveLevel();
  for (const fn of listeners) fn(l);
}

// ---- Public API (P5 moves the selects into the real Settings screen; keep it this small) ----
export function getQualityChoice(): QualityChoice {
  return saved.choice;
}
export function setQualityChoice(c: QualityChoice) {
  if (c === saved.choice) return;
  saved.choice = c;
  save();
  resetDynamic();
  emit();
}
// The level in use right now (for Auto: what it picked)
export function getActiveLevel(): QualityLevel {
  return saved.choice === "auto" ? autoLevel : saved.choice;
}
export function getLevelSpec(): LevelSpec {
  return LEVELS[getActiveLevel()];
}
// Called when the active level changes (a manual choice, or Auto stepping). Returns an unsubscribe function.
export function onQualityChange(fn: (level: QualityLevel) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
// Label for menus: "Auto (Medium)" or "High"
export function qualityLabel(): string {
  return saved.choice === "auto" ? `Auto (${LEVEL_NAMES[autoLevel]})` : LEVEL_NAMES[saved.choice];
}
// Max frame rate: phones and tablets default to 60 (heat and battery), desktop to unlimited
export function getFrameCap(): FrameCap {
  return saved.cap ?? (getDeviceType() === "desktop" ? 0 : 60);
}
export function setFrameCap(cap: FrameCap) {
  saved.cap = cap;
  save();
  resetDynamic();
}
export function isFrameCapDefault() {
  return saved.cap === null;
}

// Render pixel ratio for a screen with this devicePixelRatio
export function getRenderRatio(dpr: number): number {
  const spec = getLevelSpec();
  const top = Math.min(dpr, spec.maxRatio);
  if (saved.choice !== "auto") return top;
  const floor = Math.min(spec.minRatio, top);
  return Math.max(floor, Math.round(top * ratioScale * 100) / 100);
}

// For the ?perf readout
export function autoInfo() {
  return { pick: autoPick, reason: autoReason, level: autoLevel, scale: ratioScale, blocked: blockedUp.slice() };
}

// ---- Auto: dynamic resolution + level steps ----
// Measured over 1-second windows of drawn frames. Thresholds have a gap between them (hysteresis), changes wait for
// a settle time, and raising the resolution again after it failed waits longer each time, so it never flickers.
const WINDOW = 1; // s per measurement
const SETTLE = 1.5; // s ignored after any change (new buffers, shader compiles)
const SCALE_STEP = 0.1;
const SLOW = 0.9; // a window is slow below 90% of the target fps...
const GOOD = 0.97; // ...and good at 97% or more (between the two: no change)
const DOWN_AFTER = 2; // slow windows in a row before the resolution drops
const LEVEL_DOWN_AFTER = 3; // slow windows in a row at the lowest resolution before the level drops
const UP_AFTER = 5; // good windows in a row before the resolution rises (doubles after each failed rise)
const LEVEL_UP_AFTER = 15; // good windows in a row at full resolution before trying the next level up
const FAIL_WINDOW = 8; // s: a drop this soon after a rise means the rise failed
let winTime = 0;
let winFrames = 0;
let settle = SETTLE;
let slowRun = 0;
let goodRun = 0;
let upAfter = UP_AFTER;
let sinceRaise = Infinity;
let sinceLevelUp = 0; // the starting level counts as just tried: failing it right away blocks it
let blockedUp: QualityLevel[] = []; // levels Auto tried and couldn't hold (not tried again this visit)
let safeToSwitch = true;

function resetDynamic() {
  winTime = 0;
  winFrames = 0;
  settle = SETTLE;
  slowRun = 0;
  goodRun = 0;
}

// main.ts says when a level change (which recompiles shaders: a short hitch) is acceptable: not mid-round
export function setSafeToSwitch(safe: boolean) {
  safeToSwitch = safe;
}

function setAutoLevel(l: QualityLevel) {
  autoLevel = l;
  saved.autoLevel = l;
  saved.gpu = gpuName;
  save();
  resetDynamic();
  emit();
}

// Call once per drawn frame with its real duration (seconds). Does nothing unless Auto is chosen.
export function qualityFrame(dt: number) {
  if (saved.choice !== "auto") return;
  sinceRaise += dt;
  sinceLevelUp += dt;
  if (dt > 0.25) return; // a hitch or a tab switch, not the steady frame rate
  if (settle > 0) {
    settle -= dt;
    return;
  }
  winTime += dt;
  winFrames++;
  if (winTime < WINDOW) return;
  const fps = winFrames / winTime;
  winTime = 0;
  winFrames = 0;
  const target = getFrameCap() === 30 ? 30 : 60;
  const slow = fps < target * SLOW;
  const good = fps >= target * GOOD;
  slowRun = slow ? slowRun + 1 : 0;
  goodRun = good ? goodRun + 1 : 0;
  const spec = LEVELS[autoLevel];
  const dpr = window.devicePixelRatio || 1;
  const top = Math.min(dpr, spec.maxRatio);
  const floorScale = Math.min(1, spec.minRatio / top);
  const idx = ORDER.indexOf(autoLevel);

  if (slow) {
    if (ratioScale > floorScale + 1e-3 && slowRun >= DOWN_AFTER) {
      if (sinceRaise < FAIL_WINDOW) upAfter = Math.min(upAfter * 2, 120); // the last rise was too much
      ratioScale = Math.max(floorScale, ratioScale - SCALE_STEP);
      slowRun = 0;
      settle = SETTLE;
      return;
    }
    if (ratioScale <= floorScale + 1e-3 && slowRun >= LEVEL_DOWN_AFTER && idx > 0 && safeToSwitch) {
      if (sinceLevelUp < FAIL_WINDOW * 3) blockedUp.push(autoLevel); // the level we just tried is too heavy
      // Keep about the same resolution in the lower level: the effects it drops give the speed-up
      const nextSpec = LEVELS[ORDER[idx - 1]];
      const nextTop = Math.min(dpr, nextSpec.maxRatio);
      ratioScale = Math.min(1, (top * ratioScale) / nextTop);
      setAutoLevel(ORDER[idx - 1]);
    }
    return;
  }
  if (good) {
    if (ratioScale < 1 - 1e-3 && goodRun >= upAfter) {
      ratioScale = Math.min(1, ratioScale + SCALE_STEP);
      sinceRaise = 0;
      goodRun = 0;
      settle = SETTLE;
      return;
    }
    if (ratioScale >= 1 - 1e-3 && goodRun >= LEVEL_UP_AFTER && idx < ORDER.length - 1 && safeToSwitch) {
      const next = ORDER[idx + 1];
      if (blockedUp.includes(next)) return;
      // Start the higher level at the current resolution; it can rise from there if it holds
      const nextTop = Math.min(dpr, LEVELS[next].maxRatio);
      ratioScale = Math.min(1, top / nextTop);
      sinceLevelUp = 0;
      sinceRaise = 0;
      setAutoLevel(next);
    }
  }
}
