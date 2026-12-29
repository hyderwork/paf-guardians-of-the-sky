import http from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';
import { RoomHost, Conn } from '../shared/host.js';
import { CODE_RE, OpenRoom, PROTOCOL, PubMode, cleanSettings, isPub, pubSettings } from '../shared/protocol.js';
import { loadTerrain } from './terrain-node.js';

const INSTANCE = Math.random().toString(36).slice(2, 8), ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', MAX_ROOMS = 40;
const rooms = new Map<string, RoomHost>(); let timer: NodeJS.Timeout | null = null, next = 0;

function loop() { // fixed 30 Hz, catches up if the event loop slips
  const now = performance.now(); let n = 0; while (next <= now && n++ < 5) { for (const h of rooms.values()) { try { h.tick(); } catch (e) { console.error('room', h.code, e); } } next += 1000 / 30; } if (n >= 5) next = now;
  for (const [c, h] of rooms) if (h.empty || (h.room.phase === 'lobby' && Date.now() - h.lastActive > 20 * 60e3)) { for (const s of h.seats) s.conn.close(); rooms.delete(c); }
  if (!rooms.size && timer) { clearInterval(timer); timer = null; }
}
const run = () => { if (!timer) { next = performance.now(); timer = setInterval(loop, 1000 / 60); } };
const code = () => { for (;;) { const c = Array.from({ length: 6 }, () => ABC[Math.floor(Math.random() * ABC.length)]).join(''); if (!rooms.has(c)) return c; } };

/** matches any pilot can walk into, the fullest first so that people meet, then the oldest */
const open = (m?: PubMode): OpenRoom[] => [...rooms.values()].filter((h) => h.open > 0 && (!m || h.room.settings.mode === m)).map((h) => ({ c: h.code, m: h.room.settings.mode as PubMode, h: h.room.humans().length, f: h.open, t: h.created })).sort((a, b) => b.h - a.h || a.t - b.t);

export function createGameServer(other?: (req: http.IncomingMessage, res: http.ServerResponse) => boolean): http.Server {
  const server = http.createServer((req, res) => { if (other?.(req, res)) return; res.setHeader('content-type', 'application/json'); res.setHeader('cache-control', 'no-store'); res.setHeader('access-control-allow-origin', '*'); let players = 0; for (const h of rooms.values()) players += h.seats.length; res.end(JSON.stringify({ ok: true, game: 'gots', v: PROTOCOL, instance: INSTANCE, region: process.env.VERCEL_REGION ?? 'local', rooms: rooms.size, players, open: open().slice(0, 20) })); });
  const wss = new WebSocketServer({ server, maxPayload: 16384 });
  wss.on('connection', (ws: WebSocket) => {
    let host: RoomHost | null = null, tries = 0; const conn: Conn = { send: (o) => { if (ws.readyState === WebSocket.OPEN && ws.bufferedAmount < 262144) ws.send(JSON.stringify(o)); }, close: () => ws.close(1000) };
    const idle = setTimeout(() => { if (!host) ws.close(4000, 'idle'); }, 15000);
    ws.on('message', (d) => {
      let m: any; try { m = JSON.parse(String(d)); } catch { return; } if (host) { host.message(conn, m); return; } if (++tries > 8) { ws.close(); return; }
      if (m?.t === 'create') { if (rooms.size >= MAX_ROOMS) { conn.send({ t: 'err', code: 'BUSY' }); return; } const c = code(); const s = cleanSettings(m.s); if (s.mode === 'solo') s.mode = 'duel'; host = new RoomHost(c, loadTerrain(s.map), s, loadTerrain); rooms.set(c, host); host.join(conn, m.name, undefined, m.jet, m.skin); run(); }
      else if (m?.t === 'quick') { // any match with strangers: walk into one, or open one for the next pilot
        if (m.v !== PROTOCOL) { conn.send({ t: 'err', code: 'OLD' }); return; } const mode: PubMode = isPub(m.mode) ? m.mode : 'team';
        for (const o of open(mode)) { const h = rooms.get(o.c)!, r = h.join(conn, m.name, undefined, m.jet, m.skin); if (typeof r !== 'string') { host = h; return; } }
        if (rooms.size >= MAX_ROOMS) { conn.send({ t: 'err', code: 'BUSY' }); return; } const c = code(), s = pubSettings(mode, m.map); host = new RoomHost(c, loadTerrain(s.map), s, loadTerrain, true); rooms.set(c, host); host.join(conn, m.name, undefined, m.jet, m.skin); run();
      }
      else if (m?.t === 'join') { const c = String(m.code ?? '').toUpperCase(); if (m.v !== undefined && m.v !== PROTOCOL) { conn.send({ t: 'err', code: 'OLD' }); return; } const h = CODE_RE.test(c) ? rooms.get(c) : undefined; if (!h) { conn.send({ t: 'err', code: 'NOROOM', instance: INSTANCE }); return; } const r = h.join(conn, m.name, m.token, m.jet, m.skin, m.base === 1); if (typeof r === 'string') conn.send({ t: 'err', code: r }); else host = h; }
    });
    ws.on('close', () => { clearTimeout(idle); host?.drop(conn); }); ws.on('error', () => ws.close());
  });
  return server;
}
