import * as THREE from 'three';
import type { Plane } from '../../shared/flight';
import { BASE } from '../../shared/terrain';
import { FIELD, taxiRoute } from '../../shared/traffic';
import type { Radio } from '../audio/radio';
import { A } from '../render/atmo';

export interface Mover { id: number; name: string; p: THREE.Vector3; v: THREE.Vector3; q: THREE.Quaternion; s: Plane; lit: boolean /* already has a real shadow */ }
const MAX = 64;
/** The air base around a free flight: green lights that show the way on the ground, shadows under the other jets, and what the tower says to you. */
export class Field {
  private pts: THREE.Points; private pos = new Float32Array(MAX * 3); private kol = new Float32Array(MAX); private u = { uPx: { value: 1 }, uK: { value: 1 } };
  private route: [number, number][] | null = null; private i = 0; private lost = 0; private home = false; private flew = false; stand = 0; private parked = false; private t = 0; private sh: THREE.Mesh[] = []; note = ''; hint = ''; private at = 0;
  constructor(private scene: THREE.Scene, private r: Radio, private sil: () => THREE.Texture | null) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); g.setAttribute('k', new THREE.BufferAttribute(this.kol, 1));
    this.pts = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: this.u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, vertexShader: 'attribute float k; varying float vK; uniform float uPx; void main(){ vec4 v=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*v; float d=-v.z; gl_PointSize=clamp(uPx*1100./d,2.6,30.); vK=k*exp(-d/900.); }', fragmentShader: 'varying float vK; uniform float uK; void main(){ float r=length(gl_PointCoord-.5)*2.; float a=pow(max(0.,1.-r),2.)+smoothstep(.45,.1,r)*1.6; gl_FragColor=vec4(vec3(.06,1.,.3)*a*vK*uK,1.); }' }));
    this.pts.frustumCulled = false; this.pts.visible = false; scene.add(this.pts);
  }
  /** a fresh jet: on the apron, on the runway or in the air */
  spawn(p: number[], id: number, ground: boolean) { this.home = this.flew = this.parked = false; this.route = null; this.t = 0; this.stand = id % FIELD.guests.length; if (ground) { let b = 1e9; FIELD.guests.forEach((z, i) => { const d = Math.hypot(p[0] - FIELD.standX, p[2] - z); if (d < b && d < 40) { b = d; this.stand = i; } }); } else this.flew = true; }
  clear() { this.pts.visible = false; this.route = null; this.note = this.hint = ''; for (const m of this.sh) m.visible = false; }
  /** somebody on the runway or coming in to land: his name */
  private busy(l: Mover[]): string { for (const o of l) { if (o.s.dead) continue; const y = o.p.y - BASE.alt, x = Math.abs(o.p.x); if (x < 40 && Math.abs(o.p.z) < 1500 && y < 45) return `${o.name} is on the runway`; if (x < 160 && y < 330 && !o.s.ground && Math.abs(o.p.z) > 900 && Math.abs(o.p.z) < 5200 && o.v.z * Math.sign(o.p.z) < -30 && o.v.y < 1) return `${o.name} is landing`; } return ''; }
  update(dt: number, s: Plane, others: Mover[], ctl: { easy: boolean; touch: boolean; roll: boolean; taxi: number }, px: number, night: number) {
    this.t += dt; this.shadows(others, night); this.u.uPx.value = px; const R = this.r, v = Math.hypot(s.v[0], s.v[2]), x = s.p[0], z = s.p[2], onBase = s.ground && Math.abs(x - 200) < 420 && Math.abs(z) < 1560; this.note = this.hint = '';
    if (!s.ground && !s.dead) { if (s.p[1] - BASE.alt > 40) this.flew = true; if (Math.abs(s.p[2]) > 1900 || Math.abs(s.p[0]) > 700) this.out = true; if (this.flew) { this.home = true; this.parked = false; } this.route = null; this.pts.visible = false; this.final(s, v, ctl); return; }
    this.out = false; if (!onBase || s.dead) { this.pts.visible = false; return; }
    const sx = FIELD.standX, sz = FIELD.guests[this.stand], near = Math.hypot(x - sx, z - sz) < 26;
    if (this.home && near && v < 0.5) { this.home = false; this.flew = false; this.parked = true; this.route = null; if (R.every('parked', 30)) R.say('tw_parked', 3, 5); }
    if (this.parked) { this.pts.visible = false; this.note = 'PARKED'; this.hint = s.fuel < 2290 ? `Filling up: fuel ${Math.round(s.fuel / 23)}%` : 'Fuel is full'; if (v > 1) { this.parked = false; } else return; }
    if (this.home && !this.route && R.every('apron', 60)) R.say('tw_apron', 3, 12);
    if (this.home && v > 32) { this.pts.visible = false; this.note = 'WELCOME BACK'; this.hint = ctl.touch ? 'Slider down to BRAKE' : ctl.easy ? 'Hold Ctrl to brake' : 'Hold B to brake'; return; } // still rolling out
    // the way there, and where we are on it
    if (!this.route) { this.route = taxiRoute(s.p, this.home, this.stand); this.i = 0; this.lost = 0; } const L = this.route; let b = 1e9, bi = this.i; for (let k = Math.max(0, this.i - 2); k < Math.min(L.length, this.i + 14); k++) { const d = Math.hypot(L[k][0] - x, L[k][1] - z); if (d < b) { b = d; bi = k; } } this.i = bi; this.lost = b > 30 ? this.lost + dt : 0; if (this.lost > 1.2) { this.route = null; return; }
    const left = (L.length - 1 - bi) * 12, onRwy = Math.abs(x) < 26, who = this.busy(others), who2 = onRwy ? '' : who; this.at += dt;
    { let n = 0; for (let k = bi + 1; k < L.length && n < MAX; k++, n++) { this.pos.set([L[k][0], BASE.alt + 0.35, L[k][1]], n * 3); const w = (n - this.t * 9) * 0.21, f = w - Math.floor(w); this.kol[n] = (0.45 + 1.5 * f * f * f) * Math.min(1, (MAX - n) / 14); } const g = this.pts.geometry; g.setDrawRange(0, n); g.getAttribute('position').needsUpdate = g.getAttribute('k').needsUpdate = true; this.u.uK.value = 1.5 - night * 0.6; this.pts.visible = n > 1 && !ctl.roll; }
    const how = ctl.touch ? (ctl.easy ? 'Slider: taxi speed. Stick: steer' : 'Slider: throttle. YAW: steer') : ctl.easy ? 'W faster, S slower, A and D steer' : 'Shift and Ctrl: throttle. Q and E: steer. B: brake', go = ctl.touch ? 'Push the slider all the way up' : ctl.easy ? 'Hold Shift' : 'Full throttle, afterburner T';
    if (this.home) { this.note = `TAXI TO YOUR PARKING   ${left} m`; this.hint = how; }
    else if (onRwy && z > -500) { if (ctl.roll) return; this.note = left > 40 && v > 0.4 ? 'LINE UP ON THE RUNWAY' : 'READY FOR TAKE-OFF'; this.hint = go; if (who && R.every('busy', 25)) R.say('tw_busy', 3, 2); }
    else if (x < 150 && x > 28) { if (who2) { this.note = 'WAIT HERE'; this.hint = who2; if (R.every('hold', 22)) R.say('tw_hold', 3, 2); this.held = true; } else { this.note = 'CLEARED ONTO THE RUNWAY'; this.hint = `Follow the green lights, then ${go.toLowerCase()}`; if (R.every('lineup', 60) || (this.held && R.every('lineup2', 20))) R.say('tw_lineup', 3, 4); this.held = false; } }
    else { this.note = `TAXI TO THE RUNWAY   ${left} m`; this.hint = how; }
    if (v > 27 && !onRwy && x > 60 && R.every('slow', 20)) R.say('tw_slow', 2, 2);
  }
  /** the last kilometres before the runway: what a talk-down controller would tell you */
  private final(s: Plane, v: number, ctl: { easy: boolean; touch: boolean }) {
    const side = Math.sign(s.p[2]) || 1, toGo = Math.abs(s.p[2]) - 1250, h = s.p[1] - BASE.alt - 1.9, off = Math.abs(s.p[0]); if (!this.out || toGo < -900 || toGo > 5200 || off > 90 + Math.max(0, toGo) * 0.16 || h > 60 + Math.max(0, toGo) * 0.22 || v > 215 || s.v[2] * side > -0.88 * v || s.v[1] > 6) return;
    const want = Math.max(0, toGo) * 0.062, slow = ctl.touch ? 'Slider down to BRAKE, the wheels come out by themselves' : ctl.easy ? 'Hold Ctrl to slow down, the wheels come out by themselves' : 'Slow down, wheels down with G';
    this.note = toGo > 60 ? `LANDING   ${(toGo / 1000).toFixed(1)} km` : 'OVER THE RUNWAY'; this.hint = v > 128 || s.gear < 0.5 ? slow : h < 14 ? 'Nose level, let it settle' : h > want * 1.35 + 25 ? 'Too high, nose down a little' : h < want * 0.6 - 6 ? 'Too low, nose up a little' : 'Looking good, keep it coming';
  }
  private held = false; /** has been away from the runway since the take-off */ private out = false;
  /** a soft shadow on the ground under every parked or rolling jet nearby */
  private shadows(l: Mover[], night: number) {
    const t = this.sil(); let n = 0; const sun = A.uSun.value as THREE.Vector3, k = Math.max(0, Math.min(1, sun.y * 3)); if (t) for (const o of l) { const y = o.p.y - BASE.alt; if (o.lit || o.s.dead || y > 30 || !o.s.ground && y > 12) continue; let m = this.sh[n]; if (!m) { const g = new THREE.PlaneGeometry(17, 17); g.rotateX(-Math.PI / 2); m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0, alphaMap: t, transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 })); m.renderOrder = 2; this.scene.add(m); this.sh.push(m); } n++; m.visible = true; const e = 1.9 / Math.max(0.35, sun.y); m.position.set(o.p.x - sun.x * e, BASE.alt + 0.14, o.p.z - sun.z * e); const h = Math.atan2(2 * (o.q.w * o.q.y + o.q.x * o.q.z), 1 - 2 * (o.q.x * o.q.x + o.q.y * o.q.y)); m.rotation.y = h; (m.material as THREE.MeshBasicMaterial).opacity = 0.35 + 0.35 * k * (1 - night); }
    for (; n < this.sh.length; n++) this.sh[n].visible = false;
  }
}
