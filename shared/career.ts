// Pilot level, missions and the season pass. All of it is earned by flying; nothing here is sold.
import { FLAMES, Garage, PAINTS } from './garage.js';

export interface Career { xp: number; /** season, its tokens, pass levels already collected */ s: number; t: number; p: number; /** day and week of the missions below; -1 = collected */ d: number; dm: number[]; w: number; wm: number[] }
/** what one finished match brought */
export interface Flown { win: boolean; kills: number; assists: number; zones: number; damage: number; kind: 'zones' | 'kills' | 'last' | 'duel' }
type Stat = 'match' | 'win' | 'kills' | 'assists' | 'zones' | 'damage' | 'help' /* kills and assists */ | 'zwin' | 'lwin';
export interface Mission { text: string; stat: Stat; goal: number }
const DAILY: Mission[] = [
  { text: 'Finish 3 matches', stat: 'match', goal: 3 }, { text: 'Win a match', stat: 'win', goal: 1 }, { text: 'Shoot down 5 jets', stat: 'kills', goal: 5 }, { text: 'Take 4 zones', stat: 'zones', goal: 4 },
  { text: 'Deal 600 damage', stat: 'damage', goal: 600 }, { text: 'Get 6 kills or assists', stat: 'help', goal: 6 }, { text: 'Shoot down 8 jets', stat: 'kills', goal: 8 }, { text: 'Win 2 matches', stat: 'win', goal: 2 },
];
const WEEKLY: Mission[] = [
  { text: 'Finish 15 matches', stat: 'match', goal: 15 }, { text: 'Win 8 matches', stat: 'win', goal: 8 }, { text: 'Shoot down 40 jets', stat: 'kills', goal: 40 }, { text: 'Take 25 zones', stat: 'zones', goal: 25 },
  { text: 'Win 3 battles of Air superiority', stat: 'zwin', goal: 3 }, { text: 'Win 3 battles of Elimination', stat: 'lwin', goal: 3 }, { text: 'Deal 5000 damage', stat: 'damage', goal: 5000 },
];
export const REWARD = { day: { tokens: 40, credits: 100 }, week: { tokens: 120, credits: 300 } }, MATCH = { tokens: 10, win: 15 };
/** three out of a list, the same for everybody on that day or in that week, never two of one kind */
const three = (l: Mission[], seed: number) => { const o: Mission[] = []; let x = (seed * 2654435761) >>> 0; for (let n = 0; o.length < 3 && n < 60; n++) { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; const m = l[(x >>> 8) % l.length]; if (!o.some((q) => q.stat === m.stat)) o.push(m); } return o; };
export const dayOf = (ms: number) => Math.floor(ms / 864e5), weekOf = (ms: number) => Math.floor((dayOf(ms) + 3) / 7); // weeks begin on Monday, days at midnight UTC
export const daily = (day: number) => three(DAILY, day + 11), weekly = (week: number) => three(WEEKLY, week + 503);

// ---- the season: four weeks, thirty levels
export const SEASON = { days: 28, levels: 30, per: 100, first: dayOf(Date.UTC(2026, 11, 28)), names: ['First Light', 'High Ground', 'Night Watch', 'Thunder Line', 'Long Horizon', 'Silver Wake'] };
export const seasonOf = (ms: number) => Math.max(0, Math.floor((dayOf(ms) - SEASON.first) / SEASON.days));
export const seasonName = (s: number) => SEASON.names[s % SEASON.names.length];
export const seasonLeft = (ms: number) => SEASON.days - ((((dayOf(ms) - SEASON.first) % SEASON.days) + SEASON.days) % SEASON.days);
export type Prize = { credits: number } | { paint: number } | { flame: number };
const place = (l: { name: string }[], n: string) => l.findIndex((x) => x.name === n);
/** what level n (1..30) of the pass gives */
export const prize = (n: number): Prize => (n === 10 ? { paint: place(PAINTS, 'Aurora') } : n === 20 ? { flame: place(FLAMES, 'Gold') } : n === 30 ? { paint: place(PAINTS, 'Black Gold') } : { credits: n % 5 === 0 ? 500 : 100 + 50 * (n % 5) });
export const passLevel = (c: Career) => Math.min(SEASON.levels, Math.floor(c.t / SEASON.per));

// ---- pilot level
export const xpFor = (f: Flown) => 100 + (f.win ? 200 : 0) + f.kills * 100 + f.assists * 50 + f.zones * 60;
/** experience needed to get from level n to the next one */
export const step = (n: number) => Math.min(4000, 400 + 200 * (n - 1));
export function level(xp: number): { n: number; into: number; need: number } { let n = 1; while (xp >= step(n) && n < 999) { xp -= step(n); n++; } return { n, into: xp, need: step(n) }; }
export const LEVEL_PAY = 200;

export const newCareer = (ms: number): Career => ({ xp: 0, s: seasonOf(ms), t: 0, p: 0, d: dayOf(ms), dm: [0, 0, 0], w: weekOf(ms), wm: [0, 0, 0] });
const int = (x: any, hi: number) => (Number.isFinite(+x) ? Math.max(0, Math.min(hi, Math.round(+x))) : 0);
export function cleanCareer(x: any, ms: number): Career {
  const c = newCareer(ms); if (!x || typeof x !== 'object') return c; const row = (l: any, m: Mission[]) => m.map((q, i) => (Array.isArray(l) && l[i] === -1 ? -1 : int(Array.isArray(l) ? l[i] : 0, q.goal)));
  c.xp = int(x.xp, 1e8); if (x.s === c.s) { c.t = int(x.t, 1e6); c.p = int(x.p, passLevel(c)); } if (x.d === c.d) c.dm = row(x.dm, daily(c.d)); if (x.w === c.w) c.wm = row(x.wm, weekly(c.w)); return c;
}
/** two devices of the same pilot; both must be of today, see cleanCareer */
export const mergeCareer = (a: Career, b: Career): Career => { const row = (x: number[], y: number[]) => x.map((v, i) => (v === -1 || y[i] === -1 ? -1 : Math.max(v, y[i]))); return { ...a, xp: Math.max(a.xp, b.xp), t: Math.max(a.t, b.t), p: Math.max(a.p, b.p), dm: row(a.dm, b.dm), wm: row(a.wm, b.wm) }; };

const count = (f: Flown, s: Stat) => ({ match: 1, win: +f.win, kills: f.kills, assists: f.assists, zones: f.zones, damage: f.damage, help: f.kills + f.assists, zwin: +(f.win && f.kind === 'zones'), lwin: +(f.win && f.kind === 'last') })[s];
/** books one match. Level-ups are paid at once, missions and pass levels wait to be collected. */
export function fly(g: Garage, f: Flown, ms: number): { xp: number; up: number; tokens: number; done: string[] } {
  const c = (g.career = cleanCareer(g.career, ms)), was = level(c.xp).n, xp = xpFor(f), done: string[] = []; c.xp += xp; const up = level(c.xp).n - was; g.earned += up * LEVEL_PAY; const tokens = MATCH.tokens + (f.win ? MATCH.win : 0); c.t += tokens;
  for (const [m, n] of [[daily(c.d), c.dm], [weekly(c.w), c.wm]] as const) m.forEach((q, i) => { if (n[i] < 0 || n[i] >= q.goal) return; n[i] = Math.min(q.goal, n[i] + Math.round(count(f, q.stat))); if (n[i] >= q.goal) done.push(q.text); }); return { xp, up, tokens, done };
}
/** missions finished and pass levels reached that nobody has collected yet */
export const waiting = (c: Career) => daily(c.d).filter((m, i) => c.dm[i] >= m.goal).length + weekly(c.w).filter((m, i) => c.wm[i] >= m.goal).length + (passLevel(c) - c.p);
export function collectMission(g: Garage, week: boolean, i: number): boolean { const c = g.career!, l = week ? c.wm : c.dm, m = (week ? weekly(c.w) : daily(c.d))[i], r = week ? REWARD.week : REWARD.day; if (!m || l[i] < m.goal) return false; l[i] = -1; c.t += r.tokens; g.earned += r.credits; return true; }
/** hands out the next level of the pass; a prize that is owned already turns into credits */
export function collectPass(g: Garage): Prize | null {
  const c = g.career!; if (c.p >= passLevel(c)) return null; const q = prize(++c.p); const own = (l: number[], i: number) => { if (l.includes(i)) return false; l.push(i); l.sort((a, b) => a - b); return true; };
  if ('credits' in q) g.earned += q.credits; else if ('paint' in q ? !own(g.paints, q.paint) : !own(g.flames, q.flame)) { g.earned += 1500; return { credits: 1500 }; } return q;
}
