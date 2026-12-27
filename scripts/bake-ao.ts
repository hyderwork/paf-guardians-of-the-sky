// Bakes per-vertex ambient occlusion of every jet into public/ao/<n>.bin. Run after changing a model: npx tsx scripts/bake-ao.ts
import * as THREE from 'three';
import { mkdirSync, writeFileSync } from 'node:fs';
import { FRAMES } from '../src/render/frames';
import { buildGeo, missileMesh } from '../src/render/jet';
import { mirrorX } from '../src/render/geo';
mkdirSync(new URL('../public/ao/', import.meta.url), { recursive: true });
for (let KIND = 0; KIND < FRAMES.length; KIND++) {
const FR = FRAMES[KIND], G = buildGeo(KIND), tri: number[] = [];
const push = (g: THREE.BufferGeometry, dx = 0, dy = 0, dz = 0) => { const p = g.getAttribute('position'), n = g.index ? g.index.count : p.count; for (let i = 0; i < n; i++) { const k = g.index ? g.index.getX(i) : i; tri.push(p.getX(k) + dx, p.getY(k) + dy, p.getZ(k) + dz); } };
const idx = (g: THREE.BufferGeometry) => { if (g.index) return g; const c = g.clone(); c.setIndex(Array.from({ length: g.getAttribute('position').count }, (_, i) => i)); return c; };
push(G.body); push(G.nozzle); push(G.rud); for (const g of FR.tail ? [G.flap, G.ail, G.stab] : [G.flap, G.ail]) { push(g); push(mirrorX(idx(g))); }
const tank = new THREE.CapsuleGeometry(0.3, 4.2, 6, 16); tank.rotateX(Math.PI / 2); for (const [x, y, z] of FR.tanks) push(tank, x, y, z); const m = missileMesh().geometry; for (const [x, y, z] of FR.rails) push(m, x, y, z);
const T = new Float32Array(tri), N = T.length / 9, C = 0.16, cells = new Map<number, number[]>(), key = (a: number, b: number, c: number) => (a + 512) * 1048576 + (b + 512) * 1024 + (c + 512);
for (let t = 0; t < N; t++) { const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let v = 0; v < 3; v++) for (let k = 0; k < 3; k++) { const q = T[t * 9 + v * 3 + k]; lo[k] = Math.min(lo[k], q); hi[k] = Math.max(hi[k], q); } const a = lo.map((q) => Math.floor(q / C)), b = hi.map((q) => Math.floor(q / C)); for (let i = a[0]; i <= b[0]; i++) for (let j = a[1]; j <= b[1]; j++) for (let l = a[2]; l <= b[2]; l++) { const K = key(i, j, l), L = cells.get(K); L ? L.push(t) : cells.set(K, [t]); } }
const hit = (o: number[], d: number[], max: number) => { // grid walk
  const c = o.map((q) => Math.floor(q / C)), s = d.map((q) => (q > 0 ? 1 : -1)), td = d.map((q) => Math.abs(C / (q || 1e-9))), tm = d.map((q, k) => ((c[k] + (q > 0 ? 1 : 0)) * C - o[k]) / (q || 1e-9)); let t0 = 0;
  while (t0 < max) { const L = cells.get(key(c[0], c[1], c[2])); if (L) { let best = 1e9; for (const t of L) { const i = t * 9, e1 = [T[i + 3] - T[i], T[i + 4] - T[i + 1], T[i + 5] - T[i + 2]], e2 = [T[i + 6] - T[i], T[i + 7] - T[i + 1], T[i + 8] - T[i + 2]], p = [d[1] * e2[2] - d[2] * e2[1], d[2] * e2[0] - d[0] * e2[2], d[0] * e2[1] - d[1] * e2[0]], det = e1[0] * p[0] + e1[1] * p[1] + e1[2] * p[2]; if (Math.abs(det) < 1e-10) continue; const f = 1 / det, q = [o[0] - T[i], o[1] - T[i + 1], o[2] - T[i + 2]], u = f * (q[0] * p[0] + q[1] * p[1] + q[2] * p[2]); if (u < 0 || u > 1) continue; const r = [q[1] * e1[2] - q[2] * e1[1], q[2] * e1[0] - q[0] * e1[2], q[0] * e1[1] - q[1] * e1[0]], v = f * (d[0] * r[0] + d[1] * r[1] + d[2] * r[2]); if (v < 0 || u + v > 1) continue; const h = f * (e2[0] * r[0] + e2[1] * r[1] + e2[2] * r[2]); if (h > 0.004 && h < best) best = h; } if (best < max && best < 1e8) return best; } const k = tm[0] < tm[1] ? (tm[0] < tm[2] ? 0 : 2) : tm[1] < tm[2] ? 1 : 2; t0 = tm[k]; tm[k] += td[k]; c[k] += s[k]; }
  return -1; };
const R = 160, dirs = Array.from({ length: R }, (_, i) => { const y = 1 - (2 * (i + 0.5)) / R, r = Math.sqrt(1 - y * y), a = i * 2.399963; return [Math.cos(a) * r, y, Math.sin(a) * r]; }), out: number[] = [], MAX = 2.4, memo = new Map<string, number>();
for (const g of [G.body, G.flap, G.ail, G.stab, G.rud, G.nozzle]) { const p = g.getAttribute('position'), n = g.getAttribute('normal'); for (let i = 0; i < p.count; i++) { const P = [p.getX(i), p.getY(i), p.getZ(i)], Q = [n.getX(i), n.getY(i), n.getZ(i)], K = [...P, ...Q].map((v) => v.toFixed(3)).join(); let v = memo.get(K); if (v === undefined) { const o = P.map((q, k) => q + Q[k] * 0.012); let s = 0, w = 0; for (const d of dirs) { const c = d[0] * Q[0] + d[1] * Q[1] + d[2] * Q[2]; if (c < 0.05) continue; w += c; const h = hit(o, d, MAX); if (h > 0) s += c * (1 - h / MAX) ** 0.6; } v = s / w; memo.set(K, v); } out.push(Math.round(Math.min(1, v) * 255)); } }
writeFileSync(new URL(`../public/ao/${KIND}.bin`, import.meta.url), Uint8Array.from(out)); console.log(FRAMES[KIND].intake, 'vertices', out.length, 'mean', (out.reduce((a, b) => a + b, 0) / out.length / 255).toFixed(3));
}
