"""Layers CC0 recordings (npm package game-sound-effects 0.2, sources in CREDITS.txt) into the game's combat sounds.
Run: python3 scripts/build-sounds.py <folder of the unpacked package>/public/sounds   (needs ffmpeg, numpy, scipy)"""
import subprocess, sys, os, numpy as np
from scipy.signal import butter, sosfilt, resample_poly
from fractions import Fraction
SR = 44100; SRC = sys.argv[1]; OUT = os.path.join(os.path.dirname(__file__), '..', 'public', 'sfx'); R = np.random.default_rng(7)
def load(n): return np.frombuffer(subprocess.run(['ffmpeg','-v','error','-i',f'{SRC}/{n}.mp3','-ac','1','-ar',str(SR),'-f','f32le','-'],capture_output=True,check=True).stdout,np.float32).astype(np.float64)
og = lambda n: load('opengameart/'+n); fs = lambda n: load('freesound/'+n)
def sp(a, k): f = Fraction(1/k).limit_denominator(60); return resample_poly(a, f.numerator, f.denominator)  # play k times faster
def filt(a, kind, f, o=2): return sosfilt(butter(o, f, kind, fs=SR, output='sos'), a)
lp = lambda a,f,o=2: filt(a,'lowpass',f,o); hp = lambda a,f,o=2: filt(a,'highpass',f,o); bp = lambda a,f0,f1,o=2: filt(a,'bandpass',[f0,f1],o)
def nz(t): return R.standard_normal(int(t*SR))*.33
def brown(t): b = np.cumsum(nz(t)); b = hp(b,18); return b/np.abs(b).max()
def T(n): return np.arange(n)/SR
def dec(a, tau, att=.001): t = T(len(a)); return a*np.exp(-t/tau)*np.minimum(1,t/att)
def cut(a, t0=0, t1=None, fo=.02): a = a[int(t0*SR):None if t1 is None else int(t1*SR)].copy(); n = min(len(a), int(fo*SR)); a[len(a)-n:] *= np.linspace(1,0,n); return a
def mix(L, *layers):
    o = np.zeros(int(L*SR))
    for a, t, g in layers: i = int(t*SR); n = min(len(a), len(o)-i); o[i:i+n] += a[:n]*g
    return o
def sweep(f0, f1, t, tau): x = T(int(t*SR)); f = f1+(f0-f1)*np.exp(-x/tau); return np.sin(2*np.pi*np.cumsum(f)/SR)
sat = lambda a, k: np.tanh(a*k)/np.tanh(k)
def crackle(t, rate, lo, hi):  # random snaps of burning metal
    o = np.zeros(int(t*SR)); 
    for _ in range(int(rate*t)): i = int(R.random()*(len(o)-900)); n = int(60+R.random()*500); o[i:i+n] += R.standard_normal(n)*np.exp(-np.arange(n)/(n/5))*R.random()**2
    return bp(o, lo, hi)
def grit(a, k=1.0):
    '''phone speakers play nothing below about 300 Hz, so give every thump a gritty mid-range copy of itself'''
    x = lp(a, 260, 3); x = x/(np.abs(x).max()+1e-9); g = bp(np.tanh(x*7)*(1+.5*lp(R.standard_normal(len(a)),900)), 240, 1500); return hp(a, 38) + g*np.abs(a).max()*.55*k
def save(n, a, peak=.9, fo=.05, br=80, loop=False):
    if not loop: k = int(fo*SR); a = a.copy(); a[-k:] *= np.linspace(1,0,k)
    a = a/np.abs(a).max()*peak; p = subprocess.run(['ffmpeg','-v','error','-y','-f','f32le','-ar',str(SR),'-ac','1','-i','-','-codec:a','libmp3lame','-b:a',f'{br}k',f'{OUT}/{n}.mp3'],input=a.astype(np.float32).tobytes()); assert p.returncode==0
    print(f'{n:12s} {len(a)/SR:5.2f}s rms {20*np.log10(np.sqrt((a**2).mean())):6.1f} dB  {os.path.getsize(f"{OUT}/{n}.mp3")//1024} KB')
def loop(a, L, xf=.12):  # seamless period of L seconds, followed by a repeat of its start, so any window of L seconds loops cleanly
    n, x = int(L*SR), int(xf*SR); b = a[:n+x].copy(); w = np.sqrt(np.linspace(0,1,x)); b[:x] = b[:x]*w + b[n:n+x]*w[::-1]; return np.concatenate([b[:n], b[:int(.3*SR)]])
os.makedirs(OUT, exist_ok=True)

# flare: squib thump, magnesium catching fire, fierce hiss that falls away behind the jet
for i,(m,k) in enumerate((('matchstick-1',.8),('matchstick-3',.72),('matchstick-2',.9))):
    L=2.7; t=T(int(L*SR)); burn=nz(L); b1=bp(burn,1500,7800)*(.35+.65*np.exp(-t/.5)); b2=bp(burn,500,1500)*np.exp(-t/.7); flut=.75+.25*lp(nz(L),14)*12
    body=(b1*1.5+b2*1.1)*np.clip(flut,.35,1.4)*np.minimum(1,t/.03)*np.exp(-t/1.0)
    thump=dec(sweep(210,58,.32,.05),.075); plate=load(f'impact-sounds/impactPlate_heavy_00{i}'); pop=cut(fs('firework-1'),0,.5)
    save(f'flare{i+1}', sat(mix(L,(thump,0,1.25),(plate,0,.8),(sp(pop,1.25),.004,.95),(sp(fs(m),k),.03,.9),(body,.02,1.5),(crackle(L,34,2200,9000)*np.exp(-t/1.1),0,.55)),1.5))

# cannon shells striking your own airframe: crack, sheet-metal ring, bits rattling off
for i in range(4):
    c=og(f'clang-{i%3+1}'); L=.95; crack=dec(hp(nz(.2),1200),.012); thud=dec(sweep(260,70,.25,.03),.055); slam=og(('ground_slam-2','ground_slam-5','ground_slam-3','ground_slam-2')[i])
    ring=dec(sp(cut(c,0,1.2),(1.35,1.6,1.15,1.85)[i]),.16); rat=dec(sp(cut(fs('casing-3'),4.1,4.6),.8+.12*i),.12); met=load(f'impact-sounds/impactMetal_heavy_00{i}')
    save(f'hit{i+1}', (lambda a: sat(lp(grit(a,1.1),7500,1)/np.abs(a).max(),1.2))(mix(L,(crack,0,1.9),(thud,0,.8),(slam,0,1.2),(met,.002,.9),(ring,.006,.75),(hp(rat,900),.07,.3),(dec(hp(nz(.5),2500),.09),.02,.12))))
# missile blast next to you: concussion, tearing metal, cockpit rattle
L=2.8; t=T(int(L*SR)); shock=dec(hp(nz(.1),400),.018); sub=dec(sweep(120,30,1.6,.12),.42)
save('hitbig', (lambda a: sat(lp(grit(a,1.1),7000,1)/np.abs(a).max(),1.25)*(.5+.5*np.exp(-t/.4)))(mix(L,(shock,0,2),(sub,0,1.5),(load('sci-fi-sounds/explosionCrunch_003'),0,1.6),(cut(fs('firework-1'),0,2),.0,1.3),(og('car_crash-1'),.05,1.1),(sp(og('clang-1'),.7),.09,.7),(sp(og('car_crash-2'),.8),.22,.5),(crackle(L,14,500,2600)*np.exp(-t/.8),0,.25),(brown(L)*np.exp(-t/.6),0,.5))), br=96)
# your rounds landing on them: short, far-off metallic knock
for i in range(2): save(f'them{i+1}', sat(mix(.34,(dec(bp(nz(.2),500,3200),.02),0,1.2),(load(f'impact-sounds/impactMetal_heavy_00{i+1}'),0,1),(dec(sp(cut(og(f'clang-{i+1}'),0,.5),2.1),.07),.004,.8),(dec(sweep(320,110,.2,.03),.04),0,.8)),1.5), peak=.8)

# explosions
def blast(L, dark):
    t=T(int(L*SR)); fire=lp(brown(L),420)*np.exp(-t/(.6))+bp(nz(L),180,1400)*np.exp(-t/.5)*.6; deb=crackle(L,9,300,2200)*np.exp(-t/1.2)*np.minimum(1,t/.25)
    a=mix(L,(dec(hp(nz(.12),300),.014),0,2.2),(dec(sweep(95,26,2.2,.16),.55),0,1.9),(sp(cut(og('gunshot-1'),0,.85,.3),.72),0,1.6),(cut(fs('firework-2'),.03,2.6,.6),.0,.8),(load('sci-fi-sounds/explosionCrunch_004'),.01,1.4),(fire,.01,1.2),(deb,.1,.7),(sp(og('thunder-1'),.9)*np.minimum(1,T(len(sp(og('thunder-1'),.9)))/.4),.2,.8))
    a=grit(a,1.1); a/=np.abs(a).max(); return sat(lp(a,min(dark,6500),1),1.25)*(.62+.38*np.exp(-t/.4))
save('boom', blast(4.4,9000), br=96, fo=.6); save('boomfar', lp(blast(4.6,2600),1500,2), br=64, fo=.8)

# twin-barrel cannon: real shot recordings at 24 a second, over a mechanical growl
shots=[cut(og(n),0,.28,.05) for n in ('gunshot-3',)]+[cut(og('gunshot-1'),0,.3,.05)]+[og('turret-2')]; P=1/24; N=24; tot=3; o=np.zeros(int((N*P*tot+.6)*SR)); R2=np.random.default_rng(3)
one=[]; 
for j in range(N): one.append((int(R2.integers(0,3)),.92+.16*R2.random(),.85+.3*R2.random(),R2.random()*.003))
for r in range(tot+1):
    for j,(s,k,g,d) in enumerate(one):
        a=dec(hp(sp(shots[s],k),180),.017,.0003)*g*(1,1.1,1.)[s]*1.5; i=int(((r*N+j)*P+d)*SR); n=min(len(a),len(o)-i); 
        if n>0: o[i:i+n]+=a[:n]
        b=dec(sweep(420,95,.06,.012),.009)*g*.8; n=min(len(b),len(o)-i)
        if n>0: o[i:i+n]+=b[:n]
o+=bp(R.standard_normal(len(o)),260,900)*.05; g=sat(lp(o,6500,1)/np.abs(o).max(),1.1); per=int(N*P*SR); g=np.concatenate([g[per:2*per],g[per:per+int(.3*SR)]]); save('gun', g, loop=True, br=96)
save('guntail', sat(mix(1.9,(cut(og('gunshot-1'),0,.8,.3),0,1),(cut(og('gunshot-1'),.1,.8,.4)*.35,.22,1),(dec(sp(og('gunshot-3'),.8),.4),0,.7),(lp(brown(1.9),300)*np.exp(-T(int(1.9*SR))/.4),0,.5)),1.4), fo=.5)

# missile: rail clunk, motor lights with a crack, roar tearing away in front
L=4.2; t=T(int(L*SR)); roar=nz(L); sw=np.concatenate([bp(roar[i:i+2205],300*f,3000*f) for i,f in ((i,2.2*np.exp(-i/SR/1.1)+.35) for i in range(0,len(roar),2205))])[:len(t)]
roar=(sw*1.5+lp(brown(L),240)*1.2)*np.minimum(1,np.maximum(0,t-.09)/.05)*(np.exp(-t/.85)+.12*np.exp(-t/2.2)); crk=1+.35*np.clip(lp(nz(L),18)*14,-1,1)*np.minimum(1,t)
save('missile', sat(mix(L,(og('lever-1'),0,.9),(load('impact-sounds/impactPlate_heavy_002'),.005,1.1),(cut(fs('firework-1'),0,1),.09,1.3),(sp(cut(fs('matchstick-3'),0,1),.6),.08,.6),(lp(roar*crk,5200,1)*.8,0,2.2),(cut(og('whoosh-3'),0,2.5,1.2),.12,.5)),1.15)*.999, br=96, fo=.8)

# re-arming: hoist whine, then each weapon locking onto its rail
L=.75; t=T(int(L*SR)); save('rearm1', sat(mix(L,(load('impact-sounds/impactPlate_heavy_004'),.0,1.),(sp(og('reload-2'),.9)[int(.95*SR):],.06,.9),(og('lever-2'),.2,.8),(dec(sp(og('clang-2'),1.2),.12),.21,.5)),1.4))
save('rearm0', sat(mix(1.5,(og('lever-1'),0,.9),(bp(nz(1.4),500,2200)*np.linspace(.2,.5,int(1.4*SR))*.35,.08,1),(sat(sweep(180,520,1.35,.6),2)*.035*np.minimum(1,T(int(1.35*SR))/.1),.1,1),(sp(og('reload-4'),.8),.05,.7),(og('lever-2'),1.3,.8)),1.2), peak=.7)

# burning, broken engine and pilot breathing on the mask
f=hp(og('campfire-2'),260); f=f/np.abs(f).max(); fl=nz(3.6); q=f[:int(3.4*SR)]*.8+(bp(fl,250,1700)*np.clip(1+lp(nz(3.6),9)*16,0,2.6))[:int(3.4*SR)]*.55+crackle(3.4,9,500,2600)*.18
save('fire', sat(loop(lp(q,3800),3.0),1.1), loop=True, peak=.8, br=64)
gr=bp(sp(og('car_crash-2'),.7),200,2600); gr=np.tile(gr[int(.3*SR):int(1.7*SR)],3); tt=T(len(gr)); rough=.72+.28*np.sin(2*np.pi*11*tt+3*lp(nz(len(gr)/SR),4)[:len(gr)]*8) # a rough, uneven growl; never fully off, or it sounds like broken playback
save('grind', sat(loop(lp(gr*rough*.55+bp(nz(len(gr)/SR),90,420)[:len(gr)]*rough*1.2,1500),2.4),1.1), loop=True, peak=.8, br=64)
b=og('breath-3'); save('breath', sat(bp(b,260,3400),1.4), peak=.8, br=64)
# a jet slicing past
L=2.6; t=T(int(L*SR)); w=np.exp(-((t-.55)/.32)**2)+.35*np.exp(-np.maximum(0,t-.55)/.6)*(t>.55); n=nz(L); hi=bp(n,700,5200); lo=lp(brown(L),260); up=np.clip(1-(t-.45)/.5,0,1)
save('pass', sat((hi*up*1.4+bp(n,150,900)*1.1+lo*1.6)*w,1.8), br=80, fo=.5)

# jet noise: turbulence swelling and tearing, and the afterburner with its crackle (steep pressure steps, not smooth noise)
L=4.; n=nz(L+.4); tb=1+.35*lp(R.standard_normal(len(n)),5)*40/6; j=(lp(hp(n,110),620,1)*1.25+lp(hp(n,420,1),5200,1)*.34)*np.clip(tb,.45,1.7); save('jet', loop(sat(j/np.abs(j).max(),1.6),L,.3), loop=True, peak=.8, br=96)
x=lp(R.standard_normal(len(n)),420,1); x/=x.std(); st=np.where(x>0,np.abs(x)**1.7,-np.abs(x)**.6); cr=np.maximum(0,np.diff(st,prepend=0)); cr=cr/cr.std(); a=bp(st/st.std(),55,1500)+bp(np.minimum(cr,3),400,3200)*.28; bur=np.clip(.9+lp(R.standard_normal(len(n)),9)*9,.6,1.35); a=a*bur; save('burner', loop(sat(a/np.abs(a).max(),1.2),L,.3), loop=True, peak=.85, br=96)
