"""Render the project's approved sound-design cues without the film's camera or score.

Python 3, NumPy and ffmpeg. Run with --write to rebuild the reel_* samples and
their bank entries, or --check to verify the bank, durations and decoded peaks.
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

    # The new skills share the reel's own transient kit. Match each material
    # to its action: rushing air, breaking water, crystal wings and ground ice.
    skills={
        'gust':[(0,'swish',-21,.76),(.026,'flap',-23,1.35),(.083,'wick',-21,.82),(.19,'swish',-26,1.47)],
        'focus':[(0,'spark',-21,1.55),(.015,'knock',-22,1.09),(.047,'snap',-23,1.29),(.115,'fizz',-27,1.35)],
        'vortex':[(0,'swish',-22,.82),(.08,'swell',-22,1.03),(.19,'flap',-21,.73),(.42,'swish',-24,.70),(.77,'flap',-24,1.07)],
        'tide':[(0,'snap',-20,.85),(.04,'boom',-23,1.2),(.10,'chips',-20,.69),(.32,'flap',-22,.84),(.44,'ring',-26,1.29)],
        'claw':[(0,'swish',-24,1.38),(.038,'slap',-20,1.36),(.081,'chips',-24,1.45)],
        'wing':[(0,'edge',-22,.91),(.07,'wing',-22,1.42),(.15,'ring',-24,1.12),(.41,'chips',-23,1.56),(.66,'flap',-25,1.17)],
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
    args = parser.parse_args()
    bank = json.loads(BANK.read_text(encoding='utf8'))
    if args.write:
        bank['clips']['bless'].update(group='bless',priority=5,gap=.48)
    assert bank['clips']['bless']['group']=='bless'
    total = 0
    for key, pcm, config, target in parts():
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
        if args.write:
            bank['holds'].setdefault(key,{}).update(holds)
        assert all(bank['holds'][key][k]==v for k,v in holds.items())
    if args.write:
        BANK.write_bytes((json.dumps(bank,ensure_ascii=False,indent=2)+'\n').encode('utf8'))
    print(total,'bytes')


if __name__ == '__main__':
    main()
