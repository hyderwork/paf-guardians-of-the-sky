// Prepares web files for the Android app, and lists them so an installed app can later fetch only what changed.
import { createHash } from 'node:crypto';
import { cpSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const LIST = 'capawesome-live-update-manifest.json'; // the update plugin looks for this name
const files = (dir, at = '') => readdirSync(dir + '/' + at, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? files(dir, at + f.name + '/') : [at + f.name]));
export function appFiles(dir) {
  for (const f of readdirSync(dir + '/terrain')) if (f.endsWith('.bin.gz')) renameSync(`${dir}/terrain/${f}`, `${dir}/terrain/${f.replace('.bin.gz', '.ground')}`); // the Android packer unpacks and renames files that end in .gz
  for (const f of ['share.jpg', 'net.html', 'ota', LIST]) rmSync(dir + '/' + f, { force: true, recursive: true });
  const list = files(dir).sort().map((href) => ({ href, checksum: createHash('sha256').update(readFileSync(dir + '/' + href)).digest('hex'), sizeInBytes: statSync(dir + '/' + href).size }));
  writeFileSync(dir + '/' + LIST, JSON.stringify(list)); return createHash('sha256').update(JSON.stringify(list)).digest('hex').slice(0, 10);
}
/** the copy on our server that apps update from: dist/ota/<id>/ and dist/ota/update.json, which names the newest one */
export function publish() {
  const tmp = 'dist-app'; rmSync(tmp, { recursive: true, force: true }); cpSync('dist', tmp, { recursive: true }); const hash = appFiles(tmp), version = JSON.parse(readFileSync('package.json', 'utf8')).version, id = `${version}-${hash}`, shell = +/GuardiansShell\/(\d+)/.exec(readFileSync('capacitor.config.json', 'utf8'))[1];
  cpSync(tmp, `dist/ota/${id}`, { recursive: true }); rmSync(tmp, { recursive: true, force: true }); writeFileSync('dist/ota/update.json', JSON.stringify({ version, id, shell, news: JSON.parse(readFileSync('news.json', 'utf8')).slice(0, 12) })); console.log('app update', id);
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) process.argv[2] === 'publish' ? publish() : appFiles('dist');
