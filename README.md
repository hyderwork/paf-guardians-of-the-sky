# Guardians of the Sky

The official repository of Guardians of the Sky, a fighter-jet dogfight game that runs in the browser. Fly one of eleven jets over mountains, ice, desert or a coastal city, alone or against a friend who joins from a link.

**Play in the browser:** https://www.guardianofsky.online/

Friends join with a room code from any network or country. Matches run on a small game server.

**Android app (test version):** [Download the APK](https://www.guardianofsky.online/app). Android 8 or later, about 24 MB. Your phone asks once whether your browser may install apps.

![Dogfight](docs/dogfight.jpg)

![Team battle](docs/team-battle.jpg)

![Four maps, four jets](docs/maps-and-jets.jpg)

It is not made by, endorsed by, or connected to any air force. Performance, weapons, bases and events are invented.

## What is in this build

- Daily and weekly missions, a pilot level and a free season pass (four weeks, thirty levels).
- Solo dogfight against a computer pilot (four levels), free flight from a living air base (other jets taxi, take off and land; friends can join with a code), online 1v1, and team battles from 2 v 2 to 5 v 5 with strangers, friends and computer pilots: team deathmatch, air superiority (hold two of three zones) and elimination (one life each round).
- Private rooms with a six-character code, an invitation link and WhatsApp sharing.
- Eight aircraft shaped after the JF-17, F-16, J-10C, Mirage 5, Typhoon, Su-35, J-20 and F-22 (the last four are bought with credits earned in flight), and three premium jets of our own design, Nightfang, Sunblade and Thunderclaw (real money, once the shop is open: see [docs/SHOP.md](docs/SHOP.md)), each with its own handling, weapons, radar and special ability. Four liveries, a working cockpit and five cameras.
- Four maps of 49 × 49 km that tile without edges: Karakoram Valley, Ice Wall, Red Dunes and Makran Coast with a port city. Volumetric clouds, five times of day and four kinds of weather.
- Radio calls from a tower, a ground controller, other traffic and the cockpit warning voice, with subtitles.
- Play online with strangers: 3 v 3 that starts at once, or 1 v 1 with the next real pilot. Or with friends by link, up to 4 v 4.
- Voice and message chat with your own team or with everybody.
- The flag of your country on your jet, 249 to choose from.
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
