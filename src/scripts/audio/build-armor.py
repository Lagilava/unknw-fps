"""The drones' armour: ringing after a heavy hit, a plate breaking, open wiring, pieces on the ground, the core going.

Everything here is synthesised from scratch (struck-bar modes, noise, sweeps), so there is nothing to license.
Run: python3 src/scripts/audio/build-armor.py [output folder]
"""
import sys
import numpy as np
from audiolib import *  # noqa: F403

OUT = sys.argv[1] if len(sys.argv) > 1 else "assets/audio/bank"
rng = np.random.default_rng(71)


def struck(f0, seconds, decay, modes=(1, 2.32, 3.86, 5.43, 7.9, 10.6), tilt=.72, spread=.25):
    """A steel plate hit once: inharmonic modes, the high ones dying first, each a little to one side."""
    t = np.arange(int(seconds * SR)) / SR
    x = np.zeros((len(t), 2))
    for k, m in enumerate(modes):
        f, pan = f0 * m * rng.uniform(.985, 1.015), .5 + rng.uniform(-spread, spread)
        beat = 1 + .25 * np.sin(2 * np.pi * rng.uniform(3, 9) * t)
        tone = np.sin(2 * np.pi * f * t + rng.uniform(0, 6)) * np.exp(-t / (decay / (1 + k * .55))) * tilt ** k * beat
        x += tone[:, None] * np.array([1 - pan, pan])
    return x.astype(np.float32)


def crack(seconds, lo, hi, decay):
    n = noise(seconds, int(rng.integers(1e6)))
    t = np.arange(len(n)) / SR
    return (bp(n, lo, hi) * np.exp(-t / decay)[:, None]).astype(np.float32)


def crackle(seconds, density, decay=.006):
    """Electricity: short snaps at uneven times over a buzz that comes and goes with them."""
    x, n = np.zeros((int((seconds + .05) * SR), 2), np.float32), int(density * seconds)
    for at in np.sort(rng.random(n)) * seconds:
        length = int(rng.uniform(.004, .02) * SR); i = int(at * SR); pan = rng.uniform(.25, .75)
        snap = rng.standard_normal(length) * np.exp(-np.arange(length) / SR / decay) * rng.uniform(.25, 1)
        x[i:i + length] += (snap[:, None] * np.array([1 - pan, pan])).astype(np.float32)[: len(x) - i]
    x = hp(x, 1400)
    t = np.arange(len(x)) / SR
    gate = np.convolve(np.abs(x).max(1), np.ones(900) / 900, "same")
    buzz = np.sign(np.sin(2 * np.pi * 118 * t)) * (gate / (gate.max() + 1e-9)) ** .5
    return x + bp(np.repeat(buzz[:, None], 2, 1).astype(np.float32), 300, 3800) * .16


def room_tail(x, seconds, wet=-15):
    """A concrete hall in a few decaying reflections; the engine adds the real one."""
    n = noise(seconds, 5) * np.exp(-np.arange(int(seconds * SR)) / SR / (seconds * .22))[:, None]
    ir = lp(n, 4200).astype(np.float32); ir /= np.sqrt((ir ** 2).sum())
    return convolve(x, ir, wet, 0)[: len(x) + int(seconds * SR)]


def out(name, x, target, tail=.15):
    save(f"{OUT}/{name}.ogg", level(fade(trim(x), .001, tail), target))
    print(name)


for i in range(3):
    out(f"armor_ring_{i + 1}", hp(struck(310 + 47 * i, .9, .26), 180), -20, .3)

for i in range(4):
    # The crack, the plate tearing away a moment later, then current in the hole it leaves.
    f = 172 + 23 * i
    tear = crack(.22, 700, 5200, .07) * (.6 + .4 * np.sign(np.sin(np.arange(int(.22 * SR)) / SR * 2 * np.pi * (58 + 9 * i))))[:, None].astype(np.float32)
    x = mix((level(crack(.09, 1200, 11000, .012), -14), 1), (level(sweep(170, 48, .32, .08), -14), -1), (level(struck(f, .8, .17), -14), -1, .006),
            (level(tear, -14), -4, .035), (level(struck(f * 1.92, .6, .12), -14), -6, .11 + .02 * i), (level(crackle(.5, 60), -14), -8, .13))
    out(f"armor_break_{i + 1}", room_tail(x, .7), -10, .35)

for i in range(4):
    x = lp(mix((level(crackle(.22 + .07 * i, 90), -14), 0), (level(crack(.03, 2500, 12000, .006), -14), -3)), 5200)
    out(f"armor_fault_{i + 1}", x, -20, .05)

for i in range(4):
    # A bent plate dropped on concrete: it lands, hops and rattles flat.
    x, at, gap = silence(.9), 0.0, .13 - .012 * i
    for k in range(6):
        one = struck(720 + 95 * i + rng.uniform(-30, 30), .3, .05, tilt=.8) * .72 ** k + .5 * .72 ** k * crack(.3, 500, 6000, .008)
        s = int(at * SR); n = min(len(one), len(x) - s); x[s:s + n] += one[:n]
        at += gap; gap *= .74
    out(f"armor_debris_{i + 1}", hp(x, 260), -20, .2)

for i in range(2):
    # The reactor: it climbs for a blink, gives out, and its charge runs to ground.
    t = np.arange(int(.9 * SR)) / SR
    wail = np.sin(2 * np.pi * np.cumsum((980 - 140 * i) * np.exp(-t * 3.4) + 46) / SR) * np.exp(-t / .24)
    x = mix((level(crack(.12, 500, 9000, .02), -14), 1), (level(sweep(150, 34, .9, .2), -14), 2), (level(np.repeat(wail[:, None], 2, 1).astype(np.float32), -14), -6),
            (level(lp(crack(.8, 60, 2600, .2), 1800), -14), -1, .01), (level(crackle(.75, 70), -14), -8, .08), (level(struck(118 + 14 * i, 1.1, .3), -14), -5, .01))
    out(f"core_burst_{i + 1}", room_tail(x, 1.2, -13), -10, .6)

for i in range(3):
    x = mix((level(sweep(105, 38, .4, .1), -14), 0), (level(lp(crack(.35, 90, 2200, .07), 1600), -14), -1), (level(struck(132 + 21 * i, .9, .2), -14), -2, .004),
            (level(struck(388 + 40 * i, .5, .09), -14), -6, .1), (level(struck(610 - 50 * i, .4, .07), -14), -9, .21 + .03 * i), (level(crack(.5, 1500, 7000, .12), -14), -16, .05))
    out(f"wreck_land_{i + 1}", room_tail(x, .6), -13, .3)
