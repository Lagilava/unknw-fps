"""Fits recorded people to the player for the dodge roll, the slide and the crouch, and bakes src/modules/body_moves_clip.ts.

Every pose here is a frame of a recording; nothing is keyed by hand. The bones are turned to point where the person's
did, then the body is set down so its lowest skinned point rests on the floor. Arms are left out: they keep the gun
(body_moves.ts). Two recordings of one actor, and a crouched walk that is brought lower by bending its own knees more.

    python src/scripts/fit-body-moves.py <folder with 128_11.bvh and 136_09.bvh> [check.png]      # needs numpy, pillow

The BVH files: https://github.com/una-dinosauria/cmu-mocap (data/<subject>/<file>.bvh)
Motion data: mocap.cs.cmu.edu, created with funding from NSF EIA-0196217. Free for any use.
"""
import json, struct, sys
import numpy as np

SRC, SHEET = sys.argv[1], (sys.argv[2] if len(sys.argv) > 2 else None)
FPS = 30
# recording, first and last frame (120 a second), seconds it takes in the game
ROLL = ("128_11", 66, 206, .86)
SLIDE = ("128_11", 141, 180, .70)       # down on one leg, the other out ahead, and up as far as the knee
CROUCH = ("136_09", 420, None, None)    # one full stride is found from here on
WALK_DROP = .17                         # metres lower than the actor walked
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
def bend(local, y, drop):
    """Lower hips over feet that stay where they are: the knees fold further, in their own plane."""
    R, P = world(local, np.array([HIP0[0], y, HIP0[2]])); out = dict(local); y2 = y - drop
    for s in ("Left", "Right"):
        a, b, c = (P[ID[s + j]].copy() for j in ("UpLeg", "Leg", "Foot")); u, l = np.linalg.norm(b - a), np.linalg.norm(c - b)
        a2 = a - [0, drop, 0]; d = c - a2; D = min(np.linalg.norm(d), (u + l) * .999); d /= np.linalg.norm(d)
        along = (u * u - l * l + D * D) / (2 * D); pole = (b - a) - d * ((b - a) @ d) + np.array([0, 0, .05]); pole -= d * (pole @ d); pole /= np.linalg.norm(pole)
        b2 = a2 + d * along + pole * np.sqrt(max(0, u * u - along * along)); c2 = a2 + d * D
        up, leg = arc(b - a, b2 - a2) @ R[ID[s + "UpLeg"]], arc(c - b, c2 - b2) @ R[ID[s + "Leg"]]
        out[ID[s + "UpLeg"]] = R[ID["Hips"]].T @ up; out[ID[s + "Leg"]] = up.T @ leg; out[ID[s + "Foot"]] = leg.T @ R[ID[s + "Foot"]]
    return out, y2
def path(rec, a, b): d = rec["P"][0][b] - rec["P"][0][a]; return d * [1, 0, 1]
def smooth(v, r=1): p = np.pad(v, r, mode="edge"); return np.convolve(p, np.ones(2 * r + 1) / (2 * r + 1), "valid")

out, looks = {}, {}
for name, (file, a, b, seconds) in dict(roll=ROLL, slide=SLIDE).items():
    rec = load(f"{SRC}/{file}.bvh"); count = round(seconds * FPS) + 1
    poses = fit(rec, np.linspace(a, b, count), path(rec, ROLL[1], ROLL[2]))
    lift = np.array([low(*p) for p in poses])
    # Through the air it keeps the actor's height; from the first touch on, the body rests on the floor.
    first = next((i for i, v in enumerate(lift) if v < .03 and i > count * .2), 0) if name == "roll" else 0
    down = np.where(np.arange(count) >= first, lift, np.minimum(lift, 0)); down[:first] += np.linspace(0, 1, first) ** 3 * lift[first] if first else 0
    for p, d in zip(poses, smooth(down)): p[1] -= d
    out[name] = poses; looks[name] = seconds
rec = load(f"{SRC}/{CROUCH[0]}.bvh"); lf, rf = rec["n"]["LeftFoot"], rec["n"]["RightFoot"]; a = CROUCH[1]
best = min(range(90, 260), key=lambda k: sum(np.abs(rec["R"][j][a] - rec["R"][j][a + k]).sum() + np.abs(rec["R"][j][a + 6] - rec["R"][j][a + 6 + k]).sum() for j in range(len(rec["n"]))))
stride = np.linalg.norm(path(rec, a, a + best)) / (np.linalg.norm(rec["off"][rec["n"]["LeftLeg"]]) * 2) * LEG; seconds = best / 120
count = round(seconds * FPS) + 1; poses = fit(rec, np.linspace(a, a + best, count), path(rec, a, a + best))
poses = [list(bend(*p, WALK_DROP)) for p in poses]
g = np.median([low(*p) for p in poses]); poses = [[l, y - g] for l, y in poses]; poses[-1] = poses[0]
out["walk"] = poses; looks["walk"] = seconds
print("crouched stride", best, "frames,", round(stride, 2), "m,", round(stride / seconds, 2), "m/s")
for k, p in out.items(): print(k, len(p), "hips", [round(y, 2) for _, y in p][::3], "lowest", [round(low(*x), 3) for x in p][::3])

def rows(poses):
    r, last = [], None
    for local, y in poses:
        q = np.array([quat(local[ID[b]]) for b in BONES])
        if last is not None: q *= np.where((q * last).sum(1, keepdims=True) < 0, -1, 1)
        last = q; r.append([round(float(v), 4) for v in q.reshape(-1)] + [round(float(y - HIP0[1]), 4)])
    return r
text = "// Made by src/scripts/fit-body-moves.py from recordings of real people (CMU 128_11 and 136_09). Do not edit by hand.\n"
text += "// Each row: a turn (x, y, z, w) per bone in its parent, then how far the hips are above their standing height, in metres.\n"
text += f"export const MOVE_FPS = {FPS};\nexport const MOVE_BONES = {json.dumps(BONES)};\n/** Metres one crouched stride covers. */\nexport const CROUCH_STRIDE = {stride:.3f};\n/** From hip to knee in the model the clips were fitted to, in metres. */\nexport const THIGH = {np.linalg.norm(T0[ID['LeftLeg']]):.4f};\n"
text += "export const MOVE_CLIPS: Record<\"roll\" | \"slide\" | \"walk\", number[][]> = {\n" + "".join(f"  {k}: [\n" + "".join("    " + json.dumps(r, separators=(",", ":")) + ",\n" for r in rows(p)) + "  ],\n" for k, p in out.items()) + "};\n"
open("src/modules/body_moves_clip.ts", "w").write(text)

if SHEET:
    from PIL import Image, ImageDraw
    im = Image.new("RGB", (1920, 3 * 400), "white"); d = ImageDraw.Draw(im)
    for row, (k, p) in enumerate(out.items()):
        for c, i in enumerate(np.linspace(0, len(p) - 1, 12).astype(int)):
            V = skinned(*world(p[i][0], np.array([HIP0[0], p[i][1], HIP0[2]])))[::3]
            for view, (u, sh) in enumerate(((V[:, 2], V[:, 0]), (-V[:, 0], V[:, 2]))):
                o = np.argsort(sh); base = row * 400 + 195 + view * 200; d.line([(c * 160, base), (c * 160 + 158, base)], fill="#c33")
                g = ((sh - sh.min()) / (np.ptp(sh) + 1e-6) * 170).astype(int)
                for x, y, t in zip(u[o] * 95 + c * 160 + 75, base - V[o, 1] * 95, g[o]): d.point((x, y), fill=(200 - t, 200 - t, 210 - t)); d.point((x + 1, y), fill=(200 - t, 200 - t, 210 - t))
            d.text((c * 160 + 3, row * 400 + 2), f"{k} {i}", fill="black")
    im.save(SHEET)
