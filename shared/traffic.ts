// Life at the air base in free flight: other jets taxi out, wait for the runway, take off, fly the circuit, land and park again.
// They follow prepared tracks instead of the flight model, so they cost next to nothing and never get lost.
import { Q4, V3, clamp, lerp, qaxis, qmul, qnorm, smooth } from './math.js';
import { GEAR_H, Plane, newPlane } from './flight.js';
import { BASE, Terrain } from './terrain.js';
import { JETS, jetCode } from './jets.js';

/** taxiway Alpha runs beside the runway, two links lead to the apron, and traffic only ever moves one way round */
export const FIELD = { alpha: 180, lane: 300, outLink: 300, inLink: -120, hold: 60, end: 1420, line: 1330, stands: [-90, -40, 10, 60, 110, 160], guests: [215, 262, 309, 356, 403, 450, -175, -222], standX: 430 };
const GY = BASE.alt + GEAR_H, UP: V3 = [0, 1, 0];
export const guestStand = (i: number): V3 => [FIELD.standX, GY, FIELD.guests[i % FIELD.guests.length]];

type XZ = [number, number];
interface Corner { x: number; z: number; r: number; v: number /* speed on the leg that starts here */ }
/** a track through corners with round turns, sampled densely, with the speed that is possible at every point */
class Track {
  x: number[] = []; z: number[] = []; y: number[] = []; s: number[] = []; h: number[] = []; k: number[] = []; v: number[] = []; len = 0;
  constructor(c: Corner[], step: number) {
    const add = (x: number, z: number, v: number) => { const n = this.x.length; if (n) { const d = Math.hypot(x - this.x[n - 1], z - this.z[n - 1]); if (d < 0.01) return; this.len += d; } this.x.push(x); this.z.push(z); this.s.push(this.len); this.v.push(v); };
    const seg = (a: XZ, b: XZ, v: number) => { const d = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(d / step)); for (let i = 0; i <= n; i++) add(lerp(a[0], b[0], i / n), lerp(a[1], b[1], i / n), v); };
    let at: XZ = [c[0].x, c[0].z];
    for (let i = 1; i < c.length; i++) {
      const p = c[i], q = c[i + 1], v = c[i - 1].v; if (!q || !p.r) { seg(at, [p.x, p.z], v); at = [p.x, p.z]; continue; }
      const a = Math.hypot(p.x - at[0], p.z - at[1]), b = Math.hypot(q.x - p.x, q.z - p.z), u: XZ = [(p.x - at[0]) / a, (p.z - at[1]) / a], w: XZ = [(q.x - p.x) / b, (q.z - p.z) / b], cs = clamp(u[0] * w[0] + u[1] * w[1], -1, 1), th = Math.acos(cs); if (th < 0.01) { seg(at, [p.x, p.z], v); at = [p.x, p.z]; continue; }
      const t = Math.min(p.r * Math.tan(th / 2), a * 0.98, b * (c[i + 2] ? 0.5 : 0.98)), r = t / Math.tan(th / 2), side = Math.sign(u[0] * w[1] - u[1] * w[0]), s0: XZ = [p.x - u[0] * t, p.z - u[1] * t], o: XZ = [s0[0] - u[1] * side * r, s0[1] + u[0] * side * r]; seg(at, s0, v);
      const n = Math.max(6, Math.ceil((r * th) / step)), lim = Math.sqrt(r * (r < 200 ? 1.5 : 22)); for (let j = 1; j <= n; j++) { const g = (side * th * j) / n, dx = s0[0] - o[0], dz = s0[1] - o[1]; add(o[0] + dx * Math.cos(g) - dz * Math.sin(g), o[1] + dx * Math.sin(g) + dz * Math.cos(g), Math.min(lim, j < n / 2 ? v : p.v)); } at = [p.x + w[0] * t, p.z + w[1] * t];
    }
    const n = this.x.length; for (let i = 0; i < n; i++) { const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1); this.h.push(Math.atan2(this.x[b] - this.x[a], -(this.z[b] - this.z[a]))); this.y.push(0); } for (let i = 0; i < n; i++) { const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1); let d = this.h[b] - this.h[a]; d -= 6.283185 * Math.round(d / 6.283185); this.k.push(d / Math.max(0.1, this.s[b] - this.s[a])); }
  }
  /** nobody speeds up or slows down faster than this */
  pace(up: number, down: number, v0: number, v1: number) { const { v, s } = this, n = v.length; v[0] = Math.min(v[0], v0); v[n - 1] = Math.min(v[n - 1], v1); for (let i = 1; i < n; i++) v[i] = Math.min(v[i], Math.sqrt(v[i - 1] ** 2 + 2 * up * (s[i] - s[i - 1]))); for (let i = n - 2; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[i + 1] ** 2 + 2 * down * (s[i + 1] - s[i]))); return this; }
  /** heights, rounded off where the path bends in the air */
  climb(f: (s: number) => number, soft = 0) { const n = this.s.length; for (let i = 0; i < n; i++) this.y[i] = f(this.s[i]); if (soft) { const y = [...this.y]; for (let i = 0; i < n; i++) { if (y[i] < 60) continue; let a = 0, m = 0; for (let j = i; j >= 0 && this.s[i] - this.s[j] < soft; j--) { a += y[j]; m++; } for (let j = i + 1; j < n && this.s[j] - this.s[i] < soft; j++) { a += y[j]; m++; } this.y[i] = a / m; } } return this; }
  find(s: number, i = 0) { const S = this.s; let a = i, b = S.length - 2; if (a > b || S[a] > s) a = 0; if (a < b && S[a + 1] >= s) return a; while (a < b) { const m = (a + b + 1) >> 1; if (S[m] <= s) a = m; else b = m - 1; } return a; }
}

type Phase = 'park' | 'out' | 'hold' | 'line' | 'dep' | 'lap' | 'app' | 'around' | 'dead';
export interface Jet { id: number; name: string; jet: number; skin: number; stand: number; ph: Phase; t: number; laps: number; tr: Track; s: number; i: number; v: number; plane: Plane; pitch: number; bank: number; wait: number }
export interface Other { p: V3; v: V3; ground: boolean }
/** what the tower tells whom; the browser turns it into radio calls */
export type TowerCall = 'line' | 'go' | 'land' | 'around' | 'taxi';

const NAMES = ['Shikra 1', 'Uqaab 2', 'Baaz 3', 'Shahbaz 4', 'Cheetah 5', 'Aandhi 6'], LOOKS = [1, 2, 0, 3, 7, 5], TOP = 900, GLIDE = 0.056;
export class Traffic {
  jets: Jet[] = []; private rwy = 0; private side: number; private south: boolean; calls: [TowerCall, number][] = []; private T: { out: Track[]; line: Track; dep: Track; lap: Track; app: Track[]; touch: number; clear: number }; private rnd: () => number;
  constructor(private terrain: Terrain, n: number, firstId: number, seed = Math.floor(Math.random() * 1e9)) {
    let a = seed | 0; this.rnd = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    this.south = terrain.map === 'desert'; // hills close the southern approach there, so everybody lands from the north
    const high = (s: number) => { let m = 0; for (let z = -8500; z <= 5200; z += 200) if (this.south ? z < 1600 : z > -4400) m = Math.max(m, terrain.height(s * 2600, z)); return m; }; this.side = high(-1) <= high(1) ? -1 : 1; this.T = this.tracks();
    // the day is already under way when you arrive
    const st: [Phase, number][] = [['out', 0.6], ['app', 0.45], ['park', 16], ['lap', 0.5], ['park', 60], ['park', 100]]; for (let i = 0; i < Math.min(n, NAMES.length); i++) { const [ph, k] = st[i], j: Jet = { id: firstId + i, name: NAMES[i], jet: jetCode(Math.floor(this.rnd() * JETS.length)), skin: LOOKS[i], stand: i, ph: 'park', t: 0, laps: 0, tr: this.T.line, s: 0, i: 0, v: 0, plane: newPlane([0, 0, 0], [0, 0, 0, 1], 0, true), pitch: 0, bank: 0, wait: i * 0.7 }; j.plane.jet = j.jet; this.jets.push(j); if (ph === 'park') this.park(j, k); else { this.go(j, ph); j.s = j.tr.len * k; if (ph !== 'out') { j.plane.gear = 0; } j.i = j.tr.find(j.s); j.v = j.tr.v[j.i]; } this.place(j, 0); }
  }
  private tracks() {
    const F = FIELD, X = this.side * 2600, S = this.south, g = (...c: [number, number, number, number][]): Corner[] => c.map(([x, z, r, v]) => ({ x, z, r, v }));
    const taxi = 17, slow = 6, out = F.stands.map((z) => new Track(g([F.standX, z, 0, slow], [F.lane, z, 16, slow + 2], [F.lane, F.outLink, 18, 8], [F.alpha, F.outLink, 20, taxi], [F.alpha, F.end, 22, 8], [F.hold, F.end, 0, 0]), 2).pace(0.9, 1.1, 0.3, 0.4));
    const line = new Track(g([F.hold, F.end, 0, 10], [0, F.end, 26, 9], [0, F.line, 0, 0]), 2).pace(1.5, 1.4, 0.3, 0.4);
    const air = 150, dn = 140, lift = 640; let c: [number, number, number, number][] = S ? [[0, F.line, 0, air], [0, -3600, 1100, air], [X, -3600, 1100, dn], [X, -6000, 0, dn]] : [[0, F.line, 0, air], [0, -4200, 1100, air], [X, -4200, 1100, dn], [X, 0, 0, dn]];
    const dep = new Track(g(...c), 12).pace(5.4, 4, 0.5, dn).climb((s) => (s < lift ? 0 : Math.min(TOP, s < lift + 500 ? ((s - lift) ** 2 * 0.21) / 1000 : 52.5 + (s - lift - 500) * 0.21)), 250);
    c = S ? [[X, -6000, 0, dn], [X, -8600, 1200, dn], [0, -8600, 1200, dn], [0, 1500, 1200, dn], [X, 1500, 1200, dn], [X, -6000, 0, dn]] : [[X, 0, 0, dn], [X, 5200, 1200, dn], [0, 5200, 1200, dn], [0, -4200, 1200, dn], [X, -4200, 1200, dn], [X, 0, 0, dn]]; const lap = new Track(g(...c), 25).pace(4, 4, dn, dn).climb(() => TOP);
    // approach, touchdown, roll out, first exit at taxi speed, home to the stand
    const td = S ? -1250 : 1150, ex = -480, dir = S ? 1 : -1, near = td - dir * 2600; let touch = 0; const app = F.stands.map((z) => { const t = new Track(g(...(S ? ([[X, -6000, 0, dn], [X, -8600, 1200, 112], [0, -8600, 1200, 84]] as [number, number, number, number][]) : ([[X, 0, 0, dn], [X, 5200, 1200, 112], [0, 5200, 1200, 84]] as [number, number, number, number][])), [0, near, 0, 74], [0, td, 0, 68], [0, td + dir * 60, 0, 60], [0, ex, 26, 8], [F.alpha, ex, 22, taxi], [F.alpha, F.inLink, 20, 8], [F.lane, F.inLink, 18, 7], [F.lane, z - 24, 11, slow], [F.standX + 44, z - 24, 11.5, slow - 1], [F.standX + 44, z, 11.5, slow - 1], [F.standX, z, 0, 0]), 3); let i = 0; while (i < t.s.length - 1 && !(Math.abs(t.x[i]) < 1 && (t.z[i] - td) * dir >= 0)) i++; touch = t.s[i]; const D = 190; return t.pace(1, 3.1, dn, 0.4).climb((s) => { const d = touch - s; const F0 = 4800, y0 = GLIDE * (F0 - D / 2); return d <= 0 ? 0 : d < D ? (GLIDE * d * d) / (2 * D) : d < F0 ? GLIDE * (d - D / 2) : Math.min(TOP, y0 + ((TOP - y0) * (d - F0)) / (touch - 700 - F0)); }, 220); });
    let clear = touch; { const t = app[0]; for (let i = t.find(touch); i < t.s.length; i++) if (t.x[i] > 48) { clear = t.s[i]; break; } } return { out, line, dep, lap, app, touch, clear };
  }
  /** back up from a landing that is not possible: over the field and round again */
  private round(j: Jet): Track { const X = this.side * 2600, p = j.plane.p, y0 = p[1] - GY, c: [number, number, number, number][] = this.south ? [[0, p[2], 0, 150], [0, 1500, 1200, 150], [X, 1500, 1200, 140], [X, -6000, 0, 140]] : [[0, p[2], 0, 150], [0, -4200, 1100, 150], [X, -4200, 1100, 140], [X, 0, 0, 140]]; return new Track(c.map(([x, z, r, v]) => ({ x, z, r, v })), 20).pace(5, 4, j.v, 140).climb((s) => Math.min(TOP, y0 + (s < 200 ? (s * s * 0.16) / 400 - s * GLIDE * (1 - s / 200) : 16 + (s - 200) * 0.16)), 200); }
  private park(j: Jet, t: number) { const z = FIELD.stands[j.stand]; j.ph = 'park'; j.t = t; j.v = 0; j.tr = this.T.out[j.stand]; j.s = 0; j.i = 0; j.plane.p = [FIELD.standX, GY, z]; j.plane.eng = Math.min(j.plane.eng, 0.1); j.pitch = j.bank = 0; j.plane.dead = false; j.plane.hp = 100; }
  private go(j: Jet, ph: Phase) { const T = this.T; j.ph = ph; j.s = 0; j.i = 0; j.t = 0; j.tr = ph === 'out' ? T.out[j.stand] : ph === 'line' ? T.line : ph === 'dep' ? T.dep : ph === 'lap' ? T.lap : ph === 'app' ? T.app[j.stand] : this.round(j); }

  /** a player on the runway, or about to land on it */
  private playerBusy(o: Other[]) { return o.some((q) => (Math.abs(q.p[0]) < 34 && Math.abs(q.p[2]) < 1500 && q.p[1] - GY < 40) || (!q.ground && Math.abs(q.p[0]) < 260 && q.p[1] - GY < 420 && Math.abs(q.p[2]) < 5500 && Math.abs(q.p[2]) > 1000 && q.v[2] * Math.sign(q.p[2]) < -35 && Math.abs(q.v[0]) < 30 && q.v[1] < 4)); }
  private finals(d: number) { return this.jets.some((j) => j.ph === 'app' && j.s < this.T.touch && this.T.touch - j.s < d); }
  tick(dt: number, players: Other[]) {
    const busy = this.playerBusy(players), T = this.T;
    for (const j of this.jets) {
      j.t += j.ph === 'park' ? -dt : dt; let stop = false;
      switch (j.ph) {
        case 'dead': if (j.t > 25) { this.park(j, 30); } else { j.plane.dead = true; continue; } break;
        case 'park': j.plane.eng += ((j.t < 9 ? 0.16 : 0.02) - j.plane.eng) * dt * 0.8; if (j.t <= 0 && this.jets.filter((o) => o.ph === 'out' || o.ph === 'hold').length < 3 && !this.jets.some((o) => o !== j && o.ph !== 'park' && Math.abs(o.plane.p[0] - FIELD.lane) < 75 && o.plane.p[2] - FIELD.stands[j.stand] > -240 && o.plane.p[2] - FIELD.stands[j.stand] < 30) && !players.some((o) => o.ground && Math.hypot(o.p[0] - FIELD.lane - 40, o.p[2] - FIELD.stands[j.stand]) < 45)) { this.calls.push(['taxi', j.id]); this.go(j, 'out'); } else { this.place(j, dt); continue; } break;
        case 'hold': if (!this.rwy && !busy && j.t > 3 && !this.finals(5400)) { this.rwy = j.id; this.calls.push(['line', j.id]); this.go(j, 'line'); } break;
        case 'line': if (j.s >= j.tr.len - 0.6 && j.t > 9) { this.calls.push(['go', j.id]); this.go(j, 'dep'); j.v = 0; } break;
        case 'app': { const d = T.touch - j.s; if (d > 0 && d < 4600 && this.rwy !== j.id && !this.rwy && !busy) { this.rwy = j.id; this.calls.push(['land', j.id]); } if (d > 0 && d < 1250 && (this.rwy !== j.id || busy)) { if (this.rwy === j.id) this.rwy = 0; this.calls.push(['around', j.id]); this.go(j, 'around'); } else if (j.s > T.clear && this.rwy === j.id) this.rwy = 0; break; }
        case 'dep': if (j.plane.p[1] - GY > 70 && this.rwy === j.id) this.rwy = 0; break;
      }
      const tr = j.tr, low = j.plane.p[1] - GY < 1, rolling = low && (j.ph === 'dep' || (j.ph === 'app' && j.s < T.clear));
      // give way to whatever stands on the track ahead
      if (low && !rolling && j.ph !== 'hold') { const reach = 24 + j.v * 3.2; for (let d = 7; d < reach && !stop; d += 7) { const q = tr.find(Math.min(tr.len, j.s + d), j.i); if (j.s + d > tr.len + 6) break; for (const o of players) if (o.p[1] - GY < 12 && Math.hypot(o.p[0] - tr.x[q], o.p[2] - tr.z[q]) < 11) stop = true; for (const o of this.jets) if (o !== j && !o.plane.dead && !(j.wait > 12 && o.v < 0.5 && Math.cos(o.tr.h[o.i] - tr.h[j.i]) < 0.6) && o.plane.p[1] - GY < 12 && Math.hypot(o.plane.p[0] - tr.x[q], o.plane.p[2] - tr.z[q]) < 11) stop = true; } }
      j.wait = stop && j.v < 0.3 ? j.wait + dt : Math.max(0, j.wait - dt * 3); /* two that wait for each other: after a while one of them goes */
      j.i = tr.find(j.s, j.i); const f = clamp((j.s - tr.s[j.i]) / (tr.s[j.i + 1] - tr.s[j.i] || 1), 0, 1), want = stop ? 0 : lerp(tr.v[j.i], tr.v[j.i + 1], f); const acc = clamp(want - j.v, -(rolling ? 5 : low ? 2.4 : 6) * dt, (rolling ? 6 : low ? 1.6 : 6) * dt); j.v = Math.max(0, j.v + acc);
      j.s = Math.min(tr.len, j.s + j.v * dt); if (j.s >= tr.len - 0.35 || (j.s > tr.len - 3 && low && j.v < 0.45 && !stop && j.ph !== 'dep')) { // end of this track
        if (j.ph === 'out') { j.ph = 'hold'; j.t = 0; j.v = 0; } else if (j.ph === 'dep' || j.ph === 'around') { j.laps = this.rnd() < 0.55 ? 0 : 1; this.next(j); } else if (j.ph === 'lap') this.next(j); else if (j.ph === 'app') this.park(j, 22 + this.rnd() * 45); }
      this.place(j, dt);
    }
  }
  /** at the point beside the field: one more lap, or down if nobody else is on the way in */
  private next(j: Jet) { const v = j.v; if (j.laps > 0 || (j.laps > -1 && this.jets.some((o) => o.ph === 'hold' && o.t > 50)) || this.jets.some((o) => o !== j && o.ph === 'app' && o.s < 6400)) { j.laps--; this.go(j, 'lap'); } else this.go(j, 'app'); j.v = v; }
  private place(j: Jet, dt: number) {
    const t = j.tr, s = j.plane; j.i = t.find(j.s, j.i); const i = j.i, f = clamp((j.s - t.s[i]) / (t.s[i + 1] - t.s[i] || 1), 0, 1); let dh = t.h[i + 1] - t.h[i]; dh -= 6.283185 * Math.round(dh / 6.283185);
    const h = j.ph === 'park' ? -Math.PI / 2 : t.h[i] + dh * f, y = lerp(t.y[i], t.y[i + 1], f), sl = (t.y[i + 1] - t.y[i]) / (t.s[i + 1] - t.s[i] || 1), k = lerp(t.k[i], t.k[i + 1], f), up = y > 0.05, fly = up || (j.ph === 'dep' && j.v > 66) || (j.ph === 'app' && j.v > 48 && j.s >= this.T.touch), e = dt ? 1 - Math.exp(-dt * 1.7) : 1;
    j.pitch += ((fly ? Math.atan(sl) + clamp(0.02 + (150 - j.v) * 0.0014, 0.02, 0.15) : 0) - j.pitch) * (fly ? e : Math.min(1, e * 0.8)); j.bank += ((up ? Math.atan((j.v * j.v * k) / 9.81) : 0) - j.bank) * e;
    const p: V3 = [lerp(t.x[i], t.x[i + 1], f), GY + y + (j.stand * 42 - 80) * smooth(280, 760, y) /* everybody keeps his own height */, lerp(t.z[i], t.z[i + 1], f)]; if (j.ph === 'park') { p[0] = FIELD.standX; p[2] = FIELD.stands[j.stand]; } s.p = p; s.q = qnorm(qmul(qmul(qaxis(UP, -h), qaxis([1, 0, 0], j.pitch)), qaxis([0, 0, 1], -j.bank))); const c = Math.cos(Math.atan(sl)); s.v = [Math.sin(h) * j.v * c, sl * j.v * c, -Math.cos(h) * j.v * c];
    s.ground = !up; const climbing = j.ph === 'dep' || j.ph === 'around', land = j.ph === 'app' && this.T.touch - j.s < 6500, g = s.ground || land ? 1 : climbing && y < 25 ? 1 : 0; s.gear += clamp(g - s.gear, -dt / 3, dt / 3); s.flap += clamp(((land && up) || (j.ph === 'dep' && y < 60) ? 1 : 0) - s.flap, -dt / 2, dt / 2);
    const burn = (j.ph === 'dep' && y < 260) || (j.ph === 'around' && j.t < 5); s.ab += clamp((burn ? 1 : 0) - s.ab, -dt * 2, dt * 1.4); if (j.ph !== 'park') s.eng += ((burn ? 1 : up ? (land ? 0.42 : climbing ? 0.85 : 0.62) : j.v > 1 ? 0.2 : 0.14) - s.eng) * Math.min(1, dt * 1.2); s.brk = !up && j.ph === 'app' && j.v > 25 && j.s < this.T.clear ? 1 : Math.max(0, s.brk - dt * 2); s.thr = s.eng; s.g = up ? 1 / Math.max(0.3, Math.cos(j.bank)) : 1;
  }
  /** somebody flew or drove into it */
  wreck(id: number) { const j = this.jets.find((o) => o.id === id); if (!j || j.plane.dead) return; j.plane.dead = true; j.ph = 'dead'; j.t = 0; j.v = 0; if (this.rwy === id) this.rwy = 0; }
  info() { return this.jets.map(({ id, name, jet, skin }) => ({ id, name, jet, skin })); }
  rows(): number[][] { const r = (x: number, k: number) => Math.round(x * k) / k; return this.jets.map((j) => { const s = j.plane; return [j.id, r(s.p[0], 100), r(s.p[1], 100), r(s.p[2], 100), r(s.q[0], 1e4), r(s.q[1], 1e4), r(s.q[2], 1e4), r(s.q[3], 1e4), r(s.v[0], 10), r(s.v[1], 10), r(s.v[2], 10), r(s.eng, 100), r(s.ab, 10), r(s.gear, 100), r(s.flap, 100), r(s.brk, 10), (s.ground ? 1 : 0) | (s.dead ? 2 : 0)]; }); }
}
/** the plane in a traffic row, for drawing it like any other */
export function unpackRow(a: number[], jet: number): Plane { const s = newPlane([a[1], a[2], a[3]], qnorm([a[4], a[5], a[6], a[7]] as Q4), 0, false, jet); s.v = [a[8], a[9], a[10]]; s.eng = s.thr = a[11]; s.ab = a[12]; s.gear = a[13]; s.flap = a[14]; s.brk = a[15]; s.ground = !!(a[16] & 1); s.dead = !!(a[16] & 2); return s; }

/** Where to drive on the wheels: from the apron to the runway, or from the runway home to stand `i`. Points about 12 m apart. */
export function taxiRoute(p: V3, home: boolean, i: number): XZ[] {
  const F = FIELD, z = F.guests[i % F.guests.length], x0 = p[0], z0 = p[2]; let c: [number, number, number][];
  if (!home) { // players enter the runway half way along: two kilometres are plenty, and the drive stays short
    const E = x0 < F.lane - 60 && z0 > 960 ? F.end : 480, on: [number, number, number][] = [[F.alpha, E, 22], [0, E, 24], [0, E - 110, 0]];
    c = x0 < 34 ? [[x0, z0, 0], [0, z0 - 40, 0], [0, z0 - 220, 0]] : x0 < F.alpha - 14 && Math.abs(z0 - E) < 22 ? [[x0, z0, 0], [0, E, 24], [0, E - 110, 0]] : x0 < F.alpha + 14 ? [[x0, z0, 0], ...on] : [[x0, z0, 0], ...(x0 > F.lane + 12 ? [[F.lane, z0, 16] as [number, number, number]] : []), [F.lane, F.outLink, 18], [F.alpha, F.outLink, 20], ...on]; }
  else { const ex = z0 < -950 ? -1420 : -480 /* always the exits beyond the inbound link, so nobody meets the outbound jets on Alpha */, stand: [number, number, number][] = [[F.lane, F.inLink, 18], [F.lane, z - 24, 11], [F.standX + 44, z - 24, 11.5], [F.standX + 44, z, 11.5], [F.standX, z, 0]]; c = x0 > F.lane - 20 ? [[x0, z0, 0], ...stand.slice(1)] : x0 > F.alpha - 14 ? [[x0, z0, 0], [F.alpha, F.inLink, 20], ...stand] : [[x0, z0, 0], [0, ex, 24], [F.alpha, ex, 22], [F.alpha, F.inLink, 20], ...stand]; }
  const t = new Track(c.filter((q, n) => !n || Math.hypot(q[0] - c[n - 1][0], q[1] - c[n - 1][1]) > 2).map(([x, zz, r]) => ({ x, z: zz, r, v: 9 })), 12); return t.x.map((x, n) => [x, t.z[n]]);
}
