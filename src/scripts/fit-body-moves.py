"""Fits other people's movement to the player for the dodge roll, the slide and the crouch, and bakes src/modules/body_moves_clip.ts.

Every pose here is a frame of a recording (the roll) or of an animator's clip (slide, crouch); nothing is keyed here.
The bones are turned to point where theirs did, then the body is set down so its lowest skinned point rests on the
floor. Arms are left out: they keep the gun (body_moves.ts).

    python src/scripts/fit-body-moves.py <folder with the three files> [check.png]      # needs numpy, pillow

127_23.bvh: https://github.com/una-dinosauria/cmu-mocap (data/127). Motion data: mocap.cs.cmu.edu, created with funding
from NSF EIA-0196217. Free for any use.
UAL1_Standard.glb, UAL2_Standard.glb: Universal Animation Library 1 and 2 by Quaternius (quaternius.com), CC0.
"""
import json, struct, sys
import numpy as np

SRC, SHEET = sys.argv[1], (sys.argv[2] if len(sys.argv) > 2 else None)
FPS = 30
# recording, first and last frame (120 a second), seconds it takes in the game
ROLL = ("127_23", 42, 210, .95)         # the tightest tuck of the four rolls in the CMU set
# clip, first and last frame (30 a second), seconds it takes in the game: down, along the floor, up as far as a crouch
SLIDE = [("Slide_Start", 3, 18, .43), ("Slide_Loop", 0, 8, .22), ("Slide_Exit", 0, 9, .35)]
BONES = ["Hips", "Spine", "Spine1", "Spine2", "Neck", "Head", "LeftUpLeg", "LeftLeg", "LeftFoot", "LeftToeBase",
         "RightUpLeg", "RightLeg", "RightFoot", "RightToeBase"]
FROM = dict(Hips="Hips", Spine="LowerBack", Spine1="Spine", Spine2="Spine1", Neck="Neck1", Head="Head")
AIMED = {"LeftUpLeg": "LeftLeg", "LeftLeg": "LeftFoot", "LeftFoot": "LeftToeBase", "RightUpLeg": "RightLeg", "RightLeg": "RightFoot", "RightFoot": "RightToeBase"}

# ── the recording ──
def load(path):
    names, par, off, chans, st = [], [], [], [], []
    L = open(path).read().split("\n"); i = 0
    while True:
        t = L[i].split(); i += 1
        if not t: continue
        if t[0] in ("ROOT", "JOINT", "End"):
            names.append(t[1] if t[0] != "End" else names[st[-1]] + "_end"); par.append(st[-1] if st else -1); off.append(None); chans.append([]); cur = len(names) - 1
        elif t[0] == "{": st.append(cur)
        elif t[0] == "}": st.pop()
        elif t[0] == "OFFSET": off[cur] = [float(x) for x in t[1:4]]
        elif t[0] == "CHANNELS": chans[cur] = t[2:]
        elif t[0] == "Frame": break
    D = np.array([[float(x) for x in l.split()] for l in L[i:] if l.strip()])
    off, k, P, R = np.array(off), 0, [], []
    for j in range(len(names)):
        r, o = np.tile(np.eye(3), (len(D), 1, 1)), np.tile(off[j], (len(D), 1))
        for c in chans[j]:
            v = D[:, k]; k += 1
            if c.endswith("position"): o[:, "XYZ".index(c[0])] = v
            else: r = r @ about(np.eye(3)["XYZ".index(c[0])], np.radians(v))
        up = par[j] >= 0
        P.append(P[par[j]] + np.einsum("fij,fj->fi", R[par[j]], o) if up else o); R.append(R[par[j]] @ r if up else r)
    return dict(n={a: i for i, a in enumerate(names)}, off=off, P=np.array(P), R=np.array(R))
def library(path, clips):
    """Clips of an animated GLB, one after the other, in the shape `load` gives: turns and places in the world, 30 a second."""
    raw = open(path, "rb").read(); n = struct.unpack("<I", raw[12:16])[0]; g = json.loads(raw[20:20 + n]); data = raw[28 + n:]; nodes = g["nodes"]
    def acc(i):
        a = g["accessors"][i]; v = g["bufferViews"][a["bufferView"]]; w = {"SCALAR": 1, "VEC3": 3, "VEC4": 4}[a["type"]]
        return np.frombuffer(data, "<f4", a["count"] * w, v.get("byteOffset", 0) + a.get("byteOffset", 0)).reshape(-1, w).astype(float)
    up = {c: i for i, x in enumerate(nodes) for c in x.get("children", [])}
    side = lambda s, e: {s + "UpLeg": "thigh_" + e, s + "Leg": "calf_" + e, s + "Foot": "foot_" + e, s + "ToeBase": "ball_" + e}
    names = dict(Hips="pelvis", LowerBack="spine_01", Spine="spine_02", Spine1="spine_03", Neck1="neck_01", Head="Head", **side("Left", "l"), **side("Right", "r"))
    at = {x.get("name"): i for i, x in enumerate(nodes)}
    def pose(tracks, t):
        P, R = {}, {}
        def go(i):
            if i in P: return
            v = {}
            for k, d in (("translation", [0, 0, 0]), ("rotation", [0, 0, 0, 1])):
                v[k] = np.array(nodes[i].get(k, d), float)
                if (i, k) in tracks:
                    ts, vs = tracks[i, k]; j = min(max(int(np.searchsorted(ts, t)) - 1, 0), max(0, len(ts) - 2)); b = min(j + 1, len(ts) - 1)
                    f = 0 if b == j else min(1, max(0, (t - ts[j]) / (ts[b] - ts[j]))); e = vs[b] * (-1 if k == "rotation" and vs[j] @ vs[b] < 0 else 1)
                    v[k] = vs[j] * (1 - f) + e * f
            r = mat(v["rotation"] / np.linalg.norm(v["rotation"]))
            if i in up: go(up[i]); P[i] = P[up[i]] + R[up[i]] @ v["translation"]; R[i] = R[up[i]] @ r
            else: P[i], R[i] = v["translation"], r
        for i in range(len(nodes)): go(i)
        return P, R
    P0, R0 = pose({}, 0); order = [at[x] for x in names.values()]; P, R = [], []
    for clip, a, b, count in clips:
        A = next(x for x in g["animations"] if x["name"] == clip); s = A["samplers"]
        tracks = {(c["target"]["node"], c["target"]["path"]): (acc(s[c["sampler"]]["input"])[:, 0], acc(s[c["sampler"]]["output"])) for c in A["channels"]}
        for f in np.linspace(a, b, count):
            p, r = pose(tracks, f / 30); P.append([p[i] for i in order]); R.append([r[i] @ R0[i].T for i in order])
    return dict(n={x: i for i, x in enumerate(names)}, off=np.array([P0[i] - P0[up[i]] for i in order]), P=np.array(P).swapaxes(0, 1), R=np.array(R).swapaxes(0, 1))
def about(ax, a):
    a = np.atleast_1d(a); K = np.array([[0, -ax[2], ax[1]], [ax[2], 0, -ax[0]], [-ax[1], ax[0], 0]])
    return np.eye(3) + np.sin(a)[:, None, None] * K + (1 - np.cos(a))[:, None, None] * (K @ K)
def arc(a, b):
    a, b = a / np.linalg.norm(a), b / np.linalg.norm(b); c = np.cross(a, b); s = np.linalg.norm(c)
    return np.eye(3) if s < 1e-8 else about(c / s, np.arctan2(s, a @ b))[0]
def mat(q):
    x, y, z, w = q; return np.array([[1-2*(y*y+z*z), 2*(x*y-z*w), 2*(x*z+y*w)], [2*(x*y+z*w), 1-2*(x*x+z*z), 2*(y*z-x*w)], [2*(x*z-y*w), 2*(y*z+x*w), 1-2*(x*x+y*y)]])
def quat(m):
    K = np.array([[m[0,0]-m[1,1]-m[2,2], 0, 0, 0], [m[0,1]+m[1,0], m[1,1]-m[0,0]-m[2,2], 0, 0], [m[0,2]+m[2,0], m[1,2]+m[2,1], m[2,2]-m[0,0]-m[1,1], 0], [m[2,1]-m[1,2], m[0,2]-m[2,0], m[1,0]-m[0,1], m.trace()]]) / 3
    w, v = np.linalg.eigh(K, UPLO="L"); return v[:, -1]

# ── the player ──
raw = open("assets/Pete.glb", "rb").read(); n = struct.unpack("<I", raw[12:16])[0]; G = json.loads(raw[20:20 + n]); BIN = raw[28 + n:]
def acc(i):
    a = G["accessors"][i]; v = G["bufferViews"][a["bufferView"]]; w = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}[a["type"]]
    t = {5121: "u1", 5123: "<u2", 5125: "<u4", 5126: "<f4"}[a["componentType"]]; size = np.dtype(t).itemsize * w; step = v.get("byteStride", size); at = v.get("byteOffset", 0) + a.get("byteOffset", 0)
    out = np.lib.stride_tricks.as_strided(np.frombuffer(BIN, "u1", offset=at, count=step * (a["count"] - 1) + size), (a["count"], size), (step, 1)).copy().view(t).reshape(-1, w)
    return out / 255. if a.get("normalized") and t == "u1" else out / 65535. if a.get("normalized") and t == "<u2" else out
N = G["nodes"]; UP = {c: i for i, x in enumerate(N) for c in x.get("children", [])}
ID = {x["name"].split(":")[-1]: i for i, x in enumerate(N) if x["name"].startswith("mixamorig")}
ORDER = []
def visit(i): ORDER.append(i); [visit(c) for c in N[i].get("children", [])]
[visit(i) for i in range(len(N)) if i not in UP]
T0 = {i: np.array(N[i].get("translation", [0, 0, 0]), float) for i in ORDER}; Q0 = {i: mat(N[i].get("rotation", [0, 0, 0, 1])) for i in ORDER}
def world(local, hips=None):
    R, P = {}, {}
    for i in ORDER:
        r, t = local.get(i, Q0[i]), hips if hips is not None and i == ID["Hips"] else T0[i]
        if i in UP: P[i] = P[UP[i]] + R[UP[i]] @ t; R[i] = R[UP[i]] @ r
        else: P[i], R[i] = t, r
    return R, P
R0, P0 = world({})
SKIN = []
arms = {i for name, i in ID.items() if "Arm" in name or "Hand" in name}
for x in N:
    if "skin" not in x: continue
    s = G["skins"][x["skin"]]; inv = acc(s["inverseBindMatrices"]).reshape(-1, 4, 4).transpose(0, 2, 1)
    for p in G["meshes"][x["mesh"]]["primitives"]:
        A = p["attributes"]; J, W, V = acc(A["JOINTS_0"]).astype(int), acc(A["WEIGHTS_0"]).astype(float), acc(A["POSITION"]).astype(float)
        joints = np.array(s["joints"]); own = (np.isin(joints[J], list(arms)) * W).sum(1) < .3
        SKIN.append((joints, inv, J[own], W[own] / W[own].sum(1, keepdims=True), np.c_[V[own], np.ones(own.sum())]))
def skinned(R, P):
    out = []
    for joints, inv, J, W, V in SKIN:
        M = np.array([np.c_[R[i], P[i]] for i in joints]) @ inv
        out.append(np.einsum("vk,vkij,vj->vi", W, M[J], V))
    return np.concatenate(out)
HIP0 = T0[ID["Hips"]]
LEG = np.linalg.norm(T0[ID["LeftLeg"]]) + np.linalg.norm(T0[ID["LeftFoot"]])

def fit(rec, frames, heading):
    """Local turns of BONES and the hips' height for each frame. `heading` is the way the person travels."""
    n, turn = rec["n"], about(np.array([0, 1., 0]), -np.arctan2(heading[0], heading[2]))[0]
    A = {}
    for b in BONES:
        if b in AIMED: A[b] = arc(P0[ID[AIMED[b]]] - P0[ID[b]], rec["off"][n[AIMED[b]]])
        else: A[b] = np.eye(3)
    legs = np.linalg.norm(rec["off"][n["LeftLeg"]]) + np.linalg.norm(rec["off"][n["LeftFoot"]])
    ground = np.percentile(rec["P"][:, :, 1].min(0), 5); poses = []
    for f in frames:
        i, k = int(f), f - int(f); W, local = {}, {}
        for b in BONES:
            s = n[FROM.get(b, b)]; a, c = rec["R"][s][i], rec["R"][s][min(i + 1, rec["R"].shape[1] - 1)]
            U, _, V = np.linalg.svd(a * (1 - k) + c * k); W[b] = turn @ (U @ V) @ A[b] @ R0[ID[b]]
            up = next((x for x in BONES if ID[x] == UP[ID[b]]), None); local[ID[b]] = (W[up] if up else np.eye(3)).T @ W[b]
        y = (rec["P"][0][i][1] * (1 - k) + rec["P"][0][min(i + 1, rec["P"].shape[1] - 1)][1] * k - ground) / legs * LEG
        poses.append([local, y])
    return poses
def low(local, y): return skinned(*world(local, np.array([HIP0[0], y, HIP0[2]])))[:, 1].min()
def path(rec, a, b): d = rec["P"][0][b] - rec["P"][0][a]; return d * [1, 0, 1]
def smooth(v, r=1): p = np.pad(v, r, mode="edge"); return np.convolve(p, np.ones(2 * r + 1) / (2 * r + 1), "valid")

out, AHEAD = {}, np.array([0, 0, 1.])
file, a, b, seconds = ROLL; rec = load(f"{SRC}/{file}.bvh"); count = round(seconds * FPS) + 1
poses = fit(rec, np.linspace(a, b, count), path(rec, a, b)); lift = np.array([low(*p) for p in poses])
# The actor dives over something. Here there is nothing to dive over, so the body stays down on the floor all the way.
for p, d in zip(poses, smooth(lift)): p[1] -= d
out["roll"] = poses
def rest(rec, hold=False):
    """The library's clips, on the floor. `hold`: one height for the whole clip, so a stride keeps its own bob."""
    poses = fit(rec, range(rec["P"].shape[1]), AHEAD); lift = np.array([low(*p) for p in poses])
    for p, d in zip(poses, np.full(len(poses), np.median(lift)) if hold else smooth(lift)): p[1] -= d
    return poses
# The pieces of the slide share their end frames, so each one after the first leaves its first out.
counts = [round(s * FPS) + (i == 0) for i, (_, _, _, s) in enumerate(SLIDE)]
out["slide"] = rest(library(f"{SRC}/UAL2_Standard.glb", [(c, a + (b - a) / n * (i > 0), b, n) for i, ((c, a, b, _), n) in enumerate(zip(SLIDE, counts))]))
rec = library(f"{SRC}/UAL1_Standard.glb", [("Crouch_Fwd_Loop", 0, 60, 41)]); out["walk"] = rest(rec, True); out["walk"][-1] = out["walk"][0]
out["crouch"] = rest(library(f"{SRC}/UAL1_Standard.glb", [("Crouch_Idle_Loop", 0, 88, 2)]))
# A stride is as long as the planted foot slides back under the hips in one round.
at = []
for local, y in out["walk"]: _, P = world(local, np.array([HIP0[0], y, HIP0[2]])); at.append([P[ID[s + "ToeBase"]] for s in ("Left", "Right")])
at = np.array(at); v = np.diff(at[:, :, 2], axis=0); h = (at[1:, :, 1] + at[:-1, :, 1]) / 2
stride = float(-np.median(v[(h < h.min() + .02) & (v < 0)]) * len(v)); print("crouched stride", round(stride, 2), "m")
for k, p in out.items(): print(k, len(p), "hips", [round(y, 2) for _, y in p][::3], "lowest", [round(low(*x), 3) for x in p][::3])

def rows(poses):
    r, last = [], None
    for local, y in poses:
        q = np.array([quat(local[ID[b]]) for b in BONES])
        if last is not None: q *= np.where((q * last).sum(1, keepdims=True) < 0, -1, 1)
        last = q; r.append([round(float(v), 4) for v in q.reshape(-1)] + [round(float(y - HIP0[1]), 4)])
    return r
text = "// Made by src/scripts/fit-body-moves.py from a recorded person (CMU 127_23) and the Universal Animation Library (Quaternius, CC0). Do not edit by hand.\n"
text += "// Each row: a turn (x, y, z, w) per bone in its parent, then how far the hips are above their standing height, in metres.\n"
text += f"export const MOVE_FPS = {FPS};\nexport const MOVE_BONES = {json.dumps(BONES)};\n/** Metres one crouched stride covers. */\nexport const CROUCH_STRIDE = {stride:.3f};\n/** From hip to knee in the model the clips were fitted to, in metres. */\nexport const THIGH = {np.linalg.norm(T0[ID['LeftLeg']]):.4f};\n"
text += "export const MOVE_CLIPS: Record<\"roll\" | \"slide\" | \"walk\" | \"crouch\", number[][]> = {\n" + "".join(f"  {k}: [\n" + "".join("    " + json.dumps(r, separators=(",", ":")) + ",\n" for r in rows(p)) + "  ],\n" for k, p in out.items()) + "};\n"
open("src/modules/body_moves_clip.ts", "w").write(text)

if SHEET:
    from PIL import Image, ImageDraw
    im = Image.new("RGB", (1920, len(out) * 400), "white"); d = ImageDraw.Draw(im)
    for row, (k, p) in enumerate(out.items()):
        for c, i in enumerate(np.linspace(0, len(p) - 1, 12).astype(int)):
            V = skinned(*world(p[i][0], np.array([HIP0[0], p[i][1], HIP0[2]])))[::3]
            for view, (u, sh) in enumerate(((V[:, 2], V[:, 0]), (-V[:, 0], V[:, 2]))):
                o = np.argsort(sh); base = row * 400 + 195 + view * 200; d.line([(c * 160, base), (c * 160 + 158, base)], fill="#c33")
                g = ((sh - sh.min()) / (np.ptp(sh) + 1e-6) * 170).astype(int)
                for x, y, t in zip(u[o] * 95 + c * 160 + 75, base - V[o, 1] * 95, g[o]): d.point((x, y), fill=(200 - t, 200 - t, 210 - t)); d.point((x + 1, y), fill=(200 - t, 200 - t, 210 - t))
            d.text((c * 160 + 3, row * 400 + 2), f"{k} {i}", fill="black")
    im.save(SHEET)
