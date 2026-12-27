// Authoritative match simulation. The online server runs it for real rooms; solo modes run the same class in the browser.
import { Bot } from './ai.js';
import { DT, F, Impact, Input, Plane, clonePlane, newPlane, packPlane, step } from './flight.js';
import { Q4, V3, add, clamp, cross, dot, len, mad, mul, norm, qheading, rot, sub } from './math.js';
import { GameEvent, Phase, PlayerInfo, RoomInfo, Settings, Snap, TICK, cleanSettings } from './protocol.js';
import { BASE, Terrain } from './terrain.js';
import { JETS, jetOf } from './jets.js';

/** seconds a full reload keeps the missiles offline */
export const reloadTime = (mis: number, flares: number, jet = 0) => { const J = jetOf(jet); return (2 + 1.25 * Math.min(4, J.missiles - mis) + (flares < J.flares ? 1 : 0)) * J.reload; };
export const RULES = { ammo: 200, reload: 10, flareReload: 8, gunRate: 3, gunSpeed: 1080, gunLife: 1.25, gunDmg: 6, lockTime: 1, lockRange: 4500, lockCone: Math.cos(0.33), misLife: 9.5, misDmg: 62, zone: 15000, respawn: 3 };
/** Ejection velocity of flare pair n (0..2) in the aircraft frame. The browser uses the same numbers to show its own flares at once. */
export const flareKick = (n: number, side: number): V3 => [side * [30, 40, 27][n], [-20, 1, 19][n], -28];
export function flareStep(f: { p: V3; v: V3; t: number }, dt: number) { const v = len(f.v); f.v = mad(mul(f.v, Math.max(0, 1 - (0.08 + v * 0.0009) * dt)), [0, -9.81, 0], dt); f.p = mad(f.p, f.v, dt); }
interface Hist { k: number; p: V3 }
interface Missile { id: number; by: number; to: number; p: V3; v: V3; t: number; lost: boolean; flare: number }
interface Bullet { by: number; p: V3; v: V3; t: number; lag: number }
interface Flare { id: number; by: number; p: V3; v: V3; t: number }

export interface Player extends PlayerInfo {
  plane: Plane | null; queue: Input[]; last: Input; ack: number; bucket: number; view: number;
  ammo: number; mis: number; flares: number; misT: number; flrT: number; rl: number; rlMax: number; salvo: number; salvoT: number; flareCd: number; gunT: number; lock: number; lockTo: number; respawn: number; oob: number; prevF: number;
  hist: Hist[]; starve: number; hurtBy: number; hurtAt: number; bot_: Bot | null; gone: number; leftGround: boolean;
}
const idle = (): Input => ({ seq: 0, p: 0, r: 0, y: 0, t: 75, f: 0, m: 1 });
const r1 = (v: V3, k = 10) => v.map((x) => Math.round(x * k) / k);

export class Room {
  players: Player[] = []; phase: Phase = 'lobby'; k = 0; left = 0; events: GameEvent[] = []; settings: Settings; dirty = true;
  missiles: Missile[] = []; bullets: Bullet[] = []; flares: Flare[] = []; private nid = 1; private pid = 1; max: number;
  constructor(public code: string, public terrain: Terrain, s: Partial<Settings> = {}) { this.settings = cleanSettings(s); this.max = this.settings.mode === 'duel' ? 2 : this.settings.mode === 'free' ? 8 : 2; }

  info(): RoomInfo { return { code: this.code, phase: this.phase, settings: this.settings, max: this.max, players: this.players.map(({ id, name, ready, host, bot, on, skin, jet, k, d, dmg, ping }) => ({ id, name, ready, host, bot, on, skin, jet, k, d, dmg, ping })) }; }
  get(id: number) { return this.players.find((p) => p.id === id); }

  addPlayer(name: string, bot = false): Player | null {
    if (this.players.length >= this.max) return null;
    const used = this.players.map((p) => p.skin); let skin = 0; while (used.includes(skin)) skin++;
    const p: Player = {
      id: this.pid++, name, ready: bot, host: !this.players.some((q) => q.host), bot, on: true, skin: skin % 4, jet: bot ? (this.settings.foe >= 0 ? this.settings.foe : Math.floor(Math.random() * JETS.length)) : 0, k: 0, d: 0, dmg: 0, ping: 0, plane: null, queue: [], last: idle(), ack: 0, bucket: 20, view: 0,
      ammo: 0, mis: 0, flares: 0, misT: 0, flrT: 0, rl: 0, rlMax: 0, salvo: 0, salvoT: 0, flareCd: 0, gunT: 0, lock: 0, lockTo: 0, respawn: 0, oob: 0, prevF: 0, hist: [], starve: 0, hurtBy: 0, hurtAt: -1e9, bot_: bot ? new Bot(this.settings.bot) : null, gone: 0, leftGround: false,
    };
    if (bot) p.host = false;
    this.players.push(p); this.dirty = true;
    if (this.settings.mode === 'free' && this.phase === 'live') this.spawn(p);
    return p;
  }
  remove(id: number) {
    const i = this.players.findIndex((p) => p.id === id); if (i < 0) return; const [p] = this.players.splice(i, 1);
    if (p.host) { const n = this.players.find((q) => !q.bot); if (n) n.host = true; }
    this.dirty = true; if (this.settings.mode === 'duel' && this.phase !== 'lobby') { if (this.phase === 'live' || this.phase === 'count') this.finish(); }
  }
  setPhase(ph: Phase, win?: number) { this.phase = ph; this.dirty = true; this.events.push({ e: 'phase', phase: ph, win }); }
  start() {
    if (this.terrain.map !== this.settings.map) return; // still loading the ground
    if (this.phase !== 'lobby' && this.phase !== 'end') return;
    for (const p of this.players) { p.k = p.d = p.dmg = 0; if (p.bot && this.settings.foe < 0) p.jet = Math.floor(Math.random() * JETS.length); p.ready = p.bot; this.spawn(p, true); }
    this.missiles = []; this.bullets = []; this.flares = [];
    this.left = this.settings.mode === 'free' ? 0 : 4; this.setPhase(this.settings.mode === 'free' ? 'live' : 'count');
  }
  finish() {
    const s = [...this.players].sort((a, b) => b.k - a.k || a.d - b.d), tie = s.length > 1 && s[0].k === s[1].k && s[0].d === s[1].d;
    this.setPhase('end', this.players.length < 2 ? this.players[0]?.id ?? 0 : tie ? 0 : s[0]?.id ?? 0); for (const p of this.players) p.ready = p.bot;
  }

  spawn(p: Player, opening = false) {
    const i = Math.max(0, this.players.indexOf(p)), foe = this.players.find((q) => q !== p && q.plane && !q.plane.dead);
    let pos: V3, q: Q4, sp = 210;
    if (this.settings.start === 'runway' && (opening || this.settings.mode === 'free')) {
      pos = [BASE.x + (i % 2 ? 11 : -11), BASE.alt + 1.92, BASE.z + BASE.half - 120 + Math.floor(i / 2) * 40]; q = qheading(0); sp = 0;
    } else if (opening || !foe) {
      const side = i % 2 ? -1 : 1; pos = [600 + (i >> 1) * 80, 3300, side * 2300]; q = qheading(side > 0 ? 0 : 180);
    } else { // respawn on the far side of the opponent, facing in
      const c: V3 = [500, 0, 0], a = norm([c[0] - foe.plane!.p[0] + 1, 0, c[2] - foe.plane!.p[2] + 1]); const x = clamp(foe.plane!.p[0] + a[0] * 2700, -9000, 9000), z = clamp(foe.plane!.p[2] + a[2] * 2700, -9000, 9000);
      let hi = 0; for (let k = 0; k < 7; k++) hi = Math.max(hi, this.terrain.height(x - a[0] * k * 500, z - a[2] * k * 500)); pos = [x, Math.max(3000, hi + 700), z]; q = qheading((Math.atan2(-a[0], a[2]) * 180) / Math.PI);
    }
    const J = jetOf(p.jet); p.plane = newPlane(pos, q, sp, sp === 0, p.jet); p.ammo = RULES.ammo; p.mis = J.missiles; p.flares = J.flares; p.misT = p.flrT = p.rl = p.salvo = p.flareCd = 0; p.lock = 0; p.lockTo = 0; p.respawn = 0; p.oob = 0; p.hist = []; p.hurtBy = 0; p.queue = []; p.leftGround = false;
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
    if (this.settings.mode !== 'free') { this.left -= TICK; if (this.left <= 0) { this.finish(); return; } }

    for (const p of this.players) {
      if (!p.plane) continue;
      if (p.plane.dead) { if (p.queue.length) { const l = p.queue[p.queue.length - 1]; p.ack = l.seq; p.queue = []; p.last = l; p.prevF = l.f; } p.respawn -= TICK; if (p.respawn <= 0) this.spawn(p); continue; }
      if (p.bot_) {
        const foe = this.players.find((q) => q !== p && q.plane && !q.plane.dead && !q.plane.ground);
        const inp = p.bot_.think(p.plane, foe ? { p: foe.plane!.p, v: foe.plane!.v, q: foe.plane!.q, dead: false } : null, this.terrain, p.lock, this.missiles.some((m) => m.to === p.id && !m.lost), TICK, this.players.some((q) => !q.bot && q.last.m >= 4));
        this.fly(p, inp); if (!p.plane.dead) this.fly(p, inp);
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
    this.move(false);
  }

  private fly(p: Player, inp: Input) {
    const s = p.plane!, man = s.man; p.last = inp;
    const hit: Impact = step(s, inp, this.terrain, this.settings.weather === 'storm' ? 1 : this.settings.weather === 'overcast' ? 0.35 : 0.12);
    if (s.man && !man) for (const m of this.missiles) if (m.to === p.id && !m.lost && len(sub(m.p, s.p)) < 1300 && Math.random() < 0.6) m.lost = true; // a well-timed trick shakes a missile
    if (!s.ground) p.leftGround = true;
    if (hit) { if (hit.kind === 'crash') this.down(p, 'crash'); else { this.events.push({ e: 'touch', id: p.id, vs: Math.round(hit.vs * 10) / 10 }); if (hit.kind === 'belly' && p.leftGround) { s.hp -= 35; if (s.hp <= 0) this.down(p, 'crash'); } } }
  }
  /** edge-triggered buttons */
  private act(p: Player, q: Input) {
    const e = q.f & ~p.prevF; p.prevF = q.f; const s = p.plane; if (!s || s.dead) return;
    if (e & F.EJECT) { s.eject = true; this.down(p, 'eject'); return; }
    if (e & F.FLARE && p.flares > 0 && p.flareCd <= 0) { p.flares--; p.salvo = 3; p.salvoT = 0; p.flareCd = 0.7; this.events.push({ e: 'flare', id: p.id }); }
    if (e & F.RELOAD) this.reload(p);
    if (e & F.MISSILE && this.settings.mode !== 'free' && p.mis > 0 && p.rl <= 0 && p.lock >= 1 && p.lockTo) {
      p.mis--; const m: Missile = { id: this.nid++, by: p.id, to: p.lockTo, p: add(s.p, rot(s.q, [p.mis % 2 ? 4.7 : -4.7, 0, -1])), v: add(s.v, rot(s.q, [0, 0, -45])), t: 0, lost: false, flare: 0 };
      this.missiles.push(m); this.events.push({ e: 'launch', by: p.id, to: p.lockTo, m: m.id }); p.lock = 0.35;
    }
    if (e & F.NEXT) { p.lock = 0; const c = this.players.filter((o) => o !== p && o.plane && !o.plane.dead); if (c.length) { const i = c.findIndex((o) => o.id === p.lockTo); p.lockTo = c[(i + 1) % c.length].id; } }
  }

  /** swap in a full load: quicker than waiting, but no missiles until it is done */
  private reload(p: Player) { const J = jetOf(p.jet), armed = this.settings.mode !== 'free', mis = armed ? p.mis : J.missiles; if (p.rl > 0 || (mis >= J.missiles && p.flares >= J.flares)) return; p.rlMax = p.rl = reloadTime(mis, p.flares, p.jet); p.lock = 0; }
  /** three pairs of flares fan out over a third of a second; each pair gives incoming seekers something hotter to look at */
  private dispense(p: Player) {
    const s = p.plane!; if (p.salvo <= 0 || (p.salvoT -= TICK) > 0) return; const n = 3 - p.salvo--; p.salvoT = 0.13;
    for (const sgn of [-1, 1]) this.flares.push({ id: this.nid++, by: p.id, p: add(s.p, rot(s.q, [sgn * 0.9, -0.5, 3])), v: add(s.v, rot(s.q, flareKick(n, sgn))), t: 0 });
    for (const m of this.missiles) if (m.to === p.id && !m.lost) { const R = len(sub(m.p, s.p)), c = R < 1500 ? 0.34 : R < 2600 ? 0.2 : 0; if (Math.random() < c) { m.lost = true; m.flare = this.flares[this.flares.length - 1].id; this.events.push({ e: 'decoy', id: p.id, by: m.by }); } }
  }

  private combat(p: Player) {
    const J = jetOf(p.jet), s = p.plane!, fw = rot(s.q, [0, 0, -1]), armed = this.settings.mode !== 'free';
    // seeker
    const inCone = (o: Player | undefined) => { if (!o?.plane || o.plane.dead || o.plane.ground) return -1; const r = sub(o.plane.p, s.p), R = len(r), c = dot(r, fw) / (R || 1); return R < RULES.lockRange && R > 150 && c > RULES.lockCone && this.clear(s.p, o.plane.p) ? c : -1; };
    let t = this.get(p.lockTo); if (inCone(t) < 0) { t = undefined; let best = 0; for (const o of this.players) if (o !== p) { const c = inCone(o); if (c > best) { best = c; t = o; } } if (t) { if (t.id !== p.lockTo) p.lock = 0; p.lockTo = t.id; } }
    if (t && armed && p.mis > 0 && p.rl <= 0) p.lock = Math.min(1, p.lock + (TICK / RULES.lockTime) * J.lock); else { p.lock = Math.max(0, p.lock - TICK * 2); if (p.lock === 0 && !t) p.lockTo = 0; }
    // spares arrive one by one; a full reload brings everything at once
    p.flareCd -= TICK; this.dispense(p); if (p.bot && armed && p.rl <= 0 && p.mis === 0) this.reload(p);
    if (p.rl > 0) { p.rl -= TICK; if (p.rl <= 0) { p.rl = 0; p.mis = armed ? J.missiles : p.mis; p.flares = J.flares; p.misT = p.flrT = 0; } }
    else { if (armed && p.mis < J.missiles) { p.misT += TICK / (RULES.reload * J.reload); if (p.misT >= 1) { p.misT = 0; p.mis++; } } else p.misT = 0; if (p.flares < J.flares) { p.flrT += TICK / RULES.flareReload; if (p.flrT >= 1) { p.flrT = 0; p.flares++; } } else p.flrT = 0; }
    if (armed && !(p.last.f & F.FIRE) && !s.dead) p.ammo = Math.min(RULES.ammo, p.ammo + 2); // the gun never runs dry for good, it only needs to cool
    // cannon
    p.gunT = Math.max(0, p.gunT - 1);
    if (armed && p.last.f & F.FIRE && p.ammo > 0 && !s.ground) {
      p.ammo--; const sprd = 0.0022, d = norm(add(fw, [(Math.random() - 0.5) * sprd, (Math.random() - 0.5) * sprd, (Math.random() - 0.5) * sprd]));
      const o = add(s.p, rot(s.q, [0.3, -0.75, -3.6])), v = add(s.v, mul(d, RULES.gunSpeed));
      this.bullets.push({ by: p.id, p: o, v, t: 0, lag: p.bot ? 0 : clamp(this.k - p.view, 0, 11) });
      if (this.k % 2 === 0) this.events.push({ e: 'fire', id: p.id, p: r1(o), d: r1(v, 1), n: 2 });
    }
    // combat zone
    const out = armed && Math.hypot(s.p[0], s.p[2]) > RULES.zone; p.oob = out ? p.oob + TICK : 0; if (p.oob > 15) this.down(p, 'zone');
    if (this.settings.regen && s.hp < 100 && this.k * TICK - p.hurtAt > 10) s.hp = Math.min(100, s.hp + TICK * 4);
  }
  private clear(a: V3, b: V3) { for (let i = 1; i < 12; i++) { const t = i / 12; if (this.terrain.height(a[0] + (b[0] - a[0]) * t, a[2] + (b[2] - a[2]) * t) > a[1] + (b[1] - a[1]) * t) return false; } return true; }

  private move(quiet: boolean) {
    const dt = TICK;
    for (const b of this.bullets) {
      b.t += dt; const n = mad(b.v, [0, -9.81, 0], dt * 0.5), p1 = mad(b.p, n, dt); b.v = mad(b.v, [0, -9.81, 0], dt);
      if (!quiet) for (const o of this.players) {
        if (o.id === b.by || !o.plane || o.plane.dead) continue;
        const h = o.hist.length ? o.hist[Math.max(0, o.hist.length - 1 - b.lag)] : null, c = h ? h.p : o.plane.p; // rewind to what the shooter saw
        const d = sub(p1, b.p), m = sub(c, b.p), u = clamp(dot(m, d) / dot(d, d), 0, 1), q = sub(mad(b.p, d, u), c);
        const l = rot([-o.plane.q[0], -o.plane.q[1], -o.plane.q[2], o.plane.q[3]], q);
        if ((l[0] / 8.5) ** 2 + (l[1] / 5) ** 2 + (l[2] / 10) ** 2 < 1) { b.t = 99; this.hurt(o, RULES.gunDmg * jetOf(this.get(b.by)?.jet).gun, b.by, 'gun', add(c, q)); break; }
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
      if (!quiet) for (const q of this.players) if (q.plane && !q.plane.dead && (q.id !== m.by || m.t > 1.5)) { const d = sub(p1, m.p), c = sub(q.plane.p, m.p), u = clamp(dot(c, d) / dot(d, d), 0, 1); if (len(sub(mad(m.p, d, u), q.plane.p)) < 15) { boom = q.id; m.p = mad(m.p, d, u); break; } }
      if (boom < 0) { m.p = p1; m.v = v1; if (p1[1] < this.terrain.height(p1[0], p1[2]) || m.t > RULES.misLife) boom = 0; }
      if (boom >= 0) { m.t = 99; this.events.push({ e: 'boom', m: m.id, p: r1(m.p), hit: boom }); const q = this.get(boom); if (q) this.hurt(q, RULES.misDmg, m.by, 'missile', m.p); }
    }
    this.missiles = this.missiles.filter((m) => m.t < 50);
  }

  private hurt(o: Player, dmg: number, by: number, how: 'gun' | 'missile', at: V3) {
    const s = o.plane!; if (s.dead || this.phase !== 'live') return; dmg /= jetOf(o.jet).armor; const real = Math.min(dmg, s.hp); s.hp -= dmg; o.hurtBy = by; o.hurtAt = this.k * TICK; const a = this.get(by); if (a && a !== o) a.dmg += Math.round(real);
    this.events.push({ e: 'hit', by, id: o.id, hp: Math.max(0, Math.round(s.hp)), p: r1(at) }); if (s.hp <= 0) this.down(o, how);
  }
  private down(o: Player, how: 'gun' | 'missile' | 'crash' | 'eject' | 'zone') {
    const s = o.plane!; if (s.dead) return; s.dead = true; s.hp = 0; o.respawn = RULES.respawn; o.d++; o.lock = o.rl = o.salvo = 0;
    const by = o.hurtBy && this.k * TICK - o.hurtAt < 12 ? o.hurtBy : 0, a = this.get(by); if (a && a !== o) a.k++;
    this.events.push({ e: 'down', id: o.id, by: a && a !== o ? by : 0, how, p: r1(s.p) }); this.dirty = true;
    if (a && this.settings.mode !== 'free' && a.k >= this.settings.score) this.finish();
  }

  snapshot(): Snap {
    return {
      t: 's', k: this.k, l: Math.max(0, Math.round(this.left * 10) / 10),
      p: this.players.filter((p) => p.plane).map((p) => {
        const th = (this.players.some((q) => q !== p && q.lockTo === p.id && q.lock > 0.05) ? 1 : 0) | (this.players.some((q) => q !== p && q.lockTo === p.id && q.lock >= 1) ? 2 : 0) | (this.missiles.some((m) => m.to === p.id && !m.lost) ? 4 : 0);
        return [p.id, p.ack, p.ammo, p.mis, p.flares, p.lockTo, Math.round(p.lock * 100) / 100, th, Math.max(0, Math.round(p.respawn * 10) / 10), Math.round(p.oob * 10) / 10, Math.round(p.misT * 100) / 100, Math.round(p.flrT * 100) / 100, p.rl > 0 ? Math.max(0.01, Math.round((1 - p.rl / p.rlMax) * 100) / 100) : 0, ...packPlane(p.plane!)];
      }),
      m: this.missiles.map((m) => [m.id, m.by, m.lost ? 0 : m.to, ...r1(m.p), ...r1(m.v)]), f: this.flares.map((f) => [f.id, ...r1(f.p), f.by]),
    };
  }
}
export { DT, clonePlane };
