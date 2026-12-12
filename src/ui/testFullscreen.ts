// Fullscreen button for phone tests on the GitHub Pages copy ONLY.
// CrazyGames forbids an in-game fullscreen button (they provide fullscreen themselves), so this never shows when
// the CrazyGames SDK is active. Shown only on touch devices whose browser can go fullscreen (Android Chrome;
// iPhone Safari can't, iPad can). Tap: fullscreen + lock to landscape where the browser allows it.
// Remove together with the GitHub test copy before Full Launch (docs/release/08_sdk-integration.md checklist).
import { platform } from "../platform/platform";
import { isTouchDevice } from "../platform/device";

const STYLE = `
/* under the HUD's hearts (P5b: the hearts own the top-left corner) */
.test-fs { position: fixed; left: max(12px, env(safe-area-inset-left)); top: calc(env(safe-area-inset-top) + max(10px, 4vh) + max(22px, 5.2vh) + 12px);
  z-index: 50; width: 44px; height: 44px; border-radius: 12px; border: 0; padding: 0; cursor: pointer;
  background: var(--ui-chip-bg, rgba(20, 24, 40, 0.7)); color: var(--ui-chip-fg, #fff); display: flex; align-items: center; justify-content: center;
  -webkit-tap-highlight-color: transparent; }
.test-fs svg { width: 24px; height: 24px; }
`;
const ICON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round">
<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/></svg>`;

export function initTestFullscreen() {
  if (platform.id !== "none") return; // on CrazyGames: never
  if (!isTouchDevice()) return;
  const root = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => Promise<void> };
  if (!document.fullscreenEnabled || !root.requestFullscreen) return; // iPhone Safari: no fullscreen for pages

  const style = document.createElement("style");
  style.textContent = STYLE;
  document.head.appendChild(style);
  const btn = document.createElement("button");
  btn.className = "test-fs";
  btn.title = "Fullscreen (test copy only)";
  btn.innerHTML = ICON;
  document.body.appendChild(btn);

  const sync = () => (btn.style.display = document.fullscreenElement ? "none" : "flex");
  btn.addEventListener("click", async (e) => {
    e.stopPropagation();
    try {
      await root.requestFullscreen({ navigationUI: "hide" });
      const o = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> };
      await o.lock?.("landscape").catch(() => {}); // Android only, and only while fullscreen
    } catch {
      // Refused (e.g. not from a tap): the button just stays.
    }
  });
  document.addEventListener("fullscreenchange", () => {
    sync();
    window.dispatchEvent(new Event("resize")); // let the game and the touch controls re-measure
  });
  sync();
}
