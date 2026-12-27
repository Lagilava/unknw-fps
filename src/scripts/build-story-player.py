#!/usr/bin/env python3
"""The player as the story scenes need them, made from the model you play with, so the two can never be two people:
assets/Pete.glb -> assets/models/story/you_21.glb.

  node src/scripts/unpack-glbs.mjs /tmp/story assets/Pete.glb assets/models/story/you_21.glb
  python3 src/scripts/build-story-player.py /tmp/story
  node src/scripts/pack-weapons.mjs assets/models/story/you_21.glb

Run it again whenever Pete.glb changes (then the pictures: see "The player everywhere" in CLAUDE.md). What it does: arms down, the bones and
face movements story_people.ts plays, and hair for the top of the head, which in the game is under the hard hat. Nobody wears a hard hat on a
bus. Needs `pip install bpy numpy scipy pillow embreex`. The second model in the folder is only used to size the face movements."""
import math, sys
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
sys.path.insert(0, str(Path(__file__).resolve().parent))
from shot_kit import *
from mathutils.bvhtree import BVHTree

ROOT, NAME = Path(__file__).resolve().parents[2], "you_21"
rng = np.random.default_rng(21)

# ── The story's face movements, said in the shapes Pete.glb has ─────────────
LOOKS = {  # whole looks, set by hand in juno.ts
    "open": dict(jawOpen=.50, lowerDown=.20), "wide": dict(stretch=.60, upperUp=.30, lowerDown=.30), "round": dict(pucker=.75, funnel=.40),
    "smile": dict(smile=.80, cheeks=.40, squint=.30, upperUp=.12), "sad": dict(frown=.75, press=.25, browInUp=.90),
    "cry": dict(frown=.55, stretch=.35, squint=.70, sneer=.45, browInUp=.80, cheeks=.40), "angry": dict(browDownL=.9, browDownR=.9, sneer=.35, press=.45),
    "brows": dict(browOutL=.9, browOutR=.9, browInUp=.5), "blink": dict(blinkL=1, blinkR=1)}
SINGLE = {  # one movement each, played by the recorded actors: made as large as on the other story people
    "jaw": ["jawOpen"], "grin": ["smile"], "frown": ["frown"], "stretch": ["stretch"], "upper": ["upperUp"], "lower": ["lowerDown"], "pucker": ["pucker"], "press": ["press"],
    "inner": ["browInUp"], "outer": ["browOutL", "browOutR"], "down": ["browDownL", "browDownR"], "squint": ["squint"], "alert": ["wide"], "sneer": ["sneer"]}


def sizes():
    """How far each movement goes on the model that was measured with the actors, in eye distances."""
    keep = ROOT / "src/scripts/face/story-reach.npz"
    if keep.exists(): return dict(np.load(keep))
    fresh(); _, meshes, rig = bring(f"{NAME}.glb")
    skin = next(m for m in meshes if m.name.endswith("skin")).data.shape_keys.key_blocks
    at = lambda k: np.array([v.co for v in skin[k].data])
    apart = (rig.data.bones["eye_l"].head_local - rig.data.bones["eye_r"].head_local).length
    out = {k: np.linalg.norm(at(k) - at("Basis"), axis=1).max() / apart for k in SINGLE}
    np.savez(keep, **out); return out


REACH = sizes()

# ── Pete, arms down ─────────────────────────────────────────────────────────
fresh()
_, meshes, rig = bring("Pete.glb")
B = "mixamorig1:"
for side, s in (("Left", 1), ("Right", -1)):
    swing(rig, f"{B}{side}Arm", (s * .20, .05, -1)); swing(rig, f"{B}{side}ForeArm", (s * .07, -.20, -1)); swing(rig, f"{B}{side}Hand", (0, -.12, -1))
    for finger in ("Index", "Middle", "Ring", "Pinky"):
        for joint in (1, 2, 3): swing(rig, f"{B}{side}Hand{finger}{joint}", (s * -.55, -.35, -.25 - .3 * (joint == 1)), .40)
BONES = {"Root": (None, "Hips"), "pelvis": ("Root", "Hips"), "spine_01": ("pelvis", "Spine"), "spine_02": ("spine_01", "Spine1"), "spine_03": ("spine_02", "Spine2"), "neck_01": ("spine_03", "Neck"), "head": ("neck_01", "Head")}
for side, s in (("Left", "l"), ("Right", "r")):
    up = "spine_03"
    for story, own in (("clavicle", "Shoulder"), ("upperarm", "Arm"), ("lowerarm", "ForeArm"), ("hand", "Hand")): BONES[f"{story}_{s}"] = (up, side + own); up = f"{story}_{s}"
    for finger in ("Thumb", "Index", "Middle", "Ring", "Pinky"):
        up = f"hand_{s}"
        for k in (1, 2, 3): BONES[f"{finger.lower()}_0{k}_{s}"] = (up, f"{side}Hand{finger}{k}"); up = f"{finger.lower()}_0{k}_{s}"
ORDER = list(BONES) + ["eye_l", "eye_r"]
JOINT = {story: np.array(rig.matrix_world @ rig.pose.bones[B + own].head) for story, (_, own) in BONES.items()}
JOINT["Root"] = np.array([0, JOINT["pelvis"][1], 0.])
OWNER = {B + own: story for story, (_, own) in BONES.items() if story != "Root"}
def owner(name):  # toes, legs and finger ends go to the nearest bone the story has
    bone = rig.data.bones[name]
    while bone.name not in OWNER: bone = bone.parent
    return ORDER.index(OWNER[bone.name])
MOVE = {b.name: np.array(b.matrix @ rig.data.bones[b.name].matrix_local.inverted()) for b in rig.pose.bones}


class Part:
    """One mesh of Pete's as he stands now: welded points, triangles, uv per corner, weights, and the face shapes."""
    def __init__(s, name, lowest=-1.):
        ob = next(m for m in meshes if m.name == "Ch17_" + name); me = ob.data; me.calc_loop_triangles()
        P = np.array([v.co for v in me.vertices]); n = len(P); M = np.zeros((n, 4, 4)); W = np.zeros((n, len(ORDER))); group = [g.name for g in ob.vertex_groups]
        for v in me.vertices:
            total = sum(g.weight for g in v.groups) or 1
            for g in v.groups:
                if group[g.group] in MOVE: M[v.index] += MOVE[group[g.group]] * g.weight / total; W[v.index, owner(group[g.group])] += g.weight / total
        V = np.einsum("nij,nj->ni", M[:, :3, :3], P) + M[:, :3, 3]
        keys = me.shape_keys.key_blocks if me.shape_keys else []
        moves = {k.name: np.einsum("nij,nj->ni", M[:, :3, :3], np.array([d.co for d in k.data]) - P) for k in keys if k.name != "Basis"}
        F = np.array([t.vertices for t in me.loop_triangles]); UV = np.array([d.uv for d in me.uv_layers[0].data])[np.array([t.loops for t in me.loop_triangles])]
        _, first, weld = np.unique(np.round(P, 5), axis=0, return_index=True, return_inverse=True); weld = weld.ravel()
        F = weld[F]; ok = (F[:, 0] != F[:, 1]) & (F[:, 1] != F[:, 2]) & (F[:, 0] != F[:, 2]) & (V[first][F][:, :, 2].max(1) > lowest)
        s.V, s.W, s.F, s.UV, s.moves = V[first], W[first], F[ok], UV[ok], {k: d[first] for k, d in moves.items()}
        s.mark = np.zeros(len(s.V))

    def join(s, o):
        s.F = np.concatenate([s.F, o.F + len(s.V)]); s.UV = np.concatenate([s.UV, o.UV]); s.V = np.concatenate([s.V, o.V]); s.W = np.concatenate([s.W, o.W]); s.mark = np.concatenate([s.mark, o.mark]); return s


flesh, vest, cloth, locks = Part("Body"), Part("Vest"), Part("Shirt").join(Part("Pants", .62)), Part("Hair").join(Part("Eyelashes"))

# Eyes: the two balls turn on bones of their own.
E = np.concatenate([flesh.F[:, [0, 1]], flesh.F[:, [1, 2]]]); lab = connected_components(coo_matrix((np.ones(len(E)), E.T), (len(flesh.V),) * 2))[1]
for side, x in (("l", 1), ("r", -1)):
    ball = [i for i in (np.flatnonzero(lab == k) for k in np.unique(lab)) if len(i) > 100 and np.ptp(flesh.V[i], axis=0).max() < .036 and abs(flesh.V[i].mean(0)[0] - x * .032) < .012]
    ball = np.concatenate(ball); JOINT[f"eye_{side}"] = (flesh.V[ball].min(0) + flesh.V[ball].max(0)) / 2
    flesh.W[ball] = np.eye(len(ORDER))[ORDER.index(f"eye_{side}")]; flesh.mark[ball] = 1
    for d in flesh.moves.values(): d[ball] = 0
print("eyes", JOINT["eye_l"].round(3), JOINT["eye_r"].round(3), int(flesh.mark.sum()))

# ── The top of the hair ─────────────────────────────────────────────────────
skin = [f for f in flesh.F if flesh.V[f][:, 2].min() > 1.60 and not flesh.mark[f].any()]
scalp = BVHTree.FromPolygons(flesh.V.tolist(), [tuple(map(int, f)) for f in skin])
def ground(p):
    at, n, _, _ = scalp.find_nearest(Vector(p)); at, n = np.array(at), np.array(n)
    return at, n * (1 if n @ (at - np.array([0, .01, 1.66])) > 0 else -1)
CROWN = np.array(ground((.022, .055, 1.80))[0])                      # where it turns, a little to one side at the back
STRIPS = [(8, 150), (166, 308), (324, 468), (484, 624), (640, 780)]    # strips of the hair picture, thick to thin; roots at 1000, tips at 525
def lock(root, length, lift, width, strip):
    """One strip of hair, laid along the head from its root the way it was combed."""
    steps, p = 8, np.array(root); rows, sway = [], rng.normal(0, .20)
    at, n = ground(p)
    for k in range(steps + 1):
        t = k / steps
        away = at - CROWN; away[2] *= .3; away /= max(np.linalg.norm(away), 1e-6)
        # A fringe is pushed over to one side; everything else falls away from the crown.
        front = np.clip((-at[1] - .01) / .07, 0, 1); way = away * (1 - .62 * front) + np.array([-.85, -.42, -.15]) * front + np.array([0, 0, -.55]) * t
        way = way - n * (way @ n); way /= np.linalg.norm(way); across = np.cross(n, way); way = way + across * sway * t; way /= np.linalg.norm(way); across = np.cross(n, way)
        off = lift * (.35 + .65 * math.sin(min(1, t * 1.5) * math.pi / 2)) * (1 - .30 * t ** 3)
        half = width * (.5 - .16 * t ** 2)
        rows.append([at + n * (off - .0022 * abs(j) ** 2) + across * half * j for j in (-1, 0, 1)])
        at, n2 = ground(at + way * length / steps); n = n * .4 + n2 * .6; n /= np.linalg.norm(n)
    a, b = STRIPS[strip]; b, a = (a, b) if rng.random() < .5 else (b, a)
    V = np.array(rows).reshape(-1, 3); F, UV = [], []
    uv = lambda k, j: ((a + (b - a) * j / 2) / 1024, 1 - (1000 - 475 * k / steps) / 1024)
    for k in range(steps):
        for j in range(2):
            q = [(k, j), (k, j + 1), (k + 1, j + 1), (k + 1, j)]
            for tri in ((0, 1, 2), (0, 2, 3)): F.append([q[i][0] * 3 + q[i][1] for i in tri]); UV.append([uv(*q[i]) for i in tri])
    return V, np.array(F), np.array(UV)

roots = []
while len(roots) < 330:  # evenly over the part of the head the hat covers
    a, h = rng.uniform(0, 2 * math.pi), rng.uniform(.0, 1)
    p, n = ground((math.sin(a) * .085 * math.sqrt(h), .012 - math.cos(a) * .10 * math.sqrt(h), 1.80 - .055 * h))
    if p[1] < -.055 and p[2] < 1.728: continue                       # the forehead starts here
    roots.append(p)
roots.sort(key=lambda p: -np.linalg.norm(p - CROWN))
new = []
for i, p in enumerate(roots):
    layer = i / len(roots)                                           # outer ones first, the crown last and on top
    front = p[1] < -.03
    new.append(lock(p, rng.uniform(.075, .105) * 1.15, .005 + .011 * layer + rng.uniform(0, .004), rng.uniform(.020, .032), int(rng.choice(5, p=[.30, .28, .24, .12, .06]))))
o, Vs, Fs, Us = len(locks.V), [], [], []
for V, F, U in new: Vs.append(V); Fs.append(F + o); Us.append(U); o += len(V)
top = np.concatenate(Vs)
locks.V = np.concatenate([locks.V, top]); locks.F = np.concatenate([locks.F, *Fs]); locks.UV = np.concatenate([locks.UV, *Us])
locks.W = np.concatenate([locks.W, np.eye(len(ORDER))[np.full(len(top), ORDER.index("head"))]]); locks.mark = np.concatenate([locks.mark, np.zeros(len(top))])

# ── Shade: how much open air each point sees within a hand and a half ───────
from embreex import rtcore_scene as rtcs
from embreex.mesh_construction import TriangleMesh
scene = rtcs.EmbreeScene(); TriangleMesh(scene, np.concatenate([p.V[p.F] for p in (flesh, vest, cloth)]).astype(np.float32))
def corner(V, F):
    n = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]); N = np.zeros_like(V)
    for k in range(3): np.add.at(N, F[:, k], n)
    return N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-12)
def shade(p, rays=64, far=.16):
    N = corner(p.V, p.F); seen = np.zeros(len(p.V))
    for _ in range(rays):
        d = rng.normal(size=N.shape); d /= np.linalg.norm(d, axis=1, keepdims=True); d = N + d * .98; d /= np.linalg.norm(d, axis=1, keepdims=True)
        hit = scene.run((p.V + N * .003).astype(np.float32), d.astype(np.float32), query="DISTANCE"); seen += np.clip(hit / far, 0, 1)
    return seen / rays

def bare_forehead(picture):
    """The game's picture has the shade of the hat across the forehead and no scalp under it: carry the skin up, then hair colour."""
    a = np.asarray(picture, np.float32).copy(); size = len(a); high = np.full((size, size), -1., np.float32); ahead = high.copy()
    for f, uv in zip(flesh.F, flesh.UV):
        v = flesh.V[f]
        if v[:, 2].max() < 1.655 or flesh.mark[f].any(): continue
        q = np.c_[uv[:, 0], 1 - uv[:, 1]] * size - .5; lo, hi = np.floor(q.min(0)).astype(int) - 2, np.ceil(q.max(0)).astype(int) + 3
        det = (q[1, 0] - q[0, 0]) * (q[2, 1] - q[0, 1]) - (q[2, 0] - q[0, 0]) * (q[1, 1] - q[0, 1])
        if abs(det) < 1e-9: continue
        y, x = np.mgrid[max(lo[1], 0):min(hi[1], size), max(lo[0], 0):min(hi[0], size)]
        w1 = ((x - q[0, 0]) * (q[2, 1] - q[0, 1]) - (q[2, 0] - q[0, 0]) * (y - q[0, 1])) / det; w2 = ((q[1, 0] - q[0, 0]) * (y - q[0, 1]) - (x - q[0, 0]) * (q[1, 1] - q[0, 1])) / det; w0 = 1 - w1 - w2
        on = np.minimum(np.minimum(w0, w1), w2) > -1.5 / max(1, math.sqrt(abs(det))); y, x = y[on], x[on]; W = np.stack([w0[on], w1[on], w2[on]], 1)
        high[y, x], ahead[y, x] = W @ v[:, 2], -(W @ v[:, 1])
    ramp = lambda lo, hi, x: (lambda k: k * k * (3 - 2 * k))(np.clip((x - lo) / (hi - lo), 0, 1))[..., None]
    brow = (high > 1.668) & (high < 1.675) & (ahead > .105); tone = np.median(a[brow], 0); print("forehead", tone, brow.sum())
    grain = 1 + np.random.default_rng(3).normal(0, .012, (size, size, 1))
    a += (tone * grain - a) * ramp(1.670, 1.682, high) * ramp(.03, .07, ahead)
    a += (np.array([44, 32, 24]) - a) * np.maximum(ramp(1.722, 1.740, high), ramp(1.670, 1.690, high) * (1 - ramp(.03, .07, ahead)))
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))

# ── Write it ────────────────────────────────────────────────────────────────
pictures = {}
for old, name, size, mode in (("1001_Diffuse", "body", 1536, "RGB"), ("1002_Diffuse", "locks", 1024, "RGBA")):
    source = next(i for i in bpy.data.images if old in i.name); file = WORK / f"_{name}.webp"; file.write_bytes(source.packed_file.data)
    picture = Image.open(file).convert("RGBA").convert(mode).resize((size, size), Image.LANCZOS)
    if name == "body": picture = bare_forehead(picture)
    picture.save(WORK / f"{NAME}_{name}.png"); pictures[name] = str(WORK / f"{NAME}_{name}.png")
bpy.ops.wm.read_factory_settings(use_empty=True)
def material(name, picture):
    m = bpy.data.materials.new(name); m.use_nodes = True; nodes, links = m.node_tree.nodes, m.node_tree.links
    surface = next(n for n in nodes if n.type == "BSDF_PRINCIPLED"); surface.inputs["Roughness"].default_value = .75
    image = nodes.new("ShaderNodeTexImage"); image.image = bpy.data.images.load(pictures[picture], check_existing=True); links.new(image.outputs["Color"], surface.inputs["Base Color"])
    if picture == "locks": links.new(image.outputs["Alpha"], surface.inputs["Alpha"])
    m.use_backface_culling = False; return m
arm = bpy.data.armatures.new(NAME); rig = bpy.data.objects.new(NAME, arm); bpy.context.collection.objects.link(rig); bpy.context.view_layer.objects.active = rig; bpy.ops.object.mode_set(mode="EDIT")
for b in ORDER: e = arm.edit_bones.new(b); e.head = JOINT[b]; e.tail = Vector(JOINT[b]) + Vector((0, 0, .04)); e.roll = 0  # world-aligned, like everyone in the story
for b in ORDER: up = "head" if b.startswith("eye") else BONES[b][0]; arm.edit_bones[b].parent = arm.edit_bones[up] if up else None
bpy.ops.object.mode_set(mode="OBJECT")
apart = np.linalg.norm(JOINT["eye_l"] - JOINT["eye_r"])
for name, p, picture in (("flesh", flesh, "body"), ("vest", vest, "body"), ("cloth", cloth, "body"), ("locks", locks, "locks")):
    used = np.unique(p.F); back = np.full(len(p.V), -1); back[used] = np.arange(len(used)); open_air = shade(p)[used]
    V, W, F, mark = p.V[used], p.W[used], back[p.F], p.mark[used]
    me = bpy.data.meshes.new(f"{NAME}_{name}"); me.from_pydata(V.tolist(), [], F.tolist()); me.update(); me.polygons.foreach_set("use_smooth", np.ones(len(F), bool))
    ob = bpy.data.objects.new(f"{NAME}_{name}", me); bpy.context.collection.objects.link(ob); me.materials.append(material(name, picture))
    me.uv_layers.new(name="UVMap").data.foreach_set("uv", p.UV.ravel())
    c = me.color_attributes.new("Color", "FLOAT_COLOR", "POINT"); c.data.foreach_set("color", np.stack([mark, mark * 0, mark * 0, open_air], 1).astype(np.float32).ravel()); me.color_attributes.active_color = c
    top4 = np.argsort(-W, 1)[:, :4]
    for j, b in enumerate(ORDER):
        hit = np.flatnonzero((top4 == j).any(1) & (W[:, j] > .01))
        if len(hit):
            g = ob.vertex_groups.new(name=b)
            for i in hit: g.add([int(i)], float(W[i, j]), "REPLACE")
    ob.parent = rig; ob.modifiers.new("rig", "ARMATURE").object = rig
    if p.moves:
        own = {k: d[used] for k, d in p.moves.items()}; ob.shape_key_add(name="Basis")
        def key(n, d): ob.shape_key_add(name=n, from_mix=False).data.foreach_set("co", (V + d).ravel())
        for n, mix in LOOKS.items(): key(n, sum(own[k] * w for k, w in mix.items()))
        for n, ks in SINGLE.items():
            d = sum(own[k] for k in ks); far = np.linalg.norm(d, axis=1).max() / apart; w = float(np.clip(REACH[n] / far, .5, 1.5)); key(n, d * w); print("  ", n, "x", round(w, 2))
    print(name, len(V), "points", len(F), "triangles")
for o in bpy.data.objects: o.select_set(True)
bpy.ops.export_scene.gltf(filepath=str(ROOT / f"assets/models/story/{NAME}.glb"), use_selection=True, export_apply=False, export_animations=False, export_morph=True, export_morph_normal=True, export_skins=True, export_all_influences=False,
                          export_vertex_color="ACTIVE", export_all_vertex_colors=False, export_image_format="WEBP", export_image_quality=84, export_yup=True, export_def_bones=False, export_rest_position_armature=True)
