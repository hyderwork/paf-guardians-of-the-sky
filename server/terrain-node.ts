import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { Terrain } from '../shared/terrain.js';
import type { MapId } from '../shared/maps.js';

const cached = new Map<MapId, Terrain>();
export function loadTerrain(map: MapId = 'valley'): Terrain {
  const had = cached.get(map); if (had) return had;
  for (const d of ['dist', 'public', '../dist', '../public', '.']) {
    const f = path.join(process.cwd(), d, `terrain/${map}.bin.gz`);
    if (fs.existsSync(f)) { const t = Terrain.decode(new Uint8Array(zlib.gunzipSync(fs.readFileSync(f))), map); cached.set(map, t); return t; }
  }
  throw new Error(`terrain/${map}.bin.gz not found: run "npm run bake"`);
}
