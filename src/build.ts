// True in the release build for CrazyGames (`npm run build:crazygames`, Vite mode "crazygames"). Vite replaces the
// check at build time, so code behind `if (!RELEASE)` is removed from the released files.
// The release build: Color Tiles only, cyberpunk 6 only, no settings/debug panels, no saved tuning, no debug readout.
// (Before 2026-12 this was the Poki build, `POKI` / `build:poki`.)
export const RELEASE = import.meta.env.MODE === "crazygames";
