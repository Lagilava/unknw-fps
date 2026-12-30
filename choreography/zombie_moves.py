"""Every move of the zombie: which recording it stands on, and the animator's keys over it.

A number is a recording from the CMU motion capture library (a real person playing a zombie, a gorilla, a bear, somebody
drunk or lame); a name is one of the zombie's own captured files in this folder. What makes them frightening is keyed here:
the head that stays on you while the body breaks up under it, arms that are dead weight, stillness and then too much speed.
"""
import numpy as np
from zombie_rig import FPS, Move, arm, blend, curve, elbows, mirrored, recording, take, loop, smooth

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

    # ── the slam: both fists, thrown by a body with real weight (weight.py) ──
    def slam():
        """It sinks to get under its own fists, heaves them up over its head, hangs, and drops everything on you. The heave and the aim are keys on the
        recording; what the mass does with them is worked out twice, once with somebody standing there and once without: then nothing stops the fists
        but the floor. Both are the same until they land, so the game can choose at that moment (`hammer`, `hammerMiss`)."""
        if only and not any("hammer" in o for o in only): return
        import weight
        middle = [(0, 0), (.26, .1), (.44, .25), (.62, .32), (.76, .28), (.9, .1), (1., 0), (1.9, 0)]
        heave = ((0, .36, .95, .35, .3), (.26, .32, .55, .55, 1), (.44, .34, 1.2, .55, 1), (.62, .11, 2.02, .1, 1), (.76, .08, 2., -.14, 1), (.9, .07, 1.75, .62, 1))
        down = dict(floor=dict(effort=[(0, 1), (1., 1), (1.1, .5), (1.3, .5), (1.5, .8), (1.9, 1)], trunk=[(0, 1), (1.02, 1), (1.1, .85), (1.25, .9), (1.45, 1), (1.9, 1)],
                               help=[(0, 1.6), (.85, 1.6), (1.05, 1.), (1.25, 1.), (1.4, 1.5), (1.9, 1.6)], warp=[(1.9, 6.75)], bend=[(.95, 16), (1.1, 26), (1.35, 26), (1.7, 14), (1.9, 0)], hipY=[(1., -.12), (1.12, -.26), (1.35, -.24), (1.9, 0)],
                               fists=((.98, .07, 1.05, .95, 1), (1.08, .13, .3, .92, 1), (1.35, .24, .14, .9, 1), (1.62, .34, .42, .72, 1), (1.9, .36, .72, .5, .9))),
                    foe=dict(effort=[(0, 1), (1., 1), (1.08, .45), (1.25, .4), (1.45, .8), (1.6, 1), (1.9, 1)], trunk=[(0, 1), (1.9, 1)], help=[(0, 1.6), (.85, 1.6), (1.9, 1.6)], warp=[(1.3, 6.42), (1.9, 6.75)], bend=[(.95, 16), (1.1, 12), (1.35, 8), (1.65, -4), (1.9, 0)], hipY=[(1., -.12), (1.12, -.2), (1.35, -.18), (1.9, 0)],
                             fists=((.98, .07, 1.05, .95, 1), (1.08, .09, .9, .9, 1), (1.35, .18, .55, .85, 1), (1.62, .3, .5, .7, 1), (1.9, .36, .72, .5, .9))))
        for name, onto_, foe in (("hammer", down["foe"], (0, .95)), ("hammerMiss", down["floor"], None)):
            hand = lambda side: [(t, side * x + float(curve(middle, t)), y, z, w) for t, x, y, z, w in heave + onto_["fists"]]
            plan = Move("hammer", take(R("120_02"), 1.9, [(0, 5.2), (.3, 5.5), (.62, 5.92), (.8, 6.05), (1., 6.4), *onto_["warp"]], 6.1), handL=hand(1), handR=hand(-1), elbowL=(.7, -.1, .7), elbowR=(-.7, -.1, .7),
                        gaze=[(0, .6), (.3, 1), (1., .9), (1.2, .5), (1.9, .9)], bend=[(0, 0), (.26, 26), (.62, -14), (.76, -24), *onto_["bend"]],
                        hipY=[(0, 0), (.26, -.12), (.62, .03), (.76, .05), *onto_["hipY"]], hipZ=[(0, 0), (.26, -.06), (.62, -.02), (.76, -.06), (1., .2), (1.15, .24), (1.9, 0)],
                        jaw=[(0, .2), (.5, .5), (.8, 1), (1., 1), (1.1, .3), (1.5, .5), (1.9, .2)], claw=[(0, .3), (.4, .9), (1.3, .9), (1.9, .3)])
            for p in plan.poses: elbows(p)
            poses, met = weight.carry(plan.poses, effort=onto_["effort"], trunk=onto_["trunk"], help=onto_["help"], foe=foe, foe_in=(.85, 1.2))
            for m in (played(name, poses, plan, [met[0][0]]), played(name.replace("hammer", "hammerLeft"), [mirrored(p) for p in poses], plan, [met[0][0]])): out.append(m)
    def played(name, poses, plan, lands): m = Move(name, poses, hits=lands); m.jaw, m.claw = plan.jaw, plan.claw; return m
    # ── blows ──
    # Each is thrown by the same body as the slam: coiled away first, then the hips go, the chest after them, the arm last, and what the arm weighs has
    # to be caught again. `name` stops on whoever stands there. `nameMiss` finds nobody: the arm drags the whole body round after it.
    def heavy(name, rec, seconds, warp, hits, face, keys, foe=None, miss=None, both=True, slack=.55, power=1.5, near=.85, rest=.16, elbow=-.3):
        if only and not any(o in name for o in only): return
        import weight
        h = hits[-1]; ease = [(0, 1), *[x for q in hits for x in ((q - .05, 1), (q + .05, slack), (q + .16, slack))], (h + .5, .85), (seconds, 1)]
        ease = [e for i, e in enumerate(ease) if i == 0 or e[0] > ease[i-1][0]]
        for tail, end in (("", foe or {}), ("Miss", miss)):
            if end is None: continue
            k = {**keys, **{x: [*keys.get(x, []), *v] for x, v in end.items()}}
            plan = Move(name, take(R(rec), seconds, warp, face), gaze=[(0, .6), (.2, 1), (h, .9), (h + .25, .5), (seconds, .9)], elbowR=(-.8, -.1, elbow), elbowL=(.8, -.1, elbow), **k)
            for p in plan.poses: elbows(p)
            at = (0, near) if near and foe and not tail else None
            poses, met = weight.carry(plan.poses, effort=ease, trunk=[(0, 1), (h + .04, 1), (h + .16, .8), (h + .4, .9), (seconds, 1)], help=1.6, power=power, foe=at, foe_in=(hits[0] - .08, hits[0] + rest))
            if at: lands = [t for t, what, _ in met if what == "foe"][:1] or hits
            elif tail: lands = [t for t, what, _ in met if what == "floor" and t > h - .1][:1]        # only a fist in the ground is heard
            else: lands = hits
            for m in [played(name + tail, poses, plan, lands)] + ([played(name + "Left" + tail, [mirrored(p) for p in poses], plan, lands)] if both else []): out.append(m)
            print(f"  {name + tail}: met {met}")
    def step(foot, lift, down, far, back, end): return {f"foot{foot}z": [(0, 0), (lift, 0), (down, far), (back, far), (end, 0)], f"foot{foot}y": [(0, 0), (lift, 0), ((lift + down) / 2, .13), (down, 0), (back, 0), ((back + end) / 2, .08), (end, 0)]}
    # A claw from behind its own shoulder, down across you.
    heavy("rake", "54_02", 1.45, [(0, 8.42), (.42, 8.78), (.6, 8.98), (.8, 9.2), (1.45, 9.5)], [.62], 8.98, dict(
            handR=[(0, -.4, 1., .25, .3), (.2, -.62, 1.1, -.05, .9), (.38, -.6, 1.72, -.34, 1), (.45, -.5, 1.86, -.2, 1), (.58, -.02, 1.36, .94, 1), (.64, .04, 1.2, .94, 1)], handL=[(0, .4, 1., .3, .3), (.4, .34, 1.25, .56, .9), (.62, .62, 1.05, -.1, .9), (.85, .6, .95, -.25, .9), (1.45, .4, .95, .2, .3)],
            twist=[(0, 0), (.2, -16), (.42, -36), (.5, -32), (.66, 24)], side=[(0, 0), (.42, 12), (.66, -10)], bend=[(0, 0), (.2, 0), (.44, -36), (.66, -30)], hipY=[(0, 0), (.2, -.1), (.44, -.03), (.66, -.12)], hipZ=[(0, 0), (.42, -.12), (.64, .22)],
            jaw=[(0, .2), (.45, 1), (.62, 1), (.8, .3), (1.45, .3)], claw=.1, **step("R", .46, .62, .3, 1.1, 1.4)),
        foe=dict(handR=[(.78, .12, 1.02, .85, 1), (1., .12, .68, .62, .9), (1.45, -.32, .95, .3, .3)], twist=[(.85, 20), (1.1, 8), (1.45, 0)], side=[(1.45, 0)], bend=[(.9, -30), (1.45, -18)], hipY=[(.85, -.14), (1.45, 0)], hipZ=[(.85, .24), (1.45, 0)]),
        miss=dict(handR=[(.72, .42, .92, .7, 1), (.86, .66, .62, .2, 1), (1.05, .5, .5, .3, 1), (1.45, -.25, .9, .35, .3)], twist=[(.86, 50), (1.05, 46), (1.45, 0)], side=[(.9, -16), (1.45, 0)], bend=[(.9, -14), (1.1, -14), (1.45, -18)], hipY=[(.88, -.24), (1.08, -.2), (1.45, 0)], hipZ=[(.88, .32), (1.45, 0)]))
    # One arm straight up and straight down, like an axe. With nobody under it, it goes on down and takes the body with it.
    heavy("chop", "120_02", 1.6, [(0, 1.7), (.46, 1.98), (.6, 2.2), (.8, 2.36), (1.6, 2.62)], [.64], 2.15, dict(
            handL=[(0, .4, 1., .3, .3), (.2, .5, .75, .1, .9), (.42, .3, 1.95, -.2, 1), (.52, .2, 2.05, -.08, 1), (.64, .04, 1.38, .94, 1)], handR=[(0, -.4, 1., .3, .3), (.42, -.42, 1.1, .55, .8), (.66, -.6, 1.05, -.3, .9), (.95, -.55, .9, -.2, .9), (1.6, -.4, .95, .2, .3)],
            twist=[(0, 0), (.42, 20), (.66, -16)], side=[(0, 0), (.44, -10), (.66, 6)], bend=[(0, 0), (.2, 12), (.48, -34), (.66, -44)], hipY=[(0, 0), (.2, -.12), (.48, .04), (.66, .02)], hipZ=[(0, 0), (.46, -.1), (.66, .2)], jaw=[(0, .3), (.48, 1), (.64, .9), (1., .2)], claw=.15),
        foe=dict(handL=[(.71, .07, 1.05, .85, 1), (.82, .12, .7, .75, 1), (1., .15, .52, .6, .9), (1.6, .35, .95, .3, .3)], twist=[(.9, -18), (1.6, 0)], side=[(1.6, 0)], bend=[(.85, -42), (1.1, -40), (1.6, -34)], hipY=[(.85, -.02), (1.6, 0)], hipZ=[(1.6, 0)]), slack=.9, rest=.08,
        miss=dict(handL=[(.76, .06, .2, .9, 1), (1.02, .1, .1, .86, 1), (1.25, .25, .4, .65, 1), (1.6, .35, .9, .3, .3)], twist=[(.8, -26), (1.05, -24), (1.6, 0)], side=[(1.6, 0)], bend=[(.8, -14), (1.08, -14), (1.6, -34)], hipY=[(.8, -.1), (1.05, -.1), (1.6, 0)], hipZ=[(.8, .24), (1.6, 0)]))
    # Wound up round its own ribs, then flung open: the arm is a chain with a weight on the end.
    heavy("backhand", "54_02", 1.35, [(0, 18.88), (.36, 19.05), (.5, 19.22), (.72, 19.4), (1.35, 19.62)], [.54], 19.2, dict(
            handL=[(0, .35, 1., .35, .3), (.18, .1, 1.1, .5, .9), (.36, -.42, 1.2, .34, 1), (.43, -.38, 1.28, .5, 1), (.54, .06, 1.4, .97, 1)], handR=[(0, -.4, 1., .3, .3), (.36, -.55, .95, -.2, .8), (.6, -.5, 1.05, .35, .9), (.85, -.4, 1.05, .45, .9), (1.35, -.4, .95, .25, .3)],
            twist=[(0, 0), (.18, -16), (.37, -44), (.43, -36), (.58, 14)], side=[(0, 0), (.37, 8), (.6, -6)], bend=[(0, 0), (.36, -4), (.58, -24)], hipY=[(0, 0), (.34, -.13), (.58, -.05)], hipZ=[(0, 0), (.36, -.08), (.56, .2)], jaw=[(0, .2), (.4, .8), (.9, .2)], claw=.25, **step("L", .4, .56, .26, 1., 1.32)),
        foe=dict(handL=[(.63, .56, 1.42, .66, 1), (.75, .74, 1.3, .15, 1), (.95, .6, 1., .05, .95), (1.35, .4, .95, .3, .3)], twist=[(.75, 36), (.92, 30), (1.35, 0)], side=[(1.35, 0)], bend=[(1.35, -20)], hipY=[(.8, -.08), (1.35, 0)], hipZ=[(1.35, 0)]), near=None,
        miss=dict(handL=[(.63, .66, 1.45, .55, 1), (.74, .84, 1.4, -.1, 1), (.92, .7, 1.1, -.35, 1), (1.35, .42, .95, .2, .3)], twist=[(.76, 52), (.92, 46), (1.35, 0)], side=[(.8, -12), (1.35, 0)], bend=[(.8, -26), (1.05, -8), (1.35, -20)], hipY=[(.78, -.04), (1., -.14), (1.35, 0)], hipZ=[(.8, .26), (1.35, 0)]))
    slam()
    # Two in one swing: where the first arm drags the body is where the second one starts from.
    def two(name, rec, warp, face, seconds, a, b, high, low, wide, up, elbow=-.3):
        side = lambda m, h, start: [(0, m * .4, 1., .3, .3), *start, (h - .22, m * wide, high, -.32, 1), (h - .13, m * wide * .85, high + .08, -.16, 1), (h, m * .03, 1.36, .93, 1), (h + .1, -m * .3, low + .24, .8, 1), (h + .24, -m * .3, low, .7, 1)]
        heavy(name, rec, seconds, warp, [a, b], face, dict(handR=[*side(-1, a, [(a - .42, -.55, 1.05, .05, .9)]), (b, -.52, 1., .05, .9), (b + .25, -.62, .95, -.1, .9), (seconds, -.4, .95, .25, .3)], handL=[*side(1, b, [(a - .2, .36, 1.2, .5, .8), (a, .55, 1.1, .1, 1)]), (b + .42, -.05, .72, .68, .95), (b + .56, .25, .82, .55, .9), (seconds, .35, .95, .3, .3)],
            twist=[(0, 0), (a - .2, -36), (a + .04, 22), (b - .18, 42), (b + .04, -24), (b + .24, -36), (b + .4, -32), (seconds, 0)], side=[(0, 0), (a - .2, 10), (b - .18, -12), (b + .24, 14), (seconds, 0)], bend=[(0, 0), (a - .18, -8 - up), (a + .06, 12 - up), (b - .16, -2 - up), (b + .08, 14 - up), (b + .26, 20 - up), (seconds, -up)],
            hipY=[(0, 0), (a - .3, -.1), (a - .14, -.02), (a + .06, -.13), (b - .14, -.04), (b + .1, -.18), (b + .28, -.22), (seconds, 0)], hipZ=[(0, 0), (a - .2, -.1), (a, .16), (b, .28), (b + .24, .32), (seconds, 0)],
            jaw=[(0, .2), (a - .1, 1), (a + .15, .5), (b - .1, 1), (b + .3, .3)], claw=.12, **step("R", a - .16, a, .24, b + .45, seconds - .04), **step("L", b - .16, b, .3, b + .3, b + .55)), both=False, slack=.6, elbow=elbow)
    two("rakeTwo", "54_02", [(0, 12.95), (.4, 13.25), (.56, 13.42), (.94, 13.62), (1.15, 13.74), (1.75, 14.)], 13.45, 1.75, .56, 1., 1.72, .72, .6, 34)
    # Wild swings: somebody fighting off a wasp, bent double and stamping. Left, right, left, each with its own wind-up. The arms are his own, only
    # thrown further out (`longer`), and the back turns with them. Never lay invented swings over a recording again: that is what this replaced.
    def longer(poses, keys):
        for i, p in enumerate(poses):
            for x in ("Left", "Right"): a = p.at(x + "Arm"); arm(p, x, a + (p.at(x + "Hand") - a) * float(curve(keys, i / FPS)))
        return poses
    def thrash():
        m = Move("thrash", longer(take(R("76_05"), 1.75, [(0, 1.5), (.34, 1.71), (.54, 1.91), (.72, 2.24), (.9, 2.48), (1.05, 2.65), (1.22, 2.82), (1.38, 2.96), (1.75, 3.12)], 2.3), [(0, 1), (.3, 1.1), (.5, 1.4), (.72, 1.45), (1.25, 1.4), (1.75, 1)]),
            hits=[.54, .9, 1.22], gaze=[(0, .7), (.3, 1), (1.75, .9)], twist=[(0, 0), (.34, 26), (.58, -38), (.74, -44), (.94, 36), (1.06, 34), (1.26, -34), (1.45, -22), (1.75, 0)],
            bend=[(0, 0), (.34, -10), (.58, 12), (.74, -8), (.94, 14), (1.06, -4), (1.26, 16), (1.5, 6), (1.75, 0)], side=[(0, 0), (.34, -8), (.58, 8), (.74, 8), (.94, -8), (1.26, 8), (1.75, 0)],
            hipZ=[(0, 0), (.34, -.1), (.56, .16), (.74, .16), (.92, .26), (1.05, .24), (1.24, .36), (1.45, .3), (1.75, 0)], hipY=[(0, 0), (.34, -.02), (.58, -.14), (.74, -.04), (.94, -.14), (1.06, -.05), (1.26, -.18), (1.75, -.02)],
            footRy=[(0, -.12), (.3, -.28), (.42, -.22), (.55, -.03), (.72, -.08), (.9, -.26), (1.05, -.3), (1.22, -.16), (1.4, -.07), (1.75, -.07)], footRz=[(0, 0), (.2, 0), (.55, .3), (1.5, .3), (1.75, .05)],
            footLz=[(0, 0), (.6, 0), (.76, .2), (1.45, .2), (1.7, 0)], footLy=[(0, 0), (.6, 0), (.68, .1), (.76, 0), (1.45, 0), (1.58, .08), (1.7, 0)],
            jaw=[(0, .3), (.4, 1), (.56, .6), (.8, 1), (1.3, 1), (1.75, .4)], claw=.1, nod=shudder(.4, 1., 9, 7.), tilt=[(0, 0), (.34, 12), (.56, -12), (.92, 14), (1.24, -12), (1.75, 0)])
        for p in m.poses: elbows(p)
        return m
    add("thrash", thrash)
    # Five claws in a second, left, right, left, right, left, thrown with the whole body: a gorilla's windmills at twice the speed. The hand
    # comes down on you over the top and goes back round the outside; the feet stamp forward under it and the head never holds still.
    H = (.32, .54, .75, .96, 1.18)
    def claws(m, mine, rest, end):                                                                 # `end`: where the arm drops when it is spent
        k = [(0, *rest, .3)]
        for h in mine: k += [(h - .11, m * .42, 1.93, .06, .75), (h - .045, m * .28, 1.8, .62, .9), (h, m * .12, 1.42, .9, .95), (h + .05, -m * .04, 1.05, .7, .95), (h + .1, m * .22, .86, .58, .85), (h + .15, m * .56, .92, .34, .8), (h + .2, m * .58, 1.12, -.04, .7)]
        return k + [(1.5, *end, .9)]
    pulse = lambda low, high, *end: [(0, 0), (.16, -9)] + [x for h in H for x in ((h - .07, low), (h + .05, high))] + [*end]
    sway = lambda a: [(0, 0), (.16, a * .7)] + [(h + .03, -a if i % 2 == 0 else a) for i, h in enumerate(H)] + [(1.5, 0)]
    act("frenzy", "28_15", 1.5, [(0, 6.42), (.32, 6.86), (.54, 7.54), (.75, 8.2), (.84, 8.72), (.96, 9.24), (1.18, 9.45), (1.5, 9.62)], hits=H, face=7.3, gaze=.9,
        handL=claws(1, H[::2], (.46, 1.55, -.3), (.56, .95, .12)), handR=claws(-1, H[1::2], (-.4, 1.25, .3), (-.52, .86, .3)), elbowL=(1, -.2, 0), elbowR=(-1, -.2, 0), bend=pulse(6, 26, (1.5, 0)), twist=sway(17), side=sway(-9),
        hipZ=[(0, 0), (.16, -.1), (.34, .14), (.56, .2), (.77, .26), (.98, .3), (1.2, .32), (1.5, 0)], hipY=[(0, 0), (.16, .02)] + [x for h in H for x in ((h - .08, -.01), (h + .05, -.09))] + [(1.5, 0)],
        footRz=[(0, 0), (.16, 0), (.34, .26), (.76, .26), (.96, .4), (1.24, .4), (1.45, 0)], footRy=[(0, 0), (.16, 0), (.25, .13), (.34, 0), (.76, 0), (.86, .11), (.96, 0), (1.24, 0), (1.35, .08), (1.45, 0)],
        footLz=[(0, 0), (.37, 0), (.55, .28), (1.02, .28), (1.18, .34), (1.28, .34), (1.5, 0)], footLy=[(0, 0), (.37, 0), (.46, .13), (.55, 0), (1.02, 0), (1.1, .1), (1.18, 0), (1.28, 0), (1.39, .08), (1.5, 0)],
        nod=shudder(.2, 1.15, 10, 8.), turn=shudder(.2, 1.15, 13, 6.5, 1.), tilt=sway(16), jaw=[(0, .3), (.2, 1), (.44, .5), (.56, 1), (.67, .5), (.78, 1), (.9, .5), (1.2, 1), (1.5, .4)], claw=.12)
    act("latch", "zombie neck bite", 1.9, [(0, .2), (.42, .8), (.6, 1.1), (1.3, 2.4), (1.6, 3.2), (1.9, 3.6)], hits=[.5, 1.2], face=0., jaw=[(0, .3), (.4, 1), (.55, .1), (.9, .7), (1.2, 0), (1.6, .6)], nod=shudder(.62, .75, 11, 6.), turn=shudder(.62, .75, 13, 5., 1.), travel=.45, hipZ=[(0, 0), (.5, .12), (1.3, .12), (1.9, 0)], claw=.6)
    def pounce():
        """Off both feet and at your throat. In the air the legs trail together; they land one ahead of the other and stay where they land."""
        P = take(R("13_11"), 1.35, [(0, 1.35), (.3, 1.78), (.42, 1.95), (.78, 2.3), (.92, 2.5), (1.35, 2.9)], 1.8); t = np.arange(len(P)) / FPS
        feet = np.array([(p.at("LeftFoot")[2] + p.at("RightFoot")[2]) / 2 for p in P]); down = .87
        for i, p in enumerate(P): p.p[2] += (.1 - feet[i] if t[i] >= down else (.1 - feet[int(down * FPS + .5)]) * smooth((t[i] - .45) / (down - .45)))      # the recording comes back to where it began: not on planted feet
        trail = lambda ahead, end: [(0, 0), (.42, 0), (.6, -.3 + ahead), (.68, -.26 + ahead), (.85, end), (1.35, end)]
        return Move("pounce", P, hits=[.76], floor=None, gaze=1, nod=[(0, 4), (.5, -4), (.8, 8), (1.35, 4)],
            hipPitch=[(0, 0), (.3, 14), (.5, 34), (.7, 26), (.9, 12), (1.35, 0)], bend=[(0, 10), (.3, 24), (.6, 10), (.9, 34), (1.1, 38), (1.35, 26)], hipY=[(0, 0), (.3, -.1), (.5, -.05), (.76, -.04), (.98, -.2), (1.35, -.06)],
            footRz=trail(.05, .16), footLz=trail(-.05, -.16), footRy=[(0, 0), (.42, 0), (.6, .1), (.82, 0), (1.35, 0)], footLy=[(0, 0), (.42, 0), (.6, .08), (.82, 0), (1.35, 0)],
            handR=[(0, -.3, .7, .1, 0), (.3, -.3, .8, -.1, .4), (.5, -.3, 1.62, .7, 1), (.78, -.14, 1.15, .75, 1), (.95, -.26, .7, .55, .9), (1.35, -.4, .85, .3, .6)], handL=[(0, .3, .7, .1, 0), (.3, .3, .8, -.1, .4), (.5, .34, 1.45, .6, 1), (.74, .3, 1.5, .7, 1), (.86, .12, 1.05, .75, 1), (1.05, .3, .62, .5, .9), (1.35, .42, .9, .25, .6)],
            jaw=[(0, .3), (.4, 1), (.8, .2), (1.3, .3)], claw=.1)
    add("pounce", pounce)

    # These keep their own timing, and only carry their mass: arms whip and overrun, and whatever has jumped has to come down.
    def weigh(name, help=1.8, **k):
        import weight
        for m in out:
            if m.name == name: m.poses, _ = weight.carry(m.poses, help=help, **k)
    for m in out:
        if m.name == "frenzy":                                                                      # spent, the arms drop as arms do: palms in, elbows back
            for i, p in enumerate(m.poses): q = p.copy(); elbows(q); m.poses[i] = blend(p, q, smooth((i / FPS - 1.12) / .22))
    weigh("frenzy", power=1.9)
    weigh("latch", power=1.2)
    weigh("thrash", power=2.2)
    weigh("pounce", power=1.8, help=[(0, 1.8), (.8, 1.8), (.9, 3), (1.35, 4)], effort=[(0, 1), (.74, 1), (.82, .5), (1., .5), (1.2, 1)], trunk=[(0, 1), (.8, 1), (.9, .8), (1.05, .85), (1.25, 1)], air=[(0, 0), (.42, 0), (.5, 1), (.76, 1), (.86, 0), (1.35, 0)])

    # ── noticing you ──
    # The Warden is down and something in its head has stopped. It halts, comes up out of its crouch, and turns its face to the sky; then it looks at you.
    act("lift", "zombie idle", 1.25, [(0, .2), (1.25, 1.3)], nod=[(0, 10), (.16, 16), (.42, -44), (.78, -48), (.9, -8), (1.25, 4)], bend=[(0, 20), (.14, 23), (.36, 8), (.64, -11), (.84, -13), (1, 12), (1.25, 24)],
        tilt=[(0, 0), (.45, 14), (.72, 17), (.9, -8), (1.25, 0)], gaze=[(0, .4), (.2, 0), (.8, 0), (.92, 1), (1.25, 1)], limpR=.35, limpL=.35, wind=.45, hipY=[(0, -.06), (.45, .01), (.8, .01), (.95, -.08), (1.25, -.07)], jaw=[(0, .3), (.45, .9), (.8, 1), (.95, .5), (1.25, .8)], claw=[(0, .3), (.45, 0), (.95, .6), (1.25, .6)])
    act("roar", "120_02", 1.35, [(0, 4.95), (.4, 5.5), (.62, 5.75), (.95, 5.95), (1.35, 6.3)], face=5.8, nod=lambda t: -20 * smooth(t / .4) + 7 * np.sin(2*np.pi*11*t) * smooth((t-.45)/.1) * smooth((1.2-t)/.2), jaw=[(0, .3), (.4, 1), (1.1, 1), (1.35, .4)], claw=.05)
    # ── up off the ground: dead still, then too fast ──
    J = lambda a, b, c, d, e: [(0, a), (.35, a + .04), (.52, b), (.72, b + .06), (.95, c), (1.12, c + .05), (1.4, d), (1.6, e)]
    act("riseFront", "140_01", 1.6, J(1.1, 2.4, 3.6, 4.35, 4.75), face=4.75, nod=shudder(.55, .8, 10, 12.), tilt=[(0, 0), (.5, 24), (.95, -18), (1.4, 8), (1.6, 0)], jaw=.6, limpR=[(0, 0), (.9, 0), (1.3, .9), (1.6, .9)], limpL=[(0, 0), (.9, 0), (1.3, .9), (1.6, .9)])
    act("riseSide", "140_03", 1.6, J(1.3, 3.1, 4.6, 5.8, 6.2), face=6.2, tilt=[(0, 0), (.5, -26), (.95, 20), (1.6, 0)], nod=shudder(.5, .9, 9, 12.), jaw=.6)
    act("riseBack", "139_18", 1.6, J(.9, 2.2, 3.3, 4.6, 5.), face=5., tilt=[(0, 0), (.5, 22), (.95, -22), (1.6, 0)], nod=shudder(.5, .9, 9, 12.), jaw=.6)
    # ── down for good: the legs go from under it ──
    act("swept", "90_18", 1.5, [(0, .55), (.62, 1.36), (1.5, 2.6)], face=.5, floor=0., nod=shudder(.75, .6, 7, 9.), jaw=.7, claw=.5)
    return out
