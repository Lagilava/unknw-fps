#!/usr/bin/env python3
"""Renders the four pictures of the loading screen in Blender, from the game's own people and places.

  node src/scripts/unpack-glbs.mjs /tmp/shots assets/Pete.glb assets/models/player-pack.glb assets/models/story/juno_17.glb assets/world/interior-set.glb
  node src/tests/static-server.cjs &   then   node src/scripts/export-warden.cjs /tmp/shots/warden.glb
  python3 src/scripts/build-loading-shots.py /tmp/shots [--only shaft,kitchen,lamps,grid] [--draft]
  python3 src/scripts/print-loading-shots.py /tmp/shots

Needs `pip install bpy` (Blender 5.x). The pictures: `shaft`, straight down the lift core on you in the hoist,
looking up; `kitchen`, Juno's face at the window of number 12, waiting up; `lamps`, your face as the hoist passes the studio
lights; `grid`, you walking out into the sun between the Wardens, seen from behind them. No two are the same size or angle,
and a person is always turned to us or in profile: four backs in the dark was the first version. Every one keeps its subject
near the middle, so a phone can crop it. Metres, z up."""
import math, random
import bpy
from mathutils import Vector
from shot_kit import *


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


def ball(at, radius, material):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=radius, segments=24, ring_count=14, location=at)
    bpy.context.object.data.materials.append(material)


# ── The pictures ───────────────────────────────────────────────────────────
def shaft():
    """Straight down the lift core: you at the bottom of it, looking up at where you are going."""
    fresh()
    core(24)
    hoist()
    player((0, -.25, 0), 0, look_up=-50)
    # Work light in the cage, cold daylight from the top, and one lit floor on the way.
    for z in (1.4, 3.6): lamp("AREA", (0, 1.5, z), (0, 2, z + 1.2), (.46, .70, .82), 26, 1.2)
    lamp("SPOT", (.5, -1.0, 4.2), (0, -.1, .8), (1, .74, .42), 420, .12, 70, .6)
    lamp("AREA", (0, -.4, 11), (0, .4, 0), (.42, .66, .80), 1500, 2.0)
    rope = paint("rope", (.10, .095, .09), .4, .8)
    for x in (-1.45, 1.45): bar((x, 1.45, 0), (x, 1.45, 24), .022, rope)
    haze((-1.99, -1.99, -.9), (1.99, 1.99, 10), .035, .3)
    camera((.42, -1.92, 6.3), (.02, -.02, .75), 36, 5.0, 2.0)


def kitchen():
    """Juno at the window, close: cold street on her face, the lit kitchen behind her."""
    fresh(sky=(.004, .006, .010))
    kitchen_room()
    curtain = next(n for n in bpy.data.materials["curtain"].node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    curtain.inputs["Base Color"].default_value = (.13, .15, .11, 1)      # her coat is the one red
    _, _, rig = juno((.55, 1.42, 0), math.pi + 1.05)
    nod(rig, "head", (0, 0, 1), 8)
    lamp("AREA", (2.2, .3, 2.2), (.55, 1.4, 1.5), (1, .56, .24), 30, .22)
    bpy.ops.mesh.primitive_uv_sphere_add(radius=.055, location=(3.1, .9, 1.95)); bpy.context.object.data.materials.append(paint("bulb", (1, .60, .26), glow=26))
    lamp("AREA", (-1.0, 3.2, 2.0), (.5, 1.4, 1.5), (.40, .62, .86), 150, .8)
    city()
    haze((-3.9, -4.9, 0.01), (3.9, 1.9, 2.99), .03, .2)
    camera((-.20, .30, 1.50), (.50, 1.42, 1.50), 42, 1.32, 2.0)


def lamps():
    """Your face as the hoist goes past the studio: one gap in the wall, one bar of light across the eyes."""
    fresh()
    core(26, slots=[(9.40, 9.78), (10.62, 10.98)])
    hoist(8.0, front=False, lit=False)
    player((0, .15, 8.0), look_up=-8)
    glow, dim = paint("tungsten", (1, .74, .42), glow=45), paint("further", (1, .74, .42), glow=14)
    for z in (9.6, 10.82):
        for i in range(9):
            bpy.ops.mesh.primitive_uv_sphere_add(radius=.12, segments=20, ring_count=12, location=(-1.8 + i * .45, 3.3, z)); bpy.context.object.data.materials.append(glow)
    for i in range(4): ball((1.85, .40 + i * .17, 9.98), .045, dim)      # the next bank, far out of focus
    lamp("SPOT", (-.5, 5.4, 9.85), (0, .3, 9.66), (1, .78, .5), 5200, .04, 30, .3)
    lamp("AREA", (-1.7, -1.7, 10.8), (0, .1, 9.6), (.35, .58, .70), 140, .8)
    haze((-1.99, -3.9, 5), (1.99, 4.6, 25), .035, .5)
    camera((-1.05, .50, 9.56), (0, .27, 9.70), 46, 1.02, 2.0)


def grid():
    """The gate, from behind the ones who are waiting: you, very small, with the sun at your back."""
    fresh(sky=(.60, .31, .15))
    # The yard, in game coordinates: x stays, game z is -y. We come up south of the crane.
    _, meshes, _ = bring("interior-set.glb")
    looks = {"cast": (.26, .25, .235), "block": (.24, .23, .21), "earth": (.16, .11, .07), "paint": (.55, .28, .05), "ply": (.30, .19, .10),
             "wood": (.28, .17, .09), "net": (.10, .20, .12), "sign": (.5, .5, .45), "lamp": (1, .8, .5)}
    made = {key: paint(key, colour, .85) for key, colour in looks.items()}
    for m in meshes:
        m.data.materials.clear(); m.data.materials.append(made[m.name.split("_")[0]])
    box((-80, -130, -.3), (80, 60, -.02), paint("slab", (.22, .20, .18), .55, bump=.2, grime=.5))
    here = Vector((0, -33, 0))
    player(here, math.pi, look_up=-14)
    dark = paint("warden", (.05, .045, .04), .35, .7)
    for x, y, z, size, turn in ((3.0, 1.6, .4, 1.5, -.12), (-5.6, -7, 1.6, 1.5, 0), (6.5, -14, 2.6, 1.5, 0)):
        root, parts, _ = bring("warden.glb", here + Vector((x, y, z)), turn + math.pi * (y < 0), size)
        for m in parts: m.data.materials.clear(); m.data.materials.append(dark)
    lamp("SUN", (0, 0, 0), (.02, 1, -.13), (1, .66, .36), 7, 2.0)
    bpy.ops.mesh.primitive_uv_sphere_add(radius=11, location=here + Vector((-12, -190, 27))); bpy.context.object.visible_shadow = False; bpy.context.object.data.materials.append(paint("sun", (1, .74, .42), glow=22))
    haze((-75, -110, -.2), (75, 60, 45), .0062, .6, (1, .86, .70))
    camera(here + Vector((.9, 13.5, .8)), here + Vector((.1, 0, 2.25)), 44, 13, 2.8)


shoot(dict(shaft=shaft, kitchen=kitchen, lamps=lamps, grid=grid))
