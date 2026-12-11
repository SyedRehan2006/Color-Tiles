// Which pages load the CrazyGames SDK, decided in this one place (platform.ts's initPlatform() asks it at startup).
// Plain code with no imports and no browser or Vite globals, because the release build's index.html runs the same
// function: vite.config.ts copies it into a small inline script that preloads the SDK with the page (W2H fix 2), and
// only where initPlatform() will load it.
export const CRAZYGAMES_SDK_URL = "https://sdk.crazygames.com/crazygames-sdk-v3.js";

/**
 * True when the page should load the SDK. Decided from the address alone, before anything is downloaded:
 *  - release (CrazyGames) build: only where the SDK can work. On CrazyGames the game runs from
 *    <game>.game-files.crazygames.com, inside games.crazygames.com (docs.crazygames.com/resources/html5/sitelock,
 *    whose check is: hostname === "crazygames.com" || hostname.endsWith(".crazygames.com")); the SDK's local mode
 *    runs on localhost / 127.0.0.1, or anywhere with ?useLocalSdk=true (docs.crazygames.com/sdk/intro). Kept
 *    permissive: CrazyGames' other domains (crazygames.fr, .com.br, ..., 1001juegos.com) count too, so a real
 *    CrazyGames embed never falls back to "none". Everywhere else (GitHub Pages) the SDK only says "disabled" after
 *    7 s, so it isn't loaded at all and the game goes straight to "none".
 *  - dev server and the normal build: only with ?sdk=crazygames (the SDK's local mode on localhost).
 *  - ?sdk=crazygames loads it in any build at any address (testing; off CrazyGames the SDK then says "disabled").
 * This function is copied into index.html as text (vite.config.ts): keep it self-contained (no outside names).
 */
export function wantsCrazyGamesSdk(release: boolean, hostname: string, search: string): boolean {
  const query = new URLSearchParams(search);
  if (query.get("sdk") === "crazygames") return true; // testing: any build, any address
  if (!release) return false;
  const host = hostname.toLowerCase();
  if (host === "localhost" || host === "127.0.0.1" || query.get("useLocalSdk") === "true") return true;
  return /(^|\.)crazygames\.[a-z]{2,3}(\.[a-z]{2})?$/.test(host) || /(^|\.)1001juegos\.com$/.test(host);
}
