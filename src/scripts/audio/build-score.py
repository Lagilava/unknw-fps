"""Composes and renders the UNKNW score into assets/audio/music/*.ogg.

  python src/scripts/audio/build-score.py <sources> [piece ...]

A song, a building site and a grid: struck and bowed scaffolding, a sampled orchestra (VSCO 2
Community Edition, CC0) and analogue-style synthesizers built here (unison saws through a ladder
filter, gated and pumped by the kick). Centred on D, eleven eighths to the bar, except the blackout, which is
French house in four.
The fight is scored by ten chapters, one per wave (see CHAPTERS); each is a set of loops that start
together, so the game can mix them by intensity. The two cutscene cues are written against the cut
list in CUTS below: if a cutscene is retimed in three_fps_game.ts, change it here and render again.
Nobody sings anywhere in the score (asked for). The menu is lofi; the blackout is synthesizers only.
"""
import re
import sys
from concurrent.futures import ProcessPoolExecutor
from functools import lru_cache, partial
from glob import glob
from pathlib import Path

import numpy as np
import pedalboard as pb

from audiolib import *

SRC = Path(sys.argv[1])
VSCO = SRC / "vsco"
BANK = Path(__file__).resolve().parents[3] / "assets/audio/bank"
OUT = Path(__file__).resolve().parents[3] / "assets/audio/music"
ROOMS = OUT.parent / "vo"
BPM = 100
BEAT = 60 / BPM
BAR = 4 * BEAT
BARS = 16
EIGHTHS = 11  # to the bar, in everything but the cutscenes and stingers

# Cut times in seconds, straight from the cutscene code.
CUTS = {
    "intro": {"grid": 0.3, "reveal": 2.67, "land": 4.6, "rez": [8.9, 9.5], "solid": [10.4, 11.0], "wardens": 12.2,
              "teleport": 15.6, "strike": 16.24, "arrive": 17.76, "sun": 19.6, "overhead": 22.8, "grab": 24.31,
              "dive": 25.4, "settle": 25.9, "end": 27.1},
    "blackout": {"wide": 0.5, "close": 4.3, "flicker": [5.00, 5.22, 5.44, 5.64, 6.15], "sun": 7.9,
                 "floor": 11.5, "fade": 15.3, "out": 16.1, "end": 17.5},
    # The later blackouts (modules/blackouts.ts): "in" is where the pulse starts, "out" where the wave does.
    "blackout_20": {"note": 6.0, "in": 9.6, "out": 13.4, "end": 14.8},
    "blackout_30": {"note": 7.6, "pilot": 12.0, "fire": 12.35, "out": 14.7, "end": 16.1},
    "blackout_40": {"note": 3.5, "cut": 5.75, "ring": 5.9, "shut": 8.4, "in": 10.25, "out": 13.2, "end": 14.6},
    "blackout_50": {"stars": 7.0, "in": 11.2, "out": 13.0, "end": 14.4},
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
    "flute": "Woodwinds/Flute/susvib", "fiddle": "Strings/Solo Violin/Arco Vib", "harp": "Strings/Harp", "organ": "Keys/Organ/Loud",
    "piano": "Keys/Upright Piano", "trumpet": "Brass/Trumpet/sus", "oboe": "Woodwinds/Oboe/Vib",
    "clarinet": "Woodwinds/Clarinet/susLong", "bassoon": "Woodwinds/Bassoon/vib",
}
# Every library file is named differently; these say how to read pitch and loudness off the ones that
# do not follow "_<note><octave>_v<layer>" one octave below scientific pitch.
ODD_NAMES = {"flute": (r"_([A-G]#?)(\d)_v(\d)", 1), "fiddle": (r"_([A-G]#?)(\d)_([pf])", 0), "harp": (r"_([A-G]#?)(\d)_(\w+)", 0)}


@lru_cache(maxsize=None)
def section(name):
    """{midi: [quiet..loud: [round robins]]}. VSCO names its octaves one below scientific pitch."""
    notes = {}
    pattern, octave = ODD_NAMES.get(name, (r"_([A-G]#?)(\d)_v(\d)", 2))
    for f in sorted(glob(str(VSCO / SECTIONS[name] / "*.wav"))):
        if name == "organ":  # numbered keys, from C1
            if m := re.search(r"Man3Open_(\d+)", f):
                notes[23 + int(m[1])] = {1: [f]}
            continue
        if name == "piano":  # every second whole tone, from A0, three strengths
            if m := re.search(r"dyn(\d)_rr1_(\d+)", f):
                notes.setdefault(21 + 2 * int(m[2]), {})[int(m[1])] = [f]
            continue
        m = re.search(pattern, f)
        if m:
            layer = int(m[3]) if m[3].isdigit() else {"p": 1, "f": 2}.get(m[3], 1)
            notes.setdefault(NAMES[m[1]] + 12 * (int(m[2]) + octave), {}).setdefault(layer, []).append(f)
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


# --- Notes and chords --------------------------------------------------------------------

TONES = {"Dm": ("D", "F", "A"), "Bb": ("Bb", "D", "F"), "F": ("F", "A", "C"), "C": ("C", "E", "G"), "G": ("G", "B", "D"),
         "Gm": ("G", "Bb", "D"), "A": ("A", "C#", "E"), "Am": ("A", "C", "E"), "Em": ("E", "G", "B"), "Bo": ("B", "D", "F", "A"),
         "Eb": ("Eb", "G", "Bb"), "Ebm": ("Eb", "Gb", "Bb"), "Bbm": ("Bb", "Db", "F"), "Fm": ("F", "Ab", "C"), "Db": ("Db", "F", "Ab"),
         "Ab": ("Ab", "C", "Eb"), "Abm": ("Ab", "B", "Eb"), "Gb": ("Gb", "Bb", "Db")}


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


# --- The score of a run ------------------------------------------------------------------
#
# Everything grows out of one song and one number.
#
# The song is Juno's: what the operator's sister was singing the evening they snapped at her. In the score
# it is always an instrument, never a voice. It breaks off a bar and a half before the
# end, in every wave, in the menu and when the run is lost, until wave 9, where the tune is finished.
#
# The number is eleven, and it is only a rhythm (the story no longer uses it). Every bar has eleven
# eighths, 3+3+3+2, so the pulse always trips just before it comes round. Only the blackout is in four.
#
# What plays it is the place itself: scaffold tubes, bowed crane steel, buckets, plates, chains and
# clocks beside the grid's synthesizers, and the orchestra where the weight is needed. Every wave has
# its own tempo, harmony, machine and weather (the arena changes the sky each wave).
#
#   <n>_bed    16 bars  the machine and the harmony; low when nobody is near
#   <n>_drive  32 bars  drums, bass and short strings, in the same four sections as the song
#   <n>_song   32 bars  the melody
#   <n>_peak   16 bars  the wall, for when it is going wrong
#
# A melody that comes back unchanged is wallpaper, so it never does. Each chapter is four sections of
# eight bars: it is stated, answered, taken apart, and brought home bigger with the head of the song
# underneath. And each wave does something different to the song: first notes (1), a riff (2), a jig
# round it (3), a canon with itself (4), four times as slow (5), always a step higher (6), call and
# reply (7), stuck like a record (8), whole (9), and a disco for robots (10, further down).

SECTION = 8  # bars


def carve(x):
    """Makes room in the middle for the melody: what accompanies it steps back there, not at the sides."""
    middle = np.repeat(x.mean(1)[:, None], 2, 1)
    return x - middle + fx(middle, pb.PeakFilter(650, -3, .7), pb.PeakFilter(1900, -5, .6))


def save_stem(name, x, target, quality=5, drive=2.0, behind=True):
    # Mastered with the end of the loop in front of it, so the compressor is already settled
    # at the first sample and the seam cannot be heard.
    lead_in = 6 * SR
    x = np.concatenate([x[-lead_in:], x])
    save(OUT / f"{name}.ogg", master(carve(x) if behind else x, target, drive)[lead_in:], 2, quality)
    x = x[lead_in:]
    print(f"  {name}: {len(x) / SR:.2f}s", flush=True)


def tune(text):
    """"D4:3 A3:8 | ..." to [(eighth, note, eighths)]. Each cell between bars is two bars: 22 eighths."""
    out, at = [], 0
    for cell in text.split("|"):
        start = at
        for word in cell.split():
            name, length = word.split(":")
            if name != "-":
                out.append((at, name, int(length)))
            at += int(length)
        assert at - start == 2 * EIGHTHS, f"cell is {at - start} eighths: {cell}"
    assert at == 8 * EIGHTHS, f"section is {at} eighths"
    return out


JUNO = """D4:1 F4:1 A4:1 B4:3 A4:3 E4:2 F4:3 D4:6 -:2 | D4:1 F4:1 A4:1 B4:3 D5:3 C5:2 A4:3 G4:6 -:2 |
          E4:1 G4:1 B4:1 C5:3 B4:3 G4:2 A4:3 F4:3 E4:3 D4:2 | """
BROKEN = JUNO + "F4:2 E4:1 C4:3 E4:3 A3:2 -:11"
WHOLE = JUNO + "F4:2 E4:1 C4:3 E4:3 A3:2 D4:9 -:2"


@lru_cache(maxsize=4000)
def _pluck(midi, seconds, bright, take):
    return pluck(midi, seconds, bright, take)


@lru_cache(maxsize=4000)
def _bass(midi, seconds, cutoff, accent, dirt):
    return bass_note(midi, seconds, cutoff, accent, dirt)


@lru_cache(maxsize=1000)
def neon(midi, seconds, bright, take):
    """The arpeggio of the grid: a pluck with its edges lit."""
    return fx(pluck(midi, seconds, bright, take), pb.HighpassFilter(260), pb.HighShelfFilter(2200, 10, .7), pb.Distortion(6))


@lru_cache(maxsize=1000)
def growl(midi, seconds, bright):
    """The teeth of a machine bass: the note two octaves up, driven hard, nothing below 350 Hz."""
    x = unison(hz(midi + 24), seconds, 5, .18, .9, midi)
    t = np.arange(len(x)) / SR
    x = ladder(x, 400 + bright * np.exp(-t / .05), .45, 2.5)
    return fade(fx(x, pb.Distortion(22), pb.HighpassFilter(350), pb.LowpassFilter(9000)) * .3, .001, min(.03, seconds * .4))


@lru_cache(maxsize=1000)
def tube(midi, hard, take):
    """A scaffold tube, struck. A free bar's partials (1 : 2.76 : 5.40 : 8.93), never quite in tune with itself."""
    rng = np.random.default_rng(midi * 7 + take)
    t = np.arange(int(1.6 * SR)) / SR
    f, x = hz(midi), np.zeros((len(t), 2))
    for ratio, gain, decay in ((1, 1, .62), (2.756, .55 * hard, .26), (5.404, .32 * hard, .11), (8.933, .2 * hard, .05)):
        for side in (0, 1):  # two ears, two standing points along the pipe
            x[:, side] += gain * rng.uniform(.7, 1) * np.sin(2 * np.pi * f * ratio * rng.uniform(.9985, 1.0015) * t) * np.exp(-t / decay)
    clank = bp(noise(.03, midi + take), 1800, 7000) * env(.03, (0, 1), (.03, 0)) * .5 * hard
    x[:len(clank)] += clank
    return fade(x.astype(np.float32) * .16, .0005, .3)


@lru_cache(maxsize=100)
def bowed(midi, seconds):
    """Crane steel under a bow: a stretched harmonic stack whose partials swell one after another."""
    size = round(seconds * SR)
    t, rng = np.arange(size) / SR, np.random.default_rng(midi)
    x = np.zeros((size, 2))
    for k in range(1, 12):
        f = hz(midi) * k ** 1.012
        breath = .5 + .5 * np.sin(2 * np.pi * (rng.uniform(.07, .3) * t + rng.random()))
        for side in (0, 1):
            x[:, side] += breath ** 2 / k ** .8 * np.sin(2 * np.pi * f * (1 + side * .0012) * t + rng.uniform(0, 6))
    rasp = bp(noise(seconds + .01, midi + 1, .3), 700, 3200)[:size] * (.5 + .5 * np.sin(2 * np.pi * .17 * t))[:, None]
    return fade((x * .035 + rasp * .012).astype(np.float32), seconds * .3, seconds * .35)


def echoed(s, x, at, gain, pan, wet, step=.75 * BEAT, repeats=3):
    """A note and its ping-pong delay, wrapped around the loop."""
    for k in range(repeats + 1):
        s.add(x, (at + k * step) % s.seconds, gain - 6.5 * k, pan * (-1) ** k, wet, True)


@lru_cache(maxsize=400)
def whistle(midi, seconds):
    """Someone calling across a valley: nearly a sine, a little breath, late vibrato."""
    size = round((seconds + .12) * SR)
    t = np.arange(size) / SR
    scoop = -.6 * np.exp(-t / .035)
    vib = .22 * np.clip((t - .25) / .5, 0, 1) * np.sin(2 * np.pi * 5.4 * t)
    phase = 2 * np.pi * np.cumsum(hz(midi + scoop + vib)) / SR
    x = np.sin(phase) + .10 * np.sin(2 * phase) + .03 * np.sin(3 * phase)
    air = bp(noise(size / SR + .01, midi), hz(midi) * .8, hz(midi) * 1.6)[:size, 0]
    x = x + .5 * air / (np.abs(air).max() + 1e-9) * (.25 + np.exp(-t / .05))
    return fade(np.repeat((x * .16)[:, None], 2, 1).astype(np.float32), .035, min(.16, seconds * .4))


@lru_cache(maxsize=400)
def synthbrass(midi, seconds, loud=.8, dirt=5):
    """The grid's own brass: a thick stack of saws whose filter opens like a mouthpiece does, a moment after the note."""
    size = seconds + .25
    x = unison(hz(midi), size, 7, .2, .9, midi) + .7 * unison(hz(midi - 12), size, 3, .1, .3, midi + 1)
    t = np.arange(len(x)) / SR
    opened = np.clip(t / .07, 0, 1) * (.45 + .55 * np.exp(-t / .5))
    x = ladder(x.astype(np.float32), 180 + 4200 * loud * opened, .22, 1.8)
    return fade(level(fx(x, pb.Distortion(dirt)), -14 + 5 * (loud - .8)), .004, .22)


RANGE_TOP = {"horns": "F5", "bones": "Bb4", "celli": "A5", "violas": "E6", "tuba": "F3", "organ": "C6", "trumpet": "C6", "oboe": "F6", "clarinet": "F6", "bassoon": "C5"}
BREATHING = {"horns", "bones", "celli", "violas", "violins", "fiddle", "trumpet", "oboe", "clarinet", "bassoon", "flute"}
PANS = {"horns": -.25, "bones": .25, "celli": -.2, "violas": .15, "violins": .3, "fiddle": -.1, "flute": .15, "harp": .35, "tube": .2, "trumpet": .1, "oboe": .12, "clarinet": -.12, "bassoon": -.2, "piano": -.08}


def phrased(notes):
    """[(eighth, note, eighths, loudness 0..1)]: played by somebody. Each two-bar phrase leans into its
    highest note and lets go after it; pickups start a little early, the note they lead to sits a little
    late, and a note that runs into the next one is held until it does."""
    out = []
    for cell in range(4):
        line = [x for x in notes if x[0] // (2 * EIGHTHS) == cell]
        if not line:
            continue
        top = max(range(len(line)), key=lambda k: (n(line[k][1]), line[k][2]))
        for k, (at, note, length) in enumerate(line):
            loud = .55 + .45 * (k + 1) / (top + 1) if k <= top else 1 - .4 * (k - top) / (len(line) - top)
            short_before = k and line[k - 1][2] < length
            lean = -.07 if length == 1 and k < 3 else .09 if short_before and length >= 3 else .02
            joined = k + 1 < len(line) and line[k + 1][0] == at + length
            out.append((max(0, at + lean), note, length - lean + (.12 if joined else 0), loud))
    return out


def under(notes, chords):
    """The same rhythm on the chord tone below: a second player in close harmony."""
    out = []
    for at, note, length in notes:
        tones = {n(t + "0") % 12 for t in TONES[chords[min(3, int(at) // (2 * EIGHTHS))]]}
        m = n(note) - 3
        while m % 12 not in tones:
            m -= 1
        out.append((at, NOTE_NAMES[m % 12] + str(m // 12 - 1), length))
    return out


NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]


def bow(name, midi, seconds, loud, take, release):
    """A held note that is alive: it opens from the soft recording into the loud one, then relaxes."""
    soft, full = (play(name, midi, seconds, d, take, release) for d in (.3 + .25 * loud, .55 + .43 * loud))
    size = min(len(soft), len(full))
    t = np.linspace(0, 1, size)
    open_ = np.interp(t, [0, .55, 1], [.15, .5 + .5 * loud, .3])[:, None].astype(np.float32)
    return soft[:size] * (1 - open_) + full[:size] * open_ * 1.15


def voice(s, name, notes, eighth, start, gain, octave=0):
    """A line on one instrument, folded into the octaves that instrument really has."""
    seconds = 8 * EIGHTHS * eighth
    if not notes:
        return
    if name == "glow":  # what carries the song now: a soft analogue lead, breathing with the phrase
        line = phrased(notes)
        x = lead([(b, shifted(m, octave), d) for b, m, d, _loud in line], eighth, seconds, .045, 1900)
        low = lead([(b, shifted(m, octave - 1), d) for b, m, d, _loud in line], eighth, seconds, .045, 500)
        x = level(fx(mix((x, 0), (low, -4)), pb.HighpassFilter(140), pb.Chorus(.7, .2, 9, 0, .35)), -10)
        swell = np.interp(np.arange(len(x)) / SR / eighth, [b + d / 2 for b, _m, d, _loud in line], [loud for *_note, loud in line])
        x = x * db(-8 * (1 - swell))[:, None].astype(np.float32)
        s.add(x, start, gain - 1, 0, -6)
        for k, g in ((3, -11), (6, -17)):
            s.add(lp(x, 2600), start + k * eighth, gain + g, .7 * (-1) ** k, -5)
        return
    if name in ("lead", "grit"):
        own = Score(seconds, 2)  # rendered alone: a lead is one long unbroken voice
        x = lead([(b, shifted(note, octave), d) for b, note, d in notes], eighth, seconds, *((.05, 3000) if name == "lead" else (.09, 4600)))
        if name == "grit":
            x = fx(x, pb.Distortion(16), pb.LowpassFilter(6500)) * db(-7)
        for k in range(3):  # and its echo, three eighths behind
            own.add(x * db(-9 * k), 3 * k * eighth, 0, .25 * k * (-1) ** k, None)
        s.add(own.dry[:round((seconds + 2) * SR)], start, gain - 5, 0, -8, True)
        return
    top = n(RANGE_TOP.get(name, "G9"))
    strict = name in ("bell", "stutter", "tube")  # the grid does not breathe
    for k, (beat, note, beats, loud) in enumerate([(*x, .85) for x in notes] if strict else phrased(notes)):
        m = n(note) + 12 * octave
        while m > top:
            m -= 12
        at, long = max(0, start + beat * eighth), beats * eighth
        if name == "whistle":
            s.add(whistle(m, long * .95), at, gain - 4, .1, -1)
        elif name == "bell":
            echoed(s, _pluck(m + 12, .6, 4200, k % 4), at, gain - 9, .3, -3, 3 * eighth)
        elif name == "tube":
            s.add(tube(m, .8, k % 3), at, gain + 1, PANS[name], -4)
        elif name == "stutter":
            for j in range(min(int(beats), 4)):  # stuttered as long as the note lasts
                echoed(s, neon(m, round(eighth * .9, 4), 3600 - 700 * j, j), at + j * eighth, gain - 8 - 3 * j, .3, -7, 3 * eighth, 1)
        elif name == "synthbrass":
            s.add(synthbrass(m, round(long, 3), round(loud, 1)), at, gain, .25 * (-1) ** k, -7, True)
        elif name == "harp":
            s.add(play("harp", m, long + 1.2, .5 + .4 * loud, 0, .6), at, gain, PANS[name], -4)
        elif name == "piano":
            s.add(play("piano", m, long + .9, .25 + .7 * loud, 0, .8), at, gain + 1, PANS[name], -5)
        elif name in BREATHING and long > .45:
            s.add(bow(name, m, long, loud, k, .3 if long < 1 else .5), at, gain + 1, PANS.get(name, 0), -4)
        else:
            s.add(play(name, m, long, .5 + .48 * loud, k, .28 if long < 1 else .45), at, gain, PANS.get(name, 0), -4)


def shifted(note, octaves):
    return note[:-1] + str(int(note[-1]) + octaves)


# Drums: sixteenths of one bar (or two), 22 to the bar, felt 6+6+6+4. "x" hits, "o" hits softer.
#        1.....2.....3.....4...
KITS = {
    "wake": dict(tick="x...o...x...o...x...o.", stomp="x.....................", bucket="..................x...", chain="............................o..............."),
    "show": dict(kick="x.....x.....x.....x...", snare="......x...........x...", clap="......x...........x.x.", hat="..x.o...x.o...x.o...x.", plate="..................o..."),
    "wheel": dict(ratchet="xoxoxoxoxoxoxoxoxoxoxo", taiko="x.....x..x..x.....x.x.", stomp="x...........x.........", clap="......x...........x...", bucket="............x........."),
    "feed": dict(kick="x.....x.....x.....x.x.", snare="...x.....x.....x....x.", hat="xoxoxoxoxoxoxoxoxoxoxo", plate="x.................x...", clap="............x........."),
    "dust": dict(stomp="x.................x...", chain="......x...........................o.........", tick="x.....x.....x.....x...", bucket="............o........."),
    "climb": dict(kick="x.....x.....x.....x...", taiko="x..x..x..x..x..x..x.x.", tick="x.x.x.x.x.x.x.x.x.x.x.", snare="..................x.xx", plate="............o........."),
    "hunt": dict(taiko="x..x.xx..x.xx.x.x.xxxx", stomp="x.....x...........x...", kick="x...........x.........", clap="......x...........x...", bucket="..x.....x.....x.....x.", chain="o..........................................."),
    "break": dict(kick="x..x..x.x...x..x..x.x.", snare="......x..o..o.....x..o", hat="x.xxx.x.xxx.x.xxx.xxxx", plate="...x........x.......x.", clap="......x...........x..."),
    "all": dict(kick="x.....x.....x.....x.x.", snare="......x...........x..x", hat="x.o.x.o.x.o.x.o.x.o.x.", taiko="x..x..x..x..x..x..x.xx", stomp="x...........x.........", clap="......x...........x...", bucket="..o.....o.....o.....o.", tick="x...o...x...o...x...o."),
}
MACHINES = {"show", "feed", "break", "all"}
_ = None
BASSLINES = {  # semitones over the root, by eighth
    "held": [0, _, _, _, _, _, _, _, _, 7, _],
    "show": [0, 0, 12, 0, 0, 10, 0, 0, 7, 0, 12],
    "wheel": [0, _, _, 7, _, _, 0, _, _, 0, 7],
    "feed": [0, 12, 0, 0, 12, 0, 0, 12, 0, 13, 12],
    "dust": [0, _, _, _, _, _, _, _, _, -2, _],
    "climb": [0, _, 0, 0, _, 0, 0, _, 0, 0, 7],
    "hunt": [0, _, 0, _, 0, 0, _, 0, _, 12, 10],
    "break": [0, 0, 12, 13, _, 0, 12, 0, _, 10, 1],
}
ENGINES = {  # short strings by eighth: chord-tone indices, 3 = the root an octave up
    "limp": [0, _, _, 2, _, _, 1, _, _, 3, _],
    "run": [0, 2, 3, 0, 2, 3, 0, 2, 3, 2, 1],
    "reel": [0, 0, 2, 0, 0, 3, 0, 0, 2, 3, 2],
    "climb": [0, 1, 2, 1, 2, 3, 2, 3, 2, 3, 3],
    "stab": [0, _, 0, _, 0, _, _, 0, _, 3, 3],
}

# `e` is the length of an eighth. The first four chords carry the song, the last four leave it.
HEADS = "heads"  # the four notes the song starts with, answering in the second bar of every phrase

# One section is (melody, players[, second melody, its players]). A player is (instrument, gain, octave
# [, manner]); the manner names the phrases played ("2 3"; all four without), "under" for close harmony
# below, "late" for a canon one bar behind, "later" for two.
CHAPTERS = {
    1: dict(  # Low sun. A flute in an empty building; the scaffold answers. Nearly nothing else.
        e=.21, chords="Dm G C Am | Bb Gm Eb A", bed=[("tubes", "0..2..1..3.", .5), ("bowed",), ("pad", 250, 700)], kit="wake", bass=("held", 600, 5), engine="limp", peak=["brass", "tuba"],
        parts=[("D4:1 F4:1 A4:1 B4:8 -:11 | D4:1 F4:1 A4:1 B4:3 D5:5 -:11 | E4:1 G4:1 B4:1 C5:8 -:11 | A4:3 F4:3 E4:5 -:11", [("flute", 3, 0), ("glow", -5, 0)],
                "-:11 D5:1 F5:1 A5:1 B5:8 | -:11 B5:3 A5:3 G5:5 | -:11 C6:3 G5:3 E5:5 | -:11 E5:3 C5:3 A4:5", [("piano", 1, 0), ("tube", -4, 0)]),
               ("D5:3 C5:3 Bb4:3 F4:2 G4:3 F4:6 -:2 | D5:3 Bb4:3 A4:3 G4:2 D4:9 -:2 | Eb5:3 D5:3 Bb4:3 G4:2 F4:3 G4:6 -:2 | A4:3 C#5:3 E5:3 C#5:2 A4:9 -:2", [("celli", 2, -1), ("piano", -3, 0), ("clarinet", 0, 0, "2 3"), ("bassoon", -2, -1, "2 3 under")]),
               (BROKEN, [("glow", 2, 0), ("piano", -1, 0), ("celli", -2, -1, "under"), ("oboe", -3, 0, "2 3 late")]),
               ("D5:3 C5:3 Bb4:3 D5:2 F5:6 -:2 Bb4:1 C5:1 D5:1 | G5:6 D5:3 Bb4:2 A4:3 G4:5 Bb4:1 D5:1 F5:1 | G5:6 Eb5:3 Bb4:2 D5:3 Eb5:6 -:2 | E5:6 C#5:3 A4:2 B4:3 C#5:3 E5:5", [("violins", 2, 0), ("violas", 0, 0, "under"), ("horns", 0, 0, "2 3")],
                HEADS, [("celli", 1, -1), ("tube", -3, 0)])]),
    2: dict(  # Showtime: the programme's own tune, too bright, stuttering.
        e=.185, chords="Dm Em C F | Fm Db Ab A", bed=[("neon", "0230230231 3", 3000), ("pad", 500, 1700)], kit="show", bass=("show", 1500, 9), engine="run", peak=["gate", "brass"],
        parts=[("D4:1 F4:1 A4:1 B4:2 A4:1 -:1 B4:2 A4:2 D5:3 A4:3 F4:3 -:2 | E4:1 G4:1 B4:1 C5:2 B4:1 -:1 C5:2 B4:2 E5:3 B4:3 G4:3 -:2 | G4:1 C5:1 E5:1 D5:2 C5:1 -:1 D5:2 C5:2 G5:3 E5:3 C5:3 -:2 | F5:3 C5:3 A4:3 G4:2 A4:6 C5:3 E5:2", [("lead", 2, 0), ("bell", -1, 0), ("trumpet", 1, 0, "2 3")]),
               ("C5:3 Ab4:3 F4:3 G4:2 Ab4:6 C5:3 -:2 | Db5:3 Ab4:3 F4:3 Ab4:2 F5:6 Eb5:3 -:2 | Eb5:3 C5:3 Ab4:3 Bb4:2 C5:6 Eb5:3 -:2 | E5:3 C#5:3 A4:3 B4:2 C#5:9 -:2", [("trumpet", 2, 0, "0 1"), ("horns", 0, 0, "0 1 under"), ("violins", 2, 0, "2 3"), ("violas", 1, 0, "2 3 under"), ("lead", -5, 0)]),
               ("D4:1 F4:1 A4:1 B4:3 A4:3 E4:2 F4:3 D4:6 -:2 | E4:1 G4:1 A4:1 B4:3 D5:3 C5:2 A4:3 G4:6 -:2 | E4:1 G4:1 B4:1 C5:3 B4:3 G4:2 A4:3 F4:3 E4:3 D4:2 | F4:2 E4:1 C4:3 E4:3 A3:2 -:11", [("glow", 1, 0), ("stutter", 0, 0, "1 2 3"), ("piano", -2, 1, "0 1"), ("clarinet", -3, 0, "2 3 under")]),
               ("C5:3 Ab4:3 F4:3 G4:2 Ab4:6 C5:3 Eb5:2 | F5:3 Db5:3 Ab4:3 Db5:2 F5:6 Eb5:3 F5:2 | Ab5:6 Eb5:3 C5:2 Bb4:3 C5:3 Eb5:3 G5:2 | A5:6 E5:3 C#5:2 B4:3 C#5:3 E5:5", [("violins", 2, 0), ("trumpet", 2, 0), ("horns", 1, 0, "under"), ("lead", -6, 0)],
                HEADS, [("bones", 1, -1), ("stutter", -3, 0)])]),
    3: dict(  # Rain. Third floor: a bicycle wheel, a fiddle, a man everyone liked.
        e=.2, chords="Bo G Am F | Dm Dm C C", bed=[("bowed",), ("fifths",), ("tubes", "0.....2..1.", .35)], kit="wheel", bass=("wheel", 500, 5), engine="reel", peak=["war", "braam"],
        parts=[("D5:1 F5:1 A5:1 B5:2 A5:1 F5:2 E5:1 F5:2 D5:2 B4:1 D5:1 F5:1 E5:2 D5:1 B4:3 | D5:1 G5:1 A5:1 B5:2 D6:1 B5:2 A5:1 G5:2 D5:2 B4:1 D5:1 G5:1 F5:2 D5:1 G4:3 | E5:1 G5:1 B5:1 C6:2 B5:1 A5:2 G5:1 E5:2 A5:2 E5:1 C5:1 E5:1 D5:2 C5:1 A4:3 | F5:2 E5:1 C5:2 A4:1 C5:2 E5:1 D5:2 C5:3 A4:3 F4:3 G4:2", [("fiddle", 3, 0), ("bassoon", -2, -1, "2 3 under")]),
               ("A4:3 D5:3 F5:3 E5:2 D5:9 -:2 | F5:3 E5:3 D5:3 A4:2 D5:9 -:2 | G5:3 E5:3 D5:3 C5:2 E5:9 -:2 | C5:3 D5:3 E5:3 G4:2 A4:9 -:2", [("oboe", 2, 0, "0 1"), ("celli", 2, -1, "2 3"), ("fiddle", 0, 0, "2 3"), ("violas", -1, 0, "under")]),
               (BROKEN, [("glow", 2, 0), ("celli", -1, -1, "under")],
                "D5:1 F5:1 A5:1 B5:2 A5:1 F5:2 E5:1 F5:2 D5:2 B4:1 D5:1 F5:1 E5:2 D5:1 B4:3 | D5:1 G5:1 A5:1 B5:2 D6:1 B5:2 A5:1 G5:2 D5:2 B4:1 D5:1 G5:1 F5:2 D5:1 G4:3 | E5:1 G5:1 B5:1 C6:2 B5:1 A5:2 G5:1 E5:2 A5:2 E5:1 C5:1 E5:1 D5:2 C5:1 A4:3 | F5:2 E5:1 C5:2 A4:1 C5:2 E5:1 D5:2 -:11", [("fiddle", -4, 0)]),
               ("A4:3 D5:3 F5:3 E5:2 A5:9 G5:2 | F5:3 E5:3 D5:3 A4:2 D5:6 E5:3 F5:2 | G5:6 E5:3 D5:2 C5:3 E5:6 G5:2 | E5:3 D5:3 C5:3 D5:2 E5:9 -:2", [("violins", 2, 0), ("whistle", 0, 0), ("horns", 1, 0, "under"), ("fiddle", 0, 0)],
                HEADS, [("celli", 1, -1), ("bones", -1, -1)])]),
    4: dict(  # Live on the feed. The fastest of the ten, and the most machine.
        e=.165, chords="Dm G C Am | Bbm Gb Db A", bed=[("neon", "0312031203 2", 4200), ("stutter", "x..x....x..")], kit="feed", bass=("feed", 2100, 12), engine="run", peak=["gate", "stabs"],
        parts=[("D4:1 F4:1 A4:1 B4:1 D5:2 A4:1 F4:1 A4:1 B4:2 D5:1 F5:1 A5:1 G5:3 F5:3 D5:2 | D4:1 G4:1 A4:1 B4:1 D5:2 B4:1 G4:1 B4:1 D5:2 G5:1 A5:1 B5:1 A5:3 G5:3 D5:2 | E4:1 G4:1 B4:1 C5:1 E5:2 C5:1 G4:1 C5:1 D5:2 E5:1 G5:1 B5:1 C6:3 G5:3 E5:2 | E5:3 C5:3 A4:3 B4:2 C5:3 E5:3 A5:5", [("lead", 3, 0), ("trumpet", 0, 0, "2 3")]),
               ("F5:6 Db5:3 Bb4:2 C5:3 Db5:6 -:2 | Gb5:6 Db5:3 Bb4:2 Ab4:3 Bb4:6 -:2 | F5:6 Db5:3 Ab4:2 Bb4:3 Ab4:6 -:2 | E5:6 C#5:3 A4:2 B4:3 C#5:6 -:2", [("violins", 2, 0), ("violas", 0, 0, "under"), ("horns", 2, 0, "2 3"), ("lead", -5, 0, "0 1")]),
               (BROKEN, [("glow", 2, 0), ("grit", -7, 0, "2 3"), ("stutter", -2, 1, "late"), ("violins", -3, 1, "late"), ("bones", 0, -1, "later")]),
               ("F5:6 Db5:3 Bb4:2 C5:3 Db5:3 F5:3 Ab5:2 | Gb5:6 Db5:3 Bb4:2 Ab4:3 Bb4:3 Db5:3 Gb5:2 | F5:6 Db5:3 Ab4:2 Bb4:3 Db5:3 F5:3 Ab5:2 | A5:6 E5:3 C#5:2 B4:3 C#5:3 E5:5", [("violins", 3, 0), ("trumpet", 1, 0), ("horns", 1, 0, "under"), ("grit", -6, 0)],
                HEADS, [("bones", 2, -1), ("lead", -5, 1)])]),
    5: dict(  # Dust. A street that repeats, at half the speed of thought. Slow brass, far apart.
        e=.27, chords="Dm Em Am F | Ebm Ebm Db A", bed=[("bowed",), ("pad", 160, 520), ("violas",)], kit="dust", bass=("dust", 700, 11), engine="limp", peak=["braam", "trem"],
        parts=[("D4:3 F4:3 A4:5 B4:11 | B4:3 A4:3 E4:5 G4:11 | E4:3 G4:3 B4:5 C5:11 | C5:3 A4:3 E4:5 F4:11", [("horns", 2, 0), ("bassoon", 0, -1, "under"), ("celli", 0, -1, "2 3")]),
               ("Bb4:9 Gb4:2 Eb4:11 | Gb4:9 Bb4:2 Eb5:11 | F5:9 Db5:2 Ab4:11 | E5:9 C#5:2 A4:11", [("oboe", 1, 0, "0 1"), ("violins", 1, 0, "2 3"), ("violas", 1, 0, "under"), ("celli", 1, -1, "2 3")]),
               ("D4:1 F4:1 A4:1 B4:3 A4:3 E4:2 F4:3 D4:6 -:2 | E4:1 G4:1 A4:1 B4:3 D5:3 C5:2 A4:3 G4:6 -:2 | E4:1 G4:1 B4:1 C5:3 B4:3 G4:2 A4:3 F4:3 E4:3 D4:2 | F4:2 E4:1 C4:3 E4:3 A3:2 -:11", [("glow", 2, 0), ("piano", -2, 1, "late"), ("bell", 0, 1, "later")]),
               ("Bb4:9 Gb4:2 Eb4:11 | Gb4:9 Bb4:2 Eb5:9 Gb5:2 | Ab5:9 F5:2 Db5:9 F5:2 | A5:9 E5:2 C#5:11", [("violins", 2, 0), ("horns", 2, 0), ("bones", 1, -1, "under"), ("organ", -5, 0)],
                HEADS, [("celli", 2, -1), ("trumpet", 0, 0)])]),
    6: dict(  # Clear night. Everything climbs and nothing arrives.
        e=.195, chords="Dm G C Am | Ebm Fm Gm A", bed=[("tubes", "01212321232", .6), ("shepard",), ("pad", 300, 1300)], kit="climb", bass=("climb", 1000, 8), engine="climb", peak=["trem", "braam"],
        parts=[("D4:1 F4:1 A4:1 B4:8 F4:1 A4:1 B4:1 D5:8 | G4:1 B4:1 D5:1 E5:8 A4:1 B4:1 D5:1 G5:8 | C5:1 E5:1 G5:1 A5:8 E5:1 G5:1 A5:1 C6:8 | C5:1 E5:1 G5:1 B5:8 A5:3 G5:3 E5:5", [("violas", 2, 0, "0 1"), ("violins", 2, 0, "2 3"), ("harp", 1, 0), ("clarinet", -2, 0, "under")]),
               ("Bb4:3 Eb5:3 Gb5:3 F5:2 Eb5:11 | C5:3 F5:3 Ab5:3 G5:2 F5:11 | D5:3 G5:3 Bb5:3 A5:2 G5:11 | E5:3 A5:3 C#6:3 B5:2 A5:11", [("oboe", 1, 0, "0 1"), ("violins", 2, 0, "2 3"), ("celli", 1, -1), ("violas", 0, 0, "2 3 under")]),
               (BROKEN, [("glow", 2, 0), ("piano", -2, 1), ("violins", -2, 1, "late"), ("celli", -2, -1, "under")]),
               ("Bb4:3 Eb5:3 Gb5:3 F5:2 Eb5:3 Gb5:3 Bb5:5 | C5:3 F5:3 Ab5:3 G5:2 F5:3 Ab5:3 C6:5 | D5:3 G5:3 Bb5:3 A5:2 G5:3 Bb5:3 D6:5 | E5:3 A5:3 C#6:3 B5:2 C#6:3 D6:3 E6:5", [("violins", 3, 0), ("violas", 1, 0, "under"), ("trumpet", 1, -1, "2 3"), ("lead", -7, 0)],
                HEADS, [("horns", 2, 0), ("bones", 0, -1)])]),
    7: dict(  # Storm. A call goes out across the yard, and something answers.
        e=.18, chords="Bo G Am F | Gm Bbm Gm A", bed=[("fifths",), ("bowed",), ("neon", "0..2..3..2.", 1500)], kit="hunt", bass=("hunt", 1300, 11), engine="stab", peak=["war", "brass"],
        parts=[("D5:1 F5:1 A5:1 B5:8 -:11 | D5:1 G5:1 A5:1 B5:3 D6:5 -:11 | E5:1 G5:1 B5:1 C6:8 -:11 | A5:1 G5:1 F5:1 E5:3 C5:5 -:11", [("whistle", 5, 0)],
                "-:11 F4:1 D4:1 B3:9 | -:11 D4:1 B3:1 G3:9 | -:11 E4:1 C4:1 A3:9 | -:11 C4:1 A3:1 F3:9", [("synthbrass", -1, -1), ("bones", 2, 0), ("horns", 0, 0, "2 3")]),
               ("Bb4:3 D5:3 G5:3 F5:2 D5:9 -:2 | Db5:3 F5:3 Bb5:3 Ab5:2 F5:9 -:2 | D5:3 G5:3 Bb5:3 A5:2 G5:9 -:2 | E5:3 C#5:3 A4:3 B4:2 C#5:9 -:2", [("celli", 2, -1), ("fiddle", 2, 0, "0 1"), ("violins", 2, 0, "2 3"), ("violas", 0, 0, "under")]),
               (BROKEN, [("bones", 2, -1), ("horns", 1, 0), ("whistle", 0, 1, "late"), ("glow", 0, 0, "2 3")]),
               ("Bb4:3 D5:3 G5:3 A5:2 Bb5:6 A5:3 G5:2 | Db5:3 F5:3 Bb5:3 Ab5:2 F5:6 Ab5:3 Bb5:2 | D5:3 G5:3 Bb5:3 A5:2 G5:3 Bb5:3 D6:5 | C#6:3 A5:3 E5:3 G5:2 A5:9 -:2", [("violins", 3, 0), ("trumpet", 1, -1), ("horns", 1, 0, "under"), ("grit", -8, 0)],
                HEADS, [("bones", 2, -1), ("synthbrass", -5, -1)])]),
    8: dict(  # Ash. The grid is breaking up: the tune in pieces over a failing machine.
        e=.172, chords="Dm G C F | Fm Db Abm A", bed=[("neon", "03 13 23 30", 5200), ("stutter", "xx.x.xx..xx"), ("pad", 700, 2400)], kit="break", bass=("break", 2400, 16), engine="run", peak=["organ", "stabs"],
        parts=[("D5:1 F5:1 D5:1 F5:1 D5:1 F5:1 A5:2 -:3 A5:1 F5:1 A5:1 B5:2 -:1 B5:1 B5:1 A5:3 | D5:1 G5:1 D5:1 G5:1 B5:4 -:3 B5:1 G5:1 B5:1 D6:2 -:1 D6:1 D6:1 B5:3 | E5:1 G5:1 E5:1 G5:1 B5:1 G5:1 C6:2 -:3 C6:1 B5:1 G5:1 E5:2 -:1 E5:1 E5:1 D5:3 | F5:2 E5:1 C5:2 C5:1 C5:1 C5:1 -:3 C5:3 E5:3 A5:5", [("grit", 1, 0), ("piano", 0, 0), ("stutter", -4, 0, "2 3")]),
               ("Ab5:6 F5:3 C5:2 Eb5:3 F5:6 -:2 | F5:6 Db5:3 Ab4:2 C5:3 Db5:6 -:2 | Eb5:6 B4:3 Ab4:2 Bb4:3 B4:6 -:2 | E5:6 C#5:3 A4:2 B4:3 C#5:6 -:2", [("oboe", 1, 0, "0 1"), ("horns", 2, -1), ("violins", 2, 0, "2 3"), ("grit", -8, 0)]),
               (BROKEN, [("glow", 2, 0), ("stutter", 0, 0, "late"), ("celli", 0, -1, "under"), ("grit", -8, -1, "2 3")]),
               ("Ab5:6 F5:3 C5:2 Eb5:3 F5:3 Ab5:3 C6:2 | Db6:6 Ab5:3 F5:2 Eb5:3 F5:3 Ab5:5 | B5:6 Ab5:3 Eb5:2 Bb5:3 B5:3 Ab5:5 | A5:6 E5:3 C#5:2 B4:3 C#5:3 E5:5", [("violins", 3, 0), ("trumpet", 2, -1), ("horns", 1, 0, "under"), ("grit", -6, 0)],
                HEADS, [("bones", 2, -1), ("stutter", -3, 0)])]),
    9: dict(  # Fog, and through it the whole song, all the way to the end.
        e=.2, chords="Dm G C Am/Dm | Bb C F/Dm A", bed=[("tubes", "0230230 2332", .6), ("neon", "02302302332", 2200), ("pad", 500, 2000)], kit="all", bass=("climb", 1700, 11), engine="run", peak=["tremwall", "tuba", "braam"],
        parts=[(WHOLE, [("glow", 3, 0), ("piano", 0, 0), ("celli", -3, -1, "2 3 under")]),
               ("D5:3 F5:3 Bb5:3 A5:2 F5:9 -:2 | E5:3 G5:3 C6:3 Bb5:2 G5:9 -:2 | A5:3 C6:3 A5:3 F5:2 D5:9 -:2 | C#5:3 E5:3 A5:3 G5:2 E5:9 -:2", [("violins", 2, 0), ("horns", 2, -1), ("violas", 0, 0, "under"), ("trumpet", 1, 0, "2 3")]),
               (WHOLE, [("glow", 3, 0), ("horns", 2, 0), ("bones", 0, -1, "under"), ("violins", 0, 1, "0 1 2 late"), ("violins", 1, 1, "3"), ("piano", -2, 1)]),
               ("D5:3 F5:3 Bb5:3 A5:2 F5:6 A5:3 Bb5:2 | C6:6 G5:3 E5:2 Bb5:3 A5:3 G5:5 | A5:3 C6:3 A5:3 F5:2 D5:3 F5:3 A5:5 | C#6:6 A5:3 E5:2 G5:3 A5:3 C#6:5", [("violins", 3, 0), ("trumpet", 2, -1), ("horns", 2, 0, "under"), ("celli", 1, -1), ("glow", 1, -1), ("lead", -6, 0)],
                HEADS, [("bones", 2, -1), ("tube", -1, 0)])]),
}


def harmony(c):
    """(bar, seconds, root, chord) for sixteen bars. "Am/Dm" changes chord on the second of its two bars."""
    bar = 0
    for cell in c["chords"].replace("|", " ").split():
        first, *second = cell.split("/")
        for chord in (first, second[0] if second else first):
            yield bar, bar * EIGHTHS * c["e"], TONES[chord][0], chord
            bar += 1


def held_chords(c):
    """The same, with repeated bars joined: (index, seconds, length, root, chord)."""
    joined = []
    for bar, at, root, chord in harmony(c):
        if joined and joined[-1][3] == chord and bar % 2:
            joined[-1][1] += EIGHTHS * c["e"]
        else:
            joined.append([at, EIGHTHS * c["e"], root, chord])
    return [(i, *row) for i, row in enumerate(joined)]


def rungs(chord, low):
    """Three chord tones and the first again an octave up."""
    tones = voiced(chord, low)[:3]
    return tones + [tones[0] + 12]


def pattern(text):
    """Indices of a step pattern: digits are chord tones, anything else rests."""
    text = text.replace(" ", "")
    return [int(ch) if ch.isdigit() else None for ch in (text + "." * EIGHTHS)[:EIGHTHS]]


def steps(text):
    for k, ch in enumerate(text):
        if ch in "xo":
            yield k, ch == "o"


def heads(chords):
    """The song's opening, bent to each chord: three quick notes up and one held."""
    cells = []
    for chord in chords:
        a, b, c, d = rungs(chord, n("C4"))
        cells.append("-:11 " + " ".join(f"{NOTE_NAMES[m % 12]}{m // 12 - 1}:{long}" for m, long in ((a, 1), (b, 1), (c, 1), (d, 8))))
    return " | ".join(cells)


def perform(s, c, quarter, start, text, players, gain):
    e = c["e"]
    chords = [cell.split("/")[0] for cell in c["chords"].split("|")[quarter % 2].split()]
    line = tune(heads(chords) if text == HEADS else text)
    for instrument, level_, octave, *manner in players:
        words = manner[0].split() if manner else []
        cells = [int(w) for w in words if w.isdigit()] or range(4)
        notes = [x for x in line if x[0] // (2 * EIGHTHS) in cells]
        if "under" in words:
            notes = under(notes, chords)
        lag = EIGHTHS * (2 if "later" in words else 1 if "late" in words else 0)
        if lag:  # a canon has to end with the phrase it follows
            notes = [(at + lag, m, d) for at, m, d in notes if at + lag + d <= 8 * EIGHTHS]
        voice(s, instrument, notes, e, start, level_ + gain, octave)


def bed(c, name):
    e = c["e"]
    s = Score(BARS * EIGHTHS * e)
    for layer, *args in c["bed"]:
        if layer == "tubes":
            shape, hard = pattern(args[0]), args[1]
            for bar, at, root, chord in harmony(c):
                tones = rungs(chord, n("D4"))
                for k, step in enumerate(shape):
                    if step is not None:
                        accent = k in (0, 3, 6, 9)
                        s.add(tube(tones[step], hard * (1.2 if accent else .8), (k + bar) % 3), at + k * e + .004 * ((k * 7 + bar) % 3), 3 if accent else -1, .5 * np.sin(k * 1.3), -5)
        elif layer == "neon":
            shape, bright = pattern(args[0]), args[1]
            for bar, at, root, chord in harmony(c):
                tones = rungs(chord, n("D4"))
                for k in range(2 * EIGHTHS if e < .19 else EIGHTHS):  # quick waves run in sixteenths
                    step, length = shape[k % EIGHTHS], e / 2 if e < .19 else e
                    if step is None:
                        continue
                    swell = np.sin((bar % 8 + k / 22) / 8 * np.pi)  # opens over eight bars
                    x = neon(tones[step], .35, round(bright * (.5 + .5 * swell) / 100) * 100, k % 4)
                    s.add(x, at + k * length, -14 + 4 * swell + (3 if k % 3 == 0 else 0), .55 * np.sin(k * .8), -5, True)
        elif layer == "pad":
            for i, at, length, root, chord in held_chords(c):
                s.add(pad(voiced(chord, n("D3")), length, args[0], args[1] if i % 4 == 3 else sum(args) / 2, .5, .9), at, -12, 0, -6, True)
        elif layer == "bowed":
            for i, at, length, root, chord in held_chords(c):
                s.add(bowed(near(root, n("D2")), round(length + 1.5, 3)), at, 0, -.3 + .6 * (i % 2), -3)
        elif layer == "fifths":  # open fifths, no third: older than the machines
            for i, at, length, root, chord in held_chords(c):
                for sec, m, pan in (("celli", near(root, n("D3")), -.3), ("violas", near(root, n("D3")) + 7, .3)):
                    s.add(play(sec, m, length, .4, i, .9), at, -6, pan, -3)
        elif layer == "violas":
            for i, at, length, root, chord in held_chords(c):
                for j, m in enumerate(voiced(chord, n("D3"))[:3]):
                    s.add(fade(play("violas" if j else "celli", m, length + .6, .3, i, 1.0), .9, 1.0), at, -9, -.5 + .5 * j, -2)
        elif layer == "stutter":
            for bar, at, root, chord in harmony(c):
                tones = rungs(chord, n("D4"))
                for k, soft in steps(args[0]):
                    s.add(neon(tones[(k + bar) % 4], round(e * .85, 4), (3800, 1800, 2800)[k % 3], k % 4), at + k * e, -13, .6 * (-1) ** k, -7, True)
        elif layer == "shepard":
            s.add(endless(s.seconds), 0, -14, 0, -5)
    for i, at, length, root, chord in held_chords(c):
        s.add(play("bass", near(root, n("E1")), length, .4, i, .9), at, -3, .1)
    breathe(s, e)
    save_stem(name, s.loop(.45), -23)


def endless(seconds):
    """Strings that only ever climb: six octave-spaced glides, each fading in below and out above."""
    size = round(seconds * SR)
    t, x = np.arange(size) / size, np.zeros((size, 2), np.float32)
    phase = [0.0, .3]
    for k in range(6):
        place = (t + k) / 6  # one voice's whole journey; at the loop each voice becomes the next, in phase
        for side in (0, 1):
            f = 55 * 2 ** (place * 6) * (1 + .003 * side)
            x[:, side] += (saw(f, seconds, phase[side]) * np.sin(np.pi * place) ** 2).astype(np.float32)
            phase[side] = (phase[side] + (f / SR).sum()) % 1
    return lp(np.concatenate([x, x]), 3200)[size:] * .14  # settled filter, so the seam is silent


def breathe(s, e):
    """No kick to hear, only the breathing it would cause: on 1, 4, 7 and 10."""
    for bar in range(round(s.seconds / (EIGHTHS * e))):
        for k in (0, 3, 6, 9):
            s.kick((bar * EIGHTHS + k) * e, sound=False)


@lru_cache(maxsize=None)
def clap():
    """Forty hands, not quite together."""
    x = silence(.4)
    rng = np.random.default_rng(12)
    for hand in range(40):
        c = bp(noise(.05, int(rng.integers(1e6))), rng.uniform(700, 1100), rng.uniform(2200, 4200)) * env(.05, (0, 1), (.008, .4), (.05, 0))
        i, pan = int(abs(rng.normal(0, .012)) * SR), rng.uniform(.1, .9)
        x[i:i + len(c)] += c * np.array([1 - pan, pan], np.float32)
    return level(x, -16)


def tick(k):
    """The clock: a struck wood-and-brass tick, tock a third lower."""
    t = np.arange(int(.09 * SR)) / SR
    f = 2350 if k % 2 == 0 else 1870
    x = (np.sin(2 * np.pi * f * t) + .5 * np.sin(2 * np.pi * f * 2.63 * t)) * np.exp(-t / .011)
    return mix((np.repeat(x[:, None], 2, 1).astype(np.float32) * .2, 0), (hp(noise(.006, 60 + k % 2), 3000) * .15, 0))


@lru_cache(maxsize=None)
def site(kind, take):
    """Percussion off the building site."""
    def found(name, semis=0.0, length=.8):
        return fade(level(pitch(trim(load(SRC / f"meta/corpora/oculus-audio-pack/ogg/{name}.ogg")), semis)[:int(length * SR)], -14), .001, length * .4)
    if kind == "plate":
        return mix((found("METLImpt_HammerAnvil_OS_01", -5), 0), (fade(load(SRC / f"kenney/kenney_impact-sounds/Audio/impactPlate_heavy_00{take}.ogg"), 0, .1), -6))
    if kind == "bucket":
        return found("METLImpt_BucketDrop_OS_01", [-7, -5, -8][take], .5)
    if kind == "chain":
        return found(f"CHAINMvmt_ChainsCreepy_OS_0{take % 2 + 1}", 0, 1.6)
    # A freewheel: one pawl over one tooth.
    t = np.arange(int(.03 * SR)) / SR
    x = (np.sin(2 * np.pi * (3100 + 260 * take) * t) + .6 * np.sin(2 * np.pi * 5350 * t)) * np.exp(-t / .004)
    return np.repeat(x[:, None], 2, 1).astype(np.float32) * .12


HELD_BACK = {0: {"clap", "plate", "hat"}, 1: set(), 2: {"clap", "plate", "hat", "snare", "taiko", "bucket"}, 3: set()}


def sparse(section, bar):
    """The song is taken apart over half a rhythm section, which then builds back up."""
    return section == 0 or section == 2 and bar % SECTION < 4


def drums(s, c, at, bar):
    kit, six = KITS[c["kit"]], c["e"] / 2
    section = bar // SECTION
    inhale = section == 2 and bar % SECTION == 7  # everything stops for the last two beats before it comes home
    rng = np.random.default_rng(bar)
    taiko = [drum(f"{V1}/other/ethnic/giant/{p}.wav", -2) for p in ("mallet/EthnicLargeMallet_hit_ff_1", "mallet/EthnicLargeMallet_hit_ff_2", "sticks/EthnicLargeSticks_hit_f_1")]
    for part, text in kit.items():
        if sparse(section, bar) and part in HELD_BACK[section]:
            continue
        cycle = len(text) // (2 * EIGHTHS)
        text = text[bar % cycle * 2 * EIGHTHS:][:2 * EIGHTHS]
        for k, soft in steps(text):
            if inhale and k >= 12:
                break
            t, pan = at + k * six + rng.uniform(0, .004), .35 * (-1) ** k
            if part == "kick":
                s.kick(at + k * six, -5 - 4 * soft)
            elif part == "snare":
                s.add(gated_snare(), t, -4 - 9 * soft, 0, -9)
            elif part == "clap":
                s.add(clap(), t, -3, 0, -6)
            elif part == "stomp":
                s.add(drum(f"{V1}/bass/bdrum_fff_1.wav", -1), t, 0, 0, -5)
            elif part == "taiko":
                s.add(taiko[(k + bar) % 3], t, (0 if k % 6 == 0 else -4) - 4 * soft, -.25 + .1 * (k % 6), -6)
            elif part == "hat":
                hat = hp(noise(.05, 300 + k % 5), 7000) * env(.05, (0, 1), (.012 if k % 6 != 4 else .035, .3), (.05, 0))
                s.add(hat, t, -11 - 5 * soft + rng.uniform(-1.5, 1), pan, -16)
            elif part == "tick":
                s.add(tick(k // 2), at + k * six, -3 - 4 * soft, pan, -5)
            elif part == "ratchet":
                s.add(site(part, k % 3), t, (0 if k % 6 == 0 else -5) - 3 * soft, .3, -8)
            else:
                s.add(site(part, (k + bar) % 3), t, {"plate": -5, "bucket": -4, "chain": -6}[part] - 5 * soft, -pan, -5)
    if bar % 8 == 7 and not inhale:  # the fill lands on the two short beats that make it eleven
        toms = [drum(f"{V1}/tenor/tenor_lower/tenor_{p}.wav", -3) for p in ("ff_1", "ff_2", "fff_1", "f_1")]
        for j in range(5):
            s.add(toms[j % 4], at + (17 + j) * six, -8 + j, -.5 + j / 4, -7)


def drive(c, name):
    e = c["e"]
    s = Score(2 * BARS * EIGHTHS * e)
    line, cutoff, dirt = c["bass"]
    machine = c["kit"] in MACHINES
    for bar, at, root, chord in [*harmony(c), *((bar + BARS, at + BARS * EIGHTHS * e, root, chord) for bar, at, root, chord in harmony(c))]:
        section = bar // SECTION
        thin, full = sparse(section, bar), section == 3
        drums(s, c, at, bar)
        if bar % 8 == 0 and (c["kit"] != "wake" or full):
            s.add(drum("Percussion/cymbal-crash1_ff_rr1.wav", 0, -18), at, 0 if full else -7, .2, -6)
        if full and bar % 8 == 0:  # home
            s.add(drum(f"{V1}/bass/bdrum_fff_2.wav", -2), at, 2, 0, -4)
        low, tones = near(root, n("D1")), rungs(chord, near(root, n("D2")))
        opening, notes = .6 + .4 * (bar % 8) / 7, BASSLINES[line]
        for k in range(EIGHTHS):
            strong = k in (0, 3, 6, 9)
            if section == 2 and bar % SECTION == 7 and k >= 6:
                break
            if notes[k] is not None:
                rest = next((j for j in range(1, EIGHTHS - k) if notes[k + j] is not None), EIGHTHS - k)
                accent = 1.0 if strong else .55
                if machine and not thin:
                    s.add(growl(low + notes[k], round(e * .8, 4), round(cutoff * 2.4 * opening / 100) * 100), at + k * e, -7 + 4 * accent + 3 * opening, .35 * (-1) ** k, -14, True)
                s.add(_bass(low + notes[k], round(e * (min(rest, 6) - .1), 4), round(cutoff * opening / 50) * 50, accent, dirt), at + k * e, -10 + 3 * accent, 0, None, True)
            tone = ENGINES[c["engine"]][k]
            if tone is not None:
                s.add(play("celli_spic", tones[tone], .12, .95 if strong else .7, k + bar), at + k * e, -1 if strong else -4, -.3, -8)
                if full and strong:
                    s.add(play("violins_spic", tones[tone] + 24, .12, .9, k + bar), at + k * e + .002, -6, .45, -6)
                if (strong or e > .17) and not thin:
                    s.add(play("violas_spic", tones[tone] + 12, .12, .9 if strong else .65, k + bar), at + k * e + .003, -3 if strong else -6, .3, -7)
        s.add(play("bass_spic", near(root, n("E1")), .4, .9, bar), at, 1)
    if "kick" not in KITS[c["kit"]]:
        breathe(s, e)
    save_stem(name, s.loop(.7), -21)


def song(c, name):
    e = c["e"]
    s = Score(2 * BARS * EIGHTHS * e)
    for quarter, (text, players, *second) in enumerate(c["parts"]):
        start, gain = quarter * SECTION * EIGHTHS * e, (-3, -1.5, -1, 1)[quarter]
        perform(s, c, quarter, start, text, players, gain)
        if second:
            perform(s, c, quarter, start, *second, gain)
        if quarter:
            swell_into(s, start, 5 * e, (-13, -16, -8)[quarter - 1])
        if text.endswith("A3:2 -:11"):  # where the end of the song should be, only the clock
            for k in range(4):
                s.add(tick(k), start + (7 * EIGHTHS + 3 * k) * e, -4 - 2 * k, .3 * (-1) ** k, -3)
    save_stem(name, s.loop(.4), -19, behind=False)


def peak(c, name):
    e = c["e"]
    s = Score(BARS * EIGHTHS * e)
    parts, bar_length = c["peak"], EIGHTHS * e
    for bar, at, root, chord in harmony(c):
        close = voiced(chord, n("D3"))[:3]
        if "gate" in parts:  # a wall of saws chopped by the grid
            wall = pad([*close, close[0] + 12], bar_length, 1200, 5200, .005, .05)
            gate = np.zeros(len(wall), np.float32)
            for k, _soft in steps("x.xx.xx.xx.xx.xx.xxx.x"):
                a = round(k * e / 2 * SR)
                gate[a:a + round(e * .36 * SR)] = 1
            gate = np.convolve(gate, np.ones(160) / 160, "same")[:, None].astype(np.float32)
            s.add(wall * gate, at, -7, 0, -9, True)
        if "stabs" in parts:  # the same wall as stabs, on the wrong side of each beat
            stab = fade(ladder(sum(unison(hz(m + 12), .22, 7, .2, 1, m) for m in close).astype(np.float32), 6000 * np.exp(-np.arange(round(.22 * SR)) / SR / .08) + 300, .3), .001, .05)
            for k in (1, 4, 7, 10):
                echoed(s, stab, at + k * e, -14, .5, -7, 3 * e, 2)
        if "organ" in parts and bar % 2 == 0:
            s.add(pad([m + 12 for m in close], 2 * bar_length, 700, 4200, .05, .45), at, -6, 0, -5, True)
            for m in (near(root, n("D2")), *(m + 12 for m in close)):
                s.add(play("organ", m, 2 * bar_length, .8, 0, .5), at, -7, 0, -5)
        if "tremwall" in parts:
            for j, m in enumerate(close):
                s.add(play("violins_trem", m + 12, bar_length, .8, bar, .5), at, -5, -.4 + .4 * j, -6)
                s.add(synthbrass(m, round(bar_length, 3), .5), at, -9, .5 - .5 * j, -5, True)
        if "braam" in parts and bar % 2 == 0:
            s.add(braam(near(root, n("D1")), 1.6 * bar_length), at, -3, 0, -6)
        if "trem" in parts:
            for j, m in enumerate(voiced(chord, n("A4") + (bar if name == "w6_peak" else 0))[:3]):
                s.add(play("violins_trem", m, bar_length, .8, bar, .5), at, -4, -.4 + .4 * j, -6)
            for j, m in enumerate(close):
                s.add(play("horns", m, bar_length, .8, j, .5), at, -2, -.2 + .2 * j, -6)
        if "brass" in parts:
            for k, g in ((0, 1), (2, -3), (3, 0), (6, 0), (8, -3), (9, 1), (10, 1)):
                for j, m in enumerate(close):
                    s.add(play("horns_stac", m + (12 if m < n("F3") else 0), .22, .9, k + j), at + k * e, g - 1, -.3 + .2 * j, -5)
                s.add(play("bones_stac", near(root, n("D2")), .22, .95, k), at + k * e, g + 1, .3, -5)
                s.add(play("tuba_stac", near(root, n("F1")), .22, .95, k), at + k * e, g + 1, .1, -6)
        if "tuba" in parts:
            s.add(play("tuba", near(root, n("F1")), .9 * bar_length, .9, bar, .4), at, 1, .15)
            for j, m in enumerate(close):
                s.add(play("bones", m, .9 * bar_length, .85, j, .4), at, -2, .1 + .12 * j, -6)
        if "war" in parts:
            for k, _soft in steps("x..x..xx.x..x..x..xxxx"):
                s.add(drum(f"{V1}/tenor/tenor_lower/tenor_{('ff_1', 'ff_2', 'fff_1', 'f_1')[k % 4]}.wav", -6), at + k * e / 2, -3 + (k % 6 == 0) * 2, .4 * np.sin(k), -5)
            s.add(drum(f"{V1}/bass/bdrum_fff_2.wav", -2), at, 2, 0, -4)
            s.add(play("horns", near(root, n("A2")), 3 * e, 1, bar, .4), at, 1, -.3, -3)  # a horn across the yard
            s.add(play("horns", near(root, n("A2")) + 7, 6 * e, 1, bar + 1, .5), at + 3 * e, 1, -.3, -3)
    if "braam" in parts or "war" in parts:
        s.add(drum(f"{CYM}/Gong/gong_hit_ff.wav", -4, -18), 0, -3, 0, -4)
    breathe(s, e)
    save_stem(name, s.loop(.6), -21.5)


def braam(midi, seconds, power=1.0):
    """The low-brass wall: trombones, tuba and a filtered saw stack opening together."""
    low = mix((play("bones", midi + 12, seconds, 1, 0, .6), 4), (play("tuba", midi, seconds, 1, 1, .6), 5),
              (play("bones", midi + 19, seconds, 1, 1, .6), 0), (play("horns", midi + 12, seconds, 1, 2, .6), 1))
    s = unison(hz(midi), seconds + .6, 7, .22, .8, midi) + unison(hz(midi - 12), seconds + .6, 3, .1, .3, midi)
    t = np.arange(len(s)) / SR
    s = ladder(s.astype(np.float32), 90 + 2300 * power * np.clip(t / .12, 0, 1) * np.exp(-t / (seconds * .55)), .25, 2.2)
    return fx(mix((low, 0), (fade(s, .01, .6), -9)), pb.Distortion(10), pb.Compressor(-20, 3, 8, 200), pb.Gain(-4))


# --- The blackout: the grid throws a party ------------------------------------------------------
#
# Asked for: French house, the robot kind. Original music, all of it made here, nothing sampled: a disco loop
# inside a filter, a funk bass, a drum machine, a talk box and a distorted riff. It is the one chapter in four,
# because this music only exists with a kick on every beat. Three stems, one record:
#
#   dark_base   16 bars  the loop: keys, scratch guitar and strings, its filter shut and then opening
#   dark_drive  48 bars  the kick, claps, hats and the bass
#   w10_song    48 bars  six sections of eight: riff, talk box, solo, breakdown, drop, everybody
#
# Harmony is sixteen bars, eight that vamp (A) and eight that lift (B). The tune is still Juno's: its first four
# notes are the hook, the drop has all of it, and it still breaks off before the end.

DISCO_BEAT = .4875  # 123 to the minute, and a whole number of samples
STEP = DISCO_BEAT / 4
DISCO_BAR = 16 * STEP
SWING = .014  # seconds the second of each pair of sixteenths is late

# (bass root, the four notes the keys hold), one or two to the bar
DISCO = [
    [("D", "F3 A3 C4 E4")], [("G", "F3 A3 B3 D4")], [("F", "E3 A3 C4 G4")], [("E", "E3 G3 B3 D4")],
    [("D", "F3 A3 C4 E4")], [("G", "F3 A3 B3 D4")], [("Bb", "F3 A3 Bb3 D4")], [("A", "G3 A3 D4 E4"), ("A", "G3 A3 C#4 E4")],
    [("Bb", "F3 A3 Bb3 D4")], [("C", "E3 G3 A3 C4")], [("A", "G3 A3 C4 E4")], [("D", "F3 A3 C4 E4")],
    [("Bb", "F3 A3 Bb3 D4")], [("C", "E3 G3 A3 C4")], [("E", "E3 G3 Bb3 D4")], [("A", "G3 Bb3 C#4 E4")],
]


def on(bar, step):
    """Seconds of a sixteenth, swung."""
    return bar * DISCO_BAR + step * STEP + (SWING if step % 2 == 1 else 0)


def disco_chord(bar, step=0):
    """(bass root, keys) sounding at a sixteenth."""
    cells = DISCO[bar % 16]
    root, keys = cells[int(step % 16) * len(cells) // 16]
    return root, [n(k) for k in keys.split()]


def four_on_the_floor(s, bars):
    """Every stem ducks under the same kick, heard or not."""
    for beat in range(4 * bars):
        s.kick(beat * DISCO_BEAT, sound=False)


@lru_cache(maxsize=None)
def house_kick():
    body = sweep(260, 54, .26, .1, .024)
    knock = bp(noise(.02, 5), 900, 5000) * env(.02, (0, 1), (.02, 0)) * .5
    return level(fx(mix((body, 9), (knock, -1)), pb.Distortion(13), pb.LowShelfFilter(60, -3, .7), pb.PeakFilter(110, 3, .8)), -8)


@lru_cache(maxsize=None)
def machine_clap():
    """Three quick bursts and a tail, with a snare's note underneath."""
    shape = env(.26, (0, 1), (.009, .15), (.010, 1), (.019, .15), (.020, 1), (.05, .35), (.26, 0))
    return level(mix((bp(noise(.26, 71), 850, 6500) * shape, 0), (sweep(330, 190, .14, .05), -2)), -12)


@lru_cache(maxsize=None)
def tambourine():
    return level(bp(noise(.1, 77), 6000, 13000, 4) * env(.1, (0, .3), (.012, 1), (.03, .35), (.1, 0)), -20)


@lru_cache(maxsize=None)
def spark(open_):
    """An electronic hat: noise and nothing else."""
    size = .16 if open_ else .05
    return hp(noise(size, 41 + open_), 7000, 4) * env(size, (0, 1), (size * .3, .4), (size, 0)) * .9


@lru_cache(maxsize=40)
def tom(midi):
    """An electronic tom: a sine that falls a fourth, with a slap of noise."""
    slap = bp(noise(.06, midi), 400, 3000) * env(.06, (0, 1), (.06, 0)) * .3
    return level(mix((sweep(hz(midi + 7), hz(midi), .5, .16, .05), 9), (slap, 0)), -13)


@lru_cache(maxsize=60)
def reese(midi, seconds, cutoff, wobble):
    """The big bass: saws a third of a tone apart, beating against each other, driven until they growl."""
    x = unison(hz(midi), seconds, 5, .34, .5, midi) + .8 * unison(hz(midi + 12), seconds, 5, .22, .9, midi + 3)
    t = np.arange(len(x)) / SR
    x = ladder(x.astype(np.float32), cutoff * (.45 + .55 * np.abs(np.sin(np.pi * t / wobble))), .3, 2.4)
    top = fx(x, pb.Distortion(20), pb.HighpassFilter(220), pb.LowpassFilter(7500))
    return fade(level(mix((fx(lp(x, 200), pb.Distortion(4)), -6), (top, -3)), -15), .003, .03)


@lru_cache(maxsize=600)
def funk_bass(midi, seconds, bite):
    """One finger on a monophonic synthesizer: the filter snaps shut behind every note."""
    size = round(seconds * SR)
    t = np.arange(size) / SR
    raw = saw(hz(midi), size / SR) + .7 * np.sign(np.sin(2 * np.pi * hz(midi) * 1.003 * t))
    x = np.repeat(raw[:, None], 2, 1).astype(np.float32) * .3
    x = ladder(x, 220 + 3600 * bite * np.exp(-t / .085), .42, 2.2, 32)
    sub = np.repeat(np.sin(2 * np.pi * hz(midi) * t)[:, None], 2, 1).astype(np.float32) * .06
    return fade(fx(x, pb.Distortion(13), pb.LowShelfFilter(70, -4, .7), pb.PeakFilter(800, 4, .6)) * .34 + sub, .002, min(.03, seconds * .3))


@lru_cache(maxsize=300)
def scratch(notes, seconds, muted):
    """A clean electric guitar: strings plucked one after another (a delay line that loses its top as it rings)."""
    from scipy.signal import lfilter
    size = round(.5 * SR)
    x = np.zeros((size, 2), np.float32)
    for j, m in enumerate(notes):
        period = SR / hz(m) - .5
        whole, part = int(period), period % 1
        burst = np.zeros(size)
        burst[:whole] = lp(noise((whole + 1) / SR, m + j), 6500)[:whole, 0]
        a = np.zeros(whole + 3)
        a[0], keep = 1, .9 if muted else .994
        a[whole] -= keep * .5 * (1 - part)
        a[whole + 1] -= keep * .5
        a[whole + 2] -= keep * .5 * part
        y = lfilter([1], a, burst)
        i, side = int(.003 * j * SR), .35 + .1 * j
        x[i:, 0] += (y * (1 - side))[:size - i]
        x[i:, 1] += (y * side)[:size - i]
    x = x[:round(seconds * SR)]
    return fade(level(fx(x, pb.HighpassFilter(420), pb.PeakFilter(2600, 5, .8), pb.Compressor(-24, 4, 2, 60)), -19), .0005, seconds * .35)


@lru_cache(maxsize=200)
def keys(notes, seconds, bright):
    """The stab the loop is built on: electric piano bells over a short stack of saws."""
    t = np.arange(round(seconds * SR)) / SR
    x = np.zeros((len(t), 2))
    for j, m in enumerate(notes):
        f = hz(m)
        bell = np.sin(2 * np.pi * f * t + 1.6 * np.exp(-t / .12) * np.sin(2 * np.pi * f * t) + .5 * np.exp(-t / .03) * np.sin(2 * np.pi * 7 * f * t))
        for side in (0, 1):
            x[:, side] += bell * np.exp(-t / .4) * (.45 + .1 * (j if side else 3 - j))
    saws = sum(unison(hz(m), seconds, 5, .14, .9, m) for m in notes)
    y = x * .22 + ladder(saws.astype(np.float32), bright * np.exp(-t / .2) + 400, .2) * .5
    return fade(level(y.astype(np.float32), -16), .002, min(.08, seconds * .3))


VOWELS = {"a": ((730, 1), (1090, .6), (2440, .25)), "o": ((480, 1), (860, .5), (2400, .1)), "e": ((500, 1), (1750, .5), (2500, .3)),
          "i": ((310, 1), (2150, .5), (2900, .3)), "u": ((330, 1), (800, .3), (2250, .06))}


@lru_cache(maxsize=600)
def talk_box(midi, seconds, mouth, scoop=0.0):
    """A synthesizer played through a mouth: a saw whose harmonics follow the vowels in `mouth`. A machine, not a singer:
    no breath, no vibrato, no consonants, and pitch that moves in steps."""
    size = round((seconds + .03) * SR)
    t = np.arange(size) / SR
    phase = 2 * np.pi * np.cumsum(hz(midi + scoop * np.exp(-t / .018))) / SR
    where = np.linspace(0, len(mouth) - 1, size) if len(mouth) > 1 else np.zeros(size)
    where = np.clip(where * 1.6, 0, len(mouth) - 1)  # the mouth gets there early and stays
    x = np.zeros(size)
    for k in range(1, int(7000 / hz(midi)) + 1):
        f, gain = k * hz(midi), np.zeros(size)
        for formant in range(3):
            centre = np.interp(where, range(len(mouth)), [VOWELS[v][formant][0] for v in mouth])
            loud = np.interp(where, range(len(mouth)), [VOWELS[v][formant][1] for v in mouth])
            gain += loud / (1 + ((f - centre) / (70 + .06 * centre)) ** 2)
        x += (gain + .03) / k ** .35 * np.sin(k * phase)
    x = np.repeat(x[:, None], 2, 1).astype(np.float32) * .2
    return fade(level(fx(x, pb.Distortion(8), pb.HighpassFilter(140), pb.HighShelfFilter(3000, 3, .7)), -13), .004, .03)


@lru_cache(maxsize=600)
def riff_note(midi, seconds):
    """The robot at the guitar: root and fifth through too much distortion, a filter snapping open on each."""
    x = unison(hz(midi), seconds, 3, .1, .5, midi) + .7 * unison(hz(midi + 7), seconds, 3, .1, .6, midi + 1) + .5 * unison(hz(midi - 12), seconds, 1)
    t = np.arange(len(x)) / SR
    x = ladder(x.astype(np.float32), 700 + 5200 * np.exp(-t / .11), .4, 2.6, 32)
    return fade(level(fx(x, pb.Distortion(24), pb.HighpassFilter(130), pb.PeakFilter(1500, 4, .8), pb.LowpassFilter(7800)), -13), .002, min(.03, seconds * .3))


@lru_cache(maxsize=300)
def tapped(midi, seconds):
    """Two hands on the neck of a guitar that is really a square wave."""
    t = np.arange(round(seconds * SR)) / SR
    x = unison(hz(midi), seconds, 3, .08, .5, midi) + .3 * np.sign(np.sin(2 * np.pi * hz(midi) * t))[:, None]
    x = ladder(x.astype(np.float32), 1800 + 5200 * np.exp(-t / .05), .25, 2, 64)
    return fade(level(fx(x, pb.Distortion(17), pb.HighpassFilter(280), pb.LowpassFilter(8500)), -15), .001, min(.02, seconds * .3))


def chop(x, at, slices, step):
    """The sampler's stutter: from `at` seconds, the same first moment again and again, in slices of `slices` steps."""
    source = round(at * SR)
    copied, to = x.copy(), source
    for size in slices:
        length = round(size * step * SR)
        piece = fade(x[source:source + length], .001, .004)
        copied[to:to + length] = piece[:len(copied) - to]
        to += length
    return copied


def twice(x, treat):
    """Runs an effect over a loop that has already been round once, so the seam is silent."""
    return treat(np.concatenate([x, x]))[len(x):]


def dark_base():
    s = Score(16 * DISCO_BAR)
    for bar in range(16):
        for k, long in ((0, 2.6), (3, 1.4), (6, 2.6), (10, 1.4), (13, 2.4)):  # the loop everything hangs on
            _root, held = disco_chord(bar, k)
            s.add(keys(tuple(held), round(long * STEP, 4), 5200), on(bar, k), -2 if k in (0, 6) else -5, 0, -12, True)
        for k, ch in enumerate("x.mxm.xmx.mxmxxm"):  # the right hand never stops, the left lets some through
            if ch != ".":
                _root, held = disco_chord(bar, k)
                s.add(scratch(tuple(m + 12 for m in held[1:]), .16 if ch == "x" else .05, ch == "m"), on(bar, k), -2 if ch == "x" else -8, .35, -14)
        cells = DISCO[bar]
        for i, _cell in enumerate(cells):
            _root, held = disco_chord(bar, i * 8)
            span = DISCO_BAR / len(cells)
            s.add(pad([m + 12 for m in held[1:]], round(span, 4), 2600, 4200, .06, .1), bar * DISCO_BAR + i * span, -15, 0, -7, True)
        if bar % 4 == 3:  # strings run up into every fourth bar
            _root, held = disco_chord(bar, 15)
            for j, k in enumerate(range(8, 16)):
                s.add(neon((held + [m + 12 for m in held])[j] + 12, .2, 4200, j % 4), on(bar, k), -15 + j * .6, -.5 + .14 * j, -5, True)
    four_on_the_floor(s, 16)
    x = s.loop(.8)
    # The filter is the instrument: shut to a murmur, opened over eight bars, then left open.
    t = np.linspace(0, 1, len(x), endpoint=False)
    cutoff = np.exp(np.interp(t, [0, .06, .44, .5, .94, 1], np.log([650, 650, 5200, 12000, 12000, 650])))
    x = twice(x, lambda y: ladder(y * .5, np.concatenate([cutoff, cutoff]), .38, 1.4))
    x = twice(x, lambda y: fx(y, pb.Phaser(4 / (16 * DISCO_BAR), .4, 1100, .2, .35)))
    thump = Score(16 * DISCO_BAR)  # and the kick heard through the wall
    for beat in range(64):
        thump.add(lp(house_kick(), 150), beat * DISCO_BEAT, 0, 0, None)
    save_stem("dark_base", x + thump.loop(0) * db(-24), -20)


# Sixteenths: (step, semitones over the root, steps long, how hard)
BASS_VAMP = [(0, 0, 2, 1), (3, 0, 1, .6), (4, 12, 1, .9), (6, 0, 1.6, .8), (8, -2, 1, .5), (9, 0, 1, .7), (10, 12, 1.6, 1), (12, 7, 1, .6), (13, 10, 1, .7), (14, 12, 1.6, .9)]
BASS_LIFT = [(k, 12 * (k % 4 == 2), 1.5, 1 if k % 4 == 2 else .75) for k in range(0, 16, 2)] + [(7, 7, .8, .6), (15, 10, .8, .7)]


def dark_drive():
    s = Score(48 * DISCO_BAR)
    crash = level(hp(noise(1.6, 90, .2), 3500) * env(1.6, (0, 1), (.2, .4), (1.6, 0)), -19)
    for bar in range(48):
        section, place = divmod(bar, 8)
        broken, full = section == 3, section >= 4
        stop = broken and place == 7  # one bar of nothing before the drop
        for beat in range(4):
            if not (broken and place < 4) and not stop:
                s.add(house_kick(), on(bar, 4 * beat), 0 if not broken else -4, 0, None)
            if beat % 2 and not stop:
                s.add(machine_clap(), on(bar, 4 * beat), 2 if not broken else -2, 0, -11 if not broken else -4)
        if section and place % 2 and not broken:  # a ghost before the turn of every second bar
            s.add(machine_clap(), on(bar, 15), -12, 0, -14)
        for k in range(16):
            if stop or (broken and k % 4 != 2):
                continue
            if k % 4 == 2:
                s.add(spark(True), on(bar, k), 0 if section else -3, .1, -16)
            else:
                s.add(spark(False), on(bar, k), (-6, -10, 0, -8)[k % 4], .25 * (-1) ** k, None)
            if section in (1, 2, 4, 5):
                s.add(tambourine(), on(bar, k), (0, -5, 2, -4)[k % 4], -.4, None)
        if place == 0:
            s.add(crash, on(bar, 0), 0 if section == 4 else -6, .2, -9)
        if place == 7 and not stop:  # toms round the corner
            for j, (k, m) in enumerate(((10, "A3"), (11, "A3"), (12, "F3"), (13, "D3"), (14, "D3"), (15, "A2"))):
                s.add(tom(n(m)), on(bar, k), -5, -.5 + .2 * j, -9)
        if broken and 4 <= place < 7:  # the roll: eighths, sixteenths, then twice as fast
            rate = (2, 1, .5)[place - 4]
            for j in range(int(16 / rate)):
                s.add(machine_clap(), bar * DISCO_BAR + j * rate * STEP, -17 + 3 * (place - 4) + 3 * j * rate / 16, 0, -12)
        if stop:
            continue
        for k, up, long, hard in (BASS_LIFT if section % 2 else BASS_VAMP):
            root, _held = disco_chord(bar, k)
            low = near(root, n("Eb1"))
            if broken and k % 4 and place < 4:
                continue
            bite = hard * (.12 + .1 * place if broken else 1.25 if full else .85)
            s.add(funk_bass(low + up, round(long * STEP, 4), round(bite, 2)), on(bar, k), 3 * (hard - 1) - 1, 0, None, True)
    four_on_the_floor(s, 48)
    x = s.loop(.6)
    # The end of the record catches in the sampler, and drops back into the start.
    x = chop(x, on(47, 8), [2, 2, 1, 1, .5, .5, .5, .5], STEP)
    save_stem("dark_drive", x, -17, drive=4, behind=False)


# Melodies: (sixteenth from the start of the section, note, sixteenths, vowels)
ROBOT_RIFF = [(0, "D3", 2), (3, "D3", 1), (4, "F3", 1.6), (6, "G3", 2.6), (10, "D3", 1), (11, "C3", 1), (12, "D3", 2),
              (16, "D3", 2), (19, "D3", 1), (20, "F3", 1.6), (22, "A3", 1.6), (24, "G3", 1.6), (26, "F3", 1), (27, "D3", 1), (28, "C3", 2.6)]
HOOK = [(26, "D4", 2, "a"), (28, "F4", 2, "a"), (30, "A4", 2, "e"), (32, "B4", 6, "oa"), (38, "A4", 5, "ai")]
JUNO_DISCO = [(10, "D4", 2, "a"), (12, "F4", 2, "e"), (14, "A4", 2, "a"), (16, "B4", 6, "oa"), (22, "A4", 6, "ae"), (28, "E4", 4, "u"),
              (32, "F4", 8, "oai"), (42, "D4", 2, "a"), (44, "F4", 2, "e"), (46, "A4", 2, "a"), (48, "B4", 6, "oa"), (54, "D5", 6, "ae"),
              (60, "C5", 4, "i"), (64, "A4", 8, "oai"), (74, "E4", 2, "a"), (76, "G4", 2, "e"), (78, "B4", 2, "a"), (80, "D5", 6, "oa"),
              (86, "B4", 6, "ae"), (92, "G4", 4, "u"), (96, "A4", 6, "oa"), (102, "F4", 6, "ae"), (108, "C5", 4, "u"), (112, "E4", 6, "ou")]
LIFT = [(0, "F4", 3, "oa"), (3, "F4", 3, "oa"), (6, "F4", 2, "e"), (8, "D4", 4, "ai"), (12, "F4", 4, "ou"),
        (16, "G4", 3, "oa"), (19, "G4", 3, "oa"), (22, "G4", 2, "e"), (24, "E4", 4, "ai"), (28, "G4", 4, "ou"),
        (32, "A4", 3, "oa"), (35, "A4", 3, "oa"), (38, "C5", 6, "ae"), (44, "B4", 4, "u"), (48, "A4", 10, "oai"),
        (64, "D5", 3, "oa"), (67, "D5", 3, "oa"), (70, "D5", 2, "e"), (72, "C5", 4, "ai"), (76, "A4", 4, "ou"),
        (80, "G4", 3, "oa"), (83, "A4", 3, "oa"), (86, "C5", 6, "ae"), (92, "G4", 4, "u"),
        (96, "Bb4", 6, "oa"), (102, "A4", 6, "ae"), (108, "G4", 4, "u"), (112, "A4", 6, "oa"), (118, "C#5", 6, "ae"), (124, "E5", 3, "i")]
QUIET = [(0, "D4", 4), (4, "F4", 4), (8, "A4", 8), (16, "G4", 14), (32, "E4", 4), (36, "G4", 4), (40, "C5", 8), (48, "A4", 14),
         (64, "D4", 4), (68, "F4", 4), (72, "D5", 8), (80, "C5", 8), (88, "E5", 8), (96, "D5", 8), (104, "Bb4", 7)]


def robots(s, first, line, gain, stacked=0, octave=0):
    """A line on the talk box, with `stacked` more of them on the chord tones underneath."""
    for j, (step, name, long, mouth) in enumerate(line):
        at = first * DISCO_BAR + step * STEP
        m, seconds = n(name) + 12 * octave, round(long * STEP * .93, 4)
        _root, held = disco_chord(int((first * 16 + step) // 16), step % 16)
        below = sorted({t - 12 + 12 * o for t in held for o in range(3) if t - 12 + 12 * o < m - 2}, reverse=True)
        for k, note in enumerate([m, *below[:stacked]]):
            x = talk_box(note, seconds, mouth, -1.0 if j % 3 == 0 else 0.0)
            s.add(x, at, gain - 5 * (k > 0), (0, -.45, .45)[k], -10, True)
            if k == 0:
                for echo in (1, 2):
                    s.add(lp(x, 3000), at + 3 * echo * STEP, gain - 8 - 6 * echo, .6 * (-1) ** echo, -7, True)


def dark_song():
    s = Score(48 * DISCO_BAR)

    def riff(first, bars, gain):
        for phrase in range(0, bars, 2):
            for step, name, long in ROBOT_RIFF:
                if phrase == bars - 2 and step >= 26:  # room for whatever comes next
                    continue
                s.add(riff_note(n(name), round(long * STEP * .92, 4)), on(first + phrase, step), gain, .12 * (-1) ** step, -14, True)

    def solo(first, gain, harmony_):
        for bar in range(8):
            for k in range(16):
                _root, held = disco_chord(first + bar, k)
                ladder_ = [m + 12 * o for o in (1, 2) for m in held]
                top = (5, 6, 5, 7)[(bar + k // 8) % 4]
                rung = (top, 3, 2, 3, top - 1, 3, 1, 3)[k % 8] if bar % 4 < 3 else (0, 1, 2, 3, 2, 3, 4, 5, 3, 4, 5, 6, 4, 5, 6, 7)[k]
                for up, side, g in ((0, -.3, 0), (1, .4, -4))[:1 + harmony_]:
                    m = (ladder_ + [ladder_[0] + 24])[rung + up]
                    x = tapped(m, round(STEP * .95, 4))
                    s.add(x, on(first + bar, k), gain + g + (1.5 if k % 4 == 0 else 0), side, -12, True)
                    if up == 0:
                        s.add(x, on(first + bar, k) + 3 * STEP, gain - 11, .6, -9, True)

    def stabs(first, line, gain):
        for step, name, long, _mouth in line:
            s.add(synthbrass(n(name), round(long * STEP * .85, 3), .9), first * DISCO_BAR + step * STEP, gain, -.1, -8, True)

    # 1. The riff, and the first four notes of the song for an answer.
    riff(0, 8, 2)
    robots(s, 0, HOOK, 1)
    robots(s, 4, HOOK, 1, 1)
    # 2. The talk box takes the tune, three deep.
    robots(s, 8, LIFT, 2, 2)
    # 3. The solo: alone, then with a second one above it.
    solo(16, 1, False)
    robots(s, 16, HOOK, -3)
    robots(s, 20, HOOK, -3, 1)
    # 4. The breakdown. Nearly nothing, a soft lead, and a siren that climbs to the drop.
    x = lead([(b, name, d) for b, name, d in QUIET], STEP, round(8 * DISCO_BAR, 4), .05, 2200)
    s.add(level(fx(x, pb.HighpassFilter(140), pb.Chorus(.7, .2, 9, 0, .35)), -11), 24 * DISCO_BAR, 0, 0, -5)
    size = round(3 * DISCO_BAR * SR)
    u = np.linspace(0, 1, size)
    siren = ladder(unison(hz(n("D3")) * 2 ** (2 * u ** 1.5), 3 * DISCO_BAR, 7, .3)[:size], 300 + 7000 * u ** 2, .3)
    s.add(fade(level(siren, -14), 2.5, .01), 28 * DISCO_BAR, -5, 0, -8, True)
    # A bar of nothing, except the robot saying where it is going.
    robots(s, 31, [(4, "D4", 2, "oa"), (6, "D4", 2, "ae"), (8, "F4", 2, "oa"), (10, "A4", 2, "ai")], 3, 2)
    # 5. The drop: the riff, and the whole song over it.
    riff(32, 8, 0)
    robots(s, 32, JUNO_DISCO, 3, 2)
    # 6. Everybody.
    robots(s, 40, LIFT, 2, 2)
    stabs(40, LIFT, -5)
    solo(40, -8, True)
    four_on_the_floor(s, 48)
    save_stem("w10_song", fx(s.loop(.5), pb.HighShelfFilter(3000, 2, .7)), -18.5, behind=False)


# --- The menu ---------------------------------------------------------------------------------
#
# Lofi, and nothing but instruments (sounds of the place under it were taken out on request): this plays under the loading screen and the main menu, so it has to
# be good company for ten minutes. Four in the bar at 75, lazily swung, on a worn tape. No voice. The tune goes
# round five times and never the same way twice; it still breaks off before the end.

LOFI_STEP = .2  # a sixteenth
LOFI_BAR = 16 * LOFI_STEP
LOFI_BARS = 40
LOFI_SWING = .034  # seconds the second of each pair of sixteenths is late

# bass note, then what the right hand holds
LOFI_VERSE = [("D2", "F3 A3 C4 E4"), ("G1", "F3 A3 B3 E4"), ("F2", "E3 G3 A3 C4"), ("C2", "E3 G3 B3 D4"),
              ("A1", "G3 B3 C4 E4"), ("F2", "E3 A3 B3 E4"), ("Bb1", "D3 F3 A3 C4"), ("A1", "G3 A3 D4 E4")]
LOFI_BRIDGE = [("Bb1", "D3 F3 A3 C4"), ("A1", "E3 G3 B3 C4"), ("G1", "F3 A3 Bb3 D4"), ("F2", "E3 G3 A3 C4"),
               ("Bb1", "D3 F3 A3 C4"), ("A1", "E3 G3 B3 C4"), ("E2", "G3 Bb3 D4 E4"), ("A1", "G3 Bb3 C#4 E4")]
# Juno's tune in four: (sixteenth from the start of the section, note, sixteenths)
LOFI_TUNE = [(10, "D4", 2), (12, "F4", 2), (14, "A4", 2), (16, "B4", 6), (22, "A4", 6), (28, "E4", 4), (32, "F4", 9),
             (42, "D4", 2), (44, "F4", 2), (46, "A4", 2), (48, "B4", 6), (54, "D5", 6), (60, "C5", 4), (64, "A4", 9),
             (74, "E4", 2), (76, "G4", 2), (78, "B4", 2), (80, "C5", 6), (86, "B4", 6), (92, "G4", 4),
             (96, "A4", 6), (102, "F4", 4), (106, "E4", 2), (108, "D4", 4), (112, "E4", 6), (118, "A3", 8)]
# The same three rising notes, asked again from other places and answered from above.
LOFI_ASKING = [(10, "D5", 2), (12, "F5", 2), (14, "A5", 2), (16, "G5", 9), (26, "E5", 5), (42, "Bb4", 2), (44, "D5", 2), (46, "F5", 2),
               (48, "E5", 9), (58, "C5", 5), (74, "D5", 2), (76, "F5", 2), (78, "A5", 2), (80, "C6", 8), (88, "B5", 3), (91, "G5", 4),
               (96, "Bb5", 7), (103, "G5", 7), (112, "E5", 12)]
# And as somebody plays it who knows it by heart: round the notes rather than on them.
LOFI_BY_HEART = [(9, "D4", 1), (10, "F4", 1), (11, "A4", 2), (13, "C5", 1), (14, "D5", 2), (16, "B4", 5), (21, "C5", 1), (22, "B4", 1), (23, "A4", 5),
                 (30, "E4", 2), (32, "F4", 6), (41, "D4", 1), (42, "F4", 1), (43, "A4", 3), (46, "C5", 2), (48, "D5", 3), (51, "B4", 4), (55, "D5", 2),
                 (57, "E5", 3), (60, "C5", 4), (64, "A4", 8), (73, "E4", 1), (74, "G4", 1), (75, "B4", 3), (78, "D5", 2), (80, "C5", 5), (85, "B4", 2),
                 (87, "A4", 1), (88, "G4", 6), (96, "A4", 3), (99, "C5", 3), (102, "F4", 4), (107, "E4", 1), (108, "D4", 4), (113, "E4", 9)]


def lofi_at(section, step):
    """When a sixteenth really falls, late on the off-beats."""
    whole = int(step)
    return section * 8 * LOFI_BAR + step * LOFI_STEP + LOFI_SWING * (whole % 2)


@lru_cache(maxsize=600)
def tine(midi, seconds, loud):
    """An electric piano: a struck fork, more bell the harder it is hit, wandering slowly from ear to ear."""
    t = np.arange(round((seconds + .5) * SR)) / SR
    f = hz(midi)
    decay = 1.5 * 2 ** ((60 - midi) / 24)
    x = np.sin(2 * np.pi * f * t + (.35 + 1.5 * loud) * np.exp(-t / (.45 * decay)) * np.sin(2 * np.pi * f * t))
    x += .16 * loud * np.sin(2 * np.pi * 14.02 * f * t) * np.exp(-t / .05) * (14 * f < 15000)
    x += .25 * np.sin(np.pi * f * t) * np.exp(-t / .3)
    x = x * np.exp(-t / decay) * (.35 + .65 * loud) * .16
    sway = .22 * np.sin(2 * np.pi * 1.25 * t)
    return fade(np.stack([x * (1 - sway), x * (1 + sway)], 1).astype(np.float32), .003, .45)


@lru_cache(maxsize=60)
def round_bass(midi, seconds):
    """A bass guitar with the tone rolled off: nearly a sine, a finger at the front."""
    t = np.arange(round((seconds + .12) * SR)) / SR
    f = hz(midi)
    x = np.sin(2 * np.pi * f * t) + (.42 * np.sin(4 * np.pi * f * t) + .16 * np.sin(6 * np.pi * f * t)) * (.35 + .65 * np.exp(-t / .22))
    x = np.tanh(1.3 * x * (.45 + .55 * np.exp(-t / .7))) * .3
    return fade(np.repeat(x[:, None], 2, 1).astype(np.float32), .006, .1)


@lru_cache(maxsize=None)
def soft_drum(kind):
    """A drum kit under a blanket, sampled off a record."""
    if kind == "kick":
        return level(fx(mix((sweep(135, 52, .3, .09, .03), 0), (lp(noise(.02, 15), 1800) * env(.02, (0, 1), (.02, 0)), -14)), pb.Distortion(5), pb.LowpassFilter(2400)), -13)
    if kind == "snare":
        brush = bp(noise(.2, 16), 700, 4800) * env(.2, (0, .6), (.008, 1), (.06, .35), (.2, 0))
        return level(fx(mix((lp(drum("Percussion/Snare2-HitSN_v7_rr1_Sum.wav", -3)[:int(.25 * SR)], 4200), -3), (brush, -4), (sweep(210, 165, .12, .05), -3)), pb.Distortion(4)), -16)
    if kind == "rim":
        return level(mix((sweep(900, 780, .05, .012), 0), (sweep(420, 380, .06, .02), -2), (bp(noise(.03, 17), 1500, 5000) * env(.03, (0, 1), (.03, 0)), -6)), -20)
    size = .22 if kind == "open" else .05
    return level(bp(noise(size, 18), 5200, 10500, 3) * env(size, (0, 1), (size * .3, .35), (size, 0)), -24)


def worn_tape(x):
    """Wow and flutter, in whole turns so the loop still closes; then a dull head and a warm amplifier."""
    size = len(x)
    turn = 2 * np.pi * np.arange(size) / size
    seconds = size / SR
    late = .0011 * np.sin(turn * round(.55 * seconds)) + .0004 * np.sin(turn * round(1.7 * seconds) + 1) + .00004 * np.sin(turn * round(7.3 * seconds))
    where = (np.arange(size) + late * SR) % size
    i = where.astype(np.int64)
    part = (where - i)[:, None].astype(np.float32)
    x = x[i] * (1 - part) + x[(i + 1) % size] * part
    x = np.concatenate([x[-2 * SR:], x])
    return fx(x, pb.HighpassFilter(38), pb.Distortion(4), pb.LowpassFilter(7200), pb.HighShelfFilter(4500, -4, .7), pb.PeakFilter(320, 1.5, .7))[2 * SR:]


def menu():
    """A worn tape, and the tune nobody finishes."""
    s = Score(LOFI_BARS * LOFI_BAR)
    rng = np.random.default_rng(40)
    human = lambda: float(rng.normal(0, .006))

    # The left hand and the chords. They come in late and low, and change their figure every section.
    figures = [[(0, 15, 0)], [(0, 6, 0), (7, 8, 1)], [(0, 15, 0)], [(0, 5, 0), (6, 4, 1), (11, 4, 1)], [(0, 9, 0), (10, 5, 1)]]
    for section in range(5):
        chords = LOFI_BRIDGE if section == 2 else LOFI_VERSE
        for bar, (low, held) in enumerate(chords):
            tones = [n(x) for x in held.split()]
            for step, long, again in figures[section]:
                for k, m in enumerate(tones):
                    strum = k * (.022 if not again else .008)
                    s.add(tine(m, round(long * LOFI_STEP, 2), round(.5 - .18 * again + .05 * (k == 3), 2)), lofi_at(section, 16 * bar + step) + strum + abs(human()), -1, (-.15, -.05, .05, .15)[k], -10, True)
            s.add(pad(tones[:3], LOFI_BAR, 380, 620 if bar % 2 else 480, 1.2, 1.4, 5), lofi_at(section, 16 * bar), -19, 0, -5, True)
            m = n(low)
            if section == 0:
                if bar >= 4:
                    s.add(round_bass(m, 2.4), lofi_at(0, 16 * bar), -6, 0, None, True)
            elif not (section == 4 and bar >= 6):
                s.add(round_bass(m, 1.1), lofi_at(section, 16 * bar), -3, 0, None, True)
                s.add(round_bass(m, .5), lofi_at(section, 16 * bar + 7), -6, 0, None, True)
                s.add(round_bass(m + (12 if m < n("C2") else 7), .55), lofi_at(section, 16 * bar + 10), -5, 0, None, True)
                if bar % 2:
                    after = n((chords[(bar + 1) % 8])[0])  # walks into the next chord from a step away
                    s.add(round_bass(after + (2 if after < m else -2), .3), lofi_at(section, 16 * bar + 14), -7, 0, None, True)

    # Drums: in after the first time round, thinner for the questions, gone for the last two bars.
    for section in range(1, 5):
        for bar in range(8):
            if section == 4 and bar >= 6:
                continue
            thin = section == 2 and bar < 4
            for step in ((0, 7, 10) if bar % 2 == 0 else (0, 3, 10)):
                if thin and step != 0:
                    continue
                at = lofi_at(section, 16 * bar + step)
                s.kick(at, sound=False)
                s.add(soft_drum("kick"), at, -1 if step == 0 else -4, 0, None)
            for step in (4, 12):
                s.add(soft_drum("rim" if thin else "snare"), lofi_at(section, 16 * bar + step) + .014 + human() / 2, 0 if thin else -2, .06, -15)
            if bar % 4 == 3 and not thin:
                s.add(soft_drum("snare"), lofi_at(section, 16 * bar + 15), -13, .06, -14)
            for step in range(0, 16, 2):
                s.add(soft_drum("hat"), lofi_at(section, 16 * bar + step) + human(), -2 - 4 * (step % 4 == 0) + float(rng.normal(0, 1.2)), .28, -20)
                if step in (6, 14) and not thin:
                    s.add(soft_drum("hat"), lofi_at(section, 16 * bar + step + 1) + human(), -9, .28, -20)
            if bar % 2 and not thin:
                s.add(soft_drum("open"), lofi_at(section, 16 * bar + 14), -7, .28, -16)

    def line(section, notes, play_one):
        top = max(n(note) for _at, note, _long in notes)
        for at, note, long in notes:
            loud = .62 + .3 * (1 - (top - n(note)) / 14) - .1 * (long <= 2)
            play_one(n(note), lofi_at(section, at) + abs(human()) + .012, long * LOFI_STEP, float(np.clip(loud, .25, .95)))

    def felt(gain, dark, octave=0):
        def one(m, at, long, loud):
            s.add(bp(play("piano", m + 12 * octave, max(1.6, long + .9), .3 + .25 * loud, 0, 1.0), 130, dark, 3), at, gain + 6 * (loud - .8), -.1, -4)
        return one

    def bells(m, at, long, loud):
        x = tine(m + 12, round(long + .3, 2), round(loud, 1))
        s.add(x, at, 2, .12, -8, True)
        s.add(lp(x, 1800), at + 3 * LOFI_STEP, -11, -.5, -4, True)

    line(0, LOFI_TUNE, felt(1, 2600))
    line(1, LOFI_TUNE, bells)
    for at, note, long in LOFI_ASKING:
        s.add(lp(bow("flute", n(note) - 12, long * LOFI_STEP, .45, 0, .4), 3800), lofi_at(2, at) + .015, -1, .15, -2)
    line(2, [(at + 16, note, 2) for at, note, _long in LOFI_ASKING if at % 32 in (10, 12, 14) and at < 100],
         lambda m, at, long, loud: s.add(tine(m, .9, .4), at, -7, -.45, -3, True))
    line(3, LOFI_BY_HEART, felt(2, 3400))
    # Last time: the grid's own soft lead, low, with the piano remembering a note here and there. It stops short.
    long = 8 * LOFI_BAR
    glow = lead([(at + (LOFI_SWING / LOFI_STEP) * (at % 2), note, size * .96) for at, note, size in LOFI_TUNE], LOFI_STEP, long, .05, 1500)
    glow = level(fx(glow, pb.HighpassFilter(150), pb.Chorus(.6, .25, 9, 0, .4)), -13)
    s.add(glow, 4 * long, -1, 0, -6)
    s.add(lp(glow, 1800), 4 * long + 3 * LOFI_STEP, -13, .6, -5)
    line(4, [x for k, x in enumerate(LOFI_TUNE) if x[2] >= 6], felt(-3, 2200, 1))

    save_stem("menu", worn_tape(s.loop(.35)), -20.5, 3, 1.2, behind=False)  # small: it is the first file the game asks for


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


def swell_into(s, at, seconds=1.6, gain=-4, cymbal=True):
    """A cymbal roll played backwards into a downbeat, over a filtered noise rise."""
    roll = reverse(drum("Percussion/cymbal-crash1_ff_rr1.wav", -2, -18))[-int(seconds * SR):]
    if cymbal:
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
        """The song's first four notes, by everything heavy; the fourth is the one nobody expects."""
        e = .17
        for k in range(4):
            s.add(tube(n(["D5", "F5", "A5", "D6"][k]), 1, k % 3), k * .15, -4 + k, -.5 + .3 * k, -4)
        hit(s, .6)
        for k, (at, m, d) in enumerate(((0, "D3", 1), (1, "F3", 1), (2, "A3", 1), (3, "B3", 5))):
            for sec, up, g in (("horns", 12, 2), ("bones", 0, 1), ("celli", 0, 0)):
                s.add(play(sec, n(m) + up, d * e, 1, k, .5 if d > 1 else .1), .6 + at * e, g, -.2 + .2 * k, -5)
            s.add(bass_note(n(m) - 24, d * e * .9, 1500), .6 + at * e, -7, 0, -14, True)
        s.add(synthbrass(n("B3"), 5 * e, 1), .6 + 3 * e, -4, 0, -4)
        hit(s, .6 + 3 * e, 0, False)
        s.add(braam(n("D1"), 1.5), .6 + 3 * e, -4, 0, -6)
        for k, m in ((6, "D4"), (9, "A3")):  # two plates, left and right
            s.add(tube(n(m), 1.2, k % 3), .6 + k * e, 0, .3 if k == 6 else -.3, -4)

    def wave_clear(s):
        """The second line of it, over warm brass, broken off early. A breath, not a fanfare."""
        e = .24
        for k, (at, chord, d) in enumerate(((0, "G", 6), (6, "Dm", 11))):
            tutti(s, at * e, chord, d * e, .5, -7 + k)
        line = [(0, "D4", 1), (1, "F4", 1), (2, "A4", 1), (3, "B4", 3), (6, "D5", 3), (9, "C5", 2), (11, "A4", 6)]
        s.add(level(lead(line, e, 4.6, .045, 1900), -10), 0, -7, 0, -4)
        for k, (at, m) in enumerate(((0, "D5"), (3, "B5"), (6, "D6"), (9, "C6"), (11, "A5"))):
            s.add(tube(n(m), .5, k % 3), at * e, -5, .4 * (-1) ** k, -2)
        s.add(drum("Percussion/Timpani/Timpani1_Hit_v3_rr1_Sum.wav", -3.43), 6 * e, 0, 0, -5)

    def fail(s):
        """The last line of the song, alone, stopping where it always stops. The clock goes on, then it does not."""
        hit(s, 0, 0)
        s.add(braam(n("D1"), 3.2), 0, -4, 0, -5)
        e = .33
        for k, (at, m, d) in enumerate(((0, "F4", 2), (2, "E4", 1), (3, "C4", 3), (6, "E4", 3), (9, "A3", 2))):
            s.add(play("piano", n(m), d * e + 1.2, .5 - .05 * k, 0, 1.0), 2.2 + at * e, 1, 0, -1)
        s.add(play("celli", n("D3"), 1.2, .5, 0, .8), 2.2, -3, -.2, -3)
        s.add(play("celli", n("A2"), 2.6, .5, 1, .8), 2.2 + 3 * e, -3, -.2, -3)
        for k in range(5):
            s.add(tick(k), 2.2 + (11 + 1.5 * k) * e, -1 - 1.5 * k, .2 * (-1) ** k, -1)
        fall = unison(hz(n("D3")) * 2 ** (-np.linspace(0, 1, round(2.4 * SR)) ** 2 * 1.5), 2.4, 5, .2)
        s.add(fade(ladder(fall, 1400 - 1200 * np.linspace(0, 1, len(fall))), .02, 1.0), .1, -13, 0, -6)

    def grid(s):
        """Power restored: the tubes ring, the grid boots, and for once the line goes all the way home."""
        run_up(s, 0, 2.4, [n("Bb2"), n("F3"), n("Bb3"), n("D4")], -14, 4000)
        swell_into(s, 2.4, 2.0, -6)
        hit(s, 2.4)
        e = .22
        for k, (at, chord, d) in enumerate(((0, "F", 3), (3, "C", 3), (6, "Am", 5), (11, "Dm", 9))):
            tutti(s, 2.4 + at * e, chord, d * e, .9, -1)
        hit(s, 2.4 + 11 * e, 0)
        line = [(0, "F4", 2), (2, "E4", 1), (3, "C4", 3), (6, "E4", 3), (9, "A3", 2), (11, "D4", 9)]
        s.add(level(lead([(a, shifted(m, 1), d) for a, m, d in line], e, 5, .045, 2600), -10), 2.4, -5, 0, -4)
        for k, (at, m, d) in enumerate(line):
            s.add(play("horns", n(m), d * e, 1, k, .5), 2.4 + at * e, 3, -.2, -4)
            s.add(tube(n(m) + 24, .8, k % 3), 2.4 + at * e, -5, .3, -3)

    stinger("sting_wave", wave_start, 3.4, -17)
    stinger("sting_clear", wave_clear, 4.6, -18, 2.4)
    stinger("sting_fail", fail, 7.5, -19, 2.5)
    stinger("sting_grid", grid, 7.6, -17, 2.6)


# --- Cutscene cues ----------------------------------------------------------------------------

def cue_intro():
    """Held back on purpose. The first version hit every cut (risers, braams, cymbals, a run of notes at each flash)
    and was called corny. Here one long line is played over the city, the strikes happen in silence, and there is one
    blow on the landing and one at the end. The effects carry the events; the music carries what it feels like."""
    c = CUTS["intro"]
    s = Score(c["end"] + .3, 2.6)

    def held(name, notes, at, until, loud, gain, pan=0.0, rise=.8, fall=.6, wet=-3):
        for k, note in enumerate(notes.split()):
            s.add(fade(bow(name, n(note), until - at, loud, k, fall), rise, fall), at, gain, pan + .12 * k, wet)

    # The grid draws itself in the dark. Under its hum, one length of steel starts to sing.
    s.add(bowed(n("D2"), 5.2), c["grid"], -2, 0, -3)
    # The city: low strings are simply there, a moment after the flash, never on it.
    held("bass", "D2", c["reveal"] + .2, c["rez"][0], .4, 0, .1, 1.4, .08)
    held("celli", "D3 A3", c["reveal"] + .3, c["land"] + 1.6, .4, -4, -.3, 1.6, 1.2)
    # One horn has Juno's tune, broad, over chords that move only when it does.
    e, start = .42, c["land"] + .3
    line = [(0, "D4", 1), (1, "F4", 1), (2, "A4", 1), (3, "B4", 3), (6, "A4", (c["rez"][0] - start) / e - 6)]
    for at, note, d in line:
        cut_off = at == 6
        s.add(bow("horns", n(note), d * e, .4 + .03 * at, at, .05 if cut_off else .35), start + at * e, -1, -.15, -1)
    held("violas", "D3 G3", start + 3 * e - .3, start + 6 * e + .3, .45, -7, .15, .6, .6)
    held("celli", "G2 B3", start + 3 * e - .3, start + 6 * e + .3, .45, -7, -.3, .6, .6)
    held("violins", "D5", start + 3 * e, c["rez"][0], .3, -10, .3, 1.2, .05, -1)
    held("violas", "C3 E3", start + 6 * e - .1, c["rez"][0], .5, -7, .15, .4, .05)
    held("celli", "A2 A3", start + 6 * e - .1, c["rez"][0], .5, -7, -.3, .4, .05)
    # The strikes cut the line off before its last note, and nothing answers them. Then something low is awake.
    s.add(fade(play("celli_trem", n("D2"), c["wardens"] - c["rez"][1] - .3, .4, 0, .3), 1.6, .3), c["rez"][1] + .3, -5, -.2, -2)
    s.add(fade(play("violins_trem", n("B5"), c["wardens"] - c["solid"][1], .2, 0, .3), .8, .3), c["solid"][1], -15, .3, 0)
    # The Wardens hang there. Low brass a semitone apart, opening slowly; no beat, because nothing in the shot walks.
    held("tuba", "D2", c["wardens"], c["teleport"], .55, -1, .1, 1.6, .04)
    held("bones", "D2 Eb2 A2", c["wardens"] + .3, c["teleport"], .5, -5, .1, 2.0, .04)
    s.add(fade(bowed(n("G#2"), c["teleport"] - c["wardens"]), 1.2, .05), c["wardens"], 0, -.3, -3)
    held("bass", "D2", c["wardens"], c["teleport"], .6, -1, 0, .8, .04)
    # The column falls through silence. The one blow of the scene is the landing, and then the room is empty.
    s.add(drum(f"{V1}/bass/bdrum_fff_2.wav", -4), c["arrive"], 0, 0, -3)
    s.add(fade(play("bass", n("D2"), 1.6, .7, 0, 1.0), .01, 1.0), c["arrive"], -1, 0, -3)
    for k, note in enumerate(("D4", "F4", "A4", "B4")):  # the tune's first four notes, on a piano in another room
        s.add(lp(play("piano", n(note), 2.4, .22, 0, 1.6), 2400), c["arrive"] + .3 + .36 * k, -6, -.1, 1)
    # They take their places behind the machine. The chord they hang on, from nothing to too much.
    for name, notes, gain, pan in (("horns", "D3 F3", -3, -.3), ("bones", "B2 G#2", -4, .2), ("celli", "D2 G#2", -2, -.3), ("violas", "F3 B3", -4, .2)):
        for k, note in enumerate(notes.split()):
            x = bow(name, n(note), c["grab"] - c["sun"], .8, k, .1)
            s.add(x * np.linspace(.04, 1, len(x))[:, None].astype(np.float32) ** 1.5, c["sun"], gain, pan, -3)
    # The run for the gun: short low strings in threes, close and dry. They stop for the pick-up, then come back faster.
    for start, end, count, loud in ((c["overhead"], c["grab"] - .02, 9, .45), (c["grab"] + .22, c["settle"] - .16, 8, .75)):
        step = (end - start) / count
        for k in range(count):
            accent = k % 3 == 0
            power = loud + .25 * k / count
            for name, note, gain, pan in (("celli_spic", "D2", 1, -.3), ("bass_spic", "D2", 0, .1), ("violas_spic", "D3", -3, .3)):
                m = n(note) + (1 if k % 6 == 5 else 0)
                s.add(play(name, m, .14, power, k), start + k * step, gain + (3 if accent else -2), pan, -9)
            if accent:
                s.add(drum(f"{V1}/other/ethnic/giant/mallet/EthnicLargeMallet_hit_ff_1.wav", -4), start + k * step, -12 + 8 * loud, 0, -7)
    # Home, on the wave: a bare fifth, struck once and left to ring.
    s.add(drum(f"{V1}/bass/bdrum_fff_2.wav", -2), c["settle"], 3, 0, -4)
    for name, notes, gain in (("bass", "D2", 1), ("tuba", "D2", 0), ("bones", "D2 A2", -1), ("celli", "D2 A2", 0), ("horns", "D3 A3 D4", 0)):
        for k, note in enumerate(notes.split()):
            s.add(play(name, n(note), c["end"] - c["settle"] - .2, .9, k, 1.0), c["settle"], gain, -.2 + .15 * k, -4)
    finish("cue_intro", s, c["end"] + .3, 2.6, -20, 1)


def cue_blackout():
    """The power goes, and the grid wakes without it. Synthesizers only, like the wave it leads into."""
    c = CUTS["blackout"]
    s = Score(c["end"] + .2, 2.4)
    # Last light: the tune, warm and small, over an arpeggio.
    s.add(pad([n("D3"), n("A3"), n("D4"), n("F4")], c["close"] - c["wide"], 400, 1300, .6, .3), c["wide"], -9, 0, -5, True)
    evening = [(0, "D4", 1), (1, "F4", 1), (2, "A4", 1), (3, "B4", 3), (6, "A4", 3), (9, "E4", 5)]
    s.add(level(lead(evening, .27, 3.8, .045, 1700), -12), c["wide"], -3, 0, -4)
    for k in range(int((c["close"] - c["wide"]) / .088)):
        s.add(neon([n("D4"), n("F4"), n("A4"), n("D5")][k % 4], .3, 1400, k % 4), c["wide"] + k * .088, -22, .6 * (-1) ** k, -5, True)
    # The power stutters: the chord is cut to pieces by the lights themselves.
    lit = [(c["close"], c["flicker"][0]), (c["flicker"][1], c["flicker"][2]), (c["flicker"][3], c["flicker"][4])]
    for a, b in lit:
        k = np.linspace(1, .7, round((b - a) * SR))
        x = unison(hz(n("D3")) * k, b - a, 7, .2) + unison(hz(n("A3")) * k, b - a, 5, .2)
        s.add(fade(ladder(x, 2600 * k), .004, .02), a, -11, 0, -10, True)
    s.add(reese(n("Eb1"), round(c["flicker"][-1] - c["close"], 3), 260, .44), c["close"], -7, 0, None)
    for i, t in enumerate(c["flicker"][:-1]):
        s.add(tom(n("D2")), t, -4 + i, .2 * (-1) ** i, -6)
    down = unison(hz(n("D3")) * 2 ** (-2.2 * np.linspace(0, 1, round(1.6 * SR)) ** .6), 1.6, 7, .25)
    s.add(fade(ladder(down, 3000 * np.linspace(1, .05, len(down))), .003, .5), c["flicker"][-1], -8, 0, -6)
    s.add(synth_kick(1.6), c["flicker"][-1], 0, 0, -8)
    # Dark. Then the sky: one enormous chord, and the four notes over it.
    s.add(synth_kick(1.8), c["sun"], 3, 0, -5)
    long = c["floor"] - c["sun"]
    for k, (m, g) in enumerate((("D2", 3), ("A2", 1), ("D3", 1), ("F3", 0), ("Ab3", 0), ("D4", -2))):
        s.add(synthbrass(n(m), round(long - .3, 3), 1, 8), c["sun"], g - 4, -.5 + .2 * k, -5)
    s.add(reese(n("D1"), round(long - .1, 3), 900, .81), c["sun"], 0, 0, None)
    s.add(level(lead([(0, "D4", 1), (1, "F4", 1), (2, "A4", 1), (3, "B4", 8)], .27, 3.3, .045, 3200), -11), c["sun"] + .4, -2, 0, -2)
    # The weapon on the floor: the machine of the wave wakes up, note by note, its filter opening.
    s.add(pad([n("D3"), n("F3"), n("A3")], c["out"] - c["floor"], 200, 1800, 1.2, .2), c["floor"], -12, 0, -4, True)
    count = int((c["out"] - c["floor"]) / STEP)
    start = c["out"] - count * STEP  # so that the last step lands on the wave
    line = {step: (up, long, hard) for step, up, long, hard in BASS_VAMP}
    for k in range(count):
        u, step = k / count, (k - count) % 16
        if step in line:
            up, long, hard = line[step]
            s.add(funk_bass(n("D2") + up, round(long * STEP, 4), round(hard * (.04 + 1.1 * u ** 1.6), 2)), start + k * STEP, -7 + 7 * u, 0, None, True)
        if u > .4 and step in (0, 3, 6, 10, 13):
            stab = keys((n("F3"), n("A3"), n("C4"), n("E4")), round(1.6 * STEP, 4), 5200)
            s.add(lp(stab, 300 + 7000 * u ** 3), start + k * STEP, -15 + 10 * u, 0, -8, True)
        if step % 4 == 0 and u > .3:
            s.kick(start + k * STEP, sound=False)
            s.add(lp(house_kick(), 120 + 9000 * u ** 4), start + k * STEP, -8 + 7 * u, 0, None)
    # Out of the black, straight into the wave.
    s.kick(c["out"], 3, 1.5)
    for k, m in enumerate(("D2", "A2", "D3", "A3")):
        s.add(synthbrass(n(m), 1.1, 1, 8), c["out"], -1 - k, -.3 + .2 * k, -5)
    s.add(reese(n("D1"), 1.1, 1600, .53), c["out"], 1, 0, None)
    finish("cue_blackout", s, c["end"] + .2, 2.4)


def later_pulse(s, start, out, gain):
    """The house groove of the blackout, far off behind a closed filter and coming closer; its last step lands on the wave."""
    line = {step: (up, long, hard) for step, up, long, hard in BASS_VAMP}
    count = int((out - start) / STEP)
    for k in range(count):
        u, step, at = k / count, (k - count) % 16, out - (count - k) * STEP
        if step in line:
            up, long, hard = line[step]
            s.add(funk_bass(n("D2") + up, round(long * STEP, 4), round(hard * (.04 + .7 * u ** 1.6), 2)), at, gain + 2 + 7 * u, 0, None, True)
        if step % 4 == 0 and u > .3:
            s.kick(at, sound=False)
            s.add(lp(house_kick(), 120 + 5000 * u ** 4), at, gain + 7 * u, 0, None)


def into_the_wave(s, out):
    s.kick(out, 3, 1.5)
    for k, m in enumerate(("D2", "A2", "D3", "A3")):
        s.add(synthbrass(n(m), 1.1, 1, 8), out, -1 - k, -.3 + .2 * k, -5)
    s.add(reese(n("D1"), 1.1, 1600, .53), out, 1, 0, None)


def later_cue(name, write):
    """The openings of waves 20 to 50 are mostly silence and what happens in them: the music comes in late, once, and low."""
    c = CUTS[name]
    s = Score(c["end"] + .2, 2.4)
    write(s, c)
    into_the_wave(s, c["out"])
    finish(f"cue_{name}", s, c["end"] + .2, 2.4)


def staged(s, c):
    """The show does it on purpose: one low note once it is dark, then the machine they switched on."""
    s.add(pad([n("D2"), n("D3")], c["out"] - c["note"], 160, 700, .9, .3), c["note"], -8, 0, -6, True)
    later_pulse(s, c["in"], c["out"], -10)


def storm(s, c):
    """The storm is the score. One bare fifth under the flame."""
    s.add(pad([n("D2"), n("A2")], c["out"] - c["note"], 140, 900, 1.0, .3), c["note"], -7, 0, -5, True)
    s.add(pad([n("Eb3")], c["out"] - c["pilot"], 200, 900, 1.4, .3), c["pilot"], -17, .2, -4, True)
    later_pulse(s, c["fire"], c["out"], -9)


def brought(s, c):
    """One bass note that comes at you and stops dead as the body covers the lens. Another closes with the circle and
    stops with it. Then nothing until the fire pushes them back."""
    x = reese(n("Eb1"), round(c["cut"] - c["note"], 3), 700, .66)
    s.add(fade(x * (np.linspace(0, 1, len(x)) ** 1.8)[:, None], .3, .012), c["note"], 1, 0, None)
    x = reese(n("Bb0"), round(c["shut"] - c["ring"], 3), 480, .5)
    s.add(fade(x * (np.linspace(0, 1, len(x)) ** 1.6)[:, None], .3, .012), c["ring"], -4, 0, None)
    later_pulse(s, c["in"], c["out"], -8)


def yours(s, c):
    """The first real sky: Juno's first notes on one warm voice, left open. Then the machine, and it is yours now."""
    s.add(pad([n("D3"), n("A3")], c["out"] - c["stars"], 250, 1100, 1.2, .3), c["stars"], -14, 0, -4, True)
    s.add(level(lead([(0, "D4", 1), (1, "F4", 1), (2, "A4", 1), (3, "B4", 7)], .34, 4.2, .05, 1500), -12), c["stars"] + .3, -3, 0, -2)
    later_pulse(s, c["in"], c["out"], -11)


# --- Under the scenes with Juno ------------------------------------------------------------
#
# Every scene has a cue of its own (asked for: one piano under all of them was a "poor soundtrack choice"). Each is a small idea
# about who is in the room and what they are not saying, on Juno's tune, which is always there somewhere and never gets to its last
# bar until the way home. Real instruments, few of them, close. No drum, no hit on a cut, and nobody sings.
class Small:
    """A cue for a few players. `e` is an eighth in seconds, `turns` how many times eight bars go round."""

    def __init__(self, e, turns=1):
        self.e, self.long, self.s = e, 8 * EIGHTHS * e, Score(8 * EIGHTHS * e * turns)

    def keys(self, notes, gain, loud=.26, octave=0, dark=2200, turn=0, pan=-.08, late=0, wet=0):
        for at, note, length, much in phrased(notes):
            self.s.add(lp(play("piano", n(note) + 12 * octave, max(2.2, length * self.e + 1.2), loud * (.6 + .4 * much), 0, 1.6), dark), turn * self.long + (at + late) * self.e, gain, pan, wet)

    def line(self, name, notes, gain, octave=0, turn=0, loud=.45, wet=-2, late=0):
        """One player, breathing: long notes open and close."""
        for k, (at, note, length, much) in enumerate(phrased(notes)):
            m = n(note) + 12 * octave
            while m > n(RANGE_TOP.get(name, "G9")): m -= 12
            long = length * self.e
            x = bow(name, m, long + .15, loud * (.55 + .45 * much), k, .35)
            self.s.add(fade(x, min(.16, long * .25), min(.5, long * .4)), turn * self.long + (at + late) * self.e, gain, PANS.get(name, 0), wet)

    def held(self, chords, gain, names=("celli", "violas"), loud=.34, turn=0, low="C2", swell=1.5):
        each = chords.split(); step = self.long / len(each)
        for k, chord in enumerate(each):
            tones = voiced(chord, n("D3"))
            for i, (name, m) in enumerate(((names[0], near(TONES[chord][0], n(low))), (names[0], tones[0]), (names[1], tones[1]), (names[1], tones[2]))):
                self.s.add(fade(bow(name, m, step + .8, loud, i, 1.6), swell, 1.6), turn * self.long + k * step, gain - 2 * (i > 1), -.3 + .2 * i, -1)

    def rolling(self, name, chords, figure, gain, loud=.35, turn=0, low="D3", dark=3200, pan=0.0, ring=1.6, gaps=()):
        """A figure of eleven: chord tones by eighth, None for a rest; 3 is the root an octave up. `gaps` are bars that keep still."""
        each = chords.split(); rng = np.random.default_rng(len(chords) + turn)
        for bar in range(8):
            if bar in gaps: continue
            tones = voiced(each[bar * len(each) // 8], n(low)); tones = [*tones, tones[0] + 12, tones[1] + 12]
            for k, tone in enumerate(figure):
                if tone is None: continue
                x = tine(tones[tone], ring, round(loud + .06 * (k % 3 == 0), 2)) if name == "tine" else play(name, tones[tone], ring, loud + .08 * (k % 3 == 0), k + bar, .8)
                self.s.add(lp(x, dark), turn * self.long + (bar * EIGHTHS + k) * self.e + abs(float(rng.normal(0, .008))), gain, pan, -3)

    def out(self, name, target):
        x = self.s.loop(); x = np.concatenate([x[-3 * SR:], x])
        save(ROOMS / f"{name}.ogg", master(x, target, 1.2)[3 * SR:], 2, 4)
        print(f"  {name}: {len(x) / SR - 3:.1f}s", flush=True)


_R = None
SPREAD = (0, 1, 2, 3, 2, 1, 0, 2, 3, 2, 1)
LEAN = (0, _R, 2, 1, _R, 2, 3, _R, 2, 1, _R)


def story_opening():
    """Home. A flute, which is Juno, over a harp; it is good-natured until it is told to stop. Then only the harp's low string and the
    celli, for the bus. The flute comes back at the end for four notes, a long way off."""
    c = Small(.36, 2); broken = tune(BROKEN)
    c.rolling("harp", "Dm Bb F G", LEAN, -8, .30); c.line("flute", [x for x in broken if x[0] < 66], -4, 0, 0, .40); c.held("Dm Bb F G", -15, loud=.25)
    c.held("Dm Am Bb Gm", -7, ("celli", "violas"), .32, 1); c.rolling("harp", "Dm Am Bb Gm", (0, _R, _R, _R, _R, _R, 2, _R, _R, _R, _R), -9, .24, 1, "D2")
    c.keys([(3, "D4", 3), (6, "F4", 3), (9, "A4", 12), (47, "D4", 3), (50, "E4", 3), (53, "F4", 12)], -8, .2, 0, 1700, 1); c.line("flute", [(66, "D4", 2), (68, "F4", 2), (70, "A4", 2), (72, "B4", 12)], -13, 0, 1, .3, 2)
    c.out("story_opening", -27)


def story_1():
    """She is furious. Short low strings that will not keep still, and a viola that starts her tune and bites it off."""
    c = Small(.235, 3)
    for turn in range(3):
        chords = ("Dm Dm Gm A", "Dm Bb Gm A", "Dm Dm Bb Am")[turn]
        c.rolling("celli_spic", chords, ((0, _R, 0, _R, _R, 0, _R, 0, _R, 1, _R), (0, 0, _R, 2, _R, 0, 0, _R, 1, _R, 2), (0, _R, _R, _R, 0, _R, _R, _R, _R, _R, _R))[turn], (-7, -6, -10)[turn], .34, turn, "D2", 2400, -.15, .5, ((), (3, 7), (5, 6, 7))[turn])
        c.held(chords, (-16, -12, -8)[turn], ("bass", "celli"), .3, turn, "C2")
    bitten = [(0, "D4", 1), (1, "F4", 1), (2, "A4", 1), (3, "B4", 2), (22, "D4", 1), (23, "F4", 1), (24, "A4", 1), (25, "B4", 3), (28, "D5", 2), (55, "E4", 1), (56, "G4", 1), (57, "Bb4", 4)]
    c.line("violas", bitten, -6, 0, 0, .55); c.line("violas", bitten, -4, 0, 1, .68)
    c.line("celli", [(0, "D4", 6), (8, "C4", 6), (22, "Bb3", 14), (44, "A3", 10), (56, "F3", 20)], -5, 0, 2, .45)      # what is under it
    c.out("story_1", -28)


def story_2():
    """Shy, and pleased to be there. A clarinet and a harp, with a hole where she hears herself singing."""
    c = Small(.34, 2); broken = tune(BROKEN)
    c.rolling("harp", "Dm F C G", (0, _R, 1, 2, _R, _R, 3, _R, 2, _R, _R), -6, .30, gaps=(7,)); c.line("clarinet", [x for x in broken if x[0] < 44], -4, 0, 0, .42)
    c.held("Bb F Gm Am", -10, loud=.28, turn=1); c.rolling("harp", "Bb F Gm Am", (0, _R, _R, 1, _R, _R, 2, _R, _R, _R, _R), -9, .25, 1, gaps=(3, 7)); c.line("clarinet", [(4, "F4", 7), (13, "E4", 5), (19, "D4", 10), (48, "C4", 6), (56, "D4", 12)], -6, 0, 1, .35)
    c.out("story_2", -28)


def story_4():
    """News from school. A bassoon and an oboe talking across each other, over a harp that walks."""
    c = Small(.29, 2); broken = tune(BROKEN)
    c.rolling("harp", "Dm C Bb F", (0, _R, 2, _R, 1, _R, 3, _R, 2, _R, _R), -8, .30, 0, "D3", 2800, .1, .8); c.rolling("harp", "Gm F Bb Am", (0, _R, _R, 2, _R, _R, 1, _R, _R, _R, _R), -9, .26, 1, "D3", 2400, .1, 1.2)
    c.line("bassoon", [(0, "D3", 2), (3, "F3", 2), (6, "A3", 4), (22, "C3", 2), (25, "E3", 2), (28, "G3", 4), (44, "Bb2", 3), (50, "D3", 6), (66, "F3", 3), (72, "E3", 8)], -6, 0, 0, .42)
    c.line("oboe", [(x[0] + 11, x[1], min(x[2], 6)) for x in broken if x[0] < 11] + [(33, "A4", 2), (35, "G4", 2), (37, "E4", 5), (55, "F4", 3), (58, "D4", 6)], -9, 0, 0, .34)
    c.held("Gm F Bb Am", -12, loud=.28, turn=1); c.line("oboe", [(0, "D4", 9), (12, "C4", 8), (24, "A4", 5), (30, "G4", 9), (46, "F4", 8), (58, "E4", 16)], -8, 0, 1, .38)
    c.out("story_4", -28)


def story_7():
    """The good week. The piano runs, the flute has the whole first half of the tune, and the violas are glad. Then she says the other thing."""
    c = Small(.245, 3); broken = tune(BROKEN)
    c.rolling("piano", "F C Dm Bb", SPREAD, -8, .24, 0, "F3", 2600, -.1, 1.2); c.rolling("piano", "F C Bb C", SPREAD, -7, .28, 1, "F3", 3000, -.1, 1.2); c.rolling("piano", "Dm Bb Gm Am", (0, _R, _R, 1, _R, _R, 2, _R, _R, _R, _R), -9, .2, 2, "D3", 1900, -.1, 1.8)
    c.line("flute", broken, -6, 0, 0, .45); c.line("flute", broken, -4, 0, 1, .55); c.line("violas", under(broken, ("F", "C", "Bb", "C")), -10, 0, 1, .45)
    c.held("F C Bb C", -13, loud=.35, turn=1); c.held("Dm Bb Gm Am", -9, loud=.3, turn=2); c.line("clarinet", [(6, "A4", 5), (13, "G4", 8), (28, "F4", 14), (52, "D4", 22)], -7, 0, 2, .32)
    c.out("story_7", -27)


def story_11():
    """The last bus. An electric piano half asleep, a low note where the engine is, and street lamps going over."""
    c = Small(.40, 2)
    for turn, chords in enumerate(("Dm Gm Bb F", "Gm Dm Bb Am")):
        for k, chord in enumerate(chords.split()):
            at = turn * c.long + k * c.long / 4
            for i, m in enumerate(voiced(chord, n("A2"))): c.s.add(tine(m, 7, .28), at + .03 * i, -4, (-.1, 0, .1)[i], -4, True); c.s.add(tine(m, 4, .2), at + 14 * c.e + .03 * i, -8, (-.1, 0, .1)[i], -4, True)
            c.s.add(round_bass(near(TONES[chord][0], n("D2")), 6), at, -9, 0, None, True)
            for lamp_ in range(3): c.s.add(fade(pad([n("A4") + (0, 3, 7)[lamp_]], 2.6, 300, 900, 1.2, 1.2), 1.2, 1.4), at + (4 + 6 * lamp_) * c.e, -27, -.6 + .6 * lamp_, 0, True)
    c.line("clarinet", [(5, "D4", 3), (8, "F4", 3), (11, "A4", 9), (30, "G4", 4), (34, "F4", 9), (50, "D4", 14)], -9, 0, 0, .28); c.line("clarinet", [(5, "Bb3", 6), (12, "D4", 8), (28, "C4", 5), (34, "A3", 9), (52, "E4", 5), (58, "D4", 16)], -9, 0, 1, .28)
    c.out("story_11", -28)


def story_16():
    """She has worked out that you lied about supper. Two low voices taking turns, and a lot of room between them."""
    c = Small(.40, 2)
    c.line("celli", [(0, "D3", 2), (2, "F3", 2), (4, "A3", 2), (6, "B3", 8), (22, "A3", 4), (26, "E3", 3), (29, "F3", 9), (50, "G3", 4), (54, "Bb3", 10)], -2, 0, 0, .42)
    c.line("bassoon", [(15, "F3", 6), (39, "D3", 5), (66, "E3", 5), (71, "C3", 4), (75, "D3", 10)], -7, 0, 0, .30); c.keys([(11, "A2", 6), (33, "D3", 6), (44, "G2", 6), (66, "A2", 8)], -8, .2, 0, 1300)
    c.held("Dm Bb Gm A", -8, ("bass", "celli"), .3, 1); c.line("celli", [(4, "A3", 5), (9, "G3", 3), (12, "F3", 9), (30, "E3", 5), (36, "D3", 12), (56, "C#3", 16)], -3, 0, 1, .38); c.keys([(0, "D4", 4), (22, "D4", 4), (44, "D4", 4), (66, "C#4", 8)], -9, .18, 0, 1500, 1)
    c.out("story_16", -28)


def story_21():
    """Up since five. Strings that shiver, one violin that cannot settle; then she forgives you, and it opens."""
    c = Small(.37, 2)
    for k, (a, b) in enumerate((("D3", "Eb4"), ("D3", "E4"), ("C3", "Eb4"), ("C#3", "E4"))):
        for i, m in enumerate((a, b)): c.s.add(fade(play(("celli_trem", "violins_trem")[i], n(m), c.long / 4 + .6, .28, i, 1.2), 1.6, 1.2), k * c.long / 4, -11, -.25 + .5 * i, -1)
    c.line("fiddle", [(8, "D5", 3), (11, "F5", 2), (13, "E5", 9), (32, "D5", 2), (34, "A4", 10), (52, "G4", 3), (55, "Bb4", 3), (58, "A4", 14)], -9, 0, 0, .30)
    c.held("Bb F Gm C", -4, loud=.40, turn=1); c.line("fiddle", [(3, "D5", 8), (12, "C5", 9), (25, "A4", 9), (36, "G4", 7), (47, "Bb4", 7), (55, "D5", 9), (68, "E5", 14)], -8, 0, 1, .38); c.keys([(0, "Bb2", 8), (22, "A2", 8), (44, "G2", 8), (66, "C3", 8)], -7, .22, 0, 1700, 1)
    c.out("story_21", -28)


def story_26():
    """Her birthday. A little box of notes, the tune nearly whole, and everybody joining in, until she remembers that you are not there."""
    c = Small(.275, 3); broken = tune(BROKEN)
    c.rolling("tine", "F Dm Bb C", (0, _R, 2, _R, 3, _R, 4, _R, 3, _R, 2), -9, .26, 0, "F4", 5200, .2, .9); c.rolling("tine", "F Dm Bb C", (0, _R, 2, _R, 3, _R, 4, _R, 3, _R, 2), -11, .24, 1, "F4", 5200, .2, .9)
    c.line("clarinet", broken, -5, 0, 0, .42); c.line("violins", broken, -5, 0, 1, .50); c.line("clarinet", under(broken, ("F", "Dm", "Bb", "C")), -9, 0, 1, .4); c.rolling("harp", "F Dm Bb C", LEAN, -9, .32, 1, "F3")
    c.held("F Dm Bb C", -11, loud=.36, turn=1); c.held("Dm Am Bb Am", -9, loud=.30, turn=2); c.rolling("tine", "Dm Am Bb Am", (0, _R, _R, _R, _R, _R, 3, _R, _R, _R, _R), -11, .2, 2, "D4", 4200, .2, 1.8); c.line("violins", [(11, "A4", 11), (33, "E4", 10), (50, "F4", 14)], -12, 0, 2, .3)
    c.out("story_26", -27)


def story_31():
    """The last visit. The tune on the piano with the notes she has not the strength for left out. A note high up never moves."""
    c = Small(.42, 2); broken = tune(BROKEN)
    c.keys([x for i, x in enumerate(broken) if i % 5 != 3], -1, .24, 0, 1700); c.keys([(0, "D3", 9), (22, "Bb2", 9), (44, "G2", 9), (66, "A2", 9)], -6, .2, 0, 1300)
    for turn in range(2):
        for half in range(2): c.s.add(fade(bow("violins", n("A5"), c.long / 2 + 2, .2, half, 2), 3, 3), (turn + half / 2) * c.long, -21, .3, 0)
    c.held("Dm Bb Gm Am", -10, ("bass", "celli"), .28); c.held("Bb Gm F Am", -6, loud=.32, turn=1); c.keys([(0, "D4", 3), (3, "F4", 3), (6, "A4", 14), (44, "D4", 3), (47, "F4", 3), (50, "A4", 3), (53, "B4", 18)], -3, .2, 0, 1600, 1)
    c.out("story_31", -28)


def story_36():
    """Nobody: one length of steel, and three notes that wait for a fourth."""
    c = Small(.40); first = [x for x in tune(BROKEN) if x[0] < 3]
    for k in range(4): c.s.add(fade(bowed(n("D2"), 7.5), 2, 3), k * c.long / 4, -6, .2 * (-1) ** k, 0)
    c.keys(first, -5, .2, 0, 1300, late=2); c.keys(first, -7, .2, 0, 1300, late=49)
    c.out("story_36", -31)


def story_40():
    """Vey calls in person: a dinner jazz trio, very good manners. The bass knows it is a lie and will not play his chord."""
    c = Small(.30, 2)
    nice = ("D3 F3 A3 C4 E4", "G3 Bb3 D4 F4", "C3 E3 G3 B3 D4", "F3 A3 C4 E4")
    for turn in range(2):
        for bar in range(8):
            at = (turn * 8 + bar) * EIGHTHS * c.e
            for hit, long, soft in ((0, 5, 0), (6, 4, 4)):
                for i, m in enumerate(nice[bar // 2].split()): c.s.add(tine(n(m), long * c.e, .30), at + hit * c.e + .012 * i, -7 - soft, -.2 + .1 * i, -9, True)
            for k, step in ((0, 0), (3, 7), (6, 10 if bar % 2 else 12), (9, 7)):
                c.s.add(round_bass(near(nice[bar // 2][0], n("D2")) + step, .5), at + k * c.e, -7, 0, None, True)
            if turn: c.s.add(fade(play("bass", n("Eb2") if bar % 4 < 2 else n("C#2"), EIGHTHS * c.e + .5, .35, bar, 1.2), .9, 1.2), at, -9, .1, -4)
    c.line("trumpet", [(4, "A4", 2), (6, "G4", 1), (7, "F4", 3), (12, "E4", 5), (26, "D4", 2), (28, "F4", 1), (29, "A4", 3), (32, "Bb4", 6), (48, "G4", 2), (50, "E4", 4), (56, "D4", 8), (72, "C4", 2), (74, "E4", 9)], -12, 0, 0, .28)
    c.line("trumpet", [(4, "A4", 2), (6, "G4", 1), (7, "F4", 8), (48, "G4", 2), (50, "Eb4", 14)], -14, 0, 1, .25)
    c.out("story_40", -29)


def story_44():
    """Somebody has to say it. One violin, then one cello, a breath between every phrase, always a step down."""
    c = Small(.44, 2)
    c.line("fiddle", [(4, "A4", 5), (9, "G4", 3), (12, "F4", 8), (30, "G4", 5), (35, "F4", 3), (38, "E4", 8), (56, "F4", 5), (61, "E4", 3), (64, "D4", 14)], -6, 0, 0, .32); c.held("Dm C Bb Am", -14, ("bass", "celli"), .24)
    c.line("celli", [(4, "D3", 5), (9, "C3", 3), (12, "Bb2", 9), (30, "C3", 5), (35, "Bb2", 3), (38, "A2", 9), (56, "Bb2", 6), (64, "G2", 6), (72, "A2", 14)], -3, 0, 1, .36); c.line("fiddle", [(22, "D5", 14), (48, "C5", 14)], -15, 0, 1, .22)
    c.out("story_44", -30)


def story_ending():
    """Being told: a string chorale. Each chord arrives with one note held back from the last, and lets it go late."""
    c = Small(.46, 2)
    parts = (("violins", ("A4", 14, "G4", 8, "G4", 14, "F4", 8, "F4", 14, "E4", 8, "E4", 12, "D4", 10)), ("violas", ("D4", 22, "C4", 11, "Bb3", 11, "Bb3", 14, "A3", 8, "A3", 22)), ("violas", ("F3", 22, "E3", 22, "D3", 22, "C#3", 11, "D3", 11)), ("celli", ("D3", 11, "A2", 11, "C3", 22, "Bb2", 22, "A2", 22)), ("bass", ("D2", 22, "C2", 22, "Bb1", 22, "A1", 11, "D2", 11)))
    for turn in range(2):
        for k, (name, line) in enumerate(parts):
            at = 0; notes = []
            for note, long in zip(line[::2], line[1::2]): notes.append((at, note, long)); at += long
            if turn == 0 and k == 0: continue                                       # the top comes in the second time
            c.line(name, notes, (-9, -7, -7, -4, -9)[k], 0, turn, .34 + .14 * turn, 0)
    c.keys([(66, "D4", 3), (69, "F4", 3), (72, "A4", 12)], -12, .18, 0, 1500, 0)
    c.out("story_ending", -27)


def story_phone():
    """The empty kitchen, and her voice in it. Hardly a cue: a harp string now and then, and the piano thinking of the tune."""
    c = Small(.46, 2)
    c.rolling("harp", "Dm Bb F C", (0, _R, _R, _R, _R, 2, _R, _R, _R, _R, _R), -6, .22, 0, "D3", 2000, .1, 3, (3, 5, 7)); c.keys([(14, "D4", 3), (17, "F4", 3), (20, "A4", 14), (58, "B4", 5), (63, "A4", 16)], -6, .18, 0, 1500)
    c.rolling("harp", "Gm Dm Bb Am", (0, _R, _R, _R, _R, 2, _R, _R, _R, _R, _R), -7, .22, 1, "D3", 2000, .1, 3, (1, 3, 6, 7)); c.held("Gm Dm Bb Am", -15, loud=.22, turn=1); c.keys([(30, "E4", 4), (34, "F4", 14), (62, "C4", 4), (66, "E4", 16)], -7, .18, 0, 1500, 1)
    c.out("story_phone", -31)


def story_home():
    """And home: the whole tune, three times, with the last bar in it."""
    c = Small(.40, 3); whole = tune(WHOLE)
    c.keys(whole, 0, .30); c.held("Dm G Am Dm", -10); c.keys(whole, -1, .36, turn=1); c.line("celli", whole, -5, -1, 1, .5); c.held("Bb G F Dm", -7, loud=.42, turn=1)
    c.line("violins", whole, -2, 0, 2, .62); c.line("violas", under(whole, ("Bb", "F", "C", "Dm")), -7, 0, 2, .5); c.held("Bb F C Dm", -3, loud=.52, turn=2); c.rolling("harp", "Bb F C Dm", SPREAD, -9, .36, 2)
    c.out("story_home", -26)


STORY = (story_opening, story_1, story_2, story_4, story_7, story_11, story_16, story_21, story_26, story_31, story_36, story_40, story_44, story_ending, story_phone, story_home)


def message():
    """The last message on the phone (modules/juno.ts, call_song): three phrases of the song, one to a subtitle, 7.4 seconds
    each. One piano and nothing else, until the bar that has been missing all year."""
    phrase = 7.4; e = phrase / (2 * EIGHTHS)
    s = Score(3 * phrase + 5)
    for k, cell in enumerate((0, 2, 3)):
        for at, note, length, much in phrased(tune(WHOLE)):
            if cell * 22 - 1 < at < (cell + 1) * 22 - 1:
                t = (at - cell * 22) * e + k * phrase + .5
                s.add(lp(play("piano", n(note), max(2.6, length * e + 1.6), .30 * (.6 + .4 * much), 0, 1.8), 2400), t, 0, -.06, -2)
    for at, note in ((phrase, "A2"), (phrase + 11 * e, "D3"), (2 * phrase, "A2")): s.add(lp(play("piano", n(note), 4.5, .2, 0, 2), 1500), at + .5, -7, .1, -2)
    home = 2 * phrase + 11 * e + .5                                # "home"
    for note in ("D2", "A2", "F3"): s.add(lp(play("piano", n(note), 7, .24, 0, 3), 1700), home, -5, 0, -1)
    for i, note in enumerate(("D3", "A3", "F4")): s.add(fade(bow(("celli", "violas", "violas")[i], n(note), 7.5, .3, i, 1.6), 2.2, 3), home, -9, -.2 + .2 * i, -1)
    x = fade(s.render(.6)[:round((3 * phrase + 5) * SR)], .01, 3)
    save(ROOMS / "story_message.ogg", master(x, -25, 1.2), 2, 4)


def finish(name, s, seconds, tail, target=-17, drive=3):
    x = master(fade(s.render(.6)[:round((seconds + tail) * SR)], .001, tail), target, drive)
    save(OUT / f"{name}.ogg", x, 2, 6)
    print(f"  {name}: {len(x) / SR:.2f}s", flush=True)


PIECES = {f.__name__: f for f in (menu, stingers, message, cue_intro, cue_blackout, *STORY)}
for wave, write in ((20, staged), (30, storm), (40, brought), (50, yours)):
    PIECES[f"cue_blackout_{wave}"] = partial(later_cue, f"blackout_{wave}", write)
for number, chapter in CHAPTERS.items():
    for part in (bed, drive, song, peak):
        PIECES[f"w{number}_{part.__name__}"] = partial(part, chapter, f"w{number}_{part.__name__}")
PIECES.update(dark_base=dark_base, dark_drive=dark_drive, w10_song=dark_song)


def run(name):
    PIECES[name]()
    return name


if __name__ == "__main__":
    wanted = [p for p in PIECES if not sys.argv[2:] or p in sys.argv[2:]]
    with ProcessPoolExecutor(4) as pool:
        for done in pool.map(run, wanted):
            print("rendered", done, flush=True)
