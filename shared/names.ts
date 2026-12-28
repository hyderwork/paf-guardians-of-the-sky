/**
 * Turns a callsign into something the radio voice can say: "xX_Ali-786" becomes "Ali seven eight six".
 * Null when there is nothing it can say. The voice reads Latin letters only, so a name in Urdu script stays "Thunder One" on the radio.
 */
const DIGIT = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
export function spoken(name: string): string | null {
  const s = name.normalize('NFKD').replace(/\p{M}/gu, '').replace(/\((?:AI|bot)\)/gi, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/([A-Za-z])(\d)/g, '$1 $2').replace(/(\d)([A-Za-z])/g, '$1 $2').replace(/[^A-Za-z0-9' ]/g, ' ');
  const w = s.split(/\s+/).filter((x) => /[A-Za-z0-9]/.test(x) && !/^x{1,3}$/i.test(x)).flatMap((x) => (/^\d+$/.test(x) ? [...x.slice(0, 4)].map((d) => DIGIT[+d]) : [x.length > 1 ? x[0].toUpperCase() + x.slice(1).toLowerCase() : x.toUpperCase()])).slice(0, 7); return w.length ? w.join(' ') : null;
}
