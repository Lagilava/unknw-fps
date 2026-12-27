"""The machines and small things on the building site, for build-interior-set.py. Same size and place as their colliders there.
Each function returns a Forge; +X is the way a machine faces."""
import math
import numpy as np
from prop_forge import Forge, Vector

YELLOW, ORANGE, BLUE, GREEN, WHITE = 0xc98f1e, 0xbd5a22, 0x2d5873, 0x3e6b4c, 0xc4c2b8
DARK, RUBBER, STEEL, GALV, CHROME, GLASS, RED, CREAM = 0x26282a, 0x19191a, 0x5d6163, 0x8f9699, 0xb4b8ba, 0x1b272c, 0x8c2a20, 0xcdbf9d
PAINTS = dict(yellow=YELLOW, orange=ORANGE, blue=BLUE, green=GREEN, white=WHITE, rust=0x7b4a2e)

def limb(points, widths):
    """The outline of a welded arm along `points`, as wide as `widths`."""
    p = np.array(points, float); d = np.gradient(p, axis=0); d /= np.linalg.norm(d, axis=1, keepdims=True); n = np.c_[-d[:, 1], d[:, 0]] * (np.array(widths)[:, None] / 2)
    return [tuple(q) for q in p + n] + [tuple(q) for q in (p - n)[::-1]]
def arc(cx, cy, r, a0, a1, n): return [(cx + r * math.cos(math.radians(a0 + (a1 - a0) * i / n)), cy + r * math.sin(math.radians(a0 + (a1 - a0) * i / n))) for i in range(n + 1)]
def ram(f, a, b, r, out=.45):
    """A hydraulic cylinder from a to b, its bright rod `out` of the way."""
    a, b = np.array(a, float), np.array(b, float); m = b + (a - b) * out
    f.tube([a, m], r, DARK, seg=12); f.tube([m, m + (a - m) * .06], r * 1.16, DARK, seg=12); f.tube([m, b], r * .52, CHROME, seg=10)
    for q in (a, b): f.lathe([(r * 1.1, -r * 1.3), (r * 1.1, r * 1.3)], STEEL, seg=10, at=tuple(q), axis="z")
def pane(f, x0, x1, y0, y1, z, col=GLASS):
    """Flat glass facing +Z. Points inside it too, or the sky bake takes a pane in a deep frame for a buried face."""
    f.skin([[(x, y, z) for x in np.linspace(x0, x1, 5)] for y in np.linspace(y0, y1, 5)], col, close=False, jitter=0, face=(0, 0, 1))
def wheel(f, x, y, z, r, w, hub=GALV, tread=0):
    """A pneumatic tyre on a pressed rim, its axle along Z."""
    h = w / 2; f.lathe([(r * .60, -h * .8), (r * .72, -h), (r * .90, -h * .96), (r * .985, -h * .62), (r, -h * .3), (r, h * .3), (r * .985, h * .62), (r * .90, h * .96), (r * .72, h), (r * .60, h * .8)], RUBBER, seg=22, at=(x, y, z), axis="z", sharp=50)
    f.lathe([(r * .2, -h * .9), (r * .22, -h * .5), (r * .5, -h * .35), (r * .6, -h * .82), (r * .63, -h * .84), (r * .63, h * .84), (r * .6, h * .82), (r * .5, h * .35), (r * .22, h * .5), (r * .2, h * .9)], hub, seg=20, at=(x, y, z), axis="z")
    if tread:
        for i in range(tread):
            a = i / tread * math.tau
            for s in (-1, 1): f.box((x + math.cos(a) * r * .985, y + math.sin(a) * r * .985, z + s * h * .42), (r * .09, r * .12, h * .8), RUBBER, r=0, rz=a)

def excavator():
    f = Forge(11, light=True)
    for s in (-1, 1):
        z = s * .78; R = .285; belt = arc(.86, .315, R, -90, 90, 7) + arc(-.86, .315, R, 90, 270, 7)
        # The belt, one shoe after another, over the wheels.
        loop = np.array(belt + belt[:1]); seg = np.linalg.norm(np.diff(loop, axis=0), axis=1); run = np.r_[0, np.cumsum(seg)]; count = 32
        for i in range(count):
            t = (i + .5) / count * run[-1]; k = int(np.searchsorted(run, t) - 1); u = (t - run[k]) / seg[k]; x, y = loop[k] + (loop[k + 1] - loop[k]) * u
            t2 = (t + .02) % run[-1]; k2 = max(int(np.searchsorted(run, t2) - 1), 0); q = loop[k2] + (loop[k2 + 1] - loop[k2]) * ((t2 - run[k2]) / seg[k2]); a = math.atan2(q[1] - y, q[0] - x)
            with f.at((x, y, z), rz=a): f.box((0, 0, 0), (run[-1] / count * .93, .026, .42), 0x37332e, r=.004); f.box((0, -.022, 0), (.018, .026, .42), 0x37332e, r=.004)
        f.plate(arc(.84, .315, .15, -90, 90, 5) + arc(-.84, .315, .15, 90, 270, 5), .20, DARK, at=(0, 0, z), r=.01)
        for x, r in ((-.86, .235), (.86, .235)): f.lathe([(r * .3, -.13), (r * .34, -.10), (r, -.06), (r, .06), (r * .34, .10), (r * .3, .13)], STEEL, seg=18, at=(x, .315, z), axis="z"); f.bolts(8, .1, .115 if s > 0 else -.115, .014, .02 * s, STEEL, at=(x, .315, z), axis="z")
        for x in (-.5, -.17, .17, .5): f.lathe([(.05, -.15), (.09, -.13), (.09, -.05), (.06, -.04), (.06, .04), (.09, .05), (.09, .13), (.05, .15)], STEEL, seg=12, at=(x, .135, z), axis="z")
        for x in (-.3, .3): f.lathe([(.05, -.10), (.05, .10)], STEEL, seg=10, at=(x, .52, z), axis="z")
        f.box((0, .34, s * .47), (.9, .22, .36), YELLOW, r=.03, rx=s * .16)
    f.box((0, .40, 0), (1.1, .26, .7), YELLOW, r=.04); f.lathe([(.44, .5), (.48, .53), (.48, .60), (.45, .62), (.45, .70), (.42, .72)], DARK, seg=32); f.bolts(20, .465, .60, .011, .012, STEEL)
    # The house: a deck, a round counterweight behind, the engine under pressed covers.
    tail = [(.80, -.80), (.80, .80)] + arc(-.52, 0, .80, 90, 270, 14); f.plate(tail, .10, DARK, r=.015, at=(0, .77, 0), rx=-math.pi / 2)
    f.plate(arc(-.50, 0, .82, 112, 248, 12) + [(-.62, -.70), (-.62, .70)], .44, YELLOW, r=.05, seg=3, at=(0, 1.05, 0), rx=-math.pi / 2)
    f.plate(arc(-.50, 0, .77, 108, 252, 12) + [(-.40, -.72), (-.40, .72)], .34, 0x2d2f30, r=.05, seg=3, at=(0, 1.42, 0), rx=-math.pi / 2)
    f.box((.06, 1.10, -.60), (1.36, .56, .36), YELLOW, r=.05, seg=3); f.box((-.52, 1.14, .30), (.40, .66, .98), YELLOW, r=.04, seg=2)
    for i in range(8): f.box((-.16 + i * .055, 1.17, -.785), (.022, .24, .012), DARK, r=.003)
    f.box((.44, 1.12, -.785), (.32, .38, .012), YELLOW, r=.005); f.box((.33, 1.14, -.795), (.03, .09, .014), DARK, r=.004)
    for i in range(6): f.box((-1.303 + abs(i - 2.5) ** 2 * .012, 1.42, -.20 + i * .08), (.02, .18, .03), DARK, r=.003)
    f.tube([(-.62, 1.56, -.45), (-.62, 1.76, -.45), (-.66, 1.84, -.45), (-.74, 1.87, -.45)], .032, 0x5a3d2c, seg=10, smooth=2)
    f.text("U55", (-.10, 1.11, -.797), .12, DARK, deep=.004, ry=math.pi)
    # The cab: a frame of tube, a pane in each opening, a seat you can see.
    x0, x1, z0, z1, y0, y1 = -.30, .78, -.06, .82, .84, 2.30; lean = .10; post = [(-.035, -.028), (.035, -.028), (.035, .028), (-.035, .028)]
    corners = {}
    for i, (x, z) in enumerate(((x0, z0), (x0, z1), (x1, z1), (x1, z0))):
        top = (x - (lean if x > 0 else 0), y1, z); corners[i] = ((x, y0, z), top); f.tube([(x, y0, z), (x - (0 if x < 0 else .01), (y0 + y1) / 2, z), top], 1, DARK, section=post, up=(1, 0, 0), smooth=2)
    for i in range(4):
        a, b = corners[i], corners[(i + 1) % 4]
        for k in (0, 1): f.tube([a[k], b[k]], 1, DARK, section=[(-.03, -.03), (.03, -.03), (.03, .03), (-.03, .03)])
        inset = [tuple(np.array(a[0]) * .97 + np.array(b[0]) * .03), tuple(np.array(b[0]) * .97 + np.array(a[0]) * .03), tuple(np.array(b[1]) * .97 + np.array(a[1]) * .03), tuple(np.array(a[1]) * .97 + np.array(b[1]) * .03)]
        c = np.mean([p for p in inset], axis=0); mid = np.array([(x0 + x1) / 2, c[1], (z0 + z1) / 2]); out = (mid - c) / np.linalg.norm(mid - c)
        low = [np.array(p) for p in inset]
        if i in (1, 3): low[0][1] = low[1][1] = 1.24; f.skin([[tuple(np.array(q) + out * o) for q in (inset[0], inset[1], low[1], low[0])] for o in (0, .02)], YELLOW)  # solid below the side windows
        f.skin([[tuple(q + out * o) for q in low] for o in (.004, .016)], GLASS, jitter=.01)
    f.tube([(x0 + .02, 1.24, z1), (x1 - .02, 1.24, z1)], .022, DARK); f.tube([(.18, y0, z1), (.18, y1, z1)], .022, DARK)
    f.tube([(.24, 1.30, z1 + .01), (.24, 1.30, z1 + .05), (.24, 1.52, z1 + .05), (.24, 1.52, z1 + .01)], .011, GALV, smooth=2)
    f.box((.19, 2.345, .38), (1.14, .09, 1.0), YELLOW, r=.04, seg=3); f.box((.19, 2.40, .38), (.72, .04, .62), YELLOW, r=.018)
    f.lathe([(.05, 0), (.055, .02), (.05, .09), (.03, .11)], 0xb56a18, seg=14, at=(-.22, 2.39, .72))
    for z in (.12, .64): f.box((.76, 2.30, z), (.06, .09, .15), DARK, r=.015); f.box((.795, 2.30, z), (.012, .065, .12), 0xd8d4c4, r=.004)
    f.tube([(.78, 1.7, .86), (.90, 1.78, .98), (.90, 1.86, .98)], .010, DARK, smooth=2); f.box((.90, 1.92, .98), (.03, .24, .14), DARK, r=.012)
    # Boom, dipper and bucket, with their rams and hoses.
    Z = -.35; B = [(.50, 1.02), (.78, 1.52), (1.10, 2.10), (1.42, 2.55), (1.78, 2.76), (2.20, 2.62), (2.76, 2.20)]
    f.plate(limb(B, [.20, .30, .36, .40, .40, .32, .18]), .20, YELLOW, r=.012, at=(0, 0, Z)); f.plate(limb([(p[0], p[1]) for p in B[1:6]], [.16, .18, .20, .20, .16]), .214, 0xb88218, r=.004, at=(0, 0, Z))
    for s in (-1, 1): f.plate([(.30, .80), (.92, .80), (.72, 1.18), (.56, 1.30), (.40, 1.20)], .045, YELLOW, r=.008, at=(0, 0, Z + s * .15))
    D = [(2.44, 2.62), (2.62, 2.44), (2.78, 2.10), (2.92, 1.45), (3.05, .78)]; f.plate(limb(D, [.10, .26, .30, .22, .14]), .16, YELLOW, r=.01, at=(0, 0, Z))
    for x, y in ((.55, 1.08), (2.72, 2.24), (3.05, .80)): f.lathe([(.05, -.17), (.065, -.165), (.065, .165), (.05, .17)], STEEL, seg=14, at=(x, y, Z), axis="z")
    for s in (-1, 1): ram(f, (.86, .92, Z + s * .16), (1.40, 2.34, Z + s * .16), .048, .42)
    ram(f, (1.52, 2.98, Z), (2.46, 2.66, Z), .045, .4); ram(f, (2.88, 2.22, Z), (3.16, 1.18, Z), .038, .35)
    for s in (-1, 1): f.tube([(3.0, 1.12, Z + s * .10), (3.20, 1.16, Z + s * .10)], .018, STEEL); f.tube([(3.18, 1.17, Z + s * .10), (3.22, .82, Z + s * .10)], .018, STEEL)
    for s in (-.06, 0, .06): f.tube([(.46, 1.30, Z + s), (.70, 1.86, Z + s), (1.14, 2.50, Z + s), (1.60, 3.04, Z + s), (2.10, 2.92, Z + s), (2.48, 2.78, Z + s), (2.80, 2.42, Z + s)], .013, RUBBER, seg=6, smooth=2)
    shell = [(3.20, .84), (3.00, .82), (2.80, .70), (2.70, .50), (2.72, .30), (2.86, .16), (3.02, .12)]
    f.skin([[(x, y, Z + q) for x, y in shell] + [(x + dx, y + dy, Z + q) for (x, y), (dx, dy) in zip(shell[::-1], [(.0, .02), (.01, .02), (.02, .01), (.02, 0), (.02, -.01), (0, -.02), (0, -.02)])] for q in (-.30, .30)], STEEL, sharp=30)
    for s in (-1, 1): f.plate(shell + [(3.16, .20), (3.26, .60)], .022, STEEL, r=.004, at=(0, 0, Z + s * .30))
    for i in range(5): f.box((3.08, .105, Z - .25 + i * .125), (.17, .035, .055), 0x8d8a82, r=.012, rz=-.05)
    return f

def mixer():
    f = Forge(12, light=True); A = math.radians(38)
    for s in (-1, 1):
        wheel(f, -.52, .24, s * .43, .24, .10, 0xb8742a, 12); f.tube([(-.52, .24, s * .34), (-.10, 1.02, s * .37), (.02, 1.06, s * .37), (.10, 1.0, s * .37), (.74, .05, s * .37)], .024, ORANGE, seg=8, smooth=2)
        f.tube([(-.38, .50, s * .355), (.44, .50, s * .37)], .018, ORANGE); f.box((.74, .025, s * .37), (.15, .05, .10), RUBBER, r=.012); f.lathe([(.055, -.03), (.055, .03)], STEEL, seg=14, at=(0, 1.02, s * .40), axis="z")
    f.tube([(-.52, .24, -.46), (-.52, .24, .46)], .016, STEEL); f.tube([(.44, .50, -.37), (.44, .50, .37)], .018, ORANGE); f.tube([(.74, .09, -.37), (.74, .09, .37)], .02, ORANGE); f.tube([(-.38, .50, -.355), (-.38, .50, .355)], .018, ORANGE)
    with f.at((0, 1.02, 0), rz=-A):  # the drum, tipped: two cones, a seam and a cast ring gear
        d = [(.10, -.44), (.25, -.44), (.29, -.42), (.445, -.12), (.455, -.09), (.455, .02), (.445, .05), (.30, .42), (.295, .45)]
        f.lathe(d + [(.275, .45), (.275, .42), (.42, .05), (.42, -.09), (.26, -.38), (.02, -.38)], ORANGE, seg=30, jitter=.02, sharp=30)
        f.tube([(.295 * math.sin(a), .45, .295 * math.cos(a)) for a in np.linspace(0, math.tau, 25)], .013, ORANGE, seg=6)
        for i in range(40): a = i / 40 * math.tau; f.box((.475 * math.sin(a), -.035, .475 * math.cos(a)), (.026, .06, .05), 0x3b3a38, r=0, ry=a)
        f.lathe([(.455, -.07), (.475, -.07), (.475, 0), (.455, 0)], 0x3b3a38, seg=30); f.bolts(8, .20, -.455, .013, -.01, STEEL)
        for i in range(3):
            a = i * 2.09; f.skin([[(.26 * math.sin(a + t * .5), -.3 + t * .3, .26 * math.cos(a + t * .5)) for t in (0, 1, 2)], [(.40 * math.sin(a + t * .5), -.25 + t * .28, .40 * math.cos(a + t * .5)) if t < 2 else (.31 * math.sin(a + 1), .33, .31 * math.cos(a + 1)) for t in (0, 1, 2)]], 0x5b5750, close=False)
        # Set concrete down the outside and round the mouth.
        for i in range(4): a = 1.1 + i * .45; f.soft((.32 * math.sin(a), .40 - (i % 3) * .05, .32 * math.cos(a)), (.09, .15 + (i * 7 % 5) * .03, .03), 0x8a857b, puff=.8, levels=1, folds=.008, seed=i)
    f.box((-.62, .74, 0), (.34, .36, .40), 0x4b5150, r=.04, seg=2); f.box((-.795, .74, 0), (.012, .24, .30), DARK, r=.004)
    for i in range(6): f.box((-.80, .65 + i * .036, 0), (.012, .012, .26), 0x4b5150, r=0)
    f.box((-.62, .74, .215), (.10, .12, .03), 0xb0a020, r=.008); f.lathe([(.028, 0), (.034, .01), (.034, .03), (.02, .036)], RED, seg=14, at=(-.62, .74, .23), axis="z")
    f.tube([(.02, 1.02, .47), (.02, 1.02, .50)], .03, STEEL); hand = [(.02 + .26 * math.cos(a), 1.02 + .26 * math.sin(a), .50) for a in np.linspace(0, math.tau, 29)]; f.tube(hand, .014, DARK, seg=7)
    for a in (.5, 2.6, 4.7): f.tube([(.02, 1.02, .50), (.02 + .26 * math.cos(a), 1.02 + .26 * math.sin(a), .50)], .011, DARK)
    f.tube([(-.72, .58, .1), (-.80, .3, .16), (-.86, .04, .3), (-1.05, .02, .42)], .010, RUBBER, seg=6, smooth=3)
    return f

def generator(col="orange"):
    f = Forge(13, light=True); c = PAINTS[col]
    f.box((0, .09, 0), (2.5, .18, 1.1), DARK, r=.02)
    for x in (-.8, .8): f.box((x, .085, 0), (.26, .10, 1.13), 0x0d0e0f, r=.006)
    f.box((0, .74, 0), (2.4, 1.10, 1.02), c, r=.07, seg=3, jitter=.01); f.box((0, 1.31, 0), (2.36, .07, .98), c, r=.03, seg=2)
    for s in (-1, 1):
        z = s * .512
        for x, w in ((-.72, .78), (.10, .74), (.80, .52)):  # doors hung in the side, a gap all round
            f.box((x, .74, z), (w + .02, .92, .010), 0x0f1011, r=0); f.box((x, .74, z + s * .008), (w, .90, .018), c, r=.007, jitter=.03)
            for y in (.44, 1.04): f.tube([(x - w / 2 + .012, y - .035, z + s * .022), (x - w / 2 + .012, y + .035, z + s * .022)], .010, DARK)
            f.box((x + w / 2 - .07, .76, z + s * .019), (.05, .13, .014), DARK, r=.005); f.box((x + w / 2 - .07, .77, z + s * .028), (.026, .07, .014), STEEL, r=.004)
        for k in range(8): f.box((-.72, .50 + k * .062, z + s * .024), (.50, .030, .026), DARK, r=.004, rx=s * .5)
        f.box((.12, .95, z + s * .020), (.34, .20, .004), 0xc9b32a, r=0); f.box((.12, .95, z + s * .023), (.30, .04, .003), DARK, r=0); f.box((.12, .90, z + s * .023), (.22, .015, .003), DARK, r=0)
        for x in (-1.0, 1.0): f.plate([(-.07, 0), (.07, 0), (.03, .10), (-.03, .10)], .02, DARK, at=(x, 1.335, s * .3))
    # One end draws air, the other has the panel and sockets.
    f.box((-1.205, .74, 0), (.012, .84, .82), DARK, r=.004)
    for k in range(12): f.box((-1.214, .38 + k * .065, 0), (.02, .028, .80), 0x33383a, r=.003, rz=.5)
    f.box((1.206, .86, .0), (.014, .56, .74), DARK, r=.006); f.box((1.216, 1.0, -.12), (.01, .20, .36), 0x8a8d8a, r=.004)
    for k in range(4): f.lathe([(.032, 0), (.032, .012), (.02, .014)], (0xd9d6c8, 0xd9d6c8, 0x3a3d3c, RED)[k], seg=14, at=(1.218, 1.02, -.24 + k * .085), axis="x")
    for k, q in enumerate((BLUE, BLUE, RED)): f.lathe([(.05, 0), (.052, .03), (.045, .05)], q, seg=16, at=(1.212, .72, -.22 + k * .20), axis="x"); f.box((1.262, .755, -.22 + k * .2), (.012, .02, .08), q, r=.004)
    f.tube([(1.24, .70, -.02), (1.36, .62, -.03), (1.42, .25, -.05), (1.52, .03, .05), (1.75, .022, .3)], .018, RUBBER, seg=8, smooth=4)
    f.lathe([(.055, 0), (.055, .03), (.042, .04), (.042, .30), (.05, .31), (.05, .33), (.036, .34)], 0x5d3b28, seg=16, at=(-.8, 1.34, .2)); f.plate(arc(0, 0, .055, 0, 360, 13)[:-1], .008, 0x5d3b28, r=0, at=(-.84, 1.70, .2), rx=-math.pi / 2, rz=.5)
    f.tube([(-.16, 1.34, 0), (-.13, 1.42, 0), (.13, 1.42, 0), (.16, 1.34, 0)], .022, GALV, smooth=2); f.lathe([(.05, 0), (.055, .02), (.05, .035)], RED, seg=14, at=(.75, 1.345, .22))
    return f

def skip(col="yellow"):
    f = Forge(14, light=True); c = PAINTS[col]; L, D, H = 3.6, 1.75, 1.35; w = D / 2
    side = [(-1.24, .12), (1.24, .12), (L / 2 - .05, H), (-L / 2 + .05, H)]
    for s in (-1, 1):
        f.plate(side, .012, c, r=0, at=(0, 0, s * (w - .02)), jitter=.03)
        for x in (-1.05, -.42, .42, 1.05): f.box((x, .72, s * (w + .012)), (.075, 1.12, .06), c, r=.012)
        f.box((0, H - .04, s * w), (L - .06, .09, .09), c, r=.018); f.box((0, .16, s * (w + .005)), (2.46, .07, .05), c, r=.01)
        f.skin([[(s * 1.24, .12, q * (w - .02)), (s * (L / 2 - .05), H, q * (w - .02)), (s * (L / 2 - .068), H, q * (w - .02)), (s * 1.222, .12, q * (w - .02))] for q in (-1, 1)], c, sharp=20)
        for z in (-.5, 0, .5):
            with f.at((s * 1.515, .74, z), rz=-s * math.atan2(.51, 1.23)): f.box((s * .02, 0, 0), (.06, 1.20, .07), c, r=.012)
        f.box((s * (L / 2 - .04), H - .04, 0), (.09, .09, D + .06), c, r=.018)
        for x in (-.72, .72):  # the lifting trunnions, bright where the chains rub
            f.box((x, .93, s * (w + .03)), (.24, .24, .03), c, r=.008); f.lathe([(.05, 0), (.05, .09), (.08, .092), (.08, .11), (.07, .115)], 0x8d8a84, seg=16, at=(x, .93, s * (w + .04)), axis=(0, 0, s)); f.bolts(4, .14, w + .046 if s > 0 else -(w + .046), .012, .01 * s, STEEL, at=(x, .93, 0), axis="z", phase=.5)
        f.text("H 12", (0, .72, s * (w + .000)), .22, WHITE if col != "white" else DARK, deep=.016, ry=0 if s > 0 else math.pi)
        for i in range(5): f.box((-1.32 + i * .10, 1.18, s * (w - .008)), (.055, .20, .016), 0xb8b4a4, r=0, rz=.5)
    f.box((0, .11, 0), (2.48, .03, D - .04), c, r=.005)
    for z in (-.5, .5): f.box((0, .05, z), (2.3, .10, .10), DARK, r=.012)
    return f

def barrel(col="blue"):
    f = Forge(15, light=True); c = PAINTS[col]
    f.lathe([(.270, .02), (.288, .015), (.294, .0), (.298, .012), (.290, .03), (.285, .045), (.285, .26), (.289, .275), (.297, .29), (.297, .30), (.289, .315), (.285, .33), (.285, .56), (.289, .575), (.297, .59), (.297, .60), (.289, .615), (.285, .63), (.285, .845), (.290, .862), (.298, .875), (.296, .888), (.288, .885), (.282, .862), (.27, .858)], c, seg=26, jitter=.02, sharp=55)
    f.lathe([(.034, 0), (.034, .014), (.026, .018)], GALV, seg=12, at=(.17, .858, .06)); f.lathe([(.022, 0), (.022, .012), (.016, .016)], GALV, seg=12, at=(-.18, .858, -.05))
    f.skin([[(.2865 * math.sin(a), y, .2865 * math.cos(a)) for a in np.linspace(-.5, .5, 9)] for y in (.36, .53)], 0xc4beac, close=False, face=(0, 0, 1)); f.skin([[(.2872 * math.sin(a), y, .2872 * math.cos(a)) for a in np.linspace(-.4, .4, 7)] for y in (.44, .50)], 0x8a2f22, close=False, face=(0, 0, 1))
    return f

def portaloo(col="blue"):
    f = Forge(16, light=True); c = PAINTS[col]; pale = 0x9fa8a6
    f.box((0, .06, 0), (1.16, .12, 1.18), 0x2a2d2e, r=.02)
    for x in (-.35, .35): f.box((x, .05, .0), (.14, .08, 1.2), 0x0d0e0e, r=.005)
    for x in (-.53, .53):
        for z in (-.53, .53): f.box((x, 1.14, z), (.09, 2.06, .09), c, r=.022, seg=2)
    for s in (-1, 1):
        f.box((s * .535, 1.14, 0), (.025, 2.04, 1.0), c, r=.004)
        for z in (-.24, .24): f.box((s * .545, .72, z), (.03, 1.02, .36), c, r=.014, seg=2); f.box((s * .545, 1.62, z), (.03, .50, .36), c, r=.014, seg=2)
        for k in range(7): f.box((s * .548, 1.95 + k * .025, 0), (.024, .010, .74), DARK, r=.002)
    f.box((0, 1.14, -.535), (1.0, 2.04, .025), c, r=.004)
    for x in (-.24, .24): f.box((x, 1.12, -.546), (.36, 1.75, .03), c, r=.014, seg=2)
    f.box((0, 1.16, .530), (.86, 2.02, .02), 0x101213, r=0); f.box((0, 1.12, .546), (.80, 1.90, .034), pale, r=.012, seg=2)
    for y, h in ((.64, .74), (1.56, .82)): f.box((0, y, .562), (.60, h, .022), pale, r=.010, seg=2)
    for y in (.4, 1.1, 1.8): f.box((-.405, y, .566), (.05, .12, .02), DARK, r=.006)
    f.box((.32, 1.14, .572), (.09, .19, .03), DARK, r=.010); f.tube([(.32, 1.08, .588), (.32, 1.08, .612), (.32, 1.2, .612), (.32, 1.2, .588)], .009, DARK, smooth=2); f.box((.32, 1.27, .572), (.07, .035, .012), GREEN, r=.003)
    f.box((0, 1.58, .575), (.24, .24, .004), BLUE, r=0); f.lathe([(.024, 0), (.024, .003)], WHITE, seg=12, at=(0, 1.655, .577), axis="z"); f.box((0, 1.575, .578), (.06, .10, .003), WHITE, r=0)
    f.skin([[(x, y, z) for x, z in ((-w, -w), (-w, w), (w, w), (w, -w))] for w, y in ((.585, 2.15), (.60, 2.17), (.60, 2.21), (.56, 2.24), (.34, 2.32), (.30, 2.325))], 0xb9bcb6, sharp=25)
    f.lathe([(.05, 0), (.05, .16), (.06, .17), (.06, .19), (.03, .20)], 0xb9bcb6, seg=12, at=(-.36, 2.24, -.36))
    return f

def cone():
    f = Forge(17, light=True); c = 0xc4531c
    f.plate([(-.19, -.13), (-.13, -.19), (.13, -.19), (.19, -.13), (.19, .13), (.13, .19), (-.13, .19), (-.19, .13)], .034, RUBBER, r=.008, at=(0, .017, 0), rx=-math.pi / 2); prof = lambda y: .132 - (y - .04) * .176
    f.lathe([(.158, .034), (.150, .046), (prof(.06), .06), (prof(.27), .27)], c, seg=18, sharp=60); f.lathe([(prof(.27) + .0015, .27), (prof(.42) + .0015, .42)], 0xc9c7bd, seg=18); f.lathe([(prof(.42), .42), (prof(.62), .62), (.028, .635), (.020, .635), (.020, .56)], c, seg=18, sharp=60)
    return f

def barrow():
    f = Forge(18, light=True); c = PAINTS["green"]; wheel(f, .66, .19, 0, .19, .085, 0x9a9a94, 12)
    lip = lambda w0, w1, x0, x1, y: [(x0, y, -w0), (x0, y, w0), (x1, y, w1), (x1, y, -w1)]
    def ring(k, y, t=0):  # a pressed tray, rounded at the corners
        pts = []; X0, X1, W0, W1 = -.44 - k * .06 + t, .36 + k * .16 - t, .20 + k * .11 - t, .16 + k * .12 - t; r = .09
        for (x, z), a0 in (((X1 - r, W1 - r), 0), ((X0 + r, W0 - r), 90), ((X0 + r, -W0 + r), 180), ((X1 - r, -W1 + r), 270)):
            for i in range(5): a = math.radians(a0 + i * 22.5); pts.append((x + r * math.cos(a), y, z + r * math.sin(a)))
        return pts
    f.skin([ring(-.25, .335), ring(0, .34), ring(.25, .37), ring(1, .60), ring(1.06, .605), ring(1.06, .595), ring(1, .59, .012), ring(.25, .38, .012), ring(0, .352, .02)], c, sharp=50, jitter=.01); rim = ring(1.05, .600); f.tube(rim + rim[:1], .010, c, seg=6)
    for s in (-1, 1):
        f.tube([(.70, .19, s * .075), (.56, .30, s * .10), (.30, .325, s * .16), (-.42, .335, s * .22), (-.78, .52, s * .27), (-1.02, .56, s * .28)], .0165, STEEL, seg=8, smooth=3); f.tube([(-.86, .54, s * .275), (-1.04, .563, s * .28)], .021, RUBBER, seg=8)
        f.tube([(-.20, .32, s * .20), (-.30, .02, s * .24), (-.44, .02, s * .24), (-.46, .33, s * .22)], .014, STEEL, seg=8, smooth=2); f.lathe([(.022, -.012), (.022, .012)], STEEL, seg=8, at=(.66, .19, s * .062), axis="z"); f.tube([(.60, .28, s * .09), (.50, .50, s * .17)], .011, STEEL)
    return f

def bag(seed):
    """A paper sack of cement, slumped, with sewn ends. Few triangles: there are hundreds."""
    f = Forge(seed + 40, light=True); r = np.random.default_rng(seed); X = np.array([-.292, -.25, .0, .25, .292]); h = np.array([.018, .108, .138, .106, .018]) * r.uniform(.94, 1.04, 5); w = np.array([.150, .160, .165, .160, .150])
    f.skin([[(x, .066 + hh / 2 * sy, ww * sz) for sz, sy in ((-1, 0), (-.8, .9), (.8, .9), (1, 0), (.8, -.9), (-.8, -.9))] for x, hh, ww in zip(X, h, w)], CREAM, sharp=48, jitter=.08)
    f.skin([[(-.10, .066 + h[2] / 2 - .006, -.10), (-.10, .066 + h[2] / 2 - .006, .10)], [(.10, .066 + h[2] / 2 - .006, -.10), (.10, .066 + h[2] / 2 - .006, .10)]], 0x7d3a2c, close=False, face=(0, 1, 0))
    return f

def cabin(col="white", door=True, L=6.05, H=2.6, D=2.44):
    f = Forge(19, light=True); c = PAINTS[col]; blue = PAINTS["blue"]; f.box((0, H / 2, 0), (L - .5, H - .2, D - .5), c, r=0, jitter=0)
    doors = [(-1.6, .95, .16, 2.05)] if door else []; wins = [(x, 1.1, 1.0, .95) for x in ((.6, 2.) if door else (-1.6, 1.6))]; holes = {1: doors + wins, -1: []}
    for s in (-1, 1):  # pressed steel sheet: real corrugation, cut round the openings
        z = D / 2 - .07; step = .20; n = int((L - .30) / step); shape = [(0, 0), (.055, 0), (.080, .034), (.175, .034), (step, 0)]
        for i in range(n):
            x = -L / 2 + .15 + i * (L - .30) / n; k = (L - .30) / n / step; cuts = [(q[2], q[2] + q[3]) for q in holes[s] if abs(q[0] - (x + step / 2)) < q[1] / 2 + .02]
            y0, y1 = .16, H - .16; spans = [(y0, cuts[0][0]), (cuts[0][1], y1)] if cuts else [(y0, y1)]
            for a, b in spans:
                if b - a > .03: f.skin([[(x + u * k, y, s * (z + v)) for u, v in shape] for y in (a, b)], c, close=False, sharp=20, jitter=.015, face=(0, 0, s))
        for i in range(10): x = -D / 2 + .15 + i * (D - .30) / 10; f.skin([[(s * (L / 2 - .07 + v), y, x + u * (D - .30) / 10 / step) for u, v in shape] for y in (.16, H - .16)], c, close=False, sharp=20, jitter=.015, face=(s, 0, 0))
        for q in (-1, 1): f.box((s * (L / 2 - .075), H / 2, q * (D / 2 - .075)), (.15, H, .15), blue, r=.012); f.box((s * (L / 2 - .08), .06, q * (D / 2 - .08)), (.18, .12, .18), blue, r=.012); f.box((s * (L / 2 - .08), H - .06, q * (D / 2 - .08)), (.18, .12, .18), blue, r=.012); f.box((s * (L / 2 + .012), .06, q * (D / 2 - .08)), (.004, .05, .09), 0x0d0e0f, r=0)
        for y in (.08, H - .08): f.box((0, y, s * (D / 2 - .06)), (L - .3, .16, .12), blue, r=.012); f.box((s * (L / 2 - .06), y, 0), (.12, .16, D - .3), blue, r=.012)
        f.tube([(s * (L / 2 - .02), .2, -D / 2 - .02), (s * (L / 2 - .02), H - .15, -D / 2 - .02)], .03, 0x7d8184, seg=8)
    f.box((0, H - .03, 0), (L - .1, .05, D - .1), 0x8b8d8a, r=.01)
    for x, w, y, h in wins:
        z = D / 2 - .02; pane(f, x - w / 2 + .01, x + w / 2 - .01, y + .01, y + h - .01, z - .035)
        for q in (-1, 1): f.box((x + q * (w / 2 - .025), y + h / 2, z), (.05, h, .09), 0xb4b6b0, r=.008); f.box((x, y + h / 2 + q * (h / 2 - .025), z), (w, .05, .09), 0xb4b6b0, r=.008)
        f.box((x, y + h / 2, z - .02), (.04, h, .05), 0xb4b6b0, r=.006); f.box((x, y - .02, z + .03), (w + .06, .03, .12), 0xb4b6b0, r=.008)
        f.skin([[(x - w / 2 + .05, y + h - .06, z - .032), (x + w / 2 - .05, y + h - .06, z - .032)], [(x - w / 2 + .05, y + h - .34, z - .032), (x + w / 2 - .05, y + h - .30, z - .032)]], 0x9a988c, close=False, face=(0, 0, 1))  # a half-drawn blind
        for k in range(5): f.tube([(x - w / 2 + .10 + k * (w - .2) / 4, y + .01, z + .065), (x - w / 2 + .10 + k * (w - .2) / 4, y + h - .01, z + .065)], .009, GALV, seg=6)
        for q in (.12, .88): f.box((x, y + h * q, z + .06), (w - .06, .03, .008), GALV, r=0)
    for x, w, y, h in doors:
        z = D / 2 - .02
        for q in (-1, 1): f.box((x + q * (w / 2), y + h / 2, z), (.07, h + .06, .10), 0x24465c, r=.008)
        f.box((x, y + h, z), (w + .07, .07, .10), 0x24465c, r=.008); f.box((x, y + h / 2, z - .015), (w - .07, h - .03, .05), blue, r=.006)
        for yy, hh in ((y + .50, .72), (y + 1.42, .84)): f.box((x, yy, z + .012), (w - .28, hh, .016), blue, r=.007, seg=2)
        pane(f, x - .15, x + .15, y + 1.38, y + 1.72, z + .024); f.box((x + .36, y + .98, z + .02), (.05, .20, .02), GALV, r=.004); f.tube([(x + .36, y + 1.0, z + .03), (x + .36, y + 1.0, z + .075), (x + .25, y + 1.0, z + .075)], .011, GALV)
        for yy in (.3, 1.05, 1.8): f.tube([(x - w / 2 + .03, y + yy - .05, z + .045), (x - w / 2 + .03, y + yy + .05, z + .045)], .013, GALV)
        f.box((x, .08, D / 2 + .22), (1.0, .04, .36), 0x6d7173, r=.006); f.box((x, y + h + .22, z + .07), (.24, .11, .10), 0xb4b6b0, r=.02); f.box((x, y + h + .19, z + .075), (.18, .05, .08), 0xd8d2b8, r=.01)
    return f

def light_tower(h=6.):
    f = Forge(20, light=True); f.box((0, .80, 0), (1.46, .72, .86), YELLOW, r=.06, seg=3); f.box((0, 1.19, 0), (1.42, .06, .84), YELLOW, r=.025, seg=2); f.box((0, .40, 0), (1.5, .08, .80), DARK, r=.012)
    for s in (-1, 1):
        wheel(f, 0, .30, s * .50, .30, .16, 0x9a9a94, 0); f.tube([(-.42, .42, s * .50), (-.34, .66, s * .50), (0, .70, s * .50), (.34, .66, s * .50), (.42, .42, s * .50)], 1, DARK, section=[(-.09, -.008), (.09, -.008), (.09, .008), (-.09, .008)], smooth=3)
        f.box((.02, .82, s * .435), (.86, .48, .012), YELLOW, r=.005); f.box((.36, .84, s * .445), (.04, .10, .014), DARK, r=.004)
        for k in range(6): f.box((-.2, .70 + k * .05, s * .445), (.30, .022, .016), DARK, r=.003)
        for q in (-1, 1):
            f.tube([(s * .66, .42, q * .30), (s * .66, .42, q * .90)], 1, STEEL, section=[(-.03, -.03), (.03, -.03), (.03, .03), (-.03, .03)]); f.tube([(s * .66, .03, q * .88), (s * .66, .62, q * .88)], .022, GALV); f.lathe([(.075, 0), (.075, .012), (.03, .03)], GALV, seg=14, at=(s * .66, 0, q * .88)); f.tube([(s * .66, .60, q * .88), (s * .66 + .10, .64, q * .88)], .009, DARK)
    f.tube([(.74, .40, 0), (1.24, .34, 0)], .035, STEEL)
    for i, (a, b, r) in enumerate(((1.18, 2.7, .062), (2.6, 4.2, .050), (4.1, h, .038))): f.tube([(0, a, 0), (0, b, 0)], 1, GALV, section=[(-r, -r), (r, -r), (r, r), (-r, r)], up=(1, 0, 0)); f.box((0, b, 0), (r * 2.7, .06, r * 2.7), STEEL, r=.006)
    f.tube([(.05, 1.3, .06), (.09, 2.6, .07), (.04, 4.1, .06), (.05, h - .1, .04)], .009, RUBBER, seg=6, smooth=5); f.box((0, h, 0), (1.8, .06, .06), STEEL, r=.006)
    return f
