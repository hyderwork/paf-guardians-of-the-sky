import type { IncomingMessage, ServerResponse } from 'node:http';
/** The app's updater asks for ?b=<update id>&href=<file>. Every update has a folder of its own, so files of two updates never mix; an old id simply is not there any more. */
export default function handler(req: IncomingMessage, res: ServerResponse) {
  const q = new URL(req.url ?? '/', 'http://x').searchParams, b = q.get('b') ?? '', f = q.get('href') ?? '';
  if (!/^[\w.-]{3,60}$/.test(b) || b.includes('..') || !/^[\w./ -]{1,200}$/.test(f) || f.includes('..') || f.startsWith('/')) { res.statusCode = 400; res.end('no such file'); return; }
  res.statusCode = 302; res.setHeader('cache-control', 'public, max-age=300'); res.setHeader('location', `/ota/${b}/${f.split('/').map(encodeURIComponent).join('/')}`); res.end();
}
