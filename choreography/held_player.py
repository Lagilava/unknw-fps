"""The player as the zombies meet them, made small enough to keep: held-player.npz, read by contact.py and zombie_room.py.

    node src/scripts/export-held-player.cjs /tmp/held-player.json   (with the game's test server running)
    python choreography/held_player.py /tmp/held-player.json

Run both again when the player's model, clothes, backpack or way of holding the rifle changes, then zombie_holds.py and
zombies.py. Everything is in the player's own frame: x to their left, z ahead, feet at 0.
"""
import base64, json, sys
import numpy as np
from contact import PLAYER, wind

COLOURS = dict(Pants=(70, 80, 110), Vest=(235, 120, 40), Shirt=(120, 120, 125), Helmet=(235, 200, 60), Body=(225, 180, 150), Boots=(90, 70, 50), Hair=(60, 45, 35), Pack=(150, 150, 95), R=(60, 62, 66))   # for the stills
WORN = ("Ch17", "Pack")                                                         # what is not the gun


def cell(name):
    """How coarse the skin may be: fine at the hands and face."""
    return .012 if any(s in name for s in ("Body", "Grip")) else .02 if any(s in name for s in WORN) else .016


def main(source, target=PLAYER):
    data = json.load(open(source)); read = lambda s, t: np.frombuffer(base64.b64decode(s), t); frames = []; turns = []
    names = [n for n, _ in data["frames"][0]["body"]]; use = [i for i, n in enumerate(names) if not any(s in n for s in ("Eyelash", "Glass", "Time pack")) and n != "|"]
    for f in data["frames"]:
        a = f["at"]["yaw"]; o = np.array([f["at"]["x"], 0, f["at"]["z"]]); z = np.array([-np.sin(a), 0, -np.cos(a)]); turns.append((o, np.stack([[z[2], 0, -z[0]], [0, 1, 0], z])))
        frames.append([(read(f["body"][i][1], "<f4").reshape(-1, 3) - o) @ turns[-1][1].T for i in use])
    count = [len(p) for p in frames[0]]; first = np.cumsum([0, *count]); part = np.repeat(range(len(use)), count); P0 = np.concatenate(frames[0])
    faces = np.concatenate([(read(data["triangles"][i], "<u4").reshape(-1, 3).astype("i4") if data["triangles"][i] else np.arange(count[k]).reshape(-1, 3)) + first[k] for k, i in enumerate(use)])
    size = np.array([cell(names[i]) for i in use])[part]; key = np.concatenate([np.floor(P0 / size[:, None]).astype(int), part[:, None]], 1)
    _, rep, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); inv = inv.ravel(); G = inv[faces]
    G = np.unique(G[(G[:, 0] != G[:, 1]) & (G[:, 1] != G[:, 2]) & (G[:, 0] != G[:, 2])], axis=0); P = []; N = []
    for f in frames:
        p = np.zeros((len(rep), 3)); np.add.at(p, inv, np.concatenate(f)); p /= np.bincount(inv)[:, None]; n = np.zeros_like(p)
        face = np.cross(p[G[:, 1]] - p[G[:, 0]], p[G[:, 2]] - p[G[:, 0]]); [np.add.at(n, G[:, k], face) for k in range(3)]
        P.append(p); N.append(n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12))
    P, N = np.array(P), np.array(N); outer = np.abs(wind((P[0] + N[0] * .006).astype("f4"), P0.astype("f4"), faces.astype("i4"))) < .4       # skin under clothes is left out
    bones = sorted(data["frames"][0]["bones"]); BP, BR = [], []
    for f, (o, T) in zip(data["frames"], turns):
        M = np.array([np.reshape(f["bones"][b], (4, 4)).T for b in bones]); BP.append((M[:, :3, 3] - o) @ T.T); BR.append(T @ (M[:, :3, :3] / np.linalg.norm(M[:, :3, :3], axis=1, keepdims=True)))
    kind = [names[i] for i in use]; has = lambda *s: np.array([any(x in n for x in s) for n in kind])[part[rep]]
    colour = np.array([next((c for k, c in COLOURS.items() if k in n), (120, 120, 120)) for n in kind], "u1")[part[rep]]
    np.savez_compressed(target, P=(P * 1e4).round().astype("i2"), N=(N * 120).round().astype("i1"), F=G.astype("u2"), C=colour, outer=outer, gun=~has(*WORN), grip=has("PackGrip"), bones=bones,
                        BP=np.array(BP, "f4"), BR=np.array(BR, "f4"), t=[f["t"] for f in data["frames"]], held=[f["held"] for f in data["frames"]])
    print(f"{len(frames)} frames, {len(rep)} points, {outer.sum()} of them outside")


if __name__ == "__main__": main(*sys.argv[1:])
