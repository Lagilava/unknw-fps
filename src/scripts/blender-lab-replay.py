"""Replay a recording from the in-game animation lab on the real player model.

  node src/scripts/export-animation-lab-for-blender.cjs rifle reload
  blender --python src/scripts/blender-lab-replay.py -- <lab-export.json> [out.blend]

Imports assets/Pete.glb (the model the game ships) and the matching
assets/models/weapons/<gun>-reload.glb, then bakes the per-frame bone, gun and
reload-clip matrices the game produced. Because Blender bone frames differ from
glTF node frames by a fixed per-bone rotation, each bone is calibrated once from
the rest pose and then driven by world matrices - so what you see is the game's
pose, not an approximation. Gun nodes keep their authored names so the file can
be edited with the same freedom as in-game assets.
"""
import bpy, json, re, struct, sys
from math import radians
from pathlib import Path
from mathutils import Matrix

ROOT = Path(__file__).resolve().parents[2]
argv = sys.argv[sys.argv.index('--') + 1:]
rec = json.loads(Path(argv[0]).read_text())
out = argv[1] if len(argv) > 1 else str(ROOT.parent / 'blender-review' / f"lab-{rec['gun']}-{rec['state']}.blend")
A = Matrix.Rotation(radians(90), 4, 'X')       # glTF Y-up -> Blender Z-up (x, -z, y)
Ai = A.inverted()
norm = lambda n: re.sub(r'^mixamorig\d*:?', '', n)
def M(e): return Matrix([[e[r + 4 * c] for c in range(4)] for r in range(4)])   # column-major -> Matrix
def conj(m): return A @ m @ Ai

bpy.ops.wm.read_factory_settings(use_empty=True)
pete = ROOT / 'assets' / 'Pete.glb'
bpy.ops.import_scene.gltf(filepath=str(pete))
arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE')

# glTF rest world matrices straight from the file (scene space, as the game sees them).
raw = pete.read_bytes()
jl = struct.unpack('<I', raw[12:16])[0]
gj = json.loads(raw[20:20 + jl])
nodes = gj['nodes']; parent = {}
for i, n in enumerate(nodes):
    for c in n.get('children', []): parent[c] = i
def local(n):
    if 'matrix' in n: return M(n['matrix'])
    from mathutils import Quaternion, Vector
    t = Matrix.Translation(Vector(n.get('translation', (0, 0, 0))))
    q = n.get('rotation', (0, 0, 0, 1)); r = Quaternion((q[3], q[0], q[1], q[2])).to_matrix().to_4x4()
    s = n.get('scale', (1, 1, 1)); sm = Matrix.Diagonal((*s, 1))
    return t @ r @ sm
cache = {}
def world(i):
    if i not in cache: cache[i] = (world(parent[i]) if i in parent else Matrix.Identity(4)) @ local(nodes[i])
    return cache[i]
rest = {norm(n.get('name', '')): world(i) for i, n in enumerate(nodes)}

# Per-bone calibration: Blender bone frame = converted node frame @ Cb.
bones = arm.data.bones
Cb = {}
for b in bones:
    k = norm(b.name)
    if k in rest: Cb[b.name] = conj(rest[k]).inverted() @ (arm.matrix_world @ b.matrix_local)
bmap = {norm(n): None for n in rec['boneNames']}
order = [b for b in bones]  # parents precede children
inv_arm = arm.matrix_world.inverted()
rel = {b.name: (b.parent.matrix_local.inverted() @ b.matrix_local) if b.parent else b.matrix_local for b in bones}

# Gun: import its authored GLB, drop its embedded reload action (the game drives the nodes).
gun_path = ROOT / 'assets' / 'models' / 'weapons' / f"{rec['gun']}-reload.glb"
before = set(bpy.data.objects)
bpy.ops.import_scene.gltf(filepath=str(gun_path))
gobjs = set(bpy.data.objects) - before
gun_root = bpy.data.objects.new('GunRoot', None); bpy.context.collection.objects.link(gun_root)
for o in gobjs:
    o.animation_data_clear()
    if o.parent not in gobjs:
        o.parent = gun_root; o.matrix_parent_inverse = Matrix.Identity(4)
reload_clip = None
if any(f.get('clip') for f in rec['frames']):
    reload_clip = bpy.data.objects.new('ReloadClip', None); bpy.context.collection.objects.link(reload_clip)
    mag = next((o for o in gobjs if o.name.startswith('ReloadMagazine') and o.type == 'EMPTY'), None)
    if mag:
        for ch in mag.children:
            if ch.type != 'MESH': continue
            c = ch.copy(); bpy.context.collection.objects.link(c)
            c.parent = reload_clip; c.matrix_parent_inverse = Matrix.Identity(4); c.matrix_basis = ch.matrix_basis.copy()

arm.animation_data_create()
sc = bpy.context.scene; sc.render.fps = rec['fps']
sc.frame_start, sc.frame_end = 1, len(rec['frames'])
names = [norm(n) for n in rec['boneNames']]
for b in bones: arm.pose.bones[b.name].rotation_mode = 'QUATERNION'
for fi, fr in enumerate(rec['frames'], start=1):
    Mi = M(fr['model']).inverted()
    desired = {}
    for n, e in zip(names, fr['bones']): desired[n] = M(e)
    posed = {}
    for b in order:
        k = norm(b.name)
        if k not in desired or b.name not in Cb: continue
        D = inv_arm @ conj(Mi @ desired[k]) @ Cb[b.name]
        posed[b.name] = D
        base = (posed[b.parent.name] if b.parent and b.parent.name in posed else (b.parent.matrix_local if b.parent else Matrix.Identity(4))) @ rel[b.name] if b.parent else b.matrix_local
        basis = base.inverted() @ D
        loc, quat, scl = basis.decompose()
        pb = arm.pose.bones[b.name]
        pb.location, pb.rotation_quaternion, pb.scale = loc, quat, scl
        pb.keyframe_insert('location', frame=fi); pb.keyframe_insert('rotation_quaternion', frame=fi); pb.keyframe_insert('scale', frame=fi)
    if fr.get('gun'):
        gun_root.matrix_world = conj(Mi @ M(fr['gun']))
        gun_root.keyframe_insert('location', frame=fi); gun_root.keyframe_insert('rotation_euler', frame=fi); gun_root.keyframe_insert('scale', frame=fi)
    for nm, e in fr.get('gunNodes', {}).items():
        o = bpy.data.objects.get(nm)
        if not o: continue
        o.rotation_mode = 'QUATERNION'
        l, q, s = conj(M(e)).decompose()
        o.location, o.rotation_quaternion, o.scale = l, q, s
        o.keyframe_insert('location', frame=fi); o.keyframe_insert('rotation_quaternion', frame=fi); o.keyframe_insert('scale', frame=fi)
    if reload_clip is not None and fr.get('clip'):
        reload_clip.matrix_world = conj(Mi @ M(fr['clip']['m']))
        for p in ('location', 'rotation_euler', 'scale'): reload_clip.keyframe_insert(p, frame=fi)
        reload_clip.hide_viewport = not fr['clip']['visible']; reload_clip.hide_render = reload_clip.hide_viewport
        reload_clip.keyframe_insert('hide_viewport', frame=fi); reload_clip.keyframe_insert('hide_render', frame=fi)
sc.frame_set(1)
Path(out).parent.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.save_as_mainfile(filepath=out)
print('LAB_REPLAY_SAVED', out, len(rec['frames']), 'frames', 'bones calibrated', len(Cb))
