import * as THREE from 'three';

export type P3 = [number, number, number];
/** Closed or open loft through rings of points. uv(ring 0..1, seg 0..1, point). */
export function loft(rings: P3[][], opt: { closed?: boolean; uv?: (r: number, s: number, p: P3) => [number, number]; flip?: boolean; caps?: boolean } = {}): THREE.BufferGeometry {
  const R = rings.length, S = rings[0].length, closed = opt.closed ?? true, W = closed ? S + 1 : S;
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let r = 0; r < R; r++) for (let s = 0; s < W; s++) { const p = rings[r][s % S]; pos.push(...p); const t = opt.uv ? opt.uv(r / (R - 1), s / (W - 1), p) : [r / (R - 1), s / (W - 1)]; uv.push(t[0], t[1]); }
  for (let r = 0; r < R - 1; r++) for (let s = 0; s < W - 1; s++) { const a = r * W + s, b = a + 1, c = a + W, d = c + 1; if (opt.flip) idx.push(a, c, b, b, c, d); else idx.push(a, b, c, b, d, c); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  if (closed) { const n = g.getAttribute('normal') as THREE.BufferAttribute; for (let r = 0; r < R; r++) { const a = r * W, b = a + S, x = n.getX(a) + n.getX(b), y = n.getY(a) + n.getY(b), z = n.getZ(a) + n.getZ(b), l = Math.hypot(x, y, z) || 1; n.setXYZ(a, x / l, y / l, z / l); n.setXYZ(b, x / l, y / l, z / l); } }
  if (opt.caps) return merge([g, cap(rings[0], !!opt.flip, uv.slice(0, 2)), cap(rings[R - 1], !opt.flip, uv.slice(-2))]);
  return g;
}
export function cap(ring: P3[], flip: boolean, uv: number[]): THREE.BufferGeometry {
  const c: P3 = [0, 0, 0]; for (const p of ring) { c[0] += p[0] / ring.length; c[1] += p[1] / ring.length; c[2] += p[2] / ring.length; }
  const pos: number[] = [...c], uvs = [uv[0], uv[1]], idx: number[] = []; for (const p of ring) { pos.push(...p); uvs.push(uv[0], uv[1]); }
  for (let i = 0; i < ring.length; i++) { const a = i + 1, b = ((i + 1) % ring.length) + 1; flip ? idx.push(0, a, b) : idx.push(0, b, a); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
export function merge(list: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = []; let base = 0;
  for (const g of list) {
    const p = g.getAttribute('position'), n = g.getAttribute('normal'), u = g.getAttribute('uv');
    for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); nor.push(n.getX(i), n.getY(i), n.getZ(i)); uv.push(u ? u.getX(i) : 0, u ? u.getY(i) : 0); }
    if (g.index) for (let i = 0; i < g.index.count; i++) idx.push(base + g.index.getX(i)); else for (let i = 0; i < p.count; i++) idx.push(base + i);
    base += p.count;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); return g;
}
export const at = (g: THREE.BufferGeometry, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1)));
export const mirrorX = (g: THREE.BufferGeometry) => { const m = g.clone(); m.scale(-1, 1, 1); const i = m.index!; for (let k = 0; k < i.count; k += 3) { const a = i.getX(k); i.setX(k, i.getX(k + 1)); i.setX(k + 1, a); } return m; };
/** Catmull-Rom through rows of numbers keyed by their first column. */
export function curve(rows: number[][]): (z: number) => number[] {
  return (z) => {
    let i = 0; while (i < rows.length - 2 && z > rows[i + 1][0]) i++;
    const a = rows[Math.max(0, i - 1)], b = rows[i], c = rows[i + 1], d = rows[Math.min(rows.length - 1, i + 2)], h = c[0] - b[0], t = Math.min(1, Math.max(0, (z - b[0]) / h));
    return b.map((_, k) => { const m0 = ((c[k] - a[k]) / (c[0] - a[0] || 1)) * h, m1 = ((d[k] - b[k]) / (d[0] - b[0] || 1)) * h, t2 = t * t, t3 = t2 * t; return (2 * t3 - 3 * t2 + 1) * b[k] + (t3 - 2 * t2 + t) * m0 + (-2 * t3 + 3 * t2) * c[k] + (t3 - t2) * m1; });
  };
}
export const cyl = (r0: number, r1: number, len: number, seg = 16) => new THREE.CylinderGeometry(r0, r1, len, seg, 1);
export const box = (x: number, y: number, z: number) => new THREE.BoxGeometry(x, y, z);
