import * as THREE from 'three';
import { A, SKY_GLSL } from './atmo';
import type { Particles } from './fx';
import type { Terrain } from '../../shared/terrain';

const N = 112, STEP = 9.5, LIFE = 6;
const ramp = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
interface Pt { x: number; z: number; rx: number; rz: number; s: number; t: number }

/** The track a low jet leaves on the water: a torn white streak that opens into a V, with ripples running outwards that bend the reflection of the sky. */
class Track {
  mesh: THREE.Mesh; pts: Pt[] = []; sun = 1; sunT = 0; acc = 0; k = 0; seen = 0; private g = new THREE.BufferGeometry(); private p = new Float32Array(N * 6); private a = new Float32Array(N * 8); private r = new Float32Array(N * 4); private u = { uLit: { value: 1 }, uBed: { value: new THREE.Color() } };
  constructor() {
    const g = this.g, idx: number[] = []; for (let i = 0; i < N - 1; i++) { const q = i * 2; idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); } g.setIndex(idx); g.setAttribute('position', new THREE.BufferAttribute(this.p, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('aD', new THREE.BufferAttribute(this.a, 4).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('aR', new THREE.BufferAttribute(this.r, 2).setUsage(THREE.DynamicDrawUsage)); g.setDrawRange(0, 0);
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { ...A, ...this.u }, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
      vertexShader: `attribute vec4 aD; attribute vec2 aR; varying vec4 vD; varying vec2 vR, vP; varying vec3 vWR; void main(){ vD=aD; vR=aR; vP=mod(position.xz,vec2(4096.)); vWR=position-cameraPosition; vec4 v=viewMatrix*vec4(position,1.); v.xyz*=.9975; gl_Position=projectionMatrix*v; }`, // a touch nearer to the eye, so it never flickers with the water below
      fragmentShader: `${SKY_GLSL} varying vec4 vD; varying vec2 vR, vP; varying vec3 vWR; uniform float uLit; uniform vec3 uBed;
        float h(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); } float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
        void main(){ float u=vD.x, a=vD.y, s=vD.z, e=abs(u), dist=length(vWR); float nn=n(vP*.42)*.55+n(vP*1.05+7.)*.3+n(vP*2.3+3.)*.15*(1.-smoothstep(60.,260.,dist))+.075*smoothstep(60.,260.,dist);
          float born=smoothstep(0.,.14,a), core=exp(-u*u*mix(4.,20.,smoothstep(0.,2.,a)))*exp(-a*.55), edge=exp(-pow((e-.78)*mix(4.,12.,smoothstep(0.,1.5,a)),2.))*exp(-a*1.1)*.62, m=(core+edge)*s*born;
          vec2 al2=vec2(dot(vP,vR),dot(vP,vec2(-vR.y,vR.x))); float st=n(vec2(al2.x*.9,al2.y*.11))*.65+n(vec2(al2.x*2.1,al2.y*.27)+9.)*.35, lace=mix(st,nn,smoothstep(.2,2.2,a)); // torn along the flight path at first, then it breaks up into patches
          float foam=smoothstep(.55,1.05,m*.95+(lace-.5)*1.7)*smoothstep(.02,.35,m); foam=mix(foam,m*.45,smoothstep(500.,1600.,dist));
          float w=sin(e*(18.+a*9.)-a*7.+nn*5.)*(1.-e*e)*exp(-a*.42)*s*born; vec3 V=normalize(-vWR), wn=normalize(vec3(vR.x*sign(u)*w*.3+(nn-.5)*.12*s,1.,vR.y*sign(u)*w*.3+(nn-.5)*.12*s)); float fr=.02+.98*pow(1.-max(dot(wn,V),0.),5.); vec3 R=reflect(-V,wn); R.y=abs(R.y)+.01;
          vec3 c=mix(uBed/PI*(uSunCol*max(uSun.y,0.)*uLit+uAmbUp)*.8,skyLut(normalize(R)),fr)+uSunCol*pow(max(dot(normalize(V+uSun),wn),0.),220.)*1.2*uLit*s;
          vec3 white=vec3(.84,.88,.9)/PI*(uSunCol*(.25+.75*max(uSun.y,0.))*uLit+uAmbUp*1.1)*(.72+.4*nn);
          float al=max(.62*s*born*(1.-e*e)*exp(-a*.42)*(1.-smoothstep(300.,1200.,dist)),foam*.9)*(1.-smoothstep(4.6,5.9,a)); gl_FragColor=vec4(atmo(mix(c,white,foam),vWR),al); }` }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 2;
  }
  draw(t: number, y: number, sea: boolean) {
    const L = this.pts; while (L.length && (t - L[0].t > LIFE || L.length > N)) L.shift(); if (!L.some((q) => q.s > 0.01)) { if (L.length && t - L[L.length - 1].t > 0.3) L.length = 0; this.g.setDrawRange(0, 0); return; } this.u.uLit.value = this.sun; if (sea) this.u.uBed.value.setRGB(0.008, 0.04, 0.066); else this.u.uBed.value.setRGB(0.03, 0.115, 0.12);
    L.forEach((q, i) => { const a = Math.max(0, t - q.t), w = 2.6 + 8.2 * Math.pow(a, 0.72), s = q.s * Math.min(1, i / 2); for (const e of [0, 1]) { const k = i * 2 + e, d = e ? 1 : -1; this.p[k * 3] = q.x + q.rx * w * d; this.p[k * 3 + 1] = y; this.p[k * 3 + 2] = q.z + q.rz * w * d; this.a[k * 4] = d; this.a[k * 4 + 1] = a; this.a[k * 4 + 2] = s; this.r[k * 2] = q.rx; this.r[k * 2 + 1] = q.rz; } });
    this.g.setDrawRange(0, Math.max(0, L.length - 1) * 6); for (const n of ['position', 'aD', 'aR']) (this.g.getAttribute(n) as THREE.BufferAttribute).needsUpdate = true;
  }
  drop() { this.mesh.removeFromParent(); this.g.dispose(); (this.mesh.material as THREE.Material).dispose(); }
}

/** What fast air does to water: ripples from about 70 metres down, torn-up spray from about 40. */
export class Wakes {
  private all = new Map<number, Track>(); private t = 0;
  constructor(private fx: THREE.Object3D, private P: Particles) {}
  /** how hard a jet at this point works the water: [ripples, spray], each 0..1 */
  static power(T: Terrain, p: THREE.Vector3, speed: number): [number, number] { const h = p.y - T.water; if (h > 75 || h < 0 || T.raw(p.x, p.z) > T.water - 0.25) return [0, 0]; const v = Math.min(1.15, speed / 190); return [ramp(75, 14, h) * v, ramp(42, 7, h) * v * v]; }
  /** once per aircraft and frame. `dens`: particle setting of the graphics preset */
  track(id: number, T: Terrain, p: THREE.Vector3, vel: THREE.Vector3, ab: number, dt: number, t: number, dens: number, cam: THREE.Vector3): [number, number] {
    this.t = t; const sp = Math.hypot(vel.x, vel.z), pw = Wakes.power(T, p, vel.length()), [rip, spray] = pw; let q = this.all.get(id); if (!q) { if (rip < 0.01) return pw; q = new Track(); this.fx.add(q.mesh); this.all.set(id, q); } q.seen = t; q.k = spray;
    if (sp < 20) return pw; const fx = vel.x / sp, fz = vel.z / sp, rx = -fz, rz = fx;
    if ((q.sunT -= dt) < 0) { q.sunT = 0.25; let lit = 1; const s = A.uSun.value; for (let i = 1; i < 26 && lit; i++) { const d = i * i * 14; if (T.height(p.x + s.x * d, p.z + s.z * d) > T.water + 2 + s.y * d) lit = 0; } q.sun += (lit - q.sun) * 0.5; } // is this stretch of water in the shade of a mountain?
    const L = q.pts, hx = p.x + fx * 4, hz = p.z + fz * 4, last = L[L.length - 2]; if (L.length && Math.hypot(L[L.length - 1].x - hx, L[L.length - 1].z - hz) > 220) L.length = 0; // respawned somewhere else
    if (L.length < 2 || Math.hypot(last.x - hx, last.z - hz) > STEP) { if (rip > 0.01 || L.length) L.push({ x: hx, z: hz, rx, rz, s: rip * (0.35 + 0.65 * spray), t }); } else Object.assign(L[L.length - 1], { x: hx, z: hz, rx, rz, s: rip * (0.35 + 0.65 * spray), t });
    const far = Math.hypot(cam.x - p.x, cam.z - p.z); if (spray > 0.02 && far < 2600) {
      const P = this.P, y = T.water + 0.2, k = spray, lit = 8 + 0.9 * q.sun, R = Math.random; q.acc += dt * (190 + 430 * k) * k * dens * (1 + 0.5 * ab) * (far > 900 ? 0.5 : 1);
      while (q.acc > 1) {
        q.acc--; const u = R(), back = R() * sp * dt, sd = R() < 0.5 ? -1 : 1; let x = p.x - fx * back, z = p.z - fz * back;
        if (u < 0.62) { const o = 1.4 + R() * 3, b = R() * 14 - 4, e = R(), out = (5 + e * 17) * (0.5 + 0.5 * k) * sd, up = (3 + (1 - e * 0.55) * R() * 15) * (0.35 + 0.65 * k), c = 0.14 + R() * 0.22; x += rx * o * sd - fx * b; z += rz * o * sd - fz * b; const n = R() < 0.34 ? 0.45 + R() * 0.4 : c; /* some of it is dragged along beside the jet */ P.add(lit, x, y, z, vel.x * n + rx * out, up * (n > 0.4 ? 1.25 : 1), vel.z * n + rz * out, 0.6 + R() * 0.7, 0.4, 1.3 + R() * 1.9); } // two sheets thrown aside
        else if (u < 0.92) { const b = 6 + R() * 12, c = 0.2 + R() * 0.22; x -= fx * b; z -= fz * b; P.add(lit, x + (R() - 0.5) * 2.6, y, z + (R() - 0.5) * 2.6, vel.x * c + (R() - 0.5) * 6, (7 + R() * 16) * (0.4 + 0.6 * k) * (1 + 0.25 * ab), vel.z * c + (R() - 0.5) * 6, 0.8 + R() * 0.8, 0.6, 2 + R() * 2.4); } // the plume behind
        else { const b = 16 + R() * 16; x -= fx * b; z -= fz * b; P.add(3, x + (R() - 0.5) * 8, y + 1, z + (R() - 0.5) * 8, vel.x * 0.06, 2 + R() * 4, vel.z * 0.06, 1.4 + R() * 1.2, 1.6, 6 + R() * 4); } // mist that hangs in the air
      }
    }
    return pw;
  }
  /** once per frame, after all aircraft */
  update(t: number, T: Terrain) { const y = T.water; this.P.sea(y); for (const [id, q] of this.all) { q.draw(t, y + 0.12, T.map === 'coast'); if (!q.pts.length && t - q.seen > 1) { q.drop(); this.all.delete(id); } else if (t - q.seen > LIFE + 1) { q.drop(); this.all.delete(id); } } }
  clear() { for (const q of this.all.values()) q.drop(); this.all.clear(); }
  /** rounds and wreckage hitting the water */
  static splash(P: Particles, x: number, y: number, z: number, k = 1) { for (let i = 0; i < 5 * k; i++) P.add(8.7, x + (Math.random() - 0.5) * 0.8, y, z + (Math.random() - 0.5) * 0.8, (Math.random() - 0.5) * 3 * k, (8 + Math.random() * 12) * k, (Math.random() - 0.5) * 3 * k, 0.7 + Math.random() * 0.5, 0.3 * k, 1.6 * k); }
}
