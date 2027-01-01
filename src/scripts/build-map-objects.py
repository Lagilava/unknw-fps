#!/usr/bin/env python3
"""The things on the map a player can use: the welder's gas bottles (whole, and after they have gone off), the vending machine,
the crane's control post, the football, a standpipe for the site and the main switch.

  python3 src/scripts/build-map-objects.py && node src/scripts/pack-weapons.mjs assets/world/map-objects.glb

modules/map_objects.ts says where they stand and what they do. Everything but `Lit` shares one painted material in the game."""
import sys, math
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from prop_forge import *
ROOT = Path(__file__).resolve().parents[2]
GALV, STEEL, DARK, RUBBER, BRASS = 0x8f9699, 0x5d6163, 0x26282a, 0x19191a, 0x9a7b44
YELLOW, RED, CREAM, HULL = 0xc98f1e, 0x9c2f22, 0xd8cba6, 0x1f4a42
SOOT, SOOT2 = 0x1b1918, 0x2e2925

def bottle(f, x, z, body, shoulder, h=1.32, r=.115):
    f.lathe([(.085, .015), (r - .006, .02), (r, .035), (r, h - .16)], body, seg=20, at=(x, .1, z))
    f.lathe([(r, h - .16), (r * .97, h - .12), (r * .78, h - .065), (r * .48, h - .03), (r * .4, h - .02), (r * .4, h)], shoulder, seg=20, at=(x, .1, z))
    f.lathe([(.026, 0), (.026, .05), (.018, .055), (.018, .085)], BRASS, "Alloy", 10, (x, h + .1, z)); f.lathe([(.032, 0), (.034, .008), (.032, .022)], DARK, seg=10, at=(x, h + .185, z), flute=(5, .2, 0, .022))
    f.box((x, .92, z + r + .001), (.11, .16, .006), CREAM, r=0); f.plate([(0, .045), (.045, 0), (0, -.045), (-.045, 0)], .003, RED, r=0, at=(x, .945, z + r + .006))

def cart(f, frame, wheel):
    """The trolley the bottles ride on: two bent tubes, a foot plate, two spoked wheels."""
    for s in (-1, 1): f.tube([(s * .2, .1, -.02), (s * .2, .5, -.16), (s * .2, 1.05, -.18), (s * .19, 1.28, -.24), (s * .17, 1.33, -.36)], .016, frame, smooth=4)
    f.tube([(-.17, 1.33, -.36), (.17, 1.33, -.36)], .016, frame); f.tube([(-.15, 1.33, -.36), (.15, 1.33, -.36)], .022, RUBBER, "Rubber")
    f.box((0, .09, .02), (.5, .018, .3), frame, r=.004); f.box((0, .125, .165), (.5, .06, .012), frame, r=.003)
    for y in (.46, .98): f.box((0, y, -.165), (.44, .05, .012), frame, r=.003)
    f.tube([(-.31, .16, -.16), (.31, .16, -.16)], .012, STEEL, "Alloy")
    for s in (-1, 1):
        f.lathe([(.118, -.026), (.15, -.03), (.16, -.014), (.16, .014), (.15, .03), (.118, .026)], RUBBER, "Rubber", 20, (s * .3, .16, -.16), "x"); f.lathe([(.03, -.03), (.035, -.012), (.12, -.01), (.12, .01), (.035, .012), (.03, .03)], wheel, "Alloy", 18, (s * .3, .16, -.16), "x")

def gas_cart():
    f = Forge(51, light=True); cart(f, 0x2d5873, GALV); bottle(f, -.125, .02, 0x232526, 0xcfcec7); bottle(f, .125, .02, 0x6d2420, 0x6d2420, 1.22, .118)
    for y in (.56, 1.0): f.tube([(-.24, y, -.02), (-.23, y, .1), (-.125, y, .143), (0, y, .10), (.125, y, .146), (.235, y, .1), (.24, y, -.02)], .006, GALV, "Alloy", smooth=3)
    for x, top in ((-.125, 1.50), (.125, 1.40)):      # regulators, each with its two dials
        f.lathe([(.034, 0), (.038, .01), (.038, .035), (.02, .05)], BRASS, "Alloy", 14, (x, top, .055), "z")
        for s in (-1, 1): f.lathe([(.03, 0), (.032, .006), (.032, .02), (.027, .022)], GALV, "Alloy", 14, (x + s * .042, top + .05, .05), "z"); f.lathe([(.026, 0), (.026, .003)], CREAM, seg=14, at=(x + s * .042, top + .05, .071), axis="z"); f.box((x + s * .042, top + .056, .0755), (.004, .02, .002), RED, r=0, rz=s * .7)
    for x, c, k in ((-.125, 0x27507a, 0), (.125, 0x8e2f24, 1)):   # hoses looped over the handle, down to the torch
        top = 1.49 - k * .1; f.tube([(x, top, .1), (x * 1.5, top - .12, .19), (x * 1.9, 1.1, .16), (.27, .98 - k * .03, -.1), (.3, 1.18, -.27), (.24, 1.31, -.39), (.17, 1.1, -.42), (.12 + k * .02, .78, -.32), (.2, .62, -.3), (.27, .8, -.33), (.22, 1.22, -.41)], .0085, c, "Rubber", smooth=5)
    f.tube([(.05, .75, .15), (.045, 1.0, .155), (.05, 1.06, .16), (.09, 1.12, .19)], .008, BRASS, "Alloy", smooth=3); f.box((.048, .78, .152), (.028, .16, .028), DARK, r=.006)
    f.plate([(0, .085), (.078, -.05), (-.078, -.05)], .004, YELLOW, r=0, at=(0, 1.17, -.15)); f.box((0, 1.175, -.146), (.012, .05, .004), DARK, r=0); f.box((0, 1.14, -.146), (.012, .012, .004), DARK, r=0)
    return f

def gas_cart_burnt():
    """Thrown on its back: the frame bent, one bottle torn open along its side, the other black."""
    f = Forge(52, light=True)
    with f.at((0, .06, .25), rx=-1.28, rz=.12): cart(f, SOOT2, SOOT); f.lathe([(.085, .015), (.115, .035), (.115, 1.1), (.09, 1.2), (.05, 1.25), (.045, 1.3)], SOOT, seg=18, at=(-.13, .1, .02))
    a = np.linspace(.35, math.tau - .35, 17); r = np.random.default_rng(5)
    with f.at((.36, .13, .1), ry=.7, rz=1.5708):
        open_ = lambda y: .55 * math.exp(-((y - .55) / .28) ** 2)
        def ring(y, k): return [((k + .1 * open_(y) * abs(t - math.pi) / math.pi) * math.sin(t * (1 - .28 * open_(y)) + .28 * open_(y) * math.pi), y + r.normal(0, .004 + .012 * open_(y)), (k + .1 * open_(y) * abs(t - math.pi) / math.pi) * math.cos(t * (1 - .28 * open_(y)) + .28 * open_(y) * math.pi)) for t in a]
        ys = np.linspace(0, 1.0, 13); f.skin([ring(y, .118) for y in ys], 0x3a2019, close=False, caps=False); f.skin([ring(y, .111) for y in ys], 0x54443a, close=False, caps=False, face=(0, 0, 1)); f.lathe([(.05, -.02), (.112, 0), (.118, .01)], SOOT, seg=18); f.lathe([(.118, .99), (.09, 1.08), (.045, 1.12), (.04, 1.16)], SOOT, seg=18)
    for i in range(7):
        t = i * 2.4; d = .35 + .09 * i; f.plate([(-.05, -.02), (.03, -.045), (.055, .02), (-.01, .05)], .006, SOOT2, r=0, at=(d * math.cos(t), .012, d * math.sin(t)), rx=math.pi / 2 + r.normal(0, .15), rz=t)
    return f

def vending():
    f = Forge(53, light=True); W, D, H = 1.0, .74, 1.86; z = D / 2
    f.box((0, .06, 0), (W - .06, .12, D - .06), DARK, r=.01); f.box((0, .1 + H / 2, -.02), (W, H, D - .04), RED, r=.035, seg=3, jitter=.01)
    f.box((0, .1 + H / 2, z - .02), (W - .02, H - .02, .05), RED, r=.02, seg=2); f.box((-.12, 1.16, z), (.68, 1.28, .03), DARK, r=.01)
    f.box((-.12, 1.16, z + .012), (.62, 1.22, .012), 0x0e1214, r=0)
    inks = (0xb33a2a, 0x2c6a5a, 0xd8a531, 0x2f5a8a, 0xd8cba6, 0x7a3f6a)
    f.box((-.12, 1.16, z + .019), (.60, 1.20, .002), 0x6f7a72, "Lit", 0, jitter=0)
    for row in range(5):
        y = .64 + row * .235; f.box((-.12, y - .012, z + .03), (.60, .016, .035), 0xcfd3cd, "Lit", 0, jitter=0); f.box((-.12, y - .012, z + .049), (.60, .022, .003), 0xf0e8cf, "Lit", 0, jitter=0)
        for k in range(6):
            c = inks[(k // 2 + row * 2) % 6]; x = -.37 + k * .1
            f.lathe([(.024, 0), (.03, .008), (.03, .118), (.022, .128)], c, "Lit", 9, (x, y, z + .032), jitter=0); f.box((x, y + .066, z + .0625), (.034, .03, .001), 0xf4efe0, "Lit", 0, jitter=0)
    f.box((0, 1.875, z + .014), (.9, .13, .02), 0xf3ead0, "Lit", 0, jitter=0); f.text("COLD DRINKS", (0, 1.875, z + .0255), .072, 0x8c2a20, "Lit", .001)
    f.box((.35, 1.2, z + .012), (.2, .74, .016), 0xa9aca8, "Alloy", .005); f.box((.35, 1.46, z + .022), (.14, .06, .006), 0x12201c, r=0); f.text("80", (.35, 1.46, z + .0265), .036, 0x8fe0a0, "Lit", .001)
    for i in range(12): f.box((.305 + (i % 3) * .045, 1.375 - (i // 3) * .045, z + .024), (.032, .032, .01), 0xd9d6c8, r=.003)
    f.box((.35, 1.11, z + .022), (.12, .045, .01), DARK, r=.003); f.box((.35, 1.11, z + .028), (.075, .006, .004), 0x050505, r=0); f.lathe([(.022, 0), (.02, .02)], GALV, "Alloy", 12, (.35, .98, z + .02), "z"); f.box((.35, .885, z + .024), (.1, .09, .014), DARK, r=.004)
    f.box((-.12, .34, z + .01), (.6, .2, .02), DARK, r=.008); f.box((-.12, .335, z + .022), (.54, .15, .008), 0x3b4042, r=.003, rx=.08); f.box((-.12, .385, z + .03), (.2, .016, .014), GALV, "Alloy", .004)
    for s in (-1, 1):
        f.text("COLD DRINKS", (s * (W / 2 + .001), 1.45, -.02), .10, CREAM, deep=.003, ry=s * math.pi / 2)
        f.lathe([(.05, 0), (.06, .01), (.06, .2), (.045, .22)], CREAM, seg=14, at=(s * (W / 2 - .055), .98, -.02)); f.box((s * (W / 2), .5, -.02), (.008, .1, .66), CREAM, r=0)
        for zz in (-.28, .26): f.lathe([(.03, 0), (.035, .01), (.02, .03)], DARK, seg=10, at=(s * .42, 0, zz))
    for k in range(9): f.box((0, .35 + k * .05, -z - .002), (.7, .025, .01), DARK, r=0)
    return f

def crane_post():
    f = Forge(54, light=True)
    f.box((0, .03, 0), (.62, .06, .5), STEEL, "Alloy", .008); f.bolts(4, .28, .06, .014, .016, phase=.5)
    f.lathe([(.07, 0), (.07, .02), (.045, .03), (.045, 1.0), (.06, 1.01)], YELLOW, seg=16, at=(0, .06, 0))
    with f.at((0, 1.16, .02), rx=-.42):
        f.box((0, 0, 0), (.5, .36, .2), YELLOW, r=.022, seg=2, jitter=.01); f.box((0, 0, .102), (.44, .30, .008), DARK, r=.004)
        f.lathe([(.055, 0), (.055, .02), (.035, .024), (.035, .04), (.062, .046), (.064, .066), (.05, .078)], RED, seg=18, at=(.12, -.01, .104), axis="z")
        for k, c in enumerate((0x3e6b4c, 0x2f5a8a, 0xd9d6c8)): f.lathe([(.026, 0), (.026, .014), (.018, .018), (.018, .026)], c, seg=12, at=(-.16 + k * .07, .075, .104), axis="z")
        f.lathe([(.03, 0), (.034, .02), (.012, .034), (.010, .12), (.022, .126), (.024, .15), (.012, .162)], RUBBER, "Rubber", 12, (-.1, -.05, .104), "z"); f.box((.12, .105, .108), (.17, .045, .004), CREAM, r=0); f.text("LOWER", (.12, .105, .1115), .024, DARK, deep=.001)
        for s in (-1, 1): f.tube([(s * .27, -.15, .09), (s * .29, -.15, .17), (s * .29, .15, .17), (s * .27, .15, .09)], .011, GALV, "Alloy", smooth=2)
        f.box((0, .19, -.02), (.54, .012, .26), YELLOW, r=.004)
    f.tube([(0, 1.02, -.08), (.03, .7, -.13), (-.04, .3, -.12), (-.1, .03, -.22), (-.32, .025, -.38), (-.6, .022, -.34)], .017, RUBBER, "Rubber", smooth=5)
    f.box((0, 1.66, -.06), (.62, .4, .012), CREAM, r=.004)
    for i in range(7): f.plate([(-.30 + i * .09, 0), (-.255 + i * .09, 0), (-.225 + i * .09, .05), (-.27 + i * .09, .05)], .003, DARK, r=0, at=(0, 1.475, -.052))
    f.text("CRANE", (0, 1.79, -.049), .075, RED, deep=.002); f.text("KEEP CLEAR", (0, 1.685, -.049), .05, DARK, deep=.002); f.text("OF THE LOAD", (0, 1.60, -.049), .05, DARK, deep=.002)
    for s in (-1, 1): f.tube([(s * .2, 1.3, -.075), (s * .2, 1.84, -.075)], .012, GALV, "Alloy")
    return f

def standpipe():
    """The site's water: a riser out of the slab, braced to a stake, a gate valve with its red wheel, two outlets, a coil of hose and a board."""
    f = Forge(56, light=True); BLUE = 0x2b5f86
    f.box((0, .012, 0), (.40, .024, .34), STEEL, "Alloy", .004); f.bolts(4, .19, .024, .013, .016, phase=.5)
    f.lathe([(.075, .02), (.075, .036), (.048, .042), (.044, .06), (.044, .40), (.058, .405), (.058, .43), (.044, .435)], GALV, "Alloy", 20)
    f.lathe([(.062, .43), (.066, .45), (.07, .50), (.066, .55), (.05, .57), (.05, .60), (.058, .605), (.058, .63), (.04, .64), (.036, .70), (.044, .705), (.044, .73), (.036, .735)], BRASS, "Alloy", 20)
    for s in (-1, 1):       # an outlet each side with its lever and claw coupling
        f.lathe([(.03, .04), (.03, .12), (.038, .125), (.038, .16), (.032, .165), (.032, .185)], BRASS, "Alloy", 14, (0, .52, 0), (s, 0, 0)); f.box((s * .105, .575, 0), (.085, .008, .02), RED, r=.003); f.lathe([(.01, 0), (.01, .03)], STEEL, "Alloy", 8, (s * .085, .545, 0))
        for k in (-1, 1): f.box((s * .19, .52 + k * .024, 0), (.014, .012, .018), BRASS, "Alloy", .002)
    f.lathe([(.014, .06), (.014, .15)], STEEL, "Alloy", 10, (0, .50, 0), "z")
    f.box((0, .62, -.13), (.05, 1.24, .05), 0x8a6a41, r=.006); f.tube([(-.05, .33, .0), (-.05, .33, -.11), (.05, .33, -.11), (.05, .33, 0)], .006, GALV, "Alloy")
    f.box((0, 1.10, -.098), (.36, .22, .010), BLUE, r=.004); f.text("WATER", (0, 1.125, -.0915), .062, CREAM); f.text("NOT FOR DRINKING", (0, 1.045, -.0915), .024, CREAM)
    pts = []                # the hose: off the right outlet, down, and round three times on the slab
    for t in np.linspace(0, 1, 46): a = t * math.tau * 3 + 1.2; r = .30 - .05 * t; pts.append((.10 + r * math.cos(a), .05 + .028 * t * 2, .30 + r * .8 * math.sin(a)))
    f.tube([(.185, .52, 0), (.26, .50, .02), (.33, .30, .10), (.32, .08, .30), *pts], .017, 0xb08a2a, "Rubber", 8)
    return f

def wheel():
    """The standpipe's hand wheel, by itself so that it can be turned: about its own z."""
    f = Forge(60, light=True)
    f.tube([(.085 * math.cos(a), .085 * math.sin(a), 0) for a in np.linspace(0, math.tau, 25)], .011, RED)
    for a in range(5): a *= math.tau / 5; f.tube([(.01 * math.cos(a), .01 * math.sin(a), 0), (.085 * math.cos(a), .085 * math.sin(a), 0)], .006, RED)
    f.lathe([(.02, -.012), (.022, .012), (.012, .016)], BRASS, "Alloy", 10, axis="z"); return f

def generator_top():
    """Bolted on a generator's roof: a mast with a caged beacon, high enough to be seen over the blocks, and a sign to both sides."""
    f = Forge(61, light=True)
    f.box((-.30, .012, -.26), (.16, .024, .16), DARK, r=.004); f.bolts(4, .09, .024, .010, .012, at=(-.30, 0, -.26), phase=.78)
    f.tube([(-.30, .02, -.26), (-.30, .86, -.26)], .022, GALV, "Alloy", 10); f.tube([(-.30, .42, -.26), (-.30, .02, .02)], .010, GALV, "Alloy", 7); f.tube([(-.30, .42, -.26), (-.05, .02, -.26)], .010, GALV, "Alloy", 7)
    f.lathe([(.03, .84), (.085, .86), (.095, .875), (.095, .915), (.085, .925), (.07, .925)], DARK, seg=20, at=(-.30, 0, -.26)); f.lathe([(.074, 1.125), (.08, 1.13), (.072, 1.16), (.03, 1.18), (.004, 1.182)], DARK, seg=20, at=(-.30, 0, -.26))
    for i in range(6): a = i * math.tau / 6; f.tube([(-.30 + .088 * math.sin(a), .91, -.26 + .088 * math.cos(a)), (-.30 + .096 * math.sin(a), 1.02, -.26 + .096 * math.cos(a)), (-.30 + .072 * math.sin(a), 1.14, -.26 + .072 * math.cos(a))], .0045, STEEL, "Alloy", 5, smooth=2)
    for x in (.0, .86): f.box((x, .09, .18), (.035, .18, .05), DARK, r=.005)
    f.box((.43, .26, .18), (1.06, .25, .09), DARK, r=.014, seg=2)
    for s in (-1, 1): f.box((.43, .26, .18 + s * .046), (1.0, .19, .006), 0x0a0c0c, r=0)
    f.tube([(-.05, .25, .18), (-.14, .20, .05), (-.28, .22, -.22)], .008, RUBBER, "Rubber", 6, smooth=3)
    return f

def generator_lamp():
    f = Forge(62, light=True); f.lathe([(.062, .925), (.066, .95), (.066, 1.09), (.055, 1.12), (.0, 1.126)], 0xffffff, "Lit", 20, (-.30, 0, -.26)); return f

def generator_words():
    f = Forge(63, light=True)
    f.text("POWER ON", (.43, .26, .2305), .135, 0xffffff, "Lit", deep=.003); f.text("POWER ON", (.43, .26, .1295), .135, 0xffffff, "Lit", deep=.003, ry=math.pi); return f

COPPER, SLATE, CERAMIC, TIMBER = 0xa8633a, 0x33393b, 0x5b2f1f, 0x7d5a34

def switch():
    """The main switch: a steel cabinet on a footing, a slate panel with copper bars and jaws, a lamp for each generator and one
    for the water, and three cables off the porcelain on its roof, along the ground to the crane."""
    f = Forge(57, light=True); z = .26
    f.box((0, .09, 0), (1.9, .18, .86), 0x8b8a84, r=.02, seg=2)
    for x in (-.78, .78): f.box((x, 1.12, -.02), (.1, 1.9, .5), HULL, r=.012)
    f.box((0, 1.12, -.2), (1.5, 1.9, .1), HULL, r=.012); f.box((0, .3, -.02), (1.5, .26, .5), HULL, r=.012); f.box((0, 2.1, .0), (1.72, .1, .62), HULL, r=.02, seg=2)
    f.box((0, 1.1, -.12), (1.44, 1.34, .05), SLATE, r=.006); f.bolts(4, .85, 0, .018, .02, at=(0, 1.1, -.095), axis="z", phase=.8)
    for s in (-1, 1):       # louvred cheeks and lifting eyes
        for k in range(8): f.box((s * .835, .66 + k * .1, -.02), (.012, .05, .34), DARK, r=0, rz=s * .3)
        f.lathe([(.05, -.012), (.06, 0), (.05, .012)], STEEL, "Alloy", 14, (s * .7, 2.2, -.12), "x")
    for s in (-1, 0, 1):    # a bar down to each jaw, the jaw, and the hinge below that the blade turns in
        x = s * .36
        f.box((x, 1.58, -.075), (.075, .3, .022), COPPER, "Alloy", .003); f.box((x, .74, -.075), (.075, .26, .022), COPPER, "Alloy", .003)
        for k in (-1, 1): f.box((x + k * .026, 1.41, -.005), (.012, .13, .13), COPPER, "Alloy", .003, rz=k * .06); f.box((x + k * .026, .9, -.005), (.012, .12, .13), COPPER, "Alloy", .003)
        f.lathe([(.03, -.05), (.03, .05)], STEEL, "Alloy", 10, (x, .9, .02), "x")
        for y in (1.68, 1.5, .68): f.lathe([(.018, 0), (.018, .012), (.01, .014)], BRASS, "Alloy", 6, (x, y, -.063), "z")
        # porcelain on the roof: ribbed, with the cable's shoe on top
        f.lathe([(.07, 0), (.07, .03), (.045, .04), (.085, .07), (.045, .09), (.08, .12), (.045, .14), (.07, .17), (.04, .19), (.03, .24)], CERAMIC, seg=18, at=(x, 2.15, -.05)); f.lathe([(.034, 0), (.034, .05), (.02, .06)], COPPER, "Alloy", 12, (x, 2.38, -.05))
        f.tube([(x, 2.42, -.05), (x, 2.5, -.2), (x * 1.15, 2.3, -.5), (x * 1.3, 1.2, -.72), (x * 1.35, .25, -.86), (x * 1.5, .05, -1.3), (x * 1.9, .045, -2.6), (x * 1.2 + .15 * math.sin(s * 3 + 1), .045, -4.6), (x * 1.6, .045, -6.6), (x * 1.4, .045, -8.9)], .034, RUBBER, "Rubber", 9, smooth=4)
    for k in range(4):      # the lamps' bezels; the glass itself is lit in the game
        x = -.54 + k * .36; f.lathe([(.075, 0), (.078, .012), (.062, .03), (.055, .03), (.052, .012)], STEEL, "Alloy", 18, (x, 1.86, -.095), "z")
        f.box((x, 1.755, -.09), (.12, .05, .006), CREAM, r=0)
        if k < 3: f.text(str(k + 1), (x, 1.755, -.0865), .04, DARK, deep=.001)
        else:
            f.lathe([(.011, 0), (.011, .001)], 0x2b6f9e, seg=12, at=(x, 1.75, -.0865), axis="z"); f.plate([(-.0095, 0), (.0095, 0), (0, .022)], .001, 0x2b6f9e, r=0, at=(x, 1.755, -.0862))
    f.box((0, 2.0, z + .02), (1.5, .17, .02), CREAM, r=.004); f.text("MAIN SWITCH", (0, 2.0, z + .0315), .11, RED, deep=.002)
    with f.at((0, .3, z - .03)):
        f.box((0, 0, 0), (1.5, .2, .012), YELLOW, r=0)
        for i in range(8): f.plate([(-.72 + i * .19, -.1), (-.63 + i * .19, -.1), (-.56 + i * .19, .1), (-.65 + i * .19, .1)], .003, DARK, r=0, at=(0, 0, .007))
    return f

def switch_lever():
    """Three copper blades on one bar, standing up from their hinge: this is the switch closed."""
    f = Forge(58, light=True)
    for s in (-1, 0, 1): f.box((s * .36, .27, 0), (.03, .6, .06), COPPER, "Alloy", .004); f.box((s * .36, .47, .045), (.05, .07, .05), DARK, r=.004)
    f.tube([(-.42, .47, .075), (.42, .47, .075)], .022, DARK)
    for s in (-1, 1): f.tube([(s * .12, .47, .075), (s * .12, .47, .2), (s * .12, .5, .25)], .014, STEEL, "Alloy", smooth=2)
    f.lathe([(.026, -.17), (.034, -.15), (.031, 0), (.034, .15), (.026, .17)], RED, seg=16, at=(0, .5, .25), axis="x"); return f

def ball(R=.15):
    """A football: twelve dark pentagons, twenty pale hexagons, stitched in."""
    f = Forge(55); g = (1 + 5 ** .5) / 2; ico = [Vector(p).normalized() for a in (-1, 1) for b in (-g, g) for p in ((0, a, b), (a, b, 0), (b, 0, a))]
    edge = min((ico[0] - q).length for q in ico[1:]); near = lambda p: [q for q in ico if 1e-6 < (p - q).length < edge * 1.05]
    faces = [(q, [q * 2 / 3 + n / 3 for n in near(q)], 0x23272b) for q in ico]; seen = set()
    for i, a in enumerate(ico):
        for j, b in enumerate(ico):
            for k, c in enumerate(ico):
                if i < j < k and max((a - b).length, (b - c).length, (a - c).length) < edge * 1.05: faces.append((a + b + c, [p * 2 / 3 + q / 3 for p in (a, b, c) for q in (a, b, c) if p is not q], 0xe2ddcf))
    for mid, rim, col in faces:
        n = mid.normalized(); u = (rim[0] - n * rim[0].dot(n)).normalized(); v = n.cross(u); rim = sorted(rim, key=lambda p: math.atan2(p.dot(v), p.dot(u))); c = sum(rim, Vector()) / len(rim); m = len(rim)
        outline = [rim[i].lerp(rim[(i + 1) % m], t / 3) for i in range(m) for t in range(3)]; bm = bmesh.new()
        rings = [[bm.verts.new((c.lerp(p, k)).normalized() * R * (1 if k < .97 else .968)) for p in outline] for k in (.35, .7, .93, 1.0)]; hub = bm.verts.new(c.normalized() * R)
        for i in range(len(outline)): j = (i + 1) % len(outline); bm.faces.new((hub, rings[0][i], rings[0][j])); [bm.faces.new((A[i], B[i], B[j], A[j])) for A, B in zip(rings, rings[1:])]
        f.take(bm, col, "Rubber", sharp=60, jitter=.03, face=tuple(n))
    return f

props = dict(GasCart=gas_cart(), GasCartBurnt=gas_cart_burnt(), Vending=vending(), CranePost=crane_post(), Standpipe=standpipe(), Switch=switch(), SwitchLever=switch_lever(), Wheel=wheel(), GenTop=generator_top(), GenLamp=generator_lamp(), GenWords=generator_words(), Ball=ball())
for n, f in props.items():
    if n == "Ball": continue
    lit = [p[3].copy() for p in f.parts]; f.shade(rays=40)
    for p, c in zip(f.parts, lit):
        if p[5] == "Lit": p[3] = c      # it is a lamp: nothing shades it
write(ROOT / "assets/world/map-objects.glb", props)
