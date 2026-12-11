// Tunable values for the cyberpunk 5 extras: car reflections in the glass, and the color grading pass.
// Edited live from the visual panel (src/ui/visualPanel.ts), read by racer.ts, postFx.ts and main.ts.
export interface ReflectionParams {
  enabled: boolean;
  strength: number; // how bright the reflected car is (before the glass dims it)
}

export const REFLECTION_DEFAULTS: ReflectionParams = { enabled: true, strength: 1.2 };
export const reflection: ReflectionParams = { ...REFLECTION_DEFAULTS };

// Color grading: one tint, contrast and vignette over the whole picture so everything shares a palette
export interface GradeParams {
  enabled: boolean;
  shadowColor: number; // dark parts lean toward this
  highlightColor: number; // bright parts lean toward this
  tint: number; // how strongly (0 = none)
  contrast: number;
  saturation: number;
  vignette: number; // darker corners
  vignetteSize: number; // distance from the middle where it starts
  chromatic: number; // color fringing toward the corners
  grain: number; // film grain
}

export const GRADE_DEFAULTS: GradeParams = {
  enabled: true,
  shadowColor: 0x4b3aa0,
  highlightColor: 0xdcb8ff,
  tint: 0.35,
  contrast: 1.08,
  saturation: 1.1,
  vignette: 0.45,
  vignetteSize: 0.35,
  chromatic: 0.006,
  grain: 0.03,
};
export const grade: GradeParams = { ...GRADE_DEFAULTS };

// Tire effects (the neon themes, cyberpunk 2-6): skid marks, smoke, sparks, landing puffs. Read by tireFx.ts.
// Marks are short-lived and not too bright, so the tile colors under them stay readable (release rule).
export interface TireFxParams {
  enabled: boolean;
  marks: boolean;
  neonMarks: boolean; // glowing trails in the car's color (false = dark rubber)
  markLife: number; // seconds until a mark has faded
  markWidth: number; // meters
  markBrightness: number;
  smoke: boolean;
  smokeAmount: number;
  smokeLife: number;
  smokeSize: number;
  smokeBrightness: number;
  smokeColorMix: number; // 0 = the car's color, 1 = purple
  landingPuff: boolean;
  sparks: boolean;
  sparkAmount: number;
}

export const TIREFX_DEFAULTS: TireFxParams = {
  enabled: true,
  marks: true,
  neonMarks: true,
  markLife: 1.8,
  markWidth: 0.16,
  markBrightness: 1.1,
  smoke: true,
  smokeAmount: 0.7,
  smokeLife: 1.1,
  smokeSize: 0.7,
  smokeBrightness: 0.16,
  smokeColorMix: 0.5,
  landingPuff: true,
  sparks: false,
  sparkAmount: 1,
};
export const tirefx: TireFxParams = { ...TIREFX_DEFAULTS };

// Edge sparks and dust (all themes): what a car throws up from its tyres while it scrapes over a tile
// edge, and when it goes over. Read by edgeFx.ts. Colors follow the car and the tire smoke.
export interface EdgeFxParams {
  enabled: boolean;
  dust: boolean;
  dustAmount: number;
  dustLife: number; // seconds
  dustSize: number; // meters
  dustBrightness: number;
  dustColorMix: number; // 0 = the car's color, 1 = purple (same idea as the tire smoke)
  sparks: boolean;
  sparkAmount: number;
  sparkSize: number; // meters
  sparkBrightness: number;
  burst: boolean; // a puff and a few sparks when the car goes over the edge
}

export const EDGEFX_DEFAULTS: EdgeFxParams = {
  enabled: true,
  dust: true,
  dustAmount: 0.7,
  dustLife: 0.7,
  dustSize: 0.45,
  dustBrightness: 0.25,
  dustColorMix: 0.5,
  sparks: true,
  sparkAmount: 0.5,
  sparkSize: 0.13,
  sparkBrightness: 2,
  burst: true,
};
export const edgefx: EdgeFxParams = { ...EDGEFX_DEFAULTS };

// Speed effects (cyberpunk 6 only): radial blur, neon speed lines, camera feel. Read by speedFx.ts, postFx.ts, main.ts.
export interface SpeedFxParams {
  enabled: boolean;
  startSpeed: number; // m/s: below this nothing shows
  fullSpeed: number; // m/s: at this speed the effects are at full strength
  driftBoost: number; // extra strength while the handbrake slide is on
  blur: number; // radial blur amount (0 = off)
  blurClear: number; // size of the sharp area in the middle (screen heights)
  lines: boolean;
  lineAmount: number; // brightness of the speed lines
  lineCount: number;
  lineInner: number; // where the lines start (distance from the middle, in screen heights)
  lineColorA: number;
  lineColorB: number;
  fringe: number; // extra color fringing at the edges while fast
  vignette: number; // extra dark corners while fast
  fovKickOn: boolean; // off = the view never widens with speed (the other speed effects stay)
  fovKick: number; // degrees the view widens at full speed
  roll: number; // degrees the camera leans when steering at speed
  shake: number; // strength of the landing and speed shake
}

export const SPEEDFX_DEFAULTS: SpeedFxParams = {
  enabled: true,
  startSpeed: 8,
  fullSpeed: 20,
  driftBoost: 0.25,
  blur: 0.5,
  blurClear: 0.22,
  lines: true,
  lineAmount: 0.8,
  lineCount: 90,
  lineInner: 0.42,
  lineColorA: 0x00f0ff,
  lineColorB: 0xff2bd6,
  fringe: 0.012,
  vignette: 0.25,
  fovKickOn: true,
  fovKick: 10,
  roll: 2.5,
  shake: 0.5,
};
export const speedfx: SpeedFxParams = { ...SPEEDFX_DEFAULTS };

// Cyberpunk 7: what happens when you take a pickup card (appearance panel, saved per theme)
// (A taken card just vanishes: no burst, no ring around the car. Decided 2026-12-02.)
export interface PickupFxParams {
  edgeFlash: boolean; // a soft flash of the card's color at the screen edges
  flashStrength: number; // 0..1: how bright the flash starts
  flashTime: number; // s to fade out
  flashSize: number; // px: how far the glow reaches in from the edges
  flashSpread: number; // px: the solid band at the very edge before the glow fades
  // Tint: the car is washed in the card's color for a moment (docs/mechanics/08_c7_powerups.md)
  auraTime: number; // s the tint lasts
  auraPulse: number; // 0 = steady .. 1 = strong flicker
  tintOn: boolean;
  tintAmount: number; // 0..1
}
export const PICKUPFX_DEFAULTS: PickupFxParams = {
  edgeFlash: true, flashStrength: 1, flashTime: 0.42, flashSize: 140, flashSpread: 200, // the user's final values (2026-12-05)
  auraTime: 0.5, auraPulse: 0.25,
  tintOn: true, tintAmount: 0.35,
};
export const pickupfx: PickupFxParams = { ...PICKUPFX_DEFAULTS };

// Cyberpunk 7: the boost's effects (power-up panel, saved per theme with the look)
export interface BoostFxParams {
  fovOn: boolean; // the view widens fast, then eases back
  fovAmount: number; // degrees at the peak
  fovIn: number; // s to reach the peak
  fovOut: number; // s to ease back to normal
  shakeOn: boolean; // a slight camera shake
  shakeAmount: number; // how strong at the start (0.5 = slight)
  shakeTime: number; // s until it has died down
  // The pickup edge flash in reverse: the glow starts over the middle of the screen and pulls out to the edges
  waveOn: boolean;
  waveStrength: number; // 0..1: how bright it is
  waveTime: number; // s from the middle out to the edges (and fading there)
  waveSize: number; // px: how far the glow reaches in from the edges at the end
  waveSpread: number; // px: the solid band at the very edge at the end
  // Light trails: a thin sharp streak from each tail light along its path (only while boosting, in the card's color)
  trailOn: boolean;
  trailTime: number; // s of path the trail covers (at 60 m/s, 0.35 s = 21 m)
  trailWidth: number; // m: width of the bright core
  trailGlow: number; // 0..1: faint glow at its sides (0 = just the sharp line)
  trailStrength: number; // brightness
  trailMinSpeed: number; // m/s: full trail above this, fading out below
}
export const BOOSTFX_DEFAULTS: BoostFxParams = {
  // the user's final values (2026-12-05, docs/saved-values/2026-12-05.json)
  fovOn: true, fovAmount: 6, fovIn: 0.25, fovOut: 1,
  shakeOn: true, shakeAmount: 3, shakeTime: 0.35,
  waveOn: true, waveStrength: 0.45, waveTime: 0.3, waveSize: 320, waveSpread: 58,
  trailOn: true, trailTime: 0.55, trailWidth: 0.05, trailGlow: 0.3, trailStrength: 2.5, trailMinSpeed: 15,
};
export const boostfx: BoostFxParams = { ...BOOSTFX_DEFAULTS };

// Cyberpunk 7 darts effects (c7Darts.ts, the Darts card in the power-up panel; saved with the look)
export interface DartFxParams {
  hitSparksOn: boolean; // sparks where a dart hits a car
  hitSparks: number; // how many
  floorSparksOn: boolean; // sparks where a dart ends its flight in the floor
  floorSparks: number;
  sparkSpeed: number; // m/s they fly out at (each one a bit faster or slower)
  sparkLife: number; // s (each one a bit longer or shorter)
  sparkWidth: number; // m
  sparkStreak: number; // s: how long a streak a spark draws behind it (x its speed)
  sparkGravity: number; // m/s²
  sparkBright: number;
  // When you fire a dart
  flashOn: boolean; // muzzle flash: a sharp star of light at the nose
  flashSize: number; // m across
  flashTime: number; // s
  flashBright: number;
  recoilOn: boolean; // the car's body kicks back and its nose lifts (looks only)
  recoilKick: number; // m back
  recoilTilt: number; // degrees nose up
  recoilTime: number; // s
  camKickOn: boolean; // the camera is pushed back once (you only)
  camKick: number; // m
  camKickTime: number; // s
  hudPopOn: boolean; // the darts card on the HUD pops and its count ticks down
}
export const DARTFX_DEFAULTS: DartFxParams = {
  hitSparksOn: true, hitSparks: 26, floorSparksOn: true, floorSparks: 14,
  sparkSpeed: 14, sparkLife: 0.45, sparkWidth: 0.05, sparkStreak: 0.03, sparkGravity: 22, sparkBright: 2.2,
  flashOn: true, flashSize: 1.8, flashTime: 0.09, flashBright: 2.5,
  recoilOn: true, recoilKick: 0.15, recoilTilt: 2.5, recoilTime: 0.2,
  camKickOn: true, camKick: 0.3, camKickTime: 0.18,
  hudPopOn: true,
};
export const dartfx: DartFxParams = { ...DARTFX_DEFAULTS };

// Cyberpunk 7 only: the chase camera (appearance panel, saved per theme)
export interface C7CamParams {
  pullBack: boolean; // off = the car stays the same distance away at any speed
  pullDist: number; // m the camera pulls back at top speed (60 m/s); more during a boost
  pullSmooth: number; // s for the distance to catch up with the speed (higher = softer)
}
export const C7CAM_DEFAULTS: C7CamParams = { pullBack: false, pullDist: 5, pullSmooth: 0.6 };
export const c7cam: C7CamParams = { ...C7CAM_DEFAULTS };

// Car effects (all themes; the headlight glow and light trails only in the neon themes): wheels, body motion,
// lights, light trails, exhaust pops, impact sparks. Read by carFx.ts, edited in the visual panel's "Car effects"
// group. Design: docs/release/06_car-effects.md.
// The body motion is meant to stay realistic and small (no cartoon squash): angles are in degrees.
export interface CarFxParams {
  // Wheels
  wheels: boolean; // spin with speed and steer
  steerMax: number; // degrees the front wheels turn at full steering
  wheelspin: number; // rear wheels turn this many times faster than the car moves while drifting
  airSpinDown: number; // 1/s: how fast wheels slow down in the air (0 = keep spinning)
  wheelBlur: boolean; // blurred disc instead of spokes at speed (retro cars)
  blurStart: number; // m/s of wheel speed where the blur starts to show
  blurFull: number; // m/s where the spokes are gone and the blur is full
  blurOpacity: number; // 0..1
  // Body motion
  body: boolean;
  rollMax: number; // degrees, the most the body leans in a turn
  rollPerG: number; // degrees per 10 m/s² of sideways pull
  pitchMax: number; // degrees, the most the nose lifts or dips
  pitchPerG: number; // degrees per 10 m/s² of speeding up or braking
  landDip: number; // m the body dips on a hard landing (at car scale 1)
  springHz: number; // how fast the body follows (oscillations per second)
  springDamping: number; // 1 = settles without bouncing, lower = a little bounce
  idleShake: number; // mm of engine vibration (0 = off)
  // Lights
  brakeLights: boolean; // tail lights flare when braking or reversing
  brakeFlare: number; // brightness multiplier while braking
  brakeGlow: number; // m: size of the soft red halo at each tail light while braking (0 = none)
  headGlow: boolean; // soft headlight glow on the floor in front of each car
  headGlowStrength: number; // brightness (keep low: the tile colors must stay readable)
  headGlowLength: number; // m at car scale 1
  headGlowWidth: number; // m at the far end, at car scale 1
  headGlowColor: number;
  // Light trails from the tail lights (TRY: kept only if it looks good)
  trails: boolean;
  trailMinSpeed: number; // m/s: no trail below this
  trailTime: number; // s a trail point lasts
  trailWidth: number; // m
  trailBrightness: number;
  trailCarColor: boolean; // off = tail-light red
  // Exhaust flame pops (TRY)
  pops: boolean;
  popSize: number; // m
  popBrightness: number;
  popLaunchSpeed: number; // m/s: flooring it below this speed pops
  popLiftSpeed: number; // m/s: letting off the throttle above this speed pops
  // Impact sparks when two cars hit (each car's sparks in its own color)
  impact: boolean;
  impactCount: number; // sparks for a hard hit (a gentle touch makes a few)
  impactFullSpeed: number; // m/s of closing speed that counts as a full hit
  impactSpeed: number; // m/s the sparks fly out at (hard hit)
  impactSize: number; // m
  impactBrightness: number;
}

export const CARFX_DEFAULTS: CarFxParams = {
  wheels: true, steerMax: 26, wheelspin: 2.2, airSpinDown: 0.6,
  wheelBlur: true, blurStart: 12, blurFull: 22, blurOpacity: 0.75,
  body: true, rollMax: 3.5, rollPerG: 2.2, pitchMax: 2.5, pitchPerG: 1.6, landDip: 0.045,
  springHz: 2.2, springDamping: 0.75, idleShake: 0, // off (was 2 mm): the shake makes the thin outlines shimmer. Tune before shipping (wave2-playtest.md)
  brakeLights: true, brakeFlare: 2.6, brakeGlow: 0.65,
  headGlow: true, headGlowStrength: 0.22, headGlowLength: 5, headGlowWidth: 3.2, headGlowColor: 0xffe6c4,
  // The two "try once" effects are on here (dev and the normal build) so they can be judged; the release
  // build switches them off in releaseConfig.ts until they are kept.
  trails: true, trailMinSpeed: 22, trailTime: 0.22, trailWidth: 0.07, trailBrightness: 1.6, trailCarColor: false,
  pops: true, popSize: 0.32, popBrightness: 1.6, popLaunchSpeed: 6, popLiftSpeed: 25,
  impact: true, impactCount: 40, impactFullSpeed: 25, impactSpeed: 9, impactSize: 0.14, impactBrightness: 2.5,
};
export const carfx: CarFxParams = { ...CARFX_DEFAULTS };
