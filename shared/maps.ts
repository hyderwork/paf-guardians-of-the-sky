/** The fictional places you can fly over. Every map keeps the air base at the origin on a plateau at the same internal height; `sea` is what the altimeter calls zero. */
export type MapId = 'valley' | 'glacier' | 'desert' | 'coast';
export const MAPS: Record<MapId, { name: string; sub: string; sea: number; clouds: number; cover: number; haze: number; biome: 0 | 1 | 2 | 3; time: number }> = {
  valley: { name: 'Karakoram Valley', sub: 'Snow peaks, green fields and a river', sea: 0, clouds: 0, cover: 0, haze: 1, biome: 0, time: 16.6 },
  glacier: { name: 'Ice Wall', sub: 'Glaciers and 7,500 metre peaks', sea: 0, clouds: 150, cover: 0.02, haze: 0.7, biome: 3, time: 11 },
  desert: { name: 'Red Dunes', sub: 'Sand sea and flat-topped rock towers', sea: 1350, clouds: -500, cover: -0.16, haze: 1.9, biome: 1, time: 16.6 },
  coast: { name: 'Makran Coast', sub: 'Port city, islands and open sea', sea: 1452, clouds: -800, cover: -0.04, haze: 1.35, biome: 2, time: 16.6 },
};
export const MAP_IDS = Object.keys(MAPS) as MapId[];
export const isMap = (x: any): x is MapId => typeof x === 'string' && Object.prototype.hasOwnProperty.call(MAPS, x);
/** port city on the coast map, shared by the ground paint and the buildings */
export const CITY = { x: 7600, z: 2300, rx: 3000, rz: 1650 };
