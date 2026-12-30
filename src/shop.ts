import { native, SITE } from './native';
/** Opens the payment page in its own window. The card details are typed at the payment service, never in the game. Who gets the jet stands after the #, which browsers do not send anywhere. */
export function openShop(item: string, pilot: string) {
  const url = `${SITE.replace(/[^/]*$/, '')}buy.html#item=${item}&pilot=${pilot}`; if (native) void import('@capacitor/browser').then((m) => m.Browser.open({ url })); else window.open(url, 'gots-buy');
}
