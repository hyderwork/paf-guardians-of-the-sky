import { V3, clamp, len, norm, rot, smooth, sub, lerp } from './math.js';
import { MODES, Mode, Plane } from './flight.js';
import type { Terrain } from './terrain.js';

const G = 9.81;
export interface SteerCmd {
  x: number; y: number; // -1..1: turn right, climb. Ignored while `aim` is set.
  aim: V3 | null; // world direction to point the nose at (mouse)
  help: V3 | null; // lead point direction for gun help
  helpK: number; // 0..1
  guard: boolean; // climb out before hitting terrain
}
const wrap = (a: number) => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));

/**
 * "Point to fly": turns a wish (go that way) into ordinary stick inputs by banking, pulling and levelling out for the player.
 * It only produces the same pitch/roll/yaw a human could, so the server needs no special case.
 */
export function steer(s: Plane, c: SteerCmd, mode: Mode, T: Terrain): { p: number; r: number; y: number; guard: number } {
  const M = MODES[mode] ?? MODES[1], V = Math.max(60, len(s.v)), F = rot(s.q, [0, 0, -1]), R = rot(s.q, [1, 0, 0]), U = rot(s.q, [0, 1, 0]);
  if (s.ground) return { p: c.y < -0.4 || V < 74 ? 0 : 0.5, r: 0, y: clamp(c.aim ? wrap(Math.atan2(c.aim[0], -c.aim[2]) - Math.atan2(F[0], -F[2])) * 3 : c.x, -1, 1), guard: 0 };
  const el = Math.asin(clamp(F[1], -1, 1)), cg = Math.max(0.25, Math.cos(el)), bank = Math.atan2(-R[1], U[1]), maxW = (M.g * 0.92 * G) / V;
  // wanted turn rate and climb rate of the nose
  let w: number, k: number, fine = 1, rud = 0;
  if (c.aim) {
    const a = c.aim, dpsi = wrap(Math.atan2(a[0], -a[2]) - Math.atan2(F[0], -F[2])), del = Math.asin(clamp(a[1], -1, 1)) - el;
    w = clamp(dpsi * 2.6, -maxW, maxW); k = clamp(del * 2.6, -maxW * 0.6, maxW); const off = Math.hypot(dpsi * cg, del); fine = smooth(0.015, 0.16, off); rud = (1 - fine) * dpsi * 7; // last few degrees: rudder instead of rolling back and forth
  } else { w = c.x * maxW * 1.02; k = c.y * Math.min(0.6, maxW * 0.8); if (Math.abs(c.y) < 0.04 && !c.help) k = clamp(-el, -0.05, 0.05) * smooth(0.5, 0.1, Math.abs(el)); }
  if (c.help && c.helpK > 0) { // gentle pull onto the lead point
    const a = c.help, dpsi = wrap(Math.atan2(a[0], -a[2]) - Math.atan2(F[0], -F[2])), del = Math.asin(clamp(a[1], -1, 1)) - el; w = lerp(w, clamp(dpsi * 3.4, -maxW, maxW), c.helpK); k = lerp(k, clamp(del * 3.4, -maxW * 0.6, maxW), c.helpK);
  }
  const lim = 1.25; if (k > 0) k *= smooth(lim, lim - 0.35, el); else k *= smooth(-lim, -lim + 0.35, el);
  // look ahead along the flight path and climb out early
  let danger = 0;
  if (c.guard && s.gear < 0.5) for (const t of [0.5, 1, 1.7, 2.5, 3.4]) { const h = s.p[1] + s.v[1] * t - T.height(s.p[0] + s.v[0] * t, s.p[2] + s.v[2] * t); danger = Math.max(danger, clamp((30 + 34 * t - h) / (22 + 26 * t), 0, 1)); }
  if (danger > 0) { k = lerp(k, maxW, danger); w *= 1 - 0.75 * danger; }
  // lift needed, then the bank that points it the right way
  const ah = V * w * cg, av = V * k + G * cg, want = Math.atan2(ah, Math.max(av, Math.abs(ah) * 0.16, 2)), phi = clamp(want, -1.5, 1.5) * lerp(0.3, 1, fine);
  const err = wrap(phi - bank), rr = -s.w[2], r = clamp((err * 5.2 - rr * 0.35) / (3.7 * M.rate), -1, 1);
  let q = w * cg * Math.sin(bank) + k * Math.cos(bank); if (Math.abs(err) > 0.9 && q > 0) q *= smooth(2.2, 0.9, Math.abs(err)); // do not pull before the wings have come round
  const up = Math.min(0.62 * M.rate, (M.g * G) / V), dn = Math.min(0.36 * M.rate, ((M.g * G) / V) * 0.5), p = clamp(q > 0 ? q / up : q / dn, -1, 1);
  const y = clamp((w * cg * Math.cos(bank) - k * Math.sin(bank)) * 1.4 + rud, -1, 1);
  return { p, r, y, guard: danger };
}

/** Where to point the guns so the rounds meet the target. */
export function leadDir(me: { p: V3; v: V3 }, foe: { p: V3; v: V3 }, speed: number): { d: V3; R: number } {
  const rel = sub(foe.p, me.p), R = len(rel), rv = sub(foe.v, me.v); let t = R / speed; for (let i = 0; i < 2; i++) t = len([rel[0] + rv[0] * t, rel[1] + rv[1] * t, rel[2] + rv[2] * t]) / speed;
  return { d: norm([rel[0] + rv[0] * t, rel[1] + rv[1] * t + 4.9 * t * t, rel[2] + rv[2] * t]), R };
}
