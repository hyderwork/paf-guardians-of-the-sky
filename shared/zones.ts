// The three zones of an air superiority battle: where they hang in the sky. The room and the browser work them out from the same ground, so nothing has to be sent.
import type { Terrain } from './terrain.js';
import type { V3 } from './math.js';

export const ZONE = { r: 420, names: ['A', 'B', 'C'], /** points a second for a side that holds this many */ pay: [0, 0, 1, 2] };
const seen = new WeakMap<Terrain, V3[]>();
export function zonesOf(T: Terrain): V3[] {
  let z = seen.get(T); if (z) return z;
  z = [-3000, 500, 4000].map((x) => { let hi = 0; for (let a = 0; a < 16; a++) for (const r of [0, 350, 700, 1000]) hi = Math.max(hi, T.height(x + Math.cos(a * 0.3927) * r, Math.sin(a * 0.3927) * r)); return [x, Math.round(Math.max(2500, hi + 750)), 0] as V3; });
  seen.set(T, z); return z;
}
