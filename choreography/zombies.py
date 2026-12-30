"""Animates the zombie in Blender and exports what the game plays.

    python choreography/zombies.py <folder with the CMU recordings>      # `pip install bpy==5.3.1 numpy`

Writes choreography/Zombie-Motion.blend (one action per move on the game's own zombie, to open and change) and
assets/zombies/motion.json.gz. After changing actions by hand in the .blend, export them without rebuilding:

    python choreography/zombies.py --export

One or a few moves made again, everything else left as it is:

    python choreography/zombies.py <folder> --only lift

The recordings are single files called <subject>_<trial>.glb; see README.md for where they come from.
"""
import gzip, json, sys
from pathlib import Path

import bpy
import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import zombie_rig as R

BLEND, BANK = HERE / "Zombie-Motion.blend", HERE.parent / "assets/zombies/motion.json.gz"
C = np.array([[1, 0, 0], [0, 0, -1], [0, 1, 0]], float)                       # y up in the game, z up in Blender
KEYED = R.KEYED
UP = {b: (R.SKELETON[b][2] if b != "Hips" else None) for b in KEYED}


HELD = np.load(HERE / "held-moves.npz") if (HERE / "held-moves.npz").exists() else {}           # worked out against the player's body: zombie_holds.py
def stance(name):
    """Hips and joints of a hold, as seen from where the zombie stands, which the game moves along the path."""
    path = HELD[name + "_path"]; p, D = HELD[name + "_p"].astype(float), HELD[name + "_D"].astype(float); out = []
    for i, (x, z, yaw) in enumerate(path):
        back = R.about(R.Y, -yaw); out.append((back @ (p[i] - [x / .95983, 0, z / .95983]), {b: back @ d for b, d in zip(KEYED, D[i])}))
    return out


def names(rig): return {b: next(p for p in rig.pose.bones if p.name.split(":")[-1].replace("mixamorig", "") == b) for b in KEYED}
def rest(bone): return np.array(bone.bone.matrix_local.to_3x3())


def author(folder, only=None):
    from zombie_moves import build
    from zombie_touch import clear_all
    from zombie_joints import settle_all
    from zombie_room import Player, reaching
    if only: bpy.ops.wm.open_mainfile(filepath=str(BLEND))
    else:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.ops.import_scene.gltf(filepath=str(HERE.parent / "assets/zombies/parasite_zombie.glb"))
    rig = next(o for o in bpy.data.objects if o.type == "ARMATURE"); rig.name = "Zombie"; bones = names(rig)
    for a in list(bpy.data.actions):
        if not only or a.name in only: bpy.data.actions.remove(a)
    B0 = {b: rest(bones[b]) for b in KEYED}; rig.animation_data_create()
    for p in rig.pose.bones: p.rotation_mode = "QUATERNION"
    moves = build(folder, only); free = [m for m in moves if m.name + "_D" not in HELD]
    clear_all(free); reaching(Player(), [m for m in free if len(m.hits) and m.name != "pounceMiss"]); settle_all(free); clear_all(free)                             # no hand goes through the body, and no joint past what a real one does
    for m in moves:
        action = bpy.data.actions.new(m.name); action.use_fake_user = True; action.use_cyclic = m.loop
        action["speed"], action["hits"] = m.speed, [float(h) for h in m.hits]; rig.animation_data.action = action
        both = stance(m.name) if m.name + "_D" in HELD else None; n = len(both or m.poses); frames = [*range(n), 0] if m.loop else range(n); q = {b: [] for b in KEYED}; at = []
        for i in frames:
            D = {b: C @ d @ C.T for b, d in (both[i][1] if both else R.whole(m.poses[i], m.jaw[i], m.claw[i])).items()}
            for b in KEYED:
                turn = B0[b].T @ (D[UP[b]].T if UP[b] else np.eye(3)) @ D[b] @ B0[b]; x, y, z, w = R.quat(turn); v = np.array([w, x, y, z])
                if q[b] and v @ q[b][-1] < 0: v = -v
                q[b].append(v)
            at.append(B0["Hips"].T @ C @ ((both[i][0] if both else m.poses[i].p) - R.P0["Hips"]))
        for b in KEYED:
            for path, rows in (("rotation_quaternion", q[b]), *([("location", at)] if b == "Hips" else [])):
                for k in range(len(rows[0])):
                    c = action.fcurve_ensure_for_datablock(rig, bones[b].path_from_id(path), index=k, group_name=b); v = [r[k] for r in rows]
                    if np.ptp(v) < 1e-5: v = v[:1]
                    c.keyframe_points.add(len(v)); c.keyframe_points.foreach_set("co", [x for f, y in enumerate(v) for x in (f, y)])
                    c.keyframe_points.foreach_set("interpolation", [1] * len(v)); c.update()
    print(len(moves), "moves keyed")


def squeeze(values, scale):
    """Whole numbers, each as the step from the last: that is what gzip packs well."""
    n = np.round(np.asarray(values) * scale).astype(int); return [int(n[0]), *(int(x) for x in np.diff(n))]


def export():
    from zombie_room import Player, WAYS, distances, landing, skin
    player = Player()
    rig = bpy.data.objects["Zombie"]; bones = names(rig); B0 = {b: rest(bones[b]) for b in KEYED}; bank = {"version": 1, "fps": R.FPS, "moves": {}}
    hipsUp = R.SKELETON["Hips"][2]; Rp, Pp = (R.R0[hipsUp], R.P0[hipsUp]) if hipsUp in R.SKELETON else (np.eye(3), np.zeros(3))
    for action in sorted(bpy.data.actions, key=lambda a: a.name):
        curves = {(c.data_path, c.array_index): c for layer in action.layers for s in layer.strips for bag in s.channelbags for c in bag.fcurves}
        n = int(round(action.frame_range[1])) + 1; read = lambda b, path, k, f, d: curves[key].evaluate(f) if (key := (bones[b].path_from_id(path), k)) in curves else d
        track, before = {b: [] for b in KEYED}, {}; hips = []; skins = []; blow = not action.use_cyclic and action.name + "_D" not in HELD and action.name != "pounceMiss" and (len(action.get("hits", [])) or action.name.endswith("Miss"))
        for f in range(n):
            D = {}
            for b in KEYED:
                w, x, y, z = (read(b, "rotation_quaternion", k, f, float(k == 0)) for k in range(4)); up = D[UP[b]] if UP[b] else np.eye(3)
                D[b] = up @ B0[b] @ R.mat([x, y, z, w]) @ B0[b].T
                own, over = C.T @ D[b] @ C @ R.R0[b], (C.T @ up @ C @ R.R0[UP[b]]) if UP[b] else Rp
                q = R.quat(over.T @ own); q = -q if b in before and q @ before[b] < 0 else q; before[b] = q; track[b].append(q)
            p = C.T @ B0["Hips"] @ np.array([read("Hips", "location", k, f, 0.) for k in range(3)]) + R.P0["Hips"]; hips.append(Rp.T @ (p - Pp))
            if blow: skins.append(skin(p, {b: C.T @ d @ C for b, d in D.items()}))
        turn = {}
        for b in KEYED:
            v = np.array(track[b]); v = v[:1] if np.abs(v - v[0]).max() < 1e-3 else v; turn[b] = [squeeze(v[:, k], 6000) for k in range(4)]
        bank["moves"][action.name] = {"frames": n, "loop": bool(action.use_cyclic), "speed": round(action.get("speed", 0.), 3), "hits": [round(h, 3) for h in action.get("hits", [])],
                                      "turn": turn, "hips": [squeeze(np.array(hips)[:, k], 2000) for k in range(3)]}
        if blow and len(action.get("hits", [])) and not action.name.endswith("Miss"): bank["moves"][action.name]["hits"] = landing(player, skins, action["hits"]); print(f"  {action.name}: lands at", *bank["moves"][action.name]["hits"], "written for", *(round(h, 2) for h in action["hits"]))
        if blow: bank["moves"][action.name]["room"] = [squeeze(distances(player, skins, bank["moves"][action.name]["hits"], WAYS[k]), 100) for k in ("front", "back")]        # how near it may stand, frame by frame
        if action.name + "_D" in HELD:                                         # who it holds, where it stands to them, and what each hand and the head hang on to
            path, grips, at = (HELD[action.name + k] for k in ("_path", "_grips", "_at")); hold = []; ahead = np.radians(path[:, 2])
            path = path + .014 * np.stack([np.sin(ahead), np.cos(ahead), 0 * ahead], 1)      # the game stands the model that much behind its own spot
            for (part, bone, a, b), q in zip(grips, at):
                i, j = max(0, int(float(a) * R.FPS)), min(n, int(np.ceil(float(b) * R.FPS)) + 1); hold.append({"part": str(part), "bone": str(bone), "from": float(a), "to": float(b), "first": i, "at": [squeeze(q[i:j, k], 1000) for k in range(3)]})
            bank["moves"][action.name]["hold"] = {"path": [squeeze(path[:, 0], 1000), squeeze(path[:, 1], 1000), squeeze(path[:, 2], 100)], "grips": hold}
    BANK.write_bytes(gzip.compress(json.dumps(bank, separators=(",", ":")).encode(), 9, mtime=0)); print(len(bank["moves"]), "moves,", BANK.stat().st_size // 1024, "KB")


if "--export" in sys.argv:
    bpy.ops.wm.open_mainfile(filepath=str(BLEND)); export()
else:
    author(sys.argv[1], sys.argv[sys.argv.index("--only") + 1:] if "--only" in sys.argv else None); export(); bpy.context.scene.render.fps = R.FPS
    bpy.data.objects["Zombie"].animation_data.action = bpy.data.actions["sprint"]
    bpy.ops.file.pack_all(); bpy.ops.wm.save_as_mainfile(filepath=str(BLEND), compress=True)
