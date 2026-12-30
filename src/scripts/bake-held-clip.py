"""How the player's body answers while a zombie has hold of it: src/modules/held_clip.ts.

  python3 src/scripts/bake-held-clip.py <folder of CMU recordings as GLB>      (needs numpy; the recording is 19_03)

Somebody being pulled about by one arm and pulling back. Only the movement is kept, not the stance: what the chest does from
one moment to the next, and what the head does on top of it, so it can be laid over whatever the player is doing with the gun.
"""
import sys
from pathlib import Path
ROOT = Path(__file__).resolve().parents[2]; sys.path.insert(0, str(ROOT / "choreography"))
import numpy as np
from zombie_rig import FPS, about, heading, mix, recording, sample, turned, Y
A, B, FADE = 2.6, 4.4, .3
rec = recording("19_03", sys.argv[1]); n = int((B - A) * FPS); face = -heading(sample(rec, 3.1))
def body(t): p = turned(sample(rec, t), face, sample(rec, t).p); return p.D["Spine2"], p.D["Head"]
def quat(m):
    w = np.sqrt(max(0, 1 + np.trace(m))) / 2; return [(m[2, 1] - m[1, 2]) / 4 / w, (m[0, 2] - m[2, 0]) / 4 / w, (m[1, 0] - m[0, 1]) / 4 / w, w]
rows, (c0, h0) = [], body(A)
for i in range(n):
    c, h = body(A + i / FPS); left = (n - i) / FPS
    if left < FADE: k = 1 - left / FADE; c1, h1 = body(A - left) ; c, h = mix(c, c1, k), mix(h, h1, k)       # the end runs into the beginning
    c = c @ c0.T; rows.append([round(float(v), 4) for v in quat(c) + quat(h @ h0.T @ c.T)])
(ROOT / "src/modules/held_clip.ts").write_text(f"// Made by src/scripts/bake-held-clip.py from a recording of somebody being pulled about. Do not edit by hand.\n// Each row: the turn of the chest, then of the head on top of it, as quaternions in the body's own frame (it faces +z).\nexport const HELD_FPS = {FPS};\nexport const HELD: number[][] = [\n" + "".join("  " + str(r).replace(" ", "") + ",\n" for r in rows) + "];\n")
print(n, "frames")
