// The CrazyGames backend: talks to the CrazyGames HTML5 SDK v3 (https://docs.crazygames.com/sdk/intro/).
// startCrazyGames() loads the SDK script, runs SDK.init() and reads SDK.environment:
//   local       localhost / 127.0.0.1: the SDK fakes ads (an overlay text) and returns a demo user
//   crazygames  on CrazyGames: the real thing
//   disabled    any other site: every SDK call would throw, so we do not use it. (Since W2H the SDK is not even
//               loaded there: wantsCrazyGamesSdk() in sdkConfig.ts decides from the address, e.g. GitHub Pages.)
// On "disabled" or any failure (adblock, offline, timeout) it returns null and the game stays on "none".
// Every SDK call is wrapped in try/catch: a portal hiccup must never stop the game.
import type { CgSdk, CgUser } from "./crazygames-sdk";
import type { AdCallbacks, AdType, BackendUser, PlatformBackend, PlatformStorage } from "./platform";
import type { DeviceType } from "./device";
import { localStore } from "./none";
import { CRAZYGAMES_SDK_URL as SDK_URL } from "./sdkConfig"; // the release build's index.html preloads it (vite.config.ts)

const LOAD_TIMEOUT = 8000; // ms for the script to download
const INIT_TIMEOUT = 10000; // ms for SDK.init(); on other sites it waits 7 s before it says "disabled"

type Log = (...args: unknown[]) => void;

function loadScript(url: string, timeoutMs: number): Promise<boolean> {
  return new Promise((resolve) => {
    const s = document.createElement("script");
    const timer = setTimeout(() => resolve(false), timeoutMs);
    s.src = url;
    s.async = true;
    s.onload = () => {
      clearTimeout(timer);
      resolve(true);
    };
    s.onerror = () => {
      clearTimeout(timer);
      resolve(false);
    };
    document.head.appendChild(s);
  });
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T | "timeout"> {
  return Promise.race([p, new Promise<"timeout">((r) => setTimeout(() => r("timeout"), ms))]);
}

function toUser(u: CgUser | null | undefined): BackendUser | null {
  return u && u.username ? { name: u.username, avatarUrl: u.profilePictureUrl || null } : null;
}

/** Load + init the SDK. Resolves to the backend, or null to stay on "none". Never throws. */
export async function startCrazyGames(log: Log): Promise<CrazyGamesBackend | null> {
  try {
    if (!(await loadScript(SDK_URL, LOAD_TIMEOUT)) || !window.CrazyGames?.SDK) {
      log("SDK script failed to load (adblock, offline or timeout)");
      return null;
    }
    const sdk = window.CrazyGames.SDK;
    if ((await withTimeout(sdk.init(), INIT_TIMEOUT)) === "timeout") {
      log("SDK.init() timed out");
      return null;
    }
    log(`SDK environment ${sdk.environment}`);
    if (sdk.environment !== "local" && sdk.environment !== "crazygames") return null;
    const backend = new CrazyGamesBackend(sdk);
    await backend.checkAdblock();
    return backend;
  } catch (e) {
    log("SDK failed", e);
    return null;
  }
}

export class CrazyGamesBackend implements PlatformBackend {
  readonly id = "crazygames";
  private sdk: CgSdk;
  private adblock = false;
  private adsOff = false; // the SDK said "adsDisabled" (Basic Launch, Kids mode, offline): don't ask again

  constructor(sdk: CgSdk) {
    this.sdk = sdk;
  }

  async checkAdblock() {
    try {
      this.adblock = (await withTimeout(this.sdk.ad.hasAdblock(), 3000)) === true;
    } catch {
      this.adblock = false;
    }
  }

  // Runs one SDK call; a throw is ignored (logged by the SDK itself in local mode)
  private call(fn: () => void) {
    try {
      fn();
    } catch {
      // the game goes on
    }
  }

  loadingStart() {
    this.call(() => this.sdk.game.loadingStart());
  }
  loadingStop() {
    this.call(() => this.sdk.game.loadingStop());
  }
  gameplayStart() {
    this.call(() => this.sdk.game.gameplayStart());
  }
  gameplayStop() {
    this.call(() => this.sdk.game.gameplayStop());
  }
  happytime() {
    this.call(() => this.sdk.game.happytime());
  }

  requestAd(type: AdType, cb: AdCallbacks) {
    try {
      this.sdk.ad.requestAd(type, {
        adStarted: cb.started,
        adFinished: cb.finished,
        adError: (err) => {
          const code = err?.code ?? "other";
          if (code === "adsDisabled") this.adsOff = true;
          if (code === "adblock") this.adblock = true;
          cb.error(code);
        },
      });
    } catch {
      cb.error("other");
    }
  }
  adsAvailable() {
    return !this.adblock && !this.adsOff;
  }
  hasAdblock() {
    return this.adblock;
  }

  async showBanner(containerId: string) {
    try {
      await this.sdk.banner.requestResponsiveBanner(containerId);
      return true;
    } catch {
      return false; // bannersDisabled, unfilled, notVisible, ...
    }
  }
  clearBanner(containerId: string) {
    this.call(() => this.sdk.banner.clearBanner(containerId));
  }
  clearBanners() {
    this.call(() => this.sdk.banner.clearAllBanners());
  }

  muteAudio() {
    try {
      return this.sdk.game.settings.muteAudio === true;
    } catch {
      return false;
    }
  }
  onSettingsChange(fn: () => void) {
    this.call(() => this.sdk.game.addSettingsChangeListener(() => fn()));
  }

  async getUser() {
    try {
      if (!this.sdk.user.isUserAccountAvailable) return null;
      return toUser(await this.sdk.user.getUser());
    } catch {
      return null;
    }
  }
  canLogin() {
    try {
      return this.sdk.user.isUserAccountAvailable;
    } catch {
      return false;
    }
  }
  async showLogin() {
    try {
      return toUser(await this.sdk.user.showAuthPrompt());
    } catch {
      return null; // userCancelled, showAuthPromptInProgress, userAlreadySignedIn
    }
  }
  onLogin(fn: (user: BackendUser | null) => void) {
    this.call(() => this.sdk.user.addAuthListener((u) => fn(toUser(u))));
  }

  deviceType(): DeviceType | null {
    try {
      const t = this.sdk.user.systemInfo.device.type;
      return t === "mobile" || t === "tablet" ? t : "desktop";
    } catch {
      return null;
    }
  }
  locale() {
    try {
      return this.sdk.user.systemInfo.locale || null;
    } catch {
      return null;
    }
  }

  // The data module: synced to the CrazyGames account (guests: kept in the browser by the SDK).
  // If the game was submitted without "Progress Save" the SDK throws dataModuleDisabled: then plain localStorage.
  readonly storage: PlatformStorage = {
    getItem: (key) => {
      try {
        return this.sdk.data.getItem(key);
      } catch {
        return localStore.getItem(key);
      }
    },
    setItem: (key, value) => {
      try {
        this.sdk.data.setItem(key, value);
      } catch {
        localStore.setItem(key, value);
      }
    },
    removeItem: (key) => {
      try {
        this.sdk.data.removeItem(key);
      } catch {
        localStore.removeItem(key);
      }
    },
  };
}
