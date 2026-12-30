import type { SupabaseClient, User } from '@supabase/supabase-js';
import { native } from './native';
import { PROVIDERS, SUPABASE } from './supabase.config';

export type Provider = (typeof PROVIDERS)[number];
export const LABEL: Record<string, string> = { google: 'Google', facebook: 'Facebook', discord: 'Discord', github: 'GitHub' };
export interface Profile { name: string; jet: number; skin: number; matches: number; wins: number; kills: number; losses: number; garage: any }
export const EMPTY: Profile = { name: '', jet: 0, skin: 0, matches: 0, wins: 0, kills: 0, losses: 0, garage: null };
const RANKS: [number, string][] = [[0, 'Cadet'], [10, 'Pilot Officer'], [40, 'Flying Officer'], [120, 'Flight Lieutenant'], [300, 'Squadron Leader'], [700, 'Wing Commander'], [1500, 'Ace of Aces']];
export const rank = (kills: number) => { let i = 0; while (i < RANKS.length - 1 && kills >= RANKS[i + 1][0]) i++; const n = RANKS[i + 1]; return { name: RANKS[i][1], next: n ? n[1] : '', left: n ? n[0] - kills : 0, part: n ? (kills - RANKS[i][0]) / (n[0] - RANKS[i][0]) : 1 }; };
const FAILED = 'Sign-in did not work. Try again.', OFFLINE = 'No connection. Check your internet, then try again.';
const say = (e: any) => (/access_denied|cancel/i.test(`${e?.code} ${e?.message}`) ? '' : /fetch|network/i.test(String(e?.message)) ? OFFLINE : /not enabled|unsupported provider/i.test(String(e?.message)) ? 'This way of signing in is not switched on yet.' : FAILED);
/** automated tests answer in place of the real service */
const conf = () => (location.hostname === 'localhost' && (window as any).__supa) || SUPABASE;
/** the phone app gets the answer of the sign-in page through this address */
const APP_BACK = 'guardianssky://login';

/**
 * Optional player accounts. Signing in only adds saved progress; everything can be played as a guest.
 * One row per player, readable only by its owner and changed only by the functions in supabase/migrations.
 */
export class Account {
  user: { id: string; label: string; via: string } | null = null; me: Profile = { ...EMPTY }; busy = false; ready = false; onchange: () => void = () => {}; onload: (p: Profile) => void = () => {};
  /** what this account bought for real money, as names of jets; null until the service has answered */ paid: string[] | null = null; onpaid: (l: string[]) => void = () => {};
  private s: SupabaseClient | null = null; private u: User | null = null; private boot: Promise<void> | null = null; private answer: ((q: string | null) => void) | null = null;
  static get on() { return !!conf(); }
  static get providers() { return PROVIDERS; }
  /** loads the sign-in code in the background, after the game itself */
  start() {
    return (this.boot ??= (async () => {
      const c = conf(); if (!c) return; const { createClient } = await import('@supabase/supabase-js'); this.s = createClient(c.url, c.key, { auth: { flowType: 'pkce', detectSessionInUrl: false, storageKey: 'gots-account' } });
      if (native) { const { App } = await import('@capacitor/app'); void App.addListener('appUrlOpen', ({ url }) => { if (url.startsWith(APP_BACK)) this.answer?.(url.slice(url.indexOf('?'))); }); } else try { new BroadcastChannel('gots-login').onmessage = (e) => this.answer?.(String(e.data)); } catch { addEventListener('storage', (e) => { if (e.key === 'gots-login' && e.newValue) this.answer?.(e.newValue); }); }
      const { data } = await this.s.auth.getSession(); await this.set(data.session?.user ?? null); this.s.auth.onAuthStateChange((ev, x) => { if (ev === 'SIGNED_OUT' || (ev === 'SIGNED_IN' && x?.user.id !== this.u?.id)) setTimeout(() => void this.set(x?.user ?? null), 0); }); this.ready = true; this.onchange();
    })().catch((e) => { console.warn('accounts', e); this.boot = null; }));
  }
  private async set(u: User | null) {
    this.u = u; this.paid = null; if (u) await this.load(); else { this.me = { ...EMPTY }; if (this.ready) { this.paid = []; this.onpaid([]); } } if (this.u !== u) return; // signed out again meanwhile
    this.user = u ? { id: u.id, label: String(u.user_metadata?.full_name || u.user_metadata?.name || u.email || 'Pilot'), via: String(u.app_metadata?.provider ?? '') } : null; this.onchange();
  }
  private take(d: any) { if (!d) return; const m: any = { ...EMPTY }; for (const k of Object.keys(EMPTY)) if (d[k] !== undefined && d[k] !== null) m[k] = d[k]; this.me = m; }
  private async load() { this.me = { ...EMPTY }; const { data, error } = await this.s!.from('players').select('name,jet,skin,matches,wins,kills,losses,garage').maybeSingle(); if (error) { console.warn('profile', error.message); return; } this.take(data); await this.bought(); this.onload(this.me); }
  /** asks what was bought. A failed question changes nothing, so a bad connection never takes a jet away. */
  async bought(): Promise<string[] | null> { const u = this.u; if (!u || !this.s) return null; const { data, error } = await this.s.from('purchases').select('item').is('refunded', null); if (error) { console.warn('purchases', error.message); return null; } if (this.u !== u) return null; const l = (data as any[]).map((x) => String(x.item)); this.paid = l; this.onpaid(l); return l; }
  /** after the payment page was opened: looks every few seconds until the jet arrives */
  async expect(item: string, ms = 15 * 60e3): Promise<boolean> { const me = ++this.wt, end = Date.now() + ms; while (Date.now() < end && me === this.wt && this.u) { await new Promise((r) => setTimeout(r, 4000)); if (document.visibilityState === 'visible' && (await this.bought())?.includes(item)) return true; } return false; }
  private wt = 0;
  /** the sign-in as the game server can check it */
  async pass(): Promise<string> { try { return (await this.s?.auth.getSession())?.data.session?.access_token ?? ''; } catch { return ''; } }
  /** waits for the sign-in page to send its answer; coming back to the game without one means the player gave up */
  private wait(): Promise<string | null> { return new Promise((res) => { let t: any = 0; const end = (q: string | null) => { this.answer = null; clearTimeout(t); removeEventListener('focus', back); document.removeEventListener('visibilitychange', back); res(q); }, back = () => { if (document.visibilityState !== 'visible') return; clearTimeout(t); t = setTimeout(() => end(null), 4000); }; this.answer = end; setTimeout(() => { if (this.answer === end) { addEventListener('focus', back); document.addEventListener('visibilitychange', back); } }, 1200); }); }
  /** returns a message for the player, or nothing when it worked */
  async signIn(p: Provider): Promise<string> {
    if (this.busy) return ''; this.busy = true; const w = native ? null : open('about:blank', 'gots-login', 'popup,width=480,height=680'); this.onchange(); // the window has to open inside the tap itself
    try {
      if (!native && !w) return 'The browser blocked the sign-in window. Allow pop-ups for this page, then try again.'; await this.start(); if (!this.s) { w?.close(); return 'Sign-in is not available right now.'; }
      const { data, error } = await this.s.auth.signInWithOAuth({ provider: p, options: { skipBrowserRedirect: true, redirectTo: native ? APP_BACK : new URL('login.html', location.href.replace(/[?#].*$/, '')).href, queryParams: p === 'google' ? { prompt: 'select_account' } : undefined } }); if (error || !data.url) { w?.close(); return say(error); }
      const got = this.wait(); if (native) await (await import('@capacitor/browser')).Browser.open({ url: data.url }); else w!.location.href = data.url;
      const q = await got; if (q === null) return ''; const a = new URLSearchParams(q), code = a.get('code'); if (!code) return say({ code: a.get('error'), message: a.get('error_description') });
      const r = await this.s.auth.exchangeCodeForSession(code); if (r.error) return say(r.error); if (this.u?.id !== r.data.user?.id) await this.set(r.data.user); return '';
    } catch (e) { return say(e); } finally { this.busy = false; this.onchange(); }
  }
  async signOut() { if (!this.s) return; await this.s.auth.signOut({ scope: 'local' }); await this.set(null); }
  /** name, jet and paint follow the player to other devices */
  async save(p: Partial<Pick<Profile, 'name' | 'jet' | 'skin'>>) { if (!this.u || !this.s) return; if (!Object.entries(p).some(([k, v]) => (this.me as any)[k] !== v)) return; Object.assign(this.me, p); await this.call('save_pilot', { p_name: this.me.name.slice(0, 16), p_jet: this.me.jet, p_skin: this.me.skin }); }
  /** credits and everything bought or fitted; waits a moment, because in the hangar one tap follows the next */
  saveGarage(g: unknown) { clearTimeout(this.gt); if (this.u && this.s) this.gt = setTimeout(() => { if (this.u) void this.call('save_garage', { p_garage: g }); }, 1200); }
  private gt: any = 0;
  /** adds one finished match */
  async record(m: { win: boolean; kills: number; losses: number }) { if (!this.u) return; const k = Math.min(60, m.kills), l = Math.min(200, m.losses); this.me.matches++; if (m.win) this.me.wins++; this.me.kills += k; this.me.losses += l; this.onchange(); await this.call('record_match', { p_win: m.win, p_kills: k, p_losses: l }); }
  private async call(fn: string, a: any) { const { data, error } = await this.s!.rpc(fn, a); if (error) console.warn(fn, error.message); else { this.take(data); this.onchange(); } }
  /** removes the account together with its saved progress */
  async remove(): Promise<string> { if (!this.u || !this.s) return ''; const { error } = await this.s.rpc('delete_account'); if (error) return /fetch/i.test(error.message) ? OFFLINE : 'The account was not deleted. Try again.'; await this.signOut(); return ''; }
}
