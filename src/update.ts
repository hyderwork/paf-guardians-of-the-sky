import { HOST } from './server';
import { APK, native } from './native';

declare const __VERSION__: string;
export const VERSION: string = __VERSION__;
/** which Android shell this page runs in; a game update can need a newer one, and then a new APK is the only way */
const SHELL = +(/GuardiansShell\/(\d+)/.exec(navigator.userAgent)?.[1] ?? 0), LIST = 'capawesome-live-update-manifest.json';
interface Info { version: string; id: string; shell: number; news: { v: string; items: string[] }[] }
interface Item { href: string; checksum: string; sizeInBytes: number }
export type UpdateState = 'none' | 'found' | 'loading' | 'restart' | 'failed';
export const newer = (a: string, b: string) => { const p = (s: string) => s.split('.').map((x) => parseInt(x, 10) || 0), x = p(a), y = p(b); for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0); return false; };
const get = (k: string) => { try { return localStorage.getItem(k) ?? ''; } catch { return ''; } }, put = (k: string, v: string) => { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch {} };

/**
 * Updates inside the installed app. The game itself is web files, so a new version replaces only the files that changed, without a new APK.
 * A version that does not start is thrown out by the phone (readyTimeout in capacitor.config.json) and is not offered again.
 */
export class Updater {
  state: UpdateState = 'none'; info: Info | null = null; /** bytes to fetch */ size = 0; /** 0..1 */ part = 0; /** the last update did not start and the previous version is back */ undone = false; onchange: () => void = () => {}; private last = 0; private busy = false;
  /** a new APK is needed: old test versions have no updater inside */
  get apk() { return !!this.info && this.info.shell > SHELL; }
  get news() { return (this.info?.news ?? []).filter((n) => newer(n.v, VERSION)).flatMap((n) => n.items).slice(0, 6); }
  /** Wrapped in an object on purpose: a Capacitor plugin answers to every name, also `then`, so a promise that hands it over directly never finishes. */
  private async plugin(): Promise<{ L: typeof import('@capawesome/capacitor-live-update').LiveUpdate }> { return { L: (window as any).__lu ?? (await import('@capawesome/capacitor-live-update')).LiveUpdate }; }
  /** call once the game runs: this keeps the version that is running */
  async started() { if (!native || SHELL < 2) return; const tried = get('gots-try'); put('gots-try', ''); try { const { L } = await this.plugin(); await Promise.race([L.ready(), new Promise((r) => setTimeout(r, 8000))]); } catch (e) { console.warn('update', e); } if (tried && newer(tried.split('-')[0], VERSION)) { put('gots-bad', tried); this.undone = true; } }
  /** looks for a new version, at most every ten minutes unless asked. Says whether the question could be answered. */
  async check(ask = false): Promise<boolean> {
    if (!native || this.busy || this.state === 'loading' || this.state === 'restart') return true; if (!ask && Date.now() - this.last < 6e5) return true; this.busy = true;
    try {
      const r = await fetch(HOST + 'ota/update.json', { cache: 'no-store' }); if (!r.ok) return false; const i = (await r.json()) as Info; this.last = Date.now(); if (typeof i.version !== 'string' || !newer(i.version, VERSION) || (!ask && i.id === get('gots-bad'))) return true;
      this.info = i; this.size = 0; if (!this.apk) try { const [a, b] = await Promise.all([fetch(`${HOST}ota/${i.id}/${LIST}`), fetch('./' + LIST)]), n = (await a.json()) as Item[], have = new Set(((await b.json()) as Item[]).map((x) => x.checksum)); this.size = n.reduce((s, x) => s + (have.has(x.checksum) ? 0 : x.sizeInBytes), 0); } catch {} // the size is only for show
      this.state = 'found'; this.onchange(); return true;
    } catch { return false; } finally { this.busy = false; }
  }
  /** fetches the new files, then starts the new version */
  async install() {
    if (!this.info || this.state === 'loading' || this.state === 'restart') return; if (this.apk) { window.open(APK, '_blank'); return; }
    const id = this.info.id; this.state = 'loading'; this.part = 0; this.onchange(); let l: { remove(): Promise<void> } | null = null;
    try {
      const { L } = await this.plugin(); l = await L.addListener('downloadBundleProgress', (e) => { const p = Math.max(0, Math.min(1, e.downloadedBytes / Math.max(1, e.totalBytes))); if (p >= this.part) { this.part = p; this.onchange(); } });
      const { bundleIds } = await L.getDownloadedBundles(); if (!bundleIds.includes(id)) await L.downloadBundle({ artifactType: 'manifest', bundleId: id, url: `${HOST}api/file?b=${encodeURIComponent(id)}` });
      await L.setNextBundle({ bundleId: id }); this.part = 1; this.state = 'restart'; this.onchange(); put('gots-try', id); await new Promise((r) => setTimeout(r, 700)); await L.reload();
    } catch (e) { console.warn('update', e); put('gots-try', ''); this.state = 'failed'; this.last = 0; this.onchange(); } finally { void l?.remove(); }
  }
}
