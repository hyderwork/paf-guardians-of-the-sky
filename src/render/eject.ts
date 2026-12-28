import * as THREE from 'three';
import { burner, type Particles, type Glows } from './fx';
import type { JetParts } from './jet';
import { at, box, cyl, merge } from './geo';
import { A, applyAtmo } from './atmo';

// An ejection from start to landing: canopy off, rocket seat with the pilot in it, stabilising chute, the seat drops away,
// the main parachute streams out and fills. Metres and seconds; the figure's origin is his hips, -Z is forward, +Y up.

type RGB = [number, number, number];
/** seconds after the handle is pulled */
export const EJ = { go: 0.3, burn: 0.55, drogue: 0.85, part: 1.85, open: 2.05, full: 3.05 };
const HIP = new THREE.Vector3(0, 0.12, -3.86), UP = new THREE.Vector3(0, 1, 0), S = Math.sin, C = Math.cos, clamp = THREE.MathUtils.clamp, ease = THREE.MathUtils.smoothstep;

const std = (o: THREE.MeshStandardMaterialParameters) => { const m = new THREE.MeshStandardMaterial(o); m.onBeforeCompile = applyAtmo; return m; };
let mats: { cloth: THREE.MeshStandardMaterial; hard: THREE.MeshStandardMaterial; visor: THREE.MeshStandardMaterial; silk: THREE.MeshStandardMaterial; line: THREE.LineBasicMaterial } | null = null;
const M = () => (mats ??= { cloth: std({ vertexColors: true, roughness: 0.92 }), hard: std({ vertexColors: true, roughness: 0.42, metalness: 0.25 }), visor: std({ color: 0x07090d, roughness: 0.07, metalness: 0.75, envMapIntensity: 1.6 }), silk: std({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide }), line: new THREE.LineBasicMaterial({ color: 0x8d8c80 }) });
/** many coloured parts as one mesh */
function tinted(list: [THREE.BufferGeometry, RGB][]): THREE.BufferGeometry {
  const g = merge(list.map((l) => l[0])), c: number[] = []; for (const [p, k] of list) for (let i = 0; i < p.getAttribute('position').count; i++) c.push(...k); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); return g;
}
const caps = (r: number, l: number) => new THREE.CapsuleGeometry(r, l, 5, 12), ball = (r: number, x = 1, y = 1, z = 1) => { const g = new THREE.SphereGeometry(r, 18, 14); g.scale(x, y, z); return g; };
const SUIT: RGB = [0.15, 0.17, 0.095], GSUIT: RGB = [0.1, 0.12, 0.065], VEST: RGB = [0.045, 0.055, 0.035], STRAP: RGB = [0.23, 0.21, 0.14], BOOT: RGB = [0.012, 0.012, 0.012], GLOVE: RGB = [0.09, 0.1, 0.065], STEEL: RGB = [0.3, 0.31, 0.32], DARK: RGB = [0.045, 0.047, 0.05], GREY: RGB = [0.17, 0.175, 0.18], YEL: RGB = [0.75, 0.5, 0.02], RED: RGB = [0.5, 0.03, 0.02], PAD: RGB = [0.09, 0.085, 0.05], WHITE: RGB = [0.62, 0.63, 0.62];

export interface Man { o: THREE.Group; pose(k: number, t: number): void }
/** k 0: sitting, hands on the handle between his knees. 1: hanging in the harness, hands on the risers. */
export function pilotFigure(): Man {
  const o = new THREE.Group(), m = M(), mesh = (g: THREE.BufferGeometry, k: THREE.Material, p: THREE.Object3D) => { const x = new THREE.Mesh(g, k); x.castShadow = x.receiveShadow = true; p.add(x); return x; };
  const strap = (s: number): [THREE.BufferGeometry, RGB][] => [[at(box(0.045, 0.46, 0.02), s * 0.095, 0.3, -0.142, -0.06, 0, s * 0.07), STRAP], [at(box(0.045, 0.4, 0.02), s * 0.1, 0.3, 0.135, 0.05, 0, s * 0.06), STRAP], [at(box(0.05, 0.03, 0.27), s * 0.112, 0.515, 0), STRAP], [at(box(0.05, 0.24, 0.02), s * 0.13, 0.0, -0.1, -0.5, 0, s * -0.5), STRAP], [at(box(0.062, 0.045, 0.02), s * 0.1, 0.42, -0.158), STEEL]];
  const chest = caps(0.155, 0.26); chest.scale(1.16, 1, 0.82); const belly = ball(0.165, 1.05, 0.8, 0.82), collar = new THREE.TorusGeometry(0.115, 0.045, 8, 18, Math.PI * 1.5); collar.rotateZ(-Math.PI * 0.25 - Math.PI / 2); collar.rotateX(Math.PI / 2);
  mesh(tinted([[at(chest, 0, 0.32, 0), SUIT], [at(belly, 0, 0.04, 0), SUIT], [at(box(0.33, 0.27, 0.05), 0, 0.27, -0.118), VEST], [at(box(0.09, 0.1, 0.045), -0.1, 0.22, -0.155), VEST], [at(box(0.09, 0.1, 0.045), 0.1, 0.22, -0.155), VEST], [at(box(0.07, 0.12, 0.04), 0.1, 0.35, -0.15), GSUIT], [at(collar, 0, 0.5, -0.005), PAD], [at(box(0.34, 0.05, 0.27), 0, 0.09, 0), STRAP], [at(box(0.07, 0.07, 0.03), 0, 0.1, -0.15), STEEL], [at(cyl(0.055, 0.06, 0.1, 12), 0, 0.55, 0), SUIT], [at(box(0.07, 0.035, 0.004), -0.09, 0.36, -0.148), WHITE], ...strap(1), ...strap(-1)]), m.cloth, o);
  // helmet with its dark visor, oxygen mask and hose
  const head = new THREE.Group(); head.position.set(0, 0.7, -0.005); o.add(head); const rim = new THREE.TorusGeometry(0.132, 0.011, 8, 26, Math.PI * 1.1); rim.rotateZ(-Math.PI * 0.05); rim.rotateX(-0.42);
  mesh(tinted([[ball(0.142, 0.95, 1.04, 1.12), WHITE], [at(ball(0.06, 0.5, 1.25, 1.1), 0.118, -0.035, 0.01), GREY], [at(ball(0.06, 0.5, 1.25, 1.1), -0.118, -0.035, 0.01), GREY], [at(box(0.035, 0.012, 0.24), 0, 0.148, -0.01), RED], [at(rim, 0, 0.012, -0.045), DARK], [at(box(0.05, 0.04, 0.05), 0, 0.11, -0.135, 0.5), DARK]]), m.hard, head);
  mesh(at(new THREE.SphereGeometry(0.15, 26, 14, Math.PI * 1.16, Math.PI * 0.68, 1.05, 0.72), 0, 0.012, -0.012), m.visor, head);
  const hose = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[0, -0.1, -0.155], [0.01, -0.17, -0.19], [0.045, -0.28, -0.2], [0.085, -0.38, -0.175]].map((p) => new THREE.Vector3(...(p as RGB)))), 14, 0.017, 7); const mask = ball(0.056, 0.92, 1.12, 0.95);
  mesh(tinted([[at(mask, 0, -0.068, -0.125, 0.25), DARK], [at(cyl(0.022, 0.026, 0.05, 10), 0, -0.095, -0.175, 1.1), GREY], [hose, DARK], [at(box(0.27, 0.018, 0.012), 0, -0.055, -0.1), DARK], [at(cyl(0.062, 0.068, 0.1, 12), 0, -0.135, 0.015), SUIT]]), m.cloth, head);
  const limb = (p: THREE.Object3D, x: number, y: number, z: number, g: [THREE.BufferGeometry, RGB][]) => { const j = new THREE.Group(); j.position.set(x, y, z); p.add(j); mesh(tinted(g), m.cloth, j); return j; }, J: { s: number; ua: THREE.Group; fa: THREE.Group; th: THREE.Group; sh: THREE.Group }[] = [];
  for (const s of [-1, 1]) {
    const ua = limb(o, s * 0.205, 0.45, 0, [[at(caps(0.053, 0.2), 0, -0.13, 0), SUIT], [ball(0.07), SUIT], [at(box(0.012, 0.075, 0.075), s * 0.053, -0.1, 0), s > 0 ? RED : GSUIT]]), fa = limb(ua, 0, -0.28, 0, [[at(caps(0.043, 0.18), 0, -0.11, 0), SUIT], [ball(0.05), SUIT], [at(cyl(0.05, 0.045, 0.07, 10), 0, -0.21, 0), GLOVE], [at(ball(0.046, 0.8, 1.35, 1), 0, -0.275, 0), GLOVE], [at(caps(0.013, 0.035), s * -0.035, -0.26, -0.025, 0.5), GLOVE]]);
    const th = limb(o, s * 0.098, 0, 0, [[at(caps(0.082, 0.3), 0, -0.2, 0), SUIT], [at(caps(0.087, 0.2), 0, -0.21, -0.004), GSUIT], [at(box(0.1, 0.13, 0.03), 0, -0.26, -0.078), VEST], [at(box(0.185, 0.045, 0.19), 0, -0.1, 0), STRAP]]), sh = limb(th, 0, -0.43, 0, [[ball(0.07), SUIT], [at(caps(0.06, 0.27), 0, -0.18, 0.005), GSUIT], [at(cyl(0.056, 0.052, 0.16, 12), 0, -0.36, 0), BOOT], [at(ball(0.062, 0.85, 0.75, 2.05), 0, -0.45, -0.055), BOOT], [at(box(0.095, 0.03, 0.27), 0, -0.482, -0.05), DARK], [at(box(0.135, 0.03, 0.14), 0, -0.24, 0), STRAP]]);
    J.push({ s, ua, fa, th, sh });
  }
  const pose = (k: number, t: number) => { const L = THREE.MathUtils.lerp, w = S(t * 2.1) * k, w2 = S(t * 1.7 + 1) * k; for (const j of J) { j.ua.rotation.set(L(0.62, 2.72, k), 0, L(j.s * -0.34, j.s * 0.16, k)); j.fa.rotation.set(L(0.72, 0.42, k), 0, L(j.s * -0.42, j.s * -0.12, k)); j.th.rotation.set(L(1.42, 0.3, k) + w * 0.09 * j.s, 0, L(j.s * 0.05, j.s * 0.1, k)); j.sh.rotation.x = L(-1.22, -0.42, k) - w2 * 0.1 * j.s; } head.rotation.set(L(0.02, -0.22 + w * 0.05, k), w2 * 0.22, 0); };
  pose(0, 0); return { o, pose };
}

/** Rocket seat: rails and gun behind, headbox with the canopy breakers and the stabilising chute, survival pack in the pan, yellow handle. */
export function rocketSeat(): { o: THREE.Group; drogue: THREE.Group; fire: ReturnType<typeof burner>[] } {
  const o = new THREE.Group(), m = M(), p: [THREE.BufferGeometry, RGB][] = [], add = (g: THREE.BufferGeometry, c: RGB) => { p.push([g, c]); };
  add(at(box(0.4, 0.9, 0.045), 0, 0.4, 0.2), DARK); for (const s of [-1, 1]) { add(at(box(0.05, 1.34, 0.1), s * 0.205, 0.36, 0.235), GREY); add(at(cyl(0.028, 0.028, 1.3, 12), s * 0.12, 0.36, 0.275), STEEL); for (const y of [-0.15, 0.3, 0.75]) add(at(box(0.03, 0.07, 0.05), s * 0.205, y, 0.305), STEEL);
    add(at(box(0.025, 0.3, 0.5), s * 0.245, -0.06, -0.02), GREY); add(at(box(0.03, 0.09, 0.34), s * 0.235, 0.12, -0.03, -0.12), GREY); add(at(box(0.004, 0.09, 0.09), s * 0.259, -0.05, 0.06, 0.78), RED); add(at(box(0.004, 0.025, 0.2), s * 0.259, -0.15, -0.1), WHITE);
    add(at(cyl(0.012, 0.02, 0.13, 8), s * 0.15, 1.13, 0.17), STEEL); add(at(cyl(0.045, 0.045, 0.13, 14), s * 0.1, -0.3, 0.05, 0.25), STEEL); add(at(cyl(0.035, 0.06, 0.07, 14), s * 0.1, -0.385, 0.03, 0.25), DARK); add(at(cyl(0.03, 0.03, 0.42, 12), s * 0.275, 0.52, 0.2), s > 0 ? GREY : STEEL); add(at(cyl(0.034, 0.034, 0.05, 12), s * 0.275, 0.75, 0.2), RED); }
  add(at(cyl(0.05, 0.05, 1.36, 14), 0, 0.3, 0.29), STEEL); add(at(box(0.44, 0.24, 0.2), 0, 0.93, 0.2), GREY); add(at(box(0.36, 0.05, 0.17), 0, 1.07, 0.2), DARK); add(at(box(0.27, 0.2, 0.06), 0, 0.77, 0.15, -0.06), PAD); add(at(box(0.34, 0.5, 0.05), 0, 0.33, 0.165), PAD); // back cushion and headrest
  add(at(box(0.46, 0.13, 0.5), 0, -0.2, -0.02), GREY); add(at(box(0.39, 0.055, 0.46), 0, -0.11, -0.03), PAD); add(at(box(0.44, 0.05, 0.05), 0, -0.16, -0.27), DARK); add(at(cyl(0.05, 0.05, 0.4, 14), 0, -0.29, 0.13, 0, 0, Math.PI / 2), DARK);
  { const n = 10; for (let i = 0; i < n; i++) { const a = Math.PI * (0.02 + (i / (n - 1)) * 0.96), r = 0.062; add(at(cyl(0.012, 0.012, 0.025, 8), C(a) * r, S(a) * r + 0.0, -0.285, 0, 0, a), i % 2 ? YEL : BOOT); } for (const s of [-1, 1]) add(at(cyl(0.012, 0.012, 0.09, 8), s * 0.062, -0.045, -0.285), s > 0 ? YEL : BOOT); }
  const k = new THREE.Mesh(tinted(p), m.hard); k.castShadow = k.receiveShadow = true; o.add(k);
  // small ribbon chute on a long strop: it trails straight behind the airflow
  const drogue = new THREE.Group(), g = new THREE.SphereGeometry(0.72, 24, 7, 0, Math.PI * 2, 0.16, 1.2), n = g.getAttribute('position').count, col = new Float32Array(n * 3); for (let i = 0; i < n; i++) { const r = Math.floor(i / 25); col.set(r % 2 ? [0.55, 0.55, 0.5] : [0.36, 0.37, 0.3], i * 3); } g.setAttribute('color', new THREE.BufferAttribute(col, 3)); const d = new THREE.Mesh(g, m.silk); d.position.y = 3.3; drogue.add(d);
  const l: number[] = []; for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.283; l.push(C(a) * 0.7, 3.42, S(a) * 0.7, 0, 1.1, 0); } l.push(0, 1.1, 0, 0, 0, 0); const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(l, 3)); drogue.add(new THREE.LineSegments(lg, m.line)); drogue.position.set(0, 1.1, 0.2); drogue.visible = false; o.add(drogue);
  const fire = [-1, 1].map((s) => { const f = burner(0); f.mesh.scale.set(0.17, 0.17, 0.3); f.mesh.position.set(s * 0.1, -0.41, 0.02); f.mesh.rotation.x = Math.PI / 2 + 0.12; f.mesh.visible = false; o.add(f.mesh); return f; }); return { o, drogue, fire };
}

const GORES = 24, COL = 5, ROW = 11, RAD = 3.7;
/** Round personnel parachute of 24 gores. `set(k)`: 0 a thin streamer, 1 filled. */
export function parachute(): { o: THREE.Group; set(k: number, t: number): void } {
  const o = new THREE.Group(), m = M(), n = GORES * COL * ROW, pos = new Float32Array(n * 3), col = new Float32Array(n * 3), idx: number[] = [], g = new THREE.BufferGeometry(), pal: RGB[] = [[0.72, 0.72, 0.67], [0.78, 0.17, 0.025], [0.42, 0.36, 0.22], [0.12, 0.17, 0.07]];
  for (let i = 0; i < GORES; i++) for (let c = 0; c < COL; c++) for (let r = 0; r < ROW; r++) { const v = (i * COL + c) * ROW + r, p = pal[Math.floor(i / (GORES / 4)) % 4], e = c === 0 || c === COL - 1 ? 0.8 : 1; col.set(p.map((x) => x * e), v * 3); if (c < COL - 1 && r < ROW - 1) idx.push(v, v + ROW, v + 1, v + 1, v + ROW, v + ROW + 1); }
  const P = new THREE.BufferAttribute(pos, 3); g.setAttribute('position', P); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setIndex(idx); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 7, 0), 9); const dome = new THREE.Mesh(g, m.silk); dome.castShadow = true; o.add(dome);
  const L = new Float32Array(GORES * 6), lg = new THREE.BufferGeometry(), LP = new THREE.BufferAttribute(L, 3); lg.setAttribute('position', LP); lg.boundingSphere = g.boundingSphere; o.add(new THREE.LineSegments(lg, m.line));
  const riser = new THREE.Mesh(tinted([-1, 1].flatMap((s) => [-1, 1].map((f) => { const a = new THREE.Vector3(s * 0.12, 0.5, f * 0.05), b = new THREE.Vector3(s * 0.2, 1.42, f * 0.12), d = b.clone().sub(a), q = box(0.035, d.length(), 0.008); q.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d.clone().normalize())); q.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2); return [q, STRAP] as [THREE.BufferGeometry, RGB]; }))), m.cloth); o.add(riser);
  const at2 = (a: number, u: number, seam: number, k: number, t: number, out: Float32Array, i: number) => {
    const w = ease(k * 1.75 - u * 0.75, 0, 1), phi = 0.07 + u * 1.72, puff = 1 - 0.075 * u * (1 - seam), br = 1 + 0.012 * S(t * 3.1 + a * 2) * w, fr = RAD * S(phi) * puff * br, fy = 6.7 + 2.35 * C(phi) - (1 - seam) * -0.1 * u, sr = (0.05 + 0.24 * S(u * 2.6)) * (1 + 0.45 * S(a * 7 + u * 9 + t * 26)), sy = 6.2 + (1 - u) * 3.6, r = sr + (fr - sr) * w, st = Math.min(1, 0.12 + k * 6);
    out[i] = C(a) * r + S(t * 17 + u * 4) * 0.12 * (1 - w); out[i + 1] = (sy + (fy - sy) * w) * st; out[i + 2] = S(a) * r + C(t * 14 + u * 5) * 0.12 * (1 - w);
  };
  const set = (k: number, t: number) => {
    for (let i = 0; i < GORES; i++) { for (let c = 0; c < COL; c++) { const f = c / (COL - 1), a = ((i + f) / GORES) * 6.28318, seam = S(f * Math.PI); for (let r = 0; r < ROW; r++) at2(a, r / (ROW - 1), seam, k, t, pos, ((i * COL + c) * ROW + r) * 3); } const v = (i * COL * ROW + ROW - 1) * 3, a = (i / GORES) * 6.28318; L.set([pos[v], pos[v + 1], pos[v + 2], Math.sign(C(a) || 1) * 0.2, 1.42, Math.sign(S(a) || 1) * 0.12], i * 6); }
    P.needsUpdate = LP.needsUpdate = true; g.computeVertexNormals();
  }; set(0, 0); return { o, set };
}

interface Bit { o: THREE.Object3D; p: THREE.Vector3; v: THREE.Vector3; ax: THREE.Vector3; w: number; drag: number; t: number; drogue?: THREE.Object3D }
export interface Flight { own: boolean; o: THREE.Group; man: Man; seat: ReturnType<typeof rocketSeat> | null; chute: ReturnType<typeof parachute>; from: { o: THREE.Object3D; v: THREE.Vector3; p: THREE.Vector3 }; p: THREE.Vector3; v: THREE.Vector3; q: THREE.Quaternion; dir: THREE.Vector3; t: number; k: number; land: number; canopy: THREE.Object3D | null; acc: number }
/** Everybody who has left his aircraft. */
export class Ejections {
  list: Flight[] = []; private bits: Bit[] = [];
  constructor(private scene: THREE.Scene, private P: Particles) {}
  add(own: boolean, j: JetParts, from: Flight['from'], k: number) {
    if (own) for (const e of this.list) e.own = false; while (this.list.length > 3) this.drop(this.list.shift()!.o);
    const o = new THREE.Group(), man = pilotFigure(), seat = rocketSeat(), chute = parachute(); chute.o.visible = false; o.add(man.o, seat.o, chute.o); this.scene.add(o); const glass = new THREE.Group(), c = j.canopy.clone(true), mid = new THREE.Vector3(0, 0.9, -3.7); c.position.sub(mid); c.rotation.set(0, 0, 0); c.visible = true; c.traverse((x) => { x.layers.enable(0); x.castShadow = false; }); glass.add(c);
    const dir = from.v.clone().setY(0); if (dir.lengthSq() < 1) dir.set(0, 0, -1).applyQuaternion(from.o.quaternion).setY(0); dir.normalize(); const e: Flight = { own, o, man, seat, chute, from, p: from.p.clone(), v: from.v.clone(), q: from.o.quaternion.clone(), dir, t: 0, k, land: 0, canopy: glass, acc: 0 }; this.hold(e); this.list.push(e);
  }
  /** draws everything once, out of sight, so the first real ejection does not stop the picture while shaders compile */
  private warmO: THREE.Group | null = null; private warmN = 0;
  warm(cam: THREE.Vector3) { if (this.warmN) return; this.warmN = 1; const o = (this.warmO = new THREE.Group()), c = parachute(); o.add(pilotFigure().o, rocketSeat().o, c.o); o.position.copy(cam).y -= 3000; o.traverse((x) => { x.frustumCulled = false; }); this.scene.add(o); }
  private drop(o: THREE.Object3D) { o.removeFromParent(); const own = mats && Object.values(mats) as THREE.Material[]; o.traverse((x) => { const m = x as THREE.Mesh; if (m.geometry && own?.includes(m.material as THREE.Material)) m.geometry.dispose(); }); }
  own() { return this.list.find((e) => e.own); }
  private hold(e: Flight) { e.k = e.from.o.scale.x; e.q.copy(e.from.o.quaternion); e.p.copy(HIP).multiplyScalar(e.k).applyQuaternion(e.q).add(e.from.o.position); e.v.copy(e.from.v); }
  clear() { for (const l of [this.list, this.bits]) for (const e of l) this.drop(e.o); this.list = []; this.bits = []; }
  update(dt: number, fx: number, G: Glows, H: (x: number, z: number) => number) {
    const P = this.P, W = new THREE.Vector3(), Q = new THREE.Quaternion(), u = new THREE.Vector3(), R = () => Math.random() * 2 - 1;
    if (this.warmO && ++this.warmN > 4) { this.drop(this.warmO); this.warmO = null; }
    this.list = this.list.filter((e) => {
      const was = e.t; e.t += dt; const t = e.t, k = e.k;
      if (e.canopy && t > 0.02) { const o = e.canopy; e.canopy = null; const q = e.from.o.quaternion; o.quaternion.copy(q); o.scale.setScalar(k); this.scene.add(o); this.bits.push({ o, p: W.set(0, 0.95, -3.7).multiplyScalar(k).applyQuaternion(q).add(e.from.o.position).clone(), v: e.from.v.clone().add(u.set(R() * 2, 15, 2).applyQuaternion(q)), ax: new THREE.Vector3(1, R() * 0.25, R() * 0.35).applyQuaternion(q).normalize(), w: 7, drag: 0.0075, t: 0 }); for (let i = 0; i < 14 * fx; i++) { W.set(R() * 0.4, 0.75, -3.8 + R()).multiplyScalar(k).applyQuaternion(q).add(e.from.o.position); P.add(6, W.x, W.y, W.z, e.from.v.x * 0.9 + R() * 3, e.from.v.y * 0.9 + 5, e.from.v.z * 0.9 + R() * 3, 0.5, 0.15 * k, 0.9 * k); } }
      if (t < EJ.go) { this.hold(e); }
      else {
        u.set(0, 1, 0).applyQuaternion(e.q); const first = was < EJ.go; if (first) { this.hold(e); e.v.addScaledVector(u, 17 * k); }
        const burn = t < EJ.go + EJ.burn, open = clamp((t - EJ.open) / (EJ.full - EJ.open), 0, 1), s = e.v.length(); if (burn) e.v.addScaledVector(u.setY(Math.max(u.y, 0.35)).normalize(), 78 * k * dt);
        if (!e.land) { const drag = (e.seat ? (t > EJ.drogue ? 0.0065 : 0.0022) : 0.004) + open * open * open * 0.125; e.v.multiplyScalar(1 / (1 + dt * drag * s)); e.v.y -= 9.8 * dt; e.p.addScaledVector(e.v, dt); if (first) e.p.addScaledVector(e.from.v, -dt); /* the aircraft has already moved this step */ }
        if (burn) { // two rocket nozzles under the pan: short bright flame, white smoke that stays behind
          e.acc += dt * 300 * fx; const down = W.set(0, -1, 0.12).applyQuaternion(e.q).clone(); while (e.acc > 1) { e.acc--; const b = Math.random() * dt; W.set((Math.random() < 0.5 ? -0.1 : 0.1) * k, -0.45 * k, 0.03 * k).applyQuaternion(e.q).add(e.p).addScaledVector(e.v, -b); const z = 26 + Math.random() * 14; if (Math.random() < 0.3) P.add(2, W.x, W.y, W.z, e.v.x + down.x * z + R() * 7, e.v.y + down.y * z + R() * 7, e.v.z + down.z * z + R() * 7, 0.22, 0.05 * k, 0.02 * k); else P.add(6, W.x + down.x * 1.6, W.y + down.y * 1.6, W.z + down.z * 1.6, e.v.x * 0.6 + down.x * 12 + R() * 2, e.v.y * 0.6 + down.y * 12 + R() * 2, e.v.z * 0.6 + down.z * 12 + R() * 2, 1.3 + Math.random() * 1.3, 0.45 * k, 3.4 * k); }
          G.put(W.copy(down).multiplyScalar(0.62 * k).add(e.p), 1.5 * k, 0.32 + Math.random() * 0.14, 8, 4.4, 1.6);
        }
        // attitude: the drogue, then the canopy, always pulls straight back along the flight path
        const lift = u.copy(e.v).negate().normalize(); if (e.seat) lift.multiplyScalar(t > EJ.drogue ? 0.75 : 0).addScaledVector(UP, 0.6).normalize(); else lift.multiplyScalar(0.35 + open * 2).addScaledVector(UP, 0.5).normalize();
        const sw = e.land ? 0 : e.seat ? 0 : (0.05 + 0.2 * Math.exp(-(t - EJ.open) * 0.4)) * open; lift.x += S(t * 1.35) * sw; lift.z += C(t * 1.1) * sw; if (!e.land) { const cur = W.set(0, 1, 0).applyQuaternion(e.q); Q.setFromUnitVectors(cur, lift.normalize()); const full = Q.multiply(e.q); e.q.slerp(full, 1 - Math.exp(-dt * (burn ? 0.8 : e.seat ? 4 : 5))); if (burn) e.q.multiply(Q.setFromAxisAngle(W.set(1, 0, 0), dt * 0.7)); if (!e.seat) e.q.multiply(Q.setFromAxisAngle(UP, dt * 0.22)); }
        if (e.seat) { for (const f of e.seat.fire) { f.mesh.visible = burn; if (burn) f.set(1, 1, t); } const d = e.seat.drogue, a = clamp((t - EJ.drogue) / 0.22, 0, 1); d.visible = a > 0; if (a > 0) { d.scale.set(0.25 + 0.75 * a, 0.2 + 0.8 * a, 0.25 + 0.75 * a); d.quaternion.setFromUnitVectors(UP, W.copy(e.v).negate().normalize().applyQuaternion(Q.copy(e.q).invert())); d.rotateY(t * 5); }
          if (t > EJ.part) { const q = e.seat; e.seat = null; q.o.removeFromParent(); q.o.quaternion.copy(e.q); q.o.scale.setScalar(k); this.scene.add(q.o); u.set(0, -0.4, 1).applyQuaternion(e.q); this.bits.push({ o: q.o, p: e.p.clone(), v: e.v.clone().addScaledVector(u, 5).setY(e.v.y - 5), ax: new THREE.Vector3(1, 0.3, 0.2).normalize(), w: 2.6, drag: 0.004, t: 0, drogue: q.drogue }); }
        }
        if (t > EJ.part + 0.08) { e.chute.o.visible = true; if (!e.land) e.chute.set(open < 1 ? open : 1 + 0.06 * Math.exp(-(t - EJ.full) * 1.6) * S((t - EJ.full) * 7), t); }
        e.man.pose(e.land ? 0.75 : ease(t, EJ.part, EJ.full), t);
        const g = H(e.p.x, e.p.z) + 0.95 * k; if (!e.land && e.p.y < g && t > EJ.go + 0.3) { e.land = 0.001; e.v.set(0, 0, 0); } if (e.land) { e.land += dt; const a = Math.min(1, e.land / 2.6), h = 1 - (1 - a) * (1 - a); e.p.y = g; e.q.slerp(Q.setFromAxisAngle(UP, 0.6), Math.min(1, dt * 3)); e.chute.set(1 - h * 0.45, t * 0.4); e.chute.o.rotation.z = h * 1.42; e.chute.o.scale.set(1 - h * 0.72, 1 - h * 0.15, 1); }
      }
      e.o.position.copy(e.p); e.o.quaternion.copy(e.q); e.o.scale.setScalar(k); if (t < 60) return true; this.drop(e.o); return false;
    });
    this.bits = this.bits.filter((b) => { b.t += dt; b.v.multiplyScalar(1 / (1 + dt * b.drag * b.v.length())); b.v.y -= 9.8 * dt; b.p.addScaledVector(b.v, dt); b.o.position.copy(b.p); b.o.quaternion.premultiply(Q.setFromAxisAngle(b.ax, dt * b.w)); if (b.drogue) b.drogue.quaternion.setFromUnitVectors(UP, W.copy(b.v).negate().normalize().applyQuaternion(Q.copy(b.o.quaternion).invert())); if (b.t < 20 && b.p.y > H(b.p.x, b.p.z)) return true; this.drop(b.o); return false; });
  }
}

/** Camera for your own ejection, relative to the pilot: beside the cockpit while the canopy goes and the seat fires, then back to take in the whole parachute. */
export function ejectView(e: Flight, k: number): { at: THREE.Vector3; aim: THREE.Vector3; fov: number } {
  const d = e.dir, side = new THREE.Vector3(-d.z, 0, d.x).multiplyScalar(-d.z * A.uSun.value.x + d.x * A.uSun.value.z < 0 ? -1 : 1) /* the sunlit side */, a = ease(k, 0.25, 1.7), b = ease(k, 1.75, 3.1), turn = Math.max(0, k - 2.6) * 0.13, fwd = 4.6 - a * 5.4 + b * 9.5, out = 6.4 - a * 0.6 + b * 7.5, up = new THREE.Vector3(0, 1, 0).applyQuaternion(e.q);
  return { at: d.clone().multiplyScalar(fwd * C(turn) - out * S(turn)).addScaledVector(side, out * C(turn) + fwd * S(turn)).add(new THREE.Vector3(0, 1.5 - a * 0.7 + b * 1.2, 0)), aim: up.multiplyScalar(0.35 + b * 3.3), fov: 44 + b * 8 };
}
