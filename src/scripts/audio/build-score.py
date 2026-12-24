"""Composes and renders the UNKNW score into assets/audio/music/*.ogg.

  python src/scripts/audio/build-score.py <sources> [piece ...]

A song, a building site and a grid: a wordless voice (singer.py), struck and bowed scaffolding, a
sampled orchestra (VSCO 2 Community Edition, CC0) and analogue-style synthesizers built here (unison
saws through a ladder filter, gated and pumped by the kick). Centred on D, eleven eighths to the bar.
The fight is scored by ten chapters, one per wave (see CHAPTERS); each is a set of loops that start
together, so the game can mix them by intensity. The two cutscene cues are written against the cut
list in CUTS below: if a cutscene is retimed in three_fps_game.ts, change it here and render again.
<sources> also needs `kokoro/`, prepared once with `python singer.py <sources>/kokoro`.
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
from singer import AGES, sing

SRC = Path(sys.argv[1])
SUNG = str(SRC / "sung")
VSCO = SRC / "vsco"
BANK = Path(__file__).resolve().parents[3] / "assets/audio/bank"
OUT = Path(__file__).resolve().parents[3] / "assets/audio/music"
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
# The song is Juno's: what the operator's sister was singing the evening they snapped at her. It is
# sung, by a voice, not played. It always breaks off a bar and a half before the end, in every wave, in
# the menu and when the run is lost, until wave 9, where she finishes it. In wave 10 the things in
# the dark sing it instead.
#
# The number is eleven, and it is only a rhythm (the story no longer uses it). Every bar has eleven
# eighths, 3+3+3+2, so the pulse always trips just before it comes round. No wave is in four.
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
# underneath. And each wave does something different to the song: first words (1), a riff (2), a jig
# round it (3), a canon with itself (4), four times as slow (5), always a step higher (6), call and
# reply (7), stuck like a record (8), whole (9), upside down and then not (10).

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


def robot(notes, seconds):
    """A choir of machines: a saw chord through three moving vowel formants."""
    x = sum(unison(hz(m), seconds + .5, 5, .12, .8, m) for m in notes) / len(notes) ** .5
    mouth = np.linspace(0, 1, 9)
    out = np.zeros_like(x)
    cut = np.array_split(np.arange(len(x)), len(mouth))
    for (f1, f2, f3), side in (((640, 1190, 2390), 0), ((300, 870, 2240), 1)):  # "ah" to "oo"
        voice = bp(x, f1 * .85, f1 * 1.15) + .6 * bp(x, f2 * .88, f2 * 1.12) + .3 * bp(x, f3 * .9, f3 * 1.1)
        blend = np.interp(np.arange(len(x)), [c[0] for c in cut], mouth if side else 1 - mouth)
        out += voice * blend[:, None].astype(np.float32)
    return fade(out * 1.6, .05, .45)


WORDS = ["la", "da", "loo", "la", "na", "oo"]


def sung(notes, eighth, seconds, manner="juno"):
    """The song in a voice. notes: [(eighth, note name, eighths)]."""
    part = []
    for k, (at, name, length) in enumerate(notes):
        m = n(name)
        word = {"hum": "mm", "choir": "oo"}.get(manner) or ("oo" if length >= 6 else WORDS[k % len(WORDS)])
        part.append((at * eighth, m, length * eighth * (.97 if length < 6 else .92), word))
    if manner == "choir":  # the ones in the dark: many, low, and not together
        x = np.zeros((round(seconds * SR), 2), np.float32)
        for k, (shift, late) in enumerate(((-12, 0), (-12, .06), (-24, .03), (0, .09), (-5, .05))):
            take = sing(SUNG, [(a + late, m + shift, d, w) for a, m, d, w in part], seconds, AGES[k % 4], k)
            x += take * np.array([1 - .16 * k, .36 + .16 * k], np.float32) * db([0, -1, -2, -7, -8][k])
        return level(x, -11)
    x = sing(SUNG, part, seconds)
    return level(fx(x, pb.HighpassFilter(170), pb.Compressor(-26, 3, 8, 120), pb.HighShelfFilter(5000, 3, .7)), -10)


@lru_cache(maxsize=200)
def chop(midi, seconds, word):
    """One syllable of hers, caught by the grid and played like a key."""
    x = sing(SUNG, [(0, midi, seconds, word)], seconds + .05)
    return fade(fx(x, pb.HighpassFilter(300), pb.Bitcrush(10), pb.Distortion(8), pb.HighShelfFilter(4000, 4, .7)) * .28, .001, .04)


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
    if name in ("juno", "hum", "choir"):
        line = phrased(notes)
        x = sung([(b, shifted(m, octave), d) for b, m, d, _loud in line], eighth, seconds, name)
        swell = np.interp(np.arange(len(x)) / SR / eighth, [b + d / 2 for b, _m, d, _loud in line], [loud for *_note, loud in line])
        x = x * db(-9 * (1 - swell))[:, None].astype(np.float32)
        s.add(x, start, gain - 1, 0, -5 if name != "choir" else 0)
        if name != "choir":  # her voice off the far walls: later, duller, to either side
            far = fx(x, pb.HighpassFilter(400), pb.LowpassFilter(2600))
            for k, g in ((3, -13), (6, -19)):
                s.add(far, start + k * eighth, gain + g, .8 * (-1) ** k, -4)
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
    strict = name in ("bell", "chop", "tube")  # the grid does not breathe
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
        elif name == "chop":
            for j in range(min(int(beats), 4)):  # stuttered as long as the note lasts
                echoed(s, chop(m, eighth * .9, ("da", "la")[j % 2]), at + j * eighth, gain - 3 * j, .3, -7, 3 * eighth, 1)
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
    "dark": dict(stomp="x.................x...", taiko="x.....o.....x.....o.o.", chain="............x...............................", plate="..........................................o.", tick="o.....................", kick="x....................."),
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
    "dark": [0, _, _, 0, _, _, 1, _, _, 0, _],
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
    1: dict(  # Low sun. Somebody hums; the scaffold answers. Nearly nothing else.
        e=.21, chords="Dm G C Am | Bb Gm Eb A", bed=[("tubes", "0..2..1..3.", .5), ("bowed",), ("pad", 250, 700)], kit="wake", bass=("held", 600, 5), engine="limp", peak=["brass", "tuba"],
        parts=[("D4:1 F4:1 A4:1 B4:8 -:11 | D4:1 F4:1 A4:1 B4:3 D5:5 -:11 | E4:1 G4:1 B4:1 C5:8 -:11 | A4:3 F4:3 E4:5 -:11", [("hum", 2, 0)],
                "-:11 D5:1 F5:1 A5:1 B5:8 | -:11 B5:3 A5:3 G5:5 | -:11 C6:3 G5:3 E5:5 | -:11 E5:3 C5:3 A4:5", [("piano", 1, 0), ("tube", -4, 0)]),
               ("D5:3 C5:3 Bb4:3 F4:2 G4:3 F4:6 -:2 | D5:3 Bb4:3 A4:3 G4:2 D4:9 -:2 | Eb5:3 D5:3 Bb4:3 G4:2 F4:3 G4:6 -:2 | A4:3 C#5:3 E5:3 C#5:2 A4:9 -:2", [("celli", 2, -1), ("piano", -3, 0), ("clarinet", 0, 0, "2 3"), ("bassoon", -2, -1, "2 3 under")]),
               (BROKEN, [("juno", 2, 0), ("piano", -1, 0), ("celli", -2, -1, "under"), ("oboe", -3, 0, "2 3 late")]),
               ("D5:3 C5:3 Bb4:3 D5:2 F5:6 -:2 Bb4:1 C5:1 D5:1 | G5:6 D5:3 Bb4:2 A4:3 G4:5 Bb4:1 D5:1 F5:1 | G5:6 Eb5:3 Bb4:2 D5:3 Eb5:6 -:2 | E5:6 C#5:3 A4:2 B4:3 C#5:3 E5:5", [("violins", 2, 0), ("violas", 0, 0, "under"), ("horns", 0, 0, "2 3")],
                HEADS, [("celli", 1, -1), ("tube", -3, 0)])]),
    2: dict(  # Showtime: the programme's own tune, too bright, and her voice sampled into it.
        e=.185, chords="Dm Em C F | Fm Db Ab A", bed=[("neon", "0230230231 3", 3000), ("pad", 500, 1700)], kit="show", bass=("show", 1500, 9), engine="run", peak=["gate", "brass"],
        parts=[("D4:1 F4:1 A4:1 B4:2 A4:1 -:1 B4:2 A4:2 D5:3 A4:3 F4:3 -:2 | E4:1 G4:1 B4:1 C5:2 B4:1 -:1 C5:2 B4:2 E5:3 B4:3 G4:3 -:2 | G4:1 C5:1 E5:1 D5:2 C5:1 -:1 D5:2 C5:2 G5:3 E5:3 C5:3 -:2 | F5:3 C5:3 A4:3 G4:2 A4:6 C5:3 E5:2", [("lead", 2, 0), ("bell", -1, 0), ("trumpet", 1, 0, "2 3")]),
               ("C5:3 Ab4:3 F4:3 G4:2 Ab4:6 C5:3 -:2 | Db5:3 Ab4:3 F4:3 Ab4:2 F5:6 Eb5:3 -:2 | Eb5:3 C5:3 Ab4:3 Bb4:2 C5:6 Eb5:3 -:2 | E5:3 C#5:3 A4:3 B4:2 C#5:9 -:2", [("trumpet", 2, 0, "0 1"), ("horns", 0, 0, "0 1 under"), ("violins", 2, 0, "2 3"), ("violas", 1, 0, "2 3 under"), ("lead", -5, 0)]),
               ("D4:1 F4:1 A4:1 B4:3 A4:3 E4:2 F4:3 D4:6 -:2 | E4:1 G4:1 A4:1 B4:3 D5:3 C5:2 A4:3 G4:6 -:2 | E4:1 G4:1 B4:1 C5:3 B4:3 G4:2 A4:3 F4:3 E4:3 D4:2 | F4:2 E4:1 C4:3 E4:3 A3:2 -:11", [("juno", 1, 0), ("chop", 0, 0, "1 2 3"), ("piano", -2, 1, "0 1"), ("clarinet", -3, 0, "2 3 under")]),
               ("C5:3 Ab4:3 F4:3 G4:2 Ab4:6 C5:3 Eb5:2 | F5:3 Db5:3 Ab4:3 Db5:2 F5:6 Eb5:3 F5:2 | Ab5:6 Eb5:3 C5:2 Bb4:3 C5:3 Eb5:3 G5:2 | A5:6 E5:3 C#5:2 B4:3 C#5:3 E5:5", [("violins", 2, 0), ("trumpet", 2, 0), ("horns", 1, 0, "under"), ("lead", -6, 0)],
                HEADS, [("bones", 1, -1), ("chop", -3, 0)])]),
    3: dict(  # Rain. Third floor: a bicycle wheel, a fiddle, a man everyone liked.
        e=.2, chords="Bo G Am F | Dm Dm C C", bed=[("bowed",), ("fifths",), ("tubes", "0.....2..1.", .35)], kit="wheel", bass=("wheel", 500, 5), engine="reel", peak=["war", "braam"],
        parts=[("D5:1 F5:1 A5:1 B5:2 A5:1 F5:2 E5:1 F5:2 D5:2 B4:1 D5:1 F5:1 E5:2 D5:1 B4:3 | D5:1 G5:1 A5:1 B5:2 D6:1 B5:2 A5:1 G5:2 D5:2 B4:1 D5:1 G5:1 F5:2 D5:1 G4:3 | E5:1 G5:1 B5:1 C6:2 B5:1 A5:2 G5:1 E5:2 A5:2 E5:1 C5:1 E5:1 D5:2 C5:1 A4:3 | F5:2 E5:1 C5:2 A4:1 C5:2 E5:1 D5:2 C5:3 A4:3 F4:3 G4:2", [("fiddle", 3, 0), ("bassoon", -2, -1, "2 3 under")]),
               ("A4:3 D5:3 F5:3 E5:2 D5:9 -:2 | F5:3 E5:3 D5:3 A4:2 D5:9 -:2 | G5:3 E5:3 D5:3 C5:2 E5:9 -:2 | C5:3 D5:3 E5:3 G4:2 A4:9 -:2", [("oboe", 2, 0, "0 1"), ("celli", 2, -1, "2 3"), ("fiddle", 0, 0, "2 3"), ("violas", -1, 0, "under")]),
               (BROKEN, [("juno", 2, 0), ("celli", -1, -1, "under")],
                "D5:1 F5:1 A5:1 B5:2 A5:1 F5:2 E5:1 F5:2 D5:2 B4:1 D5:1 F5:1 E5:2 D5:1 B4:3 | D5:1 G5:1 A5:1 B5:2 D6:1 B5:2 A5:1 G5:2 D5:2 B4:1 D5:1 G5:1 F5:2 D5:1 G4:3 | E5:1 G5:1 B5:1 C6:2 B5:1 A5:2 G5:1 E5:2 A5:2 E5:1 C5:1 E5:1 D5:2 C5:1 A4:3 | F5:2 E5:1 C5:2 A4:1 C5:2 E5:1 D5:2 -:11", [("fiddle", -4, 0)]),
               ("A4:3 D5:3 F5:3 E5:2 A5:9 G5:2 | F5:3 E5:3 D5:3 A4:2 D5:6 E5:3 F5:2 | G5:6 E5:3 D5:2 C5:3 E5:6 G5:2 | E5:3 D5:3 C5:3 D5:2 E5:9 -:2", [("violins", 2, 0), ("whistle", 0, 0), ("horns", 1, 0, "under"), ("fiddle", 0, 0)],
                HEADS, [("celli", 1, -1), ("bones", -1, -1)])]),
    4: dict(  # Live on the feed. The fastest of the ten, and the most machine.
        e=.165, chords="Dm G C Am | Bbm Gb Db A", bed=[("neon", "0312031203 2", 4200), ("chops", "x..x....x..")], kit="feed", bass=("feed", 2100, 12), engine="run", peak=["gate", "stabs"],
        parts=[("D4:1 F4:1 A4:1 B4:1 D5:2 A4:1 F4:1 A4:1 B4:2 D5:1 F5:1 A5:1 G5:3 F5:3 D5:2 | D4:1 G4:1 A4:1 B4:1 D5:2 B4:1 G4:1 B4:1 D5:2 G5:1 A5:1 B5:1 A5:3 G5:3 D5:2 | E4:1 G4:1 B4:1 C5:1 E5:2 C5:1 G4:1 C5:1 D5:2 E5:1 G5:1 B5:1 C6:3 G5:3 E5:2 | E5:3 C5:3 A4:3 B4:2 C5:3 E5:3 A5:5", [("lead", 3, 0), ("trumpet", 0, 0, "2 3")]),
               ("F5:6 Db5:3 Bb4:2 C5:3 Db5:6 -:2 | Gb5:6 Db5:3 Bb4:2 Ab4:3 Bb4:6 -:2 | F5:6 Db5:3 Ab4:2 Bb4:3 Ab4:6 -:2 | E5:6 C#5:3 A4:2 B4:3 C#5:6 -:2", [("violins", 2, 0), ("violas", 0, 0, "under"), ("horns", 2, 0, "2 3"), ("lead", -5, 0, "0 1")]),
               (BROKEN, [("juno", 2, 0), ("grit", -7, 0, "2 3"), ("chop", -2, 1, "late"), ("violins", -3, 1, "late"), ("bones", 0, -1, "later")]),
               ("F5:6 Db5:3 Bb4:2 C5:3 Db5:3 F5:3 Ab5:2 | Gb5:6 Db5:3 Bb4:2 Ab4:3 Bb4:3 Db5:3 Gb5:2 | F5:6 Db5:3 Ab4:2 Bb4:3 Db5:3 F5:3 Ab5:2 | A5:6 E5:3 C#5:2 B4:3 C#5:3 E5:5", [("violins", 3, 0), ("trumpet", 1, 0), ("horns", 1, 0, "under"), ("grit", -6, 0)],
                HEADS, [("bones", 2, -1), ("lead", -5, 1)])]),
    5: dict(  # Dust. A street that repeats, at half the speed of thought. Slow brass, far apart.
        e=.27, chords="Dm Em Am F | Ebm Ebm Db A", bed=[("bowed",), ("pad", 160, 520), ("choir",)], kit="dust", bass=("dust", 700, 11), engine="limp", peak=["braam", "trem"],
        parts=[("D4:3 F4:3 A4:5 B4:11 | B4:3 A4:3 E4:5 G4:11 | E4:3 G4:3 B4:5 C5:11 | C5:3 A4:3 E4:5 F4:11", [("horns", 2, 0), ("bassoon", 0, -1, "under"), ("celli", 0, -1, "2 3")]),
               ("Bb4:9 Gb4:2 Eb4:11 | Gb4:9 Bb4:2 Eb5:11 | F5:9 Db5:2 Ab4:11 | E5:9 C#5:2 A4:11", [("oboe", 1, 0, "0 1"), ("violins", 1, 0, "2 3"), ("violas", 1, 0, "under"), ("celli", 1, -1, "2 3")]),
               ("D4:1 F4:1 A4:1 B4:3 A4:3 E4:2 F4:3 D4:6 -:2 | E4:1 G4:1 A4:1 B4:3 D5:3 C5:2 A4:3 G4:6 -:2 | E4:1 G4:1 B4:1 C5:3 B4:3 G4:2 A4:3 F4:3 E4:3 D4:2 | F4:2 E4:1 C4:3 E4:3 A3:2 -:11", [("hum", 2, 0), ("piano", -2, 1, "late"), ("bell", 0, 1, "later")]),
               ("Bb4:9 Gb4:2 Eb4:11 | Gb4:9 Bb4:2 Eb5:9 Gb5:2 | Ab5:9 F5:2 Db5:9 F5:2 | A5:9 E5:2 C#5:11", [("violins", 2, 0), ("horns", 2, 0), ("bones", 1, -1, "under"), ("organ", -5, 0)],
                HEADS, [("celli", 2, -1), ("trumpet", 0, 0)])]),
    6: dict(  # Clear night. Everything climbs and nothing arrives.
        e=.195, chords="Dm G C Am | Ebm Fm Gm A", bed=[("tubes", "01212321232", .6), ("shepard",), ("pad", 300, 1300)], kit="climb", bass=("climb", 1000, 8), engine="climb", peak=["trem", "braam"],
        parts=[("D4:1 F4:1 A4:1 B4:8 F4:1 A4:1 B4:1 D5:8 | G4:1 B4:1 D5:1 E5:8 A4:1 B4:1 D5:1 G5:8 | C5:1 E5:1 G5:1 A5:8 E5:1 G5:1 A5:1 C6:8 | C5:1 E5:1 G5:1 B5:8 A5:3 G5:3 E5:5", [("violas", 2, 0, "0 1"), ("violins", 2, 0, "2 3"), ("harp", 1, 0), ("clarinet", -2, 0, "under")]),
               ("Bb4:3 Eb5:3 Gb5:3 F5:2 Eb5:11 | C5:3 F5:3 Ab5:3 G5:2 F5:11 | D5:3 G5:3 Bb5:3 A5:2 G5:11 | E5:3 A5:3 C#6:3 B5:2 A5:11", [("oboe", 1, 0, "0 1"), ("violins", 2, 0, "2 3"), ("celli", 1, -1), ("violas", 0, 0, "2 3 under")]),
               (BROKEN, [("juno", 2, 0), ("piano", -2, 1), ("violins", -2, 1, "late"), ("celli", -2, -1, "under")]),
               ("Bb4:3 Eb5:3 Gb5:3 F5:2 Eb5:3 Gb5:3 Bb5:5 | C5:3 F5:3 Ab5:3 G5:2 F5:3 Ab5:3 C6:5 | D5:3 G5:3 Bb5:3 A5:2 G5:3 Bb5:3 D6:5 | E5:3 A5:3 C#6:3 B5:2 C#6:3 D6:3 E6:5", [("violins", 3, 0), ("violas", 1, 0, "under"), ("trumpet", 1, -1, "2 3"), ("lead", -7, 0)],
                HEADS, [("horns", 2, 0), ("bones", 0, -1)])]),
    7: dict(  # Storm. A call goes out across the yard, and something answers.
        e=.18, chords="Bo G Am F | Gm Bbm Gm A", bed=[("fifths",), ("bowed",), ("neon", "0..2..3..2.", 1500)], kit="hunt", bass=("hunt", 1300, 11), engine="stab", peak=["war", "brass"],
        parts=[("D5:1 F5:1 A5:1 B5:8 -:11 | D5:1 G5:1 A5:1 B5:3 D6:5 -:11 | E5:1 G5:1 B5:1 C6:8 -:11 | A5:1 G5:1 F5:1 E5:3 C5:5 -:11", [("whistle", 5, 0)],
                "-:11 F4:1 D4:1 B3:9 | -:11 D4:1 B3:1 G3:9 | -:11 E4:1 C4:1 A3:9 | -:11 C4:1 A3:1 F3:9", [("choir", 1, 0), ("bones", 0, 0), ("horns", 0, 0, "2 3")]),
               ("Bb4:3 D5:3 G5:3 F5:2 D5:9 -:2 | Db5:3 F5:3 Bb5:3 Ab5:2 F5:9 -:2 | D5:3 G5:3 Bb5:3 A5:2 G5:9 -:2 | E5:3 C#5:3 A4:3 B4:2 C#5:9 -:2", [("celli", 2, -1), ("fiddle", 2, 0, "0 1"), ("violins", 2, 0, "2 3"), ("violas", 0, 0, "under")]),
               (BROKEN, [("bones", 2, -1), ("horns", 1, 0), ("whistle", 0, 1, "late"), ("juno", 0, 0, "2 3")]),
               ("Bb4:3 D5:3 G5:3 A5:2 Bb5:6 A5:3 G5:2 | Db5:3 F5:3 Bb5:3 Ab5:2 F5:6 Ab5:3 Bb5:2 | D5:3 G5:3 Bb5:3 A5:2 G5:3 Bb5:3 D6:5 | C#6:3 A5:3 E5:3 G5:2 A5:9 -:2", [("violins", 3, 0), ("trumpet", 1, -1), ("horns", 1, 0, "under"), ("grit", -8, 0)],
                HEADS, [("bones", 2, -1), ("choir", -4, 0)])]),
    8: dict(  # Ash. The grid is breaking up and so is she: her voice in pieces over a failing machine.
        e=.172, chords="Dm G C F | Fm Db Abm A", bed=[("neon", "03 13 23 30", 5200), ("chops", "xx.x.xx..xx"), ("pad", 700, 2400)], kit="break", bass=("break", 2400, 16), engine="run", peak=["robot", "stabs"],
        parts=[("D5:1 F5:1 D5:1 F5:1 D5:1 F5:1 A5:2 -:3 A5:1 F5:1 A5:1 B5:2 -:1 B5:1 B5:1 A5:3 | D5:1 G5:1 D5:1 G5:1 B5:4 -:3 B5:1 G5:1 B5:1 D6:2 -:1 D6:1 D6:1 B5:3 | E5:1 G5:1 E5:1 G5:1 B5:1 G5:1 C6:2 -:3 C6:1 B5:1 G5:1 E5:2 -:1 E5:1 E5:1 D5:3 | F5:2 E5:1 C5:2 C5:1 C5:1 C5:1 -:3 C5:3 E5:3 A5:5", [("grit", 1, 0), ("piano", 0, 0), ("chop", -4, 0, "2 3")]),
               ("Ab5:6 F5:3 C5:2 Eb5:3 F5:6 -:2 | F5:6 Db5:3 Ab4:2 C5:3 Db5:6 -:2 | Eb5:6 B4:3 Ab4:2 Bb4:3 B4:6 -:2 | E5:6 C#5:3 A4:2 B4:3 C#5:6 -:2", [("oboe", 1, 0, "0 1"), ("horns", 2, -1), ("violins", 2, 0, "2 3"), ("grit", -8, 0)]),
               (BROKEN, [("juno", 2, 0), ("chop", 0, 0, "late"), ("celli", 0, -1, "under"), ("grit", -8, -1, "2 3")]),
               ("Ab5:6 F5:3 C5:2 Eb5:3 F5:3 Ab5:3 C6:2 | Db6:6 Ab5:3 F5:2 Eb5:3 F5:3 Ab5:5 | B5:6 Ab5:3 Eb5:2 Bb5:3 B5:3 Ab5:5 | A5:6 E5:3 C#5:2 B4:3 C#5:3 E5:5", [("violins", 3, 0), ("trumpet", 2, -1), ("horns", 1, 0, "under"), ("grit", -6, 0)],
                HEADS, [("bones", 2, -1), ("chop", -3, 0)])]),
    9: dict(  # Fog, and through it the whole song. She gets to the end.
        e=.2, chords="Dm G C Am/Dm | Bb C F/Dm A", bed=[("tubes", "0230230 2332", .6), ("neon", "02302302332", 2200), ("pad", 500, 2000)], kit="all", bass=("climb", 1700, 11), engine="run", peak=["choirwall", "tuba", "braam"],
        parts=[(WHOLE, [("juno", 3, 0), ("piano", 0, 0), ("celli", -3, -1, "2 3 under")]),
               ("D5:3 F5:3 Bb5:3 A5:2 F5:9 -:2 | E5:3 G5:3 C6:3 Bb5:2 G5:9 -:2 | A5:3 C6:3 A5:3 F5:2 D5:9 -:2 | C#5:3 E5:3 A5:3 G5:2 E5:9 -:2", [("violins", 2, 0), ("horns", 2, -1), ("violas", 0, 0, "under"), ("trumpet", 1, 0, "2 3")]),
               (WHOLE, [("juno", 3, 0), ("horns", 2, 0), ("bones", 0, -1, "under"), ("violins", 0, 1, "0 1 2 late"), ("violins", 1, 1, "3"), ("piano", -2, 1)]),
               ("D5:3 F5:3 Bb5:3 A5:2 F5:6 A5:3 Bb5:2 | C6:6 G5:3 E5:2 Bb5:3 A5:3 G5:5 | A5:3 C6:3 A5:3 F5:2 D5:3 F5:3 A5:5 | C#6:6 A5:3 E5:2 G5:3 A5:3 C#6:5", [("violins", 3, 0), ("trumpet", 2, -1), ("horns", 2, 0, "under"), ("celli", 1, -1), ("juno", 1, -1), ("lead", -6, 0)],
                HEADS, [("bones", 2, -1), ("tube", -1, 0)])]),
    10: dict(  # The power is out. They know the song too.
        e=.24, chords="Dm Bo C Am | Bbm Gb Ebm A", bed=[("bowed",), ("choir",), ("pad", 120, 380), ("trem",)], kit="dark", bass=("dark", 900, 12), engine="stab", peak=[],
        parts=[("A4:1 F4:1 D4:1 C#4:3 D4:3 G4:2 F4:3 A4:6 -:2 | B4:1 F4:1 D4:1 C4:3 B3:3 D4:2 F4:3 B4:6 -:2 | G4:1 E4:1 C4:1 B3:3 C4:3 E4:2 D4:3 E4:3 G4:3 C5:2 | B4:2 C5:1 E5:3 C5:3 A4:2 -:11", [("choir", 5, 0), ("bassoon", -5, -1)]),
               ("Db5:6 Bb4:3 F4:2 Gb4:9 -:2 | Db5:6 Bb4:3 Gb4:2 F4:9 -:2 | Bb4:6 Gb4:3 Eb4:2 F4:9 -:2 | E4:6 A4:3 C#5:2 A4:9 -:2", [("celli", 2, -1), ("clarinet", 0, -1, "0 1"), ("horns", 1, -1, "2 3"), ("violas", -1, 0, "under")]),
               (BROKEN, [("choir", 6, 0), ("juno", -5, 0), ("piano", -3, 1, "late"), ("celli", -2, -1, "later")]),
               ("Db5:6 Bb4:3 F4:2 Gb4:3 Bb4:3 Db5:5 | Gb5:6 Db5:3 Bb4:2 F4:3 Gb4:3 Bb4:5 | Eb5:6 Bb4:3 Gb4:2 F4:3 Gb4:3 Bb4:5 | E5:6 C#5:3 A4:2 C#5:9 -:2", [("violins", 2, 0), ("bones", 2, -1), ("horns", 1, 0, "under")],
                HEADS, [("choir", 0, 0), ("trumpet", 0, 0)])]),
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
        elif layer == "trem":
            for i, at, length, root, chord in held_chords(c):
                s.add(play("violins_trem", voiced(chord, n("D5"))[1], length, .3, i, 1.2), at, -11, .5, -2)
                s.add(play("celli_trem", near(root, n("D2")), length, .5, i, .8), at, -4, -.3)
        elif layer == "choir":
            for i, at, length, root, chord in held_chords(c):
                for j, m in enumerate(voiced(chord, n("D3"))[:3]):
                    x = sing(SUNG, [(0, m, length + .6, "oo")], length + 1, AGES[j], i)
                    s.add(fade(x, 1.0, 1.2), at, -17, -.6 + .6 * j, -2)
        elif layer == "chops":
            for bar, at, root, chord in harmony(c):
                tones = rungs(chord, n("D4"))
                for k, soft in steps(args[0]):
                    s.add(chop(tones[(k + bar) % 4], e * .85, ("da", "la", "na")[k % 3]), at + k * e, -12, .6 * (-1) ** k, -7, True)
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
        if "robot" in parts and bar % 2 == 0:
            s.add(robot([m + 12 for m in close], 2 * bar_length), at, -4, 0, -5, True)
            for m in (near(root, n("D2")), *(m + 12 for m in close)):
                s.add(play("organ", m, 2 * bar_length, .8, 0, .5), at, -7, 0, -5)
        if "choirwall" in parts:
            for j, m in enumerate(close):
                s.add(play("violins_trem", m + 12, bar_length, .8, bar, .5), at, -5, -.4 + .4 * j, -6)
                x = sing(SUNG, [(0, m, bar_length, "la")], bar_length + .3, AGES[j], bar)
                s.add(x, at, -13, .5 - .5 * j, -3)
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


# --- Menu ----------------------------------------------------------------------------------

def menu():
    """Before anyone goes in: the tubes in the wind, a pad, and somebody humming who does not know you can hear."""
    c = dict(CHAPTERS[1], e=.29)
    e = c["e"]
    s = Score(BARS * EIGHTHS * e)
    shape = pattern("0..2..1..3.")
    for bar, at, root, chord in harmony(c):
        tones = rungs(chord, n("D4"))
        for k, step in enumerate(shape):
            if step is not None:
                s.add(tube(tones[step], .3, (k + bar) % 3), at + k * e, -10 - 2 * (k % 2), .6 * np.sin(k + bar), -1)
        for k in range(2 * EIGHTHS):
            swell = .5 + .5 * np.sin((bar + k / 22) / 8 * 2 * np.pi)
            s.add(_pluck(tones[k % 4] + 12, .5, round((400 + 1700 * swell) / 50) * 50, k % 4), at + k * e / 2, -31 + 5 * swell, .7 * np.sin(k * .55), -2, True)
    for i, at, length, root, chord in held_chords(c):
        s.add(pad(voiced(chord, n("A2")), length, 260, 900 if i % 2 else 600, 1.6, 1.8), at, -12, 0, -4, True)
        s.add(play("bass", near(root, n("E1")), length, .3, i, 1.2), at, -3)
        s.add(bowed(near(root, n("D3")), round(length + 1.5, 3)), at, -7, .4, -2)
    voice(s, "hum", tune(BROKEN), e, 0, 1, 0)
    voice(s, "celli", tune(c["parts"][1][0]), e, 8 * EIGHTHS * e, 0, -1)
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
        """The song's first four notes, by everything heavy; the fourth is the one nobody expects."""
        e = .17
        for k in range(4):
            s.add(tube(n(["D5", "F5", "A5", "D6"][k]), 1, k % 3), k * .15, -4 + k, -.5 + .3 * k, -4)
        hit(s, .6)
        for k, (at, m, d) in enumerate(((0, "D3", 1), (1, "F3", 1), (2, "A3", 1), (3, "B3", 5))):
            for sec, up, g in (("horns", 12, 2), ("bones", 0, 1), ("celli", 0, 0)):
                s.add(play(sec, n(m) + up, d * e, 1, k, .5 if d > 1 else .1), .6 + at * e, g, -.2 + .2 * k, -5)
            s.add(bass_note(n(m) - 24, d * e * .9, 1500), .6 + at * e, -7, 0, -14, True)
        s.add(sung([(3, "B4", 5)], e, 2.2, "choir"), .6, -10, 0, -2)
        hit(s, .6 + 3 * e, 0, False)
        s.add(braam(n("D1"), 1.5), .6 + 3 * e, -4, 0, -6)
        s.add(site("plate", 1), .6 + 6 * e, -4, .3, -4)
        s.add(site("plate", 2), .6 + 9 * e, -4, -.3, -4)

    def wave_clear(s):
        """The second line of it, hummed, over warm brass. A breath, not a fanfare."""
        e = .24
        for k, (at, chord, d) in enumerate(((0, "G", 6), (6, "Dm", 11))):
            tutti(s, at * e, chord, d * e, .5, -7 + k)
        s.add(sung([(0, "D4", 1), (1, "F4", 1), (2, "A4", 1), (3, "B4", 3), (6, "D5", 3), (9, "C5", 2), (11, "A4", 6)], e, 4.6), 0, -7, 0, -4)
        for k, (at, m) in enumerate(((0, "D5"), (3, "B5"), (6, "D6"), (9, "C6"), (11, "A5"))):
            s.add(tube(n(m), .5, k % 3), at * e, -5, .4 * (-1) ** k, -2)
        s.add(drum("Percussion/Timpani/Timpani1_Hit_v3_rr1_Sum.wav", -3.43), 6 * e, 0, 0, -5)

    def fail(s):
        """She sings the last line and stops where she always stops. The clock goes on, then it does not."""
        hit(s, 0, 0)
        s.add(braam(n("D1"), 3.2), 0, -4, 0, -5)
        e = .33
        s.add(sung([(0, "F4", 2), (2, "E4", 1), (3, "C4", 3), (6, "E4", 3), (9, "A3", 2)], e, 4.4), 2.2, -4, 0, -2)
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
        s.add(sung([(a, shifted(m, 1), d) for a, m, d in line], e, 5), 2.4, -5, 0, -4)
        for k, (at, m, d) in enumerate(line):
            s.add(play("horns", n(m), d * e, 1, k, .5), 2.4 + at * e, 3, -.2, -4)
            s.add(tube(n(m) + 24, .8, k % 3), 2.4 + at * e, -5, .3, -3)

    stinger("sting_wave", wave_start, 3.4, -17)
    stinger("sting_clear", wave_clear, 4.6, -18, 2.4)
    stinger("sting_fail", fail, 7.5, -19, 2.5)
    stinger("sting_grid", grid, 7.6, -17, 2.6)


# --- Cutscene cues ----------------------------------------------------------------------------

OSTINATO = [0, 0, 7, 0, 0, 7, 0, 0, 12, 0, 0, 7, 0, 12, 10, 7]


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
    tutti(s, c["reveal"], "Dm", c["land"] - c["reveal"] - .1, 1, 0)
    # The first four notes of the song (see JUNO), as a statement. The last is a wrong note until you know it.
    for k, m in enumerate(("D4", "F4", "A4", "B4")):
        s.add(play("horns", n(m), (.17, .17, .17, .8)[k], 1, k, .15 if k < 3 else .3), c["reveal"] + .19 * k, 5, -.2, -4)
        s.add(tube(n(m) + 12, 1, k % 3), c["reveal"] + .19 * k, -1, .3, -4)
    # The landscape: one long take over the city, so one long line over it, and room around it. Horns and high
    # strings have the song, broad and unhurried; harp and a soft synth turn underneath like slow wheels.
    e, start = .33, c["land"] + .1
    s.add(pad([n("D2"), n("A2"), n("D3"), n("E3")], c["rez"][0] - c["land"] - .2, 600, 2600, .5, .4, 9), c["land"], -9, 0, -3, True)
    for at, name, d in ((0, "D4", 1), (1, "F4", 1), (2, "A4", 1), (3, "B4", 3), (6, "A4", 3), (9, "E4", 3.6)):
        s.add(bow("horns", n(name), d * e, .55 + .05 * min(at, 6), at, .4), start + at * e, 3, -.2, -2)
        s.add(bow("violins", n(name) + 12, d * e, .5, at, .4), start + at * e, -2, .3, -1)
        s.add(bow("celli", n(name) - 12, d * e, .5, at, .4), start + at * e, -1, -.3, -3)
    for bar, chord in enumerate((("D3", "A3", "D4", "F4", "A4", "D5"), ("G3", "B3", "D4", "G4", "B4", "D5"), ("A3", "C4", "E4", "A4", "C5", "E5"))):
        for k, m in enumerate(chord):
            at = start + (3 * bar + (k + 1) * .5) * e + (.15 if bar else 0)
            s.add(play("harp", n(m), 1.4, .45, k % 2, .6), at, -2, .35, -3)
            s.add(pluck(n(m) + 12, .5, 2200, k), at + .5 * e, -21, -.5, -3, True)
    # Then the grid interrupts. Each Warden is struck, drawn, and made solid; the song does not get its last note.
    swell_into(s, c["rez"][0], .9, -9)
    for k, (struck, solid) in enumerate(zip(c["rez"], c["solid"])):
        s.add(synth_kick(1.2), struck + .1, -3, 0, None)
        s.add(play("violins_trem", n(("Ab5", "D5")[k]), solid - struck, .6, k, .05), struck, -8, .3 - .6 * k, -4)
        run_up(s, struck + .15, solid, [n(x) + 12 * k for x in ("D3", "Ab3", "D4", "F4", "Ab4", "B4")], -13, 5000, 32)
        hit(s, solid, -4 + 4 * k, k == 1)
        for j, m in enumerate((("D3", "Ab3", "D4"), ("D3", "Ab3", "F4"))[k]):
            s.add(play("bones_stac" if j < 2 else "horns_stac", n(m), .4, 1, j + k), solid, 2 + k, -.2 + .2 * j, -4)
    s.add(play("celli_trem", n("D2"), c["wardens"] - c["rez"][0] - .1, .7, 0, .1), c["rez"][0], -3, -.2, -5)
    swell_into(s, c["wardens"], 1.1, -4)
    # The Wardens float in: they have no legs, so nothing in the music may sound like a footfall. One braam,
    # then a low machine pulse too fast to be a step, over basses that climb and never land.
    s.add(braam(n("D1"), 1.7), c["wardens"], -2, 0, -6)
    glide, pulse = c["teleport"] - c["wardens"], .1
    for k in range(int(glide / pulse)):
        near, accent = k * pulse / glide, k % 11 in (0, 3, 6, 9)
        s.add(bass_note(n("D1") + (near > .66), pulse * .9, 260 + 700 * near, .6 + .4 * accent, 6), c["wardens"] + k * pulse, -15 + 5 * near + 2 * accent, 0, -14, True)
    s.add(pad([n("D2"), n("Ab2"), n("Eb3")], glide - .3, 200, 1500, 1.2, .25, 5), c["wardens"], -8, 0, -5, True)
    s.add(play("celli_trem", n("D2"), glide - .2, .8, 1, .15), c["wardens"] + .2, -2, -.3, -5)
    s.add(play("violins_trem", n("Eb5"), c["teleport"] - c["wardens"] - .2, .6, 0, .15), c["wardens"] + .2, -9, .3, -4)
    # The column comes down: strings climb with it, everything stops when the operator lands.
    for k, m in enumerate(("D3", "F3", "Ab3", "B3", "D4", "F4", "Ab4", "B4")):
        s.add(play("violas_spic" if k < 4 else "violins_spic", n(m), .15, .7 + .03 * k, k), c["strike"] - .4 + k * (c["arrive"] - c["strike"] + .3) / 8, -4 + k * .5, -.4 + .1 * k, -5)
    run_up(s, c["teleport"], c["arrive"], [n("D4"), n("F4"), n("Ab4"), n("B4")], -17, 5000, 32)
    swell_into(s, c["arrive"], 1.3, -4)
    hit(s, c["arrive"], 0)
    for k, m in enumerate((n("D5"), n("A5"), n("E6"))):
        s.add(play("violins", m if m < n("F6") else m - 12, 1.1, .35, k, .4), c["arrive"] + .05, -7 - k, -.4 + .4 * k, -2)
    s.add(pad([n("D3"), n("A3"), n("E4")], c["sun"] - c["arrive"] - .14, 2400, 500, .01, .2), c["arrive"], -11, 0, -4, True)
    # The operator stands up in the quiet, and she is there for four notes.
    s.add(sung([(0, "D4", 1), (1, "F4", 1), (2, "A4", 1), (3, "B4", 3)], .19, 1.4), c["arrive"] + .12, -5, 0, -2)
    # The Wardens out of the sun: low brass answers with the theme.
    s.add(braam(n("Bb0") + 12, c["overhead"] - c["sun"] - .4, .8), c["sun"], -3, 0, -6)
    for k, (dt, m, d) in enumerate(((0, "D3", 1.1), (1.1, "F3", .55), (1.65, "A3", .55), (2.2, "Bb3", .95))):
        s.add(play("bones", n(m), d, 1, k, .15), c["sun"] + dt, 3, .2, -5)
        s.add(play("horns", n(m), d, 1, k, .15), c["sun"] + dt, 2, -.2, -5)
    s.add(pad([n("Bb1"), n("F2"), n("D3")], c["overhead"] - c["sun"] - .3, 250, 1800, .8, .25, 7), c["sun"], -8, 0, -4, True)
    # Overhead: the race for the gun. The combat pulse starts here, already in tempo with the wave.
    length, steps = c["settle"] - c["overhead"], 22
    step = length / steps
    for k in range(steps):
        t, m = c["overhead"] + k * step, n("D2") + OSTINATO[k % 16]
        s.add(play("celli_spic", m, .12, .6 + .4 * k / steps, k), t, -1 + k * .15, -.3, -7)
        s.add(play("violas_spic", m + 12, .12, .6 + .4 * k / steps, k), t, -2 + k * .15, .3, -7)
        s.add(bass_note(m - 12, step * .85, 500 + 65 * k, 1), t, -11 + k * .18, 0, -16, True)
    for t, g in ((c["overhead"], -1), (c["grab"], 2)):
        hit(s, t, g, t == c["grab"])
    for k, m in enumerate(("D3", "A3", "D4")):
        s.add(play("bones_stac" if k < 2 else "horns_stac", n(m), .3, 1, k), c["grab"], 3, -.2 + .2 * k, -5)
    for k in range(6):
        s.add(drum(f"Percussion/Snare2-HitSN_v7_rr{k % 2 + 1}_Sum.wav"), c["dive"] - .25 + k * .092, -12 + 2 * k, 0, -8)
    swell_into(s, c["settle"], 1.1, -3)
    hit(s, c["settle"], 1)
    tutti(s, c["settle"], "Dm", c["end"] - c["settle"] - .1, 1, 0)
    finish("cue_intro", s, c["end"] + .3, 2.6)


def cue_blackout():
    c = CUTS["blackout"]
    s = Score(c["end"] + .2, 2.4)
    # Last light: the theme, warm and small.
    s.add(pad([n("Bb2"), n("F3"), n("A3"), n("D4")], c["close"] - c["wide"], 500, 1500, .5, .3), c["wide"], -10, 0, -4, True)
    evening = [(0, "D4", 1), (1, "F4", 1), (2, "A4", 1), (3, "B4", 3), (6, "A4", 3), (9, "E4", 5)]
    s.add(sung(evening, .27, 3.8, "hum"), c["wide"], -4, 0, -2)
    for k, (at, m, d) in enumerate(evening):
        s.add(play("celli", n(m) - 12, d * .27, .5, k, .3), c["wide"] + at * .27, -1, -.2, -3)
    for k in range(int((c["close"] - c["wide"]) / (BEAT / 4))):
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
    s.add(braam(n("D1"), 3.1), c["sun"], 1, 0, -5)
    for k, m in enumerate(("D4", "F4", "Ab4", "D5")):
        s.add(play("horns", n(m) if n(m) <= n("Bb4") else n(m) - 12, c["floor"] - c["sun"] - .5, 1, k, .4), c["sun"] + .12 * k, 1, -.4 + .25 * k, -4)
        s.add(play("violins_trem", n(m) + 12, c["floor"] - c["sun"] - .3, .8, k, .3), c["sun"], -6, .4 - .25 * k, -4)
    s.add(drum(f"{CYM}/Gong/gong_hit_ff.wav", -4, -16), c["sun"], -2, 0, -4)
    # They have been listening. The same four notes, from above, by something with many mouths.
    s.add(sung([(0, "D4", 1), (1, "F4", 1), (2, "A4", 1), (3, "B4", 8)], .27, 3.3, "choir"), c["sun"] + .2, -2, 0, -1)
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


PIECES = {f.__name__: f for f in (menu, stingers, cue_intro, cue_blackout)}
for number, chapter in CHAPTERS.items():
    for part in (bed, drive, song, peak):
        # The blackout keeps its two stems under their own names; it has no peak, it is one.
        stem = {"bed": "dark_base", "drive": "dark_drive"}.get(part.__name__) if number == 10 else None
        if number < 10 or part is not peak:
            PIECES[stem or f"w{number}_{part.__name__}"] = partial(part, chapter, stem or f"w{number}_{part.__name__}")


def run(name):
    PIECES[name]()
    return name


if __name__ == "__main__":
    wanted = [p for p in PIECES if not sys.argv[2:] or p in sys.argv[2:]]
    with ProcessPoolExecutor(4) as pool:
        for done in pool.map(run, wanted):
            print("rendered", done, flush=True)
