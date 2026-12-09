# #6 Sound: music, effects, car sounds

Status: **parked until all other items are done** (decided 2026-12-08). No code yet.

## Decision (2026-12-08)

- The user finds the generated sounds bland, especially the car sounds and effects. **All sounds and music will be real audio files**, picked by the user from a library such as **Epidemic Sound** (subscription).
- **Sound is done last**, after every other item. Then, first a **complete sound list**: every sound the game needs, which ones can be reused for several things, and which moments need their own variants. Then the files are integrated one by one.
- **Licence check before subscribing:** Epidemic Sound's plans differ. Its marketing says the **Business plan** clears apps and games, and the Creator plan text mentions games too. Confirm which plan covers a **web game distributed on CrazyGames with ads**, and what happens to the licence for a published game if the subscription ends.
- **Kept meanwhile:** the generated sounds stay as placeholders, so the game isn't silent during playtests. The CrazyGames sound rules (ad mute, SDK mute setting, iOS unlock) are handled in #7 SDK integration, since they are code, not sound content.

## What already exists

A full sound system was built on 2026-11-12. It has **never been listened to or tuned by ear.** Details: `docs/mechanics/05_audio.md`.
- **Everything is synthesized** in code (Web Audio oscillators and noise). There are no audio files: nothing to download and no licenses.
- **Mixer:** `src/audio/audio.ts`, with master / music / effects buses and a compressor. M key + speaker button mute. Volume sliders are in the pause menu.
- **Effects** (`sfx.ts`), about 25 sounds:
  - button click, color call (a different pitch per color), countdown ticks
  - tiles vanish / return, ring falls
  - jump, land, bump, fall, life lost, car out, drop-in
  - match jingle, sudden death alarm, win fanfare / lose line
- **Cars** (`carAudio.ts`): engine hum whose pitch follows speed (yours + 4 nearest cars, panned), and tyre squeal on drift / hard brake.
- **Music** (`music.ts`): a synthwave loop (A minor, 106 → 128 BPM) that builds layers as the match gets tense, and calms under the end screen. Slow-mo and pause muffle it.

## What the other items add (new sounds needed)

| From | New sound |
| --- | --- |
| #3 Menu | **Menu music** (calmer than the match), menu world engine/ambience, button hover |
| #3 Transition | Play → match swoop + drop |
| #4 Results | Podium reveal sting, table rows ticking in, "New best!" chime, winner hop |
| #5 Effects | **Impact sparks** crackle on top of the bump thud (scales with impact), exhaust pops (if kept), skid sound to match the skid marks |
| #2 Multiplayer (later) | Lobby: player joined, match found, countdown |
| Missing today | Bots' jumps and drifts are silent; no wind at high speed |

## CrazyGames sound rules (from `00_crazygames-research.md`)

- **No sound before the first click/tap** (browser rule). On iOS, the AudioContext must be resumed **inside** a tap.
- **Mute during ads:** mute on `adStarted`, restore on `adFinished` / `adError`.
- **Respect the CrazyGames mute setting:** `SDK.game.settings.muteAudio` plus its change listener.
- Silence while the tab is hidden (already done).
- Download size: 50 MB at most for the initial download (20 MB for the mobile homepage). Real audio files would fit easily (a music track is about 1-3 MB as OGG/MP3) and can load after the menu appears.

## The big question: synthesized or real audio files?

| Option | Quality | Cost | Download | Notes |
| --- | --- | --- | --- | --- |
| **A. Keep synthesized**, tune it by ear | Retro, can sound thin or "beepy", especially engines | Free | 0 MB | Already built; fits synthwave |
| **B. Real sound files** for the most important sounds (engine, impacts, skids, music), keep synth for small UI blips | Much richer | Free packs (CC0, e.g. Kenney, freesound CC0) or paid packs (~$10-50) | A few MB | Must have a license that allows commercial web games |
| C. Commissioned music / sound design | Best, unique | $$ | A few MB | Overkill before launch numbers |
| D. AI-generated music/sfx | Varies | Depends on the tool | A few MB | Check the tool's commercial license |

**Suggestion:**
1. **First, listen to what exists** and judge it. It has never been heard.
2. Then likely **B**: real files for engine, impacts, skids and music (the sounds you hear constantly), and synth for the rest.

**Unity comparison:** today it's like generating AudioClips from code; option B is importing .ogg AudioClips into the project.

## Who does what

- **User:** listens and gives feedback (too loud / annoying / thin). Picks the music (or approves the style). If we use packs, picks and downloads them (Claude suggests options, checks licenses).
- **Claude:** wires everything: the mixer, CrazyGames rules (ad mute, SDK mute, iOS unlock), new sounds, loading files after the menu, and a dev panel to tune volumes.

## Open questions

1. Listen to the current sounds (next playtest) and judge: keep the synth sound, or go to real files?
2. Music: one menu track + one match track that builds (as now), or several match tracks that rotate?
3. Music style: stay synthwave/retrowave (fits the neon world), or follow the UI style pick (Juicy = more upbeat/poppy)?
4. Settings sliders: Master / Music / Effects (agreed in #3). Add a separate **Engine** slider? Engines are the sound people most often want quieter.
