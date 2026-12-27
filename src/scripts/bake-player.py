#!/usr/bin/env python3
"""Paints the player's skin, clothes and hard hat for assets/Pete.glb.

  python3 src/scripts/bake-player.py /tmp/player
  node src/scripts/dress-player.mjs /tmp/player        # puts the pictures into the GLB

Needs `pip install bpy numpy scipy pillow embreex`. The scan in assets/Pete.fbx carries 4096 px pictures; the game had
1024 px ones, all colour, no gloss. This keeps them at 2048 and adds what a photograph of worn clothes has: shade where
one layer lies on another, silver tape on the vest, sun and dirt, scuffs on the hat. Alpha of the colour picture is
ROUGHNESS (the body is opaque), so no extra texture is read. Also bakes player-cloth.webp: rg = twill as a normal,
b = how deep the vest's knit is."""
import sys, subprocess, math
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, distance_transform_edt, binary_opening, zoom
import bpy
from embreex import rtcore_scene as rtcs
from embreex.mesh_construction import TriangleMesh

ROOT = Path(__file__).resolve().parents[2]; OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/player"); OUT.mkdir(parents=True, exist_ok=True)
N, B = 2048, 1024                                             # the pictures, and the size positions and shade are worked out at
rng = np.random.default_rng(17)

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.fbx(filepath=str(ROOT / "assets/Pete.fbx"))
def picture(name, size=N, mode="RGB"):
    im = bpy.data.images[name]; p = OUT / f"_{name}.png"; p.write_bytes(im.packed_file.data)
    return np.asarray(Image.open(p).convert(mode).resize((size, size), Image.LANCZOS), np.float32) / 255
colour, normal, gloss, shine = picture("file1"), picture("file3"), picture("file6", mode="L"), picture("file5")

# ── Where every texel sits on the body ──────────────────────────────────────
PARTS = ["Body", "Boots", "Helmet", "Vest", "Shirt", "Pants"]
part = np.full((B, B), -1, np.int8); where = np.zeros((B, B, 3), np.float32); facing = np.zeros((B, B, 3), np.float32)
tris = []
for k, name in enumerate(PARTS):
    o = bpy.data.objects["Ch17_" + name]; me = o.data; me.calc_loop_triangles(); m = np.array(o.matrix_world)
    P = np.array([v.co for v in me.vertices]) @ m[:3, :3].T + m[:3, 3]
    nor = np.array([c.vector for c in me.corner_normals]) @ m[:3, :3].T; nor /= np.linalg.norm(nor, axis=1, keepdims=True)
    uv = np.array([d.uv for d in me.uv_layers[0].data]); T = np.array([t.loops for t in me.loop_triangles]); V = np.array([t.vertices for t in me.loop_triangles])
    tris.append(P[V])
    pix = np.c_[uv[:, 0] % 1.0001, 1 - uv[:, 1] % 1.0001] * B - .5
    for t, v in zip(T, V):
        a, b, c = pix[t]; lo = np.maximum(np.floor(pix[t].min(0)).astype(int) - 1, 0); hi = np.minimum(np.ceil(pix[t].max(0)).astype(int) + 2, B)
        det = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
        if abs(det) < 1e-9 or (hi <= lo).any(): continue
        y, x = np.mgrid[lo[1]:hi[1], lo[0]:hi[0]]
        w1 = ((x - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (y - a[1])) / det; w2 = ((b[0] - a[0]) * (y - a[1]) - (x - a[0]) * (b[1] - a[1])) / det; w0 = 1 - w1 - w2
        edge = -1.2 / max(1, math.sqrt(abs(det))); i = (w0 > edge) & (w1 > edge) & (w2 > edge)
        w = np.stack([w0[i], w1[i], w2[i]], 1); part[y[i], x[i]] = k; where[y[i], x[i]] = w @ P[v]; facing[y[i], x[i]] = w @ nor[t]
mesh = np.concatenate(tris).astype(np.float32); print("covered", (part >= 0).mean().round(3), "height", mesh[..., 2].min().round(3), mesh[..., 2].max().round(3))

# ── Shade: how much open air each texel sees within a hand's width ──────────
scene = rtcs.EmbreeScene(); TriangleMesh(scene, mesh)
on = np.argwhere(part >= 0); p, n = where[on[:, 0], on[:, 1]], facing[on[:, 0], on[:, 1]]; n = n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-6)
t = np.cross(n, np.where(np.abs(n[:, 2:]) < .9, [[0, 0, 1.]], [[1., 0, 0]])); t /= np.linalg.norm(t, axis=1, keepdims=True); b = np.cross(n, t)
RAYS, FAR = 36, .11; seen = np.zeros(len(p), np.float32)
for r in range(RAYS):
    u = (r + rng.random(len(p))) / RAYS; a = rng.random(len(p)) * 2 * math.pi; s = np.sqrt(u)[:, None]
    d = t * s * np.cos(a)[:, None] + b * s * np.sin(a)[:, None] + n * np.sqrt(1 - u)[:, None]
    dist = scene.run((p + n * .0025).astype(np.float32), d.astype(np.float32), query="DISTANCE"); seen += np.clip(dist / FAR, 0, 1) ** .6
air = np.ones((B, B), np.float32); air[on[:, 0], on[:, 1]] = seen / RAYS
def bleed(a, mask):                                           # carry the edge of each island outwards, or seams show
    i = distance_transform_edt(~mask, return_distances=False, return_indices=True); return a[i[0], i[1]]
mask = part >= 0; air = bleed(air, mask); part = bleed(part, mask); where = bleed(where, mask); facing = bleed(facing, mask)
air = gaussian_filter(air, 1.2)
up = lambda a: np.asarray(Image.fromarray(a.astype(np.float32)).resize((N, N), Image.BILINEAR))
air = up(air); height, front = up(where[..., 2]), up(where[..., 1]); side = up(where[..., 0]); roof = up(facing[..., 2])
is_ = {name: np.asarray(Image.fromarray(((part == k) * 255).astype(np.uint8)).resize((N, N), Image.NEAREST)) > 127 for k, name in enumerate(PARTS)}
H = mesh[..., 2].max(); print("air p5/p50", np.percentile(air, [5, 50]).round(2))

def noise(scale, seed):                                       # soft blotches, 0 to 1
    r = np.random.default_rng(seed).random((max(2, int(N / scale)),) * 2).astype(np.float32)
    a = np.asarray(Image.fromarray(r).resize((N, N), Image.BICUBIC)); return np.clip(a, 0, 1)
fbm = lambda s, seed: sum(noise(s / 2 ** k, seed + k) * .5 ** k for k in range(5)) / 1.9375
def step(a, lo, hi): t = np.clip((a - lo) / (hi - lo), 0, 1); return t * t * (3 - 2 * t)
def mix(a, b, k): k = np.asarray(k)[..., None]; return a * (1 - k) + np.asarray(b, np.float32) * k
broad, fine, speck = fbm(420, 3), fbm(70, 20), fbm(16, 40)
rough = np.clip(1 - gloss, .1, 1)
grey = lambda c: c @ np.array([.3, .59, .11], np.float32)

# ── The vest: knitted polyester, sewn-on tape with a silver strip, worn outdoors ─────────────
v = is_["Vest"]; c = colour.copy()
yellow = v & (c[..., 1] - c[..., 2] > .33) & (c[..., 1] > .52); yellow = binary_opening(yellow, iterations=2)
inside = distance_transform_edt(yellow); wide = 13 * N / 2048 * 2
silver = step(inside, wide * .36, wide * .44) * yellow
cloth = v & ~yellow & (c[..., 0] > .55)
worn = step(broad, .42, .72); hem = step(1.12 - height / H * 1.83 * 1., .0, .16)
faded = mix(c, grey(c)[..., None] * np.array([1.18, .92, .80]), .20 + .16 * worn * step(roof, -.1, .8))
faded = faded * np.array([.90, .97, 1.0]) * (.86 + .22 * fine)[..., None]
c = np.where(cloth[..., None], faded, c)
lime = mix(c, grey(c)[..., None] * np.array([1.05, 1.08, .55]), .25)
c = np.where(yellow[..., None], lime, c)
crease = .92 + .14 * noise(9, 71)                             # the strip is stuck on, and cracks where it folds
strip = np.array([.66, .67, .66], np.float32) * (crease * (1 - .16 * step(speck, .56, .72)))[..., None]
c = mix(c, strip, silver)
stitch = yellow & (np.abs(inside - wide * .17) < 1.1)
c = np.where(stitch[..., None], c * .74, c)
grime = np.clip(step(fbm(170, 90), .46, .74) * .45 + (1 - air) * .7 + step(speck, .60, .72) * .15, 0, .8) * np.where(yellow, .32, 1)
c = np.where(v[..., None], mix(c, np.array([.20, .155, .11]), grime * .62), c)
rough = np.where(cloth, .86, np.where(yellow, .62, rough)); rough = rough * (1 - silver) + silver * (.34 + .3 * speck)

# ── The hard hat: moulded plastic, knocked about ────────────────────────────
h = is_["Helmet"]; lines = Image.new("L", (N, N)); from PIL import ImageDraw; pen = ImageDraw.Draw(lines)
for _ in range(620):                                          # scuffs, mostly short, in families
    x, y = rng.random(2) * [N * .33, N * .2] + [N * .24, N * .26]; a = rng.normal(.5, .7); L = rng.exponential(16) + 4; q = rng.normal(0, .25)
    pen.line([(x, y), (x + math.cos(a) * L * .5, y + math.sin(a) * L * .5), (x + math.cos(a + q) * L, y + math.sin(a + q) * L)], fill=int(rng.integers(70, 255)), width=1)
scuff = gaussian_filter(np.asarray(lines, np.float32) / 255, .55)
dust = np.clip(step(fbm(200, 60), .45, .75) * .55 + (1 - air) * .9, 0, 1)
shell = c * (.93 + .1 * broad)[..., None]; shell = mix(shell, np.array([.33, .29, .23]), dust * .42); shell = mix(shell, np.array([.52, .50, .46]), scuff * .55)
c = np.where(h[..., None], shell, c); rough = np.where(h, np.clip(.36 + .28 * dust + .35 * scuff + .12 * (speck - .5), .25, .85), rough)

# ── Shirt, trousers, boots ──────────────────────────────────────────────────
s = is_["Shirt"] | is_["Pants"]
c = np.where(s[..., None], c * (.9 + .2 * fine)[..., None], c); rough = np.where(s, .9, rough)
bo = is_["Boots"]; c = np.where(bo[..., None], mix(c, np.array([.24, .19, .14]), np.clip((1 - air) * .6 + .25 * step(broad, .4, .7), 0, .7)), c); rough = np.where(bo, np.clip(.95 - gloss * .55, .5, .95), rough)

# ── Skin: the scan's hands are far pinker than the face; tone, stubble, a day's work ──────────
k = is_["Body"]; hands = k & (np.abs(side) > .55)
hand = c * np.array([1.12, 1.18, 1.04]); c = np.where(hands[..., None], hand, c)
eye = k & (N * .19 < np.arange(N)[None, :]) & (np.arange(N)[None, :] < N * .265) & (np.arange(N)[:, None] < N * .085)
face = k & ~hands & ~eye
c = np.where(face[..., None], c * (.95 + .1 * speck)[..., None] * np.array([.965, .985, .955]), c)
soot = step(fbm(90, 130), .56, .74) * .30 * face
c = mix(c, np.array([.30, .23, .18]), soot)
rough = np.where(k & ~eye, np.clip(1.02 - gloss * 1.05 + soot * .3, .40, .85), np.where(eye, .12, rough))

shade = 1 - (1 - air) * np.where(k, .55, .8)
c = np.clip(c * shade[..., None], 0, 1)
Image.fromarray((np.dstack([c, np.clip(rough, 0, 1)]) * 255 + .5).astype(np.uint8), "RGBA").save(OUT / "body.webp", quality=88, alpha_quality=70, method=6, exact=True)
flat = normal * 2 - 1
# Smooth plastic: keep the mould lines, drop the scanner's ripples.
soft = np.dstack([gaussian_filter(flat[..., i], 2.2) for i in range(3)]); flat = np.where(h[..., None], soft, flat)
flat /= np.maximum(np.linalg.norm(flat, axis=2, keepdims=True), 1e-5)
Image.fromarray(((flat * .5 + .5) * 255 + .5).astype(np.uint8)).save(OUT / "normal.webp", quality=90, method=6)
hair = Image.open(OUT / "_file7.png") if (OUT / "_file7.png").exists() else None
picture("file7", 1024, "RGBA"); im = Image.open(OUT / "_file7.png").convert("RGBA").resize((1024, 1024), Image.LANCZOS); a = np.asarray(im, np.float32) / 255
g = grey(a[..., :3])[..., None]; tone = np.array([.23, .15, .095]) * (.55 + 1.5 * g) + .02
Image.fromarray((np.dstack([np.clip(tone, 0, 1), np.clip(a[..., 3] * 1.25, 0, 1)]) * 255).astype(np.uint8), "RGBA").save(OUT / "hair.webp", quality=82, method=6, exact=True)

# ── Cloth close up, 256 px a tile ───────────────────────────────────────────
S = 256; y, x = np.mgrid[0:S, 0:S].astype(np.float32); two = 2 * np.pi / S; wob = sum(np.roll(gaussian_filter(rng.random((S, S)), 6, mode="wrap"), k) for k in (0,)); wob = (wob - wob.mean()) / wob.std()
rib = np.abs(np.sin((x + y) * two * 8 + wob * .35)) ** .7 * (.82 + .18 * np.cos((x - y) * two * 24)); rib = gaussian_filter(rib, .7, mode="wrap") + wob * .05
gx, gy = (np.roll(rib, -1, 1) - np.roll(rib, 1, 1)), (np.roll(rib, -1, 0) - np.roll(rib, 1, 0))
row = np.floor(y / 16); knit = np.minimum(np.abs(np.sin(((x + 8 * (row % 2)) * two * 8))), 1) * np.abs(np.sin(y * two * 8)); knit = gaussian_filter(step(knit, .35, .8), .9, mode="wrap")
Image.fromarray((np.clip(np.dstack([.5 - gx * 1.1, .5 + gy * 1.1, knit]), 0, 1) * 255).astype(np.uint8)).save(ROOT / "assets/textures/player-cloth.webp", quality=92, method=6)
for f in OUT.glob("_*.png"): f.unlink()
print([(f.name, f.stat().st_size // 1024) for f in OUT.iterdir()])
