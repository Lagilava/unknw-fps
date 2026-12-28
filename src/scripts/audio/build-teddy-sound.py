"""The mystery box's dud (`box_teddy`): a spring flings it up, its helmet lands, and it squeaks twice. Synthesised, no recordings.

  python src/scripts/audio/build-teddy-sound.py"""
from pathlib import Path
import numpy as np
from audiolib import *

BANK = Path(__file__).resolve().parents[3] / "assets/audio/bank"
two = lambda x: np.stack([x, x], 1).astype(np.float32)


def squeak(seconds, top, end):
    """A squeezed toy: a small reed that jumps up in pitch as the air rushes, wavers, and wheezes out as the belly fills again."""
    t = np.arange(int(seconds * SR)) / SR; k = t / seconds
    f = np.interp(k, [0, .12, .5, 1], [top * .62, top, top * .93, end]) * (1 + .012 * np.sin(2 * np.pi * 31 * t))
    p = 2 * np.pi * np.cumsum(f) / SR
    reed = np.tanh(2.6 * (np.sin(p) + .45 * np.sin(2 * p + .4) + .3 * np.sin(3 * p + 1)))
    breath = bp(noise(seconds, 5, .2), 1800, 7000) * .5
    shape = np.interp(k, [0, .05, .55, .8, 1], [0, 1, .8, .25, 0])
    return bp(two(reed * .5), 500, 6500) * shape[:, None] + breath * (shape * .35)[:, None]


t = np.arange(int(.75 * SR)) / SR
coil = 118 * (1 + .55 * np.exp(-t * 5)) * (1 + .22 * np.exp(-t * 3) * np.sin(2 * np.pi * 13 * t))   # the spring it sits on
p = 2 * np.pi * np.cumsum(coil) / SR
spring = two(sum(np.sin(p * m + m) / m ** .8 for m in (1, 2.76, 5.4, 8.9)) * np.exp(-t * 5.5))
t = np.arange(int(.12 * SR)) / SR
tap = two(sum(np.sin(2 * np.pi * f * t) for f in (610, 1130, 1870)) * np.exp(-t * 55))              # plastic hat on a soft head
x = mix((level(spring, -18), 0), (level(squeak(.21, 1350, 900), -15), 0, .06), (level(tap, -22), 0, .27), (level(squeak(.34, 1180, 620), -16), 0, .42))
save(BANK / "box_teddy.ogg", level(fade(convolve(x, load(BANK / "ir_hall.ogg"), -17, 0)[:int(1.5 * SR)], .001, .4), -15), 1, 4)
