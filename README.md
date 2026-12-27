# PAF: Guardians of the Sky

An unofficial, fictional fighter-jet dogfight game that runs in the browser. Fly one of four jets over mountains, ice, desert or a coastal city, alone or against a friend who joins from a link.

**Play:** https://hyderwork.github.io/paf-guardians-of-the-sky/

![Dogfight](docs/dogfight.jpg)

![Four maps, four jets](docs/maps-and-jets.jpg)

It is not made by, endorsed by, or connected to the Pakistan Air Force. Performance, weapons, bases and events are invented.

## What is in this build

- Solo dogfight against a computer pilot (four levels), free flight with take-off and landing, and online 1v1.
- Private rooms with a six-character code, an invitation link and WhatsApp sharing.
- Four aircraft shaped after the JF-17, F-16, J-10C and Mirage 5, each with its own handling, weapons and radar. Four liveries, a working cockpit and five cameras.
- Four maps of 49 × 49 km that tile without edges: Karakoram Valley, Ice Wall, Red Dunes and Makran Coast with a port city. Volumetric clouds, five times of day and four kinds of weather.
- Radio calls from a tower, a ground controller, other traffic and the cockpit warning voice, with subtitles.
- Voice chat between the two pilots in a room.
- Instant arcade controls for mouse, keys, touch, tilt and gamepad, a roll-and-pull scheme, and a full simulator scheme. Full screen. Five graphics presets.

![On a phone](docs/phone.jpg)

## Run it on your computer

```bash
npm install
npm run dev      # game on http://localhost:5173, game server on :8787
npm test         # flight, combat, room and security tests
npm run build    # production files in dist/
```

Needs Node 22 or later. The first run bakes the four maps, which takes a few minutes.

## More

- [Controls](docs/CONTROLS.md)
- [Deployment and server setup](docs/DEPLOYMENT.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Testing report](docs/TESTING.md)
- [Known issues](docs/KNOWN_ISSUES.md)
- [Credits](CREDITS.txt)
