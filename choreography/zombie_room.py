"""How near a zombie may stand while it strikes: worked out for every frame of a blow against the player's own body, so that
its claws rake you and its head and chest stay outside you. zombies.py writes it into the motion file, the game keeps to it."""
import numpy as np
from scipy.ndimage import distance_transform_edt, gaussian_filter1d, maximum_filter1d, map_coordinates
import contact as K
import zombie_rig as R

TOUCH, RAKE = .02, .05                                   # metres in: its head and body into any of you, a hand going by into your head and body
CELL = .02; S = K.S
WAYS = {"front": (-40, 0, 40), "side": (80, -80), "back": (180,)}

HAND = np.array(["Hand" in b or "ForeArm" in b for b in K.MAIN])


class Player:
    """How deep inside the player a point is, without the gun, which they can move: in all of them, and without the arms."""
    def __init__(s):
        v = K.Victim(); P = v.P[0] * S; keep = ~v.gun & v.outer; F = v.F[keep[v.F].all(1)]; used = np.unique(F); s.lo = P[used].min(0) - .06; n = np.ceil((P[used].max(0) + .06 - s.lo) / CELL).astype(int)
        g = np.stack(np.meshgrid(*(np.arange(k) for k in n), indexing="ij"), -1).reshape(-1, 3) * CELL + s.lo; s.gun = P[v.gun]
        inside = np.abs(K.wind(g.astype("f4"), P.astype("f4"), F.astype("i4"))) > .5; at = {b.replace("mixamorig", ""): q * S for b, q in zip(v.bones, v.BP[0])}
        def off(a, b): a, b = at[a], at[b]; k = np.clip((g - a) @ (b - a) / ((b - a) @ (b - a)), 0, 1); return np.linalg.norm(g - a - k[:, None] * (b - a), axis=1)
        arms = np.min([off(x + a, x + b) for x in ("Left", "Right") for a, b in (("Arm", "ForeArm"), ("ForeArm", "Hand"), ("Hand", "HandMiddle1"))], 0); trunk = np.min([off("Hips", "Spine1"), off("Spine1", "Neck"), off("Neck", "Head")], 0) - .08
        s.all, s.trunk = (distance_transform_edt(x.reshape(n)) * CELL for x in (inside, inside & (trunk < arms)))
    def deep(s, field, q): return map_coordinates(field, ((q - s.lo) / CELL).T, order=1, mode="constant").max()


def spin(q, a): c, s = np.cos(a), np.sin(a); return np.stack([q[:, 0] * c + q[:, 2] * s, q[:, 1], -q[:, 0] * s + q[:, 2] * c], 1)
def skin(p, D):
    """The skin as the game stands it, on its own spot and facing +z."""
    d = np.array([D[b] for b in K.ALL]); P = np.zeros((len(K.ALL), 3)); P[0] = p
    for i, u in enumerate(K.UPS):
        if u >= 0: P[i] = P[u] + d[u] @ K.OFF[i]
    return K.pose(K.V0, K.W0, P, d) * S + [0, .016, -.014]


def nearest(player, V, way, part=None, lo=.3, hi=1.7):
    """The smallest distance at which nothing goes in deeper than a touch. `part`: only its body (0), or only its hands (1)."""
    a = np.radians(way); Q = spin(V, a + np.pi); off = np.array([np.sin(a), 0, np.cos(a)]); sets = [x for i, x in enumerate(((Q[~HAND], player.all, TOUCH), (Q[HAND], player.trunk, RAKE))) if part in (None, i)]
    fits = lambda d: all(player.deep(f, q + off * d) < most + CELL / 2 for q, f, most in sets)
    d = hi
    while d > lo and fits(d - .05): d -= .05
    return d
def room(player, frames, ways=WAYS["front"], part=None): return np.array([max(nearest(player, V, w, part) for w in ways) for V in frames])
def smooth(d):
    """No jolts: out in good time before the arm comes, back in after it."""
    return gaussian_filter1d(maximum_filter1d(d, 3, mode="nearest"), 1.3, mode="nearest")


AT = (0, 25)                                             # beside the gun, where the game has it stand
def reaching(player, moves):
    """A blow that is thrown at somebody has to get there: where the hand would pass in front of them, the arm is let out until it does."""
    for m in moves:
        body = smooth(room(player, [skin(p.p, R.whole(p, 0, .5)) for p in m.poses], AT, 0)); hand = room(player, [skin(p.p, R.whole(p, 0, .5)) for p in m.poses], AT, 1); base = [p.copy() for p in m.poses]
        for t in m.hits:
            i0 = int(round(t * R.FPS)); look = range(max(1, i0 - 2), min(len(base) - 1, i0 + 5)); lack = min(body[i] - hand[i] for i in look)
            if lack < .06: continue
            best = None
            for s in ("Left", "Right"):
                for i in look:
                    w = base[i].at(s + "Hand"); to = np.array([np.clip(w[0], -.14, .14), np.clip(w[1], .95, 1.6), (body[i] - .15) / S - .12]); go = (base[i + 1].at(s + "Hand") - base[i - 1].at(s + "Hand")) * R.FPS / 2
                    cost = np.linalg.norm(to - w) - .06 * np.linalg.norm(go)
                    if best is None or cost < best[0]: best = (cost, s, i, to - w)
            _, s, i, d = best; print(f"  {m.name} {t}: {s} hand let out {np.linalg.norm(d) * 100:.0f} cm at {i / R.FPS:.2f}")
            for j, p in enumerate(m.poses):
                k = np.exp(-((j - i) / 3.2) ** 2)
                if k > .02: R.arm(p, s, p.at(s + "Hand") + d * k)
def landing(player, frames, hits):
    """The seconds at which the claws are really there: the first frame at which they get to somebody as near as its body can stand."""
    body, hand = smooth(room(player, frames, AT, 0)), room(player, frames, AT, 1); out = []
    for t in hits:
        i = int(round(t * R.FPS)); look = [j for j in range(max(0, i - 2), min(len(frames), i + 6)) if not out or j / R.FPS > out[-1] + .12]; there = [j for j in look if hand[j] > body[j] + .03]
        out.append(round((there[0] if there else max(look, key=lambda j: hand[j] - body[j])) / R.FPS, 3))
    return out
def distances(player, frames, hits, ways):
    """How near it may stand at each frame. Once the last claw has landed you are thrown back, so from there on only its body counts."""
    d = room(player, frames, ways, 0); last = int(round(hits[-1] * R.FPS)) + 2 if hits else 0
    if last: d[:last] = np.maximum(d[:last], room(player, frames[:last], ways, 1))
    return smooth(d)
