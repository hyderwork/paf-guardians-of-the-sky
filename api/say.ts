// Vercel Function: a player's name in the voices of the radio (see server/say.ts).
import { sayHandler } from '../server/say.js';

export const config = { maxDuration: 30 };
export default sayHandler;
