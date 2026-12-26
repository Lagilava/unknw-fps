#!/usr/bin/env python3
"""Step 2 of the street light bake: assets/world/street-light.bin.

    pip install numpy embreex
    node src/tests/static-server.cjs &
    node src/scripts/export-street.cjs /tmp/street          # step 1: the geometry
    python3 src/scripts/bake-street-light.py /tmp/street    # step 2: this, about a minute

Run both again whenever the street's buildings, the site or its floodlights move. Three volumes of light come out,
read by modules/street_light.ts (which holds the same numbers in GRID):
  sky    how much open sky reaches a spot, and from where, with the light walls pass on
  lamp   shop windows, rooms and signs after dark, and the site's floodlights with their shadows
  sun    sunlight coming back off the walls and road, one volume per wave (its sun stands elsewhere)
Each spot keeps an average and a direction, so a wall facing away from the light stays dark.
"""
import gzip, json, sys
from multiprocessing import get_context
import numpy as np

X0, Z0, W, D, CELL = -76., -44., 304, 556, .5   # metres; the fine grid: the building site and the street
LAYERS, YA, YB, Y0 = 26, 3.16, .105, .12        # layer i sits at YA * (exp(YB * i) - 1) + Y0
COARSE = 3                                      # the sun volumes are this much coarser across, half as tall
SRC = sys.argv[1] if len(sys.argv) > 1 else '/tmp/street'
OUT = sys.argv[2] if len(sys.argv) > 2 else 'assets/world/street-light.bin'
RAYS = int(sys.argv[3]) if len(sys.argv) > 3 else 192   # 48 for a quick look

info = json.load(open(SRC + '.json'))
rows = np.fromfile(SRC + '.tris', '<f4').reshape(-1, 16)
TRI, ALB, EMI = rows[:, :9].reshape(-1, 3, 3), rows[:, 9:12], rows[:, 12:15]
floor = np.array([[[-400, -.03, -400], [-400, -.03, 600], [400, -.03, 600]], [[-400, -.03, -400], [400, -.03, 600], [400, -.03, -400]]], np.float32)
TRI = np.concatenate([TRI, floor]); ALB = np.concatenate([ALB, np.full((2, 3), .12, np.float32)]); EMI = np.concatenate([EMI, np.zeros((2, 3), np.float32)])
NRM = np.cross(TRI[:, 1] - TRI[:, 0], TRI[:, 2] - TRI[:, 0]); NRM /= np.maximum(np.linalg.norm(NRM, axis=1, keepdims=True), 1e-9)
SUNS = np.array(info['suns'], np.float32)
LUM = np.array([.3, .59, .11], np.float32)
# SITE_FLOODS in environment.js: where each lamp hangs, what it points at, its colour and power.
FLOODS = [(np.array(f['at'], np.float32), np.array(f['to'], np.float32), np.array(f['color'], np.float32) * f['power']) for f in info.get('floods', [])]
layer_y = lambda i: YA * (np.exp(YB * i) - 1) + Y0

SCENE = None
def init():
    global SCENE
    from embreex import rtcore_scene as rt
    from embreex.mesh_construction import TriangleMesh
    SCENE = rt.EmbreeScene(); TriangleMesh(SCENE, TRI.astype(np.float32))

def sphere(k, rays, m, r):
    z = 1 - 2 * (k + r.random(m)) / rays; a = 2 * np.pi * (k * .618034 + r.random(m)); s = np.sqrt(np.maximum(0, 1 - z * z))
    return np.column_stack([s * np.cos(a), z, s * np.sin(a)]).astype(np.float32)

def shoot(p, d):
    h = SCENE.run(p, d, query='INTERSECT', output=1); prim = h['primID']; hit = prim >= 0
    return prim, hit, h['tfar']

def lookup(vol, q):
    """The nearest cell of a fine volume [layer, z, x, 4] at world points."""
    x = np.clip(((q[:, 0] - X0) / CELL).astype(int), 0, W - 1); z = np.clip(((q[:, 2] - Z0) / CELL).astype(int), 0, D - 1)
    y = np.clip(np.rint(np.log(np.maximum(q[:, 1] - Y0, 0) / YA + 1) / YB).astype(int), 0, LAYERS - 1)
    return vol[y, z, x]

PREV = FLOOD = None
def gather(job):
    """Sky, lamps and (second time round) light passed on by surfaces, as average + 2 * direction."""
    p, seed, second = job; r = np.random.default_rng(seed); m = len(p)
    sky = np.zeros((m, 4), np.float32); lamp = np.zeros((m, 6), np.float32); back = np.zeros(m, np.float32)
    for k in range(RAYS):
        d = sphere(k, RAYS, m, r); prim, hit, t = shoot(p, d)
        L = (~hit & (d[:, 1] > 0)).astype(np.float32); i = np.flatnonzero(hit); pr = prim[i]; n = NRM[pr]; face = (n * d[i]).sum(1)
        back[i] += face > .02; e = EMI[pr] * (face < 0)[:, None]
        lamp[i, :3] += e; lamp[i, 3:] += 2 * (e @ LUM)[:, None] * d[i]
        if second:
            q = p[i] + d[i] * (t[i] - .02)[:, None] - n * (np.sign(face) * .4)[:, None]; c = lookup(PREV, q)
            E = np.maximum(0, c[:, 0] + (c[:, 1:] * -n * np.sign(face)[:, None]).sum(1)); L[i] = (ALB[pr] @ LUM) * E * 1.25
            if FLOODS:
                f = lookup(FLOOD, q); w = f[:, 3:] / np.maximum(f[:, :3] @ LUM, 1e-6)[:, None]
                b = ALB[pr] * f[:, :3] * np.maximum(0, 1 + (w * -n * np.sign(face)[:, None]).sum(1))[:, None] * 2.
                lamp[i, :3] += b; lamp[i, 3:] += 2 * (b @ LUM)[:, None] * d[i]
        sky[:, 0] += L; sky[:, 1:] += 2 * L[:, None] * d
    return sky / RAYS, lamp / RAYS, back / RAYS

def floodlight(job):
    """The floodlights straight from the lamp. Eight looks from inside the cell, so shadows get a soft edge."""
    p, seed = job; r = np.random.default_rng(seed); out = np.zeros((len(p), 6), np.float32); LOOKS = 8
    for at, to, colour in FLOODS:
        aim = (to - at) / np.linalg.norm(to - at)
        for _ in range(LOOKS):
            q = p + ((r.random((len(p), 3)) - .5) * [.9, .3, .9]).astype(np.float32); q[:, 1] = np.maximum(q[:, 1], .05)
            d = at + ((r.random((len(p), 3)) - .5) * .5).astype(np.float32) - q; far = np.linalg.norm(d, axis=1); d /= far[:, None]
            c = -(d @ aim); k = np.clip((c - .42) / .4, 0, 1); k = k * k * (3 - 2 * k) / (12 + far * far); j = np.flatnonzero((k > 2e-5) & (far < 75))
            if not len(j): continue
            h = SCENE.run(q[j], d[j], query='INTERSECT', output=1); open_ = (h['primID'] < 0) | (h['tfar'] > far[j] - .6); j = j[open_]
            e = colour * k[j, None] / LOOKS; out[j, :3] += e; out[j, 3:] += 2 * (e @ LUM)[:, None] * d[j]
    return out

def sunlight(job):
    p, seed = job; r = np.random.default_rng(seed); m = len(p); out = np.zeros((len(SUNS), m, 6), np.float32)
    for k in range(RAYS):
        d = sphere(k, RAYS, m, r); prim, hit, t = shoot(p, d); i = np.flatnonzero(hit); pr = prim[i]
        n = NRM[pr] * -np.sign((NRM[pr] * d[i]).sum(1))[:, None]; q = (p[i] + d[i] * t[i][:, None] + n * .03).astype(np.float32)
        for w, s in enumerate(SUNS):
            c = n @ s; j = np.flatnonzero(c > .02)
            if not len(j): continue
            open_ = SCENE.run(q[j], np.tile(s, (len(j), 1)).astype(np.float32), query='OCCLUDED') < 0
            j = j[open_]; L = ALB[pr[j]] * c[j, None] * 1.2
            out[w, i[j], :3] += L; out[w, i[j], 3:] += 2 * (L @ LUM)[:, None] * d[i[j]]
    return out / RAYS

def points(step, ystep):
    x = X0 + (np.arange(W // step) + .5) * CELL * step if step > 1 else X0 + (np.arange(W) + .5) * CELL
    z = Z0 + (np.arange(D // step) + .5) * CELL * step if step > 1 else Z0 + (np.arange(D) + .5) * CELL
    y = layer_y(np.arange(0, LAYERS, ystep)); Y, Z, X = np.meshgrid(y, z, x, indexing='ij')
    return np.stack([X, Y, Z], -1).reshape(-1, 3).astype(np.float32), X.shape

def shift(a, by, ax):
    """np.roll without the wrap: the top layer is not the street's neighbour."""
    out = np.zeros_like(a); src, dst = [slice(None)] * a.ndim, [slice(None)] * a.ndim
    src[ax], dst[ax] = (slice(None, -1), slice(1, None)) if by > 0 else (slice(1, None), slice(None, -1))
    out[tuple(dst)] = a[tuple(src)]
    return out

def fill(vol, ok):
    """Cells inside walls borrow from the open cells beside them, so nothing dark leaks out."""
    vol = np.where(ok[..., None], vol, 0); w = ok.astype(np.float32)
    for _ in range(4):
        s = np.zeros_like(vol); c = np.zeros_like(w)
        for ax in range(3):
            for sh in (-1, 1): s += shift(vol * w[..., None], sh, ax); c += shift(w, sh, ax)
        new = (w == 0) & (c > 0); vol[new] = s[new] / c[new][:, None]; w[new] = 1
    return vol

def smooth(vol, ok, times=1):
    """Take out the grain without mixing in cells that are inside something."""
    w = ok.astype(np.float32)[..., None]
    for _ in range(times):
        for ax in range(3):
            a = vol * w; k = 2 * w + shift(w, 1, ax) + shift(w, -1, ax)
            vol = np.where(k > 0, (2 * a + shift(a, 1, ax) + shift(a, -1, ax)) / np.maximum(k, 1e-6), vol)
    return vol

def main():
    global PREV, FLOOD
    ctx = get_context('fork'); P, shape = points(1, 1); STEP = 40000
    cut = lambda a: [a[i:i + STEP] for i in range(0, len(a), STEP)]
    with ctx.Pool(4, init) as pool: FLOOD = np.concatenate(pool.map(floodlight, [(c, 500 + i) for i, c in enumerate(cut(P))], 1)).reshape(*shape, 6)
    sky = lamp = None
    for second in (False, True):
        with ctx.Pool(4, init) as pool: res = pool.map(gather, [(c, i + 1000 * second, second) for i, c in enumerate(cut(P))], 1)
        s, l, b = (np.concatenate([r[k] for r in res]) for k in range(3))
        ok = (b < .25).reshape(shape); s = smooth(s.reshape(*shape, 4), ok); PREV = fill(s, ok)
        lamp = l; lamp += FLOOD.reshape(-1, 6) * second; print('pass', 1 + second, 'open', ok.mean().round(3), 'mean sky', s[ok][:, 0].mean().round(3), flush=True)
    sky = PREV; lamp = fill(smooth(lamp.reshape(*shape, 6), ok, 2), ok)
    lamp = (lamp[:, ::2, ::2] + lamp[:, 1::2, ::2] + lamp[:, ::2, 1::2] + lamp[:, 1::2, 1::2]) / 4  # a metre is enough for a glow
    C, cshape = points(COARSE, 2)
    with ctx.Pool(4, init) as pool:
        sun = np.concatenate(pool.map(sunlight, [(c, 9000 + i) for i, c in enumerate(np.array_split(C, 16))], 1), 1)
        b = np.concatenate([r[2] for r in pool.map(gather, [(c, 5, False) for c in np.array_split(C, 16)], 1)])
    cok = (b < .25).reshape(cshape); sun = np.stack([fill(smooth(s.reshape(*cshape, 6), cok), cok) for s in sun])

    q8 = lambda a: (np.clip(np.rint(a * 63), 0, 63) * 4 + 2).astype(np.uint8)  # 64 steps: the filtering hides them, the file halves
    def coloured(v, gain):
        """Colour (square root, for the dark end) in one half, direction / brightness in the other."""
        rgb = q8(np.sqrt(np.clip(v[..., :3] / gain, 0, 1))); way = v[..., 3:] / np.maximum(v[..., :3] @ LUM, 1e-4)[..., None]
        rgb = np.concatenate([rgb, np.zeros_like(rgb[..., :1])], -1); way = np.concatenate([q8(np.clip(way, -2, 2) / 4 + .5), np.zeros_like(rgb[..., :1])], -1)
        way[(rgb[..., :3].max(-1) < 3)] = [130, 130, 130, 0]
        return np.concatenate([rgb, way], 0)
    lg, sg = min(.35, float(np.percentile(lamp[..., :3], 99.9))), float(np.percentile(sun[..., :3], 99.9))
    parts = [np.concatenate([q8(sky[..., 1:] / 2 + .5), q8(sky[..., :1])], -1), coloured(lamp, lg)] + [coloured(s, sg) for s in sun]
    raw = b''
    for v in parts:
        d = v.copy(); d[:, :, 1:] = v[:, :, 1:] - v[:, :, :-1]; raw += np.moveaxis(d, -1, 0).tobytes()   # differences, plane by plane: a third of the size
    head = json.dumps(dict(sky=[W, D, LAYERS], lamp=[W // 2, D // 2, LAYERS], sun=[cshape[2], cshape[1], cshape[0]], waves=len(SUNS), lampGain=round(lg, 4), sunGain=round(sg, 4))).encode()
    open(OUT, 'wb').write(gzip.compress(len(head).to_bytes(4, 'little') + head + raw, 9, mtime=0))
    import os; print(head.decode(), os.path.getsize(OUT) // 1024, 'KB')
    np.save('/tmp/street_sky.npy', sky); np.save('/tmp/street_lamp.npy', lamp); np.save('/tmp/street_sun.npy', sun)

if __name__ == '__main__': main()
