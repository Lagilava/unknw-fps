"""A voice that sings: Kokoro-82M speaks a few syllables, the WORLD vocoder holds and tunes them.

`python singer.py <kokoro dir>` renders the syllables once into <kokoro dir>/syllables.npz; after that
`sing()` needs neither Kokoro nor a GPU. Speech keeps its own breath and formants, so the result is a
person with an ordinary voice, not a choir patch: right for someone singing while others try to read.
"""
import sys
from functools import lru_cache
from pathlib import Path

import numpy as np

from audiolib import *

RATE = 24000
FRAME = .005
# What is said, and which of WORLD's frames hold the consonant is found from the energy.
SPOKEN = {"la": "Laah.", "da": "Dahh.", "loo": "Looo.", "oo": "Oooh.", "mm": "Mmmm.", "na": "Naah."}
VOICES = {"juno": {"af_sky": .5, "af_heart": .5}, "choir": {"bf_emma": .5, "am_michael": .5}}


def speak(folder):
    import pyworld as pw
    from kokoro_onnx import Kokoro
    tts = Kokoro(str(folder / "kokoro-v1.0.onnx"), str(folder / "voices-v1.0.bin"))
    out = {}
    for singer, blend in VOICES.items():
        style = sum(tts.get_voice_style(v) * w for v, w in blend.items())
        for name, text in SPOKEN.items():
            y, sr = tts.create(text, voice=style, speed=.6, lang="en-us")
            assert sr == RATE
            y = np.asarray(y, np.float64)
            f0, t = pw.harvest(y, RATE, f0_floor=70, f0_ceil=500, frame_period=FRAME * 1000)
            voiced = np.flatnonzero(f0 > 0)
            a, b = voiced[0], voiced[-1]
            sp, ap = pw.cheaptrick(y, f0, t, RATE), pw.d4c(y, f0, t, RATE)
            out[f"{singer}/{name}/sp"], out[f"{singer}/{name}/ap"] = sp[a:b].astype(np.float32), ap[a:b].astype(np.float32)
            print(singer, name, f"{(b - a) * FRAME:.2f}s", f"{np.median(f0[a:b]):.0f} Hz")
    np.savez_compressed(folder / "syllables.npz", **out)


@lru_cache(maxsize=1)
def syllables(folder):
    return dict(np.load(Path(folder) / "syllables.npz"))


def held(frames, count, consonant=16):
    """Stretch one syllable to `count` frames: the consonant as spoken, then its steady middle, back and forth."""
    head = frames[:min(consonant, count)]
    body = frames[consonant:max(consonant + 8, int(len(frames) * .62))]
    walk = np.concatenate([np.arange(len(body)), np.arange(len(body) - 2, 0, -1)])
    # Slowly, or the wobble of the loop is heard as a tremolo.
    index = walk[(np.arange(max(0, count - len(head))) * .35).astype(int) % len(walk)]
    return np.concatenate([head, body[index]])


def sing(folder, notes, seconds, voice="juno", breath=.25, vibrato=.22, glide=.045, formant=1.0, seed=1):
    """notes: [(start s, midi, length s, syllable)] to a stereo take of `seconds`. `formant` > 1 is a smaller head."""
    import pyworld as pw
    from scipy.ndimage import gaussian_filter1d
    from scipy.signal import resample_poly
    bank, rng = syllables(str(folder)), np.random.default_rng(seed)
    count = int(seconds / FRAME) + 1
    bins = bank[f"{voice}/la/sp"].shape[1]
    sp, ap = np.full((count, bins), 1e-12), np.ones((count, bins))
    pitch_line, loud = np.zeros(count), np.zeros(count)
    for start, midi, length, word in notes:
        a = int(start / FRAME)
        size = min(count - a, int(length / FRAME))
        if size < 4:
            continue
        s, p = held(bank[f"{voice}/{word}/sp"], size), held(bank[f"{voice}/{word}/ap"], size)
        if formant != 1:
            src = np.clip(np.arange(bins) / formant, 0, bins - 1)
            lo = src.astype(int)
            mix_ = (src - lo)[None]
            hi = np.minimum(lo + 1, bins - 1)
            s, p = s[:, lo] * (1 - mix_) + s[:, hi] * mix_, p[:, lo] * (1 - mix_) + p[:, hi] * mix_
        s = s / s.sum(1, keepdims=True).max()
        t = np.arange(size) * FRAME
        shape = np.minimum(1, t / .05) * np.minimum(1, (size - np.arange(size)) * FRAME / .09)
        sp[a:a + size] = s
        ap[a:a + size] = np.clip(p + breath * np.linspace(0, 1, bins)[None] ** .7, 0, 1)
        loud[a:a + size] = shape * (.8 + .2 * np.sin(np.pi * np.clip(t / length, 0, 1)))
        # Arrive from just below, waver only once a note is held.
        bend = -.45 * np.exp(-t / .05) + vibrato * np.clip((t - .35) / .5, 0, 1) * np.sin(2 * np.pi * 5.3 * t + rng.uniform(0, 6))
        pitch_line[a:a + size] = midi + bend + rng.normal(0, .05)
    sounding = pitch_line > 0
    if not sounding.any():
        return np.zeros((round(seconds * SR), 2), np.float32)
    line = np.interp(np.arange(count), np.flatnonzero(sounding), pitch_line[sounding])
    drift = gaussian_filter1d(rng.standard_normal(count), 30)
    line = gaussian_filter1d(line, glide / FRAME / 2) + drift / (np.abs(drift).max() + 1e-9) * .12
    f0 = 440 * 2 ** ((line - 69) / 12)
    y = pw.synthesize(f0.astype(np.float64), sp.astype(np.float64).copy(order="C"), ap.astype(np.float64).copy(order="C"), RATE, FRAME * 1000)
    y = resample_poly(y, SR, RATE)[:round(seconds * SR)]
    gain = np.interp(np.arange(len(y)) / SR, np.arange(count) * FRAME, gaussian_filter1d(loud, 2))
    y = y * gain
    y = np.pad(y, (0, round(seconds * SR) - len(y)))
    return np.repeat((y / (np.abs(y).max() + 1e-9) * .5)[:, None], 2, 1).astype(np.float32)


if __name__ == "__main__":
    speak(Path(sys.argv[1]))
