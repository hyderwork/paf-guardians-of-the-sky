# Architecture

```
shared/   flight.ts   fixed 60 Hz flight model, used by client prediction and by the server
          traffic.ts  the living air base of free flight: other jets taxi, take off, fly a circuit and land by themselves; runs in the room, so everybody sees the same
          room.ts     match rules at 30 Hz: cannon, missiles, flares, damage, score, respawn
          ai.ts       computer pilot, flies through the same inputs as a player
          host.ts     seats, tokens, ready/start, chat, limits; wraps a Room for any transport
          maps.ts     the four maps;  jets.ts  the eleven aircraft and their numbers;  zones.ts  where the zones of air superiority hang;  career.ts  pilot level, missions, season pass;  shop.ts, shop-list.ts  what is sold for real money (docs/SHOP.md)
          terrain.ts  heightmap decoder and sampler
server/   game-server.ts  WebSocket rooms;  standalone.ts  long-lived process
api/      ws.ts       the same server as a Vercel Function
src/      render/     terrain, atmosphere, clouds, aircraft, cockpit, effects, post-processing
          game/       input, prediction, interpolation, transports (local, server, peer)
          game/       chatter.ts decides what is said on the radio, voice.ts is the voice chat link
          ui/         loading.ts (loading screen, pictures in public/load were rendered with the game), icons.ts
          ui/ audio/  HUD, menus, touch controls, sound (recorded weapons, synthesised engine), radio.ts plays the calls
scripts/  bake-terrain.mjs   builds the maps at install time
          build-voice.py     renders the radio lines with Kokoro-82M (run by hand; results are in public/vox)
          bake-ao.ts         soft shading of the jets (run by hand; results are in public/ao)
```

**One simulation.** Solo play, a direct room and a server room all run `RoomHost`. Clients send stick positions, never positions, damage or scores.

**Netcode.** Inputs at 60 Hz in packets of two, snapshots at 30 Hz. Your own jet is predicted and corrected only when the server disagrees. Opponents are drawn about 80 ms in the past, and the cannon rewinds targets by that delay, up to 0.37 s. Dropped players keep their seat for 25 seconds.

**Team battles.** `Room` gives every pilot a side, keeps the team score, and fills empty seats with computer pilots when the match starts. A friend who joins late replaces one, and a leaver is replaced by one. Any browser can be told apart by `PROTOCOL`: rooms refuse a page from an older build.

**Matches with strangers.** The client reads the open matches from `GET /api/ws`, joins the fullest one, or sends `quick`, and the server opens a room with `Room.pub` set. Such a room has no owner and runs itself (`RoomHost.self`): a team battle starts at once with computer pilots in the free seats, a 1 v 1 starts when the second pilot arrives. Messages are cleaned by `shared/clean.ts`, and voice only goes through the match link, so nobody learns the address of a stranger.

**Flags.** `shared/flags.ts` lists the countries. The place in the list travels in bits 18 to 26 of the look number, so new flags only go at the end. Pictures are made by `scripts/build-flags.mjs`.

**Voice chat.** Sound goes over its own WebRTC connection between each pair of browsers. Until that stands, or where a network blocks it (there is no TURN server), `relay.ts` sends 12 kHz ADPCM through the match link as message `a`, about 6 kB a second while somebody speaks. In both cases, in the team channel the sender swaps the track for silence towards the other side, so an enemy never receives your voice. Nothing is recorded or stored. While somebody can be heard, `Game.mixVoice` silences the recorded radio (its calls become subtitles, three life-saving warnings stay) and lowers everything else; friends have their own path past the limiter.

**Differences from the original brief**

| Brief | Built | Why |
|---|---|---|
| WebGPU with WebGL 2 fallback | WebGL 2 | One renderer that works on nearly all current phones and PCs |
| Colyseus | `ws` and a small room layer | Runs unchanged on Vercel, on a VPS and inside the browser |
| GLTF aircraft with 4K textures | Models lofted in code, textures drawn at 2K or 4K | No licensed JF-17 model was available |
| Server-authoritative always | Room owner's browser is the authority on GitHub Pages | Pages cannot run a server. With direct rooms, the owner could cheat |
