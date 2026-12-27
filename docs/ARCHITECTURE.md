# Architecture

```
shared/   flight.ts   fixed 60 Hz flight model, used by client prediction and by the server
          room.ts     match rules at 30 Hz: cannon, missiles, flares, damage, score, respawn
          ai.ts       computer pilot, flies through the same inputs as a player
          host.ts     seats, tokens, ready/start, chat, limits; wraps a Room for any transport
          terrain.ts  heightmap decoder and sampler
server/   game-server.ts  WebSocket rooms;  standalone.ts  long-lived process
api/      ws.ts       the same server as a Vercel Function
src/      render/     terrain, atmosphere, clouds, aircraft, cockpit, effects, post-processing
          game/       input, prediction, interpolation, transports (local, server, peer)
          ui/ audio/  HUD, menus, touch controls, sound (recorded weapons, synthesised engine and warnings)
scripts/  bake-terrain.mjs   builds the mountains at install time
```

**One simulation.** Solo play, a direct room and a server room all run `RoomHost`. Clients send stick positions, never positions, damage or scores.

**Netcode.** Inputs at 60 Hz in packets of two, snapshots at 30 Hz. Your own jet is predicted and corrected only when the server disagrees. Opponents are drawn about 80 ms in the past, and the cannon rewinds targets by that delay, up to 0.37 s. Dropped players keep their seat for 25 seconds.

**Differences from the original brief**

| Brief | Built | Why |
|---|---|---|
| WebGPU with WebGL 2 fallback | WebGL 2 | One renderer that works on nearly all current phones and PCs |
| Colyseus | `ws` and a small room layer | Runs unchanged on Vercel, on a VPS and inside the browser |
| GLTF aircraft with 4K textures | Models lofted in code, textures drawn at 2K or 4K | No licensed JF-17 model was available |
| Server-authoritative always | Room owner's browser is the authority on GitHub Pages | Pages cannot run a server. With direct rooms, the owner could cheat |
