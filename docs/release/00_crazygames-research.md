# CrazyGames: Research for the Color Tiles Release

Researched 2026-12-07 from the CrazyGames developer docs, the Colyseus and Photon sites, and the CrazyGames developer terms. This is reference material, not a set of decisions. The decisions come from going through the task list one item at a time.

## 1. How CrazyGames works

### Two launch stages

| | Basic Launch | Full Launch |
| --- | --- | --- |
| What it is | A soft launch to a small share of players | The real launch, for games that did well in Basic Launch |
| SDK | Optional. Even if it is in the game, ads are turned off | Required: gameplay start/stop and muteAudio, plus the data and user modules where they apply |
| Ads and money | None. No revenue | Ads through the SDK only. Revenue share is paid monthly |
| Multiplayer flows | Optional | Required for the Multiplayer landing page (see section 3) |

- **How long Basic Launch lasts:** at least 7 days **and** at least 500 plays. If 500 plays never come, it ends automatically after 21 days. Updates during Basic Launch are approved automatically, and a restart is allowed once in the first 7 days.
- **How the game is scored.** This version applies because we start after 23 Nov 2026:
  1. **Average playtime.** Strong games reach 10+ minutes.
  2. **Day-1 retention.** Strong games reach 10-15%.
  3. **Conversion:** visits that become at least 1 minute of play. Top games reach 80%+, load in under 10 s and are under 20 MB.
  4. **Thumbnail click-through rate.** Strong means the top 20% of Basic Launch games in the category.
- **Skipping Basic Launch:** multiplayer games that need a big audience can go straight to Full Launch. CrazyGames' QA team decides. A game that works offline (we have bots) will most likely go through Basic Launch.
- **Exclusivity bonus:** +50% revenue if the game is on no other web portal for 2 months after Full Launch. Steam and app stores don't count. Poki is closed to new developers right now, so this is close to free for us.
- **Payouts:** monthly through Tipalti, from €100 upward. The revenue-share percentage is not public.
- **Developer tech support** starts once the game passes 50k plays.

### What must be submitted

- The build: relative paths only. Limits: initial download ≤ 50 MB (≤ 20 MB to appear on the mobile homepage), total ≤ 250 MB, ≤ 1500 files.
- A description and the controls.
- **3 covers:** 1920×1080 landscape, 800×1200 portrait, 800×800 square. Text may only be the game title. No borders, icons or "Play now".
- **2 preview videos**, 15-20 s, ≤ 50 MB, no sound, in 1080p landscape 16:9 and 1080p portrait 2:3. Each starts on the cover image. No black bars, no mouse cursor, no fast-forward.
- **Lobby size** (for multiplayer).
- Whether the **Progress Save** data module is used.
- Orientation (landscape for us). The site asks players to rotate, so the game doesn't need its own rotate screen.

## 2. Hard rules that touch our game

**Technical**
- Must work in Chrome and Edge. Games that run badly in Safari get switched off there. On Chromebooks, games that don't run smoothly on a 4 GB RAM device are switched off.
- **Physics must behave the same at 60, 144 and 165 Hz.** This was already an open DoD item for driving.
- Text must be readable at devicePixelRatio 1 in these iframe sizes: desktop 821×462 up to 1920×1080, **mobile 800×450**, tablet 1080×607.
- **Mobile detection must use the SDK's `systemInfo.device.type`**, not touch detection (`ontouchstart`, `maxTouchPoints`).
- The body needs `user-select: none` with the -webkit-, -moz- and -ms- prefixes, which stops the long-press magnifier on mobile.
- **iOS audio:** after the app is backgrounded or a call comes in, the AudioContext becomes "interrupted". It has to be resumed inside a tap or click handler. A visibility listener alone is not enough.
- Game files sit on a CrazyGames CDN subdomain inside an iframe on crazygames.com. The iOS and Android apps use their own origins.

**Gameplay and UI**
- **No custom fullscreen button**, because CrazyGames provides one.
- **Avoid the Escape key**, because it exits fullscreen. Ctrl/Cmd+W should also be avoided. WASD should adapt to AZERTY (ZQSD).
- English is required. Other languages are optional and are picked from `systemInfo.locale`.
- PEGI 12. No links to other games or portals.
- **Full Launch: new players land in gameplay immediately, or after at most 1 click.**
- Recommended, not required: a short skippable in-game tutorial, and solo play as prominent as multiplayer.

**Ads (Full Launch only)**
- **Midgame video:** only at natural breaks such as after an elimination, between matches or at game over. Never during play, and never on a menu or navigation button. At most 1 every 3 minutes; CrazyGames enforces this and returns `adCooldown`.
- While an ad shows, the game pauses and its audio is muted. It resumes on `adFinished` **and** on `adError`, because an ad that isn't filled is normal.
- **Rewarded video:** optional for the player, marked with a video icon, and never on an active gameplay screen. The "no thanks" button must look as big as the ad button. Players must not be offered an ad every time they lose a life.
- **Banners:** only on screens that stay open 5+ s (game over and lobby fit this), never during play, at most 2 per screen.
- Players with an adblocker must still be able to play.

## 3. Multiplayer on CrazyGames

### CrazyGames hosts files, not servers

The game's static files are hosted by CrazyGames. **We host the Colyseus server ourselves.** Consequences:
- The client connects with **`wss://`** (secure WebSocket) because the page is https. The server needs a TLS certificate.
- Colyseus matchmaking also makes plain HTTP calls, so the server must allow the CrazyGames origins (CORS).
- No CrazyGames rule limits which servers a game may connect to. To be sure, test it in their Preview tool.

**Hosting options**

| Option | Cost | Notes |
| --- | --- | --- |
| Colyseus Cloud | from $15/month per region | Made by the Colyseus team. Easiest: deploys, TLS and monitoring handled. 32 regions. No autoscaling yet |
| Own VPS (Hetzner, DigitalOcean, etc.) | about $5-20/month per region (not checked) | Cheapest, but we run TLS (Caddy/nginx), restarts and updates ourselves |
| Photon | free for 20 CCU (dev only), $95/month for 500 CCU | CrazyGames' partner, but it is a different system from Colyseus |
| Hathora | — | **Avoid.** It left game hosting in 2026 |

### What CrazyGames needs from a multiplayer game ("Online with Friends")

This is required at Full Launch and is what gets a game onto the Multiplayer landing page:

1. **Report the room.** `SDK.game.updateRoom({ roomId, isJoinable, inviteParams })` runs when we join a room and whenever it becomes joinable or full, and `leftRoom()` runs when we leave. This lets friends click "Join" on CrazyGames.
2. **Instant multiplayer.** If `SDK.game.isInstantMultiplayer` is true (the game was started from CrazyGames' multiplayer UI), go straight into a new private room with default settings, joinable right away.
3. **Joining from an invite.** Check `SDK.game.inviteParams` at startup, and use `addJoinRoomListener` for players who already have the game open, so no reload is needed. Joiners should skip any onboarding.
4. **Rematch in the same group.** After a match, players continue together in the same room without going back through the CrazyGames UI.
5. **Show CrazyGames usernames** in-game (`await SDK.user.getUser()`, which is null for guests).
6. **Chat:** turn it off when `settings.disableChat` is set, and filter profanity. With emotes only and no free text, this is nearly free.
7. Optional: copyable invite links (`inviteLink({...})` and `getInviteParam`), and the friends list (`listFriends`).

Recommended, not required: joining a room mid-match as a spectator, or else a "room in progress" message.

**Server-side identity:** the client calls `SDK.user.getUserToken()` to get a 1-hour JWT. The server checks it (RS256, CrazyGames' public keys) in Colyseus `onAuth`. That gives a trusted user ID and username. Guests play without a token.

**What the docs don't cover:** bots, player counts, time to find a match, and regions. Our design already fills empty seats with bots, which fits a small Basic Launch audience well: a lone player still gets a full 8-car match.

## 4. The SDK (HTML5 v3), in short

- Script tag `https://sdk.crazygames.com/crazygames-sdk-v3.js`, then `await window.CrazyGames.SDK.init()` during loading.
- `SDK.environment` is one of `local` (localhost: fake ads and demo users), `crazygames`, or `disabled` (any other site; every call throws). Our build has to work in all three, including GitHub Pages.
- Testing: localhost gives local mode. `?useLocalSdk=true` forces local mode on another host. Query flags `?muteAudio=true`, `?disableChat=true` and `?user_response=logged_out` simulate cases. Real ads, saves and tokens can only be tested in the **Preview tool** (crazygames.com/preview, reached from the Developer Portal).

| Module | What we would use |
| --- | --- |
| game | `loadingStart/Stop`, `gameplayStart/Stop` (start when driving starts, stop on pause, game over and menus), `settings.muteAudio` + listener, `settings.disableChat`, `happytime()` on a win (sparingly), the room/invite APIs above |
| ad | `requestAd("midgame" \| "rewarded", { adStarted, adFinished, adError })`, `hasAdblock()` |
| banner | `requestBanner` / `requestResponsiveBanner` on the game over or lobby screen |
| user | `getUser()` (username, avatar), `systemInfo` (device type, locale), `getUserToken()` for the server, `showAuthPrompt()` for an optional login button |
| data | Same as localStorage (`getItem`/`setItem`) but synced to the account. 1 MB limit. For saved settings and stats |
| leaderboards | Exists in the docs, not read yet. Will be researched for task 4 |

The "initial download" is measured **from load start until the first `gameplayStart`**, so a fast path into driving counts directly.

## 5. What the current code means for this

Checked 2026-12-07 on branch `blur-mode`:

- **Build size:** about 5 MB in total, and the main game file is 4.5 MB (Rapier's physics engine is embedded in it). That is far under the 20 MB mobile limit.
- **Poki-only code:** `src/build.ts` (`POKI`), `src/pokiConfig.ts`, `vite build --mode poki` and `dist-poki/`. These would become a general "platform" layer with a CrazyGames build.
- **Two pages:** the menu (`index.html`) and the game (`game.html`) are separate pages, so pressing Play reloads everything. This affects conversion (load time), the 1-click rule and multiplayer joins that should need no reload.
- **Escape pauses the game** (`src/main.ts:707`). This clashes with the fullscreen rule; P can stay as the pause key.
- **Touch controls "auto"** needs to use `systemInfo.device.type` on CrazyGames.
- **`setPixelRatio(min(dpr, 2))`** is a place to add quality levels for low-end devices.
- **Audio:** it already goes quiet when the tab is hidden (a Poki rule). Still needed: the `muteAudio` override, muting during ads, and resuming on iOS from a tap.
- **docs/design-decisions.md** still says "Poki comes first". This should be updated once the CrazyGames plan is confirmed.

## Sources

- Requirements: https://docs.crazygames.com/requirements/intro/ · technical · gameplay · ads · account-integration · multiplayer · quality · game-covers (same path pattern)
- SDK: https://docs.crazygames.com/sdk/intro/ · /sdk/game/ · /sdk/video-ads/ · /sdk/banners/ · /sdk/user/ · /sdk/data/
- Basic Launch metrics: https://docs.crazygames.com/resources/basic-launch-metrics/
- FAQ (no servers provided): https://docs.crazygames.com/faq/
- Sitelock and origins: https://docs.crazygames.com/resources/html5/sitelock
- Payouts: https://docs.crazygames.com/payouts/ · Developer terms (exclusivity bonus): https://files.crazygames.com/documents/developer_terms_20250818.pdf
- Colyseus Cloud: https://colyseus.io/pricing/ · https://docs.colyseus.io/sdk
- Photon pricing: https://www.photonengine.com/pricing
- Hathora shutdown: https://gamesbeat.com/hathora-acquired-will-exit-game-infrastructure-biz-and-hand-over-customers-to-nitrado/
