// On-screen display (plain HTML on top of the canvas). Unity comparison: a screen-space overlay Canvas.
// Fonts and colours come from the UI theme variables (src/ui/theme.ts, P5a); the layout is the old one until P5b.

// The pop-in animations' keyframes, each used under two names (restartAnimation)
const NOTICE_KEYS = "0% { opacity: 0; } 8% { opacity: 1; } 80% { opacity: 1; } 100% { opacity: 0; }";
const POP_KEYS =
  "0% { opacity: 0; transform: translate(-50%, -50%) scale(0.6); } 15% { opacity: 1; transform: translate(-50%, -50%) scale(1.1); } " +
  "70% { opacity: 1; transform: translate(-50%, -50%) scale(1); } 100% { opacity: 0; transform: translate(-50%, -50%) scale(1); }";

const STYLE = `
.hud { position: fixed; inset: 0; pointer-events: none; font-family: var(--ui-font, system-ui), system-ui, "Segoe UI", sans-serif; user-select: none; }
.hud-top { position: absolute; top: 14px; left: 50%; transform: translateX(-50%); display: flex; align-items: center; gap: 14px;
  padding: 8px 18px; border-radius: 16px; background: var(--ui-chip-bg, rgba(20, 24, 40, 0.55)); color: var(--ui-chip-fg, #fff); text-shadow: 0 2px 4px rgba(0,0,0,0.5); }
.hud-swatch { width: 44px; height: 44px; border-radius: 10px; border: 3px solid #fff; box-shadow: 0 2px 6px rgba(0,0,0,0.4); }
.hud-label { font-size: 13px; letter-spacing: 2px; opacity: 0.8; }
.hud-color { font-size: 30px; font-weight: 800; letter-spacing: 1px; line-height: 1; }
.hud-time { min-width: 56px; text-align: center; font-size: 46px; font-weight: 800; font-variant-numeric: tabular-nums; }
.hud-time.urgent { color: #ff5a5a; }
.hud-spectate { position: absolute; top: 100px; left: 50%; transform: translateX(-50%); display: none; flex-direction: column; align-items: center; gap: 2px;
  padding: 6px 20px; border-radius: 14px; background: var(--ui-chip-bg, rgba(20, 24, 40, 0.55)); color: var(--ui-chip-fg, #fff); text-shadow: 0 2px 4px rgba(0,0,0,0.5); white-space: nowrap; }
.hud-spectate.show { display: flex; }
.hud-spectate-title { font-size: 13px; letter-spacing: 3px; opacity: 0.8; }
.hud-spectate-time { font-size: 22px; font-weight: 800; letter-spacing: 1px; }
.hud-round { position: absolute; top: 14px; right: 16px; color: #fff; font-size: 16px; font-weight: 700; text-shadow: 0 2px 4px rgba(0,0,0,0.6); }
.hud-lives { position: absolute; top: 40px; right: 16px; color: var(--ui-heart, #ff4d6d); font-size: 28px; letter-spacing: 3px; text-shadow: 0 2px 4px rgba(0,0,0,0.6); }
.hud-lives .lost { color: #fff; opacity: 0.3; }
.hud-alive { position: absolute; top: 76px; right: 16px; color: #fff; font-size: 16px; font-weight: 700; text-shadow: 0 2px 4px rgba(0,0,0,0.6); }
.hud-over { position: absolute; inset: 0; display: none; flex-direction: column; align-items: center; justify-content: center; gap: 14px;
  background: rgba(10, 12, 24, 0.6); color: #fff; text-align: center; }
.hud-over.show { display: flex; }
.hud-over h1 { margin: 0; font-size: 72px; font-weight: var(--ui-display-w, 900); font-family: var(--ui-font-display, inherit); letter-spacing: 4px; text-shadow: 0 4px 0 rgba(0,0,0,0.4); }
.hud-over p { margin: 0; font-size: 22px; opacity: 0.9; }
.hud-over button { pointer-events: auto; margin-top: 8px; padding: 14px 36px; font-size: 22px; font-weight: 800; border: 0; border-radius: 14px;
  background: var(--ui-yellow, #ffd23f); color: var(--ui-ink, #222); cursor: pointer; font-family: var(--ui-font-display, inherit); font-weight: var(--ui-display-w, 800); box-shadow: 0 4px 0 rgba(0,0,0,0.35); }
.hud-over button:hover { filter: brightness(1.1); }
.hud-over button.hud-over-menu { margin-top: 0; padding: 10px 30px; font-size: 18px; background: rgba(255,255,255,0.15); color: #fff; }
.hud-over button.hud-over-menu:hover { background: rgba(255,255,255,0.28); }
.hud-over small { opacity: 0.7; font-size: 14px; }
.hud-notice { position: absolute; top: 92px; left: 50%; transform: translateX(-50%); padding: 6px 16px; border-radius: 12px; white-space: nowrap;
  background: var(--ui-chip-bg, rgba(20, 24, 40, 0.7)); color: var(--ui-chip-fg, #fff); font-size: 18px; font-weight: 800; letter-spacing: 2px; opacity: 0; }
.hud-notice.go { animation: hud-notice 3s ease-out; }
.hud-notice.go2 { animation: hud-notice2 3s ease-out; }
@keyframes hud-notice { ${NOTICE_KEYS} }
@keyframes hud-notice2 { ${NOTICE_KEYS} }
.hud-flash { position: absolute; top: 30%; left: 50%; transform: translate(-50%, -50%); font-size: 84px; font-weight: var(--ui-display-w, 900); font-family: var(--ui-font-display, inherit); letter-spacing: 4px;
  color: #fff; opacity: 0; text-shadow: 0 4px 0 rgba(0,0,0,0.35), 0 0 24px rgba(0,0,0,0.4); -webkit-text-stroke: 3px rgba(0,0,0,0.35); }
.hud-flash.go { animation: hud-pop 1.1s ease-out; }
.hud-flash.go2 { animation: hud-pop2 1.1s ease-out; }
@keyframes hud-pop { ${POP_KEYS} }
@keyframes hud-pop2 { ${POP_KEYS} }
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
  private swatch: HTMLDivElement;
  private label: HTMLDivElement;
  private colorName: HTMLDivElement;
  private time: HTMLDivElement;
  private roundLabel: HTMLDivElement;
  private flash: HTMLDivElement;
  private notice: HTMLDivElement;
  private lives: HTMLDivElement;
  private alive: HTMLDivElement;
  private over: HTMLDivElement;
  private overText: HTMLParagraphElement;
  private overTitle: HTMLHeadingElement;
  private overButton: HTMLButtonElement;
  private shownSeconds = -1;
  private spectate: HTMLDivElement;
  private spectateTime: HTMLDivElement;
  private spectateKey = "";
  private root: HTMLDivElement;
  // End screen: the "Menu" button (back to the main menu). Set by main.ts.
  onMenu: () => void = () => {};

  constructor() {
    const style = document.createElement("style");
    style.textContent = STYLE;
    document.head.appendChild(style);

    const root = document.createElement("div");
    this.root = root;
    root.className = "hud";
    root.innerHTML = `
      <div class="hud-top">
        <div class="hud-swatch"></div>
        <div><div class="hud-label">GET TO</div><div class="hud-color"></div></div>
        <div class="hud-time"></div>
      </div>
      <div class="hud-spectate"><div class="hud-spectate-title">SPECTATING</div><div class="hud-spectate-time"></div></div>
      <div class="hud-round"></div>
      <div class="hud-lives"></div>
      <div class="hud-alive"></div>
      <div class="hud-flash"></div>
      <div class="hud-notice"></div>
      <div class="hud-over">
        <h1 class="hud-over-title">GAME OVER</h1>
        <p class="hud-over-text"></p>
        <button type="button" class="hud-over-again">PLAY AGAIN</button>
        <button type="button" class="hud-over-menu">MENU</button>
        <small>or press Enter</small>
      </div>`;
    document.body.appendChild(root);
    root.querySelector(".hud-over-menu")!.addEventListener("click", () => this.onMenu());

    this.swatch = root.querySelector(".hud-swatch")!;
    this.label = root.querySelector(".hud-label")!;
    this.colorName = root.querySelector(".hud-color")!;
    this.time = root.querySelector(".hud-time")!;
    this.spectate = root.querySelector(".hud-spectate")!;
    this.spectateTime = root.querySelector(".hud-spectate-time")!;
    this.roundLabel = root.querySelector(".hud-round")!;
    this.flash = root.querySelector(".hud-flash")!;
    this.notice = root.querySelector(".hud-notice")!;
    this.lives = root.querySelector(".hud-lives")!;
    this.alive = root.querySelector(".hud-alive")!;
    this.over = root.querySelector(".hud-over")!;
    this.overText = root.querySelector(".hud-over-text")!;
    this.overTitle = root.querySelector(".hud-over-title")!;
    this.overButton = root.querySelector(".hud-over-again")!;
  }

  // The whole HUD on or off (off in the main menu, on in a match)
  setVisible(visible: boolean) {
    this.root.style.display = visible ? "" : "none";
  }

  // The "SPECTATING" pill under the top bar. `show` false hides it. `respawnIn` is whole seconds until
  // you drop back in, or null when you do not (eliminated). Only touches the page when something changes.
  setSpectate(show: boolean, respawnIn: number | null) {
    const key = show ? String(respawnIn) : "";
    if (key === this.spectateKey) return;
    this.spectateKey = key;
    this.spectate.classList.toggle("show", show);
    this.spectateTime.textContent = respawnIn === null ? "" : `RESPAWN IN ${respawnIn}s`;
    this.spectateTime.style.display = respawnIn === null ? "none" : "";
  }

  // Blur mode: no rounds, colors, timer or lives yet, so only the messages and the spectate pill stay
  setFreeMode() {
    for (const sel of [".hud-top", ".hud-round", ".hud-lives", ".hud-alive"]) {
      (document.querySelector(sel) as HTMLElement).style.display = "none";
    }
  }

  // Hearts: filled for lives left, faded for lives lost
  setLives(lives: number, max: number) {
    let html = "";
    for (let i = 0; i < max; i++) html += i < lives ? "♥" : '<span class="lost">♥</span>';
    this.lives.innerHTML = html;
  }

  // Cars still in the match (hidden when you drive alone)
  setAlive(alive: number, total: number) {
    this.alive.textContent = total > 1 ? `CARS LEFT ${alive}/${total}` : "";
  }

  // A big message in the middle of the screen that fades out
  flashMessage(text: string, colorHex: number) {
    this.flash.textContent = text;
    this.flash.style.color = hex(colorHex);
    restartAnimation(this.flash);
  }

  // A small banner under the top bar for a rule change ("Fewer safe tiles", "Sudden death"). Fades by itself.
  notify(text: string) {
    this.notice.textContent = text;
    restartAnimation(this.notice);
  }

  showGameOver(text: string, onPlayAgain: () => void, title = "GAME OVER") {
    this.overTitle.textContent = title;
    this.overText.textContent = text;
    this.overButton.onclick = onPlayAgain;
    this.over.classList.add("show");
  }

  hideGameOver() {
    this.over.classList.remove("show");
  }

  // A new round: show the called color, and pop it up big in the middle of the screen
  showRound(round: number, name: string, colorHex: number, ringWarning = false) {
    const c = hex(colorHex);
    this.swatch.style.background = c;
    this.label.textContent = "GET TO";
    this.colorName.textContent = name.toUpperCase();
    this.colorName.style.color = c;
    this.roundLabel.textContent = ringWarning ? `ROUND ${round}  -  OUTER RING FALLS AFTER` : `ROUND ${round}`;
    this.shownSeconds = -1;

    this.flash.textContent = name.toUpperCase();
    this.flash.style.color = c;
    restartAnimation(this.flash);
  }

  // Show or hide the countdown number (the settings panel has a switch for it)
  setTimerVisible(visible: boolean) {
    this.time.style.display = visible ? "" : "none";
  }

  // The roam period between rounds: no color is called yet, just a countdown to the next round
  showRoam() {
    this.swatch.style.background = "#8a93a6";
    this.label.textContent = "NEXT ROUND IN";
    this.colorName.textContent = "GET READY";
    this.colorName.style.color = "#ffffff";
    this.shownSeconds = -1;
  }

  // Seconds left, shown as a whole number counting down (rounded up). Only touches the page when it changes.
  // `urgent` turns the number red at 3 seconds or less (used for the round countdown, not the roam).
  setTime(secondsLeft: number, urgent: boolean) {
    const whole = Math.ceil(secondsLeft);
    if (whole === this.shownSeconds) return;
    this.shownSeconds = whole;
    this.time.textContent = String(whole);
    this.time.classList.toggle("urgent", urgent && whole <= 3);
  }
}
