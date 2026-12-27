# PAF: Guardians of the Sky

An unofficial, fictional fighter-jet dogfight game that runs in the browser. Fly a JF-17 Block III inspired jet over Karakoram-style mountains, alone or against a friend who joins from a link.

**Play:** https://hyderwork.github.io/paf-guardians-of-the-sky/

![Dogfight](docs/dogfight.jpg)

This is Phase 1 of 8. It is not made by, endorsed by, or connected to the Pakistan Air Force. Performance, weapons, bases and events are invented.

## What is in this build

- Solo dogfight against a computer pilot (four levels), free flight with take-off and landing, and online 1v1.
- Private rooms with a six-character code, an invitation link and WhatsApp sharing.
- One aircraft with four liveries, a working cockpit and five cameras.
- 49 × 49 km of eroded mountain terrain that tiles without edges, volumetric clouds, five times of day and four kinds of weather.
- Instant arcade controls for mouse, keys, touch, tilt and gamepad, a roll-and-pull scheme, and a full simulator scheme. Full screen. Five graphics presets.

![On a phone](docs/phone.jpg)

## Run it on your computer

```bash
npm install
npm run dev      # game on http://localhost:5173, game server on :8787
npm test         # flight, combat, room and security tests
npm run build    # production files in dist/
```

Needs Node 22 or later. The first run bakes the mountains, which takes about 30 seconds.

## More

- [Controls](docs/CONTROLS.md)
- [Deployment and server setup](docs/DEPLOYMENT.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Testing report](docs/TESTING.md)
- [Known issues](docs/KNOWN_ISSUES.md)
- [Credits](CREDITS.txt)
