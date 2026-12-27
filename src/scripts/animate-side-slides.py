"""The slides to the left and to the right, animated in Blender on the player, gun in hand.

Turning the forward slide sideways under a chest that keeps facing the aim twisted the waist by 114 degrees. A person who
slides sideways and looks ahead goes down on the hip instead: feet first, the lower leg out along the floor, the upper knee up,
the belly rolled towards the aim, the chest propped up over the hip. The rhythm and the legs come from the animator's forward
slide (the `slide` clip in body_moves_clip.ts); the pelvis, back, chest and head are keyed here, inside LIMITS.

    python src/scripts/animate-side-slides.py <folder with hold-rifle.glb> bake       # needs: pip install bpy==5.3.1 pillow
    python src/scripts/animate-side-slides.py <folder> film left ahead,side,back,top 0,4,8,12,18,22,26,30 out.jpg
    python src/scripts/animate-side-slides.py <folder> blend out.blend

hold-rifle.glb is the player as they stand in the running game (export-player-hold.cjs).
Blender's axes: x to the right of the aim, y along it, z up.
"""
import bpy, importlib, json, math, re, sys
from mathutils import Matrix, Quaternion, Vector
sys.path.insert(0, __file__.rsplit("/", 1)[0]); reach = importlib.import_module("animate-slow-reach"); P = reach.P
import numpy as np
rad, deg = math.radians, math.degrees
Z, X, Y = Vector((0, 0, 1)), Vector((1, 0, 0)), Vector((0, 1, 0))
turn = lambda axis, a: Quaternion(axis, rad(a)).to_matrix()
smooth = lambda k: (lambda c: c * c * (3 - 2 * c))(min(1, max(0, k)))
# What a back does at most, between the hips and the shoulders: round, to one side, and forward.
LIMITS = dict(twist=42, side=30, bow=50)
# Per side: which way the feet go from the aim (left is +), the chest while down and while up, how far the belly rolls from
# straight up towards the aim, how far the hips lie back and the chest leans back from upright.
SIDES = dict(left=dict(way=88, chest=6, up=40, roll=52, back=58, lean=32, bow=10), right=dict(way=-88, chest=-34, up=-70, roll=40, back=58, lean=34, bow=8))
SPINE, LEGS = ["Spine", "Spine1", "Spine2"], ["UpLeg", "Leg", "Foot", "ToeBase"]
text = open("src/modules/body_moves_clip.ts").read()
BONES = json.loads(re.search(r"MOVE_BONES = (\[.*?\])", text).group(1))
CLIP = [json.loads(r) for r in re.findall(r"\[[-\d.,e]+\]", re.search(r"\n  slide: \[\n(.*?)\n  \]", text, re.S).group(1))]
PARENT = {b: BONES[i] for b, i in zip(BONES, [None, 0, 1, 2, 3, 4, 0, 6, 7, 8, 0, 10, 11, 12]) if i is not None}

class Slide(reach.Rig):
    def __init__(s, folder):
        path = f"{folder}/hold-rifle.glb"; super().__init__(path)
        up = Matrix(((1, 0, 0), (0, 0, -1), (0, 1, 0))); G = reach.gltf_nodes(path)
        s.K = {b: s.live[P + b].to_3x3().normalized().transposed() @ up @ G[P + b] for b in BONES}
        raw = open(path, "rb").read(); j = json.loads(raw[20:20 + int.from_bytes(raw[12:16], "little")])
        at = {n.get("name"): i for i, n in enumerate(j["nodes"])}; over = next(n for n in j["nodes"] if at[P + "Hips"] in n.get("children", []))
        s.base = up @ G[over["name"]]
        s.R0 = {b: s.rest[P + b].to_3x3().normalized() for b in BONES}
        s.stand = s.rest[P + "Hips"].translation.z
        s.gun = bpy.data.objects["Node_92"]; s.gun0 = s.gun.matrix_world.copy(); s.gun.parent = None; s.gun.matrix_world = s.gun0
        s.meshes = [bpy.data.objects[n] for n in ("Ch17_Pants", "Ch17_Boots", "Ch17_Vest")]
        o = s.meshes[0]; g = o.vertex_groups[P + "Hips"].index; s.seat = np.array([any(x.group == g and x.weight > .5 for x in v.groups) for v in o.data.vertices])
        L = lambda n: s.live[P + n].translation
        mid = (L("LeftArm") + L("RightArm")) / 2; s.hands = {n: (L(n) - mid, s.live[P + n].to_3x3().normalized()) for n in ("LeftHand", "RightHand")}; s.mid0 = mid
        s.clip = [s.read(r) for r in CLIP]
        # the soles' height, so a foot can be set down
        s.sole = {n: s.rest[P + n].translation.z for n in ("LeftFoot", "RightFoot")}
    def read(s, row):
        """A row of the forward slide as turns from the rest pose, in the world, and where its ankles are from its hips."""
        w = {}
        for i, b in enumerate(BONES):
            x, y, z, k = row[i * 4:i * 4 + 4]; m = Quaternion((k, x, y, z)).to_matrix(); w[b] = (w[PARENT[b]] if b in PARENT else s.base) @ m
        return {b: (w[b] @ s.K[b].transposed()) @ s.R0[b].transposed() for b in BONES}, s.stand + row[-1]
    def mirror(s, D):
        M = Matrix.Diagonal((-1, 1, 1)); other = lambda b: b.replace("Left", "@").replace("Right", "Left").replace("@", "Right")
        return {b: M @ D[other(b)] @ M for b in BONES}
    def put(s, b, D): s.setw(b, D @ s.R0[b])
    def where(s, b): return (s.W @ s.pb[P + b].matrix).translation
    def swing(s, b, tip, to):
        d = s.where(tip) - s.where(b); s.turn(b, d.rotation_difference(to))
    def limb(s, a, b, c, target, pole):
        A, B, C = s.where(a), s.where(b), s.where(c); u, f = (B - A).length, (C - B).length
        d = target - A; L = min(d.length, (u + f) * .995); d.normalize(); k = (u * u - f * f + L * L) / (2 * L)
        e = (pole - d * pole.dot(d)).normalized(); s.swing(a, b, d * k + e * math.sqrt(max(0, u * u - k * k)))
        s.swing(b, c, A + d * L - s.where(b))
    def lift(s, b, dz): s.pb[P + b].matrix = s.Wi @ Matrix.Translation((0, 0, dz)) @ s.W @ s.pb[P + b].matrix; bpy.context.view_layer.update()
    def floor(s, seat=False):
        """The lowest point of the clothes, or of the seat of the trousers."""
        dg = bpy.context.evaluated_depsgraph_get(); low = 9
        for o in s.meshes:
            if seat and o.name != "Ch17_Pants": continue
            e = o.evaluated_get(dg); m = e.to_mesh(); v = np.empty(len(m.vertices) * 3, "f4"); m.vertices.foreach_get("co", v); M = np.array(e.matrix_world)
            v = v.reshape(-1, 3) @ M[2, :3] + M[2, 3]; low = min(low, float(v[s.seat].min() if seat else v.min())); e.to_mesh_clear()
        return low
    def frame(s, side, i):
        """Poses frame `i` of a slide. Returns the turns between the hips and the shoulders, in degrees."""
        s.reset(); o = SIDES[side]; sign = 1 if side == "left" else -1; D, height = s.clip[i]; n = len(s.clip) - 1; t = i / n
        if side == "right": D = s.mirror(D)     # the other leg goes out, so the lower one is always the straight one
        tilt = (D["Hips"] @ Z).angle(Z); down = smooth((deg(tilt) - 8) / 55)
        travel = turn(Z, o["way"])
        # The hips: standing, they face as near to the way as the back allows. Down, they lie back from the feet and the
        # belly rolls round to the aim.
        lying = turn(Z, o["way"]) @ turn(X, o["back"]) @ turn(Z, -sign * o["roll"])
        standing = turn(Z, o["up"]) @ turn(X, -14)
        q = standing.to_quaternion().slerp(lying.to_quaternion(), down).to_matrix()
        chest = turn(Z, o["chest"] - (0 if side == "left" else (1 - down) * 10))
        chest = Quaternion(travel @ X, rad(o["lean"] * down)).to_matrix() @ chest @ turn(X, -o["bow"] - 8 * (1 - down))
        # what the back does, held inside its limits
        e = (q.transposed() @ chest).to_euler("YXZ"); bow, tip, twist = -deg(e.x), deg(e.y), deg(e.z)
        held = [max(-LIMITS[k], min(LIMITS[k], v)) for k, v in (("bow", bow), ("side", tip), ("twist", twist))]
        chest = q @ Matrix.Identity(3) @ turn(Y, held[1]) @ turn(X, -held[0]) @ turn(Z, held[2])
        s.put("Hips", q); s.lift("Hips", height - s.where("Hips").z)
        a, b = q.to_quaternion(), chest.to_quaternion()
        for bone, k in zip(SPINE, (.3, .66, 1)): s.put(bone, a.slerp(b, k).to_matrix())
        look = turn(Z, sign * -2 if side == "left" else -4) @ turn(Y, sign * -8 * down)
        s.put("Neck", b.slerp(look.to_quaternion(), .5).to_matrix()); s.put("Head", b.slerp(look.to_quaternion(), .94).to_matrix())
        # The legs keep the turns the animator gave them, turned the way of the slide; the upper one opens with the hips.
        yaw = travel if down > .99 else turn(Z, o["up"] + (o["way"] - o["up"]) * (.55 + .45 * down))
        for L in ("Left", "Right"):
            for b_ in LEGS: s.put(L + b_, yaw @ D[L + b_])
        # Down, they sit on the floor: the lower leg lies along it and the upper foot stands on it.
        s.lift("Hips", -(s.floor() * (1 - down) + (s.floor(True) + .01) * down))
        if down > .02:
            more = 0
            for _ in range(3):      # a boot that would go through the floor comes up at the ankle, not the whole body
                for L in ("Left", "Right"):
                    out = (L == "Right") == (side == "left"); hip, ankle = s.where(L + "UpLeg"), s.where(L + "Foot")
                    foot = (s.W @ s.pb[P + L + "Foot"].matrix).to_3x3().normalized(); knee = s.where(L + "Leg") - hip
                    z = ankle.z + ((.085 if out else .11) + more - ankle.z) * down
                    s.limb(L + "UpLeg", L + "Leg", L + "Foot", Vector((ankle.x, ankle.y, z)), knee + Z * .15); s.setw(L + "Foot", foot)
                low = s.floor()
                if low > -.004: break
                more -= low
            if low < 0: s.lift("Hips", -low)
            s.low = low
        # The gun stays on the aim, in front of the shoulders, and the hands stay on it.
        mid = (s.where("LeftArm") + s.where("RightArm")) / 2; move = mid - s.mid0 + Vector((0, .10 * down, .03 * down))
        s.gun.matrix_world = Matrix.Translation(move) @ s.gun0
        for L, x in (("Left", -.7), ("Right", .7)):
            p, R = s.hands[L + "Hand"]; pole = turn(Z, o["chest"]) @ Vector((x, -.2, -1))
            s.limb(L + "Arm", L + "ForeArm", L + "Hand", mid + p + Vector((0, .10 * down, .03 * down)), pole); s.setw(L + "Hand", R)
        return held + [bow, tip, twist, down]

VIEWS = dict(ahead=((.0, 3.1, 1.0), 0), side=((3.1, 0, 1.0), 0), back=((0, -3.1, 1.3), 0), left=((-3.1, 0, 1), 0), top=((0, -.4, 3.6), 0), game=((.7, -2.6, 1.9), 0))
def view(name, W=360, H=270):
    reach.view("game", W, H); cam = bpy.data.objects["cam"]; cam.location = VIEWS[name][0]; at = Vector((0, 0, .55))
    cam.rotation_euler = (at - cam.location).to_track_quat("-Z", "Y").to_euler(); cam.data.angle = rad(34)
    if not bpy.data.objects.get("ground"):
        bpy.ops.mesh.primitive_plane_add(size=30); g = bpy.context.object; g.name = "ground"
        m = bpy.data.materials.new("ground"); m.use_nodes = True; m.node_tree.nodes["Principled BSDF"].inputs[0].default_value = (.3, .3, .3, 1); g.data.materials.append(m)
def bake(s):
    """Rows like the ones in body_moves_clip.ts: a turn per bone in its parent, and the hips' height from standing."""
    out = "// Made by src/scripts/animate-side-slides.py in Blender. Do not edit by hand. Rows are laid out as in body_moves_clip.ts.\n"
    out += "export const SIDE_SLIDES: Record<\"left\" | \"right\" | \"ahead\", number[][]> = {\n"
    for side in [*SIDES, "ahead"]:     # `ahead` is the forward slide with the other leg out, to go with the one to the right
        out += f"  {side}: [\n"; last = {}
        for i in range(len(s.clip)):
            row = []
            if side == "ahead": D, high = s.clip[i]; D = s.mirror(D); w = {b: D[b] @ s.R0[b] @ s.K[b] for b in BONES}
            else: s.frame(side, i); high = s.where("Hips").z; w = {b: (s.W @ s.pb[P + b].matrix).to_3x3().normalized() @ s.K[b] for b in BONES}
            for b in BONES:
                q = ((w[PARENT[b]] if b in PARENT else s.base).transposed() @ w[b]).to_quaternion()
                if b in last and q.dot(last[b]) < 0: q.negate()
                last[b] = q; row += [q.x, q.y, q.z, q.w]
            out += "    " + json.dumps([round(v, 4) for v in row + [high - s.stand]], separators=(",", ":")) + ",\n"
        out += "  ],\n"
    open("src/modules/side_slide_clip.ts", "w").write(out + "};\n")
def main():
    folder, what, *rest = sys.argv[1:]; s = Slide(folder); n = len(CLIP)
    if what == "film":
        files = []; frames = [int(f) for f in rest[2].split(",")]
        for f in frames: print(f, [round(v, 1) for v in s.frame(rest[0], f)[:3]], round(getattr(s, "low", 0), 3))
        for v in rest[1].split(","):
            view(v)
            for f in frames: s.frame(rest[0], f); p = f"/tmp/slide_{rest[0]}_{v}_{f}.jpg"; reach.shoot(p); files.append(p)
        reach.sheet(files, rest[3], len(frames))
    elif what == "bake": bake(s)
    else:
        for k, side in enumerate(SIDES):
            for i in range(n + 1):
                s.frame(side, i); at = k * (n + 11) + i; s.gun.keyframe_insert("location", frame=at)
                for b in s.pb:
                    b.rotation_mode = "QUATERNION"; b.keyframe_insert("rotation_quaternion", frame=at)
                s.pb[P + "Hips"].keyframe_insert("location", frame=at)
        view("ahead"); sc = bpy.context.scene; sc.frame_start = 0; sc.frame_end = 2 * n + 11; sc.render.fps = 30
        bpy.ops.wm.save_as_mainfile(filepath=rest[0], compress=True)
main()
