"""The three moves in which a zombie has you, worked out against the player's body (contact.py).

    python choreography/zombie_holds.py <folder with the recordings> [latch pounce climb] [--film <folder>]     # about a minute each

Writes held-moves.npz, which zombies.py then puts in Blender and in the game's file. Without this run zombies.py uses the
moves as they were last worked out. The way it moves is the recording in zombie_moves.py; here is what it holds, and where.

All three end in the same grip: it hangs on the player's left side, past the muzzle, with one arm round the backpack, the
other hand on the upper arm, and its teeth in the bare side of the neck. In a rifle hold that is the only way to a neck.
Places are metres in the player's frame: x to their left, z ahead. Angles are where the zombie faces, 180 is at the player.
"""
import sys
from contact import *

OUT = HERE / "held-moves.npz"
YAW = 232                                                                      # hanging on
# seconds after the first bite: hips (left, height, ahead), as it bites, tears its head back and bites again
CLING = [(-.28, .62, .98, .46), (0, .56, .95, .4), (.42, .6, .97, .42), (.6, .63, .98, .46), (.82, .56, .94, .4), (1.18, .6, .96, .42), (1.36, .7, .96, .52), (1.6, .82, 1.05, .64)]


def spots(vic):
    return dict(neck=vic.spot("Neck", (.02, 1.44, .135), (.75, .42, .5), 9), pack=vic.spot("Spine2", (.06, 1.36, -.2), (.45, .1, -.85)),
                arm=vic.spot("LeftArm", (.1, 1.33, .33), (.75, .3, .6), 9),
                thigh=vic.spot("LeftUpLeg", (.18, .68, .24), (.9, .1, .35), 1), back=vic.spot("LeftUpLeg", (.1, .66, .06), (.5, .0, -.85), 1), front=vic.spot("LeftUpLeg", (.1, .56, .36), (.2, .1, 1), 1))


def teeth(s, a, b, end):
    """In at `a`, worried like a dog with a rat, torn back, in again at `b`, until `end`."""
    return dict(bites=(a, b, end), spot=s["neck"], up=(-.35, .9, -.25), off=[(0, .3), (a - .25, .2), (a - .1, .1), (a, -.006), (b - .4, -.006), (b - .22, .17), (b - .1, .12), (b, -.008), (end - .02, -.004), (end + .12, .2), (end + .42, .35)],
                w=[(0, 0), (a - .4, 0), (a - .2, .4), (a - .04, 1), (end, 1), (end + .1, 0), (99, 0)], shake=[(a + .08, .36, 7, 4.2), (b + .06, .3, 8, 4.6)])


def grips(s, right, left, end):
    return [dict(side="Left", **{"from": left, "to": end - .02}, spot=s["arm"], fingers=(-.45, .85, -.2), grip=2.), dict(side="Right", **{"from": right, "to": end + .02}, spot=s["pack"], fingers=(-.8, .2, -.3), grip=2.)]


def latch(s):
    return dict(grab=.42, letgo=1.88, yaw=[(0, 197), (.42, YAW), (2.3, YAW)], hands=grips(s, .5, .44, 1.88), mouth=[teeth(s, .7, 1.52, 1.88)],
        jaw=[(0, .3), (.3, 1), (.62, 1), (.71, .42), (1.1, .36), (1.2, .7), (1.44, 1), (1.53, .42), (1.86, .36), (2.05, .9), (2.3, .4)],
        hips=[(0, .36, 1., 1.15), (.2, .46, .94, .82)] + [(.7 + t, *k) for t, *k in CLING],
        feet=dict(Right=[(0, .25, 0, 1.05, 197, 1), (.12, .25, 0, 1.05, 200, 1), (.26, .3, .13, .55, 225, 1), (.4, .36, 0, .06, 238, 1), (1.95, .36, 0, .06, 238, 1), (2.1, .55, .1, .3, 235, 1), (2.25, .72, 0, .5, 232, 1), (2.3, .72, 0, .5, 232, 1)],
                  Left=[(0, .52, 0, 1.3, 200, 1), (.24, .52, 0, 1.3, 205, 1), (.38, .6, .12, .9, 222, 1), (.52, .66, 0, .6, 232, 1), (2.3, .66, 0, .6, 232, 1)]),
        prior=[(0, 1), (.4, .25), (1.9, .25), (2.2, 1)])


def pounce(s):
    a = 1.2; away = lambda d: (d * .78, d * .63)                                  # it comes in along the line it ends on
    run = lambda t, y, d: (t, away(d)[0], y, away(d)[1])
    return dict(grab=.74, letgo=2.34, yaw=[(0, YAW), (2.76, YAW)], hands=grips(s, .84, .78, 2.34), mouth=[teeth(s, a, 2., 2.34)],
        jaw=[(0, .4), (.4, 1), (1.12, 1), (1.21, .42), (1.6, .36), (1.7, .7), (1.92, 1), (2.01, .42), (2.34, .36), (2.5, .9), (2.76, .4)],
        hips=[run(0, .86, 3.6), run(.24, .62, 3.1), run(.32, .64, 2.95), run(.44, .94, 2.5), run(.6, 1.1, 1.75), run(.74, 1.1, 1.12), run(.86, 1.02, .84), run(.98, .93, .76)] + [(a + t, *k) for t, *k in CLING[1:]],
        # the legs come swinging in under it and catch the ground
        feet=dict(Right=[(0, .3, 0, 0, 238, 0), (.86, .5, .3, .3, 236, 0), (1., .36, .02, .08, 238, 1), (1.04, .36, 0, .06, 238, 1), (2.41, .36, 0, .06, 238, 1), (2.56, .55, .1, .3, 235, 1), (2.7, .72, 0, .5, 232, 1), (2.76, .72, 0, .5, 232, 1)],
                  Left=[(0, .3, 0, 0, 232, 0), (.96, .9, .3, .8, 230, 0), (1.12, .68, .02, .62, 232, 1), (1.16, .66, 0, .6, 232, 1), (2.76, .66, 0, .6, 232, 1)]),
        prior=[(0, 1), (.7, 1), (.95, .3), (2.36, .25), (2.6, 1)], keep=[(0, 3), (.55, 3), (.74, .3), (.9, 0), (3, 0)])


def climb(s):
    a = 1.86
    return dict(grab=.38, letgo=2.82, yaw=[(0, 212), (1.1, 215), (1.6, YAW), (3.6, 222)],
        hands=[dict(side="Right", **{"from": .38, "to": 1.}, spot=s["back"], fingers=(-.85, 0, -.1), grip=2.5), dict(side="Left", **{"from": .36, "to": 1.24}, spot=s["front"], fingers=(-.85, .1, -.1), grip=2.5), *grips(s, 1.28, 1.52, 2.82)],
        mouth=[dict(spot=s["thigh"], up=(-.2, .75, -.6), off=[(0, .4), (.4, .2), (.54, .1), (.62, -.006), (1., -.004), (1.12, .2), (4, .3)], w=[(0, 0), (.3, 0), (.46, .5), (.58, 1), (1., 1), (1.1, 0), (9, 0)], shake=[(.68, .3, 12, 5.)]), teeth(s, a, 2.5, 2.82)],
        jaw=[(0, .4), (.3, 1), (.55, 1), (.63, .42), (.98, .36), (1.08, 1), (1.78, 1), (1.87, .42), (2.18, .36), (2.28, .7), (2.42, 1), (2.51, .42), (2.8, .36), (2.95, .9), (3.6, .4)],
        hips=[(0, .72, .74, 1.12), (.18, .84, .6, 1.3), (.4, .68, .66, 1.0), (.62, .66, .64, .92), (1., .7, .6, .94), (1.2, .68, .68, .84), (1.45, .64, .84, .62)] + [(a + t, *k) for t, *k in CLING[1:3]] + [(2.35, .63, .98, .46), (2.5, .56, .94, .4), (2.82, .6, .96, .42), (3., .72, .84, .66), (3.24, .8, .74, .92), (3.6, .8, .74, .95)],
        feet=dict(Right=[(0, .7, .05, 1.55, 212, .4), (.4, .78, .02, 1.3, 212, .5), (1.02, .78, .02, 1.3, 212, 1), (1.18, .62, .12, .7, 225, 1), (1.34, .4, 0, .12, 238, 1), (2.9, .4, 0, .12, 238, 1), (3.04, .6, .12, .7, 225, 1), (3.2, .75, .05, 1.2, 220, .5), (3.6, .75, .05, 1.35, 218, .4)],
                  Left=[(0, 1.2, .05, 1.35, 212, .4), (.4, 1.12, .02, 1.1, 214, .5), (1.3, 1.12, .02, 1.1, 214, 1), (1.46, .9, .12, .85, 224, 1), (1.6, .68, 0, .62, 232, 1), (3.05, .68, 0, .62, 232, 1), (3.2, .95, .1, .95, 225, .6), (3.6, 1.15, .05, 1.2, 222, .4)]),
        prior=[(0, 1), (.36, .3), (2.84, .25), (3.2, 1)], keep=[(0, 2), (.3, 0), (3., 0), (3.4, 2)])


def scene(move, spec, vic, first=None):
    """The move as the recordings give it, stood where it belongs in the player's frame. The leap and the climb go over into the bite already worked out."""
    t = np.arange(len(move.poses)) / R.FPS
    spec["hips"] = [(k[0], k[1] / S, k[2], k[3] / S, 0) for k in spec["hips"]]
    spec["feet"] = {s: [(k[0], k[1] / S, k[2], k[3] / S, *k[4:]) for k in v] for s, v in spec["feet"].items()}
    yaw, at = R.curve(spec["yaw"], t), np.array([R.curve([(k[0], k[j]) for k in spec["hips"]], t) for j in (1, 2, 3)]).T
    poses = []
    for i, p in enumerate(move.poses): q = R.turned(p, yaw[i], p.p * [1, 0, 1]); q.p = at[i]; poses.append(q)
    grab = [max([R.smooth((x - h["from"]) / .1) * (1 - R.smooth((x - h["to"]) / .12)) for h in spec["hands"]]) for x in t]
    begin(poses, dict(spec, hands=[h for h in spec["hands"] if first is None or h["to"] < spec["mouth"][-1]["bites"][0]]), vic); D = []
    for i, p in enumerate(poses): g = R.whole(p, move.jaw[i], .3 + .3 * grab[i]); D.append([g[b] for b in ALL])
    D = np.array(D)
    if first is not None:
        a, b, end = spec["mouth"][-1]["bites"]; there = np.interp(t, [a - .28, a, b, end, end + .4], [.42, .7, 1.52, 1.88, 2.28]) * R.FPS
        for i in range(len(t)):
            k = R.smooth((t[i] - a + .42) / .24) * (1 - R.smooth((t[i] - end) / .3))
            if k: q = first[min(int(round(there[i])), len(first) - 1)]; D[i] = [R.mix(x, y, k) for x, y in zip(D[i], q)]
    return dict(p=np.array([p.p for p in poses]), D=D)


def handed(spec, r, vic):
    """What the game needs to do the same to somebody who moves about: where the zombie stands in the player's frame (metres, and
    where it faces in degrees), and where its head and wrists are, seen from the bone each of them holds."""
    t, v = r["t"], r["v"]; path = np.array([R.curve([(k[0], k[1]) for k in spec["hips"]], t) * S, R.curve([(k[0], k[3]) for k in spec["hips"]], t) * S, R.curve(spec["yaw"], t)]).T
    grips = [("Head", m["spot"][0], m["w"][1][0], next(k[0] for k in m["w"][3:] if k[1] == 0)) for m in spec["mouth"]] + [(h["side"] + "Hand", h["spot"][0], h["from"] - .12, h["to"] + .1) for h in spec["hands"]]; out = []
    for part, bone, a, b in grips:
        j = vic.bones.index(bone); q = r["P"][:, IX[part]]; out.append(np.einsum("fji,fj->fi", v["BR"][:, j], q - v["BP"][:, j]) * S)
    return path, [(*g[:2], str(round(g[2], 3)), str(round(g[3], 3))) for g in grips], np.array(out)


def solve_all(folder, names, film_to=None, iters=(480, 340)):
    from zombie_moves import build
    vic = Victim(); s = spots(vic); out = {}; first = np.load(OUT)["latch_D"].astype(float) if OUT.exists() and "latch" not in names else None
    for m in sorted(build(folder, names), key=lambda m: m.name != "latch"):
        if m.name not in names: continue
        spec = globals()[m.name](s); r = solve(scene(m, spec, vic, first), spec, vic, iters=iters); report(r, vic, 3)
        out[m.name + "_p"], out[m.name + "_D"] = r["p"].astype("f4"), r["D"].astype("f4")
        out[m.name + "_path"], out[m.name + "_grips"], out[m.name + "_at"] = handed(spec, r, vic)
        if m.name == "latch": first = r["D"]
        if film_to:
            np.save(f"{film_to}/{m.name}.npy", dict(P=r["P"], D=r["D"], v=r["v"], t=r["t"], L=r["L"]), allow_pickle=True)
            t = spec["film"] if "film" in spec else [m.hits[0] - .3, m.hits[0] - .12, *[x for h in m.hits for x in (h, h + .25)]]
            film(r, vic, f"{film_to}/{m.name}.jpg", t, cams=[(20, 1.6), (75, 1.7), (150, 1.9), (200, 1.9), (300, 1.5)], size=400, look=(.15, 1.1 if m.name != "latch" else 1.3, .2), dist=2.8 if m.name != "latch" else 2.2)
    return out


if __name__ == "__main__":
    a = sys.argv[1:]; film_to = a[a.index("--film") + 1] if "--film" in a else None; it = tuple(map(int, a[a.index("--iters") + 1].split(","))) if "--iters" in a else (480, 340)
    names = [n for n in a[1:] if n in ("latch", "pounce", "climb")] or ["latch", "pounce", "climb"]
    new = solve_all(a[0], names, film_to, it); old = dict(np.load(OUT)) if OUT.exists() else {}; old.update(new); np.savez_compressed(OUT, **old)
