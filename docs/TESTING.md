# Testing report, version 0.3.3 (28 December 2026)

## Passed

| Check | How |
|---|---|
| 31 automated tests: team sides, swapping, start rule, late joiners and leavers, no harm to your own side, team score and assists, 4 v 4 on every map, all four maps (level runway, safe starts, take-off with every jet), jet differences, map change in a room, voice set-up messages, a clip for every radio line, missile and flare reload, flares fooling missiles, response time of Standard, flip and roll, take-off on afterburner, easy steering, terrain avoidance, tilt direction, recovery after lag, level flight, take-off, stall, terrain crash, replay match, cannon and missile kills, speed-hack limit, room roles, malformed input, reconnect by token | `npm test`, also on GitHub Actions |
| Every map and every jet: chosen in the menu, flown outside and in the cockpit, no console errors | Headless Chrome, emulated phone |
| Computer pilot at four levels against a scripted player, one map with each opponent jet: no crashes, wins rise with level | Simulation script |
| Team room over both kinds of connection: three friends join, change sides, the owner mixes and starts, a fourth friend joins the running match in place of a computer pilot, one closes the tab and is replaced | Four separate headless Chrome processes on one machine |
| Team voice: everybody hears everybody in the room, only the own side in the air, and nothing is sent to the enemy | Same setup, artificial microphone tone |
| 4 v 4 in a direct room at 15 updates a second: other jets move smoothly (median speed error 2%), no console errors | Two browsers and six computer pilots |
| Spectator view in a team battle: starts after the crash, follows a living team mate, tap changes the pilot, moves on when that pilot is lost, new jet after 9 s of match time | Headless Chrome, emulated phone |
| Long screens keep their dark background when scrolled (settings, help, controls, credits, solo) | Same setup |
| Console-style buttons: stick, gun, reload, missile states, menus, pause and lobby on phone, portrait and desktop sizes. Loading screen on slow and failed downloads | Screenshots and touch events in headless Chrome |
| Voice chat over both kinds of room, one against one: turn on, hear each other, mute, microphone off, leave, join again | Two headless Chrome processes on one machine with an artificial microphone tone; sound level measured on the receiving side |
| Radio lines are understandable, alone and over a full afterburner take-off | Speech recogniser (Whisper base.en) on the clips and on the game's recorded output |
| Ground alert at 5.2 s and 2.7 s, flying into the ground, scrape and loss of control, head-on collision | Headless Chrome and unit tests |
| Losing an aircraft: burning fall, cut to the ground, impact, fire; ejection with parachute; flying into terrain; crash on the coast map; tap to go to the team view; 14 losses in 4 s | Headless Chrome, software rendering, pictures checked by eye. Not timed on a phone |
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
- A team room with real people, or with more than four browsers. Computer pilots filled the rest.
- Two people on two different internet connections, mobile-data networks, cross-country latency.
- The Vercel function (not deployed yet), and how long direct rooms stay stable.
- Load, memory use over long sessions, gamepads.
- Whether the sharper picture holds 60 frames on real phones. One frame at the Low preset costs about a third more than in 0.1.2 on the test machine; automatic detail is there to compensate.
- Voice chat with real microphones, headphones or echo, and between two different networks.
- Phone vibration.
- How it sounds to a person. Levels, spectra and speech recognition were checked, but nobody has listened to it.
