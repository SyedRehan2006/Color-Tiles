// Personal bests (P5b): the player's record across matches. One place for it: everything is read and written here,
// through the platform layer's account-synced storage (src/platform/: CrazyGames Data module when the SDK is up and
// the player is logged in, localStorage otherwise). Unity comparison: a small save-game ScriptableObject with
// Load/Save that goes through PlayerPrefs today and a cloud save later, without the game code noticing.
//
// Shown in the main menu's "Your stats" card (src/ui/statsCard.ts) and as "NEW BEST" tags on the results screen.
import { platform } from "../platform/platform";

const KEY = "neo-rider-bests";

export interface Bests {
  matches: number; // matches whose result was decided for you (placed or won)
  wins: number;
  bestPlace: number; // 1 = won; 0 = no placing yet
  mostRounds: number; // most rounds survived in one match
  streak: number; // wins in a row right now
  bestStreak: number;
  // Bests for the results screen's stat cards
  mostCloseCalls: number;
  mostJumps: number;
  fewestFallsWin: number; // fewest falls in a match you won; -1 = no win yet
}

/** One finished match, as far as you are concerned */
export interface MatchSummary {
  place: number; // 1 = winner
  cars: number; // cars in the match (1 = driving alone: no placing, no win)
  rounds: number; // rounds survived
  closeCalls: number;
  jumps: number;
  falls: number;
}

/** Which stat cards beat a personal best this match */
export interface NewBests {
  rounds: boolean;
  closeCalls: boolean;
  jumps: boolean;
  falls: boolean;
}

const EMPTY: Bests = { matches: 0, wins: 0, bestPlace: 0, mostRounds: 0, streak: 0, bestStreak: 0, mostCloseCalls: 0, mostJumps: 0, fewestFallsWin: -1 };

let bests: Bests = { ...EMPTY };
let loaded = false;
const listeners: (() => void)[] = [];

function read(): Bests {
  try {
    const raw = platform.storage.getItem(KEY);
    if (!raw) return { ...EMPTY };
    const o = JSON.parse(raw) as Partial<Bests>;
    const out = { ...EMPTY };
    for (const k of Object.keys(EMPTY) as (keyof Bests)[]) {
      const v = o[k];
      if (typeof v === "number" && Number.isFinite(v)) out[k] = v;
    }
    return out;
  } catch {
    return { ...EMPTY };
  }
}

function write() {
  try {
    platform.storage.setItem(KEY, JSON.stringify(bests));
  } catch {
    // storage full or blocked: the bests just aren't kept this time
  }
}

/** Load once the platform is ready (the SDK's Data module is only there after init); listeners run after. */
export function initBests() {
  bests = read(); // localStorage right away (the "none" backend), so the menu never shows an empty card for long
  loaded = true;
  void platform.ready.then(() => {
    bests = read(); // the account copy, once the SDK is up
    for (const fn of listeners) fn();
  });
}

/** The current record (a copy) */
export function getBests(): Bests {
  if (!loaded) initBests();
  return { ...bests };
}

/** Run `fn` whenever the record changes (after a match, or once the account copy loads) */
export function onBestsChange(fn: () => void) {
  listeners.push(fn);
}

/**
 * Add a finished match to the record and save it. Returns which stat cards beat a personal best.
 * A "NEW BEST" only shows when there was a record to beat (not on your very first match) and the new value is
 * strictly better: more rounds, close calls and jumps; for falls, fewer falls in a win than in your best win so far.
 */
export function recordMatch(m: MatchSummary): NewBests {
  if (!loaded) initBests();
  const b = bests;
  const hadRecord = b.matches > 0;
  const solo = m.cars <= 1;
  const win = !solo && m.place === 1;
  const fresh: NewBests = {
    rounds: hadRecord && m.rounds > b.mostRounds,
    closeCalls: hadRecord && m.closeCalls > b.mostCloseCalls,
    jumps: hadRecord && m.jumps > b.mostJumps,
    falls: win && b.fewestFallsWin >= 0 && m.falls < b.fewestFallsWin,
  };
  b.matches++;
  if (!solo) {
    if (b.bestPlace === 0 || m.place < b.bestPlace) b.bestPlace = m.place;
    if (win) {
      b.wins++;
      b.streak++;
      b.bestStreak = Math.max(b.bestStreak, b.streak);
      b.fewestFallsWin = b.fewestFallsWin < 0 ? m.falls : Math.min(b.fewestFallsWin, m.falls);
    } else {
      b.streak = 0;
    }
  }
  b.mostRounds = Math.max(b.mostRounds, m.rounds);
  b.mostCloseCalls = Math.max(b.mostCloseCalls, m.closeCalls);
  b.mostJumps = Math.max(b.mostJumps, m.jumps);
  write();
  for (const fn of listeners) fn();
  return fresh;
}
