#!/usr/bin/env python3
"""Renders the four pictures of the loading screen in Blender, from the game's own people and places.

  node src/scripts/unpack-glbs.mjs /tmp/shots assets/Pete.glb assets/models/player-pack.glb assets/models/story/juno_17.glb assets/world/interior-set.glb
  node src/tests/static-server.cjs &   then   node src/scripts/export-warden.cjs /tmp/shots/warden.glb
  python3 src/scripts/build-loading-shots.py /tmp/shots [--only shaft,kitchen,lamps,grid] [--draft]
  python3 src/scripts/print-loading-shots.py /tmp/shots

Needs `pip install bpy` (Blender 5.x). The pictures: `shaft`, you on a building-site hoist at the bottom of a lift
core; `kitchen`, Juno at the window of number 12, waiting up; `lamps`, the hoist passing the studio lights;
`grid`, the gate open on the yard and the Wardens hanging over it. Every one keeps its subject in the middle, so
a phone can crop it, and the space above the head clear for the countdown. Metres, z up, camera looking along +y."""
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
    kitchen_room()
    # Juno, with her back to us, close to the glass.
    _, _, rig = juno((-.08, 1.28, 0), math.pi + .22)
    nod(rig, "head", (0, 0, 1), 16)
    # Warm bulb over the table, cold night on her face, the bus stop across the road.
    lamp("AREA", (.1, -.8, 2.45), (.1, -.8, 0), (1, .56, .24), 17, .22)
    bar((.1, -.8, 2.5), (.1, -.8, 3), .008, paint("flex", (.20, .10, .05), .5))
    bpy.ops.mesh.primitive_uv_sphere_add(radius=.055, location=(.1, -.8, 2.42)); bpy.context.object.data.materials.append(paint("bulb", (1, .60, .26), glow=26))
    lamp("AREA", (.6, 4.2, 2.6), (0, 1.3, 1.5), (.40, .62, .86), 210, 1.6)
    city()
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
    for x, y, z, size in ((-6.2, 24, 3.0, 3.5), (6.2, 24, 3.0, 3.5)):
        root, parts, _ = bring("warden.glb", here + Vector((x, y, z)), 0, size)
        for m in parts: m.data.materials.clear(); m.data.materials.append(dark)
    lamp("SUN", (0, 0, 0), (0, -1, -.30), (1, .66, .36), 7, 2.0)
    bpy.ops.mesh.primitive_uv_sphere_add(radius=11, location=here + Vector((0, 190, 27))); bpy.context.object.data.materials.append(paint("sun", (1, .74, .42), glow=22))
    haze((-75, -60, -.2), (75, 60, 45), .0062, .6, (1, .86, .70))
    camera(here + Vector((0, -5.6, .95)), here + Vector((0, 1, 2.35)), 27, 5.8, 2.8)


shoot(dict(shaft=shaft, kitchen=kitchen, lamps=lamps, grid=grid))
