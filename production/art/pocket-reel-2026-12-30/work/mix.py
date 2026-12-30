"""Offline stereo mix for the 50 s pocket animation. Run after exporting cues.json."""
from pathlib import Path
import json
import math
import re
import subprocess
import wave

import numpy as np

HERE = Path(__file__).resolve().parent
SR = 48000
SECONDS = 50
SOURCE_DIR = HERE.parents[1]/'battle-reel-2026-12-30'/'work'/'audio'
MUSIC_CHANGE_DB = -7.7
MASTER_TRIM = 1.38
N = round(SECONDS * SR)
T = np.arange(N) / SR
FX = np.zeros((N, 2))
ROOM = np.zeros_like(FX)
MUTE = np.zeros(N)
SHADE = np.zeros(N)
events = []
hits = []


def gain(d):
    return 10 ** (d / 20)


def db(x):
    return round(20 * math.log10(max(1.e-8, float(x))), 2)


def rms(x):
    return np.sqrt(np.mean(x * x))


def source(duration):
    path, = SOURCE_DIR.glob(f'music-{duration}s-*.wav')
    with wave.open(str(path), 'rb') as stream:
        assert stream.getparams()[:3] == (2, 2, SR)
        assert stream.getnframes() == round(duration * SR)
        data = stream.readframes(stream.getnframes())
    return np.frombuffer(data, dtype='<i2').astype(float).reshape(-1, 2) / 32768


def eq(x, hp, lp, air=0):
    # Smooth zero-phase crossover slopes. Padding keeps tails off the transient.
    n = len(x) + (30000 if len(x)==N else 2048)
    f = np.fft.rfftfreq(n, 1 / SR)
    response = (1 + (hp / np.maximum(.01, f)) ** 4) ** -.5
    response /= np.sqrt(1 + (f / lp) ** 6)
    if air:
        response *= 1 + (gain(air) - 1) * np.exp(-.5*((f-2700)/1450)**2)
    return np.fft.irfft(np.fft.rfft(x, n=n, axis=0) * response[:, None],
                        n=n, axis=0)[:len(x)]


music, kit, dragon, storm = map(source, (38.4, 25, 6, 7.2))
clips = {
    # Source, in, transient, out. Transients remain pinned when resampling.
    'paper': (kit,.220,.307,.620), 'fold': (kit,.295,.373,.506),
    'tap': (kit,2.574,2.602,2.781), 'stone': (kit,2.913,2.940,3.152),
    'wick': (kit,5.164,5.322,5.458), 'jade': (kit,7.515,7.614,7.756),
    'ring': (kit,7.795,7.834,8.580), 'swell': (kit,10.165,10.660,11.850),
    'flap': (kit,10.280,10.572,11.111), 'crush': (kit,15.36,15.966,16.938),
    'boom': (kit,15.910,15.968,16.563), 'chips': (kit,16.182,16.270,16.81),
    'split': (kit,20.051,20.355,20.905), 'spark': (kit,20.310,20.356,20.66),
    'edge': (kit,22.493,22.525,23.331), 'swish': (kit,22.499,22.525,22.702),
    'roar': (dragon,.46,.614,3.356), 'ignite': (dragon,.490,.619,1.075),
    'wing': (dragon,1.225,1.535,2.895),
    'static': (storm,1.526,2.297,2.398), 'fizz': (storm,2.059,2.340,2.397),
    'snap': (storm,2.367,2.402,2.941), 'slap': (storm,2.375,2.401,2.687),
    'bolt': (storm,3.024,3.143,4.931), 'knock': (storm,3.076,3.133,3.55),
    'roll': (storm,3.595,3.748,5.942),
}


def place(bus, sample, index):
    lo, hi = max(0, index), min(len(bus), index + len(sample))
    if hi > lo:
        bus[lo:hi] += sample[lo-index:hi-index]


def cue(at, name, level, pitch=1., pan=0., hp=80., lp=11500., send=-20.,
        width=.67, reverse=False, air=0, tail=.32):
    """Resample source, tame side or sub build-up and set a 30 ms body level."""
    src, start, accent, end = clips[name]
    samples = src[round(start*SR):round(end*SR)]
    dt = (accent - start) / pitch
    if reverse:
        samples = samples[::-1]
        dt = (end - accent) / pitch
    u = np.arange(0., len(samples)-1, pitch)
    idx = u.astype(int)
    y = samples[idx] + (samples[idx+1]-samples[idx]) * (u-idx)[:, None]
    size = len(y)
    y[:144] *= np.linspace(0,1,144)[:, None] ** 2
    out = max(96, int(size * tail))
    y[-out:] *= np.cos(np.linspace(0,np.pi*.5,out))[:, None] ** 2
    y = eq(y, hp, lp, air)
    # A centre anchor for anti-correlated thunder on a single phone speaker.
    if src is storm:
        y = .70*y + .30*y[:, :1]
    mono = y.mean(1,keepdims=True)
    y = mono + width*(y-mono)
    e = np.cumsum(np.r_[0, np.square(y).mean(1)])
    step = min(size, round(.030*SR))
    peak = math.sqrt(np.max(e[step:]-e[:-step])/step)
    y *= gain(level)/max(peak,1.e-6)
    y *= np.sqrt([1-pan, 1+pan])
    index = round((at-dt)*SR)
    place(FX, y, index)
    place(ROOM, y * gain(send), index)
    events.append(dict(t=round(at,5), cue=name, pitch=round(pitch,3),
                       body_dB=round(level,2), pan=round(pan,3)))


def dip(at, fall, hold, release, depth, shade=0):
    # Avoid cumulative pumping if multiple effects land on the same beat.
    a=max(0,round(SR*(at-fall)))
    b=min(N,round(SR*(at+hold+release)))
    env=np.interp(T[a:b]-at,[-fall,0.,hold,hold+release],[0,1,1,0])
    env=.5-.5*np.cos(np.pi*env)
    MUTE[a:b]=np.maximum(MUTE[a:b],depth*env)
    SHADE[a:b]=np.maximum(SHADE[a:b],shade*env)


def attacks():
    attacks=json.loads((HERE/'cues.json').read_text(encoding='utf-8-sig'))
    # Keep the visually most important center/accent first in each cluster.
    selected=[]
    priority = ((2.95,4.01),(6.92,8.95),(11.31,12.51),(13.58,16.1),
                (19.26,26.68),(27.78,28.71),(30.48,33.04),(34.9,37.32),
                (38.66,41.19),(42.48,45.22),(46.79,50.0))
    for e in sorted(attacks,key=lambda q:(not q['crit'],q['t'])):
        t=e['t']
        if any(a<t<b for a,b in priority):
            continue
        if any(abs(t-s['t'])<(.95 if s['hero']==e['hero'] else .385)
               for s in selected):
            continue
        selected.append(e)
    for i,e in enumerate(sorted(selected,key=lambda q:q['t'])):
        h,t,c=e['hero'],e['t'],e['crit']
        p=(e['x']-360)/1000
        r=(.97,1.09,.89,1.04,.95,1.12,1.0)[i%7]
        lead=max(e['launch']+.014,t-.113)
        d=(2.5 if c else 0)+(-3.8 if t<1.4 else 0)
        if h=='wind':
            cue(lead,'swish',-26+d,1.23*r,p*.6,340,7300,reverse=True)
            cue(t,'wick',-23+d,.91*r,p,380,9000)
            cue(t,'stone',-26+d,1.21*r,p,140,1300)
        elif h=='fire':
            cue(lead,'flap',-27+d,2.15*r,p/2,165,5600)
            cue(t,'ignite',-21.4+d,1.74*r,p,95,7300,air=1.5)
            cue(t,'fold',-25+d,.82*r,p,700,7800)
        elif h=='ice':
            cue(lead,'ring',-28+d,1.53*r,p*.6,1100,8200)
            cue(t,'edge',-23+d,1.24*r,p,320,12600)
            cue(t+.035,'chips',-26+d,1.65*r,p,410,5700)
        elif h=='water':
            cue(t,'snap',-23+d,1.47*r,p,175,5400)
            cue(t+.023,'chips',-27+d,1.53*r,p,245,3100,reverse=True)
        elif h=='thunder':
            cue(lead,'fizz',-29+d,1.57*r,p/2,790,9600)
            cue(t,'spark',-22.6+d,1.38*r,p,180,9200)
            cue(t+.009,'knock',-26+d,2.05*r,p,130,2700)
        if c:
            cue(t,'boom',-21,.98*r,p/2,73,2150,send=-15)
            cue(t+.012,'jade',-23,1.03*r,p,1450,10600)
            dip(t,.046,.056,.2,1.6)
        else:
            dip(t,.025,.02,.13,.72)
        hits.append(e)
    return len(attacks)


def summon(start,r):
    # Button against the right edge of the wall meter. Land closer to the centre.
    cue(start,'tap',-23.5,1.07*r,.265,180,4150)
    cue(start+.029,'jade',-26.5,1.16*r,.265,730,10350)
    cue(start+.235,'wick',-29,.91*r,.175,510,8400,reverse=True)
    cue(start+.48,'stone',-22.8,1.14*r,.14,160,4140)
    cue(start+.49,'ring',-23.8,1.14*r,.14,1530,10600,send=-12,tail=.55)
    dip(start+.46,.12,.05,.24,1.2)


def merge():
    cue(7.20,'jade',-24.6,.87,.17,710,10500)
    cue(7.20,'tap',-25,.95,.17,235,3810)
    cue(7.76,'paper',-27,1.25,.13,550,8970,reverse=True)
    cue(8.26,'flap',-27.7,1.07,.06,160,5700,reverse=True)
    cue(8.52,'ring',-25,.98,.01,1650,10300,reverse=True)
    cue(8.58,'stone',-21.7,.95,.04,265,3680)
    cue(8.58,'jade',-20.7,.98,.04,1030,11270,send=-11)
    cue(8.607,'edge',-24.2,1.14,.07,1450,10800,send=-14)
    cue(8.697,'ring',-21.9,1.22,.05,1350,10680,send=-10)
    dip(8.55,.24,.11,.33,2.6,.12)


def hand():
    dip(19.54,.16,3.79,.56,3.0,.45)
    cue(19.50,'tap',-22,.82,0,140,4130)
    cue(19.52,'jade',-24.4,.94,0,1340,9800)
    cue(19.63,'flap',-22.8,1.55,0,105,6500)
    for i in range(3):
        pan=(i-1)*.33
        t=19.7+.1*i
        cue(t,'paper',-24.2+i*.64,(1.53,1.7,1.87)[i],pan,350,10000)
        cue(t+.007,'tap',-24.5,(.81,.98,1.14)[i],pan,210,3500)
    cue(20.03,'ring',-26,1.09,0,1100,10200)
    cue(22.55,'stone',-21.4,1.11,0,136,4400)
    cue(22.55,'jade',-20.6,1.05,0,1050,12500)
    cue(23.23,'wick',-23,.74,0,615,11500,reverse=True)
    cue(23.30,'edge',-18.8,1.15,0,266,12400,send=-12)
    cue(23.30,'knock',-20,1.31,0,73,1280)
    cue(23.336,'ring',-22.5,1.27,0,1600,13100,send=-11)
    cue(23.75,'swell',-25.2,1.66,0,145,6400)
    cue(24.11,'paper',-26.7,1.14,0,345,6600,reverse=True)
    cue(24.16,'jade',-24,1.42,0,980,13100)
    dip(23.30,.08,.09,.26,4.8,.34)


def flame(start,variant):
    r=(1.,1.087)[variant]
    dip(start+.24,.23,.17,.2,2.2,.22)
    cue(start+.145,'wick',-25,.67,-.03,640,7700,reverse=True)
    cue(start+.33,'flap',-20.5,1.03,-.09,65,4300,reverse=True)
    launch=start+.55
    dip(launch,.115,.24,.29,3.5,.06)
    cue(launch,'roar',-15.8,1.17*r,-.04,56,9700,send=-17,air=2.2,tail=.54)
    cue(launch,'split',-21,.94*r,-.14,240,8500)
    cue(launch+.25,'swell',-20.5,1.39,.10,120,6800)
    burst=start+.94
    cue(burst,'boom',-17.5,1.14*r,.13,58,4200)
    cue(burst+.052,'spark',-22.1,.74*r,.14,720,8200)
    cue(burst+.26,'slap',-24.5,.9*r,-.13,440,8400)
    cue(burst+.52,'crush',-16.7,.96*r,-.03,51,6000,send=-13)
    cue(burst+.54,'fold',-20,.93*r,-.04,560,10300)
    dip(burst,.055,.068,.16,3.6)
    dip(burst+.52,.078,.155,.37,3.4)


def lightning(start,variant):
    r=(1.,.92,1.)[variant]
    cue(start+.46,'static',-22.4,1.52*r,0,1340,11800)
    cue(start+.295,'swell',-23.3,1.88,.04,61,3300,reverse=True)
    dip(start+.34,.31,.14,.25,2.7,.17)
    for i in range(3):
        t=start+.55+i*.5
        pan=(.16,-.14,.01)[i]
        speed=(1.29,1.06,.89)[i]*r
        cue(t-.07,'fizz',-25+i*1.1,1.28,pan,1400,8800)
        cue(t,'spark',-18.7,speed,pan,180,11900,send=-14)
        cue(t+.009,'snap',-21.2,speed,pan/3,330,8700)
        if i<2:
            cue(t+.018,'knock',-17.8+i*.6,1.34*speed,pan/2,86,6500,send=-13)
            dip(t,.068,.078,.197,3.3)
        else:
            cue(t,'bolt',-15.9,speed,0,51,7100,send=-14,width=.46,tail=.57)
            cue(t+.095,'wick',-23.3,.60,-.04,840,8900,send=-13)
            cue(t+.029,'boom',-17.6,.82,0,40,1800,send=-15)
            cue(t+.07,'edge',-21.9,.79,.12,760,9700,send=-14)
            cue(t+.223,'chips',-24,1.16,-.17,225,7300)
            dip(t,.098,.12,.36,5.1)


def boss():
    cue(28.07,'wing',-20.2,1.37,-.09,166,10300,send=-12,reverse=True)
    cue(28.19,'flap',-19.9,.94,.08,62,3600)
    cue(28.71,'flap',-21.5,1.18,-.07,81,2900)
    dip(28.04,.15,.19,.29,1.8)
    for i in range(3):
        t=35.1+i*.50
        p=(-.17,.18,0.)[i]
        cue(t,'swish',-23,1.18-.08*i,p/2,320,8400)
        cue(t+.064,'flap',-23.5,1.78+i*.14,p,118,7200)
        hit=t+.70
        cue(hit,'stone',-20.1,.86-.09*i,p,95,4500)
        cue(hit,'boom',-22+.55*i,1.28-.18*i,p*.6,58,2400)
        cue(hit+.036,'chips',-25,1.35-.16*i,p,460,8700)
        dip(hit,.042,.021,.21,1.7)
    # Last fire impact is a separate event, not a retrigger of the crit voice.
    end=47.45
    dip(end-.26,.215,.09,.15,3.5,.42)
    cue(end-.315,'ignite',-21,1.35,0,125,6800)
    cue(end-.052,'wick',-23.4,.82,0,580,9000,reverse=True)
    cue(end,'crush',-15.7,.92,0,42,8300,send=-13)
    cue(end,'split',-17.5,.83,.03,370,11100,send=-12)
    cue(end+.043,'knock',-17.8,.86,0,64,2000)
    cue(end+.086,'ignite',-21,.79,-.09,88,5500)
    cue(end+.238,'chips',-22,.78,.16,285,6800)
    dip(end,.075,.152,.34,4.4)
    cue(48.55,'edge',-22,1.08,0,420,12400,send=-12)
    cue(48.58,'ring',-22,1.19,0,1350,14500,send=-10)


def splice(a,b,out_at,in_at,left,right):
    L,R=round(left*SR),round(right*SR)
    i,j=round(out_at*SR),round(in_at*SR)
    phase=(np.arange(L+R)+.5)/(L+R)
    t=.5-.5*np.cos(np.pi*phase)
    left_clip=a[i-L:i+R]
    right_clip=b[j-L:j+R]
    # Compensate for common content where the repeated hook overlaps.
    corr=np.clip((left_clip*right_clip).mean()/(rms(left_clip)*rms(right_clip)),0,1)
    out_weight=np.cos(t*np.pi*.5)[:,None]
    in_weight=np.sin(t*np.pi*.5)[:,None]
    q=(left_clip*out_weight + right_clip*in_weight)/np.sqrt(1+2*corr*out_weight*in_weight)
    return np.concatenate((a[:i-L],q,b[j+R:]),axis=0)

def arrange(song):
    # All cuts sit on the source's 150 bpm beat grid. Bring back the opening
    # percussion figure over the card break, then the full hook and original coda.
    reprise=splice(song,song,19.6,1.6,.088,.065)
    # Equivalent offset of four bars (+6.4 s) at the common D-minor phrase.
    result=splice(reprise,song,29.45,17.85,.219,.163)
    assert result.shape==(N,2)
    assert np.array_equal(result[:19*SR],song[:19*SR])
    assert np.array_equal(result[-20*SR:],song[-20*SR:])
    return result


def master():
    # Sparse early reflections. Preserve the dry core and mono impact.
    reflections=eq(ROOM,270,5600)
    for i,delay in enumerate((.034,.053,.085,.128,.187,.279)):
        place(FX,reflections[:,::-1 if i%2==0 else 1]*gain(-3.5*i),round(delay*SR))
    score=arrange(music)
    under=eq(score,32,15500)
    low=eq(score,42,1870)
    stem=(under + (low-under)*SHADE[:,None])*gain(MUSIC_CHANGE_DB-MUTE[:,None])
    out=stem + FX
    out[-round(SR*.11):] *= np.linspace(1,0,round(SR*.11))[:,None]
    # 2 ms blocks, short lookahead with smooth stereo-linked gain recovery.
    out *= gain(MASTER_TRIM)
    block=96
    peak=np.max(np.abs(out.reshape(-1,block,2)),axis=(1,2))
    reduction=np.maximum(0.,20*np.log10(peak+1.e-9)+1.75)
    for i in range(len(reduction)-2,-1,-1):
        reduction[i]=max(reduction[i],reduction[i+1]-1.1)
    for i in range(1,len(reduction)):
        reduction[i]=max(reduction[i],reduction[i-1]*.964)
    reduction=np.maximum.reduce((np.r_[reduction[0],reduction[:-1]],reduction,
                                 np.r_[reduction[1:],reduction[-1]]))
    curve=np.interp(np.arange(N),np.arange(len(peak))*block+block/2,reduction)
    out*=gain(-curve[:,None])
    assert np.isfinite(out).all() and np.max(abs(out)) < .99
    stem*=gain(MASTER_TRIM-curve[:,None])
    stem[-round(SR*.11):] *= np.linspace(1,0,round(SR*.11))[:,None]
    return out,stem,reduction


if __name__ == '__main__':
    count=attacks()
    summon(3.2,1.0)
    merge()
    summon(11.6,1.10)
    hand()
    for idx,start in enumerate((24.5,38.9)):
        flame(start,idx)
    for idx,start in enumerate((13.8,30.8,42.8)):
        lightning(start,idx)
    boss()
    mix,bed,limit=master()
    wav=HERE / 'mix.wav'
    with wave.open(str(wav),'wb') as w:
        w.setparams((2,2,SR,N,'NONE','not compressed'))
        w.writeframes(np.rint(mix*32767).astype('<i2').tobytes())
    meter=subprocess.run(['ffmpeg','-hide_banner','-nostdin','-i',str(wav),'-af',
                          'loudnorm=I=-14:TP=-1.0:LRA=10:print_format=json','-f','null','-'],
                         capture_output=True,check=True).stderr.decode(errors='replace')
    stats=json.loads(re.findall(r'\{[^{}]*"input_i"[^{}]*\}',meter)[-1])
    summary=dict(duration_s=SECONDS,sample_rate=SR,channels=2,frames=N,
                 peak_dbfs=db(abs(mix).max()),rms_dbfs=db(rms(mix)),
                 mono_rms_dbfs=db(rms(mix.mean(1))),
                 integrated_lufs=float(stats['input_i']),true_peak_dbtp=float(stats['input_tp']),
                 range_lu=float(stats['input_lra']),max_limiter_db=round(float(limit.max()),2),
                 limiter_over_1dB_percent=round(float(np.mean(limit>1)*100),2),
                 score='battle-reel-2026-12-30',music_change_db=MUSIC_CHANGE_DB,
                 vs_previous_quiet_db=MUSIC_CHANGE_DB+3.,source_bpm=150,playback_rate=1.0,
                 join_seconds=[19.60,29.45],overlap_ms=[153,382],
                 music_rms_dbfs=db(rms(bed)),fx_rms_dbfs=db(rms(mix-bed)),
                 fx_input_gain_change_db=0.,master_gain_db=MASTER_TRIM,
                 attacks_seen=count,attacks_played=len(hits),layers=len(events))
    print(json.dumps(summary,indent=2))
    summary['selected_attacks']=hits
    summary['events']=sorted(events,key=lambda e:e['t'])
    (HERE/'audio-review.json').write_text(json.dumps(summary,indent=2)+'\n',encoding='utf-8')
