// Minimal types for the parts of the CrazyGames HTML5 SDK v3 we use (https://docs.crazygames.com/sdk/intro/).
// The SDK has no official npm types; this covers only what src/platform/crazygames.ts calls. Add to it when a new
// call is wired (e.g. the room/invite APIs with #2 multiplayer).

export type CgEnvironment = "uninitialized" | "local" | "crazygames" | "disabled";
export type CgAdType = "midgame" | "rewarded";
// adsDisabled: no ads this session (Basic Launch, Kids mode, offline). adCooldown: too soon after the last ad.
export type CgAdErrorCode = "adsDisabled" | "unfilled" | "adblock" | "adCooldown" | "other";

export interface CgAdError {
  code: CgAdErrorCode | string;
  message?: string;
}

export interface CgAdCallbacks {
  adStarted?: () => void;
  adFinished?: () => void;
  adError?: (error: CgAdError) => void;
}

export interface CgSettings {
  muteAudio: boolean;
  disableChat: boolean;
}

export interface CgUser {
  username: string;
  profilePictureUrl: string;
}

export interface CgSystemInfo {
  countryCode: string;
  locale: string;
  device: { type: "desktop" | "tablet" | "mobile" };
  os: { name: string; version: string };
  browser: { name: string; version: string };
  applicationType: "google_play_store" | "apple_store" | "pwa" | "web";
}

export interface CgSdk {
  init(): Promise<void>;
  readonly environment: CgEnvironment;
  game: {
    loadingStart(): void;
    loadingStop(): void;
    gameplayStart(): void;
    gameplayStop(): void;
    happytime(): void;
    readonly settings: CgSettings;
    addSettingsChangeListener(fn: (settings: CgSettings) => void): void;
    removeSettingsChangeListener(fn: (settings: CgSettings) => void): void;
  };
  ad: {
    requestAd(type: CgAdType, callbacks: CgAdCallbacks): void;
    hasAdblock(): Promise<boolean>;
  };
  banner: {
    requestResponsiveBanner(containerId: string): Promise<void>;
    clearBanner(containerId: string): void;
    clearAllBanners(): void;
  };
  user: {
    readonly isUserAccountAvailable: boolean;
    readonly systemInfo: CgSystemInfo;
    getUser(): Promise<CgUser | null>;
    showAuthPrompt(): Promise<CgUser | null>;
    addAuthListener(fn: (user: CgUser | null) => void): void;
    removeAuthListener(fn: (user: CgUser | null) => void): void;
  };
  // Same calls as localStorage, synced to the CrazyGames account (guests: kept in the browser). 1 MB limit.
  data: {
    getItem(key: string): string | null;
    setItem(key: string, value: string): void;
    removeItem(key: string): void;
    clear(): void;
  };
}

declare global {
  interface Window {
    CrazyGames?: { SDK: CgSdk };
  }
}
