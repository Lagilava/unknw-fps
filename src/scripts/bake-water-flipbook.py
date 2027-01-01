"""Bake the water the hydrants throw: two liquid simulations, rendered to a flipbook.

    pip install numpy scipy numba pillow
    python src/scripts/bake-water-flipbook.py [tear] [splash] [--draft] [--out assets/textures/fx]

water-flipbook.webp (2048x2048), 8 columns of 256 px tiles, 32 frames per clip, each plays once:
  rows 0-3  TEAR    a rope of water in flight that is torn into fingers, sheets and drops; its way is up
  rows 4-7  SPLASH  water landing on a wet floor; the floor is the bottom of the tile
Channels: R = how light the water is (0 in its own shade .. 1 white), G = opacity, B = glints.
Colour is NOT in the texture: modules/water_shading.ts lights it with the scene's own light.

Drawn after photographs of fountains and burst mains: water under pressure is white because it is torn, and it is lumps with shade
in them, pointed fingers at the top, then strings of drops. It is never mist, never smooth and never see-through in the middle.

The liquid is particles held to one density (position based fluids) with a pull between neighbours, which is what draws torn water
into strings and the strings into drops.
"""
import sys
import numpy as np
from numba import njit, prange
from scipy import ndimage
from PIL import Image

DRAFT = "--draft" in sys.argv
OUT = sys.argv[sys.argv.index("--out") + 1] if "--out" in sys.argv else "assets/textures/fx"
TILE, COLS, FRAMES = 256, 8, 32
D = 1 / 105 if DRAFT else 1 / 172     # between particles, in tile widths
H = D * 2.1                            # how far one reaches


@njit(cache=True)
def cells(p, lo, n):
    """Sort particles into a grid of H wide cells: where each cell starts, and the order."""
    m = len(p); key = np.empty(m, np.int64); start = np.zeros(n[0] * n[1] * n[2] + 1, np.int64)
    for i in range(m):
        c = [min(max(int((p[i, a] - lo[a]) / H), 0), n[a] - 1) for a in range(3)]
        key[i] = (c[0] * n[1] + c[1]) * n[2] + c[2]; start[key[i] + 1] += 1
    for k in range(len(start) - 1): start[k + 1] += start[k]
    at = start.copy(); order = np.empty(m, np.int64)
    for i in range(m): order[at[key[i]]] = i; at[key[i]] += 1
    return start, order


MOST = 56


@njit(parallel=True, cache=True)
def neighbours(p, lo, n, start, order):
    m = len(p); near = np.empty((m, MOST), np.int32); count = np.zeros(m, np.int32)
    for i in prange(m):
        c0 = min(max(int((p[i, 0] - lo[0]) / H), 0), n[0] - 1); c1 = min(max(int((p[i, 1] - lo[1]) / H), 0), n[1] - 1); c2 = min(max(int((p[i, 2] - lo[2]) / H), 0), n[2] - 1)
        k = 0
        for x in range(max(c0 - 1, 0), min(c0 + 2, n[0])):
            for y in range(max(c1 - 1, 0), min(c1 + 2, n[1])):
                for z in range(max(c2 - 1, 0), min(c2 + 2, n[2])):
                    cell = (x * n[1] + y) * n[2] + z
                    for q in range(start[cell], start[cell + 1]):
                        j = order[q]
                        if j != i and k < MOST:
                            r2 = (p[i, 0] - p[j, 0]) ** 2 + (p[i, 1] - p[j, 1]) ** 2 + (p[i, 2] - p[j, 2]) ** 2
                            if r2 < H * H: near[i, k] = j; k += 1
        count[i] = k
    return near, count


@njit(parallel=True, cache=True, fastmath=True)
def solve(p, near, count, rest, floor):
    """One pass: push crowded neighbours apart until the density is `rest` again. Never pulls."""
    m = len(p); lam = np.zeros(m, np.float32); out = p.copy()
    for i in prange(m):
        rho = 1.0; gx = gy = gz = 0.0; s = 0.0
        for k in range(count[i]):
            j = near[i, k]; dx = p[i, 0] - p[j, 0]; dy = p[i, 1] - p[j, 1]; dz = p[i, 2] - p[j, 2]
            r = np.sqrt(dx * dx + dy * dy + dz * dz) + 1e-9; w = 1 - r / H
            if w <= 0: continue
            rho += w * w * w * 4; g = -12 * w * w / (H * r)
            gx += g * dx; gy += g * dy; gz += g * dz; s += (g * r) ** 2
        c = rho / rest - 1
        if c > 0: lam[i] = -c * rest / (s + gx * gx + gy * gy + gz * gz + 30 / (H * H))
    for i in prange(m):
        x = y = z = 0.0
        for k in range(count[i]):
            j = near[i, k]; dx = p[i, 0] - p[j, 0]; dy = p[i, 1] - p[j, 1]; dz = p[i, 2] - p[j, 2]
            r = np.sqrt(dx * dx + dy * dy + dz * dz) + 1e-9; w = 1 - r / H
            if w <= 0: continue
            g = -12 * w * w / (H * r) * (lam[i] + lam[j]); x += g * dx; y += g * dy; z += g * dz
        out[i, 0] = p[i, 0] + x; out[i, 1] = p[i, 1] + y; out[i, 2] = p[i, 2] + z
        if out[i, 1] < floor: out[i, 1] = floor
    return out


@njit(parallel=True, cache=True, fastmath=True)
def pull(p, v, near, count, tension, viscosity, dt):
    """Surface tension (a pull that is strongest a little way off) and the drag of each on the next."""
    out = v.copy()
    for i in prange(len(p)):
        ax = ay = az = 0.0; vx = vy = vz = 0.0; ws = 0.0
        for k in range(count[i]):
            j = near[i, k]; dx = p[j, 0] - p[i, 0]; dy = p[j, 1] - p[i, 1]; dz = p[j, 2] - p[i, 2]
            r = np.sqrt(dx * dx + dy * dy + dz * dz) + 1e-9; q = r / H
            if q >= 1: continue
            f = tension * np.sin(np.pi * min(1.0, max(0.0, (q - .42) / .58))) / r
            ax += f * dx; ay += f * dy; az += f * dz
            w = (1 - q) ** 2; ws += w
            vx += w * (v[j, 0] - v[i, 0]); vy += w * (v[j, 1] - v[i, 1]); vz += w * (v[j, 2] - v[i, 2])
        k = viscosity / (ws + .4)
        out[i, 0] += ax * dt + vx * k; out[i, 1] += ay * dt + vy * k; out[i, 2] += az * dt + vz * k
    return out


def noise(n, scale, rng):
    f = ndimage.gaussian_filter(rng.standard_normal((n, n, n)).astype(np.float32), scale, mode="wrap")
    return f / f.std()


def gusts(p, fields, scale, shift=0.0):
    c = (p.T * scale + shift) % fields[0].shape[0]
    return np.stack([ndimage.map_coordinates(f, c, order=1, mode="wrap") for f in fields], 1)


def grid(lo, hi, rng, jitter=.25):
    g = np.stack(np.meshgrid(*[np.arange(a, b, D * 1.02) for a, b in zip(lo, hi)], indexing="ij"), -1).reshape(-1, 3)
    return g + rng.uniform(-jitter, jitter, g.shape) * D


REST = None


def settle(p, floor=-1e9):
    """Let a freshly cut shape find its own spacing, or it bursts like a compressed gas."""
    for _ in range(14): p, _v, _c = step(p, np.zeros_like(p), .01, 2.0, .2, floor=floor)
    return p


def density():
    """What `solve` measures inside water at rest."""
    r = D * .97 * np.stack(np.meshgrid(*[np.arange(-3, 4)] * 3, indexing="ij"), -1).reshape(-1, 3)
    d = np.sqrt((r ** 2).sum(1)); d = d[(d > 0) & (d < H)]
    return 1 + (4 * (1 - d / H) ** 3).sum()


def step(p, v, dt, tension, viscosity, gravity=0.0, floor=-1e9, drag=0.0, wind=None):
    lo = p.min(0) - H; n = np.minimum(((p.max(0) + H - lo) / H).astype(np.int64) + 1, 400)
    start, order = cells(p, lo, n); near, count = neighbours(p, lo, n, start, order)
    v = pull(p, v, near, count, tension, viscosity, dt); v[:, 1] -= gravity * dt
    if drag:
        # Air only gets at what is out in the open, and at small drops most of all.
        open_ = np.clip(1 - count / 34.0, 0, 1)[:, None]; v += ((wind if wind is not None else 0) - v) * np.minimum(1, drag * dt * open_)
    q = p + v * dt; np.maximum(q[:, 1], floor, out=q[:, 1])
    for _ in range(3): q = solve(q, near, count, REST, floor)
    w = (q - p) / dt
    fast = np.sqrt((w ** 2).sum(1, keepdims=True)); w *= np.minimum(1, 6 / (fast + 1e-9))
    return q, w, count


@njit(parallel=True, cache=True, fastmath=True)
def splat(p, size, n, px):
    """Soft balls into a grid of n pixels, in slabs so that threads never share a row."""
    vol = np.zeros(n, np.float32); R = int(np.ceil(size.max() * px)) + 1
    for part in range(2):
        for slab in prange((n[2] // (2 * R) + 2) // 2 + 1):
            a = (slab * 2 + part) * 2 * R
            for i in range(len(p)):
                cz = p[i, 2] * px
                if not (a <= cz < a + 2 * R): continue
                cx = p[i, 0] * px; cy = p[i, 1] * px; s = size[i] * px
                for x in range(max(0, int(cx - s)), min(n[0], int(cx + s) + 2)):
                    for y in range(max(0, int(cy - s)), min(n[1], int(cy + s) + 2)):
                        for z in range(max(0, int(cz - s)), min(n[2], int(cz + s) + 2)):
                            r2 = ((x + .5 - cx) ** 2 + (y + .5 - cy) ** 2 + (z + .5 - cz) ** 2) / (s * s)
                            if r2 < 1: vol[x, y, z] += (1 - r2) ** 2
    return vol


@njit(parallel=True, cache=True, fastmath=True)
def look(vol, shade, nx_, ny_, nz_):
    """From the front: what lies on top hides what is behind it, but thin water lets a good deal through."""
    nx, ny, nz = vol.shape; out = np.zeros((3, ny, nx), np.float32)
    for x in prange(nx):
        for y in range(ny):
            left = 1.0; light = 0.0; glint = 0.0
            for z in range(nz):
                d = vol[x, y, z]
                if d < .06: continue
                a = 1 - np.exp(-d * .85); k = left * a
                gx = nx_[x, y, z]; gy = ny_[x, y, z]; gz = nz_[x, y, z]; g = np.sqrt(gx * gx + gy * gy + gz * gz) + 1e-4
                gx /= -g; gy /= -g; gz /= -g            # out of the water
                # Sky from above, a low light from the left, and what comes through from behind where it is thin.
                lit = (.30 + .34 * (gy * .5 + .5) + .30 * max(0.0, gy * .62 - gx * .48 - gz * .62)) * (.42 + .58 * shade[x, y, z])
                edge = 1 - abs(gz); lit += .24 * edge ** 3 * shade[x, y, z]
                spec = max(0.0, gy * .74 - gx * .36 - gz * .57)
                light += k * lit; glint += k * spec ** 26 * shade[x, y, z]
                left *= 1 - a
                if left < .01: break
            a = 1 - left
            out[0, ny - 1 - y, x] = light / max(a, 1e-4); out[1, ny - 1 - y, x] = a; out[2, ny - 1 - y, x] = glint
    return out


def render(p, count, each, wide=1.0, deep=.8):
    """Tile of the box x 0..1, y 0..1. Twice as fine as the tile, then halved."""
    px = TILE * 2 if not DRAFT else TILE
    size = D * np.where(count > 12, 1.6, each + (1.6 - each) * (count / 12) ** 1.5)   # alone, a drop has its own size
    q = p / wide; keep = (q[:, 0] > -.1) & (q[:, 0] < 1.1) & (q[:, 1] > -.1) & (q[:, 1] < 1.1); q = q[keep]; s = (size[keep] / wide).astype(np.float32)
    if not len(q): return np.zeros((3, TILE, TILE), np.float32)
    z0 = q[:, 2].min() - 2 * D
    nz = int(min(deep, (q[:, 2].max() - z0 + 2 * D) if len(q) else .1) * px) + 2
    q = q - np.array([0, 0, z0])
    vol = splat(q.astype(np.float32), s, (px, px, nz), px)
    # Torn water is full of air: break up the surface at the size of a drop.
    smooth = ndimage.gaussian_filter(vol, .8)
    gx, gy, gz = np.gradient(smooth)
    # Shade: how much water lies above it, and a little to the left of it.
    roof = np.cumsum(vol[:, ::-1], 1)[:, ::-1] - vol
    shade = np.exp(-ndimage.gaussian_filter(roof, (px / 90, 0, px / 90)) * (26 / px) * .9).astype(np.float32)
    im = look(vol, shade, gx.astype(np.float32), gy.astype(np.float32), gz.astype(np.float32))
    if px > TILE:
        k = px // TILE; a = im[1].copy(); im[0] *= a; im = im.reshape(3, TILE, k, TILE, k).mean((2, 4)); im[0] /= np.maximum(im[1], 1e-3)
    im[0] = np.clip((im[0] - .14) / .62, 0, 1); im[2] = np.clip(im[2] * 2.2, 0, 1)
    t = (np.arange(TILE) + .5) / TILE * 2 - 1; edge = np.clip((1 - np.abs(t)) * 22, 0, 1); im[1] *= edge[None] * np.minimum(1, edge + (t > 0))[:, None]
    return np.clip(im, 0, 1)


def drops(n, rng):
    """Many fine ones, few big ones."""
    return np.clip(.62 * np.exp(.42 * rng.standard_normal(n)), .45, 1.9)


def tear():
    rng = np.random.default_rng(7); fields = [noise(48, 2.2, rng) for _ in range(6)]; fine = [noise(48, 1.3, rng) for _ in range(3)]
    p = grid((-.2, .1, -.2), (.2, .86, .2), rng)
    y = (p[:, 1] - .48) / .37; r = np.hypot(p[:, 0], p[:, 2]); a = np.arctan2(p[:, 2], p[:, 0])
    # A rope, pointed ahead and ragged behind.
    wob = gusts(p, fields[:1], 90)[:, 0]
    p = p[(r < .082 * np.sqrt(np.clip(1 - np.abs(y) ** 2.4, 0, 1)) * (1 + .42 * wob)) & (gusts(p, fine[1:2], 120)[:, 0] < 1.25)]
    p = settle(p)
    v = gusts(p, fields[:3], 62) * np.array([.20, .30, .20]) + gusts(p, fields[3:], 150, 9) * .34; each = drops(len(p), rng)
    r = np.hypot(p[:, 0], p[:, 2])[:, None]; v += p * np.array([1, 0, 1]) * .95 * (1 + .9 * gusts(p, fine[:1], 40))
    v[:, 1] += (p[:, 1] - .48) * .42                      # the front runs away from the back
    v -= v.mean(0); out = []
    print("tear", len(p), flush=True)
    for i in range(FRAMES):
        for q in range(6):
            t = i * 4 + q * 2 / 3
            air = gusts(p, fine, 44, t * .06) * .24; air[:, 1] -= .14
            p, v, count = step(p, v, .0060, 3.6, .075, drag=.8, wind=air)
        out.append(render(p + np.array([.5, 0, 0]), count, each)); print("tear", i, flush=True)
    for i, im in enumerate(out): im[1] *= 1 - max(0, (i - 25) / 6.5) ** 1.5
    return out


def splash():
    """Each blow on the wet floor throws up a ragged wall of water round itself, highest where it is thin, that falls back as strings."""
    rng = np.random.default_rng(3); fields = [noise(48, 1.7, rng) for _ in range(4)]; parts, speed = [], []
    for x, z, r, high, at in [(.0, .0, .085, 1.30, 0), (-.20, .06, .055, 1.0, .05), (.21, -.04, .06, 1.12, .03), (.09, .12, .04, .8, .09), (-.10, -.13, .045, .9, .08), (.33, .08, .03, .6, .05), (-.34, -.05, .032, .66, .04)]:
        b = grid((-r * 1.5, 0, -r * 1.5), (r * 1.5, r * 1.5, r * 1.5), rng); d = np.hypot(b[:, 0], b[:, 2]) + 1e-6; out = b * [1, 0, 1] / d[:, None]
        # How far it is thrown goes by the direction: that is what makes fingers.
        way = np.stack([out[:, 0] * 2.1 + x * 40, b[:, 1] * 0, out[:, 2] * 2.1 + z * 40], 1); finger = gusts(way, fields[:1], 4.6)[:, 0]
        wall = np.abs(d - r * (.8 + .25 * b[:, 1] / r)) < D * (2.1 + .7 * finger); b, out, finger = b[wall], out[wall], finger[wall]
        k = b[:, 1] / (r * 1.5); v = out * (.24 + .10 * finger)[:, None] * (.5 + k)[:, None]; v[:, 1] = high * (.25 + .75 * k) * np.clip(.84 + .26 * finger, .2, 1.35)
        v += gusts(b + [x, 0, z], fields[1:], 130) * .17
        parts.append(b + [x, 0, z] - np.array([0, at, 0])); speed.append(v)
    p = np.concatenate(parts); v = np.concatenate(speed); each = drops(len(p), rng); out = []
    print("splash", len(p), flush=True)
    for i in range(FRAMES + 1):
        for q in range(6):
            p, v, count = step(p, v, .0050, 3.6, .06, gravity=2.7)
        if i >= 1:
            up = p[:, 1] > 0
            out.append(render(p[up] + np.array([.5, 0, 0]), count[up], each[up])); print("splash", i, flush=True)
    for i, im in enumerate(out): im[1] *= 1 - max(0, (i - 24) / 7.5) ** 1.4
    return out


def save(tiles, path):
    rows = len(tiles) // COLS; sheet = np.zeros((3, rows * TILE, COLS * TILE), np.float32)
    for i, im in enumerate(tiles):
        r, c = divmod(i, COLS); sheet[:, r * TILE:(r + 1) * TILE, c * TILE:(c + 1) * TILE] = im
    px = (sheet.transpose(1, 2, 0) * 255 + .5).astype(np.uint8)
    px[..., 0] &= 0xFC; px[..., 2] &= 0xF0; px[px[..., 1] < 3] = 0
    Image.fromarray(px).save(path, lossless=True, quality=90, method=5)


if __name__ == "__main__":
    REST = density()
    want = [a for a in sys.argv[1:] if a in ("tear", "splash")]
    tiles = [t for name in (want or ["tear", "splash"]) for t in {"tear": tear, "splash": splash}[name]()]
    save(tiles, f"{OUT}/water-{'flipbook' if not want else want[0]}.webp")
