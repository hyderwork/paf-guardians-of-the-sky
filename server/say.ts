// Speaks a player's name in the voices of the radio, so the tower can call everybody by the name they chose.
// Voice model: Kokoro-82M (Apache-2.0), the same one that recorded the fixed radio calls (scripts/build-voice.py).
import type { IncomingMessage, ServerResponse } from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spoken } from '../shared/names.js';
import { KNOWN } from './known.js';

const WHO = ['tower', 'gci', 'pilot'] as const, SPEED = { tower: 1.12, gci: 1.16, pilot: 1.2 }, SR = 24000, OUT = 16000, ROWS = 64;
type Who = (typeof WHO)[number];
const file = (n: string) => { for (const d of ['server/voice', '../server/voice', 'voice']) { const f = path.join(process.cwd(), d, n); if (fs.existsSync(f)) return f; } throw new Error(n + ' missing: run "node scripts/get-voice.mjs"'); };
let ready: Promise<{ run(tokens: number[], who: Who): Promise<Float32Array>; ipa(t: string, lang: string): Promise<string>; vocab: Record<string, number> }> | null = null;
const load = () => (ready ??= (async () => {
  const ort = await import('onnxruntime-node'), { phonemize } = await import('phonemizer'), s = await ort.InferenceSession.create(file('names.onnx'), { graphOptimizationLevel: 'all' }), raw = fs.readFileSync(file('styles.bin')), st = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length)), vocab = JSON.parse(fs.readFileSync(file('vocab.json'), 'utf8'));
  return { vocab, ipa: async (t: string, lang: string) => (await phonemize(t, lang)).join(' '), run: async (tk: number[], who: Who) => { const v = WHO.indexOf(who), o = (v * ROWS + Math.min(tk.length, ROWS - 1)) * 256, r = await s.run({ tokens: new ort.Tensor('int64', BigInt64Array.from([0, ...tk, 0].map(BigInt)), [1, tk.length + 2]), style: new ort.Tensor('float32', st.slice(o, o + 256), [1, 256]), speed: new ort.Tensor('float32', new Float32Array([SPEED[who] * 0.94]), [1]) }); return Object.values(r)[0].data as Float32Array; } };
})().catch((e) => { ready = null; throw e; }));

// ---- the sound of a radio, as in scripts/build-voice.py
function biquad(x: Float64Array, hp: boolean, f: number, q: number) { const w = (2 * Math.PI * f) / SR, c = Math.cos(w), al = Math.sin(w) / (2 * q), a0 = 1 + al, b1 = (hp ? -(1 + c) : 1 - c) / a0, b0 = Math.abs(b1) / 2, a1 = (-2 * c) / a0, a2 = (1 - al) / a0; let x1 = 0, x2 = 0, y1 = 0, y2 = 0; for (let i = 0; i < x.length; i++) { const v = x[i], y = b0 * v + b1 * x1 + b0 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = v; y2 = y1; y1 = y; x[i] = y; } }
function pole(x: Float64Array, hp: boolean, f: number) { const k = Math.tan((Math.PI * f) / SR), n = 1 / (1 + k), a = (k - 1) * n, b = hp ? n : k * n; let x1 = 0, y1 = 0; for (let i = 0; i < x.length; i++) { const v = x[i], y = b * v + (hp ? -b : b) * x1 - a * y1; x1 = v; y1 = y; x[i] = y; } }
const cut = (x: Float64Array, hp: boolean, f: number, order: 2 | 3) => { if (order === 3) { pole(x, hp, f); biquad(x, hp, f, 1); } else biquad(x, hp, f, Math.SQRT1_2); };
function radio(a: Float32Array, who: Who): Int16Array {
  let i0 = 0, i1 = a.length - 1; while (i0 < i1 && Math.abs(a[i0]) < 0.012) i0++; while (i1 > i0 && Math.abs(a[i1]) < 0.012) i1--; const x = Float64Array.from(a.subarray(Math.max(0, i0 - 360), Math.min(a.length, i1 + 900)));
  cut(x, true, 330, 3); cut(x, false, 2950, 3); const n = Math.round(0.03 * SR), e = new Float64Array(x.length + 1); for (let i = 0; i < x.length; i++) e[i + 1] = e[i] + x[i] * x[i]; const g = who === 'pilot' ? 3.4 : 2.8;
  for (let i = 0; i < x.length; i++) { const l = Math.max(0, i - (n >> 1)), r = Math.min(x.length, i + (n >> 1)), m = Math.sqrt((e[r] - e[l]) / n + 1e-7); x[i] = Math.tanh(x[i] * Math.min(9, 0.2 / Math.max(m, 0.012)) ** 0.72 * g); }
  cut(x, true, 280, 2); cut(x, false, 3400, 3); let top = 1e-6; for (const v of x) top = Math.max(top, Math.abs(v)); const h = new Float64Array(x.length); for (let i = 0; i < h.length; i++) h[i] = Math.random() * 2 - 1; cut(h, true, 600, 2); cut(h, false, 3200, 2); const hiss = who === 'pilot' ? 0.03 : 0.022;
  const N = Math.floor((x.length * OUT) / SR), o = new Int16Array(N), F = 0.006 * OUT; for (let i = 0; i < N; i++) { const p = (i * SR) / OUT, j = Math.floor(p), u = p - j, at = (y: Float64Array) => y[j] * (1 - u) + (y[j + 1] ?? 0) * u; o[i] = Math.round((at(x) / top + at(h) * hiss) * 0.86 * Math.min(1, i / F, (N - 1 - i) / F) * 32767); } return o;
}
function wav(d: Int16Array): Buffer { const b = Buffer.alloc(44 + d.length * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + d.length * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(OUT, 24); b.writeUInt32LE(OUT * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(d.length * 2, 40); Buffer.from(d.buffer, d.byteOffset, d.byteLength).copy(b, 44); return b; }

export async function sayName(name: string, who: Who, end: boolean): Promise<Buffer | null> {
  const s = spoken(name); if (!s) return null; const M = await load(), p = (await Promise.all(s.split(' ').map(async (w) => KNOWN.get(w.toLowerCase()) ?? (await M.ipa(w, who === 'pilot' ? 'en-us' : 'en-gb'))))).join(' '), t = [...p.trim().replace(/\s+/g, ' '), end ? '.' : ','].map((c) => M.vocab[c]).filter((v) => v !== undefined).slice(0, 60); if (t.length < 2) return null;
  return wav(radio(await M.run(t, who), who));
}
const memo = new Map<string, Buffer>(); let line: Promise<unknown> = Promise.resolve(), waiting = 0;
/** GET ?n=<name>&w=tower|gci|pilot&e=0|1 (e=1: the name ends the sentence). Answers are the same for ever, so every cache on the way may keep them. */
export async function sayHandler(req: IncomingMessage, res: ServerResponse) {
  const q = new URL(req.url ?? '/', 'http://x').searchParams, who = q.get('w') as Who, end = q.get('e') === '1', name = (q.get('n') ?? '').slice(0, 24); res.setHeader('access-control-allow-origin', '*'); const no = (c: number, m: string) => { res.statusCode = c; res.setHeader('cache-control', c === 400 ? 'public, max-age=86400' : 'no-store'); res.setHeader('content-type', 'text/plain'); res.end(m); };
  if (!WHO.includes(who) || !spoken(name)) return no(400, 'no such name or voice'); if (waiting > 8) return no(503, 'busy'); const key = `${who}${+end}${spoken(name)}`; let b = memo.get(key);
  if (!b) { waiting++; try { const job = line.then(() => memo.get(key) ?? sayName(name, who, end)); line = job.catch(() => {}); const r = await job; if (!r) return no(400, 'cannot say that'); b = r; memo.set(key, b); if (memo.size > 300) memo.delete(memo.keys().next().value!); } catch (e) { console.error('say', e); return no(500, 'voice is not available'); } finally { waiting--; } }
  res.statusCode = 200; res.setHeader('content-type', 'audio/wav'); res.setHeader('cache-control', 'public, max-age=31536000, s-maxage=31536000, immutable'); res.end(b);
}
