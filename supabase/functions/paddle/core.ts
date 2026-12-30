// What the payment service tells us, checked and translated. No Deno in here, so the tests of the game can run it.
export type Prices = Record<string, string>; // price id -> jet
export type Deed = { do: 'grant'; pilot: string; item: string; txn: string } | { do: 'refund'; txn: string } | { do: 'restore'; txn: string } | null;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, enc = new TextEncoder();
const same = (a: string, b: string) => { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };

/** `Paddle-Signature: ts=…;h1=…`, an HMAC-SHA256 over `ts:body`. Old messages are refused; the same one twice does no harm, because a payment is stored once. */
export async function genuine(body: string, header: string | null, secret: string, now = Date.now()): Promise<boolean> {
  if (!header || !secret) return false; const p = header.split(';').map((x) => x.split('=') as [string, string]), ts = p.find((x) => x[0] === 'ts')?.[1] ?? ''; if (!/^\d+$/.test(ts) || Math.abs(now / 1000 - +ts) > 60) return false;
  const k = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']), h = Array.from(new Uint8Array(await crypto.subtle.sign('HMAC', k, enc.encode(`${ts}:${body}`))), (x) => x.toString(16).padStart(2, '0')).join('');
  return p.some((x) => x[0] === 'h1' && same(x[1] ?? '', h));
}
/** The jet follows from the price that was paid, never from what the page said. */
export function deed(e: any, prices: Prices): Deed {
  const d = e?.data; if (!d) return null;
  if (e.event_type === 'transaction.completed') { const pilot = String(d.custom_data?.pilot ?? ''), item = (Array.isArray(d.items) ? d.items : []).map((x: any) => prices[String(x?.price?.id ?? '')]).find(Boolean); return item && UUID.test(pilot) && d.id ? { do: 'grant', pilot, item, txn: String(d.id) } : null; }
  if ((e.event_type === 'adjustment.created' || e.event_type === 'adjustment.updated') && d.transaction_id && d.status === 'approved') { const txn = String(d.transaction_id); if (d.action === 'chargeback' || (d.action === 'refund' && d.type !== 'partial')) return { do: 'refund', txn }; if (String(d.action).startsWith('chargeback_revers')) return { do: 'restore', txn }; }
  return null;
}
