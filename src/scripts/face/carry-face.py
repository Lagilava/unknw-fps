#!/usr/bin/env python3
"""Moves the face shapes of a worker onto a newly built copy of him, without ICT-FaceKit.

  cp assets/models/crew/groundworker.glb /tmp/old.glb          # before build-site-crew.py
  python3 src/scripts/face/carry-face.py /tmp/old.glb groundworker

Every worker is cut from the same scan, so a point of the new face finds itself on the old one by its place on the sheet.
Whiskers move with the skin they are rooted in; the teeth and the inside of the mouth follow the lips."""
import sys, json, subprocess, tempfile, numpy as np
from pathlib import Path
from PIL import Image
from scipy.ndimage import uniform_filter
from scipy.spatial import cKDTree
HERE = Path(__file__).resolve().parent; ROOT = HERE.parents[2]; W = Path(tempfile.mkdtemp()); OLD, who = sys.argv[1:3]; NEW = f"assets/models/crew/{who}.glb"
def tool(way, file, tag): subprocess.run(["node", str(HERE / "face-mesh.mjs"), way, file, who, str(W / tag)], cwd=ROOT, check=True)
tool("out", OLD, "old"); tool("shapes", OLD, "old"); tool("out", NEW, "new")
r = lambda tag, f, n, t=np.float32: np.fromfile(W / tag / f"{f}.bin", t).reshape(-1, n)
P0, U0, P1, U1 = r("old", "position", 3), r("old", "uv", 2), r("new", "position", 3), r("new", "uv", 2); info = json.load(open(W / "old/shapes.json")); own0, own1 = len(P0), len(P1)
cell = lambda U, l, t, w, h: (U[:, 0] * 2 - 1 > l) & (U[:, 0] * 2 - 1 < l + w) & (U[:, 1] > t) & (U[:, 1] < t + h)      # hair on the shell half of the sheet
skin0, skin1 = U0[:, 0] < .5, U1[:, 0] < .5; hair = cell(U1, .765, .255, .225, .075); scale = 1 if np.ptp(P0[:, 1]) < 10 else 100; ids = np.where(skin0)[0]
key = lambda U, P: np.column_stack([U * 40, P / scale * 8]); d, i = cKDTree(key(U0[ids], P0[ids])).query(key(U1, P1)); near = np.where(skin1 & (d < .5), ids[i], -1)
sk1 = np.where(skin1)[0]; root = cKDTree(P1[sk1]).query(P1)[1]; near = np.where(hair, near[sk1[root]], near); print("matched", (near >= 0).sum(), "of", own1, "hair", hair.sum())
D = {k: (np.concatenate([r("old", f"shape_{k}_p", 3)[near] * (near >= 0)[:, None], r("old", f"shape_{k}_p", 3)[own0:]]), np.concatenate([r("old", f"shape_{k}_n", 3)[near] * ((near >= 0) & ~hair)[:, None], r("old", f"shape_{k}_n", 3)[own0:]])) for k in info["shapes"]}
lips = np.where((near >= 0) & skin1 & (np.linalg.norm(D["jawOpen"][0][:own1], axis=1) > .0055 * scale))[0]; shift = np.median(P1[lips] - P0[near[lips]], axis=0); print("mouth moved by mm", (shift / scale * 1000).round(1), len(lips))
colour = np.asarray(Image.open(W / "new/colour.png").convert("RGBA")).astype(float); mean = np.stack([uniform_filter(colour[..., k], 9) for k in range(4)], -1); rough = np.stack([uniform_filter(colour[..., k] ** 2, 9) - mean[..., k] ** 2 for k in range(3)], -1).sum(-1)
def texel(rgb):
    c = 6 * ((mean[..., :3] - rgb) ** 2).sum(-1) + 3 * rough + (mean[..., 3] < 250) * 1e6; y, x = np.unravel_index(c.argmin(), c.shape); print("  texel", rgb, mean[y, x].round()); return (x + .5) / colour.shape[1], (y + .5) / colour.shape[0]
out = lambda f, a, t=np.float32: np.asarray(a).astype(t).tofile(W / "new" / f"{f}.bin")
uv = r("old", "add_uv", 2); kinds = np.unique(uv.round(4), axis=0, return_inverse=True)[1].ravel(); img0 = np.asarray(Image.open(W / "old/colour.png").convert("RGB"))
new_uv = uv.copy()
for k in range(kinds.max() + 1): m = kinds == k; x, y = uv[m][0]; seen = img0[int(y * img0.shape[0]), int(x * img0.shape[1])]; new_uv[m] = texel(min(((172, 164, 146), (118, 58, 52), (50, 20, 18)), key=lambda c: ((seen - np.array(c, float)) ** 2).sum()))
out("add_position", r("old", "add_position", 3) + shift); out("add_uv", new_uv); out("add_normal", r("old", "add_normal", 3)); out("add_weights", r("old", "add_weights", 4)); out("add_joints", r("old", "add_joints", 4)); out("add_index", r("old", "add_index", 1, np.uint32).astype(int) - own0 + own1, np.uint32)
for k, (p, n) in D.items(): out(f"shape_{k}_p", p); out(f"shape_{k}_n", n)
json.dump(dict(shapes=info["shapes"], own=json.load(open(W / "new/mesh.json"))["own"]), open(W / "new/face.json", "w")); tool("in", NEW, "new")
