"""The device on the player's back and the straps that hold it: assets/models/player-pack.glb.

    node src/scripts/dump-player.mjs /tmp/pete.json     (the unposed body, which the straps are laid over)
    python3 src/scripts/build-player-pack.py /tmp/pete.json
    node src/scripts/pack-weapons.mjs assets/models/player-pack.glb

Everything is in the player's unposed space: metres, +Z ahead, so the back is towards -Z. The gauge's bars, the grip's place and
the cord live in modules/time_pack.ts; FACE, WIDE, PITCH and BASE here are the same numbers. The game bends the straps with the
vest; the rest is rigid."""
import sys, os, json, math
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from prop_forge import *
from mathutils.bvhtree import BVHTree

FACE, WIDE, PITCH, BASE, BARS = -.176, .112, .0172, 1.262, 10
SHELL, DARK, RUBBER, STEEL, OCHRE, PAPER, WEB = 0x39493f, 0x1b2122, 0x1c1c1c, 0x85888a, 0xa8742c, 0xb9b2a0, 0x343a36
TOP = BASE + PITCH * BARS; MID = (BASE + TOP) / 2 - PITCH / 2; TALL = TOP - BASE

def rounded(w, h, r, z, y=0, x=0, n=5):
    out = []
    for cx, cy, a0 in ((1, 1, 0), (-1, 1, 90), (-1, -1, 180), (1, -1, 270)):
        for i in range(n + 1): a = math.radians(a0 + 90 * i / n); out.append((x + cx * (w / 2 - r) + r * math.cos(a), y + cy * (h / 2 - r) + r * math.sin(a), z))
    return out

def shell():
    f = Forge(4); y = MID
    # One moulding: rounded back, waist seam, soft shoulders, a lip round the window and the well the bars stand in.
    loops = [(.150, .232, .02, -.108), (.182, .262, .026, -.110), (.190, .270, .028, -.116), (.190, .270, .028, -.136), (.186, .266, .027, -.138), (.186, .266, .027, -.141), (.190, .270, .028, -.143),
             (.190, .270, .028, -.166), (.186, .266, .028, -.176), (.176, .256, .026, -.183), (.150, .218, .016, -.187), (WIDE + .022, TALL + .030, .010, -.187), (WIDE + .014, TALL + .022, .008, -.184), (WIDE + .010, TALL + .018, .006, -.1725)]
    f.skin([rounded(w, h, r, z, y) for w, h, r, z in loops[:-1]], SHELL, caps=False, sharp=34)
    f.skin([rounded(w, h, r, z, y) for w, h, r, z in loops[-2:]], DARK, "Rubber", caps=True)
    # Moulded rubber bumpers over the four corners, each held by a sunk screw.
    for sx in (-1, 1):
        for sy in (-1, 1):
            k = -sx * sy  # which side of the run is outside
            cx, cy = sx * .095, y + sy * .135; arc = []
            for i in range(9):
                a = i / 8 * math.pi / 2; arc.append((cx - sx * .030 + sx * .034 * math.cos(a), cy - sy * .030 + sy * .034 * math.sin(a)))
            pts = [(cx + sx * .004, cy - sy * .062)] + arc + [(cx - sx * .062, cy + sy * .004)]
            f.tube([(px, py, -.158) for px, py in pts], 1, RUBBER, "Rubber", section=[(t * k, z) for t, z in ((-.003, -.021), (.003, -.024), (.0065, -.020), (.0065, .020), (.003, .024), (-.003, .021))], up=(0, 0, 1))
            f.lathe([(.0062, 0), (.0062, .0014), (.0046, .0022)], STEEL, "Alloy", 10, (sx * .079, y + sy * .119, -.1830), (0, 0, -1)); f.box((sx * .079, y + sy * .119, -.1853), (.0075, .0014, .0006), DARK, "Rubber", 0, rz=sx * .7 + sy)
    # Down each side: cooling slots on the right, a hinged battery door with a latch on the left.
    for i in range(7): f.box((-.0955, y - .055 + i * .017, -.140), (.004, .008, .034), DARK, "Rubber", .0015)
    f.box((.0965, y - .010, -.140), (.006, .120, .040), SHELL, r=.003); f.box((.1005, y + .040, -.140), (.006, .022, .016), STEEL, "Alloy", .002)
    f.tube([(.1005, y + .052, -.147), (.1055, y + .047, -.147), (.1055, y + .047, -.133), (.1005, y + .052, -.133)], .0013, STEEL, "Alloy", 6)
    # Carry handle, the stub aerial and its lead, and the charging socket with its cap on a tether.
    hy = y + .135
    f.tube([(-.046, hy - .006, -.146), (-.044, hy + .016, -.146), (-.030, hy + .026, -.146), (.030, hy + .026, -.146), (.044, hy + .016, -.146), (.046, hy - .006, -.146)], .0062, RUBBER, "Rubber", 8, smooth=3)
    for s in (-1, 1): f.box((s * .046, hy - .001, -.146), (.020, .008, .022), STEEL, "Alloy", .002)
    f.lathe([(.0095, 0), (.0095, .010), (.0075, .012), (.0075, .020), (.0055, .024), (.0048, .078), (.0052, .084), (.002, .088)], RUBBER, "Rubber", 12, (-.074, hy - .002, -.140))
    f.lathe([(.011, 0), (.011, .006), (.009, .008)], STEEL, "Alloy", 6, (-.074, hy - .003, -.140))
    f.tube([(-.040, y - .134, -.150), (-.044, y - .152, -.150), (-.070, y - .158, -.140), (-.096, y - .140, -.128), (-.099, y - .110, -.122)], .0036, RUBBER, "Rubber", 7, smooth=4)
    f.lathe([(.010, 0), (.010, .008), (.0085, .010)], STEEL, "Alloy", 12, (.044, y - .133, -.146), (0, -1, 0)); f.lathe([(.0115, .008), (.0115, .015), (.0095, .017)], RUBBER, "Rubber", 12, (.044, y - .133, -.146), (0, -1, 0))
    # What the ferry company's yard stuck on it.
    f.plate([(-.030, -.007), (.030, -.007), (.030, .007), (-.030, .007)], .0008, PAPER, "Rubber", r=0, at=(.022, y - .1165, -.1868)); f.text("ASSET 0417", (.022, y - .1165, -.1876), .0062, DARK, "Rubber", deep=.003, ry=math.pi)
    for i in range(3): f.box((-.052 + i * .012, y - .1165, -.1868), (.006, .006, .0014), OCHRE if i == 0 else DARK, "Rubber", .001)
    f.text("HOLD", (0, y + .1165, -.1874), .0085, PAPER, "Rubber", deep=.003, ry=math.pi)
    # The foam pad between it and the back.
    f.soft((0, y, -.103), (.158, .232, .022), WEB, "Cloth", puff=.12, levels=1)
    # The reel on the left strap: a round spring case with the cord's steel mouth.
    with f.at((.112, 1.529, -.107), rx=-.5):
        f.lathe([(.015, -.010), (.0175, -.008), (.0175, .008), (.015, .010)], SHELL, seg=18, axis="x"); f.lathe([(.006, .010), (.006, .0125), (.004, .0135)], STEEL, "Alloy", 8, axis="x")
        f.lathe([(.0055, 0), (.0055, .010), (.0035, .012)], STEEL, "Alloy", 10, (0, .010, .008), (0, .5, 1)); f.box((0, -.017, .004), (.028, .010, .012), DARK, "Rubber", .002)
    return f

def grip():
    f = Forge(5)  # a pull handle, its bar along X, its middle at the origin
    f.lathe([(.0075, -.044), (.0100, -.040), (.0092, -.030), (.0104, -.018), (.0094, -.006), (.0104, .006), (.0094, .018), (.0100, .032), (.0100, .040), (.0075, .044)], OCHRE, seg=14, axis="x", jitter=.02)
    for s in (-1, 1): f.lathe([(.010, 0), (.0125, .002), (.0125, .006), (.009, .008)], RUBBER, "Rubber", 14, (s * .040, 0, 0), (s, 0, 0))
    f.lathe([(.0125, -.008), (.0135, -.005), (.0135, .005), (.0125, .008)], STEEL, "Alloy", 14, axis="x"); f.tube([(0, 0, -.010), (0, 0, -.022)], .0036, STEEL, "Alloy", 8)
    return f

def straps(body):
    """Webbing laid over the clothes: padded over the shoulder, thin round the ribs, a clip across the chest."""
    V, F = [], []
    for part in ("Ch17_Vest", "Ch17_Shirt"):
        p = body[part]; b = len(V); V += np.reshape(p["v"], (-1, 3)).tolist(); F += (np.reshape(p["f"], (-1, 3)) + b).tolist()
    tree = BVHTree.FromPolygons(V, F); f = Forge(6)
    def lay(points, wide, thick, col, mat="Cloth", lift=.003, pull=5):
        pts = np.array(points, float); dense = []
        for i in range(len(pts) - 1):
            a, b, c, d = pts[max(i - 1, 0)], pts[i], pts[i + 1], pts[min(i + 2, len(pts) - 1)]
            for t in np.arange(0, 1, .2): dense.append(.5 * ((2 * b) + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
        q = np.array(dense + [pts[-1]]); n = np.zeros_like(q)
        for k in range(4):  # settle: down onto the cloth, then pulled taut
            for i, p in enumerate(q): at, no, _, _ = tree.find_nearest(Vector(p)); q[i] = at; n[i] = no
            for _ in range(4): n[1:-1] = (n[:-2] + n[1:-1] * 2 + n[2:]) / 4
            n /= np.linalg.norm(n, axis=1, keepdims=True); q[1:-1] = (q[:-2] + q[1:-1] * 2 + q[2:]) / 4
        d = np.gradient(q, axis=0); d /= np.linalg.norm(d, axis=1, keepdims=True); side = np.cross(d, n); side /= np.linalg.norm(side, axis=1, keepdims=True)
        across = np.linspace(-1, 1, 5); H = np.zeros((len(q), 5))
        for i in range(len(q)):
            for j, u in enumerate(across):
                o = q[i] + side[i] * u * wide / 2 + n[i] * .06; hit = tree.ray_cast(Vector(o), Vector(-n[i]), .11); H[i, j] = .06 - hit[3] if hit[0] else -.004
        H = np.maximum(H, H.mean(1, keepdims=True) - .006)
        for _ in range(pull): H[1:-1] = np.maximum(H[1:-1], (H[:-2] + H[2:]) / 2 * .5 + H[1:-1] * .5)
        H += lift; rows = []
        for i in range(len(q)):
            top = [q[i] + side[i] * u * wide / 2 + n[i] * (H[i, j] + thick * (1 if abs(u) < 1 else .55)) for j, u in enumerate(across)]; low = [q[i] + side[i] * u * wide / 2 + n[i] * (H[i, j] - .002) for j, u in enumerate(across)]
            rows.append([tuple(p) for p in top + low[::-1]])
        f.skin(rows, col, mat, sharp=50, jitter=.02); return q, n, side, H
    def fitting(line, k, wide, make):
        q, n, side, H = line; i = int(k * (len(q) - 1)); d = np.cross(n[i], side[i]); M = Matrix(np.c_[side[i], d, n[i]].tolist()).to_4x4(); f.frames.append(Matrix.Translation(q[i] + n[i] * (H[i].max() + .001)) @ M); make(); f.frames.pop()
    def slider():  # a ladder lock with the webbing through it
        f.box((0, .010, .003), (.034, .005, .006), RUBBER, "Rubber", .002); f.box((0, -.010, .003), (.034, .005, .006), RUBBER, "Rubber", .002); f.box((0, 0, .004), (.034, .004, .004), RUBBER, "Rubber", .0015)
        for s in (-1, 1): f.box((s * .0155, 0, .003), (.005, .024, .006), RUBBER, "Rubber", .002)
    chest = []
    for s in (-1, 1):
        over = lay([(s * .092, 1.420, -.150), (s * .108, 1.480, -.130), (s * .124, 1.530, -.060), (s * .128, 1.540, .010), (s * .126, 1.500, .080), (s * .122, 1.420, .150), (s * .118, 1.360, .170)], .046, .0085, WEB)
        # Two rows of stitching on the pad.
        under = lay([(s * .116, 1.385, .150), (s * .124, 1.310, .160), (s * .140, 1.250, .150), (s * .180, 1.205, .100), (s * .200, 1.190, .020), (s * .170, 1.190, -.060), (s * .110, 1.215, -.130), (s * .080, 1.235, -.140)], .025, .0022, WEB, lift=.0035)
        fitting(under, .12, .025, slider)
        lay([(s * .121, 1.325, .160), (s * .118, 1.285, .165), (s * .112, 1.235, .165)], .022, .002, WEB, lift=.0065)
        chest.append(over)
    cross = lay([(-.108, 1.402, .135), (-.050, 1.398, .160), (0, 1.396, .170), (.050, 1.398, .160), (.108, 1.402, .135)], .020, .0022, WEB, lift=.010, pull=60)
    def clip():
        f.box((0, 0, .004), (.024, .046, .008), RUBBER, "Rubber", .003)
        for s in (-1, 1): f.box((s * .012, .004, .004), (.005, .018, .007), RUBBER, "Rubber", .002)
    fitting(cross, .5, .020, clip); fitting(cross, .22, .020, slider)
    return f

body = json.load(open(sys.argv[1]))
props = dict(PackShell=shell(), PackGrip=grip(), PackStraps=straps(body))
props["PackShell"].shade(far=.1, floor=False, least=.35); props["PackGrip"].shade(far=.05, floor=False, least=.6)
write("assets/models/player-pack.glb", props)
