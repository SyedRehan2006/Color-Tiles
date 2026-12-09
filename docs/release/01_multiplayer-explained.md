# Online Multiplayer: How It Works (Explainer)

Written 2026-12-07 as the starting point for the multiplayer discussion. It explains the concepts and options. Nothing here is decided yet; decisions go in their own section once made.

**Launch decision (2026-12-07, user):** the game is released on CrazyGames only once it is complete: online multiplayer with bots filling empty seats, the new UI, game over + leaderboard, car effects, sound, SDK. There is no early solo launch.

## 1. The basic picture

Every player's browser is a **client**. Clients can't safely talk to each other directly, so they all connect to one **server**. That is a Node.js program running 24/7 on a rented computer in a data center (for example in Frankfurt).

- Unity comparison: it is like a **headless dedicated server build** in Netcode for GameObjects, never "Host" mode.
- One server program runs many **rooms**. A room is one match of 8 cars. Colyseus creates a room when needed and deletes it when it is empty.
- Each client keeps one open **WebSocket**, a two-way pipe that stays open for the whole match, over `wss://` (encrypted).

## 2. Three ways to organise who is in charge

| Model | How it works | Problems for us |
| --- | --- | --- |
| **Peer-to-peer / host** (one player's browser is the server, WebRTC) | Free, no server bill | The match dies when the host leaves. The host can cheat. A phone would have to run 8 cars. Connections fail behind some routers |
| **Relay** (Photon Realtime style) | The server only forwards messages; one player's browser ("master client") runs the game logic | Same cheating and host-leaving problems, just with fewer connection failures |
| **Authoritative server** (Colyseus) | The server runs the real game: rounds, colors, tiles, lives, who fell, who won. Clients send input and show what the server says | Costs money and we write server code. **This is the model our design already chose** ("the server decides survival, never the browser") |

## 3. What travels over the pipe

- **Client → server:** the player's input (throttle, steer, jump, handbrake), or its car position, depending on the model in section 4.
- **Server → clients:** the **state**: every car's position, the round phase, the called color, which tiles are alive, lives and names.
- Colyseus does this with a **Schema**, a class that describes the shared state. Unity comparison: `NetworkVariable`s on a `NetworkObject`. The server changes the values, and Colyseus automatically sends only what changed, about 20 times per second (the "patch rate").
- One-off events, such as "player X fell" or an emote, are sent as **messages** (Unity comparison: an RPC).

## 4. The hard part: lag

A message takes 30-150 ms to arrive (more on mobile data or far away). Driving has to feel instant, so there are three ways to move cars.

**A. Client drives its own car, server referees** (client-authoritative movement)
- Each browser simulates its own car with Rapier exactly as now and sends its position 20 times a second.
- The other 7 cars are drawn about 100 ms in the past and **interpolated** between received positions, so they move smoothly.
- The server keeps all the rules: it runs the rounds and decides survival from the positions it received. It checks those positions (no teleporting, no going over top speed).
- Pros: your own car feels exactly like single player, with zero input lag. Simplest to build. Server CPU stays low.
- Cons: a hacked client can lie about its position within the speed limits. **Car-to-car bumping is hard**, because each car is owned by a different browser and they disagree about where the other car is.

**B. Server simulates every car, client predicts** (server-authoritative + prediction/reconciliation, like Rocket League)
- The server runs Rapier for all 8 cars. Your browser also simulates your car ahead of time ("prediction"), and when the server's answer arrives it corrects any difference ("reconciliation").
- Pros: fair and cheat-proof, and bumping works properly because one machine owns all the cars.
- Cons: much harder to build. Drifty physics makes corrections visible as small snaps ("rubber-banding"). The server pays the physics cost of every room.

**C. Server simulates, no prediction**
- Your input goes to the server and the result comes back, so every steer is delayed by your ping. This feels bad for a driving game. **Rejected.**

There are hybrids between A and B. For example, your own car follows A, while bumps are resolved by the server.

## 5. Bots in a multiplayer match

If 6 people join an 8-car room, 2 seats are bots. Bots must be run by the **server**: if one player's browser ran them, we would be back to the host problems.

- That means **the server has to simulate at least the bot cars**: their physics, falls and tile checks. So Rapier and our car code must run on the server whichever model in section 4 we pick.
- Good news: our game code is TypeScript, and Colyseus is TypeScript too, so the server can **reuse the same files** (`carController.ts`, `bot.ts`, `round.ts`, `tileGrid.ts`, `director.ts`). Most of them already have no Three.js dependency.
- The physics already runs at a fixed 60 Hz (`FIXED_DT` in `main.ts`), which the server can do too.
- `racer.ts` mixes simulation and graphics (body + mesh), so it would be split.

## 6. Rooms, matchmaking and the CrazyGames flows

- **Quick Play (public):**
  - "Join or create" puts you in a room that is waiting for players.
  - The room waits a short time (for example 10-20 s, or less once it has enough people), then fills the empty seats with bots and starts.
  - CrazyGames' audience is small at first, so many matches will be 1-3 humans + bots.
- **Private room (friends):**
  - Someone creates a room, gets a code or invite link, and friends join.
  - This is where CrazyGames' `updateRoom` / `inviteParams` / instant multiplayer come in.
  - Bots fill up the rest when the host starts.
- **Rematch:** after a match, everyone stays in the same room and the next match starts.
- **Joining mid-match:** spectate until the next match. **Leaving mid-match:** a bot takes over the car, or the car is removed. This is to be decided.
- **Reconnect:** if a phone drops for a few seconds, the player gets the seat back. Colyseus supports this.

## 7. Regions and ping

- One server location serves everyone; players far away get 150-250 ms.
- More regions mean lower ping, but they also split a small audience into emptier rooms.
- The usual start is **one region**, adding more when traffic shows where players are. (CrazyGames' audience is strongest in Europe and the US; to be confirmed with their dashboard.)

## 8. Hosting

| Option | Cost | Work for you |
| --- | --- | --- |
| **Colyseus Cloud** | from about $15/month per region | Lowest: deploy from GitHub; TLS, restarts and monitoring are included |
| **Own VPS** (Hetzner, DigitalOcean...) | about $5-20/month (not checked) | You keep a Linux server updated, set up TLS (Caddy) and keep it running |
| Others (Photon, Nakama, PlayroomKit) | varies | Not a good fit: Photon is relay-based, and the others add their own systems; Colyseus fits our TypeScript stack and is open source (no lock-in) |

**How many rooms fit on one server** depends on the physics model, and will be measured, not guessed.

## 9. Other pieces a complete multiplayer game needs

- **Names:**
  - CrazyGames username for logged-in players.
  - A random guest name for everyone else (no free typing, so no name filter is needed).
- **Version check:** when we update the game, old clients and the new server must not mix.
- **Server updates while people are playing:** let current matches finish first.
- **Local development:** the server runs on your PC (`localhost`), and two browser tabs act as two players.
- **Network testing:** we simulate lag and packet loss before real players see it.
- **Monitoring:** rooms, players online, crashes.

## Open decisions (to discuss one at a time)

1. Movement model: A, B or a hybrid.
2. Car-to-car bumping in online matches (the current Poki build has collisions and knock-offs on).
3. Quick Play rules: wait time, when bots fill in, bot difficulty, whether bots are labelled.
4. Private rooms: codes and/or invite links, and the 3-player minimum from `design-decisions.md`.
5. Leaving, joining and reconnecting mid-match.
6. Region(s) and hosting provider.
