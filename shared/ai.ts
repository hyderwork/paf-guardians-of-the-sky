import { V3, add, clamp, dot, len, mad, mul, norm, sub, unrot } from './math.js';
import { F, Input, Plane, GEAR_H } from './flight.js';
import { groundRisk, toward } from './steer.js';
import type { Terrain } from './terrain.js';

const LV = [
  { pull: 0.35, aim: 0.07, react: 1.8, g: 0.3, mis: 0.02, flare: 0, range: 500 },
  { pull: 0.6, aim: 0.035, react: 1, g: 0.5, mis: 0.08, flare: 0.3, range: 750 },
  { pull: 1, aim: 0.013, react: 0.5, g: 0.72, mis: 0.22, flare: 0.6, range: 950 },
  { pull: 1.2, aim: 0.006, react: 0.22, g: 0.95, mis: 0.5, flare: 0.9, range: 1150 },
];
export interface View { p: V3; v: V3; q: [number, number, number, number]; dead: boolean }

/** A computer pilot. It flies through the same control inputs as a human, no hidden physics. */
export class Bot {
  t = Math.random() * 10; plan = 0; mode: 'hunt' | 'break' | 'extend' = 'hunt'; side = 1; err: V3 = [0, 0, 0]; flareT = 0; misT = 3; goal: V3 | null = null; /** a place the match sends this pilot to */ post: V3 | null = null; sp = 0; sr = 0;
  constructor(public level: number) {}

  think(me: Plane, foe: View | null, terrain: Terrain, lock: number, threat: boolean, dt: number, direct = false): Input {
    const L = LV[this.level] ?? LV[1]; this.t += dt; this.plan -= dt; this.flareT -= dt; this.misT -= dt;
    let f = 0, thr = 0.85, want: V3; const V = len(me.v), dir = norm(me.v);
    if (foe && !foe.dead) {
      const rel = sub(foe.p, me.p), R = len(rel), back = mul(rel, -1 / R);
      const onMy6 = dot(norm(me.v), back) > 0.7 && dot(norm(foe.v), back) < -0 + 0.99 && dot(norm(foe.v), mul(rel, -1 / R)) > 0.85 && R < 1700;
      if (this.plan <= 0) {
        this.plan = 1.2 + L.react * 2 + Math.random() * 1.5; this.side = Math.random() < 0.5 ? -1 : 1;
        const e = L.aim * Math.min(R, 1500); this.err = [(Math.random() - 0.5) * e, (Math.random() - 0.5) * e, (Math.random() - 0.5) * e];
        this.mode = onMy6 || threat ? 'break' : V < 120 || (R < 260 && Math.random() < 0.7) ? 'extend' : 'hunt';
      }
      const tof = clamp(R / 1050, 0, 1.6), rv = sub(foe.v, me.v);
      const lead = add(add(rel, mul(rv, tof)), mad([0, 0, 0], [0, 4.9 * tof * tof, 0], 1));
      want = norm(add(lead, this.err));
      if (this.mode === 'break') { const r = norm(sub(rel, mul(dir, dot(rel, dir)))); want = norm(add(mul(dir, 0.25), add(r, [0, 0.12 * this.side, 0]))); f |= F.AB; thr = 1; }
      else if (this.mode === 'extend') { want = norm([dir[0], 0.05, dir[2]]); f |= F.AB; thr = 1; }
      else { if (R > 1400 || V < 190) { f |= F.AB; thr = 1; } else if (V > 270) thr = 0.6; if (V > 300 && R < 700) f |= F.BRAKE; }
      { const cl = -dot(rel, rv) / (R || 1); if (cl > 40 && R / cl < 1.1) { const o = sub(rel, mul(dir, dot(rel, dir))), n = len(o); want = norm(add(mul(dir, 0.6), n > 1 ? mul(o, -1 / n) : [0, 1, 0])); } } // about to collide: pull away
      const nose = unrot(me.q, norm(lead)), off = Math.atan2(Math.hypot(nose[0], nose[1]), -nose[2]);
      if (R < L.range && off < 0.02 + 9 / R + L.aim) f |= F.FIRE;
      if (lock >= 1 && this.misT <= 0 && Math.random() < L.mis * dt * 4) { f |= F.MISSILE; this.misT = 7; }
      if (threat && this.flareT <= 0) { this.flareT = 0.6 + Math.random(); if (Math.random() < L.flare) f |= F.FLARE; }
    } else if (this.post) { want = norm(sub(this.post, me.p)); thr = 1; if (V < 230) f |= F.AB; if (threat && this.flareT <= 0) { this.flareT = 0.6 + Math.random(); if (Math.random() < L.flare) f |= F.FLARE; } }
    else {
      if (!this.goal || len(sub(this.goal, me.p)) < 1500) { const a = Math.random() * 6.28, x = Math.cos(a) * 5000, z = Math.sin(a) * 7000; this.goal = [x, terrain.height(x, z) + 1200, z]; }
      want = norm(sub(this.goal, me.p)); thr = 0.7;
    }
    const rad = Math.hypot(me.p[0], me.p[2]); if (rad > 10500) { const k = clamp((rad - 10500) / 2500, 0, 1); want = norm(add(mul(want, 1 - k), [(-me.p[0] / rad) * k * 1.5, 0, (-me.p[2] / rad) * k * 1.5])); }
    // terrain: look along the velocity vector and climb out if it gets tight
    let danger = 0;
    for (const s of [0.8, 1.8, 3, 4.5, 6.5]) { const c = me.p[1] + me.v[1] * s - terrain.height(me.p[0] + me.v[0] * s, me.p[2] + me.v[2] * s); danger = Math.max(danger, clamp((180 + 45 * s - c) / 260, 0, 1) * (s > 4 ? 0.8 : 1)); }
    if (danger > 0) { want = norm(add(mul(want, 1 - danger), mul([dir[0] * 0.35, 1, dir[2] * 0.35], danger * 1.6))); if (danger > 0.5) f &= ~F.FIRE; }
    if (me.p[1] > 9500) want = norm(add(want, [0, -0.5, 0]));

    if (direct && !me.ground) { // same direct flight model as an easy-mode player, held back by level
      const lim = [0.34, 0.5, 0.7, 0.9][this.level] ?? 0.5, risk = groundRisk(me, terrain), t = toward(me.q, want, 3), e = 1 - Math.exp(-dt * [5, 8, 12, 20][this.level]!); let x = clamp(t.x, -lim, lim), y = clamp(t.y, -lim, lim); if (risk > 0) { y = Math.max(y, risk); x *= 1 - risk * 0.7; f &= risk > 0.5 ? ~F.FIRE : ~0; }
      this.sr += (x - this.sr) * e; this.sp += (y - this.sp) * (risk > 0.2 ? 1 : e); const trick = threat && this.level > 1 && Math.random() < dt * 0.5 ? (this.side > 0 ? F.ROLL_R : F.ROLL_L) : 0;
      return { seq: 0, p: Math.round(clamp(this.sp, -1, 1) * 100) || 1, r: Math.round(clamp(this.sr, -1, 1) * 100), y: 0, t: this.mode === 'extend' ? 100 : 45, f: (this.mode === 'extend' && this.level > 0 ? f : f & ~F.AB) | trick, m: 4 };
    }
    const d = unrot(me.q, want), ang = Math.atan2(Math.hypot(d[0], d[1]), -d[2]);
    const rollE = Math.atan2(d[0], d[1]); // lift vector onto the goal
    let r: number, p: number;
    if (ang < 0.06) { const up = unrot(me.q, [0, 1, 0]), lvl = Math.atan2(up[0], up[1]); r = d[0] * 5 + lvl * 0.35; p = d[1] * 9; }
    else { r = clamp(rollE * 1.3, -1, 1); p = Math.abs(rollE) < 1.1 ? clamp(ang * 2.4 * L.pull, 0, L.g) * Math.cos(rollE) : 0.05; if (danger > 0.6) p = Math.abs(rollE) < 1.2 ? 1 : 0; }
    const k = 1 - Math.exp(-dt * (danger > 0.3 ? 14 : 8)); this.sp += (clamp(p, -1, 1) - this.sp) * k; this.sr += (clamp(r, -1, 1) - this.sr) * k;
    if (me.ground) { f |= F.AB; thr = 1; this.sr = 0; this.sp = V > 78 ? 0.55 : 0; }
    if (me.p[1] - terrain.height(me.p[0], me.p[2]) < 25 + GEAR_H && V < 95) f |= F.GEAR;
    return { seq: 0, p: Math.round(this.sp * 100), r: Math.round(this.sr * 100), y: Math.round(clamp(ang < 0.08 ? d[0] * 6 : 0, -1, 1) * 100), t: Math.round(thr * 100), f, m: 1 };
  }
}
