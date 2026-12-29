// The aircraft. Their place travels in three bits, so there is room for eight. Shapes are modelled on the real types; every number below is invented for play.
export interface JetSpec {
  id: string; name: string; short: string; blurb: string;
  turn: number; climb: number; speed: number; accel: number; best: number; // multipliers on the shared flight model; best = tightest-turn speed, m/s
  armor: number; gun: number; missiles: number; lock: number; reload: number; flares: number; /** credits; 0 = everybody has it */ cost: number;
}
export const JETS: JetSpec[] = [
  { id: 'jf17', name: 'JF-17 Block III', short: 'JF-17', blurb: 'Good at everything. The one to learn on.', turn: 1, climb: 1, speed: 1, accel: 1, best: 165, armor: 1, gun: 1, missiles: 4, lock: 1, reload: 1, flares: 6, cost: 0 },
  { id: 'f16', name: 'F-16', short: 'F-16', blurb: 'Turns tightest and picks up speed fast, but its skin is thin.', turn: 1.1, climb: 1.06, speed: 1.02, accel: 1.25, best: 172, armor: 0.86, gun: 1.05, missiles: 4, lock: 1, reload: 1, flares: 6, cost: 0 },
  { id: 'j10', name: 'J-10C', short: 'J-10C', blurb: 'Six missiles and a quick lock. Heavier in a long turn.', turn: 0.97, climb: 1.12, speed: 1.05, accel: 1.08, best: 160, armor: 0.95, gun: 0.9, missiles: 6, lock: 1.3, reload: 0.9, flares: 6, cost: 0 },
  { id: 'mirage5', name: 'Mirage 5', short: 'Mirage 5', blurb: 'Fastest and toughest, with big twin cannons. Two missiles, wide turns.', turn: 0.88, climb: 0.95, speed: 1.14, accel: 1.1, best: 185, armor: 1.25, gun: 1.55, missiles: 2, lock: 0.85, reload: 1.2, flares: 5, cost: 0 },
  { id: 'typhoon', name: 'Typhoon', short: 'Typhoon', blurb: 'Climbs like a rocket and turns with the best. Its armour is light.', turn: 1.12, climb: 1.22, speed: 1.08, accel: 1.22, best: 168, armor: 0.88, gun: 1.1, missiles: 6, lock: 1.05, reload: 0.95, flares: 6, cost: 2500 },
  { id: 'su35', name: 'Su-35', short: 'Su-35', blurb: 'Eight missiles, tough, and it can point its nose anywhere. Slow to lock.', turn: 1.14, climb: 1.05, speed: 1.06, accel: 1.1, best: 155, armor: 1.18, gun: 1.25, missiles: 8, lock: 0.9, reload: 1.15, flares: 7, cost: 4000 },
  { id: 'j20', name: 'J-20', short: 'J-20', blurb: 'Hunts from far away: very fast, with the quickest lock. Stay out of a turning fight.', turn: 0.95, climb: 1.12, speed: 1.17, accel: 1.2, best: 178, armor: 1.05, gun: 1, missiles: 6, lock: 1.6, reload: 0.8, flares: 6, cost: 6000 },
  { id: 'f22', name: 'F-22', short: 'F-22', blurb: 'The king of the sky. Great at everything, and it costs like it.', turn: 1.13, climb: 1.2, speed: 1.15, accel: 1.28, best: 165, armor: 1.08, gun: 1.1, missiles: 6, lock: 1.4, reload: 0.85, flares: 7, cost: 9000 },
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
 * The flight model, the server and the browser all ask jetOf(), so they always fly the same aircraft.
 */
export const jetCode = (kind: number, lv: number[] = []) => kind + 8 * PARTS.reduce((a, _, i) => a + Math.max(0, Math.min(LEVELS, lv[i] | 0)) * (LEVELS + 1) ** i, 0);
export const kindOf = (code: number | undefined) => { const k = (code ?? 0) & 7; return k < JETS.length ? k : 0; };
export const partsOf = (code: number) => PARTS.map((_, i) => Math.floor((code >> 3) / (LEVELS + 1) ** i) % (LEVELS + 1));
const made = new Map<number, JetSpec>();
export function jetOf(code: number | undefined): JetSpec {
  const c = code ?? 0, k = JETS[kindOf(c)]; if (c < 8) return k; let j = made.get(c); if (j) return j;
  j = { ...k }; partsOf(c).forEach((n, i) => { for (const [f, u] of Object.entries(PARTS[i].up) as [keyof typeof PARTS[0]['up'], number][]) j![f] *= 1 + u * n; }); if (made.size > 500) made.clear(); made.set(c, j); return j;
}
