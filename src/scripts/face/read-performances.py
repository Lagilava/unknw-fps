#!/usr/bin/env python3
"""Lays the performances of film actors on the people of the story scenes, and writes src/modules/story_takes.ts.

  python3 src/scripts/face/read-performances.py folder-of-clips face_landmarker.task [--keep points.npz]

Needs `pip install mediapipe opencv-python-headless scipy`, MediaPipe's face_landmarker.task and the CREMA-D clips of the actors in CAST below
(VideoFlash/<name>.flv, github.com/CheyneyComputerScience/CREMA-D, Open Database License). The film itself is not in the repository.

MediaPipe follows 478 points on the actor's face. Its ready-made expression scores hardly see sadness, so they are used only for the lids:
everything else is solved from the points. story-landmarks.npz says where those same points sit on Juno's head and how far each movement of
her face (MORPHS in build-story-people.py; all five people share them) carries each one, and every frame asks which mix of movements puts
her points where the actor's went. --keep stores the points, so a second run takes seconds."""
import sys, glob, os, numpy as np
from scipy.optimize import lsq_linear
from scipy.ndimage import gaussian_filter1d
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, "../../modules/story_takes.ts")

# Who plays whom, and how many takes of each mood: n plain, s sad, a angry, h glad, f worried.
CAST = {"juno": ("1074", dict(n=7, s=7, a=5, h=5, f=3)), "adeyemi": ("1061", dict(n=3, s=6, a=2, h=2)), "vey": ("1051", dict(n=4, h=3, a=2)), "you": ("1059", dict(n=4, s=4))}
MOOD = dict(n="NEU", s="SAD", a="ANG", h="HAP", f="FEA")
SENTENCES = "TAI IWW TIE DFA ITS MTI IWL TSI WSI IOM ITH".split()

def read(f):
    import cv2, mediapipe as mp
    from mediapipe.tasks.python import vision, BaseOptions
    cv2.setNumThreads(1); out = []; names = None
    o = vision.FaceLandmarkerOptions(base_options=BaseOptions(model_asset_path=sys.argv[2]), running_mode=vision.RunningMode.VIDEO, output_face_blendshapes=True, num_faces=1)
    with vision.FaceLandmarker.create_from_options(o) as d:
        c = cv2.VideoCapture(f); i = 0
        while True:
            ok, fr = c.read()
            if not ok: break
            r = d.detect_for_video(mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(fr, cv2.COLOR_BGR2RGB)), int(i * 1000 / 29.97) + 1); i += 1
            if not r.face_landmarks: out.append(out[-1] if out else [0] * (52 + 478 * 3)); continue
            names = [b.category_name for b in r.face_blendshapes[0]]
            out.append([b.score for b in r.face_blendshapes[0]] + list(np.array([(p.x * 4, -p.y * 3, -p.z * 4) for p in r.face_landmarks[0]]).ravel()))
    return os.path.basename(f)[:-4], np.array(out, np.float32), names

keep = sys.argv[sys.argv.index("--keep") + 1] if "--keep" in sys.argv else None
if keep and os.path.exists(keep): film = dict(np.load(keep))
else:
    from multiprocessing import get_context
    wanted = {a for a, _ in CAST.values()}
    with get_context("fork").Pool() as p: got = p.map(read, sorted(f for f in glob.glob(sys.argv[1] + "/*.flv") if os.path.basename(f)[:4] in wanted))
    film = {"names": next(n for _, _, n in got if n), **{a: b for a, b, _ in got if len(b)}}
    if keep: np.savez(keep, **film)
N = [str(n) for n in film["names"]]

model = np.load(os.path.join(HERE, "story-landmarks.npz")); ALL = [str(s) for s in model["shapes"]]; BASE = model["base"]; DELTA = model["delta"]
SOLVED = [s for s in ALL if s != "blink"]; SHAPES = SOLVED + ["blink"]
# Points that no expression moves: the bridge of the nose, the temples, the corners of the eyes. They say where the head is.
STILL = [6, 197, 195, 5, 4, 168, 127, 356, 234, 454, 33, 263, 133, 362, 54, 284, 21, 251, 103, 332]
W = np.zeros(478)
W[[61,185,40,39,37,0,267,269,270,409,291,146,91,181,84,17,314,405,321,375,78,191,80,81,82,13,312,311,310,415,308,95,88,178,87,14,317,402,318,324]] = 1      # lips
W[[70,63,105,66,107,55,65,52,53,46,300,293,334,296,336,285,295,282,283,276]] = 1.6                                                                           # brows
W[[159,158,160,161,157,173,386,385,387,388,384,398,145,144,153,154,374,373,380,381]] = 1.2                                                                  # lids
W[[152,148,377,175,199,200,18,313,83,216,436,206,426,205,425,50,280,98,327,48,278,2,164]] = .6                                                              # chin, cheeks, nose
USE = np.flatnonzero(W); AXES = np.array([1, 1, .25])   # depth is a guess in a flat picture
STIFF = dict(press=1.2, sneer=1.2, alert=.8, upper=1., lower=1.)
A = np.vstack([np.stack([(DELTA[ALL.index(s)][USE] * AXES * W[USE][:, None]).ravel() for s in SOLVED], 1) * 1000, np.diag([STIFF.get(s, .6) for s in SOLVED]) * 4])
# These faces are smaller, smoother and seen through old glass, so what the actors do has to be a little larger on them.
GAIN = dict(inner=1.6, outer=1.35, down=1.6, grin=1.45, frown=1.4, squint=1.3, jaw=1.1)

def lay(X, T):
    a, t = X[STILL], T[STILL]; ca, ct = a.mean(0), t.mean(0); U, s, V = np.linalg.svd((a - ca).T @ (t - ct)); flip = np.array([1, 1, np.sign(np.linalg.det(U @ V))])
    R = U @ np.diag(flip) @ V; return (X - ca) @ R * ((s * flip).sum() / ((a - ca) ** 2).sum()) + ct, R
points = lambda c: film[c][:, 52:].reshape(-1, 478, 3)
def calm(actor):
    """The actor's own face at rest: eyes open and mouth shut, in the plain takes."""
    mine = [c for c in film if c.startswith(actor) and "_NEU_" in c]; L = np.concatenate([points(c) for c in mine]); S = np.concatenate([film[c][:, :52] for c in mine]); g = lambda n: S[:, N.index(n)]
    k = (g("jawOpen") < np.quantile(g("jawOpen"), .3)) & (g("eyeBlinkLeft") < np.quantile(g("eyeBlinkLeft"), .5)); L = L[k]; ref = lay(L[0], BASE)[0]
    for _ in range(3): ref = np.median([lay(l, ref)[0] for l in L], 0)
    return lay(ref, BASE)[0], np.median(S[k], 0)
def solve(c, ref, rest):
    size = lambda X: np.array([X[454, 0] - X[234, 0], X[10, 1] - X[152, 1], X[454, 0] - X[234, 0]]); k = size(BASE) / size(ref); score = lambda n: film[c][:, N.index(n)]
    smiling = np.clip((score("mouthSmileLeft") - rest[N.index("mouthSmileLeft")]) * 1.6, 0, 1); x, turns = [], []
    for l, sm in zip(points(c), smiling):
        q, R = lay(l, ref); most = np.full(len(SOLVED), 1.15)   # nobody frowns through a grin
        most[SOLVED.index("frown")] = max(.02, .9 * (1 - sm) ** 2); most[SOLVED.index("stretch")] = .6 + .3 * sm; most[SOLVED.index("press")] = .5
        x.append(lsq_linear(A, np.concatenate([((q - ref) * k * AXES)[USE].ravel() * np.repeat(W[USE], 3) * 1000, np.zeros(len(SOLVED))]), (0, most)).x); turns.append(R)
    x = np.array(x); a, q = SOLVED.index("alert"), SOLVED.index("squint"); both = np.minimum(x[:, a], x[:, q]); x[:, a] -= both; x[:, q] -= both
    b0 = rest[N.index("eyeBlinkLeft")]; x = np.column_stack([x, np.clip((np.maximum(score("eyeBlinkLeft"), score("eyeBlinkRight")) - b0 - .05) / (.75 - b0), 0, 1)])
    i = SOLVED.index("inner"); x[:, i] = np.maximum(x[:, i], .55 * np.clip(score("browInnerUp") - rest[N.index("browInnerUp")], 0, 1))
    x = np.clip(gaussian_filter1d(x, .8, axis=0) * [GAIN.get(s, 1) for s in SHAPES], 0, 1)
    R = np.array(turns); head = np.stack([np.arctan2(R[:, 0, 2], R[:, 2, 2]), np.arcsin(np.clip(-R[:, 2, 1], -1, 1)), np.arctan2(R[:, 0, 1], R[:, 1, 1])], 1)
    return x, gaussian_filter1d(head - np.median(head, 0), 1.2, axis=0)
def spoken(x):
    """First and last frame of the words."""
    m = x[:, [SOLVED.index(s) for s in ("jaw", "upper", "lower", "pucker")]].sum(1); move = gaussian_filter1d(np.abs(np.gradient(gaussian_filter1d(m, 1))), 2); k = np.flatnonzero(move > .22 * np.quantile(move, .95)); return k[0], k[-1]

text = {}
for who, (actor, moods) in CAST.items():
    ref, rest = calm(actor); text[who] = {}
    for m, count in moods.items():
        found = []
        for s in SENTENCES:
            c = f"{actor}_{s}_{MOOD[m]}_XX"
            if c not in film: continue
            x, h = solve(c, ref, rest); a, b = spoken(x)
            if b - a < 24: continue
            a0, b1 = max(0, a - 6), min(len(x), b + 14); found.append((s, a - a0, b - a0, np.column_stack([x, np.clip(h / .9 + .5, 0, 1)])[a0:b1]))
        text[who][m] = found[:count]; print(who, m, [(s, a, b, len(d)) for s, a, b, d in found[:count]])
char = lambda c: chr(125) if c == 57 else chr(c + 35)
with open(OUT, "w") as f:
    f.write('''// The story people's acting: what film actors did with their faces and heads while they spoke (CREMA-D, see docs/faces.md), solved onto the
// movements of these faces by src/scripts/face/read-performances.py. GENERATED, never edit by hand. Thirty frames a second; each frame is
// one character per movement and three for the head (turn, nod, tilt: half way is straight), "#" for 0 up to "|" for 1, "}" for the backslash.
export const TAKE_SHAPES = [''' + ", ".join(f'"{s}"' for s in SHAPES) + '''] as const;
/** n plain, s sad, a angry, h glad, f worried. */
export type Mood = "n" | "s" | "a" | "h" | "f";
/** The frames on which the words start and end, then the frames. */
export type Take = [from: number, to: number, frames: string];
export const TAKES: Record<string, Partial<Record<Mood, Take[]>>> = {
''')
    for who, moods in text.items():
        f.write(f"  {who}: {{\n")
        for m, takes in moods.items(): f.write(f"    {m}: [\n" + "".join(f'      [{a}, {b}, "' + "".join(char(int(v)) for v in np.round(d * 89).ravel()) + '"],\n' for _, a, b, d in takes) + "    ],\n")
        f.write("  },\n")
    f.write("};\n")
print(os.path.getsize(OUT) // 1024, "KB")
