// What the whole page is doing right now. Menu and game live on one page (index.html + main.ts):
// the 3D world loads once, and the main menu is an overlay on top of it.
// Unity comparison: one scene that never unloads, with a small state machine instead of LoadScene.
//   loading: Rapier and the world are still being set up (a "Loading..." line shows)
//   menu:    the world renders behind the main menu. No match runs: no rounds, no falls, no lives.
//   playing: a match runs
//   paused:  the pause menu is up, the match is frozen
// The end screen (game over / results) is not its own state: it shows while "playing" (overlayUp in main.ts).
import { platform } from "../platform/platform";

export type AppState = "loading" | "menu" | "playing" | "paused";

// ---- Platform SDK hooks (src/platform/platform.ts: CrazyGames' loadingStart() / loadingStop()) ----
// sdkLoadingStart: called as soon as main.ts starts, before Rapier loads.
// sdkLoadingStop:  called once the first frame of the world has been drawn (the menu is on screen).
export function sdkLoadingStart() {
  platform.loadingStart();
}
export function sdkLoadingStop() {
  platform.loadingStop();
}

// The loading screen in index.html (#loading: title + progress bar, P5a). Fades out once the world is on screen,
// then leaves the page.
export function hideLoadingLine() {
  const el = document.getElementById("loading");
  if (!el || el.classList.contains("done")) return;
  el.classList.add("done");
  setTimeout(() => el.remove(), 400);
}
