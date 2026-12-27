#!/usr/bin/env python3
"""The street furniture: what stands on the pavements of the avenue, and hangs in its alleys.

  python3 src/scripts/build-furniture.py && node src/scripts/pack-weapons.mjs assets/world/furniture.glb

placeKit in exterior_map.js puts the pieces out and merges them into one mesh per material. Materials: Enamel (painted
metal), Alloy (bare metal), Rubber (plastic and rubber), Timber, Cloth, Glass, Lamp, Red."""
import sys, math
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from prop_forge import *
ROOT = Path(__file__).resolve().parents[2]
IRON, GALV, DARK, BRASS = 0x343a3a, 0x8b9090, 0x1c1f20, 0x9a7b44

def hydrant():
    f = Forge(2, light=True); RED, CAP = 0x8e2f24, 0x9b9a92
    f.lathe([(.165, 0), (.17, .008), (.17, .034), (.13, .04), (.112, .06), (.106, .10), (.104, .36), (.112, .385), (.148, .392), (.15, .42), (.112, .426), (.110, .44), (.112, .55), (.118, .57), (.144, .575), (.146, .598), (.128, .605)], RED, seg=28)
    f.lathe([(.128, .604), (.13, .62), (.122, .655), (.10, .69), (.066, .716), (.04, .726), (.038, .738)], CAP, seg=28, flute=(8, .10, .62, .71))
    f.lathe([(.03, .736), (.028, .775), (.018, .782)], CAP, seg=5, sharp=20); f.bolts(8, .15, .034, .012, .016); f.bolts(8, .131, .42, .009, .013, phase=.5); f.bolts(8, .131, .598, .008, .010, phase=.25)
    for s in (-1, 1):                                          # two hose nozzles with their caps and chains
        f.lathe([(.062, .09), (.062, .125), (.052, .13), (.05, .152)], RED, seg=18, at=(0, .485, 0), axis=(s, 0, 0)); f.lathe([(.066, .15), (.068, .158), (.066, .19), (.05, .2), (.02, .202)], CAP, seg=18, at=(0, .485, 0), axis=(s, 0, 0), flute=(6, .07, .155, .192)); f.lathe([(.02, .2), (.019, .225)], CAP, seg=5, at=(0, .485, 0), axis=(s, 0, 0), sharp=20)
        f.tube([(s * .17, .425, .012), (s * .165, .36, .035), (s * .14, .335, .055), (s * .11, .36, .06), (s * .102, .40, .05)], .0055, 0x5d5a54, "Alloy", 5, 4)
    f.lathe([(.08, .08), (.08, .12), (.07, .126), (.068, .15)], RED, seg=22, at=(0, .47, 0), axis="z"); f.lathe([(.086, .148), (.088, .158), (.086, .196), (.066, .208), (.024, .21)], CAP, seg=22, at=(0, .47, 0), axis="z", flute=(8, .06, .155, .198)); f.lathe([(.022, .208), (.021, .236)], CAP, seg=5, at=(0, .47, 0), axis="z", sharp=20)
    f.text("OPEN", (0, .628, .121), .02, CAP, deep=.006, rx=-.35); f.box((0, .008, 0), (.52, .02, .52), 0x77736a, "Alloy", .006)
    return f

def meter():
    f = Forge(3, light=True); BODY = 0x4c5557
    f.lathe([(.075, 0), (.078, .01), (.07, .022), (.042, .034), (.036, .06), (.034, .075), (.0305, .085), (.0305, 1.08), (.034, 1.085)], GALV, "Alloy", 16); f.bolts(4, .057, .018, .009, .012, phase=.5)
    f.lathe([(.034, 1.05), (.046, 1.06), (.046, 1.1), (.052, 1.12)], BODY, seg=16)
    out = [(-.07, 0), (.07, 0), (.082, .05), (.088, .15)] + [(.088 * math.cos(a), .19 + .1 * math.sin(a)) for a in np.linspace(.0, math.pi, 9)] + [(-.088, .15), (-.082, .05)]
    f.plate(out, .125, BODY, r=.026, seg=2, at=(0, 1.115, 0)); f.plate([(x * .84, y * .9 + .012) for x, y in out], .145, 0x565f61, r=.012, seg=1, at=(0, 1.115, 0))
    for s in (1, -1):
        with f.at((0, 0, 0), ry=0 if s > 0 else math.pi):
            arc = [(.062 * math.cos(a), .06 * math.sin(a)) for a in np.linspace(-.35, math.pi + .35, 9)]; f.plate(arc, .01, DARK, r=.003, at=(0, 1.318, .074)); f.plate([(x * .84, y * .84 + .002) for x, y in arc], .012, 0x20282b, "Glass", r=.003, at=(0, 1.318, .076))
            f.box((0, 1.318, .0745), (.06, .034, .013), 0xb9bba4, "Rubber", .003); f.box((0, 1.232, .074), (.1, .046, .008), 0xa9aba6, "Alloy", .003)
            if s > 0: f.box((.026, 1.232, .08), (.005, .03, .004), DARK, "Rubber", .001); f.lathe([(.017, 0), (.016, .012), (.011, .015)], 0xb4b6b1, "Alloy", 14, (-.022, 1.232, .077), "z"); f.box((-.022, 1.232, .094), (.03, .008, .01), 0xb4b6b1, "Alloy", .003)
            f.box((0, 1.168, .0735), (.094, .052, .004), 0xc9b45a if s > 0 else 0xc8c5b8, "Rubber", .001); f.text("2 HOUR", (0, 1.166, .077), .015, DARK, "Rubber", .001)
    f.lathe([(.021, 0), (.02, .008), (.013, .01)], 0x8b9090, "Alloy", 12, (.089, 1.2, 0), "x"); return f

def lamp():
    f = Forge(4, light=True); PAINT = 0x3a4442          # the lens sits at (1.3, 6.885, 0): the baked light counts on it
    with f.at((0, .12, 0)):
        f.lathe([(.21, 0), (.215, .012), (.21, .05), (.17, .06), (.155, .09), (.145, .13), (.14, .62), (.15, .66), (.165, .68), (.165, .71), (.13, .73), (.095, .80), (.085, .84), (.1, .85), (.1, .88), (.082, .9), (.076, 1.0)], PAINT, seg=8, sharp=25); f.bolts(4, .178, .055, .014, .02, phase=.5)
    f.lathe([(.074, .98), (.066, 3.), (.054, 6.4), (.05, 6.78), (.056, 6.79), (.056, 6.84), (.03, 6.88), (.012, 6.95)], PAINT, seg=14); f.box((0, .37, .142), (.115, .34, .02), 0x333c3a, r=.008); f.lathe([(.009, 0), (.008, .01)], BRASS, "Alloy", 6, (.035, .37, .15), "z")
    for y in (2.6, 6.2): f.lathe([(.075, y), (.078, y + .008), (.078, y + .05), (.075, y + .058)], 0x2f3836, seg=14)
    f.tube([(.02, 6.32, 0), (.16, 6.62, 0), (.44, 6.88, 0), (.8, 6.99, 0), (1.02, 7.0, 0)], [.036, .034, .031, .029, .029], PAINT, seg=10, smooth=5); f.tube([(.03, 6.05, 0), (.3, 6.5, 0), (.56, 6.92, 0)], .013, PAINT, seg=6, smooth=4)
    def ring(x, w, top, bot): return [(x, 7.0 + top * math.sin(a) if math.sin(a) > 0 else 6.965 + bot * math.sin(a), w * math.cos(a) * (abs(math.cos(a)) ** -.25 if abs(math.cos(a)) > .01 else 1)) for a in np.linspace(0, math.tau, 16, endpoint=False)]
    f.skin([ring(.92, .03, .03, .02), ring(.96, .055, .045, .03), ring(1.06, .10, .062, .045), ring(1.24, .16, .078, .055), ring(1.42, .168, .072, .055), ring(1.55, .13, .05, .045), ring(1.62, .06, .02, .02)], 0x7c8482, "Alloy")
    f.lathe([(.024, 0), (.026, .02), (.026, .055), (.018, .066)], 0x55606a, "Rubber", 12, (1.2, 7.07, 0)); f.soft((1.3, 6.9, 0), (.5, .05, .27), 0xffffff, "Lamp", .5, 1); f.box((0, 1.55, .073), (.15, .2, .006), 0xb9b6a8, "Alloy", .002); f.text("37", (0, 1.57, .077), .07, DARK, "Rubber", .001)
    return f

def bench():
    f = Forge(5, light=True); W = 2.4
    for x in (-1.06, 0, 1.06):                                # cast ends, drawn in one line: foot, seat, back
        flat = [(-1, -.38), (1, -.38), (1, .38), (-1, .38)]; T = "Enamel"
        f.tube([(x, .02, -.27), (x, .1, -.255), (x, .27, -.2), (x, .405, -.235), (x, .425, -.19), (x, .41, .05), (x, .43, .2), (x, .52, .265), (x, .75, .315), (x, 1.02, .36)], .026, IRON, T, smooth=4, section=flat, up=(1, 0, 0))
        f.tube([(x, .02, .33), (x, .12, .30), (x, .27, .21), (x, .41, .16)], .026, IRON, T, smooth=4, section=flat, up=(1, 0, 0)); f.tube([(x, .27, -.2), (x, .21, 0), (x, .27, .21)], .018, IRON, T, smooth=5, section=flat, up=(1, 0, 0))
        for z in (-.27, .33): f.lathe([(.05, 0), (.05, .014), (.03, .024)], IRON, seg=12, at=(x, 0, z)); f.lathe([(.011, .02), (.01, .034)], GALV, "Alloy", 6, (x, 0, z))
        if x: f.tube([(x, .425, -.215), (x, .54, -.25), (x, .63, -.225), (x, .655, -.1), (x, .645, .1), (x, .66, .27)], .02, IRON, T, smooth=5, section=[(-1.1, -.5), (1.1, -.5), (1.1, .5), (-1.1, .5)], up=(1, 0, 0))
    tone = [0x8d6b46, 0x94714b, 0x7f5f3e, 0x9a7951]
    for i, z in enumerate((-.185, -.095, -.005, .085, .172)): f.box((0, .452 + (.006 if i in (0, 4) else 0), z), (W, .036, .078), tone[i % 4], "Timber", .009, rz=0, jitter=.12, uv=1.1)
    for i, (y, z) in enumerate(((.60, .262), (.70, .282), (.80, .302), (.90, .321), (.985, .337))): f.box((0, y, z), (W, .076, .032), tone[(i + 2) % 4], "Timber", .009, rx=.2, jitter=.12, uv=1.1)
    for x in (-1.06, 0, 1.06):
        for z in (-.185, -.005, .172): f.lathe([(.011, 0), (.011, .004), (.006, .007)], GALV, "Alloy", 8, (x, .469, z))
        for y, z in ((.60, .245), (.80, .285), (.985, .32)): f.lathe([(.011, 0), (.011, .004), (.006, .007)], GALV, "Alloy", 8, (x, y, z), (0, .2, -1))
    f.box((0, .80, .283), (.17, .045, .004), BRASS, "Alloy", .002, rx=.2); return f

def bin_():
    f = Forge(6, light=True); G = 0x2f4138
    f.lathe([(.235, .05), (.25, .06), (.27, .8), (.262, .81)], DARK, "Rubber", 24)
    for i in range(22):
        with f.at((0, 0, 0), ry=i / 22 * math.tau): f.tube([(0, .055, .235), (0, .2, .268), (0, .5, .291), (0, .8, .3), (0, .875, .318)], .017, G, smooth=1, section=[(-1, -.22), (1, -.22), (1, .22), (-1, .22)], up=(0, 0, 1))
    for y, r in ((.075, .245), (.44, .284), (.83, .3)): f.lathe([(r, y), (r + .007, y + .003), (r + .007, y + .032), (r, y + .035)], G, seg=28)
    f.lathe([(.2, .0), (.21, .006), (.2, .045), (.22, .058)], G, seg=20)
    f.skin([[(r * math.sin(a), y, r * math.cos(a)) for a in np.linspace(0, math.tau, 28, endpoint=False)] for r, y in ((.335, .868), (.345, .876), (.342, .90), (.30, .945), (.21, .972), (.165, .975), (.155, .965), (.153, .90), (.153, .86))], G, caps=False)
    f.lathe([(.15, .855), (.15, .862)], 0x0b0c0c, "Rubber", 20); f.box((.0, .6, .306), (.15, .1, .006), 0xb9b6a8, "Alloy", .003); f.text("LITTER", (0, .6, .31), .028, G, "Rubber", .002)
    f.soft((.05, .885, .03), (.16, .07, .1), 0xb8b2a2, "Rubber", .6, 1, folds=.02, seed=4); f.lathe([(.034, 0), (.042, .11), (.044, .115)], 0xd4cfc2, "Rubber", 14, (-.07, .86, .05), (.4, 1, .3)); return f

def news(col, title, seed):
    f = Forge(seed, light=True)
    for x in (-.17, .17):
        for z in (-.15, .15): f.box((x, .17, z), (.035, .3, .035), GALV, "Alloy", .004); f.box((x, .008, z), (.07, .014, .07), GALV, "Alloy", .003)
    f.box((0, .33, 0), (.44, .03, .4), DARK, r=.005); f.box((0, .73, 0), (.46, .78, .42), col, r=.022, seg=3); f.box((0, .74, .205), (.41, .69, .03), col, r=.012, seg=2)
    f.box((0, .82, .216), (.345, .42, .014), DARK, r=.006); f.box((0, .82, .2205), (.30, .375, .012), 0x9fb0b0, "Glass", .003)
    f.box((0, .845, .2235), (.262, .30, .007), 0xc9c4b2, "Rubber", .001); f.box((0, .945, .2275), (.235, .045, .001), 0x3a3936, "Rubber", 0); f.box((-.055, .83, .2275), (.125, .13, .001), 0x7d7a72, "Rubber", 0)
    for i in range(7): f.box((.065, .885 - i * .019, .2275), (.09, .006, .001), 0x6d6a63, "Rubber", 0)
    for i in range(3): f.box((0, .745 - i * .017, .2275), (.22, .006, .001), 0x6d6a63, "Rubber", 0)
    f.tube([(-.13, .575, .222), (-.13, .575, .252), (.13, .575, .252), (.13, .575, .222)], .009, GALV, "Alloy", 8); f.text(title, (0, .485, .2215), .05, 0xe6dfc9, "Rubber", .003)
    f.box((.1, 1.2, .02), (.2, .2, .3), col, r=.02, seg=3); f.box((.1, 1.2, .173), (.14, .13, .012), 0xa5a8a4, "Alloy", .004); f.box((.13, 1.225, .181), (.005, .035, .004), DARK, "Rubber", .001); f.lathe([(.013, 0), (.012, .012)], 0xb4b6b1, "Alloy", 12, (.075, 1.225, .177), "z"); f.box((.1, 1.165, .181), (.07, .025, .006), DARK, "Rubber", .002)
    f.box((-.12, 1.125, 0), (.2, .012, .36), 0x6b6d6a, "Alloy", .003); f.box((0, .72, -.212), (.3, .22, .004), 0xb8b09a, "Rubber", .001); f.text("SOLD OUT", (0, .74, -.216), .04, 0x7a2f26, "Rubber", .001, ry=math.pi)
    for s in (-1, 1): f.box((s * .232, .74, .04), (.006, .24, .3), 0xd9d2bd, "Rubber", .001); f.text(title, (s * .237, .76, .04), .055, col, "Rubber", .001, ry=s * math.pi / 2)
    return f

def bollard():
    f = Forge(8, light=True)
    f.lathe([(.12, 0), (.125, .01), (.12, .06), (.1, .075), (.092, .1), (.088, .14), (.082, .62), (.09, .64), (.098, .65), (.098, .675), (.088, .69), (.085, .78), (.095, .795), (.095, .815), (.078, .83), (.066, .86), (.036, .885), (.012, .892)], IRON, seg=20, flute=(10, .07, .16, .6))
    f.lathe([(.0862, .70), (.0868, .702), (.0868, .77), (.0862, .772)], 0xc9c8c0, "Rubber", 20); f.bolts(4, .108, .058, .009, .012, phase=.5); return f

def signal():
    f = Forge(9, light=True); BLACK, EDGE = 0x24292a, 0x15181a            # one head, the middle lens at the origin plus .0; lenses are put in by the game
    for i in range(3):
        y = .3 - i * .33; f.box((0, y, -.02), (.36, .322, .22), BLACK, r=.03, seg=3); f.box((0, y, .092), (.31, .28, .02), BLACK, r=.012)
        f.lathe([(.142, .1), (.142, .122), (.122, .124), (.121, .104)], EDGE, "Rubber", 22, (0, y, 0), "z")
        a = np.linspace(-.45, math.pi + .45, 17); rim = lambda r, z0, droop: [(r * math.cos(t), y + r * math.sin(t), z0 + droop * max(0, .35 + .65 * math.sin(t))) for t in a]
        f.skin([rim(.136, .11, 0), rim(.14, .13, .20), rim(.134, .13, .20), rim(.129, .11, 0)], EDGE, "Rubber", close=False, caps=False)
        for s in (-1, 1): f.lathe([(.012, 0), (.012, .012)], GALV, "Alloy", 6, (s * .18, y - .1, .03), (s, 0, 0))
    out = [(-.3, -.6), (.3, -.6), (.33, -.57), (.33, .54), (.3, .57), (-.3, .57), (-.33, .54), (-.33, -.57)]; f.plate(out, .008, EDGE, r=.002, at=(0, -.015, .03)); f.plate([(x * .97, y * .985) for x, y in out], .004, 0x1b1e1f, r=0, at=(0, -.015, .036))
    f.lathe([(.04, .46), (.045, .5), (.045, .6), (.03, .62)], GALV, "Alloy", 12, (0, 0, -.02)); f.lathe([(.035, -.62), (.035, -.52)], GALV, "Alloy", 10, (0, 0, -.02)); f.box((0, -.03, -.15), (.1, .5, .05), GALV, "Alloy", .008); return f

def bag(seed):
    f = Forge(seed, light=True); bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=3, radius=1); rng = np.random.default_rng(seed); o = Vector(rng.random(3) * 40)
    for v in bm.verts:
        p = v.co.copy(); a = math.atan2(p.x, p.z); up = max(0, p.y)
        lump = noise.noise(p * 1.1 + o) * .22 + noise.noise(p * 2.6 + o) * .10; pull = abs(noise.noise(Vector((a * 2.6, p.y * .9, seed)))) ** .6
        r = 1 + lump - up ** 2.2 * (.62 + .12 * math.cos(a * 9 + 3 * noise.noise(p * 2 + o))) - .16 * pull * (.25 + up) - .035 * abs(noise.noise(p * 7 + o))
        q = p * r; v.co = Vector((q.x * .37, max(q.y * .33 + .27, .012 + .02 * abs(lump)), q.z * .34))
        if q.y * .33 + .27 < .06: v.co.x *= 1.1; v.co.z *= 1.1
    f.take(bm, 0x232527, "Bag", sharp=60, jitter=.1); top = .27 + .33 * .4
    f.lathe([(.075, 0), (.032, .05), (.026, .065), (.034, .08), (.075, .13), (.085, .145), (.06, .14), (.02, .1)], 0x202224, "Bag", 14, (.0, .40, 0), (.15, 1, .1), flute=(5, .3, .0, .2), sharp=60); f.lathe([(.031, 0), (.033, .008), (.031, .016)], 0x9b8b34, "Rubber", 10, (.008, .458, .006), (.15, 1, .1)); return f

def pallet():
    f = Forge(11, light=True); r = f.rng; W = [0x9c8462, 0xa98f6a, 0x8d7657, 0xb0986f]
    for i in range(7): f.box((r.normal(0, .004), .137, -.55 + i * .1833 + r.normal(0, .005)), (1.2, .018, .118 if i % 3 else .14), W[i % 4], "Timber", .003, 1, ry=r.normal(0, .006), jitter=.14)
    for x in (-.55, 0, .55):
        f.box((x, .12, 0), (.1, .018, 1.2), W[1], "Timber", .003, 1); f.box((x, .011, 0), (.1, .02, 1.2), W[2], "Timber", .003, 1)
        for z in (-.54, 0, .54): f.box((x, .066, z), (.1, .09, .12), W[(int(x * 9) + int(z * 5)) % 4], "Timber", .004, 1, jitter=.14)
    return f

def bucket():
    f = Forge(12, light=True); a = np.linspace(0, math.tau, 24, endpoint=False)
    f.skin([[(r * math.sin(t), y, r * math.cos(t)) for t in a] for r, y in ((.19, .02), (.195, .0), (.2, .02), (.225, .2), (.232, .205), (.232, .215), (.227, .22), (.262, .47), (.272, .475), (.272, .49), (.26, .493), (.255, .47), (.205, .06), (.01, .058))], 0x99a0a0, "Alloy", caps=False)
    for s in (-1, 1): f.box((s * .268, .44, 0), (.012, .06, .05), 0x8b9090, "Alloy", .004)
    f.tube([(-.272, .45, 0), (-.265, .4, .13), (-.15, .34, .245), (0, .325, .275), (.15, .34, .245), (.265, .4, .13), (.272, .45, 0)], .005, 0x8b9090, "Alloy", 6, 4); f.lathe([(.014, -.06), (.015, -.05), (.015, .05), (.014, .06)], 0x8d6b46, "Timber", 10, (0, .326, .276), "x"); return f

def lumber():
    f = Forge(13, light=True); r = f.rng; x = 0
    for i in range(8):
        w, h = (.145, .095, .195, .07, .145, .22, .095, .12)[i], (2.4, 2.1, 2.7, 2.4, 1.8, 2.4, 2.6, 2.2)[i]; lean = .17 + r.normal(0, .012)
        f.box((x + w / 2, h / 2 * math.cos(lean) + .01, -.02 - h / 2 * math.sin(lean) + .19 * 2), (w, h, .022 + .02 * (i % 3 == 0)), (0xb49a72, 0xa68a62, 0xc0a67c, 0x97805c)[i % 4], "Timber", .003, 1, rx=-lean, rz=r.normal(0, .012), jitter=.15); x += w + .05 + r.random() * .05
    return f

def wash(kind, col, seed):
    """Hung from the line at y = 0, by its top edge, along z."""
    f = Forge(seed, light=True); N, M = 9, 7
    outline = {"sheet": lambda v: (0, 1), "towel": lambda v: (.12, .88), "shirt": lambda v: ((0, 1) if v < .3 else (.2, .8)), "trousers": lambda v: (.2, .8)}[kind]; W, H = {"sheet": (1.05, 1.25), "towel": (.8, .8), "shirt": (.95, .72), "trousers": (.7, 1.0)}[kind]
    for leg in ((0, .47), (.53, 1)) if kind == "trousers" else ((0, 1),):
        R = []
        for j in range(M + 1):
            v = j / M; lo, hi = outline(v); a, b = (lo + (hi - lo) * leg[0], lo + (hi - lo) * leg[1]) if v > .3 or kind != "trousers" else (lo + (hi - lo) * leg[0], lo + (hi - lo) * leg[1] + (.06 * (hi - lo) if leg[0] == 0 else 0)); row = []
            for i in range(N + 1):
                u = a + (b - a) * i / N; pin = abs(((u * 2) % 1) - .5) * 2; sag = .035 * (1 - pin) * (1 - v * .6)
                x = .055 * v * math.sin(u * 15 + seed + 2 * v) + .03 * noise.noise(Vector((u * 4, v * 3, seed))) + .05 * v * v; row.append((x, -v * H - sag, (u - .5) * W * (1 - .05 * v)))
            R.append(row)
        for s in (0, 1): f.skin([[(x + s * .004, y, z) for x, y, z in (row if s else row[::-1])] for row in R], col, "Cloth", close=False, caps=False, sharp=80, jitter=.02)
    for z in (-.3, .0, .3): f.box((0, .005, z * W), (.02, .07, .012), 0xb49a72, "Timber", .003, 1)
    return f

def pipe():
    f = Forge(15, light=True); a = np.linspace(0, math.tau, 20, endpoint=False)
    f.skin([[(r * math.sin(t), r * math.cos(t), z) for t in a] for r, z in ((.13, -1.7), (.155, -1.7), (.155, 1.44), (.165, 1.48), (.195, 1.52), (.2, 1.53), (.2, 1.7), (.172, 1.7), (.168, 1.53), (.13, 1.5), (.13, -1.7))], 0x9a5b3f, "Clay", caps=False); return f

def beacon():
    f = Forge(16, light=True); f.lathe([(.045, 0), (.05, .01), (.05, .035), (.075, .045)], 0xa8782a, seg=14); f.lathe([(.07, .044), (.076, .05), (.076, .09), (.07, .13), (.05, .158), (.02, .17)], 0xffffff, "Red", 16, flute=(16, .05, .055, .15)); f.box((0, .1, 0), (.17, .012, .03), DARK, r=.004); return f

def grate():
    """The edge of a tree bed: sawn stone kerbs, mitred, sunk to different depths, round 3.6 by 5.5 m."""
    f = Forge(17, light=True); r = f.rng
    for s in (-1, 1):
        z = -2.75
        while z < 2.74: L = min(r.uniform(.8, 1.1), 2.75 - z); L = 2.75 - z if 2.75 - z - L < .35 else L; f.box((s * 1.72, .145 + r.normal(0, .004), z + L / 2), (.16, .25, L - .012), 0xaaa396, "Stone", .014, 2, rz=r.normal(0, .008), jitter=.1); z += L
        x = -1.64
        while x < 1.63: L = min(r.uniform(.8, 1.1), 1.64 - x); L = 1.64 - x if 1.64 - x - L < .35 else L; f.box((x + L / 2, .145 + r.normal(0, .004), s * 2.67), (L - .012, .25, .16), 0xaaa396, "Stone", .014, 2, jitter=.1); x += L
    bm = bmesh.new(); bmesh.ops.create_grid(bm, x_segments=22, y_segments=32, size=1)
    for v in bm.verts:
        x, z = v.co.x * 1.66, v.co.y * 2.6; d = math.hypot(x, z); v.co = Vector((x, .20 + .05 * math.exp(-d * d * 1.1) + .035 * noise.noise(Vector((x * 2.1, z * 2.1, 3))) + .014 * noise.noise(Vector((x * 9, z * 9, 1))), z))
    f.take(bm, 0x5c4c39, "Soil", sharp=80); return f

props = dict(Hydrant=hydrant(), Meter=meter(), Lamppost=lamp(), Bench=bench(), Bin=bin_(), NewsA=news(0x2c4660, "TIMES", 21), NewsB=news(0xa8782a, "POST", 22), NewsC=news(0x33523f, "FREE", 23), Bollard=bollard(), Signal=signal(),
             BagA=bag(31), BagB=bag(32), Pallet=pallet(), Bucket=bucket(), Lumber=lumber(), Pipe=pipe(), Beacon=beacon(), TreeBed=grate(),
             WashA=wash("sheet", 0xbdb7a6, 41), WashB=wash("shirt", 0x8a98a0, 42), WashC=wash("trousers", 0x3f4b5e, 43), WashD=wash("towel", 0x9a6a52, 44), WashE=wash("shirt", 0xc4bda9, 45))
for n, f in props.items(): f.shade(floor=not n.startswith(("Wash", "Signal", "Beacon")), rays=40)
write(ROOT / "assets/world/furniture.glb", props)
