#!/usr/bin/env python3
"""Bake assets/textures/drones/plate.webp: the one tiling sheet behind the drones' armour (modules/drone_finish.ts).

R = scratches and brush marks (.5 is untouched), G = broad cloud (wear, stain), B = crackle lines (1 on a crack).
Needs numpy and Pillow. Run from the repo root: python3 src/scripts/bake-drone-plate.py
"""
import numpy as np
from PIL import Image

N = 1024
rng = np.random.default_rng(7331)


def spectrum(power, stretch=1.0, low=1.0):
    """Tiling noise with a 1/f^power spectrum; `stretch` > 1 draws it out along v."""
    fy, fx = np.meshgrid(np.fft.fftfreq(N) * N, np.fft.fftfreq(N) * N, indexing="ij")
    f = np.hypot(fx, fy * stretch)
    f[f < low] = np.inf
    n = np.fft.ifft2(np.fft.fft2(rng.standard_normal((N, N)).astype(np.float32)) / f**power).real
    rank = np.empty(N * N, np.float32)
    rank[np.argsort(n, axis=None)] = np.linspace(0, 1, N * N, dtype=np.float32)  # even spread, so thresholds mean area
    return rank.reshape(N, N)


def scratches():
    out = np.full((N, N), 0.5, np.float32) + (spectrum(0.55, 14) - 0.5) * 0.3
    for k in range(1500):
        long = k % 9 == 0
        length = rng.uniform(60, 330) if long else rng.uniform(8, 70)
        a = rng.normal(np.pi / 2, 0.22) if k % 4 else rng.uniform(0, np.pi)
        steps = np.arange(0, length, 0.5)
        bend = rng.normal(0, 0.0016)
        x = rng.uniform(0, N) + np.cumsum(np.cos(a + bend * steps)) * 0.5
        y = rng.uniform(0, N) + np.cumsum(np.sin(a + bend * steps)) * 0.5
        fade = np.sin(np.pi * steps / length) ** 0.5 * rng.uniform(0.12, 0.5)
        ix, iy = x.astype(int) % N, y.astype(int) % N
        np.maximum.at(out, (iy, ix), 0.5 + fade)
        np.minimum.at(out, (iy, (ix + 1) % N), 0.5 - fade * 0.5)  # the burr beside the cut
    return out


def crackle():
    cells = 15
    gx, gy = np.meshgrid(np.arange(cells), np.arange(cells))
    p = (np.stack([gx, gy], -1) + rng.uniform(0.08, 0.92, (cells, cells, 2))) / cells
    warp = [(spectrum(1.6) - 0.5) * 0.03, (spectrum(1.6) - 0.5) * 0.03]
    yy, xx = np.meshgrid(np.arange(N) / N, np.arange(N) / N, indexing="ij")
    xx, yy = xx + warp[0], yy + warp[1]
    f1 = np.full((N, N), 9.0); f2 = np.full((N, N), 9.0)
    for q in p.reshape(-1, 2):
        d = np.hypot((xx - q[0] + 0.5) % 1 - 0.5, (yy - q[1] + 0.5) % 1 - 0.5)
        f2 = np.where(d < f1, f1, np.minimum(f2, d)); f1 = np.minimum(f1, d)
    return np.clip(1 - (f2 - f1) / 0.0035, 0, 1)


sheet = np.stack([scratches(), spectrum(1.45) * 0.75 + spectrum(0.9) * 0.25, crackle()], -1)
Image.fromarray((np.clip(sheet, 0, 1) * 255 + 0.5).astype(np.uint8)).save("assets/textures/drones/plate.webp", quality=88, method=6)
