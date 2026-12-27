// Bakes one of the fictional maps: valley (Karakoram-style), glacier, desert, coast.  node scripts/bake-terrain.mjs [map] [--force]
// Method: tectonic uplift vs. river incision (stream power law, implicit solver after
// Braun & Willett 2013) run coarse-to-fine on a torus, so the world tiles seamlessly.
// Nothing here is real survey data. Output: public/terrain/<map>.bin.gz
import fs from 'node:fs';
import zlib from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const MAP = process.argv.slice(2).find((a) => !a.startsWith('-')) ?? 'valley';
const CFG = { valley: { seed: 947, rel: 1.33 }, glacier: { seed: 5113, rel: 1.4 }, desert: { seed: 3301, rel: 0.62 }, coast: { seed: 7177, rel: 0.62 } }[MAP]; if (!CFG) throw new Error('unknown map ' + MAP);
const out = path.join(root, `public/terrain/${MAP}.bin.gz`);
if (fs.existsSync(out) && !process.argv.includes('--force')) { console.log('terrain already baked'); process.exit(0); }
const t0 = Date.now();

const L = 49152, N = 2048, WATER = 1452, HDR_WATER = MAP === 'desert' ? 1401 : MAP === 'glacier' ? 1440 : WATER;
let seed = CFG.seed;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

// periodic gradient noise
const P = new Uint8Array(512); { const p = [...Array(256).keys()]; for (let i = 255; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; } for (let i = 0; i < 512; i++) P[i] = p[i & 255]; }
const GX = [], GY = []; for (let i = 0; i < 256; i++) { const a = (i / 256) * Math.PI * 2; GX.push(Math.cos(a)); GY.push(Math.sin(a)); }
const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
function pn(x, y, per, s = 0) { // x,y in cells, period per
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const X = ((xi % per) + per) % per, Y = ((yi % per) + per) % per, X1 = (X + 1) % per, Y1 = (Y + 1) % per;
  const h = (a, b) => P[(P[(a + s * 31) & 255] + b + s * 17) & 255];
  const g = (k, dx, dy) => GX[k] * dx + GY[k] * dy;
  const u = fade(xf), v = fade(yf);
  const a = g(h(X, Y), xf, yf), b = g(h(X1, Y), xf - 1, yf), c = g(h(X, Y1), xf, yf - 1), d = g(h(X1, Y1), xf - 1, yf - 1);
  return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 1.5;
}
function fbm(u, v, f0, oct, s) { let a = 0.5, f = f0, r = 0; for (let i = 0; i < oct; i++) { r += a * pn(u * f, v * f, f, s + i); a *= 0.5; f *= 2; } return r; }
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;

const riverX = (z) => MAP === 'glacier' ? -900 - 3900 * (1 - Math.cos((2 * Math.PI * z) / L)) + 1900 * Math.sin((4 * Math.PI * z) / L) * (1 - Math.exp(-(z * z) / 3e7)) : -1700 + 5200 * (1 - Math.cos((2 * Math.PI * z) / L)) + 1500 * (1 - Math.cos((4 * Math.PI * z) / L));
const wrapD = (d) => d - L * Math.round(d / L);
const riverDist = (x, z) => Math.abs(wrapD(x - riverX(z)));

// coast: + is land. Sea lies south of the base (z > 4 km) and wraps round to another shore. Islands are the exceptions.
const ISLES = [[-5200, 9800, 2300], [2600, 12600, 1700], [9300, 8800, 1500], [-11800, 13800, 2700], [6200, 16800, 2300], [14600, 14200, 1900], [-17500, 9300, 1500], [-1500, 17600, 1300], [20500, 10300, 1700], [11500, 19000, 1400]];
function land(x, z, u, v) {
  const n1 = 1300 * fbm(u, v, 9, 4, 41), s1 = 4100 + 1500 * pn(u * 5, 0.5, 5, 7) * sstep(1500, 6000, Math.abs(x)) - z, s2 = z - 21500 - 1200 * pn(u * 4, 0.3, 4, 8); let d = Math.max(s1, s2) + n1 * sstep(2500, 6500, Math.hypot(x, z));
  for (const [ix, iz, r] of ISLES) d = Math.max(d, r * (1 + 0.55 * fbm(u, v, 34, 3, 12)) - Math.hypot(wrapD(x - ix), wrapD(z - iz)));
  return d;
}
const isle = (x, z) => { let k = 0; for (const [ix, iz, r] of ISLES) k = Math.max(k, 1 - Math.hypot(wrapD(x - ix), wrapD(z - iz)) / r); return k; };
// desert: rocky massifs rise out of a sand sea; the base sits on a gravel plain
const rock = (x, z, u, v) => { const c = fbm(u, v, 5, 3, 51) * 2.1 + 0.3 * fbm(u, v, 18, 3, 52); return sstep(0.02, 0.22, c - 0.75 * Math.exp(-(x * x + z * z) / 2.4e7)); };
function fields(n) {
  if (MAP === 'desert' || MAP === 'coast') {
    const U = new Float32Array(n * n), S = new Float32Array(n * n), fix = new Uint8Array(n * n), B = new Float32Array(n * n), dx = L / n;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x = i * dx - L / 2, z = j * dx - L / 2, u = i / n, v = j / n, k = j * n + i; let near, big, base;
      if (MAP === 'coast') { const d = land(x, z, u, v), is = isle(x, z), st = 900 + 3800 * (0.5 + 1.1 * fbm(u, v, 5, 2, 44)) + 3600 * Math.exp(-(x * x + z * z) / 3.2e7); near = is > 0.02 ? sstep(120, 700, d) : sstep(st, st + 1600, d); big = is > 0.02 ? 0.55 + 0.5 * fbm(u, v, 14, 2, 45) : 0.45 + 0.9 * fbm(u, v, 4, 3, 46) + 0.6 * sstep(6000, 14000, d); base = WATER + (d > 0 ? 3 + 0.008 * Math.min(d, 6000) : -2 + 0.03 * Math.max(d, -1200)); }
      else { near = rock(x, z, u, v); big = 0.7 + 0.8 * fbm(u, v, 6, 2, 53); base = 1470 + 24 * fbm(u, v, 4, 2, 54); }
      U[k] = near * Math.max(0.16, big); S[k] = (MAP === 'desert' ? 1.25 : 0.95) + 0.6 * fbm(u, v, 24, 3, 20); if (near < 0.03) { fix[k] = 1; B[k] = base; }
    }
    return { U, S, fix, B };
  }
  const U = new Float32Array(n * n), S = new Float32Array(n * n), fix = new Uint8Array(n * n), B = new Float32Array(n * n), dx = L / n;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = i * dx - L / 2, z = j * dx - L / 2, u = i / n, v = j / n, k = j * n + i;
    const d = riverDist(x + 700 * fbm(u, v, 12, 3, 60), z);
    const half = (MAP === 'glacier' ? 1050 : 1500) + 1100 * fbm(u, v, 6, 2, 40) + 900 * Math.exp(-(z * z) / 5e7);
    const near = sstep(half, half + 1500, d);
    const big = 0.75 + 0.95 * fbm(u, v, 3, 3, 10) + 0.55 * sstep(5000, 16000, d);
    U[k] = near * Math.max(0.18, big);
    S[k] = 0.86 + 0.6 * fbm(u, v, 24, 3, 20) + 0.25 * fbm(u, v, 6, 2, 25);
    if (near < 0.03) { fix[k] = 1; B[k] = WATER + 8 + 0.012 * d; } // valley floor is the base level
  }
  return { U, S, fix, B };
}

// priority flood (Barnes et al. 2014): every cell ends up with a downhill path to the river
function fillPits(h, n, fix) {
  const nn = n * n, done = new Uint8Array(nn), heap = new Int32Array(nn + 1); let sz = 0;
  const push = (k) => { let i = ++sz; while (i > 1 && h[heap[i >> 1]] > h[k]) { heap[i] = heap[i >> 1]; i >>= 1; } heap[i] = k; };
  const pop = () => { const top = heap[1], k = heap[sz--]; let i = 1; while (2 * i <= sz) { let c = 2 * i; if (c < sz && h[heap[c + 1]] < h[heap[c]]) c++; if (h[heap[c]] >= h[k]) break; heap[i] = heap[c]; i = c; } heap[i] = k; return top; };
  for (let k = 0; k < nn; k++) if (fix[k]) { done[k] = 1; push(k); }
  while (sz) {
    const k = pop(), j = (k / n) | 0, i = k % n;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      const q = ((j + a + n) % n) * n + ((i + b + n) % n); if (done[q]) continue;
      done[q] = 1; if (h[q] < h[k] + 0.05) h[q] = h[k] + 0.05; push(q);
    }
  }
}

function erode(h, n, iters, dt, K, flood = true) {
  const { U, S, fix, B } = fields(n), dx = L / n, nn = n * n;
  const rec = new Int32Array(nn), dist = new Float32Array(nn), head = new Int32Array(nn), next = new Int32Array(nn), stack = new Int32Array(nn), A = new Float32Array(nn), todo = new Int32Array(nn);
  const di = [-1, 1, 0, 0, -1, -1, 1, 1], dj = [0, 0, -1, 1, -1, 1, -1, 1], dd = [1, 1, 1, 1, Math.SQRT2, Math.SQRT2, Math.SQRT2, Math.SQRT2];
  if (flood) fillPits(h, n, fix);
  for (let it = 0; it < iters; it++) {
    head.fill(-1);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const k = j * n + i; let best = 0, r = k, bd = dx;
      if (!fix[k]) for (let q = 0; q < 8; q++) {
        const kk = ((j + dj[q] + n) % n) * n + ((i + di[q] + n) % n), s = ((h[k] - h[kk]) / dd[q]) * (0.86 + 0.28 * rnd());
        if (s > best) { best = s; r = kk; bd = dx * dd[q]; }
      }
      rec[k] = r; dist[k] = bd;
    }
    for (let k = 0; k < nn; k++) if (rec[k] !== k) { next[k] = head[rec[k]]; head[rec[k]] = k; }
    let sp = 0;
    for (let k = 0; k < nn; k++) if (rec[k] === k) { let tp = 0; todo[tp++] = k; while (tp) { const c = todo[--tp]; stack[sp++] = c; for (let d = head[c]; d >= 0; d = next[d]) todo[tp++] = d; } }
    A.fill(dx * dx);
    for (let q = sp - 1; q >= 0; q--) { const k = stack[q]; if (rec[k] !== k) A[rec[k]] += A[k]; }
    for (let q = 0; q < sp; q++) {
      const k = stack[q], r = rec[k];
      if (fix[k]) { h[k] = B[k]; continue; }
      h[k] += U[k] * dt;
      if (r === k) continue;
      const F = (K * dt * Math.sqrt(A[k])) / dist[k];
      h[k] = (h[k] + F * h[r]) / (1 + F);
      const cap = h[r] + S[k] * dist[k]; if (h[k] > cap) h[k] = cap;
    }
  }
  return A;
}
function upsample(h, n) { // periodic Catmull-Rom x2
  const m = n * 2, o = new Float32Array(m * m), w = [-0.0625, 0.5625, 0.5625, -0.0625];
  const tmp = new Float32Array(n * m);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { tmp[j * m + 2 * i] = h[j * n + i]; let s = 0; for (let q = 0; q < 4; q++) s += w[q] * h[j * n + ((i + q - 1 + n) % n)]; tmp[j * m + 2 * i + 1] = s; }
  for (let j = 0; j < n; j++) for (let i = 0; i < m; i++) { o[2 * j * m + i] = tmp[j * m + i]; let s = 0; for (let q = 0; q < 4; q++) s += w[q] * tmp[((j + q - 1 + n) % n) * m + i]; o[(2 * j + 1) * m + i] = s; }
  return o;
}
function blur(h, n, r) {
  const a = new Float32Array(n * n), b = new Float32Array(n * n), w = 1 / (2 * r + 1);
  for (let j = 0; j < n; j++) { let s = 0; for (let q = -r; q <= r; q++) s += h[j * n + ((q + n) % n)]; for (let i = 0; i < n; i++) { a[j * n + i] = s * w; s += h[j * n + ((i + r + 1) % n)] - h[j * n + ((i - r + n) % n)]; } }
  for (let i = 0; i < n; i++) { let s = 0; for (let q = -r; q <= r; q++) s += a[((q + n) % n) * n + i]; for (let j = 0; j < n; j++) { b[j * n + i] = s * w; s += a[((j + r + 1) % n) * n + i] - a[((j - r + n) % n) * n + i]; } }
  return b;
}

// smooth periodic domain warp: breaks up the grid-aligned look of 8-direction flow
function warp(h, n, amp, f, s) {
  const o = new Float32Array(n * n), dx = L / n, at = (i, j) => h[((j + n) % n) * n + ((i + n) % n)];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const u = i / n, v = j / n, d = MAP === 'desert' || MAP === 'coast' ? 2500 : riverDist(i * dx - L / 2, j * dx - L / 2), a = (amp / dx) * sstep(400, 2500, d);
    const x = i + a * (pn(u * f, v * f, f, s) + 0.5 * pn(u * f * 2, v * f * 2, f * 2, s + 1)) * 1.6, y = j + a * (pn(u * f, v * f, f, s + 2) + 0.5 * pn(u * f * 2, v * f * 2, f * 2, s + 3)) * 1.6;
    const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
    o[j * n + i] = (at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx) * (1 - fy) + (at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx) * fy;
  }
  return o;
}

const K = 1 / 520;
let n = 256, h = new Float32Array(n * n);
for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { // start as a plain that already drains to the river
  const x = (i * L) / n - L / 2, z = (j * L) / n - L / 2;
  h[j * n + i] = MAP === 'desert' || MAP === 'coast' ? 1478 + rnd() * 3 + 60 * (0.5 + fbm(i / n, j / n, 8, 2, 5)) : WATER + 0.06 * riverDist(x, z) + 70 * (0.5 + fbm(i / n, j / n, 8, 2, 5)) + rnd() * 1.5;
}
erode(h, n, 420, 260, K, false); h = warp(h, n, 300, 10, 1); h = upsample(h, n); n *= 2; console.log('256', Date.now() - t0);
erode(h, n, 90, 160, K); h = warp(h, n, 170, 24, 5); h = upsample(h, n); n *= 2; console.log('512', Date.now() - t0);
erode(h, n, 34, 90, K); h = warp(h, n, 85, 48, 9); h = upsample(h, n); n *= 2; console.log('1024', Date.now() - t0);
const area = erode(h, n, 9, 40, K); console.log('2048', Date.now() - t0);
h = warp(h, n, 46, 90, 13);

for (let k = 0; k < n * n; k++) h[k] = WATER + (h[k] - WATER) * (h[k] > WATER ? CFG.rel : 1);
// valley fill: sediment and glacier ice flatten concave floors
let hb = blur(blur(h, n, 5), n, 5);
const flow = new Float32Array(n * n);
for (let k = 0; k < n * n; k++) flow[k] = Math.log2(area[k] / 576 + 1) / 22;
const fb = blur(flow, n, 3);
for (let k = 0; k < n * n; k++) { const c = hb[k] - h[k]; if (c > 0) h[k] += c * 0.78 * sstep(0.12, 0.36, fb[k]); }
hb = blur(h, n, 1);
const dx = L / n;
for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
  const k = j * n + i, x = i * dx - L / 2, z = j * dx - L / 2, u = i / n, v = j / n;
  let y = lerp(h[k], hb[k], 0.35);
  const sx = (h[j * n + ((i + 1) % n)] - h[j * n + ((i - 1 + n) % n)]) / (2 * dx), sz = (h[((j + 1) % n) * n + i] - h[((j - 1 + n) % n) * n + i]) / (2 * dx);
  const sl = Math.min(1.3, Math.hypot(sx, sz));
  let r = 0, a = 1, f = 128; for (let o = 0; o < 4; o++) { r += a * (0.5 - Math.abs(pn(u * f, v * f, f, 70 + o))); a *= 0.55; f *= 2; }
  y += r * 34 * sl * sl + 5 * fbm(u, v, 256, 3, 90) * (0.25 + sl);
  if (MAP === 'desert') {
    const c = rock(x, z, u, v), sand = 1 - sstep(0.02, 0.35, c), b0 = 1470 + 24 * fbm(u, v, 4, 2, 54); // flat-topped strata
    if (c > 0.02) { const st = 58 + 22 * pn(u * 7, v * 7, 7, 61), q = (y - b0) / st, f0 = Math.floor(q), f1 = q - f0; y = lerp(y, b0 + st * (f0 + sstep(0.52, 0.98, f1) * 0.9 + 0.1 * f1), 0.72 * sstep(0.2, 0.6, c)); }
    // dunes: long crests across the wind, steep on the lee side
    const wx = u * 26 + 0.55 * fbm(u, v, 9, 3, 62), wz = v * 44 + 1.5 * fbm(u, v, 7, 3, 63), ph = wz + 0.4 * pn(wx, wz * 0.5, 26, 64), t = ph - Math.floor(ph), crest = t < 0.72 ? sstep(0, 0.72, t) : 1 - sstep(0.72, 1, t), amp = 20 + 64 * sstep(-0.12, 0.4, fbm(u, v, 6, 3, 65)); const small = Math.abs(pn(u * 300, v * 300, 300, 66)) * 3;
    y = Math.max(y, b0 + sand * (crest * amp * (0.55 + 0.7 * (0.5 + pn(u * 34, v * 20, 34, 67) )) + small) - 2); y = Math.max(y, HDR_WATER + 12);
  } else if (MAP === 'coast') {
    const d = land(x, z, u, v), shore = WATER + (d > 0 ? 1.2 + 9 * sstep(0, 420, d) + 22 * sstep(300, 5000, d) + 6 * fbm(u, v, 40, 3, 33) * sstep(200, 900, d) : Math.max(-46, 1.2 + 0.05 * d)); y = d > 0 ? Math.max(y, shore) : lerp(shore, y, sstep(-60, 0, d) * 0.3); if (d < 0) y = Math.min(y, shore + 2);
  } else {
  // broad river plain with braided channel
  const d = riverDist(x + 180 * pn(u * 40, v * 40, 40, 3), z);
  const plain = WATER + 6 + 34 * sstep(180, 2400, d) + 9 * fbm(u, v, 40, 3, 33);
  y = Math.max(y, plain * 1);
  y = lerp(WATER - 9, y, sstep(90, 260, d));
  }
  // fictional air base plateau at the origin (runway along Z)
  const ex = Math.max(0, Math.abs(x - 150) - 650), ez = Math.max(0, Math.abs(z) - 2300);
  y = lerp(1486, y, sstep(0, MAP === 'coast' ? 700 : 900, Math.hypot(ex, ez)));
  h[k] = y;
}
let mn = 1e9, mx = -1e9; for (const v of h) { if (v < mn) mn = v; if (v > mx) mx = v; }
console.log('range', mn.toFixed(0), mx.toFixed(0));

// encode: 0.125 m steps, gradient predictor, split bytes, then a 1/4-res flow map
const Q = 8, q = new Int32Array(n * n); for (let k = 0; k < n * n; k++) q[k] = Math.round((h[k] - 1400) * Q);
const lo = Buffer.alloc(n * n), hi = Buffer.alloc(n * n);
for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
  const k = j * n + i, l = i ? q[k - 1] : 0, u = j ? q[k - n] : 0, c = i && j ? q[k - n - 1] : 0;
  const e = (q[k] - (l + u - c)) & 0xffff, z = ((e << 1) ^ ((e << 16) >> 31)) & 0xffff; lo[k] = z & 255; hi[k] = z >> 8;
}
const m = n / 2, fl = Buffer.alloc(m * m);
for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) fl[j * m + i] = Math.min(255, Math.round(Math.max(flow[2 * j * n + 2 * i], flow[2 * j * n + 2 * i + 1], flow[(2 * j + 1) * n + 2 * i], fb[2 * j * n + 2 * i]) * 255) & 0xfc);
const head = Buffer.alloc(16); head.writeUInt32LE(0x50414631, 0); head.writeUInt32LE(n, 4); head.writeFloatLE(L, 8); head.writeFloatLE(HDR_WATER, 12);
fs.mkdirSync(path.dirname(out), { recursive: true });
const gz = zlib.gzipSync(Buffer.concat([head, lo, hi, fl]), { level: 9 });
fs.writeFileSync(out, gz);
console.log('wrote', (gz.length / 1e6).toFixed(2), 'MB in', ((Date.now() - t0) / 1000).toFixed(1), 's');
if (process.argv.includes('--dump')) fs.writeFileSync('/home/claude/up/h.f32', Buffer.from(h.buffer));
