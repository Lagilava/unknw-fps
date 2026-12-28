"""Every move of the zombie: which recording it stands on, and the animator's keys over it.

A number is a recording from the CMU motion capture library (a real person playing a zombie, a gorilla, a bear, somebody
drunk or lame); a name is one of the zombie's own captured files in this folder. What makes them frightening is keyed here:
the head that stays on you while the body breaks up under it, arms that are dead weight, stillness and then too much speed.
"""
import numpy as np
from zombie_rig import Move, recording, take, loop, smooth

def build(folder, only=None):
    R = lambda n: recording(str(n), folder); out = []
    def add(name, make):
        if not only or any(o in name for o in only): out.append(make())
    def gait(name, rec, a, b, keys, **how):
        def make(): poses, speed, seam = loop(R(rec), a, b, **how); return Move(name, poses, loop=True, speed=speed, **keys)
        add(name, make)
    def act(name, rec, seconds, warp, hits=(), face=None, drift=0., mirror=False, travel=1., **keys):
        add(name, lambda: Move(name, take(R(rec), seconds, warp, face, drift, mirror, travel), hits=hits, **keys))
    def both(name, *a, **k):                                                                        # recorded once, thrown with either hand
        act(name, *a, **k); other = {x: v for x, v in k.items() if x not in ("handR", "handL", "awayR", "awayL")}
        for x, y in (("awayR", "awayL"), ("awayL", "awayR")):
            if x in k: other[y] = k[x]
        for x, y in (("handR", "handL"), ("handL", "handR")):
            if x in k: other[y] = [(t, -a, b, c, w) for t, a, b, c, w in k[x]]
        for x in ("twist", "side", "turn", "tilt"):
            if x in k: other[x] = [(t, -v) for t, v in k[x]]
        act(name + "Left", *a, mirror=True, **other)
    def thrown(hit, end, far=.26, lift=22, wind=-.1): return dict(gaze=[(0, .6), (.15, 1), (end - .1, 1), (end, .7)], hipZ=[(0, 0), (hit * .6, wind), (hit, far), (hit + .2, far * .8), (end, 0)],     # the whole weight goes in
                                                       bend=[(0, 0), (hit * .7, -6), (hit + .12, -lift * .6), (hit + .4, -lift), (end, -lift)])
    def onto(hit, x, y=1.36, z=.98, w=.85): return [(0, x, y, z, 0), (hit - .12, x * 2, y + .2, z - .1, .15), (hit, x, y, z, w), (hit + .1, -x, y - .25, z - .12, w * .5), (hit + .28, -x, y - .5, z - .4, 0)]
    beat = lambda n, a, p=0.: (lambda u: a * np.sin(2 * np.pi * (n * u + p)))          # n waves over the cycle
    def shudder(at, seconds, size, hz=13., seed=0.): return lambda t: size * np.sin(2 * np.pi * hz * t + seed) * smooth((t - at) / .05) * smooth((at + seconds - t) / .12)

    # ── ways of running ──
    # Flat out, face first, both arms trailing dead behind it.
    gait("sprint", "09_01", .12, .84, dict(bend=34, gaze=1, nod=6, tilt=lambda u: 11 + 5 * np.sin(2*np.pi*u), side=beat(1, 5), limpR=1, limpL=1, wind=1.9, jaw=.6, claw=.2, hipY=-.05), stride=1.08)
    # Bent low, one claw already out for you, the other arm dead.
    gait("reach", "16_35", .1, .85, dict(bend=26, twist=lambda u: 14 + 7 * np.sin(2*np.pi*u), gaze=1, nod=4, turn=-4, tilt=-14, limpL=1, wind=1.6, jaw=.5, claw=.1, hipY=-.07,
         handR=[(0, -.14, 1.36, .74, 1), (.18, -.2, 1.44, .8, 1), (.36, -.12, 1.3, .7, 1), (.55, -.24, 1.4, .78, 1)]), stride=1.15)
    # Falls forward the whole way and never lands.
    gait("stagger", "104_13", 1., 4.35, dict(gaze=.85, nod=6, tilt=beat(1, 16), jaw=.55, claw=.15), stride=1.3, seam=.3, search=.3, steady=.55)
    # Doubled over and quick, like something used to four legs.
    gait("stoop", "139_10", 1.95, 2.7, dict(bend=16, gaze=1, nod=4, tilt=beat(1, 9), jaw=.35, claw=.75, hipY=-.05, shrugR=8, shrugL=8), stride=1.12)
    # On all fours.
    gait("scuttle", "running crawl", 0, .66, dict(gaze=1, nod=beat(1, 6), tilt=beat(1, 16, .2), jaw=.5, claw=.1), whole=2.47)

    # ── ways of walking ──
    gait("shamble", "120_22", 2.6, 6.8, dict(gaze=.7, nod=8, tilt=lambda u: 19 + 6 * np.sin(4*np.pi*u), bend=8, limpL=.8, jaw=.3, claw=.4), seam=.3, search=.4)
    gait("drag", "77_22", 3., 6.6, dict(gaze=.6, nod=4, tilt=-22, limpR=.85, awayL=.16, jaw=.35), seam=.3, search=.5)
    gait("stalk", "137_12", 2.6, 5.4, dict(nod=beat(4, 5), turn=beat(2, 9), claw=.8, jaw=.1), seam=.25, search=.4)

    # ── standing about ──
    gait("sway", "137_15", 5.2, 10.6, dict(bend=12, nod=8, tilt=16, limpR=1, limpL=.9, jaw=.2), seam=.6, search=.5)
    gait("lurk", "137_11", .6, 4.6, dict(tilt=beat(1, 10), nod=-6, claw=.85, jaw=.12), seam=.5, search=.5)

    # ── blows ──
    both("rake", "54_02", 1.05, [(0, 8.42), (.3, 8.78), (.44, 8.98), (.62, 9.2), (1.05, 9.5)], hits=[.42], face=8.98, **thrown(.42, 1.05), handR=onto(.42, -.12), jaw=[(0, .2), (.36, .8), (.7, .3)], claw=.15)
    act("rakeTwo", "54_02", 1.3, [(0, 12.95), (.3, 13.25), (.45, 13.42), (.74, 13.62), (.86, 13.74), (1.3, 14.)], hits=[.43, .84], face=13.45, **thrown(.43, 1.3, lift=34), handR=onto(.43, -.12), handL=onto(.84, .1, 1.45), jaw=[(0, .2), (.4, .8), (.6, .4), (.8, .9), (1.2, .3)], claw=.15)
    both("chop", "120_02", 1.1, [(0, 1.7), (.34, 1.98), (.5, 2.2), (.64, 2.36), (1.1, 2.62)], hits=[.47], face=2.15, **thrown(.47, 1.1, lift=34), handL=onto(.47, .08, 1.42), jaw=[(0, .3), (.4, .9), (.8, .2)], claw=.2, awayR=[(0, 0), (.4, .1), (.75, .1), (1.1, 0)])
    both("hammer", "120_02", 1.35, [(0, 5.2), (.36, 5.66), (.52, 5.92), (.74, 6.3), (.9, 6.5), (1.35, 6.75)], hits=[.7], face=6.1, **thrown(.7, 1.35, lift=34, far=.3), handR=onto(.7, -.1, 1.45), handL=onto(.7, .14, 1.4, w=.6), jaw=[(0, .2), (.4, 1), (.8, .3)], claw=.3)
    both("backhand", "54_02", .95, [(0, 18.88), (.26, 19.05), (.4, 19.22), (.56, 19.4), (.95, 19.62)], hits=[.38], face=19.2, **thrown(.38, .95, lift=30), handL=onto(.38, -.1, 1.42), jaw=[(0, .2), (.3, .7), (.7, .2)], claw=.2)
    act("thrash", "zombie attack", 1.35, [(0, .2), (.34, .5), (.62, .78), (.86, 1.04), (1.35, 1.6)], hits=[.4, .86], face=.0, **thrown(.4, 1.35, lift=4), handL=onto(.4, .1, 1.45, w=.7), handR=onto(.86, -.1, 1.45, w=.7), jaw=[(0, .3), (.4, .8), (.6, .4), (.9, .9), (1.3, .2)], claw=.15)
    # Five claws in a second, left, right, left, right, left, thrown with the whole body: a gorilla's windmills at twice the speed. The hand
    # comes down on you over the top and goes back round the outside; the feet stamp forward under it and the head never holds still.
    H = (.32, .54, .75, .96, 1.18)
    def claws(m, mine, rest):
        k = [(0, *rest, .3)]
        for h in mine: k += [(h - .11, m * .42, 1.93, .06, .75), (h - .045, m * .28, 1.8, .62, .9), (h, m * .12, 1.42, .9, .95), (h + .05, -m * .04, 1.05, .7, .95), (h + .1, m * .22, .86, .58, .85), (h + .15, m * .56, .92, .34, .8), (h + .2, m * .58, 1.12, -.04, .7)]
        return k + [(1.5, *rest, .9)]
    pulse = lambda low, high, *end: [(0, 0), (.16, -9)] + [x for h in H for x in ((h - .07, low), (h + .05, high))] + [*end]
    sway = lambda a: [(0, 0), (.16, a * .7)] + [(h + .03, -a if i % 2 == 0 else a) for i, h in enumerate(H)] + [(1.5, 0)]
    act("frenzy", "28_15", 1.5, [(0, 6.42), (.32, 6.86), (.54, 7.54), (.75, 8.2), (.84, 8.72), (.96, 9.24), (1.18, 9.45), (1.5, 9.62)], hits=H, face=7.3, gaze=.9,
        handL=claws(1, H[::2], (.46, 1.55, -.3)), handR=claws(-1, H[1::2], (-.4, 1.25, .3)), elbowL=(1, -.2, 0), elbowR=(-1, -.2, 0), bend=pulse(6, 26, (1.5, 0)), twist=sway(17), side=sway(-9),
        hipZ=[(0, 0), (.16, -.1), (.34, .14), (.56, .2), (.77, .26), (.98, .3), (1.2, .32), (1.5, 0)], hipY=[(0, 0), (.16, .02)] + [x for h in H for x in ((h - .08, -.01), (h + .05, -.09))] + [(1.5, 0)],
        footRz=[(0, 0), (.16, 0), (.34, .26), (.76, .26), (.96, .4), (1.24, .4), (1.45, 0)], footRy=[(0, 0), (.16, 0), (.25, .13), (.34, 0), (.76, 0), (.86, .11), (.96, 0), (1.24, 0), (1.35, .08), (1.45, 0)],
        footLz=[(0, 0), (.37, 0), (.55, .28), (1.02, .28), (1.18, .34), (1.28, .34), (1.5, 0)], footLy=[(0, 0), (.37, 0), (.46, .13), (.55, 0), (1.02, 0), (1.1, .1), (1.18, 0), (1.28, 0), (1.39, .08), (1.5, 0)],
        nod=shudder(.2, 1.15, 10, 8.), turn=shudder(.2, 1.15, 13, 6.5, 1.), tilt=sway(16), jaw=[(0, .3), (.2, 1), (.44, .5), (.56, 1), (.67, .5), (.78, 1), (.9, .5), (1.2, 1), (1.5, .4)], claw=.12)
    act("latch", "zombie neck bite", 1.9, [(0, .2), (.42, .8), (.6, 1.1), (1.3, 2.4), (1.6, 3.2), (1.9, 3.6)], hits=[.5, 1.2], face=0., jaw=[(0, .3), (.4, 1), (.55, .1), (.9, .7), (1.2, 0), (1.6, .6)], nod=shudder(.62, .75, 11, 6.), turn=shudder(.62, .75, 13, 5., 1.), travel=.45, hipZ=[(0, 0), (.5, .12), (1.3, .12), (1.9, 0)], claw=.6)
    act("pounce", "13_11", 1.35, [(0, 1.35), (.3, 1.78), (.42, 1.95), (.78, 2.3), (.92, 2.5), (1.35, 2.9)], hits=[.76], face=1.8, floor=None, gaze=1, nod=[(0, 4), (.5, -4), (.8, 8), (1.35, 4)],
        hipPitch=[(0, 0), (.3, 14), (.5, 40), (.72, 34), (.9, 16), (1.35, 0)], bend=[(0, 10), (.3, 24), (.6, 10), (.9, 34), (1.35, 14)], hipY=[(0, 0), (.3, -.1), (.5, -.05), (.76, -.12), (.92, -.36), (1.35, -.04)],
        **{f"foot{s}z": [(0, 0), (.42, 0), (.6, a), (.74, b), (.82, c), (1.35, c * .3)] for s, a, b, c in (("R", -.5, -.1, .22), ("L", -.62, -.42, -.24))}, **{f"foot{s}y": [(0, 0), (.42, 0), (.6, a), (.8, 0), (1.35, 0)] for s, a in (("R", .22), ("L", .1))},
        handR=[(0, -.3, .7, .1, 0), (.3, -.3, .8, -.1, .4), (.5, -.22, 1.5, .8, 1), (.78, -.16, 1.2, .75, 1), (.95, -.24, .5, .6, .9), (1.35, -.3, .8, .3, 0)], handL=[(0, .3, .7, .1, 0), (.3, .3, .8, -.1, .4), (.5, .22, 1.55, .8, 1), (.78, .16, 1.25, .75, 1), (.95, .3, .3, .5, .9), (1.35, .3, .8, .3, 0)],
        jaw=[(0, .3), (.4, 1), (.8, .2), (1.3, .3)], claw=.1)

    # ── noticing you ──
    act("roar", "120_02", 1.35, [(0, 4.95), (.4, 5.5), (.62, 5.75), (.95, 5.95), (1.35, 6.3)], face=5.8, nod=lambda t: -20 * smooth(t / .4) + 7 * np.sin(2*np.pi*11*t) * smooth((t-.45)/.1) * smooth((1.2-t)/.2), jaw=[(0, .3), (.4, 1), (1.1, 1), (1.35, .4)], claw=.05)
    # ── up off the ground: dead still, then too fast ──
    J = lambda a, b, c, d, e: [(0, a), (.35, a + .04), (.52, b), (.72, b + .06), (.95, c), (1.12, c + .05), (1.4, d), (1.6, e)]
    act("riseFront", "140_01", 1.6, J(1.1, 2.4, 3.6, 4.35, 4.75), face=4.75, nod=shudder(.55, .8, 10, 12.), tilt=[(0, 0), (.5, 24), (.95, -18), (1.4, 8), (1.6, 0)], jaw=.6, limpR=[(0, 0), (.9, 0), (1.3, .9), (1.6, .9)], limpL=[(0, 0), (.9, 0), (1.3, .9), (1.6, .9)])
    act("riseSide", "140_03", 1.6, J(1.3, 3.1, 4.6, 5.8, 6.2), face=6.2, tilt=[(0, 0), (.5, -26), (.95, 20), (1.6, 0)], nod=shudder(.5, .9, 9, 12.), jaw=.6)
    act("riseBack", "139_18", 1.6, J(.9, 2.2, 3.3, 4.6, 5.), face=5., tilt=[(0, 0), (.5, 22), (.95, -22), (1.6, 0)], nod=shudder(.5, .9, 9, 12.), jaw=.6)
    # ── down for good: the legs go from under it ──
    act("swept", "90_18", 1.5, [(0, .55), (.62, 1.36), (1.5, 2.6)], face=.5, floor=0., nod=shudder(.75, .6, 7, 9.), jaw=.7, claw=.5)
    return out
