import { Room, Player } from './room.js';
import { Input, Mode } from './flight.js';
import { GameEvent, PROTOCOL, RULESET, Settings, cleanName, cleanSettings } from './protocol.js';
import type { Terrain } from './terrain.js';
import type { MapId } from './maps.js';
import { cleanJet, cleanLook } from './garage.js';
import { JETS, kindOf } from './jets.js';
import { mask, rude } from './clean.js';

export interface Conn { send(o: any): void; close(): void; /** jets for real money this pilot owns. Set by the game server, which checks it; rooms inside a browser leave it out. */ paid?: number[] }
interface Seat { conn: Conn; token: string; p: Player; chatT: number; voiceT: number; voice: number; said: number; msgs: number; msgT: number; last: number }
const token = () => { const a = new Uint8Array(12); globalThis.crypto.getRandomValues(a); return Array.from(a, (x) => x.toString(16).padStart(2, '0')).join(''); };

/** Runs one room and talks to its players. Used by the online server, by a peer host, and by solo play. */
export class RoomHost {
  room: Room; seats: Seat[] = []; created = Date.now(); lastActive = Date.now(); closed = false;
  constructor(public code: string, terrain: Terrain, settings: Partial<Settings>, private load?: (m: MapId) => Terrain | Promise<Terrain>, pub = false) { this.room = new Room(code, terrain, settings); this.room.pub = pub; }
  /** a seat for one more stranger */
  get open() { const R = this.room, n = R.humans().length; return R.pub && !(R.settings.mode === 'duel' && (R.phase !== 'lobby' || this.seats.some((s) => !s.p.on))) ? R.max - n : 0; }
  private over = 0;

  /** the ground must be the one everybody chose before a match can begin */
  private async ground() { const m = this.room.settings.map; if (this.room.terrain.map === m || !this.load) return; try { const T = await this.load(m); if (this.room.settings.map === m) { this.room.terrain = T; this.room.dirty = true; this.maybeStart(); } } catch (e) { console.error('map', m, e); } }
  private look(p: Player, jet: unknown, skin: unknown, conn: Conn) { const j = cleanJet(jet), k = cleanLook(skin); if (j !== undefined) { const kind = kindOf(j), ok = !JETS[kind].pay || !conn.paid || conn.paid.includes(kind); p.jet = ok ? j : 0; if (!ok) conn.send({ t: 'nojet', k: kind }); } if (k !== undefined) p.skin = k; this.room.dirty = true; }
  join(conn: Conn, name: unknown, tok?: unknown, jet?: unknown, skin?: unknown, base = true): Seat | string {
    if (!base && this.room.settings.mode === 'free') return 'OLD'; // versions before 0.8 do not know the air base
    if (typeof tok === 'string') { const s = this.seats.find((x) => x.token === tok); if (s) { const old = s.conn; s.conn = conn; s.p.on = true; s.p.gone = 0; s.msgs = 0; s.last = Date.now(); this.room.dirty = true; if (old !== conn) old.close(); this.welcome(s); return s; } }
    if (this.room.humans().length >= this.room.max && this.room.phase === 'lobby') { const g = this.seats.find((x) => !x.p.on && !x.p.host); if (g) this.kickSeat(g, false); } // a pilot who vanished from the lobby frees the slot
    let who = cleanName(name); if (this.room.pub && rude(who)) who = cleanName(''); const p = this.room.addPlayer(who); if (!p) return 'FULL'; this.look(p, jet, skin, conn); if ((this.room.settings.mode === 'free' && this.room.phase === 'live') || (this.room.teams && (this.room.phase === 'live' || this.room.phase === 'count'))) this.room.spawn(p, this.room.phase === 'count');
    const s: Seat = { conn, token: token(), p, chatT: 0, voiceT: 0, voice: 0, said: 0, msgs: 0, msgT: Date.now(), last: Date.now() }; this.seats.push(s); this.welcome(s); this.chat(0, `${p.name} joined`); return s;
  }
  private welcome(s: Seat) { s.conn.send({ t: 'w', id: s.p.id, token: s.token, code: this.code, room: this.room.info(), k: this.room.k, v: PROTOCOL }); }
  drop(conn: Conn) { const s = this.seats.find((x) => x.conn === conn); if (!s) return; s.p.on = false; s.p.gone = Date.now(); this.room.dirty = true; }
  private kickSeat(s: Seat, tell: boolean) { this.seats = this.seats.filter((x) => x !== s); this.room.remove(s.p.id); if (tell) { s.conn.send({ t: 'err', code: 'KICKED' }); s.conn.close(); } this.chat(0, `${s.p.name} left`); }
  private chat(id: number, msg: string) { this.room.events.push({ e: 'chat', id, msg }); }

  message(conn: Conn, m: any) {
    const s = this.seats.find((x) => x.conn === conn); if (!s || !m || typeof m !== 'object') return; const now = Date.now(), R = this.room, p = s.p; s.last = now;
    if (now - s.msgT > 1000) { s.msgT = now; s.msgs = 0; } if (++s.msgs > 90) { if (s.msgs > 400) { conn.close(); this.drop(conn); } return; }
    if (m.t !== 'i' && m.t !== 'p') this.lastActive = now;
    switch (m.t) {
      case 'i': { if (!Array.isArray(m.a) || m.a.length > 12) return; const n = (x: any, a: number, b: number) => (typeof x === 'number' && isFinite(x) ? Math.min(b, Math.max(a, Math.round(x))) : 0), s0 = n(m.s, 0, 2 ** 31), l: Input[] = m.a.map((q: any, i: number) => ({ seq: s0 + i, p: n(q?.[0], -100, 100), r: n(q?.[1], -100, 100), y: n(q?.[2], -100, 100), t: n(q?.[3], 0, 100), f: n(q?.[4], 0, 16383), m: n(q?.[5], 0, 5) as Mode })); R.input(p.id, l, n(m.v, 0, 2 ** 31)); break; }
      case 'p': p.ping = Math.max(0, Math.min(999, Math.round(+m.l || 0))); conn.send({ t: 'q', c: m.c }); break;
      case 'ready': if (R.phase === 'lobby' || R.phase === 'end') { p.ready = !!m.r; R.dirty = true; this.maybeStart(); } break;
      case 'skin': this.look(p, undefined, m.s, conn); break;
      case 'jet': if (R.phase === 'lobby' || R.phase === 'end') this.look(p, m.j, undefined, conn); break;
      case 'v': { /* voice chat set-up between pilots, to one of them or to all; sound that cannot go directly comes as 'a' */ if (now - s.voiceT > 5000) { s.voiceT = now; s.voice = 0; } if (++s.voice > 70 || typeof m.d !== 'object' || (R.pub && m.d?.k !== 'hi' && m.d?.k !== 'bye') /* strangers never get a direct connection, which would show their internet address */ || JSON.stringify(m.d ?? 0).length > 12000) return; for (const o of this.seats) if (o !== s && o.p.on && (typeof m.to !== 'number' || m.to === o.p.id)) o.conn.send({ t: 'v', id: p.id, d: m.d }); break; }
      case 'a': { /* a short piece of somebody's voice, passed on at once and kept nowhere. At most 24 a second. */ s.said = Math.max(s.said, now - 1200) ; if (typeof m.d !== 'string' || m.d.length > 700 || !Array.isArray(m.to) || s.said > now + 600) return; s.said += 42; for (const o of this.seats) if (o !== s && o.p.on && m.to.includes(o.p.id)) o.conn.send({ t: 'a', id: p.id, d: m.d }); break; }
      case 'set': if (p.host && (R.phase === 'lobby' || R.phase === 'end')) { const was = R.settings, n = cleanSettings(m.s, was), open = (x: string) => x === 'duel' || x === 'team'; if (!open(was.mode) || !open(n.mode)) n.mode = was.mode; if (Room.seats(n) < R.humans().length) { R.dirty = true; break; } /* more pilots than seats */ if (n.mode !== was.mode && m.s.score === undefined) n.score = n.mode === 'team' ? RULESET[n.rule].score : 5; R.settings = n; R.refit(); void this.ground(); for (const q of R.players) if (!q.bot) q.ready = q.id === p.id ? q.ready : false; R.dirty = true; } break;
      case 'team': { if (R.pub) break; const q = typeof m.id === 'number' && p.host ? R.get(m.id) : p; if (q && !q.bot) R.switchTeam(q, m.n, p.host); break; }
      case 'mix': if (p.host) R.mix(); break;
      case 'start': if (p.host && R.settings.mode !== 'duel') R.start(); break;
      case 'kick': if (p.host && m.id !== p.id) { const k = this.seats.find((x) => x.p.id === m.id); if (k) this.kickSeat(k, true); } break;
      case 'chat': if (typeof m.m === 'string' && now - s.chatT > 700) { s.chatT = now; let msg = m.m.replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, 120); if (R.pub) msg = mask(msg); if (!msg) break; if (m.to === 'team' && R.teams) { for (const o of this.seats) if (o.p.on && o.p.team === p.team) o.conn.send({ t: 'e', k: R.k, ev: [{ e: 'chat', id: p.id, msg, tm: 1 }] }); } else this.chat(p.id, msg); } break;
      case 'lobby': if (p.host && R.phase === 'end') R.toLobby(); break;
      case 'leave': this.kickSeat(s, false); conn.close(); break;
    }
  }
  private maybeStart() { const R = this.room; if (R.settings.mode === 'duel' && R.terrain.map === R.settings.map && R.players.length === 2 && R.players.every((q) => q.ready && q.on)) R.start(); }

  /** matches of strangers run themselves: they begin as soon as there is somebody to fly with, and go on after a short break */
  private self(now: number) {
    const R = this.room, on = R.humans().filter((p) => p.on); if (R.phase !== 'end') this.over = 0; else this.over ||= now;
    if (R.phase === 'lobby') { if (R.teams ? on.length > 0 : on.length === 2) R.start(); } else if (R.phase === 'end' && R.teams && on.length && now - this.over > 15e3) { if (Math.abs(R.humans(1).length - R.humans(2).length) > 1) R.mix(); R.start(); }
  }

  tick() {
    const R = this.room, now = Date.now(); if (R.pub) this.self(now); if (R.phase !== 'lobby') R.tick();
    const fighting = R.phase === 'live' || R.phase === 'count';
    for (const s of [...this.seats]) { if (!s.p.on && now - s.p.gone > (R.phase !== 'lobby' ? 25e3 : R.pub ? 8e3 : 180e3)) this.kickSeat(s, false); else if (s.p.on && fighting && now - s.last > 7000) this.drop(s.conn); else if (!s.p.on && fighting && now - s.last < 1500 && now - s.p.gone > 1500) { s.p.on = true; R.dirty = true; } }
    const ev: GameEvent[] = R.events; R.events = []; if (R.dirty) { R.dirty = false; const info = R.info(); for (const s of this.seats) s.conn.send({ t: 'r', room: info }); }
    if (ev.length) for (const s of this.seats) s.conn.send({ t: 'e', k: R.k, ev });
    if (R.phase !== 'lobby') { if (this.seats.length > 1 && R.players.length > 4 && R.k % 2 && R.phase === 'live') return; /* big fights: 15 updates a second keep the owner's upload small */ const sn = R.snapshot(); for (const s of this.seats) if (s.p.on) s.conn.send(sn); }
  }
  get empty() { return this.seats.length === 0; }
}
