import type { Radio } from '../audio/radio';
import type { GameEvent } from '../../shared/protocol';
import { BASE } from '../../shared/terrain';

export interface ChatState { me: number; free: boolean; live: boolean; runway: boolean; /** parked on the apron at the start */ stand: boolean; /** other jets use the base */ traffic: boolean; night: boolean; storm: boolean; morning: boolean; p: number[]; v: number[]; fwd: number[]; speed: number; agl: number; ground: boolean; dead: boolean; gear: number; hp: number; fuel: number; g: number; pull: boolean; /** the path meets the ground in a few seconds */ low: boolean; /** no control after a hit */ spin: boolean; lock: number; mis: number; flr: number; rl: number; oob: number; firing: boolean; onTarget: boolean; foe: { p: number[]; v: number[]; dead: boolean; name: string } | null; dt: number; team: boolean; /** a computer pilot on our side with an enemy close behind */ help: boolean }
/** what the radio needs to know about the sides */
export interface Sides { ally(id: number): boolean; bot(id: number): boolean; mine: number; theirs: number; goal: number }
const pick = <T>(...a: T[]): T => a[(Math.random() * a.length) | 0], near = (a: number) => Math.round(((a % 360) + 360) % 360 / 30) * 30 % 360;
/** Turns what happens in the match into the calls a tower, a ground controller, the pilot and the jet itself would make. */
export class Chatter {
  private was = { ground: true, lock: 0, rl: 0, hp: 100, mis: -1, live: false }; private amb = 18; private pic = 9; private flew = false; private burnt = false; private bingo = false; private landing = false; private order: number[] = [];
  /** the name of a pilot */ name: (id: number) => string = () => '';
  constructor(private r: Radio) {}
  /** the call with the other pilot's name in it when that name can be spoken, otherwise one of the plain ones */
  private call(named: string, who: string, plain: string[], pri: number, wait: number, odds = 0.7) { if (Math.random() < odds && this.r.can(named, who)) this.r.say(named, pri, wait, 0, who); else this.r.say(pick(...plain), pri, wait); }
  reset() { this.r.clear(); this.was = { ground: true, lock: 0, rl: 0, hp: 100, mis: -1, live: false }; this.amb = 30 + Math.random() * 10; this.pic = 10; this.flew = this.burnt = this.bingo = this.landing = false; }
  phase(p: string, s: { runway: boolean; free: boolean; team: number }, win?: 'win' | 'lose' | 'draw') {
    if (p === 'count') { this.reset(); this.r.preload(['sn_vector', 'sn_vector2', 'sn_fight', 'me_engage', 'me_fox', 'me_fox2', 'me_fox3', 'by_missile', 'by_flare', 'by_pull', 'by_lock', 'me_hit', 'me_hit2', 'sn_mis', 'me_splash', 'sn_kill', 'sn_six', 'sn_killn', 'sn_sixn']); if (s.team) this.r.preload(['sn_team', 'sn_team2', 'wm_kill', 'wm_kill2', 'sn_tdown', 'wm_help', 'wm_go', 'sn_tdownn', 'sn_tkilln']); else this.r.preload(['sn_dueln']); if (s.runway) this.r.say('me_ready', 3, 5); }
    if (p === 'end' && win) { this.r.clear(); this.r.say(win === 'win' ? (s.team ? 'sn_twin' : 'sn_win') : win === 'lose' ? 'sn_lose' : 'sn_draw', 4, 8); if (win === 'win') this.r.say(s.team === 1 ? 'ur_jeet' : 'ur_wah', 3, 12); }
  }
  event(e: GameEvent, me: number, S: Sides | null) {
    const R = this.r;
    switch (e.e) {
      case 'launch': if (e.by === me) { if (R.every('fox', 3)) R.say(pick('me_fox', 'me_fox2', 'me_fox3'), 3, 1.2); } else if (e.to === me) { void R.betty('by_missile', 3); if (R.every('mis', 9)) { R.say(pick('sn_mis', 'sn_mis2'), 4, 1.5); if (Math.random() < 0.5) R.say(pick('me_def', 'me_def2'), 3, 4); } } break;
      case 'flare': if (e.id === me) void R.betty('by_flare', 5); break;
      case 'decoy': if ((e.id === me || e.by === me) && R.every('decoy', 6)) R.say(e.id === me ? 'me_fooled' : 'me_miss', 2, 2.5); break;
      case 'hit': if (e.id === me) { const big = this.was.hp - e.hp > 25; if (e.hp > 0 && R.every(big ? 'big' : 'hit', big ? 5 : 11)) R.say(big ? (e.hp < 40 ? 'me_bad' : 'me_hit3') : pick('me_hit', 'me_hit2'), 3, 1.5); this.was.hp = e.hp; } else if (e.by === me && R.every('hits', 14)) R.say('me_hits', 2, 1.2); break;
      case 'down': if (e.id === me) { R.clear(); if (e.how === 'eject') { R.say('me_eject', 5, 1); R.say('sn_chute', 4, 6); } else R.say(pick('sn_lost', 'sn_chute'), 4, 4); } else if (e.by === me) { R.say(pick('me_splash', 'me_splash2', 'me_splash3'), 4, 1.5); this.call('sn_killn', this.name(e.id), ['sn_kill', 'sn_kill2', 'ur_shabash'], 3, 6); this.pic = 12; }
        else if (S && S.ally(e.id)) { if (R.every('tdown', 14)) this.call('sn_tdownn', this.name(e.id), ['sn_tdown', 'sn_tdown2'], 2, 3); } else if (S && e.by && S.ally(e.by) && R.every('tkill', 12)) if (Math.random() < 0.5 && R.can('sn_tkilln', this.name(e.by))) R.say('sn_tkilln', 2, 3, 0, this.name(e.by)); else R.say(S.bot(e.by) ? pick('wm_kill', 'wm_kill2') : 'wm_kill3', 2, 2.5, -0.2);
        if (S && e.by) { const m = S.mine, t = S.theirs; if (m === S.goal - 1 && R.every('close', 999)) R.say('sn_close', 4, 5); else if (t === S.goal - 1 && R.every('danger', 999)) R.say('sn_danger', 4, 5); else if (m >= t + 3 && R.every('lead', 90)) R.say('sn_lead', 2, 5); else if (t >= m + 3 && R.every('behind', 90)) R.say('sn_behind', 2, 5); } break;
      case 'spawn': if (e.id === me) { this.burnt = this.bingo = false; this.was.hp = 100; if (this.was.live && R.every('back', 20)) R.say('me_back', 2, 3); } else if (!S && this.was.live && R.every('next', 25)) R.say('sn_next', 2, 6); break;
      case 'tower': { // the tower and the other jets of the base; 1001 is Shikra One
        const n = `tn_${e.id - 1000}`, say = { taxi: ['tf_taxi'], line: ['tf_line'], go: ['tf_go', 'tf_go2'], land: ['tf_land', 'tf_land2'], around: ['tf_around'] }[e.say], back = { taxi: 'tr_taxi', line: '', go: 'tr_go', land: 'tr_land', around: 'tr_around' }[e.say]; R.say([n, pick(...say)], 1, 5, -0.15); if (back && Math.random() < 0.6) R.say(back, 1, 10, 0.2); break; }
      case 'touch': if (e.id === me && this.flew) { this.flew = false; this.landing = false; R.say(e.vs < -4.5 || e.vs > 4.5 ? 'tw_hard' : 'tw_home', 3, 5); if (Math.random() < 0.6) R.say('me_home', 2, 12); } break;
    }
  }
  update(s: ChatState) {
    const R = this.r, W = this.was; if (!s.live) { W.live = false; return; }
    if (!W.live) { // the first moment of a flight
      W.live = true; W.ground = s.ground; if (s.runway && s.ground) { if (s.free && Math.random() < 0.55) { R.say('ur_salam', 3, 6); R.say('ur_pilot', 3, 12); } if (s.stand) { R.say('tw_taxi', 3, 16); R.say('me_taxi', 3, 22); } else { R.say(s.free ? 'tw_clear' : 'tw_clear2', 3, 16); R.say('me_roll', 3, 22); } if (s.storm) R.say('tw_wx', 2, 30); else if (s.night) R.say('tw_night', 2, 30); }
      else if (!s.free) { if (s.morning && Math.random() < 0.5) R.say('sn_hello', 3, 5); if (s.team || !s.foe) R.say(s.team ? pick('sn_team', 'sn_team2') : pick('sn_vector', 'sn_vector2', 'sn_fight'), 3, 8); else this.call('sn_dueln', s.foe.name, ['sn_vector', 'sn_vector2', 'sn_fight'], 3, 8); R.say(s.team ? 'wm_go' : 'me_engage', 3, 14); } else R.say(s.night ? 'tw_night' : 'tw_airfree', 2, 6);
    }
    if (s.dead) return; const dist = Math.hypot(s.p[0] - BASE.x, s.p[2] - BASE.z);
    if (W.ground && !s.ground && s.agl > 12) { W.ground = false; this.flew = true; R.hush('low', 45); if (s.runway) { R.say('me_air', 3, 4); R.say(s.free ? (Math.random() < 0.4 ? 'ur_hafiz' : 'tw_airfree') : 'tw_air', 3, 10); } } else if (s.ground) W.ground = true; if (!s.ground && s.agl > 60) this.flew = true;
    if (s.pull) void R.betty('by_pull', 1.7); else if (s.spin) void R.betty('by_hyd', 9); else if (s.low) void R.betty('by_alt', 4.5); if (s.lock >= 1 && W.lock < 1) void R.betty('by_lock', 5); W.lock = s.lock; if (s.g > 0.82) void R.betty('by_over', 12);
    if (s.hp < 42 && !this.burnt) { this.burnt = true; void R.betty(pick('by_fire', 'by_hyd'), 8); if (!s.free) R.say('sn_smoke', 2, 6); } if (s.fuel < 350 && !this.bingo) { this.bingo = true; void R.betty('by_bingo', 30); }
    if (W.mis >= 0 && !s.free) { if (s.mis === 0 && W.mis > 0 && R.every('empty', 20)) R.say('me_empty', 2, 2.5); if (W.rl > 0 && !s.rl) { if (Math.random() < 0.5) void R.betty('by_ready', 5); else R.say('me_rearm', 2, 2.5); } } W.mis = s.mis; W.rl = s.rl; if (s.flr === 1) void R.betty('by_low', 25);
    if (s.oob > 0.2 && R.every('far', 9)) R.say('sn_far', 4, 2); if (s.firing && s.onTarget && R.every('guns', 18)) R.say('me_guns', 2, 0.8);
    // home base
    if (!s.ground) {
      if (Math.abs(s.p[0]) < 700 && Math.abs(s.p[2]) < 2100 && s.agl < 100 && s.speed > 185 && s.gear < 0.5 && R.every('low', 45)) R.say(pick('tw_low', 'tw_low2'), 3, 3);
      const to = [BASE.x - s.p[0], BASE.z - s.p[2]], cl = (s.fwd[0] * to[0] + s.fwd[2] * to[1]) / (dist || 1); if (this.flew && !this.landing && dist < 8000 && dist > 1800 && s.agl < 900 && s.speed < 150 && cl > 0.8 && s.v[1] < 2 && R.every('land', 60)) { this.landing = true; R.say('me_down', 3, 4); R.say('tw_land', 3, 10); }
      if (this.landing && dist < 5000 && s.agl < 420 && s.gear < 0.2 && R.every('gear', 30)) R.say('tw_gear', 3, 3); if (this.landing && dist < 3200 && s.agl < 130 && s.gear > 0.5 && s.speed > 112 && R.every('fast', 30)) R.say('tw_fast', 3, 2); if (dist > 11000 || s.agl > 1500) this.landing = false;
    }
    if (s.help && R.every('help', 40)) { R.say(Math.random() < 0.35 ? 'ur_saathi' : pick('wm_help', 'wm_help2'), 2, 2.5, -0.2); if (Math.random() < 0.5) R.say('me_help', 2, 6); }
    const f = s.foe; if (f && !f.dead && !s.free && !s.ground) {
      const d = [f.p[0] - s.p[0], f.p[1] - s.p[1], f.p[2] - s.p[2]], L = Math.hypot(d[0], d[1], d[2]) || 1, fv = Math.hypot(f.v[0], f.v[1], f.v[2]) || 1, look = (f.v[0] * -d[0] + f.v[1] * -d[1] + f.v[2] * -d[2]) / (L * fv), ahead = (s.fwd[0] * d[0] + s.fwd[1] * d[1] + s.fwd[2] * d[2]) / L;
      if (L < 1300 && ahead < -0.55 && look > 0.75 && R.every('six', 15)) this.call('sn_sixn', f.name, ['sn_six', 'sn_six2', 'ur_peeche'], 4, 1.5, 0.5); if (L < 2600 && ahead > 0.93 && R.every('tally', 60)) R.say('me_tally', 1, 1.5);
      if ((this.pic -= s.dt) < 0) { this.pic = 17 + Math.random() * 9; if (L > 1700) { const b = near((Math.atan2(d[0], -d[2]) * 180) / Math.PI), k = Math.round(L / 1000), rg = k > 12 ? 15 : Math.max(1, Math.min(10, k)); R.say(['sn_bandit', `sn_b${b}`, `sn_r${rg}`, d[1] > 1100 ? 'sn_high' : d[1] < -1100 ? 'sn_below' : look > 0.55 ? 'sn_hot' : look < -0.55 ? 'sn_cold' : 'sn_flank'], 2, 2.5); } }
    }
    // other people on the frequency
    if (s.free && (this.amb -= s.dt) < 0) { this.amb = (24 + Math.random() * 22) * (s.traffic ? 3 : 1); if (!this.order.length) this.order = [1, 2, 3, 4, 5, 6].sort(() => Math.random() - 0.5); const k = this.order.pop()!; R.say(`ot_${k}`, 1, 3, -0.25); R.say(`ot_${k}r`, 1, 12, 0); }
  }
}
