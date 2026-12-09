// The player's touch-control choices (Settings -> Controls). Saved per device in localStorage under their own
// key, separate from the dev settings: the release build never stores the dev settings, but it does store these.
// Unity comparison: like PlayerPrefs for the control options, read by the touch controls and the Settings screen.
//
// API for the Settings screen (P5): getControlPrefs(), setControlPrefs({ ... }), onControlPrefs(fn).
// The first-match hints ("STEER", "GAS", ...) are remembered in the same save: once a control has been used,
// its hint never shows again on this device (resetControlHints() brings them back, for testing).

export type SteerMode = "floating" | "fixed" | "arrows"; // floating joystick (where the thumb lands), fixed joystick, two arrow buttons
export type ButtonSize = "small" | "medium" | "large";
export type HintKey = "steer" | "gas" | "brake" | "drift" | "jump";

export interface ControlPrefs {
  steer: SteerMode;
  size: ButtonSize;
  opacity: number; // 0.3 (very see-through) .. 1 (as designed)
  leftHanded: boolean; // mirror the layout: steering on the right, buttons on the left
  vibration: boolean; // short buzz on press (Android only: iOS Safari has no navigator.vibrate)
}

export const STEER_MODES: readonly SteerMode[] = ["floating", "fixed", "arrows"];
export const BUTTON_SIZES: readonly ButtonSize[] = ["small", "medium", "large"];
export const OPACITY_MIN = 0.3;
export const HINT_KEYS: readonly HintKey[] = ["steer", "gas", "brake", "drift", "jump"];

export const DEFAULT_CONTROL_PREFS: ControlPrefs = {
  steer: "floating",
  size: "medium",
  opacity: 1,
  leftHanded: false,
  vibration: true,
};

const STORAGE_KEY = "neo-rider-controls";

const prefs: ControlPrefs = { ...DEFAULT_CONTROL_PREFS };
const seenHints = new Set<HintKey>();
const listeners = new Set<(p: Readonly<ControlPrefs>) => void>();

function load() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const s = JSON.parse(raw) as Partial<ControlPrefs> & { seen?: unknown };
    applyPartial(s);
    if (Array.isArray(s.seen)) for (const k of s.seen) if (HINT_KEYS.includes(k as HintKey)) seenHints.add(k as HintKey);
  } catch {
    // Missing or damaged save, or storage blocked: the defaults stay
  }
}

function save() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...prefs, seen: [...seenHints] }));
  } catch {
    // Storage can be blocked (private window, some iframes). The choices just aren't remembered.
  }
}

// Copies only valid values, so a bad save or a bad call can't break the controls
function applyPartial(p: Partial<ControlPrefs>) {
  if (p.steer && STEER_MODES.includes(p.steer)) prefs.steer = p.steer;
  if (p.size && BUTTON_SIZES.includes(p.size)) prefs.size = p.size;
  if (typeof p.opacity === "number" && Number.isFinite(p.opacity)) prefs.opacity = Math.min(1, Math.max(OPACITY_MIN, p.opacity));
  if (typeof p.leftHanded === "boolean") prefs.leftHanded = p.leftHanded;
  if (typeof p.vibration === "boolean") prefs.vibration = p.vibration;
}

export function getControlPrefs(): Readonly<ControlPrefs> {
  return prefs;
}

// Change one or more choices. Saves at once and tells the listeners (the touch controls rebuild).
export function setControlPrefs(p: Partial<ControlPrefs>) {
  applyPartial(p);
  save();
  for (const fn of listeners) fn(prefs);
}

export function onControlPrefs(fn: (p: Readonly<ControlPrefs>) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function resetControlPrefs() {
  setControlPrefs(DEFAULT_CONTROL_PREFS);
}

// First-match hints
export function hintSeen(k: HintKey) {
  return seenHints.has(k);
}
export function markHintSeen(k: HintKey) {
  if (seenHints.has(k)) return;
  seenHints.add(k);
  save();
}
export function resetControlHints() {
  seenHints.clear();
  save();
  for (const fn of listeners) fn(prefs);
}

load();
