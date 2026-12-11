// The platform layer: every call to a game portal's SDK (CrazyGames) goes through here, so the game never touches
// an SDK directly. Design: docs/release/08_sdk-integration.md.
//
// Unity comparison: an IPlatformService interface (PlatformBackend below) with two implementations, chosen at
// startup: CrazyGamesBackend (crazygames.ts) and NoneBackend (none.ts: dev server, GitHub Pages, adblock, offline).
// The game only talks to `platform`, a wrapper that stays the same object while the backend behind it changes,
// so code can call it from the very first line, before the SDK has loaded.
//
// What the wrapper adds on top of a backend:
//   - gameplayStart/Stop are only sent when the state really changes (the game can call them freely)
//   - the loading and gameplay state is replayed when the SDK becomes ready a moment after startup
//   - one central ad handler: while an ad runs, gameplay is reported stopped, audio is force-muted and the
//     game's onAdStart/onAdEnd callbacks pause and resume it (main.ts decides how)
//   - a guest name when nobody is logged in
//   - dev logging: every call prints "[platform] ..." in the console
import { getDeviceType, setDeviceType, type DeviceType } from "./device";
import { NoneBackend } from "./none";
import { startCrazyGames } from "./crazygames";
import { RELEASE } from "../build";
import { wantsCrazyGamesSdk } from "./sdkConfig";

export type AdType = "midgame" | "rewarded";

export interface AdCallbacks {
  started: () => void;
  finished: () => void;
  error: (code: string) => void;
}

export interface BackendUser {
  name: string;
  avatarUrl: string | null;
}

// Account-synced saves (personal bests, later coins). Same calls as localStorage.
// Per-device settings (graphics, frame rate, controls) stay in plain localStorage, not here.
export interface PlatformStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** One portal (or none). Unity comparison: the IPlatformService interface. */
export interface PlatformBackend {
  readonly id: "none" | "crazygames";
  readonly storage: PlatformStorage;
  loadingStart(): void;
  loadingStop(): void;
  gameplayStart(): void;
  gameplayStop(): void;
  happytime(): void;
  /** Ask for an ad. Exactly one of finished/error is called at the end; started only if an ad really shows. */
  requestAd(type: AdType, cb: AdCallbacks): void;
  adsAvailable(): boolean;
  hasAdblock(): boolean;
  /** Fill the div with this id with a banner that fits it. Resolves false if none was shown. */
  showBanner(containerId: string): Promise<boolean>;
  clearBanner(containerId: string): void;
  clearBanners(): void;
  /** The portal's own mute switch (CrazyGames: settings.muteAudio). Overrides the player's sound setting. */
  muteAudio(): boolean;
  onSettingsChange(fn: () => void): void;
  /** The logged-in user, or null for a guest */
  getUser(): Promise<BackendUser | null>;
  canLogin(): boolean;
  showLogin(): Promise<BackendUser | null>;
  onLogin(fn: (user: BackendUser | null) => void): void;
  /** Device type and language from the portal, or null if it doesn't say */
  deviceType(): DeviceType | null;
  locale(): string | null;
}

/** The player as the game shows them */
export interface PlatformUser {
  name: string;
  avatarUrl: string | null;
  guest: boolean;
}

/** Room info for the portal's "join a friend" features (#2 multiplayer) */
export interface RoomInfo {
  roomId?: string;
  isJoinable?: boolean;
  inviteParams?: Record<string, string>;
}

// Dev: log every call so a test can follow them. Removed from builds.
function log(...args: unknown[]) {
  if (import.meta.env.DEV) console.info("[platform]", ...args);
}

// A guest name kept per device, e.g. "Guest_4821"
const GUEST_KEY = "car-color-tiles-guest";
function guestName(): string {
  try {
    const saved = localStorage.getItem(GUEST_KEY);
    if (saved) return saved;
    const name = `Guest_${1000 + Math.floor(Math.random() * 9000)}`;
    localStorage.setItem(GUEST_KEY, name);
    return name;
  } catch {
    return "Guest";
  }
}

class Platform {
  private backend: PlatformBackend = new NoneBackend();
  private loading = false;
  private gameplayWanted = false; // what the game says
  private gameplaySent = false; // what the backend was last told
  private adRunning = false;
  private adStartFns: (() => void)[] = [];
  private adEndFns: (() => void)[] = [];
  private muteFns: ((muted: boolean) => void)[] = [];
  private userFns: ((user: PlatformUser) => void)[] = [];
  private mutedSent = false;
  private currentUser: PlatformUser = { name: guestName(), avatarUrl: null, guest: true };
  private resolveReady!: () => void;

  /** Resolves once the backend is picked (the SDK is ready, or it failed and "none" stays). Await it before reading saves. */
  readonly ready: Promise<void> = new Promise((r) => (this.resolveReady = r));
  /** `ready`, but gives up after `ms` (startup waits for the SDK this long at most, then the game goes on) */
  whenReady(ms: number): Promise<void> {
    return Promise.race([this.ready, new Promise<void>((r) => setTimeout(r, ms))]);
  }
  /** The player's language (e.g. "en-US"). From the portal when it says, otherwise the browser. English only for now. */
  locale = navigator.language || "en";

  /** Which backend is active: "none" until (and unless) the SDK is ready */
  get id() {
    return this.backend.id;
  }
  /** Account-synced saves; localStorage on "none". Read them after `ready`. */
  get storage(): PlatformStorage {
    return this.backend.storage;
  }
  /** True while a video ad is on screen */
  get adPlaying() {
    return this.adRunning;
  }
  /** The player's name and avatar (a guest name when nobody is logged in) */
  get user(): PlatformUser {
    return this.currentUser;
  }

  // ---- loading + gameplay ----

  loadingStart() {
    this.loading = true;
    log("loadingStart");
    this.backend.loadingStart();
  }
  loadingStop() {
    if (!this.loading) return;
    this.loading = false;
    log("loadingStop");
    this.backend.loadingStop();
  }
  /** A match starts or resumes. Safe to call repeatedly: only a change is sent. The menu is not gameplay. */
  gameplayStart() {
    this.gameplayWanted = true;
    this.sendGameplay();
  }
  /** Pause, end screen, back to the menu. Safe to call repeatedly. */
  gameplayStop() {
    this.gameplayWanted = false;
    this.sendGameplay();
  }
  private sendGameplay() {
    const on = this.gameplayWanted && !this.adRunning; // an ad is never gameplay
    if (on === this.gameplaySent) return;
    this.gameplaySent = on;
    log(on ? "gameplayStart" : "gameplayStop");
    if (on) this.backend.gameplayStart();
    else this.backend.gameplayStop();
  }
  /** The player won a match (wins only, so it stays special) */
  happytime() {
    log("happytime");
    this.backend.happytime();
  }

  // ---- ads (placements are decided in #9 Monetization; nothing calls these yet) ----

  /** True when an ad could show: false on "none", with adblock, and after the portal said ads are off (Basic Launch) */
  adsAvailable() {
    return this.backend.adsAvailable();
  }
  hasAdblock() {
    return this.backend.hasAdblock();
  }
  /** A midgame video at a natural break. Resolves when it is over (or there was none). */
  async showMidgame(): Promise<void> {
    await this.runAd("midgame");
  }
  /** A rewarded video. True only if the player watched it to the end: give the reward only then. */
  showRewarded(): Promise<boolean> {
    return this.runAd("rewarded");
  }
  /** Game callbacks: pause on start, resume on end. End also comes after an ad error, so the game never stays stuck. */
  onAdStart(fn: () => void) {
    this.adStartFns.push(fn);
  }
  onAdEnd(fn: () => void) {
    this.adEndFns.push(fn);
  }

  private runAd(type: AdType): Promise<boolean> {
    if (this.adRunning) return Promise.resolve(false);
    if (!this.backend.adsAvailable()) {
      log(`ad ${type}: not available`);
      return Promise.resolve(false);
    }
    log(`ad ${type}: requested`);
    return new Promise((resolve) => {
      let started = false;
      let done = false;
      const end = (watched: boolean) => {
        if (done) return;
        done = true;
        if (started) {
          this.adRunning = false;
          this.sendMute();
          for (const fn of this.adEndFns) fn();
          this.sendGameplay();
        }
        resolve(watched);
      };
      this.backend.requestAd(type, {
        started: () => {
          if (done || started) return;
          started = true;
          log(`ad ${type}: started`);
          this.adRunning = true;
          this.sendGameplay();
          this.sendMute();
          for (const fn of this.adStartFns) fn();
        },
        finished: () => {
          log(`ad ${type}: finished`);
          end(true);
        },
        // Never a reward on an error (an unfilled ad is normal)
        error: (code) => {
          log(`ad ${type}: error ${code}`);
          end(false);
        },
      });
    });
  }

  // ---- banners (not placed yet, #9) ----

  /** A responsive banner in the div with this id (it must be visible and big enough for a banner size) */
  async showBanner(containerId: string): Promise<boolean> {
    const shown = await this.backend.showBanner(containerId);
    log(`banner ${containerId}: ${shown ? "shown" : "not shown"}`);
    return shown;
  }
  clearBanner(containerId: string) {
    this.backend.clearBanner(containerId);
  }
  clearBanners() {
    this.backend.clearBanners();
  }

  // ---- audio ----

  /** True while the game must be silent: the portal's mute switch is on, or an ad runs */
  get forcedMute() {
    return this.backend.muteAudio() || this.adRunning;
  }
  /** Called now and whenever forcedMute changes. main.ts wires it to the audio mixer. */
  onForcedMute(fn: (muted: boolean) => void) {
    this.muteFns.push(fn);
    fn(this.forcedMute);
  }
  private sendMute() {
    const m = this.forcedMute;
    if (m === this.mutedSent) return;
    this.mutedSent = m;
    log(`forced mute ${m ? "on" : "off"}`);
    for (const fn of this.muteFns) fn(m);
  }

  // ---- user ----

  /** Called now and whenever the player's name changes (login) */
  onUser(fn: (user: PlatformUser) => void) {
    this.userFns.push(fn);
    fn(this.currentUser);
  }
  /** A login is possible (CrazyGames accounts, nobody logged in yet) */
  canLogin() {
    return this.currentUser.guest && this.backend.canLogin();
  }
  /** Open the portal's login / register popup. Does nothing if the player closes it. */
  async showLogin() {
    log("showLogin");
    const u = await this.backend.showLogin();
    if (u) this.setUser(u);
  }
  private setUser(u: BackendUser | null) {
    this.currentUser = u ? { name: u.name, avatarUrl: u.avatarUrl, guest: false } : { name: guestName(), avatarUrl: null, guest: true };
    log(`user ${this.currentUser.name}${this.currentUser.guest ? " (guest)" : ""}`);
    for (const fn of this.userFns) fn(this.currentUser);
  }

  // ---- multiplayer: reserved, built with #2 (not wired yet) ----
  // CrazyGames "Online with Friends" needs these (docs/release/00_crazygames-research.md section 3):
  // SDK.game.updateRoom / leftRoom / isInstantMultiplayer / inviteParams / addJoinRoomListener / inviteLink,
  // SDK.user.getUserToken (server login) and SDK.game.settings.disableChat. They do nothing until #2.

  /** Not wired yet (#2): report the room we are in, so friends can join from CrazyGames */
  updateRoom(_room: RoomInfo) {}
  /** Not wired yet (#2): we left the room */
  leftRoom() {}
  /** Not wired yet (#2): the game was started from CrazyGames' multiplayer button: go straight into a new room */
  get isInstantMultiplayer() {
    return false;
  }
  /** Not wired yet (#2): the invite this page was opened from, or null */
  get inviteParams(): Record<string, string> | null {
    return null;
  }
  /** Not wired yet (#2): a player already in the game accepts an invite */
  onJoinRoom(_fn: (params: Record<string, string>) => void) {}
  /** Not wired yet (#2): a shareable invite link */
  inviteLink(_params: Record<string, string>): string | null {
    return null;
  }
  /** Not wired yet (#2): a 1-hour token the server checks to know who the player is (null for guests) */
  async getUserToken(): Promise<string | null> {
    return null;
  }
  /** Not wired yet (#2): the portal turned chat off */
  get chatDisabled() {
    return false;
  }

  // ---- startup ----

  /** Switch to a ready backend and replay the current state to it */
  use(backend: PlatformBackend) {
    this.backend = backend;
    log(`backend ${backend.id}`);
    if (this.loading) {
      log("loadingStart (sent to the SDK now that it is ready)");
      backend.loadingStart();
    }
    if (this.gameplaySent) {
      log("gameplayStart (sent to the SDK now that it is ready)");
      backend.gameplayStart();
    }
    backend.onSettingsChange(() => this.sendMute());
    this.sendMute();
    backend.onLogin((u) => this.setUser(u));
    const loc = backend.locale();
    if (loc) this.locale = loc;
    // The portal's device type decides touch controls and the menu (never touch detection, a CrazyGames rule).
    // A ?device= in the URL (dev testing) still wins.
    const dev = backend.deviceType();
    if (dev && !new URLSearchParams(location.search).has("device")) setDeviceType(dev);
    log(`device ${getDeviceType()}, locale ${this.locale}`);
    void backend.getUser().then((u) => {
      if (u || !this.currentUser.guest) this.setUser(u);
      else log(`user ${this.currentUser.name} (guest)`);
    });
  }

  /** No SDK after all: stay on "none" */
  done() {
    this.resolveReady();
  }
}

export const platform = new Platform();

/**
 * Pick the backend, once at startup. Doesn't block loading: the game runs on "none" until the SDK is ready.
 * Whether the SDK is loaded at all is decided from the address, in one place: wantsCrazyGamesSdk() (sdkConfig.ts).
 * Release build: on CrazyGames' domains and localhost it tries CrazyGames (falls back to "none" on adblock, offline
 * or timeout); anywhere else (GitHub Pages) it doesn't load the SDK and is "none" at once (W2H: the SDK there only
 * says "disabled" after 7 s, and loading waited 3 s for it).
 * Dev server and the normal build: "none", unless the URL has ?sdk=crazygames (localhost: the SDK's local mode,
 * with fake ads and a demo user).
 */
export async function initPlatform() {
  if (wantsCrazyGamesSdk(RELEASE, location.hostname, location.search)) {
    const backend = await startCrazyGames(log);
    if (backend) platform.use(backend);
    else log("CrazyGames SDK not available: staying on none");
  } else log("backend none");
  platform.done();
}

// Dev only: test ads and the rest from the browser console or a test script, e.g.
// await __platform.showRewarded()  (in ?sdk=crazygames local mode the SDK shows a fake ad)
if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__platform = platform;
