import type { Prefs } from '../game/settings';
import type { Sound } from './audio';
import { LINES, PARTS, WHO } from './lines';
import { Names, type NameVoice } from './names';

/** warnings that save your life are still spoken during a voice chat */
const URGENT = new Set(['by_missile', 'by_pull', 'by_fire']);
interface Call { ids: string[]; pri: number; until: number; pan: number; who: string }
/**
 * One radio frequency and one cockpit warning voice. Calls wait their turn, go stale if they wait too long,
 * and an urgent call cuts off small talk. Clips are fetched when first needed.
 */
export class Radio {
  private buf = new Map<string, Promise<AudioBuffer | null>>(); private q: Call[] = []; private busy: { pri: number; end: number; stop: () => void } | null = null; private bettyEnd = 0; private cd = new Map<string, number>(); private token = 0; onSub: (who: string, text: string, sec: number) => void = () => {};
  /** the callsign this player chose; the radio calls them by it as soon as the voice for it is here */
  me = ''; readonly names: Names;
  /** friends are talking on voice chat: the recorded voices keep quiet and their calls are only written on the screen */
  private mute = false; private wrote = { end: 0, pri: 0 };
  quiet(on: boolean) { if (on === this.mute) return; this.mute = on; if (on) { this.q = []; this.busy?.stop(); this.busy = null; this.token++; this.snd.dipEnd(); } }
  private write(c: Call) { const t = this.now, p = c.pri; if (p < 2 || (t < this.wrote.end && p <= this.wrote.pri)) return; const l = this.line(c), sec = 1.6 + l.text.length * 0.035; this.wrote = { end: t + sec, pri: p }; this.onSub(l.who, l.text, sec); }
  constructor(private snd: Sound, private prefs: Prefs) { this.names = new Names(snd); }
  /** gets the names ready: yours in every voice, the others for the controller */
  crew(me: string, others: string[]) { this.me = me; if (!this.prefs.sayName || this.prefs.radio <= 0) return; this.names.want(me, ['tower', 'gci', 'pilot']); for (const n of others) this.names.want(n, ['gci']); }
  /** the pieces of a call with the names in place, or null while a name is missing */
  private split(id: string, who: string): (string | AudioBuffer)[] | null { const p = PARTS[id]; if (!p || !this.prefs.sayName) return null; const v = LINES[id][0] as NameVoice, o: (string | AudioBuffer)[] = []; for (const x of p) { if (x[0] !== '@') { o.push(x); continue; } const b = this.names.get(x.startsWith('@me') ? this.me : who, v, x.endsWith('.')); if (!b) return null; o.push(b); } return o; }
  /** can this call be made with these names right now? */
  can(id: string, who = '') { return !!this.split(id, who); }
  private get now() { return this.snd.ctx?.currentTime ?? 0; }
  private get(id: string) { let p = this.buf.get(id); if (!p) { p = this.snd.fetchBuffer(`./vox/${id}.mp3`); this.buf.set(id, p); void p.then((b) => { if (!b) this.buf.delete(id); }); } return p; }
  /** warm up the lines that must not be late */
  preload(ids: string[]) { if (!this.snd.ctx || this.prefs.radio <= 0) return; void this.get('rk_on'); void this.get('rk_off'); ids.flatMap((id) => (this.prefs.sayName && PARTS[id] ? [...PARTS[id].filter((x) => x[0] !== '@'), ...(PARTS[id].some((x) => x.startsWith('@who')) ? [] : [id])] : [id])).forEach((id, i) => setTimeout(() => void this.get(id), 90 * i)); }
  /** true once per `sec` seconds for this key */
  every(key: string, sec: number) { const t = this.now; if (!this.snd.ctx || (this.cd.get(key) ?? -1e9) > t) return false; this.cd.set(key, t + sec); return true; }
  hush(key: string, sec: number) { this.cd.set(key, this.now + sec); }
  say(ids: string | string[], pri = 1, wait = 4, pan = 0, who = '') { if (!this.snd.ctx || this.prefs.radio <= 0 || (this.prefs.chatter === 1 && pri < 2)) return; const l = typeof ids === 'string' ? [ids] : ids; if (this.mute) { this.write({ ids: l, pri, until: 0, pan, who }); return; } this.q.push({ ids: l, pri, until: this.now + wait, pan, who }); this.q.sort((a, b) => b.pri - a.pri); if (this.q.length > 5) this.q.length = 5; if (this.busy && pri >= this.busy.pri + 2) this.busy.stop(); this.pump(); }
  /** the aircraft's own warning voice: speaks at once, over the radio if need be */
  async betty(id: string, sec: number) { if (!this.every('b:' + id, sec) || this.prefs.radio <= 0 || this.now < this.bettyEnd) return; if (this.mute && !URGENT.has(id)) { this.onSub('', LINES[id][1], 1.8); return; } this.bettyEnd = this.now + 0.4; const b = await this.get(id); if (!b) return; this.bettyEnd = this.now + b.duration + 0.15; this.snd.dipFor(b.duration); this.snd.voice(b, 0, 0.95, false); this.onSub('', LINES[id][1], b.duration + 0.4); }
  clear() { this.q = []; this.snd.dipEnd(); this.busy?.stop(); this.busy = null; this.cd.clear(); }
  private line(c: Call, cut = c.ids.map((i) => this.split(i, c.who))) { const by = LINES[c.ids[0]]?.[0]; return { who: by === 'pilot' && this.prefs.sayName && this.me ? this.me : WHO[by] ?? '', text: c.ids.map((i, k) => { const t = LINES[i]?.[1] ?? ''; return cut[k] ? t.replaceAll('Thunder One', this.me).replaceAll('{who}', c.who.replace(/ \(AI\)$/, '')) : t; }).join(' ') }; }
  private async pump() {
    if (this.busy && this.now < this.busy.end) return; const t = this.now; this.q = this.q.filter((c) => c.until > t); const c = this.q.shift(); if (!c) return; const my = ++this.token; this.busy = { pri: c.pri, end: t + 6, stop: () => {} };
    const cut = c.ids.map((i) => this.split(i, c.who)), bits = c.ids.flatMap((i, k) => cut[k] ?? [i]), isName = bits.map((b) => typeof b !== 'string');
    const [on, off, ...bs] = await Promise.all([this.get('rk_on'), this.get('rk_off'), ...bits.map((i) => (typeof i === 'string' ? this.get(i) : i))]); if (my !== this.token) return; const ok = bs.flatMap((b, i) => (b ? [{ b, name: isName[i] }] : [])); if (!ok.length || !this.snd.ctx) { this.busy = null; void this.pump(); return; }
    let at = 0; const stops: (() => void)[] = [], add = (b: AudioBuffer | null, v: number, gap: number) => { if (b) { stops.push(this.snd.voice(b, at, v, true, c.pan)); at += b.duration + gap; } }, own = LINES[c.ids[0]]?.[0] === 'pilot'; add(on, own ? 0.35 : 0.5, -0.02); ok.forEach(({ b, name }, i) => add(b, own ? 0.85 : 1, i === ok.length - 1 ? 0 : name ? 0.05 : ok[i + 1].name ? 0.01 : -0.02)); add(off, own ? 0.3 : 0.55, 0);
    this.snd.dipFor(at); const l = this.line(c, cut); this.onSub(l.who, l.text, at + 0.5); const end = this.now + at; this.busy = { pri: c.pri, end, stop: () => { stops.forEach((s) => s()); this.snd.dipEnd(); if (this.token === my) { this.busy = null; } } };
    setTimeout(() => { if (this.token === my) { this.busy = null; void this.pump(); } }, at * 1000 + 180);
  }
}
