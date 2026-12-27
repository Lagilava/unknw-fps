"""The sounds of the story scenes, into assets/audio/vo: the rooms, the rain, a hand on the glass, the bus chime, the audience.

  python src/scripts/audio/build-rooms.py

Everything is made here. The scenes have no voices (asked for): only subtitles, these, and the piano (build-score.py story).
"""
from pathlib import Path

import numpy as np

from audiolib import *

OUT = Path(__file__).resolve().parents[3] / "assets/audio/vo"
rng = np.random.default_rng(9)


def applause(seconds):
    n = round(seconds * SR)
    x = np.zeros((n, 2), np.float32)
    clap = np.exp(-np.arange(round(.012 * SR)) / (.002 * SR))
    for _ in range(int(seconds * 260)):
        at = rng.integers(0, n - len(clap))
        x[at:at + len(clap)] += (rng.standard_normal(len(clap)) * clap * rng.uniform(.2, 1))[:, None] * rng.uniform(.3, 1, 2)
    x = bp(x, 700, 6500)
    env = np.minimum(1, np.arange(n) / (.25 * SR)) * np.minimum(1, (n - np.arange(n)) / (1.2 * SR))
    return level(x * env[:, None].astype(np.float32), -24)


def room_tone(seconds, lo, hi, gain, seed):
    r = np.random.default_rng(seed)
    n = round(seconds * SR)
    f = np.fft.rfftfreq(n, 1 / SR)
    # Built in the frequency domain, so the end meets the start and it loops without a click.
    shape = (f > lo) * np.minimum(1, (hi / np.maximum(f, 1)) ** 1.5) / np.maximum(f, 30) ** .5
    x = np.stack([np.fft.irfft(shape * np.exp(2j * np.pi * r.random(len(f))), n) for _ in range(2)], 1)
    return x / np.abs(x).max() * gain


def beds():
    """Room sounds under the scenes, and the hand on the glass."""
    t = np.arange(8 * SR) / SR
    hum = sum(np.sin(2 * np.pi * h * t) * g for h, g in ((100, .010), (200, .006), (300, .002)))[:, None]
    save(OUT / "visit_room.ogg", (room_tone(8, 40, 260, .05, 1) + hum).astype(np.float32), 2, 3)
    engine = sum(np.sin(2 * np.pi * h * t + .6 * np.sin(2 * np.pi * .25 * t)) * g for h, g in ((38, .10), (76, .06), (114, .025)))[:, None]
    rain = room_tone(8, 1800, 6000, .035, 2)
    save(OUT / "visit_bus.ogg", (room_tone(8, 30, 160, .16, 3) + engine + rain).astype(np.float32), 2, 3)
    n = int(.5 * SR); u = np.arange(n) / SR
    thud = np.sin(2 * np.pi * 120 * u * (1 - .4 * u)) * np.exp(-u * 30) * .5
    skin = bp(rng.standard_normal((n, 2)).astype(np.float32), 500, 2600) * (np.exp(-u * 45) * .5)[:, None]
    save(OUT / "visit_rain.ogg", (room_tone(8, 900, 5000, .05, 5) + room_tone(8, 60, 300, .03, 6)).astype(np.float32), 2, 3)
    save(OUT / "visit_audience.ogg", applause(7), 2, 3)
    t = np.arange(round(1.6 * SR)) / SR  # two notes on a small tired loudspeaker
    chime = sum(np.sin(2 * np.pi * f * np.maximum(t - t0, 0)) * np.exp(-np.maximum(t - t0, 0) * 5) * (t > t0) for f, t0 in ((784, 0), (587, .42)))
    save(OUT / "visit_chime.ogg", level(bp(np.repeat(chime[:, None], 2, 1).astype(np.float32), 380, 3600), -24), 1, 4)
    save(OUT / "visit_touch.ogg", level((thud[:, None] + skin).astype(np.float32), -24), 1, 4)


def ending():
    """Week 52: a recorded crowd on a studio loudspeaker, the switch that ends it, and your phone."""
    n = 9 * SR; t = np.arange(n) / SR
    clapping = applause(12)[2 * SR:2 * SR + n + SR]                  # joined to itself, so it loops
    x = clapping[:n].copy(); k = np.linspace(0, 1, SR)[:, None]; x[:SR] = x[:SR] * k ** .5 + clapping[n:n + SR] * (1 - k) ** .5
    x = x / np.abs(x).max()
    roar = sum(room_tone(9, f * .8, f, 1, 20 + i) * (.75 + .25 * np.sin(2 * np.pi * (i + 2) / 9 * t + i))[:, None] for i, f in enumerate((420, 620, 900, 1300)))
    mono = (x * .8 + roar / np.abs(roar).max() * .7).mean(1, keepdims=True)
    wrapped = bp(np.tile(np.repeat(mono, 2, 1), (3, 1)).astype(np.float32), 320, 3000)[n:2 * n]
    save(OUT / "visit_crowd.ogg", level(np.tanh(wrapped / np.abs(wrapped).max() * 1.8).astype(np.float32), -21), 2, 3)
    n = int(1.2 * SR); u = np.arange(n) / SR                       # a big old breaker, in a big empty room
    clack = bp(rng.standard_normal((n, 2)).astype(np.float32), 300, 4200) * (np.exp(-u * 90) + .6 * np.exp(-np.maximum(u - .045, 0) * 70) * (u > .045))[:, None]
    body = (np.sin(2 * np.pi * 84 * u) * np.exp(-u * 16) * .8)[:, None]
    room = bp(rng.standard_normal((n, 2)).astype(np.float32), 180, 1500) * (np.exp(-u * 5) * .05)[:, None]
    save(OUT / "visit_switch.ogg", level((clack + body + room).astype(np.float32), -20), 1, 4)
    n = int(.9 * SR); u = np.arange(n) / SR
    beep = np.sin(2 * np.pi * 880 * u) * np.minimum(1, u / .008) * np.clip((.42 - u) / .02, 0, 1)
    save(OUT / "visit_beep.ogg", level(bp(np.repeat(beep[:, None], 2, 1).astype(np.float32), 400, 3000), -27), 1, 4)
    save(OUT / "visit_line.ogg", (room_tone(8, 380, 2600, .022, 31) + room_tone(8, 90, 240, .012, 32)).astype(np.float32), 2, 3)


if __name__ == "__main__":
    beds()
    ending()
