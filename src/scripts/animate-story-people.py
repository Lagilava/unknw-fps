#!/usr/bin/env python3
"""How the people in the story scenes stand, talk, wait, cry and sit: recordings of real people, fitted to the story models.

  python3 src/scripts/animate-story-people.py <folder>      # fetches what it needs into <folder>, writes assets/models/story/moves.json.gz

They used to be posed by sine waves with their arms hanging ("stiff character animations"). Never go back to that, and never invent
an arm's path here: pick another recording. The recordings are the CMU Graphics Lab Motion Capture Database (mocap.cs.cmu.edu, created
with funding from NSF EIA-0196217, free for any use), from github.com/una-dinosauria/cmu-mocap. story_people.ts plays the file and
lays the look, the lean and the actor's face on top. Every story skeleton is bound facing the world's axes with its arms hanging, so
one set of turns fits all five."""
import base64, gzip, json, re, sys, urllib.request
from pathlib import Path
import numpy as np

SRC, ROOT, FPS = Path(sys.argv[1]), Path(__file__).resolve().parents[2], 20
FOLD = 143  # no elbow bends further than this
# name: list of (recording, from, to) laid end to end, then options.
#   arms, back: how much of the recorded arms and back is kept, the rest being `still`      face: hands that reach the face are held to it
#   up: how far the bowed head is lifted      ear: that hand holds a phone to the ear for good      once: plays through and stops on its last frame      rate: how fast it is played
MOVES = {
    "still":   dict(takes=[("113_21", .9, 11.2)]),                                   # stands, looks about, shifts from foot to foot
    "wait":    dict(takes=[("40_10", 1.2, 13.4)]),                                   # waiting for a bus
    "hips":    dict(takes=[("40_11", 16.5, 36.5)]),                                  # had enough of waiting
    "hug":     dict(takes=[("79_68", 1.3, 9.0)], rate=.72, back=.7),                 # arms round herself
    "talk":    dict(takes=[("18_08", 8.6, 17.2)], arms=.40, back=.8, rate=.85),      # explains with the hands
    "tell":    dict(takes=[("80_48", .5, 9.3)], arms=.7, back=.7, rate=.8),          # smaller, closer to the body
    "row":     dict(takes=[("19_10", .3, 13.8)], arms=.55, back=.8, rate=.85),       # an argument
    "cry":     dict(takes=[("80_45", 1.0, 12.3)], face="r", rate=.85),               # one hand at the face, the other holding that arm
    "break":   dict(takes=[("79_72", .7, 7.3)], face="lr", rate=.7),                 # both hands
    "laugh":   dict(takes=[("80_44", .4, 7.4)], back=.8),
    "phone":   dict(takes=[("40_10", 1.2, 13.4)], ear=("80_25", 4.6), back=.9),      # on the phone, with somebody waiting's weight
    "seatphone": dict(takes=[("22_03", .1, 6.0)], ear=("80_25", 4.6), rate=.6, up=1, lower=(-.022, -.050, .045)),
    "sit":     dict(takes=[("22_03", .1, 6.0)], rate=.6, up=.8),
    "lap":     dict(takes=[("13_05", 18.6, 25.0)], rate=.7),                         # sits with the hands together
    "chin":    dict(takes=[("13_05", 5.0, 8.8)], face="lr", drop=.085, rate=.55),               # chin in the hands
    "slump":   dict(takes=[("22_04", .1, 4.1)], rate=.45),
    "eat":     dict(takes=[("79_12", .8, 7.6)], face="r", rate=.85),
    "reach":   dict(takes=[("15_06", 1.0, 13.0)], arms=.9),
    "walk":    dict(takes=[("91_13", 2.0, 8.0)], steps=True),
}

NODES = ["pelvis", "spine_01", "spine_02", "spine_03", "neck_01", "head"] + [f"{b}_{s}" for s in "lr" for b in ("clavicle", "upperarm", "lowerarm", "hand")]
UP = dict(spine_01="pelvis", spine_02="spine_01", spine_03="spine_02", neck_01="spine_03", head="neck_01") | {f"{b}_{s}": (f"{p}_{s}" if p != "spine_03" else p) for s in "lr" for b, p in (("clavicle", "spine_03"), ("upperarm", "clavicle"), ("lowerarm", "upperarm"), ("hand", "lowerarm"))}
FROM = dict(pelvis="Hips", spine_01="LowerBack", spine_02="Spine", spine_03="Spine1", neck_01="Neck1", head="Head")
for s, side in (("l", "Left"), ("r", "Right")): FROM |= {f"clavicle_{s}": side + "Shoulder", f"upperarm_{s}": side + "Arm", f"lowerarm_{s}": side + "ForeArm", f"hand_{s}": side + "Hand"}


# ── Turns ──────────────────────────────────────────────────────────────────
def about(axis, degrees):
    a = np.radians(np.asarray(degrees, float)); c, s, o, z = np.cos(a), np.sin(a), np.ones_like(a), np.zeros_like(a)
    rows = {"X": [[o, z, z], [z, c, -s], [z, s, c]], "Y": [[c, z, s], [z, o, z], [-s, z, c]], "Z": [[c, -s, z], [s, c, z], [z, z, o]]}[axis]
    return np.moveaxis(np.array(rows), (0, 1), (-2, -1))


def unit(v): return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)


def arc(a, b):
    """The shortest turn from direction a to direction b."""
    a, b = unit(np.broadcast_to(a, np.broadcast_shapes(np.shape(a), np.shape(b)))), unit(np.broadcast_to(b, np.broadcast_shapes(np.shape(a), np.shape(b))))
    v, c = np.cross(a, b), (a * b).sum(-1); K = np.zeros(v.shape[:-1] + (3, 3))
    K[..., 0, 1], K[..., 0, 2], K[..., 1, 0], K[..., 1, 2], K[..., 2, 0], K[..., 2, 1] = -v[..., 2], v[..., 1], v[..., 2], -v[..., 0], -v[..., 1], v[..., 0]
    return np.eye(3) + K + K @ K / (1 + c)[..., None, None]


def quat(R):
    w = np.sqrt(np.maximum(0, 1 + R[..., 0, 0] + R[..., 1, 1] + R[..., 2, 2])) / 2
    x = np.sqrt(np.maximum(0, 1 + R[..., 0, 0] - R[..., 1, 1] - R[..., 2, 2])) / 2 * np.where(R[..., 2, 1] - R[..., 1, 2] < 0, -1, 1)
    y = np.sqrt(np.maximum(0, 1 - R[..., 0, 0] + R[..., 1, 1] - R[..., 2, 2])) / 2 * np.where(R[..., 0, 2] - R[..., 2, 0] < 0, -1, 1)
    z = np.sqrt(np.maximum(0, 1 - R[..., 0, 0] - R[..., 1, 1] + R[..., 2, 2])) / 2 * np.where(R[..., 1, 0] - R[..., 0, 1] < 0, -1, 1)
    q = unit(np.stack([x, y, z, w], -1))
    for i in range(1, len(q)):
        if (q[i] * q[i - 1]).sum() < 0: q[i] = -q[i]
    return q


def matrix(q):
    x, y, z, w = np.moveaxis(unit(q), -1, 0)
    return np.moveaxis(np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]]), (0, 1), (-2, -1))


def mix(a, b, k):
    """k of b over a, quaternion by quaternion."""
    k = np.asarray(k, float); k = k[..., None] if k.ndim else k
    return unit(a * (1 - k) + np.where((a * b).sum(-1, keepdims=True) < 0, -b, b) * k)


# ── A recording ────────────────────────────────────────────────────────────
def recording(name):
    file = SRC / f"{name}.bvh"
    if not file.exists():
        SRC.mkdir(parents=True, exist_ok=True)
        file.write_bytes(urllib.request.urlopen(f"https://raw.githubusercontent.com/una-dinosauria/cmu-mocap/master/data/{int(name.split('_')[0]):03d}/{name}.bvh").read())
    head, motion = file.read_text().split("MOTION"); names, parent, offset, channels, stack, now = [], {}, {}, {}, [], None
    for line in head.splitlines():
        w = line.split()
        if not w: continue
        if w[0] in ("ROOT", "JOINT"): now = w[1]; parent[now] = stack[-1] if stack else None; names.append(now)
        elif w[0] == "End": now = None
        elif w[0] == "{": stack.append(now or stack[-1])
        elif w[0] == "}": stack.pop()
        elif w[0] == "OFFSET" and now: offset[now] = np.array([float(v) for v in w[1:4]])
        elif w[0] == "CHANNELS": channels[now] = w[2:]
    lines = motion.strip().splitlines(); step = float(lines[1].split()[-1]); data = np.array([[float(v) for v in l.split()] for l in lines[2:]])
    turn, place, i = {}, {}, 0
    for n in names:
        R, T = np.broadcast_to(np.eye(3), (len(data), 3, 3)), np.zeros((len(data), 3))
        for c in channels[n]:
            if "pos" in c: T[:, "XYZ".index(c[0])] = data[:, i]
            else: R = R @ about(c[0], data[:, i])
            i += 1
        p = parent[n]; turn[n] = R if p is None else turn[p] @ R; place[n] = T if p is None else place[p] + np.einsum("fij,j->fi", turn[p], offset[n])
    return step, turn, {n: p * .056444 for n, p in place.items()}  # its units are inches / .45


# The bones of juno_17 at rest; the others only differ by a few centimetres.
REST = dict(pelvis=(0, .86, .02), spine_01=(0, .92, .01), spine_02=(0, 1.03, .01), spine_03=(0, 1.17, .02), neck_01=(0, 1.37, .03), head=(0, 1.48, .04))


def measure():
    import struct
    b = (ROOT / "assets/models/story/juno_17.glb").read_bytes(); size = struct.unpack("<I", b[12:16])[0]; nodes = json.loads(b[20:20 + size])["nodes"]
    above = {c: i for i, n in enumerate(nodes) for c in n.get("children", [])}
    def at(i):
        n = nodes[i]; t = np.array(n.get("translation", (0, 0, 0)), float); R = matrix(np.array(n.get("rotation", (0, 0, 0, 1)), float)) * np.array(n.get("scale", (1, 1, 1)), float)
        if i not in above: return R, t
        P, p = at(above[i]); return P @ R, p + P @ t
    for i, n in enumerate(nodes):
        if n.get("name") in NODES or n.get("name", "").startswith(("middle_01", "eye_")): REST[n["name"]] = tuple(at(i)[1])


def fit(take):
    """A stretch of a recording on the story skeleton: every bone's turn as the world sees it, facing us, and where the hips go."""
    name, a, b = take; step, turn, place = recording(name)
    at = np.arange(a, b, 1 / FPS) / step; f = np.clip(at.astype(int), 1, len(place["Hips"]) - 1)
    ahead = turn["Hips"][f][:, :, 2]; yaw = np.degrees(np.arctan2(ahead[:, 0].mean(), ahead[:, 2].mean())); face = about("Y", -yaw)
    seen = np.degrees(np.unwrap(np.arctan2(ahead[:, 0], ahead[:, 2]))) - yaw; seen -= 360 * np.round(seen.mean() / 360)
    face = about("Y", -yaw - .8 * soften(seen[:, None], .8)[:, 0])          # they turned on the spot; ours is talking to you
    down, out = np.array([0, -1., 0]), {}
    for bone in NODES:
        R = face @ turn[FROM[bone]][f]
        if bone[:-2] in ("upperarm", "lowerarm", "hand"):  # they were bound with the arms out, ours hang
            s = 1 if bone.endswith("l") else -1; child = dict(upperarm="lowerarm", lowerarm="hand", hand="middle_01")[bone[:-2]] + bone[-2:]
            R = R @ about("Z", 90 * s) @ arc(np.subtract(REST[child], REST[bone]), down)
        out[bone] = quat(R)
    hips = place["Hips"][f] @ about("Y", -yaw).T; hips = hips - hips.mean(0)
    # Where the wrists are, as the head sees them: a hand on a face must stay on a face.
    near = {}
    for s, side in (("l", "Left"), ("r", "Right")): near[s] = np.einsum("fji,fj->fi", turn["Head"][f], place[side + "Hand"][f] - place["Head"][f])
    return out, hips, near


def stand(turns, hips):
    """Where every joint ends up."""
    P = {"pelvis": np.array(REST["pelvis"]) + hips}; R = {n: matrix(q) for n, q in turns.items()}
    for n in NODES[1:]: P[n] = P[UP[n]] + np.einsum("fij,j->fi", R[UP[n]], np.subtract(REST[n], REST[UP[n]]))
    return P, R


def bring(turns, hips, s, wrist, weight):
    """Moves a wrist, the elbow staying on the side it was on; the hand turns with the forearm."""
    P, R = stand(turns, hips); S, E, W = (P[f"{b}_{s}"] for b in ("upperarm", "lowerarm", "hand"))
    to = W + (wrist - W) * weight[:, None]; a, b = np.linalg.norm(E - S, axis=1), np.linalg.norm(W - E, axis=1)
    d = to - S; L = np.clip(np.linalg.norm(d, axis=1), np.sqrt(a * a + b * b - 2 * a * b * np.cos(np.radians(180 - FOLD))), (a + b) * .995); d = unit(d); side = E - S; side = unit(side - (side * d).sum(1)[:, None] * d)
    k = (a * a - b * b + L * L) / (2 * L); e = S + d * k[:, None] + side * np.sqrt(np.maximum(0, a * a - k * k))[:, None]; w = S + d * L[:, None]
    upper, fore = arc(E - S, e - S), arc(W - E, w - e)
    for bone, by in ((f"upperarm_{s}", upper), (f"lowerarm_{s}", fore), (f"hand_{s}", fore)): turns[bone] = quat(by @ R[bone])


def smooth(x): x = np.clip(x, 0, 1); return x * x * (3 - 2 * x)


def soften(v, seconds):
    """Mocap jitter out, the performance left in."""
    w = np.hanning(max(3, int(seconds * FPS) * 2 + 1) + 2)[1:-1]; w /= w.sum(); pad = len(w) // 2
    return np.stack([np.convolve(np.pad(c, pad, "edge"), w, "valid") for c in v.T], 1)


def build(name, o, base):
    got = [fit(t) for t in o["takes"]]; turns = {n: np.concatenate([g[0][n] for g in got]) for n in NODES}; hips = np.concatenate([g[1] for g in got]); near = {s: np.concatenate([g[2][s] for g in got]) for s in "lr"}
    count = len(hips); steps = o.get("steps")
    if base and (o.get("arms", 1) < 1 or o.get("back", 1) < 1):
        loop = np.arange(count) % len(base[1])
        for n in NODES:
            keep = o.get("arms", 1) if "_l" in n or "_r" in n else o.get("back", 1)
            turns[n] = mix(base[0][n][loop], turns[n], keep)
    if "ear" in o:  # the arm of somebody answering a phone, held as they held it
        take, second = o["ear"]; held = fit((take, second, second + .1))[0]
        chest = matrix(turns["spine_03"]) @ np.swapaxes(matrix(held["spine_03"][:1]), 1, 2)
        for b in ("clavicle", "upperarm", "lowerarm", "hand"): turns[f"{b}_l"] = quat(chest @ matrix(held[f"{b}_l"][:1]))
    if steps: hips[:, [0, 2]] -= np.linspace(0, 1, count)[:, None] * (hips[-1] - hips[0])[[0, 2]] + hips[0, [0, 2]]
    else: hips[:, [0, 2]] -= .85 * soften(hips, 2.0)[:, [0, 2]]            # they walked about; ours have a place to be
    if "up" in o:                                                          # whoever sat for it looked at the floor throughout; ours has a face to show
        for n in ("neck_01", "head"): turns[n] = mix(turns[n], turns["spine_03"], o["up"])
    P, R = stand(turns, hips); eye = (np.array(REST["eye_l"]) + REST["eye_r"]) / 2 - REST["head"]
    for s in "lr":
        sign = 1 if s == "l" else -1
        if s == "l" and "ear" in o:
            goal = P["head"] + np.einsum("fij,j->fi", R["head"], eye * (0, 1, 0) + np.array((sign * .112, -.115, -.005)) + o.get("lower", 0)); bring(turns, hips, s, goal, np.ones(count))
        elif s in o.get("face", ""):
            goal = near[s] * .92 - (0, o.get("drop", 0), 0); away = np.linalg.norm(goal - eye * (0, .6, .5), axis=1)
            weight = smooth((.34 - away) / .12)                      # only while it is up there
            goal = P["head"] + np.einsum("fij,fj->fi", R["head"], np.where((away < .15)[:, None], eye * (0, .6, .5) + unit(goal - eye * (0, .6, .5)) * .15, goal)); bring(turns, hips, s, goal, weight)
    # Back to the start without a jump: the last second turns into what came before the first frame.
    if not o.get("once"):
        n = min(int(1.1 * FPS), count // 3); k = smooth(np.arange(n) / n); keep = count - n
        for b in NODES: q = turns[b]; turns[b] = np.concatenate([mix(q[keep:], q[:n], k), q[n:keep]])
        hips = np.concatenate([hips[keep:] * (1 - k)[:, None] + hips[:n] * k[:, None], hips[n:keep]])
    for b in NODES: turns[b] = unit(soften(quat(matrix(turns[b])), .12))
    hips = soften(hips, .15)
    for s in "lr": bring(turns, hips, s, stand(turns, hips)[0][f"hand_{s}"], np.zeros(len(hips)))
    return turns, hips


def main():
    measure(); out, base = {}, None
    for name, o in MOVES.items():
        turns, hips = build(name, o, base)
        if name == "still": base = (turns, hips)
        P, R = stand(turns, hips)
        local = [quat(np.swapaxes(matrix(turns[UP[n]]), 1, 2) @ matrix(turns[n])) if n in UP else turns[n] for n in NODES]
        data = np.concatenate(local, 1); reach = [round(float(180 - np.degrees(np.arccos(np.clip((unit(P[f"upperarm_{s}"] - P[f"lowerarm_{s}"]) * unit(P[f"hand_{s}"] - P[f"lowerarm_{s}"])).sum(1), -1, 1)).min()))) for s in "lr"]
        out[name] = dict(n=len(hips), rate=o.get("rate", 1), head=[round(float(v), 4) for v in P["head"].mean(0)], hips=[round(float(v), 3) for v in hips.reshape(-1)],
                         q=base64.b64encode((np.clip(data, -1, 1) * 32767).round().astype("<i2").tobytes()).decode())
        print(f"{name:10s} {len(hips) / FPS / o.get('rate', 1):5.1f} s  elbows bend to {reach}  head moves {np.round(np.ptp(P['head'], 0), 2)}")
    file = ROOT / "assets/models/story/moves.json.gz"
    file.write_bytes(gzip.compress(json.dumps(dict(fps=FPS, bones=NODES, moves=out), separators=(",", ":")).encode(), 9, mtime=0)); print(file, file.stat().st_size // 1024, "KB")


main()
