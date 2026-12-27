#!/usr/bin/env python3
"""Bakes the fronts of the distant city: assets/textures/city/fronts-color.webp and fronts-relief.webp.

    python3 src/scripts/bake-city-fronts.py [folder for preview sheets]

A front is built here as real relief, in metres: walls, piers, sills, sashes, balconies. From that relief come
the picture (with soft shade in the corners and the dirt that runs down under the ledges) and the heights that
src/modules/skyline.ts uses for the sun's shadows and for looking into the reveals.

Two layers per kind of front, each four bays wide and four storeys tall:
  - the shaft, which repeats
  - the ends: the lower half is the ground floor and the one above, the upper half the top storey and its cornice
and a last layer with bare wall (lower half) and machine louvres (upper half).
  color  = colour, square root of linear. Where `tint` is 1 it is a grey that the tower's own colour multiplies.
  relief = R height (0 = .5 m behind the wall, 1 = 1.5 m in front), G glass, B tint
The bay and storey sizes in FRONTS must match FRONT_SIZES in skyline.ts.
"""
import os, sys
import numpy as np
from PIL import Image, ImageFilter

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..")
OUT = os.path.join(ROOT, "assets", "textures", "city")
S, KEEP, COLS = 1024, 512, 4   # drawn at, kept at, layers per row of the sheet
rng = np.random.default_rng(7)

WHITE, CREAM, BLACK, BRONZE, STEEL, GREEN = (.62, .60, .55), (.5, .45, .35), (.035, .037, .04), (.10, .075, .05), (.32, .34, .36), (.09, .15, .12)


def smooth(size, cells_x, cells_y):
    """Noise that repeats at the tile's edges."""
    small = rng.random((cells_y, cells_x)).astype(np.float32)
    three = np.tile(small, (3, 3))
    big = Image.fromarray(three).resize((size * 3, size * 3), Image.BICUBIC)
    return np.asarray(big)[size:2 * size, size:2 * size]


def blur(a, px, wrap_y=True):
    pad = int(px * 3) + 2
    a = np.pad(a, ((0, 0), (pad, pad)), "wrap"); a = np.pad(a, ((pad, pad), (0, 0)), "wrap" if wrap_y else "edge")
    lo, hi = float(a.min()), float(a.max()) + 1e-6
    for axis in (0, 1):   # three box passes each way are a gaussian near enough
        for _ in range(3):
            r = max(1, int(px)); c = np.cumsum(np.insert(a, 0, 0, axis=axis), axis=axis, dtype=np.float64)
            n = a.shape[axis]; i0 = np.clip(np.arange(n) - r, 0, n); i1 = np.clip(np.arange(n) + r + 1, 0, n)
            shape = (-1, 1) if axis == 0 else (1, -1)
            a = ((np.take(c, i1, axis) - np.take(c, i0, axis)) / (i1 - i0).reshape(shape)).astype(np.float32)
    return a[pad:-pad, pad:-pad]


class Front:
    def __init__(self, bay, storey, ends=False):
        self.bay, self.storey, self.ends = bay, storey, ends
        self.W, self.H = bay * 4, storey * 4
        self.h = np.zeros((S, S), np.float32); self.c = np.ones((S, S, 3), np.float32) * .7
        self.g = np.zeros((S, S), np.float32); self.t = np.ones((S, S), np.float32)
        self.x = (np.arange(S) + .5) / S * self.W; self.y = (np.arange(S) + .5) / S * self.H
        self.X, self.Y = np.meshgrid(self.x, self.y)

    def spans(self, x0, x1):
        a, b = int(round(x0 / self.W * S)), int(round(x1 / self.W * S))
        for k in (-S, 0, S):
            lo, hi = max(0, a + k), min(S, b + k)
            if hi > lo: yield slice(lo, hi)

    def rows(self, y0, y1):
        return slice(max(0, int(round(y0 / self.H * S))), min(S, int(round(y1 / self.H * S))))

    def fill(self, x0, x1, y0, y1, h=None, c=None, tint=0., glass=0., mask=None, wear=.06):
        r = self.rows(y0, y1)
        for s in self.spans(x0, x1):
            shape = self.h[r, s].shape
            m = np.ones(shape, bool) if mask is None else mask[r, s]
            if h is not None: self.h[r, s] = np.where(m, h, self.h[r, s])
            if c is not None:
                tone = 1 + wear * (rng.random() * 2 - 1)
                self.c[r, s] = np.where(m[..., None], np.asarray(c, np.float32) * tone, self.c[r, s]); self.t[r, s] = np.where(m, tint, self.t[r, s])
            self.g[r, s] = np.where(m, glass, self.g[r, s])

    # -- materials: greys that the tower's colour multiplies
    def brick(self, x0, x1, y0, y1, h=0., tone=1., tint=1., course=.1, length=.29):
        row = np.floor(self.Y / course); col = np.floor(self.X / length + .5 * (row % 2))
        lot = rng.random(4096).astype(np.float32)[((row * 73 + col * 151) % 4096).astype(int)]
        joint = (self.Y / course % 1 < .16) | ((self.X / length + .5 * (row % 2)) % 1 < .05)
        shade = np.where(joint, .74, .56 + .34 * lot) * tone
        self.paint(x0, x1, y0, y1, h + np.where(joint, -.012, 0), shade, tint)

    def stone(self, x0, x1, y0, y1, h=0., tone=1., tint=1., course=.62, length=1.25, joint=.02):
        row = np.floor(self.Y / course); col = np.floor(self.X / length + .5 * (row % 2))
        lot = rng.random(4096).astype(np.float32)[((row * 73 + col * 151) % 4096).astype(int)]
        gap = ((self.Y % course) < joint) | ((self.X / length + .5 * (row % 2)) % 1 * length < joint)
        self.paint(x0, x1, y0, y1, h - .03 * gap, np.where(gap, .42, .74 + .16 * lot) * tone, tint)

    def concrete(self, x0, x1, y0, y1, h=0., tone=1., tint=1.):
        n = .5 * smooth_of("a") + .3 * smooth_of("b") + .2 * smooth_of("c")
        self.paint(x0, x1, y0, y1, h, (.62 + .34 * n) * tone, tint)

    def paint(self, x0, x1, y0, y1, h, shade, tint):
        r = self.rows(y0, y1); h = np.broadcast_to(h, (S, S)); shade = np.broadcast_to(shade, (S, S))
        for s in self.spans(x0, x1):
            self.h[r, s] = h[r, s]; self.c[r, s] = shade[r, s][..., None] * .84; self.t[r, s] = tint; self.g[r, s] = 0

    # -- parts
    def window(self, x0, x1, y0, y1, deep=.24, frame=WHITE, cols=1, rows=2, bar=.055, edge=.08, arch=0., split=None):
        mask = None
        if arch:
            mid, half = (x0 + x1) / 2, (x1 - x0) / 2
            dx = (self.X - mid + self.W / 2) % self.W - self.W / 2
            mask = (self.Y < y1 - arch) | ((dx / half) ** 2 + ((self.Y - (y1 - arch)) / arch) ** 2 < 1)
        self.fill(x0, x1, y0, y1, -deep + .07, frame, mask=mask)
        inner = None
        if arch:
            inner = (self.Y < y1 - arch) | ((dx / (half - edge)) ** 2 + ((self.Y - (y1 - arch)) / (arch - edge)) ** 2 < 1)
        ys = [y0 + edge] + ([y0 + (y1 - y0) * k for k in split] if split else [y0 + (y1 - y0) * k / rows for k in range(1, rows)]) + [y1 - edge]
        for i in range(cols):
            a = x0 + edge + (x1 - x0 - 2 * edge) * i / cols + (bar / 2 if i else 0); b = x0 + edge + (x1 - x0 - 2 * edge) * (i + 1) / cols - (bar / 2 if i < cols - 1 else 0)
            for j in range(len(ys) - 1):
                self.fill(a, b, ys[j] + (bar / 2 if j else 0), ys[j + 1] - (bar / 2 if j < len(ys) - 2 else 0), -deep, (.05, .06, .07), glass=1., mask=inner, wear=.3)

    def unit(self, mid, y, w=.62):  # a window air conditioner
        self.fill(mid - w / 2, mid + w / 2, y, y + .42, .22, (.42, .41, .37)); self.fill(mid - w / 2 + .05, mid + w / 2 - .05, y + .06, y + .36, .2, (.14, .14, .13))

    def ledge(self, y0, y1, h, tone=1., tint=1., material="stone"):
        getattr(self, material)(0, self.W, y0, y1, h, tone, tint) if material != "stone" else self.stone(0, self.W, y0, y1, h, tone, tint, course=9)

    def finish(self):
        """Corner shade, and what the rain leaves under every ledge."""
        wrap = not self.ends
        shade = np.ones((S, S), np.float32)
        for metres, k in ((.12, .9), (.45, .55), (1.3, .22)):
            shade -= k * np.clip(blur(self.h, metres / self.W * S, wrap) - self.h, 0, .6)
        shade = np.clip(shade, .3, 1)
        dirt = np.zeros((S, S), np.float32); run = np.zeros(S, np.float32); last = self.h[0].copy(); fade = np.exp(-self.H / S / 1.1)
        streak = np.clip(smooth(S, 170, 2) * 1.5 - .35, 0, 1)
        for _ in range(2 if wrap else 1):
            for y in range(S - 1, -1, -1):
                drop = np.clip(last - self.h[y] - .05, 0, .5) * 2.2
                run = np.maximum(run * fade, drop); last = self.h[y]; dirt[y] = run
        grime = np.clip(dirt * streak, 0, 1) * .5
        self.c *= (shade * (1 - grime * (1 - .6 * self.g)))[..., None]


_noise = {}
def smooth_of(k):
    if k not in _noise: _noise[k] = smooth(S, *{"a": (5, 4), "b": (23, 6), "c": (150, 140)}[k])
    return _noise[k]


def shops(f, y1, accent=BLACK, material="stone", tone=.9, glass_to=None):
    """A row of shop windows and doors between piers, with a sign band over them."""
    B = f.bay
    getattr(f, material)(0, f.W, 0, y1, 0, tone)
    for i in range(4):
        a, b, top = B * i + .42, B * (i + 1) - .42, (glass_to or y1 - .95)
        if i == 1:
            f.window(a, b, .02, top, .4, accent, cols=3, rows=1, split=[.76], edge=.1)
        else:
            f.fill(a, b, 0, .55, .02, tuple(.6 * v + .02 for v in accent)); f.window(a, b, .55, top, .3, accent, cols=2, rows=1, split=[.8], edge=.09)
        f.fill(a - .1, b + .1, top + .06, y1 - .22, .1, accent); f.fill(a + .5, b - .5, top + .22, y1 - .4, .12, CREAM)
    f.ledge(y1 - .16, y1 + .06, .22, 1.05)


# 0: brick apartment house from before the war -------------------------------------------------------------
def prewar(f):
    B, F = f.bay, f.storey
    def floor(y, i, r, fancy=False):
        m = B * (i + .5)
        for d in ((-.62, .62) if i % 2 == 0 else (0,)):
            w = .47 if i % 2 == 0 else .62
            f.window(m + d - w, m + d + w, y + .85, y + 2.72, .2, WHITE if (i + r) % 5 else GREEN, rows=2)
            f.stone(m + d - w - .1, m + d + w + .1, y + .7, y + .85, .1, 1.25, .55, 9, 9)
            f.stone(m + d - w - .12, m + d + w + .12, y + 2.72, y + 2.98, .05, 1.2, .55, 9, 9)
            if (i * 7 + r * 3) % 5 == 1: f.unit(m + d, y + .92)
    f.brick(0, f.W, 0, f.H)
    if not f.ends:
        for r in range(4):
            for i in range(4): floor(r * F, i, r)
        return
    f.brick(0, f.W, 0, f.H)
    shops(f, F + .25, GREEN)
    f.stone(0, f.W, F + .3, 2 * F, .03, 1.15, .6)
    for i in range(4): f.window(B * i + .7, B * (i + 1) - .7, F + 1.0, F + 2.9, .24, WHITE, cols=2, rows=2, arch=.0)
    f.ledge(2 * F - .3, 2 * F - .02, .24, 1.25, .5)
    y = 2 * F
    f.ledge(y + .05, y + .3, .12, 1.2, .5)
    for i in range(4):
        m = B * (i + .5)
        f.stone(m - 1.02, m + 1.02, y + .75, y + 3.0, .06, 1.2, .5, 9, 9, 0)
        f.window(m - .8, m + .8, y + .85, y + 2.85, .24, WHITE, cols=2, rows=2, arch=.75)
    f.brick(0, f.W, y + F + .1, y + F + .6, .05, .8)
    f.ledge(y + F + .6, y + F + .8, .14, 1.2, .5)
    for k in range(int(f.W / .6)): f.stone(k * .6 + .12, k * .6 + .42, y + F + .8, y + F + 1.45, .34, 1.1, .5, 9, 9, 0)
    f.ledge(y + F + 1.45, y + F + 1.95, .62, 1.25, .5)
    f.brick(0, f.W, y + F + 1.95, f.H - .2, 0, .95); f.ledge(f.H - .22, f.H, .12, 1.2, .5)


# 1: limestone, upright: piers running to the sky between dark ornamented panels ------------------------------
def deco(f):
    B, F = f.bay, f.storey
    def bays(y0, y1, floors, start):
        for i in range(4):
            for k, (a, b) in enumerate(((.5, 1.42), (1.58, 2.5))):
                a, b = B * i + a, B * i + b
                f.fill(a, b, y0, y1, -.16, (.12, .10, .08), tint=.4)
                for r in range(floors):
                    y = start + r * F
                    f.window(a, b, y + .95, y + 2.95, .3, BRONZE, rows=2, edge=.06)
                    f.fill(a + .1, b - .1, y + 3.1, y + F + .8, -.1, (.17, .145, .115), tint=.4)   # the panel, and the zigzag on it
                    for q in range(3): f.fill(a + .16 + .1 * q, b - .16 - .1 * q, y + 3.2 + .3 * q, y + 3.36 + .3 * q, -.04, (.26, .22, .17), tint=.4)
    f.stone(0, f.W, 0, f.H, 0, 1.05, course=1.1, length=1.0, joint=.014)
    for i in range(5): f.stone(B * i - .3, B * i + .3, 0, f.H, .3, 1.12, course=1.85, length=9, joint=.014)
    for i in range(4): f.stone(B * i + 1.42, B * i + 1.58, 0, f.H, .12, 1.08, course=3.7, length=9, joint=.014)
    if not f.ends: return bays(0, f.H, 4, 0)
    f.stone(0, f.W, 0, 2 * F, .06, 1.1, course=.7, length=1.5, joint=.03)
    for i in range(4):
        a, b = B * i + .45, B * (i + 1) - .45
        f.fill(a - .16, b + .16, 0, 2 * F - 1.1, .14, (.05, .05, .05))
        f.window(a, b, .05 if i == 1 else .4, 2 * F - 1.3, .42, BRONZE, cols=3, rows=5, edge=.1)
        if i == 1: f.fill(a, b, 3.1, 3.5, .5, (.2, .16, .09))
    f.ledge(2 * F - .55, 2 * F - .1, .3, 1.15)
    y = 2 * F
    bays(y, y + F, 1, y)
    f.stone(0, f.W, y + F + .1, f.H, .02, 1.12, course=.9, length=1.4)
    for i in range(5):
        for k in range(4): f.stone(B * i - .34 + .07 * k, B * i + .34 - .07 * k, y + F + .1 + .75 * k, f.H - .75 * (3 - k), .34 - .06 * k, 1.15, course=9, length=9)
    for i in range(4):
        for k in range(5): f.fill(B * i + .55 + k * .4, B * i + .72 + k * .4, y + F + .5, f.H - .9, -.08, (.2, .17, .13), tint=.5)
    f.ledge(f.H - .4, f.H, .2, 1.2)


# 2: concrete flats with a balcony to every other bay --------------------------------------------------------
def flats(f):
    B, F = f.bay, f.storey
    def floor(y, r):
        f.concrete(0, f.W, y, y + .3, .06, 1.08)
        for i in range(4):
            a, b = B * i + .3, B * (i + 1) - .3
            if i % 2 == 0:
                f.window(a, b, y + .3, y + 2.6, .4, STEEL, cols=3, rows=1, edge=.07)
                f.concrete(a - .28, b + .28, y + .02, y + .24, 1.25, 1.15)                       # the slab
                if (i // 2 + r) % 3 == 1: f.fill(a - .24, b + .24, y + .24, y + 1.2, 1.18, (.13, .16, .17))
                else:
                    f.fill(a - .24, b + .24, y + 1.14, y + 1.2, 1.2, BLACK)
                    for k in np.arange(a - .2, b + .24, .17): f.fill(k, k + .04, y + .24, y + 1.14, 1.18, BLACK)
                if (i + r * 3) % 4 == 2: f.fill(b - .75, b - .1, y + .24, y + 1.0, .5, (.35, .32, .27))
                if (i + r) % 5 == 3:
                    for q, col in enumerate(((.45, .43, .4), (.3, .12, .08), (.1, .15, .26))): f.fill(a + .2 + q * .5, a + .58 + q * .5, y + .55, y + 1.2, 1.24, col)
            else:
                f.brick(a, b, y + .3, y + F, -.02, .92)
                f.window(a + .35, a + 1.55, y + 1.0, y + 2.55, .26, STEEL, cols=2, rows=1); f.window(b - 1.0, b - .35, y + 1.0, y + 2.55, .26, STEEL, rows=2)
                f.concrete(a + .27, a + 1.63, y + .88, y + 1.0, .08, 1.1); f.concrete(b - 1.08, b - .27, y + .88, y + 1.0, .08, 1.1)
                if (i + r) % 4 == 0: f.unit(a + .7, y + .2, .8)
    f.concrete(0, f.W, 0, f.H)
    if not f.ends:
        for r in range(4): floor(r * F, r)
        return
    f.concrete(0, f.W, 0, 2 * F, 0, .9)
    for i in range(4): f.window(B * i + .45, B * (i + 1) - .45, .1, F * 1.35, .5, BLACK, cols=4, rows=1, split=[.68], edge=.09)
    f.concrete(0, f.W, F * 1.35 + .1, F * 1.35 + .5, .9, 1.1)
    for i in range(4): f.window(B * i + .7, B * (i + 1) - .7, F * 1.35 + .75, 2 * F - .3, .25, STEEL, cols=4, rows=1)
    floor(2 * F, 1)
    f.concrete(0, f.W, 3 * F, f.H, 0, 1.); f.concrete(0, f.W, 3 * F, 3 * F + .3, .3, 1.15)
    for i in range(4): f.window(B * i + .5, B * (i + 1) - .5, 3 * F + .5, 3 * F + 1.7, .35, STEEL, cols=5, rows=1)
    f.concrete(0, f.W, f.H - 1.1, f.H, .16, 1.08); f.concrete(0, f.W, f.H - .16, f.H, .24, 1.2)


# 3: glass office tower: transoms, mullions, the grey glass that hides each floor --------------------------------
def curtain(f):
    B, F = f.bay, f.storey
    def floor(y, r):
        f.fill(0, f.W, y, y + F, -.1, (.05, .06, .07), glass=1.)
        for i in range(8): f.fill(B * i / 2, B * (i + 1) / 2, y, y + 1.05, -.09, (.075, .09, .1), glass=.45, wear=.25)
        for yy, w in ((y - .03, .07), (y + 1.05, .06), (y + 3.1, .035)): f.fill(0, f.W, yy, yy + w, .02, STEEL, tint=.6)
        for i in range(8): f.fill(B * i / 2 - .035, B * i / 2 + .035, y, y + F, .13, STEEL, tint=.6, wear=0)
    if not f.ends:
        for r in range(4): floor(r * F, r)
        return
    f.concrete(0, f.W, 0, 2 * F, 0, .55)
    f.window(0, f.W, .15, 2 * F - 1.5, .45, STEEL, cols=8, rows=1, split=[.36, .7], edge=.05, bar=.09)
    for i in range(4): f.concrete(B * i - .32, B * i + .32, 0, 2 * F - 1.3, .3, 1.1)
    f.fill(B * 1 + .35, B * 2 - .35, 2.75, 3.05, 1.3, STEEL)
    f.fill(0, f.W, 2 * F - 1.4, 2 * F - .1, .3, STEEL, tint=.6)
    floor(2 * F, 0)
    f.fill(0, f.W, 3 * F, f.H, -.2, (.04, .042, .045))
    for k in np.arange(0, F - .5, .24): f.fill(0, f.W, 3 * F + k, 3 * F + k + .12, .02, (.24, .25, .26), tint=.6)
    for i in range(8): f.fill(B * i / 2 - .05, B * i / 2 + .05, 3 * F, f.H, .16, STEEL, tint=.6, wear=0)
    f.fill(0, f.W, f.H - .5, f.H, .18, (.4, .42, .43), tint=.6)


# 4: post-war office block: long bands of window between bands of pale brick ------------------------------------
def ribbon(f):
    B, F = f.bay, f.storey
    def floor(y, r):
        f.brick(0, f.W, y, y + 1.2, .05, 1.05); f.stone(0, f.W, y + 1.12, y + 1.24, .14, 1.15, .7, 9, 9)
        f.brick(0, f.W, y + 3.15, y + F, .05, 1.05)
        for i in range(4):
            a, b = B * i, B * (i + 1)
            f.window(a + .12, b - .12, y + 1.24, y + 3.1, .18, STEEL, cols=3, rows=1, split=[.72], edge=.06)
            f.fill(a - .12, a + .12, y + 1.24, y + 3.15, -.06, (.28, .29, .29))
            if (i * 5 + r * 3) % 7 == 2: f.unit(a + .75, y + 1.27, .7)
    if not f.ends:
        for r in range(4): floor(r * F, r)
        return
    f.brick(0, f.W, 0, f.H, 0, 1.)
    shops(f, F + .4, STEEL, "stone", .8)
    floor(F + .3, 1); f.ledge(F + .3, F + .55, .3, 1.1, .5)
    f.ledge(2 * F - .1, 2 * F + .15, .14, 1.1, .7)
    floor(2 * F, 2)
    f.brick(0, f.W, 3 * F, f.H, .05, 1.); f.ledge(3 * F + .4, 3 * F + .62, .18, 1.1, .7)
    for i in range(4): f.fill(B * i + .9, B * (i + 1) - .9, 3 * F + 1.4, 3 * F + 2.2, -.12, (.08, .08, .08)); [f.fill(B * i + .9, B * (i + 1) - .9, 3 * F + 1.45 + q * .16, 3 * F + 1.53 + q * .16, -.04, (.3, .3, .29)) for q in range(5)]
    f.ledge(f.H - .45, f.H, .2, 1.15, .7)


# 5: cast concrete, every window deep in its own frame ------------------------------------------------------
def precast(f):
    B, F = f.bay, f.storey
    def cells(y0, floors):
        for r in range(floors):
            for i in range(8):
                a, b, y = B * i / 2, B * (i + 1) / 2, y0 + r * F
                for q in range(6):   # the frame slopes in
                    s = .10 + .035 * q
                    f.concrete(a + s, b - s, y + .5 + .06 * q, y + F - .22 - .03 * q, .3 - .11 * q, .98 - .03 * q)
                f.window(a + .3, b - .3, y + .86, y + F - .42, .34, BRONZE, rows=1, split=[.3] if (i + r) % 3 == 0 else None, edge=.05)
                f.fill(a - .012, a + .012, y, y + F, .24, (.2, .19, .17), tint=.8)
            f.fill(0, f.W, y0 + r * F - .015, y0 + r * F + .015, .24, (.2, .19, .17), tint=.8)
    f.concrete(0, f.W, 0, f.H, .3)
    if not f.ends: return cells(0, 4)
    f.concrete(0, f.W, 0, 2 * F, -.1, .8)
    f.window(0, f.W, .1, 2 * F - 1.6, .45, BRONZE, cols=12, rows=1, split=[.42], edge=.05)
    for i in range(4):
        for q in range(4): f.concrete(B * i - .5 + .07 * q, B * i + .5 - .07 * q, 0, 2 * F - 1.5, .1 + .1 * q, 1.)
    f.concrete(0, f.W, 2 * F - 1.6, 2 * F, .45, 1.08)
    cells(2 * F, 1)
    f.concrete(0, f.W, 3 * F, f.H, .3, 1.02)
    for i in range(16): f.concrete(B * i / 4 + .1, B * (i + 1) / 4 - .1, 3 * F + .5, f.H - .9, .1, .85)
    f.concrete(0, f.W, f.H - .5, f.H, .5, 1.1)


# 6: warehouse: brick piers, arched tops, big steel windows of small panes ---------------------------------------
def works(f):
    B, F = f.bay, f.storey
    def floor(y, r, arch=0.):
        for i in range(4):
            a, b = B * i + .5, B * (i + 1) - .5
            if arch: f.brick(a - .18, b + .18, y + .9, y + 3.5, .16, .85)
            f.window(a, b, y + .95, y + 3.3, .34, GREEN if i % 3 else BLACK, cols=7, rows=5, bar=.035, edge=.07, arch=arch)
            f.stone(a - .06, b + .06, y + .78, y + .95, .08, 1.2, .5, 9, 9)
            if not arch: f.fill(a - .1, b + .1, y + 3.3, y + 3.56, .0, (.16, .08, .05))  # a rusting steel lintel
            f.brick(a + .3, b - .3, y + .12, y + .62, -.08, .9)
            # some panes were replaced, one is painted over
            f.fill(a + .5, a + .92, y + 1.45, y + 1.85, -.33, (.2, .23, .22), glass=.3); f.fill(b - 1.3, b - .92, y + 2.4, y + 2.8, -.33, (.3, .3, .26))
    def piers(y0, y1):
        for i in range(5): f.brick(B * i - .36, B * i + .36, y0, y1, .2, 1.03)
    f.brick(0, f.W, 0, f.H, 0, .95)
    if not f.ends:
        for r in range(4): floor(r * F, r)
        return piers(0, f.H)
    f.brick(0, f.W, 0, 2 * F, 0, .85)
    for i in range(4):
        a, b = B * i + .5, B * (i + 1) - .5
        if i == 2:
            f.fill(a, b, 0, 3.4, -.3, (.13, .15, .16))
            for q in np.arange(0, 3.4, .16): f.fill(a, b, q, q + .1, -.24, (.2, .23, .24))
        else: f.window(a, b, .7, 3.4, .34, BLACK, cols=5, rows=4, bar=.05)
        f.fill(a - .3, b + .3, 3.6, 3.75, 1.2, (.12, .1, .09))
    floor(F, 1); piers(0, 2 * F); f.ledge(2 * F - .2, 2 * F, .28, 1.15, .5)
    y = 2 * F
    floor(y, 0, .9); piers(y, y + F + .4)
    for k in range(int(f.W / .46)): f.brick(k * .46, k * .46 + .24, y + F + .5, y + F + 1.1, .16, .95)
    f.brick(0, f.W, y + F + 1.1, f.H - .3, .22, 1.); f.ledge(f.H - .5, f.H - .25, .36, 1.2, .5); f.ledge(f.H - .25, f.H, .2, 1.1, .5)


# 7: new flats: metal panels, windows that never quite line up -------------------------------------------------
def panel(f):
    B, F = f.bay, f.storey
    shift = [(.35, 1.5, 2.0), (.9, 1.3, 1.2), (.2, 2.1, 2.0), (1.0, 1.7, 2.0)]
    def floor(y, r):
        for i in range(8): f.fill(B * i / 2 + .012, B * (i + 1) / 2 - .012, y + .012, y + F - .012, .0, (.74, .74, .74), tint=1., wear=.12)
        for i in range(4):
            off, w, tall = shift[(i + r * 3) % 4]
            a, b = B * i + off, min(B * i + off + w, B * (i + 1) - .12)
            f.window(a, b, y + 2.95 - tall, y + 2.95, .22, BLACK, cols=2 if w > 1.4 else 1, rows=1, edge=.05)
            f.fill(b, b + .1, y + 2.95 - tall, y + 2.95, .28, (.5, .27, .1) if (i + r) % 3 == 0 else BLACK)
    f.fill(0, f.W, 0, f.H, -.02, (.2, .2, .2), tint=1.)
    if not f.ends:
        for r in range(4): floor(r * F, r)
        return
    shops(f, F * 1.3, BLACK, "brick", .7, F * 1.3 - .8)
    f.fill(0, f.W, F * 1.3, 2 * F, .05, (.3, .3, .3), tint=.7); f.window(0, f.W, F * 1.3 + .4, 2 * F - .3, .2, BLACK, cols=12, rows=1)
    floor(2 * F, 2)
    for i in range(8): f.fill(B * i / 2 + .012, B * (i + 1) / 2 - .012, 3 * F, f.H - .3, .0, (.7, .7, .7), tint=1., wear=.12)
    f.fill(0, f.W, 3 * F - .06, 3 * F + .1, .35, BLACK); f.fill(0, f.W, f.H - .3, f.H, .1, (.3, .3, .3), tint=.5)
    for i in range(4): f.window(B * i + .3, B * (i + 1) - .3, 3 * F + .35, f.H - .9, .5, BLACK, cols=3, rows=1)


def bare(f):
    H = f.H / 2
    f.brick(0, f.W, 0, H, 0, .95)          # a party wall: brick, patched, with the mark of an old flue
    for k in range(9):
        x, y = rng.random() * f.W, rng.random() * (H - 2); f.concrete(x, x + .5 + 1.6 * rng.random(), y, y + .4 + 1.2 * rng.random(), .012, 1.05, .8)
    f.concrete(0, f.W, H - .02, H, .0, .9)
    f.fill(0, f.W, H, f.H, -.2, (.06, .06, .06))
    for k in np.arange(H, f.H, .25): f.fill(0, f.W, k, k + .13, .0, (.3, .31, .31), tint=.3)
    for i in range(9): f.fill(f.W * i / 8 - .06, f.W * i / 8 + .06, H, f.H, .08, (.36, .37, .37), tint=.3)


FRONTS = [(prewar, 3.4, 3.3), (deco, 3.0, 3.8), (flats, 4.2, 3.05), (curtain, 3.0, 3.9), (ribbon, 3.8, 3.6), (precast, 3.2, 3.6), (works, 4.6, 4.0), (panel, 3.3, 3.2)]


def main():
    layers = []
    for draw, bay, storey in FRONTS:
        for ends in (False, True):
            f = Front(bay, storey, ends); draw(f); f.finish(); layers.append(f)
    f = Front(4, 4, True); bare(f); f.finish(); layers.append(f)
    rows = -(-len(layers) // COLS)
    color, relief = Image.new("RGB", (COLS * KEEP, rows * KEEP)), Image.new("RGB", (COLS * KEEP, rows * KEEP))
    half = lambda a: (a[0::2, 0::2] + a[1::2, 0::2] + a[0::2, 1::2] + a[1::2, 1::2]) / 4
    for i, f in enumerate(layers):
        c = np.sqrt(np.clip(np.stack([half(f.c[..., k]) for k in range(3)], -1), 0, 1))
        r = np.stack([np.clip((half(f.h) + .5) / 2, 0, 1), half(f.g), half(f.t)], -1)
        r[..., 0] = np.round(r[..., 0] * 128) / 128
        at = (i % COLS * KEEP, i // COLS * KEEP)
        color.paste(Image.fromarray((c[::-1] * 255 + .5).astype(np.uint8)), at); relief.paste(Image.fromarray((r[::-1] * 255 + .5).astype(np.uint8)), at)
    os.makedirs(OUT, exist_ok=True)
    color.save(os.path.join(OUT, "fronts-color.webp"), quality=86, method=6)
    relief.save(os.path.join(OUT, "fronts-relief.webp"), lossless=True, method=4)
    for n in ("color", "relief"): print(n, os.path.getsize(os.path.join(OUT, f"fronts-{n}.webp")) // 1024, "KB")
    if len(sys.argv) > 1: color.save(os.path.join(sys.argv[1], "fronts.jpg"), quality=90); relief.save(os.path.join(sys.argv[1], "relief.jpg"), quality=85)


main()
