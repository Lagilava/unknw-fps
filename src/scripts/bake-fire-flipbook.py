"""Bake the fire textures: 3D fluid simulations, volume rendered to flipbooks.

    pip install numpy scipy numba pillow
    python src/scripts/bake-fire-flipbook.py [fire] [muzzle] [--draft] [--out assets/textures/fx]

fire-flipbook.webp (2048x4096), 8 columns of 256 px tiles, 32 frames per clip:
  rows 0-3    BURST  a rolling ball of burning fuel that cools into soot (plays once)
  rows 4-7    FLAME  a standing flame, base at the bottom of the tile (loops)
  rows 8-11   BED    a wide ragged line of ground fire, many tongues merging (loops);
                     the tile is squeezed: draw it 1.7 times as wide as it is high
  rows 12-15  CLING  fire wrapped round something, with no base line of its own (loops)
muzzle-blast.webp (2048x1024), one row per style (rifle, compact, shot, brake), and in
  each row two variants of: side view, front view, late side view, late front view.
Channels: R = temperature of what you can see (0 cold soot .. 1 white hot),
          G = opacity, B = how much light from above reaches it (smoke shading).
Colour is NOT in the textures: modules/fire_shading.ts maps R through a fire ramp.
"""
import sys
import numpy as np
from numba import njit, prange
from scipy import fft, ndimage
from PIL import Image

DRAFT = "--draft" in sys.argv
OUT = sys.argv[sys.argv.index("--out") + 1] if "--out" in sys.argv else "assets/textures/fx"
TILE, COLS, FRAMES = 256, 8, 32


@njit(parallel=True, fastmath=True, cache=True)
def advect(f, u, v, w, dt, back):
    """Semi-Lagrangian trilinear lookup; also returns nothing clamped (see maccormack)."""
    nx, ny, nz = f.shape
    out = np.empty_like(f)
    s = -dt if back else dt
    for i in prange(nx):
        for j in range(ny):
            for k in range(nz):
                x = i + s * u[i, j, k]; y = j + s * v[i, j, k]; z = k + s * w[i, j, k]
                x = min(max(x, 0.0), nx - 1.001); y = min(max(y, 0.0), ny - 1.001); z = min(max(z, 0.0), nz - 1.001)
                a, b, c = int(x), int(y), int(z)
                p, q, r = x - a, y - b, z - c
                out[i, j, k] = (
                    ((f[a, b, c] * (1 - r) + f[a, b, c + 1] * r) * (1 - q) + (f[a, b + 1, c] * (1 - r) + f[a, b + 1, c + 1] * r) * q) * (1 - p)
                    + ((f[a + 1, b, c] * (1 - r) + f[a + 1, b, c + 1] * r) * (1 - q) + (f[a + 1, b + 1, c] * (1 - r) + f[a + 1, b + 1, c + 1] * r) * q) * p)
    return out


@njit(parallel=True, fastmath=True, cache=True)
def limit(new, f, u, v, w, dt):
    """Clamp a MacCormack result to the values it was interpolated from."""
    nx, ny, nz = f.shape
    for i in prange(nx):
        for j in range(ny):
            for k in range(nz):
                a = int(min(max(i - dt * u[i, j, k], 0.0), nx - 1.001))
                b = int(min(max(j - dt * v[i, j, k], 0.0), ny - 1.001))
                c = int(min(max(k - dt * w[i, j, k], 0.0), nz - 1.001))
                lo = 1e9; hi = -1e9
                for d in range(2):
                    for e in range(2):
                        for g in range(2):
                            q = f[a + d, b + e, c + g]
                            lo = min(lo, q); hi = max(hi, q)
                new[i, j, k] = min(max(new[i, j, k], lo), hi)
    return new


def maccormack(f, u, v, w, dt):
    fwd = advect(f, u, v, w, dt, True)
    return limit(fwd + 0.5 * (f - advect(fwd, u, v, w, dt, False)), f, u, v, w, dt)


def noise(shape, scale, rng):
    """Smooth noise, unit variance, with features `scale` cells wide."""
    n = ndimage.gaussian_filter(rng.standard_normal(shape).astype(np.float32), scale, mode="wrap")
    return n / n.std()


class Fluid:
    def __init__(self, shape):
        self.shape = shape
        self.u, self.v, self.w, self.y, self.rho = (np.zeros(shape, np.float32) for _ in range(5))
        k = [np.fft.fftfreq(shape[0]), np.fft.fftfreq(shape[1]), np.fft.rfftfreq(shape[2])]
        for a in k:
            a[np.abs(a) >= .5] = 0
        self.k = [(2 * np.pi * a).astype(np.float32).reshape([-1 if b == i else 1 for b in range(3)]) for i, a in enumerate(k)]
        self.k2 = self.k[0] ** 2 + self.k[1] ** 2 + self.k[2] ** 2
        self.k2[self.k2 == 0] = 1

    def project(self, source=None):
        """Remove divergence, except for the expansion of burning gas (`source`)."""
        h = [fft.rfftn(f, workers=4) for f in (self.u, self.v, self.w)]
        div = sum(1j * k * f for k, f in zip(self.k, h))
        if source is not None:
            div -= fft.rfftn(source - source.mean(), workers=4)
        p = -div / self.k2
        self.u, self.v, self.w = (fft.irfftn(f - 1j * k * p, s=self.shape, workers=4).astype(np.float32) for k, f in zip(self.k, h))

    def swirl(self, eps, dt):
        """Vorticity confinement: puts back the small curls the grid smears out."""
        d = lambda f, a: 0.5 * (np.roll(f, -1, a) - np.roll(f, 1, a))
        ox = d(self.w, 1) - d(self.v, 2); oy = d(self.u, 2) - d(self.w, 0); oz = d(self.v, 0) - d(self.u, 1)
        m = np.sqrt(ox * ox + oy * oy + oz * oz)
        gx, gy, gz = d(m, 0), d(m, 1), d(m, 2)
        l = np.sqrt(gx * gx + gy * gy + gz * gz) + 1e-4
        gx /= l; gy /= l; gz /= l
        self.u += eps * dt * (gy * oz - gz * oy); self.v += eps * dt * (gz * ox - gx * oz); self.w += eps * dt * (gx * oy - gy * ox)

    def step(self, dt, buoy, burn, soot, eps, expand=0.0):
        self.swirl(eps, dt)
        self.v += buoy * self.y * dt
        # A periodic box keeps any net push for ever as a wind; there is none.
        self.u -= self.u.mean(); self.w -= self.w.mean()
        self.project(expand * self.y if expand else None)
        vel = (self.u.copy(), self.v.copy(), self.w.copy())
        self.u, self.v, self.w = (maccormack(f, *vel, dt) for f in vel)
        self.y = np.maximum(maccormack(self.y, *vel, dt) - burn * dt, 0)
        self.rho = np.maximum(maccormack(self.rho, *vel, dt) * (1 - soot * dt), 0)


def render(sim, sigma):
    """Look along z. Returns (3, ny, nx): heat, opacity, top light."""
    rho = sim.rho
    a = 1 - np.exp(-sigma * rho)
    trans = np.cumprod(1 - a, axis=2); trans = np.concatenate([np.ones_like(trans[:, :, :1]), trans[:, :, :-1]], 2)
    weight = trans * a
    lit = np.exp(-0.55 * sigma * (np.cumsum(rho[:, ::-1], 1)[:, ::-1] - rho))
    alpha = weight.sum(2)
    # The hottest gas glows through the soot in front of it, so heat is weighted
    # towards the bright part instead of averaged flat.
    glow = weight * (0.12 + sim.y ** 2)
    heat = (glow * sim.y).sum(2) / np.maximum(glow.sum(2), 1e-5)
    light = (weight * lit).sum(2) / np.maximum(alpha, 1e-5)
    return np.stack([heat, alpha, light]).transpose(0, 2, 1)[:, ::-1]


def tile(img, box):
    """Crop to `box` (x0, x1, y0, y1 fractions), resize, and bleed colour past the edge."""
    _, h, w = img.shape
    x0, x1, y0, y1 = (int(round(b * s)) for b, s in zip(box, (w, w, h, h)))
    im = img[:, y0:y1, x0:x1]
    im = np.stack([ndimage.zoom(c, (TILE / im.shape[1], TILE / im.shape[2]), order=3) for c in im]).clip(0, 1)
    solid = ndimage.gaussian_filter(im[1], 6) + 1e-3
    for c in (0, 2):
        fill = ndimage.gaussian_filter(im[c] * im[1], 6) / solid
        mix = np.clip(im[1] * 12, 0, 1)
        im[c] = im[c] * mix + fill * (1 - mix)
    # Nothing may touch the tile border: a clipped flame shows as a straight cut.
    t = (np.arange(TILE) + 0.5) / TILE * 2 - 1
    edge = np.clip((1 - np.abs(t)) * 9, 0, 1)
    im[1] *= edge[None, :] * edge[:, None]
    return im


def burst():
    n = 72 if DRAFT else 144
    rng = np.random.default_rng(11)
    s = Fluid((n, n, n)); g = np.stack(np.meshgrid(*[(np.arange(n) + .5) / n * 2 - 1] * 3, indexing="ij")).astype(np.float32)
    for _ in range(26):
        d = rng.standard_normal(3); d /= np.linalg.norm(d)
        c = d * rng.uniform(.03, .22); r = rng.uniform(.06, .13)
        b = np.clip(1.6 - np.sqrt(((g - c[:, None, None, None]) ** 2).sum(0)) / r * 1.1, 0, 1)
        s.y = np.maximum(s.y, b * rng.uniform(.8, 1.0))
        for f, a in zip((s.u, s.v, s.w), d):
            f += b * a * rng.uniform(.25, 1.1) * n / 72
    s.y *= np.clip(1 + .28 * noise(s.shape, n / 40, rng), .3, 1.15); s.rho = np.clip(s.y * 1.5, 0, 1)
    for f in (s.u, s.v, s.w):
        f += .55 * n / 72 * noise(s.shape, n / 26, rng) * (s.rho > .02)
    mass = s.rho.sum()
    for f in (s.u, s.v, s.w):
        f -= (f * s.rho).sum() / mass * (s.rho > .02)   # expand in place, go nowhere
    out = []
    for i in range(FRAMES):
        for _ in range(3):
            s.step(.9, .002 * n / 72, .0072 if i < 14 else .012, .006, .22, .034 if i < 10 else .004)
        out.append(tile(render(s, 11 / n * (1 - .45 * i / FRAMES)), (.09, .91, .09, .91)))
        print("burst", i, flush=True)
    # Dissolve the tail so the last frame is empty.
    for i, im in enumerate(out):
        im[1] *= 1 - max(0, (i - 21) / 10.5) ** 1.5
    return out


def flame():
    k = 1 if DRAFT else 2
    shape = (56 * k, 112 * k, 56 * k); rng = np.random.default_rng(5)
    s = Fluid(shape)
    x, y, z = np.meshgrid(*[np.arange(n) + .5 for n in shape], indexing="ij")
    cx = shape[0] / 2
    r = np.sqrt((x - cx) ** 2 + (z - cx) ** 2)
    base = np.clip(1.5 - r / (9 * k), 0, 1) * np.exp(-((y - 9 * k) / (3.2 * k)) ** 2)
    base = base.astype(np.float32); sponge = np.clip((shape[1] - y) / (16 * k), 0, 1).astype(np.float32)
    drift = np.stack([noise(shape, 3.2 * k, rng) for _ in range(3)])
    overlap, warm, out = 12, 46, []
    for i in range(warm + FRAMES + overlap):
        for q in range(3):
            t = i * 3 + q
            fl = np.roll(drift, (t * k, 2 * t * k), (1, 2))
            src = base * np.clip(1 + .55 * fl[0], 0, 1.4)
            s.y = np.maximum(s.y, np.clip(src, 0, 1)); s.rho = np.maximum(s.rho, np.clip(src * 1.2, 0, 1))
            s.u += base * fl[1] * .05 * k; s.w += base * fl[2] * .05 * k
            s.step(.9, .11 * k, .0150, .070, .12, .012)
            for f in (s.u, s.v, s.w, s.y, s.rho): f *= sponge
        if i >= warm:
            out.append(tile(square(render(s, .34 / k)), (0, 1, 0, 1)))
            print("flame", i - warm, flush=True)
    # Cross-fade the overrun back over the start so the clip loops.
    for i in range(overlap):
        a = (i + 1) / (overlap + 1)
        out[i] = out[i] * a + out[FRAMES + i] * (1 - a)
    return out[:FRAMES]


def loop(shape, k, source, frame, sigma, seed, buoy, burn, warm=40, overlap=12):
    """Run a burner until it is steady and return a looping clip.
    source(t) gives the burning region (0..1) for sub-step t; frame() crops the render."""
    rng = np.random.default_rng(seed)
    s = Fluid(shape)
    y = np.arange(shape[1])[None, :, None] + .5
    sponge = np.clip((shape[1] - y) / (14 * k), 0, 1).astype(np.float32)
    drift = [noise(shape, 3.0 * k, rng) for _ in range(3)]
    out = []
    for i in range(warm + FRAMES + overlap):
        for q in range(3):
            t = i * 3 + q
            fl = np.roll(drift, (t * k, 2 * t * k), (1, 2))
            base = source(t)
            src = base * np.clip(.9 + .6 * fl[0], 0, 1.4)
            s.y = np.maximum(s.y, np.clip(src, 0, 1)); s.rho = np.maximum(s.rho, np.clip(src * 1.2, 0, 1))
            s.u += base * fl[1] * .07 * k; s.w += base * fl[2] * .07 * k
            s.step(.9, buoy * k, burn, .075, .13, .012)
            for f in (s.u, s.v, s.w, s.y, s.rho): f *= sponge
        if i >= warm:
            out.append(tile(frame(render(s, sigma / k)), (0, 1, 0, 1)))
            print("loop", seed, i - warm, flush=True)
    for i in range(overlap):
        a = (i + 1) / (overlap + 1)
        out[i] = out[i] * a + out[FRAMES + i] * (1 - a)
    return out[:FRAMES]


def spots(shape, places, rng):
    """Burning spots that swell and die at their own pace. places: (x, y, z, radius)."""
    g = np.meshgrid(*[np.arange(n, dtype=np.float32) + .5 for n in shape], indexing="ij")
    shapes = [np.clip(1.5 - np.sqrt((g[0] - x) ** 2 + ((g[1] - y) * 1.5) ** 2 + (g[2] - z) ** 2) / r, 0, 1) for x, y, z, r in places]
    phase = rng.uniform(0, 6.28, len(places)); rate = rng.uniform(.05, .12, len(places))
    def source(t):
        out = np.zeros(shape, np.float32)
        for b, p, w in zip(shapes, phase, rate):
            out = np.maximum(out, b * np.clip(.74 + .36 * np.sin(p + t * w), 0, 1))
        return out
    return source


def bed():
    k = 1 if DRAFT else 2
    w, h, d = 128, 76, 40; rng = np.random.default_rng(23)
    places = []
    for i in range(26):
        x = rng.uniform(-1, 1); edge = 1 - abs(x) ** 2.2
        places.append(((w / 2 + x * w * .37) * k, (6 + rng.uniform(0, 4)) * k, (d / 2 + rng.uniform(-9, 9)) * k, (2.2 + 3.4 * edge * rng.uniform(.4, 1)) * k))
    return loop((w * k, h * k, d * k), k, spots((w * k, h * k, d * k), places, rng), lambda im: im, .27, 23, .115, .0135)


def cling():
    k = 1 if DRAFT else 2
    w, h, d = 60, 84, 48; rng = np.random.default_rng(31)
    places = []
    for i in range(20):
        t = i / 19; a = rng.uniform(0, 6.28); r = 8 * np.sin(np.pi * (.12 + .8 * t))
        places.append(((w / 2 + np.cos(a) * r) * k, (10 + 32 * t) * k, (d / 2 + np.sin(a) * r) * k, rng.uniform(2.2, 4.4) * k))
    def frame(im):
        pad = (h - w) * k // 2
        return np.pad(im, ((0, 0), (0, 0), (pad, pad)))
    return loop((w * k, h * k, d * k), k, spots((w * k, h * k, d * k), places, rng), frame, .30, 31, .115, .0150)


def square(img):
    """The flame domain is twice as tall as wide: keep the lower part, square."""
    c, h, w = img.shape
    keep = int(h * .80); pad = (keep - w) // 2
    return np.pad(img[:, h - keep - int(h * .03):h - int(h * .03)], ((0, 0), (0, 0), (pad, keep - w - pad)))


# Muzzle blasts. Each style is a set of gas jets leaving the barrel along +x:
# (forward, sideways, roll in degrees, length, spread in radians).
def star(n, fwd, side, length, spread, turn=0.0):
    return [(fwd, side, turn + 360 * i / n, length, spread) for i in range(n)]


BLASTS = {
    # Flash hider: a forward plume with five short petals.
    "rifle": [(1, 0, 0, 1.05, .25)] + star(5, .75, .66, .55, .21, 18),
    # Short barrel: a small round pop.
    "compact": [(1, 0, 0, .74, .34)] + star(4, .8, .6, .42, .32, 45),
    # Shotgun: one fat ragged bloom.
    "shot": [(1, 0, 0, 1.0, .50)] + star(7, .9, .45, .84, .34),
    # Muzzle brake: gas thrown out of both sides and a lance forward.
    "brake": [(1, 0, 0, 1.0, .25), (.32, .95, 90, .72, .24), (.32, .95, 270, .72, .24), (.7, .7, 0, .36, .22), (.7, .7, 180, .36, .22)],
}
MUZZLE_X = .14   # where the barrel tip sits in a side-view tile


def blast(style, seed):
    n = 64 if DRAFT else 128
    rng = np.random.default_rng(seed)
    s = Fluid((n, n, n))
    p = np.stack(np.meshgrid(*[(np.arange(n) + .5) / n] * 3, indexing="ij")).astype(np.float32)
    p -= np.array([MUZZLE_X, .5, .5], np.float32)[:, None, None, None]
    dist = np.sqrt((p ** 2).sum(0)) + 1e-4
    way = p / dist
    # The blast is described by how far it reaches in every direction. Rough noise over
    # DIRECTION is what makes streaks that run outward from the barrel.
    def streaks(freq, along):
        vol = noise((64, 64, 64), 1.6, rng)
        c = [(way[a] * freq + dist * along * (a + 1) + 32) % 64 for a in range(3)]
        return ndimage.map_coordinates(vol, c, order=1, mode="wrap")
    reach = np.zeros_like(dist)
    for fwd, side, roll, length, spread in BLASTS[style]:
        a = np.radians(roll + rng.uniform(-11, 11))
        d = np.array([fwd, side * np.cos(a), side * np.sin(a)]); d /= np.linalg.norm(d)
        ang = np.arccos(np.clip(way[0] * d[0] + way[1] * d[1] + way[2] * d[2], -1, 1))
        reach = np.maximum(reach, length * rng.uniform(.8, 1.12) * np.exp(-(ang / spread) ** 2))
    reach = np.maximum(reach, .15) * .66
    reach *= np.clip(1 + .20 * streaks(7, 3.5) + .17 * streaks(17, 6), .35, 1.5)
    t = dist / reach
    s.y = (np.clip(1.12 - t, 0, 1) ** .75).astype(np.float32)
    s.rho = (np.clip((1.05 - t) * 2.2, 0, 1) * np.clip(1.15 - .75 * t, .2, 1)).astype(np.float32)
    push = 1.7 * n / 64 * np.clip(t, .1, 1) * (t < 1.1)
    for f, c in zip((s.u, s.v, s.w), way):
        f += (c * push).astype(np.float32) + (.35 * n / 64 * noise(s.shape, n / 26, rng) * (t < 1.1)).astype(np.float32)
    shots = []
    for i in range(9):
        s.step(.9, 0, .010 if i < 3 else .045, .02 if i < 3 else .07, .30, .03 if i < 3 else .0)
        if i in (2, 8):
            front = Fluid.__new__(Fluid)
            # Look down the barrel from the shooter's side: x becomes depth.
            front.rho = s.rho.transpose(2, 1, 0); front.y = s.y.transpose(2, 1, 0)
            shots += [tile(render(s, 13 / n), (0, 1, 0, 1)), tile(render(front, 9 / n), (0, 1, 0, 1))]
    print(style, seed, flush=True)
    return shots   # peak side, peak front, late side, late front


def muzzle():
    """One row per style: two variants of [side, front, late side, late front]."""
    return [t for i, style in enumerate(BLASTS) for seed in (0, 1) for t in blast(style, 40 + i * 7 + seed)]


def save(tiles, path):
    rows = len(tiles) // COLS
    sheet = np.zeros((3, rows * TILE, COLS * TILE), np.float32)
    for i, im in enumerate(tiles):
        r, c = divmod(i, COLS)
        sheet[:, r * TILE:(r + 1) * TILE, c * TILE:(c + 1) * TILE] = im
    px = (sheet.transpose(1, 2, 0) * 255 + .5).astype(np.uint8)
    # Lossless: the channels are unrelated data, and lossy WebP shares chroma between them.
    # 5 bits of B is plenty and keeps the file small.
    px[..., 2] &= 0xF8
    px[px[..., 1] < 2] = 0
    Image.fromarray(px).save(path, lossless=True, quality=90, method=5)


if __name__ == "__main__":
    want = [a for a in sys.argv[1:] if a in ("fire", "muzzle")] or ["fire", "muzzle"]
    if "fire" in want: save(burst() + flame() + bed() + cling(), f"{OUT}/fire-flipbook.webp")
    if "muzzle" in want: save(muzzle(), f"{OUT}/muzzle-blast.webp")
