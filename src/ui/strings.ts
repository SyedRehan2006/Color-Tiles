// Every piece of menu text in one table (English only for now). Translations later = one more table like this one,
// picked from platform.locale. Keep the keys; change only the text. Unity comparison: a Localization String Table.
// Short words and icons where possible: the game's core (colors) needs no reading.
export const STRINGS = {
  // Loading screen / title
  title: "NEO-RIDER",
  titleA: "NEO",
  titleB: "RIDER",
  subtitle: "COLOR TILES",
  loading: "LOADING",

  // Main menu
  play: "PLAY",
  modeTiles: "COLOR TILES",
  modeTilesDesc: "Reach the called color. Last car standing wins.",
  modeBlur: "BLUR",
  modeBlurDesc: "Power-up car combat on a giant glass arena.",
  upcoming: "COMING SOON",
  devPlayable: "DEV",
  settings: "Settings",
  howToPlay: "How to play",
  logIn: "LOG IN",
  guest: "Guest",
  menuHintDrive: "drive",
  menuHintJump: "jump",
  menuHintDrift: "drift",
  menuHintPlay: "play",

  // Settings
  settingsTitle: "SETTINGS",
  tabGraphics: "GRAPHICS",
  tabAudio: "AUDIO",
  tabControls: "CONTROLS",
  tabDev: "DEV",
  close: "Close",
  back: "BACK",
  volMaster: "MASTER",
  volMusic: "MUSIC",
  volEffects: "EFFECTS",
  mute: "MUTE (M)",
  steering: "STEERING",
  steerFloating: "Floating stick",
  steerFixed: "Fixed stick",
  steerArrows: "Arrows",
  buttonSize: "BUTTON SIZE",
  sizeSmall: "Small",
  sizeMedium: "Medium",
  sizeLarge: "Large",
  opacity: "BUTTON OPACITY",
  leftHanded: "LEFT-HANDED",
  vibration: "VIBRATION",
  showHints: "SHOW BUTTON HINTS AGAIN",
  resetControls: "RESET CONTROLS",
  uiStyle: "UI STYLE (TEST)",
  styleNeon: "A · Neon",
  styleJuicy: "B · Juicy",
  popupDemo: "POPUP DEMO",
  onboardingAgain: "SHOW HOW-TO AGAIN",

  // Keys (desktop control list + how to play)
  keyAccelerate: "Accelerate",
  keyBrake: "Brake / Reverse",
  keySteer: "Steer",
  keyDrift: "Handbrake / Drift",
  keyJump: "Jump",
  keyPause: "Pause",
  keyMute: "Sound on/off",
  keySpace: "SPACE",
  keyShift: "SHIFT",
  keyEnter: "ENTER",

  // Pause
  paused: "PAUSED",
  resume: "RESUME",
  restart: "RESTART",
  leave: "LEAVE TO MENU",
  pauseTip: "Pause (P)",

  // How to play
  howTitle: "HOW TO PLAY",
  rule1: "A color is called",
  rule2: "Reach a tile of that color before the time runs out",
  rule3: "The other tiles vanish. Fall and you lose a life",
  rule4: "Last car standing wins",
  touchSteer: "Steer",
  touchGas: "Gas",
  touchBrake: "Brake / Reverse",
  touchDrift: "Drift",
  touchJump: "Jump",
  touchPause: "Pause",
  gotIt: "GOT IT",
  letsGo: "LET'S GO!",

  // Popups
  popupDemoTitle: "CONNECTION LOST",
  popupDemoText: "Trying to reconnect... (demo popup: the shared style for later messages)",
  ok: "OK",
  cancel: "CANCEL",

  // Portrait note
  rotate: "Rotate your phone",
  rotateSub: "Neo-Rider plays in landscape",

  // In-game HUD (P5b)
  getTo: "GET TO",
  nextRoundIn: "NEXT ROUND IN",
  getReady: "GET READY",
  round: "ROUND",
  ringFalls: "OUTER RING FALLS AFTER THIS ROUND",
  carsLeft: "CARS LEFT",
  spectating: "SPECTATING",
  respawnIn: "RESPAWN IN",
  respawnNextRound: "RESPAWNING NEXT ROUND",
  livesLeft: "LIVES LEFT",
  lifeLeft: "LIFE LEFT",
  noticeDrain: "HEART DRAIN - EVERYONE LOSES A LIFE",
  noticeSudden: "SUDDEN DEATH - NO MORE RESPAWNS",
  noticeOvertime: "OVERTIME - THE TIMER KEEPS SHRINKING",
  noticeFewer: "FEWER SAFE TILES!",
  soundTip: "Sound on/off (M)",

  // Eliminated card (P5b)
  youPlaced: "YOU PLACED",
  ofCars: "OF", // "5TH OF 8"
  spectate: "SPECTATE",
  playAgain: "PLAY AGAIN",

  // Results screen (P5b)
  victory: "VICTORY!",
  place: "PLACE", // "4TH PLACE"
  gameOver: "GAME OVER",
  lastCarStanding: "LAST CAR STANDING",
  roundsWord: "ROUNDS",
  roundWord: "ROUND",
  outInRound: "OUT IN ROUND",
  wins: "WINS",
  colPlayer: "PLAYER",
  colRounds: "ROUNDS",
  colLives: "LIVES",
  colResult: "RESULT",
  winner: "WINNER",
  outR: "OUT R", // "OUT R7"
  tagBot: "BOT",
  tagYou: "YOU",
  statRounds: "ROUNDS",
  statCloseCalls: "CLOSE CALLS",
  statJumps: "JUMPS",
  statFalls: "FALLS",
  newBest: "NEW BEST",
  menu: "MENU",

  // Main menu "Your stats" card (P5b)
  yourStats: "YOUR STATS",
  statWins: "WINS",
  statPlayed: "PLAYED",
  statBestPlace: "BEST",
  statMostRounds: "ROUNDS",
  statStreak: "STREAK",
} as const;

/** Bot names, one per bot seat (index 0 = the first bot). Names, so not translated. */
export const BOT_NAMES = ["Nova", "Drift", "Bolt", "Comet", "Pixel", "Turbo", "Blaze", "Zappy", "Orbit", "Dash", "Echo", "Flux", "Jinx", "Rocket", "Volt"];

/** "1ST", "2ND", "3RD", "4TH" ... (English only, like the rest of this table) */
export function ordinalUpper(n: number): string {
  const v = n % 100;
  const s = v >= 11 && v <= 13 ? "TH" : (["TH", "ST", "ND", "RD"][n % 10] ?? "TH");
  return `${n}${s}`;
}

export type StringKey = keyof typeof STRINGS;

/** The text for a key (one place to switch language later) */
export function t(key: StringKey): string {
  return STRINGS[key];
}
