import type { Sound } from '../audio/audio';
import { ICE } from './link';

export type VoiceState = 'off' | 'asking' | 'wait' | 'on' | 'failed';
interface Pal {
  id: number; pc: RTCPeerConnection | null; tx: RTCRtpSender | null; el: HTMLAudioElement | null; out: GainNode | null; an: AnalyserNode | null; nodes: AudioNode[];
  /** has a microphone on */ on: boolean; muted: boolean; failed: boolean; retry: any; lastOffer: number; sid: number;
}
/**
 * Voice chat between everybody in a room. The match link only carries the short set-up messages; the sound goes straight from browser to browser,
 * one connection for each pair. In every pair the lower player id makes the offer. Turning a microphone on or off, or leaving the enemy out,
 * never renegotiates: it only swaps the track for silence.
 */
export class Voice {
  state: VoiceState = 'off'; open = false; muted = false; me = 0;
  private pals = new Map<number, Pal>(); private mic: MediaStream | null = null; private src: AudioNode | null = null; private an: AnalyserNode | null = null; private data = new Uint8Array(256); private left = false;
  onchange: () => void = () => {}; onwant: (id: number) => void = () => {};
  /** may this pilot hear me and may I hear them? (team channel) */
  private rule: (id: number) => boolean = () => true;
  constructor(private snd: Sound, private send: (d: any, to?: number) => void) {}
  static get able() { return typeof navigator.mediaDevices?.getUserMedia === 'function' && 'RTCPeerConnection' in window; }

  private linked(p: Pal | undefined) { return p?.pc?.connectionState === 'connected'; }
  /** somebody is connected, whether or not our own microphone is on */
  get joined() { return [...this.pals.values()].some((p) => this.linked(p)); }
  /** another pilot has a microphone on */
  get peerOn() { return [...this.pals.values()].some((p) => p.on); }
  pal(id: number) { const p = this.pals.get(id); return { on: !!p?.on, linked: this.linked(p), muted: !!p?.muted, failed: !!p?.failed }; }
  get count() { return [...this.pals.values()].filter((p) => p.on && this.linked(p)).length; }
  private refresh() {
    if (this.state !== 'asking') { const l = [...this.pals.values()].filter((p) => p.on); this.state = !this.mic ? 'off' : this.joined ? 'on' : l.length && l.every((p) => p.failed) ? 'failed' : 'wait'; }
    this.onchange();
  }
  /** a new match link: forget the last partners */
  reset() { if (this.mic || this.pals.size) this.stop(); this.left = this.muted = false; this.pals.clear(); }

  /** who is in the room now, without computer pilots */
  roster(ids: number[]) {
    for (const [id, p] of this.pals) if (!ids.includes(id)) { this.drop(p); this.pals.delete(id); }
    for (const id of ids) if (id !== this.me && !this.pals.has(id)) { this.pals.set(id, { id, pc: null, tx: null, el: null, out: null, an: null, nodes: [], on: false, muted: false, failed: false, retry: 0, lastOffer: -1e9, sid: 0 }); if (this.mic) this.send({ k: 'hi', on: 1 }, id); }
  }
  channel(rule: (id: number) => boolean) { this.rule = rule; for (const p of this.pals.values()) this.apply(p); }
  private track(p: Pal) { return this.rule(p.id) ? this.mic?.getAudioTracks()[0] ?? null : null; }
  private apply(p: Pal) { const t = this.track(p); if (p.tx && p.tx.track !== t) void p.tx.replaceTrack(t).catch(() => {}); if (p.out) p.out.gain.value = this.muted || p.muted || !this.rule(p.id) ? 0 : 1; }

  /** ask for the microphone and join */
  async start(): Promise<string> {
    if (!Voice.able) return 'This browser has no microphone access'; if (this.mic) return ''; this.state = 'asking'; this.onchange(); let mic: MediaStream;
    try { mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); } catch (e: any) { this.state = 'off'; this.onchange(); return e?.name === 'NotAllowedError' ? 'Microphone not allowed. Allow it in the browser settings, then try again' : 'No microphone found'; }
    if ((this.state as VoiceState) !== 'asking') { mic.getTracks().forEach((t) => t.stop()); return ''; } /* left the room while the browser was asking */ this.mic = mic; this.left = false; this.state = 'wait'; this.snd.unlock(); const c = this.snd.ctx!; this.an = c.createAnalyser(); this.an.fftSize = 256; const s = c.createMediaStreamSource(this.mic); s.connect(this.an); this.src = s; this.talk(this.open); this.send({ k: 'hi', on: 1 });
    for (const p of this.pals.values()) { this.apply(p); if (!p.pc) this.begin(p); } this.refresh(); return '';
  }
  /** leave voice chat and release the microphone */
  stop(tell = true) { if (tell && this.state !== 'off') this.send({ k: 'bye' }); this.mic?.getTracks().forEach((t) => t.stop()); this.mic = null; this.open = false; this.left = true; this.src?.disconnect(); this.src = null; for (const p of this.pals.values()) this.drop(p); this.state = 'off'; this.onchange(); }
  private drop(p: Pal) { clearTimeout(p.retry); p.pc?.close(); p.pc = null; p.tx = null; p.an = null; p.failed = false; if (p.el) { p.el.srcObject = null; p.el = null; } p.out?.disconnect(); p.out = null; for (const n of p.nodes) n.disconnect(); p.nodes = []; }
  talk(on: boolean) { this.open = on; this.mic?.getAudioTracks().forEach((t) => (t.enabled = on)); this.onchange(); }
  /** everybody at once, or one pilot */
  mute(on: boolean, id?: number) { if (id === undefined) this.muted = on; else { const p = this.pals.get(id); if (p) p.muted = on; } for (const p of this.pals.values()) this.apply(p); this.onchange(); }
  private level(a: AnalyserNode | null) { if (!a) return 0; a.getByteTimeDomainData(this.data); let m = 0; for (const v of this.data) m = Math.max(m, Math.abs(v - 128)); return m / 128; }
  /** pilots that can be heard this instant, loudest first */
  talkers(): { id: number; v: number }[] { if (this.muted) return []; return [...this.pals.values()].filter((p) => this.linked(p) && !p.muted && this.rule(p.id)).map((p) => ({ id: p.id, v: this.level(p.an) })).filter((q) => q.v > 0.05).sort((a, b) => b.v - a.v); }
  get hearing() { return this.talkers()[0]?.v ?? 0; }
  get speaking() { return this.open ? this.level(this.an) : 0; }

  private offerer(p: Pal) { return this.me < p.id; }
  private make(p: Pal): RTCPeerConnection {
    const on = p.on; this.drop(p); p.on = on; const pc = new RTCPeerConnection({ iceServers: ICE.iceServers }); p.pc = pc; pc.ontrack = (e) => this.play(p, e.streams[0] ?? new MediaStream([e.track]));
    pc.onconnectionstatechange = () => { if (pc !== p.pc) return; if (pc.connectionState === 'connected') { clearTimeout(p.retry); p.failed = false; this.apply(p); } else if (pc.connectionState === 'failed') { p.failed = true; if (this.offerer(p)) this.again(p, 2500); } this.refresh(); }; return pc;
  }
  private async gathered(pc: RTCPeerConnection) { if (pc.iceGatheringState !== 'complete') await new Promise<void>((r) => { const t = setTimeout(r, 1800); pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') { clearTimeout(t); r(); } }); }); return pc.localDescription!.sdp; }
  private again(p: Pal, ms: number) { clearTimeout(p.retry); p.retry = setTimeout(() => { if (this.pals.get(p.id) === p && !this.linked(p) && (this.mic || p.on)) this.begin(p); }, ms); }
  private begin(p: Pal) { if (this.offerer(p)) void this.offer(p); else { this.send({ k: 'call' }, p.id); this.again(p, 6000); } }
  private async offer(p: Pal) {
    const pc = this.make(p); p.lastOffer = performance.now();
    try { const id = ++p.sid, tr = pc.addTransceiver('audio', { direction: 'sendrecv' }); p.tx = tr.sender; await tr.sender.replaceTrack(this.track(p)); await pc.setLocalDescription(await pc.createOffer()); const sdp = await this.gathered(pc); if (pc === p.pc) { this.send({ k: 'offer', sdp, id }, p.id); this.again(p, 9000); } } catch (e) { if (pc === p.pc) { console.warn('voice offer', e); this.again(p, 3000); } }
  }
  /** a set-up message from another pilot */
  async message(from: number, d: any) {
    const p = this.pals.get(from); if (!p) return;
    try {
      if (d?.k === 'hi') { const has = d.on > 0, first = has && !p.on; p.on = has; if (first && !this.mic && !this.left && this.rule(from)) this.onwant(from); if (d.on === 1) this.send({ k: 'hi', on: this.mic ? 2 : 0 }, from); if (!this.linked(p) && !this.left && this.offerer(p) && (has || this.mic) && performance.now() - p.lastOffer > 3000) void this.offer(p); this.refresh(); }
      else if (d?.k === 'call') { if (!this.linked(p) && !this.left) void this.offer(p); }
      else if (d?.k === 'offer' && typeof d.sdp === 'string') { if (this.left) return; const pc = this.make(p); await pc.setRemoteDescription({ type: 'offer', sdp: d.sdp }); const tr = pc.getTransceivers()[0]; if (tr) { tr.direction = 'sendrecv'; p.tx = tr.sender; await tr.sender.replaceTrack(this.track(p)); } await pc.setLocalDescription(await pc.createAnswer()); const sdp = await this.gathered(pc); if (pc === p.pc) this.send({ k: 'answer', sdp, id: d.id }, from); }
      else if (d?.k === 'answer' && typeof d.sdp === 'string' && d.id === p.sid && p.pc?.signalingState === 'have-local-offer') await p.pc.setRemoteDescription({ type: 'answer', sdp: d.sdp });
      else if (d?.k === 'bye') { p.on = false; this.drop(p); this.refresh(); }
    } catch (e) { console.warn('voice', e); }
  }
  /** through a light radio filter, so a friend sounds like a wingman */
  private play(p: Pal, st: MediaStream) {
    this.snd.unlock(); const c = this.snd.ctx; if (!c) return; p.el = new Audio(); p.el.srcObject = st; p.el.muted = true; void p.el.play().catch(() => {}); /* Chrome only delivers remote sound to the mixer while an element holds the stream */
    const s = c.createMediaStreamSource(st), h = c.createBiquadFilter(), l = c.createBiquadFilter(), k = c.createDynamicsCompressor(); h.type = 'highpass'; h.frequency.value = 260; l.type = 'lowpass'; l.frequency.value = 3900; k.threshold.value = -30; k.ratio.value = 6; p.out = c.createGain(); p.an = c.createAnalyser(); p.an.fftSize = 256; s.connect(h); h.connect(l); l.connect(k); k.connect(p.out); k.connect(p.an); p.out.connect(this.snd.voxOut()); p.nodes.push(s, h, l, k); this.apply(p);
  }
}
