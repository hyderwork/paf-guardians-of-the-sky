import * as THREE from 'three';
import { P3, at, box, cap, curve, cyl, loft, merge, mirrorX } from './geo';
import { UV, flagTex, jetTextures, roundelTex, textTex } from './jet-tex';
import { applyAtmo } from './atmo';
import { AO } from './jet-ao';

// JF-17 Block III inspired fighter, modelled from scratch as lofted surfaces.
// Axes: -Z nose, +Y up, +X right wing. Units are metres.

export const SKINS = [
  { name: 'Thunder Grey', a: 0x8f989e, b: 0x5f6b74, c: 0xa7afb3, serial: '25-301', accent: 0x0b4a2a },
  { name: 'Desert Falcon', a: 0xa58d68, b: 0x6f5b40, c: 0xa9b4bb, serial: '25-114', accent: 0x0b4a2a },
  { name: 'Night Guardian', a: 0x3c434a, b: 0x272d33, c: 0x4b545c, serial: '25-707', accent: 0x0f6b3c },
  { name: 'Green Crescent', a: 0x8f989e, b: 0x1c4a33, c: 0xa7afb3, serial: '25-014', accent: 0x0b4a2a },
];
const S = Math.sin, C = Math.cos, PI = Math.PI;

const FUS = curve([ // z, half width, top, bottom, squareness
  [-7.32, 0.012, -0.135, -0.16, 2], [-7.1, 0.105, -0.04, -0.262, 2], [-6.6, 0.262, 0.115, -0.425, 2.05], [-5.9, 0.415, 0.275, -0.565, 2.15], [-5.2, 0.515, 0.41, -0.65, 2.3], [-4.4, 0.575, 0.5, -0.7, 2.45],
  [-3.5, 0.61, 0.56, -0.735, 2.5], [-2.5, 0.68, 0.7, -0.765, 2.5], [-1.4, 0.82, 0.79, -0.79, 2.6], [0, 0.95, 0.8, -0.81, 2.7], [1.5, 0.97, 0.74, -0.79, 2.7], [3, 0.92, 0.67, -0.735, 2.6], [4.2, 0.81, 0.6, -0.67, 2.45], [5.3, 0.68, 0.555, -0.61, 2.25], [6.15, 0.585, 0.52, -0.57, 2.05],
]);
const ring = (w: number, t: number, b: number, n: number, z: number, seg: number, cx = 0): P3[] => {
  const o: P3[] = [], cy = (t + b) / 2, h = (t - b) / 2;
  for (let i = 0; i < seg; i++) { const a = (i / seg) * PI * 2 - PI / 2, c = C(a), s = S(a); o.push([cx + Math.sign(c) * Math.pow(Math.abs(c), 2 / n) * w, cy + Math.sign(s) * Math.pow(Math.abs(s), 2 / n) * h, z]); }
  return o;
};

interface Surf { r: [number, number, number, number]; t: [number, number, number, number]; th: number } // root/tip: x y zLE zTE
/** Airfoil-section panel between two chord fractions and two span fractions. axis 'x' spans sideways, 'y' spans up (fin). */
function panel(s: Surf, c0: number, c1: number, e0: number, e1: number, uv: (p: P3) => [number, number], fin = false): THREE.BufferGeometry {
  const nS = 8, nC = 9, rings: P3[][] = [];
  for (let i = 0; i <= nS; i++) {
    const e = e0 + ((e1 - e0) * i) / nS, L = (k: number) => s.r[k] + (s.t[k] - s.r[k]) * e, x = L(0), y = L(1), a = L(2), b = L(3), ch = b - a, rg: P3[] = [];
    const half = (c: number) => (s.th * ch * Math.pow(Math.max(0, 1 - (2 * c - 1) ** 2), 0.72)) / 2 + 0.004;
    for (let j = 0; j <= nC; j++) { const c = c0 + ((c1 - c0) * j) / nC, q = half(c); rg.push(fin ? [x + q, y, a + ch * c] : [x, y + q, a + ch * c]); }
    for (let j = nC; j >= 0; j--) { const c = c0 + ((c1 - c0) * j) / nC, q = half(c); rg.push(fin ? [x - q, y, a + ch * c] : [x, y - q, a + ch * c]); }
    rings.push(rg);
  }
  const g = loft(rings, { closed: true, uv: (_r, _s, p) => uv(p), flip: fin });
  const n = uv(rings[nS][4]), m = uv(rings[0][4]);
  return crease(merge([g, cap(rings[nS], !fin, n), cap(rings[0], fin, m)]));
}
/** split hard edges so thin plates shade crisply */
function crease(g: THREE.BufferGeometry, cos = 0.72): THREE.BufferGeometry {
  const n = g.toNonIndexed(), p = n.getAttribute('position'), N = p.count, fn: THREE.Vector3[] = [], map = new Map<string, number[]>(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < N; i += 3) { a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2); const f = b.clone().sub(a).cross(c.clone().sub(a)); fn.push(f); }
  for (let i = 0; i < N; i++) { const k = `${Math.round(p.getX(i) * 2e3)},${Math.round(p.getY(i) * 2e3)},${Math.round(p.getZ(i) * 2e3)}`; const l = map.get(k); if (l) l.push((i / 3) | 0); else map.set(k, [(i / 3) | 0]); }
  const o = new Float32Array(N * 3), un = fn.map((f) => f.clone().normalize());
  for (let i = 0; i < N; i++) { const k = `${Math.round(p.getX(i) * 2e3)},${Math.round(p.getY(i) * 2e3)},${Math.round(p.getZ(i) * 2e3)}`, me = (i / 3) | 0; a.set(0, 0, 0); for (const f of map.get(k)!) if (un[f].dot(un[me]) > cos) a.add(fn[f]); if (a.lengthSq() < 1e-16) a.copy(un[me]); a.normalize(); o[i * 3] = a.x; o[i * 3 + 1] = a.y; o[i * 3 + 2] = a.z; }
  n.setAttribute('normal', new THREE.BufferAttribute(o, 3)); return n;
}

const WING: Surf = { r: [0.7, 0.2, -1.27, 3.36], t: [4.5, 0.1, 2.06, 3.2], th: 0.046 };
const STAB: Surf = { r: [0.6, -0.06, 4.62, 6.72], t: [2.55, -0.12, 6.42, 7.22], th: 0.04 };
const FIN: Surf = { r: [0, 0.42, 3.05, 6.35], t: [0, 3.12, 5.62, 6.78], th: 0.05 };

export interface JetParts { root: THREE.Group; ext: THREE.Group; canopy: THREE.Group; pilot: THREE.Group; setSkin(i: number): void; update(st: JetVisual, dt: number, t: number): void; nozzle: THREE.Vector3; tris: number; mat: THREE.MeshStandardMaterial; missiles: THREE.Object3D[] }
export interface JetVisual { pitch: number; roll: number; yaw: number; gear: number; flap: number; brake: number; ab: number; eng: number; canopy: number; damage: number; ground: boolean; speed: number; missiles: number; night: number }

let geoCache: ReturnType<typeof buildGeo> | null = null;
export function buildGeo(bake = false) {
  const seg = 48, rings: P3[][] = [], zs: number[] = [];
  for (let i = 0; i <= 92; i++) { const t = i / 92; zs.push(-7.32 + 13.47 * (t < 0.12 ? t * t * 4.2 + t * 0.495 : t)); }
  zs.sort((a, b) => a - b);
  for (const z of zs) { const [, w, t, b, n] = FUS(z); rings.push(ring(Math.max(0.01, w), t, b, n, z, seg)); }
  const fus = loft(rings, { uv: (_r, s, p) => UV.fus(p[2], s), flip: false });
  // spine fairing behind the canopy
  const SP = curve([[-3.0, 0.3, 0.86], [-2.3, 0.33, 0.93], [-1, 0.34, 0.95], [1, 0.3, 0.9], [2.8, 0.22, 0.83], [4.6, 0.17, 0.78], [6.2, 0.15, 0.74]]);
  const sp: P3[][] = []; for (let i = 0; i <= 30; i++) { const z = -3.0 + (9.2 * i) / 30, [, w, t] = SP(z); sp.push(ring(w, t, 0.2, 2.6, z, 24)); }
  const spine = loft(sp, { uv: (_r, s, p) => UV.fus(p[2], 0.38 + s * 0.24), flip: false, caps: true });
  // side intakes, raked lips, blending into the body aft
  const IN = curve([[-2.95, 0.86, 0.37, 0.4, -0.62, 3.0], [-2.6, 0.885, 0.4, 0.44, -0.66, 3.0], [-1.6, 0.9, 0.42, 0.47, -0.71, 2.9], [-0.4, 0.88, 0.42, 0.47, -0.74, 2.7], [1.2, 0.78, 0.4, 0.42, -0.72, 2.5], [2.8, 0.62, 0.37, 0.36, -0.66, 2.3], [4.2, 0.46, 0.32, 0.3, -0.58, 2.2]]);
  const rake = (p: P3, k: number): P3 => [p[0], p[1], p[2] - k * (p[1] - 0.05) * 0.42 + k * Math.max(0, p[0] - 0.95) * 0.35];
  const inr: P3[][] = []; for (let i = 0; i <= 40; i++) { const z = -2.95 + (7.15 * i) / 40, [, cx, w, t, b, n] = IN(z), k = Math.max(0, 1 - i / 7); inr.push(ring(w, t, b, n, z, 36, cx).map((p) => rake(p, k))); }
  const intake = loft(inr, { uv: (_r, s, p) => UV.fus(p[2], 0.1 + (s < 0.5 ? s : 1 - s) * 0.62), flip: false });
  const lipO = inr[0], shrink = (r: P3[], f: number, dz: number): P3[] => { const c = [0.86, -0.11]; return r.map((p) => [c[0] + (p[0] - c[0]) * f, c[1] + (p[1] - c[1]) * f, p[2] + dz]); };
  const lip = loft([lipO, shrink(lipO, 0.975, -0.03), shrink(lipO, 0.93, 0.0), shrink(lipO, 0.9, 0.12)], { uv: () => UV.flat, flip: true });
  const duct = loft([shrink(lipO, 0.9, 0.12), shrink(lipO, 0.82, 0.9), shrink(lipO, 0.62, 2.2)].map((r, i) => (i === 2 ? r.map((p) => [p[0] - 0.35, p[1], -0.7] as P3) : r)), { uv: () => [0, 0], flip: true });
  const ductEnd = cap(shrink(lipO, 0.62, 2.2).map((p) => [p[0] - 0.35, p[1], -0.75] as P3), false, [0, 0]);
  const bump = new THREE.SphereGeometry(1, 28, 20); bump.scale(0.2, 0.4, 0.95); at(bump, 0.56, -0.1, -2.75); { const u = bump.getAttribute('uv'), p = bump.getAttribute('position'); for (let i = 0; i < u.count; i++) { const t = UV.fus(p.getZ(i), 0.27); u.setXY(i, t[0], t[1]); } }
  // leading edge extensions
  const lx: P3[][] = []; for (let i = 0; i <= 14; i++) { const t = i / 14, z = -3.75 + t * 3.55, out = 0.6 + 0.1 * t + 0.72 * Math.pow(t, 1.65), y = 0.3 - 0.09 * t; lx.push([[0.45, y + 0.035, z], [out - 0.06, y + 0.022, z], [out, y, z + 0.0], [out - 0.06, y - 0.02, z], [0.45, y - 0.05, z]]); }
  lx.push([[0.45, 0.235, 0.6], [1.6, 0.232, 0.6], [1.7, 0.2, 0.62], [1.6, 0.15, 0.6], [0.45, 0.15, 0.6]]);
  const lerx = crease(loft(lx, { closed: true, uv: (_r, _s, p) => UV.wing(p[0], p[2]), flip: true }));
  const wuv = (p: P3) => UV.wing(p[0], p[2]);
  const wing = merge([panel(WING, 0, 0.792, 0, 1, wuv), panel(WING, 0.78, 1, 0.893, 1, wuv), panel(WING, 0.78, 1, 0, 0.107, wuv)]);
  const flap = panel(WING, 0.785, 1, 0.105, 0.5, wuv), ail = panel(WING, 0.785, 1, 0.505, 0.895, wuv);
  const stab = panel(STAB, 0, 1, 0, 1, (p) => UV.stab(p[0], p[2]));
  const fuv = (p: P3) => UV.fin(p[2], p[1]);
  const fin = merge([panel(FIN, 0, 0.732, 0, 1, fuv, true), panel(FIN, 0.72, 1, 0.893, 1, fuv, true), panel(FIN, 0.72, 1, 0, 0.177, fuv, true)]), rud = panel(FIN, 0.725, 1, 0.175, 0.895, fuv, true);
  const finRoot = loft(Array.from({ length: 9 }, (_, i) => { const t = i / 8; return ring(0.02 + 0.13 * S(t * PI * 0.9), 0.95 + 0.0 * t, 0.4, 2, 2.2 + t * 4.4, 14); }), { uv: (_r, s, p) => UV.fus(p[2], 0.4 + s * 0.2), flip: false, caps: true });
  const pod = loft([[5.5, 0.01], [5.62, 0.07], [6, 0.095], [6.6, 0.095], [6.85, 0.06], [6.95, 0.02]].map(([z, r]) => ring(r, 3.13 + r, 3.13 - r, 2, z, 14)), { uv: () => UV.flat, flip: false });
  const chute = loft([[4.9, 0.05], [5.4, 0.2], [6.3, 0.21], [6.75, 0.19], [6.85, 0.1]].map(([z, r]) => ring(r, 0.72 + r, 0.72 - r, 2.2, z, 18)), { uv: (_r, s, p) => UV.fus(p[2], 0.4 + s * 0.2), flip: false, caps: true });
  const strakeS: Surf = { r: [0, 0, 4.1, 5.75], t: [0, 0.52, 4.75, 5.8], th: 0.035 }, strake = at(panel(strakeS, 0, 1, 0, 1, fuv, true), 0.42, -0.48, 0, 0, 0, PI + 0.42);
  const rail = merge([at(box(0.07, 0.12, 2.1), 4.53, 0.1, 2.35)]); { const u = rail.getAttribute('uv'); for (let i = 0; i < u.count; i++) u.setXY(i, ...UV.flat); }
  const pylonAt = (x: number) => { const s: Surf = { r: [x, 0.12, -0.05, 2.5], t: [x, -0.3, 0.35, 2.15], th: 0.04 }; return panel({ r: [s.r[0], -0.3, 0.35, 2.15], t: [s.t[0], 0.12, -0.05, 2.5], th: 0.04 }, 0, 1, 0, 1, () => UV.flat, true); };
  const pyl = merge([at(pylonAt(2.05), 0, 0.03, -0.1), at(pylonAt(3.1), 0, 0.03, 0.75), at(pylonAt(0), 0, -0.73, -0.9)]);
  // body: everything painted
  const right = [wing, lerx, intake, lip, bump, strake, rail];
  const body = merge([fus, spine, fin, finRoot, pod, chute, ...right.map(toIdx), ...right.map((g) => mirrorX(toIdx(g))), toIdx(at(pylonAt(2.05), 0, 0.03, -0.1)), mirrorX(toIdx(at(pylonAt(2.05), 0, 0.03, -0.1))), toIdx(at(pylonAt(3.1), 0, 0.03, 0.75)), mirrorX(toIdx(at(pylonAt(3.1), 0, 0.03, 0.75))), toIdx(at(pylonAt(0), 0, -0.73, -0.9))]); void pyl;
  const dark = merge([duct, ductEnd, mirrorX(duct), mirrorX(ductEnd)]);
  // nozzle: two rows of petals and a hot inner liner
  const petals: THREE.BufferGeometry[] = [], NP = 24;
  for (let i = 0; i < NP; i++) { const a0 = ((i + 0.008) / NP) * PI * 2, a1 = ((i + 0.992) / NP) * PI * 2, pt = (a: number, r: number, z: number): P3 => [C(a) * r, S(a) * r - 0.025, z]; const row = (z: number, r: number, l: number) => [0, 0.5, 1].map((q) => { const a = a0 + (a1 - a0) * q; return pt(a, r + (q === 0.5 ? l : 0), z); }); petals.push(crease(loft([row(6.02, 0.565, 0.012), row(6.4, 0.545, 0.018), row(6.75, 0.49, 0.014), row(7.05, 0.425, 0.008), row(7.05, 0.4, 0), row(6.5, 0.47, 0)], { closed: false, flip: false }))); }
  const shroud = loft([[5.9, 0.5], [6.5, 0.485], [7.02, 0.405]].map(([z, r]) => ring(r, r - 0.025, -r - 0.025, 2, z, 32)), {}); const nozzle = merge([...petals.map(toIdx), shroud]);
  const inner = loft([[7.03, 0.4], [6.5, 0.44], [5.6, 0.44]].map(([z, r]) => ring(r, r - 0.025, -r - 0.025, 2, z, 32)), {}), flameHolder = merge([at(new THREE.TorusGeometry(0.3, 0.018, 6, 28), 0, -0.025, 5.7), at(new THREE.TorusGeometry(0.17, 0.018, 6, 24), 0, -0.025, 5.7), ...Array.from({ length: 8 }, (_, i) => at(box(0.86, 0.02, 0.03), 0, -0.025, 5.72, 0, 0, (i * PI) / 8))]);
  const disc = at(new THREE.CircleGeometry(0.44, 32), 0, -0.025, 5.62);
  // canopy glass
  const CAN = curve([[-5.72, 0.03, 0.31], [-5.4, 0.23, 0.52], [-4.95, 0.37, 0.78], [-4.45, 0.435, 0.965], [-3.95, 0.44, 1.02], [-3.4, 0.41, 0.985], [-2.9, 0.35, 0.93], [-2.45, 0.28, 0.9]]);
  const cr = (z: number, off = 0): P3[] => { const [, w, t] = CAN(z), base = FUS(z)[2] - 0.08, o: P3[] = []; for (let i = 0; i <= 26; i++) { const a = (i / 26) * PI; o.push([C(a) * (w + off), base + Math.pow(S(a), 0.86) * (t - base + off), z]); } return o; };
  const glassR: P3[][] = []; for (let i = 0; i <= 14; i++) glassR.push(cr(-5.72 + (0.86 * i) / 14)); const glassF = loft(glassR, { closed: false, flip: false });
  const gb: P3[][] = []; for (let i = 0; i <= 26; i++) gb.push(cr(-4.86 + (2.41 * i) / 26)); const glassB = loft(gb, { closed: false, flip: false });
  const bow = (z: number, w: number) => loft([cr(z - w, 0.004), cr(z - w, 0.016), cr(z + w, 0.016), cr(z + w, 0.004)], { closed: false, flip: false });
  const sill = (z0: number, z1: number): THREE.BufferGeometry => { const l: P3[][] = []; for (let i = 0; i <= 20; i++) { const z = z0 + ((z1 - z0) * i) / 20, c = cr(z, 0.012), n = c.length; l.push([c[0], c[1]].map((p) => [p[0] + 0.006, p[1], p[2]])); void n; } const g = loft(l, { closed: false, flip: false }); return merge([g, mirrorX(g)]); };
  const frameB = merge([bow(-4.84, 0.035), bow(-2.5, 0.06), sill(-4.86, -2.45)]), frameF = merge([bow(-4.9, 0.02), sill(-5.6, -4.9)]);
  const parts = { body, flap, ail, stab, rud, nozzle };
  if (!bake) { let o = 0; const raw = atob(AO); for (const g of Object.values(parts)) { const n = g.getAttribute('position').count, a = new Float32Array(n); if (o + n <= raw.length) for (let i = 0; i < n; i++) a[i] = raw.charCodeAt(o + i) / 255; o += n; g.setAttribute('occ', new THREE.BufferAttribute(a, 1)); } }
  return { body, dark, flap, ail, stab, rud, nozzle, inner, flameHolder, disc, glassF, glassB, frameB, frameF };
}
function toIdx(g: THREE.BufferGeometry) { if (g.index) return g; const n = g.getAttribute('position').count; const c = g.clone(); c.setIndex(Array.from({ length: n }, (_, i) => i)); return c; }

export function paintMaterial(skin: number, texSize: number): THREE.MeshStandardMaterial {
  const t = jetTextures(texSize), sk = SKINS[skin];
  const m = new THREE.MeshStandardMaterial({ map: t.map, normalMap: t.normal, roughnessMap: t.rough, roughness: 0.74, metalness: 0.18, normalScale: new THREE.Vector2(0.7, 0.7) });
  const u = { cA: { value: new THREE.Color(sk.a) }, cB: { value: new THREE.Color(sk.b) }, cC: { value: new THREE.Color(sk.c) }, uDmg: { value: 0 } }; m.userData.u = u;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vObj; varying vec3 vObjN; attribute float occ; varying float vOcc; uniform vec3 uPiv;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj = position; vObjN = normal; vOcc = occ;').replace('uniform vec3 uPiv;', '');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vObj; varying vec3 vObjN; varying float vOcc; uniform vec3 cA, cB, cC; uniform float uDmg;
      float h3(vec3 p){ p = fract(p*.3183099+.1); p *= 17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
      float n3(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.-2.*f); return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z); }`)
      .replace('#include <map_fragment>', `
      { float cz=(vObj.z+3.98)/1.6; if(vObj.y>.2 && vObj.z<-2.75 && cz*cz<1. && abs(vObj.x)<.415*sqrt(1.-cz*cz)) discard; } // cockpit opening
      vec3 op = vec3(vObj.x*1.0+3.7, vObj.y*.6, vObj.z*.52);
      float cm = smoothstep(.47,.53, n3(op*.72+3.1)*.72 + n3(op*1.9)*.28);
      vec3 paint = mix(cA, cB, cm); paint = mix(paint, cC, smoothstep(-.15,-.55, vObjN.y + n3(op*1.3)*.25-.12));
      vec4 tx = texture2D(map, vMapUv); diffuseColor.rgb = paint * tx.rgb * (0.93+.14*n3(vObj*vec3(3.,3.,1.2)));
      diffuseColor.rgb *= 1. - .35 * vOcc * vOcc; diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(.74,.7,.66), .55 * smoothstep(.35,.75, n3(vec3(vObj.x*5.,vObj.y*5.,vObj.z*.7))*.65+n3(vObj*9.)*.35));
      float soot = uDmg * smoothstep(.45,.8, n3(vObj*1.7+9.)*.7+n3(vObj*6.)*.3); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.02), soot*.92);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor + soot*.3, .2, 1.);')
      .replace('#include <aomap_fragment>', '{ float ao = 1. - vOcc; reflectedLight.indirectDiffuse *= ao; reflectedLight.indirectSpecular *= ao * ao; reflectedLight.directSpecular *= mix(.4, 1., ao); }');
    applyAtmo(sh);
  };
  m.customProgramCacheKey = () => 'paint4';
  return m;
}

const std = (o: THREE.MeshStandardMaterialParameters) => { const m = new THREE.MeshStandardMaterial(o); m.onBeforeCompile = applyAtmo; return m; };

function buildPilot(): THREE.Group {
  const g = new THREE.Group(), suit = std({ color: 0x3f4a35, roughness: 0.95 }), hel = std({ color: 0xc9ccc9, roughness: 0.35 }), vis = std({ color: 0x0a0b0d, roughness: 0.08, metalness: 0.6 }), strap = std({ color: 0x22241f, roughness: 0.9 }), rub = std({ color: 0x1b1c1e, roughness: 0.7 });
  const add = (geo: THREE.BufferGeometry, m: THREE.Material, p = g as THREE.Object3D) => { const k = new THREE.Mesh(geo, m); p.add(k); return k; };
  const torso = new THREE.CapsuleGeometry(0.17, 0.3, 6, 14); torso.scale(1.18, 1, 0.8); add(at(torso, 0, 0.32, -3.98, 0.25), suit);
  add(at(box(0.3, 0.34, 0.12), 0, 0.34, -4.1, 0.25), strap); for (const s of [-1, 1]) { add(at(new THREE.CapsuleGeometry(0.055, 0.26, 4, 8), s * 0.25, 0.32, -4.08, 0.7, 0, s * 0.25), suit); add(at(new THREE.CapsuleGeometry(0.045, 0.24, 4, 8), s * 0.2, 0.17, -4.3, 1.5, 0, s * -0.3), suit); add(at(new THREE.SphereGeometry(0.055, 10, 8), s * 0.15, 0.17, -4.46), rub); add(at(new THREE.CapsuleGeometry(0.075, 0.4, 4, 8), s * 0.13, 0.08, -4.35, 1.45), suit); }
  const head = new THREE.Group(); head.name = 'head'; head.position.set(0, 0.62, -4.02); g.add(head);
  const sh = new THREE.SphereGeometry(0.145, 24, 18); sh.scale(0.94, 1, 1.08); add(at(sh, 0, 0.05, 0), hel, head); const vz = new THREE.SphereGeometry(0.15, 24, 12, 0, PI * 2, 0.95, 0.75); vz.rotateX(-PI / 2 + 0.95 - 0.7); vz.scale(0.95, 1, 1.06); add(at(new THREE.SphereGeometry(0.149, 22, 10, PI * 1.12, PI * 0.76, 1.05, 0.75), 0, 0.05, -0.004), vis, head); void vz;
  add(at(new THREE.CapsuleGeometry(0.045, 0.05, 4, 10), 0, -0.05, -0.13, 1.1), rub, head); add(at(cyl(0.018, 0.018, 0.3, 8), 0.02, -0.16, -0.12, 0.5), rub, head);
  // ejection seat
  add(merge([at(box(0.44, 0.92, 0.13), 0, 0.4, -3.66, 0.2), at(box(0.34, 0.24, 0.2), 0, 0.82, -3.62, 0.2), at(box(0.46, 0.12, 0.5), 0, 0.02, -4.0)]), strap);
  return g;
}
function missileGeo(): THREE.BufferGeometry {
  const b = loft([[-1.45, 0.004], [-1.4, 0.04], [-1.3, 0.06], [-1.15, 0.0635], [-1.11, 0.0635], [1.4, 0.0635], [1.45, 0.05]].map(([z, r]) => ring(r, r, -r, 2, z, 14)), { caps: true }), f: THREE.BufferGeometry[] = [b];
  for (let i = 0; i < 4; i++) { const a = PI / 4 + (i * PI) / 2; f.push(at(new THREE.BoxGeometry(0.2, 0.008, 0.16), C(a) * 0.14, S(a) * 0.14, -0.85, 0, 0, a)); f.push(at(new THREE.BoxGeometry(0.24, 0.01, 0.34), C(a) * 0.17, S(a) * 0.17, 1.25, 0, 0, a)); }
  const g = merge(f), p = g.getAttribute('position'), c = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { const z = p.getZ(i), rr = Math.hypot(p.getX(i), p.getY(i)); const k = rr > 0.075 ? [0.33, 0.34, 0.35] : z < -1.36 ? [0.015, 0.016, 0.02] : z < -1.12 ? [0.2, 0.2, 0.21] : z > 1.42 ? [0.03, 0.03, 0.03] : [0.42, 0.43, 0.43]; c.set(k, i * 3); } g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g;
}
let misGeo: THREE.BufferGeometry | null = null;
export const missileMesh = () => { misGeo ??= missileGeo(); return new THREE.Mesh(misGeo, std({ color: 0xffffff, vertexColors: true, roughness: 0.5, metalness: 0.15 })); };

export const EYE = new THREE.Vector3(0, 0.83, -4.02);
export const canopyBow = () => { geoCache ??= buildGeo(); return geoCache.frameB; };
export function buildJet(skin: number, texSize = 2048): JetParts {
  geoCache ??= buildGeo(); const G = geoCache, root = new THREE.Group(), ext = new THREE.Group(); root.add(ext);
  const mat = paintMaterial(skin, texSize), black = std({ color: 0x08090a, roughness: 0.95 }), metal = std({ color: 0x4a4643, roughness: 0.42, metalness: 0.92 }), steel = std({ color: 0xb8bcc0, roughness: 0.3, metalness: 0.85 }), white = std({ color: 0xc8cbcb, roughness: 0.55 }), tyre = std({ color: 0x141516, roughness: 0.92 });
  const mesh = (g: THREE.BufferGeometry, m: THREE.Material, p: THREE.Object3D = ext) => { const k = new THREE.Mesh(g, m); k.castShadow = k.receiveShadow = true; p.add(k); return k; };
  mesh(G.body, mat); mesh(G.dark, black);
  // moving surfaces hinge about their own axes
  const hinged = (g: THREE.BufferGeometry, a: P3, b: P3, m: THREE.Material = mat) => {
    const grp = new THREE.Group(), o = new THREE.Vector3(...a), ax = new THREE.Vector3(...b).sub(o).normalize(), geo = g.clone().translate(-o.x, -o.y, -o.z), k = mesh(geo, m, grp); grp.position.copy(o); ext.add(grp); k.userData = {};
    if (m === mat) k.onBeforeRender = () => {}; return { set: (r: number) => grp.quaternion.setFromAxisAngle(ax, r), grp };
  };
  const hx = (s: Surf, c: number, e: number): P3 => { const L = (k: number) => s.r[k] + (s.t[k] - s.r[k]) * e; return [L(0), L(1), L(2) + (L(3) - L(2)) * c]; }, mx = (p: P3): P3 => [-p[0], p[1], p[2]];
  const a0 = hx(WING, 0.785, 0.105), a1 = hx(WING, 0.785, 0.895), st0 = hx(STAB, 0.62, 0), st1: P3 = [st0[0] + 1, st0[1] - 0.03, st0[2]], r0 = hx(FIN, 0.725, 0.175), r1 = hx(FIN, 0.725, 0.895);
  const flR = hinged(G.flap, a0, a1), flL = hinged(mirrorX(toIdx(G.flap)), mx(a0), mx(a1)), aiR = hinged(G.ail, a0, a1), aiL = hinged(mirrorX(toIdx(G.ail)), mx(a0), mx(a1)), sR = hinged(G.stab, st0, st1), sL = hinged(mirrorX(toIdx(G.stab)), mx(st0), mx(st1)), rd = hinged(G.rud, r0, r1);
  // engine
  const noz = mesh(G.nozzle, metal); void noz;
  const hot = new THREE.MeshStandardMaterial({ color: 0x15110f, roughness: 0.8, metalness: 0.4, emissive: 0xff5a1c, emissiveIntensity: 0, side: THREE.DoubleSide }); hot.onBeforeCompile = applyAtmo; mesh(G.inner, hot).castShadow = false; mesh(G.flameHolder, metal);
  const glow = new THREE.MeshBasicMaterial({ color: 0x000000 }); mesh(G.disc, glow).castShadow = false;
  // glass
  const glassM = new THREE.MeshStandardMaterial({ color: 0x2b2a22, roughness: 0.035, metalness: 0.0, transparent: true, opacity: 0.32, envMapIntensity: 2.4, side: THREE.FrontSide, depthWrite: false }); glassM.onBeforeCompile = (sh) => { applyAtmo(sh); sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', '#include <opaque_fragment>\n{ float fr = pow(1.-abs(dot(normalize(vViewPosition), normal)), 3.); vec3 sp = totalSpecular; float l = max(sp.r,max(sp.g,sp.b)); float a = clamp(.2 + .62*fr + l*.35, 0., .96); gl_FragColor = vec4(totalDiffuse*.5 + sp*1.25/max(a,.05)*mix(.55,1.,fr), a); }'); };
  const canopy = new THREE.Group(); canopy.position.set(0, 0.6, -2.45); ext.add(canopy); const gb = mesh(G.glassB.clone().translate(0, -0.6, 2.45), glassM, canopy), gf = mesh(G.glassF, glassM); gb.castShadow = gf.castShadow = false; gb.renderOrder = gf.renderOrder = 3;
  mesh(G.frameB.clone().translate(0, -0.6, 2.45), black, canopy); mesh(G.frameF, black);
  const tub = mesh(merge([at(box(0.66, 0.05, 2.2), 0, 0.25, -3.75), at(box(0.5, 0.18, 0.4), 0, 0.5, -4.88, 0.32), at(box(0.17, 0.13, 0.012), 0, 0.68, -4.78, -0.5)]), black); tub.castShadow = false; tub.name = 'tub';
  const pilot = buildPilot(); ext.add(pilot);
  // probe, antennas, sensor ball
  mesh(merge([at(cyl(0.005, 0.014, 0.5, 8), 0, -0.147, -7.54, PI / 2), at(box(0.01, 0.2, 0.22), 0, 1.02, -1.6, -0.35), at(box(0.01, 0.16, 0.2), 0, -0.86, -2.0, 0.35)]), black);
  // stores
  const tank = loft([[-2.6, 0.01], [-2.3, 0.15], [-1.7, 0.27], [-0.8, 0.32], [0.9, 0.32], [1.9, 0.24], [2.5, 0.1], [2.62, 0.02]].map(([z, r]) => ring(r, r, -r, 2, z, 24)), { uv: () => UV.flat }); at(tank, 0, -1.36, 0.2);
  mesh(merge([tank, at(box(0.9, 0.012, 0.4), 0, -1.36, 2.4)]), std({ color: SKINS[skin].c, roughness: 0.6, metalness: 0.2 }));
  const missiles: THREE.Object3D[] = []; for (const [x, y, z] of [[4.66, 0.1, 2.0], [-4.66, 0.1, 2.0], [3.1, -0.39, 1.55], [-3.1, -0.39, 1.55]]) { const m = missileMesh(); m.castShadow = true; m.position.set(x, y, z); ext.add(m); missiles.push(m); }
  // decals
  const dm = (t: THREE.Texture, o = 0.82) => { const m = new THREE.MeshStandardMaterial({ map: t, transparent: true, opacity: o, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, depthWrite: false }); m.onBeforeCompile = applyAtmo; return m; };
  const quad = (t: THREE.Texture, w: number, h: number, p: P3, r: P3, o?: number) => { const k = new THREE.Mesh(new THREE.PlaneGeometry(w, h), dm(t, o)); k.position.set(...p); k.rotation.set(...r, 'YXZ'); k.receiveShadow = true; k.renderOrder = 1; ext.add(k); };
  const fl = flagTex(), rn = roundelTex(), ser = textTex(SKINS[skin].serial), nm = textTex('GUARDIANS', 'rgba(35,40,46,.7)', '700 74px "Arial Narrow",Arial,sans-serif');
  const fx = (y: number, z: number) => { const e = (y - FIN.r[1]) / (FIN.t[1] - FIN.r[1]), a = FIN.r[2] + (FIN.t[2] - FIN.r[2]) * e, b = FIN.r[3] + (FIN.t[3] - FIN.r[3]) * e, c = (z - a) / (b - a); return (FIN.th * (b - a) * Math.pow(Math.max(0, 1 - (2 * c - 1) ** 2), 0.72)) / 2 + 0.012; };
  for (const s of [-1, 1]) { quad(fl, 0.72, 0.48, [s * fx(2.25, 5.65), 2.25, 5.6], [0, (s * PI) / 2, 0]); quad(ser, 0.95, 0.24, [s * fx(1.62, 5.3), 1.62, 5.25], [0, (s * PI) / 2, 0]); quad(rn, 0.62, 0.62, [s * 1.306, -0.12, -0.95], [0, (s * PI) / 2, 0]); quad(nm, 0.9, 0.22, [s * 0.606, 0.0, -4.0], [0, (s * PI) / 2, 0], 0.75); }
  for (const s of [-1, 1]) { quad(rn, 0.95, 0.95, [s * 3.15, 0.232, 1.72], [-PI / 2, 0, 0]); quad(rn, 0.95, 0.95, [s * 3.75, 0.048, 2.2], [PI / 2, 0, 0]); }
  // landing gear
  const wheel = (r: number, w: number) => { const g = new THREE.Group(); const t = new THREE.TorusGeometry(r - w * 0.42, w * 0.45, 12, 28); t.scale(1, 1, 1.15); mesh(at(t, 0, 0, 0, 0, PI / 2), tyre, g); mesh(at(cyl(r * 0.6, r * 0.6, w * 0.72, 20), 0, 0, 0, 0, 0, PI / 2), steel, g); for (let i = 0; i < 6; i++) mesh(at(cyl(r * 0.09, r * 0.09, w * 0.76, 8), 0, S((i * PI) / 3) * r * 0.36, C((i * PI) / 3) * r * 0.36, 0, 0, PI / 2), black, g); return g; };
  const nose = new THREE.Group(); nose.position.set(0, -0.62, -3.75); ext.add(nose); mesh(merge([at(cyl(0.055, 0.055, 0.75), 0, -0.36, 0), at(cyl(0.035, 0.035, 0.5), 0, -0.85, 0), at(cyl(0.025, 0.025, 0.8), 0, -0.4, 0.28, 0.65)]), white, nose); const nw = wheel(0.25, 0.16); nw.position.set(0.0, -1.05, 0.02); mesh(merge([at(box(0.03, 0.36, 0.05), 0.12, -0.92, 0.01), at(box(0.03, 0.36, 0.05), -0.12, -0.92, 0.01), at(box(0.27, 0.05, 0.06), 0, -0.75, 0.01)]), white, nose); nose.add(nw);
  const lamp = mesh(at(new THREE.SphereGeometry(0.06, 12, 8), 0, -0.55, -0.08), new THREE.MeshBasicMaterial({ color: 0x111111 }), nose);
  const mains: { g: THREE.Group; w: THREE.Group; s: number }[] = []; for (const s of [-1, 1]) { const g = new THREE.Group(); g.position.set(s * 0.78, -0.55, 0.9); ext.add(g); mesh(merge([at(cyl(0.065, 0.055, 0.95), s * 0.2, -0.42, 0, 0, 0, s * 0.42), at(cyl(0.03, 0.03, 0.9), s * 0.1, -0.4, -0.3, -0.6, 0, s * 0.25), at(cyl(0.04, 0.04, 0.2), s * 0.43, -0.95, 0, 0, 0, PI / 2)]), white, g); const w = wheel(0.34, 0.22); w.position.set(s * 0.5, -0.98 + 0.0, 0); g.add(w); mains.push({ g, w, s }); }
  const doors: { m: THREE.Object3D; s: number; k: number }[] = []; const door = (x: number, y: number, z: number, w: number, l: number, s: number) => { const g = new THREE.Group(); g.position.set(x, y, z); mesh(at(box(w, 0.02, l), (-s * w) / 2, 0, 0), white, g); ext.add(g); doors.push({ m: g, s, k: w }); };
  door(0.16, -0.735, -3.75, 0.16, 1.1, 1); door(-0.16, -0.735, -3.75, 0.16, 1.1, -1); door(1.05, -0.755, 0.9, 0.42, 1.25, 1); door(-1.05, -0.755, 0.9, 0.42, 1.25, -1);
  // airbrakes either side of the tail
  const brk: { g: THREE.Group; s: number }[] = []; for (const s of [-1, 1]) { const g = new THREE.Group(); g.position.set(s * 0.74, 0.2, 4.35); mesh(at(box(0.025, 0.42, 0.95), 0, 0, 0.48), mat, g); ext.add(g); brk.push({ g, s }); }
  // lights
  const lmat = (c: number) => new THREE.MeshBasicMaterial({ color: c }), lt = [lmat(0x00ff66), lmat(0xff2010), lmat(0xffffff)]; const L = [mesh(at(new THREE.SphereGeometry(0.035, 8, 6), 4.55, 0.1, 1.28), lt[0]), mesh(at(new THREE.SphereGeometry(0.035, 8, 6), -4.55, 0.1, 1.28), lt[1]), mesh(at(new THREE.SphereGeometry(0.03, 8, 6), 0, 3.13, 6.95), lt[2])]; L.forEach((l) => (l.castShadow = false));

  let wr = 0; const cur = { p: 0, r: 0, y: 0 }; let tris = 0; root.traverse((o: any) => { if (o.isMesh) tris += (o.geometry.index ? o.geometry.index.count : o.geometry.getAttribute('position').count) / 3; });
  return {
    root, ext, canopy, pilot, nozzle: new THREE.Vector3(0, -0.025, 7.05), tris, mat, missiles,
    setSkin(i) { const u = mat.userData.u, k = SKINS[i]; u.cA.value.set(k.a); u.cB.value.set(k.b); u.cC.value.set(k.c); },
    update(v, dt, t) {
      const k = 1 - Math.exp(-dt * 14); cur.p += (v.pitch - cur.p) * k; cur.r += (v.roll - cur.r) * k; cur.y += (v.yaw - cur.y) * k;
      sR.set(cur.p * 0.3 + cur.r * 0.1 + 0.02); sL.set(-(cur.p * 0.3 - cur.r * 0.1 + 0.02)); aiR.set(cur.r * 0.32 - v.flap * 0.12); aiL.set(-(-cur.r * 0.32 - v.flap * 0.12)); flR.set(cur.r * 0.14 - v.flap * 0.5); flL.set(-(-cur.r * 0.14 - v.flap * 0.5)); rd.set(cur.y * -0.35);
      hot.emissiveIntensity = 0.05 * v.eng + 5 * v.ab; { const e = v.eng * v.eng * 0.16; glow.color.setRGB(e + 16 * v.ab, e * 0.25 + 6.5 * v.ab, e * 0.06 + 2.6 * v.ab); };
      canopy.rotation.x = v.canopy * 0.75;
      const g = v.gear, up = 1 - g; nose.rotation.x = up * 1.55; nose.visible = g > 0.02; for (const m of mains) { m.g.rotation.set(up * -1.2, 0, m.s * -up * 0.6); m.g.visible = g > 0.02; }
      const dO = Math.min(1, g * 2.2); doors.forEach((d) => (d.m.rotation.z = -d.s * dO * 1.5)); brk.forEach((b) => (b.g.rotation.y = b.s * v.brake * 0.85));
      wr -= (v.ground ? v.speed : 0) * dt; nw.rotation.x = wr / 0.25; mains.forEach((m) => (m.w.rotation.x = wr / 0.34));
      const bl = t % 1.2 < 0.09 ? 30 : 0.4, n = 3 + 10 * v.night; lt[0].color.setRGB(0, n, n * 0.35); lt[1].color.setRGB(n, n * 0.06, 0.02); lt[2].color.setScalar(bl); (lamp.material as THREE.MeshBasicMaterial).color.setScalar(g > 0.9 ? 12 : 0.05);
      mat.userData.u.uDmg.value = v.damage; missiles.forEach((m, i) => (m.visible = i < v.missiles));
    },
  };
}
