// Words between pilots who do not know each other. Rough words become stars, links are taken out, and a rude callsign is replaced.
const EN = ['fuck', 'fuk', 'motherf', 'bitch', 'cunt', 'faggot', 'whore', 'slut', 'rapist', 'pussy', 'asshole', 'bastard', 'dickhead', 'blowjob', 'porn', 'hitler', 'nazi'],
  UR = ['bhenchod', 'behenchod', 'benchod', 'bhenchd', 'madarchod', 'maderchod', 'madarchd', 'chutiya', 'chutya', 'chutia', 'gandu', 'gaandu', 'gashti', 'randi', 'haramzad', 'harami', 'kanjar', 'lauda', 'laude', 'lawda', 'bhosd', 'phuddi', 'phudi'], ALL = [...EN, ...UR];
const SAME: Record<string, string> = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '@': 'a', $: 's', '!': 'i' };
/** one word as it sounds: small letters, digits read as letters, stretched letters shortened */
const plain = (w: string) => [...w.normalize('NFD').toLowerCase()].map((c) => SAME[c] ?? c).join('').replace(/[^a-z]/g, '').replace(/(.)\1+/g, '$1');
/** parts of harmless words, so only at the beginning */ const HEAD = new Set(['cunt', 'randi', 'nazi', 'porn', 'slut']);
const LIST = ALL.map((w) => w.replace(/(.)\1+/g, '$1')), bad = (w: string) => { const p = plain(w); return /n[i1!]gg[aeu3@]/i.test(w) || (p.length > 3 && LIST.some((x) => (HEAD.has(x) ? p.startsWith(x) : p.includes(x)))); };
export const rude = (name: string) => bad(name) || name.split(/[ _.\-]+/).some(bad);
export const mask = (msg: string) => msg.replace(/(?:https?:\/\/|www\.)\S+|\b\S+\.(?:com|net|org|xyz|io|me|gg|ru|link|site|online|app)\b\S*/gi, '[link]').split(/(\s+)/).map((w) => (bad(w) ? '*'.repeat(Math.min(8, w.length)) : w)).join('');
