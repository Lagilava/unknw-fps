#!/usr/bin/env python3
"""Renders the cutaway shots of the story scenes in Blender: what the first and last scenes show besides a face.

  node src/scripts/unpack-glbs.mjs /tmp/story assets/Pete.glb assets/models/player-pack.glb assets/models/story/*.glb
  python3 src/scripts/build-story-shots.py /tmp/story [--only table,sunday,...] [--draft]
  python3 src/scripts/print-story-shots.py /tmp/story

Needs `pip install bpy`. The kit (lamps, people, the kitchen) is shot_kit.py, shared with the loading screen. A shot is
graded and aged by the FILM pass of modules/story_stage.ts, not here, so it sits in the same print as the acting.
Juno's coat is the one strong red anywhere: keep other reds out."""
import math, random
import bpy
from mathutils import Matrix, Vector
from shot_kit import *

NIGHT, TUNGSTEN = (.40, .62, .86), (1, .56, .24)


def write(text, at, size, material, tilt=(math.pi / 2, 0, 0), align="CENTER", thick=.001):
    curve = bpy.data.curves.new("words", "FONT")
    curve.body, curve.size, curve.align_x, curve.align_y, curve.extrude = text, size, align, "CENTER", thick
    thing = bpy.data.objects.new("words", curve)
    bpy.context.collection.objects.link(thing)
    thing.location, thing.rotation_euler = at, tilt
    curve.materials.append(material)
    return thing


def ball(at, radius, material, squash=(1, 1, 1)):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=radius, segments=32, ring_count=20, location=at)
    thing = bpy.context.object
    thing.scale = squash
    bpy.ops.object.shade_smooth()
    thing.data.materials.append(material)
    return thing


def disc(at, radius, depth, material):
    bpy.ops.mesh.primitive_cylinder_add(radius=radius, depth=depth, vertices=64, location=at)
    bpy.context.object.data.materials.append(material)
    return bpy.context.object


def glass(name, colour=(.8, .95, 1), rough=.12):
    material = paint(name, colour, rough)
    surface = next(n for n in material.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    surface.inputs["Transmission Weight"].default_value = 1
    return material


def sheet(at, turn, material, size=(.21, .297)):
    page = box((-size[0] / 2, -size[1] / 2, 0), (size[0] / 2, size[1] / 2, .0012), material)
    page.location, page.rotation_euler = at, (0, 0, turn)
    return page


def you(at, turn=0.0, working=False):
    """You without the hard hat, made from the game's own player by build-story-player.py. The vest is only for the way to work: at home it
    is dyed like the shirt under it, which has no back of its own."""
    root, meshes, rig = bring("you_21.glb", at, turn)
    if not working:
        for m in meshes:
            if m.name.endswith("vest"): m.data.materials.clear(); m.data.materials.append(paint("shirt", (.034, .040, .058), .9))
    return root, meshes, rig


# ── At home ────────────────────────────────────────────────────────────────
def table():
    """The bills, seen from your chair."""
    fresh()
    wood, paper, old = paint("table", (.20, .10, .04), .38, grime=.4), paint("paper", (.70, .66, .56), .9), paint("old", (.58, .50, .36), .9)
    ink, stamp = paint("ink", (.03, .035, .05), .8), paint("stamp", (.05, .10, .22), .8)
    box((-1.2, -.8, -.04), (1.2, .9, 0), wood)
    random.seed(8)
    for i in range(15):
        at = Vector((random.uniform(-.42, .42), random.uniform(-.12, .42), .002 + i * .0016)); turn = random.uniform(-.55, .55)
        sheet(at, turn, paper if i % 3 else old)
        for k in range(9):
            row = box((-.075, -.0022, 0), (-.075 + random.uniform(.06, .15), .0022, .0004), ink)
            spin = Matrix.Rotation(turn, 3, "Z"); row.location = at + spin @ Vector((-.004, .06 - k * .020, .0014)) ; row.rotation_euler = (0, 0, turn)
    top = Vector((.02, .06, .032)); sheet(top, -.10, paper)
    write("FINAL NOTICE", top + Vector((-.002, .098, .0018)), .026, stamp, (0, 0, -.10))
    write("8 MONTHS OWED", top + Vector((-.006, .045, .0018)), .0185, ink, (0, 0, -.10))
    for k in range(6): r = box((-.07, -.0015, 0), (.02 + .05 * (k % 3) / 2, .0015, .0004), ink); r.location = top + Vector((-.008, .008 - k * .019, .0014)); r.rotation_euler = (0, 0, -.10)
    tin, lid = paint("tin", (.10, .20, .17), .35, .6, grime=.3), paint("coin", (.55, .38, .16), .3, .9)
    disc((.42, .32, .05), .085, .10, tin); disc((.42, .32, .101), .075, .004, paint("dark", (.01, .01, .01), .9))
    for i in range(6): disc((.30 + .05 * (i % 3) + .01 * i, .10 - .035 * (i // 3), .034 + .003 * (i % 2)), .0115, .003, lid)
    china = paint("china", (.62, .60, .54), .25)
    disc((-.46, .30, .045), .042, .09, china); disc((-.46, .30, .0885), .037, .002, paint("tea", (.05, .022, .01), .1))
    box((-.33, -.10, .03), (-.21, .06, .045), paint("calc", (.035, .036, .04), .5))
    for i in range(16): box((-.322 + .026 * (i % 4), -.09 + .024 * (i // 4), .045), (-.302 + .026 * (i % 4), -.073 + .024 * (i // 4), .049), paint("key", (.30, .29, .27), .6))
    box((-.322, .015, .045), (-.218, .048, .047), paint("screen", (.20, .26, .18), .2))
    bar((.10, -.09, .040), (.23, .015, .040), .0038, paint("pencil", (.55, .34, .05), .5))
    lamp("SPOT", (-.55, .75, 1.15), (.02, .10, 0), TUNGSTEN, 46, .06, 62, .7)
    lamp("AREA", (1.4, .9, .9), (0, .1, 0), NIGHT, 2.2, .8)
    haze((-1.1, -.7, .0), (1.1, .85, 1.3), .10, .2)
    camera((-.02, -.62, .60), (0, .13, .02), 40, .80, 2.0)


def doorway(singing):
    """Last Sunday: you at the table with your back to us, and the kitchen door."""
    fresh(sky=(.004, .005, .008))
    wall, trim = paint("wall", (.22, .17, .11), .9, grime=.35), paint("trim", (.36, .33, .27), .6, grime=.2)
    box((-4, -4, -.1), (4, 6, 0), paint("floor", (.12, .06, .03), .5, grime=.4))
    box((-4, 2.0, 0), (-.05, 2.15, 2.8), wall); box((.95, 2.0, 0), (4, 2.15, 2.8), wall); box((-.05, 2.0, 2.05), (.95, 2.15, 2.8), wall)
    for x in (-.05, .95): box((x - .05, 1.96, 0), (x + .05, 2.17, 2.10), trim)
    box((-.10, 1.96, 2.02), (1.0, 2.17, 2.12), trim)
    # The hall behind: a warm lamp out of sight, coats on hooks.
    box((-1.5, 4.4, 0), (2.5, 4.5, 2.8), paint("hall", (.40, .30, .18), .9, grime=.25)); box((-1.6, 2.1, 0), (-1.5, 4.5, 2.8), wall); box((2.5, 2.1, 0), (2.6, 4.5, 2.8), wall)
    lamp("AREA", (1.7, 3.6, 2.3), (.45, 2.6, 1.0), (1, .66, .34), 95, .5)
    lamp("AREA", (.45, 4.2, 2.5), (.45, 1.0, .8), (1, .70, .40), 60, .6)
    if singing:
        _, _, rig = juno((.47, 2.32, 0), .16, "juno_library.glb", (.28, .22, .12))
        nod(rig, "head", (0, 1, 0), 9); nod(rig, "head", (1, 0, 0), 6)
    # You.
    _, _, rig = you((-.52, .02, -.40), math.pi - .10)
    nod(rig, "neck_01", (1, 0, 0), -14); nod(rig, "head", (1, 0, 0), -16)
    box((-1.6, .32, .70), (.7, 1.25, .74), paint("table", (.20, .10, .04), .4, grime=.3))
    paper = paint("paper", (.70, .66, .56), .9); random.seed(3)
    for i in range(12): sheet((random.uniform(-1.05, .30), random.uniform(.50, 1.05), .742 + i * .0014), random.uniform(-.7, .7), paper)
    lamp("SPOT", (-.75, .95, 2.15), (-.45, .62, .7), TUNGSTEN, 60, .07, 74, .6)
    haze((-3.9, -3.9, .01), (3.9, 1.95, 2.79), .05, .3); haze((-1.45, 2.2, .01), (2.45, 4.35, 2.79), .06, .3)
    camera((-.98, -1.62, 1.28), (.12, 1.9, 1.18), 36, 4.05 if singing else 4.0, 1.8)


def sunday(): doorway(True)
def gone(): doorway(False)


def drawer():
    """Mrs. Adeyemi's kitchen drawer: every payment Juno made, and the show's."""
    fresh()
    wood, dark = paint("wood", (.24, .13, .06), .5, grime=.4), paint("inside", (.12, .065, .03), .7, grime=.4)
    box((-.46, -.34, -.02), (.46, .36, 0), dark)
    for a, b in (((-.48, -.36), (-.46, .38)), ((.46, -.36), (.48, .38)), ((-.48, .36), (.48, .38))): box((*a, -.02), (*b, .12), wood)
    box((-.50, -.39, -.03), (.50, -.36, .14), wood)
    paper, ink = paint("paper", (.68, .62, .48), .9), paint("ink", (.03, .035, .06), .8)
    random.seed(5)
    # Little brown envelopes, one a week, in her writing.
    brown = paint("brown", (.34, .20, .09), .9)
    for i in range(26):
        at = Vector((-.34 + .052 * (i % 7) + random.uniform(-.012, .012), .20 - .10 * (i // 7) + random.uniform(-.012, .012), .004 + .003 * i)); turn = random.uniform(-.25, .25)
        sheet(at, turn, brown, (.10, .15))
        write(f"week {i + 5}", at + Vector((0, .035, .0016)), .016, ink, (0, 0, turn))
    # The rent book, open at the last line.
    book = Vector((.20, .02, .09)); sheet(book, .06, paper, (.26, .34))
    write("No. 12", book + Vector((-.055, .135, .0015)), .024, ink, (0, 0, .06))
    for k in range(9):
        r = box((-.115, -.0008, 0), (.115, .0008, .0003), ink); r.location = book + Vector((0, .105 - k * .026, .0014)); r.rotation_euler = (0, 0, .06)
        write(f"month {k + 1}", book + Vector((-.055, .115 - k * .026, .0016)), .0145, ink, (0, 0, .06))
        write("paid", book + Vector((.062, .121 - k * .026, .0016)), .0165, paint("blue", (.05, .10, .30), .8), (0, 0, .10))
    # Her pass from the library.
    white, green = paint("card", (.72, .72, .68), .35), paint("green", (.03, .17, .11), .5)
    tag = Vector((-.12, -.23, .098)); sheet(tag, -.22, white, (.125, .080)); sheet(tag + Vector((.007, .026, .0012)), -.22, green, (.125, .026))
    write("LIBRARY", tag + Vector((.006, .026, .0028)), .0155, white, (0, 0, -.22)); write("Juno", tag + Vector((-.003, -.010, .0016)), .028, ink, (0, 0, -.22))
    lamp("SPOT", (-.5, .5, 1.1), (.05, 0, 0), (1, .66, .36), 34, .10, 58, .7)
    lamp("AREA", (.9, -.5, .8), (0, 0, 0), NIGHT, 2.4, .7)
    camera((.0, -.60, .66), (.03, -.01, .05), 42, .85, 2.4)


def shoe(at, turn, leather, sole, lace):
    """A worn lace-up, heel at `at`, toe along +y: rings from heel to toe, open at the ankle."""
    #         y     half-width  top   how far the opening cuts in
    rings = [(.000, .024, .072), (.012, .032, .088), (.045, .036, .090), (.085, .036, .082), (.120, .037, .074), (.160, .042, .060), (.200, .046, .050), (.235, .044, .045), (.260, .034, .038), (.276, .016, .028)]
    verts, faces, around = [], [], 14
    for y, half, top in rings:
        for k in range(around + 1):
            a = math.pi * k / around
            verts.append((math.cos(a) * half * (1 if a in (0, math.pi) else min(1, .82 + .3 * abs(math.cos(a)))), y, .012 + top * math.sin(a) ** .62))
    for r in range(len(rings) - 1):
        for k in range(around):
            if r in (1, 2) and 4 <= k <= 9: continue                  # where the foot goes in
            q = r * (around + 1) + k
            faces.append((q, q + 1, q + around + 2, q + around + 1))
    faces += [tuple(range(around, -1, -1)), tuple(range((len(rings) - 1) * (around + 1), len(verts)))]
    mesh = bpy.data.meshes.new("shoe"); mesh.from_pydata(verts, [], faces); mesh.update()
    upper = bpy.data.objects.new("shoe", mesh); bpy.context.collection.objects.link(upper); mesh.materials.append(leather)
    for f in mesh.polygons: f.use_smooth = True
    thick = upper.modifiers.new("t", "SOLIDIFY"); thick.thickness = .004; smooth = upper.modifiers.new("s", "SUBSURF"); smooth.levels = smooth.render_levels = 2
    parts = [upper]
    for grow, z0, z1 in ((1.10, 0, .012), (1.0, .012, .018)):
        outline = [(half * grow, y) for y, half, _ in rings] + [(-half * grow, y) for y, half, _ in reversed(rings)]
        size = len(outline); m = bpy.data.meshes.new("sole")
        m.from_pydata([(x, y, z) for z in (z0, z1) for x, y in outline], [], [tuple(range(size)), tuple(range(size, 2 * size))] + [(k, (k + 1) % size, size + (k + 1) % size, size + k) for k in range(size)])
        o = bpy.data.objects.new("sole", m); bpy.context.collection.objects.link(o); m.materials.append(sole); parts.append(o)
    for k in range(4): parts.append(bar((-.020, .098 + k * .017, .094 - k * .0075), (.020, .103 + k * .017, .094 - k * .0075), .0026, lace))
    for x in (-1, 1): parts.append(bar((0, .098, .096), (x * .030, .085 + .01 * x, .070), .0022, lace))
    spin = Matrix.Translation(at) @ Matrix.Rotation(turn, 4, "Z")
    bpy.context.view_layer.update()
    for o in parts: o.matrix_world = spin @ o.matrix_world


def shoes():
    """The brown front door from inside, and a pair of shoes left ready."""
    fresh(sky=(.003, .004, .006))
    door, wall = paint("door", (.13, .062, .028), .42, grime=.35), paint("wall", (.20, .165, .115), .9, grime=.4)
    box((-3, -4, -.1), (3, 1.5, 0), paint("boards", (.15, .08, .04), .35, grime=.4))
    for i in range(24): box((-3 + i * .25, -4, 0), (-2.994 + i * .25, 1.5, .001), paint("gap", (.02, .012, .008), .9))
    box((-3, 1.5, 0), (-.5, 1.6, 2.8), wall); box((.5, 1.5, 0), (3, 1.6, 2.8), wall); box((-.5, 1.5, 2.1), (.5, 1.6, 2.8), wall)
    box((-.46, 1.52, 0), (.46, 1.57, 1.5), door)
    for x in (-.46, -.03, .40): box((x, 1.52, 1.5), (x + .06, 1.57, 2.06), door)
    box((-.46, 1.52, 2.0), (.46, 1.57, 2.1), door)
    for x in (-.24, .20):
        for z in (.45, 1.10): box((x - .14, 1.505, z - .24), (x + .14, 1.52, z + .24), door)
    pane = glass("pane", (.9, .8, .6), .35)
    box((-.40, 1.535, 1.5), (.40, 1.55, 2.0), pane)
    box((-.12, 1.50, .86), (.12, 1.52, .92), paint("brass", (.55, .36, .12), .3, .9)); ball((.36, 1.47, 1.02), .035, paint("knob", (.55, .36, .12), .25, .9))
    for x in (-.5, .5): box((x - .05, 1.47, 0), (x + .05, 1.6, 2.15), paint("frame", (.34, .31, .25), .6))
    box((-.42, .80, 0), (.42, 1.38, .018), paint("mat", (.12, .085, .045), .98, bump=1))
    leather, sole, lace = paint("leather", (.19, .085, .032), .33, bump=.08, grime=.3), paint("sole", (.03, .022, .016), .8), paint("lace", (.09, .05, .025), .9)
    for side in (-1, 1): shoe((side * .075 - .02, 1.02, .018), side * .05 + .04, leather, sole, lace)  # toes to the door, as if someone had just come in
    lamp("SPOT", (1.5, -.5, 2.5), (0, 1.12, .05), TUNGSTEN, 190, .10, 34, .8); lamp("AREA", (0, 1.44, 1.76), (0, -1, .3), (1, .60, .28), 9, .5)
    lamp("AREA", (-1.6, -1.2, 2.2), (0, 1.1, .1), NIGHT, 7, .9)
    haze((-2.9, -3.9, .01), (2.9, 1.48, 2.79), .06, .45)
    camera((.42, -.24, .36), (-.02, 1.22, .055), 42, 1.42, 2.4)  # the shoes sit high, clear of the subtitle


def empty():
    """The kitchen at the same window as the loading screen, in the morning, with nobody at it."""
    fresh(sky=(.10, .12, .15))
    kitchen_room((-.45, .50))
    lamp("SUN", (0, 0, 0), (-.35, -1, -.42), (1, .70, .38), 14, 1.2)
    lamp("AREA", (0, 3.6, 2.2), (0, 0, 1.0), (.72, .84, 1), 130, 2.2)
    haze((-3.9, -4.9, 0.01), (3.9, 1.9, 2.99), .055, .45)
    camera((0, -4.1, 1.42), (0, 1.3, 1.30), 37, 5.35, 2.2)


def handset(at, turn, lines, lift=1.0):
    """Your phone, lying on something. `lines` are [text, y, size, bright]."""
    before = set(bpy.data.objects)
    case, dark = paint("case", (.012, .012, .014), .25), paint("screen", (.006, .010, .014), .08, glow=1.0)
    box((-.040, -.082, .001), (.040, .082, .010), case); box((-.037, -.078, .010), (.037, .078, .0106), dark)
    for text, y, size, bright in lines: write(text, (0, y, .0112), size, paint("words", (.80, .88, .92), glow=bright), (0, 0, 0), thick=.0001)
    root = bpy.data.objects.new("phone", None); bpy.context.collection.objects.link(root)
    for o in set(bpy.data.objects) - before - {root}: o.parent = root
    root.location, root.rotation_euler, root.scale = at, (0, 0, turn), (lift,) * 3


def ringing():
    """The same kitchen on a night Juno was at work: your phone lit up on the table, and nobody to pick it up."""
    fresh(sky=(.004, .006, .010))
    kitchen_room((-.45, .50)); city()
    handset((.14, -.98, .782), .12, [], 1.25)
    glow = paint("lit", (.62, .84, 1), glow=9); face = box((-.045, -.095, 0), (.045, .095, .001), glow); face.location, face.rotation_euler = (.14, -.98, .797), (0, 0, .12)
    lamp("AREA", (.14, -.98, .83), (.14, -.98, 3), (.50, .78, 1), 7, .14)
    lamp("AREA", (.6, 4.2, 2.6), (0, 0, 1.2), NIGHT, 150, 1.6); lamp("AREA", (-3.4, -3.2, 2.3), (0, -1, .8), (1, .60, .30), 7, .6)
    haze((-3.9, -4.9, 0.01), (3.9, 1.9, 2.99), .040, .3)
    camera((0, -4.1, 1.42), (0, 1.3, 1.30), 37, 3.2, 2.2)


def plates():
    """She put two plates out without thinking. One supper has been eaten."""
    fresh(sky=(.006, .008, .012))
    box((-1.6, -.9, -.04), (1.6, 1.0, 0), paint("table", (.24, .12, .05), .38, grime=.4)); box((-3, 1.0, -1), (3, 1.1, 0), paint("dark", (.02, .015, .01), .9))
    china, well, steel = paint("china", (.66, .64, .58), .22), paint("well", (.56, .54, .48), .26), paint("steel", (.5, .5, .5), .25, 1)
    for x, y in ((-.02, -.14), (.06, .52)):
        disc((x, y, .008), .135, .016, china); disc((x, y, .017), .098, .003, well)
        for side, tines in ((-1, True), (1, False)):
            eaten = y < 0 and tines
            fork = [bar((0, -.10, 0), (0, .02, 0), .005, steel), box((-.010, .02, -.002), (.010, .085, .002), steel)]
            root = bpy.data.objects.new("fork", None); bpy.context.collection.objects.link(root)
            for part in (o for o in fork if o): part.parent = root
            root.location, root.rotation_euler = ((x + .03, y + .01, .028) if eaten else (x + side * .19, y, .006)), (0, 0, .9 if eaten else 0)
    sauce = paint("sauce", (.16, .035, .012), .3)                    # what is left of hers
    random.seed(28)
    for i in range(16): a = random.uniform(0, 6.3); d = random.uniform(.01, .08); ball((-.02 + d * math.cos(a), -.14 + d * math.sin(a), .019), random.uniform(.003, .011), sauce, (1, 1, .22))
    glass = paint("glass", (.30, .34, .36), .08); disc((.24, .06, .055), .032, .11, glass)
    lamp("SPOT", (-.15, .10, 1.5), (0, .12, 0), (1, .70, .38), 46, .10, 62, .7); lamp("AREA", (1.4, 1.2, .8), (0, .2, 0), (.5, .7, 1), 3, .7)
    haze((-1.5, -.85, .0), (1.5, .95, 1.4), .05, .2)
    camera((-.10, -1.02, .62), (.03, .16, .0), 40, 1.30, 2.8)


def alone():
    """The morning of `empty`, from the same place. You are in your chair, and hers is as she left it."""
    fresh(sky=(.10, .12, .15))
    kitchen_room((-.45, .50))
    _, _, rig = you((-.45, -1.62, -.44), math.pi + .06)
    nod(rig, "spine_03", (1, 0, 0), -8); nod(rig, "neck_01", (1, 0, 0), -14); nod(rig, "head", (1, 0, 0), -16)
    handset((-.14, -1.12, .778), .2, [], 1.1)
    lamp("SUN", (0, 0, 0), (-.35, -1, -.42), (1, .70, .38), 14, 1.2)
    lamp("AREA", (0, 3.6, 2.2), (0, 0, 1.0), (.72, .84, 1), 130, 2.2)
    haze((-3.9, -4.9, 0.01), (3.9, 1.9, 2.99), .055, .45)
    camera((0, -4.1, 1.42), (0, 1.3, 1.30), 37, 3.4, 2.2)


def answer():
    """Your phone on the kitchen table, where Juno kept it charged."""
    fresh(sky=(.02, .024, .03))
    wood = paint("table", (.20, .10, .04), .38, grime=.4); box((-1.2, -.8, -.04), (1.2, .9, 0), wood)
    handset((0, 0, 0), -.14, [("Juno", .050, .0150, .9), ("19 new messages", .026, .0082, .8), ("Week 3", -.004, .0062, .5), ("Week 5", -.018, .0062, .5), ("Week 6", -.032, .0062, .5), ("Week 8", -.046, .0062, .5), ("Week 9", -.060, .0062, .5)])
    wire = paint("wire", (.55, .53, .48), .5); last = Vector((.012, -.083, .005))
    for k in range(1, 15):  # still plugged in
        now = Vector((.012 + .010 * k + .035 * math.sin(k * .55), -.083 - .016 * k, .004)); bar(last, now, .0022, wire); last = now
    china = paint("china", (.62, .60, .54), .25); disc((-.26, .17, .009), .13, .018, china); disc((-.26, .17, .019), .095, .002, paint("well", (.55, .53, .47), .3))
    paper = paint("paper", (.70, .66, .56), .9); sheet((.22, .16, .001), .4, paper); sheet((.27, .10, .003), -.2, paper)
    lamp("SPOT", (-.9, 1.2, .8), (0, 0, 0), (1, .70, .40), 34, .12, 50, .7); lamp("AREA", (.9, .5, .9), (0, 0, 0), (.62, .80, 1), 9, .7)
    haze((-1.1, -.7, .0), (1.1, .85, 1.3), .06, .2)
    camera((.02, -.26, .27), (.0, .012, .0), 44, .37, 3.2)


def calendar():
    """The year on the kitchen wall. She crossed off every week she had, and wrote something in the last square."""
    fresh(sky=(.02, .024, .03))
    box((-2, 0, -2), (2, .1, 2), paint("wall", (.26, .21, .14), .9, bump=.15, grime=.35))
    page, line, pen = paint("page", (.66, .62, .51), .9, grime=.1), paint("line", (.20, .19, .17), .9), paint("pen", (.035, .07, .24), .8)
    box((-.46, -.006, -.23), (.46, 0, .25), page); bar((0, -.012, .238), (0, .0, .238), .007, paint("pin", (.55, .36, .12), .3, .9))
    write("52 weeks", (0, -.007, .205), .038, line, thick=.0004)
    random.seed(33); w, h = .066, .092; x0, z0 = -.429, .170
    for r in range(5): box((x0, -.0072, z0 - r * h - .0006), (x0 + 13 * w, -.006, z0 - r * h + .0006), line)
    for c in range(14): box((x0 + c * w - .0006, -.0072, z0 - 4 * h), (x0 + c * w + .0006, -.006, z0), line)
    stroke = lambda a, b, thick=.0016: bar((a[0], -.0078, a[1]), (b[0], -.0078, b[1]), thick, pen)
    for i in range(52):
        cx, cz = x0 + (i % 13 + .5) * w, z0 - (i // 13 + .5) * h
        write(str(i + 1), (cx - .019, -.0072, cz + .033), .0155, line, thick=.0003)
        if i < 32:
            j = lambda: random.uniform(-.005, .005)
            stroke((cx - .023 + j(), cz + .020 + j()), (cx + .023 + j(), cz - .034 + j())); stroke((cx + .023 + j(), cz + .020 + j()), (cx - .023 + j(), cz - .034 + j()))
    cx, cz = x0 + 12.5 * w, z0 - 3.5 * h
    write("home", (cx, -.0078, cz - .006), .0225, pen, thick=.0006)
    ring = [(cx + .036 * math.cos(a) * (1 + .05 * math.sin(3 * a)), cz - .006 + .030 * math.sin(a)) for a in [k * math.tau / 26 for k in range(29)]]
    for a, b in zip(ring, ring[1:]): stroke(a, b, .0013)
    lamp("SPOT", (-1.5, -1.3, .9), (0, 0, -.02), (1, .70, .40), 110, .10, 40, .7); lamp("AREA", (1.2, -1.2, .4), (0, 0, 0), (.62, .80, 1), 9, .7)
    camera((.10, -1.22, .02), (.01, 0, .005), 44, 1.22, 2.8)


def supper():
    """The same kitchen, the night you both got home."""
    fresh(sky=(.004, .006, .010))
    kitchen_room((-.45,))
    seat = paint("chair", (.20, .10, .05), .5)
    _, _, rig = juno((.36, -.06, -.42), .30, legs=False)
    nod(rig, "head", (0, 1, 0), -8); nod(rig, "head", (0, 0, 1), -10); nod(rig, "head", (1, 0, 0), 10)
    _, _, rig = you((-.45, -1.62, -.44), math.pi - .25)
    nod(rig, "head", (0, 0, 1), -12)
    disc((.36, -.72, .77), .13, .018, paint("china", (.75, .72, .64), .2))
    for x in (.36, -.45): ball((x, -.74, .80), .075, paint("rice", (.70, .60, .40), .8), (1, 1, .34))
    lamp("AREA", (.05, -.8, 2.35), (.05, -.8, 0), TUNGSTEN, 34, .24)
    ball((.05, -.8, 2.32), .055, paint("bulb", (1, .60, .26), glow=26)); bar((.05, -.8, 2.38), (.05, -.8, 3), .008, seat)
    lamp("AREA", (-1.6, -2.4, 1.9), (.36, -.1, 1.0), (1, .62, .32), 16, .7)
    lamp("AREA", (.6, 4.2, 2.6), (0, 0, 1.2), NIGHT, 120, 1.6)
    city()
    haze((-3.9, -4.9, 0.01), (3.9, 1.9, 2.99), .030, .2)
    camera((-.05, -3.6, 1.36), (.0, .6, 1.10), 41, 3.5, 1.8)


# ── The number 40 ──────────────────────────────────────────────────────────
def street(low=-.02):
    road = paint("road", (.022, .023, .026), .16, bump=.12, grime=.3)
    box((-40, -8, low - .2), (40, 7.4, low), road)
    box((-40, 7.4, low - .2), (40, 14, .12), paint("kerb", (.12, .115, .11), .5, bump=.2, grime=.4))
    random.seed(21)
    front = paint("front", (.06, .05, .045), .9, grime=.4)
    for i in range(14):
        x, tall = -42 + i * 6.2, random.uniform(8, 15)
        box((x, 14, 0), (x + 6.1, 20, tall), front)
        for k in range(18):
            wx, wz = x + .8 + (k % 4) * 1.35, 1.6 + (k // 4) * 2.4
            if wz < tall - 1.4 and random.random() < .30: box((wx, 13.96, wz), (wx + .8, 14.0, wz + 1.3), paint("lit", random.choice([(1, .55, .22), (1, .66, .34), (.55, .75, 1)]), glow=random.uniform(.5, 2.2)))


def rain(low, high, count, seed=2):
    drop = paint("rain", (.55, .65, .75), .1, glow=.30); random.seed(seed)
    for _ in range(count):
        at = Vector([random.uniform(a, b) for a, b in zip(low, high)]); bar(at, at + Vector((.02, 0, random.uniform(.12, .30))), .0016, drop)


def double_decker(at, turn=0.0):
    """The number 40, front towards -y before `turn`. Returns where its headlamps are."""
    before = set(bpy.data.objects)
    body, cream = paint("bus", (.035, .13, .12), .3, .2, grime=.25), paint("cream", (.42, .38, .28), .4)
    black, lit = paint("tyre", (.012, .012, .012), .8), paint("saloon", (1, .66, .30), glow=1.5)
    box((-1.25, 0, .35), (1.25, 9.5, 4.3), body); box((-1.27, -.02, 2.15), (1.27, 9.52, 2.40), cream)
    box((-1.12, -.03, 1.15), (1.12, 0, 2.08), lit); box((-1.12, -.03, 2.75), (1.12, 0, 3.85), lit)
    for x in (-1.12, 0, 1.08): box((x - .04, -.05, 1.15), (x + .08, -.02, 2.08), body); box((x - .04, -.05, 2.75), (x + .08, -.02, 3.85), body)
    for s in (-1, 1):
        for i in range(7):
            for z in (1.25, 2.75): box((s * 1.26 - .02, .5 + i * 1.28, z), (s * 1.26 + .02, 1.55 + i * 1.28, z + .92), lit)
        for y in (1.7, 7.4): wheel = disc((s * 1.12, y, .5), .5, .3, black); wheel.rotation_euler = (0, math.pi / 2, 0)
    box((-.55, -.06, 2.42), (.55, -.01, 2.74), paint("blind", (.01, .01, .01), .6))
    write("40", (0, -.07, 2.58), .30, paint("number", (1, .70, .20), glow=9))
    for s in (-1, 1): box((s * .85 - .17, -.05, .62), (s * .85 + .17, 0, .84), paint("lens", (1, .88, .66), glow=26))
    root = bpy.data.objects.new("bus", None); bpy.context.collection.objects.link(root)
    for o in set(bpy.data.objects) - before - {root}: o.parent = root
    root.location, root.rotation_euler = at, (0, 0, turn)
    bpy.context.view_layer.update()
    return [root.matrix_world @ Vector((s * .85, -.1, .73)) for s in (-1, 1)]


def beams(eyes, toward, power, spread=60):
    for eye in eyes: lamp("SPOT", eye, eye + Vector(toward), (1, .86, .64), power, .10, spread, .6)


def bus():
    """The night you left: the last number 40, crossing the wet street."""
    fresh(sky=(.006, .009, .016)); street()
    eyes = double_decker((-3.2, 4.6, 0), -math.pi / 2 + .02)   # drives left
    beams(eyes, (-10, 0, -1.0), 2600)
    # One passenger, by the window.
    _, meshes, rig = you((-.86, 3.17, .20), -math.pi / 2, working=True)
    nod(rig, "neck_01", (1, 0, 0), -10); nod(rig, "head", (1, 0, 0), -14)
    box((-1.6, 2.92, .35), (-.1, 2.96, 1.27), paint("panel", (.035, .13, .12), .3, .2, grime=.25))
    write("40", (-2.75, 3.30, 2.60), .42, paint("side", (1, .70, .20), glow=7))
    for x in (-14, 9): bar((x, 8.4, 0), (x, 8.4, 6.2), .07, paint("post", (.05, .05, .05), .5)); ball((x, 7.6, 6.2), .16, paint("sodium", (1, .50, .14), glow=60)); lamp("SPOT", (x, 7.6, 6.1), (x, 6, 0), (1, .52, .18), 1500, .2, 100, .8)
    lamp("AREA", (0, -10, 9), (0, 4, 1), NIGHT, 260, 5)
    rain((-7, -5.5, 0), (7, 2.5, 5), 420)
    haze((-39, -14, 0), (39, 13.9, 12), .012, .4)
    camera((.3, -8.6, 1.05), (-.5, 4, 2.0), 31, 11.5, 2.0)


def kerb_at(distance, flood):
    """The stop outside the library, after ten. The red coat is Juno."""
    fresh(sky=(.005, .008, .015))
    box((-6, -30, -.2), (0, 90, .14), paint("pavement", (.10, .10, .10), .42, bump=.15, grime=.5))
    box((-.16, -30, -.2), (0, 90, .16), paint("edge", (.20, .195, .185), .4, grime=.4))
    box((0, -30, -.3), (12, 90, 0), paint("road", (.022, .023, .026), .14, bump=.10, grime=.3))
    front = paint("front", (.05, .045, .04), .9, grime=.4); random.seed(6)
    box((-12, -30, 0), (-6, 90, 9), front); box((12, -30, 0), (18, 90, 11), front)
    for i in range(16):
        y = -2 + i * 5.5
        if random.random() < .5: box((11.96, y, 3), (12, y + 1, 4.4), paint("lit", (1, .60, .26), glow=1.4))
        if i > 3 and random.random() < .5: box((-6, y, 3), (-5.96, y + 1, 4.4), paint("lit", (1, .60, .26), glow=1.4))
    pole = paint("pole", (.08, .08, .08), .4, .7)
    bar((-.55, 3.4, .1), (-.55, 3.4, 2.7), .035, pole); box((-.78, 3.37, 2.25), (-.32, 3.42, 2.72), paint("flag", (.05, .17, .16), .4)); write("40", (-.55, 3.36, 2.48), .26, paint("figure", (.8, .76, .62), .5))
    for y in (9, 30, 52): bar((-.6, y, 0), (-.6, y, 6), .06, pole); ball((.3, y, 6), .13, paint("sodium", (1, .50, .14), glow=60)); lamp("SPOT", (.3, y, 5.9), (.2, y - .5, 0), (1, .52, .18), 1100, .2, 95, .8)
    lamp("SPOT", (-1.6, -2.2, 5.6), (-.2, 2.2, .6), (1, .55, .22), 620, .22, 62, .7)
    _, _, rig = juno((-.30, 2.0, .14), math.pi + .12)
    nod(rig, "neck_01", (1, 0, 0), -10); nod(rig, "head", (1, 0, 0), -20); nod(rig, "spine_03", (1, 0, 0), -7)  # asleep on her feet
    bag = paint("bag", (.05, .06, .05), .8); box((-.16, 1.76, .50), (-.04, 2.10, .80), bag); bar((-.10, 1.93, .80), (-.10, 1.95, .93), .012, bag)
    for s in (-1, 1): ball((-.30 + s * .09, 2.05, .18), .055, paint("boot", (.02, .02, .02), .5), (.9, 1.7, .8))
    eyes = double_decker((1.75, distance, 0), .0)
    beams(eyes, (-.35, -8, -.3), 1500 if flood else 2400, 70)
    if flood: lamp("AREA", (1.4, distance - 1.0, 1.6), (-.3, 0, 1.2), (1, .88, .68), 420, 1.6)
    rain((-2.6, -2.2, 0), (3.4, 6, 4), 260)
    haze((-5.9, -29, 0), (11.9, 89, 10), .020 if not flood else .020, .62)
    camera((-.85, -2.6, 1.28), (.12, 3.2, 1.30), 38, 4.7, 2.2)


def kerb(): kerb_at(44, False)
def lights(): kerb_at(8.5, True)


def library():
    """The late shift: rows of dark shelves, one lamp, and Juno asleep on her hand."""
    fresh(sky=(.002, .003, .005))
    wood = paint("wood", (.12, .06, .03), .45, grime=.3)
    box((-4, -2, -.1), (4, 12, 0), paint("floor", (.10, .055, .03), .22, grime=.3)); box((-4, 11.9, 0), (4, 12, 4), wood)
    random.seed(12)
    spines = [paint(f"spine{i}", c, .7) for i, c in enumerate(((.10, .055, .03), (.04, .075, .07), (.13, .10, .05), (.035, .045, .075), (.16, .14, .10), (.06, .035, .03)))]
    for s in (-1, 1):
        for row in range(3):
            y0 = .2 + row * 2.6
            x0, x1 = sorted((s * 1.15, s * 1.55))
            for z in (0, .5, 1.0, 1.5, 2.0, 2.5): box((x0, y0, z), (x1, y0 + 2.2, z + .035), wood)
            for y in (y0, y0 + 2.2): box((x0, y - .02, 0), (x1, y + .02, 2.55), wood)
            for z in (.035, .535, 1.035, 1.535, 2.035):
                y = y0 + .04
                while y < y0 + 2.1:
                    w, tall = random.uniform(.018, .05), random.uniform(.24, .40)
                    if random.random() < .93: box((x0 + .03, y, z), (x1 - .02, y + w, z + tall), random.choice(spines))
                    y += w + .002
    box((-.95, 8.6, .70), (.95, 9.3, .75), wood); box((-.9, 8.62, 0), (.9, 8.66, .70), wood)
    _, _, rig = juno((.05, 9.52, -.40), .10, "juno_library.glb", (.05, .15, .11), legs=False)
    nod(rig, "spine_03", (1, 0, 0), 16); nod(rig, "neck_01", (1, 0, 0), 16); nod(rig, "head", (1, 0, 0), 20); nod(rig, "head", (0, 1, 0), 12)
    for i in range(7): box((-.72, 8.78, .75 + i * .045), (-.44, 9.10, .79 + i * .045), random.choice(spines))
    # One reading lamp with a green shade.
    brass, shade = paint("brass", (.5, .34, .12), .3, .9), paint("shade", (.02, .20, .11), .25, glow=.5)
    bar((.52, 8.95, .75), (.52, 8.95, 1.12), .012, brass); box((.36, 8.88, 1.10), (.68, 9.02, 1.18), shade)
    lamp("SPOT", (.50, 8.95, 1.09), (.22, 9.05, .7), (1, .72, .38), 34, .06, 150, .5); lamp("AREA", (.40, 8.86, 1.0), (.05, 9.4, 1.1), (1, .70, .36), 5, .15)
    lamp("SPOT", (.1, 11.6, 3.7), (0, 9.3, .9), NIGHT, 260, .3, 50, .8)
    lamp("AREA", (0, 5, 3.6), (0, 5, 0), NIGHT, 10, 1.4)
    haze((-3.9, -1.9, .01), (3.9, 11.8, 3.9), .040, .4)
    camera((.0, -.6, 1.18), (.0, 9, 1.02), 46, 9.9, 1.6)


# ── The show ───────────────────────────────────────────────────────────────
def phone():
    """Your phone, left on the seat of the bus."""
    fresh(sky=(.004, .006, .010))
    cloth = paint("cloth", (.035, .07, .085), .95, bump=.6, grime=.3); box((-.9, -.5, -.1), (.9, .7, 0), cloth); box((-.9, .55, -.1), (.9, .75, .7), cloth)
    for i in range(40):
        for k in range(10): ball((-.85 + i * .045, -.45 + k * .11 + .05 * (i % 2), .0005), .008, paint("dot", (.30, .19, .07), .95), (1, 1, .12))
    case, dark = paint("case", (.012, .012, .014), .25), paint("screen", (.006, .010, .014), .08, glow=1.0)
    before = set(bpy.data.objects)
    box((-.040, -.082, .001), (.040, .082, .010), case); box((-.037, -.078, .010), (.037, .078, .0106), dark)
    words, faint, warn = paint("words", (.80, .88, .92), glow=3.2), paint("faint", (.30, .50, .58), glow=1.6), paint("warn", (1, .62, .20), glow=4.5)
    flat = lambda text, y, size, m: write(text, (0, y, .0112), size, m, (0, 0, 0), thick=.0001)
    flat("Juno", .050, .0150, words); flat("Voice message  0:43", .032, .0066, faint)
    random.seed(9)
    for i in range(27): h = random.uniform(.002, .013) * (1 if i < 23 else .25); box((-.030 + i * .0023, .010 - h, .0106), (-.0289 + i * .0023, .010 + h, .0111), faint)
    flat("Not sent", -.030, .0150, warn)
    root = bpy.data.objects.new("phone", None); bpy.context.collection.objects.link(root)
    for o in set(bpy.data.objects) - before - {root}: o.parent = root
    root.rotation_euler = (0, 0, -.20)
    lamp("AREA", (0, 0, .10), (0, .2, 0), (.42, .72, .85), .10, .06)
    lamp("SPOT", (1.4, .2, .9), (0, 0, 0), (1, .52, .20), 26, .08, 34, .6); lamp("AREA", (-.9, -.4, .9), (0, 0, 0), NIGHT, 1.3, .5)
    camera((.03, -.23, .185), (.0, .008, .0), 44, .29, 3.2)


def studio():
    """Fifty-two weeks of this: you, very small, and a wall of lamps."""
    fresh()
    box((-14, -8, -.2), (14, 16, 0), paint("stage", (.05, .05, .052), .12, bump=.03))
    player((0, 3.2, 0), 0)                                    # facing us, against the light
    glow = paint("tungsten", (1, .74, .42), glow=34); rig_ = paint("truss", (.03, .03, .03), .5, .8)
    for row in range(4):
        z = 1.7 + row * 1.5
        bar((-9, 10, z), (9, 10, z), .05, rig_)
        for i in range(13):
            if row == 0 and abs(i - 6) < 2: continue
            ball((-9 + i * 1.5, 9.8, z), .22, glow)
    for x in (-6, -3, 0, 3, 6): lamp("SPOT", (x, 9.4, 6.4), (x * .15, 2.0, .6), (1, .78, .50), 2000, .3, 34, .5)
    lamp("AREA", (-3.5, -4, 4), (0, 3, 1), NIGHT, 60, 2)
    # The front rows, on their feet.
    crowd = paint("crowd", (.008, .008, .010), .95); random.seed(14)
    for i in range(26):
        x, y, z = -5.2 + i * .42 + random.uniform(-.1, .1), -3.6 + .75 * (i % 2), random.uniform(.25, .55)
        ball((x, y, z + .28), .125, crowd, (1, 1, 1.2)); ball((x, y, z - .15), .27, crowd, (1, .6, 1))
        if i % 4 == 0 and abs(x) > 1.0: bar((x + .2, y, z), (x + .28, y, z + .85), .045, crowd); ball((x + .28, y, z + .90), .06, crowd)
    haze((-13.9, -7.9, .01), (13.9, 15.9, 11), .011, .55)
    camera((0, -7.2, 1.25), (0, 4, 2.2), 32, 10.4, 2.8)


def cheering():
    """What plays on the big screen: a full house on its feet. Rendered small first, then used as a picture."""
    fresh(sky=(.02, .012, .006))
    random.seed(40)
    cloths = [paint(f"cloth{i}", c, .9) for i, c in enumerate(((.10, .11, .15), (.22, .17, .10), (.07, .12, .11), (.26, .24, .20), (.13, .09, .07), (.18, .20, .24)))]
    skins = [paint(f"skin{i}", c, .7) for i, c in enumerate(((.42, .24, .15), (.20, .105, .06), (.50, .32, .22), (.11, .06, .04)))]
    hairs = [paint(f"hair{i}", c, .8) for i, c in enumerate(((.02, .014, .01), (.09, .05, .02), (.22, .20, .18)))]
    for row in range(7):
        for i in range(17):
            x, y, z = (i - 8) * .62 + .3 * (row % 2) + random.uniform(-.09, .09), row * .85, row * .42 + random.uniform(-.06, .10)
            cloth, skin = random.choice(cloths), random.choice(skins)
            ball((x, y, z + .30), .26, cloth, (1, .62, 1.35)); ball((x, y - .02, z + .82), .125, skin, (.88, .95, 1.15)); ball((x, y + .035, z + .87), .130, random.choice(hairs), (.95, .95, 1.05))
            for side in (-1, 1):
                if random.random() < .72:
                    elbow = Vector((x + side * random.uniform(.30, .40), y - .06, z + random.uniform(.66, .90))); hand = elbow + Vector((side * random.uniform(-.16, .06), -.05, random.uniform(.26, .36)))
                    bar((x + side * .20, y, z + .55), elbow, .055, cloth); bar(elbow, hand, .040, skin); ball(hand, .062, skin)
    lamp("SPOT", (-5, -7, 7), (0, 2, 1), (1, .76, .50), 5200, .4, 70, .8); lamp("SPOT", (6, -6, 5), (0, 2, 1), (1, .62, .34), 2600, .4, 70, .8); lamp("AREA", (0, 8, 7), (0, 2, 1), (.6, .8, 1), 500, 3)
    camera((0, -6.2, 2.4), (0, 2.4, 1.75), 40)
    scene = bpy.context.scene
    scene.cycles.samples, (scene.render.resolution_x, scene.render.resolution_y) = 24, (640, 270)
    scene.render.filepath = str(WORK / "cheering.exr"); bpy.ops.render.render(write_still=True)


def house(on):
    """You have won, and this is what was behind the lamps: empty seats, and the crowd on a screen."""
    if not (WORK / "cheering.exr").exists(): cheering()
    fresh()
    box((-14, -8, -.2), (14, 4.2, 0), paint("stage", (.05, .05, .052), .16, bump=.03)); box((-14, 4.2, -.8), (14, 24, -.7), paint("floor", (.03, .03, .03), .8))
    box((-14, 20, -1), (14, 20.2, 12), paint("back", (.03, .03, .034), .9))
    player((0, 1.2, 0), math.pi, look_up=0 if on else 8)
    cloth, back = paint("seat", (.09, .13, .15), .85, grime=.3), paint("back", (.06, .085, .10), .8, grime=.2)
    lid = box((-.27, -.05, 0), (.27, .05, .44), cloth); lid.location, lid.rotation_euler = (0, .10, .56), (-.12, 0, 0)
    seat = [box((-.28, .22, .32), (.28, .32, 1.02), back), lid, box((-.33, -.10, 0), (-.29, .28, .66), back)]
    again = lambda thing: bpy.context.collection.objects.link(copy := thing.copy()) or copy  # hundreds made one by one take minutes
    for row in range(7):
        y, z = 6.2 + row * 1.35, -.70 + row * .34
        box((-12, y - .55, -.8), (12, y + .80, z), paint("step", (.05, .05, .052), .9))
        for i in range(27):
            if abs(i - 13) < 1: continue                             # the aisle
            for part in seat: again(part).location += Vector(((i - 13) * .72, y, z))
    for part in seat: part.location.z -= 50
    # The screen.
    picture = bpy.data.materials.new("picture"); picture.use_nodes = True
    nodes, links = picture.node_tree.nodes, picture.node_tree.links
    surface = next(n for n in nodes if n.type == "BSDF_PRINCIPLED"); surface.inputs["Base Color"].default_value = (.01, .01, .012, 1); surface.inputs["Roughness"].default_value = 1; surface.inputs["Specular IOR Level"].default_value = 0
    if on:
        image = nodes.new("ShaderNodeTexImage"); image.image = bpy.data.images.load(str(WORK / "cheering.exr")); image.interpolation = "Closest"
        image.image.scale(232, 98)                                   # a wall of lamps, not a window
        links.new(image.outputs["Color"], surface.inputs["Emission Color"]); surface.inputs["Emission Strength"].default_value = .62
    bpy.ops.mesh.primitive_plane_add(size=1, location=(0, 19.8, 6.0), rotation=(math.pi / 2, 0, 0)); wall = bpy.context.object; wall.scale = (14.2, 6.0, 1); wall.data.materials.append(picture)
    for a, b in (((-7.3, 2.85), (7.3, 3.0)), ((-7.3, 9.0), (7.3, 9.15)), ((-7.3, 2.85), (-7.1, 9.15)), ((7.1, 2.85), (7.3, 9.15))): box((a[0], 19.6, a[1]), (b[0], 19.85, b[1]), paint("edge", (.02, .02, .02), .5))
    # Paper from the roof: in the air while it is a party, then only on the floor.
    random.seed(52); bits = [box((-.035, -.018, 0), (.035, .018, .002), paint(f"bit{i}", c, .6)) for i, c in enumerate(((.62, .52, .28), (.60, .60, .56), (.16, .34, .38)))]
    for i in range(520 if on else 620):
        fallen = i > 260 or not on
        at = (random.gauss(0, 3.2), random.uniform(-3.5, 4.0), .006) if fallen else (random.uniform(-5, 5), random.uniform(-2.5, 7), random.uniform(.3, 5))
        bit = again(random.choice(bits)); bit.location, bit.rotation_euler = at, (0, 0, random.uniform(0, 6)) if fallen else tuple(random.uniform(0, 6) for _ in range(3))
    if on:
        lamp("AREA", (0, 19.0, 6.0), (0, 0, .5), (1, .74, .48), 1500, 6); lamp("AREA", (0, 3, 9.5), (0, 11, 0), (1, .72, .46), 3000, 5)
        for x in (-5, 5): lamp("SPOT", (x, -5, 8), (0, 1.4, .6), (1, .80, .54), 1500, .3, 26, .6)
    else:
        lamp("SPOT", (.8, 2.6, 9), (0, 1.2, 0), (.78, .90, 1), 2600, .12, 30, .5); lamp("AREA", (0, 5, 10), (0, 11, 0), (.62, .84, 1), 3000, 5)
    camera((0, -5.4, 1.15), (0, 8, 2.75), 30, 6.6, 2.8)


def crowd(): house(True)
def crowd_off(): house(False)


def frozen():
    """Between shows: the cold store under the studio, a cell to each player."""
    fresh(sky=(.001, .002, .003))
    box((-9, -8, -.2), (9, 16, 0), paint("floor", (.05, .055, .06), .16, bump=.05, grime=.3))
    steel, ice, frost = paint("steel", (.14, .16, .17), .35, .9, grime=.4), glass("ice", (.80, .94, 1), .16), paint("frost", (.70, .82, .88), .95, bump=.8)
    tube = paint("tube", (.62, .88, 1), glow=5)
    def cell(x, y, full):
        w, d = .52, .46
        box((x - w - .08, y - d - .08, 0), (x + w + .08, y + d + .08, .16), steel); box((x - w - .08, y - d - .08, 2.35), (x + w + .08, y + d + .08, 2.62), steel)
        for s in (-1, 1):
            for t in (-1, 1): box((x + s * w - .03, y + t * d - .03, .16), (x + s * w + .03, y + t * d + .03, 2.35), steel)
        box((x - w, y - d - .012, .16), (x + w, y - d, 2.35), ice)
        box((x - .34, y - .05, 2.30), (x + .34, y + .05, 2.345), tube)
        lamp("AREA", (x, y, 2.28), (x, y, 0), (.62, .88, 1), 34 if full else 7, .5)
        random.seed(int(x * 10 + y * 100))
        for _ in range(60):  # rime along the sill
            fx = random.uniform(-w, w)
            ball((x + fx, y - d - .02, .18 + random.random() ** 4 * .30), random.uniform(.008, .028), frost, (1, .4, 1))
    cell(0, 2.4, True); player((0, 2.4, .16), 0, look_up=6)
    for i in range(1, 4):
        for s in (-1, 1): cell(s * (1.7 + .0 * i) * i, 2.4 + 1.1 * i, False)
    lamp("AREA", (0, 5.5, 2.9), (0, 2.4, 1.2), (.50, .82, 1), 70, 1.0)
    haze((-8.9, -7.9, .01), (8.9, 15.9, 4), .060, .3, (.8, .93, 1))
    camera((0, -1.7, 1.30), (0, 2.4, 1.32), 36, 3.75, 2.2)


shoot(dict(table=table, sunday=sunday, gone=gone, bus=bus, phone=phone, studio=studio, frozen=frozen, library=library,
           kerb=kerb, lights=lights, drawer=drawer, shoes=shoes, empty=empty, supper=supper,
           crowd=crowd, crowd_off=crowd_off, calendar=calendar, answer=answer, ringing=ringing, plates=plates, alone=alone), (1024, 576), 48)
