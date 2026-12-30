import { FLAMES, Garage, PAINTS } from '../../shared/garage';
import { Career, MATCH, Mission, Prize, REWARD, SEASON, cleanCareer, collectMission, collectPass, daily, level, passLevel, prize, seasonLeft, seasonName, waiting, weekly } from '../../shared/career';
import { credits } from './hangar';
import { icon } from './icons';

export interface CareerHooks { screen(id: string, cls: string, html: string): HTMLElement; garage: Garage; changed(): void; toast(s: string): void; cheer(): void; back(): void; hangar(tab: 'paint' | 'flame'): void }
const hex = (n: number) => '#' + n.toString(16).padStart(6, '0'); let tab: 'mis' | 'pass' = 'mis';
export const careerTab = (t: 'mis' | 'pass') => { tab = t; };
export const careerOf = (g: Garage): Career => (g.career = cleanCareer(g.career, Date.now()));
const left = () => { const m = 1440 - (Math.floor(Date.now() / 60000) % 1440); return m > 60 ? `${Math.floor(m / 60)} h` : `${m} min`; };
const prizeName = (p: Prize) => ('credits' in p ? `${p.credits} credits` : 'paint' in p ? `Paint: ${PAINTS[p.paint].name}` : `Afterburner: ${FLAMES[p.flame].name}`);
const art = (p: Prize) => { if ('credits' in p) return `<i class="pa cr">${icon('coin', 30)}<b>${p.credits}</b></i>`; if ('paint' in p) { const q = PAINTS[p.paint]; return `<i class="pa" style="background:linear-gradient(125deg,${hex(q.a)} 20%,${hex(q.b)} 60%,${hex(q.c)})">${icon('jet', 34)}</i>`; } return `<i class="pa" style="background:radial-gradient(90% 60% at 10% 50%,#fff,#ffd45a 30%,#d97a10 60%,#1a1206 92%)">${icon('flame', 34)}</i>`; };

/** missions of today and this week, and the pass of the season */
export function career(H: CareerHooks) {
  const g = H.garage, c = careerOf(g), L = level(c.xp), pl = passLevel(c), more = pl - c.p, ready = (m: Mission[], n: number[]) => m.filter((q, i) => n[i] >= q.goal).length, mw = ready(daily(c.d), c.dm) + ready(weekly(c.w), c.wm);
  const row = (week: boolean) => (week ? weekly(c.w) : daily(c.d)).map((m, i) => { const n = (week ? c.wm : c.dm)[i], got = n === -1, full = n >= m.goal, r = week ? REWARD.week : REWARD.day; return `<div class="ms${got ? ' got' : full ? ' full' : ''}"><div><b>${m.text}</b><u><s style="width:${got ? 100 : (n / m.goal) * 100}%"></s></u><small>${got ? 'Collected' : `${n} of ${m.goal}`}</small></div><span class="rw"><span>${icon('star', 15)}${r.tokens}</span>${credits(r.credits)}</span>${full ? `<button class="go" data-w="${+week}" data-i="${i}">Collect</button>` : ''}</div>`; }).join('');
  const missions = `<div class="mcol"><section><h3>Today<small>New ones in ${left()}</small></h3>${row(false)}</section><section><h3>This week<small>New ones on Monday</small></h3>${row(true)}</section></div>`;
  const pass = `<div class="phead"><div><h3>Season: ${seasonName(c.s)}<small>${seasonLeft(Date.now())} days left</small></h3><p class="lead">Level ${pl} of ${SEASON.levels}. Every match brings ${MATCH.tokens} stars, a win ${MATCH.win} more, and missions bring the most. The pass is free for everybody.</p></div>${more ? `<button class="go" data-all>Collect ${more === 1 ? 'the prize' : `${more} prizes`}</button>` : ''}</div>
  <div class="track">${Array.from({ length: SEASON.levels }, (_, i) => { const n = i + 1, p = prize(n), got = n <= c.p, open = !got && n <= pl, k = Math.max(0, Math.min(1, c.t / SEASON.per - i)); return `<div class="lv${got ? ' got' : open ? ' open' : ''}${'credits' in p ? '' : ' big'}">${art(p)}<b>${prizeName(p)}</b><u><s style="width:${k * 100}%"></s></u><small>${got ? 'Collected' : open ? 'Ready' : `Level ${n}`}</small></div>`; }).join('')}</div>`;
  const e = H.screen('career', 'dim car', `<button class="back">← Menu</button><header class="lvh"><i>${L.n}</i><div><h2>Pilot level ${L.n}</h2><u><s style="width:${(L.into / L.need) * 100}%"></s></u><small>${L.into.toLocaleString('en-US')} of ${L.need.toLocaleString('en-US')} XP to level ${L.n + 1}</small></div></header>
  <div class="ht"><button data-t="mis" class="${tab === 'mis' ? 'on' : ''}">${icon('flag', 19)}Missions${mw ? `<em>${mw}</em>` : ''}</button><button data-t="pass" class="${tab === 'pass' ? 'on' : ''}">${icon('star', 19)}Season pass${more ? `<em>${more}</em>` : ''}</button></div>${tab === 'mis' ? missions : pass}`);
  const on = (q: string, f: (d: DOMStringMap) => void) => e.querySelectorAll<HTMLElement>(q).forEach((b) => b.addEventListener('click', () => f(b.dataset)));
  on('.back', () => H.back()); on('[data-t]', (d) => { tab = d.t as typeof tab; career(H); }); on('[data-i]', (d) => { if (!collectMission(g, d.w === '1', +d.i!)) return; H.cheer(); H.changed(); career(H); });
  on('[data-all]', () => { const l: Prize[] = []; for (let p = collectPass(g); p; p = collectPass(g)) l.push(p); const big = l.find((p) => !('credits' in p)), sum = l.reduce((a, p) => a + ('credits' in p ? p.credits : 0), 0); H.cheer(); H.changed(); H.toast([big ? prizeName(big) : '', sum ? `${sum.toLocaleString('en-US')} credits` : ''].filter(Boolean).join(' and ')); if (big && !('credits' in big)) H.hangar('paint' in big ? 'paint' : 'flame'); else career(H); });
  const t = e.querySelector<HTMLElement>('.track'); if (t) { const at = t.children[Math.min(SEASON.levels - 1, more ? c.p : pl)] as HTMLElement; t.scrollLeft = Math.max(0, at.offsetLeft - t.offsetLeft - 90); }
}
/** the two cards of the home screen */
export function careerCards(g: Garage) {
  const c = careerOf(g), n = waiting(c), done = c.dm.filter((x, i) => x === -1 || x >= daily(c.d)[i].goal).length, pl = passLevel(c), part = pl >= SEASON.levels ? 1 : (c.t % SEASON.per) / SEASON.per, mw = n - (pl - c.p), ring = (k: number, t: string) => `<i class="rg" style="--k:${k * 360}deg"><b>${t}</b></i>`;
  return `<button class="pc${mw ? ' hot' : ''}" data-go="mis">${ring(done / 3, `${done}/3`)}<span><b>Missions</b><em>${mw ? `${mw} ready to collect` : `New ones in ${left()}`}</em></span></button><button class="pc${pl > c.p ? ' hot' : ''}" data-go="pass">${ring(part, String(pl))}<span><b>Season pass</b><em>${pl > c.p ? `${pl - c.p} ${pl - c.p === 1 ? 'prize' : 'prizes'} ready` : seasonName(c.s)}</em></span></button>`;
}
