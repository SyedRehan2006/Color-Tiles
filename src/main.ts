import * as THREE from "three";
import RAPIER from "@dimforge/rapier3d-compat";
import { KeyboardInput, type DriveInput } from "./game/input";
import { TouchInput } from "./game/touchInput";
import { Racer } from "./game/racer";
import { resolveBumps } from "./game/bump";
import { TumbleFloor } from "./game/tumbleFloor";
import { BotBrain, type BotCar, type BotWorld } from "./game/bot";
import { ChaseCamera } from "./render/chaseCamera";
import { TileGrid } from "./game/tileGrid";
import { createTilePlatform } from "./render/tilePlatform";
import { RoundController } from "./game/round";
import { SkyWorld } from "./render/skyWorld";
import { CAR_SHAPES } from "./render/carModels";
import { LOOKS, isNewBlurTheme, isGlassTheme, isNeonTheme, isSpeedTheme, isSynthTheme, setPalette, tileHex } from "./render/theme";
import { wire, wire5 } from "./render/wireParams";
import { grade, reflection, speedfx, tirefx } from "./render/fxParams";
import { SpeedFx } from "./render/speedFx";
import { TireFx } from "./render/tireFx";
import { EdgeFx } from "./render/edgeFx";
import { CarFx } from "./render/carFx";
import { scenery } from "./render/sceneryParams";
import { SynthWorld } from "./render/synthWorld";
import { neon } from "./render/neonParams";
import { createPostFx } from "./render/postFx";
import { VisualPanel, loadVisualConfig } from "./ui/visualPanel";
import { PowerPanel } from "./ui/powerPanel";
import { Hud } from "./ui/hud";
import { SettingsPanel } from "./ui/settingsPanel";
import { GameplayPanel } from "./ui/gameplayPanel";
import { Menus } from "./ui/menus";
import { RELEASE } from "./build";
import { loadSettings, settings } from "./game/settings";
import { audio } from "./audio/audio";
import { sfx } from "./audio/sfx";
import { music } from "./audio/music";
import { CarAudio } from "./audio/carAudio";
import { installButtonClicks, mountMuteButton } from "./audio/audioUi";
import { BLUR_TILE, blurCells, modeFromUrl, type GameMode } from "./game/mode";
import { groundAt, setGround } from "./game/ground";
import { createGlassArena } from "./render/glassArena";
import { Combat, type CombatEvent } from "./game/combat";
import { CombatFx } from "./render/combatFx";
import { BlurHud } from "./ui/blurHud";
import { C7Powers } from "./game/c7Powers";
import { C7Fx } from "./render/c7Fx";
import { C7Darts } from "./render/c7Darts";
import { c7cam, dartfx } from "./render/fxParams";
import { CAR_PARAMS } from "./game/carController";
import { cardColor } from "./render/powerCards";
import { type AppState, hideLoadingLine, sdkLoadingStart, sdkLoadingStop } from "./game/appState";
import { MainMenu } from "./ui/mainMenu";
import { initRotateNote, initTheme } from "./ui/theme";
import { SettingsScreen } from "./ui/settingsScreen";
import { HowToPlay } from "./ui/howToPlay";
import { showPopup } from "./ui/popup";
import { BOT_NAMES, t } from "./ui/strings";
import { EliminatedCard, PODIUM_ELEMENT_ID, ResultsScreen, onResultsHidden, onResultsShown } from "./ui/results";
import { mountStatsCard } from "./ui/statsCard";
import { MatchStats } from "./game/matchStats";
import { initBests } from "./game/personalBests";
import { initTestFullscreen } from "./ui/testFullscreen";
import { CAMERA_PARAMS, fairFov } from "./render/chaseCamera";
import { initPlatform, platform as portal } from "./platform/platform"; // "portal": main.ts already has a tile "platform"
import { setLineScale } from "./render/lineScale";
import { outlineMsaaUniform } from "./render/carParts";
import { autoInfo, devSetRatioScale, getFrameCap, getLevelSpec, getRenderRatio, getTopRatio, initQuality, onQualityChange, qualityFrame, qualityLabel, setQualityChoice, setSafeToSwitch, type LevelSpec, type QualityChoice } from "./render/quality";
import { BlobShadows } from "./render/blobShadows";
import { PERF, PerfOverlay, perfNote } from "./ui/perfOverlay";
import { Podium, type ScreenRect } from "./render/podium";
import { getUiStyle, isTouchDevice } from "./platform/device";

// Which mode this page was opened with (?mode=blur). Blur: one big glass platform, no tiles or rounds.
const MODE = modeFromUrl();
const BLUR = MODE === "blur";

// Loading stages, measured from the moment the page was opened (performance.now()). The ?perf report lists them.
performance.mark("boot:script"); // the game file is downloaded and starts running

// What the page is doing: loading, main menu, a match, paused (src/game/appState.ts)
let appState: AppState = "loading";
void initPlatform(); // CrazyGames SDK or none (src/platform/platform.ts), loads alongside Rapier
sdkLoadingStart(); // the platform SDK's loadingStart() (sent once the SDK is ready)

// Rapier is WebAssembly (its own .wasm file, see vite.config.ts): it must finish loading before we build the world.
// The SDK gets up to 3 s from now (CrazyGames measures the loading), but the world doesn't wait for it: only the
// first frame does (end of the start-up below), so the SDK loads while the scene is built. If it is slower than
// 3 s, the game starts without it.
const sdkWait = portal.whenReady(3000).then(() => performance.mark("boot:sdk"));
await RAPIER.init();
performance.mark("boot:physics");

// Renderer: creates the <canvas> and draws to it.
// No canvas anti-aliasing: it can't be changed later, and the post chain does it per graphics level instead
// (MSAA on High, FXAA on Low/Medium, see postFx.ts). The pixel ratio comes from the graphics level (quality.ts).
const renderer = new THREE.WebGLRenderer({ antialias: false });
initQuality(renderer.getContext()); // reads the GPU name; Auto picks its starting level
renderer.setPixelRatio(getTopRatio(window.devicePixelRatio || 1)); // the canvas is made for the level's top ratio (applyRenderSize)
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.info.autoReset = false; // the post chain renders several times a frame: count the whole frame (reset in animate)
renderer.domElement.style.display = "block";
renderer.domElement.style.touchAction = "none"; // touch drags look around instead of scrolling the page
document.body.style.margin = "0";
document.body.style.overflow = "hidden"; // no page scrolling or pull-to-refresh while driving on a phone
document.body.style.overscrollBehavior = "none";
// The canvas sits in a window-sized box that cuts off what is outside it: at a lowered resolution the canvas is shown
// larger than the window, with only its top-left part (the picture) in view (applyRenderSize)
const canvasBox = document.createElement("div");
canvasBox.style.cssText = "display:block;overflow:hidden";
canvasBox.appendChild(renderer.domElement);
document.body.appendChild(canvasBox);

// Scene
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x87ceeb);
scene.fog = new THREE.Fog(0x87ceeb, 120, 500); // distant things fade into the sky color (color set by applyVisuals)
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap; // on/off and map size come from the graphics level (applyShadowQuality)
const skyWorld = new SkyWorld(scene);
const tireFx = new TireFx(scene); // skid marks, smoke, sparks (cyberpunk 5)
const edgeFx = new EdgeFx(scene); // sparks and dust at tile edges (all themes)
const carFx = new CarFx(scene, (x, z) => tileGrid.isSolidAt(x, z)); // wheels, body motion, lights, trails, impact sparks (all themes)
const synthWorld = new SynthWorld(scene); // cyberpunk 3 scenery (hidden for the other themes)

// Camera
const camera = new THREE.PerspectiveCamera(
  60,
  window.innerWidth / window.innerHeight,
  0.1,
  1500,
);
const chaseCamera = new ChaseCamera(camera);
const speedFx = new SpeedFx();
const devSpeedParam = import.meta.env.DEV ? new URLSearchParams(location.search).get("speed") : null;
const devSpeedLevel = devSpeedParam !== null ? parseFloat(devSpeedParam) : null;
chaseCamera.attachMouse(renderer.domElement);
const postFx = createPostFx(renderer, scene, camera); // bloom for cyberpunk 2 (only used while switched on)

// Lights
// Colors and strengths come from the theme (applyVisuals). The sun casts the shadows.
const sun = new THREE.DirectionalLight(0xffffff, 2);
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.bias = -0.0005;
sun.shadow.normalBias = 0.05;
const hemi = new THREE.HemisphereLight(0xffffff, 0x888888, 0.6);
scene.add(sun, sun.target, hemi);

// Make the shadow camera cover the whole platform (call after the grid size changes)
// Blur mode: the platform is far too big for one shadow map, so the shadow area follows the car instead
const BLUR_SHADOW_HALF = 45; // m
const SUN_DIR = new THREE.Vector3(0.45, 1, 0.35).normalize();
function fitShadow() {
  const half = BLUR ? BLUR_SHADOW_HALF : Math.min(150, tileGrid.size * tileGrid.tileSize * 0.5 * 1.15);
  const cam = sun.shadow.camera;
  cam.left = -half;
  cam.right = half;
  cam.top = half;
  cam.bottom = -half;
  cam.near = 1;
  cam.far = half * 5;
  cam.updateProjectionMatrix();
  sun.position.copy(SUN_DIR).multiplyScalar(half * 2);
}

// Graphics level -> shadows. Low: no shadow map, a blob under each car. Medium: 1024 shadow map. High: 2048 (the
// old look). Both use PCF filtering: the one-tap BasicShadowMap was tried for Medium and its stair-step edges were
// too visible on the glass. Switching the shadow map on or off recompiles the lit materials (a short hitch), so
// that only happens when it really changes; Medium <-> High only resizes the map.
const blobShadows = new BlobShadows(scene, (x, z) => tileGrid.isSolidAt(x, z));
let shadowKind = "";
function applyShadowQuality(spec: LevelSpec) {
  const kind = `${spec.shadows}-${spec.shadowMapSize}-${spec.shadowRadius}`;
  if (kind === shadowKind) return;
  const recompile = renderer.shadowMap.enabled !== (spec.shadows === "map");
  shadowKind = kind;
  renderer.shadowMap.enabled = spec.shadows === "map";
  if (spec.shadows === "map") {
    sun.shadow.mapSize.set(spec.shadowMapSize, spec.shadowMapSize);
    sun.shadow.radius = spec.shadowRadius;
    sun.shadow.map?.dispose(); // rebuilt at the new size on the next shadow render
    sun.shadow.map = null;
  }
  if (recompile) {
    // dispose() rather than needsUpdate: the material stays usable (it is rebuilt on its next draw), but three.js also
    // lets go of the shader it had compiled with the old shadow setting. With needsUpdate every lit material kept
    // both versions, so the program count grew from ~31 to ~51 after the first Low <-> Medium switch (W2F).
    const seen = new Set<THREE.Material>();
    scene.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
      for (const x of Array.isArray(m) ? m : m ? [m] : []) {
        if (seen.has(x)) continue;
        seen.add(x);
        x.dispose();
        x.needsUpdate = true;
      }
    });
  }
}

// Blur mode, every frame: move the shadow area to the watched car. Snapped to whole shadow-map texels,
// or the shadow edges would shimmer while driving.
function followShadow(x: number, z: number) {
  const texel = (2 * BLUR_SHADOW_HALF) / sun.shadow.mapSize.x;
  const sx = Math.round(x / texel) * texel;
  const sz = Math.round(z / texel) * texel;
  sun.target.position.set(sx, 0, sz);
  sun.position.copy(SUN_DIR).multiplyScalar(BLUR_SHADOW_HALF * 2).add(sun.target.position);
}

// Physics world
// Gravity is stronger than real life (-9.81) so jumps are short and snappy
const world = new RAPIER.World({ x: 0, y: -36, z: 0 });
loadVisualConfig(); // values saved from the visual panel (cyberpunk 2 tuning)
loadSettings(); // what you chose in the settings panel last time (timers, platform size, timer switch)
if (import.meta.env.DEV) {
  // Dev only: ?theme=cyberpunk5 opens the game in that theme (for quick checks and screenshots)
  const t = new URLSearchParams(location.search).get("theme");
  if (t) settings.theme = t as typeof settings.theme;
}
// Blur mode sits between the synthwave mountains, which only the cyberpunk 3-6 themes have
if (BLUR && !isSynthTheme(settings.theme)) settings.theme = "cyberpunk6";
if (!BLUR && isNewBlurTheme(settings.theme)) settings.theme = "cyberpunk6"; // new blur is a Blur-only theme

// The tile platform, centered on the origin, top surface at y = 0 (defaults: 10 x 10 tiles of 6 m).
// It is visuals + data only. The floor is a rule (see CarController), not a physics collider.
// Blur mode: the same grid rule, but one big grid of always-solid cells (size from the settings panel).
const tileGrid = BLUR
  ? new TileGrid(blurCells(settings.blurSize), BLUR_TILE, 2)
  : new TileGrid(settings.gridSize, settings.tileSize, settings.colorCount);
// Blur: square or bowl, from the settings panel. The ground module tells the effects how high the floor is.
function configureBlurShape() {
  tileGrid.bowl =
    settings.blurShape === "bowl"
      ? { radius: settings.blurSize / 2, track: settings.blurBowlTrack, depth: settings.blurBowlDepth, floor: settings.blurBowlFloor }
      : null;
}
if (BLUR) configureBlurShape();
setGround(tileGrid);
const tumbleFloor = new TumbleFloor(world, tileGrid); // tile colliders, only for cars tumbling off an edge
const platform = BLUR ? createGlassArena(scene, tileGrid) : createTilePlatform(scene, tileGrid);

// UI theme layer (P5a, src/ui/theme.ts): the shared styles every menu screen uses, in the picked UI style
initTheme();
// Rounds: pick a color, lay out the tiles, count down. The HUD shows the called color and time.
const hud = new Hud();
hud.setTimerVisible(settings.showTimer);
if (BLUR) hud.setFreeMode();
// End of a match (P5b): placings + stat cards, personal bests, the eliminated card and the results screen
const matchStats = new MatchStats();
initBests();
const resultsScreen = new ResultsScreen({ onPlayAgain: () => restartMatch(), onMenu: () => toMenu() });
const eliminatedCard = new EliminatedCard({ onPlayAgain: () => restartMatch() });
// Sound: starts on the first key press or click (browsers do not allow it earlier)
audio.install();
installButtonClicks(() => sfx.click());
mountMuteButton(); // speaker button under the pause button (M toggles it too)
music.play();
const carAudio = new CarAudio(); // engine hums and tire squeal
// The three tuning panels are left out of the release build
if (!RELEASE) {
  // Gear button, bottom right: the second function runs when the platform settings change
  new SettingsPanel((show) => hud.setTimerVisible(show), () => applyPlatformSettings(), () => applyVisuals());
  // Sliders button, bottom right: tuning of the difficulty director (shrinking, target tiles, timer, sudden death)
  if (!BLUR) new GameplayPanel(); // all of it tunes the tile rounds
}
// Palette button, bottom right: live tuning of the cyberpunk 2 look (tiles, glow, sky)
const visualPanel = RELEASE ? null : new VisualPanel(() => applyLook());
// Dev server only: power-up cards on the left, each opening that power-up's own tuning panel (cyberpunk 7)
if (import.meta.env.DEV && BLUR && !RELEASE) new PowerPanel(() => applyLook(), () => applyPlatformSettings());
const rounds = new RoundController(tileGrid, settings);
rounds.onTilesVanish = (tiles, ring) => {
  if (PERF) perfNote(ring ? `ring falls (${tiles.length} tiles)` : `tiles vanish (${tiles.length})`);
  platform.vanish(tiles);
  tireFx.fadeAll(); // marks over vanishing tiles must not hang in the air
  if (ring) sfx.ringFall();
  else sfx.tilesVanish();
};
rounds.onTilesReturn = (tiles) => {
  if (PERF) perfNote(`tiles return (${tiles.length})`);
  platform.restore(tiles);
  sfx.tilesReturn();
};
rounds.aliveCount = () => aliveCount();
rounds.carCount = () => racers.length;
// A round is over: cars already past the point of no return (fell in the last moments) count as falls
// of this round, then the director learns how it went and sets the pressure for the next one.
rounds.onRoundSettled = () => {
  if (matchOver) return;
  for (const r of racers) {
    if (!r.fallen && !r.eliminated && r.y < DOOMED_DEPTH) loseLife(r);
  }
  matchStats.settleRound(); // close calls of the cars that made it through this round
  rounds.director.endRound(tileGrid.ringsLeft, aliveCount());
};
rounds.onRoamStart = () => {
  hud.showRoam();
  if (matchOver) return;
  // Last resort against a stalemate: every car loses a life each round (docs/mechanics/04_rounds.md)
  if (rounds.director.drain) {
    hud.notify(t("noticeDrain"));
    sfx.alarm();
    for (const r of racers) if (!r.fallen && !r.eliminated) loseLife(r);
    if (matchOver) return;
  }
  // A car that fell drops back in when the roam period starts. So does a car standing on the ring
  // that just went: it is lifted off before the ring falls, so the shrink never makes a car fall.
  const used: number[] = [];
  for (const r of racers) {
    if (r.eliminated) continue;
    const onRemovedTile = !r.fallen && !tileGrid.present[tileGrid.tileAt(r.x, r.z)];
    if (r.fallen || onRemovedTile) dropAt(r, used);
  }
};
let lastTargets = 0; // target tiles last round, to announce when they drop
let overtimeShown = false;
rounds.onRoundStart = () => {
  platform.refreshColors();
  hud.showRound(rounds.round, rounds.targetName, tileHex(rounds.targetColor), rounds.shrinkPlanned);
  sfx.announce(rounds.targetColor);
  if (rounds.director.enabled) {
    if (rounds.director.overtime && !overtimeShown) {
      overtimeShown = true;
      hud.notify(t("noticeOvertime"));
      sfx.notice();
    } else if (lastTargets > 0 && rounds.targets < lastTargets) {
      hud.notify(t("noticeFewer"));
      sfx.notice();
    }
  }
  lastTargets = rounds.targets;
  updateMusicIntensity();
};
// (rounds.start() is called further down, once the car exists)

// The cars: you plus the bots from the settings panel
const FALL_DEPTH = -12; // below this a car counts as fallen
const MAX_LIVES = 3; // 2 respawns, then a car is out (docs/design-decisions.md)
const DOOMED_DEPTH = -0.5; // below this a car can no longer land back on a tile
const ROAM_RESPAWN_DELAY = 1; // s: a car that falls during the roam comes back this quickly
const CAR_COLORS = [
  0xff4444, 0x3b82f6, 0x22c55e, 0xfacc15, 0xa855f7, 0xf97316, 0xec4899, 0x14b8a6,
  0x94a3b8, 0x84cc16, 0x0ea5e9, 0xf43f5e, 0x8b5cf6, 0xd97706, 0x10b981, 0xe2e8f0,
];
let racers: Racer[] = [];
const dummies = new Set<Racer>(); // cyberpunk 7 test targets that stay parked
const PARKED = { throttle: 0, steer: 0, handbrake: false, jumpPressed: false };
let player!: Racer;
let followed!: Racer; // the car the camera watches: you, or a survivor once you are out
let matchOver = false; // a winner is decided: rounds stop
const botCars: { x: number; z: number }[] = []; // positions of the cars on the platform, rebuilt every tick for the bots
const botCarPool: { x: number; z: number }[] = []; // reused position objects for botCars
// The bots' view and each bot's own car: refreshed in place every physics tick (grid set each tick: it can be rebuilt)
const botView: BotWorld = { grid: null as unknown as BotWorld["grid"], state: "roam", round: 0, targetColor: 0, skill: 1, mix: 1, cars: botCars, free: false, cruiseSpeed: 0 };
const botSelfObj: BotCar = { x: 0, z: 0, yaw: 0, forwardSpeed: 0 };
function botSelf(r: Racer): BotCar {
  botSelfObj.x = r.x;
  botSelfObj.z = r.z;
  botSelfObj.yaw = r.yaw;
  botSelfObj.forwardSpeed = r.controller.forwardSpeed;
  return botSelfObj;
}
let overlayUp = false; // the end screen is showing (Play Again / Enter restarts)
let lastAlive = -1;
let quietDrops = false; // the start-of-match drops make no sound (the start jingle covers them)
let matchClock = 0; // s of game time since the match started (for the tie-break)
let suddenShown = false; // the "sudden death" banner was shown this match

// Blur mode: power-up combat (docs/mechanics/07_blur_combat.md). Names follow the car colors above.
const CAR_NAMES = ["YOU", "BLUE", "GREEN", "YELLOW", "PURPLE", "ORANGE", "PINK", "TEAL", "SLATE", "LIME", "SKY", "ROSE", "VIOLET", "AMBER", "EMERALD", "WHITE"];
const combat = new Combat();
// Cyberpunk 7 is a plain drive on the platform: no power-ups, health, bots, timer, points or leaderboard.
// The other Blur themes keep the combat. Read live: a theme switch rebuilds the cars and restarts.
const combatOn = () => BLUR && !isNewBlurTheme(settings.theme);
let fighting = false; // combat is running this match (set in restartMatch)
// Cyberpunk 7, power-ups step 1 (docs/mechanics/08_c7_powerups.md): only the pickup cards and the HUD slots.
// No firing, health, timer, points or leaderboard yet.
let cardsOnly = false;
const c7 = new C7Powers(); // cyberpunk 7's own power-ups, built one at a time
let pullNow = 0; // m: cyberpunk 7 camera pull-back at speed right now (smoothed)
const c7fx = new C7Fx(scene); // their effects (pickup flash + tint, boost, light trails)
c7fx.camera = camera; // the light trails turn to face the camera
const c7darts = new C7Darts(scene); // how cyberpunk 7's darts look in flight
c7darts.camera = camera;
let combatRun = false; // fighting or cardsOnly: the combat simulation runs (pickups at least)
const combatFx = BLUR ? new CombatFx(scene) : null;
const blurHud = BLUR ? new BlurHud() : null;
let blurTimeLeft = 0; // s left in the Blur match
let blurWhole = -1; // last whole second shown (for the countdown ticks and the music)
// Dev only: lets a test script read the match from the browser console (window.__blur)
if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__blur = { combat, time: () => blurTimeLeft, setTime: (t: number) => (blurTimeLeft = t) };

function buildRacers() {
  for (const r of racers) r.dispose();
  racers = [];
  player = new Racer(world, scene, tileGrid, CAR_COLORS[0], null, MAX_LIVES);
  racers.push(player);
  // Cyberpunk 7: no real bots yet, just test targets for the power-ups: parked cars and slow drivers that never attack
  const c7 = BLUR && !combatOn();
  const bots = c7 ? settings.c7Dummies + settings.c7Drivers : settings.botCount;
  dummies.clear();
  for (let i = 0; i < bots; i++) {
    const r = new Racer(world, scene, tileGrid, CAR_COLORS[(i + 1) % CAR_COLORS.length], new BotBrain((i + 0.5) / bots), MAX_LIVES);
    racers.push(r);
    if (c7 && i < settings.c7Dummies) dummies.add(r);
  }
  followed = player;
  applyRacerLooks();
  if (BLUR) {
    combat.setup(
      racers,
      racers.map((_, i) => CAR_NAMES[i % CAR_NAMES.length]),
      racers.map((_, i) => CAR_COLORS[i % CAR_COLORS.length]),
    );
  }
}

// Give every car its shape and theme style (the player is always the first car)
function applyRacerLooks() {
  racers.forEach((r, i) => {
    const shape = settings.carShape === "mixed" ? CAR_SHAPES[i % CAR_SHAPES.length] : settings.carShape;
    r.setLook(shape, settings.theme);
    r.setReflection(isGlassTheme(settings.theme) && reflection.enabled, reflection.strength);
  });
}

// The look of the world: theme, time of day, tile palette and colors, lights, shadows, glow.
// Cheap enough to call on every slider move in the visual panel.
function applyLook() {
  const look = LOOKS[settings.theme][settings.timeOfDay];
  const c2 = settings.theme === "cyberpunk2";
  const c3 = isSynthTheme(settings.theme); // cyberpunk 3 and 4 share the scenery
  setPalette(settings.tilePalette, settings.theme);
  (scene.background as THREE.Color).setHex(c3 ? scenery.fogColor : look.skyHorizon);
  const fog = scene.fog as THREE.Fog;
  fog.color.setHex(c3 ? scenery.fogColor : (look.fogColor ?? look.skyHorizon));
  fog.near = c3 ? scenery.fogNear : c2 ? neon.fogNear : 120;
  fog.far = c3 ? scenery.fogFar : c2 ? neon.fogFar : 500;
  sun.color.setHex(look.sunColor);
  sun.intensity = look.sunIntensity;
  const blob = getLevelSpec().shadows === "blob"; // Low graphics: blob shadows instead of the shadow map
  sun.castShadow = settings.shadows && !blob;
  blobShadows.setVisible(settings.shadows && blob);
  hemi.color.setHex(look.hemiSky);
  hemi.groundColor.setHex(look.hemiGround);
  hemi.intensity = look.hemiIntensity;
  skyWorld.apply(settings.theme, look);
  synthWorld.setVisible(c3);
  synthWorld.configure();
  platform.setTheme(settings.theme);
  platform.updateNeon();
  platform.refreshColors();
  const c5 = isGlassTheme(settings.theme); // cyberpunk 5 and 6
  const c6 = isSpeedTheme(settings.theme);
  postFx.configure(isNeonTheme(settings.theme) && neon.bloomEnabled, neon, c5 && grade.enabled ? grade : null, c6 && speedfx.enabled);
  for (const r of racers) r.setReflection(c5 && reflection.enabled, reflection.strength);
  tireFx.setEnabled(isNeonTheme(settings.theme) && tirefx.enabled && carFx.tireFxAllowed); // skid marks + smoke: the neon themes (release: cyberpunk 6)
}

// Everything: the look, the shadow area, and the car models (heavier, so not for slider moves)
function applyVisuals() {
  applyLook();
  fitShadow();
  applyRacerLooks();
  visualPanel?.refresh(); // the panel shows values for the current theme and time of day
}

// The music builds up as the match tightens: more pressure from the director and fewer cars left = busier
function updateMusicIntensity() {
  if (matchOver) return;
  if (BLUR) {
    music.setIntensity(fighting ? 0.3 + 0.6 * (1 - blurTimeLeft / settings.blurMatchTime) : 0.3); // builds toward the end
    return;
  }
  const pressure = Math.min(1, rounds.director.level / 8);
  const thin = racers.length > 1 ? 1 - (aliveCount() - 1) / (racers.length - 1) : 0;
  music.setIntensity(0.25 + 0.4 * pressure + 0.35 * thin);
}

// Drop a car from the sky onto a tile: never on the outer ring, as far as possible from the cars
// standing on the platform and from the cars already dropped in this batch (`used`).
function dropAt(r: Racer, used: number[] = []) {
  perfNote("respawn");
  if (BLUR) return dropInMiddle(r);
  const occupied = used.slice();
  for (const o of racers) {
    if (o === r || o.fallen || o.eliminated) continue;
    const t = tileGrid.tileAt(o.x, o.z);
    if (t >= 0) occupied.push(t);
  }
  const tile = tileGrid.pickSpawnTile(occupied);
  used.push(tile);
  const { x, z } = tileGrid.centerOf(tile);
  // The player faces the sun and mountains (the sun sits at -Z turned by sunAngle, so that yaw points at it)
  r.respawnAt(x, z, r === player ? (scenery.sunAngle * Math.PI) / 180 : undefined);
  if (r === followed) {
    chaseCamera.snap();
    if (!quietDrops) sfx.respawn();
  }
}

// Blur mode: drop a car somewhere near the middle of the glass, as far as possible from the other cars
// (best of a few random points, like pickSpawnTile). Cars that already fell are ignored.
function dropInMiddle(r: Racer) {
  let bestX = 0;
  let bestZ = 0;
  let bestDist = -1;
  for (let t = 0; t < 16; t++) {
    const a = Math.random() * Math.PI * 2;
    const d = Math.sqrt(Math.random()) * Math.min(settings.blurSpawnRadius, tileGrid.size * tileGrid.tileSize * 0.45);
    const x = Math.cos(a) * d;
    const z = Math.sin(a) * d;
    let nearest = Infinity;
    for (const o of racers) {
      if (o === r || o.fallen || o.eliminated) continue;
      nearest = Math.min(nearest, Math.hypot(o.x - x, o.z - z));
    }
    if (nearest > bestDist) {
      bestDist = nearest;
      bestX = x;
      bestZ = z;
    }
  }
  r.respawnAt(bestX, bestZ, r === player ? (scenery.sunAngle * Math.PI) / 180 : undefined);
  if (combatRun) combat.onRespawn(combat.fighterOf(r)); // full health again
  if (r === followed) {
    chaseCamera.snap();
    if (!quietDrops) sfx.respawn();
  }
}

// Blur mode: falling off the edge costs nothing yet, the car just drops back in after a moment
function blurFall(r: Racer) {
  if (combatRun) combat.onFall(combat.fighterOf(r)); // a knock-off for whoever hit it last, or a penalty
  r.markFallen();
  r.respawnDelay = settings.blurRespawnDelay;
}

// Blur mode: how loud and where a sound at (x, z) is, heard from the car you watch
function heardAt(x: number, z: number) {
  const p = followed.mesh.position;
  const d = Math.hypot(x - p.x, z - p.z);
  return { vol: Math.max(0, 1 - d / 90), pan: Math.max(-1, Math.min(1, (x - p.x) / 40)) };
}

// Blur mode: one combat event becomes effects, a sound, a camera kick and the points feed
function onCombatEvent(e: CombatEvent) {
  combatFx!.onEvent(e);
  const me = combat.fighters[0];
  switch (e.type) {
    case "pickup":
      if (e.who === me) sfx.pickup();
      if (cardsOnly) {
        c7fx.onPickup(e.who.racer, cardColor(e.kind), e.who === me); // the color of the card art itself
      }
      break;
    case "fire": {
      const h = e.who === me ? { vol: 1, pan: 0 } : heardAt(e.who.racer.x, e.who.racer.z);
      if (h.vol > 0.05) sfx.power(e.kind, h.vol, h.pan);
      break;
    }
    case "hit": {
      const h = heardAt(e.x, e.z);
      sfx.hit(e.damage >= 20, e.who === me ? 1 : h.vol, e.who === me ? 0 : h.pan);
      if (e.who === me) {
        chaseCamera.kick(e.damage >= 20 ? 0.35 : 0.12);
        blurHud!.feed(`-${e.damage} ${e.by.name}`, false);
      }
      break;
    }
    case "blocked": {
      const h = heardAt(e.x, e.z);
      sfx.blocked(h.vol, h.pan);
      if (e.who === me) blurHud!.feed("BLOCKED", true);
      break;
    }
    case "boom": {
      const h = heardAt(e.x, e.z);
      if (h.vol > 0.05) sfx.boom(h.vol, h.pan);
      break;
    }
    case "wreck": {
      const h = heardAt(e.x, e.z);
      sfx.wreck(e.who === me ? 1 : Math.max(0.15, h.vol), e.who === me ? 0 : h.pan);
      if (e.who === me) {
        chaseCamera.kick(0.7);
        blurHud!.feed(`WRECKED BY ${e.by.name}`, false);
      }
      break;
    }
    case "storm":
      if (e.target === me) blurHud!.warning("STORM INCOMING");
      break;
    case "points":
      if (e.who === me) {
        blurHud!.feed(`${e.points > 0 ? "+" : ""}${e.points} ${e.text}`, e.points > 0);
        if (e.points >= 100) sfx.score();
      }
      break;
  }
}

// Blur mode: the timer ran out. Most points wins; the results table shows everyone.
function endBlurMatch() {
  matchOver = true;
  combat.active = false;
  overlayUp = true;
  const ranking = combat.ranking();
  const me = combat.fighters[0];
  if (ranking[0] === me) sfx.win();
  else sfx.lose();
  music.setIntensity(0.1);
  blurHud!.showResults(ranking, me, restartMatch);
}

// Cars that ran out of lives since the last check (handled once per tick)
const justOut: Racer[] = [];

// A car fell off the platform (or onto a vanished tile). Every fall costs a life, in a round or in
// the free roam. r.fallen makes this happen once per fall, so a fall can never cost two lives.
function loseLife(r: Racer) {
  perfNote("life lost");
  if (r.doomedAt < 0) r.doomedAt = matchClock;
  r.livesAtFall = r.lives;
  r.tieRoll = Math.random();
  r.markFallen();
  matchStats.onFall(r);
  r.lives--;
  if (!settings.botRespawn && r !== player) r.lives = 0; // bots don't respawn: first fall is out
  if (rounds.state !== "roam") rounds.director.fell++; // a fall in the round (or its result pause)
  // Sudden death: with few cars left, the next fall is the last one (docs/mechanics/04_rounds.md)
  const sudden = racers.length > settings.suddenDeathAt && aliveCount() <= settings.suddenDeathAt;
  if (sudden && r.lives > 0) {
    if (!suddenShown) {
      suddenShown = true;
      hud.notify(t("noticeSudden"));
      sfx.alarm();
    }
    r.lives = 0;
  }
  if (r === player) {
    hud.setLives(r.lives, MAX_LIVES);
    if (r.lives > 0) {
      hud.showLivesLeft(r.lives, MAX_LIVES); // the big "2 LIVES LEFT" moment
      sfx.lifeLost();
    }
  }
  if (r.lives <= 0) {
    r.eliminate();
    justOut.push(r);
  } else if (rounds.state === "roam") {
    r.respawnDelay = ROAM_RESPAWN_DELAY; // in a round it waits for the next roam instead
  }
}

function aliveCount() {
  let n = 0;
  for (const r of racers) if (!r.eliminated) n++;
  return n;
}

// ---- The end of a match for you (P5b): the eliminated card while the match goes on, the results screen at the end.
// Placings and the stat cards come from matchStats (src/game/matchStats.ts); the screens are src/ui/results.ts.

// Rounds the match has completed so far (a fall in the roam comes after the round it follows)
function roundsSurvivedNow() {
  return Math.max(rounds.state === "roam" ? rounds.round : rounds.round - 1, 0);
}

// The names in the results table: yours (the CrazyGames username, or a guest name) and the bots'
function carNames() {
  let bot = 0;
  return racers.map((r) => (r === player ? portal.user.name : BOT_NAMES[bot++ % BOT_NAMES.length]));
}

// You are out of lives but the match goes on: the eliminated card (spectate, or play again). Driving alone, the
// match is over instead.
function playerOut() {
  if (racers.length === 1) {
    matchOver = true;
    showResults();
    return;
  }
  perfNote("eliminated card");
  matchStats.finishPlayer(); // your placing is final: it goes into the personal bests now
  sfx.lose();
  overlayUp = true; // Enter = Play again
  touch.setActive(false); // nothing left to drive
  eliminatedCard.show(matchStats.placeOf(player), racers.length);
  reportGameplay(); // spectating is not gameplay
}

// The match is over: the results screen (P6's 3D podium hooks onto it, see src/ui/results.ts)
function showResults() {
  perfNote("end screen");
  const first = !overlayUp; // false when you were already out (the lose sound played then)
  matchStats.finishPlayer();
  const place = matchStats.placeOf(player);
  const win = racers.length > 1 && place === 1;
  if (win) sfx.win();
  else if (first) sfx.lose();
  if (win && first) portal.happytime(); // CrazyGames' celebration, wins only
  music.setIntensity(0.1); // calm music under the end screen
  overlayUp = true;
  eliminatedCard.hide();
  touch.setActive(false);
  const rows = matchStats.rows();
  resultsScreen.show({
    rows,
    place,
    cars: racers.length,
    rounds: rows[0]?.roundsSurvived ?? 0,
    maxLives: MAX_LIVES,
    stats: matchStats.playerStats(),
    newBests: matchStats.newBests,
  });
  reportGameplay(); // the end screen is not gameplay
}

// ---- Results screen <-> 3D podium (P6) ----
// P5b's results screen (src/ui/results.ts) tells us when it opens (with the standings, best first; rows[0..2] are
// the podium) and when it closes (Play again, Menu, a restart). Its podium area (#results-podium, left of the
// table) is the part of the screen the camera frames the podium in. The podium is built the first time it is
// needed, so it costs nothing while loading. Blur has its own results (no podium).
const PODIUM_DELAY = 1.0; // s: the last fall plays out before the camera moves to the podium
const PODIUM_BLEND = 1.3; // s: the camera glides from the match view to the podium
let podium: Podium | null = null;
let podiumWait = -1; // s until the podium shows (-1 = not waiting)
let podiumCars: Racer[] = [];
onResultsShown((data) => {
  if (BLUR || racers.length < 2 || podium?.visible || podiumWait >= 0) return;
  podiumCars = [];
  for (let i = 0; i < Math.min(3, data.rows.length); i++) {
    const r = racers[data.rows[i].carIndex];
    if (r) podiumCars.push(r);
  }
  podiumWait = PODIUM_DELAY;
});
onResultsHidden(hidePodium);
function hidePodium() {
  podiumWait = -1;
  podiumCars = [];
  podium?.hide();
}
// The free part of the screen for the podium: P5b's podium element, or (if it isn't laid out) the left part of the
// 16:9 area. Read when the podium shows, on resize and twice a second (getBoundingClientRect makes a new object,
// so not every frame).
const podiumRect: ScreenRect = { x: 0, y: 0, w: 1, h: 1 };
let podiumRectAge = Infinity;
function readPodiumRect() {
  podiumRectAge = 0;
  const W = window.innerWidth;
  const H = window.innerHeight;
  const el = document.getElementById(PODIUM_ELEMENT_ID);
  if (el) {
    const r = el.getBoundingClientRect();
    if (r.width > 40 && r.height > 40) {
      podiumRect.x = r.left;
      podiumRect.y = r.top;
      podiumRect.w = r.width;
      podiumRect.h = r.height;
      return;
    }
  }
  const stageW = Math.min(W, (H * 16) / 9); // ultrawide: the UI stays in the middle 16:9
  podiumRect.x = (W - stageW) / 2 + stageW * 0.03;
  podiumRect.w = stageW * 0.42;
  podiumRect.y = H * 0.22;
  podiumRect.h = H * 0.72;
}
function showPodiumNow() {
  podiumWait = -1;
  if (!podium) podium = new Podium(scene);
  // In the middle of the platform, facing the sun and the mountains behind it (the way the player spawns)
  const yaw = (scenery.sunAngle * Math.PI) / 180;
  podium.show(podiumCars, 0, 0, yaw, getUiStyle() === "juicy" ? 0xfff200 : 0x3df5ff);
  readPodiumRect();
  startBlend(PODIUM_BLEND);
}

// Who outlasted whom when cars fall in the same tick: the later fall, then more lives, then luck
function outlasted(a: Racer, b: Racer) {
  if (a.doomedAt !== b.doomedAt) return a.doomedAt - b.doomedAt;
  if (a.livesAtFall !== b.livesAtFall) return a.livesAtFall - b.livesAtFall;
  return a.tieRoll - b.tieRoll;
}

// Exactly one car is left, or the last cars fell together and the tie-break picked one. `fellNow` are the
// cars eliminated this tick; `aliveNow` is how many cars are still in (0 or 1) after them.
function endMatch(fellNow: Racer[], aliveNow: number) {
  matchOver = true;
  const ranked = [...fellNow].sort((a, b) => outlasted(b, a)); // best first
  const winner = aliveNow === 1 ? racers.find((r) => !r.eliminated)! : ranked[0];
  if (winner.eliminated) {
    // Won the tie-break: back on the platform for the victory
    winner.eliminated = false;
    winner.lives = Math.max(1, winner.lives);
    dropAt(winner);
  }
  matchStats.setWinner(winner, rounds.round);
  if (winner === player) hud.setLives(player.lives, MAX_LIVES);
  showResults();
}

// Start the match over: full lives, all tiles back and reshuffled, every car dropped onto a tile
function restartMatch() {
  matchOver = false;
  if (BLUR) {
    fighting = combatOn();
    cardsOnly = !fighting;
    combatRun = fighting || cardsOnly;
    combat.active = combatRun;
    combat.playerPickupsOnly = cardsOnly; // cyberpunk 7: the test cars don't take cards
    if (combatRun) combat.reset(tileGrid);
    c7.reset(combat.fighters);
    c7darts.clear();
    combatFx!.clear();
    combatFx!.setVisible(combatRun);
    combatFx!.plainCards = isNewBlurTheme(settings.theme); // cyberpunk 7: just the card, no beam or ring
    c7fx.setVisible(cardsOnly);
    blurHud!.hideResults();
    blurHud!.setVisible(combatRun);
    blurHud!.setSlotsOnly(cardsOnly);
    blurTimeLeft = settings.blurMatchTime;
    blurWhole = -1;
  }
  overlayUp = false;
  resultsScreen.hide(); // also hides the podium (onResultsHidden)
  hidePodium(); // (and a podium still waiting to show)
  eliminatedCard.hide();
  hud.resetMatch();
  touch.setActive(true); // the end screens turned the touch controls off
  resetArena();
  startSwoop(); // P6: the camera swoops up over the platform and down behind your car as it drops in
  sfx.matchStart();
  music.setIntensity(0.3);
  hud.setLives(MAX_LIVES, MAX_LIVES);
  lastAlive = -1;
  matchClock = 0;
  suddenShown = false;
  overtimeShown = false;
  lastTargets = 0;
  justOut.length = 0;
  for (const r of racers) r.brain?.reset(); // bots forget the last match (round numbers restart at 1)
  matchStats.reset(racers, carNames()); // placings, falls, jumps and close calls start from zero
  if (!BLUR) rounds.start(); // Blur mode has no rounds (yet)
  reportGameplay(); // Play again from the end screen: gameplay again
}

// Shared by a new match and the main menu: all tiles back and reshuffled, every car dropped onto a tile
function resetArena() {
  tumbleFloor.clear();
  edgeFx.clear();
  tireFx.fadeAll(); // no skid marks left over from the last match
  carFx.clear(); // nor trails, pops or impact sparks
  tileGrid.resetPlatform(); // the rings that fell come back
  tileGrid.shuffleColors();
  platform.rebuild();
  for (const r of racers) {
    r.reset();
    r.fallen = true; // not standing anywhere yet, so old positions don't count when spreading the drops
  }
  const used: number[] = [];
  quietDrops = true;
  for (const r of racers) dropAt(r, used);
  quietDrops = false;
}

// The main menu's world: no match runs. The cars are dropped onto the platform and stay parked there
// (menuTick), nothing counts falls or lives, the rounds and the combat are stopped, the slow-mo is reset.
function parkForMenu() {
  matchOver = true; // the match logic (rounds, lives, the Blur timer) treats the match as over
  if (BLUR) {
    fighting = cardsOnly = combatRun = false;
    combat.active = false;
    c7.reset(combat.fighters);
    c7darts.clear();
    combatFx!.clear();
    combatFx!.setVisible(false);
    c7fx.setVisible(false);
    blurHud!.hideResults();
    blurHud!.setVisible(false);
  }
  overlayUp = false;
  resultsScreen.hide();
  eliminatedCard.hide();
  hud.setSpectate(false, null);
  hidePodium();
  resetArena();
  followed = player;
  slowLeft = 0;
  timeScale = 1;
  accumulator = 0;
  justOut.length = 0;
  music.setIntensity(MENU_MUSIC);
  // The menu cars drive now (P6), but the next match must start as if they had stood parked (see Racer.saveParked)
  for (const r of racers) r.saveParked();
  menuTicks = 0;
  menuCam = "cinematic";
  menuIdle = MENU_IDLE_TIME;
}

// The settings panel changed the platform or the number of bots: rebuild and start over
// (in the main menu: rebuild and park the cars again, the match starts on Play)
function applyPlatformSettings() {
  if (BLUR) {
    tileGrid.configure(blurCells(settings.blurSize), BLUR_TILE, 2);
    configureBlurShape();
  }
  else tileGrid.configure(settings.gridSize, settings.tileSize, settings.colorCount);
  buildRacers();
  if (appState === "menu") parkForMenu(); // also rebuilds the platform visuals
  else restartMatch(); // also rebuilds the platform visuals
  fitShadow();
}

// ---- App states (src/game/appState.ts): the game only simulates a match while "playing" ----
const MENU_MUSIC = 0.45; // music intensity in the main menu
// Drivable main menu (P6, desktop only): the cinematic shot until a drive key is pressed, then the chase camera,
// and back to the cinematic shot after MENU_IDLE_TIME without one. Phones and tablets: always the cinematic shot.
const MENU_IDLE_TIME = 20; // s
const MENU_CAM_BLEND = 1.1; // s: the camera glides between the cinematic shot and the chase camera
let menuCam: "cinematic" | "chase" = "cinematic";
let menuIdle = MENU_IDLE_TIME; // s since the last drive key in the menu
let menuTicks = 0; // physics ticks the menu has run (Racer.restoreParked replays them as parked ticks on Play)

// Tell the platform whether a match is being played: yes while "playing" without the end screen. The menu
// (and later the drivable menu), the pause menu and the end screen are not gameplay. Only changes are sent.
function reportGameplay() {
  if (appState === "playing" && !overlayUp) portal.gameplayStart();
  else portal.gameplayStop();
}

function startPlaying() {
  appState = "playing";
  menus.hideAll();
  last = performance.now(); // no catch-up for the time spent paused
  reportGameplay();
}
function pauseGame() {
  // Not over the results screen. While you spectate after being knocked out (eliminated card) you can still pause.
  if (appState !== "playing" || resultsScreen.isOpen) return;
  appState = "paused";
  menus.showPause();
  reportGameplay();
}

// Video ads (src/platform/platform.ts; placed in #9): an ad pauses a running match and resumes it after,
// on "finished" and on "error" alike. The platform force-mutes the audio while it runs.
let adPausedMatch = false;
portal.onAdStart(() => {
  adPausedMatch = appState === "playing" && !overlayUp;
  if (adPausedMatch) pauseGame();
});
portal.onAdEnd(() => {
  if (adPausedMatch && appState === "paused") startPlaying();
  adPausedMatch = false;
});
portal.onForcedMute((m) => audio.setForcedMute(m)); // CrazyGames' mute switch and ads, on top of our own mute

// Main menu -> a match, on the same page (no reload: the world, shaders and Rapier stay loaded)
// P6: no loading cut. The menu slides out, and restartMatch() places the cars for the match (each drops from the
// sky, as on a respawn) and starts the camera swoop. Works from anywhere in the drivable menu: the car may be
// driving, in the air or falling, it is dropped in like every other car.
function play() {
  if (appState !== "menu") return;
  mainMenu.hide(true);
  hud.setVisible(true);
  if (!RELEASE) debugText.style.display = "";
  touch.setActive(true);
  // Whatever was done in the menu, the match starts as it did before the menu was drivable
  for (const r of racers) r.restoreParked(menuTicks, FIXED_DT);
  slowLeft = 0; // a fall in the menu may have started the slow-mo
  timeScale = 1;
  tumbleKickFor = null;
  blendLeft = 0;
  restartMatch();
  startPlaying();
}

// A match (or the pause menu, or the end screen) -> the main menu, without a reload
function toMenu() {
  if (appState === "menu") return; // (from "loading" too: that is how the page starts)
  const booting = appState === "loading";
  appState = "menu";
  menus.hideAll(false); // no pause button in the menu
  hud.setVisible(false);
  debugText.style.display = "none";
  touch.setActive(false);
  parkForMenu();
  // Start the menu orbit from where the camera is, and glide into it, so the view drifts on instead of cutting
  // (at start-up there is no view yet to glide from)
  menuAngle = Math.atan2(camera.position.z, camera.position.x);
  swoopLeft = 0;
  if (booting) blendLeft = 0;
  else startBlend(MENU_CAM_BLEND);
  mainMenu.show();
  reportGameplay(); // the menu is not gameplay
}

// Dev only: other modes reload the page (the mode is decided at load). The release build can't pick them.
function pickMode(mode: GameMode) {
  if (RELEASE) return;
  const url = new URL(location.href);
  if (mode === "tiles") url.searchParams.delete("mode");
  else url.searchParams.set("mode", mode);
  url.searchParams.delete("play");
  location.href = url.toString();
}

// Settings and How to play: one of each, opened from the main menu and from the pause menu
const settingsScreen = new SettingsScreen();
const howToPlay = new HowToPlay();
const menus = new Menus({
  onPause: pauseGame,
  onResume: startPlaying,
  onRestart: () => {
    restartMatch();
    startPlaying();
  },
  onQuitToMenu: toMenu,
}, settingsScreen, howToPlay);
const mainMenu = new MainMenu(MODE, { onPlay: play, onPickMode: pickMode }, settingsScreen, howToPlay);
mountStatsCard(mainMenu.slots.stats); // "Your stats" card under the mode cards (personal bests)

window.addEventListener("keydown", (e) => {
  if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || e.target instanceof HTMLTextAreaElement) return;
  if (appState === "loading" || portal.adPlaying) return; // no keys while a video ad runs
  if (appState === "menu") {
    // Enter = Play (through the menu: first-time How to play on touch, nothing while Settings etc. are open).
    // Not when a keyboard user has Tabbed to a button: then Enter presses that button.
    if ((e.code === "Enter" || e.code === "NumpadEnter") && !e.repeat && !(e.target instanceof HTMLButtonElement)) mainMenu.pressPlay();
    return;
  }
  // P pauses. Not Escape: on CrazyGames it exits fullscreen (a portal rule)
  if (e.code === "KeyP") {
    if (e.repeat) return;
    if (appState === "playing") pauseGame();
    else startPlaying();
    return;
  }
  if (appState === "playing" && overlayUp && e.code === "Enter") restartMatch();
});

buildRacers(); // the cars exist from the start; the match itself only starts on Play
applyVisuals();

// Canvas size and render resolution: the window size, at the pixel ratio the graphics level (and Auto's dynamic
// resolution) asks for. Called on resize and whenever that ratio changes.
// W2I: the canvas and the post chain's images are made for the level's top ratio and only remade when the window or
// that top ratio changes (a level change, a resize). Auto's resolution steps draw a smaller picture into the top-left
// part of the canvas (postFx.ts, REGION_GLSL), and the canvas is shown larger than the window by the same factor, so
// exactly that part fills the window: on screen the same as a smaller canvas stretched to the window, as before.
// Resizing the canvas and remaking the images on every step froze the game for ~10-50 ms on a phone.
// Unity comparison: dynamic resolution with ScalableBufferManager instead of changing Screen.SetResolution.
let appliedRatio = 0;
let appliedScale = 1; // Auto's resolution scale at the last applyRenderSize (for the ?perf hitch log)
let pictureW = 1; // the picture's size in pixels (the part of the canvas in use)
let pictureH = 1;
let canvasFor = ""; // window size and top ratio the canvas was last made for
function applyRenderSize() {
  const dpr = window.devicePixelRatio || 1;
  const w = window.innerWidth;
  const h = window.innerHeight;
  appliedRatio = getRenderRatio(dpr);
  appliedScale = autoInfo().scale;
  const top = Math.max(appliedRatio, getTopRatio(dpr));
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  const key = `${w}x${h}@${top}`;
  if (key !== canvasFor) {
    canvasFor = key;
    renderer.setDrawingBufferSize(w, h, top); // size and ratio at once: one canvas resize
    canvasBox.style.width = `${w}px`;
    canvasBox.style.height = `${h}px`;
  }
  postFx.setSize(w, h, appliedRatio, top);
  pictureW = postFx.pictureWidth;
  pictureH = postFx.pictureHeight;
  const c = renderer.domElement;
  c.style.width = `${(w * c.width) / pictureW}px`; // the picture's pictureW pixels span the window's w css pixels
  c.style.height = `${(h * c.height) / pictureH}px`;
  // three.js sizes PointsMaterial points by the renderer's ratio (the top ratio): scaled back to the picture's ratio
  synthWorld.setPixelRatio(appliedRatio, renderer.getPixelRatio());
  combatFx?.setPixelRatio(appliedRatio, renderer.getPixelRatio());
  // shader line widths stay the same on screen (lineScale.ts); thin car parts stay a pixel thick
  setLineScale(appliedRatio, dpr, pictureW, pictureH);
}
window.addEventListener("resize", () => {
  podiumRectAge = Infinity; // the podium's free area moves with the layout
  perfNote("window resize");
  applyRenderSize();
});

// Graphics level (src/render/quality.ts) -> car effects, post chain (anti-aliasing, bloom), shadows, the look and
// the resolution. Runs at startup and whenever the level changes (the pause menu, or Auto stepping).
function applyQuality(boot = false) {
  const spec = getLevelSpec();
  carFx.setQuality(spec.fx); // before applyLook: it gates the tire effects
  postFx.setQuality(spec);
  outlineMsaaUniform.value = spec.msaa > 0 ? 1 : 0; // car outlines: silhouettes drawn for MSAA or not (carParts.ts)
  applyShadowQuality(spec);
  applyLook();
  applyRenderSize();
  if (!boot) warmUp(); // at start-up compileForFirstFrame() does this (and more) without blocking
}

// Compile the hidden parts of the scene now and upload their textures. A part that starts hidden was compiled the
// first time it showed: the wheel blur discs (and their texture) appear when the cars first get up to speed, which is
// the first round start, and a phone GPU froze for ~0.4 s on it (W2F, Nothing 2a on Medium). Only single objects that
// are hidden inside visible ones (effects switched on while playing); whole hidden groups are other themes' and
// modes' scenery that this game never shows, so they are left alone (compiling them would only make loading slower).
// Runs during loading and after every level change (which happens outside rounds and recompiles the lit materials).
// Unity comparison: like warming up a ShaderVariantCollection during the loading screen.
function warmUp() {
  const warm = hiddenParts();
  // The scene is drawn into the post chain's image, not the screen, and that changes the shader (no color conversion
  // in it): compile against an image of the same kind, or the wrong version would be built
  const prevTarget = renderer.getRenderTarget();
  renderer.setRenderTarget(warmTarget);
  for (const o of warm) renderer.compile(o, camera, scene); // with the scene's lights and fog, as it will be drawn
  renderer.setRenderTarget(prevTarget);
  uploadTextures(warm);
}
// warmUp's list: the single hidden objects inside visible ones
function hiddenParts() {
  const warm: THREE.Object3D[] = [];
  scene.traverseVisible((o) => {
    for (const c of o.children) {
      if (!c.visible && ((c as THREE.Mesh).isMesh || (c as THREE.Points).isPoints || (c as THREE.Line).isLine)) warm.push(c);
    }
  });
  return warm;
}
// Start-up only (W2H): warmUp's hidden parts plus everything the first picture draws, compiled side by side instead
// of one by one. compileAsync starts all the shaders at once and then only asks whether they are done (the browser's
// KHR_parallel_shader_compile), so they compile in parallel while the SDK loads, and the first frame finds them ready.
// Same rule as warmUp: hidden whole groups (other themes' and modes' scenery) are left alone. Browsers without the
// extension (Firefox, software rendering) can't check without waiting, so there it is warmUp as before and the
// first frame compiles the rest.
async function compileForFirstFrame() {
  if (!renderer.extensions.has("KHR_parallel_shader_compile")) {
    warmUp();
    return;
  }
  const warm = hiddenParts();
  const parts: THREE.Object3D[] = [...warm];
  // One object per kind of shader is enough (each compile call also gathers the scene's lights, ~1 ms on a slow
  // phone): the same materials on the same kind of object. Anything this misses compiles in the first frame, as before.
  const kinds = new Set<string>();
  scene.traverseVisible((o) => {
    const d = o as THREE.Mesh & THREE.InstancedMesh & THREE.SkinnedMesh & THREE.Points & THREE.Line & THREE.Sprite;
    if (!(d.isMesh || d.isPoints || d.isLine || d.isSprite) || !d.material) return;
    const g = d.geometry as THREE.BufferGeometry | undefined;
    const mats = Array.isArray(d.material) ? d.material : [d.material];
    const kind = `${mats.map((m) => m.uuid).join(",")}|${d.type}|${!!d.isInstancedMesh}|${!!d.instanceColor}|${!!d.isSkinnedMesh}|` +
      `${d.receiveShadow}|${g ? Object.keys(g.morphAttributes).join(",") : ""}|${g?.attributes.color?.itemSize ?? 0}|${!!g?.attributes.tangent}`;
    if (kinds.has(kind)) return;
    kinds.add(kind);
    parts.push(o);
  });
  const prevTarget = renderer.getRenderTarget();
  renderer.setRenderTarget(warmTarget); // as warmUp: the post chain's kind of image
  // Each compile starts here (synchronously, with the target above); the promises only wait for the results
  const done = parts.map((o) => renderer.compileAsync(o, camera, scene));
  renderer.setRenderTarget(prevTarget);
  uploadTextures(warm);
  await Promise.all(done);
}
// Upload these objects' textures now (three.js skips the ones already uploaded)
function uploadTextures(objects: THREE.Object3D[]) {
  const textures = new Set<THREE.Texture>();
  for (const o of objects) {
    const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
    for (const mat of Array.isArray(m) ? m : m ? [m] : []) {
      const values: unknown[] = Object.values(mat);
      const uniforms = (mat as THREE.ShaderMaterial).uniforms;
      if (uniforms) for (const u of Object.values(uniforms)) values.push(u?.value);
      for (const v of values) {
        const t = v as (THREE.Texture & { isRenderTargetTexture?: boolean }) | null;
        if (!t || !t.isTexture || textures.has(t) || t.isRenderTargetTexture || !t.image) continue;
        textures.add(t);
        renderer.initTexture(t); // already uploaded ones are skipped by three.js
      }
    }
  }
}
const warmTarget = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
onQualityChange(() => {
  if (PERF) perfNote(`level -> ${qualityLabel()}`);
  applyQuality();
});
applyQuality(true);
// The shaders compile while the SDK finishes loading. The first frame (and the menu) waits for both, so loadingStop
// and the menu come with the SDK ready, as before.
await Promise.all([
  compileForFirstFrame().then(() => performance.mark("boot:world")), // scene, cars, platform built; shaders compiled
  sdkWait,
]);
initTestFullscreen(); // phone tests on the GitHub copy only; never on CrazyGames (src/ui/testFullscreen.ts)
initRotateNote(portal.id !== "crazygames", t("rotate"), t("rotateSub")); // portrait phones: CrazyGames has its own prompt
const perf = PERF ? new PerfOverlay(renderer, () => [pictureW, pictureH, appliedRatio]) : null; // ?perf: the readout and match report (every build)

// Game loop with a fixed physics timestep (like FixedUpdate + Update)
// Input + debug readout (temporary)
const keyboard = new KeyboardInput();
const touch = new TouchInput();
touch.combat = fighting; // FIRE / BACK / NEXT buttons
// Keyboard and touch both drive the same car; if both are used the larger push wins
const input = {
  read(): DriveInput {
    const k = keyboard.read();
    const t = touch.read();
    return {
      throttle: Math.max(-1, Math.min(1, k.throttle + t.throttle)),
      steer: Math.max(-1, Math.min(1, k.steer + t.steer)),
      handbrake: k.handbrake || t.handbrake,
      jumpPressed: k.jumpPressed || t.jumpPressed,
    };
  },
};
const debugText = document.createElement("pre");
debugText.style.cssText =
  "position:fixed;top:max(64px,13vh);left:8px;margin:0;color:#fff;font:14px monospace;text-shadow:0 0 3px #000;pointer-events:none";
if (!RELEASE) document.body.appendChild(debugText);
let jumpCount = 0;

const FIXED_DT = 1 / 60;
const camAim = new THREE.Vector3(); // the camera's look direction, for aiming darts
let accumulator = 0;
let last = performance.now();

const camTarget = new THREE.Vector3();

// Main menu camera: a slow orbit around the platform, looking a little to one side so the platform sits to
// the right of the menu buttons (P6 replaces this with the drivable menu)
const MENU_ORBIT_SPEED = 0.05; // rad/s (about 2 minutes per lap)
let menuAngle = 0;
const menuLook = new THREE.Vector3();
function updateMenuCamera(dt: number) {
  menuAngle += MENU_ORBIT_SPEED * dt;
  const side = Math.min(tileGrid.size * tileGrid.tileSize, 160); // the Blur platform is far bigger: stay close to its middle
  const r = side * 0.75 + 12;
  const ca = Math.cos(menuAngle);
  const sa = Math.sin(menuAngle);
  camera.position.set(ca * r, side * 0.3 + 6 + Math.sin(menuAngle * 3) * side * 0.02, sa * r);
  const shift = camera.aspect > 1 ? side * 0.28 : 0; // portrait: the buttons sit below, keep the platform centered
  menuLook.set(-sa * shift, 0, ca * shift); // to the camera's left (its right is (sin, 0, -cos))
  camera.lookAt(menuLook);
  const menuFov = fairFov(CAMERA_PARAMS.fov, camera.aspect); // 4:3 sees the sides like 16:9 (chaseCamera.ts)
  if (camera.fov !== menuFov) {
    camera.fov = menuFov;
    camera.updateProjectionMatrix();
  }
}
// Camera blend: from the pose the camera had when it started (menu shot, chase camera, match view) into whatever
// the camera does now, over blendTime (position + rotation + field of view, smoothstep). Used between the menu's
// cinematic shot and the chase camera, back to the menu, and into the podium.
const blendFromPos = new THREE.Vector3();
const blendFromQuat = new THREE.Quaternion();
const blendToQuat = new THREE.Quaternion();
let blendFromFov = 60;
let blendLeft = 0; // s of blend left (0 = no blend)
let blendTime = 1;
function startBlend(seconds: number) {
  blendFromPos.copy(camera.position);
  blendFromQuat.copy(camera.quaternion);
  blendFromFov = camera.fov;
  blendTime = seconds;
  blendLeft = seconds;
}
function applyBlend(dt: number) {
  blendLeft = Math.max(0, blendLeft - dt);
  const t = 1 - blendLeft / blendTime;
  const k = t * t * (3 - 2 * t);
  camera.position.lerpVectors(blendFromPos, camera.position, k);
  blendToQuat.copy(camera.quaternion);
  camera.quaternion.copy(blendFromQuat).slerp(blendToQuat, k);
  setFov(blendFromFov + (camera.fov - blendFromFov) * k);
}
function setFov(fov: number) {
  if (Math.abs(camera.fov - fov) < 1e-4) return;
  camera.fov = fov;
  camera.updateProjectionMatrix();
}

// Play -> match (P6, "swoop and drop", docs/release/04_ui-redesign.md): the camera rises from where it is to a
// high point behind the spot your car drops onto, looking down at it, then comes down into the chase camera
// behind the car. One smooth curve (a Bezier through the high point) for the position and one for the point it
// looks at; the end of both follows the live chase camera, so it lands exactly on it. Camera only: the match
// itself starts at once, as before (the cars drop in and the first roam begins).
const SWOOP_TIME = 2.1; // s
const swoopP0 = new THREE.Vector3(); // camera at the start
const swoopL0 = new THREE.Vector3(); // ... and the point it looked at
const swoopApex = new THREE.Vector3(); // the high point
const swoopApexLook = new THREE.Vector3(); // ... and where it looks from there (your drop spot)
const swoopC = new THREE.Vector3(); // Bezier control points, worked out from the points above each frame
const swoopLC = new THREE.Vector3();
const swoopL1 = new THREE.Vector3();
const swoopP1 = new THREE.Vector3(); // where the chase camera is this frame (the end of the curve)
const swoopTmp = new THREE.Vector3();
let swoopFromFov = 60;
let swoopLeft = 0; // s of swoop left (0 = none)
function startSwoop() {
  swoopP0.copy(camera.position);
  camera.getWorldDirection(swoopTmp);
  swoopL0.copy(camera.position).addScaledVector(swoopTmp, 25);
  swoopFromFov = camera.fov;
  // The high point: behind your drop spot (seen the way the chase camera will face) and well above the platform
  const side = Math.min(tileGrid.size * tileGrid.tileSize, 160);
  const yaw = player.yaw;
  const back = side * 0.32;
  swoopApexLook.set(player.x, 0, player.z);
  swoopApex.set(player.x + Math.sin(yaw) * back, side * 0.5 + 6, player.z + Math.cos(yaw) * back);
  swoopLeft = SWOOP_TIME;
  blendLeft = 0;
}
// Bezier through `mid` at u = 0.5: control point = 2 mid - (a + b) / 2
function bezier(out: THREE.Vector3, a: THREE.Vector3, mid: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, u: number) {
  c.copy(mid).multiplyScalar(2).addScaledVector(a, -0.5).addScaledVector(b, -0.5);
  const iu = 1 - u;
  return out.copy(a).multiplyScalar(iu * iu).addScaledVector(c, 2 * u * iu).addScaledVector(b, u * u);
}
// After the chase camera has placed the camera for this frame: move it along the swoop instead
function applySwoop(dt: number) {
  swoopLeft = Math.max(0, swoopLeft - dt);
  const t = 1 - swoopLeft / SWOOP_TIME;
  const u = t * t * (3 - 2 * t); // eases out of the start and into the chase camera
  const endFov = camera.fov;
  camera.getWorldDirection(swoopTmp);
  swoopL1.copy(camera.position).addScaledVector(swoopTmp, 25);
  swoopP1.copy(camera.position);
  bezier(camera.position, swoopP0, swoopApex, swoopP1, swoopC, u);
  camera.lookAt(bezier(swoopTmp, swoopL0, swoopApexLook, swoopL1, swoopLC, u));
  setFov(swoopFromFov + (endFov - swoopFromFov) * u);
}

// Picture shift (P6 podium): the podium is framed off-centre, in the area the results UI leaves free. The picture
// is moved with the camera's view offset (the same view, drawn shifted; Unity: a lens shift on a physical camera).
// Eased, so it slides in with the podium and back to the middle for the next match.
const viewShift = { x: 0, y: 0 };
const shiftTarget = { x: 0, y: 0 };
function applyViewShift(dt: number, tx: number, ty: number) {
  const k = 1 - Math.exp(-5 * dt);
  viewShift.x += (tx - viewShift.x) * k;
  viewShift.y += (ty - viewShift.y) * k;
  if (Math.abs(viewShift.x) < 1e-4 && Math.abs(viewShift.y) < 1e-4 && tx === 0 && ty === 0) {
    viewShift.x = viewShift.y = 0;
    if (camera.view?.enabled) camera.clearViewOffset();
    return;
  }
  const W = window.innerWidth;
  const H = window.innerHeight;
  camera.setViewOffset(W, H, viewShift.x * W, viewShift.y * H, W, H);
}

// The bots' view of the match: the same objects every tick, refreshed in place (no garbage each tick)
function refreshBotView() {
  let nCars = 0;
  for (const r of racers) {
    if (r.fallen) continue;
    const c = botCarPool[nCars] ?? (botCarPool[nCars] = { x: 0, z: 0 });
    c.x = r.x;
    c.z = r.z;
    nCars++;
  }
  botCars.length = 0;
  for (let i = 0; i < nCars; i++) botCars.push(botCarPool[i]);
  botView.grid = tileGrid;
  botView.free = BLUR;
  botView.state = rounds.state;
  botView.round = rounds.round;
  botView.targetColor = rounds.targetColor;
  botView.skill = settings.botSkill;
  botView.mix = settings.botMix;
  botView.cruiseSpeed = cardsOnly ? settings.c7DriverSpeed : settings.blurBotSpeed; // cyberpunk 7 test drivers go slowly
}

// One physics tick in the main menu (P6): a free drive on the platform. On desktop you drive your car with the
// normal controls; on phones and tablets it idles. The bots potter about as in a roam (slowly, away from the edge;
// bumping is off). No rounds, lives or tiles vanishing: a car that falls off drops back in from the sky after a
// moment, with no penalty. (Unity comparison: the same FixedUpdate as a match, minus the GameManager rules.)
function menuTick() {
  menuTicks++;
  lastDrive = input.read(); // read every tick, so one-shot presses (jump) don't carry over into the match
  const drivable = !isTouchDevice(); // device type from the SDK (src/platform/device.ts)
  const mine = drivable ? lastDrive : PARKED;
  if (drivable && (mine.throttle !== 0 || mine.steer !== 0 || mine.handbrake || mine.jumpPressed)) {
    menuIdle = 0;
    if (menuCam === "cinematic") {
      menuCam = "chase";
      chaseCamera.snap(); // starts behind the car; the blend glides there from the cinematic shot
      startBlend(MENU_CAM_BLEND);
    }
  } else {
    menuIdle += FIXED_DT;
    if (menuCam === "chase" && menuIdle >= MENU_IDLE_TIME) {
      menuCam = "cinematic";
      menuAngle = Math.atan2(camera.position.z, camera.position.x); // the orbit carries on from here
      startBlend(MENU_CAM_BLEND * 1.6);
    }
  }
  for (const r of racers) r.beginTick();
  refreshBotView();
  botView.state = "roam"; // the bots drive as between rounds
  for (const r of racers) {
    if (r.fallen || r.tumbling) continue;
    r.controller.update(r.brain ? r.brain.drive(botSelf(r), botView, FIXED_DT) : mine, FIXED_DT);
  }
  for (const r of racers) r.tumbleTick(FIXED_DT);
  tumbleFloor.sync(racers);
  world.step();
  for (const r of racers) {
    if (r.fallen || r.tumbling) continue;
    const lost = r.controller.resolveGround();
    if (lost) {
      r.startTumble(lost);
      const v = r.body.linvel();
      const strength = Math.min(1, Math.hypot(v.x, v.z) / SLOWMO_FULL_SPEED);
      edgeFx.burst(r, strength);
      if (r === player && menuCam === "chase") sfx.tumble(strength, 1, 0);
    }
  }
  if (menuCam === "chase") jumpLandSounds();
  for (const r of racers) {
    if (!r.fallen && r.y < FALL_DEPTH) {
      r.markFallen();
      r.respawnDelay = ROAM_RESPAWN_DELAY;
    }
    if (r.fallen && r.respawnDelay > 0) {
      r.respawnDelay -= FIXED_DT;
      if (r.respawnDelay <= 0) dropAt(r);
    }
  }
  for (const r of racers) r.endTick();
}

// Jump and landing sounds for the car you watch (once per physics tick)
function jumpLandSounds() {
  if (followed !== soundCar) {
    soundCar = followed;
    wasGrounded = followed.controller.grounded;
    airTicks = 0;
  }
  if (!followed.fallen && !followed.tumbling) {
    const grounded = followed.controller.grounded;
    if (grounded) {
      if (!wasGrounded && airTicks > 10) sfx.land(airTicks / 30);
      airTicks = 0;
    } else {
      airTicks++;
      if (wasGrounded && followed.body.linvel().y > 6) sfx.jump();
    }
    wasGrounded = grounded;
  } else {
    airTicks = 0;
    wasGrounded = false;
  }
}

// Fall effects, blended by the car's speed when it goes over: "slide" values at a stand-still, "fast" values
// at SLOWMO_FULL_SPEED and above.
const SLOWMO_FULL_SPEED = 24; // m/s
const SLOWMO_SCALE = 0.3; // game speed during the slow-mo, fast fall (1 = normal)
const SLOWMO_SCALE_SLIDE = 0.7; // ... slide off
const SLOWMO_TIME = 1.0; // s of real time the slow-mo lasts, fast fall
const SLOWMO_TIME_SLIDE = 0.4; // ... slide off
const KICK_FAST = 0.55; // camera shake (0..1), fast fall
const KICK_SLIDE = 0.12; // ... slide off
let slowTarget = SLOWMO_SCALE; // game speed the current slow-mo eases to
let slowLeft = 0; // real seconds of slow-mo left
let timeScale = 1; // current game speed (eased)
const SPECTATE_DELAY = 1.2; // s after a fall before the camera moves on to another car
let fallenTime = 0; // s the player has been waiting to respawn
let tumbleKickFor: Racer | null = null; // the car the camera already shook for (so it shakes once per fall)

// Frame-time diagnostics (temporary)
let fpsSmooth = 60;
let worstFrameMs = 0;
let worstShown = 0;
let worstTimer = 0;
let lastDrive = input.read();
// Sound bookkeeping
let soundCar: Racer | null = null; // the car the jump/landing sounds follow
let wasGrounded = true;
let airTicks = 0; // physics ticks the watched car has been in the air
let tickState = "";
let tickWhole = -1;

// Max frame rate (quality.ts: 30 / 60 / unlimited). The browser calls animate at the screen's refresh rate; with a
// cap, frames are skipped until the next one is due. Physics doesn't care: it runs at a fixed 60 Hz from real time.
const FRAME_SLACK = 2; // ms early a frame may come and still count (refresh timing jitters a little)
let frameDue = 0;
// ?perf match report: when a match starts and ends (read from the match state each frame)
let perfLive = false;
let perfClock = 0;
let perfSteps = 0; // physics steps run this frame (the hitch log shows them)
let perfRoundState = ""; // round state and number last noted in the hitch log
let perfRound = -1;
// What the game is doing, for the hitch log (only read on a slow frame)
perf?.setLabel(() => (BLUR ? appState : `${appState} ${rounds.state} round ${rounds.round} ${rounds.timeLeft.toFixed(1)}s, ${lastAlive} alive`));

// Dev only: the frame-rate test and quality checks read the cars from a script (window.__perf)
if (import.meta.env.DEV) {
  (window as unknown as Record<string, unknown>).__perf = {
    cars: () => racers.map((r) => [r.x, r.y, r.z, r.yaw, r.lives, r.fallen ? 1 : 0]),
    clock: () => matchClock,
    quality: () => ({ label: qualityLabel(), ratio: appliedRatio, cap: getFrameCap(), ...autoInfo() }),
    info: () => ({ calls: renderer.info.render.calls, tris: renderer.info.render.triangles, programs: renderer.info.programs?.length ?? 0, ratio: appliedRatio, canvas: [pictureW, pictureH], blobs: blobShadows.count }),
  };
}

// Ease the game speed toward `target` for dt seconds of real time (exponential, rate TIME_EASE) and return how much
// game time passed in them: target*dt + (start - target)*(1 - e^(-k*dt))/k, the exact area under the curve.
const TIME_EASE = 12;
function easeTimeScale(dt: number, target: number) {
  if (dt <= 0) return 0;
  const decay = Math.exp(-TIME_EASE * dt);
  const game = target * dt + ((timeScale - target) * (1 - decay)) / TIME_EASE;
  timeScale = target + (timeScale - target) * decay;
  return game;
}

function animate() {
  const now = performance.now();
  const cap = getFrameCap();
  if (cap > 0) {
    const interval = 1000 / cap;
    if (now < frameDue - FRAME_SLACK) {
      requestAnimationFrame(animate);
      return;
    }
    frameDue = now - frameDue > interval ? now + interval : frameDue + interval; // far behind: start counting again
  }
  renderer.info.reset();
  const rawDt = (now - last) / 1000;
  // Clamp so a long pause (e.g. switching tabs) doesn't cause a huge catch-up
  const frameDt = Math.min(rawDt, 0.1);
  // Slow-mo on a fall: the game (physics, bots, round timer) runs slower for a moment, the camera and
  // the screen effects stay in real time. The speed eases in and out instead of jumping.
  // The game time of this frame is the exact integral of the eased speed (not frame time x speed at the frame's end),
  // and the frame is split where the slow-mo runs out, so the game clock follows real time the same way at
  // 30, 60, 144 or 165 fps.
  const slowPart = settings.slowMo ? Math.min(slowLeft, frameDt) : 0;
  let gameDt = easeTimeScale(slowPart, slowTarget);
  gameDt += easeTimeScale(frameDt - slowPart, 1);
  slowLeft = Math.max(0, slowLeft - frameDt);
  if (appState === "playing" || appState === "menu") accumulator += gameDt; // the pause menu freezes the game
  if (podium?.visible) accumulator = 0; // P6: the match is over and the podium cars stand still (no physics)
  last = now;

  fpsSmooth += (1 / Math.max(rawDt, 0.001) - fpsSmooth) * 0.05;
  worstFrameMs = Math.max(worstFrameMs, rawDt * 1000);
  worstTimer += rawDt;
  if (worstTimer >= 1) {
    worstShown = worstFrameMs;
    worstFrameMs = 0;
    worstTimer = 0;
  }

  for (const r of racers) {
    r.setScale(settings.carScale); // live from the settings panel
    r.setKnock(settings.knockOffCars);
  }

  perfSteps = 0;
  while (accumulator >= FIXED_DT) {
    perfSteps++;
    if (appState === "menu") {
      menuTick(); // no match logic in the menu
      accumulator -= FIXED_DT;
      continue;
    }
    for (const r of racers) r.beginTick();

    // Everyone drives: you from the keyboard, bots from their brain (same inputs, same controller)
    lastDrive = input.read();
    if (lastDrive.jumpPressed) jumpCount++;
    if (combatRun) {
      touch.combat = fighting; // cards only: no FIRE / BACK / NEXT buttons yet
      const k = keyboard.readCombat();
      const t = touch.readCombat();
      const me = combat.fighters[0];
      if (!matchOver && appState === "playing") {
        if (k.cycle || t.cycle) combat.cycle(me);
        if (fighting && (k.fire || t.fire)) combat.fire(me, false);
        if (fighting && (k.fireBack || t.fireBack)) combat.fire(me, true);
        // Cyberpunk 7: E fires the selected card forward, R backward (the boost goes forward either way)
        if (cardsOnly && (k.fire || t.fire || k.fireBack || t.fireBack)) {
          // Darts aim where the camera looks (flat, along the floor) when that's switched on
          const aim = settings.c7DartCamAim ? camera.getWorldDirection(camAim) : null;
          c7.fire(me, !(k.fire || t.fire), aim);
        }
        if (fighting) for (const f of combat.fighters) if (f.racer.brain) combat.botThink(f, FIXED_DT, settings.botSkill);
      }
    } else touch.combat = false;
    refreshBotView();
    for (const r of racers) {
      if (r.fallen) continue;
      if (r.tumbling) continue; // a tumbling car is a free rigid body: no steering, no grip, just physics
      let drive = dummies.has(r)
        ? PARKED
        : r.brain
          ? r.brain.drive(botSelf(r), botView, FIXED_DT)
          : lastDrive;
      if (fighting) drive = combat.driveOverride(combat.fighterOf(r), drive); // stunned cars lose control
      r.controller.update(drive, FIXED_DT);
    }
    for (const r of racers) r.tumbleTick(FIXED_DT);
    tumbleFloor.sync(racers); // real tile colliders around cars that are tumbling off an edge
    world.step();
    for (const r of racers) {
      if (r.fallen || r.tumbling) continue;
      const lost = r.controller.resolveGround();
      if (lost) {
        perfNote("car tumbles off");
        r.startTumble(lost); // lost its footing: becomes a free rigid body
        const v = r.body.linvel();
        const strength = Math.min(1, Math.hypot(v.x, v.z) / SLOWMO_FULL_SPEED); // 0 = slid off, 1 = fast
        edgeFx.burst(r, strength);
        const heard = carAudio.spatial(r); // other cars' falls are heard from where they are
        sfx.tumble(strength, r === followed ? 1 : heard.vol * 0.6, r === followed ? 0 : heard.pan);
      }
    }
    jumpLandSounds(); // for the car you watch
    if (settings.collisions) {
      resolveBumps(racers, settings.bumpStrength, (a, b, speed) => {
        carFx.impact(a, b, speed); // sparks in both cars' colors
        const heard = carAudio.spatial(a);
        sfx.bump(speed, heard.vol, heard.pan);
      });
    }
    if (!matchOver && !BLUR) rounds.update(FIXED_DT); // may drop cars back in when a roam starts
    if (!matchOver && !BLUR) matchStats.tick(rounds.state, rounds.timeLeft, rounds.targetColor, tileGrid); // close calls
    if (combatRun) {
      combat.update(FIXED_DT); // shots, traps, storms, pickups, wrecks
      if (cardsOnly) c7.update(combat.fighters, FIXED_DT); // cyberpunk 7 power-ups (boost)
      if (!matchOver && fighting) {
        blurTimeLeft -= FIXED_DT;
        if (blurTimeLeft <= 0) endBlurMatch();
      }
    }

    // Cars that fell off the platform (or onto a vanished tile). r.fallen makes this happen once
    // per fall, so a fall can never cost two lives.
    matchClock += FIXED_DT;
    for (const r of racers) {
      // Remember when a car passed the point of no return: the tie-break compares these times
      if (!r.fallen && r.doomedAt < 0 && r.y < DOOMED_DEPTH) r.doomedAt = matchClock;
      if (!r.fallen && r.y < FALL_DEPTH && !matchOver) {
        if (BLUR) blurFall(r);
        else loseLife(r);
      }
      if (r.fallen && !r.eliminated && r.respawnDelay > 0) {
        r.respawnDelay -= FIXED_DT;
        if (r.respawnDelay <= 0 && !matchOver) dropAt(r);
      }
    }
    if (justOut.length > 0) {
      const aliveNow = aliveCount();
      const fellNow = justOut.slice().sort((a, b) => outlasted(b, a)); // best first (the tie-break order)
      justOut.length = 0;
      matchStats.recordOuts(fellNow, aliveNow, roundsSurvivedNow()); // their placings
      perfNote("car out");
      if (fellNow.some((r) => r !== player)) sfx.carOut();
      if (racers.length > 1 && aliveNow <= 1 && !matchOver) {
        endMatch(fellNow, aliveNow); // last car standing; if the last ones fell together the tie-break picks
      } else if (fellNow.includes(player) && !matchOver) {
        playerOut();
      }
    }
    const alive = aliveCount();
    if (alive !== lastAlive) {
      lastAlive = alive;
      hud.setAlive(alive, racers.length);
      if (!BLUR && !suddenShown && racers.length > settings.suddenDeathAt && alive <= settings.suddenDeathAt && !matchOver) {
        suddenShown = true;
        hud.notify(t("noticeSudden"));
        sfx.alarm();
      }
      updateMusicIntensity();
    }

    for (const r of racers) r.endTick();
    accumulator -= FIXED_DT;
  }

  // Draw every car part-way between its last two physics states
  const alpha = accumulator / FIXED_DT;
  for (const r of racers) {
    r.updateLean(frameDt);
    r.render(alpha, frameDt);
  }
  // P6 podium: the results wait a moment, then the podium shows; its cars celebrate (before the car effects read them)
  if (podiumWait >= 0) {
    podiumWait -= frameDt;
    if (podiumWait < 0) showPodiumNow();
  }
  podium?.update(frameDt, camera);
  blobShadows.update(racers); // Low graphics only
  tireFx.update(frameDt, racers, followed.mesh.position);
  carFx.update(frameDt * timeScale, racers, followed.mesh.position, camera.position); // follows the slow-mo
  // Cyberpunk 7 darts in flight, drawn a little past the last physics tick so they move smoothly; sparks where they hit
  for (const e of c7.impacts) if (combatRun && cardsOnly) c7darts.impact(e);
  c7.impacts.length = 0;
  for (const s of c7.shots) {
    if (!(combatRun && cardsOnly)) continue;
    const mine = s.f === combat.fighters[0];
    c7darts.onShot(s.f.racer, s.dx, s.dz, s.off, mine);
    if (mine && dartfx.hudPopOn) blurHud!.dartPop = true;
  }
  c7.shots.length = 0;
  c7darts.update(combatRun && cardsOnly ? c7.darts : [], cardColor("darts"), settings.c7DartLook, settings.c7DartSize, accumulator, frameDt * timeScale, {
    turns: settings.c7TwinTurns, roll: settings.c7TwinRoll, spread: settings.c7TwinSpread, head: settings.c7TwinHead,
  });
  if (combatRun) {
    for (const e of combat.events) onCombatEvent(e);
    combat.events.length = 0;
    combatFx!.takeBurst = !cardsOnly; // cyberpunk 7: a taken card just vanishes
    combatFx!.update(frameDt * timeScale, combat, camera.position);
    if (cardsOnly) {
      for (const f of c7.fired) if (f === combat.fighters[0]) c7fx.onBoost(cardColor("surge")); // your boost: FOV kick + outward flash
      for (const f of combat.fighters) c7fx.setBoost(f.racer, c7.level(f), cardColor("surge")); // boost light trails
      c7fx.update(frameDt * timeScale);
    }
    c7.fired.length = 0;
    blurHud!.dartsLeft = cardsOnly ? c7.dartsLeft(combat.fighters[0]) : -1;
    blurHud!.update(blurTimeLeft, combat.fighters[0], combat.ranking());
  }
  if (fighting) {
    const whole = Math.ceil(blurTimeLeft);
    if (whole !== blurWhole && !matchOver) {
      blurWhole = whole;
      updateMusicIntensity();
      if (appState === "playing" && whole >= 1 && whole <= 10) {
        if (whole <= 3) sfx.countdown(whole);
        else sfx.roamTick();
      }
    }
  }
  edgeFx.update(frameDt * timeScale, racers, followed.mesh.position); // follows the slow-mo

  // The camera follows you. While you have no car (fell and waiting to respawn, or out of lives) it does what
  // the Camera settings say: orbit the platform, or watch a car still standing. After a fall it waits a
  // moment first, so you see the fall and a quick roam respawn has no camera cut.
  fallenTime = player.fallen && !player.eliminated ? fallenTime + frameDt : 0;
  const standing = (r: Racer) => !r.eliminated && !r.fallen;
  const spectateMode = matchOver || BLUR
    ? null
    : player.eliminated
      ? settings.eliminatedCamera
      : fallenTime > SPECTATE_DELAY
        ? settings.fallenCamera
        : null;
  const orbiting = spectateMode === "orbit";
  chaseCamera.orbitMode = orbiting;
  chaseCamera.orbitSize = tileGrid.size * tileGrid.tileSize;
  if (orbiting) {
    followed = player; // not used for the view; keeps the effects tied to a known car
  } else if (spectateMode === "watch a car") {
    if (player.eliminated) {
      const next = racers.find(standing) ?? racers.find((r) => !r.eliminated);
      if (next && next !== followed) {
        followed = next;
        chaseCamera.snap();
      }
    } else if (followed === player || !standing(followed)) {
      const next = racers.find((r) => r !== player && standing(r));
      if (next) followed = next; // no snap: the camera glides over to it
    }
  } else if (followed !== player) {
    followed = player;
    chaseCamera.snap();
  }
  // "SPECTATING" pill: with a respawn countdown while you wait to drop back in, without one when you are out
  const respawnIn = player.eliminated
    ? null
    : Math.ceil(BLUR || rounds.state === "roam" ? Math.max(player.respawnDelay, 0) : rounds.secondsToNextRoam);
  hud.setSpectate(spectateMode !== null, respawnIn);
  hud.setRespawn(player.fallen && !player.eliminated && !matchOver && !BLUR ? respawnIn : null); // lives-left moment's line

  // Chase camera follows the smoothed position and heading. It stops following a car that falls
  // (it never goes below y = -1), so you watch the car drop away instead of chasing it down.
  // Speed effects (cyberpunk 6): how fast the followed car feels, and the camera extras that follow from it
  const speedOn = isSpeedTheme(settings.theme) && speedfx.enabled;
  // A car that fell (or is tumbling off the edge) no longer drives, so its speed is stale: let the effects fade out
  const menuShot = (appState === "menu" && menuCam === "cinematic") || !!podium?.visible; // not following a car
  const carGone = menuShot || orbiting || followed.fallen || followed.tumbling || followed.y < groundAt(followed.x, followed.z) + DOOMED_DEPTH;
  speedFx.update(
    frameDt,
    speedOn && !carGone
      ? {
          speed: followed.controller.forwardSpeed,
          grounded: followed.controller.grounded,
          drifting: followed.controller.drifting,
          vy: followed.body.linvel().y,
          steer: followed === player ? lastDrive.steer : 0,
        }
      : null,
  );
  if (import.meta.env.DEV && devSpeedLevel !== null) speedFx.level = devSpeedLevel; // dev only: ?speed=0.8 for screenshots
  // Cyberpunk 7 camera: carried with the car (no lag from speed), plus an optional smooth pull-back at speed
  const c7Cam = BLUR && isNewBlurTheme(settings.theme);
  chaseCamera.carryWithCar = c7Cam;
  const pullTarget = c7Cam && c7cam.pullBack && !carGone ? c7cam.pullDist * Math.min(1.6, Math.abs(followed.controller.forwardSpeed) / CAR_PARAMS.maxForward) : 0;
  pullNow += (pullTarget - pullNow) * (1 - Math.exp(-frameDt / Math.max(0.01, c7cam.pullSmooth)));
  chaseCamera.extraDistance = c7Cam ? pullNow : 0;
  chaseCamera.extraFov = (speedfx.fovKickOn ? speedFx.level * speedfx.fovKick : 0) + (cardsOnly ? c7fx.fov : 0);
  chaseCamera.roll = speedFx.roll;
  chaseCamera.pushBack = cardsOnly ? c7darts.camKick : 0;
  chaseCamera.shake = (speedOn ? Math.min(1, speedFx.shake + speedFx.level * 0.12) * speedfx.shake : 0) + (cardsOnly ? c7fx.shake : 0);
  postFx.setSpeed(speedFx.level, speedfx);

  const q = followed.mesh.quaternion;
  camTarget.copy(followed.mesh.position);
  camTarget.y = Math.max(camTarget.y, groundAt(camTarget.x, camTarget.z) - 1); // stops at the edge's height
  // Tumble camera: stop swinging with the spinning car, and shake once when the fall starts
  chaseCamera.tumbling = followed.tumbling;
  if (followed.tumbling && tumbleKickFor !== followed) {
    // Shake and slow-mo depend on how fast the car was going: a fast fall gets the full effect, a slow
    // slide off the edge gets a light version (a strong slow-mo on a slow fall looks like a crawl).
    const v = followed.body.linvel();
    const strength = Math.min(1, Math.hypot(v.x, v.z) / SLOWMO_FULL_SPEED);
    const lerp = (slow: number, fast: number) => slow + (fast - slow) * strength;
    chaseCamera.kick(lerp(KICK_SLIDE, KICK_FAST));
    slowTarget = lerp(SLOWMO_SCALE_SLIDE, SLOWMO_SCALE);
    slowLeft = lerp(SLOWMO_TIME_SLIDE, SLOWMO_TIME);
  }
  tumbleKickFor = followed.tumbling ? followed : null;

  // Heading from where the nose points (stays right while the car is pitched, rolled or tumbling)
  const camYaw = Math.atan2(2 * q.w * q.y + 2 * q.z * q.x, 1 - 2 * (q.x * q.x + q.y * q.y));
  // Which camera: the podium (results), the menu's cinematic shot, or the chase camera (match, menu driving).
  // Then the swoop (Play) or a blend (switching between them) takes over from it, and the picture shift for the
  // podium eases in or out.
  shiftTarget.x = shiftTarget.y = 0;
  if (podium?.visible) {
    podiumRectAge += frameDt;
    if (podiumRectAge > 0.5) readPodiumRect();
    podium.aim(camera, frameDt, podiumRect, window.innerWidth, window.innerHeight, shiftTarget);
  } else if (appState === "menu" && menuCam === "cinematic") updateMenuCamera(frameDt);
  else chaseCamera.update(camTarget, camYaw, frameDt);
  if (swoopLeft > 0) applySwoop(frameDt);
  else if (blendLeft > 0) applyBlend(frameDt);
  applyViewShift(frameDt, shiftTarget.x, shiftTarget.y);
  if (BLUR) followShadow(camTarget.x, camTarget.z);

  const flickerParams = isGlassTheme(settings.theme) ? wire5 : wire;
  const flickerOn = (settings.theme === "cyberpunk4" || isGlassTheme(settings.theme)) && flickerParams.edgeFlicker;
  platform.setWarning(
    flickerOn && appState !== "menu" && rounds.state === "running" && rounds.timeLeft < flickerParams.flickerTime,
    rounds.targetColor,
  );
  // Sound: engines, tire squeal, the countdown ticks, and the music muffles during slow-mo and pause.
  // Main menu: no engines, the music plays clear.
  if (appState === "menu") {
    // Driving in the menu (chase camera): engines on. The cinematic shot: no engines. The music plays clear.
    if (menuCam === "chase") carAudio.update(frameDt, racers, followed, lastDrive.throttle, 0.55 + 0.45 * timeScale);
    else carAudio.silence();
    audio.setMuffle(20000);
  } else if (appState === "playing") {
    carAudio.update(frameDt, racers, followed, followed === player ? lastDrive.throttle : 0.5, 0.55 + 0.45 * timeScale);
    audio.setMuffle(700 + timeScale * timeScale * 19300);
    if (!matchOver && !BLUR) {
      const whole = Math.ceil(rounds.timeLeft);
      if (rounds.state !== tickState) {
        tickState = rounds.state;
        tickWhole = whole;
      } else if (whole !== tickWhole) {
        tickWhole = whole;
        if (whole >= 1 && whole <= 3) {
          if (rounds.state === "running") sfx.countdown(whole);
          else if (rounds.state === "roam") sfx.roamTick();
        }
      }
    }
  } else {
    carAudio.silence();
    audio.setMuffle(700);
  }
  platform.update(frameDt * timeScale); // tile animations follow the game's speed
  skyWorld.update(frameDt, now / 1000);
  synthWorld.update(frameDt, now / 1000);
  hud.setTime(rounds.timeLeft, rounds.state === "running");

  if (!RELEASE) debugText.textContent =
    `throttle  ${lastDrive.throttle}\n` +
    `steer     ${lastDrive.steer}\n` +
    `handbrake ${lastDrive.handbrake}\n` +
    `jumps     ${jumpCount}\n` +
    `speed     ${player.controller.forwardSpeed.toFixed(1)} m/s\n` +
    `vert vel  ${player.body.linvel().y.toFixed(2)}\n` +
    `grounded  ${player.controller.grounded}\n` +
    `drifting  ${player.controller.drifting}\n` +
    (BLUR
      ? `position  ${player.x.toFixed(0)}, ${player.z.toFixed(0)}\n`
      : `tile      ${tileGrid.colorAt(player.mesh.position.x, player.mesh.position.z)?.name ?? "none"}\n` +
        `-- rounds --\n` +
        `round     ${rounds.round} (${rounds.state})\n` +
        `pressure  ${rounds.director.level}\n` +
        `targets   ${rounds.targets}\n` +
        `rings     ${tileGrid.ringsLeft}${rounds.shrinkPlanned ? " (falls after)" : ""}\n` +
        `alive     ${lastAlive}/${racers.length}\n` +
        `fell last ${rounds.director.lastFell}\n` +
        `no-shrink ${rounds.director.roundsSinceShrink}\n` +
        `final rds ${rounds.director.finalRounds}\n`) +
    `fps       ${fpsSmooth.toFixed(0)}\n` +
    `worst ms  ${worstShown.toFixed(1)}`;

  // Graphics: Auto measures this frame (dynamic resolution, level steps). A level change recompiles shaders, so it
  // waits for a calm moment: not during a round.
  setSafeToSwitch(appState !== "playing" || matchOver || (!BLUR && rounds.state === "roam"));
  qualityFrame(rawDt);
  if (getRenderRatio(window.devicePixelRatio || 1) !== appliedRatio) {
    if (PERF) perfNote(`res scale ${appliedScale.toFixed(2)}->${autoInfo().scale.toFixed(2)} (ratio ${appliedRatio.toFixed(2)}->${getRenderRatio(window.devicePixelRatio || 1).toFixed(2)})`);
    applyRenderSize();
  }
  if (perf) {
    if (!BLUR && (rounds.state !== perfRoundState || rounds.round !== perfRound)) {
      perfRoundState = rounds.state;
      perfRound = rounds.round;
      perfNote(`round ${rounds.round} ${rounds.state}`);
    }
    // A match runs from its start (matchClock back to 0) until a winner is decided or the player leaves for the menu
    const live = !matchOver && appState !== "menu" && appState !== "loading";
    if (live && (!perfLive || matchClock < perfClock)) {
      if (perfLive) perf.matchEnd(); // restarted mid-match
      perf.matchStart();
    } else if (!live && perfLive) perf.matchEnd();
    perfLive = live;
    perfClock = matchClock;
  }

  if (postFx.enabled) postFx.render(now / 1000);
  else renderer.render(scene, camera);
  perf?.frame(rawDt, appState === "playing" && perfLive, performance.now() - now, perfSteps); // after the render: it reads this frame's draw calls
  if (!firstFrameDrawn) {
    // The world is on screen (shaders compiled): loading is over
    firstFrameDrawn = true;
    performance.mark("boot:frame"); // the first picture is on screen
    hideLoadingLine();
    sdkLoadingStop(); // P3: the platform SDK's loadingStop()
  }
  requestAnimationFrame(animate);
}
let firstFrameDrawn = false;

// Start in the main menu. Blur boots straight into its match (as before), and on the dev server
// ?play=1 skips the menu for quick testing.
const skipMenu = BLUR || (import.meta.env.DEV && new URLSearchParams(location.search).get("play") === "1");
toMenu();
if (skipMenu) {
  play();
  swoopLeft = 0; // no menu shot to swoop from
}
// Dev only: drive the app from the browser console or a test script (e.g. menu <-> match loops for leak checks)
if (import.meta.env.DEV) {
  (window as unknown as Record<string, unknown>).__app = {
    play,
    toMenu,
    pause: pauseGame,
    showResults, // e.g. __app.showResults() to see the results screen with the match so far
    popup: showPopup, // P5a: e.g. __app.popup({ title: "ROOM FULL", text: "..." }) shows the shared popup style
    state: () => appState,
    // Round state + the tile color under each car (index 0 = you): e.g. check bots reach the called color
    bots: () => ({ state: rounds.state, round: rounds.round, target: rounds.targetColor, under: racers.map((r) => (r.fallen ? null : tileGrid.colors[tileGrid.tileAt(r.x, r.z)] ?? -1)), alive: racers.filter((r) => !r.fallen && r.lives > 0).length }),
    info: () => ({ geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures, programs: renderer.info.programs?.length ?? 0 }),
    scene: () => scene, // for test scripts (e.g. which objects are drawn for the first time)
    renderer: () => renderer,
    // Graphics tests (W2G outline measurement): the camera, the cars and one post-chain frame on demand
    camera: () => camera,
    racers: () => racers,
    postFx: () => postFx,
    // Frame-spike tests (W2I): force Auto's resolution scale, the ?perf overlay (its event notes), the round controller
    setAutoScale: (s: number) => devSetRatioScale(s),
    setQuality: (c: QualityChoice) => setQualityChoice(c),
    perf: () => perf,
    rounds: () => rounds,
    // P6 checks: the menu camera and driving, the swoop, the podium (car indexes: 0 = you)
    p6: () => ({
      cam: menuCam, idle: +menuIdle.toFixed(2), menuTicks, swoop: +swoopLeft.toFixed(2), blend: +blendLeft.toFixed(2),
      player: [+player.x.toFixed(2), +player.y.toFixed(2), +player.z.toFixed(2), player.fallen, +player.controller.forwardSpeed.toFixed(2)],
      matchOver, overlayUp, podium: !!podium?.visible, podiumWait: +podiumWait.toFixed(2),
      podiumCars: podiumCars.map((r) => racers.indexOf(r)),
      shift: [+viewShift.x.toFixed(3), +viewShift.y.toFixed(3)], fov: +camera.fov.toFixed(1),
    }),
    stats: () => matchStats, // P5b: placings, falls, jumps, close calls (src/game/matchStats.ts)
  };
}
animate();