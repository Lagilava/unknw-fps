"""Bake the water the hydrants throw: a jet breaking up into drops, and drops bouncing off the floor, as a flipbook.

    pip install numpy numba pillow
    python src/scripts/bake-water-flipbook.py [flight] [splash] [--out assets/textures/fx]      (seconds)

water-flipbook.webp (2048x2048), 8 columns of 256 px tiles, 32 frames per clip, each plays once:
  rows 0-3  FLIGHT  a piece of the jet: threads of water that bead up, pinch off and fly on as separate drops; its way is up
  rows 4-7  SPLASH  drops thrown up off a wet floor and falling back; the floor is the bottom of the tile
Channels: R = what the water shows at that point (0 the dark ground .. 1 the bright sky), G = opacity, B = glints.
Colour is NOT in the texture: modules/water_shading.ts lights it with the scene's own light.

Drawn after footage of fountains, seen at the distance a player sees it. The first version was one thick liquid, soft, white and solid,
and players said it looked like milk. What the footage shows instead:
  - Water is CLEAR. A drop is a small lens: dark on one side, bright on the other, and next to it you see straight past it.
  - A jet is thousands of separate thin streaks and drops with sharp edges. Only many of them in a row read as white.
  - A thread does not stay a thread: it swells and pinches at a set distance (Plateau and Rayleigh: 4.5 times its width) into beads.
  - Streaks are as long as the drop flies while the picture is taken: long on the way up, none at the top, long again coming down.
Never join them into lumps, strings that lie on the floor, or anything soft.
"""
import sys
import numpy as np
from numba import njit
from PIL import Image

OUT = sys.argv[sys.argv.index("--out") + 1] if "--out" in sys.argv else "assets/textures/fx"
TILE, COLS, FRAMES, FINE = 256, 8, 32, 3
SHUTTER = 1 / 85                                   # seconds the eye gathers


@njit(cache=True, fastmath=True)
def draw(im, x, y, r, half, lean, tone, side, n):
    """Drops, far to near, each a capsule along its way. `side`: which flank is the dark one."""
    for i in range(len(x)):
        R = r[i]; H = half[i]
        for py in range(max(0, int(y[i] - H - R - 1)), min(n, int(y[i] + H + R + 2))):
            for px in range(max(0, int(x[i] - R - 1 - abs(lean[i]) * (H + R))), min(n, int(x[i] + R + 2 + abs(lean[i]) * (H + R)))):
                v = py + .5 - y[i]; u = px + .5 - x[i] - lean[i] * v
                end = max(0.0, abs(v) - H); d = np.sqrt(u * u + end * end) / R
                if d >= 1: continue
                # Drawn out, a drop fades to its ends; standing still it has a hard rim.
                smear = H / (H + R); a = min(1.0, (1 - d) * R * .9) * (1 - smear * .75 * (abs(v) / (H + R)) ** 2)
                s = u / R * side[i]; t = v / (H + R)
                # The lens: the world upside down, so the sky lies low in it, and a dark rim.
                show = tone[i] + .34 * s - .30 * t * (1 - smear) - .38 * d ** 3 * (1 - smear)
                a *= .50 + .32 * d * d + .18 * abs(tone[i] - .5) * 2
                g = max(0.0, 1 - ((u / R + .32 * side[i]) ** 2 * 9 + ((v - H * .25) / (R + H * .55) - .28) ** 2 * 7)) * (tone[i] > .55)
                k = im[1, py, px]
                im[0, py, px] += (min(1.0, max(0.0, show)) - im[0, py, px]) * (a / max(1e-4, a + k * (1 - a)))
                im[1, py, px] = a + k * (1 - a); im[2, py, px] = max(im[2, py, px] * (1 - a), g)


def tile(x, y, r, half, lean, tone, side):
    n = TILE * FINE; im = np.zeros((3, n, n), np.float32); keep = (r > .18 / TILE) & (np.abs(x - .5) < .49)
    a = [np.asarray(v[keep] * n, np.float64) for v in (x, y, r, half)]
    draw(im, *a, lean[keep], tone[keep], side[keep], n); im = im[:, ::-1]
    w = im[1].copy(); im[0] *= w; im = im.reshape(3, TILE, FINE, TILE, FINE).mean((2, 4)); im[0] /= np.maximum(im[1], 1e-3)
    t = (np.arange(TILE) + .5) / TILE; edge = np.clip(np.minimum(t, 1 - t) * 16, 0, 1); im[1] *= edge[None] * np.minimum(1, edge + (t > .5))[:, None]
    return np.clip(im, 0, 1)


def tones(n, rng):
    """What each drop happens to show. Mostly the ground and the walls, now and then the open sky."""
    k = rng.random(n); return np.where(k < .5, rng.uniform(.08, .36, n), np.where(k < .84, rng.uniform(.36, .68, n), rng.uniform(.8, 1.1, n)))


def flight():
    rng = np.random.default_rng(11); cols = {k: [] for k in ("x", "y", "vx", "vy", "r", "gap", "pinch", "tone", "late")}
    for _ in range(110):
        r = np.clip(.0078 * np.exp(.55 * rng.standard_normal()), .003, .019)          # of the tile, at the pipe
        cx, cy, long = rng.normal(0, .062), .5 + rng.normal(0, .15), rng.uniform(.12, .5); gap = max(4.5 * 2 * r, .03) * rng.uniform(.9, 1.3)
        s = np.arange(-long / 2, long / 2, gap); n = len(s); bend = rng.normal(0, .05); out = cx * 2.3 + rng.normal(0, .075)
        cols["x"].append(cx + bend * s + rng.normal(0, .002, n)); cols["y"].append(cy + s)
        cols["vx"].append(out + bend * s * 3 + rng.normal(0, .030, n)); cols["vy"].append(rng.normal(0, .08) + s * .5 + rng.normal(0, .05, n))
        # Between two big beads hangs a small one: it is what the thread left behind.
        cols["r"].append(r * np.where(np.arange(n) % 2, rng.uniform(.75, 1.15, n), rng.uniform(.4, .8, n))); cols["gap"].append(np.full(n, gap))
        cols["pinch"].append(np.full(n, rng.uniform(.04, .34))); cols["tone"].append(np.clip(rng.normal(0, .12) + tones(n, rng), .04, 1.1)); cols["late"].append(rng.uniform(.7, 1.5, n))
    c = {k: np.concatenate(v) for k, v in cols.items()}; side = rng.choice([-1.0, 1.0], len(c["x"])); order = rng.permutation(len(side)); out = []
    for i in range(FRAMES):
        t = i / (FRAMES - 1); wide = .62 + 1.28 * t ** .8; small = .62 / wide                    # the sprite grows (waterRope), the water does not
        go = (1 - np.exp(-1.5 * t)) / 1.5; speed = abs(10 - 10.5 * 2.15 * t); blur = .5 * speed * SHUTTER / wide / 1.45
        x = .5 + c["x"] + c["vx"] * go * 1.25; y = .5 + (c["y"] - .5) + c["vy"] * go
        joined = np.clip(1 - t / c["pinch"], 0, 1); r = c["r"] * (small + .25 * (1 - small)) * (1 - .25 * joined)
        half = np.maximum(blur * c["late"] - r * .4, c["gap"] * .56 * joined); lean = np.clip(c["vx"] * .25, -.2, .2)
        k = order; out.append(tile(x[k], y[k], r[k], np.maximum(half, 0)[k], lean[k], c["tone"][k], side[k]))
        out[-1][1] *= 1 - max(0, (i - 26) / 5.5) ** 1.5
    return out


def splash():
    rng = np.random.default_rng(5); parts = []
    for x, n, high, late in [(.5, 46, 1.0, 0), (.34, 20, .7, .08), (.66, 24, .8, .05), (.22, 9, .5, .16), (.79, 10, .55, .12), (.45, 14, .6, .25)]:
        up = high * 1.9 * rng.uniform(.25, 1, n) ** .8
        parts.append(np.stack([np.full(n, x) + rng.normal(0, .025, n), rng.normal(0, .34, n) * (.6 + .4 * high), up, np.clip(.0068 * np.exp(.42 * rng.standard_normal(n)), .0035, .014), late + rng.uniform(0, .09, n)]))
    x, vx, vy, r, late = np.concatenate(parts, 1); tone = tones(len(x), rng); side = rng.choice([-1.0, 1.0], len(x)); out = []
    for i in range(FRAMES):
        t = (i + .6) / FRAMES - late; y = vy * t - 2.7 * t * t; v = np.abs(vy - 5.4 * t); keep = (t > 0) & (y > 0)
        out.append(tile((x + vx * t)[keep], y[keep], r[keep], (v * .011)[keep], np.clip(vx / (v + .5) * .6, -.8, .8)[keep], tone[keep], side[keep]))
        out[-1][1] *= 1 - max(0, (i - 25) / 6.5) ** 1.4
    return out


def save(tiles, path):
    rows = len(tiles) // COLS; sheet = np.zeros((3, rows * TILE, COLS * TILE), np.float32)
    for i, im in enumerate(tiles):
        r, c = divmod(i, COLS); sheet[:, r * TILE:(r + 1) * TILE, c * TILE:(c + 1) * TILE] = im
    px = (sheet.transpose(1, 2, 0) * 255 + .5).astype(np.uint8)
    px[..., 0] &= 0xF8; px[..., 1] &= 0xFC; px[..., 2] &= 0xF0; px[px[..., 1] < 5] = 0
    Image.fromarray(px).save(path, lossless=True, quality=90, method=5)


if __name__ == "__main__":
    want = [a for a in sys.argv[1:] if a in ("flight", "splash")]
    tiles = [t for name in (want or ["flight", "splash"]) for t in {"flight": flight, "splash": splash}[name]()]
    print("covered", [round(float(t[1].mean()), 3) for t in tiles[::6]])
    save(tiles, f"{OUT}/water-{'flipbook' if not want else want[0]}.webp")
