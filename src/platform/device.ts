// Shared facts about the device and the UI style. Other code reads these instead of guessing on its own.
//
// Device type: CrazyGames requires the SDK's systemInfo.device.type, not touch detection. The platform layer
// (P3, src/platform/) calls setDeviceType() once the SDK is ready. Until then, and on platforms without an SDK
// (dev server, GitHub Pages), a fallback guess is used. Code that cares should call getDeviceType() when it
// needs the answer and listen with onDeviceType() if it builds something once at startup.
// Unity comparison: like reading SystemInfo.deviceType, but set by the store SDK.
export type DeviceType = "desktop" | "tablet" | "mobile";

function guessDevice(): DeviceType {
  if (typeof window === "undefined") return "desktop";
  const dev = new URLSearchParams(location.search).get("device"); // dev/testing override: ?device=mobile|tablet|desktop
  if (dev === "mobile" || dev === "tablet" || dev === "desktop") return dev;
  const coarse = window.matchMedia?.("(pointer: coarse)").matches ?? false;
  if (!coarse) return "desktop";
  return Math.min(screen.width, screen.height) >= 700 ? "tablet" : "mobile";
}

let deviceType: DeviceType = guessDevice();
const listeners = new Set<(t: DeviceType) => void>();

export function getDeviceType(): DeviceType {
  return deviceType;
}
// Phones and tablets get the touch UI (decided: tablets count as mobile for now, docs/release/04_ui-redesign.md)
export function isTouchDevice(): boolean {
  return deviceType !== "desktop";
}
export function setDeviceType(t: DeviceType) {
  if (t === deviceType) return;
  deviceType = t;
  for (const fn of listeners) fn(t);
}
export function onDeviceType(fn: (t: DeviceType) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

// UI style: the two looks being tried (docs/release/04_ui-redesign.md, "Two styles, tried for real").
// Every UI module styles itself from the attribute <html data-ui-style="neon|juicy"> (the theme layer, src/ui/theme.ts).
// Testing only: ?ui=juicy / ?ui=neon (any build) or the dev Settings tab; the choice is saved in localStorage.
// Default: neon. index.html sets the attribute the same way before the game file runs (the loading screen uses it).
export type UiStyle = "neon" | "juicy";
export const UI_STYLE_KEY = "neo-rider-ui-style";
const styleFns = new Set<(s: UiStyle) => void>();
export function getUiStyle(): UiStyle {
  return document.documentElement.dataset.uiStyle === "juicy" ? "juicy" : "neon";
}
export function setUiStyle(s: UiStyle, save = true) {
  document.documentElement.dataset.uiStyle = s;
  if (save) {
    try {
      localStorage.setItem(UI_STYLE_KEY, s);
    } catch {
      // storage blocked: the choice lasts until reload
    }
  }
  for (const fn of styleFns) fn(s);
}
export function onUiStyle(fn: (s: UiStyle) => void): () => void {
  styleFns.add(fn);
  return () => styleFns.delete(fn);
}
if (typeof document !== "undefined") {
  const q = new URLSearchParams(location.search).get("ui");
  let saved: string | null = null;
  try {
    saved = localStorage.getItem(UI_STYLE_KEY);
  } catch {
    // storage blocked
  }
  if (q === "juicy" || q === "neon") setUiStyle(q); // the URL wins and is remembered
  else setUiStyle(saved === "juicy" ? "juicy" : "neon", false);
}
