import type { Sound } from './audio';
import { spoken } from '../../shared/names';
import { SAY } from '../server';

export type NameVoice = 'tower' | 'gci' | 'pilot';
/** Player names in the voices of the radio. Each one is made once by server/say.ts and then kept on the device. */
export class Names {
  private have = new Map<string, AudioBuffer | null>(); private asked = new Map<string, number>(); private q: { key: string; url: string }[] = []; private busy = false; private off = 0;
  constructor(private snd: Sound) {}
  private key(name: string, v: NameVoice, end: boolean) { const s = spoken(name); return s ? `${v}${+end}${s}` : ''; }
  /** the clip if it is already here */
  get(name: string, v: NameVoice, end: boolean): AudioBuffer | null { return this.have.get(this.key(name, v, end)) ?? null; }
  /** fetches a name in the background, one clip at a time */
  want(name: string, voices: NameVoice[]) {
    const s = spoken(name); if (!s) return; for (const v of voices) for (const e of [false, true]) { const key = `${v}${+e}${s}`; if (this.have.has(key) || (this.asked.get(key) ?? 0) > 3 || this.q.some((x) => x.key === key)) continue; this.q.push({ key, url: `${SAY}?n=${encodeURIComponent(s)}&w=${v}&e=${+e}&r=2` }); } if (this.q.length > 60) this.q.length = 60; void this.run();
  }
  private async run() {
    if (this.busy || !this.snd.ctx || performance.now() < this.off) return; this.busy = true;
    try { while (this.q.length) { const j = this.q.shift()!; if (this.have.has(j.key)) continue; this.asked.set(j.key, (this.asked.get(j.key) ?? 0) + 1); const r = await this.load(j.url); if (r === 'later') { this.off = performance.now() + 20000; break; } this.have.set(j.key, r); if (this.have.size > 160) this.have.delete(this.have.keys().next().value!); } } finally { this.busy = false; }
  }
  private async load(url: string): Promise<AudioBuffer | null | 'later'> {
    let store: Cache | null = null, r: Response | undefined; try { store = await caches.open('gots-names-2'); r = await store.match(url); } catch {}
    try { if (!r) { const c = new AbortController(), t = setTimeout(() => c.abort(), 25000); r = await fetch(url, { signal: c.signal }); clearTimeout(t); if (r.status === 400) return null; if (!r.ok) return 'later'; try { await store?.put(url, r.clone()); } catch {} } const d = await r.arrayBuffer(), x = this.snd.ctx!; return await new Promise<AudioBuffer>((ok, no) => { x.decodeAudioData(d, ok, no)?.catch?.(() => {}); }); } catch { return 'later'; }
  }
}
