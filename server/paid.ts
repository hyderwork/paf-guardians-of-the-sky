// Which jets for real money a pilot owns. The game server asks the account service with the pilot's own sign-in, so nobody can just claim one.
import { SUPABASE } from '../src/supabase.config.js';
import { paidKinds } from '../shared/shop.js';

const seen = new Map<string, { at: number; l: number[] }>();
export type Paid = (pass: string) => Promise<number[]>;
export const askPaid = (base = SUPABASE, get: typeof fetch = fetch): Paid => async (pass) => {
  if (!base || pass.length > 6000 || !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(pass)) return []; const old = seen.get(pass); if (old && Date.now() - old.at < 60e3) return old.l;
  try {
    const r = await get(`${base.url}/rest/v1/purchases?select=item&refunded=is.null`, { headers: { apikey: base.key, authorization: `Bearer ${pass}` }, signal: AbortSignal.timeout(4000) }); if (!r.ok) return [];
    const l = paidKinds(((await r.json()) as any[]).map((x) => x.item)); if (seen.size > 500) seen.clear(); if (l.length) seen.set(pass, { at: Date.now(), l }); return l;
  } catch { return []; }
};
