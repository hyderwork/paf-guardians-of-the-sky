// Voice through the match link, for the many mobile networks that block direct sound between two phones.
// Telephone-like sound (12 kHz, 4 bits a sample, about 6 kB a second) and only while somebody speaks.

const RATE = 12000, CHUNK = 720; // 60 ms
const CODE = `const RATE=${RATE},CHUNK=${CHUNK};
class Tap extends AudioWorkletProcessor{constructor(){super();this.r=sampleRate/RATE;this.p=0;this.a=0;this.n=0;this.l=0;this.b=new Float32Array(CHUNK);this.i=0}
process(I){const c=I[0][0];if(!c)return true;for(let k=0;k<c.length;k++){this.l+=(c[k]-this.l)*.55;this.a+=this.l;this.n++;this.p++;if(this.p>=this.r){this.p-=this.r;this.b[this.i++]=this.a/this.n;this.a=this.n=0;if(this.i===CHUNK){this.port.postMessage(this.b);this.i=0}}}return true}}
class Out extends AudioWorkletProcessor{constructor(){super();this.q=new Float32Array(24000);this.w=0;this.r=0;this.on=false;this.g=0;this.s=RATE/sampleRate;this.port.onmessage=e=>{const d=e.data;for(let i=0;i<d.length;i++)this.q[(this.w+i)%24000]=d[i];this.w+=d.length;if(this.w-this.r>8400)this.r=this.w-2160}}
process(I,O){const o=O[0][0],have=this.w-this.r;if(!this.on&&have>=1560)this.on=true;for(let k=0;k<o.length;k++){let v=0;const left=this.w-this.r;if(this.on&&left<2)this.on=false;this.g+=((this.on&&left>90?1:0)-this.g)*.02;if(this.on||(this.g>.001&&left>=2)){const i=Math.floor(this.r),f=this.r-i;v=this.q[i%24000]*(1-f)+this.q[(i+1)%24000]*f;this.r+=this.s}o[k]=v*this.g}for(let c=1;c<O[0].length;c++)O[0][c].set(o);return true}}
registerProcessor('gots-tap',Tap);registerProcessor('gots-out',Out);`;

const ready = new WeakMap<BaseAudioContext, Promise<boolean>>();
/** loads the two small audio programs once for each audio context */
export function relayReady(c: AudioContext): Promise<boolean> {
  let p = ready.get(c); if (!p) { p = (async () => { try { if (!c.audioWorklet) return false; const u = URL.createObjectURL(new Blob([CODE], { type: 'text/javascript' })); await c.audioWorklet.addModule(u); URL.revokeObjectURL(u); return true; } catch (e) { console.warn('voice relay', e); return false; } })(); ready.set(c, p); } return p;
}

// ---- IMA ADPCM; every packet carries its own starting state, so a lost one does no lasting harm
const IDX = [-1, -1, -1, -1, 2, 4, 6, 8], STEP = Array.from({ length: 89 }, () => 0); { let s = 7; for (let i = 0; i < 89; i++) { STEP[i] = Math.min(32767, Math.round(s)); s = Math.max(s + 1, s * 1.1); } }
export class Encoder {
  private p = 0; private i = 0;
  encode(x: Float32Array): string {
    const o = new Uint8Array(3 + Math.ceil(x.length / 2)); o[0] = this.p & 255; o[1] = (this.p >> 8) & 255; o[2] = this.i;
    for (let k = 0; k < x.length; k++) { const s = STEP[this.i]; let d = Math.max(-32768, Math.min(32767, Math.round(x[k] * 32767))) - this.p, c = 0; if (d < 0) { c = 8; d = -d; } c |= Math.min(7, Math.floor((d * 4) / s)); this.p = next(this.p, s, c); this.i = Math.max(0, Math.min(88, this.i + IDX[c & 7])); o[3 + (k >> 1)] |= k & 1 ? c << 4 : c; }
    let t = ''; for (const b of o) t += String.fromCharCode(b); return btoa(t);
  }
}
function next(p: number, s: number, c: number) { const d = ((2 * (c & 7) + 1) * s) >> 3; return Math.max(-32768, Math.min(32767, c & 8 ? p - d : p + d)); }
export function decode(t: string): Float32Array | null {
  let b: string; try { b = atob(t); } catch { return null; } if (b.length < 4) return null; let p = ((b.charCodeAt(0) | (b.charCodeAt(1) << 8)) << 16) >> 16, i = Math.min(88, b.charCodeAt(2)); const x = new Float32Array((b.length - 3) * 2);
  for (let k = 0; k < x.length; k++) { const y = b.charCodeAt(3 + (k >> 1)), c = k & 1 ? y >> 4 : y & 15; p = next(p, STEP[i], c); i = Math.max(0, Math.min(88, i + IDX[c & 7])); x[k] = p / 32768; } return x;
}

/** listens to a microphone and hands over packets while there is a voice in it */
export async function tap(c: AudioContext, src: AudioNode, out: (d: string) => void): Promise<(() => void) | null> {
  if (!(await relayReady(c))) return null; const n = new AudioWorkletNode(c, 'gots-tap', { numberOfOutputs: 1, channelCount: 1, channelCountMode: 'explicit' }), quiet = c.createGain(), e = new Encoder(); quiet.gain.value = 0; let hold = 0, prev: Float32Array | null = null;
  n.port.onmessage = (m) => { const x = m.data as Float32Array; let top = 0; for (const v of x) top = Math.max(top, Math.abs(v)); const was = hold > 0; if (top > 0.012) hold = 9; else if (hold > 0) hold--; if (hold > 0) { if (!was && prev) out(e.encode(prev)); /* the first syllable */ out(e.encode(x)); } prev = x; };
  src.connect(n); n.connect(quiet); quiet.connect(c.destination); return () => { n.port.onmessage = null; try { src.disconnect(n); } catch {} n.disconnect(); quiet.disconnect(); };
}
/** plays packets smoothly although they arrive unevenly */
export function player(c: AudioContext): { node: AudioWorkletNode; push(d: string): void } { const node = new AudioWorkletNode(c, 'gots-out', { numberOfInputs: 0, outputChannelCount: [1] }); return { node, push: (d) => { const x = decode(d); if (x) node.port.postMessage(x, [x.buffer]); } }; }
