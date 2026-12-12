# #4 Game Over Screen and Leaderboard

Status: **results screen built in P5b (2026-12-12), awaiting playtest**; the 3D podium comes from P6. Started 2026-12-08.
What was built (results screen, eliminated card, match stats, close calls, personal bests): `04_ui-redesign.md`, "Built in P5b".

## Game over before P5b (2026-12-08)

- `main.ts` `showEnd()` → `hud.showGameOver(text, restartMatch, title)`: one title ("YOU WIN!" / "GAME OVER" / placing), one line of text (rounds survived), and a **Play Again** button (Enter also works).
- When the player is knocked out mid-match, the placing screen shows while the match carries on.
- It plays a win or lose sound and calms the music.
- There is no results table, no stats, no leaderboard, and no way back to the menu.

## CrazyGames leaderboards (docs read 2026-12-08)

Sources: `docs.crazygames.com/sdk/leaderboards/`, `/sdk/leaderboards-client/`, `/sdk/leaderboards-api/`.

- **Invited games only.** We can't plan on having it. CrazyGames decides, probably after the game shows good numbers.
- **One leaderboard per game.**
- **Weekly seasons**, Monday to Monday at 09:00 UTC, with an automatic reset. There are no daily or all-time boards.
- Rankings: **global, by country, and among friends**. Trophies go to places 1-3 and to the top 1% / 5% / 10%, and they show on the player's CrazyGames profile.
- **Shown by CrazyGames, not by the game:** a leaderboard drawer, a widget on the game page, and profile awards. There is **no API to read entries**, so the game can't draw the CrazyGames board itself. It gets extra visibility (a sidebar page, homepage carousels).
- Portal settings:
  - Metric type: `XP` / `KDA` / `POINTS` / `MINUTES`
  - sorting: higher or lower is better
  - **incremental** (the score keeps growing over the season) or per-session best
  - min/max score
  - cooldown between submissions
  - a **Leaderboard Guide** shown to players, at most 50 characters
- **Two ways to submit:**
  - **Client:** `CrazyGames.SDK.user.submitScore({ encryptedScore, score })`, with AES-GCM encryption. The docs say the client "can be manipulated".
  - **Server (recommended when you have one):** `POST https://leaderboard.crazygames.com/leaderboard/scores` with an `X-API-Key` header, sending `userId` (decoded from the player's user token), the score and a timestamp. Up to 100 scores per batch and 1000 requests a minute.
- Moderation: suspicious scores are flagged and can be auto-deleted.
- Guests: the docs don't say. The server path needs a `userId`, so in practice **only logged-in CrazyGames players** get onto the board.

## What this means for us

1. Our game is about **placing**, not about a raw score. The leaderboard therefore needs a score built from match results (see Decision 2).
2. Online, the server already knows the true result (it decides survival), so the **server submits the scores**. That gives the strongest anti-cheat and needs no encryption key in the client.
3. Because CrazyGames draws the board, our game over screen shows **this match's results** and **what you earned for the season** ("+35 pts this week"), and links to the CrazyGames board with a "View leaderboard" button (if the SDK offers a way to open it; to check).
4. The leaderboard is invite-only, so the game must feel complete **without** it. Personal bests and the match table work on their own.

## Game over screen: proposal

**Two moments:**
- **Knocked out (mid-match):** the existing eliminated card: "5th", Spectate (default), Play again. Agreed in #3.
- **Match over (for everyone):** the full results screen below.

**Results screen:**
1. **Your placing**, big: "1st, WINNER!" or "4th of 8", with a short entrance animation in the chosen UI style. A win triggers SDK `happytime()` plus confetti.
2. **Results table**, all 8 cars:
   - placing, name (CrazyGames username online)
   - rounds survived, lives left
   - a "BOT" tag if bots are labeled (still open in `design-decisions.md`)
   - Your row is highlighted.
3. **Your stats for the match:**
   - rounds survived
   - close calls (landed on the target tile in the last 0.5 s)
   - knock-offs (with bumping on)
   - jumps
   - a **"New best!"** tag when a personal best is beaten
4. **Season line** (only if the leaderboard is live): "+35 pts · this week: 420 pts", plus a View leaderboard button.
5. **Buttons:**
   - **Play again** (primary, keyboard Enter, one click into the next match)
   - **Menu**
   - [MP] **Rematch** with the same players, and **Invite friends**
6. **Ads (SDK only):**
   - A **midgame ad** may run when Play again is pressed. The SDK enforces at most one every 3 minutes, so most presses show none.
   - Optionally **one banner** on the results screen (it is open 5+ seconds, so it is allowed). It must never cover the table or the buttons.
   - No rewarded ad here (see Open question 4).

**Personal bests** are saved with the SDK Data module, so they follow a logged-in player between devices, with localStorage for guests:
- wins
- matches played
- best placing
- most rounds survived
- win streak

They show in the main menu (a small "Your stats" card) and on the results screen when beaten.

## Leaderboard score: options

| Option | Score | Pros | Cons |
| --- | --- | --- | --- |
| **A. Season points (incremental, POINTS)** | Each match adds points by placing (e.g. 1st 100, 2nd 70, 3rd 50 … 8th 5) + a few per round survived | Rewards playing and doing well; every match matters; fits weekly seasons | Grinding beats skill a little (more matches = more points) |
| B. Wins (incremental) | +1 per win | Very simple | Most players never score; 7 of 8 players get nothing per match |
| C. Best single match (non-incremental) | Most rounds survived in one match | Pure skill | Everyone who wins a short match ties; weak fit for a placing game |

**Suggestion: A.** It works like Fall Guys crowns or Rocket League season points: every match moves you up a little, and winning moves you up a lot.

## Decided

- **2026-12-08: "leaderboard" in item #4 means the MATCH results table**: who placed where in this match, with their stats. It does **not** mean a worldwide or weekly player ranking. There is no global leaderboard at launch, neither our own nor the CrazyGames one. The CrazyGames facts above are kept for reference. If CrazyGames ever invites us, that could be added later as a separate item.
- That drops the "Leaderboard score: options" section and Decisions 1-3 below (they were about a global board). What's left to decide is the results screen itself.
- The user checked the Smash Karts CrazyGames board (a weekly drawer with a podium and a pinned "my rank"). Useful as a look reference for the podium idea.

- **2026-12-08: results screen answers:** **podium yes** (top 3), **car color shown** for each car (a color chip in the table, the car itself on the podium), **bots labeled "BOT"**. That settles the open bot-label question from `design-decisions.md`.
- **Mockup:** `mockups/ui-styles.html`, Screen = **Game over (win)** / **Game over (4th)**, in both styles and both sizes. Layout:
  - left: the title ("VICTORY!" / "4TH PLACE") and the podium with the top 3 cars in their colors
  - right: the standings table (#, color chip + name + BOT/YOU tags, rounds, lives left, result "WINNER"/"OUT R7"), four stat cards (rounds, close calls, jumps, falls, with a "NEW BEST" tag), and Menu + Play again (Enter)
  - confetti only on a win

- **2026-12-08: layout approved** as in the mockup, nothing to add or remove. **To improve: the cars on the podium must look much better.** The mockup uses flat SVG stand-ins. Plan (proposed): use the **real 3D cars** on a **3D podium inside the arena scene**, with the camera framing it and the UI table on the right. The winner does a small celebration (hop, headlight flash, a confetti burst); 2nd and 3rd idle with their engines running. Ties into #5 car effects (spinning wheels, dash/boost effects).

## Decisions to make

1. **Which matches count?** Suggestion: **only online matches** (with bots filling seats). An offline bot-only match is easy to farm. That means the leaderboard arrives with multiplayer.
2. **Score type:** A (season points), B or C?
3. **Our own in-game leaderboard as well?** We will have a server for multiplayer, so we *could* keep our own weekly top-100 and show it inside the game, for guests too and even before CrazyGames invites us. That is more work (a database on the server). Suggestion: **not at first**. Use the CrazyGames board when invited, and personal bests until then.
4. **Rewarded ad:** is there anything worth one? Ideas: none at launch, or "double your season points for this match". Rewarded ads are not allowed during active play.
5. **Stats on the results screen:** is the list above right? Add or remove anything?
