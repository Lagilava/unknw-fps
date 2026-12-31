#!/usr/bin/env python3
"""The clouds of each weather, from photographs of real skies (Poly Haven, CC0).

    python3 src/scripts/print-skies.py <folder with the *_puresky_2k.hdr files> [wave ...]

The game paints the sky itself (arena_weather.ts) and takes only the clouds from a photograph, so nothing else is kept:
assets/textures/sky/<wave>.webp is one grey picture, 2048 x 1024. Its top half is how much cloud there is, its bottom half how
light that cloud is. Each half goes once round (the sun in the middle) and from straight up to the horizon.
"""
import os
import sys
import numpy as np
from PIL import Image

OUT = os.path.join(os.path.dirname(__file__), "../../assets/textures/sky")

# photograph, then what counts as cloud: `blue` is how blue a spot is from surely cloud to surely sky, None is a closed sky.
# `even` is how much of the photograph's own bright and dark side is taken out, `light` which shares of the sky are darkest and lightest.
# `sun` says where it stands when the brightest place is not it. Wave 1 is the sky the arrival was filmed under: leave that one.
SKIES = {
    0: dict(name="citrus_orchard_road", blue=(.08, .34), even=.7, light=(4, 98)),
    1: dict(name="kloppenheim_06", blue=(.10, .42), raw=(.35, 1.7), sun=39.3),
    2: dict(name="evening_road_01", blue=(.12, .46), even=.7, light=(4, 98)),
    3: dict(name="overcast_soil", blue=None, even=.7, light=(1, 99.5)),
    4: dict(name="table_mountain_2", blue=(.12, .45), even=.6, light=(4, 98)),
    5: dict(name="scythian_tombs", blue=(.12, .45), even=.8, light=(2, 99)),
    6: dict(name="rocky_ridge", blue=(.25, .55), even=.8, light=(4, 98)),
    7: dict(name="kloppenheim_07", blue=None, even=.85, light=(0, 90)),
    8: dict(name="farm_field", blue=(.12, .45), even=.7, light=(1, 99)),
    9: dict(name="kloofendal_overcast", blue=None, even=.7, light=(1, 99.5)),
}


def read_hdr(path):
    data = open(path, "rb").read()
    end = data.index(b"\n\n") + 2
    size = data[end:data.index(b"\n", end)].split()
    h, w = int(size[1]), int(size[3])
    p = data.index(b"\n", end) + 1
    out = np.zeros((h, 4, w), np.uint8)
    for y in range(h):
        if data[p] != 2 or data[p + 1] != 2:
            raise ValueError("not a run-length picture")
        p += 4
        for c in range(4):
            x = 0
            while x < w:
                n = data[p]
                if n > 128:
                    out[y, c, x:x + n - 128] = data[p + 1]
                    x += n - 128
                    p += 2
                else:
                    out[y, c, x:x + n] = np.frombuffer(data, np.uint8, n, p + 1)
                    x += n
                    p += n + 1
    rgbe = out.transpose(0, 2, 1).astype(np.float32)
    return rgbe[..., :3] * np.exp2(rgbe[..., 3:] - 136)


def step(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def wide(a, sigma):
    """A wide blur: round the sky without a seam, and mirrored at the top and the horizon."""
    h, w = a.shape
    both = np.concatenate([a, a[::-1]])
    fall = np.exp(-2 * (np.pi * sigma) ** 2 * (np.fft.fftfreq(2 * h)[:, None] ** 2 + np.fft.rfftfreq(w)[None] ** 2))
    return np.fft.irfft2(np.fft.rfft2(both) * fall, s=both.shape)[:h]


def main(folder, waves):
    os.makedirs(OUT, exist_ok=True)
    for wave in waves:
        s = SKIES[wave]
        sky = read_hdr(os.path.join(folder, s["name"] + "_puresky_2k.hdr"))
        sky = sky[:sky.shape[0] // 2]
        light = sky @ np.array([.2126, .7152, .0722], np.float32)
        # The sun to the middle.
        soft = wide(np.minimum(light, np.percentile(light, 99.97)), 9)
        sun = round((s["sun"] / 360 + .5) * sky.shape[1]) if "sun" in s else int(np.argmax(soft.max(axis=0)))
        sky, light = (np.roll(a, sky.shape[1] // 2 - sun, axis=1) for a in (sky, light))
        blue = (sky[..., 2] - sky[..., 0]) / np.maximum(sky[..., 2], 1e-3)
        cloud = np.ones_like(light) if s["blue"] is None else 1 - step(*s["blue"], blue)
        if "raw" in s:
            thick = step(*s["raw"], light)
        else:
            l = np.log2(np.maximum(light, 1e-4))
            weight = cloud + .02
            ground = wide(l * weight, 150) / wide(weight, 150)
            l = l - ground * s["even"]
            lo, hi = np.percentile(l[cloud > .5], s["light"])
            thick = np.clip((l - lo) / (hi - lo), 0, 1)
        out = np.concatenate([cloud, thick])
        # A grain of noise, or the slow slopes of a cloud show as steps.
        out = out * 255 + np.random.default_rng(wave).uniform(-.5, .5, out.shape)
        path = os.path.join(OUT, "%d.webp" % wave)
        Image.fromarray(np.clip(np.round(out), 0, 255).astype(np.uint8)).save(path, quality=90, method=6)
        print(wave, s["name"], "sun was at %.1f deg" % (sun / sky.shape[1] * 360 - 180), "cloud %.0f%%" % (cloud.mean() * 100), os.path.getsize(path) // 1024, "KB")


if __name__ == "__main__":
    main(sys.argv[1], [int(a) for a in sys.argv[2:]] or list(SKIES))
