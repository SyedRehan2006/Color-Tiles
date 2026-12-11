// The ?perf readout and report (P4, docs/release/03_optimising.md). Works in every build, the release one included,
// but only when the URL has ?perf. Nothing is sent anywhere: the tester copies the report and pastes it to us.
// Unity comparison: a stripped-down Stats window plus a "copy profiler summary" button.
import type * as THREE from "three";
import { getDeviceType } from "../platform/device";
import { autoInfo, getFrameCap, getGpuName, getQualityChoice, isGpuHidden, qualityLabel } from "../render/quality";

export const PERF = typeof location !== "undefined" && new URLSearchParams(location.search).has("perf");

const STYLE = `
.pf { position: fixed; left: 8px; top: 8px; z-index: 30; margin: 0; padding: 6px 8px; border-radius: 6px; background: rgba(0,0,0,0.55);
  color: #b8ffcf; font: 11px/1.35 ui-monospace, Consolas, monospace; white-space: pre; pointer-events: none; user-select: none; }
.pf.dev { left: 240px; } /* the dev debug readout sits top left */
.pf button { pointer-events: auto; }
.pf button, .pfr button { font: 600 11px system-ui, sans-serif; padding: 3px 8px; margin: 4px 4px 0 0; border: 0; border-radius: 4px; cursor: pointer;
  background: #2c3550; color: #fff; }
.pfr { position: fixed; inset: 0; z-index: 40; display: none; align-items: center; justify-content: center; background: rgba(0,0,0,0.6); }
.pfr.show { display: flex; }
.pfr > div { background: #11162a; color: #fff; padding: 14px; border-radius: 10px; width: min(92vw, 560px); font: 13px system-ui, sans-serif; }
.pfr textarea { width: 100%; height: min(60vh, 380px); box-sizing: border-box; background: #070a16; color: #b8ffcf; border: 1px solid #2c3550;
  font: 11px/1.4 ui-monospace, Consolas, monospace; padding: 8px; resize: none; }
`;

const RING = 600; // frame times kept for the live numbers (about 10 s at 60 fps)
const BUCKET = 10; // s per bucket in the match report
const HITCH_LIST = 60; // slow frames listed in order
const WORST_LIST = 10; // the slowest frames of the match, kept even after the first HITCH_LIST
const NOTES_MAX = 8; // different events kept per frame

// Events in the hitch log (W2I): code anywhere notes what it did this frame ("res 0.70→0.60", "tiles vanish"), and a
// slow frame lists the events of that frame and the one before, so a spike can be tied to its cause.
// Call sites build their text only behind `if (PERF)`, so with ?perf off this costs one null check.
let active: PerfOverlay | null = null;
export function perfNote(text: string) {
  active?.note(text);
}

// Loading: when each stage finished, in ms since the page was opened (marks set in main.ts)
function loadingText() {
  const at = (name: string) => performance.getEntriesByName(name)[0]?.startTime;
  const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
  const game = performance.getEntriesByType("resource").find((e) => /\/assets\/main-.*\.js$/.test(e.name)) as PerformanceResourceTiming | undefined;
  const f = (v: number | undefined) => (v === undefined ? "?" : `${Math.round(v)}`);
  const kb = game && game.transferSize > 0 ? `, ${Math.round(game.transferSize / 1024)} KB` : game ? ", from cache" : "";
  return (
    `Loading (ms since the page opened): page ${f(nav?.responseEnd)}, game file ${f(game?.responseEnd)}${kb}, ` +
    `running ${f(at("boot:script"))}, physics ${f(at("boot:physics"))}, SDK ${f(at("boot:sdk"))}, world ${f(at("boot:world"))}, ` +
    `first picture ${f(at("boot:frame"))}`
  );
}

export class PerfOverlay {
  private el = document.createElement("div");
  private text = document.createElement("div");
  private reportBox = document.createElement("div");
  private area = document.createElement("textarea");
  private copyBtn = document.createElement("button");
  private frames = new Float32Array(RING);
  private sorted = new Float32Array(RING);
  private count = 0;
  private head = 0;
  private refresh = 0;
  // the current (or last) match
  private inMatch = false;
  private matchTime = 0;
  private matchFrames = 0;
  private matchWorst = 0;
  private matchSlow = 0; // frames over 33 ms
  private bucketTime = 0;
  private bucketFrames = 0;
  private buckets: number[] = [];
  private lastMatch = "";
  private renderer: THREE.WebGLRenderer;
  private gpu = "";
  // The last drawn frame's counts. renderer.info is reset at the start of each frame, so reading it in between (the
  // match-end report is built mid-frame) gave 0 draw calls / 0 triangles.
  private calls = 0;
  private tris = 0;
  // Hitch log: every slow frame in the match, with what the game was doing and where the time went
  private label: () => string = () => "";
  private hitches: string[] = [];
  private hitchCount = 0;
  private prevWork = 0;
  private prevSteps = 0;
  private prevHeap = 0;
  private cadence = [0, 0, 0, 0, 0]; // frames under 12, 12-20, 20-29, 29-40, over 40 ms
  // The slowest frames of the match, slowest first (the hitch list above only keeps the first HITCH_LIST)
  private worst: { ms: number; line: string }[] = [];
  // Events noted this frame and the frame before (text + how many times), swapped at the end of each frame
  private notesNow: string[] = [];
  private countNow: number[] = [];
  private notesPrev: string[] = [];
  private countPrev: number[] = [];
  // Renderer counts at the last frame: a rise means a shader was compiled / a texture or geometry uploaded this frame
  private lastPrograms = -1;
  private lastTextures = -1;
  private lastGeometries = -1;
  private renderSize: () => [number, number, number];

  // renderSize: the picture's size in pixels and its pixel ratio (W2I: the canvas itself is made for the level's top ratio)
  constructor(renderer: THREE.WebGLRenderer, renderSize: () => [number, number, number]) {
    this.renderSize = renderSize;
    active = this;
    this.renderer = renderer;
    const style = document.createElement("style");
    style.textContent = STYLE;
    document.head.appendChild(style);
    this.el.className = import.meta.env.DEV ? "pf dev" : "pf";
    const report = document.createElement("button");
    report.textContent = "Report";
    report.addEventListener("click", () => this.showReport());
    this.el.append(this.text, report);
    this.reportBox.className = "pfr";
    const inner = document.createElement("div");
    const title = document.createElement("div");
    title.textContent = "Performance report (paste this to the developer; nothing is sent automatically)";
    title.style.marginBottom = "8px";
    this.area.readOnly = true;
    this.copyBtn.textContent = "Copy report";
    this.copyBtn.addEventListener("click", () => this.copy());
    const close = document.createElement("button");
    close.textContent = "Close";
    close.addEventListener("click", () => this.reportBox.classList.remove("show"));
    inner.append(title, this.area, this.copyBtn, close);
    this.reportBox.appendChild(inner);
    // Keys typed in the report box must not drive the car or pause the game
    this.reportBox.addEventListener("keydown", (e) => e.stopPropagation());
    document.body.append(this.el, this.reportBox);
    this.gpu = isGpuHidden() ? `hidden by browser (reports "${getGpuName()}")` : getGpuName();
  }

  // What the game is doing right now (main.ts gives it); only read on a slow frame
  setLabel(fn: () => string) {
    this.label = fn;
  }

  // Something happened in this frame (see perfNote). The same text twice in one frame is counted, not repeated.
  note(text: string) {
    const i = this.notesNow.indexOf(text);
    if (i >= 0) this.countNow[i]++;
    else if (this.notesNow.length < NOTES_MAX) {
      this.notesNow.push(text);
      this.countNow.push(1);
    }
  }

  // Dev only (measurement scripts): the events of the frame that was just drawn
  lastNotes(): string[] {
    return this.notesPrev.map((t, i) => (this.countPrev[i] > 1 ? `${t} x${this.countPrev[i]}` : t));
  }

  private static notesText(notes: string[], counts: number[]) {
    let s = "";
    for (let i = 0; i < notes.length; i++) s += (i ? ", " : "") + notes[i] + (counts[i] > 1 ? ` x${counts[i]}` : "");
    return s || "-";
  }

  // A rise in the renderer's counts: something was drawn for the first time (a new shader, a texture uploaded)
  private noteRendererGrowth() {
    const info = this.renderer.info;
    const programs = info.programs?.length ?? 0;
    const { textures, geometries } = info.memory;
    if (this.lastPrograms >= 0) {
      if (programs > this.lastPrograms) this.note(`${programs - this.lastPrograms} new shader(s)`);
      if (textures > this.lastTextures) this.note(`${textures - this.lastTextures} new texture(s)`);
      if (geometries > this.lastGeometries) this.note(`${geometries - this.lastGeometries} new geometry(s)`);
    }
    this.lastPrograms = programs;
    this.lastTextures = textures;
    this.lastGeometries = geometries;
  }

  // Once per drawn frame, with its real duration in seconds. `playing`: a match is running (not paused, not over).
  // `work`: ms this frame spent in our code (update + render calls), `steps`: physics steps it ran.
  frame(dt: number, playing: boolean, work = 0, steps = 0) {
    const mem = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory;
    const heap = mem ? mem.usedJSHeapSize / 1048576 : 0;
    const ms = dt * 1000;
    this.noteRendererGrowth();
    if (playing && this.inMatch && dt < 1) {
      const c = this.cadence;
      c[ms < 12 ? 0 : ms < 20 ? 1 : ms < 29 ? 2 : ms < 40 ? 3 : 4]++;
      // Slow = 1.5x the frame the cap asks for (25 ms at 60, 50 ms at 30); unlimited counts from 25 ms too
      const cap = getFrameCap();
      if (ms > (cap === 30 ? 50 : 25)) {
        this.hitchCount++;
        const listed = this.hitches.length < HITCH_LIST;
        const worst = this.worst;
        const isWorst = worst.length < WORST_LIST || ms > worst[worst.length - 1].ms;
        if (listed || isWorst) {
          const t = this.matchTime;
          const gc = this.prevHeap - heap > 0.5 ? `, heap fell ${(this.prevHeap - heap).toFixed(1)} MB (memory clean-up)` : "";
          const line =
            `  ${Math.floor(t / 60)}:${Math.floor(t % 60).toString().padStart(2, "0")}  ${ms.toFixed(0)} ms` +
            `  | our code: frame before ${this.prevWork.toFixed(1)} ms (${this.prevSteps} steps), this ${work.toFixed(1)} ms (${steps} steps)${gc}` +
            `  | ${this.label()}` +
            `  | events: before ${PerfOverlay.notesText(this.notesPrev, this.countPrev)}; this ${PerfOverlay.notesText(this.notesNow, this.countNow)}`;
          if (listed) this.hitches.push(line);
          if (isWorst) {
            let i = worst.length;
            while (i > 0 && worst[i - 1].ms < ms) i--;
            worst.splice(i, 0, { ms, line });
            if (worst.length > WORST_LIST) worst.pop();
          }
        }
      }
    }
    // This frame's events become the "frame before" ones; the old list is emptied and reused (no garbage)
    const n = this.notesPrev;
    const c = this.countPrev;
    this.notesPrev = this.notesNow;
    this.countPrev = this.countNow;
    n.length = 0;
    c.length = 0;
    this.notesNow = n;
    this.countNow = c;
    this.prevWork = work;
    this.prevSteps = steps;
    if (heap) this.prevHeap = heap;
    this.calls = this.renderer.info.render.calls; // called right after the render: this frame's counts
    this.tris = this.renderer.info.render.triangles;
    this.frames[this.head] = dt * 1000;
    this.head = (this.head + 1) % RING;
    if (this.count < RING) this.count++;
    if (playing && this.inMatch && dt < 1) {
      this.matchTime += dt;
      this.matchFrames++;
      if (dt * 1000 > this.matchWorst) this.matchWorst = dt * 1000;
      if (dt > 1 / 30) this.matchSlow++;
      this.bucketTime += dt;
      this.bucketFrames++;
      if (this.bucketTime >= BUCKET) {
        this.buckets.push(this.bucketFrames / this.bucketTime);
        this.bucketTime = 0;
        this.bucketFrames = 0;
      }
    }
    this.refresh -= dt;
    if (this.refresh <= 0) {
      this.refresh = 0.25;
      this.text.textContent = this.liveText();
    }
  }

  matchStart() {
    this.inMatch = true;
    this.matchTime = 0;
    this.matchFrames = 0;
    this.matchWorst = 0;
    this.matchSlow = 0;
    this.bucketTime = 0;
    this.bucketFrames = 0;
    this.buckets = [];
    this.hitches = [];
    this.worst = [];
    this.hitchCount = 0;
    this.cadence = [0, 0, 0, 0, 0];
  }

  // The match is over: build its report and show it
  matchEnd() {
    if (!this.inMatch) return;
    this.inMatch = false;
    if (this.bucketFrames > 30) this.buckets.push(this.bucketFrames / this.bucketTime);
    this.lastMatch = this.matchText();
    this.showReport();
  }

  // avg ms, worst ms, 1% low fps over the frames in the ring
  private stats() {
    const n = this.count;
    if (n === 0) return { avg: 0, worst: 0, low1: 0 };
    let sum = 0;
    let worst = 0;
    for (let i = 0; i < n; i++) {
      const v = this.frames[i];
      sum += v;
      if (v > worst) worst = v;
    }
    const s = this.sorted.subarray(0, n);
    s.set(this.frames.subarray(0, n));
    s.sort();
    // 1% low: the average frame rate of the slowest 1% of frames
    const k = Math.max(1, Math.floor(n * 0.01));
    let slowSum = 0;
    for (let i = n - k; i < n; i++) slowSum += s[i];
    return { avg: sum / n, worst, low1: 1000 / (slowSum / k) };
  }

  private liveText() {
    const st = this.stats();
    const info = this.renderer.info;
    const [rw, rh, r] = this.renderSize();
    const mem = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory;
    const cap = getFrameCap();
    return (
      `fps ${(1000 / Math.max(st.avg, 0.001)).toFixed(0)}  1% low ${st.low1.toFixed(0)}\n` +
      `ms avg ${st.avg.toFixed(1)}  worst ${st.worst.toFixed(1)}\n` +
      `draws ${this.calls}  tris ${(this.tris / 1000).toFixed(0)}k  progs ${info.programs?.length ?? 0}\n` +
      (mem ? `heap ${(mem.usedJSHeapSize / 1048576).toFixed(0)} MB\n` : "") +
      `${qualityLabel()}  cap ${cap === 0 ? "none" : cap}\n` +
      `render ${rw}x${rh} @${r.toFixed(2)}  dpr ${window.devicePixelRatio}\n` +
      `screen ${window.innerWidth}x${window.innerHeight} (${(window.innerWidth / Math.max(1, window.innerHeight)).toFixed(2)})  ${getDeviceType()}\n` +
      `${this.gpu.slice(0, 48)}`
    );
  }

  private matchText() {
    const t = this.matchTime;
    const avg = this.matchFrames / Math.max(t, 0.001);
    const mm = Math.floor(t / 60);
    const ss = Math.floor(t % 60).toString().padStart(2, "0");
    return (
      `Match: ${mm}:${ss} played, ${this.matchFrames} frames, avg ${avg.toFixed(1)} fps, worst ${this.matchWorst.toFixed(1)} ms, ` +
      `${this.matchSlow} frames over 33 ms\n` +
      `fps per ${BUCKET} s: ${this.buckets.map((b) => b.toFixed(0)).join(" ") || "-"}\n` +
      `Frame times: under 12 ms ${this.cadence[0]}, 12-20 ${this.cadence[1]}, 20-29 ${this.cadence[2]}, 29-40 ${this.cadence[3]}, over 40 ${this.cadence[4]}\n` +
      `Slow frames: ${this.hitchCount}${this.hitchCount > this.hitches.length ? ` (first ${this.hitches.length} listed)` : ""}` +
      (this.hitches.length ? `\n${this.hitches.join("\n")}` : "") +
      // Some weren't listed: the slowest ones of the whole match, so a big one late in the match isn't lost
      (this.hitchCount > this.hitches.length ? `\nSlowest ${this.worst.length} frames of the match:\n${this.worst.map((w) => w.line).join("\n")}` : "")
    );
  }

  private reportText() {
    const st = this.stats();
    const info = this.renderer.info;
    const a = autoInfo();
    const [rw, rh, r] = this.renderSize();
    const mem = (performance as Performance & { memory?: { usedJSHeapSize: number; jsHeapSizeLimit: number } }).memory;
    const nav = navigator as Navigator & { deviceMemory?: number };
    const cap = getFrameCap();
    const auto = getQualityChoice() === "auto";
    // Brave reports a made-up lower core count and caps the memory at 8 GB (fingerprinting protection)
    const brave = "brave" in navigator;
    return [
      `Neo-Rider perf report ${new Date().toISOString().slice(0, 16).replace("T", " ")}`,
      `Build: ${import.meta.env.MODE}${import.meta.env.DEV ? " (dev)" : ""}`,
      `GPU: ${this.gpu}`,
      `Device: ${getDeviceType()}, ${nav.hardwareConcurrency ?? "?"} cores, ${nav.deviceMemory ?? "?"} GB` +
        (brave ? " (unreliable: Brave hides the real cores and memory)" : ""),
      `Browser: ${navigator.userAgent}`,
      `Screen: ${window.innerWidth}x${window.innerHeight} css px, aspect ${(window.innerWidth / Math.max(1, window.innerHeight)).toFixed(2)}, dpr ${window.devicePixelRatio}`,
      `Render: ${rw}x${rh}, pixel ratio ${r.toFixed(2)}`,
      auto
        ? `Quality: ${qualityLabel()} (Auto started at ${a.pick}: ${a.reason}; resolution scale ${a.scale.toFixed(2)}${a.blocked.length ? `; gave up on ${a.blocked.join(", ")}` : ""})`
        : `Quality: ${qualityLabel()} (chosen by the player; Auto would start at ${a.pick}: ${a.reason})`,
      `Max frame rate: ${cap === 0 ? "unlimited" : cap}`,
      `Last ${this.count} frames: avg ${(1000 / Math.max(st.avg, 0.001)).toFixed(1)} fps (${st.avg.toFixed(2)} ms), 1% low ${st.low1.toFixed(1)} fps, worst ${st.worst.toFixed(1)} ms`,
      `Draw calls ${this.calls}, triangles ${this.tris}, shader programs ${info.programs?.length ?? 0}, ` +
        `geometries ${info.memory.geometries}, textures ${info.memory.textures}`,
      mem ? `JS heap ${(mem.usedJSHeapSize / 1048576).toFixed(0)} MB of ${(mem.jsHeapSizeLimit / 1048576).toFixed(0)} MB` : "JS heap: not available",
      loadingText(),
      this.inMatch ? `(match still running) ${this.matchText()}` : this.lastMatch || "Match: none finished yet",
    ].join("\n");
  }

  showReport() {
    this.area.value = this.reportText();
    this.copyBtn.textContent = "Copy report";
    this.reportBox.classList.add("show");
  }

  private async copy() {
    const text = this.area.value;
    try {
      await navigator.clipboard.writeText(text);
      this.copyBtn.textContent = "Copied!";
    } catch {
      // No clipboard permission (some iframes): select the text so a long-press / Ctrl+C copies it
      this.area.focus();
      this.area.select();
      let ok = false;
      try {
        ok = document.execCommand("copy");
      } catch {
        ok = false;
      }
      this.copyBtn.textContent = ok ? "Copied!" : "Selected: copy it by hand";
    }
  }
}
