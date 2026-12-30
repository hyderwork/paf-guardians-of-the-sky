import { RoomHost, Conn } from '../../shared/host';
import { CODE_RE, OpenRoom, PROTOCOL, PubMode, Settings } from '../../shared/protocol';
import type { Terrain } from '../../shared/terrain';
import type { MapId } from '../../shared/maps';
import { WS_URL } from '../server';
import { getMap } from '../render/maps';

export interface Look { jet: number; skin: number; /** shows the game server that a jet for real money is really owned */ pass?: () => Promise<string> }

export type Via = 'local' | 'server' | 'peer';
export interface Link { via: Via; code: string; send(m: any): void; close(): void; onmsg: (m: any) => void; onstate: (s: 'open' | 'retry' | 'lost', why?: string) => void }
export class LinkError extends Error { constructor(public code: string) { super(code); } }

/** Messages that arrive before the game attaches its handler are held, not lost. */
function buffered(l: Link): Link { let fn: ((m: any) => void) | null = null; const q: any[] = []; Object.defineProperty(l, 'onmsg', { get: () => (m: any) => (fn ? fn(m) : void q.push(m)), set: (f) => { fn = f; while (q.length) f(q.shift()); } }); return l; }

let serverOk: Promise<boolean> | null = null;
/** Is a real game server deployed next to this page? (GitHub Pages, for example, has none.) */
const FORCE_P2P = new URLSearchParams(location.search).has('p2p');
export const hasServer = () => FORCE_P2P ? Promise.resolve(false) : (serverOk ??= (async () => { for (let i = 0; i < 2; i++) { try { const c = new AbortController(), t = setTimeout(() => c.abort(), 8000), r = await fetch(WS_URL.replace(/^ws/, 'http'), { signal: c.signal, cache: 'no-store' }); clearTimeout(t); const j = await r.json(); return !!j.ok && j.v === PROTOCOL; } catch { /* it may just be waking up */ } } serverOk = null; return false; })());

/** Fixed-rate loop that keeps ticking when the tab is hidden (worker timers are not throttled). */
export function ticker(hz: number, fn: () => void): () => void {
  let w: Worker | null = null, id: any = 0, next = performance.now(); const step = () => { const now = performance.now(); let n = 0; while (next <= now && n++ < 6) { fn(); next += 1000 / hz; } if (n >= 6) next = now; };
  try { w = new Worker(URL.createObjectURL(new Blob([`setInterval(()=>postMessage(0),${1000 / hz / 2})`], { type: 'text/javascript' }))); w.onmessage = step; } catch { id = setInterval(step, 1000 / hz / 2); } return () => { w?.terminate(); clearInterval(id); };
}

/** Solo and free flight: the same room code runs inside the page. */
export function localLink(terrain: Terrain, name: string, s: Partial<Settings>, look: Look, bot?: string): Link {
  const h = new RoomHost('LOCAL0', terrain, s); let stop = () => {}; const c: Conn = { send: (o) => queueMicrotask(() => l.onmsg(o)), close: () => {} }; const l: Link = buffered({ via: 'local', code: '', send: (m) => h.message(c, m), close: () => stop(), onmsg: () => {}, onstate: () => {} });
  setTimeout(() => { h.join(c, name, undefined, look.jet, look.skin); if (bot) h.room.addPlayer(bot, true); h.message(c, { t: 'start' }); stop = ticker(30, () => { const p = h.seats[0]?.p; if (!p || h.room.phase !== 'live' || p.ack === 0 || p.queue.length) h.tick(); }); }, 0); /* solo waits for you: a slow frame or a hidden tab never flies the jet without you */ (l as any).host = h; return l;
}

const keep = (code: string, tok?: string): string | undefined => { try { if (tok) sessionStorage.setItem('gots-seat-' + code, tok); return sessionStorage.getItem('gots-seat-' + code) ?? undefined; } catch { return tok; } }; // survives a page reload
const visible = () => document.visibilityState === 'visible';
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
function openWs(first: any): Promise<{ ws: WebSocket; welcome: any }> {
  return new Promise((res, rej) => { const ws = new WebSocket(WS_URL), t = setTimeout(() => { ws.close(); rej(new LinkError('TIMEOUT')); }, 9000); ws.onopen = () => ws.send(JSON.stringify(first)); ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.t === 'w') { clearTimeout(t); res({ ws, welcome: m }); } else if (m.t === 'err') { clearTimeout(t); ws.close(); rej(new LinkError(m.code)); } }; ws.onerror = ws.onclose = () => { clearTimeout(t); rej(new LinkError('NETWORK')); }; });
}
/** Server room. Vercel ends a socket after 5 minutes, so we hand over to a fresh one before that, and retry after any drop. */
export async function serverLink(name: string, look: Look, make: { create?: Partial<Settings>; join?: string; quick?: { mode: PubMode; map: MapId } }): Promise<Link> {
  const pass = await look.pass?.(), me = { jet: look.jet, skin: look.skin, ...(pass ? { pass } : {}) };
  let first = make.create ? { t: 'create', s: make.create, name, ...me } : make.quick ? { t: 'quick', v: PROTOCOL, ...make.quick, name, ...me } : ({ t: 'join', v: PROTOCOL, base: 1, code: make.join, name, token: keep(make.join!), ...me } as any), got: any = null; // a room lives on one server instance; a few fresh sockets find it
  for (let i = 0; ; i++) { try { got = await openWs(first); break; } catch (e) { const c = (e as LinkError).code; if (c === 'FULL' || c === 'OLD' || c === 'BUSY' || i >= (make.join ? 5 : 1)) throw e; await wait(250 + i * 250); } }
  keep(got.welcome.code, got.welcome.token); let ws: WebSocket = got.ws, tok = got.welcome.token, dead = false, timer: any = 0; const l: Link = buffered({ via: 'server', code: got.welcome.code, send: (m) => { if (ws.readyState === 1) ws.send(JSON.stringify(m)); }, close: () => { dead = true; clearTimeout(timer); try { if (ws.readyState === 1) ws.send('{"t":"leave"}'); } catch {} setTimeout(() => ws.close(), 60); }, onmsg: () => {}, onstate: () => {} });
  const again = () => openWs({ t: 'join', v: PROTOCOL, base: 1, code: l.code, name, token: tok });
  const attach = (w: WebSocket) => { ws = w; w.onmessage = (e) => { const m = JSON.parse(e.data); if (m.t === 'w') { tok = m.token; keep(l.code, tok); } l.onmsg(m); }; w.onerror = null; w.onclose = () => { if (dead || w !== ws) return; void recover(); }; clearTimeout(timer); timer = setTimeout(() => void handover(), 255e3); };
  const handover = async () => { for (let i = 0; i < 4 && !dead; i++) try { const n = await again(); const old = ws; attach(n.ws); old.onclose = null; old.close(); l.onmsg(n.welcome); return; } catch { await wait(600); } };
  const recover = async () => { clearTimeout(timer); l.onstate('retry'); let t0 = Date.now(), d = 300; while (!dead && Date.now() - t0 < 30000) { if (!visible()) { await wait(500); t0 = Date.now(); continue; } try { const n = await again(); attach(n.ws); l.onmsg(n.welcome); l.onstate('open'); return; } catch (e) { if ((e as LinkError).code === 'FULL') break; await wait(d); d = Math.min(d * 1.6, 3000); } } if (!dead) l.onstate('lost', 'NETWORK'); };
  attach(ws); queueMicrotask(() => l.onmsg(got.welcome)); return l;
}

/** who is online and which matches a stranger can walk into. Asked twice at once, because the host may run more than one copy of the server. */
export async function peek(): Promise<{ players: number; open: OpenRoom[] } | null> {
  if (FORCE_P2P) return null; const ask = async () => { try { const c = new AbortController(), t = setTimeout(() => c.abort(), 8000), r = await fetch(WS_URL.replace(/^ws/, 'http'), { signal: c.signal, cache: 'no-store' }); clearTimeout(t); const j = await r.json(); return j.ok && j.v === PROTOCOL ? j : null; } catch { return null; } };
  const by = new Map<string, any>(); for (const j of await Promise.all([ask(), ask()])) if (j) by.set(j.instance, j); if (!by.size) return null; const l = [...by.values()]; return { players: l.reduce((a, j) => a + j.players, 0), open: l.flatMap((j) => j.open ?? []) };
}
/** a match with whoever is there: a waiting match on any copy of the server first, else the server opens a new one */
export async function quickLink(mode: PubMode, map: MapId, name: string, look: Look): Promise<Link> {
  const o = (await peek())?.open.filter((x) => x.m === mode && x.f > 0).sort((a, b) => b.h - a.h || a.t - b.t)[0]; if (o) try { return await serverLink(name, look, { join: o.c }); } catch (e) { const c = (e as LinkError).code; if (c !== 'NOROOM' && c !== 'FULL') throw e; } return serverLink(name, look, { quick: { mode, map } });
}

// ---- peer rooms: the creator's browser is the authoritative host, friends connect over WebRTC ----
const PID = (c: string) => 'gots-v1-' + c.toLowerCase(), ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const ICE = { iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }, { urls: 'stun:stun.cloudflare.com:3478' }] };
const BROKER = (() => { const v: string = new URLSearchParams(location.search).get('broker') || (import.meta as any).env?.VITE_PEER_HOST || ''; if (!v) return {}; const u = new URL(v); return { host: u.hostname, port: +(u.port || (u.protocol === 'https:' ? 443 : 80)), path: u.pathname, secure: u.protocol === 'https:' }; })(); // optional self-hosted PeerServer
async function peer(id?: string): Promise<any> { const { Peer } = await import('peerjs'); return new Promise((res, rej) => { const p = id ? new Peer(id, { config: ICE, debug: 0, ...BROKER }) : new Peer({ config: ICE, debug: 0, ...BROKER } as any), t = setTimeout(() => { p.destroy(); rej(new LinkError('NETWORK')); }, 12000); p.on('open', () => { clearTimeout(t); res(p); }); p.on('error', (e: any) => { clearTimeout(t); rej(new LinkError(e.type === 'unavailable-id' ? 'TAKEN' : 'NETWORK')); }); }); }
export async function peerHost(terrain: Terrain, name: string, look: Look, s: Partial<Settings>): Promise<Link> {
  let p: any, code = ''; for (let i = 0; ; i++) { code = Array.from({ length: 6 }, () => ABC[Math.floor(Math.random() * ABC.length)]).join(''); try { p = await peer(PID(code)); break; } catch (e) { if ((e as LinkError).code !== 'TAKEN' || i > 3) throw e; } }
  const h = new RoomHost(code, terrain, s, (m: MapId) => getMap(m)), me: Conn = { send: (o) => queueMicrotask(() => l.onmsg(o)), close: () => {} }; let stop = () => {}; const l: Link = buffered({ via: 'peer', code, send: (m) => h.message(me, m), close: () => { stop(); for (const q of h.seats) if (q.conn !== me) q.conn.send({ t: 'err', code: 'HOSTLEFT' }); setTimeout(() => p.destroy(), 200); }, onmsg: () => {}, onstate: () => {} });
  p.on('connection', (dc: any) => { let ok = false; const c: Conn = { send: (o) => { if (dc.open && (dc.dataChannel?.bufferedAmount ?? 0) < 131072) dc.send(o); }, close: () => setTimeout(() => dc.close(), 80) }; dc.on('data', (m: any) => { if (ok) h.message(c, m); else if (m?.t === 'join' && m.v !== PROTOCOL) { c.send({ t: 'err', code: 'OLD' }); } else if (m?.t === 'join') { const r = h.join(c, m.name, m.token, m.jet, m.skin, m.base === 1); if (typeof r === 'string') c.send({ t: 'err', code: r }); else ok = true; } }); dc.on('close', () => h.drop(c)); dc.on('error', () => h.drop(c)); });
  p.on('disconnected', () => { if (!p.destroyed) p.reconnect(); }); p.on('error', () => {}); queueMicrotask(() => { h.join(me, name, undefined, look.jet, look.skin); stop = ticker(30, () => h.tick()); }); return l;
}
export async function peerJoin(code: string, name: string, look: Look): Promise<Link> {
  if (!CODE_RE.test(code)) throw new LinkError('NOROOM'); const p = await peer(); let dc: any, tok: string | undefined = keep(code), dead = false, up = false;
  const l: Link = buffered({ via: 'peer', code, send: (m) => { if (dc?.open) dc.send(m); }, close: () => { dead = true; if (dc?.open) dc.send({ t: 'leave' }); setTimeout(() => p.destroy(), 150); }, onmsg: () => {}, onstate: () => {} });
  const dial = () => new Promise<any>((res, rej) => { const c = p.connect(PID(code), { reliable: false, serialization: 'json' }), t = setTimeout(() => { c.close(); rej(new LinkError('TIMEOUT')); }, 14000), bad = (e: any) => { if (e.type === 'peer-unavailable') { clearTimeout(t); rej(new LinkError('NOROOM')); } }; p.on('error', bad); c.on('open', () => c.send({ t: 'join', v: PROTOCOL, base: 1, name, token: tok, jet: look.jet, skin: look.skin })); c.on('data', (m: any) => { if (m.t === 'w') { tok = m.token; keep(code, tok); if (dc !== c) { clearTimeout(t); dc = c; res(m); if (!up) return; } } else if (m.t === 'err' && dc !== c) { clearTimeout(t); rej(new LinkError(m.code)); return; } if (dc === c && up) l.onmsg(m); }); c.on('close', () => { if (dc === c && !dead && up) void redo(); }); c.peerConnection?.addEventListener('iceconnectionstatechange', () => { if (c.peerConnection.iceConnectionState === 'failed') c.close(); }); });
  const redo = async () => { l.onstate('retry'); const t0 = Date.now(); while (!dead && Date.now() - t0 < 24000) { try { if (p.disconnected && !p.destroyed) p.reconnect(); await dial(); l.onstate('open'); return; } catch (e) { if ((e as LinkError).code === 'NOROOM') break; await wait(800); } } if (!dead) l.onstate('lost', 'HOSTLEFT'); };
  try { const w = await dial(); queueMicrotask(() => { up = true; l.onmsg(w); }); return l; } catch (e) { p.destroy(); throw e; }
}
export async function createOnline(terrain: Terrain, name: string, look: Look, s: Partial<Settings>): Promise<Link> { if (await hasServer()) try { return await serverLink(name, look, { create: s }); } catch (e) { console.warn('server room failed, using a peer room', e); } return peerHost(terrain, name, look, s); }
export async function joinOnline(code: string, name: string, look: Look): Promise<Link> { code = code.trim().toUpperCase(); if (!CODE_RE.test(code)) throw new LinkError('BADCODE'); if (await hasServer()) try { return await serverLink(name, look, { join: code }); } catch (e) { if ((e as LinkError).code !== 'NOROOM') throw e; } return peerJoin(code, name, look); }
