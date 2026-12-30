import { JETS } from '../shared/jets';
import { SHOP, priceOf } from '../shared/shop';

// The payment page. It only opens the checkout of Paddle; the jet is handed out by the server after Paddle has confirmed the payment.
const $ = (id: string) => document.getElementById(id)!, q = new URLSearchParams(location.hash.slice(1)), pilot = q.get('pilot') ?? '', kind = JETS.findIndex((j) => j.id === q.get('item')), price = kind >= 0 ? priceOf(kind) : '', say = (h: string, p: string, b = '') => { $('h').textContent = h; $('p').textContent = p; const go = $('go') as HTMLButtonElement; go.hidden = !b; go.textContent = b; };
if (!price || !/^[0-9a-f-]{36}$/i.test(pilot)) say('Nothing to buy here', 'Open the hangar in the game and pick a premium jet.');
else {
  const J = JETS[kind], s = document.createElement('script'); say(J.name, 'Opening the payment page.'); let done = false; s.src = 'https://cdn.paddle.com/paddle/v2/paddle.js'; s.onerror = () => say(J.name, 'The payment page did not load. Check your connection, then try again.', 'Try again');
  const open = () => { const P = (window as any).Paddle; if (!P) { location.reload(); return; } P.Checkout.open({ items: [{ priceId: SHOP.items[J.id].price, quantity: 1 }], customData: { pilot, item: J.id }, settings: { displayMode: 'overlay', theme: 'dark' } }); };
  s.onload = () => { const P = (window as any).Paddle; if (SHOP.paddle.env === 'sandbox') P.Environment.set('sandbox'); P.Initialize({ token: SHOP.paddle.token, eventCallback: (e: any) => { if (e?.name === 'checkout.completed') { done = true; say('Payment received', `Go back to the game. The ${J.name} arrives in your hangar in a moment.`); } else if (e?.name === 'checkout.closed' && !done) say(J.name, 'You have not paid anything yet.', `Buy for ${price}`); } }); open(); };
  $('go').addEventListener('click', open); document.head.append(s);
}
