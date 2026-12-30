// Paddle calls this address after a payment or a refund. It is the only thing that can write to public.purchases.
// Secrets of the function: PADDLE_WEBHOOK_SECRET is typed into the Supabase dashboard; the other two are there by themselves.
import { deed, genuine, type Prices } from './core.ts';
import { LIST } from './shop-list.ts'; // the same file as shared/shop-list.ts, added when this is deployed

const PRICES: Prices = Object.fromEntries(Object.entries(LIST.items).filter(([, x]) => x.price).map(([id, x]) => [x.price, id]));
const URL_ = Deno.env.get('SUPABASE_URL')!, KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, SECRET = Deno.env.get('PADDLE_WEBHOOK_SECRET') ?? '';
const db = (method: string, path: string, body: unknown, prefer = 'return=minimal') => fetch(`${URL_}/rest/v1/${path}`, { method, headers: { apikey: KEY, authorization: `Bearer ${KEY}`, 'content-type': 'application/json', prefer }, body: JSON.stringify(body) });

Deno.serve(async (q) => {
  if (q.method !== 'POST') return new Response('no', { status: 405 }); if (!SECRET) return new Response('not set up', { status: 503 });
  const body = await q.text(); if (!(await genuine(body, q.headers.get('paddle-signature'), SECRET))) return new Response('no', { status: 401 });
  const d = deed(JSON.parse(body), PRICES); if (!d) { if (body.includes('"transaction.completed"')) console.warn('a payment for something this shop does not know', body.slice(0, 300)); return new Response('ok'); }
  const r = d.do === 'grant' ? await db('POST', 'purchases?on_conflict=txn', { txn: d.txn, pilot: d.pilot, item: d.item }, 'resolution=ignore-duplicates,return=minimal') : await db('PATCH', `purchases?txn=eq.${encodeURIComponent(d.txn)}`, { refunded: d.do === 'refund' ? new Date().toISOString() : null });
  if (!r.ok) { console.error(d.do, d.txn, r.status, await r.text()); return new Response('later', { status: 500 }); } // Paddle tries again
  return new Response('ok');
});
