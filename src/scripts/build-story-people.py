#!/usr/bin/env python3
"""Models everyone in the story scenes, in Blender: Juno at every age she is seen, her daughter,
her granddaughter, and the passenger on the night bus.

  python3 src/scripts/build-story-people.py --base <mpfb2>/src/mpfb/data [--only juno_3,...] [--blend]
  node src/scripts/pack-weapons.mjs assets/models/story/*.glb

Needs `pip install bpy` (Blender 5.x), numpy, scipy and Pillow. The bare human underneath is the CC0 MakeHuman
base mesh from https://github.com/makehumancommunity/mpfb2: point --base at its data folder. Hair, clothes,
skin, eyes, props, the pose and the rig are all made here. Each person is one GLB; `art/story-people.blend`
holds them all side by side for editing by eye.

Space: metres, Blender axes (z up, facing -y), feet at 0. Everything is bound with the arms hanging."""
import argparse, gzip, json, math, sys
from pathlib import Path
import numpy as np
from scipy.spatial import cKDTree
import bpy
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

ROOT = Path(__file__).resolve().parents[2]
ap = argparse.ArgumentParser()
ap.add_argument("--base", required=True); ap.add_argument("--only", default=""); 
ap.add_argument("--blend", action="store_true"); ap.add_argument("--no-export", action="store_true")
ARGS = ap.parse_args()
DATA = Path(ARGS.base)

# ── Who ────────────────────────────────────────────────────────────────────
# age picks the body; hair and clothes are builders below; tall is standing height in metres.
PEOPLE = {
    "juno_20": dict(age=20, hair="ponytail", wear="coat", tall=1.66),
    "juno_23": dict(age=23, hair="ponytail", wear="scrubs", tall=1.66),
    "juno_26": dict(age=26, hair="curls", wear="jacket", tall=1.66),
    "juno_32": dict(age=32, hair="curls", wear="cardigan", tall=1.66),
    "juno_38": dict(age=38, hair="bob", wear="coat", tall=1.66),
    "juno_44": dict(age=44, hair="bob", wear="jacket", tall=1.66),
    "juno_50": dict(age=50, hair="bob", wear="coat", tall=1.66),
    "juno_56": dict(age=56, hair="bob", wear="cardigan", tall=1.66, glasses=True),
    "juno_62": dict(age=62, hair="set", wear="cardigan", tall=1.61, glasses=True),
    "juno_71": dict(age=71, hair="set", wear="cardigan", tall=1.57, glasses=True),
    "juno_77": dict(age=77, hair="set", wear="cardigan", tall=1.52, glasses=True),
    "gran_16": dict(age=16, hair="curls", wear="coat", tall=1.68, who="gran"),
    "you_21": dict(age=21, hair="cropped", wear="jacket", tall=1.76, sex="male", who="you"),
    # Only photographed for the menus (photograph-menu.cjs), so their GLBs are not committed.
    "vey_52": dict(age=52, hair="set", wear="coat", tall=1.80, sex="male", who="vey"),
    "adeyemi_60": dict(age=60, hair="cropped", wear="cardigan", tall=1.60, who="adeyemi", glasses=True),
    "child_3": dict(age=3, hair="puffs", wear="puffer", tall=.95, who="child"),
}

# ── The human underneath ───────────────────────────────────────────────────
def load_obj():
    V, F, G, g = [], [], [], ""
    for line in open(DATA / "3dobjs/base.obj"):
        if line.startswith("v "): V.append([float(x) for x in line.split()[1:4]])
        elif line.startswith("g "): g = line[2:].strip()
        elif line.startswith("f "): F.append([int(p.split("/")[0]) - 1 for p in line.split()[1:]]); G.append(g)
    return np.array(V), F, np.array(G)
BASE, FACES, GROUP = load_obj()
RIG = json.load(open(DATA / "rigs/standard/rig.game_engine.json")); RIG = RIG.get("bones", RIG)
WEIGHTS = json.load(open(DATA / "rigs/standard/weights.game_engine.json"))["weights"]
GROUPS = json.load(open(DATA / "mesh_metadata/basemesh_vertex_groups.json"))
def members(name): return np.concatenate([np.arange(a, b + 1) for a, b in GROUPS[name]])

_targets = {}
def target(name):
    if name not in _targets:
        idx, d = [], []
        for line in gzip.open(DATA / f"targets/{name}.target.gz", "rt"):
            p = line.split()
            if len(p) == 4 and p[0][0] != "#": idx.append(int(p[0])); d.append([float(x) for x in p[1:]])
        _targets[name] = (np.array(idx, int), np.array(d).reshape(-1, 3))
    return _targets[name]
def add(V, name, w):
    if abs(w) < 1e-4: return
    i, d = target(name); V[i] += d * w

RACE = {"african": .52, "caucasian": .28, "asian": .20}
def body(age, sex="female", who="juno"):
    """The bare figure in MakeHuman units (decimetres, y up, facing +z)."""
    if age >= 25: mix = {"young": 1 - (age - 25) / 65, "old": (age - 25) / 65}
    elif age >= 12: c = ((25 - age) / 13) ** 1.45; mix = {"child": c, "young": 1 - c}
    else: b = (12 - age) / 11; mix = {"baby": b, "child": 1 - b}
    V = BASE.copy()
    old = mix.get("old", 0)
    heavy = {"juno": .10 + .30 * old * (1 - old) * 2, "gran": 0, "you": 0, "child": 0, "vey": .12, "adeyemi": .62}[who]
    for a, w in mix.items():
        for r, rw in RACE.items(): add(V, f"macrodetails/{r}-{sex}-{a}", w * rw)
        add(V, f"macrodetails/universal-{sex}-{a}-averagemuscle-averageweight", w * (1 - heavy))
        add(V, f"macrodetails/universal-{sex}-{a}-averagemuscle-maxweight", w * heavy)
    both = lambda n, w: (add(V, n.format("l"), w), add(V, n.format("r"), w))
    if who in ("juno", "gran"):
        # One family's face: broad cheekbones, a short straight nose, a full mouth, deep-set wide eyes.
        both("cheek/{}-cheek-bones-incr", .45); both("eyes/{}-eye-scale-incr", .22); both("eyes/{}-eye-corner2-up", .25)
        add(V, "mouth/mouth-scale-horiz-incr", .15); add(V, "mouth/mouth-lowerlip-volume-incr", .18); add(V, "chin/chin-width-decr", .30)
        add(V, "nose/nose-scale-horiz-decr", .22); add(V, "nose/nose-point-up", .25); add(V, "head/head-oval", .45)
        add(V, "neck/neck-scale-horiz-decr", .25 * (1 - old)); add(V, "asym/asym-mouth-1-l", .25); add(V, "asym/asym-brown-1-r", .3)
        both("cheek/{}-cheek-volume-decr", .35 * min(1, old * 1.6)); both("eyes/{}-eye-bag-incr", .7 * old)
        both("eyes/{}-eye-eyefold-down", .5 * old); add(V, "mouth/mouth-laugh-lines-in", .8 * old); add(V, "head/head-age-incr", .5 * old)
        if who == "gran": add(V, "chin/chin-height-decr", .2); both("cheek/{}-cheek-volume-incr", .3); add(V, "nose/nose-scale-horiz-incr", .15)
    if who == "you":
        add(V, "chin/chin-width-incr", .15); add(V, "head/head-oval", .3); add(V, "chin/chin-bones-incr", .2); both("cheek/{}-cheek-bones-incr", .3)
    if who == "vey":
        # A long, well kept television face with a chin on it.
        add(V, "chin/chin-width-incr", .35); add(V, "chin/chin-bones-incr", .45); both("cheek/{}-cheek-bones-incr", .55); both("cheek/{}-cheek-volume-decr", .35)
        add(V, "mouth/mouth-scale-horiz-incr", .45); add(V, "nose/nose-scale-horiz-decr", .3); add(V, "mouth/mouth-laugh-lines-in", .6)
    if who == "adeyemi":
        both("cheek/{}-cheek-volume-incr", .55); both("eyes/{}-eye-bag-incr", .5); add(V, "nose/nose-scale-horiz-incr", .35)
        add(V, "mouth/mouth-lowerlip-volume-incr", .35); add(V, "head/head-round", .4); add(V, "mouth/mouth-laugh-lines-in", .6)
    return V

EXPR = lambda u, V, w=1.: [add(V, f"expression/units/{r}/{u}", w * rw) for r, rw in RACE.items()]
MORPHS = {  # what the face can do; the runtime mixes these
    "open": [("mouth-open", .62)], "wide": [("mouth-retraction", .6), ("mouth-part-later", .6)], "round": [("mouth-pursing", .75), ("mouth-parling", .4)],
    "smile": [("mouth-corner-puller", .85), ("mouth-elevation", .25), ("eye-left-slit", .35), ("eye-right-slit", .35)],
    "sad": [("mouth-depression", .75), ("mouth-compression", .3), ("eyebrows-left-inner-up", .9), ("eyebrows-right-inner-up", .9)],
    "cry": [("mouth-depression-retraction", .8), ("eye-left-slit", .7), ("eye-right-slit", .7), ("nose-left-elevation", .5), ("nose-right-elevation", .5), ("eyebrows-left-inner-up", .8), ("eyebrows-right-inner-up", .8), ("neck-platysma", .5)],
    "angry": [("eyebrows-left-down", .9), ("eyebrows-right-down", .9), ("nose-left-elevation", .35), ("nose-right-elevation", .35), ("mouth-compression", .45)],
    "brows": [("eyebrows-left-up", .9), ("eyebrows-right-up", .9)],
    "blink": [("eye-left-closure", 1.), ("eye-right-closure", 1.)],
}
def deltas():
    out = {}
    for name, parts in MORPHS.items():
        D = np.zeros_like(BASE)
        for unit, w in parts: EXPR(unit, D, w)
        out[name] = D
    return out
DELTAS = deltas()

def to_blender(V): return np.stack([V[..., 0], -V[..., 2], V[..., 1]], -1) * .1

BONES = ["Root", "pelvis", "spine_01", "spine_02", "spine_03", "neck_01", "head"] + [f"{b}_{s}" for s in "lr" for b in
    ("clavicle", "upperarm", "lowerarm", "hand", *(f"{f}_0{i}" for f in ("thumb", "index", "middle", "ring", "pinky") for i in (1, 2, 3)))]
def joint(V, spec):
    if spec["strategy"] == "CUBE": idx = members_joint(spec["cube_name"])
    elif spec["strategy"] == "MEAN": idx = spec["vertex_indices"]
    else: idx = [spec["vertex_index"]]
    return V[idx].mean(0)
_cubes = {}
def members_joint(name):
    if name not in _cubes:
        _cubes[name] = sorted({v for f, g in zip(FACES, GROUP) if g == name for v in f})
    return _cubes[name]

def rot(axis, angle):
    return np.array(Matrix.Rotation(angle, 3, Vector(axis)))
def between(a, b):
    return np.array(Vector(a).rotation_difference(Vector(b)).to_matrix())

class Figure:
    """A posed body: vertices with the arms down, the joints that go with them, and skin weights."""
    def __init__(s, spec):
        s.spec = spec
        raw = body(spec["age"], spec.get("sex", "female"), spec.get("who", "juno"))
        V = to_blender(raw); skin = members("body")
        k = spec["tall"] / (V[skin, 2].max() - V[skin, 2].min()); floor = V[skin, 2].min()
        put = lambda P: (P - [0, 0, floor]) * k
        s.scale = k; V = put(V)
        s.heads = {b: joint(V, RIG[b]["head"]) for b in BONES}; s.tails = {b: joint(V, RIG[b]["tail"]) for b in BONES}
        s.W = np.zeros((len(V), len(BONES)))
        # Legs are never seen: their weight goes to the pelvis.
        for b, pairs in WEIGHTS.items():
            j = BONES.index(b if b in BONES else "pelvis")
            for v, w in pairs: s.W[v, j] += w
        s.W /= np.maximum(s.W.sum(1, keepdims=True), 1e-9)
        s.morphs = {n: to_blender(D) * k for n, D in DELTAS.items()}
        # Arms down: swing each upper arm, then a soft bend at the elbow and curled fingers.
        T = {b: (np.eye(3), np.zeros(3)) for b in BONES}
        def turn(bone, R):
            pivot = T[bone][0] @ s.heads[bone] + T[bone][1]
            for b in s.below(bone):
                A, t = T[b]; T[b] = (R @ A, R @ (t - pivot) + pivot)
        now = lambda b, end: T[b][0] @ (s.heads if end == 0 else s.tails)[b] + T[b][1]
        for side, x in (("l", 1), ("r", -1)):
            turn(f"upperarm_{side}", between(now(f"upperarm_{side}", 1) - now(f"upperarm_{side}", 0), (.17 * x, .05, -1)))
            turn(f"lowerarm_{side}", between(now(f"lowerarm_{side}", 1) - now(f"lowerarm_{side}", 0), (.03 * x, -.20, -1)))
            turn(f"hand_{side}", between(now(f"hand_{side}", 1) - now(f"hand_{side}", 0), (.0, -.12, -1)))
        P = np.concatenate([V, np.ones((len(V), 1))], 1)
        M = np.stack([np.concatenate([T[b][0], T[b][1][:, None]], 1) for b in BONES])
        s.blend = np.einsum("vb,bij->vij", s.W, M)
        s.V = np.einsum("vij,vj->vi", s.blend, P)
        for n in s.morphs: s.morphs[n] = np.einsum("vij,vj->vi", s.blend[:, :, :3], s.morphs[n])
        s.heads = {b: now(b, 0) for b in BONES}; s.tails = {b: now(b, 1) for b in BONES}
        for side in "lr":
            i = members(f"helper-{side}-eye"); c = (s.V[i].max(0) + s.V[i].min(0)) / 2
            setattr(s, f"eye_{side}", (c, float((s.V[i].max(0) - s.V[i].min(0)).max() / 2)))
        s.tree = cKDTree(s.V[skin]); s.skin = skin
    def below(s, bone):
        out = [bone]
        for b in BONES:
            if RIG[b]["parent"] in out and b not in out: out.append(b)
        return out
    def weights_at(s, P, k=6):
        """Skin weights for anything worn, from the skin underneath it."""
        d, i = s.tree.query(P, k=k); w = 1 / (d + 1e-3) ** 2; w /= w.sum(1, keepdims=True)
        return np.einsum("pk,pkb->pb", w, s.W[s.skin[i]])

# ── Blender plumbing ───────────────────────────────────────────────────────
def mesh_object(name, V, F, coll, smooth=True):
    me = bpy.data.meshes.new(name); me.from_pydata(np.asarray(V).tolist(), [], [list(map(int, f)) for f in F]); me.validate(); me.update()
    if smooth: me.shade_smooth()
    ob = bpy.data.objects.new(name, me); coll.objects.link(ob); return ob
def coords(me): a = np.empty(len(me.vertices) * 3); me.vertices.foreach_get("co", a); return a.reshape(-1, 3)
def normals(me): a = np.empty(len(me.vertices) * 3); me.vertices.foreach_get("normal", a); return a.reshape(-1, 3)
def subset(F, keep):
    """Faces whose corners are all in `keep`, renumbered; returns faces and the old index of each new vertex."""
    F = [f for f in F if all(keep[v] for v in f)]; used = sorted({v for f in F for v in f}); new = {v: i for i, v in enumerate(used)}
    return [[new[v] for v in f] for f in F], np.array(used)
def evaluated(ob):
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get())); return me

# ── Skin: head, neck and hands. Nothing under the clothes is ever modelled. ─
def skin_faces(fig):
    """Only what clothes leave showing: above the collar, and past the cuffs."""
    B = {b: i for i, b in enumerate(BONES)}
    hands = fig.W[:, [i for b, i in B.items() if b.startswith(("hand", "thumb", "index", "middle", "ring", "pinky"))]].sum(1) > .45
    collar = fig.heads["neck_01"][2] - .035 * fig.spec["tall"] / 1.66
    head = (fig.V[:, 2] > collar) & (np.abs(fig.V[:, 0]) < .115 * max(.8, fig.spec["tall"] / 1.66)) & (fig.W[:, [B["neck_01"], B["head"], B["spine_03"]]].sum(1) > .8)
    return [f for f, g in zip(FACES, GROUP) if g == "body"], hands | head, hands

UV_FACES = []
def load_uv():
    vt = []
    for line in open(DATA / "3dobjs/base.obj"):
        if line.startswith("vt "): vt.append([float(x) for x in line.split()[1:3]])
        elif line.startswith("f "): UV_FACES.append([int(p.split("/")[1]) - 1 for p in line.split()[1:]])
    uv = np.zeros((len(BASE), 2))
    for f, t in zip(FACES, UV_FACES):
        for v, i in zip(f, t): uv[v] = vt[i]
    return uv
def mask_at(uv, name):
    from PIL import Image
    m = np.asarray(Image.open(DATA / f"textures/mpfb_{name}.jpg").convert("L"), float) / 255
    h, w = m.shape
    return m[np.clip(((1 - uv[:, 1]) * h).astype(int), 0, h - 1), np.clip((uv[:, 0] * w).astype(int), 0, w - 1)]
BASE_UV = load_uv(); LIPS = mask_at(BASE_UV, "lips"); LIDS = mask_at(BASE_UV, "eyelids")
SCALP = {int(k) for k in json.load(gzip.open(DATA / "uv_layers/scalp_solid.json.gz"))}

def fbm(P, scale, seed=0, octaves=3):
    """Smooth noise from sines: no dependencies, same picture every build."""
    rng = np.random.default_rng(seed); out = np.zeros(len(P)); amp = 1
    for o in range(octaves):
        for _ in range(5):
            d = rng.normal(size=3); d *= scale * 2 ** o / np.linalg.norm(d); out += amp * np.sin(P @ d * 6.283 + rng.uniform(0, 6.283))
        amp *= .5
    return out / 5

def head_size(fig): return np.linalg.norm(fig.eye_l[0] - fig.eye_r[0]) / .060   # against an adult's
def hairline(rel):
    """How high above the eyes hair starts, for points relative to them: forehead, temples, over the ears, nape."""
    return .058 + .010 * np.clip(np.abs(rel[:, 0]) / .06, 0, 1) - np.clip((rel[:, 1] - .025) / .05, 0, 1) * .085 - np.clip((rel[:, 1] - .10) / .05, 0, 1) * .055

TW, TH = 1024, 512
def paint_skin(fig, V, F, src, uv, zspan):
    """The face as a picture: tone, brows, lips, lids, and what age does. Greyscale-ish multipliers of skin colour,
    so the colour itself stays a runtime number. R G B multiply skin; half grey (128) is no change."""
    tri = np.array([t for f in F for t in ((f[0], f[1], f[2]), (f[0], f[2], f[3])) if len(f) == 4 or t[2] == f[2]])
    age, sex = fig.spec["age"], fig.spec.get("sex", "female")
    pos = np.zeros((TH, TW, 3)); lip = np.zeros((TH, TW)); lid = np.zeros((TH, TW)); seen = np.zeros((TH, TW), bool)
    px = uv * [TW, TH]
    for t in tri:
        a, b, c = px[t]
        if max(a[0], b[0], c[0]) - min(a[0], b[0], c[0]) > TW * .4: continue
        x0, x1 = int(max(0, min(a[0], b[0], c[0]) - 1)), int(min(TW - 1, max(a[0], b[0], c[0]) + 1)); y0, y1 = int(max(0, min(a[1], b[1], c[1]) - 1)), int(min(TH - 1, max(a[1], b[1], c[1]) + 1))
        if x1 < x0 or y1 < y0: continue
        X, Y = np.meshgrid(np.arange(x0, x1 + 1) + .5, np.arange(y0, y1 + 1) + .5)
        det = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
        if abs(det) < 1e-9: continue
        u = ((X - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (Y - a[1])) / det; v = ((b[0] - a[0]) * (Y - a[1]) - (X - a[0]) * (b[1] - a[1])) / det; w = 1 - u - v
        ok = (u > -.15) & (v > -.15) & (w > -.15)
        yy, xx = Y[ok].astype(int), X[ok].astype(int); W = np.stack([w[ok], u[ok], v[ok]], 1)
        P = W @ V[t]
        front = ~seen[yy, xx] | (P[:, 1] < pos[yy, xx, 1]) # the outside of the lips, not the inside
        yy, xx = yy[front], xx[front]; W = W[front]
        pos[yy, xx] = P[front]; lip[yy, xx] = W @ LIPS[src[t]]; lid[yy, xx] = W @ LIDS[src[t]]; seen[yy, xx] = True
    P = pos.reshape(-1, 3); k = fig.scale / 1.08 * (1 if age > 12 else .8)
    (el, r), (er, _) = fig.eye_l, fig.eye_r; mid = (el + er) / 2
    X, Z = np.abs(P[:, 0]), P[:, 2] - mid[2]; ex = el[0]; front = P[:, 1] < mid[1] + .03
    rgb = np.ones((len(P), 3)); smooth = lambda a, b, x: np.clip((x - a) / (b - a), 0, 1) ** 2 * (3 - 2 * np.clip((x - a) / (b - a), 0, 1))
    rgb *= 1 + .05 * fbm(P, 22, 1)[:, None] + .035 * fbm(P, 90, 2)[:, None]
    # Blood near the surface: cheeks, nose, ears, chin.
    flush = np.exp(-((X - ex * 1.35) ** 2 + (Z + .034) ** 2) / .00055) + .8 * np.exp(-(X ** 2 / .00012 + (Z + .030) ** 2 / .0002)) + .4 * np.exp(-(X ** 2 + (Z + .088) ** 2) / .0003)
    rgb *= 1 + flush[:, None] * [.07, -.06, -.07] * front[:, None]
    # Eye sockets sit darker; lids darker still, with the lash line along them.
    d = np.hypot((X - ex) / 1.35, Z - .001)
    rgb *= 1 - (.24 * np.exp(-(d / .017) ** 2) * front)[:, None] * [.8, 1, .95]
    rgb *= 1 - (.30 * lid.reshape(-1))[:, None] * [.8, 1, 1]
    # Brows: hairs drawn one at a time along an arch.
    rng = np.random.default_rng(7); brow = np.zeros(len(P)); arch = lambda s: .0205 + .0065 * np.sin(np.clip(s, 0, 1) * 2.35) - .0065 * s ** 2.2
    thick = {"female": .0040, "male": .0058}[sex] * (1 - .35 * max(0, age - 50) / 40)
    near = front & (Z > .008) & (Z < .042) & (X < .066); i = np.flatnonzero(near)
    for side in (1, -1):
        sel = i[P[i, 0] * side > 0]; Q = np.stack([X[sel], Z[sel]], 1)
        for _ in range(130):
            s = rng.random(); x0 = .0105 * k + s * .043 * k; lift = rng.uniform(-1, 1) * thick * (1 - .55 * s) * k
            a = np.array([x0, arch(s) * k + lift]); ang = 1.05 - 1.25 * s + rng.normal(0, .12); b = a + np.array([math.cos(ang), math.sin(ang)]) * rng.uniform(.005, .008) * k
            t = np.clip(((Q - a) @ (b - a)) / ((b - a) @ (b - a)), 0, 1); dist = np.linalg.norm(Q - a - t[:, None] * (b - a), axis=1)
            brow[sel] = np.maximum(brow[sel], smooth(.0011, .0003, dist) * (1 - .4 * t))
    # Lips: darker, redder, with a soft border; older mouths lose it.
    L = np.clip(lip.reshape(-1), 0, 1) * front
    rgb *= 1 + L[:, None] * (np.array([-.12, -.42, -.36]) * (1 if sex == "female" else .55) * (1 - .45 * max(0, age - 45) / 45))
    # Age: uneven tone, spots, and creases deepened where the mesh already folds.
    old = max(0, (age - 38) / 50)
    if old > 0:
        rgb *= 1 + (old * .10 * fbm(P, 45, 5))[:, None]
        spots = smooth(.62, .85, fbm(P, 60, 9, 2)) * (np.abs(P[:, 0]) > .025); rgb *= 1 - (.22 * old * spots)[:, None]
        nx = X - (.0195 + (-.030 - Z) * .42) * k; fold = np.exp(-(nx / .0022) ** 2) * smooth(-.062, -.05, Z) * smooth(-.020, -.030, Z)
        crow = sum(np.exp(-((Z - .002 - a * (X - ex * 1.62)) / .0010) ** 2) for a in (-.55, -.15, .25)) * smooth(ex * 1.62, ex * 1.75, X) * smooth(ex * 2.25, ex * 1.9, X)
        brw = sum(np.exp(-((Z - h - .0025 * np.sin(X * 90 + h * 400)) / .0012) ** 2) for h in (.042, .050, .058)) * smooth(.045, .02, X)
        rgb *= 1 - (old * np.clip(.42 * fold + .30 * crow + .26 * brw, 0, .6) * front)[:, None]
    if sex == "male": rgb *= 1 - (.13 * smooth(-.030, -.055, Z) * (Z > -.12) * front * (1 - L))[:, None] * [1, .9, .75]  # shaved this morning
    img = np.clip(rgb * .5, 0, 1).reshape(TH, TW, 3)
    # Brows and the scalp under the hair live in alpha, so they can grey with it.
    rel = (P - mid) / head_size(fig); scalp = smooth(-.004, .009, rel[:, 2] - hairline(rel) + .0022 * fbm(P, 130, 11) + .0012 * fbm(P, 400, 12))
    alpha = np.clip(1 - np.maximum(brow, scalp * .93), 0, 1).reshape(TH, TW)
    for _ in range(24):                               # bleed past the seams
        if seen.all(): break
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
            s2 = np.roll(seen, (dy, dx), (0, 1)); fill = ~seen & s2
            img[fill] = np.roll(img, (dy, dx), (0, 1))[fill]; alpha[fill] = np.roll(alpha, (dy, dx), (0, 1))[fill]; seen = seen | fill
    img[~seen] = .5; alpha[~seen] = 1; img[:6, :6] = .5; alpha[:6, :6] = 1   # a plain corner for the hands
    return np.concatenate([img, alpha[..., None]], -1)

# ── Hair ───────────────────────────────────────────────────────────────────
def tubes(paths, radius, sides=3):
    """Locks: each path a tapering tube. Returns vertices, faces, and a per-vertex lock id."""
    V, F, I = [], [], []
    for n, path in enumerate(paths):
        P = np.asarray(path); m = len(P); T = np.gradient(P, axis=0); T /= np.linalg.norm(T, axis=1, keepdims=True) + 1e-9
        ref = np.array([.3, .9, .2]); A = np.cross(T, ref); A /= np.linalg.norm(A, axis=1, keepdims=True) + 1e-9; B = np.cross(T, A)
        r = radius[n] if np.ndim(radius) else radius; t = np.linspace(0, 1, m); R = r * (.55 + .9 * t) * np.sqrt(np.clip(1 - t ** 5, .02, 1))
        base = sum(len(v) for v in V) if n == 0 else base_next
        ang = np.arange(sides) / sides * 2 * math.pi
        ring = P[:, None] + (A[:, None] * np.cos(ang)[None, :, None] + B[:, None] * np.sin(ang)[None, :, None] * .6) * R[:, None, None]
        V.append(ring.reshape(-1, 3)); I.append(np.full(m * sides, n)); base_next = base + m * sides
        for i in range(m - 1):
            for j in range(sides):
                a, b = base + i * sides + j, base + i * sides + (j + 1) % sides; F.append((a, b, b + sides, a + sides))
    return np.concatenate(V), F, np.concatenate(I)

def style_hair(fig, headV, headF, headsrc):
    """Locks grown from the scalp and combed, one style each. Lengths in metres on an adult head."""
    kind = fig.spec["hair"]; rng = np.random.default_rng(sum(map(ord, kind)) + fig.spec["age"])
    tree = BVHTree.FromPolygons([Vector(v) for v in headV], headF)
    s = head_size(fig)
    mid = (fig.eye_l[0] + fig.eye_r[0]) / 2; c = mid + np.array([0, .085, .025]) * s
    scalp = [f for i, f in enumerate(FACES) if i in SCALP]; new = {o: i for i, o in enumerate(headsrc)}
    scalp = [[new[v] for v in f] for f in scalp if all(v in new for v in f)]
    # The hairline: the scalp patch, trimmed so foreheads, temples and napes are the right height.
    cen = np.array([headV[f].mean(0) for f in scalp]); rel = (cen - mid) / s
    keep = rel[:, 2] > hairline(rel); scalp = [f for f, k in zip(scalp, keep) if k]; cen = cen[keep]
    area = np.array([np.linalg.norm(np.cross(headV[f[1]] - headV[f[0]], headV[f[2]] - headV[f[0]])) for f in scalp]); area /= area.sum()
    def root():
        f = scalp[rng.choice(len(scalp), p=area)]; a, b = rng.random(2); q = headV[f]; return q[0] + (q[1] - q[0]) * a + (q[-1] - q[0]) * b
    def surface(p):
        loc, nor, _, _ = tree.find_nearest(Vector(p)); n = np.array(nor); return np.array(loc), n
    def lift(p, h):
        q, n = surface(p); d = p - q; dist = d @ n
        return q + d - n * dist + n * max(dist, h) if dist < h else p
    unit = lambda v: v / (np.linalg.norm(v) + 1e-9)
    paths, radii = [], []
    def coil(path, r, turns, phase=None):
        P = np.asarray(path); T = unit(P[-1] - P[0]); A = unit(np.cross(T, [.2, .5, .8])); B = np.cross(T, A); t = np.linspace(0, 1, len(P)); ph = rng.uniform(0, 6.28) if phase is None else phase
        w = np.minimum(1, t * 4)[:, None] * r
        return P + w * (A * np.cos(t * turns * 6.283 + ph)[:, None] + B * np.sin(t * turns * 6.283 + ph)[:, None])
    def swept(p, tie, h, n=12):
        """Combed flat along the skull until it is gathered at the tie."""
        q = p.copy(); path = [q]
        for i in range(40):
            to = tie - q; far = np.linalg.norm(to)
            if far < .014 * s: break
            _, n_ = surface(q); g = unit(to); g = unit(g - n_ * min(0, g @ n_) - n_ * .3 * max(0, g @ n_) * (far > .05 * s))
            q = lift(q + g * min(far, .011 * s), h * min(1, .25 + i * .3)); path.append(q)
        path.append(tie); P = np.array(path); k = np.linspace(0, len(P) - 1, n); return np.stack([np.interp(k, range(len(P)), P[:, a]) for a in range(3)], 1)
    def curls(center, count, reach, r, turns, spread=1., seg=20, droop=.25, flat=None):
        for _ in range(count):
            p, d = center(); L = reach * rng.uniform(.65, 1.1)
            t = np.linspace(0, 1, seg)[:, None]; line_ = p + d * L * t * (1 - .25 * t) + np.array([0, 0, -1]) * L * droop * t ** 2
            line_ = [lift(q, .003 + (.006 if i else 0)) for i, q in enumerate(line_)]
            paths.append(coil(line_, r * rng.uniform(.7, 1.25), turns * rng.uniform(.8, 1.2))); radii.append(.0030 * s * rng.uniform(.7, 1.2))
    def from_scalp(out=1.):
        def f():
            p = root(); _, n = surface(p); return p, unit(n * out + rng.normal(0, .25, 3) + np.array([0, .10, .05]))
        return f
    if kind == "ponytail":
        tie = c + np.array([0, .108, .030]) * s
        for _ in range(760):
            p = root(); paths.append(swept(p, tie + rng.normal(0, .007, 3), rng.uniform(.003, .009) * s)); radii.append(.0032 * s * rng.uniform(.6, 1.2))
        for _ in range(210):  # the tail: thick at the tie, then waves
            L = rng.uniform(.20, .31); a = rng.normal(0, .018, 3); t = np.linspace(0, 1, 13)[:, None]; side = .022
            q = tie + a * .5 + np.array([side, .040, .012]) * np.sin(np.minimum(t * 2.2, 1.57)) + np.array([.010, -.10, -1]) * L * t ** 1.15 + a * .9 * np.sin(t * 2.6) + .006 * np.sin(t * 13 + a[0] * 160) * np.array([1, .4, 0])
            paths.append(q); radii.append(.0040 * rng.uniform(.6, 1.2))
        for x in (1, -1, 1, -1, 1, -1, 1):  # what came loose
            p, _ = surface(mid + np.array([x * rng.uniform(.045, .072), .012 + rng.uniform(0, .03), .052 - rng.uniform(0, .02)]) * s); t = np.linspace(0, 1, 12)[:, None]
            paths.append([lift(q, .005) for q in p + np.array([x * .012, -.006, 0]) * np.sin(t * 2.6) + np.array([0, 0, -1]) * rng.uniform(.06, .12) * t]); radii.append(.0014)
        paths.append(tie + np.stack([np.cos(np.linspace(0, 6.4, 14)) * .017, np.zeros(14), np.sin(np.linspace(0, 6.4, 14)) * .017], 1) + [0, .006, 0]); radii.append(.005)
    elif kind == "curls":
        curls(from_scalp(), 760, .072 * s, .0085 * s, 3., droop=.40)
        curls(from_scalp(.7), 330, .105 * s, .0090 * s, 3.8, droop=.80, seg=26)
    elif kind == "set":  # rollers on a Friday, brushed back off the face
        for _ in range(900):
            p = root(); q = p.copy(); path = [q]; h = rng.uniform(.004, .017) * s; ph = rng.uniform(0, .8); w = np.sign(p[0] - c[0]) * rng.uniform(.15, .6)
            for i in range(11):
                _, n = surface(q); g = np.array([w, .75, -.30 - .5 * (p[2] < c[2] + .03)]); g = unit(g - n * (g @ n))
                q = lift(q + g * .0062 * s + rng.normal(0, .0006, 3), h * (.35 + .65 * min(1, i / 3)) * (.72 + .45 * math.sin(i * .95 + ph))); path.append(q)
            _, n = surface(q); path += [q - n * .004 * s + g * .003 * s, q - n * .008 * s]
            if any(a[1] < p[1] - .006 * s and a[2] < p[2] - .004 for a in path): continue   # nothing falls in her eyes
            paths.append(path); radii.append(.0034 * s * rng.uniform(.6, 1.2))
    elif kind == "bob":
        end = mid[2] - .092 * s
        for _ in range(820):
            p = root(); part = .020 * s; side = 1 if p[0] > part else -1; fringe = p[1] < c[1] - .03; h = rng.uniform(.005, .017) * s; q = p.copy(); path = [lift(q, .002)]
            stop = end + rng.normal(0, .004) - .012 * s * (p[1] < c[1])
            for i in range(26):
                _, n = surface(q); g = np.array([side * .42, .30 if fringe and q[2] > mid[2] + .02 * s else .0, -1.]); g = unit(g - n * min(0, g @ n) * .0 - n * (g @ n) * (np.linalg.norm(q - surface(q)[0]) < .022 * s))
                # Clear of the jaw it just falls, and turns under at the end.
                low = q[2] < mid[2] - .035 * s
                if low: g = unit(np.array([side * (-.06 if q[2] > stop + .025 * s else -.7), 0, -1]))
                q = lift(q + g * .0115 * s, h + (.004 * s if q[2] < mid[2] else 0))
                if q[1] < mid[1] + .018 * s and q[2] < mid[2] + .03 * s: q = q + np.array([side * .003, .006, 0]) * s
                path.append(q)
                if q[2] < stop: break
            if len(path) > 3:
                k = np.linspace(0, len(path) - 1, 13); P = np.array(path); paths.append(np.stack([np.interp(k, range(len(P)), P[:, a]) for a in range(3)], 1)); radii.append(.0036 * s * rng.uniform(.6, 1.2))
    elif kind == "cropped":
        for _ in range(1500):
            p = root(); _, n = surface(p); d = unit(n + np.array([0, -.35, .15]) + rng.normal(0, .3, 3)); L = rng.uniform(.006, .013) * (1.35 if p[2] > c[2] + .06 else .8)
            paths.append([p, p + d * L * .6, p + d * L + np.array([0, -.002, 0])]); radii.append(.0024)
    elif kind == "puffs":
        for x in (1, -1):
            tie = c + np.array([x * .072, .015, .078]) * s; o = unit(np.array([x * .75, .1, .65])); ball = tie + o * .040 * s
            for _ in range(330):
                p = root()
                if (p[0] - c[0]) * x < 0: continue
                paths.append(swept(p, tie, rng.uniform(.002, .005) * s, 8)); radii.append(.0030 * s * rng.uniform(.7, 1.2))
            curls(lambda: (ball - o * .015 * s, unit(rng.normal(size=3) + o * .5)), 170, .046 * s, .0065 * s, 2.2, seg=14, droop=.05)
    V, F, I = tubes(paths, radii)
    return V, F, np.random.default_rng(3).random(len(paths))[I]

# ── Clothes ────────────────────────────────────────────────────────────────
TIGHTS = [f for f, g in zip(FACES, GROUP) if g == "helper-tights"]
CUT = {  # how deep the front opens (share of height), how loose, what sits at the neck
    "coat": dict(v=.60, loose=.026, sleeve=.013, hem=.44, neck="lapels", crumple=.09),
    "jacket": dict(v=.735, loose=.026, sleeve=.015, hem=.50, neck="stand", crumple=.12),
    "cardigan": dict(v=.665, loose=.022, sleeve=.013, hem=.48, neck="band", crumple=.10),
    "scrubs": dict(v=.755, loose=.024, sleeve=.014, hem=.47, neck="vee", crumple=.10),
    "puffer": dict(v=.80, loose=.034, sleeve=.024, hem=.40, neck="hood", crumple=.05),
}
def form(fig):
    """A plain dress form the size of the figure: smooth, featureless, neck to knee."""
    F, used = subset(TIGHTS, fig.V[:, 2] > fig.spec["tall"] * .33); V = fig.V[used].copy()
    nb = [set() for _ in V]
    for f in F:
        for a, b in zip(f, f[1:] + f[:1]): nb[a].add(b); nb[b].add(a)
    n = max(map(len, nb)); idx = np.array([list(x) + [i] * (n - len(x)) for i, x in enumerate(nb)])
    edges = {}; [edges.__setitem__(e, edges.get(e, 0) + 1) for f in F for e in (tuple(sorted(p)) for p in zip(f, f[1:] + f[:1]))]
    rim = np.zeros(len(V), bool); rim[[v for e, c in edges.items() if c == 1 for v in e]] = True
    arm = fig.W[used][:, [i for i, b in enumerate(BONES) if "arm" in b or "hand" in b]].sum(1)
    k = np.where(rim, 0, .6 * (1 - .75 * arm))[:, None]
    for _ in range(14): V = V + (V[idx].mean(1) - V) * k
    return V, F, arm, fig.W[used]

def push_out(P, tree, gap):
    """Keep points at least `gap` outside a surface."""
    out = P.copy()
    for i, p in enumerate(P):
        loc, nor, _, _ = tree.find_nearest(Vector(p))
        d = (Vector(p) - loc).dot(nor)
        if d < gap: out[i] = np.array(Vector(p) + nor * (gap - d))
    return out

def strip(rows, flip=False):
    n, m = len(rows), len(rows[0]); F = [(i * m + j, i * m + j + 1, (i + 1) * m + j + 1, (i + 1) * m + j) for i in range(n - 1) for j in range(m - 1)]
    return np.concatenate(rows), [f[::-1] for f in F] if flip else F
def thick(V, F, d):
    """A panel with two faces and closed edges."""
    me = bpy.data.meshes.new("t"); me.from_pydata(V.tolist(), [], F); me.update(); N = normals(me); bpy.data.meshes.remove(me)
    n = len(V); count = {}
    for f in F:
        for a, b in zip(f, f[1:] + f[:1]): count[(a, b)] = 1
    rim = [(a, b) for a, b in count if (b, a) not in count]
    return np.concatenate([V + N * d / 2, V - N * d / 2]), list(F) + [tuple(v + n for v in f[::-1]) for f in F] + [(b, a, a + n, b + n) for a, b in rim]

def dress(fig, coll):
    """The garment: cut from the dress form, let out, and dropped onto it by the cloth solver so it creases like cloth.
    Returns {part: (V, F)} for `coat` (everything in the main colour), `shirt` and `trim`."""
    import bmesh
    spec, H = fig.spec, fig.spec["tall"]; cut = CUT[spec["wear"]]; k = H / 1.66
    V, F, arm, FW = form(fig)
    base = mesh_object("form", V, F, coll); N = normals(base.data); tree = BVHTree.FromPolygons([Vector(v) for v in V], F)
    zneck = V[np.abs(V[:, 0]) < .06 * k][:, 2].max(); neck = fig.heads["neck_01"]
    shirt = V + N * .004 * k
    # Let it out: close on the shoulders, loose below the chest, sleeves in between.
    drop = np.clip((H * .80 - V[:, 2]) / (H * .16), 0, 1); sho = np.clip((H * .845 - V[:, 2]) / (H * .05), .30, 1)
    out = (cut["loose"] * (.26 + .74 * drop) * (1 - arm) + cut["sleeve"] * arm) * sho * k
    ob = mesh_object("cloth", V + N * out[:, None], F, coll)
    # Skin weights ride along as vertex groups, so a sleeve never sticks to the hip it hangs beside.
    for j, b in enumerate(BONES):
        hit = np.flatnonzero(FW[:, j] > .004)
        if len(hit):
            g = ob.vertex_groups.new(name=b)
            for i in hit: g.add([int(i)], float(FW[i, j]), "REPLACE")
    bm = bmesh.new(); bm.from_mesh(ob.data); zc = [H * cut["hem"], H * cut["v"], zneck + .02]
    cutp = lambda co, no, geom: bmesh.ops.bisect_plane(bm, geom=geom, plane_co=co, plane_no=no, clear_outer=False)
    bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, zc[0]), plane_no=(0, 0, -1), clear_outer=True)
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=1, use_grid_fill=True)
    wide = {"lapels": .052, "stand": .030, "band": .050, "vee": .058, "hood": .02}[cut["neck"]] * k
    # Two straight cuts down the front meet at the button.
    for side in (1, -1):
        no = Vector((side * (zc[2] - zc[1]), 0, -wide)).normalized()
        g = [f for f in bm.faces if f.calc_center_median().y < neck[1] - .015 * k and f.calc_center_median().z > zc[1] - .06 * k and abs(f.calc_center_median().x) < .14 * k]
        g = list({e for f in g for e in list(f.verts) + list(f.edges)}) + g; cutp((0, 0, zc[1]), no, g)
    gone = [f for f in bm.faces if (m := f.calc_center_median()).y < neck[1] - .012 * k and m.z > zc[1] and abs(m.x) < wide * (m.z - zc[1]) / (zc[2] - zc[1])]
    bmesh.ops.delete(bm, geom=gone, context="FACES")
    bmesh.ops.remove_doubles(bm, verts=[v for v in bm.verts if (v.co.y < neck[1] and abs(v.co.x) < .10 * k and v.co.z > zc[1] - .06 * k) or (abs(v.co.z - zc[0]) < .004 and abs(v.co.x) < .10 * k)], dist=.0035 * k); bmesh.ops.dissolve_degenerate(bm, edges=bm.edges[:], dist=.001 * k); bm.to_mesh(ob.data); bm.free(); ob.data.update(); ob.data.shade_smooth()
    # Pins: neck and the front edges hold, shoulders mostly, the rest hangs.
    C = coords(ob.data); g = ob.vertex_groups.new(name="pin"); edge = np.zeros(len(C), bool)
    ek = {tuple(sorted(e.vertices)): 0 for e in ob.data.edges}
    for p in ob.data.polygons:
        for e in p.edge_keys: ek[tuple(sorted(e))] += 1
    rim = [e for e, n in ek.items() if n == 1]
    for a, b in rim: edge[[a, b]] = True
    front = edge & (C[:, 2] > zc[1] - .01)
    pin = np.clip((C[:, 2] - H * .815) / (H * .035), 0, 1) * .8; pin[front] = 1; pin[edge & (C[:, 2] < H * .60) & (np.abs(C[:, 0]) > .1 * k)] = .5
    for i in np.flatnonzero(pin > .02): g.add([int(i)], float(pin[i]), "REPLACE")
    m = base.modifiers.new("c", "COLLISION"); base.collision.thickness_outer = .004 * k; base.collision.cloth_friction = 12
    cl = ob.modifiers.new("cloth", "CLOTH"); st = cl.settings; st.quality = 6; st.mass = .35; st.vertex_group_mass = "pin"; st.pin_stiffness = 1
    st.tension_stiffness = 22; st.compression_stiffness = 22; st.shear_stiffness = 8; st.bending_stiffness = 1.1 if cut["neck"] != "hood" else 6; st.air_damping = 3
    st.shrink_min = -cut["crumple"]; cl.collision_settings.distance_min = .004 * k; cl.collision_settings.collision_quality = 3; cl.collision_settings.use_self_collision = False
    cl.point_cache.frame_end = 45; sc = bpy.context.scene
    for i in range(1, 46): sc.frame_set(i)
    me = evaluated(ob); P = coords(me); FC = [tuple(p.vertices) for p in me.polygons]; sc.frame_set(1)
    if not np.isfinite(P).all() or np.abs(P - C).max() > .25: print("   cloth misbehaved, using the cut", np.abs(P - C).max()); P = C
    # Then finer, so the creases are round.
    ob.modifiers.clear(); ob.data = me; sub = ob.modifiers.new("s", "SUBSURF"); sub.levels = sub.render_levels = 1; me2 = evaluated(ob); P = coords(me2); FC = [tuple(p.vertices) for p in me2.polygons]; N2 = normals(me2)
    if cut["neck"] == "hood":  # quilted: stitched rings, fat between them
        P = P + N2 * ((np.abs(np.sin(P[:, 2] / (.030 * k) * 1.57)) ** .5 - .6) * .010 * k)[:, None]
    else: P = P + N2 * (.0011 * k * fbm(P, 26, 4))[:, None]
    PW = np.zeros((len(P), len(BONES))); which = {g.index: BONES.index(g.name) for g in ob.vertex_groups if g.name in BONES}
    for i, v in enumerate(me2.vertices):
        for g in v.groups:
            if g.group in which: PW[i, which[g.group]] = g.weight
    PW /= np.maximum(PW.sum(1, keepdims=True), 1e-6)
    skin = BVHTree.FromPolygons([Vector(v) for v in shirt], F); P = push_out(P, skin, .002 * k)
    cloth = BVHTree.FromPolygons([Vector(v) for v in P], FC)
    bpy.data.objects.remove(ob); bpy.data.objects.remove(base)
    parts = {"coat": [(P, FC)], "shirt": [], "trim": []}
    # Turned edges, so sleeves and fronts have a thickness.
    count = {}
    for f in FC:
        for a, b in zip(f, f[1:] + f[:1]): count[(a, b)] = 1
    rim = [(a, b) for a, b in count if (b, a) not in count]; ids = sorted({v for e in rim for v in e}); at = {v: i for i, v in enumerate(ids)}
    inner = P[ids] - N2[ids] * .007 * k; mid = P[ids] - N2[ids] * .003 * k; n = len(ids); inw = np.array([0, 0, .012 * k]); down = P[ids][:, 2] < H * .7
    parts["coat"].append((np.concatenate([P[ids], mid + N2[ids] * .0005, inner + down[:, None] * inw]), [q for a, b in rim for q in ((at[b], at[a], at[a] + n, at[b] + n), (at[b] + n, at[a] + n, at[a] + 2 * n, at[b] + 2 * n))])); hemw = np.tile(PW[ids], (3, 1))
    # The shirt: what shows in the opening.
    keep = (shirt[:, 2] > H * (cut["v"] - .05)) & (np.abs(shirt[:, 0]) < .082 * k)
    SF, su = subset(F, keep); parts["shirt"].append((shirt[su] + normals_of(shirt, F)[su] * (.0012 * k * fbm(shirt[su], 14, 6))[:, None], SF))
    # A frame round the neck: angle 0 is the front, positive to the wearer's left.
    ring_y = neck[1] - .012 * k
    def around(a, r, z): return np.array([math.sin(a) * r, ring_y - math.cos(a) * r, z])
    def lay(p, gap):
        q = np.array(p); loc, nor, _, _ = cloth.find_nearest(Vector(q)); d = (Vector(q) - loc).dot(nor)
        return np.array(loc + nor * max(gap, d))
    halfw = lambda z: wide * np.clip((z - zc[1]) / (zc[2] - zc[1]), 0, 1)
    def front_y(x, z):
        hit = cloth.ray_cast(Vector((x, -1, z)), Vector((0, 1, 0))); return hit[0].y if hit[0] else ring_y - .05 * k
    top = zneck - .012 * k
    def collar(back, fall, spread, tip, stand, kind):
        """A turned-down collar from one front corner, round the back of the neck, to the other."""
        rows = []; A = np.linspace(-2.62, 2.62, 37)  # measured from the back
        for a in A:
            e = abs(a) / 2.62; th = math.pi - a; r = (.060 + .014 * e) * k; z = top - .012 * k + (.018 * (1 - e ** 2) - .030 * e ** 4) * k
            f = 1 + tip * max(0, e - .72) / .28
            prof = [(0, -.012), (.001, stand * .6), (.004, stand), (.009, stand * .92), (.009 + spread * .5, stand * .4), (.009 + spread, stand * .4 - fall * .55 * f), (.012 + spread * 1.25, stand * .4 - fall * f)]
            row = [around(th, r + x * k, z + y * k) for x, y in prof]
            for j in range(4, 7): row[j] = lay(row[j], (.007 if kind == "coat" else .003) * k)
            rows.append(np.array(row))
        parts[kind].append(thick(*strip(rows), .0035 * k))
    if cut["neck"] == "lapels":
        for side in (1, -1):
            rows = []
            for t in np.linspace(0, 1, 22):
                z = zc[1] + (top - .012 * k - zc[1]) * t; w = (.015 + .056 * t ** .8) * k * (1 if t < .86 else 1 - (t - .86) * 3.2); x0 = halfw(z) - .009 * k
                rows.append(np.array([lay([side * (x0 + w * u), front_y(side * (x0 + w * u), z + .010 * k * u * t), z + .014 * k * u * t], (.006 + .010 * math.sin(u * 3.1) * (1 - .4 * u)) * k) for u in np.linspace(0, 1, 7)]))
            parts["coat"].append(thick(*strip(rows, side < 0), .004 * k))
        collar(0, .040, .024, .35, .018, "coat")
        shirt_neck = True
    elif cut["neck"] == "stand":
        rows = []
        for a in np.linspace(-2.75, 2.75, 41):
            e = abs(a) / 2.75; r = (.060 + .018 * e) * k; rows.append(np.array([around(math.pi - a, r + x * k, top + (y - .020 * e ** 3) * k) for x, y in ((.002, -.030), (.003, -.010), (.006, .012), (.007, .030), (.003, .037), (-.003, .034), (-.005, .010), (-.004, -.02))]))
        parts["coat"].append(strip(rows)); shirt_neck = True
    elif cut["neck"] in ("band", "vee"):
        w = (.028 if cut["neck"] == "band" else .017) * k; zs = np.linspace(zc[0] + .004 if cut["neck"] == "band" else zc[1], top, 60 if cut["neck"] == "band" else 24)
        for side in (1, -1):
            rows = []
            for z in zs:
                x0 = halfw(z) - .003 * k - (.012 * k if z < zc[1] else 0) ; rows.append(np.array([lay([side * (x0 + w * u) * 1., front_y(side * (x0 + w * u), z), z], (.0055 if side > 0 or z > zc[1] else .003) * k) for u in (0, .33, .66, 1)]))
            parts["coat"].append(thick(*strip(rows, side < 0), .005 * k))
        rows = []
        for a in np.linspace(-2.3, 2.3, 31):
            e = abs(a) / 2.3; rows.append(np.array([around(math.pi - a, (.064 + .006 * e + x) * k, top + (.010 * (1 - e ** 2) - .010 * e + y) * k) for x, y in ((.014, -.020), (.010, -.004), (.003, .006), (-.003, .002))]))
        parts["coat"].append(thick(*strip(rows), .004 * k)); shirt_neck = cut["neck"] == "vee"
        if cut["neck"] == "band": collar(0, .026, .014, .5, .010, "shirt")
    elif cut["neck"] == "hood":
        rows = []
        for a in np.linspace(-2.9, 2.9, 33):
            e = abs(a) / 2.9; fat = (.030 * (1 - e ** 2) + .012) * k; ce = around(math.pi - a, (.062 + .020 * (1 - e)) * k, top - (.004 + .012 * e) * k)
            o = unit3(ce - [0, ring_y, ce[2]]); rows.append(np.array([ce + o * math.cos(t) * fat * .9 + np.array([0, 0, 1]) * math.sin(t) * fat for t in np.linspace(0, 6.283, 11)]))
        parts["coat"].append(strip(rows, True)); shirt_neck = False
    if shirt_neck:  # a plain round neck
        rows = [np.array([around(a, (.056 + .008 * math.cos(a) + x) * k, top - (.012 + .016 * math.cos(a) - y) * k) for x, y in ((.004, -.012), (.004, .002), (.0, .005), (-.004, .0))]) for a in np.linspace(0, 6.283, 40)]
        parts["shirt"].append(strip(rows, True))
    # Buttons or a zip down the closed front.
    zs = {"lapels": np.linspace(zc[1] - .012 * k, zc[0] + .05 * k, 4), "band": np.linspace(zc[1] - .01 * k, zc[0] + .03 * k, 5)}.get(cut["neck"], [])
    for z in zs:
        p = lay([.0, front_y(0, z), z], .007 * k); t = np.linspace(0, 6.283, 13)[:-1]; r = (.0095 if cut["neck"] == "lapels" else .0065) * k
        disc = lambda r, y: np.stack([p[0] + np.cos(t) * r, np.full(12, p[1] + y), p[2] + np.sin(t) * r], 1)
        parts["trim"].append((np.concatenate([disc(r, .004), disc(r, -.001), disc(r * .7, -.0025), disc(r * .55, -.0010)]), [(i + j * 12, (i + 1) % 12 + j * 12, (i + 1) % 12 + j * 12 + 12, i + j * 12 + 12) for j in range(3) for i in range(12)] + [tuple(range(36, 48))]))
    if cut["neck"] in ("stand", "hood"):
        rows = [np.array([lay([x * k, front_y(x * k, z), z], .003 * k) for x in (-.004, 0, .004)]) for z in np.linspace(zc[0] + .01, zc[1], 30)]; parts["trim"].append(thick(*strip(rows), .003 * k))
    if spec.get("glasses"): parts["trim"].append(glasses(fig))
    def join(list_):
        Vs, Fs, n = [], [], 0
        for v, f in list_: Vs.append(v); Fs += [tuple(int(i) + n for i in q) for q in f]; n += len(v)
        return (np.concatenate(Vs), Fs) if Vs else None
    out = {n: j for n, p in parts.items() if (j := join(p))}; near = cKDTree(P); worn = {}
    for n, (v, f) in out.items():
        d, i = near.query(v, k=4); w = 1 / (d + 1e-4); w /= w.sum(1, keepdims=True); worn[n] = np.einsum("pk,pkb->pb", w, PW[i])
        if n == "coat": worn[n][:len(P)] = PW; worn[n][len(P):len(P) + len(hemw)] = hemw
    return out, worn
unit3 = lambda v: np.asarray(v) / (np.linalg.norm(v) + 1e-9)
def normals_of(V, F):
    me = bpy.data.meshes.new("t"); me.from_pydata(np.asarray(V).tolist(), [], F); me.update(); N = normals(me); bpy.data.meshes.remove(me); return N

def glasses(fig):
    (el, r), (er, _) = fig.eye_l, fig.eye_r; paths = []; k = head_size(fig); y = el[1] - r - .013 * k
    for e, side in ((el, 1), (er, -1)):
        t = np.linspace(0, 6.283, 26); c, s_ = np.cos(t), np.sin(t)
        paths.append(np.stack([e[0] + side * .002 + np.sign(c) * np.abs(c) ** .8 * .0245 * k, y + np.abs(c) * 0 + (np.sign(c) * side > 0) * c ** 2 * .003, e[2] - .004 * k + np.sign(s_) * np.abs(s_) ** .85 * .0195 * k], 1))
        paths.append(np.array([[e[0] + side * .026 * k, y + .003, e[2] + .003 * k], [side * .071 * k, y + .020 * k, e[2] + .004 * k], [side * .078 * k, y + .075 * k, e[2] + .002 * k], [side * .076 * k, y + .108 * k, e[2] - .006 * k]]))
    paths.append(np.array([[er[0] + .024 * k, y, el[2]], [0, y - .002, el[2] + .004], [el[0] - .024 * k, y, el[2]]]))
    V, F, _ = tubes_even(paths, .0014 * k); return V, F
def tubes_even(paths, r):
    V, F, I = tubes(paths, r / .9, 5); return V, F, I

# ── Light that cannot reach: baked per vertex ──────────────────────────────
RAYS = np.array([[math.cos(a) * math.sqrt(1 - z * z), math.sin(a) * math.sqrt(1 - z * z), z] for i in range(26) for z in [1 - 2 * (i + .5) / 26] for a in [i * 2.39996]])
def shade(targets, solids, reach):
    """How open each vertex is to the room, 0 to 1."""
    V, F = [], []; n = 0
    for v, f in solids: V.append(v); F += [tuple(int(i) + n for i in q) for q in f]; n += len(v)
    tree = BVHTree.FromPolygons(np.concatenate(V).tolist(), F); out = []; rays = [Vector(r) for r in RAYS]
    for P, N in targets:
        A = np.empty(len(P))
        for i, (p, m) in enumerate(zip(P, N)):
            o = Vector(p + m * .0025); m = Vector(m); got = tot = 0.
            for d in rays:
                c = m.dot(d)
                if c <= .05: continue
                tot += c; hit = tree.ray_cast(o, d, reach)
                got += c * (1 if hit[0] is None else (hit[3] / reach) ** .7)
            A[i] = got / max(tot, 1e-6)
        out.append(A)
    return out

# ── Putting a person together ──────────────────────────────────────────────
def material(name, image=None):
    m = bpy.data.materials.get(name)
    if m and not image: return m
    m = bpy.data.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes["Principled BSDF"]; b.inputs["Roughness"].default_value = .7
    look = {"hair": (.03, .022, .017), "coat": (.10, .05, .05), "shirt": (.45, .42, .38), "trim": (.03, .03, .035), "paper": (.8, .78, .72), "eye": (1, 1, 1), "lash": (.02, .014, .012), "mouth": (.5, .3, .27)}.get(name)
    if look: b.inputs["Base Color"].default_value = (*look, 1)
    if image: t = m.node_tree.nodes.new("ShaderNodeTexImage"); t.image = image; m.node_tree.links.new(t.outputs[0], b.inputs["Base Color"])
    return m

def eyeball(center, r, iris=.36):
    """Rings from the pupil outwards; colour is per vertex: pupil, iris, its dark rim, white."""
    ring = [(0, 0), (.13, 0), (.15, 1), (iris * .92, 1), (iris, 2), (iris * 1.10, 3), (.8, 3), (1.3, 3), (2.0, 3), (2.6, 3)]; V, F, C = [], [], []; n = 18
    tone = [(.004, .003, .003), (.075, .034, .014), (.016, .009, .006), (.62, .57, .52)]
    for a, c in ring:
        bulge = 1 + .035 * max(0, 1 - a / iris) if a < iris else 1
        for j in range(n): t = j / n * 2 * math.pi; V.append(center + r * bulge * np.array([math.sin(a) * math.cos(t), -math.cos(a), math.sin(a) * math.sin(t)])); C.append(tone[c])
    for i in range(len(ring) - 1):
        for j in range(n): F.append((i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j))
    return np.array(V), F, np.array(C)

def build(name, at=0.):
    spec = PEOPLE[name]; fig = Figure(spec); coll = bpy.data.collections.new(name); bpy.context.scene.collection.children.link(coll)
    k = spec["tall"] / 1.66; hs = head_size(fig); adult = spec["age"] > 12
    # Skin, with teeth, tongue and lashes; faces inside the coat never existed.
    body_f, keep, hands = skin_faces(fig); SF, su = subset(body_f, keep); SV = fig.V[su]
    head_f, hu = subset(body_f, keep & ~hands); HV = fig.V[hu]
    mid = (fig.eye_l[0] + fig.eye_r[0]) / 2; ax = mid + np.array([0, .085, 0]) * hs; z0, z1 = mid[2] - .20 * hs, mid[2] + .16 * hs
    uv_of = lambda V: np.stack([np.arctan2(V[:, 0] - ax[0], -(V[:, 1] - ax[1])) / (2 * math.pi) + .5, (V[:, 2] - z0) / (z1 - z0)], 1)
    img = paint_skin(fig, HV, head_f, hu, uv_of(HV), (z0, z1))
    HAIR = style_hair(fig, HV, head_f, hu); CLOTHES, WORN = dress(fig, coll)
    pieces = []   # name, V, F, weights, morphs, colour, uv
    inner = [f for f, g in zip(FACES, GROUP) if g in ("helper-upper-teeth", "helper-lower-teeth", "helper-tongue")]; IF, iu = subset(inner, np.ones(len(BASE), bool))
    LF, lu = subset([f for f, g in zip(FACES, GROUP) if "eyelashes" in g], np.ones(len(BASE), bool))
    m_of = lambda u: {n: D[u] for n, D in fig.morphs.items()}
    solids = [(SV, SF), HAIR[:2]] + [CLOTHES[n] for n in ("coat", "shirt") if n in CLOTHES]
    names = ["skin", "hair"] + list(CLOTHES); geo = [(SV, SF), HAIR[:2]] + [CLOTHES[n] for n in CLOTHES]
    AO = dict(zip(names, shade([(v, normals_of(v, f)) for v, f in geo], solids, .16 * k)))
    palm = np.zeros(len(SV))
    for side, x in (("l", 1), ("r", -1)):  # palms are paler
        inward = normals_of(SV, SF)[:, 0] * -x; palm = np.maximum(palm, np.clip(inward * 1.4 - .1, 0, 1) * hands[su] * (SV[:, 0] * x > 0))
    grey = lambda a, *c: np.stack([c[0] if c else np.ones(len(a)), c[1] if len(c) > 1 else np.zeros(len(a)), np.zeros(len(a)), a], 1)
    suv = uv_of(SV); suv[hands[su]] = (.002, .004)
    pieces.append(("skin", SV, SF, fig.W[su], m_of(su), grey(AO["skin"], np.ones(len(SV)), palm), suv))
    tone = np.where(iu >= 14992, 1., .35)
    pieces.append(("mouth", fig.V[iu], IF, fig.W[iu], m_of(iu), np.stack([tone, tone, tone, np.full(len(iu), .45)], 1), None))
    pieces.append(("lash", fig.V[lu], LF, fig.W[lu], m_of(lu), None, None))
    H = BONES.index("head"); solid = lambda n, b=H: np.eye(len(BONES) + 2)[np.full(n, b)]
    pieces.append(("hair", HAIR[0], HAIR[1], solid(len(HAIR[0])), None, grey(AO["hair"], HAIR[2]), None))
    # A tail or a long curl follows the shoulders a little.
    if spec["hair"] in ("ponytail", "curls"):
        w = pieces[-1][3]; low = np.clip((mid[2] - .10 * hs - HAIR[0][:, 2]) / (.14 * hs), 0, .75); w[:, H] -= low; w[:, BONES.index("spine_03")] += low
    for side in "lr":
        c, r = getattr(fig, f"eye_{side}"); V, F, C = eyeball(c, r * .985); pieces.append(("eye", V, F, solid(len(V), len(BONES) + "lr".index(side)), None, np.concatenate([C, np.ones((len(C), 1))], 1), None))
    for n, (V, F) in CLOTHES.items():
        w = WORN[n]
        if n == "trim" and spec.get("glasses"): head = V[:, 2] > fig.heads["neck_01"][2] + .03; w[head] = np.eye(len(BONES))[H]
        pieces.append((n, V, F, w, None, grey(AO[n]), None))
    if name == "gran_16":  # the letter, held between finger and thumb of her right hand
        kn = np.mean([fig.heads[f"{f}_01_r"] for f in ("index", "middle", "ring", "pinky")], 0); d = unit3(fig.heads["middle_01_r"] - fig.heads["hand_r"]); ac = unit3(fig.heads["index_01_r"] - fig.heads["pinky_01_r"]); nrm = unit3(np.cross(d, ac)); nrm *= np.sign(nrm[0])
        rows = [np.array([kn + d * (.02 + v * .20) + ac * (.035 + (u - .5) * .148) + nrm * (.020 + .030 * (v - .2) ** 2 + .010 * math.sin(u * 3.1)) for u in np.linspace(0, 1, 9)]) for v in np.linspace(0, 1, 13)]
        V, F = thick(*strip(rows), .0008); w = np.zeros((len(V), len(BONES))); w[:, BONES.index("hand_r")] = 1; pieces.append(("paper", V, F, w, None, grey(np.ones(len(V))), None))
    # Bones, bound as she stands.
    arm = bpy.data.armatures.new(name); rig = bpy.data.objects.new(name, arm); coll.objects.link(rig); bpy.context.view_layer.objects.active = rig; bpy.ops.object.mode_set(mode="EDIT")
    for b in BONES: e = arm.edit_bones.new(b); e.head = fig.heads[b]; e.tail = Vector(fig.heads[b]) + Vector((0, 0, .04)); e.roll = 0   # all world-aligned: the runtime thinks in world axes
    for i, side in enumerate("lr"): e = arm.edit_bones.new(f"eye_{side}"); c = getattr(fig, f"eye_{side}")[0]; e.head = c; e.tail = Vector(c) + Vector((0, 0, .02)); e.parent = arm.edit_bones["head"]
    for b in BONES:
        if RIG[b]["parent"]: arm.edit_bones[b].parent = arm.edit_bones[RIG[b]["parent"]]
    bpy.ops.object.mode_set(mode="OBJECT")
    image = bpy.data.images.new(f"{name}_face", TW, TH, alpha=True); image.colorspace_settings.name = "Non-Color"; image.pixels.foreach_set(img.astype(np.float32).ravel()); image.pack()
    allb = BONES + ["eye_l", "eye_r"]; tris = 0
    by = {}
    for p in pieces: by.setdefault(p[0], []).append(p)
    for n, ps in by.items():
        V = np.concatenate([p[1] for p in ps]); F = []; o = 0
        for p in ps: F += [tuple(int(i) + o for i in f) for f in p[2]]; o += len(p[1])
        W = np.concatenate([np.pad(p[3], ((0, 0), (0, len(allb) - p[3].shape[1]))) for p in ps]); ob = mesh_object(f"{name}_{n}", V, F, coll); tris += sum(len(f) - 2 for f in F)
        ob.data.materials.append(material("skin_" + name, image) if n == "skin" else material(n))
        order = np.argsort(-W, 1)[:, :4]
        for j, b in enumerate(allb):
            hit = np.flatnonzero((order == j).any(1) & (W[:, j] > .01))
            if len(hit):
                g = ob.vertex_groups.new(name=b)
                for i in hit: g.add([int(i)], float(W[i, j]), "REPLACE")
        ob.parent = rig; ob.modifiers.new("rig", "ARMATURE").object = rig
        if ps[0][5] is not None:
            a = ob.data.color_attributes.new("Color", "FLOAT_COLOR", "POINT"); a.data.foreach_set("color", np.concatenate([p[5] for p in ps]).astype(np.float32).ravel()); ob.data.color_attributes.active_color = a
        if ps[0][6] is not None:
            u = np.concatenate([p[6] for p in ps]); l = ob.data.uv_layers.new(name="UVMap"); idx = np.array([v for poly in ob.data.polygons for v in poly.vertices]); q = u[idx]
            for poly in ob.data.polygons:                    # the seam at the back of the head
                r_ = range(poly.loop_start, poly.loop_start + poly.loop_total); x = q[list(r_), 0]
                if x.max() - x.min() > .5: q[list(r_), 0] = np.where(x < .5, x + 1, x)
            l.data.foreach_set("uv", q.ravel())
        if ps[0][4]:
            ob.shape_key_add(name="Basis")
            for key in MORPHS: sk = ob.shape_key_add(name=key, from_mix=False); sk.data.foreach_set("co", (V + ps[0][4][key]).ravel())
    print(name, tris, "triangles")
    export(name, coll); rig.location.x = at

def export(name, coll):
    if ARGS.no_export: return
    out = ROOT / "assets/models/story"; out.mkdir(parents=True, exist_ok=True); bpy.ops.object.select_all(action="DESELECT")
    for o in coll.objects: o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=str(out / f"{name}.glb"), use_selection=True, export_apply=False, export_animations=False, export_morph=True, export_morph_normal=True, export_skins=True, export_all_influences=False,
                              export_vertex_color="ACTIVE", export_all_vertex_colors=False, export_image_format="WEBP", export_image_quality=88, export_yup=True, export_def_bones=False, export_rest_position_armature=True)

def chair(at=0.):
    """The one by the bed: bent tube and a vinyl pad, like every hospital has."""
    coll = bpy.data.collections.new("chair"); bpy.context.scene.collection.children.link(coll)
    rows = []
    for v in np.linspace(0, 6.283, 41)[:-1]:
        c, s_ = math.cos(v), math.sin(v); sx = np.sign(c) * abs(c) ** .35 * .235; sz = np.sign(s_) * abs(s_) ** .35 * .20; rows.append((sx, sz))
    V, F = [], []; prof = [(0.0, .030), (.6, .031), (.88, .026), (.98, .014), (1., 0), (.98, -.014), (.88, -.026), (.6, -.031), (0., -.030)]
    for q, y in prof:
        for x, z in rows: V.append((x * max(q, .001), y + .035 * (x / .235) ** 2 * -1, .72 + z * max(q, .001)))
    n = len(rows); F = [(i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j) for i in range(len(prof) - 1) for j in range(n)]
    t = np.linspace(0, 1, 40); path = np.stack([-.255 * np.cos(np.clip((t - .32) / .36, 0, 1) * math.pi), np.full(40, .03), .28 + np.where(t < .32, t / .32, np.where(t > .68, (1 - t) / .32, 1.)) * .56 + .09 * np.sin(np.clip((t - .32) / .36, 0, 1) * math.pi)], 1)
    V2, F2, _ = tubes_even([path], .011)
    for n_, v, f in (("chair", np.array(V), F), ("trim", V2, F2)):
        ob = mesh_object("chair_" + n_, v, f, coll); ob.data.materials.append(material("shirt" if n_ == "chair" else "trim")); a = ob.data.color_attributes.new("Color", "FLOAT_COLOR", "POINT"); a.data.foreach_set("color", np.tile([1, 0, 0, 1], len(v)).astype(np.float32)); ob.data.color_attributes.active_color = a
    export("chair", coll)
    for o in coll.objects: o.location.x = at

# == run
if __name__ == "__main__":
    bpy.ops.wm.read_factory_settings(use_empty=True)
    chosen = [n for n in PEOPLE if not ARGS.only or n in ARGS.only.split(",")]
    for i, n in enumerate(chosen): build(n, i * .8)
    if not ARGS.only or "chair" in ARGS.only.split(","): chair(len(chosen) * .8)
    if ARGS.blend: bpy.ops.wm.save_as_mainfile(filepath=str(ROOT / "art/story-people.blend"), compress=True)
