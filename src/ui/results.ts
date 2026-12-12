// The end of a match for you (P5b). Two screens, plain HTML over the 3D view, in the theme layer's two styles:
//
// 1. EliminatedCard: you ran out of lives but the match goes on. "You placed 5th" + Spectate (the default: the card
//    just shrinks to a small bar so you keep watching) + Play again (Enter). It sits at the bottom centre, so the
//    middle of the view stays free. Replaces the old mid-match placing screen.
// 2. ResultsScreen: the match is over (layout approved in mockups/ui-styles.html, "Game over (win)" / "(4th)"):
//      left   the title ("VICTORY!" / "4TH PLACE") and the PODIUM AREA: an empty, see-through box that P6's 3D podium
//             fills (the real top-3 cars in the arena scene, framed by the camera). Nothing is drawn there by P5b.
//      right  the standings for every car, your four stat cards (rounds, close calls, jumps, falls, with "NEW BEST"),
//             and Menu + Play again (Enter). Confetti on a win only (CSS, built once).
//    4:3 screens: a tighter layout (narrower right column, smaller title). Ultrawide: inside the 16:9 stage.
//
// ---- Hooks for P6 (3D podium + results camera) ----
//   onResultsShown(fn)   fn(data: ResultsData) runs right after the results screen opens. data.rows is the standings,
//                        best first; data.rows[0..2] are the podium cars, each with carIndex = its index in main.ts
//                        `racers` (so P6 can place the real car meshes) and its colour.
//   onResultsHidden(fn)  fn() runs when it closes (Play again, Menu, or a settings change restarting the match).
//   PODIUM_ELEMENT_ID    "results-podium": the element the UI leaves free for the podium. Read its
//                        getBoundingClientRect() to frame the camera; it changes with the window size (re-read on resize).
// Unity comparison: two C# events on a results-screen MonoBehaviour plus a known RectTransform to frame the camera on.
import type { NewBests } from "../game/personalBests";
import type { PlayerStats, ResultRow } from "../game/matchStats";
import { TILE_COLORS } from "../game/tileGrid";
import { releaseFocus } from "./howToPlay";
import { ordinalUpper, t } from "./strings";
import { h, uiButton } from "./theme";

/** Everything the results screen shows (and P6's podium reads) */
export interface ResultsData {
  rows: ResultRow[]; // all cars, best first
  place: number; // your placing (1 = won)
  cars: number; // cars in the match (1 = drove alone: no win possible)
  rounds: number; // rounds the match lasted
  maxLives: number;
  stats: PlayerStats; // your numbers for the stat cards
  newBests: NewBests; // which of them beat a personal best
}

/** The id of the podium area (left side of the results screen), for P6 */
export const PODIUM_ELEMENT_ID = "results-podium";

const shownFns: ((data: ResultsData) => void)[] = [];
const hiddenFns: (() => void)[] = [];
/** P6 hook: runs when the results screen opens, with the standings (rows[0..2] = the podium) */
export function onResultsShown(fn: (data: ResultsData) => void) {
  shownFns.push(fn);
}
/** P6 hook: runs when the results screen closes */
export function onResultsHidden(fn: () => void) {
  hiddenFns.push(fn);
}

const CONFETTI = 44;

const STYLE = `
.rs, .el { z-index: 6; display: none; }
.rs.show, .el.show { display: block; }
.rs .ui-in > *, .el .ui-in > * { position: absolute; }
/* While the results are up: the HUD and the pause button go (the sound button stays in its corner) */
html.rs-open .hud { visibility: hidden; }
html.rs-open .mn-pausebtn { display: none !important; }
html.rs-open .snd-btn { z-index: 7; }
html.rs-open .test-fs { display: none !important; } /* GitHub test copy's fullscreen button: not over the title */

/* ---------- results ---------- */
/* (the sizes live on .ui-in, inside the stage: container queries only reach elements inside the container) */
.rs .ui-in { --rs-m: 4cqh; --rs-rw: 92cqh; --rs-corner: calc(var(--ui-corner-btn) + max(8px, 2cqh)); }
.rs-dim { position: absolute; inset: 0; } /* the whole window, also outside the 16:9 stage on ultrawide */
.rs-left { left: var(--rs-m); top: var(--rs-m); bottom: var(--rs-m); width: calc(100cqw - var(--rs-rw) - var(--rs-corner) - 3 * var(--rs-m)); }
.rs-title { position: absolute; left: 0; right: 0; top: 0; text-align: center; }
.rs-title .big { display: block; font-family: var(--ui-font-display); font-weight: var(--ui-display-w); font-size: max(28px, 9cqh); line-height: 1; white-space: nowrap; }
.rs-title small { display: block; margin-top: max(6px, 1.4cqh); font-size: max(11px, 2.2cqh); letter-spacing: .25em; }
#${PODIUM_ELEMENT_ID} { position: absolute; left: 0; right: 0; bottom: 2cqh; height: 62cqh; pointer-events: none; }
.rs-right { right: calc(var(--rs-m) + var(--rs-corner)); top: var(--rs-m); bottom: var(--rs-m); width: var(--rs-rw); display: flex; flex-direction: column; gap: max(8px, 2.2cqh); }
.rs-right > * { position: relative; flex: none; }
.rs-table { padding: max(4px, 1.2cqh) max(4px, 1.4cqh); min-height: 0; flex: 0 1 auto; overflow: hidden; }
.rs-row { display: grid; grid-template-columns: max(18px, 5cqh) minmax(0, 1fr) max(44px, 11cqh) max(48px, 13cqh) max(56px, 14cqh); align-items: center;
  gap: max(4px, 1cqh); height: max(20px, 5.3cqh); padding: 0 max(4px, 1cqh); font-size: max(12px, 2.4cqh); border-radius: max(3px, .6cqh); }
.rs-row.head { height: max(16px, 3.4cqh); font-size: max(10px, 1.7cqh); letter-spacing: .15em; }
.rs-row .pos { font-family: var(--ui-font-display); font-weight: var(--ui-display-w); font-size: 1.15em; }
.rs-row .who { display: flex; align-items: center; gap: max(4px, 1cqh); min-width: 0; }
.rs-row .who span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
.rs-row .c { text-align: center; white-space: nowrap; }
.rs-row .lv { display: flex; gap: max(2px, .4cqh); justify-content: center; }
.rs-row .lv .ui-heart { width: max(10px, 2.2cqh); height: max(10px, 2.2cqh); }
.rs-chip { flex: none; width: max(14px, 3.4cqh); height: max(9px, 2cqh); border-radius: max(2px, .5cqh); background: var(--c); }
.rs-tag { flex: none; font-size: .62em; padding: .12em .45em; border-radius: .3em; letter-spacing: .08em; }
.rs-stats { display: flex; gap: max(6px, 1.2cqh); }
.rs-stat { flex: 1; padding: max(6px, 1.2cqh) max(4px, 1cqh); text-align: center; position: relative; min-width: 0; }
.rs-stat b { display: block; font-family: var(--ui-font-display); font-weight: var(--ui-display-w); font-size: max(16px, 4.4cqh); line-height: 1; }
.rs-stat small { display: block; font-size: max(9px, 1.7cqh); letter-spacing: .1em; margin-top: max(2px, .6cqh); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.rs-best { position: absolute; top: max(-9px, -1.4cqh); left: 50%; translate: -50% 0; font-size: max(9px, 1.5cqh); padding: .2em .55em; white-space: nowrap; font-style: normal; }
.rs-btns { display: flex; gap: max(8px, 1.6cqh); margin-top: auto; }
.rs-btns .ui-btn { flex: 1; }
.rs-btns .ui-btn.primary { flex: 2; font-size: max(18px, 4.6cqh); }
.rs-btns .ui-btn.primary kbd.ui-key { font-size: .42em; }
html.ui-touch .rs-btns kbd.ui-key, html.ui-touch .el kbd.ui-key { display: none; }
.rs-confetti { inset: 0; overflow: hidden; display: none; }
.rs.win .rs-confetti { display: block; }
.rs-confetti i { position: absolute; top: -4cqh; width: max(5px, 1.2cqh); height: max(8px, 2cqh); background: var(--c); animation: rs-fall var(--t) linear var(--d) infinite; }
@keyframes rs-fall { to { translate: var(--x) 110cqh; rotate: 720deg; } }
/* entrance */
.rs.show .rs-title { animation: rs-slam .55s cubic-bezier(.2, 1.4, .4, 1) both; }
.rs.show .rs-in-slide { animation: rs-slide .45s ease-out both; }
.rs.show .rs-in-pop { animation: rs-pop .4s cubic-bezier(.2, 1.4, .4, 1) both; }
@keyframes rs-slam { from { opacity: 0; transform: scale(1.8); } to { opacity: 1; transform: scale(1); } }
@keyframes rs-slide { from { opacity: 0; translate: 6cqh 0; } to { opacity: 1; translate: 0 0; } }
@keyframes rs-pop { from { opacity: 0; transform: scale(.6); } to { opacity: 1; transform: scale(1); } }
/* 4:3 and other near-square screens: a narrower right column and a smaller title */
@container (max-aspect-ratio: 3/2) {
  .rs .ui-in { --rs-m: 3cqh; --rs-rw: min(92cqh, 58cqw); }
  .rs-title .big { font-size: max(22px, min(6.5cqh, 3.6cqw)); white-space: normal; }
  .rs-title small { letter-spacing: .12em; }
}

/* ---------- eliminated card ---------- */
.el-card { left: 50%; bottom: max(12px, 5cqh); transform: translateX(-50%); display: flex; align-items: center; gap: max(10px, 2.4cqh);
  padding: max(8px, 1.6cqh) max(10px, 2cqh) max(8px, 1.6cqh) max(14px, 3cqh); pointer-events: auto; max-width: 96cqw; }
.el-place { display: flex; flex-direction: column; align-items: center; line-height: 1; white-space: nowrap; }
.el-place small { font-size: max(10px, 1.8cqh); letter-spacing: .2em; }
.el-place b { font-family: var(--ui-font-display); font-weight: var(--ui-display-w); font-size: max(26px, 7cqh); margin: max(2px, .6cqh) 0; }
.el-btns { display: flex; gap: max(8px, 1.4cqh); }
.el-btns .ui-btn.primary kbd.ui-key { font-size: .5em; }
.el-mini { display: none; font-size: max(13px, 2.6cqh); letter-spacing: .12em; white-space: nowrap; }
.el.min .el-place, .el.min .el-spectate { display: none; }
.el.min .el-mini { display: block; }
.el.min .el-card { padding-left: max(12px, 2.4cqh); }
.el.show .el-card { animation: el-in .35s cubic-bezier(.2, 1.3, .4, 1) both; }
@keyframes el-in { from { opacity: 0; translate: 0 6cqh; } to { opacity: 1; translate: 0 0; } }

/* ================= NEON ================= */
html[data-ui-style="neon"] .rs-dim { background: linear-gradient(90deg, transparent 30%, #0d0424b3 62%, #0d0424e6); }
html[data-ui-style="neon"] .rs-title .big { color: #fff; text-shadow: 0 0 2cqh var(--ui-accent-2), 0 0 6cqh #b03dff, 0 0 .5cqh #000; }
html[data-ui-style="neon"] .rs.win .rs-title .big { color: #fff6c8; text-shadow: 0 0 2cqh #ffd54a, 0 0 6cqh #ff9a3d, 0 0 .5cqh #000; }
html[data-ui-style="neon"] .rs-title small { color: var(--ui-accent); text-shadow: 0 0 1cqh var(--ui-accent), 0 0 .4cqh #000; }
html[data-ui-style="neon"] .rs-row.head { color: var(--ui-accent); }
html[data-ui-style="neon"] .rs-row:not(.head) { border-bottom: 1px solid #ffffff10; }
html[data-ui-style="neon"] .rs-row.me { background: #3df5ff22; box-shadow: inset 0 0 0 max(1.5px, .25cqh) var(--ui-accent); }
html[data-ui-style="neon"] .rs-chip { box-shadow: 0 0 1cqh var(--c); }
html[data-ui-style="neon"] .rs-tag { border: 1px solid #ffffff55; color: var(--ui-fg-dim); }
html[data-ui-style="neon"] .rs-tag.you { background: var(--ui-accent); color: var(--ui-ink); border-color: var(--ui-accent); }
html[data-ui-style="neon"] .rs-stat b { color: #fff; text-shadow: 0 0 1.2cqh var(--ui-accent-2); }
html[data-ui-style="neon"] .rs-stat small { color: var(--ui-accent); }
html[data-ui-style="neon"] .rs-best { background: var(--ui-yellow); color: var(--ui-ink); border-radius: .3em; box-shadow: 0 0 1.2cqh #ffe500; }
html[data-ui-style="neon"] .el-place small, html[data-ui-style="neon"] .el-mini { color: var(--ui-accent); }
html[data-ui-style="neon"] .el-place b { color: #fff; text-shadow: 0 0 2cqh var(--ui-accent-2); }

/* ================= JUICY ================= */
html[data-ui-style="juicy"] .rs-dim { background: linear-gradient(90deg, transparent 30%, #1a0f3a99 62%, #1a0f3ad0); }
html[data-ui-style="juicy"] .rs-title .big { color: #fff; -webkit-text-stroke: max(3px, .6cqh) var(--ui-ink); paint-order: stroke fill; text-shadow: 0 max(4px, 1.1cqh) 0 var(--ui-ink); transform: rotate(-3deg); }
html[data-ui-style="juicy"] .rs.win .rs-title .big { color: var(--ui-yellow); }
html[data-ui-style="juicy"] .rs-title small { color: #fff; text-shadow: 0 .3cqh 0 var(--ui-ink); }
html[data-ui-style="juicy"] .rs-row.head { color: #7a6fb0; }
html[data-ui-style="juicy"] .rs-row:not(.head):nth-child(even) { background: #f3f0ff; }
html[data-ui-style="juicy"] .rs-row.me { background: var(--ui-yellow) !important; box-shadow: 0 .4cqh 0 #c99a00; }
html[data-ui-style="juicy"] .rs-row .pos { color: var(--ui-ink); }
html[data-ui-style="juicy"] .rs-chip { box-shadow: 0 0 0 max(1.5px, .3cqh) var(--ui-ink); }
html[data-ui-style="juicy"] .rs-tag { background: var(--ui-ink); color: #fff; }
html[data-ui-style="juicy"] .rs-tag.you { background: #ff4f9a; }
html[data-ui-style="juicy"] .rs-row .lv .ui-heart.lost { background: #1a0f3a33; }
html[data-ui-style="juicy"] .rs-stat b { color: var(--ui-ink); }
html[data-ui-style="juicy"] .rs-stat small { color: #7a6fb0; }
html[data-ui-style="juicy"] .rs-best { background: #ff4f9a; color: #fff; border-radius: .5em; box-shadow: 0 .3cqh 0 var(--ui-ink); }
html[data-ui-style="juicy"] .el-place small, html[data-ui-style="juicy"] .el-mini { color: #7a6fb0; }
html[data-ui-style="juicy"] .el-place b { color: var(--ui-ink); }
`;

let styled = false;
function addStyle() {
  if (styled) return;
  styled = true;
  const style = document.createElement("style");
  style.textContent = STYLE;
  document.head.appendChild(style);
}

function hex(color: number) {
  return "#" + color.toString(16).padStart(6, "0");
}

// Text with < > & made harmless (names come from players later)
function esc(s: string) {
  return s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
}

function layer(cls: string) {
  const root = h("div", `${cls} ui-layer`);
  const stage = h("div", "ui-stage");
  const inner = h("div", "ui-in");
  stage.appendChild(inner);
  root.appendChild(stage);
  return { root, inner };
}

export interface EndCallbacks {
  onPlayAgain: () => void;
  onMenu: () => void;
}

/** The full results screen (match over) */
export class ResultsScreen {
  private root: HTMLDivElement;
  private titleBig: HTMLElement;
  private titleSub: HTMLElement;
  private table: HTMLDivElement;
  private statsBox: HTMLDivElement;
  private open = false;

  constructor(cb: EndCallbacks) {
    addStyle();
    const { root, inner } = layer("rs");
    this.root = root;
    let confetti = "";
    for (let i = 0; i < CONFETTI; i++) {
      const c = hex(TILE_COLORS[i % TILE_COLORS.length].hex);
      confetti += `<i style="left:${(i * 37) % 100}%;--c:${c};--t:${(2.4 + (i % 5) * 0.4).toFixed(1)}s;--d:${(-(i % 9) * 0.35).toFixed(2)}s;--x:${((i % 7) - 3) * 4}cqh"></i>`;
    }
    root.prepend(h("div", "rs-dim"));
    inner.innerHTML = `
      <div class="rs-confetti">${confetti}</div>
      <div class="rs-left"><div class="rs-title"><span class="big"></span><small></small></div><div id="${PODIUM_ELEMENT_ID}"></div></div>
      <div class="rs-right">
        <div class="rs-table ui-panel rs-in-slide"></div>
        <div class="rs-stats"></div>
        <div class="rs-btns rs-in-pop" style="animation-delay:.9s"></div>
      </div>`;
    this.titleBig = inner.querySelector(".rs-title .big")!;
    this.titleSub = inner.querySelector(".rs-title small")!;
    this.table = inner.querySelector(".rs-table")!;
    this.statsBox = inner.querySelector(".rs-stats")!;
    inner.querySelector(".rs-btns")!.append(
      uiButton(t("menu"), "", cb.onMenu),
      uiButton(`${t("playAgain")} <kbd class="ui-key">${t("keyEnter")}</kbd>`, "primary", cb.onPlayAgain),
    );
    document.body.appendChild(root);
  }

  get isOpen() {
    return this.open;
  }

  /** Open with this match's results (builds the table: once per match, not per frame) */
  show(d: ResultsData) {
    const solo = d.cars <= 1;
    const win = !solo && d.place === 1;
    const winner = d.rows[0];
    this.root.classList.toggle("win", win);
    this.titleBig.textContent = win ? t("victory") : solo ? t("gameOver") : `${ordinalUpper(d.place)} ${t("place")}`;
    const roundsText = `${d.rounds} ${d.rounds === 1 ? t("roundWord") : t("roundsWord")}`;
    const me = d.rows.find((r) => r.isPlayer);
    this.titleSub.textContent = win
      ? `${t("lastCarStanding")} · ${roundsText}`
      : solo || !me
        ? roundsText
        : `${t("outInRound")} ${me.outRound} · ${(winner?.name ?? "").toUpperCase()} ${t("wins")}`;

    // Standings
    let html = `<div class="rs-row head"><span>#</span><span>${t("colPlayer")}</span><span class="c">${t("colRounds")}</span><span class="c">${t("colLives")}</span><span class="c">${t("colResult")}</span></div>`;
    d.rows.forEach((r, i) => {
      let hearts = "";
      if (r.livesLeft > 0) for (let k = 0; k < d.maxLives; k++) hearts += `<i class="ui-heart${k < r.livesLeft ? "" : " lost"}"></i>`;
      else hearts = "–";
      const tags = (r.isBot ? `<em class="rs-tag">${t("tagBot")}</em>` : "") + (r.isPlayer ? `<em class="rs-tag you">${t("tagYou")}</em>` : "");
      const result = r.outRound === 0 ? (solo ? "–" : t("winner")) : `${t("outR")}${r.outRound}`;
      html += `<div class="rs-row rs-in-slide${r.isPlayer ? " me" : ""}" style="animation-delay:${(0.25 + i * 0.06).toFixed(2)}s">
        <span class="pos">${r.place}</span>
        <span class="who"><i class="rs-chip" style="--c:${hex(r.color)}"></i><span>${esc(r.name)}</span>${tags}</span>
        <span class="c">${r.roundsSurvived}</span><span class="lv">${hearts}</span><span class="c">${result}</span></div>`;
    });
    this.table.innerHTML = html;

    // Your four stat cards
    const cards: [number, string, boolean][] = [
      [d.stats.rounds, t("statRounds"), d.newBests.rounds],
      [d.stats.closeCalls, t("statCloseCalls"), d.newBests.closeCalls],
      [d.stats.jumps, t("statJumps"), d.newBests.jumps],
      [d.stats.falls, t("statFalls"), d.newBests.falls],
    ];
    this.statsBox.innerHTML = cards
      .map(([n, label, best], i) =>
        `<div class="rs-stat ui-panel rs-in-pop" style="animation-delay:${(0.75 + i * 0.08).toFixed(2)}s">${best ? `<em class="rs-best">${t("newBest")}</em>` : ""}<b>${n}</b><small>${label}</small></div>`)
      .join("");

    this.open = true;
    this.root.classList.add("show");
    document.documentElement.classList.add("rs-open");
    for (const fn of shownFns) fn(d);
  }

  hide() {
    if (!this.open) return;
    this.open = false;
    this.root.classList.remove("show", "win");
    document.documentElement.classList.remove("rs-open");
    releaseFocus(this.root);
    for (const fn of hiddenFns) fn();
  }
}

/** The small card when you are out but the match goes on */
export class EliminatedCard {
  private root: HTMLDivElement;
  private placeEl: HTMLElement;
  private ofEl: HTMLElement;
  private mini: HTMLElement;
  private open = false;

  constructor(cb: { onPlayAgain: () => void }) {
    addStyle();
    const { root, inner } = layer("el");
    this.root = root;
    inner.innerHTML = `
      <div class="el-card ui-panel">
        <div class="el-place"><small>${t("youPlaced")}</small><b></b><small class="el-of"></small></div>
        <div class="el-mini"></div>
        <div class="el-btns"></div>
      </div>`;
    this.placeEl = inner.querySelector(".el-place b")!;
    this.ofEl = inner.querySelector(".el-of")!;
    this.mini = inner.querySelector(".el-mini")!;
    const spectate = uiButton(t("spectate"), "el-spectate", () => this.root.classList.add("min"));
    inner.querySelector(".el-btns")!.append(
      spectate,
      uiButton(`${t("playAgain")} <kbd class="ui-key">${t("keyEnter")}</kbd>`, "primary", cb.onPlayAgain),
    );
    document.body.appendChild(root);
  }

  get isOpen() {
    return this.open;
  }

  /** You placed `place` of `cars`. Spectating is the default: doing nothing keeps watching. */
  show(place: number, cars: number) {
    this.placeEl.textContent = ordinalUpper(place);
    this.ofEl.textContent = `${t("ofCars")} ${cars}`;
    this.mini.textContent = `${ordinalUpper(place)} · ${t("spectating")}`;
    this.root.classList.remove("min");
    this.root.classList.add("show");
    document.documentElement.classList.add("el-open"); // the HUD's notices move up, out of the card's way
    this.open = true;
  }

  hide() {
    if (!this.open) return;
    this.open = false;
    this.root.classList.remove("show", "min");
    document.documentElement.classList.remove("el-open");
    releaseFocus(this.root);
  }
}
