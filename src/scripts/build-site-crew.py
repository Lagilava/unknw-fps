#!/usr/bin/env python3
"""Dresses the clones: six construction workers, each with a build, a face, clothes and kit of their own.

  python3 src/scripts/build-site-crew.py [--only rigger,...]
  node src/scripts/pack-weapons.mjs assets/models/crew/*.glb

Needs `pip install bpy` (Blender 5.x), numpy, scipy and Pillow. Every worker is cut from one scanned
figure (assets/models/character.glb, not the player's) and keeps its Mixamo skeleton; modules/site_crew.ts turns the
player's clips to fit it. Each comes out as one skinned mesh with one material: one draw call.

How one is made: reshape the body, puff the clothed parts out from it, lay a second shell on top (vest, jacket, hood
or beard, cut to its edge by alpha), add hard kit made of simple solids, then paint colour, folds and roughness texel
by texel from where each texel sits on the body.

Space: metres, Blender axes (z up, facing -y, its left is +x), standing in a T. Atlas: left half is the body in the
scan's own UV layout, right half the shell in the same layout, with the kit's swatches where its hands would be."""
import argparse, math
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates
from scipy.spatial import cKDTree
import bpy

ROOT = Path(__file__).resolve().parents[2]; OUT = ROOT / "assets/models/crew"
ap = argparse.ArgumentParser(); ap.add_argument("--only", default=""); ARGS = ap.parse_args()
REAL = {"rigger", "groundworker", "welder", "sprayer", "foreman", "carpenter"}                                            # built with simulated cloth and finer paint (see "Real cloth")
ONLY = [n for n in ARGS.only.split(",") if n]
if len(ONLY) != 1 and (not ONLY or REAL & set(ONLY)):         # those are painted at another size, so each gets a run of its own
    import subprocess, sys
    for n in sorted(REAL & set(ONLY) if ONLY else REAL): subprocess.run([sys.executable, __file__, "--only", n], check=True)
SHARP = len(ONLY) == 1 and ONLY[0] in REAL
S = 1536 if SHARP else 1024                                   # one half of the atlas

# ── Who ─────────────────────────────────────────────────────────────────────
ORANGE, LIME, NAVY, GREY, DENIM = (238, 92, 22), (205, 226, 38), (38, 46, 66), (112, 114, 116), (72, 92, 122)
# The player wears a white helmet and an orange vest: nobody here may wear either.
CREW = {
    # tall: standing height without the hat. belly, chest, arms, legs, neck: how much bigger than the scan.
    "rigger": dict(tall=1.86, belly=.0, chest=.05, arms=.04, legs=.02, neck=.0, skin=(1, 1, 1), face=dict(jaw=.05, nose=.10, long=.05),
        top=(52, 56, 62), legs_col=ORANGE, shell="jacket", shell_col=ORANGE, tape=True, harness=True, beard=(.35, .22, .13), hat=("cap", (30, 122, 66)), worn=((.66, .25, .09), (.76, .45, .28)), kit=["strap", "glasses", "lanyard"], glove=(196, 170, 118), boot=(122, 82, 46)),
    "groundworker": dict(tall=1.74, belly=.135, chest=.17, arms=.24, legs=.17, neck=.16, skin=(.93, .80, .72), face=dict(jaw=.17, nose=.22, cheeks=.6),
        top=(98, 101, 106), hoodie=True, legs_col=NAVY, shell="vest", shell_col=LIME, tape=True, beard=(.10, .075, .06), hat=("cap", (240, 186, 20)), worn=((.55, .60, .15), (.68, .69, .42)), kit=["ears", "kneepads"], glove=(214, 110, 32), boot=(74, 56, 42)),
    "welder": dict(tall=1.68, belly=.05, chest=.13, arms=.15, legs=.08, neck=.10, skin=(.80, .64, .54), face=dict(jaw=.10),
        top=(70, 74, 60), legs_col=(74, 78, 84), shell="jacket", shell_col=(128, 78, 42), leather=True, hat=None, kit=["weldmask"], glove=(150, 74, 34), boot=(40, 36, 34)),
    "sprayer": dict(tall=1.58, belly=.0, chest=.0, arms=.0, legs=.0, neck=.0, skin=(1.02, .98, .95), face=dict(jaw=-.06),
        top=(214, 214, 208), legs_col=(214, 214, 208), overall=True, shell="hood", shell_col=(214, 214, 208), hat=None, kit=["goggles", "respirator"], glove=(48, 92, 150), boot=(196, 192, 180), spatter=True),
    "foreman": dict(tall=1.76, belly=.07, chest=.06, arms=.03, legs=.03, neck=.04, skin=(.60, .45, .36), face=dict(jaw=.02, nose=.25, cheeks=.25),
        top=(156, 44, 38), check=True, legs_col=DENIM, shell="vest", shell_col=(26, 84, 176), tape=True, beard=(.32, .31, .30), hat=("brim", (34, 36, 40)), worn=((.10, .185, .36), (.33, .42, .54)), strands=((.17, .145, .125), (.42, .39, .36)), kit=["glasses", "radio", "belt"], glove=None, boot=(150, 104, 58)),
    "carpenter": dict(tall=1.64, belly=.02, chest=.11, arms=.13, legs=.05, neck=.07, skin=(.88, .72, .62), face=dict(jaw=.07, long=-.05),
        top=(56, 82, 66), legs_col=(150, 124, 84), shell="tee", shell_col=(64, 92, 74), hat=("brim", (190, 40, 34)), kit=["dustmask", "toolbelt", "kneepads"], glove=(120, 122, 124), boot=(96, 66, 40)),
}

# ── The scanned figure ──────────────────────────────────────────────────────
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(ROOT / "assets/models/character.glb"))
RIG = bpy.data.objects["RootNode"]; BONES = [b.name for b in RIG.data.bones]; JOINT = {b.name.split(":")[1]: np.array(b.head_local) for b in RIG.data.bones}
def read(name, keep_first_part):
    ob = bpy.data.objects[name]; me = ob.data
    V = np.array([ob.matrix_world @ v.co for v in me.vertices]); idx = [BONES.index(g.name) if g.name in BONES else -1 for g in ob.vertex_groups]
    W = np.zeros((len(V), len(BONES)))
    for v in me.vertices:
        for g in v.groups:
            if idx[g.group] >= 0: W[v.index, idx[g.group]] = g.weight
    F = np.array([p.vertices[:] for p in me.polygons]); UV = np.array([[me.uv_layers[0].data[l].uv[:] for l in p.loop_indices] for p in me.polygons])
    if keep_first_part:   # the rest are the motion capture markers
        from scipy.sparse import coo_matrix
        from scipy.sparse.csgraph import connected_components
        _, inv = np.unique(np.round(V, 5), axis=0, return_inverse=True); inv = inv.ravel(); first = np.unique(inv, return_index=True)[1]
        V, W, F = V[first], W[first], inv[F]; n = len(V)
        lab = connected_components(coo_matrix((np.ones(len(F) * 2), (F[:, [0, 1]].ravel(), F[:, [1, 2]].ravel())), (n, n)))[1]
        ok = lab == np.bincount(lab).argmax(); new = np.cumsum(ok) - 1; keep = ok[F[:, 0]]
        V, W, F, UV = V[ok], W[ok], new[F[keep]], UV[keep]
    return V, W / np.maximum(W.sum(1, keepdims=True), 1e-9), F, UV
BV, BW, BF, BUV = read("MocapGuy_Body", True); EV, EW, EF, EUV = read("MocapGuy_Eyes", False)
SKIN = np.asarray(Image.open(ROOT / "assets/models/character.fbm/MocapSuit02_diffuse.png").convert("RGB").resize((S, S), Image.LANCZOS), float) / 255

BUV = np.where(np.ptp(BUV % 1.0001, axis=1, keepdims=True) > .5, np.clip(BUV, 0, .9995), BUV % 1.0001); EUV = EUV % 1.0001   # a face over the edge of the scan's sheet stops at the edge
cen = BUV.mean(1); CX, CY = cen[:, 0], 1 - cen[:, 1]                       # picture coordinates of each face
F_HEAD = (CX < .525) & (CY > .155) & (CY < .505); MID = BV[BF].mean(1); F_HAND = (np.abs(MID[:, 0]) > .70) & (CX > .66) & (CY < .31); F_SHOE = (MID[:, 2] < .25) & (CX > .505) & (CX < .745) & (CY > .33) & (CY < .605)
F_MOUTH = ~F_HEAD & (BV[BF].mean(1)[:, 2] > 1.54)                           # tongue and gums
keep = ~F_MOUTH; BF, BUV, F_HEAD, F_HAND, F_SHOE = BF[keep], BUV[keep], F_HEAD[keep], F_HAND[keep], F_SHOE[keep]

def smooth(a, b, x): t = np.clip((np.asarray(x) - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def bump(x, c, w): return np.exp(-((x - c) / w) ** 2)
def normals(V, F):
    n = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]); N = np.zeros_like(V)
    for k in range(3): np.add.at(N, F[:, k], n)
    return N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-12)
ADJ = [set() for _ in BV]
for f in BF:
    for a, b in ((0, 1), (1, 2), (2, 0)): ADJ[f[a]].add(f[b]); ADJ[f[b]].add(f[a])
DEG = max(len(a) for a in ADJ); NB = np.array([list(a) + [i] * (DEG - len(a)) for i, a in enumerate(ADJ)]); NW = np.array([[1] * len(a) + [0] * (DEG - len(a)) for a in ADJ], float); NW /= np.maximum(NW.sum(1, keepdims=True), 1)
def relax(V, amount, rounds):
    for _ in range(rounds): V = V + (np.einsum("nk,nkj->nj", NW, V[NB]) - V) * amount[:, None]
    return V
def noise(P, scale, seed, octaves=3):
    rng = np.random.default_rng(seed); out = np.zeros(P.shape[0]); amp = 1
    for o in range(octaves):
        for _ in range(5): d = rng.normal(size=3); d *= scale * 2 ** o / np.linalg.norm(d); out += amp * np.sin(P @ d * 6.283 + rng.uniform(0, 6.283))
        amp *= .5
    return out / 5
HEADV = np.zeros(len(BV), bool); HEADV[BF[F_HEAD].ravel()] = True
HANDV = np.zeros(len(BV), bool); HANDV[BF[F_HAND].ravel()] = True
SHOEV = np.zeros(len(BV), bool); SHOEV[BF[F_SHOE].ravel()] = True

# ── Build ───────────────────────────────────────────────────────────────────
def reshape(P, w):
    """Another man's build on the same bones."""
    P = P.copy(); x, y, z = P.T; X = np.abs(x)
    arm = smooth(.17, .27, X) * (z > 1.2); trunk = (1 - arm) * smooth(.84, .98, z) * smooth(1.53, 1.44, z); leg = (1 - smooth(.86, .98, z)) * (z < 1.1)
    r = 1 + trunk * (w["chest"] * bump(z, 1.33, .16) + w["belly"] * 1.5 * bump(z, 1.08, .15))
    P[:, 0] = x * r; P[:, 1] = (y - .01) * r + .01
    P[:, 1] -= trunk * w["belly"] * .95 * bump(z, 1.09, .13) * smooth(.06, -.06, y) * smooth(.24, .05, X)     # hangs at the front
    taper = smooth(.78, .70, X)                                                                              # the hands stay hands
    k = 1 + arm * w["arms"] * (.35 + .65 * taper); P[:, 1] = np.where(arm > 0, (P[:, 1] - .055) * k + .055, P[:, 1]); P[:, 2] = np.where(arm > 0, (z - 1.446) * k + 1.446, z)
    side = np.sign(x) * .096; k = 1 + leg * w["legs"] * smooth(.06, .2, z); P[:, 0] = np.where(leg > 0, (P[:, 0] - side) * k + side, P[:, 0]); P[:, 1] = np.where(leg > 0, (P[:, 1] - .01) * k + .01, P[:, 1])
    neck = bump(z, 1.52, .045) * smooth(.12, .09, X); P[:, 0] *= 1 + neck * w["neck"]; P[:, 1] = (P[:, 1] - .03) * (1 + neck * w["neck"]) + .03
    f = w["face"]; head = smooth(1.535, 1.56, z) * (X < .12)
    jaw = head * smooth(1.635, 1.59, z); P[:, 0] *= 1 + jaw * f.get("jaw", 0); P[:, 1] -= jaw * f.get("jaw", 0) * .05 * smooth(.0, -.1, y)
    P[:, 2] -= head * smooth(1.63, 1.55, z) * f.get("long", 0) * .25 * smooth(.02, -.08, y)
    nose = head * bump(x, 0, .017) * bump(z, 1.632, .022) * smooth(-.105, -.125, y); P[:, 0] *= 1 + nose * f.get("nose", 0) * 1.6; P[:, 1] -= nose * f.get("nose", 0) * .035; P[:, 2] -= nose * f.get("nose", 0) * .012
    cheek = head * bump(X, .052, .02) * bump(z, 1.61, .024) * smooth(.0, -.06, y); P[:, 0] += np.sign(x) * cheek * f.get("cheeks", 0) * .010; P[:, 1] -= cheek * f.get("cheeks", 0) * .006
    return P

def folds(P, kind=1.):
    """Height of the cloth in metres: it bunches at the elbow, behind the knee, over the boot and at the waist."""
    x, y, z = P.T; X = np.abs(x); arm = smooth(.2, .27, X) * (z > 1.2); leg = smooth(.95, .84, z)
    a = np.arctan2(z - 1.446, y - .055); b = np.arctan2(y - .005, X - .096); warp = noise(P, 5, 3)
    ridge = lambda t: 1 - 2 * np.abs(np.sin(t)) ** .7
    sleeve = ridge(X * 62 + 1.3 * np.sin(a * 2 + 1) + warp * 1.6) * (.25 + bump(X, .47, .07) + .9 * bump(X, .70, .05))
    trouser = ridge(z * 48 + 1.5 * np.sin(b * 2 - .6) + warp * 1.7) * (.18 + .8 * bump(z, .50, .09) + 1.25 * bump(z, .17, .09) + .5 * bump(z, .84, .05))
    body = ridge(z * 34 + X * 16 * np.sign(noise(P, 1.2, 8) + .2) + warp * 2) * (.16 + .75 * bump(z, 1.03, .07) + .5 * bump(X, .17, .05) * bump(z, 1.38, .09))
    return .0042 * kind * (arm * sleeve + leg * trouser + (1 - arm) * (1 - leg) * body) + .0012 * kind * noise(P, 16, 5, 2)

def dress(w):
    """The body with its first layer on, and the shell over it."""
    body = reshape(BV, w); x, y, z = BV.T; X = np.abs(x)
    cloth = ~HEADV & ~HANDV & ~SHOEV; bare = w["shell"] == "tee"
    V = relax(body, np.where(cloth & ~(bare & (X > .22)), .5, 0) * smooth(1.52, 1.47, z), 7); N = normals(V, BF)
    arm = smooth(.17, .25, X) * (z > 1.2); leg = smooth(.95, .85, z)
    out = .008 + leg * (.006 + .012 * smooth(.75, .45, z) + .010 * smooth(.35, .12, z)) + arm * (.006 + .006 * bump(X, .68, .06))
    if w.get("overall"): out = out + .010 + .006 * leg
    if bare: out = np.where(X > .24, 0., out)
    out = np.where(cloth, out, 0) * smooth(1.53, 1.47, np.where(X < .12, z, 1.4))
    out = np.where(SHOEV, .011, out); out = np.where(HANDV & (w["glove"] is not None), .0025, out)
    pit = np.exp(-(((X - .185) / .055) ** 2 + ((z - 1.36) / .06) ** 2))                          # under the arm there is no room
    real = w["name"] in REAL
    V = V + N * ((out + np.where(cloth & (out > 0) & (not real), folds(BV), 0)) * (1 - .75 * pit))[:, None]; V = relax(V, .6 * pit * cloth, 8)
    inner = (z < .87) & cloth; s = np.where(x >= 0, 1, -1); V[inner, 0] = s[inner] * np.maximum(V[inner, 0] * s[inner], .003)
    if real: V = drape_clothes(w, body, V)
    V[SHOEV, 2] = np.maximum(V[SHOEV, 2], 0); toe = SHOEV & (y < -.08); V[toe, 2] += .008 * smooth(.02, .05, z[toe])
    # The shell: the same faces again, further out and much smoother, so it hangs instead of clinging.
    kind = w["shell"]; T = relax(V, np.where(cloth, .5, 0), 5 if kind != "tee" else 2); M = normals(T, BF)
    if kind in ("jacket", "vest"): lift = .010 + .012 * smooth(1.12, .88, z) + (.006 * arm if kind == "jacket" else 0); lift = lift + folds(BV + .31, 1.2 if kind == "jacket" else .7) * (not real)
    else: lift = np.where(cloth, .006, 0) + folds(BV, .6) * cloth * (not real)
    if kind == "hood":
        T = relax(body, np.where(HEADV, .5, 0), 26); M = normals(T, BF); T = np.where(HEADV[:, None], T, V); lift = np.where(HEADV, .020 + .012 * smooth(1.66, 1.75, z) + .004 * noise(BV, 9, 4), .004)
    elif w.get("beard"):
        grow = HEADV * smooth(1.655, 1.60, z) * smooth(.0, -.03, y) * smooth(1.52, 1.555, z); T = np.where(HEADV[:, None], body, T); lift = np.where(HEADV, grow * (.006 + .012 * smooth(1.60, 1.56, z)) , lift)
    T = T + M * (lift * (1 - .6 * pit))[:, None]
    if real: T = drape_shell(w, V, T)
    # Never inside what is under it.
    gap = (.007 if kind != "tee" else .004) * (1 - .45 * pit); worn = cloth if kind != "hood" else np.zeros(len(BV), bool); n0 = normals(V, BF)
    for _ in range(3):
        short = np.where(worn, np.maximum(0, gap - ((T - V) * n0).sum(1)), 0); T = T + n0 * short[:, None]; T = relax(T, .3 * worn, 1)
    T = T + n0 * np.where(worn, np.maximum(0, gap - ((T - V) * n0).sum(1)), 0)[:, None]
    fx, fy, fz = BV[BF].mean(1).T; FX = np.abs(fx); cl = ~F_HEAD & ~F_HAND & ~F_SHOE
    pick = {"jacket": cl & (fz > .80), "vest": cl & (fz > .84) & (FX < .22), "tee": cl & (fz > .90) & (FX < .37), "hood": F_HEAD & (fz > 1.47)}[kind]
    if w.get("beard"): pick = pick | (F_HEAD & (fz < 1.632) & (fz > 1.52) & (fy < .01))
    return body, V, T, pick

# ── Real cloth ──────────────────────────────────────────────────────────────
# Workers in REAL do not get `folds`: their clothes are simulated (cloth_folds.py). The big shapes go into the mesh, the
# rest into HEIGHT, metres above the mesh per texel, which becomes the normal map and tells the paint where cloth rubs.
import sys; sys.path.insert(0, str(Path(__file__).resolve().parent))
HEIGHT = {}
CLOTHF = ~F_HEAD & ~F_HAND & ~F_SHOE
def settle(tag, solid, start, sel, pinned, base, **how):
    """Drapes the faces `sel` of `start` over `solid`; returns `base` with those points moved, and paints HEIGHT[tag]."""
    from cloth_folds import split, drape
    fine, F, UV = split(start, BF[sel], BUV[sel], 2); rest = split(BV, BF[sel], BUV[sel], 2)[0]
    out = drape(solid, BF, fine, F, pinned(rest), **how); used = np.unique(BF[sel]); P = base.copy(); P[used] = out[used]
    moved = np.zeros(len(BV)); moved[used] = .35; P = relax(P, moved, 1)
    flat = split(P, BF[sel], BUV[sel], 2)[0]; h = ((out - flat) * normals(flat, F)).sum(1, keepdims=True)
    HEIGHT[tag] = HEIGHT.get(tag, np.zeros((S, S))) + raster(F, UV, h)[0][..., 0]
    return P
def drape_clothes(w, body, V):
    N = normals(V, BF); z = BV[BF].mean(1)[:, 2]
    if w.get("overall"):   # one loose suit, gathered at the neck, wrists, waist and ankles
        hold = lambda P: np.maximum.reduce([smooth(1.465, 1.49, P[:, 2]), smooth(.715, .74, np.abs(P[:, 0])), .35 * line(P[:, 2] - 1.02, .03) * (np.abs(P[:, 0]) < .25), .95 * smooth(.17, .125, P[:, 2])])
        return settle("body", body, V + N * .008, CLOTHF, hold, V, spare=.10, stiff=2.5, weight=.18)
    shirt = lambda P: np.maximum.reduce([smooth(1.465, 1.49, P[:, 2]), smooth(.725, .745, np.abs(P[:, 0])), smooth(.985, .955, P[:, 2])])
    jeans = lambda P: np.maximum(smooth(.93, .955, P[:, 2]), .9 * smooth(.16, .115, P[:, 2]))
    if w["shell"] not in ("jacket", "tee"): V = settle("body", body, V + N * .006, CLOTHF & (z > .955), shirt, V, spare=.09, stiff=1.2 if w.get("hoodie") else .3, weight=.3 if w.get("hoodie") else .2)
    return settle("body", body, V + N * .006, CLOTHF & (z <= .955), jeans, V, spare=.05, stiff=3, weight=.40)
def drape_shell(w, V, T):
    """What goes over it: a vest, a jacket with sleeves, or a T-shirt."""
    x, y, z = BV[BF].mean(1).T; N, X = normals(T, BF), np.abs(x)
    if w["shell"] == "vest":
        hold = lambda P: np.maximum.reduce([smooth(1.40, 1.46, P[:, 2]), .55 * line(P[:, 2] - .985, .03), .8 * smooth(.15, .18, np.abs(P[:, 0])) * smooth(1.18, 1.24, P[:, 2])])
        return settle("shell", V, T + N * .004, CLOTHF & (z > .84) & (X < .22), hold, T, spare=.05, stiff=5, weight=.3)
    if w["shell"] == "jacket":
        hold = lambda P: np.maximum.reduce([smooth(1.45, 1.49, P[:, 2]), .95 * smooth(.70, .735, np.abs(P[:, 0])), .5 * smooth(.90, .86, P[:, 2])])
        return settle("shell", V, T + N * .005, CLOTHF & (z > .80), hold, T, spare=.05 if w.get("leather") else .08, stiff=9 if w.get("leather") else 2, weight=.5 if w.get("leather") else .25)
    if w["shell"] == "tee":
        hold = lambda P: np.maximum(smooth(1.45, 1.485, P[:, 2]), .5 * smooth(.95, .92, P[:, 2]))
        return settle("shell", V, T + N * .003, CLOTHF & (z > .88) & (X < .39), hold, T, spare=.04, stiff=2.2, weight=.30)
    HEIGHT["shell"] = np.zeros((S, S)); return T

GRAIN = np.random.default_rng(5).random((64, 64, 64)).astype(np.float32)
def grain(P, metres, seed=0, octaves=4, stretch=(1, 1, 1)):
    """Fractal noise with features of about `metres`, from 0 to 1 around .5."""
    out, amp, total = np.zeros(len(P)), 1., 0.
    for o in range(octaves):
        q = (P / np.array(stretch) / metres * 2 ** o + seed * 7.31 + o * 19.7).T
        whole = np.floor(q); q = q - whole; q = whole + q * q * (3 - 2 * q)
        out += amp * map_coordinates(GRAIN, q, order=1, mode="grid-wrap"); total += amp; amp *= .55
    return .5 + (out / total - .5) * 1.7

# ── Solids ──────────────────────────────────────────────────────────────────
class Kit:
    """Hard things: vertices, triangles, which swatch, and the bone that carries them."""
    def __init__(s): s.V, s.F, s.U, s.W, s.n = [], [], [], [], 0
    def add(s, V, F, swatch, bone=None, weights=None):
        V = np.asarray(V, float); u0, v0 = SW[swatch]; span = np.ptp(V, axis=0) + 1e-6; q = (V - V.min(0)) / span
        a, b = np.argsort(-span)[:2]; s.V.append(V); s.F += [tuple(i + s.n for i in f) for f in F]
        s.U.append(np.stack([u0 + .003 + (CELL / 2 - .006) * q[:, a], v0 + .006 + (CELL - .012) * q[:, b]], 1))
        if weights is None: weights = np.zeros((len(V), len(BONES))); weights[:, BONES.index("mixamorig:" + bone)] = 1
        s.W.append(weights); s.n += len(V)
def grid(rows, cols, closed=False, flip=False):
    F = []
    for i in range(rows - 1):
        for j in range(cols if closed else cols - 1):
            a, b, c, d = i * cols + j, i * cols + (j + 1) % cols, (i + 1) * cols + (j + 1) % cols, (i + 1) * cols + j
            F.append((d, c, b, a) if flip else (a, b, c, d))
    return F
def sheet(fn, us, vs, thick, swatch, kit, closed=False, **bind):
    """A curved plate with a back and rims: fn(u, v) is the front, fn(u, v, 1) says which way is out."""
    A = np.array([[fn(u, v) for u in us] for v in vs]).reshape(-1, 3); r, c = len(vs), len(us)
    N = normals(A, np.array([t for q in grid(r, c, closed) for t in ((q[0], q[1], q[2]), (q[0], q[2], q[3]))]))
    B = A - N * thick; n = len(A); F = grid(r, c, closed) + [tuple(i + n for i in f[::-1]) for f in grid(r, c, closed)]
    ring = [list(range(c)), list(range((r - 1) * c, r * c))[::-1]] if closed else [list(range(c)) + [i * c + c - 1 for i in range(1, r)] + [(r - 1) * c + j for j in range(c - 2, -1, -1)] + [i * c for i in range(r - 2, 0, -1)]]
    for e in ring:
        for i in range(len(e)): a, b = e[i], e[(i + 1) % len(e)]; F.append((b, a, a + n, b + n))
    kit.add(np.concatenate([A, B]), F, swatch, **bind)
def box(kit, c, size, swatch, bone, turn=0., tilt=0., round_=.25):
    """A box with softened corners."""
    g = np.linspace(-1, 1, 4); V, F = [], []
    for ax in range(3):
        for sg in (-1, 1):
            o = len(V)
            for a in g:
                for b in g:
                    p = np.zeros(3); p[ax] = sg; p[(ax + 1) % 3] = a; p[(ax + 2) % 3] = b
                    q = p * (1 - round_); d = p - np.clip(p, -(1 - round_), 1 - round_); l = np.linalg.norm(d); V.append(np.clip(p, -(1 - round_), 1 - round_) + (d / l * round_ if l > 1e-6 else 0))
            F += [tuple(i + o for i in f) for f in grid(4, 4, flip=sg < 0)]
    F = [f[::-1] for f in F]; V = np.array(V) * np.array(size) / 2
    ca, sa, ct, st = math.cos(turn), math.sin(turn), math.cos(tilt), math.sin(tilt)
    V = V @ np.array([[1, 0, 0], [0, ct, st], [0, -st, ct]]) @ np.array([[ca, sa, 0], [-sa, ca, 0], [0, 0, 1]]) + c
    _, i, inv = np.unique(np.round(V, 6), axis=0, return_index=True, return_inverse=True); inv = inv.ravel()
    kit.add(V[i], [tuple(inv[list(f)]) for f in F], swatch, bone)
def tube(kit, path, r, swatch, bone=None, sides=6, closed=False, weights=None, flat=1.):
    P = np.asarray(path, float); T = np.roll(P, -1, 0) - np.roll(P, 1, 0) if closed else np.gradient(P, axis=0); T /= np.linalg.norm(T, axis=1, keepdims=True)
    up = np.where(np.abs(T[:, 2:3]) > .9, [[0, 1., 0]], [[0, 0, 1.]]); A = np.cross(T, up); A /= np.linalg.norm(A, axis=1, keepdims=True); B = np.cross(A, T); a = np.arange(sides) / sides * 6.283
    V = P[:, None] + np.cos(a)[None, :, None] * A[:, None] * r * flat + np.sin(a)[None, :, None] * B[:, None] * r; n = len(P)
    F = grid(n, sides, True); 
    if closed: F += [((n - 1) * sides + j, (n - 1) * sides + (j + 1) % sides, (j + 1) % sides, j) for j in range(sides)]
    else: F += [tuple(range(sides))[::-1], tuple((n - 1) * sides + j for j in range(sides))]
    if weights is not None: weights = np.repeat(weights, sides, 0)
    kit.add(V.reshape(-1, 3), F, swatch, bone, weights)
def lathe(kit, c, axis, profile, swatch, bone, sides=14):
    axis = np.array(axis, float); axis /= np.linalg.norm(axis); a = np.cross(axis, [0, 0, 1.] if abs(axis[2]) < .9 else [0, 1., 0]); a /= np.linalg.norm(a); b = np.cross(axis, a); t = np.arange(sides) / sides * 6.283
    V = [np.array(c) + axis * h + (a * math.cos(q) + b * math.sin(q)) * r for h, r in profile for q in t]
    kit.add(V, grid(len(profile), sides, True) + [tuple((len(profile) - 1) * sides + j for j in range(sides))], swatch, bone)

CELL = .075; SWATCHES = ["hat", "black", "steel", "leather", "lens", "white", "red", "webbing", "pad", "filter", "cloth", "wood", "shade"]
SW = {n: (.5 + .5 * (.69 + CELL * (i % 4)), 1 - (.03 + CELL * (i // 4 + 1))) for i, n in enumerate(SWATCHES)}     # atlas coordinates, y up
def swatch_colours(w):
    return dict(hat=(w["hat"] or (0, (60, 62, 64)))[1], black=(26, 27, 29), steel=(150, 152, 154), leather=(118, 74, 40), lens=(18, 22, 20), shade=(96, 70, 26), white=(222, 220, 212), red=(176, 40, 32),
        webbing=(196, 34, 30), pad=(34, 35, 38), filter=(196, 62, 96), cloth=w["top"], wood=(158, 112, 62))

def girth(V, W, z, wide=.028):
    """How far out the clothes come at height z, all the way round."""
    near = (np.abs(V[:, 2] - z) < wide) & (np.abs(V[:, 0]) < .30); P = V[near] - [0, .0, 0]; a = np.arctan2(P[:, 0], -P[:, 1]); r = np.hypot(P[:, 0], P[:, 1])
    def at(t):
        d = np.abs((a - t + math.pi) % (2 * math.pi) - math.pi); return r[d < .22].max() if (d < .22).any() else r.max()
    return at
def ringpath(V, z, n, out, wide=.028, dip=0.):
    g = girth(V, None, z, wide); t = np.arange(n) / n * 6.283; r = np.array([g(q if q < math.pi else q - 6.283) for q in t]); r = (np.roll(r, 1) + r + np.roll(r, -1)) / 3 + out
    return np.stack([np.sin(t) * r, -np.cos(t) * r, z + dip * np.cos(t)], 1)

HC = np.array([0, -.006, 1.700])                                             # where a helmet sits
def helmet(kit, kind):
    R = np.array([.099, .131, .128])
    def dome(u, v):
        a = u; e = v; rib = .005 * sum(bump(math.sin(a) * math.cos(e), o, .10) for o in (-.42, 0, .42)) * smooth(.15, .5, e) * smooth(1.57, 1.2, e)
        k = 1 + rib / .12; return HC + R * k * [math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e)]
    us = np.arange(36) / 36 * 6.283; sheet(dome, us, np.linspace(0, 1.55, 9), .004, "hat", kit, closed=True, bone="Head")
    def brim(u, v):
        front = smooth(.15, .95, math.cos(u)); reach = .010 + (.040 * front if kind == "cap" else .034 + .014 * front)
        k = v * reach; return HC + [math.sin(u) * (R[0] + k), -math.cos(u) * (R[1] + k), -.004 - .010 * v * (1 if kind == "brim" else front)]
    sheet(brim, us, np.linspace(1, -.3, 4), .004, "hat", kit, closed=True, bone="Head")
    tube(kit, [HC + [math.sin(t) * .092, -math.cos(t) * .124, -.022 + .008 * math.cos(t)] for t in np.arange(20) / 20 * 6.283], .009, "black", "Head", closed=True, sides=4, flat=.5)
def faceband(kit, z, half, depth, reach, swatch, thick, sag=0.):
    f = lambda u, v: np.array([math.sin(u) * .079, .004 - math.cos(u) * depth, z + v * half * (1 - .25 * bump(u, 0, .14) * (v < 0)) - sag * (1 - math.cos(u))])
    sheet(f, np.linspace(-reach, reach, 19), np.linspace(-1, 1, 4), thick, swatch, kit, bone="Head")
def strap(kit, z, a, out, r, swatch, rise=0., n=16):
    """Elastic round the back of the head, from angle a to the same angle on the other side."""
    g = girth(HEADSHAPE, None, z, .02); t = np.linspace(a, 6.283 - a, n); d = np.array([g(q if q < math.pi else q - 6.283) for q in t]) + out; d[1:-1] = (d[2:] + d[1:-1] * 2 + d[:-2]) / 4
    tube(kit, np.stack([np.sin(t) * d, -np.cos(t) * d, z + rise * (1 - np.cos(t - a)) * .5], 1), r, swatch, "Head", sides=4, flat=.4)
def build_kit(w, V, T, shelled):
    global HEADSHAPE; HEADSHAPE = np.where(HEADV[:, None], T, V)[HEADV] if w["shell"] == "hood" else V[HEADV]
    kit = Kit(); K = w["kit"]; outer = np.where(shelled[:, None], T, V)
    near = lambda P: BW[cKDTree(outer).query(P)[1]]
    if w["hat"]: helmet(kit, w["hat"][0])
    if "strap" in K: tube(kit, [(s * x, y, z) for s, pts in ((1, [(.090, -.02, 1.69), (.084, -.03, 1.63), (.066, -.055, 1.568), (.030, -.088, 1.548), (0, -.094, 1.546)]), (-1, [(.030, -.088, 1.548), (.066, -.055, 1.568), (.084, -.03, 1.63), (.090, -.02, 1.69)])) for x, y, z in pts], .0055, "black", "Head", sides=4, flat=.4)
    if "glasses" in K:
        faceband(kit, 1.660, .0145, .136, .92, "shade", .003)
        for s in (1, -1): tube(kit, [(s * .066, -.075, 1.668), (s * .080, -.03, 1.668), (s * .083, .02, 1.662)], .003, "black", "Head", sides=4)
    if "goggles" in K:
        faceband(kit, 1.662, .028, .150, .80, "lens", .012); faceband(kit, 1.662, .034, .143, .86, "pad", .012); strap(kit, 1.664, .85, .012 if w["shell"] == "hood" else .004, .010, "black")
    if "respirator" in K or "dustmask" in K:
        hard = "respirator" in K; f = lambda u, v: np.array([math.sin(u) * (.047 + .006 * hard) * math.cos(v * .9), -.098 - math.cos(u) * (.046 + .008 * hard) * math.cos(v * 1.05), 1.598 + math.sin(v) * .050 + .012 * math.cos(u) * (v > 0) * v])
        sheet(f, np.linspace(-1.6, 1.6, 13), np.linspace(-1.15, 1.2, 9), .004, "pad" if hard else "white", kit, bone="Head")
        for z in (1.618, 1.590): strap(kit, z, .72, .012 if w["shell"] == "hood" else .003, .005, "black" if hard else "white", .03)
        if hard:
            for s in (1, -1): lathe(kit, (s * .046, -.126, 1.585), (s * .8, -.62, -.12), [(0, .020), (.012, .022), (.013, .034), (.036, .034), (.040, .030), (.040, .012)], "filter", "Head")
            lathe(kit, (0, -.146, 1.588), (0, -1, -.1), [(0, .017), (.012, .017), (.014, .012)], "black", "Head", 10)
        else: lathe(kit, (.020, -.140, 1.592), (.3, -1, 0), [(0, .011), (.005, .010)], "steel", "Head", 8)
    if "ears" in K:
        for s in (1, -1): lathe(kit, (s * .080, .012, 1.640), (s, 0, .06), [(0, .036), (.012, .038), (.014, .033), (.034, .030), (.040, .020)], "red", "Head"); tube(kit, [(s * .108, .012, 1.65), (s * .115, .010, 1.70), (s * .103, .006, 1.735)], .006, "steel", "Head", sides=5)
    if "weldmask" in K:
        f = lambda u, v: np.array([math.sin(u) * (.108 - .022 * smooth(-.2, -1, v)), .015 - math.cos(u) * (.160 + .014 * bump(v, .1, .5) - .012 * smooth(-.2, -1, v)), 1.655 + v * .135 + .012 * (1 - math.cos(u)) * (v < 0)])
        sheet(f, np.linspace(-1.75, 1.75, 21), np.linspace(-1, 1, 11), .004, "black", kit, bone="Head")
        top = lambda u, v: np.array([math.sin(u) * .104 * math.cos(v), .0 - math.cos(u) * .145 * math.cos(v), 1.785 + math.sin(v) * .052]); sheet(top, np.arange(24) / 24 * 6.283, np.linspace(0, 1.5, 5), .004, "black", kit, closed=True, bone="Head")
        box(kit, (0, -.163, 1.672), (.118, .018, .070), "pad", "Head"); box(kit, (0, -.171, 1.674), (.096, .010, .046), "lens", "Head", round_=.12)
        for s in (1, -1): lathe(kit, (s * .100, .02, 1.70), (s, 0, 0), [(0, .017), (.012, .017), (.015, .012)], "steel", "Head", 10)
    if "kneepads" in K:
        for s, side in ((1, "Left"), (-1, "Right")):
            c = np.array([s * .098, .0, .500]); leg = V[(V[:, 0] * s > 0) & (np.abs(V[:, 2] - c[2]) < .13)] - c      # strapped over the cloth, however it hangs
            def f(u, v):
                d = np.array([math.sin(u), -math.cos(u)]); along = leg[:, :2] @ d; off = np.abs(leg[:, :2] @ [d[1], -d[0]]); here = (np.abs(leg[:, 2] - v * .085) < .045) & (off < .04) & (along > 0)
                return c + [*(d * (max(along[here].max() if here.any() else 0, .078) + .005)), v * .085]
            P = np.array([f(0, 0)]); W = np.zeros((1, len(BONES))); sheet(f, np.linspace(-1.15, 1.15, 9), np.linspace(-1, 1, 7), .010, "pad", kit, bone=f"{side}Leg")
    if "belt" in K or "toolbelt" in K:
        z = .985; P = ringpath(outer, z, 30, .004); tube(kit, P, .019 if "toolbelt" in K else .016, "leather", sides=6, closed=True, weights=near(P), flat=.28); box(kit, P[0] + [0, -.004, 0], (.045, .012, .040), "steel", "Hips")
    if "toolbelt" in K:
        g = girth(outer, None, .93, .05)
        for t, size in ((1.15, (.13, .060, .15)), (-1.15, (.13, .060, .15)), (2.35, (.10, .045, .12)), (-2.35, (.10, .045, .12))):
            r = g(t) + size[1] / 2 + .002; box(kit, (math.sin(t) * r, -math.cos(t) * r, .985 - size[2] / 2 - .008), size, "leather", "Hips", turn=t, round_=.3); box(kit, (math.sin(t) * (r + size[1] * .42), -math.cos(t) * (r + size[1] * .42), .985 - size[2] * .70), (size[0] * .74, .024, size[2] * .52), "leather", "Hips", turn=t, round_=.3)
        r = g(-1.7) + .045; c = np.array([math.sin(-1.7) * r, -math.cos(-1.7) * r, .90]); tube(kit, [c + [0, 0, .08], c + [0, 0, -.18]], .012, "wood", "Hips"); box(kit, c + [0, 0, .095], (.03, .11, .030), "steel", "Hips")
        for k in (-1, 0, 1): r = g(1.15) + .04; tube(kit, [(math.sin(1.15 + k * .16) * r, -math.cos(1.15 + k * .16) * r, .96), (math.sin(1.15 + k * .16) * r, -math.cos(1.15 + k * .16) * r, 1.045)], .008, ("red", "steel", "wood")[k + 1], "Hips", sides=5)
    if "radio" in K:
        i = np.argmin(np.linalg.norm(BV - [.085, -.12, 1.36], axis=1)); c = outer[i]; box(kit, c + [0, -.018, 0], (.052, .030, .095), "black", "Spine2"); tube(kit, [c + [.016, -.018, .04], c + [.016, -.018, .125]], .005, "black", "Spine2", sides=5); box(kit, c + [0, -.034, .018], (.034, .006, .022), "lens", "Spine2")
    if w.get("harness"):
        i = np.argmin(np.linalg.norm(BV - [0, .1, 1.33], axis=1)); c = outer[i] + [0, .012, 0]; tube(kit, [c + [math.sin(t) * .028, .004, math.cos(t) * .034] for t in np.arange(12) / 12 * 6.283], .005, "steel", "Spine2", sides=5, closed=True); box(kit, c + [0, 0, .035], (.07, .012, .05), "pad", "Spine2")
        P = ringpath(outer, .985, 30, .004); tube(kit, P, .021, "webbing", sides=6, closed=True, weights=near(P), flat=.26); box(kit, P[0] + [0, -.006, 0], (.05, .014, .046), "steel", "Hips")
        for t in (1.35, -1.35): r = girth(outer, None, .96)(t) + .012; c = np.array([math.sin(t) * r, -math.cos(t) * r, .955]); tube(kit, [c + [math.cos(t) * math.sin(q) * .024, math.sin(t) * math.sin(q) * .024, math.cos(q) * .036 - .03] for q in np.arange(10) / 10 * 6.283], .005, "steel", "Hips", sides=5, closed=True)
    if "lanyard" in K:
        a, b = np.array([.20, -.03, .90]), np.array([.10, .14, 1.28]); P = [a + (b - a) * t + [.06 * math.sin(t * 3.14), .05 * math.sin(t * 3.14), -.16 * math.sin(t * 3.14)] for t in np.linspace(0, 1, 14)]; P = np.array(P); W = np.zeros((14, len(BONES))); t = smooth(.2, .8, np.linspace(0, 1, 14)); W[:, BONES.index("mixamorig:Hips")] = 1 - t; W[:, BONES.index("mixamorig:Spine2")] = t; tube(kit, P, .009, "webbing", weights=W)
    if w.get("hoodie") or w["shell"] == "jacket":     # a hood pushed back, or a stood-up collar
        big = 1 if w.get("hoodie") else 0
        def f(u, v): back = .5 - .5 * math.cos(u); r = .074 + .010 * v + .034 * big * back * math.sin(v * 3.14) + .012 * w["neck"] / .1 * .5; return np.array([math.sin(u) * r * 1.06, .036 - math.cos(u) * r * (1.05 - .18 * (1 - back)), 1.475 + .012 * back + v * (.055 + .02 * big * back)])
        us = np.linspace(.32, 5.96, 22); P = np.array([f(u, v) for v in np.linspace(0, 1, 5) for u in us]); W = np.zeros((len(P) * 2, len(BONES))); W[:, BONES.index("mixamorig:Neck")] = .35; W[:, BONES.index("mixamorig:Spine2")] = .65
        sheet(f, us, np.linspace(0, 1, 5), .008, "cloth" if big else "shell", kit, weights=W)
    return kit
SW["shell"] = SW["wood"]                                                      # nobody with a jacket carries wood

# ── Paint ───────────────────────────────────────────────────────────────────
def raster(F, UV, *attrs):
    """Attributes of the surface under every texel of one half."""
    seen = np.zeros((S, S), bool); out = [np.zeros((S, S, a.shape[-1])) for a in attrs]
    for f, uv in zip(F, UV):
        px = np.stack([uv[:, 0] * S, (1 - uv[:, 1]) * S], 1); lo = np.floor(px.min(0) - 1.5).astype(int).clip(0, S - 1); hi = np.ceil(px.max(0) + 1.5).astype(int).clip(0, S - 1)
        X, Y = np.meshgrid(np.arange(lo[0], hi[0] + 1), np.arange(lo[1], hi[1] + 1)); (ax, ay), (bx, by), (cx, cy) = px; det = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay)
        if abs(det) < 1e-9: continue
        u = ((X + .5 - ax) * (cy - ay) - (cx - ax) * (Y + .5 - ay)) / det; v = ((bx - ax) * (Y + .5 - ay) - (X + .5 - ax) * (by - ay)) / det; w = 1 - u - v; m = np.minimum(np.minimum(u, v), w); size = math.sqrt(abs(det))
        core = m > -1e-6; ok = core | ((m > -2.2 / size) & ~seen[Y, X]); yy, xx = Y[ok], X[ok]; B = np.stack([w[ok], u[ok], v[ok]], 1)
        for o, a in zip(out, attrs): o[yy, xx] = B @ a[f]
        seen[Y[core], X[core]] = True
    return out
def mixin(base, colour, amount): a = np.clip(amount, 0, 1)[:, None]; return base * (1 - a) + np.array(colour, float) * a
def rubbed(h):
    """Where a fold stands proud and wears (0 to 1), and how deep in a crease a point is (0 to 1)."""
    return smooth(.0004, .0030, h), smooth(-.0002, -.0030, h)
DUST, FILTH = np.array([.50, .46, .40]), np.array([.13, .11, .09])
def denim_real(P, h):
    """Work jeans: dark indigo, worn pale on the ridges, thighs, knees and seat, gold double stitching."""
    x, y, z = P.T; X = np.abs(x); ridge, crease = rubbed(h); n = grain(P, .09, 1); slub = grain(P, .004, 2, 2, (1, 1, 14)); fleck = grain(P, .0022, 3, 2)
    fade = .62 * bump(z, .66, .15) * smooth(.03, -.05, y) + .55 * bump(z, .49, .07) * smooth(.02, -.04, y) + .40 * bump(z, .84, .07) * smooth(.04, .08, y) + .12
    fade = np.clip(fade * (.25 + 1.0 * n) + .22 * ridge * smooth(.1, .35, z), 0, 1); c = mixin(np.tile([.16, .20, .285], (len(P), 1)), [.48, .54, .61], fade * .9)
    c *= (.80 + .28 * slub + .16 * fleck)[:, None] * (1 - .38 * crease)[:, None]
    seam = np.maximum(line(y - .02, .0022) * (z < .93), line(X - .012, .002) * (y < 0) * (z > .80)); h = h - seam * .0012
    stitch = np.maximum(line(y - .029, .0011), line(y - .035, .0011)) * (z < .93) * (np.sin(z * 1300) > -.3)
    c = c * (1 - .45 * seam[:, None]) * (1 + .22 * bump(y, .02, .012) * (z < .93) * (slub > .5))[:, None]; c = mixin(c, [.52, .36, .17], .75 * stitch)
    for cz, hw, hh, front in ((.80, .062, .072, False),):
        d = panel(P, .098, cz, hw, hh, front); edge = np.maximum(line(d + .003, .0011), line(d + .009, .0011)) * (np.sin((z + x) * 1300) > -.3); c = mixin(c, [.52, .36, .17], .7 * edge); c *= (1 - .3 * line(d, .002))[:, None]; h = h + (d < 0) * .0012
    d = np.abs(np.hypot((X - .165) / .085, (z - .925) / .075) - 1); curve = line(d, .02) * (y < .0) * (z < .93) * (X < .165); c *= (1 - .4 * curve)[:, None]; h = h - curve * .0008
    c *= (1 - .35 * bump(z, .118, .012))[:, None]
    return c, h, np.full(len(P), .93)
def flannel_real(P, h):
    """A brushed cotton check, washed many times."""
    x, y, z = P.T; X = np.abs(x); ridge, crease = rubbed(h); arm = X > .2
    along = np.where(arm, X, z); round_ = np.where(arm, np.arctan2(z - 1.446, y - .055) * .052, np.arctan2(x, -y) * .145); pitch = .058
    band = lambda t: smooth(.44, .47, np.abs((t / pitch) % 1 - .5) * 1.0 + .22)
    a, b = band(along), band(round_); thin = np.maximum(line(((along / pitch) % 1 - .5) * pitch, .0022), line(((round_ / pitch) % 1 - .5) * pitch, .0022))
    twill = np.sin((along + round_) * 2100) * .5 + .5; red, dark = np.array([.47, .135, .115]), np.array([.115, .105, .115])
    k = (a + b) / 2; c = red * (1 - k[:, None]) + dark * k[:, None]; c = mixin(c, [.62, .55, .46], thin * (.25 + .35 * twill))
    c = mixin(c, [.42, .33, .30], .16 + .22 * ridge * grain(P, .05, 11) + .10 * grain(P, .003, 12, 2)); c *= (.80 + .34 * grain(P, .002, 13, 2))[:, None] * (1 - .45 * crease)[:, None]
    seam = np.maximum(line(y - .06, .002) * arm, line(X - .205, .003) * (z > 1.28)); return c * (1 - .4 * seam[:, None]), h - seam * .0012, np.full(len(P), .95)
def silver(P, h, edge=True):
    """Reflective tape, scuffed and creased: how much of it is here, and its colour."""
    x, y, z = P.T; crease = rubbed(h)[1]; scuff = smooth(.50, .85, grain(P, .020, 23))
    c = np.array([.47, .48, .47]) * (.86 + .10 * np.sin((x + np.abs(((z * 90) % 2) - 1) * .012) * 1500) + .16 * (grain(P, .05, 24) - .5))[:, None]
    return mixin(c, [.27, .26, .24], .28 * scuff + .35 * crease), scuff
def taped(P, c, h, t, r):
    s, scuff = silver(P, h); c = c * (1 - t[:, None]) + s * t[:, None]; c *= (1 - .4 * line(t - .5, .4))[:, None]
    return c, h + .0006 * t, r - .32 * t * (1 - .8 * scuff)
def vest_real(P, h, w):
    """A polyester vest that has been out in the sun: the colour gone chalky on top, tape scuffed and creased."""
    x, y, z = P.T; X = np.abs(x); ridge, crease = rubbed(h); sun = smooth(1.25, 1.48, z) * .55 + .25 * smooth(.45, .8, grain(P, .16, 21)); fresh, old = w["worn"]
    c = mixin(np.tile(fresh, (len(P), 1)), old, sun + .18 * ridge); mesh = np.sin(x * 2400) * np.sin(z * 2400); c *= (.92 + .10 * mesh + .12 * (grain(P, .012, 22) - .5))[:, None] * (1 - .42 * crease)[:, None]
    return taped(P, c, h, tape(P) * (X < .3), .80)
def shell_seams(P):
    """Seams of a jacket or shirt: down the side, along the sleeve and round the shoulder."""
    x, y, z = P.T; X = np.abs(x); arm = X > .2
    return np.maximum.reduce([line(y - .02, .0022) * ~arm * (z < 1.36), line(y - .06, .0022) * arm, line(X - .205, .003) * (z > 1.28), line(z - 1.335, .0022) * (y > .04) * (X < .19)])
def hivis_real(P, h, w):
    """Coated orange rainwear: stiff and faintly shiny, faded on the shoulders and rubbed grey on the ridges."""
    x, y, z = P.T; X = np.abs(x); ridge, crease = rubbed(h); fresh, old = w["worn"]; sun = .5 * smooth(1.25, 1.48, z) + .30 * smooth(.42, .8, grain(P, .14, 25)) + .15 * smooth(.3, .7, X)
    c = mixin(np.tile(fresh, (len(P), 1)), old, sun + .22 * ridge); c *= (.90 + .16 * grain(P, .006, 26, 3))[:, None] * (1 - .42 * crease)[:, None]
    trousers = z < .955; seam = np.where(trousers, np.maximum(line(y - .02, .0022), line(X - .012, .002) * (y < 0) * (z > .8)), shell_seams(P)); c *= (1 - .42 * seam)[:, None]
    return taped(P, c, h - seam * .0012, tape(P), .66 + .14 * ridge)
def twill_real(P, h, w):
    """Heavy work trousers: canvas rubbed pale at the thighs, knees and seat, a doubled knee and a leg pocket."""
    x, y, z = P.T; X = np.abs(x); ridge, crease = rubbed(h); col = np.array(w["legs_col"]) / 255; n = grain(P, .09, 1)
    fade = .55 * bump(z, .66, .16) * smooth(.03, -.05, y) + .65 * bump(z, .49, .08) * smooth(.02, -.04, y) + .40 * bump(z, .84, .07) * smooth(.04, .08, y) + .10
    c = mixin(np.tile(col * .74 + .02, (len(P), 1)), col * .55 + .30, np.clip(fade * (.25 + n) + .25 * ridge, 0, 1) * .8); c *= (.86 + .20 * grain(P, .003, 2, 2, (1, 1, 6)) + .10 * grain(P, .0022, 3, 2))[:, None] * (1 - .40 * crease)[:, None]
    seam = np.maximum.reduce([line(y - .02, .0022), line(X - .012, .002) * (y < 0) * (z > .80), line(z - .62, .0022) * (y < .01), line(z - .37, .0022) * (y < .01)]); h = h - seam * .0012
    side = np.maximum(np.abs(y - .02) - .060, np.abs(z - .62) - .085) * 1.; side = np.where(X > .125, side, 1.); flap = line(z - .675, .0025) * (side < 0)
    stitch = np.maximum.reduce([line(y - .029, .0011), line(side + .005, .0011), line(z - .628, .0011) * (y < .01), line(z - .362, .0011) * (y < .01)]) * (np.sin((z + y + x) * 1300) > -.3)
    c *= (1 - .45 * np.maximum.reduce([seam, line(side, .002), flap]))[:, None]; h = h + (side < 0) * .0016 - flap * .001
    return mixin(c, col * .4 + .28, .5 * stitch), h, np.full(len(P), .93)
def jersey_real(P, h, col, seed=0):
    """Knitted cotton: a T-shirt, a work shirt or a hooded top. Washed out, darker with sweat at the neck, back and arms."""
    x, y, z = P.T; X = np.abs(x); ridge, crease = rubbed(h); col = np.array(col) / 255; wash = .30 * smooth(1.2, 1.46, z) + .35 * smooth(.42, .78, grain(P, .12, 14 + seed)) + .25 * ridge
    c = mixin(np.tile(col * .78, (len(P), 1)), col * .62 + .22, wash * .8); c *= (.84 + .18 * grain(P, .0022, 15, 2) + .12 * grain(P, .010, 16, 3))[:, None] * (1 - .42 * crease)[:, None]
    wet = np.maximum.reduce([bump(z, 1.45, .05) * (X < .1), .9 * bump(x, 0, .05) * smooth(.04, .08, y) * bump(z, 1.32, .12), .9 * bump(X, .20, .05) * bump(z, 1.33, .06)]) * smooth(.30, .62, grain(P, .06, 17)); c *= (1 - .32 * wet)[:, None]
    seam = np.maximum(shell_seams(P), line(X - .318, .002) * (X > .2)); return c * (1 - .38 * seam)[:, None], h - seam * .001, np.full(len(P), .95)
def leather_real(P, h, w):
    """A welder's split-cowhide jacket: dark and greasy where hands go, pale and scraped on the ridges, burnt in spots."""
    x, y, z = P.T; X = np.abs(x); ridge, crease = rubbed(h); pebble, broad = grain(P, .0045, 71, 3), grain(P, .08, 72); cracks = smooth(.055, .0, np.abs(grain(P, .022, 73, 3) - .5)) * smooth(.4, .65, broad)
    c = mixin(np.tile([.33, .195, .105], (len(P), 1)), [.46, .32, .20], .30 * ridge + .35 * smooth(.45, .75, broad) + .15 * smooth(1.3, 1.48, z)); c *= (.84 + .26 * pebble)[:, None] * (1 - .45 * crease)[:, None] * (1 - .30 * cracks)[:, None]
    burn = smooth(.86, .93, grain(P, .007, 74, 2)) * smooth(.45, .6, grain(P, .10, 75)) * (y < .05); c = mixin(c, [.045, .04, .038], .85 * burn)
    seam = shell_seams(P); double = np.maximum(line(y - .068, .0013) * (X > .2), line(X - .214, .0013) * (z > 1.28)) * (np.sin((x + z + y) * 900) > -.2); c = mixin(c * (1 - .5 * seam)[:, None], [.52, .44, .30], .6 * double)
    return c, h + .0005 * (pebble - .5) - cracks * .0005 - seam * .0014 - burn * .0004, .70 - .22 * smooth(.55, .8, grain(P, .07, 76)) + .12 * ridge
def suit_real(P, h, w):
    """A paper-thin disposable suit: crisp crumples, a taped zip, and the week's paint drifted over it."""
    x, y, z = P.T; X = np.abs(x); ridge, crease = rubbed(h); bend = np.minimum(np.abs(grain(P, .045, 81, 3) - .5), np.abs(grain(P, .032, 82, 3) - .5)); crumple = smooth(.030, .0, bend); h = h + .0009 * crumple
    c = np.tile([.70, .69, .655], (len(P), 1)) * (.90 + .10 * grain(P, .003, 83, 2) + .08 * grain(P, .10, 84))[:, None] * (1 - .36 * crease - .10 * crumple)[:, None]
    zipf = line(x, .014) * (y < 0) * (z > .9) * (z < 1.5); teeth = line(x, .003) * zipf; seam = np.maximum(line(y - .02, .002) * (X < .2), line(y - .06, .002) * (X > .2)); c *= (1 - .10 * zipf - .35 * teeth - .30 * seam - .25 * line(np.abs(x) - .013, .0016) * zipf)[:, None]; h = h + .0008 * zipf - .001 * seam
    front = smooth(.06, -.06, y); mist = np.clip((.55 * smooth(.35, .7, X) * (z > 1.2) + .55 * front * bump(z, 1.05, .28) + .25 * front) * smooth(.30, .72, grain(P, .11, 85)), 0, 1) * (.55 + .45 * grain(P, .0025, 86, 2))
    c = mixin(c, [.23, .33, .41], .75 * mist); near = np.clip(front * bump(z, 1.0, .35) + smooth(.4, .7, X), 0, 1); drops = smooth(.80, .82, grain(P, .0045, 87, 2)) * smooth(.45, .65, grain(P, .09, 88)) * smooth(.1, .5, near); big = smooth(.885, .895, grain(P, .010, 89, 2)) * smooth(.3, .6, near); d = np.maximum(drops, big)
    return mixin(c, [.17, .27, .35], .9 * d), h + .0004 * d, .74 - .25 * d
def grime_real(P, base, h, level=1.):
    """Site dirt goes where it would: cement on knees, shins, seat and cuffs and caught on raised cloth, hand grease on thighs and hems."""
    x, y, z = P.T; X = np.abs(x); ridge, crease = rubbed(h); n, fine = grain(P, .07, 31), grain(P, .006, 32)
    where = .95 * smooth(.42, .04, z) + 1.0 * bump(z, .49, .075) * smooth(.03, -.05, y) + .5 * bump(z, .87, .07) * smooth(.04, .08, y) + .55 * smooth(.55, .74, X) * (z > 1.2) + .3 * bump(z, 1.02, .08) + .10
    cement = np.clip(where * smooth(.36, .70, n) * (.45 + .8 * fine) + .20 * ridge * where, 0, .8) * level; base = mixin(base, DUST, cement * .85)
    splash = smooth(.80, .95, grain(P, .008, 33, 3)) * smooth(.75, .1, z) * smooth(.45, .6, n); base = mixin(base, DUST * 1.12, splash * .5 * level)
    grease = smooth(.54, .74, grain(P, .055, 35)) * (bump(z, .74, .08) * smooth(.0, -.06, y) + .6 * bump(z, .96, .05) + .5 * smooth(.62, .74, X) * (z > 1.2) + .12); return mixin(base, FILTH, grease * .45 * level)
def skin_real(P, face, tone, hands):
    """Blood under the skin at nose, cheeks, ears and knuckles, pores, and a day's dust."""
    x, y, z = P.T; X = np.abs(x); red = bump(z, 1.632, .018) * bump(x, 0, .02) * (y < -.09) + .7 * bump(z, 1.622, .02) * bump(X, .045, .02) * (y < -.04) + .8 * (X > .072) * bump(z, 1.65, .035)
    if hands: red = .5 * grain(P, .012, 42)
    face = face * .82 + face.mean(1, keepdims=True) * .18
    c = face * (1 + .20 * (grain(P, .012, 41) - .5) + .12 * (grain(P, .0022, 43, 2) - .5))[:, None]; c = c * (1 - np.clip(red, 0, 1)[:, None] * np.array([-.05, .16, .16]))
    c = mixin(c, DUST * .8, .22 * smooth(.50, .75, grain(P, .03, 44)) + (.12 if hands else 0)); return c, .00016 * (grain(P, .0028, 45, 2) - .5)
FLAG = np.stack([HEADV, HANDV, SHOEV], 1).astype(float); REST, FLAGS, NORM = raster(BF, BUV, BV, FLAG, normals(BV, BF))
HAVE = np.abs(REST).sum(-1) > 0
isl = lambda sel: raster(BF[sel], BUV[sel], np.ones((len(BV), 1)))[0][..., 0] > .5
M_HEAD, M_HAND, M_SHOE = isl(F_HEAD), isl(F_HAND), isl(F_SHOE)
M_EYE = raster(EF, EUV, np.ones((len(EV), 1)))[0][..., 0] > .5
def line(d, w): return smooth(w, w * .45, np.abs(d))
def tape(P):
    """Silver bands: two round the body, one over each shoulder, two on each limb."""
    x, y, z = P.T; X = np.abs(x); trunk = (X < .215) | (z < 1.2)
    return np.maximum.reduce([line(z - 1.06, .026) * trunk * (z > .95), line(z - 1.20, .026) * trunk, line(X - .105, .024) * (z > 1.20) * trunk, line(X - .36, .026) * ~trunk, line(X - .61, .026) * ~trunk, line(z - .40, .026), line(z - .27, .026)])
def cloth_paint(P, w, col, seed, leather=False, denim=False):
    """Colour, height and roughness of worn work clothes."""
    x, y, z = P.T; X = np.abs(x); h = folds(P if seed < 50 else P + .31, 1.) * (.5 if leather else 1.); base = np.tile(np.array(col, float) / 255, (len(P), 1))
    fold = np.clip(h / .005, -1, 1); base *= (1 + .17 * fold)[:, None]; base *= (1 + .06 * noise(P, 7, seed) + .035 * noise(P, 60, seed + 1, 2))[:, None]
    if denim: base = base * (1 + .30 * smooth(.2, 1, noise(P, 5, seed + 4) * .4 + bump(z, .62, .13) + .8 * bump(z, .50, .06) - .3)[:, None] * [1, 1, .9])
    if leather: crack = smooth(.55, .9, np.abs(noise(P, 38, seed + 2))); base *= (1 - .22 * crack)[:, None]; h -= crack * .0004; base *= (1 + .35 * smooth(.3, 1., noise(P, 9, seed + 6)))[:, None]
    weave = np.sin(x * 1500 + z * 1500) * np.sin(z * 1500 - x * 1500 + y * 1500); base *= (1 + .035 * weave)[:, None]
    seam = np.maximum.reduce([line(y - .02, .0035) * (z < .93), line(y - .03, .0035) * (z > .95) * (X > .12) * (X < .3), line(z - 1.30, .0030) * (y > .05) * (X < .16), line(X - .215, .004) * (z > 1.28)]); base *= (1 - .32 * seam)[:, None]; h -= seam * .0012
    return base, h, np.full(len(P), .62 if leather else .88)
def grime(P, base, w, seed):
    """Concrete dust where it kneels, sits and wades; darker filth where its hands go."""
    x, y, z = P.T; X = np.abs(x); n = noise(P, 6, seed + 9) * .5 + .5; low = smooth(.55, .05, z) * .75 + .9 * bump(z, .49, .07) * (y < .02) + .35 * bump(z, .90, .06) * (y > .05) + .45 * smooth(.55, .76, X) * (z > 1.2)
    d = np.clip(low * (.35 + .65 * n) * smooth(-.6, .5, noise(P, 21, seed + 10)), 0, .75)[:, None]; base = base * (1 - d) + np.array([.47, .43, .37]) * d
    dark = np.clip(smooth(.35, .9, noise(P, 8, seed + 12)) * .35, 0, .5)[:, None]; return base * (1 - dark) + base * np.array([.45, .40, .35]) * dark
def panel(P, cx, cz, hw, hh, front=True):
    x, y, z = P.T; d = np.maximum(np.abs(np.abs(x) - cx) - hw, np.abs(z - cz) - hh); on = (y < .0) if front else (y > .03); return np.where(on, d, 1.)

def paint(w):
    seed = sum(map(ord, w["name"])) % 40; size = (S, S * 2); rgb = np.zeros((*size, 3)); alpha = np.ones(size); H = np.zeros(size); R = np.full(size, .85)
    P = REST[HAVE]; x, y, z = P.T; X = np.abs(x); hd, hn, sh = M_HEAD[HAVE], M_HAND[HAVE], M_SHOE[HAVE]
    # ── body
    real = w["name"] in REAL; kindmap = np.ones(size); kinds = np.ones(len(P))
    trouser = z < .955; base, h, r = cloth_paint(P, w, w["top"], seed)
    lb, lh, lr = cloth_paint(P, w, w["legs_col"], seed + 1, denim=w["legs_col"] == DENIM); base[trouser] = lb[trouser]
    if w.get("check"):
        a, b = np.sin(z * 150) > .1, np.sin(np.where(X > .2, X, np.arctan2(x, -y) * .15) * 150) > .1; k = (a.astype(float) + b) / 2; c = (.45 + .75 * k)[:, None] * np.array(w["top"]) / 255; c = np.where((np.abs(np.sin(z * 75)) > .994)[:, None], .62, c); base = np.where((~trouser)[:, None], c * (1 + .15 * np.clip(h / .005, -1, 1))[:, None], base)
    if real:
        hs = HEIGHT["body"][HAVE]; top = flannel_real(P, hs) if w.get("check") else suit_real(P, hs, w) if w.get("overall") else jersey_real(P, hs, w["top"])
        leg = suit_real(P, hs, w) if w.get("overall") else denim_real(P, hs) if w["legs_col"] == DENIM else hivis_real(P, hs, w) if w["legs_col"] == ORANGE else twill_real(P, hs, w)
        base, h, r = (np.where(trouser[:, None] if a.ndim == 2 else trouser, a, b) for a, b in zip(leg, top)); kinds = np.full(len(P), 1.) if w.get("overall") else np.where(trouser, .6, .35)
    for cz, hw, hh, front in () if real else ((.66, .050, .075, True), (.80, .055, .065, False)):                    # thigh and seat pockets
        d = panel(P, .115, cz, hw, hh, front); d = np.where(trouser, d, 1.); base *= (1 - .24 * line(d, .003))[:, None]; h += (d < 0) * .0022; flap = line(z - (cz + hh * .55), .003) * (d < 0); base *= (1 - .22 * flap)[:, None]
    if real: pass
    elif w.get("overall"): zipl = line(x, .004) * (y < 0) * (z > .9); base *= (1 - .5 * zipl)[:, None]; h -= zipl * .001; cuff = line(X - .72, .006) + line(z - .14, .006); base *= (1 - .3 * np.clip(cuff, 0, 1))[:, None]
    elif w["legs_col"] == ORANGE:
        t = np.maximum(line(z - .40, .028), line(z - .27, .028)); t = t * trouser; base = base * (1 - t[:, None]) + np.array([.72, .74, .76]) * t[:, None]; r = r - .45 * t; h += t * .0008
    base = grime_real(P, base, hs, .55 if w.get("overall") else 1.) if real else grime(P, base, w, seed)
    if w.get("spatter") and not real: sp = smooth(.70, .78, noise(P, 44, seed + 20, 2)) * smooth(1.7, .3, z); base = base * (1 - sp[:, None]) + np.array([.22, .34, .44]) * sp[:, None]
    tone = np.array(w["skin"]); face = SKIN[HAVE] * tone; grey = (SKIN[HAVE] @ [.3, .6, .1])[:, None]
    flesh = np.array([.80, .60, .48]) * tone * (1 + .06 * noise(P, 14, 3) + .05 * noise(P, 70, 4, 2))[:, None] * (1 - .16 * smooth(1.45, 1.40, z))[:, None]
    if real: (face, fh), (flesh, gh) = skin_real(P, face, tone, False), skin_real(P, flesh * .92, tone, True)
    if w["shell"] == "tee": bare = (X > .24) & ~hn; base = np.where(bare[:, None], flesh * (1 - .22 * smooth(.55, .75, X) * smooth(-.2, .8, noise(P, 9, 6)))[:, None], base); h = np.where(bare, 0, h); r = np.where(bare, .62, r)
    # The scan's own collar and cap line: skin goes on under the clothes.
    if w.get("beard"):
        b = np.array(w["beard"]) * (.55 if real else 1.0); m = smooth(1.625, 1.600, z) * smooth(.012, -.012, y) * smooth(1.535, 1.555, z) * ~((np.abs(z - 1.605) < .0065) & (X < .023)); hair = b * (1 + (1.2 * (grain(P, .0028, 62, 2, (1, 1, 5)) - .5) if real else .35 * noise(P * [1, 1, .35], 170, 7, 2)))[:, None]; face = face * (1 - .85 * m[:, None]) + hair * .85 * m[:, None]
    face = np.where((z < 1.50)[:, None] & (grey < .35), flesh, face); skin = hd & ~(((z < 1.525) | (y > .015)) & bool(w.get("overall"))); base = np.where(skin[:, None], face, base); h = np.where(hd, fh if real else 0, h); r = np.where(skin, .50 + .12 * grain(P, .01, 46) if real else .58, r); kinds = np.where(hd | hn | sh, 1., kinds)
    gl = w["glove"]; g = flesh * 1.02 if gl is None else np.array(gl) / 255 * (1 + .16 * noise(P, 34, 31) + .08 * noise(P, 90, 32))[:, None]
    if gl is not None: palm = smooth(.1, -.4, NORM[HAVE][:, 2]); g = g * (1 - .55 * palm[:, None] * smooth(-.4, .6, noise(P, 20, 33))[:, None]); cuff = line(X - .765, .004); g *= (1 - .4 * cuff)[:, None]
    if real and gl is not None: g = mixin(g * (.55 + .45 * grain(P, .004, 54, 3))[:, None], FILTH, .55 * smooth(.42, .72, grain(P, .03, 55))); g = mixin(g, DUST, .35 * smooth(.5, .75, grain(P, .012, 56)))
    if gl is None: g = g * (1 - .25 * smooth(.2, .8, noise(P, 25, 35)))[:, None]
    base = np.where(hn[:, None], g, base); h = np.where(hn, gh * 2 if real else .0008 * noise(P, 40, 36), h); r = np.where(hn, .7, r)
    lt = np.array(w["boot"]) / 255 * (1 + .14 * noise(P, 24, 41) + .10 * noise(P, 70, 42))[:, None]; sole = smooth(.030, .026, z); lace = line(np.sin(z * 260) * .01, .0035) * (np.abs(X - .096) < .022) * (y < -.0) * (z > .055); toe = line(y + .095, .004) * (z > .03)
    lt = lt * (1 - .45 * toe[:, None]) * (1 - sole[:, None]) + np.array([.09, .085, .08]) * sole[:, None]; lt = lt * (1 - lace[:, None]) + np.array([.62, .50, .22]) * lace[:, None]; dust = np.clip(smooth(.12, .0, z) * (.4 + .4 * noise(P, 15, 44)), 0, .7)[:, None]; lt = lt * (1 - dust) + np.array([.46, .43, .38]) * dust
    if real: scuff = smooth(.55, .75, grain(P, .018, 51)) * smooth(.02, .05, z); lt = mixin(lt * (.72 + .3 * grain(P, .05, 52))[:, None], [.30, .22, .15], .35 * scuff); lt = mixin(lt, DUST, .8 * smooth(.40, .75, grain(P, .03, 53)) * smooth(.14, .02, z))
    base = np.where(sh[:, None], lt, base); h = np.where(sh, lace * .003 - toe * .001 + sole * .001 * np.sign(np.sin(x * 400 + y * 400)), h); r = np.where(sh, .72, r)
    hem = bump(z, .125, .02) * ~sh; base *= (1 - .35 * hem * (z < .2))[:, None]
    A = np.zeros((S, S, 3)); A[HAVE] = base; A = np.where(M_EYE[..., None] & ~HAVE[..., None], SKIN, A); rgb[:, :S] = A; q = np.zeros((S, S)); q[HAVE] = h; H[:, :S] = q; q = np.full((S, S), .85); q[HAVE] = r; q[M_EYE & ~HAVE] = .15; R[:, :S] = q; q = np.ones((S, S)); q[HAVE] = kinds; kindmap[:, :S] = q
    # ── shell
    kind = w["shell"]; col = w["shell_col"]; base, h, r = cloth_paint(P, w, col, seed + 60, leather=bool(w.get("leather")))
    if real:
        hs = HEIGHT["shell"][HAVE]; thread = {"vest": .85, "jacket": 1. if w.get("leather") else .6, "tee": .35, "hood": 1.}[kind]
        base, h, r = vest_real(P, hs, w) if kind == "vest" else leather_real(P, hs, w) if w.get("leather") else hivis_real(P, hs, w) if kind == "jacket" else jersey_real(P, hs, col, 5) if kind == "tee" else suit_real(P, hs, w)
    elif w.get("tape"): t = tape(P) if kind == "jacket" else tape(P) * (X < .3); base = base * (1 - t[:, None]) + np.array([.74, .76, .78]) * (1 + .10 * np.sin(x * 900) * np.sin(z * 900))[:, None] * t[:, None]; r = r - .5 * t; h += .0008 * t; e = line(np.abs(t - .5), .3); base *= (1 - .15 * e)[:, None]
    zipl = line(x, .006 if kind == "jacket" else .004) * (y < 0) * (kind != "tee"); base *= (1 - .55 * zipl)[:, None]; h -= zipl * .0015
    if kind in ("jacket", "vest"):
        for cz, hh in ((.965, .05), (1.33, .045)): d = panel(P, .105, cz, .048, hh); base *= (1 - .24 * line(d, .003))[:, None]; h += (d < 0) * .002; base *= (1 - .3 * line(z - cz - hh * .5, .003) * (d < 0))[:, None]
    if kind == "vest" and w["name"] == "foreman": back = panel(P, 0, 1.33, .10, .028, False); base = np.where((back < 0)[:, None], np.array([.08, .08, .09]), base)
    if w.get("harness"):
        s = np.maximum.reduce([line(X - (.070 + .25 * np.maximum(0, 1.30 - z) * 0 + .03 * smooth(1.40, 1.48, z)), .022) * (z > .98) * (X < .2) * (y < .02), line(X - np.abs(z - 1.33) * .55, .022) * (y >= .02) * (z > .98) * (X < .2), line(z - 1.30, .018) * (y < .0) * (X < .09)])
        if real: s = smooth(.30, .42, s)                       # webbing has a clean edge
        weave = 1 + (.05 * np.sin((x + z) * 700) if real else .12 * np.sin((x + z) * 1400)); base = base * (1 - s[:, None]) + (np.array([.34, .075, .06]) * (.85 + .25 * grain(P, .02, 57))[:, None] if real else np.array([.62, .10, .08])) * weave[:, None] * s[:, None]; h += s * .0030; r = r * (1 - s) + .82 * s if real else r - .2 * s
    base = grime_real(P, base, hs, .45 if kind == "hood" else .8) if real else grime(P, base, w, seed + 60)
    if w.get("leather") and not real: burn = smooth(.72, .85, noise(P, 34, 77, 2)); base *= (1 - .7 * burn)[:, None]
    wob = .004 * noise(P, 6, seed + 70)
    if kind == "jacket": cut = np.maximum.reduce([.865 + wob - z, X - .735 - wob, np.where(X < .095, z - 1.512, -1)])
    elif kind == "vest": hole = np.hypot((z - 1.415) / .155, (y - .03) / .16); cut = np.maximum.reduce([.905 + wob - z, X - .168 - .02 * smooth(1.40, 1.47, z), np.where((X > .13) & (z > 1.2), 0, -1) * 1., np.where(y < .02, z - (1.31 + X * 2.1), np.where(X < .09, z - 1.505, -1))])
    elif kind == "tee": cut = np.maximum.reduce([.93 - z, X - .335 - wob, np.where(X < .085, z - 1.485, -1)])
    else: ang = np.hypot(x / .062, (z - 1.645) / .092); cut = np.where(y < .0, (1 - ang) * .06, -1); cut = np.maximum(cut, 1.485 - z)
    if kind == "hood": rim = line(cut + .006, .006) * (y < 0); base *= (1 - .3 * rim)[:, None]; r = r * 1.
    edge = line(cut + .004, .0045) * (cut < 0); base *= (1 - (.30 if kind != "vest" else .55) * edge)[:, None]
    a = (cut < 0).astype(float)
    if kind != "hood":
        a = np.where(hd, 0, a)
        if w.get("beard"):
            strands = (grain(P, .0024, 61, 3, (1, 1, 7)) - .5) * 3.4 if real else noise(P * [1, 1, .3], 190, 7, 2); m = smooth(1.628, 1.596, z + .010 * smooth(.03, .06, X)) * smooth(.008, -.02, y) * smooth(1.53, 1.55, z) * (1 - 1.3 * bump(z, 1.605, .0075) * bump(X, 0, .024)); keep = m + .22 * strands > .55
            base = np.where(hd[:, None], mixin(np.tile(w.get("strands", [np.array(w["beard"]) * .5])[0], (len(P), 1)), w.get("strands", [0, np.array(w["beard"]) * 1.25 + .04])[1], .8 * smooth(.1, 1.3, strands)) if real else np.array(w["beard"]) * (1 + .5 * strands)[:, None], base); h = np.where(hd, .0015 * strands, h); r = np.where(hd, .75, r); a = np.where(hd, keep, a)
    else: a = np.where(hd, a, 0)
    a = np.where(hn | sh, 0, a); A = np.zeros((S, S, 3)); A[HAVE] = base; rgb[:, S:] = A; q = np.zeros((S, S)); q[HAVE] = h; H[:, S:] = q; q = np.full((S, S), .85); q[HAVE] = r; R[:, S:] = q; q = np.zeros((S, S)); q[HAVE] = a; alpha[:, S:] = q
    # ── swatches
    cols = swatch_colours(w); cols["shell"] = col if kind == "jacket" else cols["wood"]; 
    if real:                                                  # collar and hood match the worn cloth, straps and pads are dulled
        for n in cols: cols[n] = tuple(np.array(cols[n]) * (.78 if n not in ("lens", "shade", "steel", "white") else 1.))
        cols["cloth"] = tuple(np.array(w["top"]) * .70 + 20)
        if kind == "jacket": cols["shell"] = (84, 53, 31) if w.get("leather") else tuple(255 * np.array(w["worn"][0]) * .92)
    rough = dict(hat=.32, lens=.08, shade=.06, steel=.38, filter=.5, red=.4, black=.45, pad=.6, white=.7)
    for n in SWATCHES + (["shell"] if kind == "jacket" else []):
        u, v = SW[n]; x0, y0, c = round(u * S * 2), int((1 - v - CELL) * S), int(CELL * S); cw = c
        yy, xx = np.mgrid[0:c, 0:cw]; Q = np.stack([xx.ravel() / cw, yy.ravel() / c, np.full(c * cw, .3)], 1); k = 1 + .05 * noise(Q, 3, 90) + .05 * noise(Q, 12, 91); scr = smooth(.80, .95, noise(Q * [1, 6, 1], 5, 92)); c3 = np.array(cols[n], float) / 255 * k[:, None]; dirt = np.clip(smooth(.1, 1, noise(Q, 4, 93)) * .30, 0, 1)[:, None] * (n not in ("lens", "shade"))
        c3 = c3 * (1 - dirt) + np.array([.42, .38, .33]) * dirt; c3 = c3 * (1 - .4 * scr[:, None] * (n in ("hat", "black", "steel"))); rgb[y0:y0 + c, x0:x0 + cw] = c3.reshape(c, cw, 3); alpha[y0:y0 + c, x0:x0 + cw] = 1; R[y0:y0 + c, x0:x0 + cw] = (rough.get(n, .85) + .25 * dirt[:, 0]).reshape(c, cw) if n not in ("lens", "shade") else .08; H[y0:y0 + c, x0:x0 + cw] = 0
    # Bleed colour past every edge, so mip levels do not pull black in.
    img = Image.fromarray((np.clip(rgb, 0, 1) * 255).astype(np.uint8)); solid = (rgb.sum(-1) > 0)
    fill = np.asarray(img, float) * solid[..., None]; wt = solid.astype(float); out = fill.copy(); have = solid.copy()
    for rad in (2, 6, 20):
        a1 = gaussian_filter(wt, rad, truncate=2); b1 = np.stack([gaussian_filter(fill[..., i], rad, truncate=2) for i in range(3)], -1); ok = ~have & (a1 > .004); out[ok] = b1[ok] / a1[ok][:, None]; have |= ok
    out[~have] = 90; colour = np.dstack([out.clip(0, 255), alpha * 255]).astype(np.uint8)
    if real: q = np.ones((S, S)); q[HAVE] = np.where(hd, 1., thread); kindmap[:, S:] = np.where(alpha[:, S:] > .5, q, 1.); kindmap[:int(S * .4), S + int(S * .67):] = 1.
    # Folds and seams as a normal map. A texel is about 1.1 mm of cloth (0.7 for those in REAL).
    Hs = gaussian_filter(H, 1.); gy, gx = np.gradient(Hs); k = S / 1024 / (.0011 if real else .0016); nx, ny = np.clip(-gx * k, -.8, .8), np.clip(gy * k, -.8, .8); nz = 1 / np.sqrt(1 + nx ** 2 + ny ** 2)
    nm = Image.fromarray(((np.stack([nx * nz, ny * nz, nz], -1) * .5 + .5) * 255).astype(np.uint8)).resize((2048, 1024) if real else (S, S // 2), Image.BOX); orm = Image.fromarray(np.dstack([kindmap * 255, R.clip(0, 1) * 255, np.zeros(size)]).astype(np.uint8)).resize((1024, 512) if real else (S // 2, S // 4), Image.BOX)
    return Image.fromarray(colour, "RGBA"), nm, orm

# ── Export ──────────────────────────────────────────────────────────────────
def build(name):
    w = dict(CREW[name], name=name); body, V, T, pick = dress(w); shelled = np.zeros(len(BV), bool); shelled[BF[pick & ~F_HEAD].ravel()] = True
    kit = build_kit(w, V, T, shelled); eyes = reshape(EV, w); half = np.array([.5, 1.])
    under = np.ones(len(BF), bool)
    if name == "sprayer": under = ~(F_HEAD & (BV[BF].mean(1)[:, 1] > .02) & (BV[BF].mean(1)[:, 2] > 1.60))       # nothing inside the hood
    if w["hat"]: under &= ~(F_HEAD & (BV[BF].mean(1)[:, 2] > 1.745))
    if "weldmask" in w["kit"]: under &= ~(F_HEAD & (BV[BF].mean(1)[:, 2] > 1.70))
    parts = [(V, BF[under], BUV[under] * half, BW), (T, BF[pick], BUV[pick] * half + [.5, 0], BW), (eyes, EF, EUV * half, EW)]
    verts, faces, uvs, weights, n = [], [], [], [], 0
    for P, F, U, W in parts:
        used, inv = np.unique(F, return_inverse=True); verts.append(P[used]); faces += (inv.reshape(F.shape) + n).tolist(); uvs += U.reshape(-1, 2).tolist(); weights.append(W[used]); n += len(used)
    KU = np.concatenate(kit.U)
    for f in kit.F: faces.append([i + n for i in f]); uvs += KU[list(f)].tolist()
    verts.append(np.concatenate(kit.V)); weights.append(np.concatenate(kit.W)); verts = np.concatenate(verts); weights = np.concatenate(weights)
    me = bpy.data.meshes.new(name); me.from_pydata(verts.tolist(), [], faces); me.uv_layers.new(name="UVMap").data.foreach_set("uv", np.array(uvs).ravel()); me.shade_smooth(); me.set_sharp_from_angle(angle=math.radians(62)); me.update()
    ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob); ob.parent = RIG; ob.modifiers.new("rig", "ARMATURE").object = RIG
    top = np.argsort(-weights, 1)[:, :4]
    for j, b in enumerate(BONES): ob.vertex_groups.new(name=b)
    for i, t in enumerate(top):
        s = weights[i, t].sum()
        for j in t:
            if weights[i, j] > .002: ob.vertex_groups[j].add([i], weights[i, j] / s, "REPLACE")
    mat = bpy.data.materials.new(name); nt = mat.node_tree; bsdf = nt.nodes["Principled BSDF"]; tmp = Path(bpy.app.tempdir)
    def tex(img, tag, data):
        path = tmp / f"{name}_{tag}.png"; img.save(path); node = nt.nodes.new("ShaderNodeTexImage"); node.image = bpy.data.images.load(str(path))
        if data: node.image.colorspace_settings.name = "Non-Color"
        return node
    colour, nm, orm = paint(w); c = tex(colour, "colour", 0); nt.links.new(c.outputs[0], bsdf.inputs["Base Color"])
    cut = nt.nodes.new("ShaderNodeMath"); cut.operation = "GREATER_THAN"; cut.inputs[1].default_value = .5; nt.links.new(c.outputs[1], cut.inputs[0]); nt.links.new(cut.outputs[0], bsdf.inputs["Alpha"])
    m = nt.nodes.new("ShaderNodeNormalMap"); nt.links.new(tex(nm, "normal", 1).outputs[0], m.inputs[1]); nt.links.new(m.outputs[0], bsdf.inputs["Normal"])
    sep = nt.nodes.new("ShaderNodeSeparateColor"); nt.links.new(tex(orm, "rough", 1).outputs[0], sep.inputs[0]); nt.links.new(sep.outputs[1], bsdf.inputs["Roughness"]); nt.links.new(sep.outputs[2], bsdf.inputs["Metallic"])
    mat.use_backface_culling = True; me.materials.append(mat); ob["tall"] = w["tall"]; ob["real"] = int(name in REAL); ob["stands"] = float(BV[:, 2].max()); ob["girth"] = 1 + max(w["belly"] * 1.6, w["chest"])
    bpy.ops.object.select_all(action="DESELECT"); ob.select_set(True); RIG.select_set(True); OUT.mkdir(exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=str(OUT / f"{name}.glb"), use_selection=True, export_animations=False, export_yup=True, export_extras=True, export_skins=True, export_image_format="WEBP", export_image_quality=90)
    print(f"{name}: {len(verts)} vertices, {sum(len(f) - 2 for f in faces)} triangles")
    ob.select_set(False); bpy.data.objects.remove(ob)
for name in CREW:
    if SHARP and name in ONLY or not SHARP and name not in REAL and (not ONLY or name in ONLY): build(name)
