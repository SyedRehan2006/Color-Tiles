# #3 UI Redesign

Status: **discussing** (started 2026-12-08). No code yet.

The list item covers the main menu, pause menu, in-game UI, lives, lives left and cars left. To leave no loose ends, this doc covers **every screen the finished game needs**, including the multiplayer screens (built later) and the screens CrazyGames requires.

## Current UI (2026-12-08)

All UI is HTML/CSS laid over the 3D canvas (DOM). Unity comparison: like UI Toolkit, where CSS works like USS.
- `index.html` + `src/menu.ts`: the main menu. Title, mode selector (Color Tiles / Blur), Play button and a key list. It is a separate page from the game.
- `src/ui/hud.ts`: the HUD. A "GET TO <color>" call, round number, timer, hearts, "CARS LEFT x/y", flash messages, notices, a spectate/respawn line, and the game over screen with Play Again.
- `src/ui/menus.ts`: the pause menu (PAUSED + buttons, "II" pause button).
- `src/audio/audioUi.ts`: the mute button, M key and volume sliders in the pause menu.
- Dev-only panels (settings, gameplay, visual, power) stay out of the release build.

## CrazyGames rules that shape the UI

- Text readable at **devicePixelRatio 1** in small iframes: mobile **800×450**, desktop from 821×462.
- **No in-game fullscreen button** (CrazyGames has its own).
- **Escape** must not be used (it exits fullscreen).
- Full Launch: a new player reaches gameplay **immediately, or after at most 1 click**.
- A login button is optional and must never be the main call to action; top-right is suggested.
- **CrazyGames usernames** must be shown in multiplayer.
- Banners (if used) only on screens open 5+ s, such as the game over screen or the lobby, never covering game UI, at most 2 per screen.
- A rewarded-ad button must never appear on an active gameplay screen.
- Mobile: safe areas in the CrazyGames app, `user-select: none`, touch controls, landscape only (CrazyGames shows the rotate prompt itself).
- No links to other games or sites (privacy policy and community links are allowed).

## Screen inventory (draft)

[MP] = multiplayer, built later; space is designed in now.

1. **Loading screen**: the first load (SDK `loadingStart`/`loadingStop`).
2. **Main menu**:
   - Play (quick play)
   - mode selection
   - [MP] private room: create, join, invite
   - settings
   - player name/avatar
   - optional login
3. **Settings**:
   - Graphics (Auto/Low/Medium/High)
   - max frame rate (testing)
   - audio volumes
   - controls (key list, maybe rebinding, AZERTY)
   - touch layout options
4. **How to play / first-time onboarding**: control overlays for new players (CrazyGames guideline).
5. [MP] **Lobby / matchmaking**: players joining, countdown, invite button, bots filling seats.
6. **In-game HUD**:
   - color call + timer, round
   - **lives**, **cars left**
   - notices
   - pause/menu button (mobile)
   - touch controls
   - [MP] emote buttons and name tags above cars
7. **Life lost / fallen / respawn**: the "lives left" moment, a respawn countdown, the spectator view.
8. **Eliminated**: your placing, keep spectating / play again.
9. **Pause menu**: resume, settings, how to play, leave to menu. [MP] Online, the game can't pause; this becomes a menu overlay while the match keeps running.
10. **Game over / results + leaderboard**: designed in #4.
11. **Garage** (added 2026-12-08, #9): cosmetics bought with coins; level + coins in the menu profile.
12. **Popups**: [MP] connection lost / reconnecting, room full, game updated. Also an adblock notice (no pop-up; an in-game note).

## Decisions (2026-12-08)

1. **Who designs:** the user designs the look in **Figma** and sends images. Claude also builds a few style options as real HTML pages to compare.
2. **Style:** two directions to try:
   - (a) follow the game's **neon / synthwave night** theme;
   - (b) a **Rocket League / Fall Guys** feel: minimal, juicy, not boring.

   Inspiration only, no copying.
3. **Lives:**
   - **Lives UI** = hearts always on screen.
   - **Lives left UI** = a big moment when you fall ("2 LIVES LEFT").
4. **Blur mode at release:** shown in the mode selector as an **upcoming mode** with a short description. It can't be played.
5. ~~No car selection / customisation screen for now.~~ **Changed 2026-12-08 (#9):** a **garage** with cosmetics + coins/level is in the Basic Launch build (see `10_monetization.md`). It adds a Garage screen to the inventory. Languages: see below.

## Languages

- English is required. CrazyGames publishes no list of preferred languages or audience countries. After launch, the Developer Dashboard shows players by country.
- Our game has little text, and its core (colors) needs no reading, as long as the color call shows the **color itself** and not only the word.
- **Plan (proposed):**
  - Put all UI text in one string table from the start, so translations are cheap later.
  - Prefer icons and short words.
  - Pick languages from the real country data once the game is live. General web-game advice usually starts with Spanish, Portuguese, French, German and Turkish. That is not CrazyGames-specific.

## Drivable main menu (user idea, 2026-12-08)

The game loads straight into the main menu, and the menu sits over a **live 3D world where the player can already drive their car**: free roam in the synthwave environment. Play, Mode and Settings sit on top. Reasons:
- the player does something the moment the game loads, instead of only pressing buttons;
- later, there is something to do while waiting for a match;
- the user expects it to help retention.

**Notes (Claude):**
- Proven pattern: Rocket League's Free Play while matchmaking, Fortnite's pre-match island, Forza Horizon's menu-in-world.
- It teaches the controls before the first match, which doubles as the onboarding CrazyGames recommends.
- It helps **conversion** (time to the first fun moment) most directly. Day-1 retention still mostly depends on the match itself.
- It needs the menu and the game on **one page** (today they are two). This is the same change #1 already wants for loading speed.

**Design questions to settle:**
1. **The world:** "without mountains" or "with our mountains"? Its size and edges (can you fall off?), and props such as ramps, a few color tiles to try, bots driving around.
2. **Camera:** a slow cinematic shot until the player presses a drive key, then the chase camera?
3. **Mobile:** touch controls (joystick + buttons) and menu buttons compete for an 800×450 screen. Options: menu on one side, a "Drive" toggle, or touch controls that appear when the player touches the empty area.
4. **Keys:** Space/Enter must not press a menu button while driving. All menu actions use mouse/touch, or keys that don't drive.
5. **Play → match transition:** a fade, or the car flies/drops into the arena. [MP] While matchmaking: keep driving with a "Searching… 3/8" chip.
6. **Cost:** the menu world runs under the same Graphics levels (#1); it must load fast because it is the first thing on screen.
7. **Sound:** menu music + engine sound while roaming (#6).

**Answers (2026-12-08):**
1. **World:** with our synthwave mountains.
2. **Mobile:** the drivable menu does not suit phones. **Desktop (laptops/PCs) gets the drivable menu.** Phones get either a basic menu or a different, mobile-friendly interactive menu (options below). The device type comes from the CrazyGames SDK (`systemInfo.device.type`), not touch detection.
3. **Play → match:** a **seamless transition** (no loading cut). To be designed.

**Mobile menu: decided 2026-12-08: option A, kept simple.** Phones get normal menu buttons over the live 3D world: the car idles and bots cruise around in the background. The player can't control anything, but the menu is not a static image. Options B (tap/swipe touches) and C (a "Free drive" button) were not chosen.
- **Tablets: decided 2026-12-12: same as phones** (touch controls, simple menu, landscape), plus two things Wave 3 must do anyway: every screen also fits near-square screens (4:3 iPads), and touch buttons keep a real-size minimum (CSS px, not a share of the screen). A drivable menu with touch driving for tablets may come later if the dashboard shows enough tablet players. Open risk: iPad Safari presents itself like a Mac; check once on a real iPad / the CrazyGames preview tool that the SDK reports "tablet", not "desktop".

**Wave 3 answers (2026-12-12):**
- Graphics setting: **unchanged** (no new labels or options; Auto vs manual stays as it is).
- Phones: **landscape only** (CrazyGames shows its own rotate prompt in portrait; the game must not break there).
- Styles: **build both** (A Neon, B Juicy) in the real game with a dev toggle; the user picks by playing. No Figma first.

**Seamless transition idea (draft):** the arena's tile platform already stands in the menu world. On Play, the menu UI slides out, the camera swoops up, and the car drops onto the platform (like the respawn drop). There is no fade or load.

**Transition: agreed 2026-12-08:** build the swoop-and-drop idea above and judge it in the real game during implementation.

## Remaining screens: accepted 2026-12-08

1. **Loading screen:** a title and a progress bar in the chosen style. Kept short, because the single-page build (#1) loads the menu world first.
2. **Settings:** one panel with tabs (Graphics / Audio / Controls), opened from the main menu and from pause.
   - Graphics: Auto/Low/Medium/High, plus Max frame rate (testing).
   - Audio: Master, Music, Effects.
   - Controls: a key list on desktop, a few touch layout options on mobile.
   - Rebinding is left out at launch, to keep it small. It may come later because of the Shift/Sticky Keys watch item.
3. **Pause:** Resume, Settings, How to play, Leave to menu. **P** opens it on desktop and a small "II" button opens it on mobile. Escape is removed (CrazyGames rule).
4. **Eliminated:** "You placed 5th" + Spectate (default) + Play again. It doesn't block the view, so the player can keep watching.
5. **How to play:** a single card with icons for the controls and the rule ("reach the called color"). The menu world teaches driving on desktop. On mobile, the card is shown once before the first match.
6. **Popups:** one shared popup style for all of them (MP connection lost, room full, and so on), so new ones cost nothing.

## Two styles, tried for real (2026-12-08)

The user likes both mockup styles (A Neon, B Juicy) and wants to try both. Plan: build the real UI **once**, with the look in a separate theme layer (CSS variables + per-style rules, as in the mockup). Then both styles can be switched in the real game with a dev toggle, and the final pick is made by playtesting. The user's Figma designs feed into the same theme layer.

## Mockups

`mockups/ui-styles.html` is a dev-only page, not in the build. Open it at `http://localhost:5173/Color-Tiles/mockups/ui-styles.html` with `npm run dev` running.
- Styles: A Neon, B Juicy.
- Screens: Main menu (layout leaves the middle free for the driving car), In-game HUD, Lives-left moment.
- Sizes: 1920×1080 and 800×450 (real size).
- URL params work too, for example `?style=juicy&screen=hud&size=800x450`.
- The background is a CSS stand-in for the 3D scene.

## Open questions

1. ~~Which screens to mock up first?~~ HUD + main menu + lives-left (done).
2. ~~First-time flow~~: replaced by the drivable main menu above.

## Built in P5a (2026-12-12): theme layer + menu screens

Spec: `docs/release/impl/P5a_ui-theme-menus.md`. P5b (HUD, lives-left, eliminated, results, personal bests) and P6
(drivable menu, transition, podium) build on this.

**What was built**
- **Theme layer** (`src/ui/theme.ts`): CSS variables + base components for both styles (panel, card, buttons
  primary/secondary/big, icon button, tabs, rows, toggle, slider, select, segmented choice, badge, key caps, title
  text, popup), switched by `<html data-ui-style="neon|juicy">`. Sizes are in screen-height units with px minimums
  ("match height", like Unity's Canvas Scaler); touch targets at least 48 px; safe areas respected; screens sit in a
  16:9 area on wide desktop screens (ultrawide: panels stay in the middle), full width on phones/tablets; a tighter
  layout below 1.5:1 (4:3 tablets). `html.ui-touch` marks phones/tablets (from the SDK device type).
- **Fonts shipped with the game** (`public/fonts/`, latin only, no Google Fonts requests): Audiowide (Neon titles),
  Rajdhani Bold (Neon text), Lilita One (Juicy titles), Nunito (Juicy text). All four are under the **SIL Open Font
  License 1.1** (licence files `public/fonts/OFL-*.txt` ship next to them, as the OFL asks). A font file only
  downloads when text on screen uses it, so the style not in use costs nothing. ~14 + 16 kB (Neon), ~11 + 39 kB (Juicy).
- **String table** (`src/ui/strings.ts`): every menu/pause/settings/how-to text, keyed, English only.
- **Loading screen** (`index.html`): title + progress bar in the picked style, there from the first moment (before the
  game file runs), real progress from the `boot:*` stages (the bar steps at each stage), fades out when the first
  picture is drawn (`appState.ts`). No images, solid background, no blurred glows, no running animation: in headless
  measurements a heavier screen slowed the world build (same CPU). Measured: first picture about 0.2 s later than
  before P5a in headless software rendering (see the P5a report); to check on a real phone.
- **Main menu** (`src/ui/mainMenu.ts`): title top left, player (CrazyGames name + avatar, or guest) + login link +
  How to play + Settings top right, PLAY (Enter) and the mode cards bottom left (Blur: "COMING SOON", not playable in
  the release build; still loads on the dev server), key hint bottom centre (desktop only). The middle stays free.
  Hooks for later: `mainMenu.slots.stats` (P5b "Your stats" card) and `mainMenu.slots.multiplayer` (empty = hidden).
- **Settings** (`src/ui/settingsScreen.ts`): one card with tabs. Graphics = the existing Auto/Low/Medium/High and Max
  FPS selects, behaviour unchanged. Audio = Master (new, `audio.setMasterVolume`), Music, Effects. Controls = key list
  on desktop, touch options on phones/tablets (steering, button size, opacity, left-handed, vibration, show hints
  again, reset). Dev tab (not in the release build): UI style toggle, popup demo, "show how-to again".
- **Pause** (`src/ui/menus.ts`): Resume, Restart, Settings, How to play, Leave to menu. P on desktop, the pause button
  (now 48 px, same spot) on touch. No Escape. P while Settings/How to play is open over the pause menu resumes and
  closes them.
- **How to play** (`src/ui/howToPlay.ts`): the rule in four steps + the controls (keys on desktop, the touch buttons'
  own icons on phones/tablets). From the menu and pause always; on phones/tablets also once before the first match
  (`neo-rider-howto-seen` in localStorage).
- **Popup** (`src/ui/popup.ts`): `showPopup({ title, text, buttons })`, one shared style. Demo: Settings -> Dev ->
  Popup demo, or `__app.popup({...})` in the dev console.
- **Portrait on phones**: outside CrazyGames a "Rotate your phone" note covers the game in portrait (CrazyGames shows
  its own prompt); underneath, the menu re-fits and nothing stretches.
- Existing UI re-coloured from the theme variables, layout unchanged: HUD (`hud.ts`) fonts/colours, sound button,
  test fullscreen button. Touch controls already followed the style; their fonts are now really loaded.
- Focus rule (CrazyGames): a button clicked with mouse/finger gives the keyboard back at once (`theme.ts`), selects
  and sliders too, so Space/Enter/arrows never press a menu button while driving.

**How to switch the style (testing only)**: add `?ui=juicy` or `?ui=neon` to the address (any build, including the
GitHub Pages copy), or on the dev server Settings -> DEV -> UI style. The choice is remembered on that device
(`neo-rider-ui-style`). Default: Neon.

**What to test**
1. Both styles on desktop, a phone and a tablet: menu, Settings (all tabs), How to play, pause, the loading screen.
2. Phone/tablet: the How to play card before your first match (Settings -> DEV -> "show how-to again" to see it again).
3. Keyboard: Enter plays, P pauses/resumes, clicking menu buttons then driving never re-presses them.
4. Text readable in the small CrazyGames iframe (800×450), and on a 4:3 iPad.
5. Which style you prefer (the pick decides P5b's HUD look).

## Built in P6 (2026-12-12): drivable menu, swoop-and-drop transition, 3D podium

Spec: `docs/release/impl/P6_drivable-menu-podium.md`.

**Drivable menu (desktop only; device type from the SDK, `src/platform/device.ts`)**
- The menu world is a free drive on the arena's tile platform between the mountains, with the normal controls,
  car, effects and graphics level (`menuTick()` in `main.ts`). No rounds, lives or tiles vanishing; a car that
  falls off drops back in from the sky after 1 s, no penalty. The bots potter about as in a roam (slowly, away
  from the edge); bumping is off in the menu, so they never ram you.
- Camera: the slow cinematic orbit until the first drive key (W/A/S/D, arrows, Space, Shift), then a 1.1 s glide
  into the chase camera; after 20 s without a drive key it glides back to the cinematic shot. Engines are heard
  while you drive in the menu, not in the cinematic shot.
- Keys: Enter = Play as before; the driving keys never press a menu button (P5a's focus rule).
- Phones and tablets: the same live world behind the menu buttons, your car idles (no control, no touch
  controls), the bots cruise, always the cinematic shot.
- Match physics is untouched: the menu cars drive now, so each car's smoothed driving values are saved when the
  menu starts and put back on Play as if it had stood parked (`Racer.saveParked/restoreParked`,
  `CarController.saveParked/restoreParked`). The seeded bots-only check gives the same hash as before
  (`778f011233`); without the restore it would differ.

**Play -> match: swoop and drop (no loading cut)**
- The menu slides out (title and top row up, the Play column left), the cars are placed for the match and drop in
  from the sky (the respawn drop), and the camera swoops from wherever it was up to a high point behind your drop
  spot, looking down at it, then down into the chase camera behind your car (2.1 s, one smooth curve that ends
  exactly on the live chase camera). The match itself starts at once, as before (the first roam begins).
- Works from the drivable menu with the car anywhere (driving, in the air, falling), from the phone menu, from
  Play again on the results screen, and from Restart in the pause menu. Menu (from results or pause) glides back
  into the cinematic shot.

**3D podium on the results screen**
- `src/render/podium.ts`: three neon blocks (one mesh for the blocks, one for the glowing edges and the I / II /
  III marks: two materials) in the middle of the platform, facing the sun and mountains. Built the first time the
  results show, so loading is unchanged.
- The real top-3 cars stand on it in their colours (no physics: the bodies are switched off and the cars placed;
  the next match's drop puts them back). The winner hops every 1.7 s (a full turn on every second hop), flashes
  its headlights twice per hop and gets a confetti burst (a pooled instanced mesh, a smaller burst every third
  hop). 2nd and 3rd idle with engines running: a rev now and then gives a little wheelspin and a nod of the body
  through the normal car effects (`carFx.ts`).
- It appears 1 s after the match is decided (the last fall plays out), the camera glides to it in 1.3 s. The
  camera fits the podium into the free screen area and moves the picture there with a lens shift (camera view
  offset), so it adapts to 800x450, 20:9, 4:3 and ultrawide.
- **Joining with P5b:** P5b's results screen will export `onResultsShown(ranking)` / `onResultsHidden()` and give
  its podium area an element id. Until it is merged, a temporary stand-in in `main.ts` calls `onResultsShown`
  from `showEnd()` (only when the match is over) and `onResultsHidden` from a new match / the menu. The podium
  reads the free area from the element `#results-podium` (to be matched to P5b's id), else the left 42% of the
  16:9 area. The finishing order comes from `ranking` in `main.ts` (winner, then cars in reverse order of
  going out; same tick = the match's tie-break).

**What to test**
1. Desktop: drive right away in the menu, fall off and drop back, leave the keys for 20 s (back to the cinematic
   shot), press Enter while driving / in the air / falling.
2. Does the swoop feel right (length, height)? Tunable: `SWOOP_TIME` and the high point in `startSwoop()`.
3. Phone and tablet: menu world with no control, Play works (How to play first time), the swoop.
4. Results: the podium shows the right top 3 in the left area; Play again swoops; Menu returns to the menu world.

**Measured (headless, software rendering)**
- Physics: the seeded bots-only check gives `778f011233` before and after (and `e527a09698` with the parked
  restore switched off, so the check really covers it).
- Frame time (480x270, Low, interleaved 3x, ms per frame incl. software rendering): menu cinematic 39 / 67 / 63,
  menu driving 48 / 66 / 60, match 50 / 59 / 55. The menu costs the same as a match.
- Loading (release build, first picture): no clear change. No throttle, 12 runs each: median 2.30 s before,
  2.49 s after (spread 1.5-3.3 s on both); `9000 60 4`, 3 runs each: 7.66 s before, 6.83 s after. The only
  start-up cost is code size (+12 kB, +4 kB gzip); the podium is built on first use.
