# Selling the premium jets

Nightfang, Sunblade and Thunderclaw are sold for real money. Everything in the game is ready. The Buy button stays hidden until the shop has a token and a price.

## How it works

1. The player signs in and taps Buy. `buy.html` opens in its own window and loads the checkout of Paddle. Paddle is the seller: it takes the card, the tax and the receipt.
2. After the payment Paddle calls the Supabase function `paddle`. The function checks the signature, looks up which jet belongs to the price that was paid, and writes one row to `purchases`.
3. The game reads that table and puts the jet into the hangar, on every device with the same account. A full refund or a chargeback takes it away again.
4. In online matches the game server asks for the same table with the pilot's own sign-in. Without a purchase the pilot gets the JF-17.

Players can read only their own rows and cannot write any.

## Opening the shop

Only the owner can do these:

- Open a Paddle account, pass its checks, and have `www.guardianofsky.online` approved. Paddle wants to see terms, a refund policy and a privacy policy on the site.
- Move the Vercel project to a paid plan. The terms of the free plan allow only non-commercial use.
- Decide the three prices.
- Type the webhook secret into the Supabase dashboard as `PADDLE_WEBHOOK_SECRET` (Edge Functions, Secrets). Never into this repository or a chat.

Then:

- At Paddle: one product and one one-time price for each jet, a client-side token, and a notification destination `https://vckylikbumgbkyxskkey.supabase.co/functions/v1/paddle` with `transaction.completed`, `adjustment.created` and `adjustment.updated`.
- Fill in `shared/shop-list.ts`. Use `sandbox` and the sandbox values first.
- Deploy `supabase/functions/paddle` together with a copy of `shared/shop-list.ts`, with the JWT check off: the function checks Paddle's signature itself. Deploy it again whenever a price id changes.
- Add the payment service and the purchases to `public/privacy.html`.
- Buy one jet in the sandbox, refund it, then switch to `production`.

## Google Play

An app from Google Play has to use Google's own billing for things like this. The Play version needs that built in, or no Buy button at all.
