import * as THREE from 'three';

/**
 * Vinyls, drawn in metres on two views of the aircraft: from the side (nose at z -7.6) and from above (one wing, mirrored).
 * Red marks the colour the player picked, green is black, blue is white. The paint shader does the rest.
 */
type G = CanvasRenderingContext2D; type P = [number, number];
const C = '#f00', K = '#0f0', W = '#00f', LEN = 15.2;
const poly = (g: G, c: string, ...p: P[]) => { g.fillStyle = c; g.beginPath(); p.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fill(); };
const line = (g: G, c: string, w: number, ...p: P[]) => { g.strokeStyle = c; g.lineWidth = w; g.lineJoin = 'miter'; g.miterLimit = 6; g.beginPath(); p.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); };
const disc = (g: G, c: string, x: number, y: number, r: number) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
const star = (g: G, c: string, x: number, y: number, r: number, a = 0) => poly(g, c, ...Array.from({ length: 10 }, (_, i): P => { const t = a + (i * Math.PI) / 5, q = i % 2 ? r * 0.42 : r; return [x + Math.cos(t) * q, y + Math.sin(t) * q]; }));
const moon = (g: G, c: string, x: number, y: number, r: number, a: number) => { g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = c; g.beginPath(); g.arc(0, 0, r, 0.62, 2 * Math.PI - 0.62); g.arc(r * 0.33, 0, r * 0.76, 2 * Math.PI - 0.86, 0.86, true); g.closePath(); g.fill(); g.restore(); star(g, c, x + Math.cos(a) * r * 0.5, y + Math.sin(a) * r * 0.5, r * 0.36, a); };
/** a long pointed blade from a to b, bent by k */
const blade = (g: G, c: string, a: P, b: P, w: number, k = 0) => { const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy), nx = -dy / L, ny = dx / L, m: P = [a[0] + dx * 0.4 + nx * k, a[1] + dy * 0.4 + ny * k]; g.fillStyle = c; g.beginPath(); g.moveTo(a[0], a[1]); g.quadraticCurveTo(m[0] + nx * w, m[1] + ny * w, b[0], b[1]); g.quadraticCurveTo(m[0] - nx * w, m[1] - ny * w, a[0], a[1]); g.fill(); };
/** flame tongues along a line from p to q, licking towards +z */
const tongues = (g: G, c: string, p: P, q: P, n: number, len: number, seed: number, back: number) => { let s = seed; const R = () => (s = (s * 16807) % 2147483647) / 2147483647, at = (t: number): P => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]; g.fillStyle = c; g.beginPath(); const a = at(0), z = at(1); g.moveTo(a[0] - back, a[1]); g.lineTo(a[0], a[1]); for (let i = 0; i < n; i++) { const u = at(i / n), m = at((i + 0.5) / n), v = at((i + 1) / n), l = len * (0.55 + 0.75 * R()), up = (R() - 0.3) * 0.5 * Math.hypot(v[0] - u[0], v[1] - u[1]); g.bezierCurveTo(u[0] + l * 0.55, u[1] - up, m[0] + l * 0.5, m[1] + up * 1.6, m[0] + l, m[1] + up); g.bezierCurveTo(m[0] + l * 0.45, m[1] + up * 0.6, v[0] + l * 0.4, v[1] + up * 0.3, v[0], v[1]); } g.lineTo(z[0] - back, z[1]); g.closePath(); g.fill(); };

/** side(z, y) and top(z, x): one pair for each vinyl after "None", in the order of shared/garage.ts */
const ART: [(g: G) => void, (g: G) => void][] = [
  [ // racing stripes
    (g) => { poly(g, C, [3.9, 0.4], [4.9, 0.4], [6.5, 3.6], [5.5, 3.6]); poly(g, C, [5.25, 0.4], [5.55, 0.4], [7.15, 3.6], [6.85, 3.6]); poly(g, C, [-7.6, -0.02], [7.6, 0.12], [7.6, 0.24], [-7.6, 0.06]); },
    (g) => { g.fillStyle = C; g.fillRect(-7.6, 0.13, LEN, 0.25); g.fillRect(-7.6, 0.46, LEN, 0.06); g.fillRect(-4, 3.2, 12, 0.42); g.fillRect(-4, 3.72, 12, 0.1); }],
  [ // speed lines
    (g) => { for (const [z, y, l, w] of [[-6.6, 0.02, 9, 0.1], [-5.4, -0.32, 11, 0.16], [-3.6, 0.3, 9.6, 0.12], [-2.2, -0.6, 8, 0.1]]) poly(g, C, [z, y], [z + l, y + w], [z + l, y - w]); for (let i = 0; i < 4; i++) poly(g, i % 2 ? W : C, [3.6 + i * 0.62, 0.9 + i * 0.6], [7.4, 0.8 + i * 0.6], [7.4, 1.16 + i * 0.6]); },
    (g) => { for (const [x, z, w] of [[0.25, -5.5, 0.1], [1.35, -2, 0.13], [1.95, -1.2, 0.17], [2.7, -0.6, 0.13], [3.3, 0, 0.19], [4.05, 0.4, 0.12]]) poly(g, C, [z, x], [z + 7.6, x + w], [z + 7.6, x - w]); }],
  [ // chevrons
    (g) => { for (let i = 0; i < 3; i++) { const z = -6.3 + i * 0.62; poly(g, C, [z, -0.12], [z + 0.55, 0.9], [z + 0.87, 0.9], [z + 0.32, -0.12], [z + 0.87, -1.4], [z + 0.55, -1.4]); } for (let i = 0; i < 4; i++) { const y = 0.75 + i * 0.62; poly(g, i === 3 ? W : C, [3, y + 0.42], [5.6, y - 0.1], [7.4, y + 0.26], [7.4, y + 0.56], [5.6, y + 0.2], [3, y + 0.72]); } },
    (g) => { for (let i = 0; i < 4; i++) { const z = -0.1 + i * 0.86, w = 0.42; poly(g, i === 3 ? W : C, [z - 1.35, 0], [z + 2.6, 4.7], [z + 2.6 + w, 4.7], [z - 1.35 + w, 0]); } }],
  [ // checkers
    (g) => { g.save(); g.beginPath(); g.rect(2.5, 0.95, 6, 3); g.clip(); for (let i = 0; i < 16; i++) for (let j = 0; j < 9; j++) { g.fillStyle = (i + j) % 2 ? C : W; g.fillRect(2.5 + i * 0.36, 0.95 + j * 0.36, 0.365, 0.365); } g.restore(); for (let i = 0; i < 3; i++) for (let j = -5; j < 5; j++) { g.fillStyle = (i + j) % 2 ? C : W; g.fillRect(-6.5 + i * 0.24, j * 0.24, 0.245, 0.245); } },
    (g) => { for (let i = 0; i < 24; i++) for (let j = 0; j < 4; j++) { g.fillStyle = (i + j) % 2 ? W : C; g.fillRect(-2 + i * 0.36, 3.2 + j * 0.36, 0.365, 0.365); } for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++) { g.fillStyle = (i + j) % 2 ? C : W; g.fillRect(-6.5 + i * 0.24, j * 0.24, 0.245, 0.245); } }],
  [ // big stars
    (g) => { star(g, W, 5.35, 1.75, 0.92, -Math.PI / 2 + Math.PI); star(g, C, 5.35, 1.75, 0.72, Math.PI / 2); poly(g, C, [-7.6, -0.2], [-4.9, -0.06], [-1.4, -0.02], [-4.9, -0.28]); star(g, W, -4.7, -0.17, 0.4, Math.PI / 2); star(g, C, -4.7, -0.17, 0.29, Math.PI / 2); },
    (g) => { star(g, W, 1.95, 2.35, 1.2, Math.PI); star(g, C, 1.95, 2.35, 0.96, Math.PI); for (const [z, x, r] of [[3.5, 3.55, 0.36], [4.2, 1.3, 0.3], [0.1, 1.25, 0.3]]) star(g, C, z, x, r, Math.PI); }],
  [ // crescent
    (g) => { moon(g, C, 5.25, 1.75, 0.72, -0.6); poly(g, C, [-7.6, -0.02], [-3.4, 0.05], [-7.6, 0.14]); poly(g, C, [-7.6, -0.3], [-2.2, -0.22], [-7.6, -0.12]); },
    (g) => { disc(g, C, 1.95, 2.35, 1.22); moon(g, W, 1.98, 2.35, 0.86, 0.6); poly(g, C, [2.0, 4.05], [6, 4.05], [6, 4.3], [2.3, 4.3]); }],
  [ // tiger
    (g) => { for (let i = 0; i < 15; i++) { const z = -5.6 + i * 0.84, k = i % 2 ? 1 : -1, y0 = k > 0 ? 1.15 : -1.3; blade(g, C, [z, y0], [z + 0.62, y0 - k * (1.15 + 0.4 * Math.sin(i * 2.3))], 0.24, 0.16 * k); } for (let i = 0; i < 7; i++) blade(g, C, [i % 2 ? 7.4 : 3.4 + i * 0.33, 0.85 + i * 0.36], [5.6 + (i % 2 ? -0.7 : 0.5), 1.0 + i * 0.38], 0.18, 0.12); },
    (g) => { for (let i = 0; i < 13; i++) { const z = -5.4 + i * 0.95; blade(g, C, [z, 0], [z + 0.45, 0.62], 0.2, 0.08); } for (let i = 0; i < 9; i++) { const x = 1.0 + i * 0.42; blade(g, C, [i % 2 ? 6.2 : -2.4 + i * 0.75, x], [i % 2 ? 1.4 + i * 0.22 : 2.0 + i * 0.32, x + 0.18], 0.26, i % 2 ? 0.2 : -0.2); } }],
  [ // lightning
    (g) => { const b: P[] = [[-7.4, -0.1], [-3.9, 0.36], [-4.15, 0.06], [-0.2, 0.42], [-0.55, 0.04], [5.4, 0.62], [0.1, -0.44], [0.4, -0.1], [-3.3, -0.44], [-3.0, -0.16]], f: P[] = [[4.1, 0.7], [6.6, 3.5], [6.15, 2.2], [7.2, 2.5], [5.5, 0.95], [5.75, 1.6]]; for (const p of [b, f]) { line(g, W, 0.2, ...p, p[0], p[1]); poly(g, C, ...p); } },
    (g) => { const b: P[] = [[-2.2, 0.9], [2.4, 2.35], [1.55, 2.5], [4.6, 4.6], [1.9, 3.35], [2.5, 3.15], [-0.6, 1.95], [0.35, 1.8]]; line(g, W, 0.24, ...b, b[0], b[1]); poly(g, C, ...b); poly(g, C, [-7.4, 0], [-3.2, 0.24], [-3.6, 0.1], [1, 0.2], [1, 0]); }],
  [ // shark mouth
    (g) => { // open jaw with teeth, an eye, gills and a fin tip
      const up: P[] = [[-7.35, -0.16], [-6.7, -0.1], [-6.0, -0.13], [-5.3, -0.2], [-4.55, -0.12]], lo: P[] = [[-4.55, -0.12], [-5.1, -0.46], [-5.8, -0.6], [-6.5, -0.52], [-7.1, -0.34]]; poly(g, K, ...up.map(([z, y]): P => [z, y + 0.07]), [-4.36, -0.08], ...lo.map(([z, y]): P => [z, y - 0.08])); poly(g, C, ...up, ...lo);
      for (let i = 0; i < 11; i++) { const z = -7.0 + i * 0.21, t = 0.14 + 0.07 * Math.sin(i * 0.6), y = -0.1 - 0.028 * Math.abs(Math.sin((z + 7) * 1.2)); poly(g, W, [z, y], [z + 0.21, y], [z + 0.12, y - t]); const yl = -0.36 - 0.24 * Math.sin(((i + 1.6) / 12.2) * Math.PI); poly(g, W, [z, yl], [z + 0.21, yl], [z + 0.09, yl + t * 0.85]); }
      disc(g, K, -6.05, 0.13, 0.125); disc(g, W, -6.05, 0.13, 0.095); disc(g, K, -6.07, 0.12, 0.045); poly(g, K, [-6.25, 0.27], [-5.85, 0.2], [-5.87, 0.16], [-6.22, 0.2]); for (let i = 0; i < 3; i++) blade(g, K, [-4.0 + i * 0.26, 0.2], [-4.12 + i * 0.26, -0.5], 0.06, 0.08);
      poly(g, C, [3, 2.75], [8, 2.75], [8, 3.8], [3, 3.8]); poly(g, W, [3, 2.62], [8, 2.62], [8, 2.75], [3, 2.75]); },
    (g) => { poly(g, C, [-3, 3.75], [8, 3.75], [8, 5.7], [-3, 5.7]); poly(g, W, [-3, 3.62], [8, 3.62], [8, 3.75], [-3, 3.75]); }],
  [ // flames
    (g) => { tongues(g, C, [-5.0, 1.0], [-5.0, -1.35], 6, 5.6, 77, 4); tongues(g, W, [-5.9, 0.62], [-5.9, -0.72], 5, 3.3, 13, 3); tongues(g, C, [4.4, 0.5], [6.2, 3.7], 6, 1.7, 5, 4); tongues(g, W, [3.7, 0.5], [5.5, 3.7], 6, 1.15, 21, 4); },
    (g) => { tongues(g, C, [-5.0, 0], [-5.0, 1.1], 3, 5.2, 9, 4); tongues(g, W, [-5.9, 0], [-5.9, 0.62], 2, 3, 31, 3); tongues(g, C, [-0.45, 0.95], [2.75, 4.75], 7, 2.5, 41, 9); tongues(g, W, [-1.05, 0.95], [2.2, 4.75], 7, 1.6, 65, 9); tongues(g, C, [5.0, 0.6], [6.5, 2.9], 4, 1.2, 8, 2); }],
  [ // falcon: spread wings on the wings, its head on the fin
    (g) => { poly(g, C, [3.55, 1.72], [4.0, 1.98], [4.35, 2.42], [5.0, 2.66], [5.75, 2.52], [6.4, 1.9], [7.3, 0.7], [5.0, 0.7], [4.75, 1.35], [4.3, 1.62]); poly(g, W, [3.42, 1.7], [4.06, 2.02], [4.28, 1.74], [3.82, 1.66], [3.68, 1.42]); disc(g, K, 4.75, 2.12, 0.12); disc(g, W, 4.72, 2.14, 0.045); for (let i = 0; i < 3; i++) blade(g, K, [5.2 + i * 0.4, 1.95 - i * 0.12], [5.7 + i * 0.5, 0.85], 0.07, 0.06); blade(g, C, [-7.4, -0.05], [-1.5, 0.12], 0.16, 0.02); },
    (g) => { blade(g, C, [-5.8, 0], [6.6, 0.16], 0.42, 0.05); for (let i = 0; i < 8; i++) { const t = i / 7, a: P = [-1.0 + t * 1.5, 0.75 + t * 1.1], b: P = [4.9 - t * 1.6, 1.0 + t * 3.75]; blade(g, i % 2 ? W : C, a, b, 0.27, -0.3 * (1 - t)); } poly(g, C, [-2.0, 0.6], [2.45, 4.5], [2.85, 4.62], [0.9, 2.3], [0.2, 1.0]); }],
];
const have = new Map<string, THREE.CanvasTexture>(); let blank: THREE.DataTexture | null = null;
/** @param size width of the aircraft paint; the vinyl gets the same width, up to 2048 */
export function vinylTex(i: number, size: number): THREE.Texture {
  const art = ART[i - 1]; if (!art) return (blank ??= (() => { const t = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); t.needsUpdate = true; return t; })());
  const w = Math.min(2048, size), key = `${i}/${w}`; let t = have.get(key); if (t) return t; t = new THREE.CanvasTexture(draw(art, w)); t.colorSpace = THREE.NoColorSpace; t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; have.set(key, t); return t;
}
function draw(art: (typeof ART)[0], w: number) {
  const h = w * 0.75, k = w / LEN, cv = document.createElement('canvas'); cv.width = w; cv.height = h; const g = cv.getContext('2d')!; g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
  art.forEach((f, n) => { g.save(); g.beginPath(); g.rect(0, (n * h) / 2, w, h / 2); g.clip(); if (n) g.setTransform(k, 0, 0, k, 7.6 * k, h / 2); else g.setTransform(k, 0, 0, -k, 7.6 * k, 3.8 * k); f(g); g.restore(); });
  return cv;
}
const shots = new Map<string, string>();
const PLAN: P[] = [[-7.5, 0], [-6.3, 0.26], [-4.2, 0.55], [-2.9, 1.15], [-1.3, 1.05], [2.0, 4.5], [3.2, 4.5], [3.3, 1.0], [4.5, 0.85], [6.3, 2.6], [7.2, 2.6], [6.7, 0.6], [7.0, 0]];
/** small picture of a vinyl for the hangar: the jet from above, or its nose for the shark */
export function vinylPicture(i: number, tint: string): string {
  if (!ART[i - 1]) return ''; const key = i + tint, old = shots.get(key); if (old) return old; const src = draw(ART[i - 1], 1024), c = document.createElement('canvas'); c.width = 224; c.height = 126; const g = c.getContext('2d')!, k = 1024 / LEN, m = 13.6; g.fillStyle = '#000'; g.fillRect(0, 0, 224, 126); const inside = document.createElement('canvas'); inside.width = 224; inside.height = 126; const q = inside.getContext('2d')!;
  if (i === 9) { g.drawImage(src, 0.15 * k, 3.0 * k, 4 * k, 2.25 * k, 0, 0, 224, 126); q.fillRect(0, 0, 224, 126); }
  else for (const s of [1, -1]) { for (const x of [g, q]) { x.save(); x.translate(112, 63); x.scale(1, s); } g.drawImage(src, 0, 5.7 * k, LEN * k, 4.6 * k, -7.6 * m, 0, LEN * m, 4.6 * m); q.beginPath(); PLAN.forEach(([z, x], n) => (n ? q.lineTo(z * m, x * m) : q.moveTo(z * m, x * m))); q.closePath(); q.fill(); g.restore(); q.restore(); }
  const mask = q.getImageData(0, 0, 224, 126).data; const d = g.getImageData(0, 0, 224, 126), n = parseInt(tint.slice(1), 16), T = [n >> 16, (n >> 8) & 255, n & 255];
  for (let p = 0; p < d.data.length; p += 4) { const r = d.data[p] / 255, b = d.data[p + 1] / 255, l = d.data[p + 2] / 255, z = Math.max(0, 1 - r - b - l); for (let q = 0; q < 3; q++) d.data[p + q] = r * T[q] + l * 238 + b * 12 + z * 96; d.data[p + 3] = mask[p + 3]; } g.putImageData(d, 0, 0); const url = c.toDataURL('image/png'); shots.set(key, url); return url;
}
