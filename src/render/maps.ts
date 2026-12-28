import { Terrain } from '../../shared/terrain';
import type { MapId } from '../../shared/maps';
import { native } from '../native';

const have = new Map<MapId, Promise<Terrain>>();
/** Downloads a map once. Only the last two stay in memory, because each takes about 20 MB. */
export function getMap(map: MapId, prog: (k: number) => void = () => {}): Promise<Terrain> {
  let p = have.get(map); if (p) { have.delete(map); have.set(map, p); return p; }
  p = loadTerrain(new URL(`./terrain/${map}${native ? '.ground' : '.bin.gz'}`, location.href).href, map, prog); p.catch(() => have.delete(map)); have.set(map, p); while (have.size > 2) have.delete(have.keys().next().value!); return p;
}
async function loadTerrain(url: string, map: MapId, prog: (k: number) => void): Promise<Terrain> {
  const r = await fetch(url); if (!r.ok) throw new Error('Terrain download failed (' + r.status + ')'); const total = +(r.headers.get('content-length') || 0), rd = r.body!.getReader(), parts: Uint8Array[] = []; let got = 0; for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; prog(total ? Math.min(1, got / total) : 0.5); }
  let raw = new Uint8Array(got), o = 0; for (const p of parts) { raw.set(p, o); o += p.length; } // hosts may already have unpacked the gzip for us
  if (raw[0] === 0x1f && raw[1] === 0x8b) raw = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()); return Terrain.decode(raw, map);
}
