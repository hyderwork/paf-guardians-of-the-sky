import type { MapId } from './maps.js';

/** Heightmap decoder + sampler. The world is a torus: coordinates wrap every `size` metres. */
export class Terrain {
  constructor(public n: number, public size: number, public water: number, public h: Float32Array, public flow: Uint8Array, public map: MapId = 'valley') {}

  static decode(raw: Uint8Array, map: MapId = 'valley'): Terrain {
    const dv = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
    if (dv.getUint32(0, true) !== 0x50414631) throw new Error('bad terrain file');
    const n = dv.getUint32(4, true), size = dv.getFloat32(8, true), water = dv.getFloat32(12, true), nn = n * n;
    const lo = raw.subarray(16, 16 + nn), hi = raw.subarray(16 + nn, 16 + 2 * nn), m = n / 2;
    const flow = raw.slice(16 + 2 * nn, 16 + 2 * nn + m * m), q = new Uint16Array(nn), h = new Float32Array(nn);
    for (let j = 0, k = 0; j < n; j++) for (let i = 0; i < n; i++, k++) {
      const z = lo[k] | (hi[k] << 8), e = (z >>> 1) ^ -(z & 1);
      q[k] = e + (i ? q[k - 1] : 0) + (j ? q[k - n] : 0) - (i && j ? q[k - n - 1] : 0);
      h[k] = 1400 + q[k] / 8;
    }
    return new Terrain(n, size, water, h, flow, map);
  }

  /** ground height ignoring water */
  raw(x: number, z: number): number {
    const n = this.n, s = n / this.size, u = (x + this.size / 2) * s, v = (z + this.size / 2) * s;
    const fu = Math.floor(u), fv = Math.floor(v), a = u - fu, b = v - fv, M = n - 1;
    const i = fu & M, j = fv & M, i1 = (i + 1) & M, j1 = (j + 1) & M, h = this.h;
    return (h[j * n + i] * (1 - a) + h[j * n + i1] * a) * (1 - b) + (h[j1 * n + i] * (1 - a) + h[j1 * n + i1] * a) * b;
  }
  height(x: number, z: number): number { return Math.max(this.water, this.raw(x, z)); }
  slope(x: number, z: number): number { const d = 24; return Math.hypot(this.raw(x + d, z) - this.raw(x - d, z), this.raw(x, z + d) - this.raw(x, z - d)) / (2 * d); }
}

/** Fictional air base on the flattened plateau at the origin. */
export const BASE = { x: 0, z: 0, alt: 1486, half: 1450, width: 46 };
