// On-screen display during a match (plain HTML on top of the canvas). Unity comparison: a screen-space overlay Canvas.
// P5b layout (mockups/ui-styles.html, screen "In-game HUD" + "Lives-left moment"; docs/release/09 Part 2):
//   top left    hearts (lives, always on screen)
//   top centre  "GET TO" + the called colour itself (a swatch in that colour, not only the word) + the countdown ring,
//               the round chip under it (with "outer ring falls after this round" when it will)
//   top right   cars left (number + one pip per car), then the pause and sound buttons in the corner (those two are
//               fixed buttons from menus.ts / audioUi.ts, placed at the same corner anchor: theme.ts --ui-edge)
//   centre      the big colour pop at a round start, and the lives-left moment after a fall
//   bottom      notices ("Sudden death", ...); on phones/tablets under the colour call instead (the touch controls
//               own the bottom corners)
// Sizes follow the screen height with px minimums (theme.ts "match height"), inside the theme's .ui-stage (16:9 on
// wide desktops, full width on phones). Nothing here goes below touchInput.ts TOUCH_PARAMS.topReserve (150 px) on
// the right, where the touch buttons start.
//
// Per-frame rule: setTime / setSpectate / setRespawn / setAlive / setLives only touch the page when their value
// changed, and no call reads layout (no forced layouts).
import { t } from "./strings";
import { h } from "./theme";

// The pop-in animations' keyframes, each used under two names (restartAnimation)
const NOTICE_KEYS = "0% { opacity: 0; } 8% { opacity: 1; } 80% { opacity: 1; } 100% { opacity: 0; }";
const POP_KEYS =
  "0% { opacity: 0; transform: translate(-50%, -50%) scale(0.6); } 15% { opacity: 1; transform: translate(-50%, -50%) scale(1.1); } " +
  "70% { opacity: 1; transform: translate(-50%, -50%) scale(1); } 100% { opacity: 0; transform: translate(-50%, -50%) scale(1); }";
// Lives-left moment: in fast, held about 1.3 s, out (2.2 s in all). Pointer events stay off, so it never blocks.
const LL_KEYS = "0% { opacity: 0; } 8% { opacity: 1; } 65% { opacity: 1; } 100% { opacity: 0; }";
const LL_BIG_KEYS =
  "0% { transform: scale(2.2) rotate(var(--ll-rot)); opacity: 0; } 14% { transform: scale(.92) rotate(var(--ll-rot)); opacity: 1; } " +
  "22% { transform: scale(1.04) rotate(var(--ll-rot)); } 30%, 100% { transform: scale(1) rotate(var(--ll-rot)); }";

const RING_LEN = 264; // the countdown ring's circumference (r = 42 in a 100 x 100 box)
const RING_STEPS = 48; // the ring moves in this many steps per countdown (a DOM write per step, not per frame)
const MAX_PIPS = 16; // more cars than this: the number only

const STYLE = `
.hud { z-index: 3; }
.hud .ui-in > * { position: absolute; }
.hd-lives { left: max(10px, 4cqh); top: max(10px, 4cqh); display: flex; gap: max(4px, 1cqh); }

.hd-call { left: 50%; top: max(8px, 3cqh); transform: translateX(-50%); display: flex; flex-direction: column; align-items: center; gap: max(4px, 1cqh); }
.hd-label { font-size: max(12px, 2.4cqh); letter-spacing: .3em; white-space: nowrap; }
.hd-row { display: flex; align-items: center; gap: max(8px, 1.6cqh); }
.hd-swatch { --c: #8a93a6; display: flex; align-items: center; font-family: var(--ui-font-display); font-weight: var(--ui-display-w);
  font-size: max(24px, 7cqh); line-height: 1; padding: max(6px, 1.3cqh) max(14px, 3cqh); white-space: nowrap; }
.hd-timer { position: relative; flex: none; width: max(44px, 10cqh); height: max(44px, 10cqh); display: grid; place-items: center;
  font-family: var(--ui-font-display); font-weight: var(--ui-display-w); font-size: max(20px, 4.6cqh); font-variant-numeric: tabular-nums; }
.hd-timer svg { position: absolute; inset: 0; width: 100%; height: 100%; transform: rotate(-90deg); }
.hd-timer circle { fill: none; stroke-width: 7; }
.hd-timer .track { opacity: .25; }
.hd-timer .ring { stroke-dasharray: ${RING_LEN}; stroke-dashoffset: 0; }
.hd-timer span { position: relative; }
.hd-round { font-size: max(11px, 2cqh); letter-spacing: .25em; padding: max(2px, .5cqh) max(8px, 1.6cqh); white-space: nowrap; text-align: center; }
.hd-round em { display: none; font-style: normal; letter-spacing: .12em; margin-left: .8em; }
.hd-round.ring em { display: inline; }

.hd-cars { right: calc(max(10px, 4cqh) + var(--ui-corner-btn) + max(8px, 2cqh)); top: max(10px, 4cqh); text-align: right; }
.hd-cars .num { font-family: var(--ui-font-display); font-weight: var(--ui-display-w); font-size: max(22px, 6cqh); line-height: 1; }
.hd-cars .num span { font-size: .55em; opacity: .7; }
.hd-cars small { display: block; font-size: max(11px, 1.9cqh); letter-spacing: .2em; margin-top: max(2px, .4cqh); white-space: nowrap; }
.hd-pips { display: flex; gap: max(3px, .6cqh); justify-content: flex-end; margin-top: max(3px, .8cqh); }
.hd-pips i { width: max(7px, 1.5cqh); height: max(7px, 1.5cqh); border-radius: 50%; }

.hd-spectate { left: 50%; top: max(122px, 27cqh); transform: translateX(-50%); display: none; flex-direction: column; align-items: center; gap: 2px;
  padding: max(4px, .8cqh) max(14px, 2.6cqh); white-space: nowrap; }
.hd-spectate.show { display: flex; }
.hd-spectate small { font-size: max(11px, 1.9cqh); letter-spacing: .3em; }
.hd-spectate b { font-size: max(16px, 3.2cqh); letter-spacing: .06em; }

.hd-notice { left: 50%; bottom: max(14px, 6cqh); transform: translateX(-50%); font-size: max(12px, 2.4cqh); letter-spacing: .1em;
  padding: max(5px, 1cqh) max(12px, 2.4cqh); white-space: nowrap; opacity: 0; }
html.ui-touch .hd-notice, html.el-open .hd-notice { bottom: auto; top: max(160px, 36cqh); }
.hd-notice.go { animation: hd-notice 3s ease-out; }
.hd-notice.go2 { animation: hd-notice2 3s ease-out; }
@keyframes hd-notice { ${NOTICE_KEYS} }
@keyframes hd-notice2 { ${NOTICE_KEYS} }

.hd-flash { left: 50%; top: 42%; transform: translate(-50%, -50%); font-family: var(--ui-font-display); font-weight: var(--ui-display-w);
  font-size: max(40px, 13cqh); letter-spacing: .06em; white-space: nowrap; color: #fff; opacity: 0; }
.hd-flash.go { animation: hd-pop 1.1s ease-out; }
.hd-flash.go2 { animation: hd-pop2 1.1s ease-out; }
@keyframes hd-pop { ${POP_KEYS} }
@keyframes hd-pop2 { ${POP_KEYS} }

/* Lives-left moment */
.hd-ll { inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: max(8px, 2cqh); opacity: 0; visibility: hidden; }
.hd-ll.go { visibility: visible; animation: hd-ll 2.2s ease-out forwards; }
.hd-ll.go2 { visibility: visible; animation: hd-ll2 2.2s ease-out forwards; }
@keyframes hd-ll { ${LL_KEYS} }
@keyframes hd-ll2 { ${LL_KEYS} }
.hd-ll-dim { position: absolute; inset: 0; }
.hd-ll-hearts { position: relative; display: flex; gap: max(8px, 2cqh); }
.hd-ll-hearts .ui-heart { width: max(40px, 11cqh); height: max(40px, 11cqh); }
.hd-ll-hearts .ui-heart.breaking { animation: hd-break 1.2s ease-in .25s both; }
@keyframes hd-break { 0% { transform: scale(1); } 20% { transform: scale(1.25); } 100% { transform: scale(.6) translateY(4cqh) rotate(25deg); opacity: .25; } }
.hd-ll-big { --ll-rot: 0deg; position: relative; font-family: var(--ui-font-display); font-weight: var(--ui-display-w); font-size: max(34px, 11cqh);
  line-height: 1; white-space: nowrap; }
.hd-ll.go .hd-ll-big { animation: hd-llbig 2.2s ease-out both; }
.hd-ll.go2 .hd-ll-big { animation: hd-llbig2 2.2s ease-out both; }
@keyframes hd-llbig { ${LL_BIG_KEYS} }
@keyframes hd-llbig2 { ${LL_BIG_KEYS} }
.hd-ll small { position: relative; font-size: max(12px, 2.6cqh); letter-spacing: .2em; white-space: nowrap; }

/* ================= NEON ================= */
html[data-ui-style="neon"] .hd-label { color: #fff; text-shadow: 0 0 1cqh #000, 0 0 .4cqh #000; }
html[data-ui-style="neon"] .hd-swatch { color: #fff; background: #0d0424cc; border: max(2px, .5cqh) solid var(--c); border-radius: max(6px, 1cqh);
  box-shadow: 0 0 3cqh var(--c), inset 0 0 2.5cqh var(--c); text-shadow: 0 0 2cqh var(--c), 0 0 .4cqh #000; }
html[data-ui-style="neon"] .hd-timer { color: #fff; text-shadow: 0 0 1.2cqh var(--ui-accent); }
html[data-ui-style="neon"] .hd-timer circle { stroke: var(--ui-accent); }
html[data-ui-style="neon"] .hd-timer .ring { filter: drop-shadow(0 0 4px var(--ui-accent)); }
html[data-ui-style="neon"] .hd-timer.urgent { color: #ff5a7a; text-shadow: 0 0 1.4cqh #ff2d6f; }
html[data-ui-style="neon"] .hd-timer.urgent circle { stroke: #ff2d6f; }
html[data-ui-style="neon"] .hd-round { color: var(--ui-accent); }
html[data-ui-style="neon"] .hd-round em { color: var(--ui-yellow); }
html[data-ui-style="neon"] .hd-cars .num { color: #fff; text-shadow: 0 0 1.5cqh var(--ui-accent-2), 0 0 .4cqh #000; }
html[data-ui-style="neon"] .hd-cars small { color: var(--ui-accent-2); text-shadow: 0 0 .5cqh #000; }
html[data-ui-style="neon"] .hd-pips i { background: var(--ui-accent-2); box-shadow: 0 0 .8cqh var(--ui-accent-2); }
html[data-ui-style="neon"] .hd-pips i.out { background: #ffffff25; box-shadow: none; }
html[data-ui-style="neon"] .hd-spectate small { color: var(--ui-accent); }
html[data-ui-style="neon"] .hd-notice { color: var(--ui-yellow); }
html[data-ui-style="neon"] .hd-flash { text-shadow: 0 0 2cqh currentColor, 0 0 .6cqh #000; }
html[data-ui-style="neon"] .hd-ll-dim { background: radial-gradient(transparent 35%, #0d042488); }
html[data-ui-style="neon"] .hd-ll-big { color: #fff; text-shadow: 0 0 2cqh var(--ui-heart), 0 0 6cqh var(--ui-heart); }
html[data-ui-style="neon"] .hd-ll small { color: var(--ui-accent); text-shadow: 0 0 .6cqh #000; }

/* ================= JUICY ================= */
html[data-ui-style="juicy"] .hd-label { color: #fff; text-shadow: 0 .3cqh 0 var(--ui-ink); }
html[data-ui-style="juicy"] .hd-swatch { color: #fff; background: var(--c); border-radius: max(10px, 1.8cqh); transform: skewX(-8deg) rotate(-2deg);
  -webkit-text-stroke: max(2px, .35cqh) var(--ui-ink); paint-order: stroke fill; box-shadow: 0 0 0 max(3px, .6cqh) #fff, 0 max(5px, 1.2cqh) 0 max(3px, .6cqh) var(--ui-ink); }
html[data-ui-style="juicy"] .hd-timer { color: #fff; -webkit-text-stroke: max(1.5px, .3cqh) var(--ui-ink); paint-order: stroke fill; background: var(--ui-ink); border-radius: 50%; }
html[data-ui-style="juicy"] .hd-timer .track { stroke: #fff; }
html[data-ui-style="juicy"] .hd-timer .ring { stroke: var(--ui-yellow); }
html[data-ui-style="juicy"] .hd-timer.urgent .ring { stroke: #ff3b6b; }
html[data-ui-style="juicy"] .hd-round { color: var(--ui-ink); background: #fff; border-radius: 99px; box-shadow: 0 .4cqh 0 #00000055; }
html[data-ui-style="juicy"] .hd-round em { color: #ff4f9a; }
html[data-ui-style="juicy"] .hd-cars .num { color: #fff; -webkit-text-stroke: max(2px, .4cqh) var(--ui-ink); paint-order: stroke fill; text-shadow: 0 .6cqh 0 var(--ui-ink); }
html[data-ui-style="juicy"] .hd-cars small { color: #fff; text-shadow: 0 .3cqh 0 var(--ui-ink); }
html[data-ui-style="juicy"] .hd-pips i { background: var(--ui-yellow); box-shadow: 0 .3cqh 0 var(--ui-ink); }
html[data-ui-style="juicy"] .hd-pips i.out { background: #ffffff40; }
html[data-ui-style="juicy"] .hd-spectate small { color: #7a6fb0; }
html[data-ui-style="juicy"] .hd-notice { color: var(--ui-ink); }
html[data-ui-style="juicy"] .hd-flash { -webkit-text-stroke: max(3px, .7cqh) var(--ui-ink); paint-order: stroke fill; text-shadow: 0 1.2cqh 0 var(--ui-ink); }
html[data-ui-style="juicy"] .hd-ll-dim { background: radial-gradient(transparent 35%, #1a0f3a80); }
html[data-ui-style="juicy"] .hd-ll-big { --ll-rot: -3deg; color: #fff; -webkit-text-stroke: max(3px, .7cqh) var(--ui-ink); paint-order: stroke fill; text-shadow: 0 1.2cqh 0 var(--ui-ink); }
html[data-ui-style="juicy"] .hd-ll small { color: #fff; text-shadow: 0 .3cqh 0 var(--ui-ink); }
`;

// Restart an element's pop-in animation (W2I). Before, the class was taken off and put back with a read of offsetWidth
// in between, which makes the browser lay out the whole page right then, in the middle of the frame: 5-12 ms of our
// code at a round start on a slowed-down CPU. Now it switches between two classes whose animations are copies of each
// other with different names: a new animation name starts the animation over, with no layout until the browser draws.
function restartAnimation(el: HTMLElement) {
  const second = el.classList.contains("go");
  el.classList.toggle("go", !second);
  el.classList.toggle("go2", second);
}

function hex(color: number) {
  return "#" + color.toString(16).padStart(6, "0");
}

export class Hud {
  private root: HTMLDivElement;
  private livesBox: HTMLDivElement;
  private hearts: HTMLElement[] = [];
  private call: HTMLDivElement;
  private label: HTMLDivElement;
  private swatch: HTMLDivElement;
  private timer: HTMLDivElement;
  private timerNum: HTMLSpanElement;
  private ring: SVGCircleElement;
  private roundChip: HTMLDivElement;
  private roundText: HTMLSpanElement;
  private cars: HTMLDivElement;
  private carsNum: HTMLDivElement;
  private pips: HTMLDivElement;
  private spectate: HTMLDivElement;
  private spectateTime: HTMLElement;
  private notice: HTMLDivElement;
  private flash: HTMLDivElement;
  private ll: HTMLDivElement;
  private llHearts: HTMLDivElement;
  private llBig: HTMLDivElement;
  private llLine: HTMLElement;

  private shownSeconds = -1;
  private ringTotal = 0; // seconds the current countdown started with (the ring's full length)
  private ringStep = -1;
  private spectateKey = "";
  private respawnKey = "";
  private livesKey = "";
  private aliveKey = "";
  private pipTotal = -1;
  private llShowing = false; // the lives-left moment is on screen (the spectate pill waits for it)

  constructor() {
    const style = document.createElement("style");
    style.textContent = STYLE;
    document.head.appendChild(style);

    this.root = h("div", "hud ui-layer");
    const stage = h("div", "ui-stage");
    const inner = h("div", "ui-in");
    stage.appendChild(inner);
    this.root.appendChild(stage);
    inner.innerHTML = `
      <div class="hd-lives"></div>
      <div class="hd-call">
        <div class="hd-label"></div>
        <div class="hd-row">
          <div class="hd-swatch"></div>
          <div class="hd-timer"><svg viewBox="0 0 100 100"><circle class="track" cx="50" cy="50" r="42"/><circle class="ring" cx="50" cy="50" r="42"/></svg><span></span></div>
        </div>
        <div class="hd-round ui-panel"><span></span><em>${t("ringFalls")}</em></div>
      </div>
      <div class="hd-cars"><div class="num"></div><small>${t("carsLeft")}</small><div class="hd-pips"></div></div>
      <div class="hd-spectate ui-panel"><small>${t("spectating")}</small><b></b></div>
      <div class="hd-notice ui-panel"></div>
      <div class="hd-flash"></div>
      <div class="hd-ll"><div class="hd-ll-dim"></div><div class="hd-ll-hearts"></div><div class="hd-ll-big"></div><small></small></div>`;
    document.body.appendChild(this.root);

    const q = <T extends Element>(sel: string) => inner.querySelector(sel) as T;
    this.livesBox = q(".hd-lives");
    this.call = q(".hd-call");
    this.label = q(".hd-label");
    this.swatch = q(".hd-swatch");
    this.timer = q(".hd-timer");
    this.timerNum = q(".hd-timer span");
    this.ring = q(".hd-timer .ring");
    this.roundChip = q(".hd-round");
    this.roundText = q(".hd-round span");
    this.cars = q(".hd-cars");
    this.carsNum = q(".hd-cars .num");
    this.pips = q(".hd-pips");
    this.spectate = q(".hd-spectate");
    this.spectateTime = q(".hd-spectate b");
    this.notice = q(".hd-notice");
    this.flash = q(".hd-flash");
    this.ll = q(".hd-ll");
    this.llHearts = q(".hd-ll-hearts");
    this.llBig = q(".hd-ll-big");
    this.llLine = q(".hd-ll small");
    this.ll.addEventListener("animationend", (e) => {
      if (e.target !== this.ll) return;
      this.llShowing = false;
      this.ll.classList.remove("go", "go2"); // hidden again (visibility), so it costs nothing until the next fall
      this.spectateKey = ""; // let the pill show if it is waiting
    });
    this.showRoam();
  }

  // The whole HUD on or off (off in the main menu, on in a match)
  setVisible(visible: boolean) {
    this.root.style.display = visible ? "" : "none";
  }

  // The "SPECTATING" pill under the colour call: shown while you wait to drop back in (`respawnIn` whole seconds).
  // When you are out (`respawnIn` null) the eliminated card says it instead, so the pill stays hidden.
  // Only touches the page when something changes.
  setSpectate(show: boolean, respawnIn: number | null) {
    const visible = show && respawnIn !== null && !this.llShowing;
    const key = visible ? String(respawnIn) : "";
    if (key === this.spectateKey) return;
    this.spectateKey = key;
    this.spectate.classList.toggle("show", visible);
    if (visible) this.spectateTime.textContent = `${t("respawnIn")} ${respawnIn}`;
  }

  // The respawn line of the lives-left moment: whole seconds until you drop back in, or null (not fallen / out).
  // Called every frame; only writes when the number changes.
  setRespawn(seconds: number | null) {
    const key = seconds === null ? "" : String(seconds);
    if (key === this.respawnKey) return;
    this.respawnKey = key;
    if (seconds !== null) this.llLine.textContent = seconds > 0 ? `${t("respawnIn")} ${seconds}` : t("respawnNextRound");
  }

  // Blur mode: no rounds, colours, timer or lives, so only the messages and the spectate pill stay
  setFreeMode() {
    for (const el of [this.call, this.livesBox, this.cars]) el.style.display = "none";
  }

  // Hearts: filled for lives left, faded for lives lost. Built once per heart count, then only classes change.
  setLives(lives: number, max: number) {
    const key = `${lives}/${max}`;
    if (key === this.livesKey) return;
    this.livesKey = key;
    if (this.hearts.length !== max) {
      this.livesBox.textContent = "";
      this.hearts = [];
      for (let i = 0; i < max; i++) this.hearts.push(this.livesBox.appendChild(h("i", "ui-heart")));
    }
    this.hearts.forEach((el, i) => el.classList.toggle("lost", i >= lives));
  }

  // The lives-left moment after a fall that wasn't your last: big "2 LIVES LEFT" + hearts (the lost one breaks) +
  // the respawn countdown line (setRespawn). About 2 s; it never takes clicks or touches.
  showLivesLeft(lives: number, max: number) {
    let html = "";
    for (let i = 0; i < max; i++) html += `<i class="ui-heart${i < lives ? "" : i === lives ? " breaking" : " lost"}"></i>`;
    this.llHearts.innerHTML = html;
    this.llBig.textContent = `${lives} ${lives === 1 ? t("lifeLeft") : t("livesLeft")}`;
    this.llShowing = true;
    this.spectateKey = "";
    this.spectate.classList.remove("show");
    restartAnimation(this.ll);
  }

  // Cars still in the match: "5/8" and a pip per car (hidden when you drive alone)
  setAlive(alive: number, total: number) {
    const key = `${alive}/${total}`;
    if (key === this.aliveKey) return;
    this.aliveKey = key;
    this.cars.style.visibility = total > 1 ? "" : "hidden";
    this.carsNum.innerHTML = `${alive}<span>/${total}</span>`;
    if (total !== this.pipTotal) {
      this.pipTotal = total;
      this.pips.textContent = "";
      if (total <= MAX_PIPS) for (let i = 0; i < total; i++) this.pips.appendChild(h("i"));
    }
    const pips = this.pips.children;
    for (let i = 0; i < pips.length; i++) pips[i].classList.toggle("out", i >= alive);
  }

  // A big message in the middle of the screen that fades out
  flashMessage(text: string, colorHex: number) {
    this.flash.textContent = text;
    this.flash.style.color = hex(colorHex);
    restartAnimation(this.flash);
  }

  // A small banner for a rule change ("Fewer safe tiles", "Sudden death"). Fades by itself.
  notify(text: string) {
    this.notice.textContent = text;
    restartAnimation(this.notice);
  }

  // A new round: show the called colour (the swatch is that colour), and pop it up big in the middle of the screen
  showRound(round: number, name: string, colorHex: number, ringWarning = false) {
    const c = hex(colorHex);
    this.label.textContent = t("getTo");
    this.swatch.style.setProperty("--c", c);
    this.swatch.textContent = name.toUpperCase();
    this.roundText.textContent = `${t("round")} ${round}`;
    this.roundChip.classList.toggle("ring", ringWarning);
    this.roundChip.style.visibility = "";
    this.shownSeconds = -1;

    this.flash.textContent = name.toUpperCase();
    this.flash.style.color = c;
    restartAnimation(this.flash);
  }

  // Show or hide the countdown (the settings panel has a switch for it)
  setTimerVisible(visible: boolean) {
    this.timer.style.display = visible ? "" : "none";
  }

  // The roam period between rounds: no colour is called yet, just a countdown to the next round
  showRoam() {
    this.label.textContent = t("nextRoundIn");
    this.swatch.style.setProperty("--c", "#8a93a6");
    this.swatch.textContent = t("getReady");
    this.roundChip.classList.remove("ring");
    this.roundChip.style.visibility = this.roundText.textContent ? "" : "hidden"; // no chip before round 1
    this.shownSeconds = -1;
  }

  // Seconds left, shown as a whole number counting down (rounded up), with the ring running down around it.
  // The first call after showRound/showRoam sets the ring's full length. Only touches the page when the number
  // or the ring's step changes. `urgent` turns it red at 3 seconds or less (the round countdown, not the roam).
  setTime(secondsLeft: number, urgent: boolean) {
    if (this.shownSeconds === -1) {
      this.ringTotal = Math.max(secondsLeft, 0.001);
      this.ringStep = -1;
    }
    const step = Math.min(RING_STEPS, Math.max(0, Math.round((1 - secondsLeft / this.ringTotal) * RING_STEPS)));
    if (step !== this.ringStep) {
      this.ringStep = step;
      this.ring.style.strokeDashoffset = String((step / RING_STEPS) * RING_LEN);
    }
    const whole = Math.ceil(secondsLeft);
    if (whole === this.shownSeconds) return;
    this.shownSeconds = whole;
    this.timerNum.textContent = String(whole);
    this.timer.classList.toggle("urgent", urgent && whole <= 3);
  }

  /** A new match: round chip cleared until round 1 (main.ts calls this from restartMatch) */
  resetMatch() {
    this.roundText.textContent = "";
    this.showRoam();
    this.ll.classList.remove("go", "go2");
    this.llShowing = false;
    this.spectateKey = "";
    this.spectate.classList.remove("show");
  }
}
