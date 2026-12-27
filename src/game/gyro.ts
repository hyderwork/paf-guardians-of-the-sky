import { clamp } from '../../shared/math';

/** Tilt steering. Turn the phone like a steering wheel to turn, tip its top edge toward you to climb. */
export class Gyro {
  on = false; x = 0; y = 0; seen = 0; private t0 = 0.6; private r0 = 0; private raw: [number, number] = [0, 0.6]; private want = true; private h = (e: DeviceOrientationEvent) => this.read(e);
  static get supported() { return typeof DeviceOrientationEvent !== 'undefined'; }
  /** Must run inside a tap: iPhones ask for permission. */
  async start(): Promise<'ok' | 'denied' | 'none'> {
    if (!Gyro.supported) return 'none'; let no = false; const D = DeviceOrientationEvent as any; if (typeof D.requestPermission === 'function') { try { no = (await D.requestPermission()) !== 'granted'; } catch { no = true; } }
    if (!this.on) { this.on = true; this.seen = 0; addEventListener('deviceorientation', this.h); } this.want = true; await new Promise((r) => setTimeout(r, 700)); if (!this.seen) { this.stop(); return no ? 'denied' : 'none'; } return 'ok';
  }
  stop() { this.on = false; this.x = this.y = 0; removeEventListener('deviceorientation', this.h); }
  /** current grip becomes "straight ahead" */
  center() { this.want = true; }
  read(e: { beta: number | null; gamma: number | null }, angle = screen.orientation?.angle ?? (window as any).orientation ?? 0) {
    if (e.beta == null || e.gamma == null) return; this.seen++; const b = (e.beta * Math.PI) / 180, g = (e.gamma * Math.PI) / 180, a = (angle * Math.PI) / 180;
    const ux = -Math.cos(b) * Math.sin(g), uy = Math.sin(b), uz = Math.cos(b) * Math.cos(g); // "up" in phone axes
    const sx = ux * Math.cos(a) - uy * Math.sin(a), sy = ux * Math.sin(a) + uy * Math.cos(a); this.raw = [Math.asin(clamp(-sx, -1, 1)), Math.atan2(uz, sy)]; if (this.want) { this.want = false; this.r0 = clamp(this.raw[0], -0.35, 0.35); this.t0 = this.raw[1]; }
  }
  update(sens: number) {
    if (!this.on || !this.seen) { this.x = this.y = 0; return; } const wrap = (v: number) => v - 2 * Math.PI * Math.round(v / (2 * Math.PI)), f = (v: number, range: number) => { const d = 0.035, m = Math.max(0, Math.abs(v) - d) / (range / sens - d); return Math.sign(v) * Math.min(1, Math.pow(m, 1.25)); };
    this.x = f(this.raw[0] - this.r0, 0.48); this.y = f(wrap(this.t0 - this.raw[1]), 0.38);
  }
}
