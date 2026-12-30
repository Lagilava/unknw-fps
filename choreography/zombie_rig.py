"""The zombie as an animator's puppet: recordings laid on its own skeleton, then posed, weighted and planted on top.

A pose is one turn per joint, measured from the T-pose in the body's own space (x to its left, y up, z ahead), so a
turn taken from any recording fits. `take` reads a stretch of a recording, `loop` closes a gait into a cycle, and a
Move's channels are the animator's keys on top of it: hips, back, head, hands, jaw, and arms left to hang by their
own weight. The feet stay where the recording put them whatever is done above.
"""
import json, struct
from pathlib import Path
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
FPS = 30
BONES = ["Hips", "Spine", "Spine1", "Spine2", "Neck", "Head", "LeftShoulder", "LeftArm", "LeftForeArm", "LeftHand",
         "RightShoulder", "RightArm", "RightForeArm", "RightHand", "LeftUpLeg", "LeftLeg", "LeftFoot", "LeftToeBase",
         "RightUpLeg", "RightLeg", "RightFoot", "RightToeBase"]
UP = dict(Spine="Hips", Spine1="Spine", Spine2="Spine1", Neck="Spine2", Head="Neck")
for s in ("Left", "Right"):
    UP |= {s + "Shoulder": "Spine2", s + "Arm": s + "Shoulder", s + "ForeArm": s + "Arm", s + "Hand": s + "ForeArm",
           s + "UpLeg": "Hips", s + "Leg": s + "UpLeg", s + "Foot": s + "Leg", s + "ToeBase": s + "Foot"}
X, Y, Z = np.eye(3)

# ── turns ──
def mat(q):
    q = np.asarray(q, float); q = q / np.linalg.norm(q, axis=-1, keepdims=True); x, y, z, w = np.moveaxis(q, -1, 0)
    return np.stack([1-2*(y*y+z*z), 2*(x*y-z*w), 2*(x*z+y*w), 2*(x*y+z*w), 1-2*(x*x+z*z), 2*(y*z-x*w), 2*(x*z-y*w), 2*(y*z+x*w), 1-2*(x*x+y*y)], -1).reshape(q.shape[:-1] + (3, 3))
def quat(m):
    K = np.array([[m[0,0]-m[1,1]-m[2,2], 0, 0, 0], [m[0,1]+m[1,0], m[1,1]-m[0,0]-m[2,2], 0, 0], [m[0,2]+m[2,0], m[1,2]+m[2,1], m[2,2]-m[0,0]-m[1,1], 0],
                  [m[2,1]-m[1,2], m[0,2]-m[2,0], m[1,0]-m[0,1], m.trace()]]) / 3
    return np.linalg.eigh(K, UPLO="L")[1][:, -1]
def about(axis, degrees):
    a = np.radians(degrees); K = np.array([[0, -axis[2], axis[1]], [axis[2], 0, -axis[0]], [-axis[1], axis[0], 0]])
    return np.eye(3) + np.sin(a) * K + (1 - np.cos(a)) * (K @ K)
def arc(a, b):
    a, b = a / np.linalg.norm(a), b / np.linalg.norm(b); c = np.cross(a, b); s = np.linalg.norm(c)
    return np.eye(3) if s < 1e-7 else about(c / s, np.degrees(np.arctan2(s, a @ b)))
def mix(a, b, w):
    """Between two turns, the short way."""
    if w <= 0: return a
    if w >= 1: return b
    d = b @ a.T; t = np.arccos(np.clip((np.trace(d) - 1) / 2, -1, 1))
    if t < 1e-6: return b
    if t > 3.1: q, r = quat(a), quat(b); q = q * (1 - w) + r * w * np.sign(q @ r or 1); return mat(q)
    n = np.array([d[2,1]-d[1,2], d[0,2]-d[2,0], d[1,0]-d[0,1]]) / (2 * np.sin(t))
    return about(n, np.degrees(t * w)) @ a
unit = lambda v: v / max(1e-9, np.linalg.norm(v))
def smooth(x): x = np.clip(x, 0, 1); return x * x * (3 - 2 * x)

# ── files ──
def glb(path):
    raw = open(path, "rb").read(); n = struct.unpack("<I", raw[12:16])[0]; g = json.loads(raw[20:20+n]); data = raw[28+n:]
    def acc(i):
        a = g["accessors"][i]; v = g["bufferViews"][a["bufferView"]]; w = {"SCALAR": 1, "VEC3": 3, "VEC4": 4}[a["type"]]
        return np.frombuffer(data, "<f4", a["count"] * w, v.get("byteOffset", 0) + a.get("byteOffset", 0)).reshape(-1, w).astype(float)
    return g, acc
plain = lambda n: n.split(":")[-1].replace("mixamorig", "")
def skeleton():
    g, _ = glb(ROOT / "assets/zombies/parasite_zombie.glb"); N = g["nodes"]; up = {c: i for i, x in enumerate(N) for c in x.get("children", [])}; P, R = {}, {}
    def go(i):
        if i in P: return
        t, r = np.array(N[i].get("translation", [0, 0, 0]), float), mat(N[i].get("rotation", [0, 0, 0, 1]))
        if i in up: go(up[i]); P[i] = P[up[i]] + R[up[i]] @ t; R[i] = R[up[i]] @ r
        else: P[i], R[i] = t, r
    for i in range(len(N)): go(i)
    return {plain(x.get("name", "")): (P[i], R[i], plain(N[up[i]].get("name", "")) if i in up else None) for i, x in enumerate(N)}
SKELETON = skeleton()
P0 = {b: SKELETON[b][0] for b in SKELETON}; R0 = {b: SKELETON[b][1] for b in SKELETON}
OFF = {b: P0[b] - P0[UP[b]] for b in UP}
LEG = np.linalg.norm(OFF["LeftLeg"]) + np.linalg.norm(OFF["LeftFoot"])
SOLE = {"Foot": np.array([0, -P0["LeftFoot"][1], -.045]), "ToeBase": np.array([.02, 0, .13])}     # heel under the ankle, tip of the toes

class Pose:
    __slots__ = ("p", "D")
    def __init__(s, p, D): s.p, s.D = np.array(p, float), D
    def copy(s): return Pose(s.p, dict(s.D))
    def at(s, b):
        if b == "Hips": return s.p
        return s.at(UP[b]) + s.D[UP[b]] @ OFF[b]
    def turn(s, b, r):
        """Turns a joint and everything that hangs from it."""
        for c in BONES:
            u = c
            while u and u != b: u = UP.get(u)
            if u: s.D[c] = r @ s.D[c]
    def soles(s):
        out = []
        for side in ("Left", "Right"):
            m = np.array([1 if side == "Left" else -1, 1, 1])
            out += [s.at(side + b) + s.D[side + b] @ (SOLE[b] * m) for b in SOLE]
        return np.array(out)
def blend(a, b, w): return Pose(a.p * (1 - w) + b.p * w, {k: mix(a.D[k], b.D[k], w) for k in BONES})

# ── recordings ──
CMU = dict(Hips="root", Spine="lowerback", Spine1="upperback", Spine2="thorax", Neck="lowerneck", Head="head")
for s, e in (("Left", "l"), ("Right", "r")):
    CMU |= {s + "Shoulder": e + "clavicle", s + "Arm": e + "humerus", s + "ForeArm": e + "radius", s + "Hand": e + "hand",
            s + "UpLeg": e + "femur", s + "Leg": e + "tibia", s + "Foot": e + "foot", s + "ToeBase": e + "toes"}
_kept = {}
MIXAMO = 1.075                                          # those files were made on a slightly smaller body
def recording(name, folder):
    """All poses of a recording, on the zombie: (poses, frames a second). A CMU number, or one of the zombie's own Mixamo files."""
    if name in _kept: return _kept[name]
    cmu = name[0].isdigit(); g, acc = glb(Path(folder) / f"{name}.glb" if cmu else ROOT / f"choreography/{name}.glb")
    N, A = g["nodes"], g["animations"][0]; S = A["samplers"]; up = {c: i for i, x in enumerate(N) for c in x.get("children") or []}
    F = max(g["accessors"][s["input"]]["count"] for s in S); times = next(acc(s["input"])[:, 0] for s in S if g["accessors"][s["input"]]["count"] == F)
    fps = (F - 1) / (times[-1] - times[0]); tr = {}
    for c in A["channels"]:
        s = S[c["sampler"]]; v, t = acc(s["output"]), acc(s["input"])[:, 0]
        if len(v) != F: v = np.stack([np.interp(times, t, v[:, k]) for k in range(v.shape[1])], 1)
        tr[c["target"]["node"], c["target"]["path"]] = v
    at = {plain(x["name"]): i for i, x in enumerate(N)}
    T = lambda i: tr.get((i, "translation"), np.tile(np.array(N[i].get("translation", [0, 0, 0]), float), (F, 1)))
    Q = lambda i: mat(tr.get((i, "rotation"), np.tile(np.array(N[i].get("rotation", [0, 0, 0, 1]), float), (F, 1))))
    out = []
    if cmu:
        R = {}
        for i in range(len(N)): R[i] = R[up[i]] @ Q(i) if i in up else Q(i)
        off = lambda n: np.array(N[at[n]].get("translation"), float)
        leg = np.linalg.norm(off("ltibia")) + np.linalg.norm(off("lfoot")); k = LEG / leg; hip = T(at["root"]) * k
        hip[:, 1] += (P0["Hips"][1] - P0["LeftUpLeg"][1]) + off("lfemur")[1] * k       # both hip joints at the same height
        fit = {b: np.eye(3) for b in BONES}
        for s, e in (("Left", "l"), ("Right", "r")):
            for b, c, x in ((s + "Arm", s + "ForeArm", e + "radius"), (s + "ForeArm", s + "Hand", e + "wrist"), (s + "UpLeg", s + "Leg", e + "tibia"), (s + "Leg", s + "Foot", e + "foot")):
                fit[b] = arc(OFF[c], off(x))
        for f in range(F): out.append(Pose(hip[f], {b: R[at[CMU[b]]][f] @ fit[b] for b in BONES}))
    else:
        L = {b: Q(at[b]) for b in BONES if b in at}; hip = T(at["Hips"]).copy(); 
        for f in range(F):
            W = {b: None for b in BONES}
            for b in BONES: W[b] = (W[UP[b]] if b in UP else np.eye(3)) @ L[b][f]
            out.append(Pose(hip[f] * MIXAMO, {b: W[b] @ R0[b].T for b in BONES}))
    _kept[name] = out, fps
    return _kept[name]
def sample(rec, t):
    poses, fps = rec; f = np.clip(t * fps, 0, len(poses) - 1.001); i = int(f); return blend(poses[i], poses[i + 1], f - i)
def heading(p):
    v = p.D["Hips"] @ Z + p.D["Spine2"] @ Z; return np.degrees(np.arctan2(v[0], v[2]))
def turned(p, degrees, origin):
    r = about(Y, degrees); return Pose(r @ (p.p - origin) + origin * [0, 1, 0], {b: r @ p.D[b] for b in BONES})
def mirrored(p):
    M = np.diag([-1., 1, 1]); other = lambda b: b.replace("Left", "#").replace("Right", "Left").replace("#", "Right")
    return Pose(p.p * [-1, 1, 1], {b: M @ p.D[other(b)] @ M for b in BONES})

def take(rec, seconds, warp, face=None, drift=0., mirror=False, travel=1.):
    """A stretch of a recording. `warp` is [(second in the move, second in the recording), ...]: the timing is keyed here.
    `face` is the moment in the recording that should point straight ahead; `drift` keeps that share of its travel from end to end, `travel` that share of its way out and back."""
    ks = np.array(warp, float); n = int(round(seconds * FPS)) + 1
    t = curve(warp, np.arange(n) / FPS); t = np.clip(t, ks[:, 1].min(), ks[:, 1].max())
    ref = sample(rec, face if face is not None else ks[0, 1]); a = -heading(ref)
    P = [sample(rec, x) for x in t]; o = P[0].p * [1, 0, 1]; P = [turned(p, a, o) for p in P]
    end = P[-1].p * [1, 0, 1]
    for i, p in enumerate(P): p.p = p.p - end * (i / max(1, n - 1)) * (1 - drift); p.p[2] *= travel
    return [mirrored(p) for p in P] if mirror else P
def loop(rec, a, b, seam=.16, search=.14, stride=1., lift=1., mirror=False, whole=0., steady=0.):
    """A cycle that closes. The best two matching moments near a and b are found; the end melts into the start. `steady` takes out that share of the turning about. `whole` is for a file that is a cycle already and walks on the spot: its speed. Returns poses, metres a second."""
    poses, fps = rec; F = len(poses)
    def level(f): h = about(Y, -heading(poses[f])); return np.concatenate([(h @ poses[f].D[k]).ravel() * w for k, w in (("LeftUpLeg", 2), ("LeftLeg", 2), ("RightUpLeg", 2), ("RightLeg", 2), ("Spine2", 1), ("LeftArm", .6), ("RightArm", .6))])
    lo = lambda t: range(0 if t < .1 else F - 1, 1 if t < .1 else F) if whole else range(max(1, int((t - search) * fps)), min(F - 2, int((t + search) * fps)) + 1)
    s = 0 if whole else int(seam * fps); A = {f: level(f) for f in set(lo(a)) | set(lo(b)) | {f + 3 for f in lo(a) if f + 3 < F} | {f + 3 for f in lo(b) if f + 3 < F}}
    best = min(((np.linalg.norm(A[i] - A[j]) + np.linalg.norm(A.get(i + 3, A[i]) - A.get(j + 3, A[j])), i, j) for i in lo(a) for j in lo(b) if j + s < F or whole), key=lambda x: x[0])
    _, i, j = best; T = (j - i) / fps; n = max(8, int(round(T * FPS)))
    way = poses[j].p - poses[i].p
    speed = np.hypot(way[0], way[2]) / T; ang = -np.degrees(np.arctan2(way[0], way[2])) if speed > .05 else 0. if whole else -heading(poses[(i + j) // 2]); start = poses[i].p * [1, 0, 1]; out = []
    for f in range(n):
        t = f / n * T
        def got(base):
            p = turned(sample(rec, base / fps + t), ang, start if base == i else poses[j].p * [1, 0, 1]); p.p[2] -= speed * t
            h = heading(p); return turned(p, (1 - steady) * np.degrees(np.sin(np.radians(h))) - h, p.p * [1, 0, 1]) if steady else p      # by its sine: somebody who spins right round never jumps
        p = got(i)
        if t < seam and not whole: p = blend(got(j), p, smooth(t / seam))
        out.append(p)
    mid = np.mean([p.p for p in out], 0) * [1, 0, 1]
    for p in out:
        feet = {s: p.at(s + "Foot") for s in ("Left", "Right")}; p.p = p.p - mid
        if stride != 1 or lift != 1:
            for s in feet: q = feet[s] - mid; q[2] *= stride; q[1] = .1 + (q[1] - .1) * lift; feet[s] = q
            for s in feet: leg(p, s, feet[s])
    return [mirrored(p) for p in out] if mirror else out, (whole or speed) * stride, best[0]

# ── joints ──
def reach(p, a, b, c, target, hint=None, amount=1.):
    """Two joints so that c lands on target; the middle one keeps to its side, or goes towards `hint`."""
    if amount <= 0: return
    A, B, C = p.at(a), p.at(b), p.at(c); target = C + (target - C) * amount
    u, l = np.linalg.norm(OFF[b]), np.linalg.norm(OFF[c]); v = target - A; d = np.clip(np.linalg.norm(v), abs(u - l) + .02, (u + l) * .996); v = unit(v)
    side = hint if hint is not None else B - A; side = side - v * (side @ v)
    if np.linalg.norm(side) < .02: side = p.D[a] @ Z; side = side - v * (side @ v)
    along = (u*u - l*l + d*d) / (2*d); knee = A + v * along + unit(side) * np.sqrt(max(0, u*u - along*along))
    p.D[a] = arc(p.D[a] @ OFF[b], knee - A) @ p.D[a]; p.D[b] = arc(p.D[b] @ OFF[c], A + v * d - knee) @ p.D[b]
def leg(p, side, target): reach(p, side + "UpLeg", side + "Leg", side + "Foot", target, (p.at(side + "Leg") - (p.at(side + "UpLeg") + p.at(side + "Foot")) / 2) + p.D["Hips"] @ Z * .06)
def arm(p, side, target, hint=None, amount=1.):
    """The hand to a place, and the wrist as it was: it turns with the forearm."""
    f, h = side + "ForeArm", side + "Hand"; wrist = p.D[f].T @ p.D[h]; reach(p, side + "Arm", f, h, target, hint, amount); p.D[h] = p.D[f] @ wrist

def elbows(p):
    """The arms where they are, turned about their own length as a real elbow has it: it is a hinge, so the way it bends says how the arm lies.
    A hand sent far from where the recording had it otherwise comes with a twisted arm."""
    for s in ("Left", "Right"):
        a, f, h = s + "Arm", s + "ForeArm", s + "Hand"; u, l = p.at(f) - p.at(a), p.at(h) - p.at(f); n = np.cross(u, l)
        if np.linalg.norm(n) < 1e-4: continue
        frame = lambda d, n: np.stack([unit(d), unit(n), np.cross(unit(d), unit(n))], 1); wrist = p.D[f].T @ p.D[h]
        for b, c, d in ((a, f, u), (f, h, l)): r = unit(OFF[c]); p.D[b] = frame(d, n) @ frame(r, np.cross(r, unit(Z - r * (r @ Z)))).T
        p.D[h] = p.D[f] @ mix(np.eye(3), wrist, .35)

# ── keys ──
def curve(keys, t, period=None):
    """Smooth through every key, flat at the ends and at every turning point, so nothing overshoots."""
    k = sorted((float(a), float(b)) for a, b in keys)
    if len(k) == 1: return np.full(np.shape(t), k[0][1])
    if period: k = [(k[-1][0] - period, k[-1][1])] + k + [(k[0][0] + period, k[0][1])]
    x, y = np.array(k).T; h = np.diff(x); d = np.diff(y) / np.maximum(h, 1e-6); m = np.zeros(len(x))
    for i in range(1, len(x) - 1):
        if d[i-1] * d[i] > 0: a, b = 2*h[i] + h[i-1], h[i] + 2*h[i-1]; m[i] = (a + b) / (a / d[i-1] + b / d[i])
    t = np.clip(np.asarray(t, float), x[0], x[-1]); i = np.clip(np.searchsorted(x, t, "right") - 1, 0, len(h) - 1); s = (t - x[i]) / np.maximum(h[i], 1e-6)
    return y[i]*(1+2*s)*(1-s)**2 + h[i]*m[i]*s*(1-s)**2 + y[i+1]*s*s*(3-2*s) - h[i]*m[i+1]*s*s*(1-s)

class Move:
    """What the game gets: poses, plus the seconds at which a blow lands, how fast the feet travel, and jaw and claw curves."""
    def __init__(s, name, poses, loop=False, speed=0., hits=(), **keys):
        s.name, s.poses, s.loop, s.speed, s.hits = name, poses, loop, speed, list(hits); s.seconds = len(poses) / FPS if loop else (len(poses) - 1) / FPS
        s.build(keys)
    def ch(s, keys, name, default=0.):
        t = np.arange(len(s.poses)) / FPS; v = keys.get(name, default)
        if callable(v): return np.array([v(x / s.seconds if s.loop else x) for x in t])
        return curve(v, t, s.seconds if s.loop else None) if isinstance(v, (list, tuple)) else np.full(len(t), float(v))
    def build(s, keys):
        """Angles in degrees: bend bows forward, twist turns to its left, side tips to its right. gaze: 0..1, the head faces ahead whatever the
        chest does, and nod, turn and tilt are then measured from straight ahead. Lengths in metres.
        handR / handL: [(second, x, y, z, weight), ...] measured from the hips' place over the floor, y from the floor. awayR / awayL: metres a hand is held further out from the chest."""
        n = len(s.poses); c = {k: s.ch(keys, k) for k in ("hipX", "hipY", "hipZ", "hipPitch", "hipYaw", "hipRoll", "bend", "twist", "side", "nod", "turn", "tilt", "shrugR", "shrugL",
                                                            "footRx", "footRy", "footRz", "footLx", "footLy", "footLz", "limpR", "limpL", "gaze", "awayR", "awayL")}
        s.jaw = s.ch(keys, "jaw", .12); s.claw = s.ch(keys, "claw", .35)
        known = set(c) | {"jaw", "claw", "handR", "handL", "elbowR", "elbowL", "floor", "wind"}
        assert not set(keys) - known, (s.name, set(keys) - known)
        for i, p in enumerate(s.poses):
            feet = {x: p.at(x + "Foot") + [c[f"foot{x[0]}x"][i], c[f"foot{x[0]}y"][i], c[f"foot{x[0]}z"][i]] for x in ("Left", "Right")}; keep = {b: p.D[b] for b in BONES if "Foot" in b or "Toe" in b}
            p.p = p.p + [c["hipX"][i], c["hipY"][i], c["hipZ"][i]]
            p.turn("Hips", about(Y, c["hipYaw"][i]) @ about(X, c["hipPitch"][i]) @ about(Z, c["hipRoll"][i]))
            for b, w in (("Spine", .3), ("Spine1", .35), ("Spine2", .35)): p.turn(b, about(Y, c["twist"][i] * w) @ about(X, c["bend"][i] * w) @ about(Z, c["side"][i] * w))
            for b, w in (("Neck", .45), ("Head", .55)): p.turn(b, about(Y, c["turn"][i] * w) @ about(X, c["nod"][i] * w) @ about(Z, c["tilt"][i] * w))
            if c["gaze"][i]:                                   # the head stays on you, as far as a neck goes
                for b, w, most in (("Neck", .6, 42), ("Head", 1., 78)):
                    chest, ahead = p.D["Spine2"], about(Y, c["turn"][i]) @ about(X, c["nod"][i]) @ about(Z, c["tilt"][i])
                    d = np.degrees(np.arccos(np.clip((np.trace(ahead @ chest.T) - 1) / 2, -1, 1))); want = mix(chest, ahead, min(w, most / max(1, d)))
                    p.turn(b, mix(p.D[b], want, c["gaze"][i]) @ p.D[b].T)
            p.turn("RightShoulder", about(Z, -c["shrugR"][i])); p.turn("LeftShoulder", about(Z, c["shrugL"][i]))
            for x in feet: leg(p, x, feet[x])
            p.D.update(keep)
        if c["limpR"].any() or c["limpL"].any(): s.hang(c, keys.get("wind", 1.))
        for x in ("Right", "Left"):
            for i, p in enumerate(s.poses): away = c["away" + x[0]][i]; arm(p, x, p.at(x + "Hand") + p.D["Spine2"] @ Z * away, amount=float(away != 0))
            k = keys.get("hand" + x[0])
            if not k: continue
            t = np.arange(n) / FPS; v = [curve([(q[0], q[j]) for q in k], t, s.seconds if s.loop else None) for j in range(1, 5)]
            for i, p in enumerate(s.poses):
                e = keys.get("elbow" + x[0]) or (-.8 if x == "Right" else .8, -.5, -.45)
                arm(p, x, np.array([v[0][i] + p.p[0], v[1][i], v[2][i] + p.p[2]]), np.array(e, float), v[3][i])
        s.ground(keys.get("floor", True))
    def hang(s, c, wind):
        """Dead arms: two weights on two strings, dragged through the air by the body."""
        n, sub = len(s.poses), 8; dt = 1 / FPS / sub
        for side in ("Left", "Right"):
            w = c["limp" + side[0]]
            if not w.any(): continue
            m = 1 if side == "Left" else -1; u, l = np.linalg.norm(OFF[side + "ForeArm"]), np.linalg.norm(OFF[side + "Hand"]) + .09
            sh = np.array([p.at(side + "Arm") for p in s.poses]); chest = [p.D["Spine2"] for p in s.poses]
            e = sh[0] - [0, u, 0]; h = e - [0, l, 0]; ve, vh = np.zeros(3), np.zeros(3); got = []
            for f in range(n * (4 if s.loop else 1) + (0 if s.loop else 0)):
                i = f % n; j = (i + 1) % n if s.loop else min(n - 1, i + 1)
                for q in range(sub):
                    S = sh[i] + (sh[j] - sh[i]) * (q + 1) / sub; air = np.array([0, 0, -s.speed * wind])
                    for (x, v, drag) in ((e, ve, 2.4), (h, vh, 3.4)): v += (np.array([0, -9.81, 0]) + (air - v) * drag) * dt
                    e0, h0 = e.copy(), h.copy(); e = e + ve * dt; h = h + vh * dt
                    for _ in range(3):
                        e = S + unit(e - S) * u; h = e + unit(h - e) * l
                        out = (e - S) @ (chest[i] @ (X * m)); e = e + chest[i] @ (X * m) * max(0, .05 - out)          # beside the ribs, not in them
                        bow = unit(chest[i] @ Z - unit(e - S) * (chest[i] @ Z @ unit(e - S))); back = (h - e) @ bow
                        if back < .03: h = h + bow * (.03 - back)                                                      # an elbow bends one way
                    h = h + chest[i] @ (X * m) * max(0, -(h - S) @ (chest[i] @ (X * m)))                               # nor the hand in the hip
                    e = S + unit(e - S) * u; h = e + unit(h - e) * l; ve, vh = (unit(x) * min(6, np.linalg.norm(x)) for x in ((e - e0) / dt, (h - h0) / dt))      # a push off the ribs must not fling it
                got.append((j, e - (sh[j]), h - e))
            for j, a, b in got[-n:] if s.loop else [(0, *got[0][1:])] + got[:-1]:
                p = s.poses[j]; D = dict(p.D); A, F = side + "Arm", side + "ForeArm"
                ta = arc(p.D[A] @ OFF[F], a) @ p.D[A]; tf = arc(p.D[F] @ OFF[side + "Hand"], b) @ p.D[F]; hd = tf @ p.D[F].T @ p.D[side + "Hand"]
                p.D[A], p.D[F], p.D[side + "Hand"] = mix(D[A], ta, w[j]), mix(D[F], tf, w[j]), mix(D[side + "Hand"], hd, w[j])
    def ground(s, floor):
        """The lowest foot stands on the floor: the whole move is set down once, then any toe still under it is lifted."""
        if floor is None: return
        low = np.array([p.soles()[:, 1].min() for p in s.poses]); drop = np.percentile(low, 12 if s.loop else 25) if floor is True else floor
        for p in s.poses:
            p.p = p.p - [0, drop, 0]
            for i, x in enumerate(("Left", "Right")):
                y = p.soles()[i*2:i*2+2, 1].min()
                if y < 0: keep = {b: p.D[b] for b in (x + "Foot", x + "ToeBase")}; leg(p, x, p.at(x + "Foot") - [0, y, 0]); p.D.update(keep)
        s.low = low - drop

# ── the whole skeleton ──
FINGERS = [f"{s}Hand{f}{i}" for s in ("Left", "Right") for f in ("Thumb", "Index", "Middle", "Ring", "Pinky") for i in (1, 2, 3)]
KEYED = [*BONES, *FINGERS, "JawDowm", "JawUp"]
def whole(pose, jaw, claw):
    """The pose with jaw and fingers, which follow from two numbers."""
    D = dict(pose.D)
    D["JawDowm"], D["JawUp"] = D["Head"] @ about(X, 34 * jaw), D["Head"] @ about(X, -9 * jaw)
    for b in FINGERS:
        m = 1 if b.startswith("Left") else -1; j = int(b[-1]); thumb = "Thumb" in b
        fan = {"Index": 9, "Middle": 2, "Ring": -4, "Pinky": -12}.get(b.replace("Left", "").replace("Right", "")[4:-1], 0) * (1 - claw) if j == 1 else 0
        curl = (6 + 22 * claw if thumb else (8 if j == 1 else 26) + (46 if j == 1 else 52) * claw)
        D[b] = D[SKELETON[b][2]] @ about(Y, -m * fan) @ about(Z, -m * curl)
    return D
