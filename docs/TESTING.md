# Testing report, Phase 1, version 0.1.1 (27 December 2026)

## Passed

| Check | How |
|---|---|
| 16 automated tests: easy steering, terrain avoidance, tilt direction, recovery after lag, level flight, take-off, stall, terrain crash, replay match, cannon and missile kills, speed-hack limit, room roles, malformed input, reconnect by token | `npm test`, also on GitHub Actions |
| 1v1 through the WebSocket server: create, open link, join, settings sync, ready, fight, eject, respawn, chat | Two separate headless Chrome processes, one machine |
| 1v1 through WebRTC, same steps | Two separate headless Chrome processes, one machine, local broker |
| Easy controls: mouse, keys, touch stick, simulated tilt sensor, boost, automatic take-off and wheels, full screen on and off | Headless Chrome, desktop and emulated phone |
| Reconnect after the socket is cut | Same setup, server mode |
| Prediction error at 60 updates per second | Near zero metres after 5 s, local network |
| Menus, solo, free flight, night, storm, results, phone layout | Screenshots in headless Chrome, phone emulated at 844 × 390 |
| Live site loads over HTTPS and opens a room on the public broker | Cloud browser |
| Production build served from a sub-path like GitHub Pages: loads, starts a solo match, no console errors | Headless Chrome |

## Not tested

- **A full direct match on the live site.** The only outside browser available blocks WebRTC completely, so the live check stopped after the room opened.
- Frame rate on any real graphics card. The test machine has none, so there are **no FPS figures**.
- Tilt steering on a real phone. Directions were checked with simulated sensor values only.
- Real phones, iOS, Safari, Firefox, Edge, macOS, Windows.
- Two people on two different internet connections, mobile-data networks, cross-country latency.
- The Vercel function (not deployed yet), and how long direct rooms stay stable.
- Load, memory use over long sessions, gamepads.
- How it sounds. The audio code runs without errors, but nobody has listened to it.
