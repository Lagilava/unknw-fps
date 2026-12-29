"""The drones' control rig in Blender, and the way from it to the game's bones.

Everything here speaks the game's axes: x to the drone's left, y up, z to its front. Every bone that the game knows
rests pointing straight up, which makes its local frame in Blender the same as its frame in three.js, so a pose can be
copied across without converting anything but the armature itself.

Controls you animate (all in Pose Mode, all on the armature):
  hips, spine, chest      location / rotation. x bows, y turns, z leans.
  look                    the head. It does NOT follow the chest: the eyes stay where you put them.
  hand_L, hand_R          where the claw and the cannon are, from their shoulder, in the chest's space. Arms follow by IK.
  elbow_L, elbow_R        which way the elbow points.
  wrist_L, wrist_R        the hand itself; y rolls the forearm. wrist_R location y is the cannon's recoil slide.
  shrug_L, shrug_R        location y raises that shoulder.
  extra                   location x: claw (0 open .. 1 fist), y: back rods (fan).
  wings                   location x: open (- folds behind, + brings round the front), y: lift, z: curl.
Everything else (feathers, shoulder armour, skirt plates, waist, fingers) is worked out from those by follow().
"""
import bpy, math
import numpy as np
from mathutils import Matrix, Vector, Quaternion

C = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))   # game -> Blender
FPS = 60
UPPER = {"L": .42 * 1.18, "R": .42}
SHOULDER = {"L": (.42, 2.05, 0), "R": (-.5, 2.05, 0)}
CHEST = (0, 1.69, 0)
WAIST = {"waist0": 1.51, "waist1": 1.40, "waist2": 1.30}
WING_AT = (0, 1.90, -.29)

# Channel: (bone, property, axis). A pose in drone_moves.py is a set of these.
CHANNELS = {
    **{n: ("hips", "location", i) for i, n in enumerate(("px", "py", "pz"))},
    **{n: ("hips", "rotation_euler", i) for i, n in enumerate(("hx", "hy", "hz"))},
    **{n: ("spine", "rotation_euler", i) for i, n in enumerate(("sx", "sy", "sz"))},
    **{n: ("chest", "rotation_euler", i) for i, n in enumerate(("cx", "cy", "cz"))},
    **{n: ("look", "rotation_euler", i) for i, n in enumerate(("nx", "ny", "nz"))},
    **{s + n: ("hand_" + s, "location", i) for s in "LR" for i, n in enumerate("xyz")},
    **{s + "e": ("elbow_" + s, "location", 0) for s in "LR"},
    **{s + n: ("wrist_" + s, "rotation_euler", i) for s in "LR" for i, n in enumerate("wtv")},
    "Rk": ("wrist_R", "location", 1),
    "uL": ("shrug_L", "location", 1), "uR": ("shrug_R", "location", 1),
    "Lf": ("extra", "location", 0), "fan": ("extra", "location", 1),
    **{n: ("wings", "location", i) for i, n in enumerate(("wo", "wl", "wc"))},
}
# How long after the hips each part starts to move, in seconds. This is what makes a body whip instead of slide.
LATE = {"h": 0, "p": 0, "s": .02, "c": .035, "n": -.03, "u": .03, "L": .05, "R": .05, "w": .06, "f": .07}
WRIST_LATE = .085


def late(channel):
    return WRIST_LATE if len(channel) == 2 and channel[0] in "LR" and channel[1] in "wvtf" else LATE[channel[0]]


def build(name, body, offset, palette):
    """An armature called `name` with the drone's own armour on it."""
    arm = bpy.data.armatures.new(name)
    rig = bpy.data.objects.new(name, arm)
    bpy.context.scene.collection.objects.link(rig)
    rig.location.x = offset
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode="EDIT")
    eb = arm.edit_bones

    def bone(key, at, parent=None, to=None, deform=False, inherit=True):
        b = eb.new(key)
        at = C @ Vector(at)
        b.head = at
        if to is None:
            b.tail = at + Vector((0, 0, .12))
            b.align_roll(Vector((0, -1, 0)))
        else:
            b.tail = C @ Vector(to)
            b.align_roll(Vector((0, -1, 0)))
        if parent:
            b.parent = eb[parent]
        b.use_deform = deform
        b.inherit_scale = "NONE"
        b.use_inherit_rotation = inherit
        return b

    rest = {n: Vector(p) for n, _, p, _ in body["bones"]}
    bone("root", (0, 0, 0))
    bone("hips", rest["pelvis"], "root")
    bone("pelvis", rest["pelvis"], "hips", deform=True)
    # `spine` and `chest` are both controls and the game's own bones.
    bone("spine", rest["spine"], "hips", deform=True)
    bone("chest", rest["chest"], "spine", deform=True)
    bone("look", rest["head"], "chest", inherit=False)
    bone("head", rest["head"], "look", deform=True)
    for s in "LR":
        x, y, z = SHOULDER[s]
        n = UPPER[s]
        bone("shrug_" + s, (x, y, z), "chest")
        bone("hand_" + s, (x, y, z), "chest")
        bone("elbow_" + s, (x, y - .3, z - 1.4), "chest")
        # The arm that IK moves hangs down; the game's bones ride on it.
        bone("ik_upper_" + s, (x, y, z), "shrug_" + s, to=(x, y - n, z))
        bone("ik_lower_" + s, (x, y - n, z), "ik_upper_" + s, to=(x, y - 2 * n, z))
        bone("shoulder" + s, (x, y, z), "ik_upper_" + s, deform=True)
        bone("elbow" + s, (x, y - n, z), "ik_lower_" + s, deform=True)
        bone("wrist_" + s, (x, y - 2 * n, z), "elbow" + s)
    bone("handL", rest["handL"], "wrist_L", deform=True)
    bone("cannonR", rest["cannonR"], "wrist_R", deform=True)
    for s in "LR":
        bone("forearm" + s, rest["elbow" + s], "elbow" + s, deform=True)
        bone("pad" + s, rest["pad" + s], "chest", deform=True)
        bone("skirtIn" + s, rest["skirtIn" + s], "pelvis", deform=True)
        bone("skirtOut" + s, rest["skirtOut" + s], "pelvis", deform=True)
    for w in WAIST:
        bone(w, rest[w], "spine", deform=True)
    bone("fingers", rest["fingers"], "handL", deform=True)
    bone("fingertips", rest["fingertips"], "fingers", deform=True)
    bone("thumb", rest["thumb"], "handL", deform=True)
    for side in (1, -1):
        for i in range(4):
            bone(f"wing{side}:{i}", WING_AT, "chest", deform=True)
    bone("wings", (0, 2.3, -.6), "chest")
    bone("extra", (0, 2.9, 0), "chest")
    bpy.ops.object.mode_set(mode="OBJECT")

    controls = arm.collections.new("Controls")
    moving = arm.collections.new("Body")
    used = {b for b, _, _ in CHANNELS.values()} | {"root"}
    for b in arm.bones:
        (controls if b.name in used else moving).assign(b)
    for pb in rig.pose.bones:
        pb.rotation_mode = "ZYX" if pb.name in used else "QUATERNION"      # three.js calls this order XYZ
    for s in "LR":
        ik = rig.pose.bones["ik_lower_" + s].constraints.new("IK")
        ik.target = ik.pole_target = rig
        ik.subtarget, ik.pole_subtarget = "hand_" + s, "elbow_" + s
        ik.chain_count = 2
        ik.use_stretch = False
        ik.iterations = 60
    dress(rig, body, palette)
    straighten(rig)
    return rig


def dress(rig, body, palette):
    pos = np.array(body["pos"], dtype=float).reshape(-1, 3)
    keys, index = np.unique(np.round(np.c_[pos, body["bone"]], 4), axis=0, return_inverse=True)
    mesh = bpy.data.meshes.new(rig.name + " armour")
    mesh.from_pydata([C.to_3x3() @ Vector(p[:3]) for p in keys], [], [tuple(int(k) for k in t) for t in index.reshape(-1, 3)])
    obj = bpy.data.objects.new(mesh.name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    for label, colour in palette:
        m = bpy.data.materials.new(f"{rig.name} {label}")
        m.diffuse_color = (*colour, 1)
        m.metallic, m.roughness = .6, .35
        mesh.materials.append(m)
    slots = np.zeros(len(index) // 3, dtype=np.int32)
    for start, count, slot in body["groups"]:
        slots[start // 3:(start + count) // 3] = slot
    if len(mesh.polygons) == len(slots):
        mesh.polygons.foreach_set("material_index", slots)
    names = [b[0] for b in body["bones"]]
    ride = {"upperArmL": "shoulderL", "upperArmR": "shoulderR", "crown": "head"}
    groups = {}
    for i, k in enumerate(keys):
        n = names[int(k[3])]
        groups.setdefault(ride.get(n, n), []).append(i)
    for n, which in groups.items():
        obj.vertex_groups.new(name=n).add(which, 1, "REPLACE")
    obj.modifiers.new("Rig", "ARMATURE").object = rig
    obj.parent = rig


def straighten(rig):
    """Finds the pole angle at which the elbow is a clean hinge: bending it turns the forearm about its own x alone."""
    for s in "LR":
        ik = rig.pose.bones["ik_lower_" + s].constraints["IK"]
        rig.pose.bones["hand_" + s].location = (0, -.5, .45)
        best = None
        for angle in (0, 90, 180, -90):
            ik.pole_angle = math.radians(angle)
            bpy.context.view_layer.update()
            bend = local(rig, "elbow" + s, "shoulder" + s).to_quaternion()
            wrong = abs(bend.y) + abs(bend.z) + max(0, bend.x * (1 if bend.w > 0 else -1)) * 9
            twist = local(rig, "shoulder" + s, "chest").to_euler("ZYX")
            wrong += abs(twist.y) + abs(twist.z)
            if best is None or wrong < best[0]:
                best = (wrong, angle)
        ik.pole_angle = math.radians(best[1])
        rig.pose.bones["hand_" + s].location = (0, 0, 0)
        assert best[0] < .15, (rig.name, s, best)


def local(rig, bone, parent):
    """Pose of a bone inside another, in the game's axes."""
    return rig.pose.bones[parent].matrix.inverted() @ rig.pose.bones[bone].matrix


# ── Writing a move ────────────────────────────────────────────────────────────

def curves(action, rig):
    bag = action.layers[0].strips[0].channelbag(rig.animation_data.action_slot)
    return bag.fcurves


def reach(s, v):
    v = Vector(v)
    most = UPPER[s] * 2 * .985
    return v * (most / v.length) if v.length > most else v


def write(rig, name, keys, seconds, stance, waves=(), loop=False):
    """keys: [(time, {channel: value}, sharp)]. A channel only has a key where a pose names it, so parts overlap."""
    action = bpy.data.actions.new(f"{rig.name} | {name}")
    action.use_fake_user = True
    rig.animation_data_create()
    rig.animation_data.action = action
    for pb in rig.pose.bones:
        pb.location = (0, 0, 0)
        if pb.rotation_mode == "ZYX":
            pb.rotation_euler = (0, 0, 0)
    table = {c: {} for c in CHANNELS}
    ends = (0, seconds)
    held = dict(stance)
    for when, pose, sharp in keys:
        full = {**stance, **pose} if when in ends else dict(pose)
        for s in "LR":
            hand = [s + a for a in "xyz"]
            if any(h in full for h in hand):
                got = [full.get(h, held.get(h, 0)) for h in hand]       # what a pose leaves out stays where it was
                got = reach(s, got)
                full.update(zip(hand, got))
        held.update(full)
        for c, value in full.items():
            shift = 0 if sharp or when in ends else late(c)
            frame = round(min(max(when + shift, 0), seconds) * FPS)
            for passed in [f for f in table[c] if f >= frame and f > 0]:
                del table[c][passed]                                     # a late part is overtaken by the next beat
            table[c][frame] = value
    for channel, points in table.items():
        bone, prop, axis = CHANNELS[channel]
        if not points:
            points = {0: stance.get(channel, 0)}
        pb = rig.pose.bones[bone]
        for frame, value in sorted(points.items()):
            # Out and to the left are the same thing on the left arm only.
            value = -value if channel in ("Rx", "Re") else value
            getattr(pb, prop)[axis] = value
            pb.keyframe_insert(prop, index=axis, frame=frame)
    found = {(f.data_path, f.array_index): f for f in curves(action, rig)}
    for f in found.values():
        for k in f.keyframe_points:
            k.interpolation = "BEZIER"
            k.handle_left_type = k.handle_right_type = "AUTO_CLAMPED"
        if loop:
            f.modifiers.new("CYCLES")
        f.update()
    for channel, amount, cycles, phase in waves:
        bone, prop, axis = CHANNELS[channel]
        f = found[(f'pose.bones["{bone}"].{prop}', axis)]
        m = f.modifiers.new("FNGENERATOR")
        m.function_type = "SIN"
        m.use_additive = True
        m.amplitude = -amount if channel in ("Rx", "Re") else amount
        m.phase_multiplier = 2 * math.pi * cycles / (seconds * FPS)
        m.phase_offset = 2 * math.pi * phase
    action.use_frame_range = True
    action.frame_start, action.frame_end = 0, round(seconds * FPS)
    action.use_cyclic = loop
    return action


# ── What the rest of the body does about it ───────────────────────────────────

class Spring:
    def __init__(self, hz, damping, value):
        self.w, self.z = hz * 2 * math.pi, damping
        self.x = np.array(value, dtype=float)
        self.v = np.zeros_like(self.x)

    def step(self, goal, dt, kick=0):
        for _ in range(4):
            h = dt / 4
            self.v += ((np.asarray(goal) - self.x) * self.w ** 2 - 2 * self.z * self.w * self.v + kick) * h
            self.x = self.x + self.v * h
        return self.x


def rot(x=0, y=0, z=0):
    return Matrix.Rotation(x, 4, "X") @ Matrix.Rotation(y, 4, "Y") @ Matrix.Rotation(z, 4, "Z")


SOLID = ("pelvis", "spine", "chest", "head", "shoulderL", "elbowL", "forearmL", "handL", "shoulderR", "elbowR", "forearmR", "cannonR")
PARENT = {"pelvis": "root", "spine": "pelvis", "chest": "spine", "head": "chest", "shoulderL": "chest", "shoulderR": "chest",
          "elbowL": "shoulderL", "elbowR": "shoulderR", "forearmL": "elbowL", "forearmR": "elbowR", "handL": "forearmL", "cannonR": "forearmR"}


def sample(rig, action, loop):
    """Plays a move and returns, frame by frame, each bone's own pose as (offset from rest, quaternion)."""
    scene = bpy.context.scene
    rig.animation_data.action = action
    last = round(action.frame_end)
    rest = {b: (rig.data.bones[PARENT[b]].matrix_local.inverted() @ rig.data.bones[b].matrix_local).to_translation() for b in SOLID}
    played = []
    for frame in range(last + 1):
        scene.frame_set(frame)
        pose = {}
        for b in SOLID:
            m = local(rig, b, PARENT[b])
            if b.startswith("forearm"):
                pose[b] = (Vector(), Quaternion())
                continue
            pose[b] = (m.to_translation() - rest[b], m.to_quaternion())
        for s in "LR":
            # Rolling the wrist rolls the whole forearm, as it does on an arm.
            w = rig.pose.bones["wrist_" + s].rotation_euler
            pose["forearm" + s] = (Vector(), rot(y=w.y).to_quaternion())
            hand = "handL" if s == "L" else "cannonR"
            pose[hand] = (Vector((0, rig.pose.bones["wrist_R"].location.y if s == "R" else 0, 0)), rot(x=w.x, z=w.z).to_quaternion())
        ctrl = rig.pose.bones
        pose["ctrl"] = np.array([*ctrl["wings"].location, *ctrl["extra"].location[:2], ctrl["shrug_L"].location.y, ctrl["shrug_R"].location.y])
        g = C.inverted() @ rig.pose.bones["chest"].matrix
        pose["chestWorld"] = (g.to_translation(), g.to_quaternion())
        g = C.inverted() @ rig.pose.bones["pelvis"].matrix
        pose["hipsWorld"] = (g.to_translation(), g.to_quaternion())
        pose["down"] = {s: rig.pose.bones["shoulder" + s].matrix.copy() for s in "LR"}
        pose["upper"] = {s: (local(rig, "shoulder" + s, "chest").to_3x3() @ Vector((0, -1, 0))) for s in "LR"}
        played.append(pose)
    for s in "LR":
        steady(played, s, rest, loop)
    return played


def steady(played, s, rest, loop, most=.35):
    """An arm that passes its own elbow pole would spin round on itself in one frame. The hand stays where it was put;
    the elbow takes a few frames to come round (`most`, in radians a frame)."""
    shoulder, elbow, hand = "shoulder" + s, "elbow" + s, "handL" if s == "L" else "cannonR"
    upper, lower = rest[elbow], rest["forearm" + s] + rest[hand]
    was = None
    for lap in range(2 if loop else 1):
        for p in played:
            q = p[shoulder][1]
            reach = (upper + p[elbow][1] @ lower).normalized()
            aim = q @ reach
            if was:
                carried = (was[1].rotation_difference(aim) @ was[0]).to_matrix()
                # Both put the hand in the same direction, so all that is left between them is a turn about it.
                carried = carried.to_quaternion()
                carried = (carried @ reach).rotation_difference(aim) @ carried
                left = q @ carried.inverted()
                left = -left if left.w < 0 else left
                angle = 2 * math.atan2(Vector((left.x, left.y, left.z)).dot(aim), left.w)
                q = Quaternion(aim, max(-most, min(most, angle))) @ carried
            p[shoulder] = (p[shoulder][0], q)
            was = (q, aim)


def follow(kind, played, loop):
    """Feathers, shoulder armour, skirt, waist and fingers: pushed about by the body, each with its own weight."""
    n, dt = len(played), 1 / FPS
    ring = kind == "Null Cherub"
    feather = {"Siege Drone": (.42, .17), "Blink Seraph": (.45, .21), "Null Cherub": (0, 0)}[kind]
    petals = [(.92, .22), (.78, .22), (.56, .22), (.26, .21)]
    first = played[0]
    turn = lambda p: p["chestWorld"][1]
    ctrl = lambda f, channel: played[f % (n - 1) if loop else max(0, min(n - 1, f))]["ctrl"][channel]
    wing = {(side, i): Spring(2.5 - .28 * i if not ring else 2.3, .42, (0, 0, 0)) for side in (1, -1) for i in range(4)}
    blade = {k: Spring(3.1 - .3 * k[1], .36, (0, 0)) for k in wing}
    for (side, i), sp in wing.items():
        sp.x = np.array([ctrl(0, 0), ctrl(0, 1), ctrl(0, 2)])
    pad = {s: Spring(3.2, .5, padded(first, s)) for s in "LR"}
    skirt = {k: Spring(1.9 if k[0] == "In" else 1.55, .3, (0, 0)) for k in (("In", "L"), ("In", "R"), ("Out", "L"), ("Out", "R"))}
    claw = Spring(4.2, .55, (first["ctrl"][3],) * 3)
    laps = 3 if loop else 1
    spin_was, drive_was = np.zeros(3), np.zeros(3)
    pos_was = np.array(first["hipsWorld"][0])
    for lap in range(laps):
        for f in range(n if lap == laps - 1 or not loop else n - 1):
            p = played[f]
            prev = played[(f - 1) % (n - 1)] if loop else played[max(0, f - 1)]
            # How fast the chest is turning, in its own frame, and how the hips are being shoved.
            q = turn(prev).inverted() @ turn(p)
            axis, angle = q.to_axis_angle()
            angle = angle - 2 * math.pi if angle > math.pi else angle
            spin = np.array(axis) * angle / dt
            whip = np.clip((spin - spin_was) / dt, -160, 160)
            spin_was = spin
            at = np.array(p["hipsWorld"][0])
            drive = (at - pos_was) / dt
            shove = np.clip((drive - drive_was) / dt, -60, 60)
            pos_was, drive_was = at, drive
            out = {}
            for (side, i), sp in wing.items():
                delay = 2 * i
                goal = np.array([ctrl(f - delay, 0), ctrl(f - delay, 1), ctrl(f - delay, 2)])
                kick = np.array([side * whip[1] * .55 - shove[2] * .5, -side * whip[2] * .5 - shove[1] * .7, -whip[0] * .4])
                x = sp.step(goal, dt, kick * (1 + .25 * i))
                x = sp.x = np.clip(x, goal - .4, goal + .4)      # it whips, but never through the body
                # A blade twists against the air as the wing beats: flat on the way down, edge on the way up.
                b = blade[(side, i)].step((-sp.v[1] * .085, x[2]), dt)
                out[f"wing{side}:{i}"] = petal(side, i, x, b, petals[i]) if ring else plume(side, i, x, b, feather)
            for s in "LR":
                e = pad[s].step(padded(p, s), dt, np.array([-whip[0] * .5, 0, -whip[2] * .35 + (-1 if s == "R" else 1) * shove[1] * -.8]))
                out["pad" + s] = (Vector((0, e[1], 0)), rot(x=e[0], z=e[2]).to_quaternion())
            level = p["hipsWorld"][1].to_matrix().to_euler("ZYX")
            for (row, s), sp in skirt.items():
                side = 1 if s == "L" else -1
                # They hang: the hips tip and the plates stay plumb, as far as the body lets them.
                e = sp.step((-max(-.6, min(.5, level.x)) * .8, -max(-.6, min(.6, level.z)) * .55), dt,
                            np.array([shove[2] * 1.5 - shove[1] * .5, shove[0] * 1.2]))
                swing = min(.12, e[0]) if e[0] > 0 else max(-.95, e[0])
                out[f"skirt{row}{s}"] = (Vector(), rot(x=swing, z=max(-.3, min(.3, e[1])) + (side * .05 * min(1, -swing) if row == "Out" else 0)).to_quaternion())
            c = claw.step((p["ctrl"][3], ctrl(f - 2, 3), ctrl(f - 1, 3)), dt)
            out["fingers"] = (Vector(), rot(x=.42 - 1.5 * c[0]).to_quaternion())
            out["fingertips"] = (Vector(), rot(x=-.12 - 1.35 * c[1]).to_quaternion())
            out["thumb"] = (Vector(), rot(x=-.2 - .5 * c[2], z=-.55 + .95 * c[2]).to_quaternion())
            chest_pos, chest_rot = p["chest"]
            for w, y in WAIST.items():
                part = {"waist0": .74, "waist1": .47, "waist2": .22}[w]
                arm = Vector((0, y - CHEST[1], 0))
                out[w] = (((chest_rot @ arm) - arm + chest_pos) * part, Quaternion().slerp(chest_rot, part))
            out["fan"] = float(p["ctrl"][4])
            p["out"] = out


def padded(p, s):
    """Where the shoulder armour wants to be: it rides up with the arm under it."""
    side = 1 if s == "L" else -1
    d = p["upper"][s]                                                    # which way the upper arm points, in the chest
    lift = max(0, math.asin(max(-1, min(1, d.x * side))) - .15) + max(0, d.y) * .5
    shrug = p["ctrl"][5 if s == "L" else 6]
    return np.array([-max(-.7, min(1.1, math.atan2(d.z, .35 + abs(d.y)))) * .34, shrug * .8, side * min(.75, lift * .55 + shrug * 1.6)])


def about(point, m):
    """A turn about a point instead of the bone's own origin."""
    p = Vector(point)
    return p - m.to_3x3() @ p


def plume(side, i, x, b, base):
    open_, lift, _ = x
    k = 1 + i * .16
    fan = rot(y=side * -open_ * k, z=side * lift * k)
    root = (side * (base[0] + base[1] * i), -.12 - .05 * i, 0)
    turn = rot(x=b[1] * (.5 + .22 * i), y=side * b[0], z=side * b[1] * .1 * i)
    m = fan @ Matrix.Translation(about(root, turn)) @ turn
    return m.to_translation(), m.to_quaternion()


def petal(side, i, x, b, at):
    """The Cherub's ring: each plate tips about its own middle and slides out along its spoke."""
    open_, lift, curl = x
    mid = Vector((side * at[0], at[1] - .21, 0))
    spoke = mid.normalized()
    tangent = Vector((-spoke.y, spoke.x, 0))
    turn = Matrix.Rotation(open_ * .9 + b[0] * .5, 4, tangent) @ Matrix.Rotation(curl * (1 if i % 2 else -1), 4, spoke)
    m = Matrix.Translation(spoke * lift * .42 + Vector((0, 0, -abs(open_) * .06))) @ Matrix.Translation(about(mid, turn)) @ turn
    return m.to_translation(), m.to_quaternion()


def keep(rig, action, played):
    """Writes the parts that follow() moved into the action, so the .blend plays the way the game does."""
    rig.animation_data.action = action
    loose = [k for k in played[0]["out"] if k != "fan"]
    for f in range(0, len(played), 2):
        for b in loose:
            t, q = played[f]["out"][b]
            pb = rig.pose.bones[b]
            pb.location, pb.rotation_quaternion = t, q
            pb.keyframe_insert("location", frame=f)
            pb.keyframe_insert("rotation_quaternion", frame=f)


def stretch(film, n):
    """The same stretch of movement in `n` frames."""
    def between(a, b, k):
        if isinstance(a, dict): return {x: between(a[x], b[x], k) for x in a}
        if isinstance(a, tuple): return tuple(between(x, y, k) for x, y in zip(a, b))
        if isinstance(a, Quaternion): return a.slerp(b, k)
        if isinstance(a, Matrix): return a.lerp(b, k)
        return a + (b - a) * k
    out = []
    for i in range(n):
        f = i * (len(film) - 1) / (n - 1); a = min(int(f), len(film) - 2); out.append(between(film[a], film[a + 1], f - a))
    return out
