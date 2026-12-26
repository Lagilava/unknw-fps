"""Models the interior building site and bakes its sky occlusion.

    pip install numpy pillow embreex
    python src/scripts/build-interior-set.py
    node src/scripts/pack-weapons.mjs assets/world/interior-set.glb     # always run last

Writes assets/world/interior-set.glb (geometry, colliders and roofs in the scene
extras) and assets/world/interior-sky.png (how much sky each spot of slab sees).

Coordinates are game metres: X east, Y up, Z south. The MAP grid in
environment.js is the source of truth for walls; everything here either stands on
top of those walls, hangs over the lanes, or registers a collider of its own.
Props that block must leave cell centres reachable: check() fails the build if
any open cell gets cut off, because enemy paths run through cell centres.

COLOR_0 is linear paint colour in rgb and sky visibility in alpha. Mesh names are
<material>_<solid|thin>_<region>; `solid` stops bullets, `thin` does not.
"""
import json, math, re, struct, sys
from collections import deque
from functools import lru_cache
from pathlib import Path
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'assets' / 'world'
CELL, WALL_H = 4.0, 5.0
src = (ROOT / 'src' / 'environment.js').read_text(encoding='utf8')
MAP = re.findall(r'"([#.+]{34})"', src[src.index('BUILTIN_MAP = ['):])[:40]
MW, MH = len(MAP[0]), len(MAP)
X0, Z0 = -MW * CELL / 2, -10 * CELL          # world corner of cell (0, 0)
rng = np.random.default_rng(41)

def wall_at(x, z):
    mx, my = int((x - X0) // CELL), int((z - Z0) // CELL)
    return not (0 <= mx < MW and 0 <= my < MH) or MAP[my][mx] == '#'

def lin(h):
    c = np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)]) / 255
    return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)

C = {k: lin(v) for k, v in dict(
    yellow='#d99a1c', beam='#dba63f', ply='#ffffff', galv='#8f9699', rust='#7b4a2e', redox='#83382a', blue='#2d5873',
    white='#cfcec7', dark='#26282a', orange='#d85a18', rubber='#161617', steel='#5d6163', green='#3e6b4c', cream='#d8cba6',
    cast='#f4f2ec', castdark='#cfccc4', timber='#fff2dc', timberold='#c9b79c', block='#ffffff', sand='#a88e63', gravel='#77736b',
    lamp='#ffffff', net='#ffffff', grey='#77797a', glass='#1c262c').items()}

# ── mesh buffers ────────────────────────────────────────────────────────────
class Buf:
    def __init__(s): s.p, s.n, s.uv, s.c, s.i, s.mid, s.count = [], [], [], [], [], [], 0
    def add(s, p, n, uv, c, i, mid):
        s.p.append(p); s.n.append(n); s.uv.append(uv); s.c.append(np.broadcast_to(c, (len(p), 3))); s.i.append(i + s.count); s.mid.append(mid); s.count += len(p)
BUFS, COLLIDERS, ROOFS, LAMPS = {}, [], [], []
UV_SCALE = dict(cast=4., block=4., ply=4., wood=1.6, paint=2., earth=3.)
WORLD_UV = {'cast', 'block', 'earth'}
FRAME = [np.eye(4)]

class at:
    """Local frame: position and yaw in degrees."""
    def __init__(s, x=0, y=0, z=0, yaw=0):
        a = math.radians(yaw); s.m = np.array([[math.cos(a), 0, math.sin(a), x], [0, 1, 0, y], [-math.sin(a), 0, math.cos(a), z], [0, 0, 0, 1.]])
    def __enter__(s): FRAME.append(FRAME[-1] @ s.m)
    def __exit__(s, *a): FRAME.pop()

def emit(mat, kind, p, n, uv, col, idx, mid):
    m = FRAME[-1]; p = p @ m[:3, :3].T + m[:3, 3]; n = n @ m[:3, :3].T; mid = mid @ m[:3, :3].T + m[:3, 3]
    if mat in WORLD_UV:
        a = np.abs(n).argmax(1); s = UV_SCALE[mat]
        uv = np.where((a == 0)[:, None], p[:, [2, 1]], np.where((a == 1)[:, None], p[:, [0, 2]], p[:, [0, 1]])) / s
    # Wind every triangle to agree with its shading normals.
    g = np.cross(p[idx[:, 1]] - p[idx[:, 0]], p[idx[:, 2]] - p[idx[:, 0]]); back = (g * n[idx].sum(1)).sum(1) < 0
    idx = np.where(back[:, None], idx[:, ::-1], idx)
    ce = p.mean(0); region = ('n' if ce[2] < 16 else 'm' if ce[2] < 76 else 's') + ('w' if ce[0] < 0 else 'e')
    c = C[col] if isinstance(col, str) else col
    BUFS.setdefault(f'{mat}.{kind}.{region}', Buf()).add(p, n, uv, c * rng.uniform(.93, 1.05), idx, mid)

@lru_cache(None)
def box_topology(nx, ny, nz):
    cnt = (nx, ny, nz); faces, ids, k = [], {}, 0
    for a in range(3):
        b, c = (a + 1) % 3, (a + 2) % 3
        for s in (-1, 1):
            g = np.arange((cnt[b] + 1) * (cnt[c] + 1)).reshape(cnt[b] + 1, cnt[c] + 1) + k
            ids[a, s] = g; k += g.size
            q = np.stack([g[:-1, :-1], g[1:, :-1], g[1:, 1:], g[:-1, 1:]], -1).reshape(-1, 4)
            if s < 0: q = q[:, ::-1]
            faces += [q[:, [0, 1, 2]], q[:, [0, 2, 3]]]
    strips = []
    for a in range(3):
        b, c = (a + 1) % 3, (a + 2) % 3
        for s in (-1, 1):
            for t in (-1, 1):
                e1 = ids[a, s][-1 if t > 0 else 0, :]           # face a, at the b edge, along c
                e2 = ids[b, t][:, -1 if s > 0 else 0]           # face b, at the a edge, along c
                q = np.stack([e1[:-1], e2[:-1], e2[1:], e1[1:]], -1)
                if s * t < 0: q = q[:, ::-1]
                strips += [q[:, [0, 1, 2]], q[:, [0, 2, 3]]]
    for sx in (-1, 1):
        for sy in (-1, 1):
            for sz in (-1, 1):
                e = lambda v: -1 if v > 0 else 0
                t = [ids[0, sx][e(sy), e(sz)], ids[1, sy][e(sz), e(sx)], ids[2, sz][e(sx), e(sy)]]
                strips.append(np.array([t if sx * sy * sz > 0 else t[::-1]]))
    return np.concatenate(faces), np.concatenate(faces + strips)

def box(x, y, z, w, h, d, mat, col, kind='solid', bevel=.02, tess=0, rot=None, inset=.09):
    """Box centred on x,z standing on y (or centred on the point when `rot` is a 3x3)."""
    size = np.array([w, h, d], float); bevel = min(bevel, size.min() * .3)
    cnt = [max(1, int(math.ceil(s / tess))) if tess else 1 for s in size]
    P, N, UV, M = [], [], [], []
    long_ = size.argmax(); scale = UV_SCALE.get(mat, 1.); off = rng.random(2) * 3
    for a in range(3):
        b, c = (a + 1) % 3, (a + 2) % 3
        gb = np.linspace(-size[b] / 2 + bevel, size[b] / 2 - bevel, cnt[b] + 1); gc = np.linspace(-size[c] / 2 + bevel, size[c] / 2 - bevel, cnt[c] + 1)
        B, Cc = np.meshgrid(gb, gc, indexing='ij')
        for s in (-1, 1):
            p = np.zeros((B.size, 3)); p[:, a] = s * size[a] / 2; p[:, b] = B.ravel(); p[:, c] = Cc.ravel()
            n = np.zeros_like(p); n[:, a] = s; P.append(p); N.append(n)
            u, v = (b, c) if (b == long_ or (c != long_ and size[b] >= size[c])) else (c, b)
            UV.append(p[:, [u, v]] / scale + off)
            mid = p.copy()
            mid[:, b] = np.clip(p[:, b], -max(0, size[b] / 2 - inset), max(0, size[b] / 2 - inset)); mid[:, c] = np.clip(p[:, c], -max(0, size[c] / 2 - inset), max(0, size[c] / 2 - inset))
            M.append(mid)
    P, N, UV, M = map(np.concatenate, (P, N, UV, M))
    if rot is not None: P, N, M = P @ rot.T, N @ rot.T, M @ rot.T; ctr = np.array([x, y, z])
    else: ctr = np.array([x, y + h / 2, z])
    plain, full = box_topology(*cnt)
    emit(mat, kind, P + ctr, N, UV, col, full if bevel > 0 else plain, M + ctr)

def basis(p0, p1, up=(0, 1, 0)):
    x = np.subtract(p1, p0).astype(float); L = np.linalg.norm(x); x /= L
    up = np.array(up, float)
    if abs(x @ up) > .98: up = np.array([0, 0, 1.])
    z = np.cross(x, up); z /= np.linalg.norm(z); y = np.cross(z, x)
    return np.stack([x, y, z], 1), L

def beam(p0, p1, h, w, mat, col, kind='solid', bevel=.008, tess=0):
    r, L = basis(p0, p1); m = (np.array(p0, float) + p1) / 2
    box(*m, L, h, w, mat, col, kind, bevel, tess, rot=r)

def tube(p0, p1, r, col='galv', mat='paint', kind='thin', seg=6, caps=False, r1=None):
    R, L = basis(p0, p1); a = np.arange(seg + 1) * 2 * math.pi / seg; r1 = r if r1 is None else r1
    ring = np.stack([np.zeros_like(a), np.cos(a), np.sin(a)], 1)
    P = np.concatenate([ring * r, ring * r1 + [L, 0, 0]]); N = np.concatenate([ring, ring])
    UV = np.stack([P[:, 0], np.tile(a * r, 2)], 1) / UV_SCALE.get(mat, 1.)
    i = np.arange(seg); k = seg + 1
    I = np.concatenate([np.stack([i, i + 1, i + k], 1), np.stack([i + 1, i + k + 1, i + k], 1)])[:, ::-1]
    if caps:
        for x_, rr, s in ((0, r, -1), (L, r1, 1)):
            b = len(P); q = ring[:-1] * rr + [x_, 0, 0]
            P = np.concatenate([P, q]); N = np.concatenate([N, np.tile([s, 0, 0], (seg, 1))]); UV = np.concatenate([UV, q[:, 1:] / 2])
            f = np.stack([np.zeros(seg - 2, int), np.arange(1, seg - 1), np.arange(2, seg)], 1) + b
            I = np.concatenate([I, f if s > 0 else f[:, ::-1]])
    P, N = P @ R.T + p0, N @ R.T
    emit(mat, kind, P, N, UV, col, I, P * .98 + (np.array(p0, float) + p1) / 2 * .02)

def ringtube(x0, x1, y, z, ro, ri, mat, col, seg=18):
    """Hollow pipe along local X."""
    tube((x0, y, z), (x1, y, z), ro, col, mat, 'solid', seg)
    a = np.arange(seg + 1) * 2 * math.pi / seg; q = np.stack([np.cos(a), np.sin(a)], 1); k = seg + 1; i = np.arange(seg)
    def shell(xa, xb, ra, rb, n, flip):
        P = np.concatenate([np.column_stack([np.full(k, xa), y + q[:, 0] * ra, z + q[:, 1] * ra]), np.column_stack([np.full(k, xb), y + q[:, 0] * rb, z + q[:, 1] * rb])])
        I = np.concatenate([np.stack([i, i + 1, i + k], 1), np.stack([i + 1, i + k + 1, i + k], 1)])
        emit(mat, 'solid', P, n, P[:, :2] / 2, col, I if flip else I[:, ::-1], P)
    inn = np.tile(np.column_stack([np.zeros(k), -q]), (2, 1))
    shell(x0, x1, ri, ri, inn, True)
    shell(x0, x0, ri, ro, np.tile([-1., 0, 0], (2 * k, 1)), False); shell(x1, x1, ri, ro, np.tile([1., 0, 0], (2 * k, 1)), True)

def heap(x, z, rx, rz, h, col='sand', mat='earth', seed=0, y=0):
    n, m = 28, 9; r = np.random.default_rng(seed + 5); ph = r.random(6) * 6.28
    a = np.arange(n + 1) * 2 * math.pi / n; t = np.linspace(0, 1, m)
    A, T = np.meshgrid(a, t, indexing='ij')
    wob = 1 + .10 * np.sin(2 * A + ph[0]) + .06 * np.sin(5 * A + ph[1])
    X, Z = np.cos(A) * T * rx * wob, np.sin(A) * T * rz * wob
    H = h * (1 - T) ** .85 * (1 + .12 * np.sin(3 * A + ph[2]) * T) + .05 * np.sin(X * 4 + ph[3]) * np.sin(Z * 4 + ph[4]) * (1 - T)
    H[:, 0] = h; H[:, -1] = -.03
    P = np.stack([X + x, H + y, Z + z], -1); du = np.gradient(P, axis=0); dv = np.gradient(P, axis=1)
    du[0] = du[-1] = (P[1] - P[-2]) / 2
    N = np.cross(du, dv); N[:, 0] = [0, 1, 0]; N *= np.sign(N[..., 1:2] + 1e-9); N /= np.linalg.norm(N, axis=-1, keepdims=True) + 1e-9
    g = np.arange((n + 1) * m).reshape(n + 1, m); q = np.stack([g[:-1, :-1], g[:-1, 1:], g[1:, 1:], g[1:, :-1]], -1).reshape(-1, 4)
    I = np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]]); P = P.reshape(-1, 3); N = N.reshape(-1, 3)
    if (np.cross(P[I[5, 1]] - P[I[5, 0]], P[I[5, 2]] - P[I[5, 0]]) @ N[I[5, 0]]) < 0: I = I[:, ::-1]
    emit(mat, 'solid', P, N, P[:, [0, 2]] / 3, col, I, P + N * .03)

def quad(p, u, v, mat, col='net', kind='thin', uv=((0, 0), (1, 1)), nu=1, nv=1):
    """Flat panel from corner p along vectors u and v."""
    p, u, v = (np.array(q, float) for q in (p, u, v)); n = np.cross(u, v); n /= np.linalg.norm(n)
    S, T = np.meshgrid(np.linspace(0, 1, nu + 1), np.linspace(0, 1, nv + 1), indexing='ij'); S, T = S.ravel(), T.ravel()
    P = p + S[:, None] * u + T[:, None] * v; (u0, v0), (u1, v1) = uv
    g = np.arange(S.size).reshape(nu + 1, nv + 1); q = np.stack([g[:-1, :-1], g[1:, :-1], g[1:, 1:], g[:-1, 1:]], -1).reshape(-1, 4)
    emit(mat, kind, P, np.tile(n, (len(P), 1)), np.stack([u0 + (u1 - u0) * S, v0 + (v1 - v0) * T], 1), col, np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]]), P)

def net(p, u, h):
    L = np.linalg.norm(u); quad(p, u, (0, h, 0), 'net', uv=((0, 0), (L / 2, h / 2)), nu=max(1, int(L // 3)), nv=max(1, int(h // 2)))

def sign(p, u, h, cell, back=True):
    """Board readable from the side where u runs left to right. 4x4 atlas of 2:1 cells."""
    cx, cy = cell % 4, cell // 4; uv = ((cx / 4 + .002, 1 - (cy + 1) / 4 + .003), ((cx + 1) / 4 - .002, 1 - cy / 4 - .003))
    quad(p, u, (0, h, 0), 'sign', 'white', 'solid', uv)
    if back:
        u = np.array(u, float); n = np.cross(u, (0, 1, 0)); n /= np.linalg.norm(n); c = np.array(p, float) + u / 2 + [0, h / 2, 0] - n * .035
        r = np.stack([u / np.linalg.norm(u), [0, 1, 0], n], 1); box(*c, np.linalg.norm(u) + .06, h + .06, .05, 'paint', 'steel', rot=r, bevel=.008)

def collider(x, z, w, d, h, y=0):
    m = FRAME[-1]; c = m[:3, :3] @ [x, 0, z] + m[:3, 3]
    if abs(m[0, 2]) > .5: w, d = d, w
    COLLIDERS.append([round(float(v), 3) for v in (c[0] - w / 2, c[0] + w / 2, c[2] - d / 2, c[2] + d / 2, c[1] + y, c[1] + y + h)])

# ── small kit ───────────────────────────────────────────────────────────────
def rebar_cage(x, z, y, h, s=.6, n=3, col='rust', ties=True):
    e = s / 2 - .06
    for i in range(n):
        for j in range(n):
            if 0 < i < n - 1 and 0 < j < n - 1: continue
            px, pz = x - e + 2 * e * i / (n - 1), z - e + 2 * e * j / (n - 1)
            tube((px, y, pz), (px + rng.normal(0, .012), y + h * rng.uniform(.96, 1.04), pz + rng.normal(0, .012)), .016, col, seg=4)
    if ties:
        for k in range(int(h / .3)):
            q = y + .12 + k * .3
            for a, b in (((-e, -e), (e, -e)), ((e, -e), (e, e)), ((e, e), (-e, e)), ((-e, e), (-e, -e))):
                tube((x + a[0] * 1.06, q, z + a[1] * 1.06), (x + b[0] * 1.06, q, z + b[1] * 1.06), .009, col, seg=3)

def column(x, z, y0=0., y1=WALL_H, s=.7, solid=True, cage=0.):
    box(x, y0, z, s, y1 - y0, s, 'cast', 'cast', bevel=.035, tess=1.3)
    if y0 == 0:
        box(x, 0, z, s + .1, .1, s + .1, 'cast', 'castdark', bevel=.02)
        if solid: collider(x, z, s, s, y1)
        for k in (0, 1):    # hazard wrap at shin height
            box(x, 1.02 + k * .16, z, s + .012, .08, s + .012, 'paint', 'yellow' if k == 0 else 'dark', bevel=.004)
    if cage: rebar_cage(x, z, y1, cage, s)

def rail(p0, p1, toe=True):
    p0, p1 = np.array(p0, float), np.array(p1, float); L = np.linalg.norm(p1 - p0); n = max(1, round(L / 2))
    for i in range(n + 1):
        q = p0 + (p1 - p0) * i / n; tube(q, q + [0, 1.12, 0], .026, 'yellow', seg=5)
    for h in (.55, 1.08): tube(p0 + [0, h, 0], p1 + [0, h, 0], .022, 'galv', seg=5)
    if toe: beam(p0 + [0, .1, 0], p1 + [0, .1, 0], .18, .03, 'wood', 'timber', 'thin')

def prop_post(x, z, y0, y1):
    """Adjustable steel shoring prop."""
    m = y0 + (y1 - y0) * .56
    tube((x, y0 + .02, z), (x, m, z), .042, 'redox', seg=8); tube((x, m, z), (x, y1, z), .031, 'galv', seg=8)
    tube((x, m - .07, z), (x, m + .05, z), .06, 'yellow', seg=8, caps=True)
    box(x, y0, z, .18, .015, .18, 'paint', 'redox', 'thin', bevel=0); box(x, y1 - .012, z, .18, .012, .18, 'paint', 'redox', 'thin', bevel=0)

def h20(p0, p1):
    """Yellow formwork beam: two flanges and a web."""
    p0, p1 = np.array(p0, float), np.array(p1, float)
    for dy, h, w in ((-.08, .04, .08), (.08, .04, .08), (0, .13, .028)): beam(p0 + [0, dy, 0], p1 + [0, dy, 0], h, w, 'wood', 'beam', bevel=0)

def scaffold(x0, x1, z, height, depth=1.2, nets=True, ladder=True, face=1, block=True):
    """Tube scaffold along local X between x0 and x1; `face` is the outer z side."""
    n = max(1, round((x1 - x0) / 2.4)); xs = np.linspace(x0, x1, n + 1); lifts = int(height // 2)
    for x in xs:
        for dz in (-depth / 2, depth / 2):
            tube((x, 0, z + dz), (x, height + .9, z + dz), .03, 'galv', seg=6)
            box(x, 0, z + dz, .22, .035, .22, 'wood', 'timberold', 'thin', bevel=.004)
        for l in range(1, lifts + 1): tube((x, l * 2 - .06, z - depth / 2 - .12), (x, l * 2 - .06, z + depth / 2 + .12), .026, 'galv', seg=5)
    for l in range(1, lifts + 1):
        y = l * 2
        for dz in (-depth / 2, depth / 2): tube((x0 - .15, y - .11, z + dz), (x1 + .15, y - .11, z + dz), .026, 'galv', seg=5)
        for k in range(4):
            dz = -depth / 2 + .15 + k * (depth - .3) / 3
            for a, b in zip(xs[:-1], xs[1:]):
                if ladder and k > 1 and l < lifts + 1 and a == xs[(l * 2) % n]: continue
                beam((a - .08, y + rng.uniform(0, .012), z + dz), (b + .08, y + rng.uniform(0, .012), z + dz), .045, .245, 'wood', 'timberold' if rng.random() < .4 else 'timber', bevel=0)
        for h in (.5, 1.0): tube((x0 - .1, y + h, z + face * depth / 2), (x1 + .1, y + h, z + face * depth / 2), .024, 'yellow', seg=5)
        beam((x0, y + .12, z + face * (depth / 2 - .04)), (x1, y + .12, z + face * (depth / 2 - .04)), .2, .03, 'wood', 'timber', 'thin')
    for i in range(0, n, 2):
        s = 1 if (i // 2) % 2 else -1
        for l in range(lifts):
            a, b = (xs[i], xs[i + 1])[::s]; s = -s
            tube((a, l * 2 + .1, z + face * (depth / 2 + .05)), (b, l * 2 + 1.95, z + face * (depth / 2 + .05)), .024, 'galv', seg=5)
    if ladder:
        for l in range(lifts):
            i = ((l + 1) * 2) % n; xa = xs[i] + .5; xb = xa + .55
            for dz in (.05, .42): tube((xa, l * 2 + .02, z + dz), (xb, l * 2 + 2.9, z + dz), .022, 'galv', seg=5)
            for k in range(9): t = (k + .6) / 9.5; q = (xa + (xb - xa) * t, l * 2 + 2.9 * t); tube((*q, z + .05), (*q, z + .42), .013, 'galv', seg=4)
    if nets:
        for i in range(n):
            if rng.random() < .3: continue
            y = 2.15 if rng.random() < .8 else 4.1
            net((xs[i], y, z + face * (depth / 2 + .09)), (xs[i + 1] - xs[i], 0, 0), height + .8 - y)
    if block: collider((x0 + x1) / 2, z, x1 - x0 + .1, depth + .1, height)

def formwork_panel(x, z, w, h, y=0., braces=True):
    """Steel-framed plywood shutter in the local XY plane, ribs toward +z."""
    box(x, y, z, w, h, .021, 'ply', 'ply', bevel=.002, tess=1.5)
    for k in range(int(w / .6) + 1): q = min(w / 2 - .03, -w / 2 + .03 + k * .6); beam((x + q, y, z + .09), (x + q, y + h, z + .09), .16, .06, 'wood', 'beam', bevel=.004)
    for t in (.16, .5, .84):
        for s in (-.045, .045): beam((x - w / 2, y + h * t + s, z + .22), (x + w / 2, y + h * t + s, z + .22), .06, .1, 'paint', 'steel')
        for q in (-.3, .3): tube((x + q * w, y + h * t, z + .15), (x + q * w, y + h * t, z + .36), .012, 'rust', seg=5); tube((x + q * w, y + h * t, z + .27), (x + q * w, y + h * t, z + .31), .055, 'galv', seg=6, caps=True)
    if braces:
        for q in (-.32, .32):
            tube((x + q * w, y + h * .84, z + .27), (x + q * w, y + .06, z + 1.5), .036, 'redox', seg=7); tube((x + q * w, y + h * .3, z + .27), (x + q * w, y + .06, z + 1.5), .03, 'redox', seg=6)
            box(x + q * w, y, z + 1.52, .24, .03, .3, 'paint', 'galv', bevel=.004)

def pallet(y=0., w=1.2, d=1.):
    for k in (-1, 0, 1): box(0, y, k * (d / 2 - .06), w, .1, .1, 'wood', 'timberold', bevel=.006)
    for k in range(6): box(-w / 2 + .07 + k * (w - .14) / 5, y + .1, 0, .13, .025, d, 'wood', 'timberold', bevel=.004)

def block_stack(rows=5, missing=0, y=0.):
    """Pallet of 400x200x200 blocks (1.2 x 1.0 m)."""
    pallet(y); q = y + .125
    for r in range(rows):
        for i in range(3):
            for j in range(5):
                if r == rows - 1 and i * 5 + j < missing: continue
                box(-.4 + i * .4, q + r * .2, -.4 + j * .2, .392, .195, .193, 'block', 'block', bevel=.008 if r == rows - 1 else 0)
    for i in (-.35, .35):
        if not missing: box(i, y + .1, 0, .02, rows * .2 + .035, 1.006, 'paint', 'dark', 'thin', bevel=0)

def bag_stack(rows=6):
    pallet()
    for r in range(rows):
        for i in range(2):
            for j in range(3):
                w, d = (.58, .32); px, pz = (-.3 + i * .6, -.33 + j * .33)
                box(px + rng.normal(0, .012), .125 + r * .125, pz + rng.normal(0, .01), w, .13, d, 'paint', C['cream'] * rng.uniform(.8, 1), bevel=.045)

# ── cover props: each registers its own collider, height included ───────────
def jersey(n=2, length=3.4):
    for i in range(n):
        x = (i - (n - 1) / 2) * (length + .06)
        for y, h, d in ((0, .12, .62), (.12, .2, .5), (.32, .78, .27)): box(x, y, 0, length, h, d, 'cast', 'castdark', bevel=.05, tess=1.7)
        for s in (-1, 1): box(x + s * length * .3, .5, 0, .5, .22, .285, 'paint', 'yellow' if (i + (s > 0)) % 2 else 'orange', bevel=.004)
    collider(0, 0, n * (length + .06), .62, 1.1)

def half_wall(length=5., h=1.4, step=True):
    """Blockwork going up: racked-back end, mortar tub, loose blocks."""
    rows = round(h / .25)
    for r in range(rows):
        L = length - (max(0, r - rows + 4) * .4 if step else 0); x = -length / 2; first = .2 if r % 2 else .4
        while x < -length / 2 + L - .05:
            w = min(first, -length / 2 + L - x); first = .4
            box(x + w / 2, r * .25, rng.normal(0, .003), w - .012, .24, .2, 'block', C['block'] * rng.uniform(.84, 1.), bevel=.007); x += w
        box(-(length - L) / 2, r * .25, 0, L - .03, .25, .175, 'cast', 'castdark', bevel=0)     # mortar
    collider(0, 0, length, .24, h)
    with at(length / 2 + .1, 0, .75): box(0, 0, 0, .5, .28, .5, 'paint', 'dark', bevel=.05); box(0, .26, 0, .42, .04, .42, 'cast', 'castdark', bevel=.01)
    for k in range(5): box(-length / 2 + .5 + k * .43, 0, .5 + rng.normal(0, .05), .39, .19, .19, 'block', 'block', bevel=.012)

def blocks(n=2, high=1, double=False):
    for i in range(n):
        for j in range(2 if double else 1):
            with at((i - (n - 1) / 2) * 1.3, 0, (j - .5) * 1.1 if double else 0):
                block_stack(5)
                if high > 1 and (i + j) % 3 != 2: block_stack(5, int(rng.integers(0, 9)), y=1.14)
    collider(0, 0, n * 1.3, 2.15 if double else 1.05, 1.13 * high)

def cement():
    for i in (-.65, .65):
        with at(i, 0, rng.normal(0, .04)): bag_stack(7)
    collider(0, 0, 2.5, 1.05, 1.02)

def pipes(length=4.8, r=.6):
    for y, z in ((r, -r * 2.02), (r, 0), (r, r * 2.02), (r * 2.73, -r * 1.01), (r * 2.73, r * 1.01)):
        o = rng.uniform(-.12, .12); ringtube(-length / 2 + o, length / 2 + o, y, z, r, r * .8, 'cast', 'cast'); ringtube(length / 2 + o - .35, length / 2 + o, y, z, r * 1.0 + .012, r * .8, 'cast', 'castdark')
    for x in (-length * .3, length * .3):
        for s in (-1, 1): beam((x - .15, .1, s * r * 3.1), (x + .15, .1, s * r * 3.1), .2, .2, 'wood', 'timberold')
    collider(0, 0, length, r * 6.1, r * 2); collider(0, 0, length, r * 4, r * 1.7, y=r * 2)

def timber(length=4.8, rows=8):
    for x in (-length * .32, 0, length * .32): box(x, 0, 0, .1, .1, 1.3, 'wood', 'timberold', bevel=.006)
    y = .1
    for r in range(rows):
        if r == rows // 2:
            for x in (-length * .32, 0, length * .32): box(x, y, 0, .08, .05, 1.25, 'wood', 'timberold', bevel=.004)
            y += .05
        for k in range(6): box(rng.normal(0, .035), y, -.52 + k * .208, length, .1 if r % 3 else .14, .198, 'wood', 'timber' if rng.random() < .75 else 'timberold', bevel=.007)
        y += .1 if r % 3 else .14
    collider(0, 0, length, 1.3, y)

def rebar_bundle(length=6.):
    for x in (-length * .33, 0, length * .33): box(x, 0, 0, .12, .12, 1.5, 'wood', 'timberold', bevel=.006)
    for b in range(4):
        for k in range(14):
            a = rng.random() * 6.28; q = math.sqrt(rng.random()) * .13; z = -.5 + b * .34 + q * math.cos(a); y = .26 + q * math.sin(a)
            o = rng.normal(0, .08); tube((-length / 2 + o, y, z), (length / 2 + o, y, z), .017, 'rust', seg=4)
        for x in (-length * .3, length * .3): tube((x, .26, -.5 + b * .34), (x + .05, .26, -.5 + b * .34), .155, 'steel', seg=8)
    collider(0, 0, length, 1.4, .4)

def drum(r=.95, w=1.1):
    """Cable drum standing on its rims."""
    for z in (-w / 2, w / 2):
        tube((0, r, z - .04), (0, r, z + .04), r, 'timber', 'wood', 'solid', 22, caps=True)
        for k in range(8): a = k * math.pi / 4; tube((math.cos(a) * r * .7, r + math.sin(a) * r * .7, z - .06), (math.cos(a) * r * .7, r + math.sin(a) * r * .7, z + .06), .03, 'galv', seg=6, caps=True)
    for k in range(7): z = -w / 2 + .11 + k * (w - .22) / 6; tube((0, r, z - .07), (0, r, z + .07), r * .72 + (k % 2) * .012, 'rubber', 'paint', 'solid', 20)
    for s in (-1, 1): beam((s * r * .62, .07, -w / 2), (s * r * .62, .07, w / 2), .14, .16, 'wood', 'timberold')
    collider(0, 0, r * 1.7, w + .1, r * 1.9)

def skip(col='yellow'):
    L, D, H = 3.6, 1.75, 1.35
    for s in (-1, 1):
        box(0, .18, s * (D / 2 - .03), L * .72, H - .18, .05, 'paint', col, bevel=.012, tess=1.2); box(0, H - .06, s * (D / 2), L, .1, .1, 'paint', col, bevel=.02)
        for k in range(4): box(-.95 + k * .63, .2, s * (D / 2 + .02), .08, H - .26, .07, 'paint', col, bevel=.012)
        beam((s * L * .355, .2, 0), (s * L * .495, H - .04, 0), .05, D, 'paint', col, bevel=.012); box(s * (L / 2 - .02), H - .06, 0, .1, .1, D + .1, 'paint', col, bevel=.02)
        for q in (-1, 1): tube((s * .7, .95, q * (D / 2 + .02)), (s * .7, .95, q * (D / 2 + .16)), .05, 'steel', seg=8, caps=True)
        beam((s * L * .36, .7, D / 2 - .04), (s * L * .44, .7, D / 2 - .04), 1., .05, 'paint', col); beam((s * L * .36, .7, -D / 2 + .04), (s * L * .44, .7, -D / 2 + .04), 1., .05, 'paint', col)
    box(0, .1, 0, L * .72, .1, D, 'paint', col, bevel=.012); heap(0, 0, L * .46, D * .47, .72, 'gravel', seed=int(rng.integers(99)), y=.75)
    for k in range(7):
        a = rng.random() * 6.28; p = np.array([rng.uniform(-1.2, 1.2), 1.25, rng.uniform(-.5, .5)]); beam(p, p + [math.cos(a) * .9, rng.uniform(.1, .6), math.sin(a) * .5], .04, .14, 'wood', 'timberold')
    collider(0, 0, L, D + .1, H + .1)

def generator(col='orange'):
    box(0, .0, 0, 2.5, .18, 1.1, 'paint', 'dark', bevel=.02); box(0, .18, 0, 2.4, 1.2, 1.05, 'paint', col, bevel=.06, tess=1.2)
    for s in (-1, 1):
        for k in range(9): box(-.75, .5 + k * .075, s * .53, .7, .03, .03, 'paint', 'dark', bevel=.004)
        box(.55, .42, s * .53, .9, .75, .02, 'paint', C[col] * .85, bevel=.008); box(.9, .8, s * .545, .04, .16, .03, 'paint', 'dark', bevel=.006)
    tube((-.8, 1.38, .2), (-.8, 1.75, .2), .05, 'rust', seg=8); tube((-.4, 1.4, 0), (.4, 1.4, 0), .03, 'steel', seg=6)
    collider(0, 0, 2.5, 1.12, 1.4)

def mixer():
    for s in (-1, 1): tube((-.5, .3, s * .42), (-.5, .3, s * .5), .3, 'rubber', kind='solid', seg=16, caps=True); beam((-.5, .3, s * .36), (.1, 1., s * .36), .07, .06, 'paint', 'orange'); beam((.75, .02, s * .36), (.1, 1., s * .36), .07, .06, 'paint', 'orange')
    tube((-.5, .3, -.45), (-.5, .3, .45), .03, 'steel', seg=6); beam((-.5, .32, 0), (.75, .1, 0), .07, .5, 'paint', 'orange')
    a, b, c, d = (np.array(p) for p in ((-.35, .78, 0), (-.12, .98, 0), (.22, 1.27, 0), (.62, 1.6, 0)))
    tube(a, b, .26, 'orange', kind='solid', seg=18, caps=True, r1=.46); tube(b, c, .46, 'orange', kind='solid', seg=18); tube(c, d, .46, 'orange', kind='solid', seg=18, r1=.27); tube(d, c + (d - c) * .3, .25, 'dark', kind='solid', seg=18, r1=.4)
    tube(b + (c - b) * .3, b + (c - b) * .6, .49, 'steel', kind='solid', seg=22); box(-.72, .62, 0, .36, .42, .42, 'paint', 'grey', bevel=.03)
    collider(0, 0, 1.7, 1.05, 1.5)

def cabin(col='white', L=6.05, H=2.6, D=2.44, door=True, solid=True, y=0.):
    box(0, y + .05, 0, L, H - .1, D, 'paint', col, bevel=.03, tess=1.5, inset=.4)
    for s in (-1, 1):
        for q in (-1, 1): box(s * (L / 2 - .06), y, q * (D / 2 - .06), .16, H, .16, 'paint', 'blue', bevel=.015)
        for yy in (0, H - .15): box(0, y + yy, s * (D / 2 - .03), L - .2, .15, .12, 'paint', 'blue', bevel=.015); box(s * (L / 2 - .03), y + yy, 0, .12, .15, D - .2, 'paint', 'blue', bevel=.015)
        for k in range(int(L / .3) - 1): box(-L / 2 + .3 + k * .3, y + .16, s * D / 2, .05, H - .33, .035, 'paint', col, bevel=.01)
    for x in ((.6, 2.) if door else (-1.6, 1.6)):
        box(x, y + 1.0, D / 2 + .02, 1.1, .95, .06, 'paint', 'steel', bevel=.01); box(x, y + 1.06, D / 2 + .035, .98, .83, .05, 'paint', 'glass', bevel=.004)
        for k in range(4): tube((x - .33 + k * .22, y + 1.06, D / 2 + .1), (x - .33 + k * .22, y + 1.89, D / 2 + .1), .012, 'galv', seg=4)
    if door: box(-1.6, y + .16, D / 2 + .02, .95, 2.05, .06, 'paint', 'blue', bevel=.01); box(-1.24, y + 1.1, D / 2 + .07, .04, .14, .05, 'paint', 'galv', bevel=.004)
    if solid: collider(0, 0, L, D + .08, H)

def light_tower(h=6.):
    box(0, .35, 0, 1.5, .8, .9, 'paint', 'yellow', bevel=.06);
    for s in (-1, 1):
        tube((0, .3, s * .46), (0, .3, s * .56), .3, 'rubber', kind='solid', seg=14, caps=True); beam((s * .7, .3, -.9), (s * .7, .3, .9), .08, .08, 'paint', 'steel')
        for q in (-1, 1): tube((s * .7, 0, q * .88), (s * .7, .3, q * .88), .03, 'galv', seg=6)
    tube((0, 1.1, 0), (0, h * .6, 0), .07, 'galv', seg=8); tube((0, h * .6, 0), (0, h, 0), .05, 'galv', seg=8); beam((-.9, h, 0), (.9, h, 0), .06, .06, 'paint', 'steel')
    for x in (-.72, -.24, .24, .72): floodlight(x, h + .08, 0)
    collider(0, 0, 1.6, 1.8, 1.3)

def floodlight(x, y, z, s=1.):
    a = math.radians(-28); r = np.array([[1, 0, 0], [0, math.cos(a), -math.sin(a)], [0, math.sin(a), math.cos(a)]])
    box(x, y + .16, z + .06, .4 * s, .3 * s, .1, 'paint', 'dark', 'thin', bevel=.02, rot=r.T); o = r.T @ [0, 0, .056]; box(x + o[0], y + .16 + o[1], z + .06 + o[2], .34 * s, .24 * s, .012, 'lamp', 'lamp', 'thin', bevel=.002, rot=r.T)

def portaloo(col='blue'):
    box(0, .12, 0, 1.1, 2.05, 1.1, 'paint', col, bevel=.04, tess=1.1); box(0, 0, 0, 1.16, .12, 1.16, 'paint', 'dark', bevel=.02); box(0, 2.16, 0, 1.2, .12, 1.2, 'paint', 'white', bevel=.05)
    box(0, .22, .555, .74, 1.8, .03, 'paint', C[col] * 1.25, bevel=.01); box(.28, 1.1, .58, .06, .12, .03, 'paint', 'white', bevel=.006)
    collider(0, 0, 1.2, 1.2, 2.28)

def excavator():
    for s in (-1, 1):
        box(0, .06, s * .78, 2.3, .52, .42, 'paint', 'rubber', bevel=.14)
        for k in range(14): box(-1.05 + k * .16, 0, s * .78, .06, .64, .45, 'paint', 'dark', bevel=.02)
        for k in (-.85, 0, .85): tube((k, .32, s * .99), (k, .32, s * 1.02), .17, 'steel', seg=12, caps=True)
    box(0, .3, 0, 1.3, .35, 1.2, 'paint', 'steel', bevel=.04); tube((0, .62, 0), (0, .76, 0), .5, 'dark', kind='solid', seg=18, caps=True)
    box(-.45, .76, 0, 1.6, .75, 1.65, 'paint', 'yellow', bevel=.1, tess=.8); box(-1.2, .8, 0, .25, .62, 1.55, 'paint', 'dark', bevel=.08)
    box(.3, .76, .38, 1., .12, .9, 'paint', 'dark', bevel=.02)
    for px in (-.16, .76):
        for pz in (-.04, .8): beam((px, .85, pz), (px - .06, 2.3, pz), .07, .07, 'paint', 'dark')
    box(.27, 2.28, .38, 1.15, .09, 1.0, 'paint', 'yellow', bevel=.03); box(.3, .88, .38, .86, 1.38, .82, 'paint', 'glass', bevel=.03)
    a, b, c, d = (np.array(p) for p in ((.55, 1.1, -.35), (1.75, 2.75, -.35), (2.75, 2.2, -.35), (3.05, .75, -.35)))
    beam(a, b, .34, .26, 'paint', 'yellow', bevel=.03); beam(b - [.1, -.08, 0], c, .3, .26, 'paint', 'yellow', bevel=.03); beam(c + [-.1, .2, 0], d, .22, .2, 'paint', 'yellow', bevel=.03)
    tube((.9, 1.15, -.35), (1.65, 2.2, -.35), .06, 'dark', seg=8); tube((1.9, 2.95, -.35), (2.7, 2.6, -.35), .05, 'dark', seg=8); tube((1.65, 2.2, -.35), (1.9, 2.5, -.35), .035, 'galv', seg=8)
    for q in range(5): t = q * .42; beam(d + [-.05 - .28 * math.sin(t), .05 - .32 * (1 - math.cos(t)) - .1 * q * .4, 0], d + [-.05 - .28 * math.sin(t + .42), .05 - .32 * (1 - math.cos(t + .42)) - .1 * (q + 1) * .4, 0], .05, .8, 'paint', 'steel')
    collider(-.1, 0, 2.6, 2.05, 2.35); collider(2.2, -.35, 1.9, .6, 1.2)

def cone(x, z):
    box(x, 0, z, .36, .035, .36, 'paint', 'rubber', 'thin', bevel=.01); tube((x, .035, z), (x, .3, z), .13, 'orange', seg=10, r1=.085); tube((x, .3, z), (x, .42, z), .085, 'white', seg=10, r1=.062); tube((x, .42, z), (x, .62, z), .062, 'orange', seg=10, r1=.03)

def barrel(x, z, col='blue'):
    tube((x, 0, z), (x, .88, z), .29, col, kind='solid', seg=16, caps=True)
    for y in (.02, .3, .58, .86): tube((x, y - .015, z), (x, y + .015, z), .305, col, kind='solid', seg=16)

def barrow():
    heap(0, 0, .45, .3, .2, 'gravel', y=.48); box(0, .34, 0, .9, .2, .58, 'paint', 'green', bevel=.06); tube((.62, .2, -.05), (.62, .2, .05), .2, 'rubber', kind='solid', seg=14, caps=True)
    for s in (-1, 1): tube((.62, .2, s * .08), (-1., .6, s * .28), .02, 'steel', seg=5); tube((-.35, .4, s * .22), (-.45, 0, s * .25), .02, 'steel', seg=5)

def sand(rx=2.6, rz=2., h=1.35, col='sand', seed=1):
    heap(0, 0, rx, rz, h, col, seed=seed); collider(0, 0, rx * 1.35, rz * 1.35, h * .42); collider(0, 0, rx * .7, rz * .7, h * .36, y=h * .42)

def fence(n=3, w=2.4):
    for i in range(n):
        x = (i - n / 2) * w
        tube((x, .1, 0), (x, 2., 0), .024, 'galv', seg=5); box(x, 0, 0, .7, .13, .24, 'cast', 'castdark', bevel=.03)
        for y in (.18, 1.95): tube((x, y, 0), (x + w, y, 0), .02, 'galv', seg=5)
        for k in range(1, 12): tube((x + k * w / 12, .18, 0), (x + k * w / 12, 1.95, 0), .006, 'galv', seg=3)
    tube((n * w / 2, .1, 0), (n * w / 2, 2., 0), .024, 'galv', seg=5)
    collider(0, 0, n * w, .24, 2.)

def ply_sheets(n=3, w=2.44, d=1.22):
    for k in range(n):
        with at(rng.normal(0, .35), k * .02, rng.normal(0, .25), rng.normal(0, 9)): box(0, .004, 0, w, .018, d, 'ply', 'ply', bevel=.003)

def mesh_mat(w=4.8, d=2.4, y=.04):
    """Welded reinforcement mat lying on spacers."""
    for k in range(int(w / .2) + 1): tube((-w / 2 + k * .2, y, -d / 2), (-w / 2 + k * .2, y, d / 2), .006, 'rust', seg=3)
    for k in range(int(d / .2) + 1): tube((-w / 2, y + .012, -d / 2 + k * .2), (w / 2, y + .012, -d / 2 + k * .2), .006, 'rust', seg=3)

def cable(points, r=.022, col='rubber'):
    for a, b in zip(points[:-1], points[1:]): tube((a[0], r, a[1]), (b[0], r, b[1]), r, col, seg=5)

# ── structure ───────────────────────────────────────────────────────────────
DECK_Y, DECK_T = WALL_H + .0, .34
def cells(x0, x1, z0, z1): return {(x, z) for x in range(x0, x1, 4) for z in range(z0, z1, 4)}

def deck(area, y=DECK_Y, t=DECK_T, edge_rail=True, soffit=True):
    """Cast slab over a set of 4 m cells; open edges get a stop-end, starter bars and a rail."""
    for x, z in area:
        box(x + 2, y, z + 2, 4, t, 4, 'cast', 'cast', bevel=0, tess=1.34)
        for dx, dz, a, b in ((-4, 0, (x, z), (x, z + 4)), (4, 0, (x + 4, z), (x + 4, z + 4)), (0, -4, (x, z), (x + 4, z)), (0, 4, (x, z + 4), (x + 4, z + 4))):
            if (x + dx, z + dz) in area or (y <= WALL_H + 1 and wall_at(x + 2 + dx, z + 2 + dz) and abs(x + 2 + dx) > 63): continue
            ox, oz = np.sign(dx), np.sign(dz)
            A, B = (np.array([a[0] + ox * .03, y + t / 2 - .02, a[1] + oz * .03]), np.array([b[0] + ox * .03, y + t / 2 - .02, b[1] + oz * .03]))
            beam(A, B, t + .06, .05, 'wood', 'timber', bevel=.006)
            for k in range(10): q = a + (np.array(b) - a) * (k + .5) / 10; tube((q[0], y + .2, q[1]), (q[0] + ox * .55, y + .2 + rng.normal(0, .015), q[1] + oz * .55), .012, 'rust', seg=3)
            if edge_rail: rail((a[0] - ox * .15, y + t, a[1] - oz * .15), (b[0] - ox * .15, y + t, b[1] - oz * .15))
    if y <= WALL_H + 1:
        ROOFS.extend([x, x + 4, z, z + 4] for x, z in area)

def downstand(p0, p1, y=DECK_Y, h=.42, w=.45): beam((p0[0], y - h / 2, p0[1]), (p1[0], y - h / 2, p1[1]), h, w, 'cast', 'cast', bevel=.02, tess=1.5)

def shoring(x0, x1, z0, z1, y1=DECK_Y):
    """Falsework bay still in place: props on cell corners, H20 beams, ply soffit."""
    box((x0 + x1) / 2, y1 - .025, (z0 + z1) / 2, x1 - x0, .024, z1 - z0, 'ply', 'ply', bevel=0, tess=1.4)
    for x in np.arange(x0 + .3, x1, .62): h20((x, y1 - .125, z0), (x, y1 - .125, z1))
    for z in range(z0, z1 + 1, 4):
        h20((x0 - .2, y1 - .325, z), (x1 + .2, y1 - .325, z))
        for x in range(x0, x1 + 1, 4):
            if any(abs(x - c[0]) < .7 and abs(z - c[1]) < .7 for c in COLS) or wall_at(x + .1, z + .1) or wall_at(x - .1, z - .1): continue
            prop_post(x, z, 0, y1 - .425); collider(x, z, .16, .16, y1)

COLS = []
def north_frame():
    area = cells(-64, 64, -36, -12) - cells(-12, 12, -36, -20) - cells(48, 64, -16, -12) - cells(4, 12, -16, -12) - cells(-24, -16, -16, -12)
    area |= cells(-64, -40, -12, 4) | cells(40, 56, -16, -4)
    area = {c for c in area if not wall_at(c[0] + 2, c[1] + 2)}
    for x in (-60, -48, -36, -24, -12, 12, 24, 36, 48, 60):
        for z in (-32, -20):
            if not wall_at(x + .4, z + .4) and not wall_at(x - .4, z + .4): COLS.append((x, z))
    COLS.extend([(-60, -8), (-44, -8), (-60, 4), (-48, 4), (-24, -12), (12, -12), (24, -12), (52, -4), (44, -4)])
    deck(area)
    for x, z in COLS:
        up = z == -32 or x in (-60,)
        column(x, z, cage=0 if up else (1.2 if rng.random() < .6 else 0))
        if up: column(x, z, DECK_Y + DECK_T, 9., .6, cage=0 if abs(x) > 12 else 1.4)
        elif (int(x), int(z)) in area or rng.random() < .7: rebar_cage(x, z, DECK_Y + DECK_T, 1.2, .6)
    for z in (-32, -20):
        for a, b in ((-64, -12), (12, 64)): downstand((a, z), (b, z))
    for x in (-60, -48, -36, -24, 24, 36, 48, 60): downstand((x, -36), (x, -20), h=.34, w=.4)
    for x in (-60, -44): downstand((x, -20), (x, 4), h=.34, w=.4)
    shoring(-56, -44, -8, 4); shoring(24, 36, -32, -20); shoring(-24, -12, -32, -20)
    # Work in progress up on the deck, read from the yard as a skyline.
    y = DECK_Y + DECK_T
    for x, z, a in ((-30, -15, 0), (30, -15, 90), (-52, -2, 0), (46, -9, 0)):
        with at(x, y, z, a): formwork_panel(0, 0, 3.6, 2.8)
    for x, z in ((-20, -18), (18, -17), (-46, 1), (52, -10)):
        with at(x, y, z, rng.uniform(0, 90)): block_stack(5, 4)
    with at(20, y, -26, 8): bag_stack()
    deck(cells(-64, -20, -36, -28) | cells(16, 44, -36, -28), 9., .3)

def crane():
    """Tower crane on the pillar at (0, 2): the landmark, its jib slewed over the yard."""
    cx, cz, top, s = 0, 2, 27., .8
    box(cx, WALL_H + .1, cz, 3.2, .7, 3.2, 'cast', 'castdark', bevel=.06, tess=1.6)
    def lattice(p0, p1, half, step, r=.07, tri=False):
        R, L = basis(p0, p1); n = max(1, round(L / step)); cs = [(1, -1), (-1, -1), (-1, 1), (1, 1)] if not tri else [(-1, -1), (-1, 1), (1.1, 0)]
        P = lambda t, k: np.array(p0, float) + R @ [t * L, cs[k][0] * half, cs[k][1] * half]
        for k in range(len(cs)): beam(P(0, k), P(1, k), r * 2, r * 2, 'paint', 'yellow', bevel=.01)
        for i in range(n):
            for k in range(len(cs)):
                j = (k + 1) % len(cs); a, b = (P(i / n, k), P((i + 1) / n, j)) if (i + k) % 2 else (P((i + 1) / n, k), P(i / n, j))
                beam(a, b, r * 1.1, r * 1.1, 'paint', 'yellow', bevel=0); beam(P(i / n, k), P(i / n, j), r, r, 'paint', 'yellow', bevel=0)
    lattice((cx, WALL_H + .8, cz), (cx, top, cz), s, 1.7)
    for k in range(int((top - 6) / .3)): tube((cx - .22, 6 + k * .3, cz + .5), (cx + .22, 6 + k * .3, cz + .5), .016, 'galv', seg=3)
    tube((cx, top, cz), (cx, top + .7, cz), 1.15, 'dark', kind='solid', seg=20, caps=True)
    with at(cx, top + .7, cz, -72):          # local +X is the jib: south, a little east
        box(0, 0, 0, 2.2, .5, 2.2, 'paint', 'yellow', bevel=.05); lattice((0, .5, 0), (0, 7.2, 0), .7, 1.6)
        with at(1.2, .3, 1.75): box(0, 0, 0, 1.9, 2.1, 1.3, 'paint', 'white', bevel=.08); box(.5, .7, 0, 1., 1.2, 1.36, 'paint', 'glass', bevel=.05)
        lattice((1, 1.4, 0), (46, 1.4, 0), .62, 1.7, .05, tri=True); lattice((-1, 1.4, 0), (-13, 1.4, 0), .7, 1.7, .055)
        for k in range(4): box(-9.4 - k * .85, -.9, 0, .75, 2.9, 1.7, 'cast', 'castdark', bevel=.05)
        for a, b in (((0, 7.6, 0), (17, 2., 0)), ((0, 7.6, 0), (33, 2., 0)), ((0, 7.6, 0), (-11.5, 2., 0))):
            for q in (-.12, .12): tube((a[0], a[1], q), (b[0], b[1], q), .03, 'dark', seg=4)
        tx = 26; box(tx, .5, 0, 1.6, .22, 1.5, 'paint', 'dark', bevel=.03)
        low = 12.2 - top - .7
        for q in (-.25, .25): tube((tx, .5, q), (tx, low + 1.6, q), .018, 'dark', seg=4)
        box(tx, low + .95, 0, .5, .7, .75, 'paint', 'yellow', bevel=.08); tube((tx, low + .95, 0), (tx, low + .5, 0), .05, 'steel', seg=8)
        # Load: a bundle of formwork beams in slings, turning over the yard.
        for ax in (-1.6, 1.6): tube((tx, low + .5, 0), (tx + ax, low - 1.4, .45), .016, 'dark', seg=4); tube((tx, low + .5, 0), (tx + ax, low - 1.4, -.45), .016, 'dark', seg=4)
        for r in range(4):
            for k in range(6): beam((tx - 2.6 + rng.normal(0, .06), low - 1.5 - r * .15, -.42 + k * .17), (tx + 2.6, low - 1.5 - r * .15, -.42 + k * .17), .14, .15, 'wood', 'beam')
        with at(20, 0, 0): sign((-3.4, .75, .66), (6.8, 0, 0), 1.2, 0, back=False); sign((3.4, .75, -.66), (-6.8, 0, 0), 1.2, 0, back=False)

def core(cx, cz, label, h1):
    """Lift core climbing out of a 12 m wall block, wearing its jump-form."""
    y = WALL_H; w = 8.
    for s in (-1, 1):
        box(cx + s * (w / 2 - .2), y, cz, .4, h1 - y, w, 'cast', 'cast', bevel=.02, tess=1.6); box(cx, y, cz + s * (w / 2 - .2), w - .8, h1 - y, .4, 'cast', 'cast', bevel=.02, tess=1.6)
    box(cx, y, cz + w / 2, 1.5, 2.4, .1, 'paint', 'dark', bevel=0); box(cx, y + 5, cz + w / 2, 1.5, 2.2, .1, 'paint', 'dark', bevel=0)
    for a in (0, 90, 180, 270):
        with at(cx, 0, cz, a):
            for k in range(3): formwork_panel(-2.7 + k * 2.7, w / 2 + .02, 2.62, 3.3, h1 - .5, braces=False)
            for x in (-3.6, -1.2, 1.2, 3.6): beam((x, h1 - 1.9, w / 2 + .05), (x, h1 - .85, w / 2 + 1.5), .1, .08, 'paint', 'redox')
            for k in range(5): beam((-w / 2 - 1.4, h1 - .8, w / 2 + .45 + k * .26), (w / 2 + 1.4, h1 - .8, w / 2 + .45 + k * .26), .05, .24, 'wood', 'timber')
            rail((-w / 2 - 1.5, h1 - .77, w / 2 + 1.6), (w / 2 + 1.5, h1 - .77, w / 2 + 1.6));
            if a in (0, 90): net((-w / 2 - 1.5, h1 - .7, w / 2 + 1.64), (w + 3, 0, 0), 2.6)
    for x in np.linspace(-3.6, 3.6, 13):
        for s in (-1, 1): tube((cx + x, h1, cz + s * 3.8), (cx + x, h1 + 4.1 + rng.normal(0, .08), cz + s * 3.8), .016, 'rust', seg=4); tube((cx + s * 3.8, h1, cz + x), (cx + s * 3.8, h1 + 4.1 + rng.normal(0, .08), cz + x), .016, 'rust', seg=4)
    s = 1 if cx < 0 else -1
    sign((cx - 2.4, 2.1, cz + 6.05), (4.8, 0, 0), 2.4, label)
    # Shutter leaning on the foot of the block, scaffold on the lane side.
    with at(cx + s * 6.72, 0, cz, 90 * s): scaffold(-4.8, 4.8, 0, 8, face=1)

def long_block(cx):
    """8 x 28 m wall block raised one storey in blockwork, scaffolded on the yard side."""
    s = 1 if cx < 0 else -1; z0, z1 = 24, 52; y = WALL_H; face = cx + s * 3.85
    for a, b in ((z0, z0 + 3), (z0 + 6, z0 + 11), (z0 + 14, z0 + 20), (z0 + 23, z1)): box(face, y, (a + b) / 2, .3, 4., b - a, 'block', 'block', bevel=.01, tess=1.6)
    for a in (z0 + 3, z0 + 11, z0 + 20): box(face, y, a + 1.5, .3, 1., 3, 'block', 'block', bevel=.01, tess=1.5); box(face, y + 3.3, a + 1.5, .34, .7, 3.4, 'cast', 'cast', bevel=.02, tess=1.5)
    for z in (z0 + .3, z1 - .3): box(cx, y, z, 7.4, 3.0 if z > 40 else 4, .3, 'block', 'block', bevel=.01, tess=1.6)
    for z in range(z0, z1 + 1, 7): column(cx - s * 3.6, min(z1 - .4, z + .4), y, 9., .5, cage=1.2)
    box(cx, 9., (z0 + z1) / 2 - 4, 8, .3, 20, 'cast', 'cast', bevel=0, tess=2)
    rail((face, 9.3, z0 + .2), (face, 9.3, z1 - 8.2))
    with at(cx + s * 4.72, 0, 38, 90 * s): scaffold(-12, 12, 0, 8, face=1)
    with at(cx, 9.3, 34, 20): block_stack(5, 5)

def west_gallery():
    area = cells(-64, -56, 20, 56); deck(area)
    for z in (24, 36, 48): column(-60, z, cage=1.2); COLS.append((-60, z)); downstand((-64, z), (-56, z))
    downstand((-60, 20), (-60, 56), h=.34, w=.4)

def south_east_frame():
    area = cells(40, 64, 72, 108) - cells(40, 48, 72, 80) - cells(40, 44, 100, 108); deck(area)
    new = [(x, z) for x in (44, 56) for z in (80, 92, 104) if (x, z) != (44, 104)] + [(60, 72 + 4), (48, 104)]
    for x, z in new: COLS.append((x, z)); column(x, z, cage=1.3)
    for z in (80, 92, 104): downstand((44 if z < 100 else 48, z), (64, z))
    for x in (44, 56): downstand((x, 80), (x, 100 if x == 44 else 108), h=.34, w=.4)
    shoring(48, 60, 80, 92)
    with at(52, DECK_Y + DECK_T, 76.5, 180): formwork_panel(0, 0, 4.8, 2.8)
    with at(60, DECK_Y + DECK_T, 98, 30): block_stack(5, 3)

def steel_frame(cx, cz):
    """Red-oxide steelwork standing on a 12 m block: three light storeys."""
    y0 = WALL_H + .1; H = (4., 7.6, 11.2)
    def ibeam(a, b, h=.34, w=.22):
        r, _ = basis(a, b); u = r[:, 1]; a, b = np.array(a, float), np.array(b, float)
        for q in (-1, 1): beam(a + u * q * (h / 2 - .015), b + u * q * (h / 2 - .015), .03, w, 'paint', 'redox', bevel=0)
        beam(a, b, h - .05, .025, 'paint', 'redox', bevel=0)
    P = [-5., 0, 5.]
    for x in P:
        for z in P:
            t = H[2] + .6 if x < 4 else H[1] + 1.2
            ibeam((cx + x, y0, cz + z), (cx + x, y0 + t, cz + z), .3, .3); box(cx + x, y0, cz + z, .55, .04, .55, 'paint', 'galv', bevel=.006)
    for l, h in enumerate(H):
        for q in P:
            ibeam((cx - 5, y0 + h, cz + q), (cx + (5 if l < 2 else 0), y0 + h, cz + q));
            if l < 2 or q < 4: ibeam((cx + q, y0 + h, cz - 5), (cx + q, y0 + h, cz + 5))
    for a, b in (((-5, 0), (0, 4)), ((0, 0), (-5, 4)), ((-5, 4), (0, 7.6)), ((0, 4), (-5, 7.6))): beam((cx + a[0], y0 + a[1], cz + 5.12), (cx + b[0], y0 + b[1], cz + 5.12), .09, .04, 'paint', 'redox')
    for k in range(20): box(cx - 4.75 + k * .5, y0 + H[0] + .17, cz, .44, .05, 10, 'paint', 'galv', bevel=.012)
    for k in range(10): box(cx - 4.75 + k * .5, y0 + H[1] + .17, cz - 2.5, .44, .05, 5, 'paint', 'galv', bevel=.012)
    rail((cx - 5, y0 + H[0] + .22, cz + 5), (cx + 5, y0 + H[0] + .22, cz + 5)); rail((cx + 5, y0 + H[0] + .22, cz - 5), (cx + 5, y0 + H[0] + .22, cz + 5))

def site_office(cx, cz):
    y = WALL_H + .1
    with at(cx, y, cz + 3.4): cabin(solid=False)
    with at(cx, y, cz + .7): cabin('white', door=False, solid=False)
    with at(cx - .4, y + 2.62, cz + 3.2): cabin('white', solid=False)
    with at(cx, 0, cz):
        for k in range(12): box(4.2 - .0, y + .2 + k * .24, 5 - k * .3, 1., .04, .28, 'paint', 'galv', bevel=.004)
        for s in (3.7, 4.7): beam((s, y, 5.2), (s, y + 2.9, 1.6), .16, .04, 'paint', 'steel'); tube((s, y + 1., 5.2), (s, y + 3.9, 1.6), .022, 'yellow', seg=5)
        sign((-2.6, y + 5.35, 4.4), (4.6, 0, 0), 1.6, 6)
    sign((cx - 3.5, y + 3.2, cz + 2.2), (0, 0, 2.), 1., 6)
    with at(cx - 4, y, cz - 4): block_stack(5)
    for x in (-1.5, 1.5): floodlight(cx + x, y + 5.3, cz + 4.5, 1.2)

def wall_pour(cx, cz):
    """Island mid-pour: rebar mats waiting between two rows of shutters."""
    y = WALL_H + .1
    for s in (-1, 1):
        for k in range(4):
            if s > 0 and k == 2: continue
            with at(cx - 4.5 + k * 3, y, cz + s * 3, 0 if s > 0 else 180): formwork_panel(0, .22, 2.92, 3.4)
    for k in range(34): x = cx - 5.4 + k * .33; tube((x, y, cz), (x, y + 4.4 + rng.normal(0, .07), cz), .016, 'rust', seg=4); tube((x, y, cz + .5), (x, y + 4.4 + rng.normal(0, .07), cz + .5), .016, 'rust', seg=4)
    for k in range(13):
        for d in (0, .5): tube((cx - 5.5, y + .2 + k * .33, cz + d), (cx + 5.6, y + .2 + k * .33, cz + d), .013, 'rust', seg=4)

def hoist(cx, cz):
    """Material hoist and rubbish chute on the south-east block."""
    y = WALL_H + .1; box(cx, y, cz, 9, .3, 9, 'cast', 'cast', bevel=.02, tess=2)
    for s in (-1, 1):
        for q in (-1, 1): column(cx + s * 4, cz + q * 4, y + .3, y + 4.2, .5, cage=1.4 if s > 0 else 0)
    box(cx, y + 4.2, cz, 9, .3, 9, 'cast', 'cast', bevel=0, tess=2); rail((cx - 4.4, y + 4.5, cz - 4.4), (cx + 4.4, y + 4.5, cz - 4.4)); rail((cx - 4.4, y + 4.5, cz - 4.4), (cx - 4.4, y + 4.5, cz + 4.4))
    for k in range(9): tube((cx - 6.75, 1.9 + k * .88, cz - 1), (cx - 6.75, 2.85 + k * .88, cz - 1), .27, 'yellow' if k % 3 else 'orange', kind='solid', seg=14, r1=.4)
    beam((cx - 6.75, y + 4.6, cz - 1), (cx - 4, y + 4.6, cz - 1), .1, .6, 'paint', 'steel')

def ring():
    """Upper storeys standing on the 4 m boundary walls. They close the horizon."""
    def run(length, place, storeys, seed):
        """place(u) -> frame at distance u along the wall, local +z facing the yard."""
        r = np.random.default_rng(seed); bay = 8.; n = int(length // bay)
        for i in range(n + 1):
            lv = max(storeys(min(i, n - 1)), storeys(max(0, i - 1)))
            with place(i * bay):
                for l in range(lv): box(0, WALL_H + .1 + l * 4, 0, .6, 3.75, .6, 'cast', 'cast', bevel=.03, tess=2)
                rebar_cage(0, 0, WALL_H + .1 + lv * 4, 1.3, .55, ties=False)
        for i in range(n):
            lv = storeys(i)
            with place(i * bay + bay / 2):
                for l in range(lv):
                    y = WALL_H + .1 + l * 4; over = 1. if l + 1 < lv else .4
                    box(0, y + 3.72, .2 + over / 2, bay, .28, 4.2 + over, 'cast', 'cast', bevel=0, tess=2.1)
                    zf = 2.2 + over; pick = r.random()
                    if pick < .34:      # blockwork infill with a window hole
                        for a, w, b, h in ((-2.8, 1.9, 0, 3.72), (2.8, 1.9, 0, 3.72), (0, 3.7, 0, 1.), (0, 3.7, 2.9, .82)): box(a, y + b, .3, w, h, .2, 'block', 'block', bevel=0, tess=2)
                    elif pick < .52:
                        for a in (-2.7, 0, 2.7): box(a, y, .3, 2.6, 3.72, .03, 'ply', 'ply', bevel=0, tess=2)
                        for a in (-3.6, -1.2, 1.2, 3.6): beam((a, y, .4), (a, y + 3.72, .4), .1, .1, 'wood', 'timber')
                    elif pick < .72: net((-bay / 2, y - .1, zf + .06), (bay, 0, 0), 3.95)
                    if l > 0 and pick >= .3: rail((-bay / 2, y, 2.6), (bay / 2, y, 2.6), toe=False)
                    if pick > .8:
                        for a in (-2, 0, 2): prop_post(a, 1.2, y, y + 3.72)
                    elif pick > .74:
                        with at(1, y, .6, 15): block_stack(5, 3)
    hw = [3, 3, 2, 2, 1, 1, 2, 2, 2, 1, 1, 2, 2, 1, 1, 1, 1, 0, 0]; he = [3, 2, 2, 1, 1, 0, 1, 1, 2, 2, 1, 1, 1, 2, 2, 1, 1, 0, 0]
    run(152, lambda u: at(-66, 0, -38 + u, 90), lambda i: hw[i], 3)
    run(152, lambda u: at(66, 0, -38 + u, -90), lambda i: he[i], 8)
    hn = [3, 3, 3, 2, 2, 1, 1, 1, 1, 1, 2, 2, 3, 3, 3, 2]
    run(128, lambda u: at(-64 + u, 0, -38, 0), lambda i: hn[i], 5)

def gates():
    """Steel gantries over the three street exits, plus hoarding dressing."""
    for ex in (-44, 0, 44):
        for s in (-1, 1): beam((ex + s * 4.25, WALL_H, 118), (ex + s * 4.25, 9.4, 118), .4, .4, 'paint', 'yellow', bevel=.03)
        for y in (7., 9.3): beam((ex - 4.6, y, 118), (ex + 4.6, y, 118), .3, .3, 'paint', 'yellow', bevel=.03)
        sign((ex + 3.9, 7.2, 117.75), (-7.8, 0, 0), 1.95, 3); sign((ex - 3.9, 7.2, 118.25), (7.8, 0, 0), 1.95, 0)
        for x in (-3, 3): floodlight(ex + x, 9.5, 118.1, 1.2)
        for s in (-1, 1):
            with at(ex + s * 5.9, 0, 113.2, 90): jersey(1)
        for k in range(3): cone(ex - 4.6, 110.4 - k * 1.5); cone(ex + 4.6, 110.4 - k * 1.5)

def lamps():
    """Festoon lighting: emissive bulbs only, never real lights."""
    def run(a, b, n):
        a, b = np.array(a, float), np.array(b, float); prev = a
        for k in range(1, n * 4 + 1):
            t = k / (n * 4); q = a + (b - a) * t; q[1] -= .32 * (1 - (2 * ((t * n) % 1) - 1) ** 2) if k % 4 else 0
            tube(prev, q, .011, 'rubber', seg=3); prev = q
            if k % 4 == 2:
                LAMPS.append(q - [0, .22, 0])
                tube(q, q - [0, .1, 0], .03, 'dark', seg=6); tube(q - [0, .1, 0], q - [0, .24, 0], .05, 'lamp', 'lamp', seg=8, caps=True, r1=.035)
    for z in (-32.4, -20.4): run((-62, 4.5, z), (-13, 4.5, z), 10); run((13, 4.5, z), (62, 4.5, z), 10)
    run((-60.4, 4.55, 21), (-60.4, 4.55, 55), 7); run((55.6, 4.55, 74), (55.6, 4.55, 107), 7); run((-60.4, 4.55, -18), (-60.4, 4.55, 3), 5)

def props():
    """Ground cover. (x, z, yaw, builder); lanes keep at least one 4 m cell clear."""
    P = lambda x, z, yaw, f, *a, **k: placed(x, z, yaw, f, a, k)
    def placed(x, z, yaw, f, a, k):
        with at(x, 0, z, yaw): f(*a, **k)
    # North hall, under the deck
    P(-30, -26, 0, blocks, 3, 1); P(-26, -23.2, 90, half_wall, 3.6, 1.25); P(30, -26, 0, timber); P(20, -24, 90, blocks, 2, 2)
    P(-54, -25, 90, timber); P(-41, -28, 0, generator); P(54, -26, 0, pipes, 4.8, .55); P(42, -20, 90, jersey, 1); P(-7, -28, 0, cement); P(6, -30, 0, drum)
    P(-17, -9, 0, jersey, 2); P(17, -9, 0, jersey, 2); P(58, -14, 90, blocks, 2, 1); P(-54, -14, 0, cement); P(-18, -35.2, 0, fence, 3)
    P(-51, 9, 0, half_wall, 5., 1.5); P(52, 6, 0, skip)
    # Yard: plant and stockpiles around the crane's drop zone
    P(-24, 11, 0, pipes); P(-15, 14.5, 90, jersey, 1); P(24, 12, 90, timber); P(29, 15, 0, blocks, 2, 2, True); P(17, 11, 0, half_wall, 4., 1.25, False)
    P(-34, 22, 20, excavator_square); P(-37, 32, 0, sand); P(-30, 36.5, 0, sand, 1.8, 1.5, 1., 'gravel', 7); P(-26, 29, 0, mixer)
    P(35, 26, 0, rebar_bundle); P(38, 33, 90, blocks, 2, 1, True); P(27, 37, 0, drum); P(-9, 33, 0, jersey, 2); P(10, 38, 0, blocks, 3, 1); P(12, 27, 90, half_wall, 4., 1.4)
    P(-3, 47, 0, half_wall, 5.6, 1.5); P(-24, 51, 0, blocks, 3, 1); P(-29.5, 54.5, 90, timber, 4.2, 7); P(24, 51, 0, jersey, 2); P(30, 54, 90, pipes, 4.2, .5)
    P(-18, 38.4, 0, light_tower); P(39, 46, 0, generator, 'yellow'); P(-39, 45, 0, cement)
    # South: material stores and the site compound
    P(-42, 62, 90, cabin_ground); P(-54, 66, 0, blocks, 3, 1); P(-58, 78, 90, rebar_bundle); P(-46, 78, 0, timber); P(-3, 64, 90, pipes, 4.8, .55); P(3.5, 72, 0, half_wall, 4.4, 1.25)
    P(-14, 80, 0, jersey, 2); P(14, 81, 0, blocks, 2, 2); P(0, 88, 0, sand, 2.4, 2., 1.2, 'sand', 3); P(34, 66, 0, skip, 'blue'); P(42, 66, 90, portaloo); P(42, 68, 90, portaloo, 'green'); P(56, 66, 0, half_wall, 5., 1.5)
    P(-16, 100, 0, blocks, 3, 1); P(-10.5, 103, 90, half_wall, 4., 1.4); P(16, 100, 0, jersey, 2); P(21, 103.5, 90, timber); P(-52, 96, 0, skip); P(-40, 100, 0, drum); P(-58, 106, 90, blocks, 2, 1)
    P(54, 97, 0, cement); P(52, 85, 90, blocks, 2, 1); P(22.6, 89, 0, skip, 'blue_chute'); P(34, 106, 0, generator); P(-30, 106, 90, jersey, 1); P(-28, 74, 0, half_wall, 5., 1.4); P(28, 76, 90, jersey, 1)
    # Dressing with no collider: flat, or too small to matter
    for x, z, a in ((-6, 12, 10), (9, 18, -20), (-20, 24, 80), (18, 58, 5), (-10, 56, 40), (44, 18, 0), (-44, 20, 15), (6, 94, 60), (-36, 70, 0), (38, 100, 90), (0, -8, 0), (-34, -30, 0), (34, -34, 90)):
        with at(x, 0, z, a): ply_sheets(int(rng.integers(2, 5)))
    for x, z, a in ((20, 24, 0), (-12, 66 - 40, 90), (8, 54, 12), (-46, 36, 90), (46, 60, 0), (-48, 88, 0), (52, -30, 0), (10, 108, 0)):
        with at(x, 0, z, a): mesh_mat(); mesh_mat(y=.07) if a else None
    for x, z in ((-8, 8), (8, 8), (-8, 16), (8, 16), (4, 44), (-6, 43.6), (-30, 58), (31, 60), (-20, 106), (24, 108), (40, 14), (-42, 14)): cone(x, z)
    for x, z, c in ((-40.4, -26.6, 'blue'), (-39.8, -26.9, 'rust'), (38.6, 47.4, 'blue'), (39.3, 47.6, 'green'), (33, 107.2, 'rust'), (-24.4, 30.4, 'blue')): barrel(x, z, c)
    for x, z, a in ((-27.4, 31.4, 40), (0, 45.8, 160), (3, 90.8, 70), (19, 13, 200)):
        with at(x, 0, z, a): barrow()
    for x, z, rx, rz, q in ((-36.5, 33.5, 5.5, 4, 11), (0, 89, 4.6, 4, 12), (18, 34, 3, 2, 13), (-12, 92, 2.6, 3, 14), (44, 58, 3.4, 2.4, 15), (-50, 70, 3, 4, 16)): heap(x, z, rx, rz, .05, 'sand' if q % 2 else 'gravel', seed=q)
    cable([(-41, -27), (-41.6, -22), (-39, -16), (-42, -10)]); cable([(39, 45), (36, 42), (37, 36), (31, 30), (24, 31)]); cable([(-18, 37), (-16, 33), (-19, 28), (-25, 28)]); cable([(34, 105), (29, 103), (28, 98)])
    # Shutters and ladders against real wall faces
    for x, z, a in ((-6.5, -15.9, 0), (-2.6, -15.9, 0), (6.5, -20.1, 180), (-18, 59.9, 180), (18, 72.1, 0), (-30, 96.1, 0), (30, 83.9, 180), (-63.9, 86, 90), (-63.9, 90, 90), (63.9, 30, -90), (63.9, 64, -90)):
        with at(x, 0, z, a): formwork_panel(0, .03, 3.8, 3.4); collider(0, .85, 3.9, 1.7, 3.4)
    sign((1.2, 1.5, -15.93), (6.4, 0, 0), 3.2, 1); sign((-3.6, 2.1, 4.03), (3.4, 0, 0), 1.7, 2); sign((15.9, 1.9, 59.95), (-4.4, 0, 0), 2.2, 9) ; sign((-15.6, 1.9, 72.05), (4.4, 0, 0), 2.2, 10)
    sign((63.95, 1.6, 12), (0, 0, 4.4), 2.2, 11); sign((-63.95, 1.6, 66), (0, 0, -4.4), 2.2, 12); sign((-26, 1.8, 96.04), (-3.6, 0, 0)[::1], 1.8, 13) if False else None

def starters():
    """The next bays of the frame: kickers with starter bars, some already shuttered.
    They give the open yard a rhythm and waist-high to full cover at a steady spacing."""
    k = 0
    for z in (20, 44, 56, 76, 84, 108):
        for x in (-40, -24, -8, 8, 24, 40):
            if wall_at(x - .5, z - .5) or wall_at(x + .5, z + .5) or wall_at(x - .5, z + .5) or wall_at(x + .5, z - .5): continue
            if any(x + 1.7 > c[0] and x - 1.7 < c[1] and z + 1.7 > c[2] and z - 1.7 < c[3] for c in COLLIDERS) or math.hypot(x, z - 24) < 10: continue
            k += 1
            with at(x, 0, z):
                if k % 3 == 1:      # column shutter: four ply faces, steel yokes, two raking props
                    for a in (0, 90, 180, 270):
                        with at(0, 0, 0, a):
                            box(0, .02, .39, .8, 3.9, .021, 'ply', 'ply', bevel=.002, tess=1.3)
                            for q in (-.3, 0, .3): beam((q, .02, .45), (q, 3.92, .45), .1, .07, 'wood', 'beam', bevel=.004)
                            for h in (.4, 1.2, 2.1, 3.1): beam((-.62, h, .53), (.62, h, .53), .1, .06, 'paint', 'redox')
                    for a in (20, 110):
                        with at(0, 0, 0, a - 20): tube((0, 2.9, .5), (0, .06, 1.75), .036, 'galv', seg=7); box(0, 0, 1.78, .24, .03, .3, 'paint', 'galv', bevel=.004)
                    rebar_cage(0, 0, 3.9, 1.1, .6); collider(0, 0, 1.15, 1.15, 3.95)
                else:
                    box(0, 0, 0, .74, .16, .74, 'cast', 'cast', bevel=.02); h = 1.25 if k % 2 else 3.2; rebar_cage(0, 0, .16, h, .64, 4)
                    if h < 2:
                        for i in range(4):
                            for j in range(4):
                                if 0 < i < 3 and 0 < j < 3: continue
                                tube((-.26 + i * .1733, .16 + h * .97, -.26 + j * .1733), (-.26 + i * .1733, .16 + h * .97 + .09, -.26 + j * .1733), .032, 'orange', seg=6, caps=True)
                    collider(0, 0, .7, .7, h + .1)

def excavator_square():
    # Colliders are axis aligned, so register the body square and turn only the model.
    global COLLIDERS
    keep = len(COLLIDERS); excavator(); del COLLIDERS[keep:]
    m = FRAME[-1][:3, 3]; COLLIDERS.append([m[0] - 1.45, m[0] + 1.45, m[2] - 1.35, m[2] + 1.35, 0, 2.35]); COLLIDERS.append([m[0] + 1.45, m[0] + 3.1, m[2] - 1.5, m[2] - .5, 0, 1.2])

def cabin_ground(): cabin('white')

_skip = skip
def skip(col='yellow'):
    _skip('blue' if col == 'blue_chute' else col)

# ── checks, bake, export ────────────────────────────────────────────────────
def check():
    """Every open cell centre must be clear or at least connected for a 0.92 m enemy."""
    R = .92; hit = lambda x, z: any(x + R > c[0] and x - R < c[1] and z + R > c[2] and z - R < c[3] and c[4] < 1.65 and c[5] > .1 for c in COLLIDERS)
    open_ = {(mx, my) for my in range(MH) for mx in range(MW) if MAP[my][mx] != '#'}
    pos = lambda c: (X0 + (c[0] + .5) * CELL, Z0 + (c[1] + .5) * CELL)
    blocked = {c for c in open_ if hit(*pos(c))}; free = open_ - blocked
    seen, q = {(17, 17)}, deque([(17, 17)]); assert (17, 17) in free, 'spawn blocked'
    while q:
        a, b = q.popleft()
        for n in ((a + 1, b), (a - 1, b), (a, b + 1), (a, b - 1)):
            if n in free and n not in seen: seen.add(n); q.append(n)
    cut = free - seen
    for y in range(MH): print(''.join('#' if MAP[y][x] == '#' else 'x' if (x, y) in blocked else '!' if (x, y) in cut else '.' for x in range(MW)))
    print(f'{len(COLLIDERS)} colliders, {len(blocked)}/{len(open_)} cell centres covered, {len(cut)} cut off')
    inside = [c for c in COLLIDERS if wall_at((c[0] + c[1]) / 2, (c[2] + c[3]) / 2) and c[4] < 1]
    assert not cut, 'cells cut off'; assert not inside, inside
    # Fixed spawn cells (chooseWavePlayerSpot, late enemy arrivals).
    assert not blocked & {(1, 1), (MW - 2, MH - 2), (1, MH - 2), (MW - 2, 1), (17, 1)}, 'spawn cell blocked'
    for x, z, r in ((3, 30, 2.), (0, 22, 4.)): assert not any(x + r > c[0] and x - r < c[1] and z + r > c[2] and z - r < c[3] for c in COLLIDERS), (x, z)

SKIN = .005
def separate():
    """Parts laid against each other can end up with two faces in exactly the same place, and the picture then
    flickers between them. Find those faces and lift the smaller one SKIN off the larger."""
    from embreex import rtcore_scene as rt
    from embreex.mesh_construction import TriangleMesh
    pick = np.random.default_rng(7)
    for turn in range(16):
        T, own, where = [], [], []
        for b in (b for k, b in BUFS.items() if k.split('.')[0] not in ('net', 'lamp')):
            base = 0
            for j, (p, i) in enumerate(zip(b.p, b.i)): T.append(p[i - base]); own += [len(where)] * len(i); where.append((b, j, i - base)); base += len(p)
        T, own = np.concatenate(T), np.array(own); first = np.r_[0, np.cumsum([len(w[2]) for w in where])]
        g = np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]); size = np.linalg.norm(g, axis=1) / 2; n = g / np.maximum(size * 2, 1e-12)[:, None]
        # A face is every triangle of one part that lies in one plane.
        key = np.column_stack([own, np.round(n * 200), np.round((T[:, 0] * n).sum(1) * 2000)]).astype(np.int64)
        face = np.unique(key, axis=0, return_inverse=True)[1].ravel(); area = np.bincount(face, size)
        t = np.repeat(np.arange(len(T)), np.clip((size * 150).astype(int), 1, 400) * (size > 1e-5)); r = np.sort(pick.random((len(t), 2)), 1)
        w = np.column_stack([r[:, 0], r[:, 1] - r[:, 0], 1 - r[:, 1]]) * .94 + .02; q = (T[t] * w[:, :, None]).sum(1)
        scene = rt.EmbreeScene(); TriangleMesh(scene, T.astype(np.float32)); h = .0015
        hit = scene.run((q + n[t] * h).astype(np.float32), (-n[t]).astype(np.float32), dists=np.full(len(t), h * 2, np.float32), output=1)['primID']
        ok = (hit >= 0) & (own[hit] != own[t]) & ((n[hit] * n[t]).sum(1) > .9995)
        pairs = np.unique(np.column_stack([face[t[ok]], face[hit[ok]]]), axis=0); print(f'{len(pairs)} pairs of faces in the same place')
        if not len(pairs): return
        meets = {}
        for a, c in pairs.tolist(): meets.setdefault(a, set()).add(c); meets.setdefault(c, set()).add(a)
        level = {}
        for f in sorted(meets, key=lambda f: -area[f]):
            taken = {level[o] for o in meets[f] if o in level}; level[f] = next(k for k in range(99) if k not in taken)
        order = np.argsort(face, kind='stable'); start = np.searchsorted(face[order], np.arange(len(area) + 1))
        for f, k in level.items():
            if not k: continue
            tri = order[start[f]:start[f + 1]]; b, j, i = where[own[tri[0]]]
            b.p[j] = b.p[j].copy(); b.p[j][np.unique(i[tri - first[own[tri[0]]]])] += n[tri[0]] * SKIN * k

SCENE = None
def init_scene(tris):
    global SCENE
    from embreex import rtcore_scene as rt
    from embreex.mesh_construction import TriangleMesh
    SCENE = rt.EmbreeScene(); TriangleMesh(SCENE, tris)

def visibility(job):
    """Cosine-weighted sky visibility plus one cheap bounce, 0..1."""
    p, n, rays, seed = job; r = np.random.default_rng(seed); m = len(p)
    t = np.where(np.abs(n[:, [1]]) < .9, [[0, 1., 0]], [[1., 0, 0]]); t = np.cross(n, t); t /= np.linalg.norm(t, axis=1, keepdims=True); b = np.cross(n, t)
    acc = np.zeros(m); near = np.ones(m, bool)
    for k in range(rays):
        u1 = (k + r.random(m)) / rays; u2 = r.random(m) * 2 * math.pi; s = np.sqrt(u1)
        d = t * (s * np.cos(u2))[:, None] + b * (s * np.sin(u2))[:, None] + n * np.sqrt(1 - u1)[:, None]
        dist = SCENE.run((p + n * .015).astype(np.float32), d.astype(np.float32), query='DISTANCE'); hit = dist < 1e6; near &= dist < .12
        # Escaped rays see sky above the horizon and sunlit ground below it.
        acc += np.where(hit, np.where((d[:, 1] < 0) & (dist > 1), .34, .15), np.where(d[:, 1] > 0, 1., .45))
    return np.where(near, -1., acc / rays)    # -1: sealed in between touching parts

def lamplight(job):
    """Shadowed irradiance of the festoon bulbs on the slab, about 1 right under one."""
    p, lamps = job; acc = np.zeros(len(p)); q = p + [0, .03, 0]
    for l in lamps:
        d = l - q; r2 = (d ** 2).sum(1); near = np.flatnonzero(r2 < 170)
        if not len(near): continue
        dist = np.sqrt(r2[near]); dirs = d[near] / dist[:, None]
        clear = SCENE.run(q[near].astype(np.float32), dirs.astype(np.float32), query='DISTANCE') > dist - .3
        acc[near] += clear * dirs[:, 1] ** 2 * 17 / r2[near] * (1 - r2[near] / 170) ** 2
    return acc

def bake():
    from multiprocessing import get_context
    tris = [np.concatenate(b.p)[np.concatenate(b.i)] for k, b in BUFS.items() if k.split('.')[0] not in ('net', 'lamp')]
    def slab(x0, x1, y0, y1, z0, z1):
        v = np.array([[x, y, z] for x in (x0, x1) for y in (y0, y1) for z in (z0, z1)], float)
        return v[[[0, 1, 3], [0, 3, 2], [4, 6, 7], [4, 7, 5], [0, 4, 5], [0, 5, 1], [2, 3, 7], [2, 7, 6], [0, 2, 6], [0, 6, 4], [1, 5, 7], [1, 7, 3]]]
    for y in range(MH):
        for x in range(MW):
            if MAP[y][x] == '#': tris.append(slab(X0 + x * 4, X0 + x * 4 + 4, 0, WALL_H, Z0 + y * 4, Z0 + y * 4 + 4))
    tris.append(np.array([[[-300, 0, -300], [-300, 0, 400], [300, 0, 400]], [[-300, 0, -300], [300, 0, 400], [300, 0, -300]]], float))
    tris = np.concatenate(tris).astype(np.float32); print('occluder triangles', len(tris))
    ppm = 4; W, H = int(MW * CELL * ppm), int(MH * CELL * ppm)
    fx, fz = np.meshgrid(X0 + (np.arange(W) + .5) / ppm, Z0 + (np.arange(H) + .5) / ppm); fp = np.column_stack([fx.ravel(), np.full(W * H, .02), fz.ravel()])
    jobs = []; owners = []; step = 60000; rays = 24 if '--draft' in sys.argv else 64
    for k, b in BUFS.items():
        p, n = np.concatenate(b.mid), np.concatenate(b.n)
        for s in range(0, len(p), step): jobs.append((p[s:s + step], n[s:s + step], rays, len(jobs))); owners.append(k)
    for s in range(0, len(fp), step): jobs.append((fp[s:s + step], np.tile([0., 1, 0], (len(fp[s:s + step]), 1)), rays, len(jobs))); owners.append('floor')
    with get_context('fork').Pool(4, init_scene, (tris,)) as pool: res = pool.map(visibility, jobs, 1); glow = np.concatenate(pool.map(lamplight, [(fp[s:s + step], LAMPS) for s in range(0, len(fp), step)], 1)).reshape(H, W)
    out = {}
    for o, v in zip(owners, res): out.setdefault(o, []).append(v)
    out = {k: np.concatenate(v) for k, v in out.items()}
    floor = out.pop('floor').reshape(H, W)
    from PIL import ImageFilter
    # R = sky, G = lamps (half scale).
    layers = [Image.fromarray((np.clip(v, 0, 1) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.1)) for v in (floor, glow / 2, glow * 0)]; Image.merge('RGB', layers).save(OUT / 'interior-sky.png', optimize=True)
    return out

def export(ao):
    blob, views, acc, meshes, nodes = bytearray(), [], [], [], []
    def put(a, comp, typ, target, norm=False, mm=False):
        while len(blob) % 4: blob.append(0)
        views.append(dict(buffer=0, byteOffset=len(blob), byteLength=a.nbytes, target=target)); blob.extend(a.tobytes())
        d = dict(bufferView=len(views) - 1, componentType=comp, count=len(a) if typ != 'SCALAR' else a.size, type=typ)
        if norm: d['normalized'] = True
        if mm: d.update(min=a.min(0).tolist(), max=a.max(0).tolist())
        acc.append(d); return len(acc) - 1
    total = kept = 0
    for k, b in sorted(BUFS.items()):
        p, n, uv, c, i = (np.concatenate(v) for v in (b.p, b.n, b.uv, b.c, b.i)); total += len(i)
        # A sealed corner of a visible face borrows its neighbours' light instead of going black.
        light = ao[k].copy(); vis = light[i]; best = np.repeat(vis.max(1, keepdims=True), 3, 1); np.maximum.at(light, i[vis < 0], best[vis < 0])
        rgba = np.column_stack([np.clip(c, 0, 1), np.clip(light, 0, 1)])
        # Drop faces buried between stacked parts: every ray stops within 12 cm.
        i = i[(ao[k][i] >= 0).any(1)] if k.split('.')[0] in ('block', 'wood', 'paint', 'cast', 'ply') else i
        used, i = np.unique(i, return_inverse=True); i = i.reshape(-1, 3); p, n, uv, rgba = p[used], n[used], uv[used], rgba[used]; kept += len(i)
        prim = dict(attributes=dict(POSITION=put(p.astype('<f4'), 5126, 'VEC3', 34962, mm=True), NORMAL=put(n.astype('<f4'), 5126, 'VEC3', 34962),
                                    TEXCOORD_0=put(uv.astype('<f4'), 5126, 'VEC2', 34962), COLOR_0=put(np.round(rgba * 65535).astype('<u2'), 5123, 'VEC4', 34962, True)),
                    indices=put(i.astype('<u4').ravel(), 5125, 'SCALAR', 34963), mode=4)
        name = k.replace('.', '_')
        meshes.append(dict(name=name, primitives=[prim])); nodes.append(dict(name=name, mesh=len(meshes) - 1))
        print(f'{k:16s} {len(p):7d} verts {len(i):7d} tris')
    extras = dict(colliders=COLLIDERS, roofs=ROOFS, roofY=DECK_Y)
    doc = dict(asset=dict(version='2.0', generator='build-interior-set.py'), scene=0, scenes=[dict(nodes=list(range(len(nodes))), extras=extras)], nodes=nodes, meshes=meshes,
               accessors=acc, bufferViews=views, buffers=[dict(byteLength=len(blob))])
    js = json.dumps(doc, separators=(',', ':')).encode(); js += b' ' * (-len(js) % 4); blob.extend(b'\0' * (-len(blob) % 4))
    with open(OUT / 'interior-set.glb', 'wb') as f:
        f.write(struct.pack('<4sII', b'glTF', 2, 28 + len(js) + len(blob)) + struct.pack('<I4s', len(js), b'JSON') + js + struct.pack('<I4s', len(blob), b'BIN\0') + blob)
    print(f'{kept} of {total} triangles kept, {len(meshes)} meshes')

if __name__ == '__main__':
    north_frame(); crane(); core(-34, -6, 4, 14.); core(34, -6, 5, 11.); long_block(-52); long_block(52); west_gallery(); south_east_frame()
    wall_pour(-18, 66); site_office(18, 66); steel_frame(-30, 90); hoist(30, 90); ring(); gates(); lamps(); props(); starters()
    for x in (-18, 18): rebar_cage(x, 42, WALL_H, 3.2, 2.2, 5)
    check()
    separate()
    if '--check' not in sys.argv: export(bake())
