import { MapId, isMap } from './maps.js';
import { JETS } from './jets.js';

export const PROTOCOL = 2;
export const CODE_RE = /^[A-HJ-NP-Z2-9]{6}$/;
export const TICK = 1 / 30;

export type RoomMode = 'duel' | 'solo' | 'free';
export interface Settings {
  mode: RoomMode; minutes: number; score: number;
  time: number; // hour of day
  weather: 'clear' | 'scattered' | 'overcast' | 'storm';
  start: 'air' | 'runway'; bot: 0 | 1 | 2 | 3; regen: boolean; map: MapId;
  foe: number; // jet of the computer pilot, -1 = surprise
}
export const DEFAULTS: Settings = { mode: 'duel', minutes: 8, score: 5, time: 16.6, weather: 'scattered', start: 'air', bot: 1, regen: false, map: 'valley', foe: -1 };

export function cleanSettings(x: any, base: Settings = DEFAULTS): Settings {
  const s = { ...base }; if (!x || typeof x !== 'object') return s;
  const num = (v: any, a: number, b: number, d: number) => (typeof v === 'number' && isFinite(v) ? Math.min(b, Math.max(a, v)) : d);
  if (x.mode === 'duel' || x.mode === 'solo' || x.mode === 'free') s.mode = x.mode;
  s.minutes = Math.round(num(x.minutes, 2, 20, s.minutes)); s.score = Math.round(num(x.score, 1, 15, s.score));
  s.time = num(x.time, 0, 24, s.time); s.bot = Math.round(num(x.bot, 0, 3, s.bot)) as Settings['bot'];
  if (['clear', 'scattered', 'overcast', 'storm'].includes(x.weather)) s.weather = x.weather;
  if (x.start === 'air' || x.start === 'runway') s.start = x.start;
  if (typeof x.regen === 'boolean') s.regen = x.regen;
  if (isMap(x.map)) s.map = x.map; s.foe = Math.round(num(x.foe, -1, JETS.length - 1, s.foe));
  return s;
}
export const cleanName = (x: any): string => {
  const s = typeof x === 'string' ? x.replace(/[^\p{L}\p{N} _.\-]/gu, '').trim().slice(0, 16) : '';
  return s || 'Pilot-' + Math.floor(100 + Math.random() * 900);
};

export interface PlayerInfo { id: number; name: string; ready: boolean; host: boolean; bot: boolean; on: boolean; skin: number; jet: number; k: number; d: number; dmg: number; ping: number }
export type Phase = 'lobby' | 'count' | 'live' | 'end';
export interface RoomInfo { code: string; phase: Phase; settings: Settings; players: PlayerInfo[]; max: number }

/** plane slot in a snapshot: [playerId, ackSeq, ammo, missiles, flares, lockTarget, lock 0..1, threat bits, respawn s, oob s, next missile 0..1, next flare 0..1, full reload 0..1 (0 = not reloading), ...packPlane] */
export const HEAD = 13;
export interface Snap {
  t: 's'; k: number /* tick */; l: number /* seconds left */; p: number[][];
  m: number[][]; // missiles: id, owner, target, x y z, vx vy vz
  f: number[][]; // flares: id, x y z, owner
}
export type GameEvent =
  | { e: 'fire'; id: number; p: number[]; d: number[]; n: number }
  | { e: 'hit'; by: number; id: number; hp: number; p: number[] }
  | { e: 'launch'; by: number; to: number; m: number }
  | { e: 'boom'; m: number; p: number[]; hit: number }
  | { e: 'flare'; id: number }
  | { e: 'decoy'; id: number; by: number }
  | { e: 'down'; id: number; by: number; how: 'gun' | 'missile' | 'crash' | 'eject' | 'zone'; p: number[] }
  | { e: 'spawn'; id: number }
  | { e: 'touch'; id: number; vs: number }
  | { e: 'phase'; phase: Phase; win?: number }
  | { e: 'chat'; id: number; msg: string };
