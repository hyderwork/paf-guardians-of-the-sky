// The aircraft. The first eight are modelled on real types, the premium ones are our own designs. Every number below is invented for play.
// New jets go to the end of the list: their place is what is saved and sent.
export interface JetSpec {
  id: string; name: string; short: string; blurb: string;
  turn: number; climb: number; speed: number; accel: number; best: number; // multipliers on the shared flight model; best = tightest-turn speed, m/s
  armor: number; gun: number; missiles: number; lock: number; reload: number; flares: number; /** the special ability */ power: PowerId; /** credits; 0 = everybody has it */ cost: number;
  /** sold for real money: the paint and the flame that come with it. Never stronger than the best jet for credits, see the tests. */ pay?: { paint: number; flame: number };
}
/** One special ability for each jet. `dur` seconds of effect, then `cd` seconds until it is ready again. */
export type PowerId = 'surge' | 'carve' | 'volley' | 'focus' | 'storm' | 'repair' | 'ghost';
export const POWERS: Record<PowerId, { name: string; does: string; icon: string; dur: number; cd: number }> = {
  surge: { name: 'Overboost', does: 'Four seconds of wild speed, to catch somebody or to get away.', icon: 'up', dur: 4, cd: 24 },
  carve: { name: 'Hard Turn', does: 'Four seconds of turns no other jet can follow.', icon: 'flip', dur: 4, cd: 24 },
  volley: { name: 'Volley', does: 'All missiles back at once, and five seconds of very fast locks.', icon: 'missile', dur: 5, cd: 38 },
  focus: { name: 'Hot Barrels', does: 'Five seconds in which the cannon hits much harder and never overheats.', icon: 'gun', dur: 5, cd: 28 },
  storm: { name: 'Flare Storm', does: 'Shakes off every missile behind you, and brings all flares back.', icon: 'flare', dur: 2.5, cd: 32 },
  repair: { name: 'Field Repair', does: 'Repairs a good part of the hull in four seconds.', icon: 'shield', dur: 4, cd: 40 },
  ghost: { name: 'Ghost', does: 'Five seconds in which no radar can lock you.', icon: 'night', dur: 5, cd: 34 },
};
export const powerOf = (jet: number) => POWERS[jetOf(jet).power];
export const JETS: JetSpec[] = [
  { id: 'jf17', name: 'JF-17 Block III', short: 'JF-17', blurb: 'Good at everything. The one to learn on.', turn: 1, climb: 1, speed: 1, accel: 1, best: 165, armor: 1, gun: 1, missiles: 4, lock: 1, reload: 1, flares: 6, power: 'surge', cost: 0 },
  { id: 'f16', name: 'F-16', short: 'F-16', blurb: 'Turns tightest and picks up speed fast, but its skin is thin.', turn: 1.1, climb: 1.06, speed: 1.02, accel: 1.25, best: 172, armor: 0.86, gun: 1.05, missiles: 4, lock: 1, reload: 1, flares: 6, power: 'carve', cost: 0 },
  { id: 'j10', name: 'J-10C', short: 'J-10C', blurb: 'Six missiles and a quick lock. Heavier in a long turn.', turn: 0.97, climb: 1.12, speed: 1.05, accel: 1.08, best: 160, armor: 0.95, gun: 0.9, missiles: 6, lock: 1.3, reload: 0.9, flares: 6, power: 'volley', cost: 0 },
  { id: 'mirage5', name: 'Mirage 5', short: 'Mirage 5', blurb: 'Fastest and toughest, with big twin cannons. Two missiles, wide turns.', turn: 0.88, climb: 0.95, speed: 1.14, accel: 1.1, best: 185, armor: 1.25, gun: 1.55, missiles: 2, lock: 0.85, reload: 1.2, flares: 5, power: 'focus', cost: 0 },
  { id: 'typhoon', name: 'Typhoon', short: 'Typhoon', blurb: 'Climbs like a rocket and turns with the best. Its armour is light.', turn: 1.12, climb: 1.22, speed: 1.08, accel: 1.22, best: 168, armor: 0.88, gun: 1.1, missiles: 6, lock: 1.05, reload: 0.95, flares: 6, power: 'storm', cost: 2500 },
  { id: 'su35', name: 'Su-35', short: 'Su-35', blurb: 'Eight missiles, tough, and it can point its nose anywhere. Slow to lock.', turn: 1.14, climb: 1.05, speed: 1.06, accel: 1.1, best: 155, armor: 1.18, gun: 1.25, missiles: 8, lock: 0.9, reload: 1.15, flares: 7, power: 'repair', cost: 4000 },
  { id: 'j20', name: 'J-20', short: 'J-20', blurb: 'Hunts from far away: very fast, with the quickest lock. Stay out of a turning fight.', turn: 0.95, climb: 1.12, speed: 1.17, accel: 1.2, best: 178, armor: 1.05, gun: 1, missiles: 6, lock: 1.6, reload: 0.8, flares: 6, power: 'surge', cost: 6000 },
  { id: 'f22', name: 'F-22', short: 'F-22', blurb: 'The king of the sky. Great at everything, and it costs like it.', turn: 1.13, climb: 1.2, speed: 1.15, accel: 1.28, best: 165, armor: 1.08, gun: 1.1, missiles: 6, lock: 1.4, reload: 0.85, flares: 7, power: 'ghost', cost: 9000 },
  { id: 'nightfang', name: 'Nightfang', short: 'Nightfang', blurb: 'A silent dark arrowhead without a tail. Quick lock and eight flares, but it cannot take many hits.', turn: 1.06, climb: 1.14, speed: 1.16, accel: 1.24, best: 170, armor: 0.92, gun: 1, missiles: 6, lock: 1.45, reload: 0.88, flares: 8, power: 'ghost', cost: 0, pay: { paint: 16, flame: 3 } },
  { id: 'sunblade', name: 'Sunblade', short: 'Sunblade', blurb: 'Wings swept forward for the closest dogfights. Only four missiles and a light skin.', turn: 1.15, climb: 1.16, speed: 1.04, accel: 1.26, best: 158, armor: 0.9, gun: 1.25, missiles: 4, lock: 1.1, reload: 0.9, flares: 6, power: 'carve', cost: 0, pay: { paint: 17, flame: 0 } },
  { id: 'thunderclaw', name: 'Thunderclaw', short: 'Thunderclaw', blurb: 'A flying fortress with eight missiles and heavy cannons. Big, tough and slow to turn.', turn: 0.96, climb: 1.02, speed: 1.1, accel: 1.12, best: 176, armor: 1.28, gun: 1.45, missiles: 8, lock: 0.95, reload: 1.05, flares: 7, power: 'volley', cost: 0, pay: { paint: 18, flame: 4 } },
];
/** Parts a pilot can improve, five levels each. `up` is what one level multiplies. */
export const LEVELS = 5;
export const PARTS: { id: string; name: string; does: string; up: Partial<Record<'turn' | 'climb' | 'speed' | 'accel' | 'armor' | 'gun' | 'lock' | 'reload', number>> }[] = [
  { id: 'engine', name: 'Engine', does: 'Top speed and pick-up', up: { speed: 0.018, accel: 0.06 } },
  { id: 'wings', name: 'Wings', does: 'Tighter turns and climbs', up: { turn: 0.022, climb: 0.022 } },
  { id: 'armour', name: 'Armour', does: 'Takes more hits', up: { armor: 0.05 } },
  { id: 'cannon', name: 'Cannon', does: 'Every round hits harder', up: { gun: 0.05 } },
  { id: 'radar', name: 'Radar', does: 'Faster lock and reload', up: { lock: 0.08, reload: -0.05 } },
];
/**
 * The type of a jet and the levels of its parts travel as one number: type + 8 * (levels in base 6). A plain type is a jet as it left the factory.
 * Types from the ninth on count above that: every STEP is eight more types, so older versions still read the levels and show one of the first eight.
 * The flight model, the server and the browser all ask jetOf(), so they always fly the same aircraft.
 */
const STEP = 8 * (LEVELS + 1) ** PARTS.length;
export const jetCode = (kind: number, lv: number[] = []) => (kind & 7) + STEP * (kind >> 3) + 8 * PARTS.reduce((a, _, i) => a + Math.max(0, Math.min(LEVELS, lv[i] | 0)) * (LEVELS + 1) ** i, 0);
export const kindOf = (code: number | undefined) => { const c = code ?? 0, k = (c & 7) + 8 * Math.floor(c / STEP); return k < JETS.length ? k : 0; };
export const partsOf = (code: number) => PARTS.map((_, i) => Math.floor(((code % STEP) >> 3) / (LEVELS + 1) ** i) % (LEVELS + 1));
const made = new Map<number, JetSpec>();
export function jetOf(code: number | undefined): JetSpec {
  const c = code ?? 0, k = JETS[kindOf(c)]; if (c % STEP < 8) return k; let j = made.get(c); if (j) return j;
  j = { ...k }; partsOf(c).forEach((n, i) => { for (const [f, u] of Object.entries(PARTS[i].up) as [keyof typeof PARTS[0]['up'], number][]) j![f] *= 1 + u * n; }); if (made.size > 500) made.clear(); made.set(c, j); return j;
}
