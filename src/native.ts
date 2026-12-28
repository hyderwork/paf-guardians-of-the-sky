/** True inside the Android app, false on the web page. The app's shell puts this object there before any script runs. */
export const native: boolean = !!(window as any).Capacitor?.isNativePlatform?.();
/** Where friends can open the game. Inside the app the page address is a private one, so links always point to the web version. */
export const SITE = native ? 'https://www.guardianofsky.online/' : location.origin + location.pathname;
/** the phone's back button and leaving the app. `back` returns false when there is nothing left to go back to. */
export async function hookApp(back: () => boolean, active: (on: boolean) => void) {
  if (!native) return; const { App } = await import('@capacitor/app'); void App.addListener('backButton', () => { if (!back()) void App.minimizeApp(); }); void App.addListener('appStateChange', (s) => active(s.isActive));
}
/** The Android app as a file, and a short address for it that is easy to send or type (vercel.json forwards it). */
export const APK = 'https://github.com/hyderwork/paf-guardians-of-the-sky/releases/download/android-test/Guardians-test.apk', APP_LINK = 'www.guardianofsky.online/app';
/** Who can use the app: Android phones get the file straight away, computers get a code to scan, iPhones cannot install it. */
export const appFor: 'phone' | 'desk' | '' = native || /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1) ? '' : /Android/.test(navigator.userAgent) ? 'phone' : 'desk';
