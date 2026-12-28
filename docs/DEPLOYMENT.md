# Deployment

## GitHub Pages (live now)

Every push to `main` runs the tests, builds, and publishes `dist` to the `gh-pages` branch. Pages has no server, so online rooms are direct: the room owner's browser runs the match and the friend connects over WebRTC.

## Vercel (page and game server together)

1. Open https://vercel.com/new and import this repository. Settings are read from `vercel.json`, so change nothing.
2. Deploy. The game server is the WebSocket function `api/ws.ts`, in Mumbai (`bom1`).
3. Open `https://YOUR-SITE/api/ws`. It should answer with `"ok": true`. The game then uses the server on its own.

To let the GitHub Pages copy use the same server, add a repository variable `VITE_WS_URL` = `wss://YOUR-SITE/api/ws` (Settings > Secrets and variables > Actions > Variables) and run the workflow again.

Costs: the Hobby plan is free and for non-commercial use, with a monthly allowance of function time and memory. A socket there lasts 5 minutes at most, so the client moves to a new one at 4 min 15 s without leaving the match. Rooms live in the memory of one function instance. With many players, two friends could reach different instances. The client retries, but a dedicated server is the right answer at that point.

## Dedicated server (Railway, Fly.io, VPS)

`Dockerfile` runs the same server as one long-lived process on `$PORT`.

```bash
docker build -t guardians-server . && docker run -p 8787:8787 guardians-server
```

Put HTTPS in front of it and build the page with `VITE_WS_URL=wss://your-host`. These hosts normally charge a small monthly fee. Nothing has been bought.

## Checks

`net.html` on any deployment opens a room, joins it and reports the connection routes and update rate.

Accounts: Supabase, address and publishable key in `src/supabase.config.ts` (both public), tables and rules in `supabase/migrations`. The Google client secret lives only in the Supabase dashboard.

## Releasing a new version

1. Raise `version` in `package.json` and add what is new at the top of `news.json` (a test checks both agree).
2. Push to `main`. Vercel builds the site, the server and the update folder `/ota/`; GitHub builds the APK.
3. Installed apps find the version by themselves (menu card, one notice, Settings) and fetch only the files that changed.
4. Only when something native changes (a plugin, a permission, the icon): also raise the number in `GuardiansShell/…` in `capacitor.config.json`. Older apps are then sent to the new APK.
5. Optional: run the workflow "In-app update check". It starts an app with an old version number on an emulator and lets it update from the live server.
