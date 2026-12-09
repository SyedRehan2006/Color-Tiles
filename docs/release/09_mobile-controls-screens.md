# #8 Mobile Controls + UI for Every Screen Size

Status: **designed** (2026-12-08). No code yet. Details are finished during implementation.

## Part 1: Mobile controls

### What exists (`src/game/touchInput.ts`)

- On-screen controls that feed the same `DriveInput` as the keyboard, so the car and bots need no changes.
- **Left:** a horizontal slide joystick (fixed position, bottom-left), or two ◀ ▶ arrow buttons.
- **Right:** GAS and BRAKE (96 px), with JUMP and DRIFT (80 px) above. Blur mode adds FIRE / BACK / NEXT.
- Option "auto" pedals: the car always accelerates; only BRAKE is shown.
- Plain look: grey translucent circles with text labels, fixed pixel sizes, safe-area insets respected.
- Shown when the device has a coarse pointer (touch detection). **CrazyGames requires `systemInfo.device.type` instead** (#7).
- Its look doesn't follow either UI style (Neon / Juicy).

### Design principles (what mobile driving games get right)

1. **Thumbs never look down.** Every control must be findable by feel: big, at the screen corners, where the thumbs rest.
2. **Two thumbs, 3-4 actions at most.** Left thumb steers; right thumb handles gas/brake/jump/drift. Anything a player needs mid-turn must be reachable without lifting the steering thumb.
3. **The touch area is bigger than the drawn button.** A button may look 64 px but accept touches 20-30% around it.
4. **Floating joystick:** the stick appears **where the left thumb lands** (anywhere in the left ~40% of the screen), instead of at a fixed spot the thumb must hit. That's the common choice in mobile action games.
5. **Multi-touch:** steering + gas + jump all at once. Each finger is tracked on its own (pointer IDs).
6. **No browser gestures:** no pinch-zoom, scroll, long-press menu, text selection or double-tap zoom.
7. **Feedback:** a pressed state on every button. Optional short vibration on Android (iOS Safari doesn't support it).
8. **Icons, not words:** an arrow for jump, a drift icon, pedals. Readable at a glance, and no translation needed.

### Layout options (to decide)

**Option A: manual pedals (today's set-up, redesigned)**
```
 ┌──────────────────────────────────────────────┐
 │ ❤❤❤        [ GET TO RED  3 ]        5/8  II │
 │                                              │
 │                                       (JUMP) │
 │   ( floating )                 (DRIFT)       │
 │   ( joystick )             (BRAKE)  ( GAS )  │
 └──────────────────────────────────────────────┘
```
4 buttons on the right. Full control, but the right thumb juggles 4 buttons.

**Option B: auto-gas (the car always drives; suggested for the default)**
```
 ┌──────────────────────────────────────────────┐
 │ ❤❤❤        [ GET TO RED  3 ]        5/8  II │
 │                                              │
 │                                      ( JUMP )│
 │   ( floating )                               │
 │   ( joystick )             (BRAKE)  (DRIFT)  │
 └──────────────────────────────────────────────┘
```
3 buttons on the right. Brake also reverses. Simpler, and fits a game about getting to a tile fast. `design-decisions.md` already lists "auto-accelerate as a simpler touch option".

The player can switch between A and B in Settings → Controls.

### Settings → Controls (mobile)

- Pedals: **Auto-gas** / Manual
- Steering: **Floating joystick** / Fixed joystick / Arrow buttons
- Button size: Small / **Medium** / Large
- Button opacity (see-through ↔ solid)
- Left-handed: mirror the layout
- *Not at launch:* a drag-and-drop layout editor (too much for the first release).

### Look

The controls follow the chosen UI style (Neon glow or Juicy chunky), but stay **see-through** so the tiles under them remain visible. Colors on the buttons must never look like a tile color call.

### First match

The "how to play" card (#3) shows on mobile before the first match. During that first match, small labels sit next to each button ("Steer", "Jump", "Drift"), and fade out once each has been used.

## Part 2: UI for every screen size

### Screens we must support

| Kind | Typical CSS size | Aspect |
| --- | --- | --- |
| CrazyGames mobile iframe (rule) | **800×450** | 16:9 |
| Modern phones in fullscreen landscape | about 850-930 × 390-430 | **19.5:9 - 20:9** (wider) |
| Tablet iframe (rule) / iPads | 1080×607 / 1024-1366 × 768-1024 | 16:9 / **4:3** (taller) |
| Small laptops | 1366×768, iframe from 821×462 | 16:9 |
| Desktop | up to 1920×1080, also 2560×1440 | 16:9, 16:10 |
| Ultrawide monitors | 2560×1080, 3440×1440 | 21:9 |

Phones show at devicePixelRatio 2-3 and some desktops at 1. Text must stay readable at **DPR 1 in 800×450** (CrazyGames rule).

### The approach

1. **Everything sizes from the screen height** (like the mockups: `cqh` units with pixel minimums). That is Unity's Canvas Scaler set to "match height".
2. **Anchor to corners and edges:** hearts top-left, cars left + pause top-right, color call top-center, controls at the bottom corners. A wider screen just puts more space in the middle.
3. **Safe areas:** notches and rounded corners (`env(safe-area-inset-*)`), plus the CrazyGames app's own bars.
4. **Width checks for 4:3 tablets:** side-by-side screens (the results screen, the menu) get a stacked or tighter version below about 1.5:1.
5. **Ultrawide:** panels such as the results screen stay inside a 16:9 area in the middle; only the 3D view uses the full width.
6. **Touch targets have a physical minimum** (about 48 CSS px, 9 mm), so the controls are sized in CSS px, not by screen height.
7. **Portrait:** CrazyGames shows its own "rotate" prompt; the game just mustn't break if it starts in portrait.

### The 3D camera per aspect (gameplay fairness)

What the player can **see of the platform** must not depend on their screen. Today the field of view is fixed vertically, so a 4:3 tablet sees less to the sides and a 20:9 phone sees more. Plan: keep a minimum horizontal view, so narrow screens zoom out a little and every player can see the tiles they need.

### Testing

- Chrome DevTools device mode for every size in the table, plus the mockup page's size switcher (add 20:9, 4:3 and 21:9).
- Real devices: Nothing Phone 2a and Motorola Edge 50 Fusion (20:9 Android), iPhone 17 (notch + Safari), laptops. Tablets through friends.
- The `?perf` report (#1) also records the screen size and aspect.

## Answers so far (2026-12-08)

- **Steering:** a **floating joystick** by default, with **arrow buttons** as an option.
- **Drift:** its **own button** (Claude's recommendation, given to the user). A slide the player didn't ask for is often a fall in this game, so drifting must stay deliberate. It matches the keyboard (Space = handbrake).
- **Found while mocking up:** today's "auto" pedals (`touchInput.ts`: throttle = brake ? -1 : 1) mean the car **can never stand still on a tile**, because holding brake reverses. Fix for option B: **the car drives while the thumb is on the joystick, and brakes to a stop when the thumb lifts.** The BRAKE button does hard braking and reverse.
- **Mockups:** `mockups/ui-styles.html`, Screen = **Mobile A** / **Mobile B** (shown over the HUD), with Style, Size (800×450, 915×412 = 20:9), **Steer** (joystick / arrows) and **Hints** (first-match labels on/off). Controls are sized in CSS px for phones.
  - A: GAS (big, bottom-right), BRAKE, DRIFT, JUMP.
  - B: JUMP (big, bottom-right), DRIFT, BRAKE/REVERSE.
- **2026-12-08: layout A chosen: manual GAS + BRAKE/REVERSE pedals.** The user's reason: with full control over the gas it's easier to ram and **knock other players off the platform** (auto-gas would make that hard). Option B is not the default. Whether it stays as a setting is decided with the settings list at implementation.
- The Mobile A mockup is approved as the base. **Small changes and the details (exact sizes, positions, the settings list) are settled during implementation.**
- **Also at implementation:** the **game over** and **lives-left** screens need resizing for phones (they were designed at desktop proportions).

## Who does what

- **Claude:** the new touch controls (floating joystick, layouts, settings, styles), switching on `systemInfo.device.type`, the screen-size rules, the camera fix, and mockups.
- **User:** pick the layout and the feel, test on the phones (thumb comfort, mis-taps), tablet tests through friends.

## Open questions

1. Default layout: **B auto-gas** (suggested), or A manual?
2. Steering default: **floating joystick** (suggested), fixed joystick or arrows?
3. Should a drift on mobile be its own button, or happen by itself when steering hard while braking?
4. The settings list above: anything to add or drop? Is the layout editor OK to leave for later?
5. Mockups: show options A and B on the HUD, in both styles, at 800×450 and 20:9 phone size?
