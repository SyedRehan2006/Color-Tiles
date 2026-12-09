// The "no portal" backend: the dev server, GitHub Pages, and the fallback when the CrazyGames SDK can't load
// (adblock, offline, timeout). Everything works, nothing is reported: ads resolve at once as "not shown",
// the player is a guest, saves go to localStorage, the sound is never force-muted.
// Unity comparison: the dummy IPlatformService you use in the Editor.
import type { AdCallbacks, BackendUser, PlatformBackend, PlatformStorage } from "./platform";

// localStorage, but quiet when the browser blocks it (private windows)
export const localStore: PlatformStorage = {
  getItem(key) {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  setItem(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch {
      // not saved, that is fine
    }
  },
  removeItem(key) {
    try {
      localStorage.removeItem(key);
    } catch {
      // nothing to do
    }
  },
};

export class NoneBackend implements PlatformBackend {
  readonly id = "none";
  readonly storage = localStore;
  loadingStart() {}
  loadingStop() {}
  gameplayStart() {}
  gameplayStop() {}
  happytime() {}
  requestAd(_type: string, cb: AdCallbacks) {
    cb.error("none"); // no ad, no reward
  }
  adsAvailable() {
    return false;
  }
  hasAdblock() {
    return false;
  }
  async showBanner() {
    return false;
  }
  clearBanner() {}
  clearBanners() {}
  muteAudio() {
    return false;
  }
  onSettingsChange() {}
  async getUser(): Promise<BackendUser | null> {
    return null;
  }
  canLogin() {
    return false;
  }
  async showLogin(): Promise<BackendUser | null> {
    return null;
  }
  onLogin() {}
  deviceType() {
    return null;
  }
  locale() {
    return null;
  }
}
