// Everything a pilot can change on a jet: what it costs, and how it travels between players as two small numbers.
import { JETS, PARTS, LEVELS, jetCode, kindOf, partsOf } from './jets.js';
import { FLAGS } from './flags.js';
import { Career, cleanCareer, mergeCareer } from './career.js';

export interface Paint { name: string; a: number; b: number; c: number; /** 0 soft patches, 1 digital, 2 sharp splinters, 3 plain, 4 fades to the tail */ pat: number; /** how metallic, how rough */ m: number; r: number; serial: string; cost: number; /** comes with one jet, and only fits that one */ jet?: number; /** a prize of the season pass, not for sale */ pass?: true }
export const PAINTS: Paint[] = [
  { name: 'Thunder Grey', a: 0x8f989e, b: 0x5f6b74, c: 0xa7afb3, pat: 0, m: 0.18, r: 0.74, serial: '25-301', cost: 0 },
  { name: 'Desert Falcon', a: 0xa58d68, b: 0x6f5b40, c: 0xa9b4bb, pat: 0, m: 0.18, r: 0.74, serial: '25-114', cost: 0 },
  { name: 'Night Guardian', a: 0x3c434a, b: 0x272d33, c: 0x4b545c, pat: 0, m: 0.18, r: 0.74, serial: '25-707', cost: 0 },
  { name: 'Green Crescent', a: 0x8f989e, b: 0x1c4a33, c: 0xa7afb3, pat: 0, m: 0.18, r: 0.74, serial: '25-014', cost: 0 },
  { name: 'Arctic Ghost', a: 0xdfe6ea, b: 0x9fb0bc, c: 0xcfd8dd, pat: 2, m: 0.12, r: 0.6, serial: '25-040', cost: 250 },
  { name: 'Red Fury', a: 0xb01218, b: 0x3a0a0c, c: 0x23262a, pat: 2, m: 0.2, r: 0.42, serial: '25-911', cost: 300 },
  { name: 'Royal Blue', a: 0x0f3fa6, b: 0x0f3fa6, c: 0xd6dde4, pat: 3, m: 0.2, r: 0.34, serial: '25-160', cost: 300 },
  { name: 'Digital Forest', a: 0x5d6b3f, b: 0x263420, c: 0x7f877e, pat: 1, m: 0.12, r: 0.76, serial: '25-220', cost: 350 },
  { name: 'Digital Dune', a: 0xc7ab7a, b: 0x80603c, c: 0xb9b6aa, pat: 1, m: 0.12, r: 0.76, serial: '25-118', cost: 350 },
  { name: 'Ocean Splinter', a: 0x4f86a8, b: 0x14344f, c: 0x9fb6c4, pat: 2, m: 0.16, r: 0.55, serial: '25-808', cost: 350 },
  { name: 'Sunset', a: 0xffa227, b: 0xa3123a, c: 0x3a1030, pat: 4, m: 0.25, r: 0.36, serial: '25-630', cost: 500 },
  { name: 'Stealth Black', a: 0x15171a, b: 0x0b0c0e, c: 0x1b1e22, pat: 2, m: 0.35, r: 0.36, serial: '25-000', cost: 500 },
  { name: 'Violet Storm', a: 0x6a35d6, b: 0x140a38, c: 0x241452, pat: 4, m: 0.45, r: 0.3, serial: '25-777', cost: 700 },
  { name: 'Emerald', a: 0x0c8a56, b: 0x04301f, c: 0x0b4a30, pat: 4, m: 0.6, r: 0.27, serial: '25-786', cost: 700 },
  { name: 'Chrome', a: 0xe6ebef, b: 0xcfd6dc, c: 0xdfe5ea, pat: 3, m: 0.97, r: 0.13, serial: '25-100', cost: 1200 },
  { name: 'Royal Gold', a: 0xffc247, b: 0xe39a1c, c: 0xf2ad33, pat: 3, m: 0.95, r: 0.2, serial: '25-001', cost: 2000 },
  { name: 'Night Venom', a: 0x0d0f13, b: 0x3b1690, c: 0x17131f, pat: 2, m: 0.5, r: 0.3, serial: '25-013', cost: 0, jet: 8 },
  { name: 'Solar Flare', a: 0xf4f1e8, b: 0xff8a00, c: 0xd9a441, pat: 4, m: 0.45, r: 0.26, serial: '25-365', cost: 0, jet: 9 },
  { name: 'Blood Iron', a: 0x74141c, b: 0x15161a, c: 0x2c2f33, pat: 2, m: 0.55, r: 0.34, serial: '25-099', cost: 0, jet: 10 },
  { name: 'Aurora', a: 0x19c8b0, b: 0x5b2bd6, c: 0x0c2b45, pat: 4, m: 0.6, r: 0.24, serial: '25-128', cost: 0, pass: true },
  { name: 'Black Gold', a: 0x111214, b: 0xd9a02b, c: 0x1a1a1d, pat: 2, m: 0.8, r: 0.22, serial: '25-030', cost: 0, pass: true },
];
export const VINYLS: { name: string; cost: number; /** the colour it is shown in first */ tint: number }[] = [
  { name: 'None', cost: 0, tint: 2 }, { name: 'Racing Stripes', cost: 200, tint: 2 }, { name: 'Speed Lines', cost: 200, tint: 3 }, { name: 'Chevrons', cost: 250, tint: 4 }, { name: 'Checkers', cost: 250, tint: 1 }, { name: 'Big Stars', cost: 300, tint: 4 }, { name: 'Crescent', cost: 300, tint: 6 },
  { name: 'Tiger', cost: 400, tint: 1 }, { name: 'Lightning', cost: 400, tint: 7 }, { name: 'Shark Mouth', cost: 500, tint: 2 }, { name: 'Flames', cost: 600, tint: 3 }, { name: 'Falcon', cost: 700, tint: 2 },
];
/** colours for a vinyl; every one is free once you own the vinyl */
export const TINTS: [string, number][] = [['White', 0xf2f4f5], ['Black', 0x0c0d0f], ['Red', 0xd3121d], ['Orange', 0xff6a00], ['Yellow', 0xffc914], ['Lime', 0x7ed321], ['Green', 0x04723c], ['Cyan', 0x14c6e8], ['Blue', 0x1250d8], ['Purple', 0x7a2be0], ['Pink', 0xff3d9a], ['Silver', 0xaab3ba]];
export const FLAMES: { name: string; cost: number; pass?: true; /** outer, tail and core light */ c: [number[], number[], number[]] }[] = [
  { name: 'Standard', cost: 0, c: [[11, 4, 3], [3.4, 2.3, 7], [30, 15, 6]] }, { name: 'Blue', cost: 250, c: [[1.5, 5, 14], [1, 2, 11], [8, 18, 34]] }, { name: 'Green', cost: 250, c: [[1.5, 11, 3], [0.6, 6, 4], [10, 32, 11]] },
  { name: 'Purple', cost: 250, c: [[8, 1.8, 13], [4, 1, 11], [24, 9, 34]] }, { name: 'Red', cost: 250, c: [[14, 1.2, 0.8], [9, 0.6, 1.4], [36, 7, 4]] }, { name: 'White', cost: 400, c: [[8, 8, 9], [4, 5, 8], [30, 30, 32]] },
  { name: 'Gold', cost: 0, pass: true, c: [[15, 9, 1.2], [10, 4.5, 0.6], [38, 26, 7]] },
];

// ---- the look of a jet as one number: paint, vinyl, vinyl colour, flame, country flag
export interface Look { paint: number; vinyl: number; tint: number; flame: number; /** 0 = the marking of the game */ flag?: number }
export const lookCode = (l: Look) => l.paint | (l.vinyl << 6) | (l.tint << 11) | (l.flame << 15) | ((l.flag ?? 0) << 18);
const pick = (x: number, n: number) => (x < n ? x : 0);
export const lookOf = (c: number): Required<Look> => ({ paint: pick(c & 63, PAINTS.length), vinyl: pick((c >> 6) & 31, VINYLS.length), tint: pick((c >> 11) & 15, TINTS.length), flame: pick((c >> 15) & 7, FLAMES.length), flag: pick((c >> 18) & 511, FLAGS.length + 1) });
/** a number from another player, made safe; undefined if it is not one */
export const cleanLook = (x: unknown): number | undefined => { const n = Math.round(Number(x)); return x !== null && x !== undefined && n >= 0 && n < 2 ** 27 ? lookCode(lookOf(n)) : undefined; };
export const cleanJet = (x: unknown): number | undefined => { const n = Math.round(Number(x)); return x !== null && x !== undefined && n >= 0 && jetCode(kindOf(n), partsOf(n)) === n ? n : undefined; };

// ---- credits and what has been bought
export const COST = [150, 300, 500, 800, 1200]; // to reach level 1..5 of a part
export const START = 1500, PAY = { match: 100, win: 150, kill: 40 };
export const pay = (win: boolean, kills: number) => PAY.match + (win ? PAY.win : 0) + PAY.kill * Math.max(0, Math.min(60, kills));
export interface Fit extends Look { lv: number[] }
/** `earned` only grows; what is left to spend follows from what is owned */
export interface Garage { v: 1; earned: number; paints: number[]; vinyls: number[]; flames: number[]; /** jets that were bought for credits, and the free ones */ owned: number[]; /** jets bought for real money, as the account said last. Only shown from here: the game server asks the account service itself. */ paid: number[]; jets: Fit[]; /** the pilot's country, on all jets */ flag: number; /** level, missions and season pass, see career.ts */ career?: Career }
type Ware = { cost: number; pay?: unknown; jet?: number; pass?: true };
const sold = (x: Ware) => !x.pay && x.jet === undefined, free = (l: Ware[]) => l.flatMap((x, i) => (x.cost || x.pass || !sold(x) ? [] : [i]));
/** what this pilot can fly, and which paints and flames fit on jet `kind` */
export const owns = (g: Garage, kind: number) => g.owned.includes(kind) || g.paid.includes(kind);
export const paintFits = (g: Garage, kind: number, i: number) => g.paints.includes(i) || PAINTS[i]?.jet === kind;
export const flameFits = (g: Garage, kind: number, i: number) => g.flames.includes(i) || JETS[kind].pay?.flame === i;
export const newGarage = (paint = 0): Garage => ({ v: 1, earned: START, paints: free(PAINTS), vinyls: free(VINYLS), flames: free(FLAMES), owned: free(JETS), paid: [], jets: JETS.map((j) => ({ paint: j.pay ? j.pay.paint : j.id === 'j20' ? 2 : pick(paint, 4), vinyl: 0, tint: 2, flame: j.pay?.flame ?? 0, lv: PARTS.map(() => 0) })), flag: 0 });
export const spent = (g: Garage) => { const sum = (own: number[], l: { cost: number }[]) => own.reduce((a, i) => a + l[i].cost, 0); return sum(g.paints, PAINTS) + sum(g.vinyls, VINYLS) + sum(g.flames, FLAMES) + sum(g.owned, JETS) + g.jets.reduce((a, j) => a + j.lv.reduce((b, n) => b + COST.slice(0, n).reduce((x, y) => x + y, 0), 0), 0); };
export const balance = (g: Garage) => Math.max(0, g.earned - spent(g));
/** saved data can be old, half written or edited by hand: keep what makes sense */
export function cleanGarage(x: any, paint = 0): Garage {
  const g = newGarage(paint); if (!x || typeof x !== 'object') return g; const own = (l: any, all: Ware[]) => [...new Set([...free(all), ...(Array.isArray(l) ? l.filter((i: any) => Number.isInteger(i) && i >= 0 && i < all.length && sold(all[i])) : [])])].sort((a, b) => a - b) as number[];
  g.earned = Math.max(START, Math.min(1e7, Math.round(Number(x.earned)) || START)); g.paints = own(x.paints, PAINTS); g.vinyls = own(x.vinyls, VINYLS); g.flames = own(x.flames, FLAMES); g.owned = own(x.owned, JETS); g.paid = JETS.flatMap((j, i) => (j.pay && Array.isArray(x.paid) && x.paid.includes(i) ? [i] : [])); g.flag = Number.isInteger(x.flag) && x.flag > 0 && x.flag <= FLAGS.length ? x.flag : 0; if (x.career) g.career = cleanCareer(x.career, Date.now());
  g.jets = JETS.map((_, i) => { const q = Array.isArray(x.jets) ? x.jets[i] : null, d = g.jets[i]; if (!q || typeof q !== 'object') return d; const has = (v: any, l: number[], z: number) => (l.includes(v) ? v : z); return { paint: Number.isInteger(q.paint) && paintFits(g, i, q.paint) ? q.paint : 0, vinyl: has(q.vinyl, g.vinyls, 0), tint: Number.isInteger(q.tint) && q.tint >= 0 && q.tint < TINTS.length ? q.tint : 2, flame: Number.isInteger(q.flame) && flameFits(g, i, q.flame) ? q.flame : 0, lv: PARTS.map((_p, k) => Math.max(0, Math.min(LEVELS, Math.round(Number(q.lv?.[k])) || 0))) }; });
  return g;
}
/** the same pilot on two devices: nothing bought or earned on either one is lost. How the jets look follows `a`. */
export function mergeGarage(a: Garage, b: Garage): Garage {
  const u = (x: number[], y: number[]) => [...new Set([...x, ...y])].sort((p, q) => p - q), g: Garage = { v: 1, earned: Math.max(a.earned, b.earned), paints: u(a.paints, b.paints), vinyls: u(a.vinyls, b.vinyls), flames: u(a.flames, b.flames), owned: u(a.owned, b.owned), paid: a.paid, jets: a.jets.map((j, i) => ({ ...j, lv: j.lv.map((n, k) => Math.max(n, b.jets[i].lv[k])) })), flag: a.flag || b.flag }; if (a.career || b.career) { const t = Date.now(); g.career = mergeCareer(cleanCareer(a.career, t), cleanCareer(b.career, t)); }
  g.earned = Math.max(g.earned, spent(g)); return g;
}
/** what the room hears about jet `kind` of this garage */
export const fitted = (g: Garage, kind: number) => ({ jet: jetCode(kind, g.jets[kind].lv), skin: lookCode({ ...g.jets[kind], flag: g.flag }) });
export { partsOf };
