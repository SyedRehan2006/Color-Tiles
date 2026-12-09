// The main menu: title, mode selector, Play button and the key list, as plain HTML over the live 3D world.
// It used to be its own page (index.html + menu.ts with its own scene); now it is an overlay on the game page,
// so Play starts a match without reloading anything. Unity comparison: a screen-space Canvas you enable/disable.
// The look is the old menu's for now (the real menu style comes in P5).
import { MODES, type GameMode } from "../game/mode";
import { RELEASE } from "../build";
import { platform, type PlatformUser } from "../platform/platform";

const STYLE = `
.mm { position: fixed; inset: 0; z-index: 4; pointer-events: none; user-select: none; display: none;
  font-family: system-ui, "Segoe UI", sans-serif; }
.mm.show { display: block; }
.mm h1 { position: absolute; top: 6vh; left: 0; right: 0; margin: 0; text-align: center; font-weight: 600; letter-spacing: 0.04em;
  font-size: clamp(34px, 7vw, 96px); color: #f0b4ff; text-shadow: 0 0 18px rgba(240, 120, 255, 0.55), 0 0 48px rgba(150, 60, 255, 0.4); }
.mm-side { position: absolute; left: 8vw; top: 62%; transform: translateY(-50%); display: flex; flex-direction: column; gap: 12px; align-items: flex-start; }
.mm-play { pointer-events: auto; cursor: pointer; border: 0; padding: 16px 0; width: clamp(180px, 20vw, 300px); font-size: clamp(22px, 2.6vw, 36px);
  font-weight: 700; color: #1a1030; background: #ffe500; box-shadow: 0 0 24px rgba(255, 229, 0, 0.45); transition: transform 0.1s, background 0.1s; }
.mm-play:hover { background: #fff27a; transform: scale(1.04); }
.mm-modes { display: flex; gap: 8px; width: clamp(180px, 20vw, 300px); }
.mm-mode { pointer-events: auto; cursor: pointer; flex: 1; padding: 9px 0; font-size: clamp(13px, 1.2vw, 17px); font-weight: 700; letter-spacing: 0.06em;
  color: #f0b4ff; background: rgba(20, 8, 40, 0.55); border: 2px solid rgba(240, 120, 255, 0.45); transition: background 0.1s, color 0.1s, border-color 0.1s; }
.mm-mode:hover { border-color: #f0b4ff; }
.mm-mode.on { color: #1a1030; background: #f0b4ff; border-color: #f0b4ff; box-shadow: 0 0 16px rgba(240, 120, 255, 0.5); }
.mm-mode:disabled { cursor: default; opacity: 0.45; border-color: rgba(240, 120, 255, 0.25); }
.mm-mode small { display: block; font-size: 0.62em; letter-spacing: 0.1em; opacity: 0.85; }
.mm-label { color: #f0b4ff; font-size: clamp(12px, 1vw, 15px); font-weight: 600; letter-spacing: 0.2em; opacity: 0.8; }
.mm-hint { color: #ffe500; font-size: clamp(18px, 1.7vw, 26px); font-weight: 600; line-height: 1.55; margin-top: 10px; text-shadow: 0 0 10px rgba(255, 229, 0, 0.35); }
.mm-hint b { display: inline-block; min-width: 3.6em; }
.mm-user { position: absolute; top: 14px; right: 16px; display: flex; align-items: center; gap: 8px; color: #f0b4ff;
  font-size: clamp(13px, 1.1vw, 16px); font-weight: 600; letter-spacing: 0.04em; text-shadow: 0 0 6px rgba(0, 0, 0, 0.6); }
.mm-user img { width: 28px; height: 28px; border-radius: 50%; display: none; }
.mm-login { pointer-events: auto; cursor: pointer; padding: 4px 10px; font-size: 12px; font-weight: 700; letter-spacing: 0.08em;
  color: #f0b4ff; background: rgba(20, 8, 40, 0.55); border: 1px solid rgba(240, 120, 255, 0.45); display: none; }
.mm-login:hover { border-color: #f0b4ff; }
@media (max-width: 700px) { .mm-side { left: 50%; top: auto; bottom: 8vh; transform: translateX(-50%); align-items: center; text-align: center; } }
`;

export interface MainMenuCallbacks {
  onPlay: () => void; // Play button (Enter is handled in main.ts, where the key handler knows the app state)
  onPickMode: (mode: GameMode) => void; // a different mode than the one loaded was picked
}

export class MainMenu {
  private root: HTMLDivElement;

  // current: the mode this page was loaded with (lit in the selector)
  constructor(current: GameMode, cb: MainMenuCallbacks) {
    const style = document.createElement("style");
    style.textContent = STYLE;
    document.head.appendChild(style);

    this.root = document.createElement("div");
    this.root.className = "mm";
    this.root.innerHTML = `
      <h1>Neo-Rider</h1>
      <div class="mm-user"><img alt=""><span class="mm-name"></span><button type="button" class="mm-login">LOG IN</button></div>
      <div class="mm-side">
        <div class="mm-label">MODE</div>
        <div class="mm-modes"></div>
        <button type="button" class="mm-play">Play</button>
        <div class="mm-hint">
          <div><b data-keys="KeyW">W</b> Accelerate</div>
          <div><b data-keys="KeyS">S</b> Brake / Reverse</div>
          <div><b data-keys="KeyA KeyD">A D</b> Steer</div>
          <div><b>Space</b> Handbrake / Drift</div>
          <div><b>Shift</b> Jump</div>
        </div>
      </div>`;

    // Mode selector: one button per mode, the loaded one is lit. In the release build, modes that aren't
    // released yet show "coming soon" and can't be picked.
    const box = this.root.querySelector(".mm-modes")!;
    for (const m of MODES) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "mm-mode";
      b.classList.toggle("on", m.id === current);
      b.textContent = m.name;
      if (RELEASE && !m.release) {
        b.disabled = true;
        b.innerHTML = `${m.name}<small>COMING SOON</small>`;
      }
      b.addEventListener("click", () => {
        b.blur(); // so Enter starts the game instead of clicking the button again
        if (m.id !== current) cb.onPickMode(m.id);
      });
      box.appendChild(b);
    }

    const play = this.root.querySelector<HTMLButtonElement>(".mm-play")!;
    play.addEventListener("click", () => {
      play.blur();
      cb.onPlay();
    });

    // Player name (top-right; P5 restyles it): the CrazyGames username, or a guest name. A small login button
    // for guests when the portal has accounts, never the main button.
    const img = this.root.querySelector<HTMLImageElement>(".mm-user img")!;
    const name = this.root.querySelector<HTMLSpanElement>(".mm-name")!;
    const login = this.root.querySelector<HTMLButtonElement>(".mm-login")!;
    login.addEventListener("click", () => {
      login.blur();
      void platform.showLogin();
    });
    const showUser = (u: PlatformUser) => {
      name.textContent = u.name;
      img.style.display = u.avatarUrl ? "block" : "none";
      if (u.avatarUrl) img.src = u.avatarUrl;
      login.style.display = platform.canLogin() ? "block" : "none";
    };
    platform.onUser(showUser);
    void platform.ready.then(() => showUser(platform.user)); // the login button appears once the SDK is ready

    void showRealKeys(this.root);

    document.body.appendChild(this.root);
  }

  show() {
    this.root.classList.add("show");
  }

  hide() {
    this.root.classList.remove("show");
  }
}

// The game reads physical keys (e.code), so on AZERTY the keys in the W/A/S/D spots are Z/Q/S/D. Show the
// letters printed on the player's own keyboard where the browser can tell (Chrome/Edge: navigator.keyboard);
// elsewhere the hints stay WASD.
async function showRealKeys(root: HTMLElement) {
  const kb = (navigator as Navigator & { keyboard?: { getLayoutMap?: () => Promise<Map<string, string>> } }).keyboard;
  if (!kb?.getLayoutMap) return;
  try {
    const map = await kb.getLayoutMap();
    for (const el of root.querySelectorAll<HTMLElement>("[data-keys]")) {
      const keys = el.dataset.keys!.split(" ").map((code) => map.get(code)?.toUpperCase());
      if (keys.every((k) => k)) el.textContent = keys.join(" ");
    }
  } catch {
    // not allowed here (e.g. inside some cross-origin iframes): keep WASD
  }
}
