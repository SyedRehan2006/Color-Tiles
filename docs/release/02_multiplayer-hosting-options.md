# Multiplayer Hosting Options + Colyseus vs Photon

Researched 2026-12-07. Prices change often; check each one again before paying for anything. **(unverified)** marks figures that came from third-party sites.

## What our server has to do

- Run **our own TypeScript code**: the round timer, colors, tiles, lives, falls and winner (the server decides, never the browser).
- Run **bots on the server**, so it also needs **Rapier physics at 60 Hz** for at least the bot cars.
- Accept **secure WebSockets (`wss://`)** from a browser inside the CrazyGames iframe.

Any service that cannot run our own code with Rapier inside it is out.

## The four kinds of service

| Kind | What it gives you | Unity comparison |
| --- | --- | --- |
| **Framework host** (Colyseus Cloud) | Runs our server code with matchmaking, rooms and state sync built in | Like a dedicated-server host with NGO already set up |
| **Game-server orchestrator** (Edgegap, GameLift, Gameye, PlayFab, GameFabric) | Starts a server container per match, anywhere in the world, on demand | Like Unity Multiplay |
| **Relay service** (Photon Realtime, Unity Relay) | Only forwards messages between players; one player's browser runs the logic | Like Photon PUN / Unity Relay |
| **Plain server** (VPS: Hetzner, DigitalOcean, Linode, Vultr, OVH; or app hosts: Fly.io, Railway, Render) | A rented computer or container; we install and run everything | Like renting a machine and running your headless build on it |

## Every option checked

| Platform | Can it run our TS + Rapier server? | Price (how billed) | Upkeep | Verdict |
| --- | --- | --- | --- | --- |
| **Colyseus Cloud** | Yes | From $15/mo per region, per server size. No player cap, unlimited bandwidth, no free tier | Very low | **Top pick** |
| **VPS + Colyseus (self-hosted)** | Yes | DigitalOcean 2 vCPU/4 GB $24/mo, Linode $24, Hetzner €17-20 (EU), Vultr ~$20 (unverified), OVH from ~$4.50 (unverified). 3-20 TB of traffic included | Medium (Linux, TLS, restarts) | **Cheapest** |
| **Edgegap** | Yes (any Docker image; has a Colyseus sample) | Pay per use ~$0.07 per vCPU-hour, $0.10/GB of traffic. Free trial | Low-medium | Good later, for many regions |
| Fly.io | Yes | ~$13-66/mo by size, $0.02/GB of traffic | Low-medium | Good for staging and cheap multi-region |
| Railway | Yes | $5/mo + usage, $0.05/GB of traffic | Low | Fine for a prototype |
| Render | Yes | $25-85/mo + $0.15/GB of traffic | Low | Traffic is too expensive |
| Rivet | Mostly (TS "actors"; Rapier untested) | $18+/mo | Low-medium | Company is pivoting to AI agents; risky |
| Cloudflare Durable Objects / PartyServer | Partly: 128 MB memory cap and CPU limits; a 60 Hz loop never sleeps | ~$5+/mo | Low | Poor fit, strong lock-in |
| AWS GameLift | Yes, with heavy setup; its Realtime servers can't talk to browsers | Per instance-hour | High | Overkill |
| PlayFab / Gameye / Nitrado GameFabric | Yes (Docker) | Per core-hour or by quote | High | Overkill |
| Nakama / Heroic Cloud | **No**: its JS runtime can't load Rapier (no WebAssembly) | Self-host free; cloud is expensive | Medium-high | Good for accounts/leaderboards, not for the game server |
| **Photon** (Realtime / Fusion / Quantum) | **No**, see below | Free 20 CCU (dev only), $95 for 100 CCU/year, $95/mo for 500 CCU | Low | Doesn't fit |
| PlayroomKit | **No**: logic and bots run in the host player's browser | ~$10/mo (unverified) | Very low | Not authoritative |
| SpacetimeDB | Unproven for a 60 Hz physics loop | $25+/mo | Low | Experimental |
| Ably / Pusher | **No**: message delivery only, nowhere to run code | Per message | — | Unsuitable |
| Unity Multiplayer Services / Multiplay | **No**: Unity engine only; Multiplay was handed off by Unity in March 2026 | — | — | Not applicable |
| **Hathora** | — | — | — | **Shut down 5 May 2026.** Avoid |

**What 2026 taught us:** two big game-server hosts (Hathora, Unity Multiplay) were shut down or handed off this year. Keep the server **portable**: plain Node + TypeScript, runnable in Docker, with no hosting company's SDK inside the game logic. Then moving to another host is a redeploy, not a rewrite. Colyseus allows this because it is open source (MIT).

**Traffic estimate (rough):** at 20-30 state updates per second, one player uses about 10-12 KB/s. At 100 players online around the clock that is about 3 TB per month. For a small game like ours, traffic pricing matters more than CPU. Colyseus Cloud and plain VPS plans include it; Edgegap/Railway/Render charge per GB.

## Colyseus vs Photon

**In one sentence:** Colyseus runs **our code on a server**, while Photon's web product is a **message relay** that runs no code of ours, so a player's browser would have to be the "boss".

| | Colyseus (+ Colyseus Cloud) | Photon |
| --- | --- | --- |
| What it is | An open-source Node.js framework: we write a `Room` class in TypeScript and it runs on the server | A closed commercial cloud. For web/JS only **Photon Realtime** applies: rooms, matchmaking and message relay |
| Where game logic runs | **On the server**, in our TS code | On one player's browser (the "Master Client"). Server code needs C# plugins on the **Enterprise** plan (contact sales) or self-hosted Photon Server (paid membership) |
| Bots + Rapier on the server | Yes, plain TS in the room; reuses `carController.ts`, `bot.ts`, `round.ts` | No. Bots would run in a player's browser, or we'd host our own Node process anyway, or rewrite everything in C# (Rapier has no official C# version) |
| Fusion / Quantum (Photon's best products) | — | **Unity only.** Can't be used from Three.js |
| Web SDK | First-class TS client, ~58 KB | JS SDK exists but is older (Realtime 4 line) and second-tier |
| State sync | Automatic: change the server state and Colyseus sends only the changes (like `NetworkVariable`) | Manual: raise events and set room properties ourselves |
| Prediction / lag compensation | Built in since 0.18 (Aug 2026), including a karts demo | Do it ourselves (in JS) |
| Matchmaking, private rooms, reconnect | Yes (`joinOrCreate`, `joinById`, private rooms, `allowReconnection`) | Yes, very mature |
| Regions | 32 Colyseus Cloud locations (each billed), or anywhere you self-host | 16 regions with automatic "best region" ping |
| Pricing | Free to self-host. Cloud from $15/mo per region, **no player cap**, unlimited bandwidth | Billed by **players online at once (CCU)**: 20 free (dev only), 100 for $95/year (hard cap: extra players can't connect), 500 for $95/mo, 1000 for $185/mo. Extra traffic $0.05-0.10/GB |
| Lock-in | Low: open source, self-host any time | High: closed, Photon-specific API |
| Company | Small founder-led team, pre-1.0 (some API changes between versions) | Exit Games, Hamburg, around since ~2003, very mature |
| For a Unity developer | New, but simple: Rooms + a state class + `onAdd`/`onChange` callbacks. Same language on client and server | Familiar name, but PUN/Fusion knowledge doesn't carry over to the JS SDK |
| Web games using it | Bloxd.io, Kirka.io, Cryzen.io (big CrazyGames titles), Pixels, Raft Wars Multiplayer | Mostly Unity WebGL games. Photon is CrazyGames' listed partner and co-ran their 2025 multiplayer jam, both for Unity WebGL |

**Verdict:** Photon is excellent **for Unity games**, and that's why CrazyGames partners with it. For a Three.js game that needs **bots and rules running on a server**, Photon would mean a player's browser runs the match (cheatable, and the match breaks when that player leaves), or paying for Photon **and** our own server, or rewriting the game in C#. Colyseus fits exactly what we already have.

**Colyseus risks:** no free hosted tier; Cloud plan sizes and prices are only in their price calculator; a smaller company; pre-1.0 changes; we must load-test how many rooms fit on one server.

## Sources

- Colyseus: https://colyseus.io/pricing · https://docs.colyseus.io/cloud/pricing-billing · https://docs.colyseus.io/cloud/compute-plans · https://colyseus.io/blog/colyseus-018-is-here/ · https://github.com/colyseus/colyseus
- Photon: https://www.photonengine.com/pricing · https://www.photonengine.com/sdks · https://doc.photonengine.com/realtime/v5/gameplay/hostmigration · https://doc.photonengine.com/server/v4/plugins/plugins-faq · https://www.photonengine.com/gaming/pricing
- CrazyGames partners: https://docs.crazygames.com/resources/partners/ · https://blog.photonengine.com/recap-to-the-crazy-web-multiplayer-jam-2025/
- Edgegap: https://edgegap.com/pricing · Fly.io: https://docs.fly.io/about/pricing · Railway: https://railway.com/pricing · Render: https://render.com/pricing
- VPS: https://www.digitalocean.com/pricing/droplets · https://www.akamai.com/cloud/pricing/cpu · https://www.hetzner.com/cloud/ · https://www.ovhcloud.com/en/vps/
- Cloudflare: https://developers.cloudflare.com/durable-objects/platform/pricing/
- Nakama: https://heroiclabs.com/docs/nakama/server-framework/typescript-runtime/
- Hathora shutdown: https://gamesbeat.com/hathora-acquired-will-exit-game-infrastructure-biz-and-hand-over-customers-to-nitrado/
- Unity Multiplay: https://status.unity.com/info_notices/362941
