import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { Terrain } from '../shared/terrain.js';

let cached: Terrain | null = null;
export function loadTerrain(): Terrain {
  if (cached) return cached;
  for (const d of ['dist', 'public', '../dist', '../public', '.']) {
    const f = path.join(process.cwd(), d, 'terrain/height.bin.gz');
    if (fs.existsSync(f)) return (cached = Terrain.decode(new Uint8Array(zlib.gunzipSync(fs.readFileSync(f)))));
  }
  throw new Error('terrain/height.bin.gz not found: run "npm run bake"');
}
