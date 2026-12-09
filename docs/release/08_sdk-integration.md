# #7 CrazyGames SDK Integration

Status: **designed, closed 2026-12-08. Built in P3 (2026-12-09):** `src/platform/` (`platform.ts` wrapper + `crazygames.ts` / `none.ts`), `npm run build:crazygames`, all non-ad touchpoints wired, ads ready but not placed, compliance fixes done. Ads are designed in #9 Monetization. SDK facts: `00_crazygames-research.md` section 4.

## How it is built: one "platform" layer

All CrazyGames calls go through **one small module**, `src/platform/`. The game only calls things like `platform.gameplayStart()`, `platform.showMidgameAd()` and `platform.getUser()`. The module has two versions:
- **CrazyGames:** talks to the real SDK.
- **None:** used on `npm run dev` without the SDK, and on GitHub Pages, where the SDK's environment is `disabled` and every call would throw. Ads are skipped, the user is a guest, saves go to localStorage.

Unity comparison: an `IPlatformService` interface with a CrazyGames implementation and a dummy one, chosen at startup. The game code never touches the SDK directly, so another portal later means one new file.

- The old `POKI` flag (`src/build.ts`, `pokiConfig.ts`, `build:poki`) becomes this platform layer, with a **`npm run build:crazygames`** build. The release settings (`pokiConfig.ts`: collisions on, 8 bots, theme cyberpunk6, ...) become the release config for that build.
- The SDK script loads from `https://sdk.crazygames.com/crazygames-sdk-v3.js`, then `await SDK.init()`. If it fails to load (adblock, offline), the game falls back to "None" and still works.

## Every SDK touchpoint, mapped to the game

| Moment in the game | SDK call | Notes |
| --- | --- | --- |
| Page starts loading | `init()`, `game.loadingStart()` | |
| Menu world is ready | `game.loadingStop()` | |
| A match starts (cars drop in) | `game.gameplayStart()` | **The menu free-drive does not count as gameplay** (plan; it is a menu) |
| Pause, results screen, back to menu, an ad starts | `game.gameplayStop()` | Resume calls `gameplayStart()` again |
| You win a match | `game.happytime()` | Wins only, so it stays special |
| After a match: pressing **Play again** or **Menu** | `ad.requestAd("midgame")` | A natural break. CrazyGames allows at most 1 per 3 min and replies `adCooldown` otherwise, so most presses show no ad |
| Ad starts / ends / fails | `adStarted` / `adFinished` / `adError` | Pause + mute on start; resume on finish **and** on error |
| Adblock | `ad.hasAdblock()` | Nothing changes: the game stays fully playable |
| CrazyGames mute toggle | `game.settings.muteAudio` + settings listener | Overrides our own mute while set |
| iOS audio | (no SDK call) | Resume the AudioContext inside the first tap after an interruption |
| Menu profile (top-right) | `user.getUser()` | Username + avatar; guests get a guest name |
| Login button | `user.showAuthPrompt()` + auth listener | Small, top-right, never the main button (as in the mockup) |
| Phone / tablet / desktop | `user.systemInfo.device.type` | Picks the menu (#3), touch controls and the Auto graphics level (#1). Never touch detection |
| Language (later) | `user.systemInfo.locale` | English only at launch |
| Personal bests + stats (#4) | `data.getItem/setItem` | Follows a logged-in player between devices; localStorage for guests |
| Graphics level, frame rate (#1) | localStorage, **not** `data` | Decided: per device |
| Multiplayer (#2, later) | `updateRoom`, `leftRoom`, `isInstantMultiplayer`, `inviteParams`, `addJoinRoomListener`, `inviteLink`, `getUserToken`, `settings.disableChat` | Reserved in the platform layer, built with multiplayer |

## Compliance fixes that come with it (not SDK calls, but CrazyGames rules)

- **Escape must not pause** (it exits fullscreen). Pause = **P** + the on-screen button (`main.ts:707`).
- `user-select: none` (with prefixes) on the page.
- **No fullscreen button** of our own.
- **AZERTY:** read physical keys (`event.code`), so ZQSD works by itself. Check the key list shows the right letters.
- **Same physics at 144/165 Hz** (fixed 60 Hz step; verify, item #1).
- **One click to gameplay:** the menu's Play button starts a match straight away (single page, #1/#3).
- Relative paths in the build (Vite `base: './'`).

## Ads

**Where and which ads to show is decided in #9 Monetization** (added to the list 2026-12-08). For #7 the platform layer simply offers all three ad types (midgame, rewarded, banner) with pause/mute/resume handled in one place, so #9 can place them anywhere without SDK work. The midgame-after-a-match row above is a placeholder until #9.

## Testing

1. `npm run dev` on localhost: the SDK runs in **local mode** (fake ads, demo users). Flags `?muteAudio=true`, `?user_response=logged_out` simulate cases.
2. The **CrazyGames Preview tool** (from the Developer Portal): the only place where real ads, the data module and tokens work. Every release build is checked there before submitting.
3. GitHub Pages: environment `disabled`, so the "None" platform runs. That's the friends' test copy (#1 perf reports).

## Who does what

- **Claude:** the platform layer, all calls above, the CrazyGames build, the compliance fixes, a test checklist.
- **User:**
  - create the **CrazyGames Developer Portal** account and the game entry
  - upload builds and test them in the Preview tool
  - the submission assets (covers + videos, see below)

## Not SDK, but needed to submit

CrazyGames asks for **3 covers** (1920×1080, 800×1200, 800×800, title text only) and **2 silent preview videos** (15-20 s, 1080p landscape 16:9 and portrait 2:3, starting on the cover), plus the description and the controls. Suggested as a new list item, **#10 Submission assets** (not yet confirmed by the user).

## Release checklist notes

- **GitHub Pages copy:** before Full Launch, take it offline or password it, so it can't count against the 2-month exclusivity (+50% revenue). Until then it stays as the friends' test copy (#1).
