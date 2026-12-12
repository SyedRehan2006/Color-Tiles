// The UI theme layer (P5a): one set of CSS variables and base components (panel, buttons, tabs, toggle, slider,
// select, segmented choice, card, popup, title text) shared by every menu screen, in two looks:
//   A Neon  (the synthwave night theme)        <html data-ui-style="neon">
//   B Juicy (Rocket League / Fall Guys feel)   <html data-ui-style="juicy">
// Screens only use the class names below; each style restyles them. Switching style = changing the attribute
// (src/platform/device.ts setUiStyle), so it is instant and nothing rebuilds. Look reference: mockups/ui-styles.html.
// Unity comparison: a USS theme stylesheet that every UI Toolkit screen shares, swapped at runtime.
//
// Sizing ("match height", like Unity's Canvas Scaler): sizes are in cqh (1% of the screen height) with px minimums,
// so text stays readable at DPR 1 in 800x450. Touch targets never go below 48 CSS px. Screens sit in a .ui-stage:
// the full screen, minus the safe areas (notches), and at most 16:9 wide on desktop (ultrawide: panels stay in the
// middle, only the 3D view uses the full width). Below about 1.5:1 (4:3 tablets) screens use a tighter layout.
import { getDeviceType, isTouchDevice, onDeviceType } from "../platform/device";

const STYLE = `
:root { --ui-touch-min: 48px;
  /* The screen-corner anchor shared by the HUD and the fixed corner buttons (pause, sound), P5b. --ui-side is how
     far the 16:9 stage sits in from the window's side on wide desktop screens (0 on phones/tablets: full width). */
  --ui-edge: max(10px, 4vh); --ui-side: calc((100vw - min(100vw, 177.78vh)) / 2); --ui-corner-btn: max(48px, 6.5vh); }
html.ui-touch { --ui-side: 0px; }
html[data-ui-style="neon"] {
  --ui-font: "Rajdhani", system-ui, "Segoe UI", sans-serif; --ui-font-w: 700;
  --ui-font-display: "Audiowide", system-ui, "Segoe UI", sans-serif; --ui-display-w: 400;
  --ui-fg: #f6eaff; --ui-fg-dim: #cbb8ff; --ui-accent: #3df5ff; --ui-accent-2: #ff3df0; --ui-yellow: #ffe500; --ui-ink: #12021f;
  --ui-panel-fg: #f6eaff; --ui-chip-bg: rgba(13, 4, 36, 0.62); --ui-chip-fg: #f6eaff; --ui-heart: #ff2d6f;
}
html[data-ui-style="juicy"] {
  --ui-font: "Nunito", system-ui, "Segoe UI", sans-serif; --ui-font-w: 900;
  --ui-font-display: "Lilita One", system-ui, "Segoe UI", sans-serif; --ui-display-w: 400;
  --ui-fg: #ffffff; --ui-fg-dim: #7a6fb0; --ui-accent: #ff4f9a; --ui-accent-2: #ff4f9a; --ui-yellow: #ffd400; --ui-ink: #1a0f3a;
  --ui-panel-fg: #1a0f3a; --ui-chip-bg: rgba(26, 15, 58, 0.62); --ui-chip-fg: #ffffff; --ui-heart: #ff3b6b;
}

/* ---------- layout containers ---------- */
.ui-layer { position: fixed; inset: 0; pointer-events: none; user-select: none; -webkit-user-select: none;
  font-family: var(--ui-font); font-weight: var(--ui-font-w); color: var(--ui-fg); }
.ui-layer *, .ui-layer *::before, .ui-layer *::after { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
.ui-stage { position: absolute; top: 0; bottom: 0; left: 50%; transform: translateX(-50%); width: min(100%, 177.78vh); container-type: size;
  padding: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left); }
html.ui-touch .ui-stage { width: 100%; }
.ui-stage > .ui-in { position: relative; width: 100%; height: 100%; }
.ui-stage > .ui-in > * { position: absolute; }
/* Modal screens (settings, how to play, pause, popups): a dimmed screen with one centred card */
.ui-modal { position: fixed; inset: 0; z-index: 20; display: none; align-items: center; justify-content: center; pointer-events: auto;
  container-type: size; padding: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left); }
.ui-modal.show { display: flex; }
.ui-modal.top { z-index: 30; }

/* ---------- text ---------- */
.ui-display { font-family: var(--ui-font-display); font-weight: var(--ui-display-w); }
.ui-logo { font-family: var(--ui-font-display); font-weight: var(--ui-display-w); font-size: max(30px, 10cqh); line-height: .9; white-space: nowrap; display: block; }
.ui-h { margin: 0; font-family: var(--ui-font-display); font-weight: var(--ui-display-w); font-size: max(22px, 6cqh); line-height: 1; letter-spacing: .03em; }
.ui-text { font-size: max(14px, 2.8cqh); line-height: 1.3; }
.ui-small { font-size: max(12px, 2.2cqh); }
kbd.ui-key { display: inline-block; font: inherit; font-size: .9em; padding: .12em .5em; border-radius: .3em; white-space: nowrap; min-width: 1.9em; text-align: center; }

/* ---------- panel / card ---------- */
.ui-card { position: relative; display: flex; flex-direction: column; max-width: min(94cqw, 118cqh); max-height: 94cqh; color: var(--ui-panel-fg);
  padding: max(12px, 3cqh) max(14px, 3.6cqh); gap: max(8px, 2cqh); }
.ui-card-body { overflow-y: auto; overscroll-behavior: contain; touch-action: pan-y; min-height: 0; display: flex; flex-direction: column; gap: max(6px, 1.4cqh);
  padding: 2px max(4px, .8cqh) 2px 2px; margin: -2px calc(-1 * max(4px, .8cqh)) -2px -2px; }
.ui-card-head { display: flex; align-items: center; gap: max(8px, 1.6cqh); }
.ui-card-head .ui-h { flex: 1; }

/* ---------- buttons ---------- */
.ui-btn { pointer-events: auto; cursor: pointer; font: inherit; border: 0; min-height: var(--ui-touch-min); padding: .3em 1.1em;
  font-size: max(16px, 3.4cqh); letter-spacing: .06em; display: inline-flex; align-items: center; justify-content: center; gap: .5em; text-transform: uppercase;
  transition: transform .1s, background .1s, box-shadow .1s; white-space: nowrap; }
.ui-btn.primary { font-family: var(--ui-font-display); font-weight: var(--ui-display-w); }
.ui-btn.big { font-size: max(24px, 7cqh); padding: .25em 1em; min-height: max(56px, 12cqh); }
.ui-btn kbd.ui-key { font-size: .45em; }
.ui-btn:focus { outline: none; }
.ui-btn:focus-visible { outline: 3px solid var(--ui-accent); outline-offset: 3px; }
.ui-btn:disabled { cursor: default; opacity: .5; }
.ui-icon-btn { pointer-events: auto; cursor: pointer; font: inherit; border: 0; padding: 0; display: grid; place-items: center;
  width: max(var(--ui-touch-min), 7.5cqh); height: max(var(--ui-touch-min), 7.5cqh); flex: none; }
.ui-icon-btn svg { width: 52%; height: 52%; }
.ui-icon-btn:focus { outline: none; }
.ui-icon-btn:focus-visible { outline: 3px solid var(--ui-accent); outline-offset: 3px; }
.ui-col { display: flex; flex-direction: column; gap: max(8px, 1.6cqh); }

/* ---------- tabs ---------- */
.ui-tabs { display: flex; gap: max(4px, 1cqh); flex: 1; min-width: 0; }
.ui-tab { pointer-events: auto; cursor: pointer; font: inherit; border: 0; flex: 1; min-height: var(--ui-touch-min); padding: 0 .6em;
  font-size: max(14px, 2.8cqh); letter-spacing: .1em; white-space: nowrap; background: transparent; }
.ui-tab:focus { outline: none; }
.ui-tab:focus-visible { outline: 3px solid var(--ui-accent); outline-offset: -3px; }

/* ---------- rows: label left, control right ---------- */
.ui-row { display: flex; align-items: center; justify-content: space-between; gap: max(10px, 2cqh); min-height: var(--ui-touch-min);
  font-size: max(14px, 2.8cqh); letter-spacing: .08em; }
.ui-row > span:first-child { flex: none; }
.ui-row > :last-child { flex: 0 1 auto; }
.ui-select { pointer-events: auto; cursor: pointer; font: inherit; letter-spacing: .02em; min-height: 40px; min-width: max(150px, 26cqh);
  padding: 0 2em 0 .7em; appearance: none; -webkit-appearance: none; background-repeat: no-repeat; background-position: right .6em center; background-size: .8em; }
.ui-select option { color: #111; background: #fff; }
.ui-slider { pointer-events: auto; cursor: pointer; appearance: none; -webkit-appearance: none; width: max(150px, 26cqh); height: var(--ui-touch-min);
  background: transparent; margin: 0; touch-action: none; }
.ui-slider::-webkit-slider-runnable-track { height: 8px; border-radius: 99px; }
.ui-slider::-moz-range-track { height: 8px; border-radius: 99px; }
.ui-slider::-webkit-slider-thumb { -webkit-appearance: none; width: 24px; height: 24px; border-radius: 50%; margin-top: -8px; }
.ui-slider::-moz-range-thumb { width: 24px; height: 24px; border-radius: 50%; border: 0; }
.ui-slider:focus { outline: none; }
.ui-toggle { pointer-events: auto; cursor: pointer; position: relative; display: inline-flex; align-items: center; min-height: var(--ui-touch-min); }
.ui-toggle input { position: absolute; opacity: 0; width: 1px; height: 1px; margin: 0; }
.ui-toggle span { display: block; width: 52px; height: 28px; border-radius: 99px; position: relative; transition: background .15s; }
.ui-toggle span::after { content: ""; position: absolute; top: 3px; left: 3px; width: 22px; height: 22px; border-radius: 50%; transition: transform .15s; }
.ui-toggle input:checked + span::after { transform: translateX(24px); }
.ui-seg { display: inline-flex; gap: 4px; flex-wrap: wrap; justify-content: flex-end; }
.ui-seg button { pointer-events: auto; cursor: pointer; font: inherit; font-size: max(13px, 2.4cqh); border: 0; min-height: 40px; padding: 0 .8em; white-space: nowrap; }
.ui-seg button:focus { outline: none; }
.ui-badge { display: inline-block; font-size: .62em; padding: .15em .5em; border-radius: .3em; letter-spacing: .08em; vertical-align: middle; white-space: nowrap; }
/* A heart (lives): HUD, lives-left moment, results table (P5b). The shape is a mask, the colour the background. */
.ui-heart { display: block; flex: none; width: max(22px, 5.2cqh); height: max(22px, 5.2cqh);
  -webkit-mask: url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'><path d='M12 21.5s-7.8-4.7-10.2-9.6C.2 8.4 2.4 3.8 6.6 3.8c2.3 0 3.9 1.3 5.4 3.2 1.5-1.9 3.1-3.2 5.4-3.2 4.2 0 6.4 4.6 4.8 8.1-2.4 4.9-10.2 9.6-10.2 9.6z'/></svg>") center/contain no-repeat;
          mask: url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'><path d='M12 21.5s-7.8-4.7-10.2-9.6C.2 8.4 2.4 3.8 6.6 3.8c2.3 0 3.9 1.3 5.4 3.2 1.5-1.9 3.1-3.2 5.4-3.2 4.2 0 6.4 4.6 4.8 8.1-2.4 4.9-10.2 9.6-10.2 9.6z'/></svg>") center/contain no-repeat; }

/* ---------- popup (the shared message style) ---------- */
.ui-popup { width: min(94cqw, max(300px, 80cqh)); text-align: center; align-items: center; }
.ui-popup .ui-text { max-width: 60ch; }
.ui-popup .ui-popup-btns { display: flex; gap: max(8px, 1.6cqh); justify-content: center; flex-wrap: wrap; margin-top: max(4px, 1cqh); }

/* ---------- the portrait note (phones outside CrazyGames; CrazyGames shows its own) ---------- */
.ui-rotate { position: fixed; inset: 0; z-index: 200; display: none; flex-direction: column; align-items: center; justify-content: center; gap: 16px;
  text-align: center; padding: 24px; background: #0a0618; font-family: var(--ui-font); font-weight: var(--ui-font-w); color: var(--ui-fg); }
.ui-rotate svg { width: 72px; height: 72px; animation: ui-rot 2.4s ease-in-out infinite; }
.ui-rotate b { font-family: var(--ui-font-display); font-weight: var(--ui-display-w); font-size: 26px; letter-spacing: .04em; }
.ui-rotate small { font-size: 15px; opacity: .8; }
@keyframes ui-rot { 0%, 30% { transform: rotate(0); } 60%, 100% { transform: rotate(-90deg); } }
@media (orientation: portrait) { html.ui-rotate-note .ui-rotate { display: flex; } }

/* ================= STYLE A: NEON ================= */
html[data-ui-style="neon"] .ui-logo { color: #ffd6fb; text-shadow: 0 0 1.5cqh var(--ui-accent-2), 0 0 5cqh #b03dff; }
html[data-ui-style="neon"] .ui-logo span { color: var(--ui-accent); text-shadow: 0 0 1.5cqh var(--ui-accent); }
html[data-ui-style="neon"] .ui-h { color: #fff; text-shadow: 0 0 1.6cqh var(--ui-accent-2), 0 0 4cqh #b03dff; }
html[data-ui-style="neon"] .ui-panel, html[data-ui-style="neon"] .ui-card { background: rgba(13, 4, 36, 0.86); border: max(1.5px, .3cqh) solid var(--ui-accent-2);
  box-shadow: 0 0 1.6cqh #ff3df077, inset 0 0 1.2cqh #ff3df033; border-radius: max(6px, .8cqh); }
html[data-ui-style="neon"] .ui-modal { background: radial-gradient(rgba(0,0,0,.2), rgba(13, 4, 36, .82)); }
html[data-ui-style="neon"] .ui-btn { color: var(--ui-accent); background: rgba(13, 4, 36, 0.7); border: max(1.5px, .3cqh) solid var(--ui-accent);
  border-radius: max(6px, .8cqh); box-shadow: 0 0 1.4cqh #3df5ff55; }
html[data-ui-style="neon"] .ui-btn:hover { background: #3df5ff26; box-shadow: 0 0 2.4cqh #3df5ff99; }
html[data-ui-style="neon"] .ui-btn:active { transform: scale(.97); }
html[data-ui-style="neon"] .ui-btn.primary { color: var(--ui-ink); background: var(--ui-yellow); border: 0;
  box-shadow: 0 0 3cqh #ffe500aa, 0 0 0 .4cqh var(--ui-ink), 0 0 0 .8cqh var(--ui-yellow); }
html[data-ui-style="neon"] .ui-btn.primary:hover { background: #fff27a; }
html[data-ui-style="neon"] .ui-btn.primary.pulse { animation: ui-neonpulse 2s ease-in-out infinite; }
@keyframes ui-neonpulse { 50% { box-shadow: 0 0 6cqh #ffe500, 0 0 0 .4cqh #12021f, 0 0 0 .8cqh #ffe500; } }
html[data-ui-style="neon"] .ui-btn.primary kbd.ui-key { border: 1px solid var(--ui-ink); color: var(--ui-ink); box-shadow: none; }
html[data-ui-style="neon"] .ui-icon-btn { color: var(--ui-accent); background: rgba(13, 4, 36, 0.7); border: max(1.5px, .3cqh) solid var(--ui-accent-2);
  border-radius: max(6px, .8cqh); box-shadow: 0 0 1.4cqh #ff3df066; }
html[data-ui-style="neon"] .ui-icon-btn svg { filter: drop-shadow(0 0 4px var(--ui-accent)); }
html[data-ui-style="neon"] .ui-icon-btn:hover { background: #3df5ff26; }
html[data-ui-style="neon"] kbd.ui-key { border: 1px solid var(--ui-accent); color: var(--ui-accent); box-shadow: 0 0 .8cqh #3df5ff66; background: rgba(13,4,36,.5); }
html[data-ui-style="neon"] .ui-tab { color: var(--ui-fg-dim); border-bottom: max(2px, .4cqh) solid transparent; }
html[data-ui-style="neon"] .ui-tab:hover { color: #fff; }
html[data-ui-style="neon"] .ui-tab.on { color: var(--ui-accent); border-bottom-color: var(--ui-accent); text-shadow: 0 0 1cqh var(--ui-accent); }
html[data-ui-style="neon"] .ui-row > span:first-child { color: var(--ui-accent); }
html[data-ui-style="neon"] .ui-select { color: #fff; background-color: rgba(13,4,36,.8); border: 1.5px solid var(--ui-accent); border-radius: 6px;
  background-image: url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 10 6'><path d='M0 0h10L5 6z' fill='%233df5ff'/></svg>"); }
html[data-ui-style="neon"] .ui-slider::-webkit-slider-runnable-track { background: linear-gradient(90deg, var(--ui-accent-2), var(--ui-accent)); box-shadow: 0 0 8px #3df5ff66; }
html[data-ui-style="neon"] .ui-slider::-moz-range-track { background: linear-gradient(90deg, var(--ui-accent-2), var(--ui-accent)); }
html[data-ui-style="neon"] .ui-slider::-webkit-slider-thumb { background: #fff; box-shadow: 0 0 10px var(--ui-accent); }
html[data-ui-style="neon"] .ui-slider::-moz-range-thumb { background: #fff; box-shadow: 0 0 10px var(--ui-accent); }
html[data-ui-style="neon"] .ui-toggle span { background: #ffffff22; border: 1.5px solid #ffffff44; }
html[data-ui-style="neon"] .ui-toggle span::after { background: #cbb8ff; top: 1.5px; left: 1.5px; }
html[data-ui-style="neon"] .ui-toggle input:checked + span { background: #3df5ff55; border-color: var(--ui-accent); box-shadow: 0 0 10px #3df5ff88; }
html[data-ui-style="neon"] .ui-toggle input:checked + span::after { background: #fff; }
html[data-ui-style="neon"] .ui-toggle input:focus-visible + span { outline: 2px solid var(--ui-accent); outline-offset: 2px; }
html[data-ui-style="neon"] .ui-seg button { color: var(--ui-fg-dim); background: rgba(13,4,36,.7); border: 1.5px solid #ffffff33; border-radius: 6px; }
html[data-ui-style="neon"] .ui-seg button.on { color: var(--ui-ink); background: var(--ui-accent); border-color: var(--ui-accent); box-shadow: 0 0 10px #3df5ff88; }
html[data-ui-style="neon"] .ui-badge { color: var(--ui-ink); background: var(--ui-accent-2); }
html[data-ui-style="neon"] .ui-small, html[data-ui-style="neon"] .ui-dim { color: var(--ui-fg-dim); }
html[data-ui-style="neon"] .ui-heart { background: var(--ui-heart); filter: drop-shadow(0 0 1cqh var(--ui-heart)); }
html[data-ui-style="neon"] .ui-heart.lost { background: #ffffff30; filter: none; }

/* ================= STYLE B: JUICY ================= */
html[data-ui-style="juicy"] .ui-logo { color: #fff; -webkit-text-stroke: .5cqh var(--ui-ink); paint-order: stroke fill; text-shadow: 0 .9cqh 0 var(--ui-ink);
  transform: rotate(-3deg); transform-origin: left; letter-spacing: .02em; }
html[data-ui-style="juicy"] .ui-logo span { color: var(--ui-yellow); }
html[data-ui-style="juicy"] .ui-h { color: var(--ui-ink); letter-spacing: .02em; }
html[data-ui-style="juicy"] .ui-panel, html[data-ui-style="juicy"] .ui-card { background: #fff; color: var(--ui-ink); border-radius: max(10px, 1.6cqh);
  box-shadow: 0 .7cqh 0 #00000055; }
html[data-ui-style="juicy"] .ui-modal { background: radial-gradient(rgba(255, 59, 107, .13), rgba(26, 15, 58, .8)); }
html[data-ui-style="juicy"] .ui-btn { color: var(--ui-ink); background: #efeaff; border-radius: max(10px, 1.8cqh); box-shadow: 0 .8cqh 0 #b9b2d6;
  font-family: var(--ui-font-display); font-weight: var(--ui-display-w); letter-spacing: .03em; }
html[data-ui-style="juicy"] .ui-layer > .ui-stage .ui-btn:not(.primary), html[data-ui-style="juicy"] .ui-btn.on-dark { background: #fff; box-shadow: 0 .8cqh 0 #b9b2d6, 0 1.4cqh 2cqh #00000044; }
html[data-ui-style="juicy"] .ui-btn:hover { transform: scale(1.04) rotate(-1deg); }
html[data-ui-style="juicy"] .ui-btn:active { transform: translateY(.6cqh); box-shadow: 0 .2cqh 0 #b9b2d6; }
html[data-ui-style="juicy"] .ui-btn.primary { background: var(--ui-yellow); box-shadow: 0 1cqh 0 #c99a00, 0 1.6cqh 2cqh #00000044; transform: skewX(-8deg); }
html[data-ui-style="juicy"] .ui-btn.primary:hover { transform: skewX(-8deg) scale(1.05) rotate(-1deg); }
html[data-ui-style="juicy"] .ui-btn.primary:active { transform: skewX(-8deg) translateY(.8cqh); box-shadow: 0 .3cqh 0 #c99a00; }
html[data-ui-style="juicy"] .ui-btn.primary kbd.ui-key { background: #fff; color: var(--ui-ink); box-shadow: 0 .3cqh 0 #00000055; }
html[data-ui-style="juicy"] .ui-icon-btn { color: var(--ui-ink); background: #fff; border-radius: max(10px, 1.6cqh); box-shadow: 0 .7cqh 0 #00000055; }
html[data-ui-style="juicy"] .ui-icon-btn:hover { transform: scale(1.06); }
html[data-ui-style="juicy"] .ui-icon-btn:active { transform: translateY(.5cqh); box-shadow: 0 .2cqh 0 #00000055; }
html[data-ui-style="juicy"] .ui-card .ui-icon-btn { background: #efeaff; box-shadow: 0 .6cqh 0 #b9b2d6; }
html[data-ui-style="juicy"] kbd.ui-key { background: #fff; color: var(--ui-ink); box-shadow: 0 .4cqh 0 #00000066; }
html[data-ui-style="juicy"] .ui-card kbd.ui-key { background: var(--ui-ink); color: #fff; box-shadow: 0 .4cqh 0 #00000055; }
html[data-ui-style="juicy"] .ui-tab { color: var(--ui-fg-dim); border-radius: 99px; font-family: var(--ui-font-display); font-weight: var(--ui-display-w); letter-spacing: .04em; }
html[data-ui-style="juicy"] .ui-tab:hover { color: var(--ui-ink); }
html[data-ui-style="juicy"] .ui-tab.on { color: #fff; background: var(--ui-ink); }
html[data-ui-style="juicy"] .ui-row { color: var(--ui-ink); }
html[data-ui-style="juicy"] .ui-row:nth-child(odd) { background: #f3f0ff; border-radius: 10px; }
html[data-ui-style="juicy"] .ui-row { padding: 0 10px; }
html[data-ui-style="juicy"] .ui-select { color: var(--ui-ink); background-color: #fff; border: 3px solid var(--ui-ink); border-radius: 10px;
  background-image: url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 10 6'><path d='M0 0h10L5 6z' fill='%231a0f3a'/></svg>"); }
html[data-ui-style="juicy"] .ui-slider::-webkit-slider-runnable-track { background: var(--ui-ink); }
html[data-ui-style="juicy"] .ui-slider::-moz-range-track { background: var(--ui-ink); }
html[data-ui-style="juicy"] .ui-slider::-webkit-slider-thumb { background: var(--ui-yellow); box-shadow: 0 0 0 3px var(--ui-ink); }
html[data-ui-style="juicy"] .ui-slider::-moz-range-thumb { background: var(--ui-yellow); box-shadow: 0 0 0 3px var(--ui-ink); }
html[data-ui-style="juicy"] .ui-toggle span { background: #d9d3f2; }
html[data-ui-style="juicy"] .ui-toggle span::after { background: #fff; box-shadow: 0 2px 0 #00000033; }
html[data-ui-style="juicy"] .ui-toggle input:checked + span { background: #2bd47d; }
html[data-ui-style="juicy"] .ui-toggle input:focus-visible + span { outline: 3px solid var(--ui-accent); outline-offset: 2px; }
html[data-ui-style="juicy"] .ui-seg button { color: var(--ui-ink); background: #fff; border: 3px solid #d9d3f2; border-radius: 10px;
  font-family: var(--ui-font-display); font-weight: var(--ui-display-w); }
html[data-ui-style="juicy"] .ui-seg button.on { color: #fff; background: var(--ui-ink); border-color: var(--ui-ink); }
html[data-ui-style="juicy"] .ui-badge { color: #fff; background: var(--ui-accent); }
html[data-ui-style="juicy"] .ui-small, html[data-ui-style="juicy"] .ui-card .ui-dim { color: var(--ui-fg-dim); }
html[data-ui-style="juicy"] .ui-heart { background: var(--ui-heart); filter: drop-shadow(0 .5cqh 0 var(--ui-ink)); }
html[data-ui-style="juicy"] .ui-heart.lost { background: #ffffff40; filter: drop-shadow(0 .5cqh 0 #00000055); }
`;

// A small inline icon set (no image files). currentColor, so each style colours them.
export const UI_ICON = {
  gear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"><path d="M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z"/><path d="M19.4 13.5a7.6 7.6 0 0 0 0-3l2-1.6-2-3.4-2.4 1a7.6 7.6 0 0 0-2.6-1.5L14 2.5h-4l-.4 2.5A7.6 7.6 0 0 0 7 6.5l-2.4-1-2 3.4 2 1.6a7.6 7.6 0 0 0 0 3l-2 1.6 2 3.4 2.4-1a7.6 7.6 0 0 0 2.6 1.5l.4 2.5h4l.4-2.5a7.6 7.6 0 0 0 2.6-1.5l2.4 1 2-3.4z"/></svg>',
  help: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M9 9a3 3 0 1 1 4.2 2.8c-.8.4-1.2 1-1.2 1.9V15"/><circle cx="12" cy="19" r=".6" fill="currentColor"/></svg>',
  close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  pause: '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>',
  phone: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><rect x="7" y="2.5" width="10" height="19" rx="2"/><path d="M11 18.5h2"/></svg>',
};

let installed = false;

/** Install the theme (once, before any screen is built): the stylesheet, the device class, the button focus rule. */
export function initTheme() {
  if (installed) return;
  installed = true;
  const style = document.createElement("style");
  style.id = "ui-theme";
  style.textContent = STYLE;
  document.head.appendChild(style);

  // html.ui-touch: phones and tablets (from the platform SDK's device type, not touch detection)
  const root = document.documentElement;
  const syncDevice = () => {
    root.classList.toggle("ui-touch", isTouchDevice());
    root.dataset.device = getDeviceType();
  };
  syncDevice();
  onDeviceType(syncDevice);

  // A button that was clicked with the mouse or a finger gives the keyboard back to the game at once, so Space,
  // Enter and the arrows never press it again while driving (a CrazyGames rule). Keyboard users who Tab to a
  // button keep the focus (that is a deliberate choice). Runs after the button's own click handler.
  document.addEventListener("click", (e) => {
    if (e.detail === 0) return; // a click made with the keyboard (Enter/Space on a focused button)
    const b = e.target instanceof Element ? e.target.closest("button, select") : null;
    if (b instanceof HTMLButtonElement) b.blur();
  });
  // Sliders and toggles: let go = hand the keyboard back too
  document.addEventListener("pointerup", (e) => {
    const t = e.target;
    if (t instanceof HTMLInputElement && (t.type === "range" || t.type === "checkbox")) setTimeout(() => t.blur(), 0);
  });
  // A picked option in a menu select: same (a focused select swallows the game's keys, P included)
  document.addEventListener("change", (e) => {
    const t = e.target;
    if (t instanceof HTMLSelectElement && t.closest(".ui-layer")) t.blur();
  });
}

/** Tiny DOM helper: an element with a class and inner HTML */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", html = ""): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (html) el.innerHTML = html;
  return el;
}

/** A themed button. Uses type="button" so it never submits anything. */
export function uiButton(label: string, cls: string, onClick: () => void): HTMLButtonElement {
  const b = h("button", `ui-btn ${cls}`.trim());
  b.type = "button";
  b.innerHTML = label;
  b.addEventListener("click", onClick);
  return b;
}

/** A themed icon button (title = tooltip and accessible name) */
export function uiIconButton(icon: string, title: string, onClick: () => void): HTMLButtonElement {
  const b = h("button", "ui-icon-btn", icon);
  b.type = "button";
  b.title = title;
  b.setAttribute("aria-label", title);
  b.addEventListener("click", onClick);
  return b;
}

/** A label + control row for settings screens */
export function uiRow(label: string, control: HTMLElement): HTMLDivElement {
  const row = h("div", "ui-row");
  const l = h("span");
  l.textContent = label;
  row.append(l, control);
  return row;
}

/** A switch (checkbox underneath, so keyboard and screen readers work) */
export function uiToggle(value: boolean, onChange: (v: boolean) => void): HTMLLabelElement {
  const l = h("label", "ui-toggle");
  const input = h("input");
  input.type = "checkbox";
  input.checked = value;
  input.addEventListener("change", () => onChange(input.checked));
  l.append(input, h("span"));
  return l;
}

/** A 0..1 slider */
export function uiSlider(value: number, onInput: (v: number) => void, min = 0, max = 1): HTMLInputElement {
  const input = h("input", "ui-slider");
  input.type = "range";
  input.min = "0";
  input.max = "100";
  input.value = String(Math.round(((value - min) / (max - min)) * 100));
  input.addEventListener("input", () => onInput(min + (input.valueAsNumber / 100) * (max - min)));
  return input;
}

/** A row of choice buttons (touch-friendly instead of a <select>). Returns the box and a refresh function. */
export function uiSegmented<T extends string>(options: [T, string][], get: () => T, set: (v: T) => void) {
  const box = h("div", "ui-seg");
  const btns = options.map(([v, label]) => {
    const b = h("button");
    b.type = "button";
    b.textContent = label;
    b.addEventListener("click", () => {
      set(v);
      refresh();
    });
    box.appendChild(b);
    return [v, b] as const;
  });
  const refresh = () => {
    const cur = get();
    for (const [v, b] of btns) b.classList.toggle("on", v === cur);
  };
  refresh();
  return { el: box, refresh };
}

/**
 * Portrait on phones/tablets: the game is landscape only. CrazyGames shows its own rotate prompt, so ours only
 * appears elsewhere (GitHub Pages, dev). CSS does the rest: the note shows while the screen is portrait. The game
 * underneath keeps running and simply re-fits when the phone is turned (nothing is stretched).
 */
export function initRotateNote(ownNote: boolean, text: string, sub: string) {
  const root = document.documentElement;
  const sync = () => root.classList.toggle("ui-rotate-note", ownNote && isTouchDevice());
  if (!document.querySelector(".ui-rotate")) {
    const el = h("div", "ui-rotate", `${UI_ICON.phone}<b></b><small></small>`);
    el.querySelector("b")!.textContent = text;
    el.querySelector("small")!.textContent = sub;
    document.body.appendChild(el);
  }
  sync();
  onDeviceType(sync);
}
