/** True inside the Android app, false on the web page. The app's shell puts this object there before any script runs. */
export const native: boolean = !!(window as any).Capacitor?.isNativePlatform?.();
/** Where friends can open the game. Inside the app the page address is a private one, so links always point to the web version. */
export const SITE = native ? 'https://hyderwork.github.io/paf-guardians-of-the-sky/' : location.origin + location.pathname;
/** the phone's back button and leaving the app. `back` returns false when there is nothing left to go back to. */
export async function hookApp(back: () => boolean, active: (on: boolean) => void) {
  if (!native) return; const { App } = await import('@capacitor/app'); void App.addListener('backButton', () => { if (!back()) void App.minimizeApp(); }); void App.addListener('appStateChange', (s) => active(s.isActive));
}
