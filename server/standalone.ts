import { createGameServer } from './game-server.js';
import { sayHandler } from './say.js';
import { loadTerrain } from './terrain-node.js';
loadTerrain();
const port = Number(process.env.PORT ?? 8787);
createGameServer((q, s) => { if (!q.url?.startsWith('/api/say')) return false; void sayHandler(q, s); return true; }).listen(port, () => console.log(`game server on :${port}`));
