// Authoritative match simulation. The online server runs it for real rooms; solo modes run the same class in the browser.
import { Bot } from './ai.js';
import { DT, F, Impact, Input, Plane, clonePlane, newPlane, packPlane, step, using } from './flight.js';
import { Q4, V3, add, clamp, cross, dot, len, mad, mul, norm, qheading, rot, sub } from './math.js';
import { GameEvent, Phase, PlayerInfo, RoomInfo, Settings, Snap, TICK, cleanSettings } from './protocol.js';
import { BASE, Terrain } from './terrain.js';
import { ZONE, zonesOf } from './zones.js';
import { JETS, jetCode, jetOf, kindOf } from './jets.js';
import { FIELD, Traffic, guestStand } from './traffic.js';

/** seconds a full reload keeps the missiles offline */
export const reloadTime = (mis: number, flares: number, jet = 0) => { const J = jetOf(jet); return (2 + 1.25 * Math.min(4, J.missiles - mis) + (flares < J.flares ? 1 : 0)) * J.reload; };
/** Seconds until a missile arrives if both keep going like this; Infinity when it is not coming closer. */
export const misEta = (mp: V3, mv: V3, p: V3, v: V3) => { const r = sub(p, mp), R = len(r), c = -dot(r, sub(v, mv)) / (R || 1); return c > 20 ? R / c : Infinity; };
export const RULES = { /** flares this many seconds before the hit always save a player */ save: 2.5, ammo: 200, reload: 10, flareReload: 8, gunRate: 3, gunSpeed: 1080, gunLife: 1.25, gunDmg: 6, lockTime: 1, lockRange: 4500, lockCone: Math.cos(0.33), misLife: 9.5, misDmg: 62, zone: 15000, respawn: 6, teamRespawn: 9, touch: 9.5, ram: 135, spin: 2 };
/** Ejection velocity of flare pair n (0..2) in the aircraft frame. The browser uses the same numbers to show its own flares at once. */
export const flareKick = (n: number, side: number): V3 => [side * [30, 40, 27][n], [-20, 1, 19][n], -28];
export function flareStep(f: { p: V3; v: V3; t: number }, dt: number) { const v = len(f.v); f.v = mad(mul(f.v, Math.max(0, 1 - (0.08 + v * 0.0009) * dt)), [0, -9.81, 0], dt); f.p = mad(f.p, f.v, dt); }
interface Hist { k: number; p: V3 }
interface Missile { id: number; by: number; to: number; p: V3; v: V3; t: number; lost: boolean; flare: number; tm: number; /** whoever fooled it: it cannot hit that jet any more */ off?: number }
interface Bullet { by: number; p: V3; v: V3; t: number; lag: number; tm: number }
interface Flare { id: number; by: number; p: V3; v: V3; t: number }

export interface Player extends PlayerInfo {
  plane: Plane | null; queue: Input[]; last: Input; ack: number; bucket: number; view: number;
  ammo: number; mis: number; flares: number; misT: number; flrT: number; rl: number; rlMax: number; salvo: number; salvoT: number; flareCd: number; gunT: number; lock: number; lockTo: number; respawn: number; oob: number; prevF: number; /** seconds without control after a collision or a heavy hit */ out: number; bumpT: number;
  hist: Hist[]; starve: number; hurtBy: number; hurtAt: number; bot_: Bot | null; gone: number; leftGround: boolean; safe: number; tgt: number; tgtT: number; harm: Map<number, number>;
}
const AI_NAMES = ['Baaz', 'Uqaab', 'Shikra', 'Bijli', 'Cheetah', 'Zarrar', 'Sher Dil', 'Aandhi', 'Shahbaz', 'Jugnu'];
/** What the stick does while a pilot has no control: the jet rolls over and drops its nose. Used by the server and by the pilot's own prediction. */
export const spun = (i: Input, id: number): Input => ({ ...i, p: -34, r: id % 2 ? 92 : -92, y: id % 2 ? 40 : -40, t: 40, f: i.f & F.GEAR, m: 1 });
const idle = (): Input => ({ seq: 0, p: 0, r: 0, y: 0, t: 75, f: 0, m: 1 });
const r1 = (v: V3, k = 10) => v.map((x) => Math.round(x * k) / k);

export class Room {
  players: Player[] = []; phase: Phase = 'lobby'; k = 0; left = 0; events: GameEvent[] = []; settings: Settings; dirty = true;
  /** other jets at the air base, in free flight only */ traffic: Traffic | null = null; /** pilots who do not know each other: nobody owns the room */ pub = false;
  missiles: Missile[] = []; bullets: Bullet[] = []; flares: Flare[] = []; private nid = 1; private pid = 1; max = 2; scores: [number, number] = [0, 0]; /** who holds each zone, and the exact points */ zones = [0, 0, 0]; private pts: [number, number] = [0, 0]; /** elimination: number of the round, and seconds until the next one starts */ round = 1; private roundT = 0;
  constructor(public code: string, public terrain: Terrain, s: Partial<Settings> = {}) { this.settings = cleanSettings(s); this.refit(); }
  get teams() { return this.settings.mode === 'team'; }
  get rule() { return this.teams ? this.settings.rule : 'kills'; }
  /** the aircraft as it counts in this match */
  private craft(p: Player | undefined) { const j = p?.jet ?? 0; return this.settings.equal ? jetCode(kindOf(j)) : j; }
  private spec(p: Player | undefined) { return jetOf(this.craft(p)); }
  /** is o somebody p may shoot at? */
  foes(p: Player, o: Player) { return o !== p && (!this.teams || o.team !== p.team); }
  humans(team = 0) { return this.players.filter((p) => !p.bot && (!team || p.team === team)); }
  static seats(s: Settings) { return s.mode === 'team' ? s.size * 2 : s.mode === 'free' ? 8 : 2; }
  /** after a change of mode or team size: everybody gets a seat again */
  refit() {
    this.max = Room.seats(this.settings); this.dirty = true; if (!this.teams) { for (const p of this.players) p.team = 0; return; }
    for (const p of this.players) if (!p.team) p.team = this.lighter();
    for (const t of [1, 2]) { const h = this.humans(t); while (h.length > this.settings.size) h.pop()!.team = 3 - t; }
  }
  private lighter() { return this.humans(2).length < this.humans(1).length ? 2 : 1; }
  /** change sides. A full side only works as a swap, which is up to the room owner. */
  switchTeam(p: Player, team: number, swap: boolean): boolean {
    if (!this.teams || (team !== 1 && team !== 2) || p.team === team || (this.phase !== 'lobby' && this.phase !== 'end')) return false; const h = this.humans(team); if (h.length >= this.settings.size) { if (!swap) return false; const q = h[h.length - 1]; q.team = p.team; if (!q.host) q.ready = false; }
    p.team = team; if (!p.host) p.ready = false; this.dirty = true; return true;
  }
  mix() { if (!this.teams || (this.phase !== 'lobby' && this.phase !== 'end')) return; const h = this.humans().map((p) => [Math.random(), p] as const).sort((a, b) => a[0] - b[0]), f = Math.random() < 0.5 ? 1 : 2; h.forEach(([, p], i) => (p.team = i % 2 ? 3 - f : f)); this.dirty = true; }
  /** computer pilots take what the humans left empty */
  private fill() { this.players = this.players.filter((p) => !p.bot); if (this.settings.fill) for (const t of [1, 2]) while (this.players.filter((p) => p.team === t).length < this.settings.size) this.addBot(t); }
  private addBot(team: number) { const used = this.players.map((p) => p.name), free = AI_NAMES.filter((n) => !used.includes(n + ' (AI)')); return this.addPlayer(free[Math.floor(Math.random() * free.length)] + ' (AI)', true, team); }
  canStart() { const o = this.humans(); if (this.pub) return o.length > 0; return o.length > 0 && o.every((p) => p.host || p.ready || !p.on) && (this.settings.fill || (this.humans(1).length > 0 && this.humans(2).length > 0)); }

  info(): RoomInfo { return { ...(this.pub ? { pub: true } : {}), code: this.code, phase: this.phase, settings: this.settings, max: this.max, scores: [...this.scores], players: this.players.map(({ id, name, ready, host, bot, on, skin, jet, k, d, dmg, as, cap, team, ping }) => ({ id, name, ready, host, bot, on, skin, jet, k, d, dmg, as, ...(cap ? { cap } : {}), team, ping })), ...(this.traffic ? { traffic: this.traffic.info() } : {}) }; }
  get(id: number) { return this.players.find((p) => p.id === id); }

  addPlayer(name: string, bot = false, team = 0): Player | null {
    const running = this.phase === 'live' || this.phase === 'count';
    if (this.teams) { if (!bot) { if (this.humans().length >= this.max) return null; team = this.lighter(); const m = this.players.filter((p) => p.team === team); if (m.length >= this.settings.size) { const b = m.find((p) => p.bot); if (b) this.players.splice(this.players.indexOf(b), 1); } } }
    else if (this.players.length >= this.max) return null;
    const used = this.players.map((p) => p.skin); let skin = 0; while (used.includes(skin)) skin++; if (this.teams && bot) skin = team;
    const p: Player = {
      id: this.pid++, name, ready: bot, host: !this.pub && !this.players.some((q) => q.host), bot, on: true, skin: skin % 4, jet: bot ? jetCode(this.settings.foe >= 0 ? this.settings.foe : Math.floor(Math.random() * JETS.length)) : 0, k: 0, d: 0, dmg: 0, as: 0, team, ping: 0, plane: null, queue: [], last: idle(), ack: 0, bucket: 20, view: 0,
      ammo: 0, mis: 0, flares: 0, misT: 0, flrT: 0, rl: 0, rlMax: 0, salvo: 0, salvoT: 0, flareCd: 0, gunT: 0, lock: 0, lockTo: 0, respawn: 0, oob: 0, prevF: 0, out: 0, bumpT: 0, hist: [], starve: 0, hurtBy: 0, hurtAt: -1e9, bot_: bot ? new Bot(this.settings.bot) : null, gone: 0, leftGround: false, safe: 0, tgt: 0, tgtT: 0, harm: new Map(),
    };
    if (bot) p.host = false;
    this.players.push(p); this.dirty = true;
    if ((this.settings.mode === 'free' && this.phase === 'live') || (this.teams && running)) this.spawn(p, this.phase === 'count');
    return p;
  }
  remove(id: number) {
    const i = this.players.findIndex((p) => p.id === id); if (i < 0) return; const [p] = this.players.splice(i, 1);
    if (p.host) { const n = this.players.find((q) => !q.bot); if (n) n.host = true; }
    this.dirty = true; if (this.teams && (this.phase === 'live' || this.phase === 'count') && !p.bot) { if (!this.humans().length) return; if (this.settings.fill) this.addBot(p.team); else if (!this.players.some((q) => q.team === p.team)) this.finish(); }
    if (this.settings.mode === 'duel' && this.phase !== 'lobby') { if (this.phase === 'live' || this.phase === 'count') this.finish(); }
  }
  setPhase(ph: Phase, win?: number) { this.phase = ph; this.dirty = true; this.events.push({ e: 'phase', phase: ph, win }); }
  start() {
    if (this.terrain.map !== this.settings.map) return; // still loading the ground
    if (this.phase !== 'lobby' && this.phase !== 'end') return;
    if (this.teams) { if (!this.canStart()) return; this.fill(); } this.scores = [0, 0]; this.pts = [0, 0]; this.zones = [0, 0, 0]; this.round = 1; this.roundT = 0;
    for (const p of this.players) { p.k = p.d = p.dmg = p.as = p.cap = 0; if (p.bot && this.settings.foe < 0) p.jet = jetCode(Math.floor(Math.random() * JETS.length)); p.ready = p.bot; this.spawn(p, true); }
    this.missiles = []; this.bullets = []; this.flares = []; this.traffic = this.settings.mode === 'free' && this.settings.traffic > 0 ? new Traffic(this.terrain, this.settings.traffic, 1001) : null;
    this.left = this.settings.mode === 'free' ? 0 : 4; this.setPhase(this.settings.mode === 'free' ? 'live' : 'count');
  }
  toLobby() { for (const q of this.players) { q.plane = null; q.ready = q.bot; } if (this.teams) this.players = this.players.filter((p) => !p.bot); this.setPhase('lobby'); }
  finish() {
    if (this.teams) { const [a, b] = this.scores, n = (t: number) => this.players.some((p) => p.team === t); this.setPhase('end', !n(1) ? 2 : !n(2) ? 1 : a === b ? 0 : a > b ? 1 : 2); for (const p of this.players) p.ready = p.bot; return; }
    const s = [...this.players].sort((a, b) => b.k - a.k || a.d - b.d), tie = s.length > 1 && s[0].k === s[1].k && s[0].d === s[1].d;
    this.setPhase('end', this.players.length < 2 ? this.players[0]?.id ?? 0 : tie ? 0 : s[0]?.id ?? 0); for (const p of this.players) p.ready = p.bot;
  }

  spawn(p: Player, opening = false) {
    if (this.teams) { this.teamSpawn(p, opening); return; }
    const i = Math.max(0, this.players.indexOf(p)), foe = this.players.find((q) => q !== p && q.plane && !q.plane.dead);
    let pos: V3, q: Q4, sp = 210;
    if (this.settings.start === 'stand' && this.settings.mode === 'free') { // the first free place on the apron
      let n = 0; while (n < FIELD.guests.length - 1 && this.players.some((o) => o !== p && o.plane && !o.plane.dead && Math.hypot(o.plane.p[0] - FIELD.standX, o.plane.p[2] - FIELD.guests[n]) < 30)) n++; pos = guestStand(n); q = qheading(270); sp = 0;
    } else if (this.settings.start === 'runway' && (opening || this.settings.mode === 'free')) {
      pos = [BASE.x + (i % 2 ? 11 : -11), BASE.alt + 1.92, BASE.z + BASE.half - 120 + Math.floor(i / 2) * 40]; q = qheading(0); sp = 0;
    } else if (opening || !foe) {
      const side = i % 2 ? -1 : 1; pos = [600 + (i >> 1) * 80, 3300, side * 2300]; q = qheading(side > 0 ? 0 : 180);
    } else { // respawn on the far side of the opponent, facing in
      const c: V3 = [500, 0, 0], a = norm([c[0] - foe.plane!.p[0] + 1, 0, c[2] - foe.plane!.p[2] + 1]); const x = clamp(foe.plane!.p[0] + a[0] * 2700, -9000, 9000), z = clamp(foe.plane!.p[2] + a[2] * 2700, -9000, 9000);
      let hi = 0; for (let k = 0; k < 7; k++) hi = Math.max(hi, this.terrain.height(x - a[0] * k * 500, z - a[2] * k * 500)); pos = [x, Math.max(3000, hi + 700), z]; q = qheading((Math.atan2(-a[0], a[2]) * 180) / Math.PI);
    }
    this.board(p, pos, q, sp);
  }
  /** two formations nose to nose at the start; later a quiet spot behind your own side */
  private teamSpawn(p: Player, opening: boolean) {
    const T = this.terrain, mates = this.players.filter((o) => o.team === p.team), i = mates.indexOf(p), side = p.team === 1 ? 1 : -1, up = (x: number, z: number, dx: number, dz: number) => { let hi = 0; for (let k = 0; k < 8; k++) hi = Math.max(hi, T.height(x + dx * k * 500, z + dz * k * 500)); return hi; };
    const alive = this.players.filter((o) => o !== p && o.plane && !o.plane.dead), E = alive.filter((o) => o.team !== p.team); if (opening || !E.length) { const x = 500 + (i - (mates.length - 1) / 2) * 130, z = side * (2700 + (i % 2) * 90); this.board(p, [x, Math.max(3300, up(x, z, 0, -side) + 600) + (i % 2) * 40, z], qheading(side > 0 ? 0 : 180), 210); return; }
    const M = alive.filter((o) => o.team === p.team), c = mul(E.reduce((a, o) => add(a, o.plane!.p), [0, 0, 0] as V3), 1 / E.length); let best = -1e9, at: V3 = [0, 0, 0], dir: V3 = [0, 0, -1];
    for (let k = 0; k < 14; k++) { const a = Math.random() * 6.283, R = 2700 + Math.random() * 900, x = clamp(c[0] + Math.sin(a) * R, -9000, 9000), z = clamp(c[2] + Math.cos(a) * R, -9000, 9000), d = norm([c[0] - x, 0, c[2] - z]), hi = up(x, z, d[0], d[2]), y = Math.max(3000, hi + 700); const near = Math.min(...E.map((o) => Math.hypot(o.plane!.p[0] - x, o.plane!.p[2] - z))), pal = M.length ? Math.min(...M.map((o) => Math.hypot(o.plane!.p[0] - x, o.plane!.p[2] - z))) : 0, v = Math.min(near, 2600) - pal * 0.25 - Math.max(0, y - 4200) * 0.6 - Math.hypot(x, z) * 0.05; if (v > best) { best = v; at = [x, y, z]; dir = d; } }
    this.board(p, at, qheading((Math.atan2(dir[0], -dir[2]) * 180) / Math.PI), 210); p.safe = 2.5;
  }
  private board(p: Player, pos: V3, q: Q4, sp: number) {
    const J = this.spec(p); p.safe = 0; p.tgt = 0; p.harm.clear(); p.plane = newPlane(pos, q, sp, sp === 0, this.craft(p)); p.ammo = RULES.ammo; p.mis = J.missiles; p.flares = J.flares; p.misT = p.flrT = p.rl = p.salvo = p.flareCd = 0; p.lock = 0; p.lockTo = 0; p.respawn = 0; p.oob = 0; p.out = p.bumpT = 0; p.hist = []; p.hurtBy = 0; p.queue = []; p.leftGround = false;
    p.last = { ...idle(), t: sp === 0 ? 0 : 75, f: sp === 0 ? F.GEAR : 0, m: p.last.m }; p.prevF = p.last.f;
    this.events.push({ e: 'spawn', id: p.id });
  }

  input(id: number, list: Input[], view: number) {
    const p = this.get(id); if (!p) return; if (view > p.view && view <= this.k + 5) p.view = view;
    for (const a of list) { if (a.seq <= p.ack || (p.queue.length && a.seq <= p.queue[p.queue.length - 1].seq)) continue; if (p.queue.length < 24) p.queue.push(a); }
  }

  /** one 1/30 s server tick */
  tick(): void {
    this.k++;
    if (this.phase === 'count') { this.left -= TICK; for (const p of this.players) { if (p.queue.length) { const l = p.queue[p.queue.length - 1]; p.ack = l.seq; p.last = { ...l, f: l.f & (F.GEAR | F.FLAPS) }; p.prevF = l.f; p.queue = []; } } if (this.left <= 0) { this.left = this.settings.minutes * 60; this.setPhase('live'); } return; }
    if (this.phase !== 'live') { for (const p of this.players) { if (p.queue.length) { p.ack = p.queue[p.queue.length - 1].seq; p.queue = []; } if (this.phase === 'end' && p.plane && !p.plane.dead) this.fly(p, { ...p.last, f: 0, p: 0, r: 0, y: 0, t: 70 }); } this.k && this.move(true); return; }
    if (this.settings.mode !== 'free') { this.left -= TICK; if (this.left <= 0) { if (this.rule === 'last') { this.left = 0; if (this.roundT <= 0) this.endRound(); } else { this.finish(); return; } } }
    if (this.rule === 'zones' && this.hold()) return; if (this.rule === 'last' && this.lives()) return;

    for (const p of this.players) {
      if (!p.plane) continue;
      if (p.plane.dead) { if (p.queue.length) { const l = p.queue[p.queue.length - 1]; p.ack = l.seq; p.queue = []; p.last = l; p.prevF = l.f; } if (this.rule === 'last') continue; p.respawn -= TICK; if (p.respawn <= 0) this.spawn(p); continue; }
      if (p.bot_) {
        let foe = this.prey(p); p.bot_.post = null; if (this.rule === 'zones' && (!foe || len(sub(foe.plane!.p, p.plane.p)) > (p.id % 3 ? 2700 : 1600))) { p.bot_.post = this.post(p); foe = undefined; }
        const inp = p.bot_.think(p.plane, foe ? { p: foe.plane!.p, v: foe.plane!.v, q: foe.plane!.q, dead: false } : null, this.terrain, p.lock, this.missiles.some((m) => m.to === p.id && !m.lost), TICK, this.players.some((q) => !q.bot && q.last.m >= 4));
        if (p.plane.pw === 0 && foe && this.wants(p, foe)) inp.f |= F.POWER; this.fly(p, inp); if (!p.plane.dead) this.fly(p, inp);
      } else {
        let n = p.queue.length > 9 ? 3 : 2;
        while (n-- > 0 && !p.plane.dead) {
          const q = p.queue.shift();
          if (q) { p.starve = 0; p.ack = q.seq; p.last = q; this.fly(p, q); this.act(p, q); }
          else if (p.on && p.starve < 4) { p.starve++; break; } // late packet: wait a moment, which also deepens the buffer
          else { this.fly(p, p.on ? { ...p.last, f: p.last.f & ~(F.FIRE | F.EJECT) } : { ...idle(), m: 0, p: 8 }); }
        }
      }
      if (p.plane.dead) continue;
      p.hist.push({ k: this.k, p: [...p.plane.p] }); if (p.hist.length > 20) p.hist.shift();
      if (p.bot_) this.act(p, { ...p.last });
      this.combat(p);
    }
    this.collide(); this.move(false); if (this.traffic) this.base(this.traffic);
  }

  /** the jets of the air base, and what happens when somebody runs into one */
  private base(T: Traffic) {
    T.tick(TICK, this.players.filter((p) => p.plane && !p.plane.dead).map((p) => ({ p: p.plane!.p, v: p.plane!.v, ground: p.plane!.ground }))); for (const [say, id] of T.calls) this.events.push({ e: 'tower', say, id }); T.calls = [];
    for (const p of this.players) { const s = p.plane; if (!s || s.dead || p.bumpT > this.k) continue; for (const j of T.jets) { const q = j.plane; if (q.dead || Math.abs(q.p[0] - s.p[0]) > 60 || Math.abs(q.p[2] - s.p[2]) > 60) continue; const d = sub(s.p, q.p), D = len(d), rv = len(sub(s.v, q.v)); if (D > RULES.touch) continue;
      if (s.ground && q.ground && rv < 14) { const n: V3 = [d[0] / (D || 1), 0, d[2] / (D || 1)]; s.v = mul(n, 1.5); s.p = mad(s.p, n, 0.6); if (rv > 1.5) { p.bumpT = this.k + 45; s.hp -= 4 + rv; this.events.push({ e: 'bump', a: p.id, b: j.id, p: r1(mad(q.p, d, 0.5)), v: Math.round(rv) }); if (s.hp <= 0) this.down(p, 'ram'); } }
      else { p.bumpT = this.k + 45; this.events.push({ e: 'bump', a: p.id, b: j.id, p: r1(s.p), v: Math.round(rv) }, { e: 'down', id: j.id, by: 0, how: 'ram', p: r1(q.p) }); T.wreck(j.id); this.down(p, 'ram'); } break; } }
  }
  /** Aircraft that touch: a scrape costs armour and control for a moment, a real collision destroys both. */
  private collide() {
    const L = this.players; for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) {
      const a = L[i], b = L[j], s = a.plane, q = b.plane; if (!s || !q || s.dead || q.dead || (s.ground && q.ground) || a.safe > 0 || b.safe > 0 || a.bumpT > this.k || b.bumpT > this.k || (this.teams && a.team === b.team && a.bot && b.bot)) continue;
      const rv = sub(s.v, q.v), d1 = sub(s.p, q.p); if (len(d1) > 60) continue; const d0 = mad(d1, rv, -TICK), dd = sub(d1, d0), u = clamp(-dot(d0, dd) / (dot(dd, dd) || 1), 0, 1), c = mad(d0, dd, u), D = len(c); if (D > RULES.touch) continue; // closest approach within this tick
      const hit = len(rv), at: V3 = mad(q.p, d1, 0.5), n: V3 = D > 0.5 ? [c[0] / D, c[1] / D, c[2] / D] : [0, 1, 0]; a.bumpT = b.bumpT = this.k + 45; this.events.push({ e: 'bump', a: a.id, b: b.id, p: r1(at), v: Math.round(hit) });
      for (const [p, o, k] of [[a, b, 1], [b, a, -1]] as const) { const w = p.plane!; w.v = mad(w.v, n, 9 * k); w.p = mad(w.p, n, 1.5 * k); w.hp -= hit > RULES.ram ? 200 : (24 + hit * 0.34) / this.spec(p).armor; if (w.hp <= 0) this.down(p, 'ram'); else { p.out = RULES.spin; this.events.push({ e: 'hit', by: 0, id: p.id, hp: Math.round(w.hp), p: r1(w.p) }); } void o; }
      if (this.phase !== 'live') return;
    }
  }

  /** who a computer pilot goes after: close ones first, spread over the enemy, and it sticks with a choice for a while */
  private prey(p: Player): Player | undefined {
    const ok = (q: Player | undefined): q is Player => !!q && this.foes(p, q) && !!q.plane && !q.plane.dead && !q.plane.ground; if (!this.teams) return this.players.find(ok);
    p.tgtT -= TICK; const now = this.get(p.tgt); if (ok(now) && p.tgtT > 0) return now; let best = 1e9, t: Player | undefined;
    for (const q of this.players) if (ok(q)) { const crowd = this.players.filter((o) => o !== p && o.bot && o.team === p.team && o.tgt === q.id).length, d = len(sub(q.plane!.p, p.plane!.p)) + crowd * 1500 - (q === now ? 500 : 0) - (p.hurtBy === q.id && this.k * TICK - p.hurtAt < 5 ? 1200 : 0); if (d < best) { best = d; t = q; } } p.tgt = t?.id ?? 0; p.tgtT = 3 + Math.random() * 3; return t;
  }
  private fly(p: Player, inp: Input) {
    if (p.out > 0) { p.out = Math.max(0, p.out - DT); inp = spun(inp, p.id); }
    const s = p.plane!, man = s.man, pw = s.pw; p.last = inp;
    const hit: Impact = step(s, inp, this.terrain, this.settings.weather === 'storm' ? 1 : this.settings.weather === 'overcast' ? 0.35 : 0.12);
    if (s.pw > 0 && pw === 0) this.power(p);
    if (s.man && !man) for (const m of this.missiles) if (m.to === p.id && !m.lost && len(sub(m.p, s.p)) < 1300 && Math.random() < 0.6) m.lost = true; // a well-timed trick shakes a missile
    if (!s.ground) p.leftGround = true;
    if (hit) { if (hit.kind === 'crash') this.down(p, 'crash'); else { this.events.push({ e: 'touch', id: p.id, vs: Math.round(hit.vs * 10) / 10 }); if (hit.kind === 'belly' && p.leftGround) { s.hp -= 35; if (s.hp <= 0) this.down(p, 'crash'); } } }
  }
  /** a special ability begins; what lasts longer than a moment asks using() where it matters */
  private power(p: Player) {
    const s = p.plane!, J = this.spec(p); this.events.push({ e: 'power', id: p.id }); const shake = () => { for (const m of this.missiles) if (m.to === p.id && !m.lost) { m.lost = true; this.events.push({ e: 'decoy', id: p.id, by: m.by }); } };
    if (J.power === 'ghost') shake(); else if (J.power === 'storm') { shake(); p.flares = J.flares; p.flrT = 0; p.salvo = 3; p.salvoT = 0; } else if (J.power === 'volley') { p.mis = this.settings.mode === 'free' ? p.mis : J.missiles; p.rl = p.misT = 0; } void s;
  }
  /** would a computer pilot use the ability now? */
  private wants(p: Player, foe: Player) {
    const s = p.plane!, R = len(sub(foe.plane!.p, s.p)), hot = this.missiles.some((m) => m.to === p.id && !m.lost), lucky = Math.random() < 0.012 + 0.012 * this.settings.bot; if (!lucky) return false;
    switch (this.spec(p).power) { case 'surge': return R > 1500 || hot; case 'carve': return R < 1200; case 'volley': return p.mis < 2 && R < 4000; case 'focus': return R < 900; case 'storm': return hot; case 'ghost': return hot; case 'repair': return s.hp < 55; }
  }
  /** air superiority: flying through a zone takes it, unless an enemy is in there too. True when the match is over. */
  private hold() {
    const Z = zonesOf(this.terrain); Z.forEach((z, i) => { const inside = this.players.filter((p) => p.plane && !p.plane.dead && len(sub(p.plane.p, z)) < ZONE.r), p = inside.find((q) => q.team !== this.zones[i]); if (p && inside.every((q) => q.team === p.team)) { this.zones[i] = p.team; p.cap = (p.cap ?? 0) + 1; this.events.push({ e: 'zone', z: i, team: p.team, id: p.id }); this.dirty = true; } });
    for (const t of [1, 2]) { this.pts[t - 1] = Math.min(this.settings.score, this.pts[t - 1] + ZONE.pay[this.zones.filter((o) => o === t).length] * TICK); this.scores[t - 1] = Math.floor(this.pts[t - 1] + 1e-6); }
    if (Math.max(...this.scores) >= this.settings.score) { this.finish(); return true; } return false;
  }
  /** where a computer pilot goes when nobody is near: a zone his side does not hold, spread over the zones */
  private post(p: Player): V3 { const Z = zonesOf(this.terrain), open = Z.map((_, i) => i).filter((i) => this.zones[i] !== p.team), l = open.length ? open : [0, 1, 2], near = [...l].sort((a, b) => len(sub(Z[a], p.plane!.p)) - len(sub(Z[b], p.plane!.p))); return Z[p.id % 2 ? near[0] : l[(p.id >> 1) % l.length]]; }
  /** elimination: a round ends when one side has nobody left in the air. True when the match is over. */
  private lives() {
    if (this.roundT > 0) { this.roundT -= TICK; if (this.roundT > 0) return false; if (Math.max(...this.scores) >= this.settings.score) { this.finish(); return true; } this.round++; this.missiles = []; this.bullets = []; this.flares = []; this.left = this.settings.minutes * 60; for (const p of this.players) this.spawn(p, true); this.dirty = true; return false; }
    const n = [1, 2].map((t) => this.players.filter((p) => p.team === t && p.plane && !p.plane.dead).length); if (!n[0] || !n[1]) this.endRound(); return false;
  }
  private endRound() { const v = [1, 2].map((t) => this.players.filter((p) => p.team === t && p.plane && !p.plane.dead).reduce((a, p) => a + 1000 + p.plane!.hp, 0)), win = v[0] === v[1] ? 0 : v[0] > v[1] ? 1 : 2; if (win) this.scores[win - 1]++; this.roundT = 4.5; this.events.push({ e: 'round', win, n: this.round }); this.dirty = true; }
  /** edge-triggered buttons */
  private act(p: Player, q: Input) {
    const e = q.f & ~p.prevF; p.prevF = q.f; const s = p.plane; if (!s || s.dead) return;
    if (e & F.EJECT) { s.eject = true; this.down(p, 'eject'); return; }
    if (e & F.FLARE && p.flares > 0 && p.flareCd <= 0) { p.flares--; p.salvo = 3; p.salvoT = 0; p.flareCd = 0.7; this.events.push({ e: 'flare', id: p.id }); }
    if (e & F.RELOAD) this.reload(p);
    if (e & F.MISSILE && this.settings.mode !== 'free' && p.mis > 0 && p.rl <= 0 && p.lock >= 1 && p.lockTo) {
      p.mis--; const m: Missile = { id: this.nid++, by: p.id, to: p.lockTo, p: add(s.p, rot(s.q, [p.mis % 2 ? 4.7 : -4.7, 0, -1])), v: add(s.v, rot(s.q, [0, 0, -45])), t: 0, lost: false, flare: 0, tm: p.team };
      this.missiles.push(m); this.events.push({ e: 'launch', by: p.id, to: p.lockTo, m: m.id }); p.lock = 0.35;
    }
    if (e & F.NEXT) { p.lock = 0; const c = this.players.filter((o) => this.foes(p, o) && (!this.teams || this.cone(p, o) > 0) && o.plane && !o.plane.dead); if (c.length) { const i = c.findIndex((o) => o.id === p.lockTo); p.lockTo = c[(i + 1) % c.length].id; } }
  }

  /** swap in a full load: quicker than waiting, but no missiles until it is done */
  private reload(p: Player) { const J = this.spec(p), armed = this.settings.mode !== 'free', mis = armed ? p.mis : J.missiles; if (p.rl > 0 || (mis >= J.missiles && p.flares >= J.flares)) return; p.rlMax = p.rl = reloadTime(mis, p.flares, this.craft(p)); p.lock = 0; }
  /** three pairs of flares fan out over a third of a second; each pair gives incoming seekers something hotter to look at */
  private dispense(p: Player) {
    const s = p.plane!; if (p.salvo <= 0 || (p.salvoT -= TICK) > 0) return; const n = 3 - p.salvo--; p.salvoT = 0.13;
    for (const sgn of [-1, 1]) this.flares.push({ id: this.nid++, by: p.id, p: add(s.p, rot(s.q, [sgn * 0.9, -0.5, 3])), v: add(s.v, rot(s.q, flareKick(n, sgn))), t: 0 });
    for (const m of this.missiles) if (m.to === p.id && !m.lost) { const R = len(sub(m.p, s.p)), c = R < 1500 ? 0.34 : R < 2600 ? 0.2 : 0; if (Math.random() < c || (!p.bot && misEta(m.p, m.v, s.p, s.v) <= RULES.save)) { m.lost = true; m.off = p.id; m.flare = this.flares[this.flares.length - 1].id; this.events.push({ e: 'decoy', id: p.id, by: m.by }); } }
  }

  /** how well o sits in p's radar cone (cosine of the angle), or -1 */
  private cone(p: Player, o: Player | undefined) { const s = p.plane!; if (!o?.plane || o.plane.dead || o.plane.ground || o.safe > 0 || using(o.plane, 'ghost')) return -1; const fw = rot(s.q, [0, 0, -1]), r = sub(o.plane.p, s.p), R = len(r), c = dot(r, fw) / (R || 1); return R < RULES.lockRange && R > 150 && c > RULES.lockCone && this.clear(s.p, o.plane.p) ? c : -1; }
  private combat(p: Player) {
    const J = this.spec(p), s = p.plane!, fw = rot(s.q, [0, 0, -1]), armed = this.settings.mode !== 'free';
    // seeker
    const inCone = (o: Player | undefined) => this.cone(p, o); if (p.safe > 0) p.safe = p.last.f & F.FIRE ? 0 : p.safe - TICK;
    let t = this.get(p.lockTo), cc = inCone(t); if (t && cc > 0 && this.teams && Math.acos(cc) > 0.12) for (const o of this.players) if (o !== t && this.foes(p, o)) { const c = inCone(o); if (c > 0 && Math.acos(c) < Math.acos(cc) * 0.35) { cc = -1; break; } } /* pointing the nose at somebody else changes the target */
    if (cc < 0) { t = undefined; let best = 0; for (const o of this.players) if (this.foes(p, o)) { const c = inCone(o); if (c > best) { best = c; t = o; } } if (t) { if (t.id !== p.lockTo) p.lock = 0; p.lockTo = t.id; } }
    if (t && armed && p.mis > 0 && p.rl <= 0) p.lock = Math.min(1, p.lock + (TICK / RULES.lockTime) * J.lock * (using(s, 'volley') ? 2.6 : 1)); else { p.lock = Math.max(0, p.lock - TICK * 2); if (p.lock === 0 && !t) p.lockTo = 0; }
    // spares arrive one by one; a full reload brings everything at once
    p.flareCd -= TICK; this.dispense(p); if (p.bot && armed && p.rl <= 0 && p.mis === 0) this.reload(p);
    if (p.rl > 0) { p.rl -= TICK; if (p.rl <= 0) { p.rl = 0; p.mis = armed ? J.missiles : p.mis; p.flares = J.flares; p.misT = p.flrT = 0; } }
    else { if (armed && p.mis < J.missiles) { p.misT += TICK / (RULES.reload * J.reload); if (p.misT >= 1) { p.misT = 0; p.mis++; } } else p.misT = 0; if (p.flares < J.flares) { p.flrT += TICK / RULES.flareReload; if (p.flrT >= 1) { p.flrT = 0; p.flares++; } } else p.flrT = 0; }
    if (armed && !(p.last.f & F.FIRE) && !s.dead) p.ammo = Math.min(RULES.ammo, p.ammo + 2); // the gun never runs dry for good, it only needs to cool
    // cannon
    p.gunT = Math.max(0, p.gunT - 1);
    if (armed && p.last.f & F.FIRE && p.ammo > 0 && !s.ground) {
      if (!using(s, 'focus')) p.ammo--; const sprd = 0.0022, d = norm(add(fw, [(Math.random() - 0.5) * sprd, (Math.random() - 0.5) * sprd, (Math.random() - 0.5) * sprd]));
      const o = add(s.p, rot(s.q, [0.3, -0.75, -3.6])), v = add(s.v, mul(d, RULES.gunSpeed));
      this.bullets.push({ by: p.id, p: o, v, t: 0, lag: p.bot ? 0 : clamp(this.k - p.view, 0, 11), tm: p.team });
      if (this.k % 2 === 0) this.events.push({ e: 'fire', id: p.id, p: r1(o), d: r1(v, 1), n: 2 });
    }
    // combat zone
    const out = armed && Math.hypot(s.p[0], s.p[2]) > RULES.zone; p.oob = out ? p.oob + TICK : 0; if (p.oob > 15) this.down(p, 'zone');
    if (using(s, 'repair')) s.hp = Math.min(100, s.hp + TICK * 11);
    if (this.settings.regen && s.hp < 100 && this.k * TICK - p.hurtAt > 10) s.hp = Math.min(100, s.hp + TICK * 4);
  }
  private shooterHot(id: number) { const s = this.get(id)?.plane; return !!s && using(s, 'focus'); }
  private clear(a: V3, b: V3) { for (let i = 1; i < 12; i++) { const t = i / 12; if (this.terrain.height(a[0] + (b[0] - a[0]) * t, a[2] + (b[2] - a[2]) * t) > a[1] + (b[1] - a[1]) * t) return false; } return true; }

  private move(quiet: boolean) {
    const dt = TICK;
    for (const b of this.bullets) {
      b.t += dt; const n = mad(b.v, [0, -9.81, 0], dt * 0.5), p1 = mad(b.p, n, dt); b.v = mad(b.v, [0, -9.81, 0], dt);
      if (!quiet) for (const o of this.players) {
        if (o.id === b.by || !o.plane || o.plane.dead || (b.tm && o.team === b.tm)) continue;
        const h = o.hist.length ? o.hist[Math.max(0, o.hist.length - 1 - b.lag)] : null, c = h ? h.p : o.plane.p; // rewind to what the shooter saw
        const d = sub(p1, b.p), m = sub(c, b.p), u = clamp(dot(m, d) / dot(d, d), 0, 1), q = sub(mad(b.p, d, u), c);
        const l = rot([-o.plane.q[0], -o.plane.q[1], -o.plane.q[2], o.plane.q[3]], q);
        if ((l[0] / 8.5) ** 2 + (l[1] / 5) ** 2 + (l[2] / 10) ** 2 < 1) { b.t = 99; this.hurt(o, RULES.gunDmg * this.spec(this.get(b.by)).gun * (this.shooterHot(b.by) ? 1.75 : 1), b.by, 'gun', add(c, q)); break; }
      }
      b.p = p1; if (p1[1] < this.terrain.height(p1[0], p1[2])) b.t = 99;
    }
    this.bullets = this.bullets.filter((b) => b.t < RULES.gunLife);
    for (const f of this.flares) { f.t += dt; flareStep(f, dt); }
    this.flares = this.flares.filter((f) => f.t < 4);
    for (const m of this.missiles) {
      m.t += dt; const o = this.get(m.to), tgt = m.lost ? this.flares.find((f) => f.id === m.flare) : o?.plane && !o.plane.dead ? o.plane : null;
      const sp = len(m.v), dirn = mul(m.v, 1 / sp); let acc: V3 = [0, 0, 0];
      if (tgt && m.t > 0.25) {
        const r = sub(tgt.p, m.p), R = len(r), vr = sub(tgt.v, m.v), om = mul(cross(r, vr), 1 / (R * R + 1)), cl = -dot(r, vr) / (R || 1);
        if (dot(r, dirn) / (R || 1) < 0.35) m.lost = m.lost || true; else { acc = mul(cross(om, dirn), 3.6 * Math.max(cl, 200)); const a = len(acc), mx = 560 * clamp(sp / 600, 0.4, 1); if (a > mx) acc = mul(acc, mx / a); }
      }
      const th = m.t < 3.2 ? 210 : -38 - sp * sp * 0.00006;
      const v1 = mad(mad(m.v, acc, dt), dirn, th * dt), p1 = mad(m.p, v1, dt); let boom = -1;
      if (!quiet) for (const q of this.players) if (q.plane && !q.plane.dead && q.id !== m.off && (q.id !== m.by || m.t > 1.5) && !(m.tm && q.team === m.tm)) { const d = sub(p1, m.p), c = sub(q.plane.p, m.p), u = clamp(dot(c, d) / dot(d, d), 0, 1); if (len(sub(mad(m.p, d, u), q.plane.p)) < 15) { boom = q.id; m.p = mad(m.p, d, u); break; } }
      if (boom < 0) { m.p = p1; m.v = v1; if (p1[1] < this.terrain.height(p1[0], p1[2]) || m.t > RULES.misLife || (m.off && tgt && len(sub(tgt.p, p1)) < 14)) boom = 0; }
      if (boom >= 0) { m.t = 99; this.events.push({ e: 'boom', m: m.id, p: r1(m.p), hit: boom }); const q = this.get(boom); if (q) this.hurt(q, RULES.misDmg, m.by, 'missile', m.p); }
    }
    this.missiles = this.missiles.filter((m) => m.t < 50);
  }

  private hurt(o: Player, dmg: number, by: number, how: 'gun' | 'missile', at: V3) {
    const s = o.plane!; if (s.dead || this.phase !== 'live' || o.safe > 0) return; dmg /= this.spec(o).armor; const real = Math.min(dmg, s.hp); s.hp -= dmg; o.hurtBy = by; o.hurtAt = this.k * TICK; const a = this.get(by); if (a && a !== o) { a.dmg += Math.round(real); o.harm.set(by, (o.harm.get(by) ?? 0) + real); }
    this.events.push({ e: 'hit', by, id: o.id, hp: Math.max(0, Math.round(s.hp)), p: r1(at) }); if (s.hp <= 0) this.down(o, how); else if (how === 'missile' && s.hp < 45) o.out = Math.max(o.out, 1.5); // a missile that does not kill still knocks the jet out of control
  }
  private down(o: Player, how: 'gun' | 'missile' | 'crash' | 'eject' | 'zone' | 'ram') {
    const s = o.plane!; if (s.dead) return; s.dead = true; s.hp = 0; o.respawn = this.teams ? RULES.teamRespawn : RULES.respawn; o.d++; o.lock = o.rl = o.salvo = 0;
    const by = o.hurtBy && this.k * TICK - o.hurtAt < 12 ? o.hurtBy : 0, a = this.get(by); if (a && a !== o) { a.k++; if (this.teams) { if (this.rule === 'kills') this.scores[a.team - 1]++; for (const [id, d] of o.harm) if (id !== by && d >= 25) { const h = this.get(id); if (h) h.as++; } } }
    this.events.push({ e: 'down', id: o.id, by: a && a !== o ? by : 0, how, p: r1(s.p) }); this.dirty = true;
    if (this.teams ? this.rule === 'kills' && Math.max(...this.scores) >= this.settings.score : a && this.settings.mode !== 'free' && a.k >= this.settings.score) this.finish();
  }

  snapshot(): Snap {
    return {
      t: 's', k: this.k, l: Math.max(0, Math.round(this.left * 10) / 10),
      p: this.players.filter((p) => p.plane).map((p) => {
        const th = (this.players.some((q) => q !== p && q.lockTo === p.id && q.lock > 0.05) ? 1 : 0) | (this.players.some((q) => q !== p && q.lockTo === p.id && q.lock >= 1) ? 2 : 0) | (this.missiles.some((m) => m.to === p.id && !m.lost) ? 4 : 0);
        return [p.id, p.ack, p.ammo, p.mis, p.flares, p.lockTo, Math.round(p.lock * 100) / 100, th, Math.max(0, Math.round(p.respawn * 10) / 10), Math.round(p.oob * 10) / 10, Math.round(p.misT * 100) / 100, Math.round(p.flrT * 100) / 100, p.rl > 0 ? Math.max(0.01, Math.round((1 - p.rl / p.rlMax) * 100) / 100) : 0, Math.round(p.out * 100) / 100, ...packPlane(p.plane!)];
      }),
      m: this.missiles.map((m) => [m.id, m.by, m.lost ? 0 : m.to, ...r1(m.p), ...r1(m.v)]), f: this.flares.map((f) => [f.id, ...r1(f.p), f.by]), ...(this.rule === 'zones' ? { z: [...this.zones, ...this.scores] } : {}), ...(this.traffic && (this.k % 2 === 0 || this.humans().length < 2) ? { b: this.traffic.rows() } : {}),
    };
  }
}
export { DT, clonePlane };
