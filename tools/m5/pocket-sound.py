"""Pack the approved pocket reel's isolated cues into existing Cocos slots.

Requires Python 3, numpy and ffmpeg. Default is a read-only levels preview.
--write exports MP3s. --check meters the decoded files at their in-game gains.
No event times, gains or sample lengths in the game bank are changed.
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
REEL = ROOT / 'production/art/pocket-reel-2026-12-30/work'
BANK = json.loads((RES / 'audio_bank.json').read_text(encoding='utf-8'))
BED_DB = json.loads((REEL / 'audio-review.json').read_text(encoding='utf-8'))['music_rms_dbfs']
SR = 48000

# Winning event, timeline anchor in seconds, peak 30ms body dBFS at game gain.
# Only the effects bus is sliced. There is no video, music or crowd in these hits.
HITS = {
    'hit_wind': (9.61, -22), 'hit_water': (4.13, -22),
    'hit_ice': (11.00, -22), 'hit_thunder': (17.99, -22),
    'hit_fire': (10.27, -21), 'critical': (13.35, -18),
}
SPECIALS = {
    'storm': (1.55, -16), 'dragon': (3.55, -16),
    'vortex': (6.33, -17), 'birth': (8.58, -17),
    'cast_ice': (23.30, -17), 'beam': (3.94, -20),
    'bless': (22.55, -20), 'rock': (35.80, -18),
    'trunk': (36.80, -17),
}
SLOTS = {**HITS, **SPECIALS}


def db(v):
    return round(20 * np.log10(max(v, 1.e-9)), 2)


def rms(x):
    return np.sqrt(np.mean(x*x))


def level(x, music):
    if music:
        return rms(x)
    energy = np.cumsum(np.r_[0., (x*x).mean(axis=1)])
    step = int(.03 * SR)
    return np.sqrt((energy[step:] - energy[:-step]).max() / step)


def scaled(x, music, target, gain):
    x = x.copy()
    # Roll down the source coda gently at repeat. Preserve the full 24 bars.
    attack, tail = (.009, .13) if music else (.002, min(.061, len(x)/SR*.31))
    for side, seconds in ((x, attack), (x[::-1], tail)):
        n = round(seconds * SR)
        side[:n] *= np.sin(np.linspace(0, np.pi/2, n))[:, None]**2
    # The gameplay mixer can run four voices, so constrain each export too.
    ceiling = min(.82, (.29 if music else .30)/gain)
    body = 10**(target/20) / gain
    factor = body / level(x, music)
    if music:
        return x * min(ceiling/np.abs(x).max(), factor)
    # Round only the tallest transient spikes. Preserve quieter textures.
    knee = ceiling * .57
    for _ in range(3):
        z = x * factor
        y = np.where(abs(z) <= knee, z, np.sign(z) * (
            knee+(ceiling-knee)*np.tanh((abs(z)-knee)/(ceiling-knee))))
        factor *= min(1.25, body/level(y, music))
    return y


def assets():
    spec = importlib.util.spec_from_file_location('pocket_mix', REEL / 'mix.py')
    mix = importlib.util.module_from_spec(spec)
    sys.dont_write_bytecode = True
    spec.loader.exec_module(mix)
    assert SR == mix.SR and mix.MUSIC_CHANGE_DB == -7.7
    yield 'soundtrack', mix.eq(mix.music, 32, 15500)

    # Isolate special attacks in a separate pass, away from the normal strikes.
    mix.attacks()
    yield from extract(mix, HITS)
    mix.FX.fill(0)
    mix.ROOM.fill(0)
    mix.lightning(0, 0)
    mix.flame(3, 0)
    mix.flame(6, 1)
    mix.merge()
    mix.hand()
    mix.boss()
    yield from extract(mix, SPECIALS)


def extract(mix, cues):
    for name, (at, _) in cues.items():
        start = round((at - (.025 if name.startswith('hit_') else .048)) * SR)
        n = round(SR * BANK['clips'][name]['duration'])
        end = start+n
        x = mix.FX[start:end].copy()
        room = mix.eq(mix.ROOM[start:end], 270, 5600)
        for i, delay in enumerate((.034, .053, .085, .128)):
            offset = round(delay*SR)
            x[offset:] += room[:-offset, ::-1 if i%2 == 0 else 1] * mix.gain(-3.5*i)
        yield name, x


def ffmpeg(*args, data=None):
    return subprocess.run(['ffmpeg', '-loglevel', 'error', '-nostdin', *args],
                          input=data, stdout=subprocess.PIPE, check=True).stdout


def main():
    arg = argparse.ArgumentParser(description=__doc__)
    flags = arg.add_mutually_exclusive_group()
    flags.add_argument('--write', action='store_true')
    flags.add_argument('--check', action='store_true')
    opt = arg.parse_args()
    originals = ((name, None) for name in ['soundtrack', *SLOTS]) if opt.check else assets()
    for name, source in originals:
        music = name == 'soundtrack'
        clip = None if music else BANK['clips'][name]
        gain = BANK['music'] if music else clip['gain']
        target = BED_DB if music else SLOTS[name][1]
        filename = (RES if music else RES / 'sfx') / (name + '.mp3')
        assert filename.is_file() and Path(str(filename)+'.meta').is_file()
        if not opt.check:
            pcm = scaled(source, music, target, gain)
        for attempt in range(3):
            if opt.write:
                ffmpeg('-y', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', 'pipe:0',
                       '-map_metadata', '-1', '-ar', '44100' if music else '32000',
                       '-b:a', '112k' if music else '96k', str(filename),
                       data=pcm.astype('<f4').tobytes())
            elif not opt.check:
                break
            raw = ffmpeg('-i', str(filename), '-ar', str(SR), '-ac', '2', '-f', 'f32le', 'pipe:1')
            decoded = np.frombuffer(raw, dtype='<f4').reshape(-1, 2)
            # MP3 can overshoot on very short clicks. Trim the input, never
            # transcode the lossy output or enlarge the game's voice budget.
            ratio = np.max(np.abs(decoded)) / min(.97, .375 / gain)
            if opt.check or ratio <= 1 or attempt == 2:
                pcm = decoded
                break
            pcm *= .94 / ratio
        audible = pcm * gain
        body = db(level(audible, music))
        peak = db(np.max(np.abs(audible)))
        length = len(audible) / SR
        print(f'{name:12s} {length:6.3f}s  body {body:6.2f}  peak {peak:6.2f} dBFS')
        assert abs(length - (38.4 if music else clip['duration'])) < .001
        assert np.max(np.abs(pcm)) < 1 and peak < -8
        assert abs(body-target) < (1 if music else 5.5)
        assert rms(audible.mean(axis=1)) >= .60 * rms(audible)


if __name__ == '__main__':
    main()
