"""What an animator's rig stops by itself: a hand that turns right round, a wrist folded flat, an elbow that bends the wrong way.

The recordings are of people, but a hand sent somewhere else, or an arm slid clear of the body, can end up past what a joint
does. `settle` brings every arm back inside the limits below, spread over the frames around it so that nothing jumps, and the
hand stays where it was: only how it is turned changes. zombies.py runs it on every move.

    python choreography/zombie_joints.py <folder with the CMU recordings> [names] [--before]
"""
import pickle, subprocess, sys, tempfile
from types import SimpleNamespace
import numpy as np
import zombie_rig as R

# Degrees. A forearm turns the palm from flat down (10) to facing up (-115); a wrist folds, bends sideways, and hardly twists.
FOREARM = (-115, 10); UP = (-60, 55); SIDE = (-28, 22); TWIST = 25; ELBOW = (8, 142)
REST = -50                                               # the palm facing the body, which is where a loose arm hangs


def tips(side, claw):
    """Where the four fingertips are in the hand's own directions, curled as far as this."""
    D = R.whole(SimpleNamespace(D={b: np.eye(3) for b in R.BONES}), 0, claw); out = []
    for f in ("Thumb", "Index", "Middle", "Pinky"):
        at = R.P0[side + "Hand"] * 0; up, own = side + "Hand", None
        for k in (1, 2, 3): b = f"{side}Hand{f}{k}"; own = R.P0[b] - R.P0[up]; at = at + D[up] @ own; up = b
        out.append(at + D[up] @ own * .9)
    return np.array(out)


def twist(M): return np.arctan2(M[2, 1] - M[1, 2], M[1, 1] + M[2, 2])
def angles(D, side):
    """(elbow, how far it bends off its hinge, forearm twist, wrist up, wrist to the side, wrist twist)"""
    m = 1 if side == "Left" else -1; F = D[side + "Arm"].T @ D[side + "ForeArm"]; H = D[side + "ForeArm"].T @ D[side + "Hand"]
    d, h = F[:, 0] * m, H[:, 0] * m; flat = R.arc(H[:, 0], np.array([1., 0, 0])) @ H
    return np.degrees([np.arctan2(d[2], d[0] * m), np.arcsin(np.clip(d[1], -1, 1)), twist(F), np.arcsin(np.clip(h[1], -1, 1)), np.arctan2(h[2], h[0] * m), twist(flat)])


def report(name, poses):
    out = []
    for side in ("Left", "Right"):
        a = np.array([angles(p.D, side) for p in poses]); lo, hi = a.min(0), a.max(0); step = np.abs((np.diff(a[:, 2] + a[:, 5]) + 180) % 360 - 180).max() if len(a) > 1 else 0
        bad = " ".join(n for n, l, h, (x, y) in zip(("elbow", "hinge", "FOREARM", "UP", "SIDE", "TWIST"), lo, hi, (ELBOW, (-12, 12), FOREARM, UP, SIDE, (-TWIST, TWIST))) if l < x - 4 or h > y + 4)
        out.append(f"{name:14s} {side:5s} " + " | ".join(f"{l:5.0f} {h:5.0f}" for l, h in zip(lo, hi)) + f" | step {step:4.0f}  {bad}")
    return "\n".join(out)


# ── putting it right ──
def frame(d, n): d = d / np.linalg.norm(d); n = n - d * (n @ d); n = n / np.linalg.norm(n); return np.stack([d, n, np.cross(d, n)], 1)
def start(poses, loop, side):
    """The arm laid along the same three points with its elbow as a hinge, the palm facing the body and the wrist straight."""
    s, a, f, h = (side + b for b in ("Shoulder", "Arm", "ForeArm", "Hand")); m = 1 if side == "Left" else -1; n = len(poses); X = np.array([1., 0, 0]) * m
    U = np.array([p.at(f) - p.at(a) for p in poses]); V = np.array([p.at(h) - p.at(f) for p in poses]); N = np.cross(U, V) / (np.linalg.norm(U, axis=1) * np.linalg.norm(V, axis=1))[:, None] * -m
    # A straight arm does not say which way its elbow points: then the frames around it do, and failing those the chest.
    body = np.array([p.D[s] @ R.Y for p in poses]); want = N * 4 + body * .35
    for _ in range(6): pad = want[np.arange(-1, n + 1) % n] if loop else want[np.clip(np.arange(-1, n + 1), 0, n - 1)]; want = pad[:-2] * .25 + pad[1:-1] * .5 + pad[2:] * .25
    out = []
    for i, p in enumerate(poses):
        rest = frame(X, R.Y); A = frame(U[i], want[i]) @ rest.T; F = frame(V[i], want[i]) @ rest.T @ R.about(R.X, REST); out.append((A, F, F))
    return np.array(out)


def settle(moves, rounds=700):
    """All moves at once: the wrist stays in its place, the elbow near its own, every joint inside its limits, and a hand that strikes goes palm first."""
    import jax, jax.numpy as jnp
    B = [p for m in moves for p in m.poses]; F = len(B); ends = np.cumsum([0, *(len(m.poses) for m in moves)]); before, after = np.arange(F) - 1, np.arange(F) + 1; inner = np.ones(F)
    for m, a, b in zip(moves, ends, ends[1:]):
        before[a], after[b - 1] = (b - 1, a) if m.loop else (a, b - 1)
        if not m.loop: inner[[a, b - 1]] = 0
    rad = np.pi / 180; over = lambda x, m: jnp.maximum(0, x - m); tw = lambda L: jnp.arctan2(L[:, 2, 1] - L[:, 1, 2], L[:, 1, 1] + L[:, 2, 2])
    def turn(w):
        t = jnp.sqrt((w * w).sum(-1) + 1e-12); k = w / t[:, None]; z = 0 * t; K = jnp.stack([z, -k[:, 2], k[:, 1], k[:, 2], z, -k[:, 0], -k[:, 1], k[:, 0], z], -1).reshape(-1, 3, 3)
        return jnp.eye(3) + jnp.sin(t)[:, None, None] * K + (1 - jnp.cos(t))[:, None, None] * K @ K
    chest = np.array([[p.at("Hips"), p.at("Spine2"), p.at("Head")] for p in B])
    done = []
    for side in ("Left", "Right"):
        m = 1 if side == "Left" else -1; bone = [side + b for b in ("Arm", "ForeArm", "Hand")]; OA, OF, OH = (np.array(R.OFF[b]) for b in bone); every = np.linspace(0, 1, 11); curled = np.array([tips(side, c) for c in every]); TIP = curled[np.concatenate([np.round(np.asarray(m_.claw) * 10).astype(int).clip(0, 10) for m_ in moves])]
        S = np.array([p.D[side + "Shoulder"] for p in B]); A0, E0, W0 = (np.array([p.at(b) for p in B]) for b in bone); H0 = np.array([p.D[bone[2]] for p in B])
        L0 = np.concatenate([start(m_.poses, m_.loop, side) for m_ in moves]); vel = (W0[after] - W0[before]) * R.FPS / 2; speed = np.linalg.norm(vel, axis=1); swing = np.clip((speed - 2) / 2.5, 0, 1); go = vel / (speed[:, None] + 1e-6)
        low = np.clip((.24 - W0[:, 1]) / .1, 0, 1)                                 # a hand on the floor folds farther back, with the weight on it
        def arm(w): A = L0[:, 0] @ turn(w[0]); Fo = L0[:, 1] @ turn(w[1]); H = L0[:, 2] @ turn(w[2]); E = A0 + A @ OF; return A, Fo, H, E, E + Fo @ OH
        def loss(w, k):
            A, Fo, H, E, W = arm(w); LA, LF, LH = (jnp.einsum("fji,fjk->fik", a, b) for a, b in ((S, A), (A, Fo), (Fo, H))); c = 4000 * ((W - W0) ** 2).sum(1).mean() + 40 * (jnp.sqrt(((E - E0) ** 2).sum(1) + 1e-4)).mean() * .12
            d = LF[:, :, 0] * m; fl = jnp.arctan2(d[:, 2], d[:, 0] * m); t = tw(LF); c += k * (12 * (d[:, 1] ** 2) + 12 * over(ELBOW[0] * rad - fl, 0) ** 2 + 40 * over(fl, ELBOW[1] * rad) ** 2 + 14 * over(jnp.abs(t[after] - t), 20 * rad) ** 2 + 8 * (over(t, FOREARM[1] * rad) ** 2 + over(-t, -FOREARM[0] * rad) ** 2)).mean() + .06 * ((t - REST * rad) ** 2).mean()
            d = LH[:, :, 0] * m; up = jnp.arcsin(jnp.clip(d[:, 1], -.999, .999)); sd = jnp.arctan2(d[:, 2], d[:, 0] * m); t = tw(LH)
            c += k * 3 * (over(jnp.abs(up[after] - up), 22 * rad) ** 2 + over(jnp.abs(sd[after] - sd), 16 * rad) ** 2).mean() + k * 12 * (over(up, (UP[1] + 27 * low) * rad) ** 2 + over(-up, -UP[0] * rad) ** 2 + over(sd, SIDE[1] * rad) ** 2 + over(-sd, -SIDE[0] * rad) ** 2 + over(jnp.abs(t), 12 * rad) ** 2).mean() + .1 * (up ** 2 + sd ** 2).mean()
            d = LA[:, :, 0] * m; c += k * 5 * (over(-d[:, 2], .5) ** 2 + over(jnp.abs(tw(LA)), 80 * rad) ** 2).mean() + .04 * (tw(LA) ** 2).mean()
            q = ((H - H0) ** 2).sum((1, 2)); c += .35 * ((1 - swing) * q / (q + 1.5)).mean() + .5 * (swing * (1 + (H[:, :, 1] * go).sum(1))).mean()       # as it was where that can be; the palm (its -y) goes first in a swing
            for a, b, r in ((0, 1, .19), (1, 2, .15)):
                for x in (E, (E + W) / 2): ab = chest[:, b] - chest[:, a]; u = jnp.clip(((x - chest[:, a]) * ab).sum(1) / (ab ** 2).sum(1), 0, 1); c += 60 * (over(r, jnp.sqrt(((x - chest[:, a] - ab * u[:, None]) ** 2).sum(1) + 1e-9)) ** 2).mean()
            tip = W[:, None, 1] + jnp.einsum("fj,fnj->fn", H[:, 1], TIP); c += 700 * (over(.02, tip) ** 2).sum(1).mean()          # no finger in the floor
            for M, w_ in ((A, 1.), (Fo, 1.), (H, .7)): c += w_ * .9 * (((M[after] + M[before] - 2 * M) ** 2).sum((1, 2)) * inner).mean() + w_ * .12 * ((M[after] - M) ** 2).sum((1, 2)).mean()
            return c + 60 * (((E[after] + E[before] - 2 * E) ** 2).sum(1) * inner).mean()
        w = jnp.zeros((3, F, 3)); a = b = jnp.zeros_like(w)
        @jax.jit
        def step(w, a, b, i):
            k = 1 + 5 * i / rounds; g = jax.grad(loss)(w, k) * F; g = jnp.nan_to_num(g); a = .9 * a + .1 * g; b = .99 * b + .01 * g * g; rate = .035 * jnp.minimum(1, (rounds - i) / rounds * 1.6)
            return w - rate * (a / (1 - .9 ** (i + 1))) / (jnp.sqrt(b / (1 - .99 ** (i + 1))) + 1e-6), a, b
        for i in range(rounds): w, a, b = step(w, a, b, i)
        A, Fo, H, E, W = (np.array(x, float) for x in arm(w)); done.append((bone, A, Fo, H))
        print(f"  {side}: wrists moved {np.linalg.norm(W - W0, axis=1).mean() * 100:.1f} cm, at most {np.linalg.norm(W - W0, axis=1).max() * 100:.1f}")
    for i, p in enumerate(B):
        for bone, *turns in done:
            for b, t in zip(bone, turns): u, _, v = np.linalg.svd(t[i]); p.D[b] = u @ v


def settle_all(moves):
    with tempfile.NamedTemporaryFile(suffix=".pkl") as f:
        f.write(pickle.dumps([(m.loop, m.poses, m.claw) for m in moves])); f.flush(); subprocess.run([sys.executable, __file__, "--file", f.name], check=True)
        for m, poses in zip(moves, pickle.load(open(f.name, "rb"))): m.poses = poses


if __name__ == "__main__":
    from zombie_moves import build
    from zombie_touch import clear_all
    if sys.argv[1] == "--file":                          # from zombies.py, which cannot share a process with the solver
        moves = [SimpleNamespace(loop=a, poses=b, claw=c) for a, b, c in pickle.load(open(sys.argv[2], "rb"))]; settle(moves); pickle.dump([m.poses for m in moves], open(sys.argv[2], "wb")); sys.exit()
    moves = build(sys.argv[1], [x for x in sys.argv[2:] if x[0] != "-"] or None); clear_all(moves)
    if "--before" not in sys.argv: settle_all(moves); clear_all(moves)
    print("elbow | off its hinge | forearm twist | wrist up | wrist side | wrist twist | most in one frame")
    for m in moves: print(report(m.name, m.poses))
