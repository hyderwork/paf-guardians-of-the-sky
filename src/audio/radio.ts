import type { Prefs } from '../game/settings';
import type { Sound } from './audio';
import { LINES, WHO } from './lines';

interface Call { ids: string[]; pri: number; until: number; pan: number }
/**
 * One radio frequency and one cockpit warning voice. Calls wait their turn, go stale if they wait too long,
 * and an urgent call cuts off small talk. Clips are fetched when first needed.
 */
export class Radio {
  private buf = new Map<string, Promise<AudioBuffer | null>>(); private q: Call[] = []; private busy: { pri: number; end: number; stop: () => void } | null = null; private bettyEnd = 0; private cd = new Map<string, number>(); private token = 0; onSub: (who: string, text: string, sec: number) => void = () => {};
  constructor(private snd: Sound, private prefs: Prefs) {}
  private get now() { return this.snd.ctx?.currentTime ?? 0; }
  private get(id: string) { let p = this.buf.get(id); if (!p) { p = this.snd.fetchBuffer(`./vox/${id}.mp3`); this.buf.set(id, p); void p.then((b) => { if (!b) this.buf.delete(id); }); } return p; }
  /** warm up the lines that must not be late */
  preload(ids: string[]) { if (!this.snd.ctx || this.prefs.radio <= 0) return; void this.get('rk_on'); void this.get('rk_off'); ids.forEach((id, i) => setTimeout(() => void this.get(id), 120 * i)); }
  /** true once per `sec` seconds for this key */
  every(key: string, sec: number) { const t = this.now; if (!this.snd.ctx || (this.cd.get(key) ?? -1e9) > t) return false; this.cd.set(key, t + sec); return true; }
  hush(key: string, sec: number) { this.cd.set(key, this.now + sec); }
  say(ids: string | string[], pri = 1, wait = 4, pan = 0) { if (!this.snd.ctx || this.prefs.radio <= 0 || (this.prefs.chatter === 1 && pri < 2)) return; const l = typeof ids === 'string' ? [ids] : ids; this.q.push({ ids: l, pri, until: this.now + wait, pan }); this.q.sort((a, b) => b.pri - a.pri); if (this.q.length > 5) this.q.length = 5; if (this.busy && pri >= this.busy.pri + 2) this.busy.stop(); this.pump(); }
  /** the aircraft's own warning voice: speaks at once, over the radio if need be */
  async betty(id: string, sec: number) { if (!this.every('b:' + id, sec) || this.prefs.radio <= 0 || this.now < this.bettyEnd) return; this.bettyEnd = this.now + 0.4; const b = await this.get(id); if (!b) return; this.bettyEnd = this.now + b.duration + 0.15; this.snd.voice(b, 0, 0.95, false); this.onSub('', LINES[id][1], b.duration + 0.4); }
  clear() { this.q = []; this.busy?.stop(); this.busy = null; this.cd.clear(); }
  private async pump() {
    if (this.busy && this.now < this.busy.end) return; const t = this.now; this.q = this.q.filter((c) => c.until > t); const c = this.q.shift(); if (!c) return; const my = ++this.token; this.busy = { pri: c.pri, end: t + 6, stop: () => {} };
    const [on, off, ...bs] = await Promise.all([this.get('rk_on'), this.get('rk_off'), ...c.ids.map((i) => this.get(i))]); if (my !== this.token) return; const ok = bs.filter(Boolean) as AudioBuffer[]; if (!ok.length || !this.snd.ctx) { this.busy = null; void this.pump(); return; }
    let at = 0; const stops: (() => void)[] = [], add = (b: AudioBuffer | null, v: number, gap: number) => { if (b) { stops.push(this.snd.voice(b, at, v, true, c.pan)); at += b.duration + gap; } }, own = LINES[c.ids[0]]?.[0] === 'pilot'; add(on, own ? 0.35 : 0.5, -0.02); for (const b of ok) add(b, own ? 0.85 : 1, ok.length > 1 ? -0.02 : 0); add(off, own ? 0.3 : 0.55, 0);
    this.snd.dipFor(at); const line = c.ids.map((i) => LINES[i]?.[1] ?? '').join(' '); this.onSub(WHO[LINES[c.ids[0]]?.[0]] ?? '', line, at + 0.5); const end = this.now + at; this.busy = { pri: c.pri, end, stop: () => { stops.forEach((s) => s()); if (this.token === my) { this.busy = null; } } };
    setTimeout(() => { if (this.token === my) { this.busy = null; void this.pump(); } }, at * 1000 + 180);
  }
}
