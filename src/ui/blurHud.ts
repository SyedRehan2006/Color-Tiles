import { MAX_HEALTH, MAX_SLOTS, POWERS, type Fighter } from "../game/combat";
import { cardImage, testArt } from "../render/powerCards";
import { settings } from "../game/settings";

// The Blur mode HUD (plain HTML over the canvas): timer + your points and place (top), leaderboard (right),
// health bar and the three power-up slots (bottom), a feed of points, and the results table at the end.
// Every setter only touches the page when the value changed.
const STYLE = `
.bh { position: fixed; inset: 0; pointer-events: none; user-select: none; font-family: system-ui, "Segoe UI", sans-serif; color: #fff; }
.bh-top { position: absolute; top: 14px; left: 50%; transform: translateX(-50%); display: flex; align-items: center; gap: 18px;
  padding: 8px 20px; border-radius: 16px; background: rgba(14, 8, 34, 0.6); border: 1px solid rgba(240, 120, 255, 0.35); text-shadow: 0 0 10px rgba(240,120,255,0.5); }
.bh-time { font-size: 38px; font-weight: 800; font-variant-numeric: tabular-nums; min-width: 96px; text-align: center; }
.bh-time.urgent { color: #ff4d6d; }
.bh-score { display: flex; flex-direction: column; align-items: center; }
.bh-score b { font-size: 30px; line-height: 1; font-variant-numeric: tabular-nums; color: #ffe500; }
.bh-score span { font-size: 12px; letter-spacing: 2px; opacity: 0.8; }
.bh-place { font-size: 26px; font-weight: 800; color: #f0b4ff; min-width: 60px; text-align: center; }
.bh-board { position: absolute; top: 14px; right: 70px; min-width: 170px; padding: 8px 12px; border-radius: 12px; background: rgba(14, 8, 34, 0.55);
  font-size: 14px; font-weight: 700; line-height: 1.6; font-variant-numeric: tabular-nums; }
.bh-board div { display: flex; gap: 8px; }
.bh-board .dot { width: 10px; height: 10px; border-radius: 50%; align-self: center; }
.bh-board .name { flex: 1; }
.bh-board .me { color: #ffe500; }
.bh-bottom { position: absolute; bottom: 18px; left: 50%; transform: translateX(-50%); display: flex; flex-direction: column; align-items: center; gap: 8px; }
.bh-health { width: 280px; height: 12px; border-radius: 6px; background: rgba(255,255,255,0.15); overflow: hidden; border: 1px solid rgba(255,255,255,0.25); }
.bh-health i { display: block; height: 100%; background: linear-gradient(90deg, #39ff88, #00e5ff); transition: width 0.15s; }
.bh-health.low i { background: linear-gradient(90deg, #ff2a4d, #ff8a1a); }
.bh-slots { display: flex; gap: 10px; }
.bh-slot { width: 72px; height: 90px; border-radius: 14px; background: rgba(14, 8, 34, 0.45); border: 2px dashed rgba(255,255,255,0.18);
  display: flex; align-items: center; justify-content: center; transition: transform 0.12s; }
.bh-slot { position: relative; }
.bh-slot img { width: 100%; height: 100%; display: block; object-fit: contain; }
/* Cyberpunk 7 darts: how many are left on the card */
.bh-ammo { position: absolute; right: -6px; bottom: -6px; min-width: 22px; height: 22px; border-radius: 11px; padding: 0 5px; box-sizing: border-box;
  background: rgba(10, 6, 24, 0.85); border: 1px solid var(--c, #fff); color: #fff; font: 700 13px/20px system-ui, sans-serif; text-align: center; }
.bh-slot.full { border: 0; background: none; }
.bh-slot.sel { transform: translateY(-8px) scale(1.12); filter: drop-shadow(0 0 12px var(--c)); }
.bh-slot.new { animation: bh-new 0.35s ease-out; }
@keyframes bh-new { 0% { transform: scale(1.5); opacity: 0; } 100% { transform: scale(1); opacity: 1; } }
/* Cyberpunk 7: you fired a dart (the card's picture and its count pop) */
.bh-slot.pop img { animation: bh-pop 0.22s ease-out; }
.bh-slot.pop .bh-ammo { animation: bh-ammo-pop 0.28s ease-out; }
@keyframes bh-pop { 0% { transform: scale(1.18); filter: brightness(2); } 100% { transform: scale(1); filter: none; } }
@keyframes bh-ammo-pop { 0% { transform: scale(1.7); background: #fff; color: #000; } 100% { transform: scale(1); } }
.bh-keys { font-size: 13px; opacity: 0.75; letter-spacing: 1px; }
.bh-keys kbd { display: inline-block; min-width: 18px; padding: 1px 5px; margin: 0 2px; border-radius: 4px; background: rgba(255,255,255,0.18); font: inherit; font-weight: 800; }
.bh-feed { position: absolute; top: 96px; left: 50%; transform: translateX(-50%); display: flex; flex-direction: column; align-items: center; gap: 4px; }
.bh-feed div { font-size: 20px; font-weight: 800; letter-spacing: 1px; text-shadow: 0 2px 6px rgba(0,0,0,0.6); animation: bh-feed 1.8s ease-out forwards; }
@keyframes bh-feed { 0% { opacity: 0; transform: scale(0.7); } 10% { opacity: 1; transform: scale(1.1); } 20% { transform: scale(1); } 75% { opacity: 1; } 100% { opacity: 0; transform: translateY(-14px); } }
.bh-warn { position: absolute; top: 34%; left: 50%; transform: translate(-50%, -50%); font-size: 30px; font-weight: 900; letter-spacing: 3px; color: #3d7bff;
  text-shadow: 0 0 16px #3d7bff; opacity: 0; }
.bh-warn.go { animation: bh-warn 1.6s ease-out; }
@keyframes bh-warn { 0%, 100% { opacity: 0; } 10%, 70% { opacity: 1; } }
.bh-results { position: absolute; inset: 0; display: none; flex-direction: column; align-items: center; justify-content: center; gap: 12px;
  background: rgba(8, 4, 22, 0.72); pointer-events: auto; }
.bh-results.show { display: flex; }
.bh-results h1 { margin: 0; font-size: 64px; font-weight: 900; letter-spacing: 4px; color: #f0b4ff; text-shadow: 0 0 24px rgba(240,120,255,0.6); }
.bh-results table { border-collapse: collapse; font-size: 18px; font-variant-numeric: tabular-nums; min-width: 420px; }
.bh-results td, .bh-results th { padding: 5px 14px; text-align: right; }
.bh-results th { font-size: 12px; letter-spacing: 2px; opacity: 0.7; }
.bh-results td:nth-child(2), .bh-results th:nth-child(2) { text-align: left; }
.bh-results tr.me td { color: #ffe500; font-weight: 800; }
.bh-results button { margin-top: 10px; padding: 14px 40px; font-size: 22px; font-weight: 800; border: 0; cursor: pointer; background: #ffe500; color: #1a1030;
  box-shadow: 0 0 24px rgba(255, 229, 0, 0.45); }
.bh-results small { opacity: 0.7; }
/* Cyberpunk 7, power-ups step 1: only the slots (no timer, points, leaderboard, health or feed) */
.bh.slots-only .bh-top, .bh.slots-only .bh-board, .bh.slots-only .bh-health, .bh.slots-only .bh-feed,
.bh.slots-only .bh-warn, .bh.slots-only .bh-fire { display: none; }
.bh .bh-next { display: none; }
.bh.slots-only .bh-next { display: inline; }
`;

const hex = (c: number) => "#" + c.toString(16).padStart(6, "0");
export const ordinal = (n: number) => {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
};

export class BlurHud {
  private root: HTMLDivElement;
  private time: HTMLDivElement;
  private score: HTMLElement;
  private place: HTMLDivElement;
  private board: HTMLDivElement;
  private health: HTMLDivElement;
  private healthBar: HTMLElement;
  private slots: HTMLDivElement[] = [];
  private feedBox: HTMLDivElement;
  private warn: HTMLDivElement;
  private results: HTMLDivElement;
  private key = { time: "", score: "", place: "", board: "", health: "", slots: "" };

  constructor() {
    const style = document.createElement("style");
    style.textContent = STYLE;
    document.head.appendChild(style);
    this.root = document.createElement("div");
    this.root.className = "bh";
    this.root.innerHTML = `
      <div class="bh-top"><div class="bh-time"></div><div class="bh-score"><b></b><span>POINTS</span></div><div class="bh-place"></div></div>
      <div class="bh-board"></div>
      <div class="bh-feed"></div>
      <div class="bh-warn"></div>
      <div class="bh-bottom">
        <div class="bh-health"><i></i></div>
        <div class="bh-slots"></div>
        <div class="bh-keys"><span class="bh-fire"><kbd>E</kbd> fire &nbsp; <kbd>R</kbd> fire back &nbsp; <kbd>Q</kbd> next</span><span class="bh-next"><kbd>E</kbd> use &nbsp; <kbd>Q</kbd> next</span></div>
      </div>
      <div class="bh-results"></div>`;
    document.body.appendChild(this.root);
    const q = <T extends HTMLElement>(s: string) => this.root.querySelector(s) as T;
    this.time = q(".bh-time");
    this.score = q(".bh-score b");
    this.place = q(".bh-place");
    this.board = q(".bh-board");
    this.health = q(".bh-health");
    this.healthBar = q(".bh-health i");
    this.feedBox = q(".bh-feed");
    this.warn = q(".bh-warn");
    this.results = q(".bh-results");
    const slotBox = q(".bh-slots");
    for (let i = 0; i < MAX_SLOTS; i++) {
      const s = document.createElement("div");
      s.className = "bh-slot";
      slotBox.appendChild(s);
      this.slots.push(s);
    }
  }

  // Once per frame
  // Cyberpunk 7: darts left on the darts card in use (-1 = no counts shown). Set by main.ts each frame.
  dartsLeft = -1;
  dartPop = false; // set by main.ts for one frame when you fire a dart (and the effect is on)

  update(secondsLeft: number, me: Fighter, ranking: Fighter[]) {
    const s = Math.max(0, Math.ceil(secondsLeft));
    const t = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
    if (t !== this.key.time) {
      this.key.time = t;
      this.time.textContent = t;
      this.time.classList.toggle("urgent", s <= 10);
    }
    const sc = String(me.score);
    if (sc !== this.key.score) {
      this.key.score = sc;
      this.score.textContent = sc;
    }
    const pl = `${ordinal(ranking.indexOf(me) + 1)}`;
    if (pl !== this.key.place) {
      this.key.place = pl;
      this.place.textContent = pl;
    }
    const top = ranking.slice(0, 5);
    if (!top.includes(me)) top.push(me);
    const bk = top.map((f) => `${f.name}:${f.score}`).join("|");
    if (bk !== this.key.board) {
      this.key.board = bk;
      this.board.innerHTML = top
        .map(
          (f) =>
            `<div class="${f === me ? "me" : ""}"><span>${ranking.indexOf(f) + 1}</span><i class="dot" style="background:${hex(f.color)}"></i><span class="name">${f.name}</span><span>${f.score}</span></div>`,
        )
        .join("");
    }
    const hk = `${Math.round(me.health)}`;
    if (hk !== this.key.health) {
      this.key.health = hk;
      this.healthBar.style.width = `${(me.health / MAX_HEALTH) * 100}%`;
      this.health.classList.toggle("low", me.health < 35);
    }
    const slk = `${me.slots.join(",")}|${me.sel}|${testArt()}|${this.dartsLeft}|${settings.c7DartShots}`;
    if (slk !== this.key.slots) {
      this.key.slots = slk;
      // The darts card in use (the one the count left belongs to): the selected one, else the first
      const inUse = me.slots[me.sel] === "darts" ? me.sel : me.slots.indexOf("darts");
      this.slots.forEach((el, i) => {
        const k = me.slots[i];
        el.classList.toggle("sel", k !== undefined && i === me.sel);
        el.classList.toggle("full", k !== undefined);
        if (!k) {
          el.innerHTML = "";
          el.dataset.kind = "";
          el.style.removeProperty("--c");
          return;
        }
        el.style.setProperty("--c", hex(POWERS[k].color));
        const art = `${k}|${testArt()}`;
        if (el.dataset.kind !== art) {
          el.dataset.kind = art;
          el.innerHTML = `<img src="${cardImage(k)}" alt="${POWERS[k].name}">`;
          el.classList.remove("new");
          void el.offsetWidth; // restart the pop-in animation
          el.classList.add("new");
        }
        // Darts: the count left on the card in use, the full count on any other darts card
        let badge = el.querySelector<HTMLElement>(".bh-ammo");
        if (k === "darts" && this.dartsLeft >= 0) {
          if (!badge) {
            badge = document.createElement("span");
            badge.className = "bh-ammo";
            el.appendChild(badge);
          }
          badge.textContent = String(i === inUse ? this.dartsLeft : settings.c7DartShots);
        } else badge?.remove();
      });
    }
    if (this.dartPop) {
      // Pop the darts card in use (gone already if that was its last dart)
      this.dartPop = false;
      const i = me.slots[me.sel] === "darts" ? me.sel : me.slots.indexOf("darts");
      const el = this.slots[i];
      if (el) {
        el.classList.remove("pop");
        void el.offsetWidth; // restart the animation
        el.classList.add("pop");
      }
    }
  }

  // A line in the points feed (fades by itself). Positive = yellow, negative/bad = red.
  feed(text: string, good = true) {
    const d = document.createElement("div");
    d.textContent = text;
    d.style.color = good ? "#ffe500" : "#ff4d6d";
    this.feedBox.prepend(d);
    while (this.feedBox.children.length > 4) this.feedBox.lastChild!.remove();
    setTimeout(() => d.remove(), 1900);
  }

  // A big warning in the middle (Storm coming for you)
  warning(text: string) {
    this.warn.textContent = text;
    this.warn.classList.remove("go");
    void this.warn.offsetWidth;
    this.warn.classList.add("go");
  }

  showResults(ranking: Fighter[], me: Fighter, onPlayAgain: () => void) {
    const place = ranking.indexOf(me) + 1;
    const rows = ranking
      .map(
        (f, i) =>
          `<tr class="${f === me ? "me" : ""}"><td>${i + 1}</td><td><span style="color:${hex(f.color)}">●</span> ${f.name}</td><td>${f.wrecks}</td><td>${f.knockoffs}</td><td>${f.score}</td></tr>`,
      )
      .join("");
    this.results.innerHTML = `<h1>${place === 1 ? "YOU WIN!" : `${ordinal(place).toUpperCase()} PLACE`}</h1>
      <table><tr><th>#</th><th>CAR</th><th>WRECKS</th><th>KNOCK-OFFS</th><th>POINTS</th></tr>${rows}</table>
      <button type="button">PLAY AGAIN</button><small>or press Enter</small>`;
    this.results.querySelector("button")!.addEventListener("click", onPlayAgain);
    this.results.classList.add("show");
  }

  hideResults() {
    this.results.classList.remove("show");
  }

  // On = only the power-up slots show (cyberpunk 7, power-ups step 1)
  setSlotsOnly(on: boolean) {
    this.root.classList.toggle("slots-only", on);
  }

  // Off = the whole combat HUD is hidden
  setVisible(on: boolean) {
    this.root.style.display = on ? "" : "none";
  }
}
