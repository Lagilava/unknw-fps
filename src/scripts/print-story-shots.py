"""Turns the renders of build-story-shots.py into the pictures the story stage films: assets/textures/story/<shot>.webp.
No grade here: light is stored the way story_stage.ts passes it about, sqrt(light / 3), and FILM develops it with the rest.
    python3 src/scripts/print-story-shots.py /tmp/story"""
import sys
from pathlib import Path
import bpy
import numpy as np
from PIL import Image

WORK, OUT = Path(sys.argv[1]), Path(__file__).resolve().parents[2] / "assets/textures/story"
# How bright each one is printed: the stage exposes them all alike, and its grade crushes what is too dark.
EXPOSURE = dict(table=1, sunday=1, gone=1, bus=1, phone=1, studio=.4, frozen=1, library=2.2, kerb=1, lights=.8, drawer=1, shoes=3, empty=1, supper=1,
                crowd=1, crowd_off=1, calendar=1, answer=1, ringing=1, plates=1, alone=1)

OUT.mkdir(parents=True, exist_ok=True)
for name, exposure in EXPOSURE.items():
    if not (WORK / f"{name}.exr").exists(): continue
    image = bpy.data.images.load(str(WORK / f"{name}.exr"))
    w, h = image.size
    pixels = np.empty(w * h * 4, np.float32); image.pixels.foreach_get(pixels)
    light = pixels.reshape(h, w, 4)[::-1, :, :3] * exposure
    stored = np.sqrt(np.clip(light / 3, 0, 1))
    Image.fromarray((stored * 255 + .5).astype(np.uint8)).save(OUT / f"{name}.webp", quality=88, method=6)
    print(name, (OUT / f"{name}.webp").stat().st_size // 1024, "KB", "middle", round(float(np.median(light)), 3), "bright", round(float(np.percentile(light, 98)), 2))
