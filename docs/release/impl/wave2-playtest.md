# Wave 2 playtest notes (2026-12-10)

Test link: https://syedrehan2006.github.io/Color-Tiles/?perf (release build, deployed from `crazygames-final-run`).
Fixes are collected here and done in one batch after all devices are tested.

## Device 1: Asus ROG Zephyrus G14 (Brave)

| GPU | Level | Render | Avg fps | 1% low |
|---|---|---|---|---|
| RTX 4060 | Auto → High | 2880x1568 (2.0) | 120 | 116 |
| Radeon 780M | Auto → High | 2592x1411 (1.8) | 66 | 26 (stutters) |
| Radeon 780M | High | 2880x1568 (2.0) | 54 | 20 |
| Radeon 780M | Medium | 2160x1176 (1.5) | 120 | 105 |
| Radeon 780M | High, smaller window | 1920x906 (1.5) | 120 | 117 |

Brave reports a random lower core count (7 instead of 16) and caps memory at 8 GB; it also hides the GPU name.

## Device 2: iPhone 17

Reports set aside: the user is re-running them (Safari caps at 60 fps; check Low Power Mode off, phone cool,
Low vs Medium in landscape). First runs: Medium 47 fps, High 34, Low 60. Safari landscape viewport was only
874x292 css px (toolbars).

## Device 3: Nothing Phone 2a (Mali-G610 MC4, Chrome, landscape 979x304 css px, dpr 2.34)

| Level | Render | Avg fps | 1% low |
|---|---|---|---|
| Medium | 1468x456 (1.5) | 72 | 45 |
| High | 1958x608 (2.0) | 28 | 10 (unplayable) |
| Low | 979x304 (1.0) | 76 | 36 |

Medium is the sweet spot (barely slower than Low, looks much better). Auto started at Low ("mobile": Mali-G610 not
on the strong list); it would climb to Medium on its own. Browser was in "Desktop site" mode (Linux user agent);
device type was still detected as mobile. All runs had Max FPS "unlimited" (mobile default should be 60).

## Looks and mobile UI (user feedback 2026-12-10, Nothing 2a + PC)

Works: haptics, first-match hints (show once, then gone), Medium overall look.

**Low: lines look fat.** Cause: the mountain edges (`synthWorld.ts`, `fwidth(vBary) * uEdgeW`) and the floor grid
(`uLineW`) are sized in *render pixels*. Low renders at pixel ratio 1.0, so on a dpr 2.34 phone each render pixel
is 2.34 screen pixels: lines are 2.3x as thick as intended (1.56x on Medium). The bloom compensation (whole picture
x2.35, no blur) makes them harsher and flatter too. Car edges (1-pixel `LineSegments`) get fat the same way.

**Medium: flickering white line around cars.** Cause: the car outlines are `THREE.LineSegments` with
`LineBasicMaterial` (`retroCars.ts`), always 1 render pixel wide. With FXAA instead of MSAA they break into dashes
and blink as the car moves. High hides it with 4x MSAA. Also seen on PC Medium.

**Mobile UI (Nothing 2a, Chrome landscape, 979x360 css px):**
- Browser bar takes ~20% of the height (no fullscreen).
- Pause menu doesn't fit: "PAUSED" cut off at the top, Max FPS off the bottom, no scrolling.
- Big centre words ("2 LIVES LEFT", "RED", "YELLOW") cover the colour card; stripes inside the letters
  (`-webkit-text-stroke` in `hud.ts` draws the font's overlapping outlines on Android).
- Game over: "GAME OVER" lies on top of the colour card and the "SUDDEN DEATH" banner; touch controls stay on
  screen over the game over and pause screens.
- Round label reads "ROUND 2 - OUTER RING FALLS AFTER" (sentence unfinished, `hud.ts:186`), too long for phones.
- HUD sizes are fixed desktop pixels: the colour card is ~20% of a 360 px tall screen.
- A 436 ms hitch on Medium at a round start (1% low 10): probably a first-time shader compile.
  (W2F: it was. The wheel blur discs are hidden until the cars first speed up, so their shader and texture were
  first built at the round start. Now built during loading, see `warmUp()` in `main.ts`.)

**Decided 2026-12-10:** no UI fixes now; all UI (incl. making every screen fit every size) is Wave 3 (P5, from the
existing drafts). For testing only: a fullscreen button on the GitHub copy (`src/ui/testFullscreen.ts`, touch
devices, hidden whenever the CrazyGames SDK is active; CrazyGames forbids in-game fullscreen buttons). Remove it
with the GitHub copy before Full Launch.

## Fix list

1. [x] (W2F) Auto: also count stutter (1% low / frames over 25 ms), not only the average. The 780M climbed to High at 66 avg / 26 1% low.
2. [x] (W2F) GPU name hidden (Brave): don't reuse a learned level; report says "hidden by browser"; mark cores/memory unreliable.
3. [x] (W2F) Report shows draw calls 0 / triangles 0: keep the last rendered frame's counts.
4. [x] (W2F) Report shows Auto's resolution scale on a manual level: only show it when Auto is on.
5. [x] (W2F) Shader programs grow 31 → 51 after level switches: check old programs are freed. (They weren't: three.js keeps
   every version of a material's shader; now the old ones are disposed when shadows switch on/off. Stays at 31-32.)
6. Bots: 4 target tiles in round 1 means most bots fall in round 1. **Decided 2026-12-10: keep as is** (4 tiles, no change).
10. [x] (W2F) **Decided 2026-12-10:** car outlines drawn inside the car's shader (option B), thin and crisp like High today,
    on every level; the `LineSegments` outlines are removed.
11. [x] (W2F) **Decided 2026-12-10, Low:** all line widths in screen pixels (reference: how High looks today) on every level;
    Low gets a small quarter-resolution bloom (option A, measure the cost) instead of the x2.35 brightness boost;
    Low pixel ratio up to 1.5 (Auto lowers it); blob shadows and low car effects stay.
12. [x] (W2F) **Decided 2026-12-10:** merge each car's meshes by material (~50 draws per car → ~4), on every level.
8. [x] (W2F) Auto start level: count recent Mali (G610+, Immortalis) and Adreno 7xx as strong phone GPUs → start at Medium.
9. (Checked: the phone default is 60 in `quality.ts`; "unlimited" in the reports means it was picked in the pause menu and saved.)
7. (Car merge: decided, see 12.)

## Stutter on the Nothing 2a (2026-12-10): locked

Felt: small stutters even at 100+ fps. Reports: a steady 60 at Max 60, but in both caps one frame in about 6-10 s took 33-58 ms.
The report now has a hitch log (`perfOverlay.ts`: time, our code ms, physics steps, memory clean-up, game state) and a frame-time breakdown.
Result (Medium, unlimited, 1:15 match): our code 2-7 ms on almost every slow frame, no memory clean-ups, slow frames spread over every
phase (roam, running, result), not tied to one event. So the slow frames come from the phone's GPU/browser compositor, not the game logic.
Only one exception: 0:06 in round 1 (58 ms, 24 ms our code), once. Unlimited on a 120 Hz screen also paces unevenly (95-105 fps).
The user felt a big improvement on the retest, though no game code changed between the two tests (only the report).
**Decided: locked as is.** The phone default stays Max 60. If it comes back, the next step is lowering GPU load on phones.

## Outline glow (W2G) and engine shake (2026-12-11): locked

W2G merged (c0ed1b5): the user confirmed on the Nothing 2a that the outlines and glow look much better.
Engine shake test: with the shake on (`idleShake` 2 mm in `fxParams.ts`) the car moves by fractions of a pixel, so the
outlines still shimmer a little. **Decided: shake off (0) for now; the user tunes it to a value where shake and shimmer
balance during the final settings pass before shipping.** The code stays.
