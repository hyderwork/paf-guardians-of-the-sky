import { F, Input, Mode } from '../../shared/flight';
import { clamp } from '../../shared/math';
import type { Prefs } from './settings';

type Act = 'cam' | 'map' | 'nv' | 'radar' | 'chat' | 'pause' | 'missile' | 'target' | 'flare';
/** Merges keyboard, mouse, gamepad and touch into one control state. */
export class Controls {
  down = new Set<string>(); active = false; p = 0; r = 0; y = 0; thr = 0.75; ab = false; gear = false; flaps = false; lookX = 0; lookY = 0; looking = false; ejectT = 0; pulse = 0; touch = { on: false, x: 0, y: 0, stick: false, fire: false, brake: false, thr: -1, yaw: 0 }; private mx = 0; private my = 0; private padPrev: boolean[] = []; private lmb = false; on: (a: Act) => void = () => {}; score = false; private lookHold = 0;
  constructor(private el: HTMLElement, public prefs: Prefs) {
    addEventListener('keydown', (e) => {
      if (!this.active) return; const t = e.target as HTMLElement; if (t && /INPUT|TEXTAREA|SELECT/.test(t.tagName)) return; const c = e.code; if (c === 'Escape') { e.stopImmediatePropagation(); this.on('pause'); return; }
      const k = this.prefs.keys; if (Object.values(k).includes(c) || ['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(c) || e.ctrlKey) e.preventDefault(); if (e.repeat) return; this.down.add(c);
      if (c === k.cam) this.on('cam'); else if (c === k.map) this.on('map'); else if (c === k.nv) this.on('nv'); else if (c === k.radar) this.on('radar'); else if (c === k.chat) this.on('chat'); else if (c === k.ab) this.ab = !this.ab; else if (c === k.gear) this.gear = !this.gear; else if (c === k.flaps) this.flaps = !this.flaps; else if (c === k.missile) this.hit(F.MISSILE); else if (c === k.target) this.hit(F.NEXT); else if (c === k.flare) this.hit(F.FLARE);
    }, { passive: false });
    addEventListener('keyup', (e) => { this.down.delete(e.code); if (this.active && e.code === 'Tab') e.preventDefault(); }); addEventListener('blur', () => { this.down.clear(); this.lmb = false; });
    el.addEventListener('mousedown', (e) => { if (!this.active || this.touch.on) return; if (document.pointerLockElement !== el) { try { (el.requestPointerLock() as any)?.catch?.(() => {}); } catch {} return; } if (e.button === 0) this.hit(F.MISSILE); if (e.button === 2) this.hit(F.NEXT); if (e.button === 1) { this.lmb = true; e.preventDefault(); } });
    addEventListener('mouseup', (e) => { if (e.button === 1) this.lmb = false; }); el.addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('mousemove', (e) => { if (!this.active || document.pointerLockElement !== el) return; const s = this.prefs.sens * 0.0024, look = this.down.has(this.prefs.keys.look); if (this.prefs.mouseFly && !look) { this.mx = clamp(this.mx + e.movementX * s * 1.6, -1, 1); this.my = clamp(this.my + e.movementY * s * 1.6 * (this.prefs.invert ? -1 : 1), -1, 1); } else { this.lookX = clamp(this.lookX - e.movementX * s, -2.7, 2.7); this.lookY = clamp(this.lookY - e.movementY * s, -1.1, 1.3); this.lookHold = 1.1; } });
    document.addEventListener('pointerlockchange', () => { if (this.active && document.pointerLockElement !== el && !this.touch.on && this.wasLocked) this.on('pause'); this.wasLocked = document.pointerLockElement === el; });
  }
  private wasLocked = false;
  hit(f: number) { this.pulse |= f; }
  reset(ground: boolean) { this.thr = ground ? 0 : 0.8; this.ab = false; this.gear = ground; this.flaps = false; this.pulse = 0; this.mx = this.my = 0; this.lookX = this.lookY = 0; this.touch.thr = -1; }
  update(dt: number) {
    const k = this.prefs.keys, d = (c: string) => (this.down.has(k[c]) ? 1 : 0), a = (c: string) => (this.down.has(c) ? 1 : 0); let tp = d('up') + a('ArrowDown') - d('down') - a('ArrowUp'), tr = d('right') + a('ArrowRight') - d('left') - a('ArrowLeft'), ty = d('yawR') - d('yawL'); if (this.prefs.invert) tp = -tp; tp = clamp(tp, -1, 1); tr = clamp(tr, -1, 1);
    let direct = false; if (this.touch.on) { if (this.touch.stick) { tp = clamp(this.touch.y * (this.prefs.invert ? -1 : 1), -1, 1); tr = this.touch.x; direct = true; const e = (x: number) => Math.sign(x) * Math.pow(Math.abs(x), 1.4); tp = e(tp); tr = e(tr); } ty += this.touch.yaw; }
    if (this.prefs.mouseFly) { const c = Math.exp(-dt * 0.55); this.mx *= c; this.my *= c; if (!tp && !tr) { tp = this.my; tr = this.mx; direct = true; } }
    const gp = navigator.getGamepads?.().find((g) => g && g.connected && g.mapping === 'standard'); let gFire = false, gBrake = false; if (gp && this.active) { const dz = (x: number) => (Math.abs(x) < 0.12 ? 0 : Math.sign(x) * Math.pow((Math.abs(x) - 0.12) / 0.88, 1.5)), ax = gp.axes, b = gp.buttons.map((q) => q.pressed), edge = (i: number) => b[i] && !this.padPrev[i]; const lx = dz(ax[0]), ly = dz(ax[1]); if (lx || ly) { tr = lx; tp = ly * (this.prefs.invert ? -1 : 1); direct = true; } const rx = dz(ax[2] ?? 0), ry = dz(ax[3] ?? 0); if (rx || ry) { this.lookX = clamp(-rx * 2.4, -2.6, 2.6); this.lookY = clamp(-ry * 0.9, -1, 1.2); this.lookHold = 0.15; } const th = (gp.buttons[7]?.value ?? 0) - (gp.buttons[6]?.value ?? 0); if (Math.abs(th) > 0.08) this.thr = clamp(this.thr + th * dt * 0.9, 0, 1); ty += (b[5] ? 1 : 0) - (b[4] ? 1 : 0); gFire = b[0]; gBrake = b[1]; if (edge(2)) this.hit(F.MISSILE); if (edge(3)) this.hit(F.FLARE); if (edge(10)) this.ab = !this.ab; if (edge(11)) this.on('cam'); if (edge(12)) this.gear = !this.gear; if (edge(13)) this.flaps = !this.flaps; if (edge(15)) this.hit(F.NEXT); if (edge(9)) this.on('pause'); this.padPrev = b; }
    const s = (c: number, t: number, up: number, dn: number) => { const v = Math.abs(t) > Math.abs(c) && t * c >= 0 ? up : dn; return c + clamp(t - c, -v * dt, v * dt); }; if (direct) { const e = 1 - Math.exp(-dt * 18); this.p += (tp - this.p) * e; this.r += (tr - this.r) * e; } else { this.p = s(this.p, tp, 3.2, 6); this.r = s(this.r, tr, 4.5, 8); } this.y = s(this.y, clamp(ty, -1, 1), 3, 6);
    const th = d('thrUp') - Math.max(d('thrDn'), d('thrDn2')); if (th) { this.thr = clamp(this.thr + th * dt * 0.75, 0, 1); if (th < 0) this.ab = false; } if (this.touch.on && this.touch.thr >= 0) this.thr = this.touch.thr; if (this.thr < 0.7) this.ab = false; if (this.ab && this.thr < 1 && !this.touch.on) this.thr = Math.min(1, this.thr + dt);
    this.looking = this.down.has(k.look); this.lookHold = this.looking ? 0.2 : Math.max(0, this.lookHold - dt); if (!this.lookHold) { const e = Math.exp(-dt * 5); this.lookX *= e; this.lookY *= e; } this.ejectT = d('eject') ? this.ejectT + dt : 0; this.score = !!d('score'); this.fire = !!d('fire') || this.lmb || this.touch.fire || gFire; this.brake = !!d('brake') || this.touch.brake || gBrake;
  }
  fire = false; brake = false;
  sample(seq: number): Input {
    let f = 0; if (this.ab) f |= F.AB; if (this.brake) f |= F.BRAKE; if (this.fire) f |= F.FIRE; if (this.gear) f |= F.GEAR; if (this.flaps) f |= F.FLAPS; if (this.ejectT > 0.9) f |= F.EJECT; f |= this.pulse; this.pulse = 0;
    return { seq, p: Math.round(this.p * 100), r: Math.round(this.r * 100), y: Math.round(this.y * 100), t: Math.round(this.thr * 100), f, m: this.prefs.assist as Mode };
  }
}
