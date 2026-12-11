# #9 Monetization

Status: **discussing** (started 2026-12-08). No code yet.

Sources: CrazyGames `requirements/ads`, `sdk/video-ads`, `sdk/banners`, `sdk/in-game-purchases`, `sdk/store`, and the guides `resources/ad-monetization-guide`, `midgame-ads-pacing`, `rewarded-ads-deep-dive`, `banner-ads-best-practices`, `monetizing-driving` (read 2026-12-08).

## How money is made on CrazyGames

| Format | Earns | Notes |
| --- | --- | --- |
| **Rewarded video** | **Highest per ad** | The player chooses to watch, for a reward |
| **Midgame video** | Lower per ad, but the most views | Often 40-60% of a casual game's earnings |
| **Banner** | Lowest | Few games use them |
| **In-game purchases** (Xsolla) | Real money | **Invite only.** Signed-in players only. Not in the CrazyGames app unless the Store module is used |

- CrazyGames measures **revenue per 1000 plays**.
- **Basic Launch has ads switched off.** No revenue until Full Launch. What gets a game to Full Launch is **playtime, day-1 retention, conversion and thumbnail CTR**, not ads. Anything that brings players back helps twice: the launch, and later more ad views.
- Driving games on CrazyGames average 8.7 min of play and 5.7% day-1 retention. The top ones average **about 7 ad views per play**.

## The rules (short)

**Midgame:**
- Only at natural breaks (a match ending). Never during play, never on a menu/settings button.
- Not before the player has had a reasonable amount of play (the guide: 3-5 min).
- The SDK allows at most 1 per 3 min and returns `adCooldown` otherwise.
- Pause + mute while it plays; resume on finish **or** error.

**Rewarded:**
- Should be "special opportunities that a user looks forward to". Never required to progress.
- **Never on an active gameplay screen** ("in a racing game, the request button can't appear during the race").
- A video icon on the button. The "no thanks" option is the same size, font and color, and never hidden or delayed.
- Not offered too often: show a timer or hide the button. No chains (one ad = one reward).
- Reward only on `adFinished`. **Never on `adError`.**
- Allowed examples: store, end-of-game multiplier, out-of-lives (but not every time a life is lost).
- A rewarded ad and a midgame ad can't both happen at the same break.

**Banners:**
- Only on screens open 5+ s on average, never during play, never covering UI, at most 2 per screen.
- They don't show in the CrazyGames mobile app or in Basic Launch.

**Adblock:** players with an adblocker can always play, with no disadvantage. Ad buttons are hidden for them (with a small note, no popup).

## The problem: our game has nothing to reward

Rewarded ads earn the most, but they need **something the player wants**. Color Tiles today has no coins, no levels, no unlocks and no cosmetics. In #3 we decided "no car customisation for now".

Also, it's an **online** game: a reward must never make a player stronger in a match (no extra lives, no speed). That would be pay-to-win, unfair to others, and the server decides lives anyway.

So the useful rewards are **cosmetic** and **progression**. That means revisiting the "no customisation" decision.

## Proposal: a light progression + cosmetics layer

1. **Coins + level.** Every match gives coins and XP by placing (1st most), plus small bonuses (rounds survived, close calls, knock-offs). Your level shows on your name tag and the profile in the menu.
2. **Garage** (a small menu screen): spend coins on looks only:
   - **car paint colors** (must never be confused with tile colors: e.g. metallic/two-tone, and the car color stays separate from the tile palette)
   - **body styles** (the existing car shapes in `retroCars.ts`)
   - **skid mark / smoke colors** and **light trails** (from #5)
   - **horns** and **emotes** (with multiplayer)
   - **podium celebrations** (#4)
3. **Rewarded ads, where they fit the rules:**
   - **Results screen: "Double your coins"** (video icon, once per match). The guide's "end-of-game multiplier", the most common and most liked placement.
   - **Garage: "Try this car for one match"** (a free trial of a locked cosmetic).
   - **Daily bonus:** a free reward once a day, doubled with an ad. Brings players back the next day (day-1 retention).
   - No revives or gameplay advantages.
4. **Midgame:** when the player leaves the results screen (Play again or Menu). Not after the very first match (wait for 3-5 min of play), and never in the same break as a rewarded ad. The SDK caps it at 1 per 3 min, so most matches show none.
5. **Banner:** optional, one responsive banner on the results screen (desktop) and later in the lobby. Lowest earner; only if it fits without crowding the screen.
6. **In-game purchases:** not now (invite only). The coins/garage design leaves room for them later (e.g. a coin pack or a premium skin) if CrazyGames invites us.

**How this "tempts" players without annoying them:**
- Every reward is **worth it** (clearly visible: the coins counting up, the new look on your car).
- Players **see what they're saving for** (the next unlock and how many coins are left).
- The ad is **always optional** and the "no thanks" is just as big.
- **Caps** keep it special (once per match, once a day).
- Cosmetics are seen by others online, which is what makes them desirable.

**Cost:** this is a real new feature. It needs a coins/XP system, the garage screen, the cosmetics themselves, saving (SDK data module, plus the server for online matches so coins can't be faked), and UI in both styles. It also needs the multiplayer server to award coins for online matches.

## Decisions (2026-12-08)

- **Progression is in the Basic Launch build:** coins + level, a garage with cosmetics, a daily bonus. This **replaces the #3 decision "no car customisation for now"**. The reason is **retention and playtime** (the Basic Launch metrics), not ads. It starts lean (a few cosmetics) and grows in updates after launch.
- **Ad buttons are hidden until ads are live.** During Basic Launch the SDK reports ads as disabled, so the rewarded buttons don't show at all. That avoids "rewarded buttons without effect", which CrazyGames rejects, and nobody loses a reward later. They appear by themselves at Full Launch.
- Background, from the research: CrazyGames' docs say nothing about rewarded ads counting in Basic Launch; it is judged on playtime, day-1 retention, conversion and CTR. No rule says rewarded ads are required for Full Launch.

## Strategy planning (started 2026-12-09)

Topics, in order:
1. Goals and principles
2. Progression loop (coins, XP, levels, daily bonus)
3. Garage and cosmetics (what, prices; free / earned / premium)
4. Rewarded ad placements and caps
5. Midgame and banner placements
6. In-game purchases (IAP: what to sell, CrazyGames' Xsolla setup, the coin economy)
7. Multiplayer tie-in (server-awarded coins, anti-cheat)

### 1. Goals and principles (proposed, not confirmed)

**Goals, in order:**
1. **Pass Basic Launch:** playtime, day-1 retention, conversion, CTR. Monetization must help or at least not hurt these.
2. **Earn from ads at Full Launch:** rewarded (highest per view) + midgame (most views).
3. **Earn from IAP if CrazyGames invites us,** on top of ads, without splitting players into payers and non-payers.

**Principles:**
1. **No pay-to-win.** Nothing earned or bought helps in a match. Online fairness comes first.
2. **Free players can enjoy everything that matters.** Coins from play unlock most cosmetics.
3. **Ads are a choice,** except the midgame at natural breaks (capped by CrazyGames).
4. **No real-money loot boxes.** Direct purchases only (loot box sales are restricted in BE, NL and others, and the audience is young).
5. **No dark patterns:** no fake timers, no pressure popups, no hidden "no thanks", no ad walls. The audience is PEGI 12 and young.
6. **Adblock players are never punished** (CrazyGames rule).
7. **The first minutes are clean:** no ads and no shop pushing before the player has had fun.

**Targets (to check after launch):** 10+ min average playtime, 10%+ day-1 retention, and at Full Launch about 3-5 ad views per session (top driving games average ~7 per play).

### Multiplayer notes (for #2)

- Online, the match **doesn't pause** for an ad. Ads only play **after** the match, on the results screen or when leaving it.
- **Rematch with the same players:** an ad shouldn't make a player miss the start of the rematch. Either the room waits for everyone, or the midgame plays only when leaving for the menu / new matchmaking. Decided with #2.

## Cosmetics on every graphics level: the LOD rule (decided 2026-12-11)

Problem: Low turns off skid marks, smoke, wheel blur and sparks; Medium also has no light trails, headlight glow or exhaust
pops. A player on Low who buys or earns an effect cosmetic would never see it. **Rule: what you own always shows; the
graphics level only decides how detailed it is.** Built strictly like Unity's LOD Group: every cosmetic has a version for
each level, nothing is "Medium/High only". Same rule in `06_car-effects.md`.

1. **Color cosmetics look the same on every level** (paint, wheels, underglow / outline / skid / trail colors): a color
   costs nothing. Most of the shop should be these.
2. **Effect cosmetics have a Low (lite) version, required before they go in the shop.** Examples: skid marks without
   smoke and shorter; trails with fewer, shorter segments; sparks and boost flames with a few particles.
3. **Distance LOD per car:** the player's own car always shows its owned effects (lite on Low). Other cars show theirs
   near the camera and step down (lite, then off) with distance. Online, other players' cosmetics follow the same rule on
   your screen.
4. **Garage / shop preview always shows the full version** (one car on screen, every device can afford it).
5. **Measured before shipping:** each lite version on the weakest test phone, own car on. Too slow = make it cheaper,
   never hide it.

Built with the cosmetics (#9) and car effects (#5) work, not in Wave 2.

## Who does what

- **Claude:** the ad calls (already in the #7 platform layer), placements, the coins/XP system, garage, rewards, caps, and tests in local SDK mode.
- **User:** decide the progression and cosmetics; design or approve the cosmetic looks; check real ads in the CrazyGames Preview tool.

## Open questions

0. **Design the progression in detail** (coin amounts, level curve, cosmetics list and prices, daily bonus, saving and anti-cheat online): a sub-item of #9.

1. ~~Revisit "no car customisation"~~: yes, decided above.
2. Which **rewarded placements**: double coins on results, free trial in the garage, daily bonus? Others?
3. **Midgame** only when leaving the results screen, and not after the first match: OK?
4. **Banner** on the results screen: try it, or skip banners?
5. **In-game purchases:** leave for later (invite only)?
