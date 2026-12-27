# Testing report, Phase 1, version 0.1.4 (27 December 2026)

## Passed

| Check | How |
|---|---|
| 21 automated tests: missile and flare reload, flares fooling missiles, response time of Standard, flip and roll, take-off on afterburner, easy steering, terrain avoidance, tilt direction, recovery after lag, level flight, take-off, stall, terrain crash, replay match, cannon and missile kills, speed-hack limit, room roles, malformed input, reconnect by token | `npm test`, also on GitHub Actions |
| 1v1 through the WebSocket server: create, open link, join, settings sync, ready, fight, eject, respawn, chat | Two separate headless Chrome processes, one machine |
| 1v1 through WebRTC, same steps | Two separate headless Chrome processes, one machine, local broker |
| Standard controls: mouse, keys, touch stick in four directions, simulated tilt sensor, slider, flip, flick to roll, gun pull, automatic take-off and wheels, full screen on and off | Headless Chrome, desktop and emulated phone |
| Response of Standard at full stick, flight path change after 0.5 s and 1 s: turn 29° and 64°, climb 26° and 56° (0.1.1: turn 1° and 8°, climb 1° and 8°) | Simulation script at 60 steps per second |
| Random stick movements for 60 simulated minutes in Standard: no crashes | Simulation script |
| New look and effects at phone and desktop quality: day, night, storm, cockpit, menu, hard turn, explosion with wreckage. No console errors | Screenshots in headless Chrome |
| Automatic detail steps down on a slow machine without errors | Headless Chrome with software rendering, where the game runs at about 8 frames per second |
| Combat sounds: all 23 files load, and the game's own output was recorded during flares, gun, hits, missile, explosion and reload. Each one rises above the engine in the range phone speakers can play, and nothing clips | Headless Chrome, measured levels and spectra |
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
- Whether the sharper picture holds 60 frames on real phones. One frame at the Low preset costs about a third more than in 0.1.2 on the test machine; automatic detail is there to compensate.
- Phone vibration.
- How it sounds to a person. Levels and spectra were measured, but nobody has listened to it.
