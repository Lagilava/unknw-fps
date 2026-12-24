#!/usr/bin/env python3
"""Renders the four pictures of the loading screen in Blender, from the game's own people and places.

  node src/scripts/unpack-glbs.mjs /tmp/shots assets/Pete.glb assets/models/story/juno_20.glb assets/world/interior-set.glb
  node src/tests/static-server.cjs &   then   node src/scripts/export-warden.cjs /tmp/shots/warden.glb
  python3 src/scripts/build-loading-shots.py /tmp/shots [--only shaft,kitchen,lamps,grid] [--draft]
  python3 src/scripts/print-loading-shots.py /tmp/shots

Needs `pip install bpy` (Blender 5.x). The pictures: `shaft`, you on a building-site hoist at the bottom of a lift
core; `kitchen`, Juno at the window of number 12, waiting up; `lamps`, the hoist passing the studio lights;
`grid`, the gate open on the yard and the Wardens hanging over it. Every one keeps its subject in the middle, so
a phone can crop it, and the space above the head clear for the countdown. Metres, z up, camera looking along +y."""
import argparse, math, random
from pathlib import Path
import bpy
from mathutils import Matrix, Vector

ap = argparse.ArgumentParser()
ap.add_argument("folder"); ap.add_argument("--only", default=""); ap.add_argument("--draft", action="store_true")
ARGS = ap.parse_args()
WORK = Path(ARGS.folder)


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


def player(at, turn=math.pi, look_up=0.0):
    """You, in the kit the show gave you, arms down and hands half closed."""
    root, meshes, rig = bring("Pete.glb", at, turn)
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
    return root, meshes, rig


# ── The hoist, and the lift core it climbs ─────────────────────────────────
CONCRETE = (.23, .22, .205)

def core(height, open_front=True, slots=()):
    """A raw concrete lift core, 4 m square inside. Slots are (bottom, top) openings in the far wall."""
    wall = paint("cast", CONCRETE, .88, bump=.25, grime=.55)
    half, thick = 2.0, .3
    box((-half - thick, -half, -1), (-half, half, height), wall)
    box((half, -half, -1), (half + thick, half, height), wall)
    edge = -1.0
    for low, high in sorted(slots):
        box((-half, half, edge), (half, half + thick, low), wall); edge = high
    box((-half, half, edge), (half, half + thick, height), wall)
    # Formwork: a groove at every lift, and the tie holes left between them.
    seam = paint("seam", (.035, .034, .032), .95)
    for level in range(0, int(height / 1.2)):
        z = level * 1.2
        if any(low - .1 < z < high + .1 for low, high in slots): continue
        box((-half - .01, half - .012, z - .012), (half + .01, half + .01, z + .012), seam)
        for s in (-1, 1):
            box((s * half - .012, -half, z - .012), (s * half + .012, half, z + .012), seam)
        for x in (-1.2, 0, 1.2): bar((x, half - .012, z + .6), (x, half + .02, z + .6), .022, seam)
    rail = paint("rail", (.12, .11, .10), .45, .9, grime=.4)
    for s in (-1, 1): box((s * 1.78 - .05, 1.82, -1), (s * 1.78 + .05, 2.0, height), rail)
    if not open_front: box((-half, -half - thick, -1), (half, -half, height), wall)


def hoist(z=0.0, front=True, lit=True):
    """The cage: a checker-plate floor with a hazard edge, four posts, rails and mesh, open at the back."""
    steel = paint("steel", (.20, .185, .165), .42, .85, bump=.1, grime=.5)
    yellow, black = paint("yellow", (.62, .33, .02), .55, grime=.45), paint("black", (.02, .02, .02), .6)
    w, d, h = 1.25, 1.25, 2.55
    box((-w, -d, z - .12), (w, d, z), steel)
    for i in range(20):  # the stripes round the lip
        x = -w + i * 2 * w / 20
        box((x, -d - .012, z - .12), (x + 2 * w / 20, -d, z), yellow if i % 2 else black)
    for x in (-w, w):
        for y in (-d, d): box((x - .04, y - .04, z), (x + .04, y + .04, z + h), steel)
        for y0 in (z + .10, z + 1.1, z + h):
            box((x - .025, -d, y0 - .025), (x + .025, d, y0 + .025), steel)
        for i in range(17): bar((x, -d + i * 2 * d / 16, z), (x, -d + i * 2 * d / 16, z + 1.1), .006, steel)
    for y0 in (z + 1.1, z + h): box((-w, d - .025, y0 - .025), (w, d + .025, y0 + .025), steel)
    box((-w, -d - .025, z + h - .03), (w, -d + .025, z + h + .05), yellow)
    if front:
        for i in range(25): bar((-w + i * w / 12, d, z), (-w + i * w / 12, d, z + 1.1), .006, steel)
        for i in range(9): bar((-w, d, z + .12 + i * .12), (w, d, z + .12 + i * .12), .004, steel)
    if lit:  # one caged work lamp on each back post
        glow = paint("bulb", (1, .55, .2), glow=30)
        for x in (-w, w): bar((x, -d - .06, z + h - .35), (x, -d - .06, z + h - .15), .035, glow)


# ── The pictures ───────────────────────────────────────────────────────────
def shaft():
    fresh()
    core(34)
    hoist()
    player((0, .1, 0), look_up=-16)
    glare = paint("glare", (1, .93, .80), glow=26)
    box((-1.9, -1.9, 33.6), (1.9, 1.9, 33.7), glare)
    lamp("SPOT", (0, .3, 30), (0, .2, 0), (1, .92, .78), 170000, .5, 9.5, .5)
    lamp("SPOT", (.5, 1.2, 14), (0, .2, 1), (1, .90, .74), 9000, .25, 22, .7)
    lamp("AREA", (0, -5, 5), (0, 0, 1), (.36, .58, .66), 26, 4)
    haze((-6, -9, -.9), (6, 1.99, 33), .040)
    ground = paint("ground", (.10, .095, .09), .9, bump=.4, grime=.5)
    box((-12, -14, -1.1), (12, 6, -.9), ground)
    side = paint("side", (.09, .088, .085), .9, bump=.3, grime=.5)
    box((-12, -2.0, -1), (-2.3, -1.7, 20), side); box((2.3, -2.0, -1), (12, -1.7, 20), side)
    camera((0, -4.3, .50), (0, .4, 2.05), 23, 4.4, 2.0)


def kitchen():
    fresh(sky=(.004, .006, .010))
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
    bpy.ops.mesh.primitive_cylinder_add(radius=.13, depth=.018, vertices=48, location=(.50, -.78, .77)); bpy.context.object.data.materials.append(china)
    bpy.ops.mesh.primitive_cylinder_add(radius=.04, depth=.09, vertices=32, location=(-.42, -.95, .805)); bpy.context.object.data.materials.append(china)
    random.seed(4)
    for i in range(9):  # the bills
        sheet = box((-.30, -.10, 0), (-.09, .20, .0015), paper); sheet.location = (-.12 + random.uniform(-.16, .16), -.86 + random.uniform(-.12, .14), .763 + i * .0016); sheet.rotation_euler = (0, 0, random.uniform(-.7, .7))
    seat = paint("seat", (.20, .10, .05), .5)
    for x0 in (.50,):
        box((x0 - .22, -1.78, .43), (x0 + .22, -1.36, .47), seat)
        for x in (x0 - .2, x0 + .2):
            box((x - .02, -1.80, 0), (x + .02, -1.76, .98), seat); box((x - .02, -1.40, 0), (x + .02, -1.36, .43), seat)
        for z in (.62, .76, .90): box((x0 - .2, -1.795, z), (x0 + .2, -1.77, z + .07), seat)
    # Juno, with her back to us, close to the glass.
    root, meshes, rig = bring("juno_20.glb", (-.08, 1.28, 0), math.pi + .22)
    for m in meshes:
        tint = {"coat": (.40, .045, .03), "hair": (.018, .011, .008), "shirt": (.30, .26, .2), "skin": (.36, .185, .105)}
        for key, colour in tint.items():
            if key in m.name: m.data.materials.clear(); m.data.materials.append(paint(key, colour, .8 if key != "hair" else .5))
    jeans = paint("jeans", (.03, .04, .06), .9)
    for s in (-1, 1): bar((-.08 + s * .09, 1.30, 0), (-.08 + s * .10, 1.30, .82), .075, jeans)
    nod(rig, "head", (0, 0, 1), 16)
    # Warm bulb over the table, cold night on her face, the bus stop across the road.
    lamp("AREA", (.1, -.8, 2.45), (.1, -.8, 0), (1, .56, .24), 17, .22)
    bar((.1, -.8, 2.5), (.1, -.8, 3), .008, seat)
    bpy.ops.mesh.primitive_uv_sphere_add(radius=.055, location=(.1, -.8, 2.42)); bpy.context.object.data.materials.append(paint("bulb", (1, .60, .26), glow=26))
    lamp("AREA", (.6, 4.2, 2.6), (0, 1.3, 1.5), (.40, .62, .86), 210, 1.6)
    random.seed(11)
    for i in range(420):
        far = random.uniform(16, 60)
        x, z = random.uniform(-1.1, 1.1) * far, random.triangular(-.07, .13, -.045) * far + 1.2
        colour = random.choice([(1, .55, .2), (1, .55, .2), (1, .72, .42), (.5, .78, 1), (1, .16, .1)])
        bpy.ops.mesh.primitive_uv_sphere_add(radius=.0030 * far, segments=10, ring_count=6, location=(x, far, z)); bpy.context.object.data.materials.append(paint("far", colour, glow=random.uniform(1.5, 7)))
    haze((-3.9, -4.9, 0.01), (3.9, 1.9, 2.99), .035, .2)
    camera((0, -4.1, 1.42), (0, 1.3, 1.30), 37, 5.35, 1.6)


def lamps():
    fresh()
    core(26, slots=[(9.40, 9.70), (10.62, 10.98), (12.6, 13.0)])
    hoist(8.0, front=False, lit=False)
    player((0, .15, 8.0), look_up=-8)
    # The studio on the far side of the wall: banks of lamps pointing in through the gaps.
    glow = paint("tungsten", (1, .74, .42), glow=45)
    for z in (9.55, 10.82, 12.82):
        for i in range(9):
            bpy.ops.mesh.primitive_uv_sphere_add(radius=.12, segments=20, ring_count=12, location=(-1.8 + i * .45, 3.3, z)); bpy.context.object.data.materials.append(glow)
        lamp("AREA", (0, 5.2, z + .5), (0, 0, z - .4), (1, .78, .5), 330, 1.1)
    lamp("SPOT", (0, 1.0, 24), (0, .1, 8), (.75, .90, 1), 9000, .3, 14, .6)
    lamp("AREA", (-1.8, -2.2, 10.5), (0, 0, 9.4), (.35, .55, .62), 22, 1)
    haze((-1.99, -3.9, 5), (1.99, 4.6, 25), .045, .5)
    camera((0, -1.75, 9.50), (0, .3, 9.86), 30, 1.9, 2.0)


def grid():
    scene = fresh(sky=(.60, .31, .15))
    # The yard, in game coordinates: x stays, game z is -y. We come up south of the crane, looking north.
    _, meshes, _ = bring("interior-set.glb")
    looks = {"cast": (.26, .25, .235), "block": (.24, .23, .21), "earth": (.16, .11, .07), "paint": (.55, .28, .05), "ply": (.30, .19, .10),
             "wood": (.28, .17, .09), "net": (.10, .20, .12), "sign": (.5, .5, .45), "lamp": (1, .8, .5)}
    made = {key: paint(key, colour, .85) for key, colour in looks.items()}
    for m in meshes:
        m.data.materials.clear(); m.data.materials.append(made[m.name.split("_")[0]])
    box((-80, -130, -.3), (80, 60, -.02), paint("slab", (.22, .20, .18), .55, bump=.2, grime=.5))
    here = Vector((0, -33, 0))
    # The mouth of the lift core we have just come up in.
    wall = paint("mouth", (.10, .095, .09), .9, bump=.3, grime=.5)
    for s in (-1, 1): box(here + Vector((s * 1.75 if s > 0 else -6, -1.6, 0)), here + Vector((6 if s > 0 else -1.75, -1.2, 6)), wall)
    box(here + Vector((-6, -1.6, 4.3)), here + Vector((6, -1.2, 8)), wall)
    yellow, black = paint("yellow", (.62, .33, .02), .55), paint("black", (.02, .02, .02), .6)
    for i in range(18):
        x = -1.75 + i * 3.5 / 18
        box(here + Vector((x, -1.62, 4.12)), here + Vector((x + 3.5 / 18, -1.58, 4.3)), yellow if i % 2 else black)
    player(here + Vector((0, .2, 0)), look_up=-9)
    # Two of them, hanging in the sun.
    dark = paint("warden", (.05, .045, .04), .35, .7)
    for x, y, z, size in ((-6.2, 24, 3.7, 3.5), (6.2, 24, 3.7, 3.5)):
        root, parts, _ = bring("warden.glb", here + Vector((x, y, z)), 0, size)
        for m in parts: m.data.materials.clear(); m.data.materials.append(dark)
    lamp("SUN", (0, 0, 0), (0, -1, -.30), (1, .66, .36), 7, 2.0)
    bpy.ops.mesh.primitive_uv_sphere_add(radius=11, location=here + Vector((0, 190, 27))); bpy.context.object.data.materials.append(paint("sun", (1, .74, .42), glow=22))
    haze((-75, -60, -.2), (75, 60, 45), .0062, .6, (1, .86, .70))
    camera(here + Vector((0, -5.6, .95)), here + Vector((0, 1, 2.35)), 27, 5.8, 2.8)


SHOTS = dict(shaft=shaft, kitchen=kitchen, lamps=lamps, grid=grid)
for name in (ARGS.only.split(",") if ARGS.only else SHOTS):
    SHOTS[name]()
    bpy.context.scene.render.filepath = str(WORK / f"{name}.exr")
    bpy.ops.render.render(write_still=True)
    print("SHOT", name, flush=True)
