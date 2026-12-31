#!/usr/bin/env python3
"""Renders the four pictures of the loading screen in Blender, from the game's own people and places.

  node src/scripts/unpack-glbs.mjs /tmp/shots assets/Pete.glb assets/models/player-pack.glb assets/models/story/juno_17.glb assets/world/interior-set.glb assets/models/weapons/rifle-reload.glb
  node src/tests/static-server.cjs &   then   node src/scripts/export-warden.cjs /tmp/shots/warden.glb
  python3 src/scripts/build-loading-shots.py /tmp/shots [--only site,window,bench,warden] [--draft]
  python3 src/scripts/print-loading-shots.py /tmp/shots

Needs `pip install bpy` (Blender 5.x). The pictures: `site`, the crane against the last of the light;
`window`, Juno in the one lit kitchen of Block 9; `bench`, your rifle and hat, waiting to be picked up; `warden`, one of them,
straight on. No close-ups of faces and nobody posed full figure: the models look like dolls that near, so people are far off
or only their things are shown. Every one keeps its subject near the middle, so a phone can crop it. Metres, z up."""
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
def yard():
    """The site as it is in the game: x stays, game z is -y."""
    _, meshes, _ = bring("interior-set.glb")
    looks = {"cast": (.26, .25, .235), "block": (.24, .23, .21), "earth": (.16, .11, .07), "paint": (.55, .28, .05), "ply": (.30, .19, .10),
             "wood": (.28, .17, .09), "net": (.10, .20, .12), "sign": (.5, .5, .45), "lamp": (1, .8, .5)}
    made = {key: paint(key, colour, .85, grime=.35) for key, colour in looks.items()}
    for m in meshes:
        m.data.materials.clear(); m.data.materials.append(made[m.name.split("_")[0]])
    box((-80, -130, -.3), (80, 60, -.02), paint("slab", (.22, .20, .18), .85, bump=.2, grime=.5))


def bench():
    """What you are given: the rifle and the hat, on the site table beside the hoist, a minute before you pick them up."""
    fresh()
    core(14)
    hoist(0, front=False)
    top = .80
    wood = paint("planks", (.20, .115, .055), .6, bump=.35, grime=.55)
    for i in range(5): box((-1.1, -3.30 + i * .17, top - .045), (1.1, -3.30 + i * .17 + .162, top), wood)
    for x in (-1, 1): box((x - .04, -3.2, 0), (x + .04, -2.55, top - .04), wood)
    gun, parts, _ = bring("rifle-reload.glb", (-.10, -2.98, top + .035), 0, .52)
    gun.rotation_euler = (math.pi / 2, 0, .16)
    # The hat alone, off the player's own head.
    root, meshes, _ = bring("Pete.glb", (.16, -2.70, 0), .5); dress(meshes)
    for m in meshes: m.hide_render = "Helmet" not in m.name
    hat = next(m for m in meshes if "Helmet" in m.name).evaluated_get(bpy.context.evaluated_depsgraph_get())
    root.location.z = top - .03 - min((hat.matrix_world @ v.co).z for v in hat.data.vertices)
    lamp("SPOT", (-1.3, -2.2, 2.5), (0, -2.9, top), (1, .74, .42), 520, .10, 66, .6)
    lamp("AREA", (1.6, -3.6, 1.9), (0, -2.9, top), (.40, .64, .80), 34, .7)
    lamp("AREA", (0, 0, 7), (0, 0, 0), (.46, .70, .82), 420, 2)
    haze((-6, -3.6, 0), (6, 1.99, 12), .03, .4)
    camera((.12, -4.35, 1.30), (.02, -2.85, .90), 44, 1.55, 2.4)


def site():
    """Where it happens: the crane and the unfinished floors against the last of the light, from the ground."""
    fresh(sky=(.035, .075, .095))
    yard()
    lampface = paint("flood", (1, .82, .56), glow=9)
    for x, y, z in ((-16, -8, 9), (17, 2, 9)):
        for i in range(3): ball((x + i * .9, y, z), .2, lampface)
    lamp("SUN", (0, 0, 0), (-.12, -1, -.10), (1, .56, .26), 2.4, 2)
    haze((-75, -75, -.2), (75, 60, 45), .0062, .6, (1, .86, .70))
    camera((3, -38.5, 1.2), (-.5, 6, 10.9), 22, 40, 5.6)


def window():
    """Block 9 from across the road: every kitchen dark but number 12, and Juno in it."""
    fresh(sky=(.012, .020, .032))
    brick, sill = paint("brick", (.085, .060, .050), .92, bump=.5, grime=.5), paint("sill", (.17, .165, .15), .8, grime=.4)
    pane, frame = paint("pane", (.012, .016, .020), .06), paint("frame", (.26, .25, .22), .6, grime=.3)
    wide, high, W, H = 3.0, 2.9, 1.7, 1.35
    for col in range(-4, 5):
        for row in range(-3, 4):
            x, z = col * wide, 9 + row * high
            box((x - wide / 2, 0, z - high / 2), (x - W / 2, .35, z + high / 2), brick); box((x + W / 2, 0, z - high / 2), (x + wide / 2, .35, z + high / 2), brick)
            box((x - W / 2, 0, z - high / 2), (x + W / 2, .35, z - H / 2), brick); box((x - W / 2, 0, z + H / 2), (x + W / 2, .35, z + high / 2), brick)
            box((x - W / 2 - .1, -.09, z - H / 2 - .10), (x + W / 2 + .1, .1, z - H / 2), sill)
            for f in (-W / 2 + .03, 0, W / 2 - .03): box((x + f - .03, .16, z - H / 2), (x + f + .03, .22, z + H / 2), frame)
            for f in (-H / 2 + .03, H / 2 - .03): box((x - W / 2, .16, z + f - .03), (x + W / 2, .22, z + f + .03), frame)
            if (col, row) != (0, 0): box((x - W / 2, .24, z - H / 2), (x + W / 2, .27, z + H / 2), pane)
        box((col * wide + 1.42, -.10, -2), (col * wide + 1.50, 0, 22), sill)       # drainpipes
    for row in range(-3, 5): box((-14, -.05, 9 + (row - .5) * high - .06), (14, .02, 9 + (row - .5) * high + .06), sill)
    wall = paint("kitchen", (.46, .34, .19), .9)
    box((-1.45, 2.6, 7.6), (1.45, 2.7, 10.4), wall); box((-1.5, .35, 7.6), (-1.45, 2.7, 10.4), wall); box((1.45, .35, 7.6), (1.5, 2.7, 10.4), wall); box((-1.5, .35, 10.35), (1.5, 2.7, 10.45), wall)
    curtain = paint("curtain", (.24, .22, .13), .95)
    for s in (-1, 1):
        for i in range(4): bar((s * (.80 - i * .055), .34 + .02 * (i % 2), 8.2), (s * (.80 - i * .055), .34 + .02 * (i % 2), 9.75), .034, curtain)
    juno((-.14, .95, 9 - 1.28), .75, legs=False)
    lamp("AREA", (.25, 1.5, 10.2), (0, 1.1, 8.6), (1, .60, .28), 70, .3); ball((.42, 1.7, 9.42), .06, paint("bulb", (1, .66, .34), glow=30))
    lamp("AREA", (-9, -14, 16), (0, 0, 9), (.36, .56, .78), 4200, 4); lamp("SPOT", (7, -4, 3.5), (3.5, 0, 8), (1, .52, .20), 700, .2, 90, .8)
    haze((-14, -16, 0), (14, -.1, 22), .010, .4)
    camera((-3.4, -13.5, 6.6), (-.05, 0, 9.02), 74, 14.0, 2.0)


def warden():
    """What is waiting: one Warden, straight on, with the studio lamps behind it."""
    fresh(sky=(.010, .012, .012))
    box((-40, -20, -.2), (40, 40, 0), paint("slab", (.12, .115, .105), .30, bump=.2, grime=.5))
    plate = paint("plate", (.16, .15, .135), .34, .85, grime=.4)
    root, parts, _ = bring("warden.glb", (0, 6.2, .1), 0, 2.1)
    for m in parts: m.data.materials.clear(); m.data.materials.append(plate)
    lamp("SPOT", (0, 17, 9), (0, 0, 1.5), (1, .66, .32), 7500, .8, 70, .7)
    for s in (-1, 1): lamp("AREA", (s * 6.5, 7.6, 6.5), (0, 6, 4), (1, .70, .40), 260, 1.2)
    lamp("AREA", (-3.5, -1.5, 5.5), (0, 6, 4.2), (.38, .64, .78), 700, 1.6)
    haze((-39, -19, .01), (39, 39, 16), .020, .6)
    camera((0, -5.2, .62), (0, 6.2, 3.45), 40, 11.4, 4.0)


shoot(dict(site=site, window=window, bench=bench, warden=warden))
