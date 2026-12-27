"""Prints the photographs from photograph-menu.cjs the way a ferry company would: one ink, a dot screen, no greys.

    python3 src/scripts/print-menu-photos.py /tmp/photos

Each picture becomes a mask (assets/textures/menu/<name>.webp) whose alpha is the ink, so the page prints it in
whatever colour the card is printed in.
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage as nd

SRC = Path(sys.argv[1])
OUT = Path(__file__).resolve().parents[2] / "assets/textures/menu"
GUNS = "pistol rifle shotgun sniper smg lmg dmr akimbo flak".split()
MACHINES = "warden seraph cherub clone".split()
# Where the face is: centre across, top of the picture, and how wide a piece to cut out (all as parts of the width).
FACES = dict(vey=(.52, .08, .52), adeyemi=(.51, .38, .46),
             **{f"juno_{week}": (.52, .35, .46) for week in (1, 2, 4, 7, 11, 16, 21, 26, 31)})


def screen(ink, cell, angle=45):
    """Ink 0..1 to round dots that join up in the darks, at three times the size and back down for soft edges."""
    k = 3
    h, w = ink.shape
    big = np.asarray(Image.fromarray((ink * 255).astype("uint8")).resize((w * k, h * k), Image.BICUBIC), dtype="float32") / 255
    y, x = np.mgrid[0:h * k, 0:w * k].astype("float32") / (cell * k) * np.pi
    a = np.radians(angle)
    dots = (np.cos(x * np.cos(a) + y * np.sin(a)) * np.cos(y * np.cos(a) - x * np.sin(a)) + 1) / 2
    on = big > 1 - (dots * .92 + .04)
    return np.asarray(Image.fromarray((on * 255).astype("uint8")).resize((w, h), Image.BOX))


def tone(grey, shape, low=2, high=98, gamma=1.0, bite=.9):
    """Even out the picture inside its outline, sharpen it like a process camera, and turn it into ink."""
    a, b = np.percentile(grey[shape > .5], [low, high])
    t = np.clip((grey - a) / (b - a), 0, 1) ** gamma
    soft = nd.gaussian_filter(t, 6)
    return np.clip(1 - (t + (t - soft) * bite), 0, 1) * shape


def save(name, alpha):
    ink = Image.new("RGBA", (alpha.shape[1], alpha.shape[0]))
    ink.putalpha(Image.fromarray(alpha))
    ink.save(OUT / f"{name}.webp", lossless=True, method=6)
    print(name, ink.size, (OUT / f"{name}.webp").stat().st_size // 1024, "KB")


def grey_of(image):
    r, g, b = (np.asarray(image.getchannel(c), dtype="float32") / 255 for c in "RGB")
    return r * .35 + g * .5 + b * .15


OUT.mkdir(parents=True, exist_ok=True)
for name in GUNS + MACHINES:
    if not (SRC / f"{name}.png").exists(): continue  # only what was photographed this time
    shot = Image.open(SRC / f"{name}.png").convert("RGBA")
    width = 960 if name in GUNS else 640
    shot = shot.resize((width, round(width * shot.height / shot.width)), Image.LANCZOS)
    if name in GUNS: shot = shot.crop((-8, -8, shot.width + 8, shot.height + 8))
    shape = np.asarray(shot.getchannel("A"), dtype="float32") / 255
    ink = tone(grey_of(shot), shape, gamma=.62 if name in GUNS else .7, bite=.9 if name in GUNS else 1.3)
    edge = shape - nd.grey_erosion(shape, 5)
    save(name, screen(np.clip(np.maximum(ink, edge), 0, 1), 5))

empty = Image.open(SRC / "empty.png").convert("RGB") if (SRC / "empty.png").exists() else None
for name, (cx, top, wide) in FACES.items() if empty else ():
    shot = Image.open(SRC / f"{name}.png").convert("RGB")
    apart = np.abs(np.asarray(shot, dtype="int16") - np.asarray(empty, dtype="int16")).max(2)
    solid = nd.binary_fill_holes(np.pad(nd.binary_closing(apart > 14, iterations=3), ((0, 1), (0, 0)), constant_values=True))[:-1]
    solid = nd.binary_opening(solid, iterations=1)
    shape = Image.fromarray((nd.gaussian_filter(solid.astype("float32"), .8) * 255).astype("uint8"))
    w = shot.width
    box = [round(v * w) for v in (cx - wide / 2, top - .06, cx + wide / 2, top - .06 + wide * 1.25)]
    shot, shape = (i.crop(box).resize((480, 600), Image.LANCZOS) for i in (shot, shape))
    shape = np.asarray(shape, dtype="float32") / 255
    ink = tone(grey_of(shot), shape, gamma=1.2, bite=1.2)
    backdrop = (1 - shape) * np.linspace(.10, .24, 600, dtype="float32")[:, None]
    save(name, screen(np.clip(ink + backdrop, 0, 1), 6))

# You, for the staff pass: photographed on nothing, so the paper behind is put in here.
if (SRC / "you.png").exists():
    shot = Image.open(SRC / "you.png").convert("RGBA")
    wide = round(shot.height * .8); left = (shot.width - wide) // 2
    shot = shot.crop((left, 0, left + wide, shot.height)).resize((480, 600), Image.LANCZOS)
    shape = np.asarray(shot.getchannel("A"), dtype="float32") / 255
    ink = tone(grey_of(shot), shape, gamma=.8, bite=1.2)
    ink = np.maximum(ink, (shape - nd.grey_erosion(shape, 3)) * .8)  # a light hat needs its outline
    save("you", screen(np.clip(ink + (1 - shape) * np.linspace(.10, .24, 600, dtype="float32")[:, None], 0, 1), 6))

# Week 36: the window with nobody at it.
bare = np.linspace(.10, .24, 600, dtype="float32")[:, None] * np.ones((1, 480), dtype="float32")
save("nobody", screen(bare, 6))
