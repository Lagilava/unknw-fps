"""Shared DSP helpers for the offline audio build (build-sfx.py, build-score.py, build-vo.py).

Mastering runs on Spotify's pedalboard (JUCE), reverbs on impulse responses simulated
with pyroomacoustics, and files are written as Ogg Vorbis through ffmpeg.
"""
import subprocess
from functools import lru_cache
from pathlib import Path

import numpy as np
import pedalboard as pb
from scipy.signal import butter, fftconvolve, sosfilt, sosfiltfilt

SR = 48000


def db(value):
    return 10 ** (value / 20)


@lru_cache(maxsize=400)
def _decode(path):
    raw = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", path, "-f", "f32le", "-ac", "2", "-ar", str(SR), "-"],
        capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).reshape(-1, 2).copy()


def load(path, start=0.0, end=None):
    """Stereo float32 at 48 kHz, optionally cut to [start, end) seconds."""
    x = _decode(str(path))
    return x[int(start * SR):None if end is None else int(end * SR)].copy()


def silence(seconds):
    return np.zeros((int(seconds * SR), 2), np.float32)


def fade(x, fade_in=0.0, fade_out=0.0):
    x = x.copy()
    a, b = min(len(x), int(fade_in * SR)), min(len(x), int(fade_out * SR))
    if a:
        x[:a] *= np.linspace(0, 1, a)[:, None]
    if b:
        x[-b:] *= (np.cos(np.linspace(0, np.pi, b)) * 0.5 + 0.5)[:, None]
    return x


def trim(x, threshold=-46, pre=0.002):
    """Cut leading silence so a sound starts on its transient."""
    level = np.abs(x).max(1)
    hits = np.flatnonzero(level > level.max() * db(threshold))
    return x[max(0, hits[0] - int(pre * SR)):hits[-1] + 1] if len(hits) else x


def shot(path, at, length, pre=0.0015):
    """A cut that starts exactly on the transient nearest to `at` seconds."""
    x = load(path, max(0, at - 0.06), at + length + 0.1)
    level = np.abs(x).max(1)
    edge = np.flatnonzero(level[:int(0.14 * SR)] > level[:int(0.14 * SR)].max() * 0.18)[0]
    x = x[max(0, edge - int(pre * SR)):]
    return fade(x[:int(length * SR)], 0.0005, min(0.12, length * 0.4))


def pitch(x, semitones):
    """Resample: pitch and length change together, as on a tape machine."""
    ratio = 2 ** (semitones / 12)
    n = int(len(x) / ratio)
    pos = np.arange(n) * ratio
    return np.stack([np.interp(pos, np.arange(len(x)), x[:, c]) for c in range(2)], 1).astype(np.float32)


def shift(x, semitones):
    """Pitch shift that keeps the length."""
    return fx(x, pb.PitchShift(semitones=semitones))


def fx(x, *plugins, tail=0.0):
    if tail:
        x = np.concatenate([x, silence(tail)])
    return pb.Pedalboard(list(plugins))(x.T.astype(np.float32), SR).T


def hp(x, f, order=2):
    return sosfilt(butter(order, f, "hp", fs=SR, output="sos"), x, axis=0).astype(np.float32)


def lp(x, f, order=2):
    return sosfilt(butter(order, f, "lp", fs=SR, output="sos"), x, axis=0).astype(np.float32)


def bp(x, lo, hi, order=2):
    return hp(lp(x, hi, order), lo, order)


def mix(*layers):
    """Sum layers given as (audio, gain dB, offset seconds)."""
    layers = [(l + (0.0, 0.0))[:3] if isinstance(l, tuple) else (l, 0.0, 0.0) for l in layers]
    n = max(len(a) + int(o * SR) for a, _, o in layers)
    out = np.zeros((n, 2), np.float32)
    for a, g, o in layers:
        i = int(o * SR)
        out[i:i + len(a)] += a * db(g)
    return out


def mono(x):
    m = x.mean(1)
    # a phasey pair cancels in mono: fall back to one side
    if np.sqrt((m ** 2).mean()) < 0.6 * np.sqrt((x[:, 0] ** 2).mean()):
        m = x[:, 0]
    return np.stack([m, m], 1)


def width(x, amount):
    m, s = x.mean(1, keepdims=True), (x[:, :1] - x[:, 1:]) * 0.5 * amount
    return np.concatenate([m + s, m - s], 1)


def env(seconds, *points):
    """Piecewise-linear envelope from (time, value) points."""
    t = np.arange(round(seconds * SR)) / SR
    return np.interp(t, [p[0] for p in points], [p[1] for p in points])[:, None].astype(np.float32)


def sweep(f0, f1, seconds, decay, curve=0.03):
    """A sine that falls from f0 to f1: the sub-bass body of a hit.

    Kept 9 dB under full scale: small speakers cannot play it, so it must support the
    recorded layers rather than decide how loud the sound is levelled."""
    t = np.arange(int(seconds * SR)) / SR
    f = f1 + (f0 - f1) * np.exp(-t / curve)
    s = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / decay)
    s[:int(0.001 * SR)] *= np.linspace(0, 1, int(0.001 * SR))
    return (np.stack([s, s], 1) * db(-9)).astype(np.float32)


def noise(seconds, seed=0, color=0.0):
    """Stereo noise with a -color*6 dB/octave slope (0 white, 0.5 pink, 1 brown)."""
    n = int(seconds * SR)
    rng = np.random.default_rng(seed)
    spec = np.fft.rfft(rng.standard_normal((n, 2)), axis=0)
    f = np.fft.rfftfreq(n, 1 / SR)
    f[0] = f[1]
    spec *= (np.maximum(f, 18) ** -color)[:, None]
    x = np.fft.irfft(spec, n, axis=0)
    return (x / np.abs(x).max()).astype(np.float32)


def reverse(x):
    return x[::-1].copy()


def convolve(x, ir, wet=0.0, dry=0.0, tail=None):
    """wet/dry in dB; dry=None removes the direct sound."""
    n = len(x) + len(ir) - 1
    w = np.stack([fftconvolve(x[:, c], ir[:, c])[:n] for c in range(2)], 1).astype(np.float32) * db(wet)
    if dry is not None:
        w[:len(x)] += x * db(dry)
    return w if tail is None else fade(w[:int(tail * SR)], 0, tail * 0.45)


def loop(x, seconds, cross=1.0):
    """Seamless loop: the end is crossfaded (equal power) into what comes before the start."""
    n, c = int(seconds * SR), int(cross * SR)
    assert len(x) >= n + c, "loop source too short"
    out = x[c:n + c].copy()
    ramp = np.linspace(0, np.pi / 2, c)[:, None]
    out[-c:] = x[n:n + c] * np.cos(ramp) + x[:c] * np.sin(ramp)
    return out.astype(np.float32)


def kweight(x):
    y = hp(x, 45)
    return y + 0.58 * hp(y, 1600)


def loudness(x, window=0.1):
    """Loudest short window, K-weighted, in dB: how loud a one-shot reads."""
    p = (kweight(x) ** 2).sum(1)
    n = min(len(p), int(window * SR))
    c = np.cumsum(np.concatenate([[0], p]))
    return 10 * np.log10((c[n:] - c[:-n]).max() / n + 1e-12)


def limit(x, ceiling=-1.0):
    """Look-ahead peak limiter: smooth gain, no clipping."""
    top = db(ceiling)
    peak = np.abs(x).max(1)
    if peak.max() <= top:
        return x
    need = np.minimum(1, top / np.maximum(peak, 1e-9))
    n = int(0.0015 * SR)
    pad = np.pad(need, n, mode="edge")
    low = np.lib.stride_tricks.sliding_window_view(pad, 2 * n + 1).min(1)
    smooth = np.convolve(np.pad(low, n, mode="edge"), np.ones(2 * n + 1) / (2 * n + 1), "valid")
    return (x * np.minimum(smooth, need)[:, None]).astype(np.float32)


def level(x, target, ceiling=-1.0, window=0.1, squash=7.0):
    """Bring a one-shot to `target` loudness, limiting at most `squash` dB off its peaks."""
    g = target - loudness(x, window)
    over = 20 * np.log10(np.abs(x).max() + 1e-9) + g - ceiling
    return limit(x * db(g - max(0, over - squash)), ceiling)


@lru_cache(maxsize=None)
def room(kind):
    """Stereo impulse responses: `hall` = the open concrete shell, `street` = between facades."""
    import pyroomacoustics as pra
    np.random.seed(7)
    if kind == "hall":
        dims, order = [38, 26, 9], 14
        materials = {k: pra.Material({"coeffs": c, "center_freqs": [125, 250, 500, 1000, 2000, 4000]}, 0.25)
                     for k, c in {"east": [.08, .09, .11, .13, .16, .2], "west": [.08, .09, .11, .13, .16, .2],
                                  "north": [.08, .09, .11, .13, .16, .2], "south": [.2, .22, .25, .28, .3, .34],
                                  "floor": [.06, .07, .09, .12, .16, .22], "ceiling": [.3, .3, .32, .35, .4, .45]}.items()}
        src, mics = [17, 12, 1.6], [[19.0, 13.2, 1.7], [19.0, 13.42, 1.7]]
    else:
        dims, order = [90, 24, 32], 12
        materials = {k: pra.Material({"coeffs": c, "center_freqs": [125, 250, 500, 1000, 2000, 4000]}, 0.35)
                     for k, c in {"east": [.75] * 6, "west": [.75] * 6, "north": [.12, .13, .16, .2, .25, .32],
                                  "south": [.12, .13, .16, .2, .25, .32], "floor": [.05, .07, .1, .14, .2, .3],
                                  "ceiling": [.99] * 6}.items()}
        src, mics = [44, 9, 1.6], [[46.0, 10.4, 1.7], [46.0, 10.62, 1.7]]
    r = pra.ShoeBox(dims, fs=SR, materials=materials, max_order=order, ray_tracing=True, air_absorption=True)
    r.set_ray_tracing(n_rays=20000, receiver_radius=0.8, energy_thres=1e-6, time_thres=3.0)
    r.add_source(src)
    r.add_microphone_array(np.array(mics).T)
    r.compute_rir()
    n = max(len(h[0]) for h in r.rir)
    ir = np.stack([np.pad(h[0], (0, n - len(h[0]))) for h in r.rir], 1)
    first = np.flatnonzero(np.abs(ir).max(1) > np.abs(ir).max() * 0.3)[0]
    ir = ir[first + int(0.006 * SR):]  # drop the direct sound: these are wet-only
    ir = ir[:int((2.2 if kind == "hall" else 2.6) * SR)]
    ir = width(fade(hp(ir, 90), 0.0005, 0.6), 1.35)
    return (ir / np.sqrt((ir ** 2).sum() / 2)).astype(np.float32)


def save(path, x, channels=1, quality=5):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    x = np.clip(x if channels == 2 else mono(x)[:, :1], -1, 1).astype(np.float32)
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", str(channels), "-i", "-",
                    "-c:a", "libvorbis", "-q:a", str(quality), "-map_metadata", "-1", "-fflags", "+bitexact",
                    "-flags:a", "+bitexact", str(path)], input=x.tobytes(), check=True)
