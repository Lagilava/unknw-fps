#!/usr/bin/env python3
"""Renders the cutaway shots of the story scenes in Blender: what the first and last scenes show besides a face.

  node src/scripts/unpack-glbs.mjs /tmp/story assets/Pete.glb assets/models/player-pack.glb assets/models/story/*.glb
  python3 src/scripts/build-story-shots.py /tmp/story [--only table,sunday,...] [--draft]
  python3 src/scripts/print-story-shots.py /tmp/story

Needs `pip install bpy`. The kit (lamps, people, the kitchen) is shot_kit.py, shared with the loading screen. A shot is
graded and aged by the FILM pass of modules/story_stage.ts, not here, so it sits in the same print as the acting.
Juno's coat is the one strong red anywhere: keep other reds out."""
import math, random, subprocess
from pathlib import Path
import bpy
from mathutils import Matrix, Vector
from shot_kit import *

HERE = Path(__file__).resolve().parents[2]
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


def sunday():
    """Last Sunday: you at the table with your back to us, and the kitchen door. She sings in it, is told to stop, and goes."""
    fresh(sky=(.004, .005, .008))
    wall, trim = paint("wall", (.22, .17, .11), .9, grime=.35), paint("trim", (.36, .33, .27), .6, grime=.2)
    box((-4, -4, -.1), (4, 6, 0), paint("floor", (.12, .06, .03), .5, grime=.4))
    box((-4, 2.0, 0), (-.05, 2.15, 2.8), wall); box((.95, 2.0, 0), (4, 2.15, 2.8), wall); box((-.05, 2.0, 2.05), (.95, 2.15, 2.8), wall)
    for x in (-.05, .95): box((x - .05, 1.96, 0), (x + .05, 2.17, 2.10), trim)
    box((-.10, 1.96, 2.02), (1.0, 2.17, 2.12), trim)
    box((-1.5, 4.4, 0), (2.5, 4.5, 2.8), paint("hall", (.40, .30, .18), .9, grime=.25)); box((-1.6, 2.1, 0), (-1.5, 4.5, 2.8), wall); box((2.5, 2.1, 0), (2.6, 4.5, 2.8), wall)
    lamp("AREA", (1.7, 3.6, 2.3), (.45, 2.6, 1.0), (1, .66, .34), 95, .5)
    lamp("AREA", (.45, 4.2, 2.5), (.45, 1.0, .8), (1, .70, .40), 60, .6); lamp("AREA", (.2, .9, 2.2), (.45, 2.3, 1.4), (1, .62, .32), 14, .4)
    person("juno_library", (.45, 2.34, 1.50), .30, "still", coat=(.28, .22, .12), look=(-.25, .10, .10))
    person("you_21", (-.52, .06, 1.13), math.pi - .10, "lap", plain=True, look=(0, .22, 0))
    box((-1.6, .32, .70), (.7, 1.25, .74), paint("table", (.20, .10, .04), .4, grime=.3))
    paper = paint("paper", (.70, .66, .56), .9); random.seed(3)
    for i in range(12): sheet((random.uniform(-1.05, .30), random.uniform(.50, 1.05), .742 + i * .0014), random.uniform(-.7, .7), paper)
    lamp("SPOT", (-.75, .95, 2.15), (-.45, .62, .7), TUNGSTEN, 60, .07, 74, .6)
    haze((-3.9, -3.9, .01), (3.9, 1.95, 2.79), .05, .3); haze((-1.45, 2.2, .01), (2.45, 4.35, 2.79), .06, .3)
    camera((-.98, -1.62, 1.28), (.12, 1.9, 1.18), 36, 4.05, 1.8)


# Things several shots need.
def image(path, at, w, h, glow=1.0, turn=0.0, light=True):
    """A flat picture facing -y: a television that shines, or a print."""
    m = bpy.data.materials.new("image"); m.use_nodes = True; nodes, links = m.node_tree.nodes, m.node_tree.links
    surface = next(n for n in nodes if n.type == "BSDF_PRINCIPLED"); tex = nodes.new("ShaderNodeTexImage"); tex.image = bpy.data.images.load(str(path)); surface.inputs["Roughness"].default_value = .3 if light else .9
    if light: surface.inputs["Base Color"].default_value = (.01, .01, .01, 1); links.new(tex.outputs["Color"], surface.inputs["Emission Color"]); surface.inputs["Emission Strength"].default_value = glow
    else: links.new(tex.outputs["Color"], surface.inputs["Base Color"])
    bpy.ops.mesh.primitive_plane_add(size=1, location=at, rotation=(math.pi / 2, 0, turn)); thing = bpy.context.object; thing.scale = (w, h, 1); thing.data.materials.append(m); return thing


def on_air(film, second):
    """A frame of the game, as the televisions show it."""
    out = WORK / f"{film}-{second}.png"
    if not out.exists(): subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", str(second), "-i", str(HERE / f"assets/films/{film}-720.mp4"), "-frames:v", "1", str(out)], check=True)
    return out


def candle(at, tall=.06):
    x, y, z = at; bar(at, (x, y, z + tall), .0045, paint("wax", (.70, .66, .56), .5)); ball((x, y, z + tall + .016), .0062, paint("flame", (1, .62, .22), glow=90), (1, 1, 2.1))
    lamp("POINT", (x, y, z + tall + .035), (x, y, 0), (1, .58, .24), .9, .01)


def cake(at, candles):
    x, y, z = at; disc((x, y, z + .008), .16, .016, paint("china", (.72, .69, .62), .2)); disc((x, y, z + .060), .115, .09, paint("sponge", (.42, .24, .10), .9, bump=.4)); disc((x, y, z + .110), .118, .012, paint("icing", (.78, .74, .66), .5))
    for i in range(candles): a = i * math.tau / max(1, candles) + .5; r = .07 if candles > 1 else 0; candle((x + r * math.cos(a), y + r * math.sin(a), z + .115))


def tiles(low, high, y, colour=(.42, .46, .42), size=.15):
    box((low[0], y, low[1]), (high[0], y + .1, high[1]), paint("grout", (.16, .15, .13), .9, grime=.4)); tile = paint("tile", colour, .22, grime=.25)
    first = box((low[0] + .003, y - .006, low[1] + .003), (low[0] + size - .003, y, low[1] + size - .003), tile)
    for i in range(int((high[0] - low[0]) / size)):
        for k in range(int((high[1] - low[1]) / size)):
            if i or k: copy = first.copy(); copy.location += Vector((i * size, 0, k * size)); bpy.context.collection.objects.link(copy)


def room(wide=3, deep=(-3, 3), tall=2.8, wall=(.20, .17, .12), floor=(.12, .07, .04)):
    w, f = paint("wall", wall, .9, grime=.35), paint("floor", floor, .4, grime=.4); a, b = deep
    box((-wide, a, -.1), (wide, b, 0), f); box((-wide, b, 0), (wide, b + .1, tall), w); box((-wide - .1, a, 0), (-wide, b, tall), w); box((wide, a, 0), (wide + .1, b, tall), w); box((-wide, a, tall), (wide, b, tall + .1), w)
    return w


def front_door(y, number=True, turn=False):
    """The brown door of number 12, in a wall at y, seen from the landing."""
    door, trim, brass = paint("door", (.13, .062, .028), .42, grime=.35), paint("trim", (.30, .27, .22), .6), paint("brass", (.55, .36, .12), .3, .9)
    box((-.46, y - .03, 0), (.46, y, 2.05), door)
    for x in (-.24, .20):
        for z in (.45, 1.10): box((x - .14, y - .045, z - .24), (x + .14, y - .03, z + .24), door)
    for x in (-.51, .46): box((x, y - .06, 0), (x + .05, y + .02, 2.1), trim)
    box((-.51, y - .06, 2.05), (.51, y + .02, 2.1), trim); ball((.36, y - .07, 1.02), .032, brass); box((-.11, y - .055, .80), (.11, y - .03, .85), brass)
    if number: write("12", (0, y - .05, 1.62), .13, brass)


def shoe_pair(at, turn=0.0):
    leather, sole, lace = paint("leather", (.19, .085, .032), .33, bump=.08, grime=.3), paint("sole", (.03, .022, .016), .8), paint("lace", (.09, .05, .025), .9)
    for side in (-1, 1): shoe((at[0] + side * .075, at[1], at[2]), turn + side * .05, leather, sole, lace)


# ── What else happened that year ───────────────────────────────────────────
def tin():
    """The biscuit tin, with what there is in it."""
    fresh(sky=(.002, .003, .005))
    box((-1, -.6, -.04), (1, .8, 0), paint("table", (.20, .10, .04), .38, grime=.4)); box((-2, .8, -1), (2, .9, 1), paint("dark", (.03, .022, .015), .9))
    green, inside, gold = paint("tin", (.05, .16, .13), .35, .5, grime=.3), paint("inside", (.42, .38, .30), .3, .9), paint("gold", (.55, .38, .14), .3, .9)
    bpy.ops.mesh.primitive_cylinder_add(radius=.13, depth=.11, vertices=64, location=(0, .06, .055), end_fill_type="NOTHING"); t = bpy.context.object; t.data.materials.append(green); m = t.modifiers.new("wall", "SOLIDIFY"); m.thickness = .003
    disc((0, .06, .004), .128, .004, inside)
    for z in (.012, .100): bpy.ops.mesh.primitive_torus_add(location=(0, .06, z), major_radius=.131, minor_radius=.0022); bpy.context.object.data.materials.append(gold)
    lid = disc((.24, -.03, .014), .136, .012, green); lid.rotation_euler = (.0, -.06, 0); disc((.24, -.03, .0215), .09, .001, gold)
    note, band = paint("note", (.26, .36, .28), .8), paint("band", (.45, .10, .05), .6); random.seed(7)
    for i in range(5): a = i * 1.25; roll = bar((.045 * math.cos(a) - .03, .06 + .045 * math.sin(a), .03 + .012 * (i % 2)), (.045 * math.cos(a) + .035, .06 + .045 * math.sin(a) + .02, .040 + .012 * (i % 2)), .0125, note)
    for i in range(26): coin = disc((random.uniform(-.09, .09), .06 + random.uniform(-.08, .08), .010 + random.uniform(0, .020)), random.uniform(.009, .013), .0022, gold); coin.rotation_euler = (random.uniform(-.5, .5), random.uniform(-.5, .5), 0)
    card = sheet((-.02, .115, .092), .12, paint("card", (.70, .66, .55), .9), (.10, .055)); card.rotation_euler = (.95, 0, .10); w = write("for Juno", (-.02, .106, .092), .020, paint("ink", (.02, .03, .10), .8), (.95, 0, .10))
    lamp("SPOT", (-.5, .55, .85), (0, .06, .04), TUNGSTEN, 24, .05, 46, .7); lamp("AREA", (.8, -.2, .7), (0, 0, 0), NIGHT, 1.6, .5); haze((-.95, -.55, .001), (.95, .75, 1), .08, .3)
    camera((-.10, -.36, .40), (.045, .05, .045), 44, .52, 2.8)


def waiting():
    """Four days after that Sunday: Juno at the kitchen window, looking for the number 40."""
    fresh(sky=(.004, .006, .010)); kitchen_room((-.45, .50)); city()
    person("juno_library", (.20, 1.52, 1.50), math.pi + .25, "hug", coat=(.28, .22, .12), look=(-.15, .10, 0))
    lamp("AREA", (.6, 4.2, 2.6), (0, 0, 1.2), NIGHT, 170, 1.6); lamp("AREA", (-2.6, -.6, 2.2), (.2, 1.5, 1.3), (1, .58, .28), 34, .5)
    haze((-3.9, -4.9, .01), (3.9, 1.9, 2.99), .040, .3)
    camera((-.75, -.75, 1.46), (.25, 1.7, 1.50), 48, 2.45, 1.8)


def chipshop():
    """The night of the first show. She is waiting for her chips, and she looks up."""
    fresh(sky=(.004, .006, .010)); room(3, (-2, 3.4), 2.7, (.16, .16, .13), (.10, .10, .09)); tiles((-3, 0), (3, 1.5), 3.38)
    steel, glow = paint("steel", (.35, .36, .36), .25, .95, grime=.2), paint("heat", (1, .48, .16), glow=14)
    box((-2.9, .55, 0), (.9, 1.1, 1.0), paint("counter", (.30, .32, .30), .3, grime=.3)); box((-2.9, .5, 1.0), (.9, 1.15, 1.04), steel)
    box((-2.4, .62, 1.04), (-.9, 1.05, 1.42), steel); box((-2.35, .60, 1.10), (-.95, .62, 1.36), glow)
    box((-1.4, 3.30, 1.65), (1.5, 3.36, 2.35), paint("board", (.05, .06, .06), .6)); chalk = paint("chalk", (.95, .85, .60), glow=1.6)
    for i, (dish, price) in enumerate((("Cod", "6.20"), ("Haddock", "6.50"), ("Chips", "2.40"), ("Peas", "0.90"))): write(dish, (-1.2, 3.29, 2.18 - i * .15), .11, chalk, align="LEFT"); write(price, (1.3, 3.29, 2.18 - i * .15), .11, chalk, align="RIGHT")
    for x in (-1.6, .6): box((x - .6, 1.8, 2.62), (x + .6, 1.95, 2.66), paint("tube", (.86, 1, .90), glow=9)); lamp("AREA", (x, 1.87, 2.6), (x, 1.87, 0), (.82, 1, .88), 26, .8)
    lamp("AREA", (.2, -1.1, 2.15), (.05, .5, 1.5), (.46, .70, 1), 26, .55)                       # the television, over us
    person("juno_17", (.10, .0, 1.50), .12, "wait", look=(.30, .20, 0))
    haze((-2.9, -1.9, .01), (2.9, 3.3, 2.6), .03, .3); camera((.42, -1.72, 1.66), (.0, .2, 1.46), 42, 1.75, 1.8)


def tvset():
    """What she saw: over her shoulder, the television on its bracket, and you with a gun."""
    fresh(sky=(.004, .006, .010)); room(3, (-2.4, 2.0), 2.8, (.20, .20, .16)); tiles((-3, 0), (3, 1.65), 1.98)
    black = paint("case", (.02, .02, .022), .35); box((-.56, 1.40, 1.86), (.56, 1.62, 2.52), black); bar((0, 1.6, 2.2), (0, 2.0, 2.2), .03, black)
    image(on_air("cue_blackout_50", 2), (0, 1.392, 2.19), 1.06, .60, .85); box((-.52, 1.385, 2.42), (-.38, 1.391, 2.46), paint("live", (.55, .04, .06), glow=2.4)); write("LIVE", (-.45, 1.383, 2.427), .034, paint("word", (1, 1, 1), glow=3))
    lamp("AREA", (0, 1.30, 2.18), (0, -.6, 1.4), (.70, .82, 1), 20, .7); lamp("AREA", (-1.8, .3, 2.6), (0, 0, 0), (.82, 1, .88), 18, .9); lamp("AREA", (1.9, -1.2, 1.9), (0, 0, 1.4), (1, .56, .24), 14, .5)
    box((1.05, 1.2, 0), (2.9, 1.9, 1.02), paint("counter", (.30, .32, .30), .3)); box((1.1, 1.3, 1.02), (2.6, 1.8, 1.4), paint("steel", (.35, .36, .36), .25, .95)); box((1.15, 1.29, 1.08), (2.55, 1.30, 1.34), paint("heat", (1, .48, .16), glow=8))
    person("juno_17", (.34, .05, 1.50), math.pi - .15, "wait", at=5, look=(.05, -.34, 0))
    haze((-2.9, -2.3, .01), (2.9, 1.9, 2.75), .045, .4); camera((-.10, -1.45, 1.40), (.10, 1.2, 1.94), 36, 2.85, 2.0)


def cell(x, y, full=True):
    steel, ice, frost, tube = paint("steel", (.14, .16, .17), .35, .9, grime=.4), glass("ice", (.80, .94, 1), .13), paint("frost", (.70, .82, .88), .95, bump=.8), paint("tube", (.62, .88, 1), glow=5); w, d = .52, .46
    box((x - w - .08, y - d - .08, 0), (x + w + .08, y + d + .08, .16), steel); box((x - w - .08, y - d - .08, 2.35), (x + w + .08, y + d + .08, 2.62), steel)
    for s in (-1, 1):
        for t in (-1, 1): box((x + s * w - .03, y + t * d - .03, .16), (x + s * w + .03, y + t * d + .03, 2.35), steel)
    box((x - w, y - d - .012, .16), (x + w, y - d, 2.35), ice); box((x - .34, y - .05, 2.30), (x + .34, y + .05, 2.345), tube); lamp("AREA", (x, y, 2.28), (x, y, 0), (.62, .88, 1), 34 if full else 7, .5)
    random.seed(int(x * 10 + y * 100))
    for _ in range(60): ball((x + random.uniform(-w, w), y - d - .02, .18 + random.random() ** 4 * .30), random.uniform(.008, .028), frost, (1, .4, 1))


def behind_glass():
    """From her side of the visitors' window: you, not moving."""
    fresh(sky=(.001, .002, .003)); wall = paint("wall", (.09, .10, .10), .8, grime=.4)
    box((-4, -3, -.1), (4, 6, 0), paint("floor", (.05, .055, .06), .2, grime=.3)); box((-4, 1.0, 0), (-1.0, 1.15, 3), wall); box((1.0, 1.0, 0), (4, 1.15, 3), wall); box((-1, 1.0, 0), (1, 1.15, .85), wall); box((-1, 1.0, 2.15), (1, 1.15, 3), wall)
    for x in (-1.02, .96): box((x, .97, .85), (x + .06, 1.18, 2.15), paint("frame", (.30, .31, .31), .4, .8))
    write("VISITORS", (0, .99, 2.32), .13, paint("sign", (.60, .62, .58), .6)); cell(0, 2.6); player((0, 2.6, .16), 0, look_up=6)
    lamp("AREA", (0, 5.0, 2.9), (0, 2.6, 1.2), (.50, .82, 1), 70, 1.0); lamp("AREA", (-2.4, -.9, 2.3), (.3, -.1, 1.4), (1, .62, .30), 34, .5); lamp("AREA", (.1, .9, 1.6), (.3, -.2, 1.4), (.55, .86, 1), 6, .7)
    person("juno_17", (.36, .10, 1.50), math.pi + .12, "still", look=(.10, -.02, 0))
    haze((-3.9, -2.9, .01), (3.9, 5.9, 3), .05, .3, (.85, .94, 1)); camera((-.42, -1.45, 1.52), (.08, 1.6, 1.48), 40, 1.75, 2.4)


def doormat():
    """She put your shoes by the front door."""
    fresh(sky=(.003, .004, .006)); room(1.15, (-4, 1.5), 2.8, (.20, .165, .115), (.15, .08, .04)); front_door(1.49, number=False)
    box((-.42, .80, 0), (.42, 1.38, .018), paint("mat", (.12, .085, .045), .98, bump=1)); shoe_pair((-.12, 1.08, .018), .04)
    for i, c in enumerate(((.05, .06, .08), (.10, .08, .05), (.04, .07, .06))): x = 1.05; ball((x, .2 + i * .30, 1.45), .10, paint(f"hung{i}", c, .95), (.7, 1, 3.4)); bar((1.15, .2 + i * .30, 1.80), (1.05, .2 + i * .30, 1.80), .01, paint("hook", (.5, .35, .14), .3, .9))
    lamp("SPOT", (.6, -.2, 2.6), (-.1, 1.1, 0), TUNGSTEN, 130, .10, 52, .8); lamp("AREA", (-.9, -1.6, 2.3), (0, 0, 1.4), (1, .62, .32), 12, .4)
    person("juno_17", (.30, .22, 1.50), math.pi + .22, "hug", look=(.10, .55, 0))
    haze((-1.1, -3.9, .01), (1.1, 1.45, 2.7), .05, .35); camera((-.42, -1.0, 2.05), (.02, .85, .72), 34, 2.4, 2.4)


def classroom():
    """The girl in her class, with your face on her bag."""
    fresh(sky=(.20, .24, .28)); room(3.4, (-2, 4), 2.9, (.40, .42, .38), (.20, .16, .11)); box((-2.2, 3.92, 1.0), (1.6, 3.98, 2.2), paint("board", (.03, .08, .06), .7)); chalk = paint("chalk", (.7, .72, .68), .9)
    write("History test: Friday", (-.4, 3.90, 1.85), .16, chalk)
    wood, leg = paint("desk", (.40, .24, .11), .4, grime=.2), paint("leg", (.10, .10, .11), .4, .8)
    def desk(x, y): box((x - .32, y - .25, .72), (x + .32, y + .25, .75), wood); [bar((x + a * .28, y + b * .21, 0), (x + a * .28, y + b * .21, .72), .012, leg) for a in (-1, 1) for b in (-1, 1)]
    for x in (-1.5, 0, 1.5):
        for y in (.95, 2.3): desk(x + .1 * (y > 2), y)
    desk(-.42, -.62)
    bag, strap = paint("bag", (.10, .20, .24), .9, bump=.4), paint("strap", (.05, .09, .11), .9)
    b = box((-.60, -.72, .75), (-.24, -.54, 1.16), bag); m = b.modifiers.new("soft", "BEVEL"); m.width, m.segments = .05, 6; box((-.56, -.76, .78), (-.28, -.70, .93), bag)
    for x in (-.53, -.31): bar((x, -.60, 1.14), (x + .02, -.62, 1.24), .012, strap)
    face = print_of("you"); image(face, (-.42, -.727, 1.035), .20, .20, light=False)
    lamp("SUN", (0, 0, 0), (.8, .55, -.55), (1, .86, .62), 3.6, 1.2); lamp("AREA", (-3.2, 0, 2.0), (0, .6, 1), (.86, .94, 1), 90, 1.8)
    person("juno_17", (.36, 1.32, 1.18), .32, "lap", look=(.35, .12, 0))
    camera((-.16, -2.05, 1.14), (-.09, .5, 1.10), 40, 1.34, 3.6); lamp("AREA", (-1.4, -.6, 2.0), (.3, 1.3, 1.1), (.90, .96, 1), 26, .8)


def print_of(name):
    """One of the menus' halftone photographs, printed in dark ink on a pale patch."""
    from PIL import Image; import numpy as np
    out = WORK / f"print-{name}.png"; mask = Image.open(HERE / f"assets/textures/menu/{name}.webp"); a = np.asarray(mask.convert("RGBA")).astype(float) / 255; ink = a[..., 3:4] if a[..., 3].min() < .99 else 1 - a[..., :1]
    h, w = ink.shape[:2]; k = min(h, w); ink = ink[:k, (w - k) // 2:(w - k) // 2 + k]; Image.fromarray(((1 - ink) * np.array([.86, .80, .62]) * 255 + ink * np.array([.10, .03, .04]) * 255).astype(np.uint8)).save(out); return out


def shelving():
    """Her first week at the library, in the afternoon."""
    fresh(sky=(.10, .12, .14)); wood = paint("wood", (.22, .11, .05), .45, grime=.3); box((-4, -3, -.1), (4, 6, 0), paint("floor", (.20, .11, .06), .25, grime=.3)); box((-4, 5.8, 0), (4, 6, 3.4), paint("wall", (.42, .36, .26), .9))
    random.seed(12); spines = [paint(f"spine{i}", c, .7) for i, c in enumerate(((.26, .13, .06), (.08, .17, .15), (.30, .23, .11), (.07, .10, .18), (.40, .35, .25), (.12, .07, .06)))]
    def case(x0, x1, y0, y1, gap=None):
        for z in (0, .45, .9, 1.35, 1.8): box((x0, y0, z), (x1, y1, z + .03), wood)
        for x in (x0, x1): box((x - .02, y0, 0), (x + .02, y1, 2.25), wood)
        box((x0, y1 - .02, 0), (x1, y1, 2.25), wood); box((x0, y0, 2.22), (x1, y1, 2.25), wood)
        for z in (.03, .48, .93, 1.38, 1.83):
            x = x0 + .03
            while x < x1 - .05:
                w, tall = random.uniform(.018, .05), random.uniform(.22, .36)
                if random.random() < .93 and not (gap and z == 1.38 and gap[0] < x < gap[1]): box((x, y0 + .03, z), (x + w, y1 - .04, z + tall), random.choice(spines))
                x += w + .002
    case(-1.9, 1.0, 1.15, 1.50, (-.20, .12)); case(1.5, 3.6, 2.6, 2.95)
    box((-1.15, .30, .80), (-.60, .75, .84), paint("trolley", (.10, .22, .18), .4, .5))
    for i in range(9): box((-1.12 + i * .055, .36, .84), (-1.075 + i * .055, .62, .84 + random.uniform(.22, .32)), random.choice(spines))
    lamp("SUN", (0, 0, 0), (-.75, .75, -.55), (1, .84, .58), 4.2, 1.0); lamp("AREA", (2.6, -1.8, 2.4), (0, .8, 1.3), (1, .92, .78), 70, 1.6)
    person("juno_library", (.10, .62, 1.50), math.pi - .95, "reach", at=2.0, coat=(.05, .15, .11), look=(-.5, 0, 0))
    haze((-3.9, -2.9, .01), (3.9, 5.7, 3.3), .02, .5); camera((1.05, -1.35, 1.44), (-.06, .8, 1.40), 46, 2.2, 2.0)


def seats(pole=True, colour=(.035, .07, .085)):
    """Two seats of the number 40 beside a window on the left, seen from the seats in front. The street goes by outside."""
    cloth, panel, steel, dot = paint("cloth", colour, .95, bump=.6, grime=.3), paint("panel", (.42, .38, .28), .45, grime=.3), paint("steel", (.5, .5, .5), .25, 1), paint("dot", (.30, .19, .07), .95)
    box((-1.05, -2, 0), (-1.0, 3.5, .92), panel); box((-1.05, -2, 1.72), (-1.0, 3.5, 2.3), panel); box((-1.05, -2, 2.25), (1.6, 3.5, 2.3), panel)
    for y in (-.75, .85, 2.4): box((-1.06, y - .05, .9), (-.98, y + .05, 1.75), panel)
    for y in (.45, 1.45, 2.45):
        b = box((-.96, y, .30), (.02, y + .12, 1.14), cloth); m = b.modifiers.new("soft", "BEVEL"); m.width, m.segments = .04, 5; box((-.96, y - .48, .34), (.02, y, .48), cloth); bar((-.90, y + .06, 1.16), (-.04, y + .06, 1.16), .014, steel)
    for y in (.52, 1.52) if pole else (1.52,): bar((.06, y, 0), (.06, y, 2.25), .017, paint("pole", (.75, .42, .06), .35))
    random.seed(77)
    for i in range(70): x = -random.uniform(5, 26); ball((x, random.uniform(-3, 30), random.uniform(.4, 5)), random.uniform(.05, .11) * -x / 9, paint(f"town{i % 5}", ((1, .55, .20), (1, .20, .10), (.5, .75, 1), (1, .70, .36), (1, .50, .16))[i % 5], glow=random.uniform(3, 14)))


def lastbus():
    """Asleep against the window of the last number 40."""
    fresh(sky=(.004, .006, .012)); seats()
    lamp("AREA", (-3.2, -.4, 2.6), (-.5, .2, 1.1), (1, .54, .20), 95, .6); lamp("AREA", (.5, 1.2, 2.2), (-.4, .2, 1.0), (.80, 1, .84), 9, .7); lamp("AREA", (.6, -1.3, 1.6), (-.5, .2, 1.1), NIGHT, 5, .6)
    person("juno_library", (-.70, .16, 1.13), .35, "slump", coat=(.05, .15, .11), look=(.20, .22, .42))
    haze((-.98, -1.9, .01), (1.5, 3.4, 2.2), .03, .3); camera((.18, -1.02, 1.24), (-.52, .3, 1.10), 42, 1.42, 1.8)


def birthday():
    """Your birthday. A cake, one candle, and your chair."""
    fresh(sky=(.003, .005, .009)); kitchen_room((-.45, .50)); city(); cake((.10, -.92, .762), 1)
    person("juno_library", (.12, -.10, 1.12), -.06, "lap", coat=(.05, .15, .11), look=(0, .12, 0))
    lamp("AREA", (.6, 4.2, 2.6), (0, 0, 1.2), NIGHT, 110, 1.6); lamp("AREA", (-2.4, -1.8, 1.9), (0, -.1, 1.1), (1, .56, .26), 5, .5); lamp("AREA", (.10, -.80, .98), (.12, -.10, 1.15), (1, .56, .24), 3.2, .10)
    haze((-3.9, -4.9, .01), (3.9, 1.9, 2.99), .03, .3); camera((-.42, -2.35, 1.22), (.16, -.2, 1.02), 46, 1.75, 1.8)


def eaten():
    """How it used to be: her supper on the table, and you telling her you had yours."""
    fresh(sky=(.004, .006, .010)); kitchen_room(()); city(); white = paint("china", (.75, .72, .64), .2)
    disc((.46, -.72, .77), .13, .018, white); ball((.46, -.74, .80), .075, paint("rice", (.70, .60, .40), .8), (1, 1, .34)); disc((-.44, -.80, .805), .040, .09, white)
    person("juno_17", (.66, -.52, 1.11), -math.pi / 2 + .35, "eat", coat=(.28, .22, .12), look=(.15, .10, 0))
    person("you_21", (-.68, -.50, 1.17), math.pi / 2 - .45, "sit", plain=True, look=(-.05, .05, 0))
    lamp("AREA", (.0, -.6, 2.2), (0, -.7, .7), TUNGSTEN, 40, .22); lamp("AREA", (0, -2.2, 1.7), (0, -.5, 1.1), (1, .62, .32), 26, .8); lamp("AREA", (.6, 4.2, 2.6), (0, 0, 1.2), NIGHT, 110, 1.6)
    haze((-3.9, -4.9, .01), (3.9, 1.9, 2.99), .035, .3); camera((.05, -2.62, 1.22), (0, -.5, 1.06), 40, 2.05, 2.2)


def leftovers():
    """The plate Mrs. Adeyemi leaves outside number 12."""
    fresh(sky=(.003, .004, .006)); room(2.4, (-3, 1.5), 2.7, (.17, .19, .16), (.13, .13, .12)); front_door(1.49)
    box((-.40, .85, 0), (.40, 1.36, .016), paint("mat", (.10, .08, .05), .98, bump=1)); disc((0, 1.06, .026), .14, .018, paint("china", (.72, .69, .62), .2))
    foil = ball((0, 1.06, .045), .128, paint("foil", (.75, .75, .76), .22, 1, bump=.9), (1, 1, .42)); disc((.17, 1.0, .060), .036, .09, paint("cup", (.62, .60, .54), .3))
    note = sheet((-.17, .98, .020), .3, paint("paper", (.70, .66, .56), .9), (.09, .06)); write("eat", (-.17, .975, .0225), .026, paint("ink", (.02, .03, .10), .8), (0, 0, .3))
    lamp("SPOT", (-.7, .1, 2.5), (0, 1.1, .02), (1, .74, .44), 80, .08, 50, .8); lamp("AREA", (1.9, -.6, 2.3), (0, 1, 1), (.70, .95, .82), 12, .6); box((-.46, 1.485, .004), (.46, 1.488, .014), paint("under", (1, .60, .26), glow=5))
    haze((-2.3, -2.9, .01), (2.3, 1.4, 2.6), .06, .35); camera((.34, -.42, .50), (-.01, 1.2, .24), 38, 1.52, 2.6)


def fridge():
    """Six in the morning. The fridge has some milk in it, and her library badge."""
    fresh(sky=(.02, .025, .03)); kitchen_room(()); liner = paint("liner", (.66, .70, .70), .35)
    box((-.32, -1.42, .70), (-.30, -.80, 1.75), liner); box((.30, -1.42, .70), (.32, -.80, 1.75), liner); box((-.32, -1.42, 1.70), (.32, -.80, 1.75), liner)
    for z in (1.02,): box((-.30, -1.40, z), (.30, -.84, z + .008), glass("shelf", (.8, .95, .95), .1)); box((-.30, -.85, z - .006), (.30, -.84, z + .014), liner)
    disc((-.19, -.98, 1.13), .038, .20, paint("milk", (.72, .72, .68), .4)); disc((-.19, -.98, 1.24), .020, .03, paint("cap", (.05, .15, .30), .4)); disc((.21, -.99, 1.075), .042, .09, paint("jar", (.30, .13, .04), .2)); disc((.21, -.99, 1.128), .044, .018, paint("lid", (.5, .4, .16), .3, .8))
    white, green, ink = paint("card", (.72, .72, .68), .35), paint("green", (.03, .17, .11), .5), paint("ink", (.03, .035, .06), .8)
    tag = sheet((.025, -.94, 1.062), 0, white, (.125, .080)); tag.rotation_euler = (math.pi / 2 - .35, 0, math.pi + .12)
    lamp("AREA", (0, -1.05, 1.68), (0, -.4, 1.2), (.86, .96, 1), 8, .35); lamp("AREA", (.8, 3.0, 2.0), (0, 0, 1.3), (.50, .66, .92), 60, 1.6)
    person("juno_library", (.05, -.28, 1.48), .05, "wait", coat=(.05, .15, .11), look=(-.05, .22, .05))
    camera((-.02, -1.75, 1.24), (.02, -.4, 1.28), 34, 1.45, 2.4)


def outside():
    """From the street side of the glass: Juno has got up to scream at somebody for singing."""
    fresh(sky=(.004, .006, .010)); wall, frame = paint("brick", (.10, .055, .035), .9, bump=.4, grime=.4), paint("frame", (.42, .40, .34), .6, grime=.2)
    left, right, low, high = -.95, .95, .95, 2.30
    box((-4, -.1, -1), (left, .1, 4), wall); box((right, -.1, -1), (4, .1, 4), wall); box((left, -.1, -1), (right, .1, low), wall); box((left, -.1, high), (right, .1, 4), wall)
    for x in (left, 0, right): box((x - .035, -.06, low), (x + .035, .06, high), frame)
    for z in (low, high): box((left - .06, -.14, z - .04), (right + .06, .06, z + .04), frame)
    box((left, -.004, low), (right, .004, high), glass("pane", (.95, .97, 1), .03))
    box((-3, 3.6, -.1), (3, 3.7, 3), paint("room", (.30, .23, .14), .9)); box((-3, .2, -.1), (3, 3.7, 0), paint("floor", (.16, .08, .04), .5)); box((-3, .2, 2.7), (3, 3.7, 2.8), paint("ceiling", (.35, .32, .26), .9))
    for s in (-1, 1): [bar((s * (1.0 + i * .06), .20 + .03 * (i % 2), .7), (s * (1.0 + i * .06), .20 + .03 * (i % 2), 2.6), .04, paint("curtain", (.36, .10, .06), .95)) for i in range(7)]
    ball((.5, 1.9, 2.15), .06, paint("bulb", (1, .60, .26), glow=26)); lamp("POINT", (.5, 1.9, 2.05), (0, 0, 0), TUNGSTEN, 42, .06); lamp("AREA", (-1.6, -2.4, 2.8), (0, .4, 1.4), (1, .52, .20), 60, .6).visible_glossy = False; lamp("AREA", (.4, .5, 2.4), (-.4, .6, 1.4), (1, .66, .34), 22, .3)
    person("juno_library", (-.42, .52, 1.50), .20, "hips", coat=(.05, .15, .11), look=(.1, .10, 0))
    haze((-3, -4, -1), (3, -.12, 4), .03, .4); camera((.55, -2.35, 1.30), (-.20, .3, 1.52), 44, 2.9, 2.0)


def counting():
    """That Sunday as Juno saw it, from the door: how tired you were."""
    fresh(sky=(.004, .005, .008)); kitchen_room(()); city(); paper = paint("paper", (.70, .66, .56), .9); random.seed(3)
    for i in range(14): sheet((random.uniform(-.75, .6), random.uniform(-1.22, -.55), .764 + i * .0014), random.uniform(-.7, .7), paper)
    person("you_21", (.02, -.18, 1.08), -.12, "chin", plain=True, look=(.05, .28, .04))
    lamp("SPOT", (.02, -.75, 2.2), (.02, -.75, .7), TUNGSTEN, 70, .07, 80, .6); ball((.02, -.75, 2.22), .055, paint("bulb", (1, .60, .26), glow=22)); lamp("AREA", (.02, -.9, .80), (.02, -.2, 1.1), (1, .60, .30), 3.4, .4); lamp("AREA", (.6, 4.2, 2.6), (0, 0, 1.2), NIGHT, 90, 1.6)
    trim = paint("trim", (.30, .27, .22), .6); box((-1.35, -3.15, 0), (-.72, -3.0, 2.8), trim); box((.62, -3.15, 0), (1.4, -3.0, 2.8), trim)   # the door she is standing in
    haze((-3.9, -4.9, .01), (3.9, 1.9, 2.99), .045, .3); camera((-.10, -3.75, 1.46), (.02, -.3, 1.06), 46, 3.55, 2.0)


def party():
    """Eighteen. Mrs. Adeyemi made the cake."""
    fresh(sky=(.004, .006, .010)); kitchen_room(()); city(); cake((.02, -.98, .762), 6)
    person("juno_17", (.30, -.12, 1.12), -.10, "laugh", look=(.12, .10, 0)); person("adeyemi_60", (-.40, -.02, 1.10), .22, "sit", coat=(.10, .055, .085), shirt=(.16, .13, .09), look=(.20, .05, .05), grey=.55)
    lamp("AREA", (.02, -.86, 1.02), (0, -.1, 1.12), (1, .56, .24), 7, .16); lamp("AREA", (-1.6, -1.7, 1.9), (-.3, 0, 1.1), (1, .60, .30), 40, .5); lamp("AREA", (.6, 4.2, 2.6), (0, 0, 1.2), NIGHT, 110, 1.6)
    random.seed(18)
    for i in range(7): x = -1.05 + i * .35; flag = box((x - .08, 1.88, 2.22 - .06 * math.sin(i * .52)), (x + .08, 1.89, 2.36 - .06 * math.sin(i * .52)), paint(f"flag{i % 3}", ((.40, .30, .10), (.08, .24, .22), (.38, .36, .30))[i % 3], .9))
    haze((-3.9, -4.9, .01), (3.9, 1.9, 2.99), .03, .3); camera((.12, -2.30, 1.16), (-.03, -.1, 1.04), 40, 2.0, 2.0)


def topdeck():
    """Nobody else on the bus: she can sing."""
    fresh(sky=(.004, .006, .012)); seats(False)
    lamp("AREA", (-3.4, .3, 2.8), (-.4, .3, 1.1), (1, .54, .20), 80, .6); lamp("AREA", (.4, .3, 2.2), (-.35, .2, 1.0), (.80, 1, .84), 22, .7)
    person("juno_17", (-.62, .16, 1.13), .30, "sit", look=(-.65, -.10, .06)); lamp("AREA", (.7, -.9, 1.7), (-.6, .1, 1.1), (1, .66, .36), 9, .5)
    haze((-.98, -1.9, .01), (1.5, 3.4, 2.2), .03, .3); camera((1.35, -.62, 1.28), (-.62, .22, 1.16), 40, 2.2, 1.8)


def crossing_off():
    """Another week gone, on the calendar in the kitchen."""
    fresh(sky=(.004, .006, .010)); page, ink, pen = paint("page", (.66, .62, .51), .9, grime=.1), paint("line", (.20, .19, .17), .9), paint("pen", (.035, .07, .24), .8)
    box((-3, 1.0, 0), (3, 1.1, 3), paint("wall", (.26, .21, .14), .9, bump=.15, grime=.35)); box((-.54, .99, 1.26), (.38, 1.0, 1.74), page); write("52 weeks", (-.08, .988, 1.69), .038, ink, thick=.0004)
    for i in range(52):
        x, z = -.51 + (i % 13 + .5) * .066, 1.65 - (i // 13 + .5) * .092; write(str(i + 1), (x - .019, .988, z + .02), .0155, ink, thick=.0003); box((x - .032, .9885, z - .045), (x + .032, .989, z - .0445), ink)
        if i < 30: bar((x - .022, .987, z + .018), (x + .022, .987, z - .034), .0016, pen); bar((x + .022, .987, z + .018), (x - .022, .987, z - .034), .0016, pen)
    person("juno_17", (.33, .40, 1.50), math.pi + .55, "reach", at=2.0, look=(-.10, 0, 0))
    lamp("SPOT", (-1.4, -.5, 2.4), (0, .9, 1.45), (1, .70, .40), 70, .10, 50, .7); lamp("AREA", (1.6, -.6, 1.8), (.3, .4, 1.4), (.62, .80, 1), 34, .7)
    camera((-.42, -.86, 1.62), (.06, .8, 1.49), 40, 1.6, 2.4)


def envelope():
    """Downstairs, every week: the rent, in an envelope."""
    fresh(sky=(.003, .004, .006)); wall = paint("wall", (.17, .19, .16), .9, grime=.35)
    box((-3, .9, 0), (-.50, 1.0, 2.7), wall); box((.50, .9, 0), (3, 1.0, 2.7), wall); box((-.5, .9, 2.06), (.5, 1.0, 2.7), wall); trim = paint("trim", (.30, .27, .22), .6)
    for x in (-.54, .48): box((x, .86, 0), (x + .06, 1.02, 2.1), trim)
    box((-.54, .86, 2.05), (.54, 1.02, 2.1), trim); box((-2, 3.2, 0), (2, 3.3, 2.7), paint("inner", (.36, .20, .10), .9)); box((-3, -3, -.1), (3, 3.3, 0), paint("floor", (.12, .10, .08), .5))
    image(HERE / "assets/textures/menu/adeyemi.webp", (0, 40, 0), .01, .01, light=False); box((-.62, 3.15, 1.35), (-.22, 3.2, 1.85), paint("picture", (.30, .24, .12), .5))
    person("adeyemi_60", (-.12, 1.10, 1.42), .20, "tell", coat=(.10, .055, .085), shirt=(.16, .13, .09), look=(.05, .10, 0), grey=.55); lamp("AREA", (-.5, -.9, 2.0), (-.1, 1.1, 1.3), (1, .70, .42), 26, .4); person("juno_17", (.38, .06, 1.50), math.pi - .30, "still", look=(.10, .10, 0))
    lamp("AREA", (.7, 2.6, 2.3), (0, 1.0, 1.3), (1, .62, .32), 60, .5); lamp("AREA", (-1.6, -.4, 2.3), (0, .8, 1.2), (.74, .95, .82), 16, .5)
    haze((-2.9, -2.9, .01), (2.9, 3.1, 2.6), .035, .3); camera((-.18, -1.42, 1.50), (.08, .8, 1.36), 42, 2.5, 2.0)


def corridor():
    """The visitors' side, on a Wednesday."""
    fresh(sky=(.001, .002, .002)); room(1.5, (-6, 8), 2.6, (.12, .15, .14), (.07, .08, .08)); chair_, leg = paint("chair", (.10, .16, .17), .5), paint("leg", (.3, .3, .3), .3, .9)
    for i in range(6):
        y = -.2 + i * 1.0 + (.5 if i else 0); box((.92, y - .22, .44), (1.36, y + .22, .47), chair_); box((1.34, y - .22, .47), (1.38, y + .22, .92), chair_)
        for a in (.95, 1.33):
            for b in (-.19, .19): bar((a, y + b, 0), (a, y + b, .44), .011, leg)
    for i, y in enumerate((-1.0, 2.0, 5.0)): box((-.10, y - .6, 2.55), (.10, y + .6, 2.59), paint(f"tube{i}", (.82, 1, .92), glow=(9, 3, 7)[i])); lamp("AREA", (0, y, 2.5), (0, y, 0), (.80, 1, .90), (26, 7, 20)[i], .7)
    box((-1.49, 1.2, 1.0), (-1.44, 3.0, 2.0), paint("window", (.30, .60, .75), glow=.5)); write("VISITORS", (0, 7.95, 2.0), .24, paint("sign", (.60, .62, .58), .6)); box((-.5, 7.94, 0), (.5, 7.99, 1.9), paint("exit", (.16, .20, .19), .5)); box((-.35, 7.90, 2.28), (.35, 7.95, 2.42), paint("way", (.08, .60, .34), glow=3))
    haze((-1.45, -5.9, .01), (1.45, 7.9, 2.5), .05, .4); camera((-.62, -2.7, 1.16), (.30, 2.6, 1.0), 34, 3.2, 2.4)


def board():
    """Vey, at the board of who is allowed in."""
    fresh(sky=(.001, .002, .003)); room(2.4, (-3, 1.4), 2.7, (.10, .13, .13), (.07, .08, .08)); cork = paint("cork", (.24, .15, .07), .95, bump=.5); box((-.95, 1.36, 1.05), (.95, 1.39, 2.0), cork); write("Visitors", (-.60, 1.35, 1.87), .10, paint("chalk", (.7, .7, .64), .8))
    random.seed(40); white, green, ink = paint("card", (.68, .68, .62), .6), paint("green", (.05, .22, .15), .5), paint("ink", (.05, .05, .06), .8)
    for i in range(9):
        x, z = -.72 + (i % 5) * .34, 1.68 - (i // 5) * .34
        if i == 6: continue                                    # there was one here
        c = box((x - .10, 1.345, z - .13), (x + .10, 1.355, z + .10), white); box((x - .06, 1.340, z - .05), (x + .06, 1.344, z + .07), paint(f"photo{i % 3}", ((.20, .13, .09), (.12, .10, .10), (.26, .20, .15))[i % 3], .6))
        for k in range(2): box((x - .07, 1.341, z - .085 - k * .02), (x + .05 - .03 * k, 1.344, z - .078 - k * .02), ink)
    x, z = -.72 + .34, 1.34; box((x - .10, 1.352, z - .13), (x + .10, 1.358, z + .10), paint("clean", (.36, .24, .12), .95)); ball((x, 1.345, z + .085), .009, paint("pin", (.55, .36, .12), .3, .9))
    person("vey_52", (.34, .62, 1.62), math.pi + .85, "still", at=1.5, coat=(.030, .032, .055), shirt=(.42, .40, .36), look=(-.05, .18, 0), grey=.35)
    lamp("SPOT", (-.4, -.6, 2.6), (-.2, 1.3, 1.5), (.86, 1, .92), 90, .12, 54, .7); lamp("AREA", (1.9, -.6, 2.1), (.3, .6, 1.5), (1, .70, .40), 14, .5)
    camera((-.55, -1.05, 1.58), (.06, 1.0, 1.56), 40, 1.95, 2.2)


def landing():
    """Mrs. Adeyemi still takes a plate up."""
    fresh(sky=(.003, .004, .006)); room(2.4, (-3, 1.5), 2.7, (.17, .19, .16), (.13, .13, .12)); front_door(1.49); disc((.02, .88, .026), .14, .018, paint("china", (.72, .69, .62), .2)); ball((.02, .88, .045), .128, paint("foil", (.75, .75, .76), .22, 1, bump=.9), (1, 1, .42))
    box((-.40, .70, 0), (.40, 1.36, .012), paint("mat", (.10, .08, .05), .98, bump=1))
    person("adeyemi_60", (.32, .30, 1.42), math.pi + .30, "hug", coat=(.10, .055, .085), shirt=(.16, .13, .09), look=(.15, .22, 0), grey=.55); box((-.10, -.52, 0), (2.4, -.42, 1.15), paint("rail", (.13, .15, .125), .8, grime=.3)); box((-.12, -.54, 1.15), (2.4, -.40, 1.19), paint("cap", (.16, .08, .04), .4))
    lamp("SPOT", (-.9, -.2, 2.5), (0, 1.1, .5), (.86, 1, .90), 95, .08, 66, .8); lamp("AREA", (1.9, -.8, 2.2), (.3, .3, 1.4), (1, .66, .36), 14, .5)
    haze((-2.3, -2.9, .01), (2.3, 1.4, 2.6), .05, .35); camera((-.62, -1.62, 1.80), (.06, 1.0, .98), 34, 2.4, 2.4)


# ── The show, closer ───────────────────────────────────────────────────────
def wall_of_lamps(y=6.0, power=900):
    glow, rig_ = paint("tungsten", (1, .74, .42), glow=26), paint("truss", (.03, .03, .03), .5, .8); box((-14, -4, -.2), (14, y + 2, 0), paint("stage", (.05, .05, .052), .12, bump=.03))
    for row in range(4):
        z = 1.1 + row * 1.15; bar((-9, y, z), (9, y, z), .05, rig_)
        for i in range(13): ball((-7.2 + i * 1.2 + .3 * (row % 2), y - .2, z), .17, glow)
    for x in (-3, 0, 3): lamp("SPOT", (x, y - .5, 4.4), (x * .1, 0, 1.2), (1, .76, .46), power, .3, 40, .5)


def ready():
    """You, a minute before your first show."""
    fresh(); wall_of_lamps(); lamp("AREA", (-1.6, -1.8, 2.0), (0, 0, 1.4), (.62, .84, 1), 110, .7); lamp("AREA", (.9, -1.6, 1.0), (0, 0, 1.4), (1, .74, .48), 8, .6)
    person("you_21", (.10, .0, 1.50), -.10, "still", at=3, look=(.10, -.12, 0)); haze((-13, -3.9, .01), (13, 5, 6), .010, .5); camera((-.18, -1.75, 1.42), (.02, .2, 1.46), 46, 1.78, 2.0)


def host():
    """Vey with his back to us and his face to the lamps."""
    fresh(); wall_of_lamps(5.0, 700); person("vey_52", (-.26, .0, 1.62), .38, "talk", at=1, coat=(.030, .032, .055), shirt=(.42, .40, .36), grey=.35, look=(.15, 0, 0))
    lamp("AREA", (1.5, -1.7, 2.1), (-.2, 0, 1.5), (1, .82, .60), 30, .6); lamp("AREA", (-1.8, -.9, 1.9), (-.2, 0, 1.4), NIGHT, 12, .6); haze((-13, -3.9, .01), (13, 4.5, 6), .010, .5)
    camera((.42, -2.05, 1.38), (.06, .3, 1.50), 40, 2.1, 2.0)


def won():
    """The fifty-second week. You are still standing."""
    fresh(); wall_of_lamps(7.0, 1100); random.seed(52)
    for i in range(170): b = box((-.035, -.018, 0), (.035, .018, .002), paint(f"bit{i % 3}", ((.62, .52, .28), (.60, .60, .56), (.16, .34, .38))[i % 3], .6)); b.location, b.rotation_euler = (random.uniform(-4, 4), random.uniform(.8, 6), random.uniform(.3, 4)), [random.uniform(0, 6) for _ in range(3)]
    person("you_21", (-.30, .0, 1.48), math.pi - .75, "hips", look=(.35, .08, 0)); lamp("AREA", (1.6, -1.6, 2.2), (-.2, 0, 1.4), (.70, .88, 1), 90, .7); lamp("AREA", (-1.8, -.8, 1.2), (-.3, 0, 1.4), (1, .74, .48), 12, .6)
    haze((-13, -3.9, .01), (13, 6, 6), .012, .5); camera((.35, -1.95, 1.22), (.0, .4, 1.50), 38, 2.05, 2.0)


def cheque():
    """The show keeps its word, in front of everybody."""
    fresh(); wall_of_lamps(5.5, 700); card = paint("cheque", (.62, .66, .60), .6); ink = paint("ink", (.02, .06, .08), .7)
    box((-.62, -.22, .74), (.52, -.20, 1.24), card); write("PAID IN FULL", (-.05, -.225, 1.00), .105, ink); write("Number 12, Block 9", (-.05, -.225, .88), .050, ink); write("MERIDIAN", (-.05, -.225, 1.15), .042, ink)
    person("vey_52", (-.28, .06, 1.62), .10, "tell", coat=(.030, .032, .055), shirt=(.42, .40, .36), grey=.35, look=(.10, 0, 0)); lamp("AREA", (1.3, -2.0, 2.2), (-.1, 0, 1.3), (1, .82, .60), 34, .7); lamp("AREA", (-1.8, -1.2, 1.7), (-.2, 0, 1.2), NIGHT, 14, .6)
    haze((-13, -3.9, .01), (13, 5, 6), .010, .5); camera((.16, -2.45, 1.30), (-.02, .1, 1.34), 40, 2.5, 2.4)


# ── That night, and after ──────────────────────────────────────────────────
def lockup():
    """Ten o'clock. She locks the library."""
    fresh(sky=(.005, .008, .015)); stone = paint("stone", (.13, .12, .10), .7, bump=.3, grime=.4); box((-6, -6, -.1), (6, 1.0, 0), paint("pavement", (.08, .08, .08), .2, bump=.12, grime=.5)); box((-5, .9, 0), (-.85, 1.1, 4), stone); box((.85, .9, 0), (5, 1.1, 4), stone); box((-.85, .9, 2.3), (.85, 1.1, 4), stone)
    door, brass = paint("door", (.05, .17, .13), .35, grime=.3), paint("brass", (.55, .36, .12), .3, .9)
    for s in (-1, 1): box((s * .43 - .41, 1.0, 0), (s * .43 + .41, 1.05, 2.3), door); box((s * .43 - .27, .985, 1.15), (s * .43 + .27, 1.0, 2.1), glass("pane", (.7, .85, .9), .2)); ball((s * .08, .95, 1.05), .028, brass)
    write("LIBRARY", (0, .88, 2.55), .22, brass); lamp("SPOT", (0, .2, 3.4), (.05, .6, .9), (1, .64, .30), 120, .10, 64, .7); ball((0, .5, 3.2), .09, paint("lantern", (1, .58, .24), glow=30)); lamp("AREA", (-3, -2, 3), (0, .3, 1.2), NIGHT, 90, 1.0); lamp("AREA", (-1.1, -.6, 2.3), (.2, .5, 1.4), (1, .62, .30), 34, .4)
    person("juno_17", (.22, .42, 1.48), math.pi + .30, "reach", at=2.0, look=(-.1, .25, 0)); haze((-5.9, -5.9, .01), (5.9, .85, 4), .03, .45); camera((-.95, -1.55, 1.50), (.10, .6, 1.44), 42, 2.25, 2.0)


def listen():
    """You at the kitchen table in the morning, with the phone."""
    fresh(sky=(.10, .12, .15)); kitchen_room((-.45,)); handset((-.02, -1.02, .765), .2, [], 1.0)
    person("you_21", (.10, -.16, 1.13), -.15, "lap", plain=True, look=(.05, .20, 0)); lamp("SUN", (0, 0, 0), (-.55, -1, -.42), (1, .70, .38), 9, 1.2); lamp("AREA", (0, 3.6, 2.2), (0, 0, 1.0), (.72, .84, 1), 110, 2.2); lamp("AREA", (-1.7, -1.9, 1.7), (0, -.2, 1.1), (.80, .88, 1), 85, .9)
    haze((-3.9, -4.9, .01), (3.9, 1.9, 2.99), .045, .45); camera((.40, -2.05, 1.18), (.02, -.2, 1.08), 46, 1.95, 2.0)


def alone():
    """The morning of `empty`, from the same place. You are in your chair, and hers is as she left it."""
    fresh(sky=(.10, .12, .15)); kitchen_room((-.45, .50))
    person("you_21", (-.45, -1.52, 1.15), math.pi + .06, "lap", plain=True, look=(0, .16, 0)); handset((-.14, -1.12, .778), .2, [], 1.1)
    lamp("SUN", (0, 0, 0), (-.35, -1, -.42), (1, .70, .38), 14, 1.2); lamp("AREA", (0, 3.6, 2.2), (0, 0, 1.0), (.72, .84, 1), 130, 2.2); lamp("AREA", (-1.8, -3.6, 1.8), (-.4, -1.5, 1), (.80, .88, 1), 10, .8)
    haze((-3.9, -4.9, .01), (3.9, 1.9, 2.99), .055, .45); camera((0, -4.1, 1.42), (0, 1.3, 1.30), 37, 3.4, 2.2)


def street_corner():
    pole = paint("pole", (.08, .08, .08), .4, .7); random.seed(6); front = paint("front", (.05, .045, .04), .9, grime=.4)
    box((-6, -30, -.2), (0, 90, .14), paint("pavement", (.10, .10, .10), .42, bump=.15, grime=.5)); box((-.16, -30, -.2), (0, 90, .16), paint("edge", (.20, .195, .185), .4, grime=.4)); box((0, -30, -.3), (12, 90, 0), paint("road", (.022, .023, .026), .14, bump=.10, grime=.3)); box((-12, -30, 0), (-6, 90, 9), front); box((12, -30, 0), (18, 90, 11), front)
    for i in range(16):
        for x in (11.96, -6): y = -6 + i * 5.5; random.random() < .5 and box((x, y, 3), (x + .04, y + 1, 4.4), paint("lit", (1, .60, .26), glow=1.4))
    bar((-.55, 3.4, .1), (-.55, 3.4, 2.7), .035, pole); box((-.78, 3.37, 2.25), (-.32, 3.42, 2.72), paint("flag", (.05, .17, .16), .4)); write("40", (-.55, 3.36, 2.48), .26, paint("figure", (.8, .76, .62), .5))
    for y in (-9, 9, 30, 52): bar((-.6, y, 0), (-.6, y, 6), .06, pole); ball((.3, y, 6), .13, paint("sodium", (1, .50, .14), glow=60)); lamp("SPOT", (.3, y, 5.9), (.2, y - .5, 0), (1, .52, .18), 1100, .2, 95, .8)


def stop(distance, flood, at, aim, lens, focus, turn, look, move="phone", start=0):
    """The stop outside the library, after ten, in the rain. The red coat is Juno."""
    fresh(sky=(.005, .008, .015)); street_corner(); lamp("SPOT", (-1.6, -2.2, 5.6), (-.2, 2.2, 1.2), (1, .55, .22), 620, .22, 62, .7); lamp("AREA", (-2.6, 1.0, 2.4), (-.3, 2, 1.4), (1, .62, .32), 30, .8)
    person("juno_17", (-.30, 2.0, 1.63), turn, move, at=start, look=look)
    if distance:
        beams(double_decker((1.75, distance, 0), .0), (-.35, -8, -.3), 1500 if flood else 2400, 70)
        if flood: lamp("AREA", (1.4, distance - 1.0, 1.6), (-.3, 0, 1.2), (1, .88, .68), 420, 1.6)
    haze((-5.9, -29, 0), (11.9, 89, 10), .020, .62); camera(at, aim, lens, focus, 2.2)


def kerb(): stop(44, False, (-1.05, -.55, 1.62), (.06, 3.2, 1.56), 40, 2.6, math.pi + .20, (-.1, .05, 0))
def lights(): stop(8.5, True, (-1.05, -.55, 1.62), (.06, 3.2, 1.56), 40, 2.6, math.pi + .20, (.25, -.05, 0), start=3)
def stopface(): stop(0, False, (.62, .30, 1.58), (-.24, 2.1, 1.60), 50, 1.95, .42, (-.10, .05, .05))
def across():
    stop(0, False, (5.6, -1.6, 1.10), (-.5, 2.6, 1.62), 40, 6.9, 1.05, (0, .05, .05)); jeans = paint("jeans", (.03, .04, .06), .9)
    for s in (-1, 1): bar((-.30 + s * .05, 2.02 + s * .08, .16), (-.30 + s * .04, 2.02 + s * .06, .95), .072, jeans); ball((-.26 + s * .05, 2.0 + s * .08, .19), .06, paint("boot", (.02, .02, .02), .5), (1.5, .9, .8))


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
    person("juno_17", (.36, -.10, 1.13), .12, "eat", look=(-.25, .05, 0))
    person("you_21", (-.52, -1.50, 1.20), math.pi - .45, "sit", plain=True, look=(-.2, .05, 0))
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
    haze((-39, -14, 0), (39, 13.9, 12), .012, .4)
    camera((.3, -8.6, 1.05), (-.5, 4, 2.0), 31, 11.5, 2.0)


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


SHOTS = ("table tin sunday waiting bus phone studio host ready frozen chipshop tvset behind_glass doormat classroom shelving lastbus birthday eaten leftovers fridge outside counting party topdeck "
         "crossing_off envelope corridor board landing won cheque crowd crowd_off library lockup drawer empty calendar answer listen ringing plates kerb stopface across lights shoes alone supper").split()
shoot({name: globals()[name] for name in SHOTS}, (1024, 576), 24)
