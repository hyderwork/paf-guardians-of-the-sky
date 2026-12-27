// The four aircraft. Shapes are modelled on the real types; every number below is invented for play.
export interface JetSpec {
  id: string; name: string; short: string; blurb: string;
  turn: number; climb: number; speed: number; accel: number; best: number; // multipliers on the shared flight model; best = tightest-turn speed, m/s
  armor: number; gun: number; missiles: number; lock: number; reload: number; flares: number;
}
export const JETS: JetSpec[] = [
  { id: 'jf17', name: 'JF-17 Block III', short: 'JF-17', blurb: 'Good at everything. The one to learn on.', turn: 1, climb: 1, speed: 1, accel: 1, best: 165, armor: 1, gun: 1, missiles: 4, lock: 1, reload: 1, flares: 6 },
  { id: 'f16', name: 'F-16', short: 'F-16', blurb: 'Turns tightest and picks up speed fast, but its skin is thin.', turn: 1.1, climb: 1.06, speed: 1.02, accel: 1.25, best: 172, armor: 0.86, gun: 1.05, missiles: 4, lock: 1, reload: 1, flares: 6 },
  { id: 'j10', name: 'J-10C', short: 'J-10C', blurb: 'Six missiles and a quick lock. Heavier in a long turn.', turn: 0.97, climb: 1.12, speed: 1.05, accel: 1.08, best: 160, armor: 0.95, gun: 0.9, missiles: 6, lock: 1.3, reload: 0.9, flares: 6 },
  { id: 'mirage5', name: 'Mirage 5', short: 'Mirage 5', blurb: 'Fastest and toughest, with big twin cannons. Two missiles, wide turns.', turn: 0.88, climb: 0.95, speed: 1.14, accel: 1.1, best: 185, armor: 1.25, gun: 1.55, missiles: 2, lock: 0.85, reload: 1.2, flares: 5 },
];
export const jetOf = (i: number | undefined): JetSpec => JETS[i ?? 0] ?? JETS[0];
