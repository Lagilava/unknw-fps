"""Prints the renders of build-loading-shots.py onto the story scenes' worn 16 mm stock (the same grade as FILM in
modules/story_stage.ts) and writes assets/textures/loading/<shot>.webp. Weave and scratches move, so menu_halo.css adds
those; the grain it slides about is written here too.   python3 src/scripts/print-loading-shots.py /tmp/shots"""
import sys
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates

WORK, OUT = Path(sys.argv[1]), Path(__file__).resolve().parents[2] / "assets/textures/loading"
EXPOSURE = dict(shaft=.80, kitchen=2.3, lamps=.42, grid=.21)
SIZE = (1600, 900)
# The mood of each, as in GRADES of story_stage.ts: shadow tint, light tint, colour, contrast.
GLASS, HOME, SHOW = ((.50, 1.02, 1.22), (1.14, 1.0, .74), .95, 1.35), ((.92, .84, .80), (1.18, 1.0, .66), 1.05, .85), ((.55, .80, 1.20), (1.20, 1.02, .70), 1.0, 1.15)
GRADES = dict(shaft=GLASS, kitchen=HOME, lamps=SHOW, grid=GLASS)


def blur(picture, radius): return np.dstack([gaussian_filter(picture[..., i], radius, mode="nearest") for i in range(3)])


def develop(c):
    h, w = c.shape[:2]
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    px, py = (x / w - .5) * w / h, y / h - .5
    rr = px * px + py * py
    # An old lens: colours part and the edges go soft.
    def through(channel, k): return map_coordinates(channel, [(py * (1 + k * rr) + .5) * h, (px * (1 + k * rr) * h / w + .5) * w], order=1, mode="nearest")
    c = np.dstack([through(c[..., 0], .012), c[..., 1], through(c[..., 2], -.012)])
    soft = np.clip(rr * 1.5, 0, 1)[..., None]
    c = blur(c, h * .0011) * (1 - soft) + blur(c, h * .0042) * soft
    # Halation comes back through the base red.
    hot = np.minimum(np.maximum(c - .55, 0), 3)
    halo, veil = blur(hot, h * .016), blur(np.minimum(c, 2), h * .07)
    glow = halo @ np.array([.4, .4, .2])
    c = c + np.array([1.1, .27, .05]) * glow[..., None] * .8 + halo * .25 + veil * np.array([.07, .055, .04])
    c = c * (1 - np.clip(rr * .95, 0, .72))[..., None]
    # Developed hard, silver left in, then the dyes have faded.
    c = np.clip((c * (2.51 * c + .03)) / (c * (2.43 * c + .59) + .14), 0, 1) ** (1 / 2.2)
    luma = np.array([.30, .59, .11])
    g = (c @ luma)[..., None]
    k = np.clip((g - .35) / .30, 0, 1); k = k * k * (3 - 2 * k)
    c = c + (((1 - k) * 2 * c * g + k * (1 - 2 * (1 - c) * (1 - g))) - c) * .72
    g = (c @ luma)[..., None]
    c = np.clip((g + (c - g) * .80 - .045) / .84, 0, 1)
    k = np.clip((g - .04) / .58, 0, 1); k = k * k * (3 - 2 * k)
    return np.clip(c * (np.array([.76, 1.02, 1.05]) * (1 - k) + np.array([1.08, 1.0, .80]) * k) + np.array([.012, .020, .022]), 0, 1)


def ramp(a, b, v): k = np.clip((v - a) / (b - a), 0, 1); return k * k * (3 - 2 * k)


def grade(x, shadow, light, colour, hard):
    """The story scenes' hard contrast and split colour, laid over the developed print. Juno's red comes through it."""
    luma = np.array([.30, .59, .11])
    red = (ramp(.45, .80, (x[..., 0] - np.maximum(x[..., 1], x[..., 2])) / np.maximum(x[..., 0], .02)) * ramp(.05, .20, x[..., 0]))[..., None]
    y = (x @ luma)[..., None]
    x = np.clip(y + (x - y) * colour * (1 + .7 * red), 0, 1)
    deep = x * x * (3 - 2 * x)
    k = ramp(0, .55, x); deep = deep * np.sqrt(deep) * (1 - k) + deep * k
    x = x + (deep - x) * min(1, .62 * hard)
    y = (x @ luma)[..., None]
    up = ramp(.05, .58, y)
    tint = np.array(shadow) * (1 - up) + np.array(light) * up
    x = x * (tint * (1 - red * .75) + np.array([1.12, .86, .80]) * red * .75)
    return np.clip(x + (np.array(shadow) - .5) * np.array([.012, .018, .022]) * (1 - ramp(0, .30, y)), 0, 1)


OUT.mkdir(parents=True, exist_ok=True)
for name, exposure in EXPOSURE.items():
    if not (WORK / f"{name}.exr").exists(): continue
    import bpy
    image = bpy.data.images.load(str(WORK / f"{name}.exr"))
    w, h = image.size
    pixels = np.empty(w * h * 4, np.float32); image.pixels.foreach_get(pixels)
    picture = develop(pixels.reshape(h, w, 4)[::-1, :, :3] * exposure)
    # Burnt in along the foot, so the name and the percentage read over a sunlit table.
    foot = np.clip((np.linspace(0, 1, h) - .62) / .18, 0, 1)
    picture *= (1 - .72 * foot * foot * (3 - 2 * foot))[:, None, None]
    picture = grade(picture, *GRADES[name])
    Image.fromarray((picture * 255 + .5).astype(np.uint8)).resize(SIZE, Image.LANCZOS).save(OUT / f"{name}.webp", quality=84, method=6)
    print(name, (OUT / f"{name}.webp").stat().st_size // 1024, "KB")

# One tile of grain, light and dark specks on nothing.
rng = np.random.default_rng(16)
noise = gaussian_filter(rng.normal(size=(180, 180)), .55, mode="wrap")
noise /= noise.std()
tile = np.zeros((180, 180, 4), np.uint8)
tile[..., :3] = np.where(noise > 0, 255, 0)[..., None]
tile[..., 3] = np.clip(np.abs(noise) * 9, 0, 30)
Image.fromarray(tile, "RGBA").save(OUT / "grain.webp", quality=60, method=6)
