import { MapId, isMap } from './maps.js';
import { JETS } from './jets.js';

export const PROTOCOL = 6;
export const CODE_RE = /^[A-HJ-NP-Z2-9]{6}$/;
export const TICK = 1 / 30;

/** how a team battle is won: most kills, holding zones, or being the last side in the air */
export type Rule = 'kills' | 'zones' | 'last';
export const RULESET: Record<Rule, { name: string; does: string; score: number; min: number; max: number; minutes: number }> = {
  kills: { name: 'Team deathmatch', does: 'First side to 20 kills', score: 20, min: 1, max: 60, minutes: 8 },
  zones: { name: 'Air superiority', does: 'Hold two of three zones. First side to 200 points', score: 200, min: 50, max: 300, minutes: 8 },
  last: { name: 'Elimination', does: 'One life each round. Best of three rounds', score: 2, min: 1, max: 4, minutes: 4 },
};
export type RoomMode = 'duel' | 'team' | 'solo' | 'free';
/** team 1 and team 2; index 0 is "no team" */
export const TEAMS = ['', 'Shaheen', 'Toofan'];
export interface Settings {
  mode: RoomMode; minutes: number; score: number;
  time: number; // hour of day
  weather: 'clear' | 'scattered' | 'overcast' | 'storm';
  start: 'air' | 'runway' | 'stand' /* parked on the apron */; traffic: number /* other jets at the base in free flight */; bot: 0 | 1 | 2 | 3; regen: boolean; map: MapId;
  foe: number; // jet of the computer pilot, -1 = surprise
  rule: Rule; // team matches only
  size: number; // pilots on each side in a team match
  fill: boolean; // computer pilots take the empty seats of a team match
  equal: boolean; // jets fly as they left the factory, upgrades do not count
  vc: 'team' | 'all'; // who hears you during a team match
}
export const DEFAULTS: Settings = { mode: 'duel', minutes: 8, score: 5, time: 16.6, weather: 'scattered', start: 'air', bot: 1, regen: false, map: 'valley', foe: -1, rule: 'kills', size: 2, fill: true, equal: false, vc: 'team', traffic: 5 };

export function cleanSettings(x: any, base: Settings = DEFAULTS): Settings {
  const s = { ...base }; if (!x || typeof x !== 'object') return s;
  const num = (v: any, a: number, b: number, d: number) => (typeof v === 'number' && isFinite(v) ? Math.min(b, Math.max(a, v)) : d);
  if (x.mode === 'duel' || x.mode === 'team' || x.mode === 'solo' || x.mode === 'free') s.mode = x.mode;
  if (x.rule === 'kills' || x.rule === 'zones' || x.rule === 'last') { if (s.mode === 'team' && (x.rule !== s.rule || base.mode !== 'team')) { s.score = RULESET[x.rule as Rule].score; s.minutes = RULESET[x.rule as Rule].minutes; } s.rule = x.rule; } { const q = s.mode === 'team' ? RULESET[s.rule] : { min: 1, max: 60 }; s.score = Math.round(num(x.score, q.min, q.max, Math.min(q.max, Math.max(q.min, s.score)))); } s.minutes = Math.round(num(x.minutes, 2, 20, s.minutes));
  s.time = num(x.time, 0, 24, s.time); s.bot = Math.round(num(x.bot, 0, 3, s.bot)) as Settings['bot'];
  if (['clear', 'scattered', 'overcast', 'storm'].includes(x.weather)) s.weather = x.weather;
  if (x.start === 'air' || x.start === 'runway' || x.start === 'stand') s.start = x.start;
  if (typeof x.regen === 'boolean') s.regen = x.regen;
  if (isMap(x.map)) s.map = x.map; s.foe = Math.round(num(x.foe, -1, JETS.length - 1, s.foe));
  s.size = Math.round(num(x.size, 2, 5, s.size)); if (typeof x.fill === 'boolean') s.fill = x.fill; if (typeof x.equal === 'boolean') s.equal = x.equal; if (x.vc === 'team' || x.vc === 'all') s.vc = x.vc; s.traffic = Math.round(num(x.traffic, 0, 6, s.traffic)); if (s.start === 'stand' && s.mode !== 'free') s.start = 'runway'; if (s.mode === 'team') s.start = 'air';
  return s;
}
/** what pilots fly when the game brings them together. Everybody gets the jet as it left the factory, so new pilots have a fair chance. */
export type PubMode = 'team' | 'zones' | 'last' | 'duel';
export const isPub = (x: unknown): x is PubMode => x === 'team' || x === 'zones' || x === 'last' || x === 'duel';
export const pubOf = (s: Settings): PubMode => (s.mode !== 'team' ? 'duel' : s.rule === 'kills' ? 'team' : s.rule);
export function pubSettings(mode: PubMode, map: unknown): Settings { const one = <T>(l: T[]) => l[Math.floor(Math.random() * l.length)]; return cleanSettings({ ...(mode === 'duel' ? { mode, score: 5, minutes: 8 } : { mode: 'team', rule: mode === 'team' ? 'kills' : mode }), map: isMap(map) ? map : 'valley', size: 5, time: one([6.6, 11, 16.6, 17.75]), weather: one(['clear', 'scattered', 'scattered']), start: 'air', bot: 1, fill: true, equal: true, regen: true, vc: 'team' }); }
/** an open match as the server lists it: code, mode, pilots in it, free seats, when it opened */
export interface OpenRoom { c: string; m: PubMode; h: number; f: number; t: number }
export const cleanName = (x: any): string => {
  const s = typeof x === 'string' ? x.replace(/[^\p{L}\p{N} _.\-]/gu, '').trim().slice(0, 16) : '';
  return s || 'Pilot-' + Math.floor(100 + Math.random() * 900);
};

export interface PlayerInfo { id: number; name: string; ready: boolean; host: boolean; bot: boolean; on: boolean; skin: number; jet: number; k: number; d: number; dmg: number; as: number /* assists */; /** zones taken */ cap?: number; team: number; ping: number }
export type Phase = 'lobby' | 'count' | 'live' | 'end';
export interface RoomInfo { code: string; phase: Phase; settings: Settings; players: PlayerInfo[]; max: number; scores: [number, number] /* team 1, team 2 */; /** a match with pilots who found each other through the game: no owner, nothing to set */ pub?: boolean; /** the computer-flown jets of the air base */ traffic?: { id: number; name: string; jet: number; skin: number }[] }

/** plane slot in a snapshot: [playerId, ackSeq, ammo, missiles, flares, lockTarget, lock 0..1, threat bits, respawn s, oob s, next missile 0..1, next flare 0..1, full reload 0..1 (0 = not reloading), seconds without control, ...packPlane] */
export const HEAD = 14;
export interface Snap {
  t: 's'; k: number /* tick */; l: number /* seconds left */; p: number[][];
  m: number[][]; // missiles: id, owner, target, x y z, vx vy vz
  f: number[][]; // flares: id, x y z, owner
  z?: number[]; // air superiority: who holds A, B and C, then the points of both sides
  b?: number[][]; // air base traffic, see unpackRow in traffic.ts
}
export type GameEvent =
  | { e: 'fire'; id: number; p: number[]; d: number[]; n: number }
  | { e: 'hit'; by: number; id: number; hp: number; p: number[] }
  | { e: 'launch'; by: number; to: number; m: number }
  | { e: 'boom'; m: number; p: number[]; hit: number }
  | { e: 'flare'; id: number }
  | { e: 'decoy'; id: number; by: number }
  | { e: 'down'; id: number; by: number; how: 'gun' | 'missile' | 'crash' | 'eject' | 'zone' | 'ram'; p: number[] }
  | { e: 'bump'; a: number; b: number; p: number[]; v: number }
  | { e: 'spawn'; id: number }
  | { e: 'power'; id: number }
  | { e: 'zone'; z: number; team: number; id: number }
  | { e: 'round'; win: number /* 0 = nobody */; n: number }
  | { e: 'touch'; id: number; vs: number }
  | { e: 'phase'; phase: Phase; win?: number }
  | { e: 'tower'; say: 'line' | 'go' | 'land' | 'around' | 'taxi'; id: number }
  | { e: 'chat'; id: number; msg: string; /** only the sender's side got it */ tm?: 1 };
