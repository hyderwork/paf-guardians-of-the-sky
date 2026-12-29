import * as THREE from 'three';
import { P3, at, box, cap, curve, cyl, loft, merge, mirrorX } from './geo';
import { UV, countryTex, flagTex, jetTextures, roundelTex, textTex } from './jet-tex';
import { applyAtmo } from './atmo';
import { FRAMES, Surf } from './frames';
import { FLAMES, PAINTS, TINTS, lookOf } from '../../shared/garage';
import { vinylTex } from './vinyl';

// JF-17 Block III inspired fighter, modelled from scratch as lofted surfaces.
// Axes: -Z nose, +Y up, +X right wing. Units are metres.

const S = Math.sin, C = Math.cos, PI = Math.PI;

const ring = (w: number, t: number, b: number, n: number, z: number, seg: number, cx = 0): P3[] => {
  const o: P3[] = [], cy = (t + b) / 2, h = (t - b) / 2;
  for (let i = 0; i < seg; i++) { const a = (i / seg) * PI * 2 - PI / 2, c = C(a), s = S(a); o.push([cx + Math.sign(c) * Math.pow(Math.abs(c), 2 / n) * w, cy + Math.sign(s) * Math.pow(Math.abs(s), 2 / n) * h, z]); }
  return o;
};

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

export interface JetParts { kind: number; root: THREE.Group; ext: THREE.Group; canopy: THREE.Group; pilot: THREE.Group; setSkin(i: number): void; update(st: JetVisual, dt: number, t: number): void; nozzle: THREE.Vector3; /** half the distance between two engines, 0 for one */ twin: number; /** size of a flame against the first jet */ flame: number; tris: number; mat: THREE.MeshStandardMaterial; missiles: THREE.Object3D[] }
export interface JetVisual { pitch: number; roll: number; yaw: number; gear: number; flap: number; brake: number; ab: number; eng: number; canopy: number; damage: number; ground: boolean; speed: number; missiles: number; night: number }

const geoCache = new Map<number, ReturnType<typeof buildGeo>>();
const geo = (k: number) => { let g = geoCache.get(k); if (!g) geoCache.set(k, (g = buildGeo(k))); return g; };
export function buildGeo(kind = 0) {
  const FR = FRAMES[kind], FUS = curve(FR.fus), WING = FR.wing, STAB = FR.tail, FIN = FR.fin, z0 = FR.fus[0][0], END = FR.end ?? 6.15;
  const seg = 48, rings: P3[][] = [], zs: number[] = [];
  for (let i = 0; i <= 92; i++) { const t = i / 92; zs.push(z0 + (END - z0) * (t < 0.12 ? t * t * 4.2 + t * 0.495 : t)); }
  zs.sort((a, b) => a - b);
  for (const z of zs) { const [, w, t, b, n] = FUS(z); rings.push(ring(Math.max(0.01, w), t, b, n, z, seg)); }
  const fus = loft(rings, { uv: (_r, s, p) => UV.fus(p[2], s), flip: false }), rump = FR.twin ? [toIdx(cap(rings[92], true, UV.flat))] : [];
  // spine fairing behind the canopy
  const SP = curve(FR.spine);
  const sp: P3[][] = []; for (let i = 0; i <= 30; i++) { const z = -3.0 + ((FR.twin ? FR.spine[FR.spine.length - 1][0] + 3 : 9.2) * i) / 30, [, w, t] = SP(z); sp.push(ring(w, t, 0.2, 2.6, z, 24)); }
  const spine = loft(sp, { uv: (_r, s, p) => UV.fus(p[2], 0.38 + s * 0.24), flip: false, caps: true });
  // side intakes, raked lips, blending into the body aft
  const chin = FR.intake === 'chin', iz = FR.duct[0][0], il = FR.duct[FR.duct.length - 1][0] - iz, IN = curve(FR.duct);
  const rake = (p: P3, k: number): P3 => [p[0], p[1], p[2] - FR.rake * k * (p[1] - (chin ? -0.85 : 0.05)) * 0.42 + (chin ? 0 : FR.rake * k * Math.max(0, p[0] - 0.95) * 0.35)];
  const inr: P3[][] = []; for (let i = 0; i <= 40; i++) { const z = iz + (il * i) / 40, [, cx, w, t, b, n] = IN(z), k = Math.max(0, 1 - i / 7); inr.push(ring(w, t, b, n, z, 36, cx).map((p) => rake(p, k))); }
  const intake = loft(inr, { uv: (_r, s, p) => UV.fus(p[2], 0.1 + (s < 0.5 ? s : 1 - s) * 0.62), flip: false });
  const lipO = inr[0], shrink = (r: P3[], f: number, dz: number): P3[] => { const c = [FR.duct[0][1], (FR.duct[0][3] + FR.duct[0][4]) / 2]; return r.map((p) => [c[0] + (p[0] - c[0]) * f, c[1] + (p[1] - c[1]) * f, p[2] + dz]); };
  const lip = loft([lipO, shrink(lipO, 0.975, -0.03), shrink(lipO, 0.93, 0.0), shrink(lipO, 0.9, 0.12)], { uv: () => UV.flat, flip: true });
  const duct = loft([shrink(lipO, 0.9, 0.12), shrink(lipO, 0.82, 0.9), shrink(lipO, 0.62, 2.2)].map((r, i) => (i === 2 ? r.map((p) => [p[0] - (chin ? 0 : 0.35), p[1] + (chin ? 0.3 : 0), iz + 2.25] as P3) : r)), { uv: () => [0, 0], flip: true });
  const ductEnd = cap(shrink(lipO, 0.62, 2.2).map((p) => [p[0] - (chin ? 0 : 0.35), p[1] + (chin ? 0.3 : 0), iz + 2.2] as P3), false, [0, 0]);
  const bump: THREE.BufferGeometry = FR.intake === 'cone' ? new THREE.ConeGeometry(0.21, 1.15, 28, 6) : new THREE.SphereGeometry(1, 28, 20); if (FR.intake === 'cone') { bump.rotateX(-PI / 2); at(bump, 0.6, -0.06, -2.72); } else if (chin) { bump.scale(kind === 2 ? 0.42 : 0.02, kind === 2 ? 0.16 : 0.02, 0.95); at(bump, 0, -0.62, -2.8); } else { bump.scale(0.2, 0.4, 0.95); at(bump, FR.bumpX ?? 0.56, -0.1, FR.duct[0][0] + 0.2); } { const u = bump.getAttribute('uv'), p = bump.getAttribute('position'); for (let i = 0; i < u.count; i++) { const t = UV.fus(p.getZ(i), 0.27); u.setXY(i, t[0], t[1]); } }
  // leading edge extensions
  const lx: P3[][] = [], LX = FR.lerx ?? [0, 0], wy = WING.r[1] + 0.03, zE = WING.r[2] + 1.87; if (FR.lerx) { for (let i = 0; i <= 14; i++) { const t = i / 14, z = LX[0] + t * (zE - 0.4 - LX[0]), out = 0.6 + (0.1 * t + 0.72 * Math.pow(t, 1.65)) * LX[1], y = wy + 0.07 - 0.09 * t; lx.push([[0.45, y + 0.035, z], [out - 0.06, y + 0.022, z], [out, y, z], [out - 0.06, y - 0.02, z], [0.45, y - 0.05, z]]); }
    lx.push([[0.45, wy + 0.005, zE], [1.6, wy + 0.002, zE], [1.7, wy - 0.03, zE + 0.02], [1.6, wy - 0.08, zE], [0.45, wy - 0.08, zE]]); }
  const lerx = FR.lerx ? crease(loft(lx, { closed: true, uv: (_r, _s, p) => UV.wing(p[0], p[2]), flip: true })) : null;
  const wuv = (p: P3) => UV.wing(p[0], p[2]);
  const wing = merge([panel(WING, 0, 0.792, 0, 1, wuv), panel(WING, 0.78, 1, 0.893, 1, wuv), panel(WING, 0.78, 1, 0, 0.107, wuv)]);
  const flap = panel(WING, 0.785, 1, 0.105, 0.5, wuv), ail = panel(WING, 0.785, 1, 0.505, 0.895, wuv);
  const stab = panel(STAB ?? { r: [0.3, 0, 3, 3.1], t: [0.31, 0, 3, 3.1], th: 0.02 }, 0, 1, 0, 1, (p) => UV.stab(p[0], p[2] + (FR.canard ? 7.3 : 0)));
  const fuv = (p: P3) => UV.fin(p[2], p[1]);
  const fin = merge([panel(FIN, 0, 0.732, 0, 1, fuv, true), panel(FIN, 0.72, 1, 0.893, 1, fuv, true), panel(FIN, 0.72, 1, 0, 0.177, fuv, true)]), rud = panel(FIN, 0.725, 1, 0.175, 0.895, fuv, true);
  const finRoot = loft(Array.from({ length: 9 }, (_, i) => { const t = i / 8; return ring(0.02 + 0.13 * S(t * PI * 0.9), FIN.r[1] + 0.53, 0.4, 2, FIN.r[2] - 0.85 + t * (FIN.r[3] + 0.25 - FIN.r[2] + 0.85), 14); }), { uv: (_r, s, p) => UV.fus(p[2], 0.4 + s * 0.2), flip: false, caps: true });
  const pod = loft([[5.5, 0.01], [5.62, 0.07], [6, 0.095], [6.6, 0.095], [6.85, 0.06], [6.95, 0.02]].map(([z, r]) => ring(r, FIN.t[1] + 0.01 + r, FIN.t[1] + 0.01 - r, 2, z + FIN.t[2] - 5.62, 14)), { uv: () => UV.flat, flip: false });
  const chute = loft([[4.9, 0.05], [5.4, 0.2], [6.3, 0.21], [6.75, 0.19], [6.85, 0.1]].map(([z, r]) => ring(r, 0.72 + r, 0.72 - r, 2.2, z, 18)), { uv: (_r, s, p) => UV.fus(p[2], 0.4 + s * 0.2), flip: false, caps: true });
  const strake = at(panel(FR.strake, 0, 1, 0, 1, fuv, true), FR.strakeAt[0], FR.strakeAt[1], FR.strakeAt[2], 0, 0, PI + (FR.strakeAt[0] > 0.1 ? 0.42 : 0));
  const rail = merge([at(box(0.07, 0.12, 2.1), WING.t[0] + 0.03, WING.t[1], WING.t[2] + 0.29)]); { const u = rail.getAttribute('uv'); for (let i = 0; i < u.count; i++) u.setXY(i, ...UV.flat); }
  const pylonAt = (x: number) => { const s: Surf = { r: [x, 0.12, -0.05, 2.5], t: [x, -0.3, 0.35, 2.15], th: 0.04 }; return panel({ r: [s.r[0], -0.3, 0.35, 2.15], t: [s.t[0], 0.12, -0.05, 2.5], th: 0.04 }, 0, 1, 0, 1, () => UV.flat, true); };
  // body: everything painted
  const right = [wing, ...(FR.bumpX === null ? [] : [bump]), ...(FR.fins ? [fin] : []), ...(FR.twin && !chin && FR.end ? [cap(inr[40], true, UV.flat)] : []), ...(lerx ? [lerx] : []), ...(chin ? [] : [intake, lip]), ...(kind === 3 || FR.clean ? [] : [strake]), ...(FR.tipRail ? [rail] : []), ...FR.pylons.map(([x, y, z]) => at(pylonAt(x), 0, y, z))], mid = [...(chin ? [toIdx(intake), toIdx(lip)] : []), ...(kind === 3 ? [toIdx(strake)] : []), ...(FR.pod ? [toIdx(pod)] : []), ...(FR.tailBox ? [toIdx(chute)] : []), ...(FR.tanks.some((t) => !t[0]) ? [toIdx(at(pylonAt(0), 0, -0.73, -0.9))] : [])];
  const body = merge([fus, spine, ...(FR.fins ? [] : [fin, finRoot]), ...rump, ...mid, ...right.map(toIdx), ...right.map((g) => mirrorX(toIdx(g)))]);
  const dark = merge(chin ? [duct, ductEnd] : [duct, ductEnd, mirrorX(duct), mirrorX(ductEnd)]);
  // nozzle: two rows of petals and a hot inner liner
  const petals: THREE.BufferGeometry[] = [], NP = 24;
  for (let i = 0; i < NP; i++) { const a0 = ((i + 0.008) / NP) * PI * 2, a1 = ((i + 0.992) / NP) * PI * 2, pt = (a: number, r: number, z: number): P3 => [C(a) * r, S(a) * r - 0.025, z]; const row = (z: number, r: number, l: number) => [0, 0.5, 1].map((q) => { const a = a0 + (a1 - a0) * q; return pt(a, r + (q === 0.5 ? l : 0), z); }); petals.push(crease(loft([row(6.02, 0.565, 0.012), row(6.4, 0.545, 0.018), row(6.75, 0.49, 0.014), row(7.05, 0.425, 0.008), row(7.05, 0.4, 0), row(6.5, 0.47, 0)], { closed: false, flip: false }))); }
  const shroud = loft([[5.9, 0.5], [6.5, 0.485], [7.02, 0.405]].map(([z, r]) => ring(r, r - 0.025, -r - 0.025, 2, z, 32)), {}); const nozzle = merge([...petals.map(toIdx), shroud]);
  const inner = loft([[7.03, 0.4], [6.5, 0.44], [5.6, 0.44]].map(([z, r]) => ring(r, r - 0.025, -r - 0.025, 2, z, 32)), {}), flameHolder = merge([at(new THREE.TorusGeometry(0.3, 0.018, 6, 28), 0, -0.025, 5.7), at(new THREE.TorusGeometry(0.17, 0.018, 6, 24), 0, -0.025, 5.7), ...Array.from({ length: 8 }, (_, i) => at(box(0.86, 0.02, 0.03), 0, -0.025, 5.72, 0, 0, (i * PI) / 8))]);
  const disc = at(new THREE.CircleGeometry(0.44, 32), 0, -0.025, 5.62), pipe = [nozzle, inner, flameHolder, disc]; if (FR.noz !== 1) for (const g of pipe) { g.translate(0, 0.025, 0); g.scale(FR.noz, FR.noz * (FR.nozY ?? 1), 1); g.translate(0, -0.025, 0); } const two = (g: THREE.BufferGeometry) => (FR.twin ? merge([g.clone().translate(FR.twin, 0, 0), g.clone().translate(-FR.twin, 0, 0)]) : g);
  // canopy glass
  const CAN = curve(FR.can), c0 = FR.can[0][0], cS = FR.frontBow || FR.bows[0] < -4 ? -4.86 : -4.95;
  const cr = (z: number, off = 0): P3[] => { const [, w, t] = CAN(z), base = FUS(z)[2] - 0.08, o: P3[] = []; for (let i = 0; i <= 26; i++) { const a = (i / 26) * PI; o.push([C(a) * (w + off), base + Math.pow(S(a), 0.86) * (t - base + off), z]); } return o; };
  const glassR: P3[][] = []; for (let i = 0; i <= 14; i++) glassR.push(cr(c0 + ((cS - c0) * i) / 14)); const glassF = loft(glassR, { closed: false, flip: false });
  const gb: P3[][] = []; for (let i = 0; i <= 26; i++) gb.push(cr(cS + ((-2.45 - cS) * i) / 26)); const glassB = loft(gb, { closed: false, flip: false });
  const bow = (z: number, w: number) => loft([cr(z - w, 0.004), cr(z - w, 0.016), cr(z + w, 0.016), cr(z + w, 0.004)], { closed: false, flip: false });
  const sill = (z0: number, z1: number): THREE.BufferGeometry => { const l: P3[][] = []; for (let i = 0; i <= 20; i++) { const z = z0 + ((z1 - z0) * i) / 20, c = cr(z, 0.012), n = c.length; l.push([c[0], c[1]].map((p) => [p[0] + 0.006, p[1], p[2]])); void n; } const g = loft(l, { closed: false, flip: false }); return merge([g, mirrorX(g)]); };
  const frameB = merge([...FR.bows.map((z) => bow(z, z > -2.6 ? 0.06 : FR.bowW)), sill(cS, -2.45)]), frameF = merge([...(FR.frontBow ? [bow(-4.9, 0.02)] : []), sill(c0 + 0.12, cS)]);
  const parts = { body, flap, ail, stab, rud, nozzle: two(nozzle) };
  for (const g of Object.values(parts)) g.setAttribute('occ', new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count), 1));
  if (typeof document !== 'undefined') void fetch(`./ao/${kind}.bin`).then((r) => (r.ok ? r.arrayBuffer() : null)).then((b) => { if (!b) return; const raw = new Uint8Array(b); let o = 0; for (const g of Object.values(parts)) { const a = g.getAttribute('occ') as THREE.BufferAttribute; if (o + a.count > raw.length) return; for (let i = 0; i < a.count; i++) a.setX(i, raw[o + i] / 255); o += a.count; a.needsUpdate = true; for (const f of g.userData.late ?? []) f(a); } }).catch(() => {}); // soft shading baked by scripts/bake-ao.ts
  return { body, dark, flap, ail, stab, rud, nozzle: parts.nozzle, inner: two(inner), flameHolder: two(flameHolder), disc: two(disc), glassF, glassB, frameB, frameF };
}
function toIdx(g: THREE.BufferGeometry) { if (g.index) return g; const n = g.getAttribute('position').count; const c = g.clone(); c.setIndex(Array.from({ length: n }, (_, i) => i)); return c; }

/** vinyls are drawn for the wing of the first jet; other wings slide them back along their own leading edge */
const sweep = (kind: number) => { const w = FRAMES[kind].wing, o = FRAMES[0].wing, k = (q: typeof w) => (q.t[2] - q.r[2]) / (q.t[0] - q.r[0]); return new THREE.Vector2(w.r[2] - o.r[2], k(w) - k(o)); };
/** puts a look (paint, vinyl and its colour) on a paint material */
export function setPaint(m: THREE.MeshStandardMaterial, look: number, texSize: number, dim = 1) {
  const u = m.userData.u, L = lookOf(look), k = PAINTS[L.paint]; for (const c of ['a', 'b', 'c'] as const) u['c' + c.toUpperCase()].value.set(k[c]).multiplyScalar(dim); u.uPat.value = k.pat; m.metalness = k.m; m.roughness = k.r; m.envMapIntensity = 1 + k.m * 1.1;
  u.cV.value.set(TINTS[L.tint][1]).multiplyScalar(dim); u.uVin.value = L.vinyl ? dim : 0; u.tVin.value = vinylTex(L.vinyl, texSize); const w = m.userData.wing as THREE.Vector2; if (L.vinyl === 5 || L.vinyl === 6) u.uWing.value.set(w.x + w.y * 1.65, 0); /* round things stay round */ else u.uWing.value.copy(w);
}
export function paintMaterial(skin: number, texSize: number, kind = 0): THREE.MeshStandardMaterial {
  const t = jetTextures(texSize);
  const m = new THREE.MeshStandardMaterial({ map: t.map, normalMap: t.normal, roughnessMap: t.rough, roughness: 0.74, metalness: 0.18, normalScale: new THREE.Vector2(0.7, 0.7) });
  const u = { cA: { value: new THREE.Color() }, cB: { value: new THREE.Color() }, cC: { value: new THREE.Color() }, cV: { value: new THREE.Color() }, uPat: { value: 0 }, uVin: { value: 0 }, tVin: { value: null as THREE.Texture | null }, uDmg: { value: 0 }, uWing: { value: new THREE.Vector2() } }; m.userData.u = u; m.userData.wing = sweep(kind); setPaint(m, skin, texSize);
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vObj; varying vec3 vObjN; attribute float occ; attribute vec3 off; varying float vOcc; uniform vec3 uPiv;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj = position + off; vObjN = normal; vOcc = occ;').replace('uniform vec3 uPiv;', '');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vObj; varying vec3 vObjN; varying float vOcc; uniform vec3 cA, cB, cC, cV; uniform float uDmg, uPat, uVin; uniform vec2 uWing; uniform sampler2D tVin;
      float h3(vec3 p){ p = fract(p*.3183099+.1); p *= 17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
      float n3(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.-2.*f); return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z); }`)
      .replace('#include <map_fragment>', `
      { float cz=(vObj.z+3.98)/1.6; if(vObj.y>.2 && vObj.z<-2.75 && cz*cz<1. && abs(vObj.x)<.415*sqrt(1.-cz*cz)) discard; } // cockpit opening
      vec3 op = vec3(vObj.x*1.0+3.7, vObj.y*.6, vObj.z*.52); float cm, under = vObjN.y + n3(op*1.3)*.25-.12;
      if(uPat<.5) cm = smoothstep(.47,.53, n3(op*.72+3.1)*.72 + n3(op*1.9)*.28);
      else if(uPat<1.5){ vec3 q = floor(vObj*vec3(5.5,5.5,5.5))/5.5; q = vec3(q.x+3.7, q.y*.7, q.z*.55); float d = n3(q*.95+3.1)*.62 + n3(q*2.3+7.)*.38; cm = d>.54 ? 1. : d>.45 ? .45 : 0.; under = vObjN.y + .13; }
      else if(uPat<2.5){ vec2 q = vec2(vObj.z*.42+vObj.y*.3, abs(vObj.x)*.62+vObj.y*.5+3.); vec2 a = abs(fract(vec2(q.x+q.y*.55, q.x*.7-q.y))-.5), b = abs(fract(vec2(q.x*.63+q.y*1.1, q.y*.8-q.x*.4)+.31)-.5); float d = min(a.x+b.y*.6, a.y+b.x*.7), e = fwidth(d)+.002; cm = smoothstep(.3-e,.3+e,d); under = vObjN.y + .13; }
      else if(uPat<3.5){ cm = 0.; under = vObjN.y + .13; }
      else { cm = smoothstep(-5.2,4.8, vObj.z + (n3(op*1.1)-.5)*1.6); under = 1.; }
      vec3 paint = mix(cA, cB, cm); paint = mix(paint, cC, smoothstep(-.15,-.55, under));
      if(uVin>0.){ float ax = abs(vObj.x), tp = smoothstep(.62,.74, abs(vObjN.y)), z2 = vObj.z - smoothstep(.55,.8,ax)*(uWing.x + max(0.,ax-.7)*uWing.y); vec3 v = mix(texture2D(tVin, vec2((vObj.z+7.6)/15.2, 1.-(3.8-vObj.y)/11.4)).rgb, texture2D(tVin, vec2((z2+7.6)/15.2, .5-ax/11.4)).rgb, tp); paint = mix(paint, cV, v.r); paint *= 1.-v.g*.96; paint = mix(paint, vec3(.86)*uVin, v.b); }
      vec4 tx = texture2D(map, vMapUv); diffuseColor.rgb = paint * tx.rgb * (0.93+.14*n3(vObj*vec3(3.,3.,1.2)));
      diffuseColor.rgb *= 1. - .35 * vOcc * vOcc; diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(.74,.7,.66), .55 * smoothstep(.35,.75, n3(vec3(vObj.x*5.,vObj.y*5.,vObj.z*.7))*.65+n3(vObj*9.)*.35));
      float soot = uDmg * smoothstep(.45,.8, n3(vObj*1.7+9.)*.7+n3(vObj*6.)*.3); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.02), soot*.92);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor + soot*.3, .2, 1.);')
      .replace('#include <aomap_fragment>', '{ float ao = 1. - vOcc; reflectedLight.indirectDiffuse *= ao; reflectedLight.indirectSpecular *= ao * ao; reflectedLight.directSpecular *= mix(.4, 1., ao); }');
    applyAtmo(sh);
  };
  m.customProgramCacheKey = () => 'paint5';
  return m;
}

const std = (o: THREE.MeshStandardMaterialParameters) => { const m = new THREE.MeshStandardMaterial(o); m.onBeforeCompile = applyAtmo; return m; };

function buildPilot(): THREE.Group {
  const g = new THREE.Group(), suit = std({ color: 0x3f4a35, roughness: 0.95 }), hel = std({ color: 0x8b9088, roughness: 0.4 }), vis = std({ color: 0x0a0b0d, roughness: 0.08, metalness: 0.6 }), strap = std({ color: 0x22241f, roughness: 0.9 }), rub = std({ color: 0x1b1c1e, roughness: 0.7 });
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
export const canopyBow = (kind = 0) => geo(kind).frameB;
export function buildJet(skin: number, texSize = 2048, kind = 0): JetParts {
  const FR = FRAMES[kind], WING = FR.wing, STAB = FR.tail, FIN = FR.fin, G = geo(kind), root = new THREE.Group(), ext = new THREE.Group(); root.add(ext);
  const mat = paintMaterial(skin, texSize, kind), black = std({ color: 0x08090a, roughness: 0.95 }), metal = std({ color: 0x4a4643, roughness: 0.42, metalness: 0.92 }), steel = std({ color: 0xb8bcc0, roughness: 0.3, metalness: 0.85 }), white = std({ color: 0xc8cbcb, roughness: 0.55 }), tyre = std({ color: 0x141516, roughness: 0.92 });
  const mesh = (g: THREE.BufferGeometry, m: THREE.Material, p: THREE.Object3D = ext) => { const k = new THREE.Mesh(g, m); k.castShadow = k.receiveShadow = true; p.add(k); return k; };
  mesh(G.body, mat); mesh(G.dark, black);
  // moving surfaces hinge about their own axes
  const hinged = (g: THREE.BufferGeometry, a: P3, b: P3, m: THREE.Material = mat) => {
    const grp = new THREE.Group(), o = new THREE.Vector3(...a), ax = new THREE.Vector3(...b).sub(o).normalize(), geo = g.clone().translate(-o.x, -o.y, -o.z).setAttribute('off', new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count * 3).map((_, i) => o.getComponent(i % 3)), 3)), k = mesh(geo, m, grp), src = (g.userData.src ?? g) as THREE.BufferGeometry; (src.userData.late ??= []).push((a: THREE.BufferAttribute) => { geo.setAttribute('occ', a); }); grp.position.copy(o); ext.add(grp); k.userData = {};
    if (m === mat) k.onBeforeRender = () => {}; return { set: (r: number) => grp.quaternion.setFromAxisAngle(ax, r), grp };
  };
  const mirr = (g: THREE.BufferGeometry) => { const m = mirrorX(toIdx(g)); m.userData = { src: g }; return m; };
  const hx = (s: Surf, c: number, e: number): P3 => { const L = (k: number) => s.r[k] + (s.t[k] - s.r[k]) * e; return [L(0), L(1), L(2) + (L(3) - L(2)) * c]; }, mx = (p: P3): P3 => [-p[0], p[1], p[2]];
  const a0 = hx(WING, 0.785, 0.105), a1 = hx(WING, 0.785, 0.895), st0 = hx(STAB ?? WING, 0.62, 0), st1: P3 = [st0[0] + 1, st0[1] - 0.03, st0[2]], r0 = hx(FIN, 0.725, 0.175), r1 = hx(FIN, 0.725, 0.895);
  const flR = hinged(G.flap, a0, a1), flL = hinged(mirr(G.flap), mx(a0), mx(a1)), aiR = hinged(G.ail, a0, a1), aiL = hinged(mirr(G.ail), mx(a0), mx(a1)), sR = hinged(G.stab, st0, st1), sL = hinged(mirr(G.stab), mx(st0), mx(st1)), rd = hinged(G.rud, r0, r1), rd2 = FR.fins ? hinged(mirr(G.rud), mx(r0), mx(r1)) : null; if (!STAB) sR.grp.visible = sL.grp.visible = false;
  // engine
  const noz = mesh(G.nozzle, metal); void noz;
  const hot = new THREE.MeshStandardMaterial({ color: 0x15110f, roughness: 0.8, metalness: 0.4, emissive: 0xff5a1c, emissiveIntensity: 0, side: THREE.DoubleSide }); hot.onBeforeCompile = applyAtmo; mesh(G.inner, hot).castShadow = false; mesh(G.flameHolder, metal);
  const glow = new THREE.MeshBasicMaterial({ color: 0x000000 }); mesh(G.disc, glow).castShadow = false;
  // glass
  const glassM = new THREE.MeshStandardMaterial({ color: 0x2b2a22, roughness: 0.035, metalness: 0.0, transparent: true, opacity: 0.32, envMapIntensity: 2.4, side: THREE.FrontSide, depthWrite: false }); glassM.onBeforeCompile = (sh) => { applyAtmo(sh); sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', '#include <opaque_fragment>\n{ float fr = pow(1.-abs(dot(normalize(vViewPosition), normal)), 3.); vec3 sp = totalSpecular; float l = max(sp.r,max(sp.g,sp.b)); float a = clamp(.27 + .62*fr + l*.35, 0., .96); gl_FragColor = vec4(totalDiffuse*.5 + sp*1.25/max(a,.05)*mix(.55,1.,fr), a); }'); };
  const canopy = new THREE.Group(); canopy.position.set(0, 0.6, -2.45); ext.add(canopy); const gb = mesh(G.glassB.clone().translate(0, -0.6, 2.45), glassM, canopy), gf = mesh(G.glassF, glassM); gb.castShadow = gf.castShadow = false; gb.renderOrder = gf.renderOrder = 3;
  mesh(G.frameB.clone().translate(0, -0.6, 2.45), black, canopy); mesh(G.frameF, black);
  const tub = mesh(merge([at(box(0.66, 0.05, 2.2), 0, 0.25, -3.75), at(box(0.5, 0.18, 0.4), 0, 0.5, -4.88, 0.32), at(box(0.17, 0.13, 0.012), 0, 0.68, -4.78, -0.5)]), black); tub.castShadow = false; tub.name = 'tub';
  const pilot = buildPilot(); ext.add(pilot);
  // probe, antennas, sensor ball
  mesh(merge([at(cyl(0.005, 0.014, 0.5, 8), 0, -0.147, -7.54, PI / 2), at(box(0.01, 0.2, 0.22), 0, 1.02, -1.6, -0.35), at(box(0.01, 0.16, 0.2), 0, -0.86, -2.0, 0.35)]), black);
  // stores
  const tankM = std({ color: 0xffffff, roughness: 0.6, metalness: 0.2 });
  if (FR.tanks.length) { const T0 = () => loft([[-2.6, 0.01], [-2.3, 0.15], [-1.7, 0.27], [-0.8, 0.32], [0.9, 0.32], [1.9, 0.24], [2.5, 0.1], [2.62, 0.02]].map(([z, r]) => ring(r, r, -r, 2, z, 24)), { uv: () => UV.flat }), k = FR.tanks.length > 1 ? 0.82 : 1; mesh(merge(FR.tanks.flatMap(([x, y, z]) => [at(T0().scale(k, k, k), x, y, z), at(box(0.9 * k, 0.012, 0.4), x, y, z + 2.2 * k)])), tankM); }
  const missiles: THREE.Object3D[] = []; for (const [x, y, z] of FR.rails) { const m = missileMesh(); m.castShadow = true; m.position.set(x, y, z); ext.add(m); missiles.push(m); }
  // decals
  const dm = (t: THREE.Texture, o = 0.82) => { const m = new THREE.MeshStandardMaterial({ map: t, transparent: true, opacity: o, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, depthWrite: false }); m.onBeforeCompile = applyAtmo; return m; };
  const quad = (t: THREE.Texture, w: number, h: number, p: P3, r: P3, o?: number) => { const k = new THREE.Mesh(new THREE.PlaneGeometry(w, h), dm(t, o)); k.position.set(...p); k.rotation.set(...r, 'YXZ'); k.receiveShadow = true; k.renderOrder = 1; ext.add(k); return k; };
  let serial: THREE.Texture | null = null; const serials: THREE.Mesh[] = [], marks: THREE.Object3D[] = [], tails: THREE.Mesh[] = [], rounds: THREE.Mesh[] = [], wear = (look: number) => { const L = lookOf(look), k = PAINTS[L.paint]; tankM.color.set(k.c); tankM.metalness = k.m; tankM.roughness = Math.max(0.25, k.r); serial?.dispose(); serial = textTex(k.serial); for (const q of serials) (q.material as THREE.MeshStandardMaterial).map = serial; for (const q of marks) q.visible = !L.vinyl; { const c = L.flag ? countryTex(L.flag) : null, put = (q: THREE.Mesh, t: THREE.Texture) => { (q.material as THREE.MeshStandardMaterial).map = t; }; for (const q of tails) { put(q, c?.flag ?? fl); if (c) q.scale.set(1.3, 1.46, 1); else q.scale.set(1, 1, 1); } for (const q of rounds) { put(q, c?.round ?? rn); q.scale.setScalar(c ? 1.25 : 1); } } const f = FLAMES[L.flame].c[2]; heat.fromArray(f).multiplyScalar(0.53); if (L.flame) hot.emissive.setRGB(f[0] / 34, f[1] / 34, f[2] / 34); else hot.emissive.set(0xff5a1c); }, heat = new THREE.Vector3();
  const fl = flagTex(), rn = roundelTex(), nm = textTex('GUARDIANS', 'rgba(35,40,46,.7)', '700 74px "Arial Narrow",Arial,sans-serif');
  const fx = (y: number, z: number) => { const e = (y - FIN.r[1]) / (FIN.t[1] - FIN.r[1]), a = FIN.r[2] + (FIN.t[2] - FIN.r[2]) * e, b = FIN.r[3] + (FIN.t[3] - FIN.r[3]) * e, c = (z - a) / (b - a); return (FIN.th * (b - a) * Math.pow(Math.max(0, 1 - (2 * c - 1) ** 2), 0.72)) / 2 + 0.012; };
  const finZ = (y: number) => { const e = (y - FIN.r[1]) / (FIN.t[1] - FIN.r[1]); return (FIN.r[2] + (FIN.t[2] - FIN.r[2]) * e) * 0.52 + (FIN.r[3] + (FIN.t[3] - FIN.r[3]) * e) * 0.48; }, y1 = FIN.t[1] - 0.87, y2 = FIN.t[1] - 1.5, side = FR.intake === 'side' ? (() => { const [, cx, w] = curve(FR.duct)(FR.roundelZ); return cx + w + 0.012; })() : curve(FR.fus)(FR.roundelZ)[1] + 0.012, lean = Math.atan2(FIN.t[0] - FIN.r[0], FIN.t[1] - FIN.r[1]), finX = (y: number) => FIN.r[0] + ((FIN.t[0] - FIN.r[0]) * (y - FIN.r[1])) / (FIN.t[1] - FIN.r[1]), wingAt = (x: number, c: number, top: number): P3 => { const e = (x - WING.r[0]) / (WING.t[0] - WING.r[0]), L = (k: number) => WING.r[k] + (WING.t[k] - WING.r[k]) * e, ch = L(3) - L(2); return [x, L(1) + top * ((WING.th * ch * Math.pow(1 - (2 * c - 1) ** 2, 0.72)) / 2 + 0.014), L(2) + ch * c]; };
  for (const s of [-1, 1]) { const z1 = finZ(y1), z2 = finZ(y2); tails.push(quad(fl, 0.72, 0.48, [s * (finX(y1) + fx(y1, z1)), y1, z1], [lean, (s * PI) / 2, 0])); serials.push(quad(fl, 0.95, 0.24, [s * (finX(y2) + fx(y2, z2)), y2, z2], [lean, (s * PI) / 2, 0])); rounds.push(quad(rn, 0.62, 0.62, [s * side, -0.12, FR.roundelZ], [0, (s * PI) / 2, 0])); quad(nm, 0.9, 0.22, [s * (curve(FR.fus)(-4)[1] + 0.012), 0.0, -4.0], [0, (s * PI) / 2, 0], 0.75); const a = wingAt(3.15, 0.45, 1), b = wingAt(3.6, 0.45, -1), q = FR.wing.t[3] - FR.wing.t[2] > 1 ? 0.95 : 0.8; marks.push(quad(rn, q, q, [s * a[0], a[1], a[2]], [-PI / 2, 0, 0]), quad(rn, q, q, [s * b[0], b[1], b[2]], [PI / 2, 0, 0])); rounds.push(...(marks.slice(-2) as THREE.Mesh[])); } wear(skin);
  // landing gear
  const wheel = (r: number, w: number) => { const g = new THREE.Group(); const t = new THREE.TorusGeometry(r - w * 0.42, w * 0.45, 12, 28); t.scale(1, 1, 1.15); mesh(at(t, 0, 0, 0, 0, PI / 2), tyre, g); mesh(at(cyl(r * 0.6, r * 0.6, w * 0.72, 20), 0, 0, 0, 0, 0, PI / 2), steel, g); for (let i = 0; i < 6; i++) mesh(at(cyl(r * 0.09, r * 0.09, w * 0.76, 8), 0, S((i * PI) / 3) * r * 0.36, C((i * PI) / 3) * r * 0.36, 0, 0, PI / 2), black, g); return g; };
  const nose = new THREE.Group(); nose.position.set(0, -0.62, FR.noseZ); ext.add(nose); mesh(merge([at(cyl(0.055, 0.055, 0.75), 0, -0.36, 0), at(cyl(0.035, 0.035, 0.5), 0, -0.85, 0), at(cyl(0.025, 0.025, 0.8), 0, -0.4, 0.28, 0.65)]), white, nose); const nw = wheel(0.25, 0.16); nw.position.set(0.0, -1.05, 0.02); mesh(merge([at(box(0.03, 0.36, 0.05), 0.12, -0.92, 0.01), at(box(0.03, 0.36, 0.05), -0.12, -0.92, 0.01), at(box(0.27, 0.05, 0.06), 0, -0.75, 0.01)]), white, nose); nose.add(nw);
  const lamp = mesh(at(new THREE.SphereGeometry(0.06, 12, 8), 0, -0.55, -0.08), new THREE.MeshBasicMaterial({ color: 0x111111 }), nose);
  const mains: { g: THREE.Group; w: THREE.Group; s: number }[] = []; for (const s of [-1, 1]) { const g = new THREE.Group(); g.position.set(s * 0.78, -0.55, 0.9); ext.add(g); mesh(merge([at(cyl(0.065, 0.055, 0.95), s * 0.2, -0.42, 0, 0, 0, s * 0.42), at(cyl(0.03, 0.03, 0.9), s * 0.1, -0.4, -0.3, -0.6, 0, s * 0.25), at(cyl(0.04, 0.04, 0.2), s * 0.43, -0.95, 0, 0, 0, PI / 2)]), white, g); const w = wheel(0.34, 0.22); w.position.set(s * 0.5, -0.98 + 0.0, 0); g.add(w); mains.push({ g, w, s }); }
  const doors: { m: THREE.Object3D; s: number; k: number }[] = []; const door = (x: number, y: number, z: number, w: number, l: number, s: number) => { const g = new THREE.Group(); g.position.set(x, y, z); mesh(at(box(w, 0.02, l), (-s * w) / 2, 0, 0), white, g); ext.add(g); doors.push({ m: g, s, k: w }); };
  door(0.16, FR.belly, FR.noseZ, 0.16, 1.1, 1); door(-0.16, FR.belly, FR.noseZ, 0.16, 1.1, -1); door(1.05, -0.755, 0.9, 0.42, 1.25, 1); door(-1.05, -0.755, 0.9, 0.42, 1.25, -1);
  // airbrakes either side of the tail
  const brk: { g: THREE.Group; s: number }[] = []; for (const s of [-1, 1]) { const g = new THREE.Group(); g.position.set(s * 0.74, 0.2, 4.35); mesh(at(box(0.025, 0.42, 0.95), 0, 0, 0.48), mat, g); ext.add(g); brk.push({ g, s }); }
  // lights
  const lmat = (c: number) => new THREE.MeshBasicMaterial({ color: c }), lt = [lmat(0x00ff66), lmat(0xff2010), lmat(0xffffff)]; const L = [mesh(at(new THREE.SphereGeometry(0.035, 8, 6), WING.t[0] + 0.05, WING.t[1], WING.t[2] - 0.7 + (FR.tipRail ? 0 : 0.75)), lt[0]), mesh(at(new THREE.SphereGeometry(0.035, 8, 6), -WING.t[0] - 0.05, WING.t[1], WING.t[2] - 0.7 + (FR.tipRail ? 0 : 0.75)), lt[1]), mesh(at(new THREE.SphereGeometry(0.03, 8, 6), FIN.t[0], FIN.t[1] + 0.02, FIN.t[3] + 0.15), lt[2])]; L.forEach((l) => (l.castShadow = false));

  let wr = 0; const cur = { p: 0, r: 0, y: 0 }; let tris = 0; root.traverse((o: any) => { if (o.isMesh) tris += (o.geometry.index ? o.geometry.index.count : o.geometry.getAttribute('position').count) / 3; });
  return {
    kind, root, ext, canopy, pilot, nozzle: new THREE.Vector3(0, -0.025, 7.05), twin: FR.twin ?? 0, flame: FR.noz, tris, mat, missiles,
    setSkin(i) { setPaint(mat, i, texSize); wear(i); },
    update(v, dt, t) {
      const k = 1 - Math.exp(-dt * 14); cur.p += (v.pitch - cur.p) * k; cur.r += (v.roll - cur.r) * k; cur.y += (v.yaw - cur.y) * k;
      const ev = STAB && !FR.canard ? 0 : cur.p * 0.22, cs = FR.canard ? -0.28 : 0.3, cr = FR.canard ? 0 : 0.1; sR.set(cur.p * cs + cur.r * cr + 0.02); sL.set(-(cur.p * cs - cur.r * cr + 0.02)); aiR.set(cur.r * 0.32 - v.flap * 0.12 + ev); aiL.set(-(-cur.r * 0.32 - v.flap * 0.12 + ev)); flR.set(cur.r * 0.14 - v.flap * 0.5 + ev); flL.set(-(-cur.r * 0.14 - v.flap * 0.5 + ev)); rd.set(cur.y * -0.35); rd2?.set(cur.y * -0.35);
      hot.emissiveIntensity = 0.05 * v.eng + 5 * v.ab; { const e = v.eng * v.eng * 0.16; glow.color.setRGB(e + heat.x * v.ab, e * 0.25 + heat.y * v.ab, e * 0.06 + heat.z * v.ab); };
      canopy.rotation.x = v.canopy * 0.75;
      const g = v.gear, up = 1 - g; nose.rotation.x = up * 1.55; nose.visible = g > 0.02; for (const m of mains) { m.g.rotation.set(up * -1.2, 0, m.s * -up * 0.6); m.g.visible = g > 0.02; }
      const dO = Math.min(1, g * 2.2); doors.forEach((d) => (d.m.rotation.z = -d.s * dO * 1.5)); brk.forEach((b) => (b.g.rotation.y = b.s * v.brake * 0.85));
      wr -= (v.ground ? v.speed : 0) * dt; nw.rotation.x = wr / 0.25; mains.forEach((m) => (m.w.rotation.x = wr / 0.34));
      const bl = t % 1.2 < 0.09 ? 30 : 0.4, n = 3 + 10 * v.night; lt[0].color.setRGB(0, n, n * 0.35); lt[1].color.setRGB(n, n * 0.06, 0.02); lt[2].color.setScalar(bl); (lamp.material as THREE.MeshBasicMaterial).color.setScalar(g > 0.9 ? 12 : 0.05);
      mat.userData.u.uDmg.value = v.damage; missiles.forEach((m, i) => (m.visible = i < v.missiles));
    },
  };
}
