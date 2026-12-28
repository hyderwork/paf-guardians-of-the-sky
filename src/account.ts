import type { Auth, User } from 'firebase/auth';
import type { Firestore } from 'firebase/firestore/lite';
import { FIREBASE, PROVIDERS } from './firebase.config';

export type Provider = 'google' | 'facebook';
export interface Profile { name: string; jet: number; skin: number; matches: number; wins: number; kills: number; losses: number }
export const EMPTY: Profile = { name: '', jet: 0, skin: 0, matches: 0, wins: 0, kills: 0, losses: 0 };
const RANKS: [number, string][] = [[0, 'Cadet'], [10, 'Pilot Officer'], [40, 'Flying Officer'], [120, 'Flight Lieutenant'], [300, 'Squadron Leader'], [700, 'Wing Commander'], [1500, 'Ace of Aces']];
export const rank = (kills: number) => { let i = 0; while (i < RANKS.length - 1 && kills >= RANKS[i + 1][0]) i++; const n = RANKS[i + 1]; return { name: RANKS[i][1], next: n ? n[1] : '', left: n ? n[0] - kills : 0, part: n ? (kills - RANKS[i][0]) / (n[0] - RANKS[i][0]) : 1 }; };
export const MESSAGES: Record<string, string> = {
  'auth/popup-closed-by-user': '', 'auth/cancelled-popup-request': '', 'auth/popup-blocked': 'The browser blocked the sign-in window. Allow pop-ups for this page, then try again.', 'auth/network-request-failed': 'No connection. Check your internet, then try again.',
  'auth/account-exists-with-different-credential': 'This email already has an account with the other sign-in button. Use that one.', 'auth/user-disabled': 'This account has been switched off.', 'auth/operation-not-allowed': 'This way of signing in is not switched on yet.',
};

/** automated tests use local emulators */
const test = () => (location.hostname === 'localhost' ? (window as any).__fire : undefined);

/**
 * Optional player accounts. Signing in only adds saved progress; everything can be played as a guest.
 * One document per player, readable and writable only by its owner (see firestore.rules).
 */
export class Account {
  user: { id: string; label: string; via: string } | null = null; me: Profile = { ...EMPTY }; busy = false; ready = false; onchange: () => void = () => {}; onload: (p: Profile) => void = () => {};
  private a: Auth | null = null; private d: Firestore | null = null; private u: User | null = null; private boot: Promise<void> | null = null;
  static get on() { return !!FIREBASE || !!test(); }
  static get providers() { return PROVIDERS; }
  /** loads the sign-in code in the background, after the game itself */
  start() {
    return (this.boot ??= (async () => {
      if (!Account.on) return; const t = test(), [{ initializeApp }, A, S] = await Promise.all([import('firebase/app'), import('firebase/auth'), import('firebase/firestore/lite')]), app = initializeApp(t?.config ?? FIREBASE!);
      this.a = A.initializeAuth(app, { persistence: [A.indexedDBLocalPersistence, A.browserLocalPersistence], popupRedirectResolver: A.browserPopupRedirectResolver }); this.d = S.getFirestore(app); if (t) { A.connectAuthEmulator(this.a, t.auth, { disableWarnings: true }); S.connectFirestoreEmulator(this.d, t.host, t.port); }
      await new Promise<void>((ok) => A.onAuthStateChanged(this.a!, async (u) => { this.u = u; if (u) await this.load(); else this.me = { ...EMPTY }; if (this.u !== u) return; /* signed out again meanwhile */ this.user = u ? { id: u.uid, label: u.displayName || u.email || 'Pilot', via: u.providerData[0]?.providerId.replace('.com', '') ?? '' } : null; this.ready = true; this.onchange(); ok(); }));
    })().catch((e) => { console.warn('accounts', e); this.boot = null; }));
  }
  private async ref() { const { doc } = await import('firebase/firestore/lite'); return doc(this.d!, 'players', this.u!.uid); }
  private async load() { try { const { getDoc } = await import('firebase/firestore/lite'), s = await getDoc(await this.ref()); if (s.exists()) { this.me = { ...EMPTY, ...(s.data() as Profile) }; this.onload(this.me); } else { this.me = { ...EMPTY }; this.onload(this.me); } } catch (e) { console.warn('profile', e); } }
  private async pick(p: Provider) { const A = await import('firebase/auth'); return p === 'google' ? new A.GoogleAuthProvider() : new A.FacebookAuthProvider(); }
  /** returns a message for the player, or nothing when it worked */
  async signIn(p: Provider): Promise<string> {
    if (this.busy) return ''; this.busy = true; this.onchange();
    try { await this.start(); if (!this.a) return 'Sign-in is not available right now.'; const { signInWithPopup } = await import('firebase/auth'); await signInWithPopup(this.a, await this.pick(p)); return ''; } catch (e: any) { return MESSAGES[e?.code] ?? 'Sign-in did not work. Try again.'; } finally { this.busy = false; this.onchange(); }
  }
  async signOut() { const { signOut } = await import('firebase/auth'); if (this.a) await signOut(this.a); }
  /** name, jet and paint follow the player to other devices */
  async save(p: Partial<Pick<Profile, 'name' | 'jet' | 'skin'>>) { if (!this.u) return; const diff = Object.entries(p).filter(([k, v]) => (this.me as any)[k] !== v); if (!diff.length) return; Object.assign(this.me, p); await this.write(Object.fromEntries(diff)); }
  /** adds one finished match */
  async record(m: { win: boolean; kills: number; losses: number }) { if (!this.u) return; const { increment } = await import('firebase/firestore/lite'); const k = Math.min(60, m.kills), l = Math.min(200, m.losses); this.me.matches++; if (m.win) this.me.wins++; this.me.kills += k; this.me.losses += l; this.onchange(); await this.write({ matches: increment(1), wins: increment(m.win ? 1 : 0), kills: increment(k), losses: increment(l) }); }
  private async write(d: any) { try { const { setDoc } = await import('firebase/firestore/lite'); await setDoc(await this.ref(), d, { merge: true }); } catch (e) { console.warn('save', e); } }
  /** removes the saved progress first, then the account itself */
  async remove(): Promise<string> {
    if (!this.u || !this.a) return ''; const A = await import('firebase/auth'), { deleteDoc } = await import('firebase/firestore/lite'), u = this.u;
    try { if (Date.now() - Date.parse(u.metadata.lastSignInTime ?? '') > 4 * 60e3) await A.reauthenticateWithPopup(u, await this.pick(this.user!.via as Provider)); await deleteDoc(await this.ref()); await A.deleteUser(u); return ''; } catch (e: any) { return MESSAGES[e?.code] || 'The account was not deleted. Try again.'; }
  }
}
