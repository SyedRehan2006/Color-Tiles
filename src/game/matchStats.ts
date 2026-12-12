// Match stats (P5b): who placed where, and the numbers on the results screen. Pure game logic: no DOM, no Three.js,
// no keyboard. Everything is read from the cars' own state (position, grounded, lives, fallen, the controller's
// jump counter), so it works the same for bots and, later, for other players' cars online (multiplayer-ready rule).
// Unity comparison: a plain C# class the GameManager feeds events into, not a MonoBehaviour.
//
// Per car: rounds survived, lives left, the round it went out in, its placing, falls, jumps and close calls.
// The results screen shows the table for every car and the four stat cards for you (rounds, close calls, jumps, falls).
import type { RoundState } from "./round";
import { recordMatch, type NewBests } from "./personalBests";

/** What a car must offer to be counted (Racer has all of it) */
export interface StatCar {
  readonly x: number;
  readonly z: number;
  readonly fallen: boolean;
  readonly eliminated: boolean;
  readonly tumbling: boolean;
  readonly lives: number;
  readonly isPlayer: boolean;
  readonly brain: unknown; // a bot has a brain; a person does not
  readonly carColor: number;
  readonly controller: { readonly grounded: boolean; readonly jumpCount: number };
}

/** The tile grid as the close-call check needs it */
export interface StatGrid {
  tileAt(x: number, z: number): number; // -1 = off the platform
  readonly colors: number[]; // colour index per tile
  readonly alive: boolean[]; // solid right now
}

/** One row of the results table (also handed to P6's 3D podium through src/ui/results.ts) */
export interface ResultRow {
  carIndex: number; // index into the match's car list (main.ts `racers`): the podium uses it to find the real car
  place: number; // 1 = winner
  name: string;
  color: number; // the car's body colour, 0xRRGGBB
  isPlayer: boolean;
  isBot: boolean;
  roundsSurvived: number;
  livesLeft: number;
  outRound: number; // the round it went out in; 0 = the winner (never out)
}

/** Your own numbers for the stat cards */
export interface PlayerStats {
  rounds: number;
  closeCalls: number;
  jumps: number;
  falls: number;
}

// CLOSE CALL, precisely: in a round, a car makes a close call when
//   1. it survives the round (it has not fallen when the round is settled, i.e. when the next free roam starts), and
//   2. its last ARRIVAL on a target tile came in the last CLOSE_CALL_WINDOW (0.5 s) of the countdown, or later.
// An arrival is the tick its centre is over a tile of the called colour while it is on the ground (not in the air,
// not tumbling), after not being so on the tick before. So: parked on the colour since 2 s left = no close call;
// left the target and came back at 0.3 s = close call; in the air when the timer hit 0 and landed on a target tile
// during the pause after = close call (it landed after the buzzer). Once the timer has hit 0, a car that was already
// on a target then just drives around on the target tiles; that does not count as a new arrival.
export const CLOSE_CALL_WINDOW = 0.5;

export class MatchStats {
  private cars: StatCar[] = [];
  private names: string[] = [];
  private falls: number[] = [];
  private closeCalls: number[] = [];
  private jumpsAtStart: number[] = [];
  private place: number[] = []; // 0 = still in
  private roundsSurvived: number[] = [];
  private outRound: number[] = []; // 0 = not out
  // Close-call tracking, per car (reused arrays: no garbage per tick)
  private onTarget: boolean[] = [];
  private arrivedAt: number[] = []; // seconds left on the countdown at the last arrival (Infinity = none this round)
  private atZero: number[] = []; // arrivedAt when the timer hit 0 and the car was on a target; -1 = it was not
  private landedLate: boolean[] = []; // not on a target at 0, arrived on one during the pause after
  private lastState: RoundState | "" = "";
  private finalRounds = 0; // rounds the match lasted (set with the winner)
  private playerDone = false;
  /** Which stat cards beat a personal best (set when your result is final) */
  newBests: NewBests = { rounds: false, closeCalls: false, jumps: false, falls: false };

  /** A new match: forget everything, take the cars and their names */
  reset(cars: StatCar[], names: string[]) {
    this.cars = cars;
    this.names = names;
    const n = cars.length;
    this.falls = new Array<number>(n).fill(0);
    this.closeCalls = new Array<number>(n).fill(0);
    this.jumpsAtStart = cars.map((c) => c.controller.jumpCount);
    this.place = new Array<number>(n).fill(0);
    this.roundsSurvived = new Array<number>(n).fill(0);
    this.outRound = new Array<number>(n).fill(0);
    this.onTarget = new Array<boolean>(n).fill(false);
    this.arrivedAt = new Array<number>(n).fill(Infinity);
    this.atZero = new Array<number>(n).fill(-1);
    this.landedLate = new Array<boolean>(n).fill(false);
    this.lastState = "";
    this.finalRounds = 0;
    this.playerDone = false;
    this.newBests = { rounds: false, closeCalls: false, jumps: false, falls: false };
  }

  /** A car fell (every fall costs a life, in a round or in the roam) */
  onFall(car: StatCar) {
    const i = this.cars.indexOf(car);
    if (i >= 0) this.falls[i]++;
  }

  /**
   * Cars that ran out of lives this tick, best first (the tie-break order), with the number of cars still in after
   * them and the rounds the match has completed so far. The k-th of them places aliveNow + k + 1.
   */
  recordOuts(outBestFirst: StatCar[], aliveNow: number, roundsSurvived: number) {
    outBestFirst.forEach((car, k) => {
      const i = this.cars.indexOf(car);
      if (i < 0) return;
      this.place[i] = aliveNow + k + 1;
      this.roundsSurvived[i] = roundsSurvived;
      this.outRound[i] = roundsSurvived + 1; // out during round N (or in the roam before it): "OUT RN"
    });
  }

  /** The match is decided: this car won after `rounds` rounds */
  setWinner(car: StatCar, rounds: number) {
    const i = this.cars.indexOf(car);
    if (i < 0) return;
    if (this.lastState === "result") this.settleCar(i); // the last round ended the match before it was settled
    this.place[i] = 1;
    this.roundsSurvived[i] = rounds;
    this.outRound[i] = 0;
    this.finalRounds = rounds;
  }

  /** Once per physics tick while a round runs (after the round controller has updated) */
  tick(state: RoundState, timeLeft: number, targetColor: number, grid: StatGrid) {
    if (state !== this.lastState) {
      if (state === "running") {
        // A new round: nobody has arrived yet
        this.onTarget.fill(false);
        this.arrivedAt.fill(Infinity);
        this.atZero.fill(-1);
        this.landedLate.fill(false);
      } else if (state === "result") {
        // The timer just hit 0: remember who was on a target and since when
        for (let i = 0; i < this.cars.length; i++) this.atZero[i] = this.onTarget[i] ? this.arrivedAt[i] : -1;
      }
      this.lastState = state;
    }
    if (state === "roam") return;
    for (let i = 0; i < this.cars.length; i++) {
      const c = this.cars[i];
      let on = false;
      if (!c.fallen && !c.tumbling && c.controller.grounded) {
        const tile = grid.tileAt(c.x, c.z); // (position only read for cars on the ground)
        on = tile >= 0 && grid.alive[tile] && grid.colors[tile] === targetColor;
      }
      if (on && !this.onTarget[i]) {
        if (state === "running") this.arrivedAt[i] = timeLeft;
        else if (this.atZero[i] < 0) this.landedLate[i] = true; // "result": landed after the buzzer
      }
      this.onTarget[i] = on;
    }
  }

  /** The round is over (the next roam starts): count the close calls of the cars that made it */
  settleRound() {
    for (let i = 0; i < this.cars.length; i++) this.settleCar(i);
  }

  private settleCar(i: number) {
    const c = this.cars[i];
    if (c.fallen || c.eliminated) return;
    const close = this.atZero[i] >= 0 ? this.atZero[i] <= CLOSE_CALL_WINDOW : this.landedLate[i];
    if (close) this.closeCalls[i]++;
    this.atZero[i] = -1; // counted once
    this.landedLate[i] = false;
  }

  /** Your placing so far (0 = still in) */
  placeOf(car: StatCar) {
    const i = this.cars.indexOf(car);
    return i < 0 ? 0 : this.place[i];
  }

  /** Your numbers for the stat cards */
  playerStats(): PlayerStats {
    const i = this.cars.findIndex((c) => c.isPlayer);
    if (i < 0) return { rounds: 0, closeCalls: 0, jumps: 0, falls: 0 };
    return {
      rounds: this.roundsSurvived[i],
      closeCalls: this.closeCalls[i],
      jumps: this.cars[i].controller.jumpCount - this.jumpsAtStart[i],
      falls: this.falls[i],
    };
  }

  /** Your result is final (out, or the match is over): add it to the personal bests, once per match */
  finishPlayer() {
    if (this.playerDone) return;
    const i = this.cars.findIndex((c) => c.isPlayer);
    if (i < 0 || this.place[i] === 0) return;
    this.playerDone = true;
    const s = this.playerStats();
    this.newBests = recordMatch({ place: this.place[i], cars: this.cars.length, ...s });
  }

  /** The standings, best first. Cars that are somehow still unplaced (none in a normal end) share the top places. */
  rows(): ResultRow[] {
    const rows = this.cars.map((c, i) => ({
      carIndex: i,
      place: this.place[i],
      name: this.names[i] ?? "",
      color: c.carColor,
      isPlayer: c.isPlayer,
      isBot: c.brain !== null && c.brain !== undefined,
      roundsSurvived: this.roundsSurvived[i],
      livesLeft: Math.max(0, c.eliminated ? 0 : c.lives),
      // A car out in the roam after the last round played would read "OUT R(n+1)" for a round that never came:
      // the match ended in round n, so it shows "OUT Rn" (its rounds survived still tell it apart)
      outRound: this.finalRounds > 0 ? Math.min(this.outRound[i], Math.max(1, this.finalRounds)) : this.outRound[i],
    }));
    rows.sort((a, b) => (a.place || 0.5) - (b.place || 0.5) || a.carIndex - b.carIndex);
    return rows;
  }
}
