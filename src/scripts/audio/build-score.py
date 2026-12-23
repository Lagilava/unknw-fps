"""Composes and renders the UNKNW score into assets/audio/music/*.ogg.

  python src/scripts/audio/build-score.py <sources> [piece ...]

A hybrid score: a sampled orchestra (VSCO 2 Community Edition, CC0) playing with analogue-style
synthesizers built here (unison saws through a ladder filter, gated and pumped by the kick).
D minor, 100 BPM. The combat stems are 16-bar loops that start together, so the game can mix
them by intensity. The two cutscene cues are written against the cut list in CUTS below: if a
cutscene is retimed in three_fps_game.ts, change it here and render the cue again.
"""
import re
import sys
from concurrent.futures import ProcessPoolExecutor
from functools import lru_cache
from glob import glob
from pathlib import Path

import numpy as np
import pedalboard as pb

from audiolib import *

SRC = Path(sys.argv[1])
VSCO = SRC / "vsco"
BANK = Path(__file__).resolve().parents[3] / "assets/audio/bank"
OUT = Path(__file__).resolve().parents[3] / "assets/audio/music"
BPM = 100
BEAT = 60 / BPM
BAR = 4 * BEAT
BARS = 16

# Cut times in seconds, straight from the cutscene code.
CUTS = {
    "intro": {"grid": 0.3, "reveal": 1.97, "wardens": 3.4, "teleport": 5.6, "strike": 6.05, "arrive": 7.11,
              "sun": 8.4, "overhead": 10.4, "grab": 11.56, "dive": 12.4, "settle": 12.7, "end": 13.15},
    "blackout": {"wide": 0.35, "close": 2.95, "flicker": [3.25, 3.47, 3.67, 3.85, 4.20], "sun": 5.85,
                 "floor": 8.5, "fade": 11.3, "out": 12.1, "end": 13.1},
}

NAMES = {n: i for i, n in enumerate(["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"])}
NAMES.update({"Db": 1, "Eb": 3, "Gb": 6, "Ab": 8, "Bb": 10})


def n(name):
    """Scientific pitch name to MIDI number: n("D3") == 50."""
    m = re.match(r"([A-G][#b]?)(-?\d)$", name)
    return NAMES[m[1]] + 12 * (int(m[2]) + 1)


def hz(midi):
    return 440 * 2 ** ((midi - 69) / 12)


# --- Orchestra --------------------------------------------------------------------------

SECTIONS = {
    "celli": "Strings/Cello Section/susvib", "celli_spic": "Strings/Cello Section/spic", "celli_trem": "Strings/Cello Section/trem",
    "bass": "Strings/Solo Contrabass/SusVib", "bass_spic": "Strings/Solo Contrabass/Spic",
    "violins": "Strings/Violin Section/susVib", "violins_spic": "Strings/Violin Section/Spic", "violins_trem": "Strings/Violin Section/Trem",
    "violas": "Strings/Viola Section/susvib", "violas_spic": "Strings/Viola Section/spic",
    "horns": "Brass/F Horn/sus", "horns_stac": "Brass/F Horn/stac", "bones": "Brass/Tenor Trombone/sus", "bones_stac": "Brass/Tenor Trombone/stac",
    "tuba": "Brass/Tuba/sus", "tuba_stac": "Brass/Tuba/stac",
}


@lru_cache(maxsize=None)
def section(name):
    """{midi: [quiet..loud: [round robins]]}. VSCO names its octaves one below scientific pitch."""
    notes = {}
    for f in sorted(glob(str(VSCO / SECTIONS[name] / "*.wav"))):
        m = re.search(r"_([A-G]#?)(\d)_v(\d)", f)
        if m:
            notes.setdefault(NAMES[m[1]] + 12 * (int(m[2]) + 2), {}).setdefault(int(m[3]), []).append(f)
    return {k: [v[d] for d in sorted(v)] for k, v in notes.items()}


@lru_cache(maxsize=3000)
def _sample(path, semis):
    x = trim(load(path), -34, .004)
    return pitch(x, semis) if semis else x


def play(name, midi, seconds, dyn=.8, rr=0, release=.25):
    """One orchestral note. dyn 0..1 picks the recorded dynamic layer and the level."""
    bank = section(name)
    root = min(bank, key=lambda k: abs(k - midi) + (.1 if k > midi else 0))
    layers = bank[root]
    takes = layers[min(len(layers) - 1, int(dyn * len(layers)))]
    x = _sample(takes[rr % len(takes)], midi - root)
    short = "spic" in name or "stac" in name
    x = x[:int((seconds + release) * SR)] if not short else x[:int(min(len(x) / SR, max(.35, seconds + .3)) * SR)]
    peak = np.sqrt((x[:int(.5 * SR)] ** 2).mean()) + 1e-6
    return fade(x / peak * .1 * (.35 + .65 * dyn), .003, min(len(x) / SR * .5, release))


@lru_cache(maxsize=None)
def drum(path, semis=0.0, target=-14.0):
    return level(pitch(trim(load(VSCO / path), -40), semis), target, squash=4)


V1 = "VSCO 1 Percussion/drums"
CYM = "VSCO 1 Percussion/varMetal"


# --- Synthesizers ----------------------------------------------------------------------

def saw(freq, seconds, phase=0.0):
    """Band-limited sawtooth (polyBLEP); freq may be a per-sample array."""
    count = round(seconds * SR)
    step = np.broadcast_to(np.asarray(freq, np.float64) / SR, (count,))
    p = (phase + np.cumsum(step)) % 1
    y = 2 * p - 1
    a, b = p < step, p > 1 - step
    t = p[a] / step[a]
    y[a] -= t + t - t * t - 1
    t = (p[b] - 1) / step[b]
    y[b] -= t * t + t + t + 1
    return y


def unison(freq, seconds, voices=7, detune=.12, spread=.8, seed=1):
    """A stack of detuned saws panned across the stereo field."""
    rng = np.random.default_rng(seed)
    out = np.zeros((round(seconds * SR), 2))
    for i, d in enumerate(np.linspace(-1, 1, voices) if voices > 1 else [0]):
        v = saw(np.asarray(freq) * 2 ** (d * detune / 12), seconds, rng.random())
        pan = .5 + .5 * spread * d * (1 if i % 2 else -1)
        out += np.stack([v * np.cos(pan * np.pi / 2), v * np.sin(pan * np.pi / 2)], 1)
    return (out / np.sqrt(voices) * .5).astype(np.float32)


def ladder(x, cutoff, resonance=.25, drive=1.3, block=128):
    """Analogue-style 24 dB low-pass with a moving cutoff (array per sample, or a constant)."""
    f = pb.LadderFilter(pb.LadderFilter.Mode.LPF24, 1000, resonance, drive)
    cutoff = np.broadcast_to(np.asarray(cutoff, np.float32), (len(x),))
    y = np.empty_like(x)
    for i in range(0, len(x), block):
        f.cutoff_hz = float(np.clip(cutoff[i], 30, 18000))
        y[i:i + block] = f(x[i:i + block].T, SR, reset=False).T
    return y


def kick_pump(seconds, hits, depth=.75, recover=.28):
    """The side-chain: everything electronic breathes out of the way of the kick."""
    t = np.arange(round(seconds * SR)) / SR
    g = np.ones(len(t), np.float32)
    for h in hits:
        i, j = int(h * SR), min(len(t), int((h + recover) * SR))
        if j > i:
            k = np.arange(j - i) / (recover * SR)
            g[i:j] = np.minimum(g[i:j], 1 - depth * (1 - k) ** 2)
    return g[:, None]


def synth_kick(size=1.0):
    click = hp(noise(.02, 5), 1800) * env(.02, (0, 1), (.02, 0)) * .25
    return mix((sweep(170, 46 / size, .42 * size, .13 * size, .022), 9), (click, 0))


def gated_snare():
    body = drum("Percussion/Snare2-HitSN_v7_rr1_Sum.wav", -2)
    burst = bp(noise(.24, 8), 900, 9000) * env(.24, (0, 1), (.17, .55), (.18, 0), (.24, 0))
    return mix((body[:int(.3 * SR)], -2), (level(burst, -16), -1), (sweep(260, 170, .15, .05), 0))


@lru_cache(maxsize=None)
def stage():
    """A scoring-stage reverb: dense, dark-tailed, 2.6 s."""
    seconds = 3.0
    tail = np.zeros((round(seconds * SR), 2), np.float32)
    t = np.arange(len(tail)) / SR
    for i, (lo, hi, rt) in enumerate(((60, 400, 2.9), (400, 1600, 2.5), (1600, 5000, 1.7), (5000, 12000, .9))):
        tail += bp(noise(seconds, 200 + i), lo, hi) * (10 ** (-3 * t / rt))[:, None]
    tail *= np.clip(t / .025, 0, 1)[:, None]
    return (tail / np.sqrt((tail ** 2).sum() / 2)).astype(np.float32)


class Score:
    """A timeline with a dry bus, a reverb send and a synth bus that pumps with the kick."""

    def __init__(self, seconds, tail=0.0):
        self.seconds, self.total = seconds, seconds + tail
        size = round((self.total + 4) * SR)
        self.dry, self.synth = np.zeros((size, 2), np.float32), np.zeros((size, 2), np.float32)
        self.send = np.zeros((size, 2), np.float32)
        self.kicks = []

    def add(self, x, at, gain=0.0, pan=0.0, wet=-9.0, synth=False):
        i = round(at * SR)
        if i < 0:
            x, i = x[-i:], 0
        x = x[:len(self.dry) - i] * db(gain)
        if pan:
            x = x * np.array([min(1, 1 - pan), min(1, 1 + pan)], np.float32)
        (self.synth if synth else self.dry)[i:i + len(x)] += x
        if wet is not None:
            self.send[i:i + len(x)] += x * db(wet)

    def kick(self, at, gain=0.0, size=1.0, sound=True):
        self.kicks.append(at)
        if sound:
            self.add(synth_kick(size), at, gain, wet=-24)

    def render(self, pump=.7):
        synth = self.synth * kick_pump(len(self.synth) / SR, self.kicks, pump) if self.kicks else self.synth
        wet = convolve(self.send, stage(), -3, None)[:len(self.dry)]
        return self.dry + synth + wet

    def loop(self, pump=.7):
        """Fold everything that rings past the end back onto the start: a perfect loop."""
        x, size = self.render(pump), round(self.seconds * SR)
        out = x[:size].copy()
        rest = x[size:]
        for k in range(0, len(rest), size):
            seg = rest[k:k + size]
            out[:len(seg)] += seg
        return out


def master(x, target, drive=2.0, ceiling=-1.5):
    import pyloudnorm
    x = fx(x, pb.HighpassFilter(28), pb.PeakFilter(300, -1.5, .7), pb.HighShelfFilter(8000, 1.5, .7),
           pb.Compressor(-22, 1.8, 25, 220), pb.Distortion(drive))
    now = pyloudnorm.Meter(SR).integrated_loudness(x.astype(np.float64))
    return limit(x * db(target - now), ceiling)


# --- Theme -------------------------------------------------------------------------------

# Two bars each. The theme climbs from the home note and never quite rests until the last bar.
CHORDS = [("D", "Dm"), ("Bb", "Bb"), ("F", "F"), ("C", "C"), ("D", "Dm"), ("G", "Gm"), ("Bb", "Bb"), ("A", "A")]
TONES = {"Dm": ("D", "F", "A"), "Bb": ("Bb", "D", "F"), "F": ("F", "A", "C"), "C": ("C", "E", "G"),
         "Gm": ("G", "Bb", "D"), "A": ("A", "C#", "E"), "Eb": ("Eb", "G", "Bb"), "Ddim": ("D", "F", "Ab")}
THEME = [  # (beat, note, beats)
    (0, "D4", 3), (3, "A3", 1), (4, "F4", 2), (6, "E4", 2), (8, "D4", 4), (12, "Bb3", 2), (14, "C4", 2),
    (16, "A4", 3), (19, "G4", 1), (20, "F4", 2), (22, "C4", 2), (24, "E4", 4), (28, "G4", 4),
    (32, "D4", 3), (35, "A4", 1), (36, "F4", 2), (38, "A4", 2), (40, "Bb4", 3), (43, "A4", 1), (44, "G4", 4),
    (48, "F4", 3), (51, "G4", 1), (52, "D4", 4), (56, "E4", 4), (60, "C#4", 4),
]


def voiced(chord, low):
    """Chord tones in close position from `low` up."""
    out = []
    for t in TONES[chord]:
        m = n(t + "0")
        while m < low:
            m += 12
        out.append(m)
    return sorted(out)


def near(root, low):
    m = n(root + "0")
    while m < low:
        m += 12
    return m


def bass_note(midi, seconds, cutoff=900, accent=1.0, dirt=6):
    x = unison(hz(midi), seconds, 3, .10, .25, midi) + np.repeat(.5 * np.sin(2 * np.pi * hz(midi) * np.arange(round(seconds * SR)) / SR)[:, None], 2, 1)
    t = np.arange(len(x)) / SR
    x = ladder(x.astype(np.float32), 120 + cutoff * accent * np.exp(-t / .07), .35, 1.8)
    return fade(fx(x, pb.Distortion(dirt)) * .5, .002, min(.04, seconds * .4))


def pluck(midi, seconds=.3, bright=3000, seed=1):
    x = unison(hz(midi), seconds, 3, .08, .9, seed)
    t = np.arange(len(x)) / SR
    return fade(ladder(x, 200 + bright * np.exp(-t / .06), .3) * np.exp(-t / .13)[:, None], .001, .05)


def pad(notes, seconds, cut_from, cut_to, attack=.6, release=.8, seed=3):
    x = sum(unison(hz(m), seconds + release, 7, .16, 1, seed + m) for m in notes) / len(notes) ** .5
    t = np.linspace(0, 1, len(x))
    return fade(ladder(x.astype(np.float32), cut_from + (cut_to - cut_from) * t, .15, 1.0), attack, release)


def lead(notes, bpm_beat, seconds, glide=.06, bright=2600):
    """A gliding saw lead over [(beat, note, beats)]."""
    size = round(seconds * SR)
    f, amp = np.zeros(size), np.zeros(size)
    for beat, name, beats in notes:
        a, b = round(beat * bpm_beat * SR), min(size, round((beat + beats) * bpm_beat * SR))
        f[a:] = np.log2(hz(n(name)))
        seg = np.ones(b - a)
        e = min(len(seg), int(.03 * SR))
        seg[:e] = np.linspace(.35, 1, e)
        r = min(len(seg), int(.08 * SR))
        seg[-r:] *= np.linspace(1, .35, r)
        amp[a:b] = seg
    k = np.exp(-1 / (glide * SR))
    from scipy.signal import lfilter
    f = lfilter([1 - k], [1, -k], f, zi=[f[0] * k])[0]
    vib = .12 / 12 * np.sin(2 * np.pi * 5.2 * np.arange(size) / SR)
    x = unison(2 ** (f + vib), seconds, 5, .14, .7, 9)
    return ladder(x, bright * (.45 + .55 * amp), .2) * amp[:, None].astype(np.float32)


# --- Combat stems ------------------------------------------------------------------------

def save_stem(name, x, target, quality=5, drive=2.0):
    save(OUT / f"{name}.ogg", master(x, target, drive), 2, quality)
    print(f"  {name}: {len(x) / SR:.2f}s", flush=True)


def every_chord():
    for i, (root, chord) in enumerate(CHORDS):
        yield i, i * 2 * BAR, root, chord


def kick_grid(s, sound=False, **kw):
    for b in range(BARS * 4):
        s.kick(b * BEAT, sound=sound, **kw)


def base():
    """Always there: a dark pad, a held low D, a filtered arpeggio far back, soft timpani."""
    s = Score(BARS * BAR)
    for i, at, root, chord in every_chord():
        s.add(pad(voiced(chord, n("D3")), 2 * BAR, 380, 900 if i % 4 == 3 else 620), at, -13, synth=True, wet=-6)
        s.add(play("celli", near(root, n("C2")), 2 * BAR, .35, i, .9), at, -4, -.15)
        s.add(play("bass", near(root, n("E1")), 2 * BAR, .35, i, .9), at, -3, .1)
        tones = voiced(chord, n("D4")) + [voiced(chord, n("D4"))[0] + 12]
        for k in range(32):
            note = tones[[0, 2, 1, 3, 2, 1, 3, 2][k % 8]]
            s.add(pluck(note, .3, 900 + 500 * np.sin(k / 32 * np.pi), k), at + k * BEAT / 4, -25 + (3 if k % 4 == 0 else 0), .5 * np.sin(k * .8), -4, True)
        s.add(drum("Percussion/Timpani/Timpani1_Hit_v1_rr1_Sum.wav", -3.43 + (near(root, n("D2")) - n("D2")) * .5 * 0), at, -14, 0, -5)
    kick_grid(s)
    save_stem("combat_base", s.loop(.35), -23)


OSTINATO = [0, 0, 7, 0, 0, 7, 0, 0, 12, 0, 0, 7, 0, 12, 10, 7]


def pulse():
    """The engine: gated synth bass under celli and violas playing the same sixteenths."""
    s = Score(BARS * BAR)
    for i, at, root, chord in every_chord():
        low, third = near(root, n("D1")), chord in ("Dm", "Gm")
        for k in range(32):
            t, step = at + k * BEAT / 4, OSTINATO[k % 16]
            accent = 1.0 if k % 16 in (0, 3, 6, 9, 12, 14) else .45
            if k % 4:  # leaves room for the kick
                s.add(bass_note(low + (12 if step == 12 else 0), BEAT / 4 * .85, 700 + 900 * (i % 4) / 3, accent), t, -9 + 3 * accent, 0, None, True)
            m = near(root, n("D2")) + (step if step != 10 else (10 if third else 11 if chord != "C" else 10))
            s.add(play("celli_spic", m, .12, .45 + .5 * accent, k), t + (k % 3) * .004, -1 + 2 * accent, -.3, -8)
            if k % 2 == 0 or accent == 1.0:
                s.add(play("violas_spic", m + 12, .12, .4 + .5 * accent, k), t + .003, -3 + 2 * accent, .3, -7)
        s.add(play("bass_spic", near(root, n("E1")), .4, .9, i), at, 2)
    kick_grid(s)
    save_stem("combat_pulse", s.loop(.8), -21)


def drums():
    """Hybrid kit: synth kick, gated snare and hats against taiko-sized orchestral drums."""
    s = Score(BARS * BAR)
    rng = np.random.default_rng(4)
    taiko = [drum(f"{V1}/other/ethnic/giant/{p}.wav", -2) for p in ("mallet/EthnicLargeMallet_hit_ff_1", "mallet/EthnicLargeMallet_hit_ff_2", "sticks/EthnicLargeSticks_hit_f_1")]
    toms = [drum(f"{V1}/tenor/tenor_lower/tenor_{p}.wav", -3) for p in ("ff_1", "ff_2", "fff_1", "f_1")]
    big = drum(f"{V1}/bass/bdrum_fff_1.wav", -1)
    snare = gated_snare()
    for bar in range(BARS):
        at = bar * BAR
        for b in (0, 1, 2, 3):
            s.kick(at + b * BEAT, -2 if b % 2 == 0 else -4)
        s.kick(at + 2.75 * BEAT, -9)
        for b in (1, 3):
            s.add(snare, at + b * BEAT, -3, 0, -10)
        for k in range(16):
            hat = hp(noise(.05, 300 + k % 5), 7000) * env(.05, (0, 1), (.012 if k % 4 != 2 else .035, .3), (.05, 0))
            s.add(hat, at + k * BEAT / 4 + rng.uniform(0, .004), -21 + (4 if k % 4 == 2 else 0) + rng.uniform(-1.5, 1), .35 * (-1) ** k, -16)
        for k, g in ((0, 0), (1.5, -5), (3, -3)) if bar % 2 == 0 else ((0, -1), (.75, -6), (1.5, -3), (2.5, -4)):
            s.add(taiko[int(k * 2 + bar) % 3], at + k * BEAT, -1 + g, -.2 + .15 * (int(k * 4) % 3), -6)
        if bar % 4 == 3:
            for j in range(8):
                s.add(toms[j % 4], at + (2 + j / 4) * BEAT, -9 + j * .8, -.5 + j / 7, -7)
        if bar % 8 == 0:
            s.add(big, at, 2, 0, -4)
            s.add(drum("Percussion/cymbal-crash1_ff_rr1.wav", 0, -18), at, -3, .2, -6)
    save_stem("combat_drums", s.loop(.6), -19)


def brass():
    """The theme, for when it is all going wrong: horns and a saw lead in octaves over tremolo."""
    s = Score(BARS * BAR)
    for k, (beat, name, beats) in enumerate(THEME):
        m, long = n(name), beats * BEAT
        s.add(play("horns", m, long, .95, k, .2), beat * BEAT, 2, -.25, -5)
        s.add(play("horns", m - 12, long, .95, k + 1, .2), beat * BEAT, 0, -.1, -5)
        s.add(play("bones", m - 12, long, .85, k, .2), beat * BEAT, -1, .25, -6)
    s.add(lead(THEME, BEAT, BARS * BAR), 0, -11, 0, -8, True)
    for i, at, root, chord in every_chord():
        for j, m in enumerate(voiced(chord, n("A4"))):
            s.add(play("violins_trem", m, 2 * BAR, .7, i, .5), at, -6, -.4 + .4 * j, -6)
        s.add(play("tuba", near(root, n("D2")) - (12 if near(root, n("D2")) > n("G2") else 0), 1.6 * BAR, .9, i, .4), at, 1, .15)
        s.add(play("bones", near(root, n("A2")), .5 * BAR, .95, i, .3), at, 1, .2)
        for r in range(4):
            s.add(play("bones_stac", near(root, n("D2")) + 12 * (r == 3), .2, .95, r), at + BAR + (1.5 + r * .5) * BEAT, -2, .3)
    kick_grid(s)
    save_stem("combat_brass", s.loop(.55), -20)


# --- Blackout stems: the grid without power ------------------------------------------------

DARK = [("D", "Dm"), ("D", "Dm"), ("Eb", "Eb"), ("D", "Ddim"), ("D", "Dm"), ("Bb", "Bb"), ("Eb", "Eb"), ("A", "A")]


def braam(midi, seconds, power=1.0):
    """The low-brass wall: trombones, tuba and a filtered saw stack opening together."""
    low = mix((play("bones", midi + 12, seconds, 1, 0, .6), 4), (play("tuba", midi, seconds, 1, 1, .6), 5),
              (play("bones", midi + 19, seconds, 1, 1, .6), 0), (play("horns", midi + 12, seconds, 1, 2, .6), 1))
    s = unison(hz(midi), seconds + .6, 7, .22, .8, midi) + unison(hz(midi - 12), seconds + .6, 3, .1, .3, midi)
    t = np.arange(len(s)) / SR
    s = ladder(s.astype(np.float32), 90 + 2300 * power * np.clip(t / .12, 0, 1) * np.exp(-t / (seconds * .55)), .25, 2.2)
    return fx(mix((low, 0), (fade(s, .01, .6), -9)), pb.Distortion(10), pb.Compressor(-20, 3, 8, 200), pb.Gain(-4))


def dark_base():
    s = Score(BARS * BAR)
    for i, (root, chord) in enumerate(DARK):
        at = i * 2 * BAR
        s.add(pad(voiced(chord, n("D2")), 2 * BAR, 180, 520, 1.2, 1.4), at, -10, 0, -5, True)
        s.add(play("celli_trem", near(root, n("D2")), 2 * BAR, .5, i, .8), at, -3, -.3)
        s.add(play("bass", near(root, n("E1")), 2 * BAR, .6, i, .9), at, 0, .1)
        s.add(play("violins_trem", voiced(chord, n("D5"))[1], 2 * BAR, .3, i, 1.2), at, -13, .5, -2)
        if i % 2 == 0:
            s.add(drum(f"{CYM}/Gong/gong_hit_mp.wav", -5, -20), at, -5, 0, -4)
        for k in range(8):  # a clock that keeps running on batteries
            s.add(pluck(n("D6"), .12, 1500, k), at + k * BEAT, -34, .6 * (-1) ** k, -3, True)
    save_stem("dark_base", s.loop(), -22)


def dark_drive():
    s = Score(BARS * BAR)
    taiko = [drum(f"{V1}/other/ethnic/giant/mallet/EthnicLargeMallet_hit_{p}.wav", -4) for p in ("ff_1", "ff_2", "f_1")]
    for i, (root, chord) in enumerate(DARK):
        at, low = i * 2 * BAR, near(root, n("D1"))
        s.add(braam(near(root, n("D1")), 1.5 * BAR), at, -5, 0, -7)
        for k in range(32):
            step = [0, 0, 0, 1, 0, 0, 12, 0, 0, 0, 1, 0, 0, 13, 12, 0][k % 16]
            if k % 4 or i % 2:
                s.add(bass_note(low + step, BEAT / 4 * .9, 1100, 1 if k % 16 in (3, 6, 10, 13) else .5, 12), at + k * BEAT / 4, -10, 0, None, True)
            if k % 2 == 0:
                s.add(play("celli_spic", near(root, n("D2")) + step, .12, .9, k), at + k * BEAT / 4, -3, -.25, -8)
        for bar in (0, 1):
            t = at + bar * BAR
            for b, g in ((0, 0), (1.5, -4), (2, -2), (3.25, -5), (3.5, -3)):
                s.add(taiko[int(b * 2) % 3], t + b * BEAT, g, .2 * (-1) ** int(b), -6)
            s.kick(t, -1, 1.2)
            s.kick(t + 2 * BEAT, -3, 1.2)
            s.add(gated_snare(), t + 3 * BEAT, -5, 0, -8)
    save_stem("dark_drive", s.loop(.75), -19)


# --- Menu ----------------------------------------------------------------------------------

def menu():
    """Same theme, half awake: solo-sized celli, a slow pad and the arpeggio of an idle machine."""
    beat = 60 / 80
    bar = 4 * beat
    s = Score(16 * bar)
    for i, (root, chord) in enumerate(CHORDS):
        at = i * 2 * bar
        s.add(pad(voiced(chord, n("A2")), 2 * bar, 300, 1100 if i % 2 else 700, 1.6, 1.8), at, -11, 0, -4, True)
        s.add(play("bass", near(root, n("E1")), 2 * bar, .3, i, 1.2), at, -2)
        tones = voiced(chord, n("D4"))
        for k in range(32):
            m = (tones + [tones[0] + 12, tones[1] + 12])[[0, 1, 2, 3, 4, 3, 2, 1][k % 8]]
            swell = .5 + .5 * np.sin((k + 32 * i) / 128 * 2 * np.pi)
            s.add(pluck(m, .5, 500 + 1900 * swell, k), at + k * beat / 4, -27 + 4 * swell, .7 * np.sin(k * .55), -2, True)
        for j, m in enumerate(voiced(chord, n("F3"))[:2]):
            s.add(play("violas", m, 2 * bar, .3, i + j, 1.4), at, -9, .3 - .6 * j, -3)
    for k, (at, name, beats) in enumerate(THEME):
        s.add(play("celli", n(name) - 12, beats * beat, .55, k, .5), at * beat, 0, -.2, -4)
        if at >= 32:
            s.add(play("violins", n(name) + 12, beats * beat, .3, k, .6), at * beat, -8, .3, -2)
    save_stem("menu", s.loop(), -22, 4)


# --- Stingers --------------------------------------------------------------------------------

def stinger(name, build, seconds, target=-17, tail=2.0):
    s = Score(seconds, tail)
    build(s)
    x = master(fade(s.render()[:round((seconds + tail) * SR)], .001, tail), target)
    save(OUT / f"{name}.ogg", x, 2, 5)
    print(f"  {name}: {len(x) / SR:.2f}s", flush=True)


def tutti(s, at, chord, seconds, dyn=.95, gain=0.0):
    root = TONES[chord][0]
    for k, m in enumerate(voiced(chord, n("A3"))):
        s.add(play("horns", m, seconds, dyn, k, .5), at, gain, -.3 + .2 * k, -5)
        s.add(play("violins", m + 12, seconds, dyn, k, .5), at, gain - 3, -.5 + .3 * k, -5)
    for k, m in enumerate(voiced(chord, n("D3"))):
        s.add(play("bones", m, seconds, dyn, k, .5), at, gain - 1, .1 + .15 * k, -6)
    s.add(play("tuba", near(root, n("F1")), seconds, dyn, 0, .5), at, gain + 1, .1)
    s.add(play("bass", near(root, n("E1")), seconds, dyn, 0, .5), at, gain)
    s.add(play("celli", near(root, n("C2")), seconds, dyn, 0, .5), at, gain, -.2)
    s.add(pad(voiced(chord, n("D3")), seconds, 2600, 500, .02, .6), at, gain - 10, 0, -6, True)


def hit(s, at, gain=0.0, cymbal=True):
    s.add(drum(f"{V1}/bass/bdrum_fff_2.wav", -2), at, gain + 1, 0, -4)
    s.add(drum(f"{V1}/other/ethnic/giant/mallet/EthnicLargeMallet_hit_ff_1.wav", -4), at, gain + 1, 0, -5)
    s.add(synth_kick(1.5), at, gain - 1, 0, None)
    if cymbal:
        s.add(drum("Percussion/cymbal-crash1_ff_rr2.wav", 0, -18), at, gain - 3, .2, -5)


def swell_into(s, at, seconds=1.6, gain=-4):
    """A cymbal roll played backwards into a downbeat, over a filtered noise rise."""
    roll = reverse(drum("Percussion/cymbal-crash1_ff_rr1.wav", -2, -18))[-int(seconds * SR):]
    s.add(fade(roll, seconds * .7, .005), at - seconds, gain, 0, -10)
    rise = noise(seconds, 77, .3)
    k = np.linspace(0, 1, len(rise))
    s.add(ladder(rise, 200 + 7000 * k ** 2, .3) * (k ** 2)[:, None].astype(np.float32), at - seconds, gain - 12, 0, -12)


def run_up(s, start, end, tones, gain=-12, bright=2500, speed=16):
    """Synth arpeggio that accelerates its brightness from `start` to `end` seconds."""
    step = BEAT * 4 / speed
    count = int((end - start) / step)
    for k in range(count):
        u = k / max(1, count - 1)
        octave = 12 * int(u * 3)
        s.add(pluck(tones[k % len(tones)] + octave, .3, 500 + bright * u, k), start + k * step, gain + 7 * u, .7 * (-1) ** k, -5, True)


def stingers():
    def wave_start(s):
        run_up(s, 0, .6, [n("D3"), n("A3"), n("D4"), n("F4")], -12)
        hit(s, .6)
        for k, (b, m) in enumerate(((0, "D3"), (.75, "D3"), (1.5, "F3"), (2, "A3"))):
            for sec, up, g in (("horns_stac", 12, 1), ("bones_stac", 0, 0), ("celli_spic", 0, 0)):
                s.add(play(sec, n(m) + up, .3, 1, k), .6 + b * BEAT, g, -.2 + .2 * k, -5)
            s.add(bass_note(n(m) - 24, BEAT * .6, 1500), .6 + b * BEAT, -7, 0, -14, True)
        s.add(braam(n("D1"), 1.6), .6 + 2.5 * BEAT, -4, 0, -6)

    def wave_clear(s):
        for k, (b, chord, d) in enumerate(((0, "Bb", 2), (2, "C", 2), (4, "Dm", 4))):
            tutti(s, b * BEAT, chord, d * BEAT, .7, -3 + k)
        for k, (b, m, d) in enumerate(((0, "D4", 1.5), (1.5, "F4", .5), (2, "G4", 2), (4, "A4", 4))):
            s.add(play("horns", n(m), d * BEAT, 1, k, .5), b * BEAT, 4, -.2, -4)
        s.add(drum("Percussion/Timpani/Timpani1_Hit_v3_rr1_Sum.wav", -3.43), 4 * BEAT, 2, 0, -5)
        run_up(s, 0, 4 * BEAT, [n("D4"), n("F4"), n("A4"), n("C5")], -22, 1800)
        swell_into(s, 4 * BEAT, 1.4, -9)

    def fail(s):
        hit(s, 0, 0)
        s.add(braam(n("D1"), 3.2), 0, -3, 0, -5)
        for k, (b, m, d) in enumerate(((2, "A3", 3), (5, "G3", 1), (6, "F3", 2), (8, "E3", 2), (10, "D3", 4))):
            s.add(play("celli", n(m), d * BEAT, .6, k, .7), b * BEAT, 2, -.2, -3)
            s.add(play("violas", n(m) + 12, d * BEAT, .4, k, .7), b * BEAT, -5, .3, -3)
        fall = unison(hz(n("D3")) * 2 ** (-np.linspace(0, 1, round(4 * SR)) ** 2 * 1.5), 4, 5, .2)
        s.add(fade(ladder(fall, 1400 - 1200 * np.linspace(0, 1, len(fall))), .02, 1.5), .1, -13, 0, -6)

    def grid(s):
        """Power restored: the arpeggio boots, and the theme arrives in the major."""
        run_up(s, 0, 2.4, [n("Bb2"), n("F3"), n("Bb3"), n("D4")], -14, 4000)
        swell_into(s, 2.4, 2.0, -6)
        hit(s, 2.4)
        tutti(s, 2.4, "Bb", 2 * BEAT, .9, 0)
        tutti(s, 2.4 + 2 * BEAT, "C", 2 * BEAT, .95, 0)
        tutti(s, 2.4 + 4 * BEAT, "F", 5 * BEAT, 1, 1)
        hit(s, 2.4 + 4 * BEAT, -1)
        for k, (b, m, d) in enumerate(((0, "D4", 1.5), (1.5, "F4", .5), (2, "G4", 1), (3, "E4", 1), (4, "A4", 5))):
            s.add(play("horns", n(m), d * BEAT, 1, k, .5), 2.4 + b * BEAT, 4, -.2, -4)

    stinger("sting_wave", wave_start, 3.4, -17)
    stinger("sting_clear", wave_clear, 4.6, -18, 2.4)
    stinger("sting_fail", fail, 7.5, -19, 2.5)
    stinger("sting_grid", grid, 7.6, -17, 2.6)


# --- Cutscene cues ----------------------------------------------------------------------------

def cue_intro():
    c = CUTS["intro"]
    s = Score(c["end"] + .3, 2.6)
    # The grid draws itself: one machine arpeggio, no orchestra yet.
    run_up(s, c["grid"], c["reveal"], [n("D3"), n("A3"), n("D4"), n("E4"), n("F4"), n("A4")], -13, 3500)
    s.add(pad([n("D2"), n("A2")], c["reveal"], 90, 1700, .8, .05), 0, -9, 0, -8, True)
    s.add(play("celli_trem", n("D2"), c["reveal"], .6, 0, .1), .2, -5, -.2)
    swell_into(s, c["reveal"], 1.4, -5)
    # The city resolves: the first real chord of the score.
    hit(s, c["reveal"])
    tutti(s, c["reveal"], "Dm", c["wardens"] - c["reveal"] - .1, 1, 0)
    for k, m in enumerate(("D4", "A4")):
        s.add(play("horns", n(m), (.55, .85)[k], 1, k, .3), c["reveal"] + (0, .57)[k], 4, -.2, -4)
    # The Wardens walk: one braam per cut, a drum under every footfall (0.55 s apart).
    s.add(braam(n("D1"), 1.7), c["wardens"], -2, 0, -6)
    for k in range(1, 4):
        s.add(drum(f"{V1}/other/ethnic/giant/mallet/EthnicLargeMallet_hit_ff_{k % 2 + 1}.wav", -5), c["wardens"] + .55 * k, 2, 0, -5)
        s.add(bass_note(n("D1") + (1 if k == 3 else 0), .4, 900, 1, 12), c["wardens"] + .55 * k, -8, 0, -12, True)
        s.add(play("tuba_stac", n("D2") + (1 if k == 3 else 0), .3, 1, k), c["wardens"] + .55 * k, 2, .1, -6)
    s.add(play("violins_trem", n("Eb5"), 2.0, .6, 0, .15), c["wardens"] + .2, -9, .3, -4)
    # The column comes down: strings climb with it, everything stops when the operator lands.
    for k, m in enumerate(("D3", "F3", "Ab3", "B3", "D4", "F4", "Ab4", "B4")):
        s.add(play("violas_spic" if k < 4 else "violins_spic", n(m), .15, .7 + .03 * k, k), c["strike"] - .4 + k * .17, -4 + k * .5, -.4 + .1 * k, -5)
    run_up(s, c["teleport"], c["arrive"], [n("D4"), n("F4"), n("Ab4"), n("B4")], -17, 5000, 32)
    swell_into(s, c["arrive"], 1.3, -4)
    hit(s, c["arrive"], 0)
    for k, m in enumerate((n("D5"), n("A5"), n("E6"))):
        s.add(play("violins", m if m < n("F6") else m - 12, 1.1, .35, k, .4), c["arrive"] + .05, -7 - k, -.4 + .4 * k, -2)
    s.add(pad([n("D3"), n("A3"), n("E4")], 1.15, 2400, 500, .01, .2), c["arrive"], -11, 0, -4, True)
    # The Wardens out of the sun: low brass answers with the theme.
    s.add(braam(n("Bb0") + 12, 1.6, .8), c["sun"], -3, 0, -6)
    for k, (dt, m, d) in enumerate(((0, "D3", .9), (.9, "F3", .5), (1.4, "E3", .55))):
        s.add(play("bones", n(m), d, 1, k, .15), c["sun"] + dt, 3, .2, -5)
        s.add(play("horns", n(m), d, 1, k, .15), c["sun"] + dt, 2, -.2, -5)
    for k in range(3):
        s.add(drum(f"{V1}/other/ethnic/giant/mallet/EthnicLargeMallet_hit_ff_{k % 2 + 1}.wav", -5), c["sun"] + .55 * k, 0, 0, -5)
    # Overhead: the race for the gun. The combat pulse starts here, already in tempo with the wave.
    length = c["settle"] - c["overhead"]
    step = length / 16
    for k in range(16):
        t, m = c["overhead"] + k * step, n("D2") + OSTINATO[k % 16]
        s.add(play("celli_spic", m, .12, .6 + .4 * k / 16, k), t, -1 + k * .2, -.3, -7)
        s.add(play("violas_spic", m + 12, .12, .6 + .4 * k / 16, k), t, -2 + k * .2, .3, -7)
        s.add(bass_note(m - 12, step * .85, 500 + 90 * k, 1), t, -11 + k * .25, 0, -16, True)
    for t, g in ((c["overhead"], -1), (c["grab"], 2)):
        hit(s, t, g, t == c["grab"])
    for k, m in enumerate(("D3", "A3", "D4")):
        s.add(play("bones_stac" if k < 2 else "horns_stac", n(m), .3, 1, k), c["grab"], 3, -.2 + .2 * k, -5)
    for k in range(6):
        s.add(drum(f"Percussion/Snare2-HitSN_v7_rr{k % 2 + 1}_Sum.wav"), c["dive"] - .25 + k * .092, -12 + 2 * k, 0, -8)
    swell_into(s, c["settle"], 1.1, -3)
    hit(s, c["settle"], 1)
    tutti(s, c["settle"], "Dm", .5, 1, 0)
    finish("cue_intro", s, c["end"] + .3, 2.6)


def cue_blackout():
    c = CUTS["blackout"]
    s = Score(c["end"] + .2, 2.4)
    # Last light: the theme, warm and small.
    s.add(pad([n("Bb2"), n("F3"), n("A3"), n("D4")], c["close"] - c["wide"], 500, 1500, .5, .3), c["wide"], -10, 0, -4, True)
    for k, (dt, m, d) in enumerate(((0, "D4", 1.0), (1.0, "A3", .4), (1.4, "F4", 1.2))):
        s.add(play("celli", n(m) - 12, d, .5, k, .3), c["wide"] + dt, 1, -.2, -3)
        s.add(play("violins", n(m) + 12, d, .3, k, .3), c["wide"] + dt, -7, .3, -2)
    for k in range(17):
        s.add(pluck([n("D4"), n("F4"), n("A4"), n("D5")][k % 4], .4, 1500, k), c["wide"] + k * BEAT / 4, -26, .6 * (-1) ** k, -3, True)
    # The power stutters: the arpeggio is cut to pieces by the lights themselves.
    s.add(play("celli_trem", n("Eb2"), c["sun"] - c["close"], .8, 0, .2), c["close"], -4, -.2)
    s.add(play("violins_trem", n("Eb5"), c["flicker"][-1] - c["close"], .5, 0, .05), c["close"], -9, .3)
    lit = [(c["close"], c["flicker"][0]), (c["flicker"][1], c["flicker"][2]), (c["flicker"][3], c["flicker"][4])]
    for a, b in lit:
        k = np.linspace(1, .7, round((b - a) * SR))
        x = unison(hz(n("D3")) * k, b - a, 7, .2) + unison(hz(n("A3")) * k, b - a, 5, .2)
        s.add(fade(ladder(x, 2600 * k), .004, .02), a, -11, 0, -10, True)
    for i, t in enumerate(c["flicker"]):
        s.add(play("bones_stac", n("D2") + i % 2, .2, .8 + .04 * i, i), t, -1 + i * .5, .2, -5)
        s.add(drum(f"{V1}/bass/bdrum_muted_fff_1.wav", -2), t, -4 + i, 0, -6)
    down = unison(hz(n("D3")) * 2 ** (-2.2 * np.linspace(0, 1, round(1.6 * SR)) ** .6), 1.6, 7, .25)
    s.add(fade(ladder(down, 3000 * np.linspace(1, .05, len(down))), .003, .5), c["flicker"][-1], -8, 0, -6)
    hit(s, c["flicker"][-1], 1, False)
    # Dark. Then the sky.
    swell_into(s, c["sun"], 1.3, -3)
    hit(s, c["sun"], 1)
    s.add(braam(n("D1"), 2.3), c["sun"], 1, 0, -5)
    for k, m in enumerate(("D4", "F4", "Ab4", "D5")):
        s.add(play("horns", n(m) if n(m) <= n("Bb4") else n(m) - 12, 2.1, 1, k, .4), c["sun"] + .12 * k, 1, -.4 + .25 * k, -4)
        s.add(play("violins_trem", n(m) + 12, 2.3, .8, k, .3), c["sun"], -6, .4 - .25 * k, -4)
    s.add(drum(f"{CYM}/Gong/gong_hit_ff.wav", -4, -16), c["sun"], -2, 0, -4)
    # The weapon on the floor: one low string note, and the machine pulse waking inside it.
    s.add(play("bass", n("D2"), c["out"] - c["floor"], .6, 0, .3), c["floor"], 0)
    s.add(play("celli", n("A2"), c["out"] - c["floor"], .5, 0, .3), c["floor"], -3, -.2, -4)
    s.add(play("violins", n("Eb5"), 1.6, .25, 1, .6), c["floor"] + .4, -9, .4, -1)
    count = int((c["out"] - c["floor"]) / (BEAT / 4))
    for k in range(count):
        u = k / count
        s.add(bass_note(n("D1") + [0, 0, 0, 1, 0, 0, 12, 0][k % 8], BEAT / 4 * .85, 120 + 1500 * u ** 1.5, 1, 9), c["floor"] + k * BEAT / 4, -17 + 9 * u, 0, None, True)
    swell_into(s, c["out"], 1.5, -2)
    # Out of the black, straight into the wave.
    hit(s, c["out"], 2)
    s.add(braam(n("D1"), .9), c["out"], 1, 0, -6)
    finish("cue_blackout", s, c["end"] + .2, 2.4)


def finish(name, s, seconds, tail):
    x = master(fade(s.render(.6)[:round((seconds + tail) * SR)], .001, tail), -17, 3)
    save(OUT / f"{name}.ogg", x, 2, 6)
    print(f"  {name}: {len(x) / SR:.2f}s", flush=True)


PIECES = [base, pulse, drums, brass, dark_base, dark_drive, menu, stingers, cue_intro, cue_blackout]


def run(name):
    globals()[name]()
    return name


if __name__ == "__main__":
    wanted = [p.__name__ for p in PIECES if not sys.argv[2:] or p.__name__ in sys.argv[2:]]
    with ProcessPoolExecutor(4) as pool:
        for done in pool.map(run, wanted):
            print("rendered", done, flush=True)
