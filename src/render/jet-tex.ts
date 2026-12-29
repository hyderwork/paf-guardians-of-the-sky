import * as THREE from 'three';
import { flagPic } from '../../shared/flags';

// Atlas layout, about 0.066 uv per metre everywhere
export const UV = {
  fus: (z: number, th: number): [number, number] => [(z + 7.6) / 15.2, 0.005 + th * 0.35],
  wing: (x: number, z: number): [number, number] => [0.01 + (Math.abs(x) + 0) * 0.0658 * 1.9, 0.37 + (z + 3.6) * 0.0658 * 0.95],
  fin: (z: number, y: number): [number, number] => [0.665 + (z - 2.8) * 0.0658, 0.37 + (y - 0.3) * 0.0658],
  stab: (x: number, z: number): [number, number] => [0.665 + (z - 4) * 0.0658, 0.62 + Math.abs(x) * 0.0658],
  flat: [0.9, 0.95] as [number, number],
};

function rng(seed: number) { return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }; }

export interface JetTextures { map: THREE.Texture; normal: THREE.Texture; rough: THREE.Texture }
let cache: Record<number, JetTextures> = {};

/** Panel lines, rivets, hatches and grime. Grey-scale multipliers; paint colour is added in the material. */
export function jetTextures(size: number): JetTextures {
  if (cache[size]) return cache[size];
  const S = size, k = S / 2048, mk = () => { const c = document.createElement('canvas'); c.width = c.height = S; return c; };
  const cA = mk(), cH = mk(), cR = mk(), a = cA.getContext('2d')!, h = cH.getContext('2d', { willReadFrequently: true })!, r = cR.getContext('2d')!, R = rng(77);
  a.fillStyle = '#fff'; a.fillRect(0, 0, S, S); h.fillStyle = '#808080'; h.fillRect(0, 0, S, S); r.fillStyle = '#8c8c8c'; r.fillRect(0, 0, S, S);
  // mottling
  for (let i = 0; i < 900; i++) { const x = R() * S, y = R() * S, w = (20 + R() * 150) * k, g = a.createRadialGradient(x, y, 0, x, y, w), d = R() < 0.6; g.addColorStop(0, d ? `rgba(60,62,66,${0.05 * R()})` : `rgba(255,255,255,${0.1 * R()})`); g.addColorStop(1, 'rgba(0,0,0,0)'); a.fillStyle = g; a.fillRect(x - w, y - w, 2 * w, 2 * w); }
  for (let i = 0; i < 500; i++) { const x = R() * S, y = R() * S, w = (20 + R() * 90) * k, g = r.createRadialGradient(x, y, 0, x, y, w); g.addColorStop(0, R() < 0.5 ? 'rgba(190,190,190,.16)' : 'rgba(80,80,80,.18)'); g.addColorStop(1, 'rgba(128,128,128,0)'); r.fillStyle = g; r.fillRect(x - w, y - w, 2 * w, 2 * w); }
  const px = (u: number, v: number): [number, number] => [u * S, (1 - v) * S];
  const line = (u0: number, v0: number, u1: number, v1: number, w = 1.5, riv = true) => {
    const [x0, y0] = px(u0, v0), [x1, y1] = px(u1, v1);
    a.strokeStyle = `rgba(38,42,48,${0.26 + R() * 0.16})`; a.lineWidth = Math.max(0.7, w * 0.72 * k); a.beginPath(); a.moveTo(x0, y0); a.lineTo(x1, y1); a.stroke();
    a.strokeStyle = 'rgba(70,72,76,.045)'; a.lineWidth = w * 7 * k; a.stroke();
    h.strokeStyle = '#4a4a4a'; h.lineWidth = Math.max(0.9, w * 1.1 * k); h.beginPath(); h.moveTo(x0, y0); h.lineTo(x1, y1); h.stroke();
    if (riv) { const L = Math.hypot(x1 - x0, y1 - y0), n = Math.floor(L / (9 * k)), nx = (-(y1 - y0) / L) * 5 * k, ny = ((x1 - x0) / L) * 5 * k; for (let i = 1; i < n; i++) for (const sg of [-1, 1]) { const x = x0 + ((x1 - x0) * i) / n + nx * sg, y = y0 + ((y1 - y0) * i) / n + ny * sg; a.fillStyle = 'rgba(50,54,60,.2)'; a.beginPath(); a.arc(x, y, 0.8 * k, 0, 7); a.fill(); h.fillStyle = '#686868'; h.beginPath(); h.arc(x, y, 1.2 * k, 0, 7); h.fill(); } }
  };
  const hatch = (u: number, v: number, w: number, ht: number) => { line(u, v, u + w, v, 1.2, false); line(u + w, v, u + w, v + ht, 1.2, false); line(u + w, v + ht, u, v + ht, 1.2, false); line(u, v + ht, u, v, 1.2, false); const [x, y] = px(u, v + ht); a.fillStyle = R() < 0.5 ? 'rgba(255,255,255,.13)' : 'rgba(70,74,80,.13)'; a.fillRect(x, y, w * S, ht * S); };
  const streak = (u: number, v: number, L: number, al: number) => { const [x, y] = px(u, v), g = a.createLinearGradient(x, y, x + L * S, y); g.addColorStop(0, `rgba(45,42,38,${al})`); g.addColorStop(1, 'rgba(45,42,38,0)'); a.fillStyle = g; a.fillRect(x, y, L * S, (1 + R() * 3) * k); };
  // panels were painted and touched up at different times: patchwork of slightly different greys
  const patch = (x0: number, y0: number, x1: number, y1: number, n: number) => { for (let i = 0; i < n; i++) { const w = (30 + R() * 130) * k, hh = (18 + R() * 70) * k, x = (x0 + R() * (x1 - x0)) * S, y = (y0 + R() * (y1 - y0)) * S, d = R(); a.fillStyle = d < 0.5 ? `rgba(70,74,80,${0.03 + R() * 0.09})` : `rgba(255,255,255,${0.05 + R() * 0.13})`; a.fillRect(x, y, w, hh); r.fillStyle = d < 0.5 ? `rgba(200,200,200,${R() * 0.16})` : `rgba(70,70,70,${R() * 0.16})`; r.fillRect(x, y, w, hh); } }; patch(0, 0, 1, 1, 620);
  for (let i = 0; i < 2600; i++) { a.fillStyle = `rgba(40,40,42,${R() * 0.12})`; const q = (0.6 + R() * 2.2) * k; a.fillRect(R() * S, R() * S, q, q); }
  // fuselage frames and longerons
  for (const z of [-6.35, -5.6, -4.95, -3.9, -3.1, -2.45, -1.7, -0.95, -0.2, 0.55, 1.3, 2.05, 2.8, 3.55, 4.3, 5.0, 5.7]) { const [u] = UV.fus(z, 0); line(u, 0.005, u, 0.355); }
  for (const t of [0.09, 0.2, 0.31, 0.42, 0.58, 0.69, 0.8, 0.91]) { const v = 0.005 + t * 0.35; line(0.1, v, 0.86, v, 1.3); }
  for (let i = 0; i < 46; i++) hatch(0.14 + R() * 0.66, 0.02 + R() * 0.31, 0.012 + R() * 0.03, 0.01 + R() * 0.018);
  for (let i = 0; i < 520; i++) streak(0.1 + R() * 0.8, 0.005 + R() * 0.35, 0.02 + R() * 0.13, 0.04 + R() * 0.15);
  { const [x, y] = px(UV.fus(-6.35, 0)[0], 0.355); a.fillStyle = 'rgba(96,98,102,.42)'; a.fillRect(0, y, x, 0.35 * S); r.fillStyle = 'rgba(150,150,150,.6)'; r.fillRect(0, y, x, 0.35 * S); } // radome
  { const [x, y] = px(UV.fus(5.0, 0)[0], 0.355), g = a.createLinearGradient(x, 0, x + 0.09 * S, 0); g.addColorStop(0, 'rgba(70,62,54,0)'); g.addColorStop(1, 'rgba(70,62,54,.55)'); a.fillStyle = g; a.fillRect(x, y, 0.2 * S, 0.35 * S); } // heat stain
  // wing spars and ribs
  const W = UV.wing;
  for (const f of [0.14, 0.3, 0.46, 0.62, 0.77]) { const c = (x: number) => { const t = (x - 0.95) / 3.6, le = -1.05 + t * 3.15, te = 3.35 - t * 0.15; return le + (te - le) * f; }; line(...W(0.95, c(0.95)), ...W(4.55, c(4.55)), f === 0.14 || f === 0.77 ? 2 : 1.3); }
  for (const x of [1.35, 1.9, 2.5, 3.1, 3.7, 4.25]) { const t = (x - 0.95) / 3.6; line(...W(x, -1.05 + t * 3.15), ...W(x, 3.35 - t * 0.15), 1.3); }
  for (let i = 0; i < 26; i++) { const x = 1.1 + R() * 2.9, t = (x - 0.95) / 3.6, z = -0.4 + t * 3 + R() * 1.6; const [u, v] = W(x, z); hatch(u, v, 0.02 + R() * 0.03, 0.01 + R() * 0.02); }
  for (let i = 0; i < 240; i++) { const x = 0.9 + R() * 3.6, z = -1 + ((x - 0.95) / 3.6) * 3 + R() * 2.5; const [u, v] = W(x, z), [X, Y] = px(u, v), L = (30 + R() * 130) * k, g = a.createLinearGradient(0, Y, 0, Y - L); g.addColorStop(0, `rgba(48,46,42,${0.04 + R() * 0.13})`); g.addColorStop(1, 'rgba(48,46,42,0)'); a.fillStyle = g; a.fillRect(X, Y - L, (1 + R() * 4) * k, L); }
  // fin and stabilisers
  const Fn = UV.fin, St = UV.stab;
  for (const y of [0.95, 1.4, 1.85, 2.3, 2.75]) line(...Fn(3.2, y), ...Fn(7.1, y), 1.2); for (const o of [0.3, 1.1, 1.9]) line(...Fn(3.6 + o, 0.5), ...Fn(5.7 + o * 0.55, 3.2), 1.3);
  for (const x of [1.1, 1.5, 1.95, 2.35]) line(...St(x, 4.4), ...St(x, 7.4), 1.2); line(...St(0.7, 5.2), ...St(2.6, 6.75), 1.3); line(...St(0.7, 6.2), ...St(2.6, 7.0), 1.3);
  // normal map from the height canvas
  const src = h.getImageData(0, 0, S, S), d = src.data, o = new Uint8ClampedArray(d.length), H = (x: number, y: number) => d[(((y + S) % S) * S + ((x + S) % S)) * 4];
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const i = (y * S + x) * 4, dx = (H(x - 1, y) - H(x + 1, y)) / 255, dy = (H(x, y + 1) - H(x, y - 1)) / 255; o[i] = 128 + dx * 105; o[i + 1] = 128 + dy * 105; o[i + 2] = 255; o[i + 3] = 255; }
  h.putImageData(new ImageData(o, S, S), 0, 0);
  const tx = (c: HTMLCanvasElement, srgb = false) => { const t = new THREE.CanvasTexture(c); t.anisotropy = 8; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return t; };
  return (cache[size] = { map: tx(cA, true), normal: tx(cH), rough: tx(cR) });
}

export function decalTexture(draw: (g: CanvasRenderingContext2D, w: number, h: number) => void, w = 256, h = 256): THREE.Texture {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d')!; draw(g, w, h); g.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 500; i++) { g.fillStyle = `rgba(0,0,0,${Math.random() * 0.35})`; g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 3, 1 + Math.random() * 2); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
export function crescent(g: CanvasRenderingContext2D, cx: number, cy: number, r: number, col: string) {
  const c = document.createElement('canvas'); c.width = c.height = Math.ceil(r * 2.4); const q = c.getContext('2d')!, m = r * 1.2; q.fillStyle = col; q.beginPath(); q.arc(m, m, r, 0, 7); q.fill(); q.globalCompositeOperation = 'destination-out'; q.beginPath(); q.arc(m + r * 0.26, m - r * 0.23, r * 0.88, 0, 7); q.fill(); q.globalCompositeOperation = 'source-over';
  q.save(); q.translate(m + r * 0.42, m - r * 0.38); q.rotate(-0.45); q.beginPath(); for (let i = 0; i < 10; i++) { const a = (i * Math.PI) / 5, R = i % 2 ? r * 0.13 : r * 0.33; q.lineTo(Math.sin(a) * R, -Math.cos(a) * R); } q.fill(); q.restore(); g.drawImage(c, cx - m, cy - m);
}
export const flagTex = () => decalTexture((g, w, h) => { g.fillStyle = '#eef0ee'; g.fillRect(0, 0, w, h); g.fillStyle = '#0b4a2a'; g.fillRect(w * 0.25, 0, w * 0.75, h); crescent(g, w * 0.62, h * 0.52, h * 0.29, '#eef0ee'); }, 384, 256);
export const roundelTex = () => decalTexture((g, w) => { const c = w / 2; g.fillStyle = '#1a4631'; g.beginPath(); g.arc(c, c, c * 0.98, 0, 7); g.fill(); g.fillStyle = '#c4c9c6'; g.beginPath(); g.arc(c, c, c * 0.52, 0, 7); g.fill(); });
const flags = new Map<number, { flag: THREE.Texture; round: THREE.Texture }>();
/** a country flag for the tail and the same flag cut round for the wings, a little worn like everything else on the jet. The picture arrives a moment later. */
export function countryTex(n: number): { flag: THREE.Texture; round: THREE.Texture } {
  let f = flags.get(n); if (f) return f; const make = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return [c.getContext('2d')!, t] as const; }, [a, flag] = make(320, 240), [b, round] = make(256, 256); flags.set(n, (f = { flag, round }));
  const worn = (g: CanvasRenderingContext2D, w: number, h: number) => { g.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(0,0,0,${Math.random() * 0.22})`; g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 3, 1 + Math.random() * 2); } g.globalCompositeOperation = 'source-over'; };
  const p = new Image(); p.onload = () => { a.drawImage(p, 0, 0, 320, 240); worn(a, 320, 240); b.fillStyle = '#eef0ee'; b.beginPath(); b.arc(128, 128, 126, 0, 7); b.fill(); b.save(); b.beginPath(); b.arc(128, 128, 114, 0, 7); b.clip(); b.drawImage(p, -24, 14, 304, 228); b.restore(); worn(b, 256, 256); flag.needsUpdate = round.needsUpdate = true; }; p.onerror = () => flags.delete(n) /* tried again with the next jet */; p.src = flagPic(n); return f;
}
export const textTex = (s: string, col = 'rgba(35,40,46,.85)', font = '700 92px "Arial Narrow",Arial,sans-serif', w = 512, h = 128) => decalTexture((g) => { g.fillStyle = col; g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(s, w / 2, h / 2); }, w, h);
