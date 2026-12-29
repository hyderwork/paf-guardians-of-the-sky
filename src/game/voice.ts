import type { Sound } from '../audio/audio';
import { ICE } from './link';
import { player, relayReady, tap } from './relay';

export type VoiceState = 'off' | 'asking' | 'wait' | 'on' | 'failed';
interface Pal {
  id: number; pc: RTCPeerConnection | null; tx: RTCRtpSender | null; el: HTMLAudioElement | null; out: GainNode | null; an: AnalyserNode | null; nodes: AudioNode[];
  /** has a microphone on */ on: boolean; muted: boolean; failed: boolean; retry: any; lastOffer: number; sid: number;
  /** plays the sound that comes through the match link */ box: ReturnType<typeof player> | null; /** when the last of it arrived */ heard: number; ran: AnalyserNode | null; rout: GainNode | null;
}
/**
 * Voice chat between everybody in a room. The sound goes straight from browser to browser, one connection for each pair; until that connection
 * stands, and for good where a network blocks it, the sound travels through the match link instead (relay.ts). In every pair the lower player id makes the offer. Turning a microphone on or off, or leaving the enemy out,
 * never renegotiates: it only swaps the track for silence.
 */
export class Voice {
  /** between strangers all sound goes through the match link, so nobody learns the internet address of the others */ shy = false;
  state: VoiceState = 'off'; open = false; muted = false; me = 0;
  private pals = new Map<number, Pal>(); private mic: MediaStream | null = null; private src: AudioNode | null = null; private an: AnalyserNode | null = null; private data = new Uint8Array(256); private left = false;
  onchange: () => void = () => {}; onwant: (id: number) => void = () => {};
  /** may this pilot hear me and may I hear them? (team channel) */
  private rule: (id: number) => boolean = () => true;
  constructor(private snd: Sound, private send: (d: any, to?: number) => void, private pass: (d: string, to: number[]) => void) {}
  private untap: (() => void) | null = null; private relay = false;
  /** can be heard one way or the other */ private reach(p: Pal | undefined) { return this.linked(p) || (!!p && this.relay && (p.on || performance.now() - p.heard < 4000)); }
  static get able() { return typeof navigator.mediaDevices?.getUserMedia === 'function' && 'RTCPeerConnection' in window; }

  private linked(p: Pal | undefined) { return p?.pc?.connectionState === 'connected'; }
  /** somebody is connected, whether or not our own microphone is on */
  get joined() { return [...this.pals.values()].some((p) => this.reach(p)); }
  /** a conversation is possible now: somebody can be heard here */
  get live() { return !this.left && !this.muted && [...this.pals.values()].some((p) => p.on && !p.muted && this.reach(p) && this.rule(p.id)); }
  /** another pilot has a microphone on */
  get peerOn() { return [...this.pals.values()].some((p) => p.on); }
  pal(id: number) { const p = this.pals.get(id); return { on: !!p?.on, linked: this.reach(p), direct: this.linked(p), muted: !!p?.muted, failed: !!p?.failed && !this.relay }; }
  get count() { return [...this.pals.values()].filter((p) => p.on && this.reach(p)).length; }
  private refresh() {
    if (this.state !== 'asking') { const l = [...this.pals.values()].filter((p) => p.on); this.state = !this.mic ? 'off' : this.joined ? 'on' : l.length && !this.relay && l.every((p) => p.failed) ? 'failed' : 'wait'; }
    this.onchange();
  }
  /** a new match link: forget the last partners */
  reset() { if (this.mic || this.pals.size) this.stop(); this.left = this.muted = false; this.pals.clear(); }

  /** who is in the room now, without computer pilots */
  roster(ids: number[]) {
    for (const [id, p] of this.pals) if (!ids.includes(id)) { this.drop(p); this.unbox(p); this.pals.delete(id); }
    for (const id of ids) if (id !== this.me && !this.pals.has(id)) { this.pals.set(id, { id, pc: null, tx: null, el: null, out: null, an: null, nodes: [], on: false, muted: false, failed: false, retry: 0, lastOffer: -1e9, sid: 0, box: null, heard: -1e9, ran: null, rout: null }); if (this.mic) this.send({ k: 'hi', on: 1 }, id); }
  }
  channel(rule: (id: number) => boolean) { this.rule = rule; for (const p of this.pals.values()) this.apply(p); }
  private track(p: Pal) { return this.rule(p.id) ? this.mic?.getAudioTracks()[0] ?? null : null; }
  private apply(p: Pal) { const t = this.track(p); if (p.tx && p.tx.track !== t) void p.tx.replaceTrack(t).catch(() => {}); const g = this.muted || p.muted || !this.rule(p.id) ? 0 : 1; if (p.out) p.out.gain.value = g; if (p.rout) p.rout.gain.value = g; }

  /** ask for the microphone and join */
  async start(): Promise<string> {
    if (!Voice.able) return 'This browser has no microphone access'; if (this.mic) return ''; this.state = 'asking'; this.onchange(); let mic: MediaStream;
    try { mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); } catch (e: any) { this.state = 'off'; this.onchange(); return e?.name === 'NotAllowedError' ? 'Microphone not allowed. Allow it in the browser settings, then try again' : 'No microphone found'; }
    if ((this.state as VoiceState) !== 'asking') { mic.getTracks().forEach((t) => t.stop()); return ''; } /* left the room while the browser was asking */ this.mic = mic; this.left = false; this.state = 'wait'; this.snd.unlock(); const c = this.snd.ctx!; this.an = c.createAnalyser(); this.an.fftSize = 256; const s = c.createMediaStreamSource(this.mic); s.connect(this.an); this.src = s;
    void tap(c, s, (d) => { const to = [...this.pals.values()].filter((p) => !this.linked(p) && this.rule(p.id)).map((p) => p.id); if (to.length && this.open) this.pass(d, to); }).then((u) => { if (this.src !== s) { u?.(); return; } this.untap = u; this.relay = !!u; this.refresh(); });
    this.talk(this.open); this.send({ k: 'hi', on: 1 });
    for (const p of this.pals.values()) { this.apply(p); if (!p.pc && !this.shy) this.begin(p); } this.refresh(); return '';
  }
  /** leave voice chat and release the microphone */
  stop(tell = true) { if (tell && this.state !== 'off') this.send({ k: 'bye' }); this.mic?.getTracks().forEach((t) => t.stop()); this.mic = null; this.open = false; this.left = true; this.untap?.(); this.untap = null; this.src?.disconnect(); this.src = null; for (const p of this.pals.values()) { this.drop(p); this.unbox(p); } this.state = 'off'; this.onchange(); }
  private drop(p: Pal) { clearTimeout(p.retry); p.pc?.close(); p.pc = null; p.tx = null; p.an = null; p.failed = false; if (p.el) { p.el.srcObject = null; p.el = null; } p.out?.disconnect(); p.out = null; for (const n of p.nodes) n.disconnect(); p.nodes = []; }
  private unbox(p: Pal) { p.box?.node.disconnect(); p.box = null; p.ran?.disconnect(); p.ran = null; p.rout?.disconnect(); p.rout = null; }
  /** a piece of sound that came through the match link */
  async heard(from: number, d: unknown) {
    const p = this.pals.get(from), c = this.snd.ctx; if (!p || !c || this.left || typeof d !== 'string') return; const quiet = performance.now() - p.heard > 4000; p.heard = performance.now(); if (this.linked(p) && !p.box) return;
    if (!p.box) { if (!(await relayReady(c))) return; if (!p.box) { p.box = player(c); p.rout = c.createGain(); p.ran = c.createAnalyser(); p.ran.fftSize = 256; this.radio(p.box.node, p.rout, p.ran); this.apply(p); this.relay = true; } } p.box.push(d); if (quiet) this.refresh();
  }
  /** evens out loud and quiet speakers and takes away rumble and hiss */
  private radio(s: AudioNode, out: GainNode, an: AnalyserNode): AudioNode[] { const c = this.snd.ctx!, h = c.createBiquadFilter(), l = c.createBiquadFilter(), k = c.createDynamicsCompressor(); h.type = 'highpass'; h.frequency.value = 150; l.type = 'lowpass'; l.frequency.value = 7000; k.threshold.value = -30; k.ratio.value = 6; s.connect(h); h.connect(l); l.connect(k); k.connect(out); k.connect(an); out.connect(this.snd.palOut()); return [s, h, l, k]; }
  /** plays your own microphone back to you after a moment, through the same path as in a match. Returns a level meter, or an error text. */
  async test(): Promise<string | { level(): number; stop(): void }> {
    if (!Voice.able) return 'This browser has no microphone access'; let m: MediaStream; try { m = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); } catch (e: any) { return e?.name === 'NotAllowedError' ? 'Microphone not allowed. Allow it in the settings of your phone or browser, then try again' : 'No microphone found'; }
    this.snd.unlock(); const c = this.snd.ctx!; await c.resume(); const s = c.createMediaStreamSource(m), a = c.createAnalyser(), g = c.createGain(), b = c.createAnalyser(); a.fftSize = b.fftSize = 256; s.connect(a); const ok = await relayReady(c), box = ok ? player(c) : null; let ns: AudioNode[] = []; if (box) ns = this.radio(box.node, g, b); const u = box ? await tap(c, s, (d) => setTimeout(() => box.push(d), 900)) : null;
    return { level: () => this.level(a), stop: () => { u?.(); s.disconnect(); m.getTracks().forEach((t) => t.stop()); for (const n of ns) n.disconnect(); g.disconnect(); } };
  }
  talk(on: boolean) { this.open = on; this.mic?.getAudioTracks().forEach((t) => (t.enabled = on)); this.onchange(); }
  /** everybody at once, or one pilot */
  mute(on: boolean, id?: number) { if (id === undefined) this.muted = on; else { const p = this.pals.get(id); if (p) p.muted = on; } for (const p of this.pals.values()) this.apply(p); this.onchange(); }
  private level(a: AnalyserNode | null) { if (!a) return 0; a.getByteTimeDomainData(this.data); let m = 0; for (const v of this.data) m = Math.max(m, Math.abs(v - 128)); return m / 128; }
  /** pilots that can be heard this instant, loudest first */
  talkers(): { id: number; v: number }[] { if (this.muted) return []; return [...this.pals.values()].filter((p) => this.reach(p) && !p.muted && this.rule(p.id)).map((p) => ({ id: p.id, v: Math.max(this.level(p.an), this.level(p.ran)) })).filter((q) => q.v > 0.05).sort((a, b) => b.v - a.v); }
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
      if (d?.k === 'hi') { const has = d.on > 0, first = has && !p.on; p.on = has; if (first && !this.mic && !this.left && this.rule(from)) this.onwant(from); if (d.on === 1) this.send({ k: 'hi', on: this.mic ? 2 : 0 }, from); if (!this.shy && !this.linked(p) && !this.left && this.offerer(p) && (has || this.mic) && performance.now() - p.lastOffer > 3000) void this.offer(p); this.refresh(); }
      else if (d?.k !== 'bye' && this.shy) return;
      else if (d?.k === 'call') { if (!this.linked(p) && !this.left) void this.offer(p); }
      else if (d?.k === 'offer' && typeof d.sdp === 'string') { if (this.left) return; const pc = this.make(p); await pc.setRemoteDescription({ type: 'offer', sdp: d.sdp }); const tr = pc.getTransceivers()[0]; if (tr) { tr.direction = 'sendrecv'; p.tx = tr.sender; await tr.sender.replaceTrack(this.track(p)); } await pc.setLocalDescription(await pc.createAnswer()); const sdp = await this.gathered(pc); if (pc === p.pc) this.send({ k: 'answer', sdp, id: d.id }, from); }
      else if (d?.k === 'answer' && typeof d.sdp === 'string' && d.id === p.sid && p.pc?.signalingState === 'have-local-offer') await p.pc.setRemoteDescription({ type: 'answer', sdp: d.sdp });
      else if (d?.k === 'bye') { p.on = false; p.heard = -1e9; this.drop(p); this.unbox(p); this.refresh(); }
    } catch (e) { console.warn('voice', e); }
  }
  private play(p: Pal, st: MediaStream) {
    this.snd.unlock(); const c = this.snd.ctx; if (!c) return; p.el = new Audio(); p.el.srcObject = st; p.el.muted = true; void p.el.play().catch(() => {}); /* Chrome only delivers remote sound to the mixer while an element holds the stream */
    p.out = c.createGain(); p.an = c.createAnalyser(); p.an.fftSize = 256; p.nodes.push(...this.radio(c.createMediaStreamSource(st), p.out, p.an)); this.apply(p);
  }
}
