"""Keeps hands and forearms out of the body, measured on the zombie's real skin, not on its bones.

`clear` runs on every move when zombies.py builds them: an arm that would go in slides over the skin instead. Run by hand
it only looks:

    python choreography/zombie_touch.py <folder with the CMU recordings> [move ...] [--before]

Prints the deepest point of each move in centimetres, with the frames where it is more than a graze; --before leaves `clear` out.
"""
import struct, sys, tempfile, zlib
from concurrent.futures import ThreadPoolExecutor
from multiprocessing import get_context
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).resolve().parent))
import zombie_rig as R

GRAZE = .015                                            # skin on skin: nobody sees it


class Skin:
    def __init__(s, points=110):
        g, _ = R.glb(R.ROOT / "assets/zombies/parasite_zombie.glb"); at = max((p for m in g["meshes"] for p in m["primitives"]), key=lambda p: g["accessors"][p["attributes"]["POSITION"]]["count"])
        raw = open(R.ROOT / "assets/zombies/parasite_zombie.glb", "rb").read(); data = raw[28 + struct.unpack("<I", raw[12:16])[0]:]
        def read(i):                                    # vertices are stored interleaved
            a = g["accessors"][i]; b = g["bufferViews"][a["bufferView"]]; w = {"SCALAR": 1, "VEC3": 3, "VEC4": 4}[a["type"]]; t = np.dtype({5121: "u1", 5123: "<u2", 5125: "<u4", 5126: "<f4"}[a["componentType"]])
            return np.ndarray((a["count"], w), t, data, b.get("byteOffset", 0) + a.get("byteOffset", 0), (b.get("byteStride") or w * t.itemsize, t.itemsize)).astype(float if t.kind == "f" else int)
        a = at["attributes"]; v, w, j = read(a["POSITION"]), read(a["WEIGHTS_0"]), read(a["JOINTS_0"]); tri = read(at["indices"]).reshape(-1, 3)
        names = [R.plain(g["nodes"][i]["name"]) for i in g["skins"][0]["joints"]]
        def carrier(b):                                 # fingers ride on the hand, the jaw on the head
            while b not in R.BONES: b = R.SKELETON[b][2]
            return b
        own = np.array([R.BONES.index(carrier(n)) for n in names]); W = np.zeros((len(v), len(R.BONES)))
        for k in range(4): np.add.at(W, (np.arange(len(v)), own[j[:, k]]), w[:, k])
        s.W = W / W.sum(1, keepdims=True); s.v = v; main = np.array(R.BONES)[s.W.argmax(1)]
        s.rest = np.array([R.P0[b] for b in R.BONES])
        body = np.isin(main, ["Hips", "Spine", "Spine1", "Spine2", "Neck", "Head", "LeftUpLeg", "RightUpLeg"])
        s.used, t = np.unique(tri[body[tri].all(1)], return_inverse=True); s.tri = t.reshape(-1, 3); s.arm = {}
        for side in ("Left", "Right"):
            e, h = R.P0[side + "ForeArm"], R.P0[side + "Hand"]; far = np.abs(v[:, 0]) > abs(e[0]) + .3 * abs(h[0] - e[0])
            i = np.flatnonzero(np.isin(main, [side + "ForeArm", side + "Hand"]) & far); s.arm[side] = i[::max(1, len(i) // points)]
        s.measure()
    def measure(s, step=.02):
        """How far inside the resting body every point of a 2 cm grid is; outside it is negative."""
        V = s.v[s.used].astype("f4"); T = V[s.tri]; s.low, s.step = V.min(0) - .06, step; size = np.ceil((V.max(0) + .06 - s.low) / step).astype(int) + 1
        at = (np.stack(np.meshgrid(*map(np.arange, size), indexing="ij"), -1).reshape(-1, 3) * step + s.low).astype("f4")
        skin = np.concatenate([V, T.mean(1), *((T[:, k] + T[:, k - 1]) / 2 for k in range(3))])
        kept = Path(tempfile.gettempdir()) / f"zombie-skin-{zlib.crc32(at.tobytes() + skin.tobytes()):08x}.npy"
        if kept.exists(): s.grid = np.load(kept); return
        def part(q):
            near = np.sqrt(np.maximum(0, (q * q).sum(1)[:, None] - 2 * q @ skin.T + (skin * skin).sum(1)).min(1)); A, B, C = (T[None, :, k] - q[:, None] for k in range(3)); a, b, c = (np.sqrt((x * x).sum(-1)) for x in (A, B, C))
            dot = lambda x, y: (x * y).sum(-1); cross = np.stack([B[..., 1] * C[..., 2] - B[..., 2] * C[..., 1], B[..., 2] * C[..., 0] - B[..., 0] * C[..., 2], B[..., 0] * C[..., 1] - B[..., 1] * C[..., 0]], -1)
            wind = np.arctan2(dot(A, cross), a * b * c + dot(A, B) * c + dot(B, C) * a + dot(C, A) * b).sum(1) / (2 * np.pi)      # how often the skin goes round the point
            return np.where(np.abs(wind) > .5, near, -near)
        with ThreadPoolExecutor(4) as pool: s.grid = np.concatenate(list(pool.map(part, np.array_split(at, len(at) // 250)))).reshape(size)
        np.save(kept, s.grid)
    def depth(s, q):
        f = np.clip((q - s.low) / s.step, 0, np.array(s.grid.shape) - 1.001); i = f.astype(int); f = f - i; out = 0.
        for x in (0, 1):
            for y in (0, 1):
                for z in (0, 1): out = out + s.grid[i[:, 0] + x, i[:, 1] + y, i[:, 2] + z] * np.abs(1 - x - f[:, 0]) * np.abs(1 - y - f[:, 1]) * np.abs(1 - z - f[:, 2])
        return out
    def bones(s, pose): D = np.array([pose.D[b] for b in R.BONES]); return D, np.array([pose.at(b) for b in R.BONES]) - np.einsum("bkl,bl->bk", D, s.rest)
    def posed(s, pose, idx): D, t = s.bones(pose); return np.einsum("vkl,vl->vk", np.tensordot(s.W[idx], D, 1), s.v[idx]) + s.W[idx] @ t
    def inside(s, pose, side, body=None):
        """(deepest point in metres, the way out). Each point of the arm is carried back into the resting body with the skin nearest to it."""
        V = s.posed(pose, s.used) if body is None else body; q = s.posed(pose, s.arm[side]); q = q[(q > V.min(0)).all(1) & (q < V.max(0)).all(1)]
        if not len(q): return 0., np.zeros(3)
        k = ((q * q).sum(1)[:, None] - 2 * q @ V.T + (V * V).sum(1)).argmin(1); D, t = s.bones(pose); w = s.W[s.used[k]]; M = np.tensordot(w, D, 1); back = np.linalg.solve(M, (q - w @ t)[..., None])[..., 0]
        d = s.depth(back); i = d.argmax()
        if d[i] <= 0: return 0., np.zeros(3)
        e = np.eye(3) * .02; g = np.array([s.depth(back[i:i+1] - x)[0] - s.depth(back[i:i+1] + x)[0] for x in e]); return d[i], R.unit(M[i] @ g) * d[i]


def clear(move, skin, rounds=60):
    """Slides each arm out over the skin. The way out is spread over the frames around it, so the arm goes round and never jumps."""
    n = len(move.poses); first = move.poses; body = [skin.posed(p, skin.used) for p in first]
    for side in ("Left", "Right"):
        a, f, h = side + "Arm", side + "ForeArm", side + "Hand"; way = np.zeros((n, 3)); held = move.poses; look = range(n)
        for turn in range(rounds):
            found = [(i, *skin.inside(move.poses[i], side, body[i])) for i in look]; bad = [x for x in found if x[1] > GRAZE * .4]
            if not bad or max(x[1] for x in bad) < GRAZE * .8: break
            for i, deep, out in bad: way[i] += out / deep * (deep * .8 + .004)
            pad = way[np.arange(-1, n + 1) % n] if move.loop else way[np.clip(np.arange(-1, n + 1), 0, n - 1)]; way = pad[:-2] * .25 + pad[1:-1] * .5 + pad[2:] * .25
            move.poses = [p.copy() for p in held]; look = [i for i in range(n) if np.linalg.norm(way[i]) > .002]
            for i in look:
                p = move.poses[i]; R.reach(p, a, f, h, p.at(h) + way[i], p.at(f) - p.at(a) + way[i] * .6)
    return move.poses


def clear_all(moves):
    skin = Skin()
    global _one
    def _one(i): return clear(moves[i], skin)
    with get_context("fork").Pool(4) as pool:
        for m, poses in zip(moves, pool.map(_one, range(len(moves)), 1)): m.poses = poses


def report(m, skin):
    lines = []
    for side in ("Left", "Right"):
        d = np.array([skin.inside(p, side)[0] for p in m.poses]); f = np.flatnonzero(d > GRAZE)
        lines.append(f"{m.name:14s} {side:5s} {d.max()*100:5.1f} cm  " + ("frames " + " ".join(f"{i}:{d[i]*100:.0f}" for i in f) if len(f) else "clear"))
    return "\n".join(lines)


if __name__ == "__main__":
    from zombie_moves import build
    moves = build(sys.argv[1], [x for x in sys.argv[2:] if x != "--before"] or None)
    if "--before" not in sys.argv: clear_all(moves)
    skin = Skin()
    for m in moves: print(report(m, skin), flush=True)
