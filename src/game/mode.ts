// Game modes. The main menu picks one and opens game.html?mode=<id>; main.ts reads it from the URL.
// Unity comparison: like passing a scene parameter through a static class before LoadScene.
//   tiles: the color-tile party game (rounds, vanishing tiles, shrinking, lives).
//   blur:  free driving on one huge glass platform between the mountains. Same cars, driving, falling
//          and effects, no tiles and no rounds yet (docs/mechanics/06_blur_mode.md).
export type GameMode = "tiles" | "blur";

export const MODES: { id: GameMode; name: string }[] = [
  { id: "tiles", name: "Color Tiles" },
  { id: "blur", name: "Blur" }, // working name
];

const STORAGE_KEY = "neo-rider-mode"; // the menu remembers the last mode you picked

const isMode = (v: unknown): v is GameMode => MODES.some((m) => m.id === v);

// The mode this game page was opened with (no or unknown ?mode= means the tile game)
export function modeFromUrl(): GameMode {
  const m = new URLSearchParams(location.search).get("mode");
  return isMode(m) ? m : "tiles";
}

export function loadMenuMode(): GameMode {
  try {
    const m = localStorage.getItem(STORAGE_KEY);
    return isMode(m) ? m : "tiles";
  } catch {
    return "tiles";
  }
}

export function saveMenuMode(mode: GameMode) {
  try {
    localStorage.setItem(STORAGE_KEY, mode);
  } catch {
    // storage blocked (private mode, iframe rules): the menu just forgets
  }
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
