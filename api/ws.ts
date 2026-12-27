// Vercel Function entry: exports a Node HTTP server that also accepts WebSocket upgrades.
import { createGameServer } from '../server/game-server.js';

export const config = { maxDuration: 300 };
export default createGameServer();
