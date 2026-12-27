import { createGameServer } from './game-server.js';
import { loadTerrain } from './terrain-node.js';
loadTerrain();
const port = Number(process.env.PORT ?? 8787);
createGameServer().listen(port, () => console.log(`game server on :${port}`));
