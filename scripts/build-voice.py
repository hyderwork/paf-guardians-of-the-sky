"""Renders the radio and cockpit voices with Kokoro-82M (Apache-2.0) and gives them a radio sound.
Run: python3 scripts/build-voice.py <folder with kokoro.onnx and voices.bin> [id ...]   (pip: kokoro-onnx scipy numpy; needs ffmpeg)
Writes public/vox/*.mp3 and src/audio/lines.ts. All call signs, bases and units are fictional."""
import sys, os, subprocess, json, numpy as np
from scipy.signal import butter, sosfilt, resample_poly
D = sys.argv[1]; only = set(sys.argv[2:]); ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'); OUT = ROOT+'/public/vox'; os.makedirs(OUT, exist_ok=True); SR = 24000; R = np.random.default_rng(5)
B = {n: f'bearing {t}' for n, t in zip(range(0,360,30), ('three six zero','zero three zero','zero six zero','zero niner zero','one two zero','one five zero','one eight zero','two one zero','two four zero','two seven zero','three zero zero','three three zero'))}
N = ('one','two','three','four','five','six','seven','eight','nine','ten')
L = {
# --- Falcon Tower
'tw_clear': ('tower', "Thunder One, Falcon Tower, wind three one zero at eight knots, runway three six, cleared for take-off."),
'tw_clear2': ('tower', "Thunder One, Falcon Tower. Runway three six is yours. Cleared for take-off. Good hunting."),
'tw_line': ('tower', "Thunder One, Falcon Tower, radio check, loud and clear. Hold position."),
'tw_air': ('tower', "Thunder One, airborne. Climb and contact Sentinel."),
'tw_airfree': ('tower', "Thunder One, airborne. The sky is all yours. Call me when you want to come home."),
'tw_land': ('tower', "Thunder One, runway in sight, wind calm. Cleared to land."),
'tw_gear': ('tower', "Thunder One, Tower. Check gear down."),
'tw_fast': ('tower', "Thunder One, you are coming in hot. Slow it down."),
'tw_home': ('tower', "Nice landing, Thunder One. Welcome home. Taxi to the apron."),
'tw_hard': ('tower', "That was a hard one, Thunder One. Check your gear."),
'tw_low': ('tower', "Thunder One, Tower! That was very low. You just rattled every window I have."),
'tw_low2': ('tower', "Beautiful pass, Thunder One. The whole flight line is waving."),
'tw_wx': ('tower', "All stations, Falcon Tower. Thunderstorm over the field. Expect heavy turbulence."),
'tw_night': ('tower', "All stations, Falcon Tower. Runway lights are on for you."),
# --- Sentinel, the ground controller
'sn_hello': ('gci', "Thunder One, Sentinel. I have you on radar. Good morning."),
'sn_vector': ('gci', "Thunder One, Sentinel. Single bandit on your nose. You are cleared to engage."),
'sn_vector2': ('gci', "Thunder One, Sentinel. Bandit is hot, closing fast. Cleared hot."),
'sn_fight': ('gci', "Fight's on, fight's on."),
'sn_bandit': ('gci', "Bandit,"),
'sn_hot': ('gci', "hot."), 'sn_cold': ('gci', "running cold."), 'sn_flank': ('gci', "crossing."), 'sn_high': ('gci', "above you."), 'sn_below': ('gci', "below you."),
'sn_six': ('gci', "Thunder One, check six! Bandit behind you!"),
'sn_six2': ('gci', "He is on your tail, Thunder One. Break, break!"),
'sn_mis': ('gci', "Missile in the air! Thunder One, defend!"),
'sn_mis2': ('gci', "Missile inbound! Break hard, flares, flares!"),
'sn_kill': ('gci', "Good kill, Thunder One. Good kill."),
'sn_kill2': ('gci', "Confirmed, bandit is down. Well done."),
'sn_next': ('gci', "Another bandit entering the area. Stay sharp."),
'sn_smoke': ('gci', "Thunder One, you are trailing smoke. How is the aircraft?"),
'sn_lost': ('gci', "Thunder One, Sentinel. Thunder One, do you read?"),
'sn_chute': ('gci', "I see a good parachute. Rescue helicopter is on its way."),
'sn_far': ('gci', "Thunder One, you are leaving the combat zone. Turn back."),
'sn_win': ('gci', "All bandits down. Outstanding work, Thunder One. Come home."),
'sn_lose': ('gci', "Knock it off, knock it off. Return to base. We will get them next time."),
'sn_draw': ('gci', "Time. Knock it off, knock it off. That one was even."),
'sn_alone': ('gci', "Scope is clear, Thunder One. Nobody near you."),
**{f'sn_b{k}': ('gci', t+',') for k, t in B.items()},
**{f'sn_r{i+1}': ('gci', f"{w} kilometer{'s' if i else ''},") for i, w in enumerate(N)}, 'sn_r15': ('gci', 'fifteen kilometers,'),
# --- calls that name another pilot; they are only used when that name can be spoken
'sn_killn': ('gci', "Good kill, Thunder One. {who} is down."),
'sn_sixn': ('gci', "Thunder One, check six! {who} is behind you!"),
'sn_dueln': ('gci', "Thunder One, Sentinel. {who} is on your nose. You are cleared to engage."),
'sn_tdownn': ('gci', "We lost {who}. Good parachute."),
'sn_tkilln': ('gci', "{who} has a kill. Good work."),
# --- you, Thunder One
'me_ready': ('pilot', "Falcon Tower, Thunder One, ready for departure."),
'me_roll': ('pilot', "Cleared for take-off, Thunder One. Rolling."),
'me_air': ('pilot', "Thunder One, airborne. Gear up."),
'me_copy': ('pilot', "Thunder One, copy."), 'me_copy2': ('pilot', "Copy that, Sentinel."), 'me_wilco': ('pilot', "Wilco."),
'me_engage': ('pilot', "Sentinel, Thunder One, engaging."),
'me_tally': ('pilot', "Tally one. Tally one bandit."),
'me_fox': ('pilot', "Fox two!"), 'me_fox2': ('pilot', "Thunder One, fox two!"), 'me_fox3': ('pilot', "Good tone. Fox two, fox two!"),
'me_guns': ('pilot', "Guns, guns, guns."), 'me_hits': ('pilot', "Good hits!"),
'me_splash': ('pilot', "Splash one! Splash one!"), 'me_splash2': ('pilot', "Got him! Bandit is down!"), 'me_splash3': ('pilot', "That's a kill! Splash one!"),
'me_hit': ('pilot', "I'm hit! I'm hit!"), 'me_hit2': ('pilot', "Taking fire!"), 'me_hit3': ('pilot', "That hurt. Still flying."),
'me_def': ('pilot', "Thunder One, defending!"), 'me_def2': ('pilot', "Breaking! Flares!"),
'me_fooled': ('pilot', "It went for the flares!"), 'me_miss': ('pilot', "Missed! Going again."),
'me_bad': ('pilot', "Mayday, mayday. Thunder One, I've lost systems."),
'me_eject': ('pilot', "Eject! Eject! Eject!"),
'me_rearm': ('pilot', "Weapons are back. Thunder One, ready."), 'me_empty': ('pilot', "I'm out of missiles. Reloading."),
'me_down': ('pilot', "Tower, Thunder One, inbound for landing."), 'me_home': ('pilot', "Good to be home. Thunder One."),
'me_back': ('pilot', "Thunder One, back in the fight."),
# --- cockpit voice
'by_missile': ('betty', "Missile. Missile."), 'by_flare': ('betty', "Flare. Flare."), 'by_pull': ('betty', "Pull up. Pull up."), 'by_alt': ('betty', "Altitude. Altitude."),
'by_fire': ('betty', "Warning. Engine fire."), 'by_hyd': ('betty', "Warning. Hydraulic pressure."), 'by_bingo': ('betty', "Bingo fuel."), 'by_low': ('betty', "Flares low."), 'by_lock': ('betty', "Lock."), 'by_over': ('betty', "Over G. Over G."), 'by_ready': ('betty', "Weapons ready."), 'by_eject': ('betty', "Eject. Eject."),
# --- team matches
'sn_team': ('gci', "Thunder flight, Sentinel. Multiple bandits ahead. Stay together. You are cleared to engage."), 'sn_team2': ('gci', "All fighters, Sentinel. Enemy flight is hot. Pick your targets."),
'sn_tdown': ('gci', "Friendly aircraft down. We lost one."), 'sn_tdown2': ('gci', "One of ours is down. Good parachute."), 'sn_lead': ('gci', "Your team is in the lead. Keep the pressure on."), 'sn_behind': ('gci', "They are pulling ahead. Regroup and hit them back."), 'sn_close': ('gci', "One more kill wins it. One more."), 'sn_danger': ('gci', "Careful. They need one more kill."), 'sn_twin': ('gci', "Knock it off, knock it off. The sky is ours. Great teamwork, everyone."),
'wm_kill': ('viper', "Splash one! Got him!"), 'wm_kill2': ('eagle', "Bandit down! That one is mine!"), 'wm_kill3': ('viper', "Good kill for the team!"), 'wm_help': ('viper', "Bandit on my tail! I need some help here!"), 'wm_help2': ('eagle', "I can't shake him! Somebody get him off me!"), 'wm_go': ('eagle', "Eagle Four, on your wing. Let's go."), 'me_help': ('pilot', "I'm coming. Hold on."),
# --- the living air base: driving on the ground, and the tower talking to the other jets (a name and a phrase, joined when played)
'tw_taxi': ('tower', "Thunder One, Falcon Tower. Taxi to the runway via Alpha. Follow the green lights."), 'me_taxi': ('pilot', "Taxi via Alpha, Thunder One."),
'tw_hold': ('tower', "Thunder One, hold short of the runway. Traffic is landing."), 'tw_lineup': ('tower', "Thunder One, the runway is clear. Line up. You are cleared for take-off."),
'tw_apron': ('tower', "Thunder One, follow the green lights to your parking."), 'tw_parked': ('tower', "Thunder One, welcome to the apron. The fuel truck is on its way."),
'tw_slow': ('tower', "Thunder One, slow down on the taxiway, please."), 'tw_busy': ('tower', "Thunder One, Tower. Careful, the runway is occupied."),
**{f'tn_{i+1}': ('tower', n+',') for i, n in enumerate(('Shikra One','Uqaab Two','Baaz Three','Shahbaz Four','Cheetah Five','Aandhi Six'))},
'tf_taxi': ('tower', "taxi to the runway via Alpha."), 'tf_line': ('tower', "line up and wait."), 'tf_go': ('tower', "cleared for take-off."), 'tf_go2': ('tower', "wind is calm. Cleared for take-off. Safe flight."), 'tf_land': ('tower', "cleared to land."), 'tf_land2': ('tower', "you are number one. Cleared to land."), 'tf_around': ('tower', "go around. The runway is not clear."),
'tr_go': ('viper', "Cleared for take-off. Rolling."), 'tr_land': ('eagle', "Cleared to land. Gear down."), 'tr_around': ('viper', "Going around."), 'tr_taxi': ('eagle', "Copy, taxi via Alpha."),
# --- other traffic on the frequency
'ot_1': ('viper', "Falcon Tower, Viper Two, ten miles south, request straight in."), 'ot_1r': ('tower', "Viper Two, Tower, continue. Number one."),
'ot_2': ('eagle', "Tower, Eagle Four, fuel is a bit low, coming home."), 'ot_2r': ('tower', "Eagle Four, Tower, runway is clear. Straight in approved."),
'ot_3': ('viper', "Sentinel, Viper flight, two ships, on station."), 'ot_3r': ('gci', "Viper flight, Sentinel, radar contact. Sector is quiet."),
'ot_4': ('eagle', "Beautiful view of the mountains from up here today."), 'ot_4r': ('tower', "Copy, Eagle. Some of us are stuck behind a desk."),
'ot_5': ('viper', "Tower, Viper Two, gear down and locked."), 'ot_5r': ('tower', "Viper Two, cleared to land. The tea is ready."),
'ot_6': ('eagle', "Eagle Four, requesting flight level two five zero."), 'ot_6r': ('gci', "Eagle Four, approved. Report level."),
}
# Urdu lines, written in Devanagari for the speech model and in Roman Urdu for the subtitle
U = {'ur_jeet': ('toweru', "शाबाश शाहीनो! हम जीत गए!", "Shabash Shaheeno! Hum jeet gaye!"), 'ur_saathi': ('gciu', "साथी मुश्किल में है! उसकी मदद करो!", "Saathi mushkil mein hai! Uski madad karo!"), 'ur_shabash': ('gciu', "शाबाश थंडर वन! ज़बरदस्त!", "Shabash, Thunder One! Zabardast!"), 'ur_wah': ('toweru', "वाह वाह! क्या बात है, थंडर वन!", "Wah wah! Kya baat hai, Thunder One!"), 'ur_hafiz': ('toweru', "अल्लाह हाफ़िज़, थंडर वन। ख़ैरियत से वापस आना।", "Allah Hafiz, Thunder One. Khairiyat se wapas aana."), 'ur_salam': ('toweru', "अस्सलाम अलैकुम, थंडर वन। टावर सुन रहा है।", "Assalam o alaikum, Thunder One. Tower sun raha hai."), 'ur_pilot': ('pilotu', "शुक्रिया टावर। थंडर वन, जा रहा हूँ।", "Shukriya Tower. Thunder One, ja raha hoon."), 'ur_peeche': ('gciu', "थंडर वन, पीछे देखो! पीछे!", "Thunder One, peeche dekho! Peeche!")}
from kokoro_onnx import Kokoro
k = Kokoro(D+'/kokoro.onnx', D+'/voices.bin'); st = k.get_voice_style; mixv = lambda a, b, t: st(a)*(1-t)+st(b)*t
V = {'tower': (mixv('bm_george','hm_omega',.42),1.12,'en-gb'), 'gci': (mixv('bf_emma','hf_alpha',.45),1.16,'en-gb'), 'pilot': (mixv('am_michael','hm_psi',.42),1.2,'en-us'), 'betty': (mixv('af_sarah','bf_isabella',.4),1.0,'en-us'), 'viper': (mixv('am_eric','hm_omega',.45),1.15,'en-gb'), 'eagle': (mixv('bm_lewis','hm_psi',.35),1.12,'en-gb'), 'gciu': (st('hf_alpha'),1.08,'hi'), 'toweru': (st('hm_omega'),1.08,'hi'), 'pilotu': (st('hm_psi'),1.12,'hi')}
def filt(a, kind, f, o=2): return sosfilt(butter(o, f, kind, fs=SR, output='sos'), a)
def level(a, win=.03, tgt=.2, mx=9):  # fast levelling, the way a radio squashes speech
    n = int(win*SR); e = np.sqrt(np.convolve(a*a, np.ones(n)/n, 'same')+1e-7); return a*np.minimum(mx, tgt/np.maximum(e, .012))**.72
def radio(a, who):
    if who == 'betty': a = level(filt(filt(a,'highpass',190),'lowpass',5600), tgt=.17); a = np.tanh(a*2.1); return a/np.abs(a).max()*.86
    a = filt(filt(a,'highpass',330,3),'lowpass',2950,3); a = level(a); a = np.tanh(a*(3.4 if 'pilot' in who else 2.8)); a = filt(filt(a,'highpass',280),'lowpass',3400,3); hiss = filt(R.standard_normal(len(a)),'bandpass',[600,3200])*(.016 if 'pilot' not in who else .022); a = a/np.abs(a).max()+hiss; return a/np.abs(a).max()*.88
def trim(a, th=.012):
    i = np.where(np.abs(a) > th)[0]; return a[max(0,i[0]-int(.02*SR)):i[-1]+int(.05*SR)]
def save(n, a, br=48):
    a = a.copy(); f = int(.008*SR); a[:f] *= np.linspace(0,1,f); a[-f:] *= np.linspace(1,0,f); subprocess.run(['ffmpeg','-v','error','-y','-f','f32le','-ar',str(SR),'-ac','1','-i','-','-codec:a','libmp3lame','-b:a',f'{br}k',f'{OUT}/{n}.mp3'],input=a.astype(np.float32).tobytes(),check=True)
t = lambda s: np.arange(int(s*SR))/SR
def click(): x = t(.05); return np.concatenate([R.standard_normal(60)*np.exp(-np.arange(60)/14.)*.9, np.sin(2*np.pi*1500*x)*np.exp(-x/.006)*.3])
if not only or 'rk' in only:
    c = click(); h = filt(R.standard_normal(int(.09*SR)),'bandpass',[700,3000])*.25*np.linspace(1,.3,int(.09*SR)); save('rk_on', np.concatenate([c, h])*.7); q = filt(R.standard_normal(int(.16*SR)),'bandpass',[600,3100]); q = q/np.abs(q).max()*.55*np.concatenate([np.ones(int(.12*SR)), np.linspace(1,0,int(.16*SR)-int(.12*SR))]); save('rk_off', np.concatenate([q, click()*.6]))
import re
def parts(n, say):  # a call with names in it, cut where the names go: '@me,' and '@who.' are spoken by server/say.ts, the comma or full stop tells how the name is said
    o = []; k = 0; bits = re.split(r'(Thunder One|थंडर वन|\{who\})', say)
    for i, b in enumerate(bits):
        if i % 2: nx = bits[i+1].lstrip()[:1]; o.append(('@who' if b == '{who}' else '@me')+('.' if nx in ('.', '!', '।', '') else ',')); continue
        b = re.sub(r'^[\s,.!।]+', '', b).strip()
        if b: k += 1; o.append((f'{n}-{k}', b))
    return o
def named(who, say): return who not in ('viper', 'eagle', 'betty') and any(x in say for x in ('Thunder One', 'थंडर वन', '{who}'))
def speak(n, who, say):
    s, sp, lang = V[who]; urgent = '!' in say; a, _ = k.create(say, voice=s, speed=sp*(1.1 if urgent and who not in('betty',) else 1), lang=lang); a = radio(trim(a.astype(np.float64)), who); save(n, a); print(f'{n:13s} {len(a)/SR:4.1f}s {say}', flush=True); return len(a)/SR
tot = 0; T = {}; P = {}
for n, v in [*L.items(), *U.items()]:
    who, say = v[0], v[1]; T[n] = [{'gciu':'gci','toweru':'tower','pilotu':'pilot'}.get(who, who), v[2] if len(v) > 2 else say]
    if named(who, say):
        ps = parts(n, say); P[n] = [p if isinstance(p, str) else p[0] for p in ps]
        if not only or n in only or ('names' in only and not os.path.exists(f'{OUT}/{n}-1.mp3')): tot += sum(speak(p[0], who, p[1]) for p in ps if not isinstance(p, str))
        if '{who}' in say: continue
    if only and n not in only: continue
    tot += speak(n, who, say)
W = {'tower':'Falcon Tower','gci':'Sentinel','pilot':'Thunder One','betty':'','viper':'Viper Two','eagle':'Eagle Four'}
open(ROOT+'/src/audio/lines.ts','w').write('/** Written by scripts/build-voice.py: speaker and subtitle of every radio call. */\nexport const WHO: Record<string, string> = '+json.dumps(W)+';\nexport const LINES: Record<string, [string, string]> = '+json.dumps(T, ensure_ascii=False, indent=0).replace('\n',' ')+';\n/** the calls that contain a name, cut into recorded pieces and names */\nexport const PARTS: Record<string, string[]> = '+json.dumps(P)+';\n')
print(len(T), 'lines', round(tot), 's')
