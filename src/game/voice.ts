import type { Sound } from '../audio/audio';
import { ICE } from './link';

export type VoiceState = 'off' | 'asking' | 'wait' | 'on' | 'failed';
/**
 * Voice chat for the two pilots. The match link only carries the short set-up messages; the sound goes straight from browser to browser.
 * The lower player id makes the offer. Turning your microphone on or off never renegotiates, it only swaps the track.
 */
export class Voice {
  state: VoiceState = 'off'; open = false; muted = false; peerOn = false; me = 0; private pc: RTCPeerConnection | null = null; private mic: MediaStream | null = null; private el: HTMLAudioElement | null = null; private out: GainNode | null = null; private tx: RTCRtpSender | null = null; private an: AnalyserNode | null = null; private an2: AnalyserNode | null = null; private data = new Uint8Array(256); private retry: any = 0; private other = 0; private left = false; private src: AudioNode | null = null; private lastOffer = -1e9; private sid = 0; private nodes: AudioNode[] = [];
  onchange: () => void = () => {}; onwant: () => void = () => {};
  constructor(private snd: Sound, private send: (d: any) => void) {}
  static get able() { return typeof navigator.mediaDevices?.getUserMedia === 'function' && 'RTCPeerConnection' in window; }
  private set(s: VoiceState) { this.state = s; this.onchange(); }
  /** peerOn: the other pilot has a microphone on. Until you answer you can already hear them, unless you left on purpose. */
  get joined() { return this.pc?.connectionState === 'connected'; }
  /** a new match link: forget the last partner */
  reset() { if (this.mic || this.pc) this.stop(); this.left = this.peerOn = this.muted = false; this.other = 0; }
  /** ask for the microphone and join */
  async start(): Promise<string> {
    if (!Voice.able) return 'This browser has no microphone access'; if (this.mic) return ''; this.set('asking');
    try { this.mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); } catch (e: any) { this.set('off'); return e?.name === 'NotAllowedError' ? 'Microphone not allowed. Allow it in the browser settings, then try again' : 'No microphone found'; }
    this.left = false; this.snd.unlock(); const c = this.snd.ctx!; this.an = c.createAnalyser(); this.an.fftSize = 256; const s = c.createMediaStreamSource(this.mic); s.connect(this.an); this.src = s; this.talk(this.open); this.send({ k: 'hi', on: 1 }); if (this.tx) void this.tx.replaceTrack(this.mic.getAudioTracks()[0]); this.set(this.joined ? 'on' : 'wait'); if (!this.pc) this.begin(); return '';
  }
  /** leave voice chat and release the microphone */
  stop(tell = true) { if (tell && this.state !== 'off') this.send({ k: 'bye' }); clearTimeout(this.retry); this.mic?.getTracks().forEach((t) => t.stop()); this.mic = null; this.open = false; this.left = true; this.src?.disconnect(); this.src = null; this.close(); this.set('off'); }
  private close() { this.pc?.close(); this.pc = null; this.tx = null; this.an2 = null; if (this.el) { this.el.srcObject = null; this.el = null; } this.out?.disconnect(); this.out = null; for (const n of this.nodes) n.disconnect(); this.nodes = []; }
  talk(on: boolean) { this.open = on; this.mic?.getAudioTracks().forEach((t) => (t.enabled = on)); this.onchange(); }
  mute(on: boolean) { this.muted = on; if (this.out) this.out.gain.value = on ? 0 : 1; this.onchange(); }
  private level(a: AnalyserNode | null) { if (!a) return 0; a.getByteTimeDomainData(this.data); let m = 0; for (const v of this.data) m = Math.max(m, Math.abs(v - 128)); return m / 128; }
  get hearing() { return this.joined && !this.muted ? this.level(this.an2) : 0; }
  get speaking() { return this.open ? this.level(this.an) : 0; }
  private make(): RTCPeerConnection {
    this.pc?.close(); const pc = new RTCPeerConnection({ iceServers: ICE.iceServers }); this.pc = pc; pc.ontrack = (e) => this.play(e.streams[0] ?? new MediaStream([e.track]));
    pc.onconnectionstatechange = () => { if (pc !== this.pc) return; if (pc.connectionState === 'connected') { clearTimeout(this.retry); this.set(this.mic ? 'on' : 'off'); } else if (pc.connectionState === 'failed') { this.set(this.mic ? 'failed' : 'off'); if (this.offerer) this.again(2500); } }; return pc;
  }
  private get offerer() { return this.me < this.other || !this.other; }
  private async gathered(pc: RTCPeerConnection) { if (pc.iceGatheringState !== 'complete') await new Promise<void>((r) => { const t = setTimeout(r, 1800); pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') { clearTimeout(t); r(); } }); }); return pc.localDescription!.sdp; }
  private again(ms: number) { clearTimeout(this.retry); this.retry = setTimeout(() => { if (this.pc?.connectionState !== 'connected' && (this.mic || this.peerOn)) this.begin(); }, ms); }
  private begin() { if (!this.other) return; if (this.offerer) void this.offer(); else { this.send({ k: 'call' }); this.again(6000); } }
  private async offer() { const pc = this.make(); this.lastOffer = performance.now(); try { const id = ++this.sid, tr = pc.addTransceiver('audio', { direction: 'sendrecv' }); this.tx = tr.sender; if (this.mic) await tr.sender.replaceTrack(this.mic.getAudioTracks()[0]); await pc.setLocalDescription(await pc.createOffer()); const sdp = await this.gathered(pc); if (pc === this.pc) { this.send({ k: 'offer', sdp, id }); this.again(9000); } } catch (e) { if (pc === this.pc) { console.warn('voice offer', e); this.again(3000); } } }
  /** a set-up message from the other pilot */
  async message(from: number, d: any) {
    this.other = from; try {
      if (d?.k === 'hi') { const has = d.on > 0, first = has && !this.peerOn; this.peerOn = has; if (first && !this.mic && !this.left) this.onwant(); if (d.on === 1) this.send({ k: 'hi', on: this.mic ? 2 : 0 }); if (!this.joined && !this.left && this.offerer && (has || this.mic) && performance.now() - this.lastOffer > 3000) void this.offer(); this.onchange(); }
      else if (d?.k === 'call') { if (!this.joined && !this.left) void this.offer(); }
      else if (d?.k === 'offer' && typeof d.sdp === 'string') { if (this.left) return; const pc = this.make(); await pc.setRemoteDescription({ type: 'offer', sdp: d.sdp }); const tr = pc.getTransceivers()[0]; if (tr) { tr.direction = 'sendrecv'; this.tx = tr.sender; if (this.mic) await tr.sender.replaceTrack(this.mic.getAudioTracks()[0]); } await pc.setLocalDescription(await pc.createAnswer()); const sdp = await this.gathered(pc); if (pc === this.pc) this.send({ k: 'answer', sdp, id: d.id }); }
      else if (d?.k === 'answer' && typeof d.sdp === 'string' && d.id === this.sid && this.pc?.signalingState === 'have-local-offer') await this.pc.setRemoteDescription({ type: 'answer', sdp: d.sdp });
      else if (d?.k === 'bye') { this.peerOn = false; clearTimeout(this.retry); this.close(); this.set(this.mic ? 'wait' : 'off'); }
    } catch (e) { console.warn('voice', e); }
  }
  meet(id: number) { this.other = id; }
  /** through a light radio filter, so a friend sounds like a wingman */
  private play(st: MediaStream) {
    this.snd.unlock(); const c = this.snd.ctx; if (!c) return; this.el = new Audio(); this.el.srcObject = st; this.el.muted = true; void this.el.play().catch(() => {}); /* Chrome only delivers remote sound to the mixer while an element holds the stream */
    const s = c.createMediaStreamSource(st), h = c.createBiquadFilter(), l = c.createBiquadFilter(), k = c.createDynamicsCompressor(); h.type = 'highpass'; h.frequency.value = 260; l.type = 'lowpass'; l.frequency.value = 3900; k.threshold.value = -30; k.ratio.value = 6; this.out = c.createGain(); this.out.gain.value = this.muted ? 0 : 1; this.an2 = c.createAnalyser(); this.an2.fftSize = 256; s.connect(h); h.connect(l); l.connect(k); k.connect(this.out); k.connect(this.an2); this.out.connect(this.snd.voxOut()); this.nodes.push(s, h, l, k);
  }
}
