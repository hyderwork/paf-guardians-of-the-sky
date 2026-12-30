// Simulation-inspired flight model. All numbers are fictional and tuned for play, not real aircraft data.
import { V3, Q4, clamp, cross, dot, len, mad, norm, qaxis, qmul, qnorm, rot, smooth, unrot, lerp } from './math.js';
import type { Terrain } from './terrain.js';
import { POWERS, jetOf } from './jets.js';

export const DT = 1 / 60;
const G = 9.81;

export const enum F { AB = 1, BRAKE = 2, FIRE = 4, MISSILE = 8, FLARE = 16, GEAR = 32, FLAPS = 64, EJECT = 128, NEXT = 256, ROLL_L = 512, ROLL_R = 1024, FLIP = 2048, RELOAD = 4096, POWER = 8192 }
export type Mode = 0 | 1 | 2 | 3 | 4 | 5; // beginner, arcade, realistic, expert (stick physics); 4 standard, 5 advanced (direct arcade)
export interface Input { seq: number; p: number; r: number; y: number; t: number; f: number; m: Mode } // sticks -100..100, throttle 0..100

export const MODES = [
  { name: 'Beginner', k: 0.06, g: 10, rate: 1.1, level: 1, alphaMax: 0.35, guard: 1, bleed: 0, lift: 2.1, push: 1.2 },
  { name: 'Arcade', k: 0.065, g: 12, rate: 1.35, level: 0, alphaMax: 0.38, guard: 0, bleed: 0, lift: 2.3, push: 1.25 },
  { name: 'Realistic', k: 0.13, g: 9, rate: 0.92, level: 0, alphaMax: 0.41, guard: 0, bleed: 0.75, lift: 1, push: 1 },
  { name: 'Expert', k: 0.14, g: 9.5, rate: 0.92, level: 0, alphaMax: 9, guard: 0, bleed: 1, lift: 1, push: 1 },
  { name: 'Standard', k: 0.065, g: 12, rate: 1.35, level: 0, alphaMax: 0.38, guard: 0, bleed: 0, lift: 2.3, push: 1.25 },
  { name: 'Advanced', k: 0.065, g: 12, rate: 1.35, level: 0, alphaMax: 0.38, guard: 0, bleed: 0, lift: 2.3, push: 1.25 },
] as const;

const SPEC = { m: 9400, S: 25, cla: 4.05, cd0: 0.0205, dry: 56000, wet: 98000, fuel: 2300 };
export const GEAR_H = 1.92; // centre height above ground with the wheels loaded

export interface Plane {
  p: V3; q: Q4; v: V3; w: V3;
  thr: number; eng: number; ab: number; gear: number; flap: number; brk: number;
  fuel: number; hp: number; ground: boolean; dead: boolean; eject: boolean;
  jet: number; // index into JETS
  man: number; mt: number; // trick being flown (1 roll left, 2 roll right, 3 half loop) and its clock; negative clock = cooling down
  /** special ability: above 0 seconds of effect left, below 0 seconds until it is ready, 0 = ready */ pw: number;
  // derived, not needed for prediction
  g: number; aoa: number; beta: number; mach: number; buffet: number;
}
export const newPlane = (p: V3, q: Q4, speed: number, gear = false, jet = 0): Plane => ({
  p: [...p], q: [...q], v: rot(q, [0, 0, -speed]), w: [0, 0, 0], thr: speed > 1 ? 0.75 : 0, eng: speed > 1 ? 0.75 : 0.02, ab: 0, gear: gear ? 1 : 0, flap: 0, brk: 0,
  fuel: SPEC.fuel, hp: 100, ground: speed < 1, dead: false, eject: false, jet, man: 0, mt: 0, pw: 0, g: 1, aoa: 0, beta: 0, mach: 0, buffet: 0,
});
/** is this ability working right now? */
export const using = (s: Plane, id: string) => s.pw > 0 && jetOf(s.jet).power === id;
export const airDensity = (y: number) => 1.225 * Math.exp(-Math.max(0, y) / 8800);
export const soundSpeed = (y: number) => 340 - 0.004 * clamp(y, 0, 11000);

export function liftCurve(a: number): [number, number] {
  const s = smooth(0.38, 0.6, Math.abs(a));
  return [(1 - s) * SPEC.cla * clamp(a, -0.42, 0.42) + s * 1.05 * Math.sin(2 * a), s];
}

/** Tightest turning speed, shown as the marker on the speed slider. */
export const BEST_SPEED = 165;
export const turnCurve = (V: number, best = BEST_SPEED) => (V < best ? lerp(0.7, 1, clamp((V - 70) / (best - 70), 0, 1)) : lerp(1, 0.62, clamp((V - best) / 175, 0, 1)));
export const TURN = 1.25, CLIMB = 1.1; // rad/s at full stick and best speed
const ROLL_T = 0.8, LEVEL_T = 0.16, LOOP_T = 1.0, OUT_T = 0.42;

/**
 * Direct arcade flight: the stick sets how fast the nose moves, the jet flies where the nose points, the throttle sets a speed.
 * No lift, stall or inertia to fight. Standard (4) turns and climbs for you, Advanced (5) is roll and pull.
 */
function direct(s: Plane, inp: Input, V: number) {
  const J = jetOf(s.jet), dt = DT, f = inp.f, x = inp.r / 100, y = inp.p / 100, hurt = 0.8 + 0.2 * clamp(s.hp / 50, 0, 1);
  // speed
  let want = f & F.BRAKE ? 105 : f & F.AB ? 330 * J.speed : 120 + 130 * s.thr; if (s.gear > 0.5) want = f & F.BRAKE ? 66 : Math.min(want, 125); if (s.fuel <= 0) want = Math.min(want, 125); want *= hurt;
  const surge = using(s, 'surge'), carve = using(s, 'carve'); if (surge && s.fuel > 0) want = 330 * J.speed * 1.28 * hurt;
  V = Math.max(45, V + clamp((want - V) * 1.3, -110, 85 * J.accel * (surge ? 2.4 : 1)) * dt);
  let Fw = rot(s.q, [0, 0, -1]); const Rt0 = rot(s.q, [1, 0, 0]), Up0 = rot(s.q, [0, 1, 0]), cv = turnCurve(V, J.best) * hurt, turn = TURN * J.turn * (carve ? 1.55 : 1), climb = CLIMB * J.climb * (carve ? 1.45 : 1), fast = 1 - Math.exp(-dt * 22);
  // tricks
  if (s.mt < 0) s.mt = Math.min(0, s.mt + dt);
  if (!s.man && s.mt === 0 && f & (F.ROLL_L | F.ROLL_R | F.FLIP)) { s.man = f & F.FLIP ? 3 : f & F.ROLL_L ? 1 : 2; s.mt = 0; }
  if (s.man === 3) { // half loop, then roll upright: turns you around
    const t = s.mt; s.mt += dt; if (t < LEVEL_T && inp.m === 4) { const b = Math.atan2(-Rt0[1], Up0[1]); s.q = qnorm(qmul(s.q, qaxis([0, 0, 1], b * Math.min(1, dt / Math.max(dt, LEVEL_T - t))))); }
    else if (t < LEVEL_T + LOOP_T) { const u = (t - LEVEL_T) / LOOP_T; s.q = qnorm(qmul(s.q, qaxis([1, 0, 0], Math.PI * dt * (1 - 0.35 * Math.cos(2 * Math.PI * u)) / LOOP_T))); V = Math.max(110, V - 45 * dt); }
    else s.q = qnorm(qmul(s.q, qaxis([0, 0, 1], (-Math.PI * dt) / OUT_T)));
    if (s.mt >= LEVEL_T + LOOP_T + OUT_T) { s.man = 0; s.mt = -1.5; }
    s.w = [0, 0, 0]; s.g = 8;
  } else if (inp.m === 5) {
    s.w[0] += (y * (y > 0 ? climb * 1.15 : 0.8) * cv - s.w[0]) * fast; s.w[1] += ((-inp.y / 100) * 0.55 - s.w[1]) * fast; s.w[2] += (-x * 4.4 - s.w[2]) * fast;
    let roll = s.w[2] * dt; if (s.man) { const sg = s.man === 1 ? 1 : -1, u = s.mt / ROLL_T; roll = (sg * 2 * Math.PI * dt * (1 - Math.cos(2 * Math.PI * u))) / ROLL_T; s.p = mad(s.p, Rt0, -sg * 60 * Math.sin(Math.PI * u) * dt); s.mt += dt; if (s.mt >= ROLL_T) { s.man = 0; s.mt = -0.9; } }
    s.q = qnorm(qmul(s.q, qnorm([s.w[0] * dt * 0.5, s.w[1] * dt * 0.5, roll * 0.5, 1]))); s.g = 1 + (Math.abs(s.w[0]) / CLIMB) * 7;
  } else {
    let el = Math.asin(clamp(Fw[1], -1, 1)), hd = Math.atan2(Fw[0], -Fw[2]); const bank = Math.atan2(-Rt0[1], Up0[1]), ce = Math.max(0.4, Math.cos(el));
    let k = y * climb * cv; if (inp.p === 0) k = clamp(-el * 0.6, -0.28, 0.28); const lim = 1.32; if (k > 0) k *= clamp((lim - el) / 0.25, 0, 1); else k *= clamp((el + lim) / 0.25, 0, 1); if (s.p[1] > 10500 && k > 0) k = 0;
    s.w[0] += (k - s.w[0]) * fast; s.w[1] += ((-x * turn * cv) / ce - s.w[1]) * fast; el = clamp(el + s.w[0] * dt, -1.4, 1.4); hd -= s.w[1] * dt;
    let b: number; if (s.man) { const sg = s.man === 1 ? -1 : 1, u = clamp(s.mt / ROLL_T, 0, 1); b = sg * 2 * Math.PI * (u - Math.sin(2 * Math.PI * u) / (2 * Math.PI)); const side: V3 = [Math.cos(hd), 0, Math.sin(hd)]; s.p = mad(s.p, side, sg * 60 * Math.sin(Math.PI * u) * dt); s.mt += dt; s.w[2] = -sg * 4; if (s.mt >= ROLL_T) { s.man = 0; s.mt = -0.9; } }
    else { const nb = bank + (x * 1.3 - bank) * (1 - Math.exp(-dt * 10)); s.w[2] = -(nb - bank) / dt; b = nb; }
    s.q = qnorm(qmul(qmul(qaxis([0, 1, 0], -hd), qaxis([1, 0, 0], el)), qaxis([0, 0, 1], -b))); s.g = 1 + Math.hypot(s.w[0], s.w[1]) * 5.6;
  }
  Fw = rot(s.q, [0, 0, -1]); const v0 = norm(s.v), t = 1 - Math.exp(-dt * 20), d = norm([lerp(v0[0], Fw[0], t), lerp(v0[1], Fw[1], t), lerp(v0[2], Fw[2], t)]);
  s.v = [d[0] * V, d[1] * V, d[2] * V]; s.p = mad(s.p, s.v, dt); s.aoa = s.w[0] * 0.1; s.beta = 0; s.buffet = 0; s.mach = V / soundSpeed(s.p[1]);
}

export type Impact = null | { kind: 'crash' | 'touch' | 'belly'; vs: number };

/** Advance one fixed step. Must stay deterministic: client prediction and server run exactly this. */
export function step(s: Plane, inp: Input, terrain: Terrain, turb = 0): Impact {
  const M = MODES[inp.m] ?? MODES[1], dt = DT, f = inp.f;
  const J = jetOf(s.jet); let sp = inp.p / 100, sr = inp.r / 100; let sy2 = inp.y / 100;

  // special ability
  if (s.pw > 0) { s.pw -= dt; if (s.pw <= 0) s.pw = -POWERS[J.power].cd; } else if (s.pw < 0) s.pw = Math.min(0, s.pw + dt); else if (f & F.POWER && !s.ground) s.pw = POWERS[J.power].dur;
  const surge = using(s, 'surge'), carve = using(s, 'carve');

  // systems
  s.thr = inp.t / 100;
  const run = s.fuel > 0 && !s.eject ? 1 : 0, health = 0.55 + 0.45 * clamp(s.hp / 60, 0, 1);
  s.eng += (s.thr * run - s.eng) * dt * (s.thr > s.eng ? 0.9 : 1.3);
  const wantAb = f & F.AB && s.eng > 0.72 && run ? 1 : 0;
  s.ab += clamp(wantAb - s.ab, -dt * 2.6, dt * 1.7);
  s.gear += clamp((f & F.GEAR || s.ground ? 1 : 0) - s.gear, -dt / 3, dt / 3);
  s.flap += clamp((f & F.FLAPS ? 1 : 0) - s.flap, -dt / 1.6, dt / 1.6);
  s.brk += clamp((f & F.BRAKE ? 1 : 0) - s.brk, -dt * 2.5, dt * 2.5);
  s.fuel = Math.max(0, s.fuel - dt * run * (0.12 + 0.75 * s.eng + 1.5 * s.ab));

  // air data
  const V = len(s.v); if (s.ground && V < 0.5 && s.thr < 0.02 && Math.abs(s.p[0] - 380) < 150 && Math.abs(s.p[2] - 60) < 430) s.fuel = Math.min(SPEC.fuel, s.fuel + 45 * dt); // parked on the apron: the fuel truck
  const rho = airDensity(s.p[1]), qd = 0.5 * rho * V * V, vb = unrot(s.q, s.v);
  const fwd = Math.max(1, -vb[2]), alpha = V > 5 ? Math.atan2(-vb[1], fwd) : 0, beta = V > 5 ? Math.atan2(vb[0], fwd) : 0;
  s.mach = V / soundSpeed(s.p[1]); s.aoa = alpha; s.beta = beta;
  if (inp.m >= 4) { if (!s.ground) { direct(s, inp, V); return contact(s, terrain, len(s.v), 0, 0, 0, false); } if (inp.m === 4) { sy2 = sr; sp = V > 74 ? 0.55 : 0; sr = 0; } }
  const auth = clamp(qd / 7000, 0, 1), Fw = rot(s.q, [0, 0, -1]), Up = rot(s.q, [0, 1, 0]), Rt = rot(s.q, [1, 0, 0]);

  // fly-by-wire style rate commands
  const bank = Math.atan2(-Rt[1], Up[1]);
  if (M.guard && !s.ground) { // beginner ground-proximity help
    const t = 3.2, gh = Math.max(terrain.height(s.p[0] + s.v[0] * t, s.p[2] + s.v[2] * t), terrain.height(s.p[0] + s.v[0] * t * 0.5, s.p[2] + s.v[2] * t * 0.5));
    const danger = smooth(260, 40, s.p[1] + s.v[1] * t - gh) * (s.gear > 0.5 ? 0 : 1);
    if (danger > 0) { sr = lerp(sr, clamp(-bank * 1.6, -1, 1), danger); sp = lerp(sp, Math.abs(bank) < 1.2 ? 1 : 0.1, danger); }
  }
  const gRate = (M.g * J.turn * (carve ? 1.4 : 1) * G) / Math.max(V, 60);
  let pr = sp > 0 ? sp * Math.min(0.62 * M.rate, gRate) : sp * Math.min(0.36 * M.rate, gRate * 0.5);
  if (alpha > M.alphaMax * 0.72 && pr > 0) pr *= smooth(M.alphaMax, M.alphaMax * 0.72, alpha);
  if (alpha < -0.16 && pr < 0) pr *= smooth(-0.24, -0.16, alpha);
  let rr = sr * 3.7 * M.rate * (1 - 0.55 * smooth(0.15, 0.4, alpha));
  if (M.level && Math.abs(sr) < 0.05 && Math.abs(bank) < 1.4) rr -= clamp(bank * 0.7, -0.5, 0.5);
  const sy = sy2; let yr = sy * 0.42;
  const [cl0, st] = liftCurve(alpha + s.flap * 0.075);
  yr += beta * 2.4 * auth; // weathercock
  pr -= st * 0.55 * Math.sign(alpha); // nose drops when stalled
  s.buffet = st;
  const a1 = clamp(auth * 1.25, 0.03, 1);
  s.w[0] += (pr * a1 - s.w[0]) * dt * 5.2 * lerp(0.25, 1, auth);
  s.w[2] += (-rr * a1 - s.w[2]) * dt * 6.5 * lerp(0.2, 1, auth);
  s.w[1] += (-yr * a1 - s.w[1]) * dt * 3.2 * lerp(0.25, 1, auth);
  if (!s.ground) s.w[0] -= st * Math.sin(alpha) * dt * 2.4; // deep stall always recovers nose-low
  if (st > 0.3 && !s.ground) s.w[2] += Math.sin(s.p[0] * 0.021 + s.p[2] * 0.017) * st * dt * 2.2; // wing drop

  // forces
  const ma = s.mach, wave = 0.03 * smooth(0.88, 1.08, ma) - 0.011 * smooth(1.1, 1.7, ma);
  const cd = SPEC.cd0 + wave + M.k * cl0 * cl0 * lerp(0.62, 1, M.bleed) + st * 1.1 * Math.sin(alpha) ** 2 + 0.03 * s.gear + 0.05 * s.flap + 0.075 * s.brk;
  const vh: V3 = V > 1 ? [s.v[0] / V, s.v[1] / V, s.v[2] / V] : Fw, Ld = norm(cross(Rt, vh)), lift = qd * SPEC.S * cl0 * M.lift * J.turn * (carve ? 1.35 : 1);
  const lapse = Math.pow(rho / 1.225, 0.62) * (1 + 0.28 * Math.min(ma, 1.6)) * (1 - 0.65 * smooth(1.55, 2.1, ma));
  const thrust = (SPEC.dry * s.eng * s.eng * (1.6 - 0.6 * s.eng) + (SPEC.wet - SPEC.dry) * s.ab) * lapse * health * run * M.push * J.accel * (surge ? 1.9 : 1);
  let ax: V3 = [0, -G, 0];
  ax = mad(ax, Fw, thrust / SPEC.m);
  ax = mad(ax, vh, (-qd * SPEC.S * cd) / SPEC.m);
  ax = mad(ax, Ld, lift / SPEC.m);
  ax = mad(ax, Rt, (-qd * SPEC.S * 1.1 * beta) / SPEC.m);
  if (turb > 0 && !s.ground) {
    const t = s.p[0] * 0.013 + s.p[2] * 0.011, amp = turb * auth;
    ax = mad(ax, Up, amp * (Math.sin(t * 1.7) + Math.sin(t * 4.1 + 1.3) * 0.6 + Math.sin(s.p[1] * 0.05)) * 1.8);
    s.w[2] += amp * Math.sin(t * 2.9 + 0.7) * dt * 0.7;
  }
  s.g += ((dot(ax, Up) + G * Up[1]) / G - s.g) * 0.2;

  // integrate
  s.v = mad(s.v, ax, dt); s.p = mad(s.p, s.v, dt);
  s.q = qnorm(qmul(s.q, qnorm([s.w[0] * dt * 0.5, s.w[1] * dt * 0.5, s.w[2] * dt * 0.5, 1])));

  return contact(s, terrain, V, lift, sp, sy, true);
}

/** wheels, belly and terrain */
function contact(s: Plane, terrain: Terrain, V: number, lift: number, sp: number, sy: number, phys: boolean): Impact {
  const dt = DT, Fw = rot(s.q, [0, 0, -1]), Up = rot(s.q, [0, 1, 0]), Rt = rot(s.q, [1, 0, 0]); void phys;
  const gy = terrain.height(s.p[0], s.p[2]), wheel = lerp(1.05, GEAR_H, s.gear), clr = s.p[1] - gy;
  if (clr > wheel + 0.05) {
    s.ground = false;
    for (const pt of [[0, 0.2, -6.4], [4.4, 0, 1.6], [-4.4, 0, 1.6]] as V3[]) { // nose and wing tips
      const w = rot(s.q, pt); if (s.p[1] + w[1] < terrain.height(s.p[0] + w[0], s.p[2] + w[2])) return { kind: 'crash', vs: s.v[1] };
    }
    return null;
  }
  const d = 6, nx = (terrain.height(s.p[0] - d, s.p[2]) - terrain.height(s.p[0] + d, s.p[2])) / (2 * d), nz = (terrain.height(s.p[0], s.p[2] - d) - terrain.height(s.p[0], s.p[2] + d)) / (2 * d);
  const N = norm([nx, 1, nz]), sink = -dot(s.v, N), first = !s.ground, wet = terrain.raw(s.p[0], s.p[2]) < terrain.water;
  const okAtt = Up[1] > 0.82 && N[1] > 0.96 && !wet;
  if (first && (!okAtt || sink > (s.gear > 0.9 ? 9 : 4.5) || (s.gear <= 0.9 && V > 120))) return { kind: 'crash', vs: -sink };
  if (!okAtt) return { kind: 'crash', vs: -sink };
  s.p[1] = Math.max(s.p[1], gy + wheel); s.ground = true;
  const vn = dot(s.v, N); if (vn < 0) s.v = mad(s.v, N, -vn);
  // steer, grip, roll
  const fF = norm(mad(Fw, N, -dot(Fw, N))), fR = norm(cross(fF, N)), vf = dot(s.v, fF), vr = dot(s.v, fR), load = clamp(1 - lift / (SPEC.m * G), 0, 1);
  const wheels = s.gear > 0.9, mu = wheels ? 0.018 + 0.42 * s.brk + (s.thr < 0.02 && vf < 3 ? 0.2 : 0) : 0.45;
  s.v = mad(s.v, fR, -vr * clamp(dt * 9 * load, 0, 1));
  s.v = mad(s.v, fF, -Math.sign(vf) * Math.min(Math.abs(vf), mu * G * load * dt));
  s.w[1] += (-sy * clamp(vf / 12, 0, 1) * lerp(0.55, 0.06, clamp(vf / 90, 0, 1)) - s.w[1]) * dt * 6;
  s.w[2] *= 1 - clamp(dt * 12, 0, 1);
  // settle attitude onto the wheels, allow rotation for take-off
  const pitch = dot(Fw, N), rollE = dot(Rt, N), canRotate = V > 62 && sp > 0.1;
  if (!canRotate && pitch > 0) s.w[0] += (-pitch * 1.5 - s.w[0]) * dt * 4;
  if (pitch < 0) s.w[0] = Math.max(s.w[0], -pitch * 4);
  if (pitch > 0.24) s.w[0] = Math.min(s.w[0], 0);
  s.q = qnorm(qmul(s.q, qaxis([0, 0, 1], -rollE * dt * 5)));
  if (first) return { kind: wheels ? 'touch' : 'belly', vs: -sink };
  return null;
}

export const packPlane = (s: Plane): number[] => {
  const r = (x: number, k: number) => Math.round(x * k) / k;
  return [r(s.p[0], 1e3), r(s.p[1], 1e3), r(s.p[2], 1e3), r(s.q[0], 1e6), r(s.q[1], 1e6), r(s.q[2], 1e6), r(s.q[3], 1e6), r(s.v[0], 1e3), r(s.v[1], 1e3), r(s.v[2], 1e3),
    r(s.w[0], 1e4), r(s.w[1], 1e4), r(s.w[2], 1e4), r(s.thr, 100), r(s.eng, 1e3), r(s.ab, 1e3), r(s.gear, 1e3), r(s.flap, 1e3), r(s.brk, 1e3), r(s.fuel, 10), r(s.hp, 10),
    (s.ground ? 1 : 0) | (s.dead ? 2 : 0) | (s.eject ? 4 : 0), r(s.g, 100), r(s.aoa, 1e3), s.man, r(s.mt, 1e4), s.jet, r(s.pw, 1e3)];
};
export function unpackPlane(a: number[], s: Plane = newPlane([0, 0, 0], [0, 0, 0, 1], 0)): Plane {
  s.p = [a[0], a[1], a[2]]; s.q = qnorm([a[3], a[4], a[5], a[6]]); s.v = [a[7], a[8], a[9]]; s.w = [a[10], a[11], a[12]];
  s.thr = a[13]; s.eng = a[14]; s.ab = a[15]; s.gear = a[16]; s.flap = a[17]; s.brk = a[18]; s.fuel = a[19]; s.hp = a[20];
  s.ground = !!(a[21] & 1); s.dead = !!(a[21] & 2); s.eject = !!(a[21] & 4); s.g = a[22]; s.aoa = a[23]; s.man = a[24] ?? 0; s.mt = a[25] ?? 0; s.jet = a[26] ?? 0; s.pw = a[27] ?? 0;
  return s;
}
export const clonePlane = (s: Plane): Plane => ({ ...s, p: [...s.p], q: [...s.q], v: [...s.v], w: [...s.w] });
