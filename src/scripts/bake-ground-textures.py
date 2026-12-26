#!/usr/bin/env python3
"""Repair and extend the scanned ground textures in assets/textures/photoreal. Safe to run again.

  asphalt-color  the scan's cracks were brick red; they become tar
  paving-orm     B (metalness, unused on stone) gets one random number per paving stone, so the shader can tint each
  paint-color    plain coat of paint, a little chalky (the old one was a dot pattern)
  grain          new: fine concrete seen from standing height. R = tone (.5 is no change), GB = slope
Needs numpy and Pillow. Run from the repo root: python3 src/scripts/bake-ground-textures.py
"""
import numpy as np
from PIL import Image, ImageDraw

DIR = "assets/textures/photoreal/"
rng = np.random.default_rng(1973)


def read(name):
    return np.asarray(Image.open(DIR + name + ".webp").convert("RGB")).astype(np.float32) / 255


def save(name, a, quality=90):
    Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)).save(DIR + name + ".webp", quality=quality, method=6)


def noise(n, power, low=1.0, sx=1.0):
    fy, fx = np.meshgrid(np.fft.fftfreq(n) * n, np.fft.fftfreq(n) * n, indexing="ij")
    f = np.hypot(fx * sx, fy)
    f[f < low] = np.inf
    a = np.fft.ifft2(np.fft.fft2(rng.standard_normal((n, n))) / f**power).real
    return ((a - a.mean()) / a.std()).astype(np.float32)


def asphalt():
    a = read("asphalt-color")
    red = np.clip((a[..., 0] - np.maximum(a[..., 1], a[..., 2])) * 9, 0, 1)[..., None]
    grey = np.minimum(a[..., 1], a[..., 2])[..., None]
    save("asphalt-color", a * (1 - red) + grey * 0.5 * red)


def paving():
    c, orm = read("paving-color"), read("paving-orm")
    n = orm.shape[0]
    small = np.asarray(Image.fromarray((c * 255).astype(np.uint8)).resize((n, n), Image.BOX)).astype(np.float32)
    joint = (small[..., 1] - small[..., 2] > 16) | (small.max(-1) < 92)
    # Thicken the joints a little so neighbouring stones do not run together, then number the stones.
    for axis in (0, 1):
        joint = joint | np.roll(joint, 1, axis) | np.roll(joint, -1, axis)
    im = Image.fromarray(np.where(joint, 0, 1).astype(np.int32), "I")
    label = 2
    stones = np.asarray(im).copy()
    for y in range(0, n, 6):
        for x in range(0, n, 6):
            if stones[y, x] == 1:
                ImageDraw.floodfill(im, (x, y), label)
                stones = np.asarray(im).copy()
                label += 1
    size = np.bincount(stones.ravel(), minlength=label)
    value = rng.uniform(0.05, 0.95, label)
    value[size < 60] = 0.5
    value[:2] = 0.5
    tone = value[stones].astype(np.float32)
    known = stones > 1
    for _ in range(5):  # let each stone's number run out under its joint
        for axis, step in ((0, 1), (0, -1), (1, 1), (1, -1)):
            t, k = np.roll(tone, step, axis), np.roll(known, step, axis)
            fill = ~known & k
            tone[fill] = t[fill]; known = known | fill
    print("paving stones:", int((size[2:] >= 60).sum()))
    save("paving-orm", np.dstack([orm[..., 0], orm[..., 1], tone]), 95)


def paint():
    n = 512
    v = 0.93 + noise(n, 1.4) * 0.014 + noise(n, 0.4) * 0.008
    save("paint-color", np.dstack([v, v * 0.995, v * 0.98]), 85)


def grain():
    n = 1024
    yy, xx = np.meshgrid(np.arange(n), np.arange(n), indexing="ij")
    height = noise(n, 1.1, 4) * 0.10 + noise(n, 0.35) * 0.05
    tone = 0.5 + noise(n, 0.9, 3) * 0.045 + noise(n, 0.15) * 0.028
    for _ in range(26):  # sweeps of the power float
        cx, cy, r = rng.uniform(0, n, 2).tolist() + [rng.uniform(120, 420)]
        dx, dy = (xx - cx + n / 2) % n - n / 2, (yy - cy + n / 2) % n - n / 2
        d, a = np.hypot(dx, dy) - r, np.arctan2(dy, dx)
        arc = np.exp(-(d / rng.uniform(5, 16)) ** 2) * np.clip(np.cos(a - rng.uniform(0, 6.3)) * 1.6 - 0.4, 0, 1)
        ripple = arc * np.sin(d * rng.uniform(0.5, 1.1))
        height += ripple * 0.10; tone += ripple * 0.022 + arc * 0.02
    pits = np.zeros((n, n), np.float32); stone = np.zeros((n, n), np.float32)
    for k in range(2600):
        big = k % 14 == 0
        r = rng.uniform(2.2, 4.6) if big else rng.uniform(0.7, 1.9)
        cx, cy, m = rng.uniform(0, n), rng.uniform(0, n), int(r + 3)
        ox, oy = np.meshgrid(np.arange(-m, m + 1), np.arange(-m, m + 1))
        ix, iy = (int(cx) + ox) % n, (int(cy) + oy) % n
        blob = np.clip(r - np.hypot(ox - cx % 1, (oy - cy % 1) * rng.uniform(0.7, 1.3)), 0, 1)
        target = stone if k % 3 == 0 else pits
        target[iy, ix] = np.maximum(target[iy, ix], blob * (rng.uniform(-1, 1) if target is stone else 1))
    cracks = np.zeros((n, n), np.float32)
    for _ in range(4):  # hairlines, wandering and forking
        walkers = [(rng.uniform(0, n), rng.uniform(0, n), rng.uniform(0, 6.3), int(rng.uniform(300, 600)))]
        while walkers:
            x, y, a, left = walkers.pop(); course = a
            for _ in range(left):
                a += rng.normal(0, 0.3) + (course - a) * 0.12; x += np.cos(a); y += np.sin(a)
                cracks[int(y) % n, int(x) % n] = 1
                if rng.random() < 0.003: walkers.append((x, y, a + rng.choice([-0.9, 0.9]), left // 2))
    soft = (cracks * 2 + np.roll(cracks, 1, 0) + np.roll(cracks, 1, 1)) / 2
    height -= pits * 0.75 + np.clip(soft, 0, 1) * 0.5; height += np.abs(stone) * 0.12
    tone -= pits * 0.17 + np.clip(soft, 0, 1) * 0.09; tone += stone * 0.09
    gx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) * 0.5
    gy = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) * 0.5
    save("grain", np.dstack([tone, 0.5 - gx, 0.5 - gy]), 88)


asphalt(); paving(); paint(); grain()
