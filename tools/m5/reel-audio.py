"""Render the project's approved sound-design cues without the film's camera or score.

Python 3, NumPy and ffmpeg. Run with --write to rebuild the reel_* samples and
their bank entries, or --check to verify the bank, durations and decoded peaks.
Add --ice-only to regenerate or audition just the phoenix and orb.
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


def frozen_voices(mix):
    """A two-sided avian call and irregular ice fractures. No dragon samples."""
    rng = np.random.default_rng(9065)
    tau = 2 * np.pi
    t = np.arange(round(SR*1.43))/SR

    def drift(scale):
        knots = np.arange(0, t[-1]+scale, scale)
        return np.interp(t, knots, rng.standard_normal(len(knots)))

    # Each side of the syrinx has its own pressure and roughness. The short
    # answering reed gives the cry a broken edge without a piercing sine tone.
    hz = np.interp(t, [0,.043,.092,.14,.28,.33,.44,.55,.77,1.,1.13,1.29,1.43],
                      [738,1083,1641,1718,1524,1498,1395,1324,1234,915,771,630,461])
    breath = np.interp(t,[0,.04,.098,.24,.33,.42,.57,.76,.95,1.14,1.27,1.43],
                         [0,.42,.71,.84,.75,.78,.71,.62,.47,.31,.12,0])
    beat = tau*np.cumsum(9 + 9*t + 2.1*drift(.082))/SR
    flutter = (.025+.025*t)*np.sin(beat) + .012*np.sin(2.26*beat)
    pressure = breath*(1+(.1+.17*t)*np.sin(beat+.55)+.12*drift(.014))
    first = tau*np.cumsum(hz*(1+flutter+.011*drift(.008)+.022*drift(.0013)))/SR
    second = tau*np.cumsum(hz*(.72+.019*t+.015*np.sin(beat-.6)+.054*drift(.001)))/SR
    rasp = np.sin(first + .036*np.sin(second))
    rasp += (.09+.055*breath)*np.sin(2*first+.7)+.057*np.sin(3*first+.3)
    rasp += (.055+.09*breath)*np.sin(second) + .072*np.sin(second*2)
    air = mix.eq(rng.standard_normal((len(t),2)),850,5500)
    bird = (rasp*pressure)[:,None] + air*(.84*breath**.65)[:,None]
    mix.clips['avian'] = (bird,0,0,len(t)/SR)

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
    yield render('wing', [
        ((.055,'flap',-22,1.43,-.16,490,7200),{}),
        ((.051,'plume',-27,1.,.02,1100,9000),dict(send=-15,width=.9)),
        ((.156,'avian',-22,.93,0,360,5400),dict(send=-11,air=-2.8,tail=.18)),
        ((.762,'flap',-26,1.85,.23,880,6100),{}),
        ((.980,'plume',-29,.80,-.24,1250,8500),dict(send=-13,width=.9)),
    ],0,1.88,-19.7,'phoenix',7,1.05,duck=2.9)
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


def main():
    parser = argparse.ArgumentParser()
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument('--write', action='store_true')
    mode.add_argument('--check', action='store_true')
    parser.add_argument('--ice-only', action='store_true',
                        help='Limit changed and verified clips to the phoenix and ice orb')
    args = parser.parse_args()
    bank = json.loads(BANK.read_text(encoding='utf8'))
    if args.write and not args.ice_only:
        bank['clips']['bless'].update(group='bless',priority=5,gap=.48)
    assert bank['clips']['bless']['group']=='bless'
    total = 0
    for key, pcm, config, target in parts():
        if args.ice_only and key not in ('reel_wing', 'reel_orb'):
            continue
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
