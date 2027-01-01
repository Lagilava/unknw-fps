"""The sounds of the things on the map (modules/map_objects.ts): the crane's load, the generator, the hydrant, the drinks machine, the football.

  python src/scripts/audio/build-things.py <clips>

<clips> holds CC0 recordings from FSD50K (huggingface.co/datasets/Fhrozen/FSD50k, clips/dev or clips/eval) as <id>.wav: 57939, 88499, 177959,
250194, 328760, 349263, 349264, 349266, 349268, 369981, 406110. Water is shaped noise, as rain and gas are elsewhere in the game."""
import sys
from pathlib import Path
import numpy as np
import pedalboard as pb
from audiolib import *

SRC, OUT = Path(sys.argv[1]), Path(__file__).resolve().parents[3] / "assets/audio/bank"
clip = lambda n, a=0.0, b=None: load(SRC / f"{n}.wav", a, b)
hall = load(OUT / "ir_hall.ogg")
one = lambda name, x, target=-13, quality=5: save(OUT / f"{name}.ogg", level(fade(x, .001, .04), target), 1, quality)
loud = lambda x, target: level(trim(x), target)


def bend(x, *points):
    """Play a recording at a changing speed: (seconds, speed) points."""
    n = int(points[-1][0] * SR); speed = np.interp(np.arange(n) / SR, [p[0] for p in points], [p[1] for p in points])
    at = np.cumsum(speed) % (len(x) - 1)
    return np.stack([np.interp(at, np.arange(len(x)), x[:, c]) for c in range(2)], 1).astype(np.float32)


# The brake lets go, the drum runs away faster and faster, the air comes down in front of it. 1.44 s, as in CRANE.fall.
clank = loud(clip(369981, 4.4, 5.2), -14)
drum = bend(clip(328760, 1, 9), (0, .7), (.3, 1.2), (1.44, 3.1)) * env(1.44, (0, .15), (.2, .7), (1.36, 1), (1.44, 0))
air = bp(noise(1.44, 3, .5), 160, 1500) * env(1.44, (0, 0), (.5, .15), (1.4, 1), (1.44, 0)) ** 1.5
one("crane_drop", mix((clank, -3), (loud(drum, -17), 0, .02), (loud(air, -19), 0)), -14)

# A ton of timber lands flat: ground, then every beam against every other, then the slings and the hook.
woods = [loud(clip(n), -12) for n in (349266, 349263, 349264, 349268)]
body = mix((sweep(105, 31, 1.1, .3), 2), (loud(clip(369981, 4.4, 6.5), -12), 0), *[(pitch(w, -7 + i), -2 - i, .012 * i) for i, w in enumerate(woods)],
           *[(pitch(w, -3 - i), -9 - i * 2, .17 + .13 * i) for i, w in enumerate(woods)], (pitch(loud(clip(177959, .1, 3), -16), -5), -9, .05))
one("crane_land", convolve(body, hall, -13, 0)[:int(3 * SR)], -9)

# Hauling it up again: the same winch, slow, and an electric motor under it.
t = np.arange(int(9.4 * SR)) / SR; hum = sum(np.sin(2 * np.pi * 49 * k * t + k) / k ** 1.2 for k in (1, 2, 3, 4, 6, 9))
motor = lp(np.stack([hum, hum], 1).astype(np.float32) * .2, 900)
ratchet = bend(clip(328760, 1, 10), (0, .35), (.6, .78), (8.6, .78), (9.4, .3))
one("crane_winch", mix((loud(ratchet, -20), 0), (loud(motor, -24), 0)) * env(9.4, (0, 0), (.4, 1), (8.7, 1), (9.4, 0)), -20, 4)

# The generator runs up far past what it is built for, and gives out at six seconds.
run = clip(406110, .8, 4.4)
over = bend(run, (0, .8), (.7, 1.5), (5.4, 2.05), (6, 1.9), (6.9, .3))
whine = bend(clip(57939, 6, 20), (0, .9), (.8, 1.9), (5.6, 2.6), (6.9, .4))
buzz = np.sign(np.sin(2 * np.pi * 100 * np.arange(int(6.9 * SR)) / SR)) * (.5 + .5 * np.abs(noise(6.9, 8, .7)[:, 0] * 2.5))
buzz = bp(np.stack([buzz, buzz], 1).astype(np.float32), 700, 5200)
power = env(6.9, (0, .3), (.5, 1), (6, 1), (6.25, .5), (6.9, 0))
one("generator_over", mix((loud(over, -13), 0), (loud(whine, -20), 0), (loud(buzz, -26), 0)) * power, -14, 4)

# The cap goes, then ten tons of water a minute through a hole the size of a hand.
def water(seconds, seed):
    rough = 1 + .35 * lp(noise(seconds, seed + 1, .4), 14) * 3
    roar, hiss, fall = bp(noise(seconds, seed, .5), 130, 900), bp(noise(seconds, seed + 2, .1), 1400, 9000), bp(noise(seconds, seed + 3, .3), 500, 4200)
    patter = fall * (lp(np.abs(noise(seconds, seed + 4, 0)), 60) * 1.6)
    return mix((loud(roar, -14), 0), (loud(hiss, -22), 0), (loud(patter, -20), 0)) * rough
pop = mix((sweep(180, 60, .4, .07), 0), (loud(clip(369981, 4.4, 4.9), -11), 0), (loud(clip(177959, .2, .9), -18), 0))
one("hydrant_burst", mix((pop, 0), (water(1.5, 40) * env(1.5, (0, 0), (.03, 1.5), (.5, 1), (1.5, 0)), 1, .02)), -12)
w = loop(water(6.2, 50), 5, 1)
save(OUT / "hydrant_loop.ogg", limit(w * db(-19 - loudness(w, 3.0)), -2), 1, 4)

# A coin, the button, the can coming down the chute.
machine = clip(250194)
one("vending", mix((loud(machine[int(1.1 * SR):int(1.95 * SR)], -21), 0), (loud(machine[int(3.45 * SR):int(6.3 * SR)], -14), 0, .28)), -15)

# A football is a drum with a leather skin: the hand's slap on a real ball, over the thump of the air inside it.
hits = clip(88499); m = np.abs(hits).max(1); taps = []
while len(taps) < 6:
    i = int(m.argmax()); taps.append(fade(hits[max(0, i - 100):i + int(.22 * SR)], .001, .12)); m[max(0, i - SR // 3):i + SR // 3] = 0
for i in range(3):
    one(f"ball_kick_{i + 1}", mix((sweep(210 - i * 12, 78, .28, .055), 3), (loud(pitch(taps[i], -3), -13), 0), (loud(clip(369981, 4.4, 4.6), -18), -5)), -14)
    one(f"ball_bounce_{i + 1}", mix((sweep(260 + i * 14, 120, .22, .045), 0), (loud(taps[3 + i], -14), 0)), -17)

# A generator left running, once round: the same machine at its working speed.
steady = bend(run, (0, 1), (5.4, 1))
hum = sum(np.sin(2 * np.pi * 50 * k * np.arange(len(steady)) / SR + k) / k for k in (1, 2, 4))
w = loop(mix((loud(steady, -16), 0), (lp(np.stack([hum, hum], 1).astype(np.float32) * .1, 700), -4)), 4.4, .9)
save(OUT / "generator_run.ogg", limit(w * db(-20 - loudness(w, 3.0)), -2), 1, 4)

# The main switch: copper into copper, the cabinet rings, and the arc that jumps as it closes.
jaws = [loud(clip(n), -12) for n in (369981, 349266)]
arc = [load(OUT / f"armor_fault_{i}.ogg") for i in (1, 2, 3, 4)]
one("switch_throw", mix((sweep(130, 42, .5, .12), 0), (loud(clip(369981, 4.4, 5.6), -11), 0, .02), (pitch(jaws[1], -4), -5, .0), (pitch(loud(clip(369981, 4.4, 5.6), -12), -7), -4, .05), (loud(arc[1], -14), 0, .05), (loud(arc[3], -16), 0, .16)), -11)

# The storm, cut to STORM in modules/grid_storm.ts: 0.3 the current runs in, 1.5 the crane is struck, 1.95 it goes from body to body,
# 4.1 it holds its breath, 4.5 everything comes down, 5.05 the last one falls.
N = 9.0; t = np.arange(int(N * SR)) / SR
thunder = [load(OUT / f"thunder_near_{i}.ogg") for i in (1, 2, 3)]
def mains(seconds, hz, seed):       # a hard electric buzz that never sits still
    k = np.arange(int(seconds * SR)) / SR; wob = 1 + .5 * lp(noise(seconds, seed, .3), 9)[:, 0] * 6
    b = np.sign(np.sin(2 * np.pi * hz * k)) * np.clip(np.abs(noise(seconds, seed + 1, .2)[:, 0]) * 3.2, 0, 1) * np.clip(wob, .2, 2)
    return bp(np.stack([b, np.roll(b, 190)], 1).astype(np.float32), 90, 5200)
def rattle(a, b, every, seed, gain):      # many arcs, thrown about
    r = np.random.default_rng(seed); out, at = [], a
    while at < b:
        x = pitch(loud(arc[r.integers(4)], -16), r.uniform(-5, 6)); p = r.uniform(.25, 1); x = x * np.array([p, 1.25 - p], np.float32) * 1.3
        out.append((x, gain + r.uniform(-7, 0), at)); at += every * r.uniform(.5, 1.5)
    return out
rush = loud(mains(1.25, 100, 70), -17) * env(1.25, (0, 0), (.15, .35), (1.15, 1), (1.25, 0))
web = loud(mains(2.2, 100, 80), -15) * env(2.2, (0, 1), (.3, .7), (2.1, 1), (2.2, 0))
deep = loud(mains(2.2, 50, 90), -17) * env(2.2, (0, .4), (1, .8), (2.12, 1), (2.2, 0))
last = [(pitch(thunder[i % 3], -4 + i * 2), -4 - i, 4.5 + .14 * i) for i in range(4)]
body = mix((np.zeros((int(N * SR), 2), np.float32), 0), (rush, 0, .3), *rattle(.35, 1.45, .13, 1, -3),
           (thunder[0], 1, 1.5), (sweep(95, 26, 1.8, .5), 2, 1.5), (pitch(thunder[2], -6), -3, 1.52),
           (web, 0, 1.95), (deep, 0, 1.95), *rattle(1.95, 4.08, .07, 2, -2),
           *last, (sweep(80, 22, 2.6, .8), 4, 4.5), *rattle(4.5, 5.3, .05, 3, -1), *rattle(5.4, 7, .3, 4, -12))
one("grid_storm", body[:int(N * SR)] * env(N, (0, 1), (7, 1), (N, 0)), -9)

# The same storm as a film, for somebody playing alone: one recording per shot, cut to HIT and LAST in modules/storm_film.ts. What is heard
# while time is held is the blow itself, played far too slowly; then it is wound back up to speed and the body comes down.
crash = loud(clip(369981, 4.4, 5.6), -12)
def whole(x, seconds):
    n = len(env(seconds, (0, 1), (seconds, 1)))
    return np.pad(x, ((0, max(0, n - len(x))), (0, 0)))[:n]
def held(seconds, seed, top=620):          # a thunderclap and a mains hum, both nearly stopped
    low = whole(pitch(loud(thunder[seed % 3], -14), -14), seconds)
    return whole(mix((lp(low, top), 0), (loud(lp(mains(seconds, 23, 120 + seed), 420), -24), 0)), seconds) * env(seconds, (0, 0), (.12, 1), (seconds - .1, .7), (seconds, .2))
def wind_up(seconds, seed):                # back to speed: the air coming with it
    n = noise(seconds, 140 + seed, .3); k = np.linspace(0, 1, len(n))[:, None] ** 2
    return loud(whole(lp(n, 500) * (1 - k) + bp(n, 500, 4200) * k, seconds) * env(seconds, (0, 0), (seconds * .8, 1), (seconds, 0)), -19)
def thud(seed):
    return mix((sweep(118 - seed * 7, 38, .42, .09), 0), (loud(load(OUT / f"body_fall_{seed % 4 + 1}.ogg"), -13), 0), (whole(pitch(crash, -6), .5) * env(.5, (0, 1), (.5, 0)), -15))
race = loud(mains(1.7, 100, 71), -17) * env(1.7, (0, 0), (.1, .35), (1.6, 1), (1.7, 0))
one("storm_run", whole(mix((race, 0), (bp(noise(1.7, 141, .4), 240, 2600) * env(1.7, (0, 0), (1.62, .8), (1.7, 0)) ** 1.6, -8), *rattle(.05, 1.6, .1, 5, -3)), 1.75), -14)
one("storm_strike", whole(mix((whole(thunder[0], .5) * env(.5, (0, 1), (.1, 1), (.4, 0), (.5, 0)), 1), (sweep(95, 26, 1.8, .5), 2), (held(1.1, 0), 2, .07), (wind_up(.34, 0), 0, .8), (thunder[2], -3, 1.08), *rattle(1.05, 1.4, .05, 6, -2)), 3) * env(3, (0, 1), (2.2, .7), (3, 0)), -9)
one("storm_web", whole(mix((whole(web, 1.3), 0), (whole(deep, 1.3), 0), *rattle(0, 1.2, .05, 7, -1)), 1.35) * env(1.35, (0, 1), (1.2, 1), (1.35, 0)), -13)
for i in range(3):
    one(f"storm_hit_{i + 1}", whole(mix((whole(loud(arc[i], -9), .34) * env(.34, (0, 1), (.12, 1), (.34, 0)), 0), (whole(thunder[i], .34) * env(.34, (0, 1), (.1, 1), (.34, 0)), 0), (sweep(88 + i * 6, 30, 1.2, .3), 1),
        (held(1.28, i + 1), 3, .08), (pitch(loud(arc[(i + 1) % 4], -16), -12), -4, .5 + i * .1), (wind_up(.42, i + 1), 1, .98), (thud(i), 2, 1.57), *rattle(1.4, 1.8, .07, 8 + i, -8)), 2.3) * env(2.3, (0, 1), (2, .8), (2.3, 0)), -10)
falls = [(thud(i), -1 - i * .8, 3.02 + .085 * i + .03 * (i % 3)) for i in range(7)]
one("storm_last", whole(mix((reverse(loud(thunder[1], -20))[-int(.48 * SR):], 0), (crash, -2, .5), *[(pitch(thunder[i], -3 + i * 2), 0 - i, .5 + .03 * i) for i in range(3)], (sweep(80, 22, 2.6, .8), 4, .5),
    (held(2.3, 5, 480), 4, .6), *[(pitch(loud(arc[i], -16), -13 + i), -5, .95 + .4 * i) for i in range(4)], (wind_up(.6, 5), 2, 2.3), *falls, (thunder[2], -5, 3.0)), 6.5) * env(6.5, (0, 1), (4.2, .8), (6.5, 0)), -9)
