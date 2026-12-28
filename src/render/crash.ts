import * as THREE from 'three';
import type { Particles, Glows } from './fx';
import type { Terrain } from '../../shared/terrain';
import { paintMaterial, setPaint, type JetParts } from './jet';
import { applyAtmo } from './atmo';

interface Fall { id: number; own: boolean; o: THREE.Group; p: THREE.Vector3; v: THREE.Vector3; roll: number; spin: number; t: number; acc: number; k: number; straight: boolean; whole: boolean; hull: THREE.Object3D; phase: number }
interface Site { p: THREE.Vector3; t: number; acc: number; k: number; o: THREE.Object3D | null; pop: number }
interface Torn { o: THREE.Mesh; p: THREE.Vector3; v: THREE.Vector3; ax: THREE.Vector3; t: number; acc: number }
interface Chute { own: boolean; o: THREE.Group; p: THREE.Vector3; v: THREE.Vector3; t: number; dome: THREE.Object3D }
export interface CrashHooks { boom(p: THREE.Vector3, big: number, own: boolean): void }

/** The painted skin with the outer right wing torn off, and that wing on its own. Cut once for each aircraft type. */
const cuts = new Map<number, { hull: THREE.BufferGeometry; wing: THREE.BufferGeometry; x: number }>();
function cut(kind: number, body: THREE.BufferGeometry, span: number) {
  let c = cuts.get(kind); if (c) return c; const P = body.getAttribute('position'), I = body.index, n = I ? I.count : P.count, a: number[] = [], b: number[] = [], x0 = span * 0.42;
  for (let i = 0; i < n; i += 3) { const q = [0, 1, 2].map((j) => (I ? I.getX(i + j) : i + j)), x = (P.getX(q[0]) + P.getX(q[1]) + P.getX(q[2])) / 3, z = (P.getZ(q[0]) + P.getZ(q[1]) + P.getZ(q[2])) / 3, y = P.getY(q[0]); (z > -2.6 && z < 4.6 && y < 0.75 && x > x0 + Math.sin(z * 5.1) * 0.22 + Math.sin(z * 13.7) * 0.12 ? b : a).push(...q); }
  const part = (l: number[]) => { const g = new THREE.BufferGeometry(); for (const k of Object.keys(body.attributes)) g.setAttribute(k, body.getAttribute(k)); g.setIndex(l); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 12); return g; }; c = { hull: part(a), wing: part(b), x: x0 }; cuts.set(kind, c); return c;
}
const burnt = new Map<number, THREE.MeshStandardMaterial>(), soot = new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.95, metalness: 0.2, side: THREE.DoubleSide }); soot.onBeforeCompile = applyAtmo;
const R = () => Math.random() * 2 - 1, FWD = new THREE.Vector3(0, 0, -1);

/** Aircraft that have been shot down: they burn, roll over, dive and hit the ground, and the wreck goes on burning there. */
export class Crashes {
  falls: Fall[] = []; sites: Site[] = []; private torn: Torn[] = []; private chutes: Chute[] = []; /** the last point where your own jet hit the ground */ ownHit: { p: THREE.Vector3; t: number } | null = null;
  constructor(private scene: THREE.Scene, private P: Particles, private T: () => Terrain, private tex: number, private hooks: CrashHooks) {}
  /** does the slow part (cutting the model) before anybody is shot down */
  prep(j: JetParts, span: number) { cut(j.kind, this.body(j).geometry, span); }
  private body(j: JetParts) { return j.ext.children.find((o) => (o as THREE.Mesh).isMesh && (o as THREE.Mesh).material === j.mat) as THREE.Mesh; }
  private copy(j: JetParts, skin: number, span: number, whole: boolean): THREE.Object3D {
    const key = skin * 8 + j.kind; let m = burnt.get(key); if (!m) { m = paintMaterial(skin, this.tex, j.kind); m.userData.u.uDmg.value = 1; setPaint(m, skin, this.tex, 0.55); m.side = THREE.DoubleSide; burnt.set(key, m); } const o = j.ext.clone(true), c = cut(j.kind, this.body(j).geometry, span), src = this.body(j), box = new THREE.Vector3();
    const kill: THREE.Object3D[] = []; o.children.forEach((k, i) => { const from = j.ext.children[i]; k.position.copy(from.position); if (from === src && !whole) (k as THREE.Mesh).geometry = c.hull; if (!from.visible && !j.missiles.includes(from)) kill.push(k); const mesh = k as THREE.Mesh; if (!whole) { box.copy(k.position); if (mesh.isMesh && k !== o.children[j.ext.children.indexOf(src)] && !k.position.lengthSq()) { mesh.geometry.computeBoundingBox(); mesh.geometry.boundingBox!.getCenter(box); } if (box.x > c.x * 0.9 && box.z < 4.2) kill.push(k); } if (whole && (from === j.canopy || from === j.pilot)) kill.push(k); }); kill.forEach((k) => k.removeFromParent());
    o.traverse((k) => { const q = k as THREE.Mesh; if (!q.isMesh) return; k.layers.enable(0); q.castShadow = q.receiveShadow = false; if (q.material === j.mat) q.material = m!; }); return o;
  }
  /** `how`: 'eject' leaves the aircraft whole and puts the pilot under a parachute */
  down(id: number, own: boolean, j: JetParts, skin: number, span: number, p: THREE.Vector3, q: THREE.Quaternion, v: THREE.Vector3, how: string, k: number) {
    if (how === 'crash') { const o = new THREE.Group(); o.add(this.copy(j, skin, span, false)); o.scale.setScalar(k); this.scene.add(o); this.impact(p.clone().setY(this.T().height(p.x, p.z)), v, k, own, o); return; } const whole = how === 'eject'; while (this.falls.length > 4) this.falls.shift()!.o.removeFromParent();
    const hull = this.copy(j, skin, span, whole), o = new THREE.Group(); o.add(hull); o.position.copy(p); this.scene.add(o); const e = new THREE.Euler().setFromQuaternion(q, 'YXZ'); this.falls.push({ id, own, o, p: p.clone(), v: v.clone().clampLength(90, 330), roll: e.z, spin: whole ? 0.35 : 1.2, t: 0, acc: 0, k, straight: false, whole, hull, phase: Math.random() * 6 });
    if (!whole) { const c = cut(j.kind, this.body(j).geometry, span), w = new THREE.Mesh(c.wing, burnt.get(skin * 8 + j.kind)!); w.position.copy(p); w.quaternion.copy(q); w.scale.setScalar(k); this.scene.add(w); while (this.torn.length > 4) this.torn.shift()!.o.removeFromParent(); const r = new THREE.Vector3(1, 0.5, 0.4).applyQuaternion(q); this.torn.push({ o: w, p: p.clone(), v: v.clone().multiplyScalar(0.82).addScaledVector(r, 24), ax: new THREE.Vector3(R(), R(), 2 + R()).normalize(), t: 0, acc: 0 }); }
    else { const c = this.chute(); c.o.position.copy(p); this.scene.add(c.o); this.chutes.push({ ...c, own, p: p.clone().add(new THREE.Vector3(0, 4, 0)), v: v.clone().multiplyScalar(0.75).add(new THREE.Vector3(0, 34, 0)), t: 0 }); }
  }
  private chute() {
    const o = new THREE.Group(), dome = new THREE.Group(), g = new THREE.SphereGeometry(3.6, 20, 8, 0, Math.PI * 2, 0, 1.25), n = g.getAttribute('position').count, col = new Float32Array(n * 3); for (let i = 0; i < n; i++) { const s = (i % 21) % 4 < 2; col.set(s ? [0.85, 0.32, 0.08] : [0.86, 0.86, 0.82], i * 3); } g.setAttribute('color', new THREE.BufferAttribute(col, 3)); const m = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.9 }); m.onBeforeCompile = applyAtmo; const d = new THREE.Mesh(g, m); d.position.y = 4.6; dome.add(d);
    const pts: number[] = []; for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; pts.push(Math.cos(a) * 3.4, 5.75, Math.sin(a) * 3.4, 0, 0.6, 0); } const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); dome.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0x9a9a92 })));
    const man = new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 0.9, 4, 10), new THREE.MeshStandardMaterial({ color: 0x3f4a35, roughness: 0.95 })), head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), new THREE.MeshStandardMaterial({ color: 0xc8cbc4, roughness: 0.5 })); for (const k of [man, head]) (k.material as THREE.Material).onBeforeCompile = applyAtmo; head.position.y = 0.85; o.add(dome, man, head); return { o, dome };
  }
  clear() { for (const l of [this.falls, this.torn, this.chutes]) for (const f of l) f.o.removeFromParent(); for (const s of this.sites) s.o?.removeFromParent(); this.falls = []; this.torn = []; this.chutes = []; this.sites = []; this.ownHit = null; }
  /** your own parachute after an ejection */
  chuteAt() { return this.chutes.find((c) => c.own && c.t < 6)?.p; }
  own() { return this.falls.find((f) => f.own); }
  /** seconds until this aircraft reaches the ground, at the speed it is falling now */
  eta(f: Fall) { const T = this.T(); let y = f.p.y, vy = f.v.y; for (let t = 0; t < 14; t += 0.2) { vy = Math.max(vy - 17 * 0.2, -260); y += vy * 0.2; if (y < T.height(f.p.x + f.v.x * t * 0.8, f.p.z + f.v.z * t * 0.8)) return t; } return 14; }
  /** film cut for your own loss: carry on a couple of seconds before the impact. Returns the point of impact. */
  skipTo(f: Fall, lead: number): THREE.Vector3 { const T = this.T(), d = new THREE.Vector3(f.v.x, 0, f.v.z).setLength(0.62); d.y = -0.78; const hit = new THREE.Vector3(f.p.x + f.v.x * 2.5, 0, f.p.z + f.v.z * 2.5); let best = hit, bs = 1e9; for (let i = 0; i < 24; i++) { const a = i * 2.4, r = i * 38, x = hit.x + Math.cos(a) * r, z = hit.z + Math.sin(a) * r, s = T.slope(x, z) * 500 + r * 0.35 + (T.raw(x, z) < T.water ? 60 : 0); let clear = true; for (let u = 30; u < 400; u += 30) if (T.height(x - d.x * u, z - d.z * u) > T.height(x, z) - d.y * u - 12) clear = false; if (clear && s < bs) { bs = s; best = new THREE.Vector3(x, 0, z); } } best.y = T.height(best.x, best.z); const V = 185; f.v.copy(d).multiplyScalar(V); f.p.copy(best).addScaledVector(d, -V * lead); f.straight = true; f.spin = 3.1; return best; }

  update(dt: number, k: number, cam: THREE.Vector3, G: Glows, t: number) {
    const T = this.T(), P = this.P, W = new THREE.Vector3(), Q = new THREE.Quaternion(), E = new THREE.Euler();
    this.falls = this.falls.filter((f) => {
      f.t += dt; const was = f.p.clone(); if (!f.straight) { f.spin += ((f.whole ? 1.1 : 3.4) - f.spin) * dt * 0.8; f.v.y = Math.max(f.v.y - (f.whole ? 9 : 17) * dt, -260); const h = Math.exp(-dt * 0.16); f.v.x *= h; f.v.z *= h; /* a wing short: the path curls */ const a = dt * 0.12, x = f.v.x; f.v.x = x * Math.cos(a) - f.v.z * Math.sin(a); f.v.z = x * Math.sin(a) + f.v.z * Math.cos(a); } f.p.addScaledVector(f.v, dt); f.roll += f.spin * dt;
      Q.setFromUnitVectors(FWD, W.copy(f.v).normalize()); { const a = Math.atan2(-f.v.x, -f.v.z), b = Math.asin(THREE.MathUtils.clamp(f.v.y / f.v.length(), -1, 1)); E.set(b + Math.sin(f.t * 2.3 + f.phase) * 0.14, a + Math.cos(f.t * 1.9 + f.phase) * 0.16, f.roll, 'YXZ'); Q.setFromEuler(E); } if (f.t < 0.5) f.o.quaternion.slerp(Q, 1 - Math.exp(-dt * 7)); else f.o.quaternion.copy(Q); f.o.position.copy(f.p); const d = f.p.distanceTo(cam), big = f.own ? 1 : 1 + THREE.MathUtils.clamp((d - 90) / 450, 0, 1) * 1.8; f.k = big; f.o.scale.setScalar(big); f.o.visible = true;
      // fire along the torn wing and the engine, black smoke behind
      f.acc += dt * 46 * k; while (f.acc > 1) { f.acc--; const u = Math.random(), z = Math.random() * 5.5; W.set(f.whole ? R() * 0.5 : 0.4 + Math.random() * 1.8, 0.3, z).multiplyScalar(big).applyQuaternion(f.o.quaternion).add(f.p).addScaledVector(f.v, -u * dt); P.add(7, W.x, W.y, W.z, f.v.x * 0.1 + R() * 3, f.v.y * 0.1 + R() * 3, f.v.z * 0.1 + R() * 3, 3.6 + Math.random() * 2.6, 1.3 * big, 7 * big); if (!f.whole || f.t > 1.5) { P.add(1, W.x, W.y, W.z, f.v.x * 0.72 + R() * 5, f.v.y * 0.72 + R() * 5, f.v.z * 0.72 + R() * 5, 0.34 + Math.random() * 0.3, 1.1 * big, 2.7 * big); if (Math.random() < 0.3) P.add(2, W.x, W.y, W.z, f.v.x * 0.6 + R() * 30, f.v.y * 0.6 + R() * 30, f.v.z * 0.6 + R() * 30, 0.7, 0.3, 0.08); } }
      if (!f.whole || f.t > 1.5) { W.set(1.2, 0.2, 2.5).applyQuaternion(f.o.quaternion).multiplyScalar(big).add(f.p); G.put(W, 9, 0.45 + 0.25 * Math.random(), 7, 2.9, 0.9); }
      const g = T.height(f.p.x, f.p.z); if (f.p.y > g + 1.5 && f.t < 40) return true; const u = THREE.MathUtils.clamp((was.y - g) / Math.max(0.01, was.y - f.p.y), 0, 1); f.p.lerpVectors(was, f.p, u); f.p.y = T.height(f.p.x, f.p.z); this.impact(f.p, f.v, big, f.own, f.o); return false;
    });
    this.torn = this.torn.filter((q) => { q.t += dt; const s = q.v.length(); q.v.multiplyScalar(Math.max(0, 1 - dt * 0.004 * s)); q.v.y -= 9.8 * dt; q.p.addScaledVector(q.v, dt); q.o.position.copy(q.p); q.o.quaternion.premultiply(Q.setFromAxisAngle(q.ax, dt * 5.5)); q.acc += dt * 20 * k; while (q.acc > 1) { q.acc--; if (q.t < 6) { W.set(2.4, 0, 1.4).multiplyScalar(q.o.scale.x).applyQuaternion(q.o.quaternion).add(q.p); P.add(0, W.x, W.y, W.z, q.v.x * 0.1, q.v.y * 0.1, q.v.z * 0.1, 2.4, 0.7, 4); if (q.t < 3) P.add(1, W.x, W.y, W.z, q.v.x * 0.6, q.v.y * 0.6, q.v.z * 0.6, 0.3, 0.6, 1.5); } } if (q.t < 25 && q.p.y > T.height(q.p.x, q.p.z)) return true; q.o.removeFromParent(); return false; });
    this.chutes = this.chutes.filter((c) => { c.t += dt; const open = THREE.MathUtils.clamp((c.t - 1.1) / 0.8, 0, 1), s = c.v.length(); c.v.multiplyScalar(Math.max(0, 1 - dt * (0.004 + open * 0.11) * s)); c.v.y -= 9.8 * dt; c.p.addScaledVector(c.v, dt); c.o.position.copy(c.p); c.o.rotation.set(Math.sin(c.t * 1.3) * 0.16 * open, 0, Math.cos(c.t * 1.1) * 0.16 * open); c.dome.visible = c.t > 0.9; c.dome.scale.set(0.15 + open * 0.85, 0.6 + open * 0.4, 0.15 + open * 0.85); if (c.t < 0.5) P.add(1, c.p.x, c.p.y - 1, c.p.z, c.v.x * 0.8, c.v.y * 0.4, c.v.z * 0.8, 0.3, 0.5, 1.4); if (c.t < 45 && c.p.y > T.height(c.p.x, c.p.z) + 1) return true; c.o.removeFromParent(); return false; });
    // burning wreckage on the ground: flames, embers and a tall column of black smoke
    this.sites = this.sites.filter((s) => {
      s.t += dt; const f = THREE.MathUtils.clamp((26 - s.t) / 8, 0, 1), far = s.p.distanceTo(cam) > 9000; if (!far) { s.acc += dt * 26 * k * (0.35 + f * 0.65); while (s.acc > 1) { s.acc--; const r = Math.random(), a = Math.random() * 6.28, x = s.p.x + Math.cos(a) * r * 7 * s.k, z = s.p.z + Math.sin(a) * r * 7 * s.k, y = T.height(x, z); if (Math.random() < 0.55) P.add(1, x, y + 0.6, z, R() * 2, 9 + Math.random() * 9, R() * 2, 0.7 + Math.random() * 0.7, 2.6 * s.k * f, 5.2 * s.k * f); if (Math.random() < 0.5) P.add(7, x * 0.6 + s.p.x * 0.4, y + 4 * s.k, z * 0.6 + s.p.z * 0.4, 7 + R() * 3, 34 + Math.random() * 22, 4 + R() * 3, 7 + Math.random() * 4, 4 * s.k, 15 * s.k); if (Math.random() < 0.2 * f) P.add(2, x, y + 1, z, R() * 16, 22 + Math.random() * 22, R() * 16, 1.6, 0.32, 0.08); } if (f > 0) { W.copy(s.p).y += 3; G.put(W, 26 * s.k, (0.32 + Math.random() * 0.14) * f, 7, 2.6, 0.7); } }
      if (s.pop && s.t > s.pop) { s.pop = 0; P.burst([s.p.x + R() * 5, s.p.y + 3, s.p.z + R() * 5], [0, 14, 0], 0.9 * s.k); this.hooks.boom(s.p, 0.9, false); } if (s.t < 40) return true; s.o?.removeFromParent(); return false;
    });
  }
  private impact(p: THREE.Vector3, v: THREE.Vector3, k: number, own: boolean, o: THREE.Object3D | null) {
    const T = this.T(), P = this.P, sea = T.raw(p.x, p.z) < T.water - 0.5, g = [p.x, p.y + 2, p.z]; if (own) this.ownHit = { p: p.clone(), t: 0 }; const f = new THREE.Vector3(v.x, 0, v.z).clampLength(0, 60);
    if (sea) { for (let i = 0; i < 60; i++) { const a = Math.random() * 6.28, r = Math.random(); P.add(3, p.x + Math.cos(a) * 4, p.y + 1, p.z + Math.sin(a) * 4, Math.cos(a) * r * 26 + f.x * 0.3, 26 + Math.random() * 70 * (1 - r * 0.6), Math.sin(a) * r * 26 + f.z * 0.3, 2.4 + Math.random() * 2, 3 * k, 15 * k); } P.burst(g, [f.x * 0.2, 10, f.z * 0.2], 1.1 * k); o?.removeFromParent(); this.hooks.boom(p, 1.6, own); return; }
    P.burst(g, [f.x * 0.45, 20, f.z * 0.45], 2.7 * k); // the fireball rolls on in the direction of flight
    for (let i = 0; i < 26; i++) P.add(1, p.x + R() * 6, p.y + 2, p.z + R() * 6, f.x * (0.4 + Math.random() * 1.6) + R() * 16, 14 + Math.random() * 52, f.z * (0.4 + Math.random() * 1.6) + R() * 16, 1 + Math.random() * 1.1, 6 * k, 17 * k);
    for (let i = 0; i < 34; i++) { const a = (i / 34) * 6.283, s = 34 + Math.random() * 26; P.add(5, p.x + Math.cos(a) * 5, p.y + 1.5, p.z + Math.sin(a) * 5, Math.cos(a) * s, 5 + Math.random() * 9, Math.sin(a) * s, 2.8 + Math.random() * 1.6, 3.5 * k, 17 * k); } // dust ring
    for (let i = 0; i < 26; i++) P.add(7, p.x + R() * 7, p.y + 5 + Math.random() * 14, p.z + R() * 7, f.x * 0.3 + R() * 12, 18 + Math.random() * 58, f.z * 0.3 + R() * 12, 6 + Math.random() * 5, 6 * k, 19 * k);
    for (let i = 0; i < 60; i++) { const a = Math.random() * 6.28, s = 30 + Math.random() * 80; P.add(2, p.x, p.y + 2, p.z, Math.cos(a) * s + f.x, 20 + Math.random() * 75, Math.sin(a) * s + f.z, 1.6 + Math.random() * 1.6, 0.55 * k, 0.12); }
    if (o) { o.traverse((m) => { const q = m as THREE.Mesh; if (q.isMesh) q.material = soot; }); o.position.set(p.x, p.y + 1.2 * k, p.z); o.quaternion.setFromEuler(new THREE.Euler(-0.62, Math.atan2(-v.x, -v.z), 0.5 + R() * 0.4, 'YXZ')); o.position.addScaledVector(FWD.clone().applyQuaternion(o.quaternion), 1.5); }
    if (this.sites.length > 4) this.sites.shift()!.o?.removeFromParent(); this.sites.push({ p: p.clone(), t: 0, acc: 0, k, o, pop: 0.55 + Math.random() * 0.5 }); this.hooks.boom(p, 2.6, own);
  }
}
