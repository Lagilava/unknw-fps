"""The Blender kit behind build-loading-shots.py and build-story-shots.py: lamps, paint, haze, the player, Juno and her
kitchen. Metres, z up, camera looking along +y. Both scripts take <folder> [--only a,b] [--draft]."""
import argparse, base64, gzip, json, math, random
from pathlib import Path
import bpy
from mathutils import Matrix, Vector

ap = argparse.ArgumentParser()
ap.add_argument("folder"); ap.add_argument("--only", default=""); ap.add_argument("--draft", action="store_true")
ARGS = ap.parse_args()
WORK = Path(ARGS.folder)


def shoot(shots, size=(1280, 720), samples=72):
    for name in (ARGS.only.split(",") if ARGS.only else shots):
        PEOPLE.clear(); shots[name]()
        scene = bpy.context.scene
        if not ARGS.draft:
            scene.cycles.samples, (scene.render.resolution_x, scene.render.resolution_y) = samples, size
            for person_ in PEOPLE:
                for m in person_["meshes"]: m.visible_camera = False      # they are drawn live; only their shadow is in the picture
        scene.render.filepath = str(WORK / f"{name}.exr")
        bpy.ops.render.render(write_still=True)
        if PEOPLE and not ARGS.draft: survey(name)
        print("SHOT", name, flush=True)


# ── People who move ────────────────────────────────────────────────────────
# A shot with somebody in it is a picture of the place without them. modules/story_people.ts then draws them into it, moving, with
# the shot's own camera and the light that falls where they are. `survey` writes down what it needs: <shot>.json and <shot>-far.exr.
PEOPLE = []
MOVES = None


def person(who, head, turn=0.0, move="still", at=0.0, coat=None, shirt=None, look=(0, 0, 0), **play):
    """Somebody whose head is at `head`, facing the camera (-y) at turn 0, doing a recorded move from `at` seconds in. `look` is what the
    head adds to it: yaw, pitch, roll. `play` goes to the game as it is: face={...}, plain=True (you, off work), exit=..., scale."""
    global MOVES
    if MOVES is None: MOVES = json.loads(gzip.decompress((Path(__file__).resolve().parents[2] / "assets/models/story/moves.json.gz").read_bytes()))
    file = f"{who}.glb"
    root, meshes, rig = (bring(file) if who == "you_21" else juno((0, 0, 0), 0, file, coat or (.40, .045, .03), legs=False))
    if play.get("plain"):
        for m in meshes:
            if m.name.endswith("vest"): m.data.materials.clear(); m.data.materials.append(paint("shirt", (.034, .040, .058), .9))
    take, n = MOVES["moves"][move], len(MOVES["bones"]); f = int(at * MOVES["fps"] * take["rate"]) % take["n"]
    raw = memoryview(base64.b64decode(take["q"])).cast("h")[f * n * 4:(f + 1) * n * 4]
    up = Matrix(((1, 0, 0), (0, 0, -1), (0, 1, 0)))                       # three's axes to Blender's
    world, place = {}, {}
    for i, bone in enumerate(MOVES["bones"]):
        x, y, z, w = (v / 32767 for v in raw[i * 4:i * 4 + 4]); q = Matrix.Identity(3) @ __import__("mathutils").Quaternion((w, x, y, z)).to_matrix()
        if bone == "head": q = q @ (Matrix.Rotation(-look[0], 3, "Y") @ Matrix.Rotation(look[1], 3, "X") @ Matrix.Rotation(-look[2], 3, "Z"))
        pose = rig.pose.bones[bone]; parent = pose.parent.name if pose.parent and pose.parent.name in world else None
        world[bone] = world[parent] @ q if parent else q
        rest = pose.bone.matrix_local; spin = up @ world[bone] @ up.transposed()
        place[bone] = place[parent][0] + place[parent][1] @ (rest.translation - rig.pose.bones[parent].bone.matrix_local.translation) if parent else rest.translation.copy()
        place[bone] = (place[bone], spin)
        pose.matrix = Matrix.Translation(place[bone][0]) @ (spin @ rest.to_3x3()).to_4x4(); bpy.context.view_layer.update()
    spun = Matrix.Rotation(turn, 3, "Z") @ place["head"][0]
    root.location, root.rotation_euler = Vector(head) - spun, (0, 0, turn); bpy.context.view_layer.update()
    PEOPLE.append(dict(meshes=meshes, who=who, head=head, turn=turn, move=move, at=at, look=look, coat=coat, shirt=shirt, play=play))
    return root


def survey(name):
    """The camera, how far off everything is, and the light on a white ball where each head is."""
    scene = bpy.context.scene; lens = scene.camera; q = (Matrix(((1, 0, 0), (0, 0, 1), (0, -1, 0))) @ lens.matrix_world.to_3x3()).to_quaternion(); at = lens.matrix_world.translation
    wide, high = scene.render.resolution_x, scene.render.resolution_y
    out = dict(at=[at.x, at.z, -at.y], turn=[q.x, q.y, q.z, q.w], fov=math.degrees(2 * math.atan(18 * high / wide / lens.data.lens)), people=[])
    hidden = [o for o in bpy.data.objects if o.type == "MESH" and not o.hide_render and (o.name.startswith("air") or any(m and m.use_nodes and any(n.type == "BSDF_PRINCIPLED" and n.inputs["Transmission Weight"].default_value > .5 for n in m.node_tree.nodes) for m in o.data.materials))]
    bodies = [m for p in PEOPLE for m in p["meshes"]]
    for o in bodies: o.hide_render = True
    # The light, on two sides of a ball.
    white = paint("white", (.8, .8, .8), 1); next(n for n in white.node_tree.nodes if n.type == "BSDF_PRINCIPLED").inputs["Specular IOR Level"].default_value = 0
    scene.render.resolution_x = scene.render.resolution_y = 40; scene.cycles.samples = 64
    for p in PEOPLE:
        bpy.ops.mesh.primitive_uv_sphere_add(radius=.07, segments=48, ring_count=32, location=p["head"]); probe = bpy.context.object; bpy.ops.object.shade_smooth(); probe.data.materials.append(white)
        rows, lights = [], []
        for side in ((0, -1, 0), (0, 1, 0), (1, 0, 0), (-1, 0, 0)):
            data = bpy.data.cameras.new("eye"); data.type, data.ortho_scale, data.clip_start = "ORTHO", .16, .001; eye = bpy.data.objects.new("eye", data); bpy.context.collection.objects.link(eye)
            eye.location = Vector(p["head"]) + Vector(side) * .16; eye.rotation_mode = "QUATERNION"; eye.rotation_quaternion = (-Vector(side)).to_track_quat("-Z", "Y"); scene.camera = eye
            scene.render.filepath = str(WORK / "probe.exr"); bpy.ops.render.render(write_still=True); bpy.context.view_layer.update()
            image = bpy.data.images.load(str(WORK / "probe.exr"), check_existing=False); pixels = image.pixels[:]; M = eye.matrix_world.to_3x3()
            for y in range(40):
                for x in range(40):
                    u, v = ((x + .5) / 40 - .5) * .16 / .07, ((y + .5) / 40 - .5) * .16 / .07
                    if u * u + v * v > .80: continue
                    n = M @ Vector((u, v, math.sqrt(1 - u * u - v * v))); a, b, c = n.x, n.z, -n.y       # as three sees it
                    rows.append((1, a, b, c, a * b, b * c, a * c, a * a - b * b, 3 * c * c - 1)); lights.append([v / .8 for v in pixels[(y * 40 + x) * 4:(y * 40 + x) * 4 + 3]])
            bpy.data.images.remove(image)
        import numpy as np
        fit = np.linalg.lstsq(np.array(rows), np.array(lights), rcond=None)[0]
        bpy.data.objects.remove(probe)
        x, y, z = p["head"]
        out["people"].append(dict(who=p["who"], head=[x, z, -y], turn=p["turn"], move=p["move"], from_=p["at"], look=p["look"], coat=p["coat"], shirt=p["shirt"], light=[round(float(v), 4) for v in fit.reshape(-1)], **p["play"]))
    scene.camera = lens
    # How far off everything is, so that a table can stand in front of somebody.
    for o in hidden: o.hide_render = True
    scene.world.use_nodes = True
    for n in scene.world.node_tree.nodes:
        if n.type == "BACKGROUND": n.inputs["Strength"].default_value = 0; n.inputs["Color"].default_value = (0, 0, 0, 1)   # the sky is no distance at all
    ruler = bpy.data.materials.new("ruler"); ruler.use_nodes = True; nodes, links = ruler.node_tree.nodes, ruler.node_tree.links
    path, glow = nodes.new("ShaderNodeLightPath"), nodes.new("ShaderNodeEmission"); links.new(path.outputs["Ray Length"], glow.inputs["Strength"]); links.new(glow.outputs[0], next(n for n in nodes if n.type == "OUTPUT_MATERIAL").inputs["Surface"])
    bpy.context.view_layer.material_override = ruler; lens.data.dof.use_dof = False
    scene.render.resolution_x, scene.render.resolution_y, scene.cycles.samples, scene.cycles.use_denoising = wide, high, 1, False
    scene.render.filter_size = .01; scene.render.filepath = str(WORK / f"{name}-far.exr"); bpy.ops.render.render(write_still=True)
    (WORK / f"{name}.json").write_text(json.dumps(out))


# ── Kit ────────────────────────────────────────────────────────────────────
def fresh(exposure=0.0, sky=(0, 0, 0)):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 18 if ARGS.draft else 72
    scene.cycles.use_denoising = True
    scene.cycles.volume_bounces = 1
    scene.cycles.max_bounces = 5
    scene.cycles.sample_clamp_indirect = 4
    scene.render.resolution_x, scene.render.resolution_y = (640, 360) if ARGS.draft else (1280, 720)
    scene.render.image_settings.file_format = "OPEN_EXR"
    scene.render.image_settings.color_depth = "16"
    scene.world = bpy.data.worlds.new("sky")
    scene.world.use_nodes = True
    background = next(n for n in scene.world.node_tree.nodes if n.type == "BACKGROUND")
    background.inputs[0].default_value = (*sky, 1)
    return scene


def paint(name, colour, rough=.7, metal=0.0, glow=0.0, bump=0.0, grime=0.0):
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    nodes, links = material.node_tree.nodes, material.node_tree.links
    surface = next(n for n in nodes if n.type == "BSDF_PRINCIPLED")
    surface.inputs["Base Color"].default_value = (*colour, 1)
    surface.inputs["Roughness"].default_value = rough
    surface.inputs["Metallic"].default_value = metal
    if glow:
        surface.inputs["Emission Color"].default_value = (*colour, 1)
        surface.inputs["Emission Strength"].default_value = glow
    if grime or bump:
        where = nodes.new("ShaderNodeNewGeometry")
        noise = nodes.new("ShaderNodeTexNoise")
        noise.inputs["Scale"].default_value = 1.7
        noise.inputs["Detail"].default_value = 9
        links.new(where.outputs["Position"], noise.inputs["Vector"])
        if grime:
            ramp = nodes.new("ShaderNodeValToRGB")
            ramp.color_ramp.elements[0].position, ramp.color_ramp.elements[1].position = .32, .68
            ramp.color_ramp.elements[0].color = (*[c * (1 - grime) for c in colour], 1)
            ramp.color_ramp.elements[1].color = (*colour, 1)
            links.new(noise.outputs[0], ramp.inputs[0])
            links.new(ramp.outputs[0], surface.inputs["Base Color"])
        if bump:
            relief = nodes.new("ShaderNodeBump")
            relief.inputs["Strength"].default_value = bump
            links.new(noise.outputs[0], relief.inputs["Height"])
            links.new(relief.outputs[0], surface.inputs["Normal"])
    return material


def box(low, high, material, name="box"):
    low, high = Vector(low), Vector(high)
    bpy.ops.mesh.primitive_cube_add(size=1, location=(low + high) / 2)
    thing = bpy.context.object
    thing.name, thing.scale = name, high - low
    thing.data.materials.append(material)
    return thing


def bar(a, b, radius, material):
    a, b = Vector(a), Vector(b)
    bpy.ops.mesh.primitive_cylinder_add(radius=radius, depth=(b - a).length, vertices=10, location=(a + b) / 2)
    thing = bpy.context.object
    thing.rotation_mode = "QUATERNION"
    thing.rotation_quaternion = (b - a).to_track_quat("Z", "Y")
    thing.data.materials.append(material)
    return thing


def lamp(kind, at, aim, colour, power, size=1.0, spot=40, soft=.3):
    data = bpy.data.lights.new("lamp", kind)
    data.color, data.energy = colour, power
    if kind == "AREA": data.size = size
    if kind == "SPOT": data.spot_size, data.spot_blend, data.shadow_soft_size = math.radians(spot), soft, size
    if kind == "SUN": data.angle = math.radians(size)
    thing = bpy.data.objects.new("lamp", data)
    bpy.context.collection.objects.link(thing)
    thing.location = at
    thing.rotation_mode = "QUATERNION"
    thing.rotation_quaternion = (Vector(aim) - Vector(at)).to_track_quat("-Z", "Y")
    return thing


def haze(low, high, density, forward=.35, colour=(1, 1, 1)):
    air = bpy.data.materials.new("air")
    air.use_nodes = True
    nodes, links = air.node_tree.nodes, air.node_tree.links
    out = next(n for n in nodes if n.type == "OUTPUT_MATERIAL")
    scatter = nodes.new("ShaderNodeVolumeScatter")
    scatter.inputs["Density"].default_value = density
    scatter.inputs["Anisotropy"].default_value = forward
    scatter.inputs["Color"].default_value = (*colour, 1)
    links.new(scatter.outputs[0], out.inputs["Volume"])
    for link in list(out.inputs["Surface"].links): links.remove(link)
    return box(low, high, air, "air")


def camera(at, aim, lens, focus=None, stop=2.8):
    data = bpy.data.cameras.new("lens")
    data.lens, data.clip_end = lens, 500
    if focus: data.dof.use_dof, data.dof.focus_distance, data.dof.aperture_fstop = True, focus, stop
    thing = bpy.data.objects.new("lens", data)
    bpy.context.collection.objects.link(thing)
    thing.location = at
    thing.rotation_mode = "QUATERNION"
    thing.rotation_quaternion = (Vector(aim) - Vector(at)).to_track_quat("-Z", "Y")
    bpy.context.scene.camera = thing


def bring(file, at=(0, 0, 0), turn=0.0, scale=1.0):
    """A GLB, under one empty. Returns the empty, its meshes and its armature."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(WORK / file))
    new = [o for o in bpy.data.objects if o not in before]
    for stray in [o for o in new if o.name.startswith("Icosphere")]:
        new.remove(stray); bpy.data.objects.remove(stray)
    root = bpy.data.objects.new(file, None)
    bpy.context.collection.objects.link(root)
    for o in new:
        if o.parent is None: o.parent = root
    root.location, root.rotation_euler, root.scale = at, (0, 0, turn), (scale,) * 3
    bpy.context.view_layer.update()
    return root, [o for o in new if o.type == "MESH"], next((o for o in new if o.type == "ARMATURE"), None)


def swing(rig, bone, toward, amount=1.0):
    """Turns a bone so that it points along `toward`, given in the figure's own space (facing -y)."""
    pose = rig.pose.bones[bone]
    now = (pose.tail - pose.head).normalized()
    turn = now.rotation_difference(Vector(toward).normalized())
    turn = Matrix.Identity(3).to_quaternion().slerp(turn, amount).to_matrix().to_4x4()
    pivot = Matrix.Translation(pose.head)
    pose.matrix = pivot @ turn @ pivot.inverted() @ pose.matrix
    bpy.context.view_layer.update()


def nod(rig, bone, axis, degrees):
    pose = rig.pose.bones[bone]
    pivot = Matrix.Translation(pose.head)
    pose.matrix = pivot @ Matrix.Rotation(math.radians(degrees), 4, axis) @ pivot.inverted() @ pose.matrix
    bpy.context.view_layer.update()


# What the game paints over the scan, piece by piece: the same numbers as `finishes` in environment.js. tint, brightness, roughness.
KIT = {"Vest": (0xffffff, 1, .9), "Shirt": (0xb9c8d2, 1.45, .9), "Pants": (0xc6cccb, 1.7, .9), "Boots": (0xc4ae98, .9, .9), "Helmet": (0xf0b548, .86, .5), "Body": (0xffffff, .96, .55)}


def dress(meshes):
    for m in meshes:
        for part, (tint, lift, rough) in KIT.items():
            if not m.name.startswith("Ch17_" + part): continue
            material = m.data.materials[0].copy(); m.data.materials.clear(); m.data.materials.append(material)
            nodes, links = material.node_tree.nodes, material.node_tree.links
            surface = next(n for n in nodes if n.type == "BSDF_PRINCIPLED"); surface.inputs["Roughness"].default_value = rough
            for name in ("Roughness", "Metallic"):
                for link in list(surface.inputs[name].links): links.remove(link)
            surface.inputs["Metallic"].default_value = 0
            mix = nodes.new("ShaderNodeVectorMath"); mix.operation = "MULTIPLY"
            links.new(surface.inputs["Base Color"].links[0].from_socket, mix.inputs[0])
            mix.inputs[1].default_value = [((c + .055) / 1.055) ** 2.4 * lift for c in ((tint >> 16 & 255) / 255, (tint >> 8 & 255) / 255, (tint & 255) / 255)]
            links.new(mix.outputs[0], surface.inputs["Base Color"])


def player(at, turn=math.pi, look_up=0.0):
    """You, exactly as in the game: hat, vest and the device on your back. Arms down, hands half closed."""
    root, meshes, rig = bring("Pete.glb", at, turn); dress(meshes)
    to_rig = rig.matrix_world.inverted().to_3x3() @ root.matrix_world.to_3x3()
    for side, s in (("Left", 1), ("Right", -1)):
        swing(rig, f"mixamorig1:{side}Arm", to_rig @ Vector((s * .30, .06, -1)))
        swing(rig, f"mixamorig1:{side}ForeArm", to_rig @ Vector((s * .10, -.20, -1)))
        swing(rig, f"mixamorig1:{side}Hand", to_rig @ Vector((s * -.02, -.12, -1)))
        swing(rig, f"mixamorig1:{side}UpLeg", to_rig @ Vector((s * .11, -.02, -1)))
        swing(rig, f"mixamorig1:{side}Leg", to_rig @ Vector((s * .07, .06, -1)))
        for finger in ("Index", "Middle", "Ring", "Pinky"):
            for joint in (1, 2, 3):
                swing(rig, f"mixamorig1:{side}Hand{finger}{joint}", to_rig @ Vector((s * -.55, -.35, -.25 - .3 * (joint == 1))), .5)
    if look_up:
        nod(rig, "mixamorig1:Neck", (to_rig @ Vector((1, 0, 0))).normalized(), look_up * .4)
        nod(rig, "mixamorig1:Head", (to_rig @ Vector((1, 0, 0))).normalized(), look_up * .6)
    # The device on the back. It is modelled where it sits on a body standing straight, which this one is.
    _, pack, _ = bring("player-pack.glb", at, turn)
    for m in pack:
        if m.name.startswith("PackGrip"): m.hide_render = True; continue
        for material in m.data.materials:  # its paint is on the points
            nodes = material.node_tree.nodes; surface = next(n for n in nodes if n.type == "BSDF_PRINCIPLED"); colour = nodes.new("ShaderNodeVertexColor")
            if m.data.color_attributes: colour.layer_name = m.data.color_attributes[0].name; material.node_tree.links.new(colour.outputs["Color"], surface.inputs["Base Color"])
    return root, meshes, rig


def juno(at, turn=0.0, model="juno_17.glb", coat=(.40, .045, .03), legs=True):
    """Juno, dressed. She has no legs of her own, so she is given jeans to stand in."""
    root, meshes, rig = bring(model, at, turn)
    tint = {"coat": coat, "hair": (.018, .011, .008), "shirt": (.30, .26, .2), "skin": (.36, .185, .105), "trim": (.05, .05, .05), "eye": (.03, .02, .015)}
    for m in meshes:
        for key, colour in tint.items():
            if key in m.name: m.data.materials.clear(); m.data.materials.append(paint(key, colour, .8 if key != "hair" else .5))
    if legs:
        jeans, x, y, z = paint("jeans", (.03, .04, .06), .9), *at
        for s in (-1, 1): bar((x + s * .09, y + .02, z), (x + s * .10, y + .02, z + .82), .075, jeans)
    return root, meshes, rig


def kitchen_room(places=(.50,)):
    """The kitchen of number 12: the window, the bills on the table, and a chair and plate at each of `places`."""
    wall = paint("wall", (.20, .16, .11), .9, grime=.35)
    wood = paint("wood", (.16, .075, .03), .55, grime=.4)
    white = paint("frame", (.42, .40, .34), .6, grime=.2)
    box((-4, -5, -.1), (4, 2.2, 0), wood)
    # The window wall: a wide sash with the city behind it.
    left, right, low, high = -1.15, 1.15, .95, 2.35
    box((-4, 2.0, 0), (left, 2.2, 3), wall); box((right, 2.0, 0), (4, 2.2, 3), wall)
    box((left, 2.0, 0), (right, 2.2, low), wall); box((left, 2.0, high), (right, 2.2, 3), wall)
    box((-4, -5, 3), (4, 2.2, 3.1), wall); box((-4.1, -5, 0), (-4, 2.2, 3), wall); box((4, -5, 0), (4.1, 2.2, 3), wall)
    for x in (left, 0, right): box((x - .035, 1.98, low), (x + .035, 2.06, high), white)
    for z in (low, high): box((left - .06, 1.94, z - .04), (right + .06, 2.06, z + .04), white)
    curtain = paint("curtain", (.36, .10, .06), .95)
    for s in (-1, 1):
        for i in range(9): bar((s * (1.2 + i * .065), 1.90 + .03 * (i % 2), .7), (s * (1.2 + i * .065), 1.90 + .03 * (i % 2), 2.5), .045, curtain)
    # Counter, sink side, and the table with your chair pushed in and your plate still out.
    box((-4, 1.4, 0), (-1.5, 2, .88), white); box((1.5, 1.4, 0), (4, 2, .88), white)
    table = paint("table", (.24, .12, .05), .35, grime=.3)
    box((-1.0, -1.35, .72), (1.0, -.45, .76), table)
    for x in (-.92, .92):
        for y in (-1.27, -.53): box((x - .03, y - .03, 0), (x + .03, y + .03, .72), table)
    china, paper = paint("china", (.75, .72, .64), .2), paint("paper", (.72, .66, .52), .9)
    for x in places: bpy.ops.mesh.primitive_cylinder_add(radius=.13, depth=.018, vertices=48, location=(x, -.78, .77)); bpy.context.object.data.materials.append(china)
    bpy.ops.mesh.primitive_cylinder_add(radius=.04, depth=.09, vertices=32, location=(-.42, -.95, .805)); bpy.context.object.data.materials.append(china)
    random.seed(4)
    for i in range(9):  # the bills
        sheet = box((-.30, -.10, 0), (-.09, .20, .0015), paper); sheet.location = (-.12 + random.uniform(-.16, .16), -.86 + random.uniform(-.12, .14), .763 + i * .0016); sheet.rotation_euler = (0, 0, random.uniform(-.7, .7))
    seat = paint("seat", (.20, .10, .05), .5)
    for x0 in places:
        box((x0 - .22, -1.78, .43), (x0 + .22, -1.36, .47), seat)
        for x in (x0 - .2, x0 + .2):
            box((x - .02, -1.80, 0), (x + .02, -1.76, .98), seat); box((x - .02, -1.40, 0), (x + .02, -1.36, .43), seat)
        for z in (.62, .76, .90): box((x0 - .2, -1.795, z), (x0 + .2, -1.77, z + .07), seat)


def city():
    """The lights across the river, out of focus behind the kitchen window."""
    random.seed(11)
    for i in range(420):
        far = random.uniform(16, 60)
        x, z = random.uniform(-1.1, 1.1) * far, random.triangular(-.07, .13, -.045) * far + 1.2
        colour = random.choice([(1, .55, .2), (1, .55, .2), (1, .72, .42), (.5, .78, 1), (1, .16, .1)])
        bpy.ops.mesh.primitive_uv_sphere_add(radius=.0030 * far, segments=10, ring_count=6, location=(x, far, z)); bpy.context.object.data.materials.append(paint("far", colour, glow=random.uniform(1.5, 7)))
