// What is sold for real money. This is all that has to be filled in to open the shop; docs/SHOP.md says how. A jet without a price shows no Buy button.
// Nothing here is secret: Paddle makes the client-side token and the price ids to be public. API keys and the webhook secret never belong in this file.
export const LIST: { paddle: { env: 'production' | 'sandbox'; token: string }; items: Record<string, { /** pri_… at Paddle */ price: string; /** as the button shows it, like $2.99 */ shown: string }> } = {
  paddle: { env: 'production', token: '' },
  items: {
    nightfang: { price: '', shown: '' },
    sunblade: { price: '', shown: '' },
    thunderclaw: { price: '', shown: '' },
  },
};
