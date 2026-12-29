// Draws the country flags (npm package flag-icons, MIT) as small pictures and writes the list for shared/flags.ts. Run by hand:
//   node scripts/build-flags.mjs <folder of the unpacked flag-icons package>
// The position in the list is what travels between players: only ever add at the END.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync, existsSync, rmSync } from 'node:fs';
const dir = process.argv[2], out = 'public/flags', skip = new Set(['bv', 'hm', 'sj', 'um', 'mf']) /* same flag as their country */, was = existsSync('shared/flags.ts') ? [...readFileSync('shared/flags.ts', 'utf8').matchAll(/\['([a-z-]+)', '((?:[^'\\]|\\.)*)'\]/g)].map((m) => m[1]) : [];
const names = new Intl.DisplayNames('en', { type: 'region' }), own = { ps: 'Palestine', hk: 'Hong Kong', mo: 'Macao', cd: 'DR Congo', cg: 'Congo', mm: 'Myanmar', cz: 'Czechia', tr: 'Türkiye', xk: 'Kosovo', 'gb-eng': 'England', 'gb-sct': 'Scotland', 'gb-wls': 'Wales', 'gb-nir': 'Northern Ireland' };
const all = JSON.parse(readFileSync(dir + '/country.json', 'utf8')).filter((c) => c.iso && !skip.has(c.code)).map((c) => c.code).sort().concat('xk', 'gb-eng', 'gb-sct', 'gb-wls', 'gb-nir'), codes = [...was, ...all.filter((c, i) => !was.includes(c) && all.indexOf(c) === i)];
rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true });
for (const c of codes) { execFileSync('rsvg-convert', ['-w', '320', '-h', '240', '-o', '/tmp/flag.png', `${dir}/flags/4x3/${c}.svg`]); execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', '/tmp/flag.png', '-c:v', 'libwebp', '-quality', '82', `${out}/${c}.webp`]); }
writeFileSync('shared/flags.ts', `// Country flags a pilot can put on a jet. The place in this list is what travels between players, so new ones only go at the end.
// Written by scripts/build-flags.mjs; the pictures are in public/flags.
export const FLAGS: [code: string, name: string][] = [
${codes.map((c) => `  ['${c}', '${(own[c] ?? names.of(c.toUpperCase())).replace(/'/g, "\\'")}'],`).join('\n')}
];
/** 0 is the marking of the game itself, 1 is the first country */
export const flagOf = (n: number): [string, string] | undefined => FLAGS[n - 1];
export const flagPic = (n: number) => \`./flags/\${FLAGS[n - 1]![0]}.webp\`;
const plain = (s: string) => s.normalize('NFD').replace(/[\\u0300-\\u036f]/g, '').toLowerCase();
/** places in the list whose name or code fits what the player typed; without text all of them by name */
export const findFlags = (q: string): number[] => { const t = plain(q.trim()); return FLAGS.map((f, i) => [i + 1, plain(f[1]), f[0]] as const).filter(([, n, c]) => !t || n.startsWith(t) || n.includes(' ' + t) || (t.length > 2 && n.includes(t)) || c === t).sort((a, b) => a[1].localeCompare(b[1])).map((x) => x[0]); };
`);
console.log(codes.length, 'flags');
