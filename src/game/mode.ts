import { RELEASE } from "../build";

// Game modes. The main menu's mode selector picks one; main.ts reads it from the URL (?mode=blur).
// The mode is decided when the page loads, so switching to another mode reloads the page with its ?mode=.
// Unity comparison: like passing a scene parameter through a static class before LoadScene.
//   tiles: the color-tile party game (rounds, vanishing tiles, shrinking, lives).
//   blur:  free driving on one huge glass platform between the mountains. Same cars, driving, falling
//          and effects, no tiles and no rounds yet (docs/mechanics/06_blur_mode.md).
export type GameMode = "tiles" | "blur";

// release: playable in the release build. The others show as "coming soon" there (docs/release/04_ui-redesign.md #4).
export const MODES: { id: GameMode; name: string; release: boolean }[] = [
  { id: "tiles", name: "Color Tiles", release: true },
  { id: "blur", name: "Blur", release: false }, // working name
];

const isMode = (v: unknown): v is GameMode => MODES.some((m) => m.id === v);

// The mode this page was opened with (no or unknown ?mode= means the tile game).
// The release build only has the modes marked release, whatever the URL says.
export function modeFromUrl(): GameMode {
  const m = new URLSearchParams(location.search).get("mode");
  if (!isMode(m)) return "tiles";
  if (RELEASE && !MODES.some((info) => info.id === m && info.release)) return "tiles";
  return m;
}

// Every mode keeps its own copy of the panel tuning (settings, gameplay, visual, camera).
// Color Tiles uses the original save names; other modes add their id (e.g. "car-color-tiles-settings-blur").
// Unity comparison: one PlayerPrefs key per mode.
export function storageKey(base: string, mode: GameMode = modeFromUrl()) {
  return mode === "tiles" ? base : `${base}-${mode}`;
}

// Read this mode's save. A mode that has never saved anything starts from the Color Tiles values,
// so a new mode begins with your current tuning instead of the factory defaults.
export function readModeSave(base: string): string | null {
  const own = localStorage.getItem(storageKey(base));
  return own ?? localStorage.getItem(base);
}

// The Blur platform. It is still a TileGrid under the hood (all tiles solid, never vanishing), so the
// floor rule, edge falls, tumbling, sparks and reflections all work exactly as in the tile game.
// Only the look is different: one glass slab instead of colored tiles (src/render/glassArena.ts).
export const BLUR_TILE = 7; // m per (invisible) grid cell

// Cells per side for a platform this many meters across (settings.blurSize)
export function blurCells(size: number) {
  return Math.max(4, Math.round(size / BLUR_TILE));
}
