"""Render the project's approved sound-design cues without the film's camera or score.

Python 3, NumPy and ffmpeg. Run with --write to rebuild the reel_* samples and
their bank entries, or --check to verify the bank, durations and decoded peaks.
Use --ice-only for the phoenix and orb or --thunder-only for the first chain contact.
"""
import argparse
import importlib.util
import json
from pathlib import Path
import subprocess
import sys

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
RES = ROOT / 'src/creator/assets/resources'
BANK = RES / 'audio_bank.json'
REEL = ROOT / 'production/art/pocket-reel-2026-12-30/work'
SR = 48000
GODS = ('wind', 'water', 'fire', 'thunder', 'ice')


def phoenix(mix):
    """Carve the answering chirps and the long rising call out of two original Sound takes."""
    import wave
    def sound(name):
        with wave.open(str(ROOT / 'production/art/crest-2026-12-30' / (name+'.wav')), 'rb') as stream:
            assert stream.getparams()[:3] == (2, 2, SR)
            return np.frombuffer(stream.readframes(stream.getnframes()),'<i2').reshape(-1,2)/32768
    long, short = sound('soar'), sound('trill')
    # Keep the large bird's breath and uneven throat vibrations. Time the
    # rise, break, then the final glide against the unfurling of the wings.
    t=np.arange(round(SR*1.98))/SR
    def curved(start, rate):
        frame=start*SR+np.cumsum(rate)
        idx=np.minimum(frame.astype(int),len(long)-2)
        k=np.minimum(1.,frame-idx)[:,None]
        return (1.-k)*long[idx]+k*long[idx+1]
    phases=[0,.1,.185,.26,.315,.42,.55,.65,.88,1.06,1.17,1.28,1.42,1.64,1.98]
    rate=np.interp(t,phases,[1.21,1.32,1.61,1.68,1.74,1.83,1.79,1.71,1.67,1.63,1.55,1.59,1.76,1.64,1.47])
    breath=np.interp(t,phases,[0,.06,.35,.96,1,.89,.8,.75,.64,.61,.62,.58,.53,.45,0])
    upper=curved(.17,rate)
    body=curved(.098,rate*.501+np.sin(7*t)*.011)
    voice=(upper+.24*body)*breath[:,None]
    mix.clips['soar']=(voice,0,.073,len(t)/SR)
    mix.clips['trill']=(short,0,.08,len(short)/SR)


def frozen_voices(mix):
    """Seed the existing ice fragment kit independently of the phoenix recording."""
    rng = np.random.default_rng(9065)
    tau = 2 * np.pi
    t = np.arange(round(SR*1.43))/SR
    # Consume the exact historical noise prefix so regenerating the small
    # orb leaves its audio sample byte-identical to the previous build.
    for step in (.082,.014,.008,.0013):
        rng.standard_normal(len(np.arange(0,t[-1]+step,step)))
    rng.standard_normal((len(t),2))
    # Non-harmonic shards with short, differently damped modes. Seeded panning
    # and delayed secondary splinters stay inside one bounded playback voice.
    def shards(name,length,scatter,count,base):
        y = np.zeros((round(SR*length),2))
        for i in range(count):
            start = 0 if i == 0 else round(rng.uniform(.008, scatter)*SR)
            x = t[:min(len(y)-start,round(SR*.38))]
            f = base*(1 if i==0 else rng.uniform(.75,1.82))
            pan = rng.uniform(-.45,.45)
            modes = np.zeros(len(x))
            for j,ratio in enumerate((1.,1.73,2.87,4.32)):
                ring = np.exp(-x*(14+9*j)*rng.uniform(.66,1.5))
                modes += .65**j * ring*np.sin(tau*f*ratio*x + .5*np.exp(-x*205))
            env = (1-np.exp(-x*3100))*(1 if i==0 else rng.uniform(.18,.46))
            y[start:start+len(x)] += (modes*env)[:,None]*np.sqrt([1-pan,1+pan])
        mix.clips[name] = (y,0,0,length)
    shards('plume',.82,.54,20,1450)
    shards('rime',.54,.205,12,1120)


def parts():
    """Collect the actual authored layers, including the original pitch, pan and EQ."""
    spec = importlib.util.spec_from_file_location('pocket_mix', REEL / 'mix.py')
    mix = importlib.util.module_from_spec(spec)
    sys.dont_write_bytecode = True
    spec.loader.exec_module(mix)
    assert mix.SR == SR
    cue = mix.cue
    calls = []
    mix.cue = lambda *a, **kw: calls.append((a, kw))
    mix.attacks()
    # The original film selects audible accents first. Isolate each of the two
    # struck layers instead of slicing adjacent, overlapping sounds out of FX.
    selections = {god: [] for god in GODS}
    for hit in mix.hits:
        god = hit['hero']
        lead = [] if god == 'water' else [calls.pop(0)]
        pair = [calls.pop(0), calls.pop(0)]
        assert abs(pair[0][0][0]-hit['t']) < 1.e-6
        if hit['crit']:
            del calls[:2]
        else:
            selections[god].append((lead, pair))
    assert not calls
    # One second of pre-roll is enough for the longest reversed swell.
    mix.FX = np.zeros((4*SR, 2))
    mix.ROOM = np.zeros_like(mix.FX)

    def render(key, layers, origin, duration, target, group, priority, gap,
               repeat=0, family='', pre=.018, duck=0.):
        mix.FX.fill(0)
        mix.ROOM.fill(0)
        for a, kw in layers:
            cue(1. + a[0] - origin, *a[1:], **kw)
        room = mix.eq(mix.ROOM, 270, 5600)
        for i, delay in enumerate((.034, .053, .085, .128, .187, .279)):
            mix.place(mix.FX, room[:, ::-1 if i % 2 == 0 else 1]*mix.gain(-3.5*i), round(SR*delay))
        start = round((1.-pre)*SR)
        x = mix.FX[start:start+round(duration*SR)].copy()
        for end, length in ((x, .002), (x[::-1], min(.12, duration*.29))):
            n = round(length*SR)
            end[:n] *= np.sin(np.linspace(0, np.pi/2, n))[:, None]**2
        # Keep peak headroom for the other voices, without trimming the quiet tail.
        gain = .56
        limit = (.34 if priority >= 5 else .26)/gain
        amount = mix.gain(target)/gain/level(x)
        for _ in range(4):
            y = limit*np.tanh(x*amount/limit)
            amount *= min(1.33, mix.gain(target)/gain/level(y))
        meta = dict(duration=duration, priority=priority, gap=gap, group=group, gain=gain)
        if repeat:
            meta['repeat'] = repeat
        if family:
            meta['family'] = family
        if duck:
            meta['duck_db'] = duck
        return 'reel_'+key, y, meta, target

    for god in GODS:
        choices = selections[god]
        lead, pair = next(v for v in choices if v[1][0][0][0]>=1.4)
        if lead:
            at, name = lead[0][0][:2]
            # The first film accent is deliberately softened under the opening.
            # Use the normal attack level for battles that are already in progress.
            body = {'swish':-26,'fizz':-29,'flap':-27,'ring':-28}[name]
            yield render('lift_'+god, lead, at, .27, body, 'lift', 2, .385, .95, pre=.054 if god=='thunder' else .09)
        # Restore the film's seven pitch steps. Take the layer relationships from
        # the actual released cue for this element rather than pitching an MP3.
        base_pitch = dict(wind=.91, fire=1.74, ice=1.24, water=1.47, thunder=1.38)[god]
        reference=pair[0][0][3]/base_pitch
        for i, pitch in enumerate((.97,1.09,.89,1.04,.95,1.12,1.0)):
            layers=[((*a[:3],a[3]*pitch/reference,*a[4:]),kw) for a,kw in pair]
            yield render(god+str(i), layers, layers[0][0][0], .41, -21.4 if god == 'fire' else -22,
                         'impact', 4, .385, .95, 'impact_'+god, duck=.72)
        # A critical is a single voice, including the elemental transient, boom and jade.
        at = pair[0][0][0]
        strong = [((a[0], a[1], a[2]+2.5, *a[3:]), kw) for a, kw in pair]
        strong += [((at,'boom',-21,.98,0,73,2150),dict(send=-15)),
                   ((at+.012,'jade',-23,1.03,0,1450,10600),{})]
        yield render('crit_'+god, strong, at, .53, -18.5, 'critical', 5, .52, .95, duck=1.6)

    mix.lightning(0, 0)
    yield render('storm', calls[:2], .15, .42, -22, 'core', 6, .72, pre=0, duck=2.7)
    for i in range(3):
        at = .55+i*.5
        layers = calls[2+4*i:2+4*(i+1) if i < 2 else None]
        assert layers[0][0][1] == 'fizz' and layers[1][0][1] == 'spark'
        yield render('bolt'+str(i), layers, at, (.43,.48,1.13)[i], (-17.8,-17.2,-15.9)[i],
                     'strike', 9+i, .26, pre=.032, duck=5.1 if i==2 else 3.3)
    calls.clear()
    mix.flame(0, 0)
    yield render('roar', calls[:5], .55, 1.55, -16.2, 'core', 6, .72, pre=.11, duck=3.5)
    yield render('crush', calls[5:], .94, 1.13, -16.7, 'dragon_hit', 9, .26, pre=.024, duck=3.4)
    calls.clear()
    mix.hand()
    for key,start,end,length,level_db in [('open',19.50,22,.82,-21.5),('pick',22.55,23,.42,-20.5),('confirm',23.23,25,1.21,-18.5)]:
        layers=[(a,kw) for a,kw in calls if start<=a[0]<end]
        assert layers
        yield render('offer_'+key,layers,start,length,level_db,'interface',7,.08)

    # Anchor the call after the opening wingbeat. Separate admission groups
    # let the phoenix and dragon sound on the same beat. The smaller orb never calls.
    frozen_voices(mix)
    phoenix(mix)
    yield render('wing', [
        ((.115,'flap',-26,1.04,-.18,250,4100),dict(send=-18)),
        ((.095,'plume',-31,.88,.17,1200,9200),dict(send=-13)),
        ((.116,'trill',-21,.505,.12,820,6200),dict(width=.32,send=-11)),
        ((.203,'trill',-29,.335,-.19,540,4700),dict(send=-14)),
        ((.368,'soar',-20.5,1.02,0,275,5600),dict(send=-10,width=.58,tail=.22,air=-2.2)),
        ((1.29,'plume',-30,.86,-.19,680,8000),dict(send=-11)),
        ((1.27,'trill',-26,.53,.17,840,6800),dict(send=-11)),
        ((.97,'flap',-30,1.19,.21,220,6300),dict(send=-14)),
    ],0,2.47,-21.,'phoenix',7,1.05,duck=2.9)
    yield render('orb', [
        ((.020,'rime',-21,1.03,.02,450,7200),dict(send=-16)),
        ((.081,'flap',-25,1.97,0,480,6100),{}),
        ((.057,'chips',-24,1.93,-.12,940,9600),{}),
    ],0,.65,-20.4,'ice_orb',5,.48,duck=1.3)

    # The new skills share the reel's own transient kit. Match each material
    # to its action: rushing air, breaking water, crystal wings and ground ice.
    skills={
        'gust':[(0,'swish',-21,.76),(.026,'flap',-23,1.35),(.083,'wick',-21,.82),(.19,'swish',-26,1.47)],
        'focus':[(0,'spark',-21,1.55),(.015,'knock',-22,1.09),(.047,'snap',-23,1.29),(.115,'fizz',-27,1.35)],
        'vortex':[(0,'swish',-22,.82),(.08,'swell',-22,1.03),(.19,'flap',-21,.73),(.42,'swish',-24,.70),(.77,'flap',-24,1.07)],
        'tide':[(0,'snap',-20,.85),(.04,'boom',-23,1.2),(.10,'chips',-20,.69),(.32,'flap',-22,.84),(.44,'ring',-26,1.29)],
        'claw':[(0,'swish',-24,1.38),(.038,'slap',-20,1.36),(.081,'chips',-24,1.45)],
        'frost':[(0,'ring',-27,1.64),(.35,'knock',-20,1.25),(.358,'edge',-21,1.72),(.41,'chips',-21,.95)]}
    for key,parts_ in skills.items():
        layers=[((t,name,level_db,pitch,0,115,10800),{}) for t,name,level_db,pitch in parts_]
        if key in ('gust','focus'):
            yield render(key,layers,0,.52 if key=='gust' else .57,-20,key,5,.48,duck=1.2)
        elif key=='claw':
            yield render(key,layers,0,.39,-21,'skill',5,.48,duck=1.2)
        else:
            yield render(key,layers,0,1.26,-18.3,
                         key if key in ('tide','frost') else 'core',6,.72,duck=2.6)


def level(x):
    energy = np.cumsum(np.r_[0., np.square(x).mean(axis=1)])
    n = round(.03*SR)
    return np.sqrt(np.max(energy[n:]-energy[:-n])/n)


def ffmpeg(*args, data=None):
    return subprocess.run(['ffmpeg','-nostdin','-loglevel','error',*args], input=data,
                          check=True, stdout=subprocess.PIPE).stdout


def local_effect(key, config):
    """Use a complete local-only take if present. The authored pack is the fallback."""
    name = 'phoenix' if key == 'reel_wing' else 'thunder-contact'
    path = ROOT / 'production/local-audio' / (name+'.wav')
    if not path.exists():
        return None
    raw = ffmpeg('-i',str(path),'-ar',str(SR),'-ac','1','-f','f32le','pipe:1')
    source = np.frombuffer(raw,'<f4')
    if not 0 < len(source) <= 5 * SR or np.max(np.abs(source)) > 1.:
        raise ValueError('Invalid local effect: '+name)
    pcm = np.repeat(source[:,None],2,axis=1)
    # No synthesis, pitch shift, time stretch or additional mix layers.
    duration = round(len(source)/SR,4)
    if key == 'reel_wing':
        return pcm, dict(config,duration=duration,gain=.53), -20.5
    # A cast is audible once at first contact. A paired chain shares its gap,
    # independent of the longer repeat window for ordinary impact variants.
    return pcm, dict(duration=duration,gain=.50,group='discharge',gap=.4,
                     priority=config['priority'],duck_db=config['duck_db']), -22


def main():
    parser = argparse.ArgumentParser()
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument('--write', action='store_true')
    mode.add_argument('--check', action='store_true')
    subset = parser.add_mutually_exclusive_group()
    subset.add_argument('--ice-only', action='store_true',
                        help='Limit changed and verified clips to the phoenix and ice orb')
    subset.add_argument('--phoenix-only',action='store_true',
                        help='Only rebuild the large bird and its audio bank entry')
    subset.add_argument('--thunder-only',action='store_true',
                        help='Only rebuild the first chain contact and its audio bank entry')
    parser.add_argument('--preview',type=Path,help='Write the uncompressed, mastered phoenix to a new WAV')
    args = parser.parse_args()
    bank = json.loads(BANK.read_text(encoding='utf8'))
    if args.write and not (args.ice_only or args.phoenix_only or args.thunder_only):
        bank['clips']['bless'].update(group='bless',priority=5,gap=.48)
    assert bank['clips']['bless']['group']=='bless'
    total = 0
    for key, pcm, config, target in parts():
        if args.ice_only and key not in ('reel_wing', 'reel_orb'):
            continue
        if args.phoenix_only and key!='reel_wing':
            continue
        if args.thunder_only and key!='reel_thunder0':
            continue
        if key in ('reel_wing','reel_thunder0'):
            override = local_effect(key,config)
            if override is not None:
                pcm,config,target = override
        if args.preview and key=='reel_wing':
            import wave
            with args.preview.open('xb') as out, wave.open(out,'wb') as w:
                w.setparams((2,2,SR,0,'NONE','not compressed'))
                w.writeframes(np.rint(pcm*32767).astype('<i2').tobytes())
        path = RES / 'sfx' / (key+'.mp3')
        if args.write:
            ffmpeg('-y','-f','f32le','-ar',str(SR),'-ac','2','-i','pipe:0',
                   '-map_metadata','-1','-ar','32000','-b:a','96k',str(path),
                   data=pcm.astype('<f4').tobytes())
            bank['clips'][key] = config
        assert config == bank['clips'][key], key
        raw = ffmpeg('-i',str(path),'-ar',str(SR),'-ac','2','-f','f32le','pipe:1')
        audio = np.frombuffer(raw, '<f4').reshape(-1,2)*config['gain']
        body = 20*np.log10(level(audio))
        peak = 20*np.log10(np.max(abs(audio)))
        mono = 20*np.log10(level(audio.mean(axis=1,keepdims=True)))
        print(f'{key:21} {len(audio)/SR:.3f}s {body:.2f} dBFS peak {peak:.2f} mono {mono:.2f}')
        assert abs(len(audio)/SR-config['duration']) < .002 and abs(body-target)<1.4, key
        assert peak < -7. and mono > body-6., key
        total += path.stat().st_size
    for key, holds in {
        'core': {'impact':.68,'lift':.58},
        'phoenix': {'impact':.58,'lift':.48,'ice_orb':.35},
        'ice_orb': {'impact':.30,'lift':.21},
        'strike': {'impact':.40,'lift':.37,'critical':.28,'skill':.35},
        'dragon_hit': {'impact':.4,'lift':.37,'critical':.28,'skill':.35},
        'frost': {'impact':.38,'lift':.25},
        'tide': {'impact':.38,'lift':.25,'skill':.35},
        'focus': {'impact':.29,'lift':.22},
        'gust': {'impact':.29,'lift':.22},
        'critical': {'impact':.385,'lift':.25},
        'skill': {'impact':.38,'lift':.25},
        'phase': {'impact':.5,'lift':.45},
        'wall': {'impact':.55,'lift':.45},
        'counter': {'impact':.38},
        'impact': {'skill':.22},
    }.items():
        if args.thunder_only:
            continue
        if args.phoenix_only and key != 'phoenix':
            continue
        if args.ice_only and key not in ('phoenix', 'ice_orb'):
            continue
        if args.write:
            bank['holds'].setdefault(key,{}).update(holds)
        assert all(bank['holds'][key][k]==v for k,v in holds.items())
    if args.write:
        BANK.write_bytes((json.dumps(bank,ensure_ascii=False,indent=2)+'\n').encode('utf8'))
    print(total,'bytes')


if __name__ == '__main__':
    main()
