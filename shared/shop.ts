// Jets for real money. Nothing here is secret: the token and the price ids of Paddle are made to be public, and the price that is charged is the one stored at Paddle.
import { LIST } from './shop-list.js';
import { JETS } from './jets.js';

export interface Shop { paddle: { env: string; token: string }; items: Record<string, { price: string; shown: string }> }
export const SHOP: Shop = LIST;
/** what a jet costs, or '' while it cannot be bought */
export const priceOf = (kind: number, shop: Shop = SHOP) => { const x = shop.items[JETS[kind]?.id]; return JETS[kind]?.pay && shop.paddle.token && x?.price && x.shown ? x.shown : ''; };
/** the places in JETS of what an account has bought; anything unknown is left out */
export const paidKinds = (items: unknown): number[] => { const l = Array.isArray(items) ? items : []; return JETS.flatMap((j, i) => (j.pay && l.includes(j.id) ? [i] : [])); };
