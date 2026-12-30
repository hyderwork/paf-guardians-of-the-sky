import { MAPS, MapId } from '../../shared/maps';

const JET: Record<MapId, string> = { valley: 'JF-17 Block III', coast: 'F-16', glacier: 'J-10C', desert: 'Mirage 5' };
const TIPS = [
  'Slow down to turn tighter. The yellow mark on the slider is the sweet spot.', 'Hold GUN near an enemy and the nose swings onto it.', 'Missile behind you? Wait for the red WARNING, then drop flares. At that moment they never fail.',
  'Flick the right side of the screen to roll away from a missile.', 'Out of missiles? Reload takes a few seconds. Do it behind a mountain.', 'Fly past the tower low and fast. Somebody will have an opinion.',
  'In a team battle, a blue mark with someone red behind it needs your help.', 'The J-10C carries six missiles. The Mirage 5 carries two, and hits hard with its gun.', 'Ice Wall has the tightest valleys. Red Dunes has nowhere to hide.', 'Turn on voice chat in the room and call out who is on your wing.',
];
/** The opening poster (two layers and a start button) and the loading screen before a flight (a picture for each map). All pictures were rendered with the game itself. */
export class Loading {
  private e: HTMLElement; private bar: HTMLElement; private pct: HTMLElement; private msg: HTMLElement; private tip: HTMLElement; private cap: HTMLElement; private bg: HTMLElement; private timer: any = 0; private order: MapId[] = []; private k = 0; private since = 0; private tips = [...TIPS].sort(() => Math.random() - 0.5); shown = true;
  constructor() {
    const q = (s: string) => this.e.querySelector<HTMLElement>(s)!; this.e = document.getElementById('boot')!; this.bar = q('.bar i'); this.pct = q('.pct'); this.msg = q('#bootmsg'); this.tip = q('.tip'); this.cap = q('.cap'); this.bg = q('.bg');
    this.since = performance.now(); this.ticking(false);
  }
  private begin(first: MapId) { this.order = [first, ...(['valley', 'coast', 'glacier', 'desert'] as MapId[]).filter((m) => m !== first).sort(() => Math.random() - 0.5)]; this.k = 0; this.since = performance.now(); this.caption(first); this.ticking(true); }
  private ticking(slides: boolean) { this.nextTip(); clearInterval(this.timer); let n = 0; this.timer = setInterval(() => { n++; if (n % 2 === 0) this.nextTip(); if (slides && n % 3 === 0) this.slide(); }, 2300); }
  /** the opening screen is ready: wait for the first tap or key, which also allows sound and full screen */
  start(label: string, go: () => void): Promise<void> {
    clearInterval(this.timer); this.set(1); this.e.classList.add('ready'); const b = this.e.querySelector<HTMLButtonElement>('.press')!; b.textContent = label; b.hidden = false; b.focus({ preventScroll: true });
    return new Promise((ok) => { let done = false; const f = (ev: Event) => { if (done || (ev as KeyboardEvent).repeat) return; done = true; removeEventListener('keydown', f, true); this.e.removeEventListener('click', f); ev.preventDefault(); ev.stopPropagation(); go(); this.e.classList.add('launch'); setTimeout(() => { b.hidden = true; this.e.querySelector('.bootapp')?.remove(); void this.close(); ok(); }, 620); }; this.e.addEventListener('click', f); addEventListener('keydown', f, true); });
  }
  private caption(m: MapId) { this.cap.innerHTML = `<b>${MAPS[m].name}</b><span>${JET[m]}</span>`; }
  private nextTip() { const t = this.tips.shift()!; this.tips.push(t); this.tip.textContent = t; this.tip.style.animation = 'none'; void this.tip.offsetWidth; this.tip.style.animation = ''; }
  /** cross-fade to a picture once it has arrived */
  private slide(to?: MapId) { const m = to ?? this.order[++this.k % this.order.length], im = new Image(); im.src = `./load/${m}.webp`; im.onload = () => { if (!this.shown) return; im.className = 'in'; im.alt = ''; this.bg.append(im); this.caption(m); setTimeout(() => { while (this.bg.children.length > 1) this.bg.firstChild!.remove(); }, 1500); }; }
  set(k: number, msg?: string) { const v = Math.round(Math.max(0, Math.min(1, k)) * 100); this.bar.style.transform = `scaleX(${v / 100})`; this.pct.textContent = v + '%'; if (msg !== undefined) this.msg.textContent = msg; }
  fail(msg: string) { this.msg.textContent = msg; this.e.classList.add('bad'); clearInterval(this.timer); }
  /** before a flight, while the ground for it is on its way */
  open(m: MapId, msg: string) { this.shown = true; this.bg.replaceChildren(); this.e.classList.remove('off', 'main', 'ready', 'launch'); this.e.hidden = false; this.set(0, msg); this.begin(m); this.slide(m); }
  /** fades out, but never flashes by in a blink */
  async close(min = 0) { const w = min - (performance.now() - this.since); if (w > 0) await new Promise((r) => setTimeout(r, w)); clearInterval(this.timer); this.shown = false; this.e.classList.add('off'); setTimeout(() => { if (!this.shown) { this.e.hidden = true; this.bg.replaceChildren(); } }, 800); }
}
