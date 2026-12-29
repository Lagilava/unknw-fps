"""Weight: an animated move is handed to a body with mass, muscles of a certain strength, and gravity, and what that body
manages to do is what the game gets.

The move from zombie_moves.py is what it WANTS to do. Here it is built again in MuJoCo as a real body: every part has its mass,
every joint can pull only so hard, and arms collide with the chest, the floor and whoever is hit. The legs are not simulated:
a push of limited strength holds the hips, and the rig then sets the legs under them again with the feet where they were planned. So a heavy blow has to be heaved up, falls faster than it was raised, stops dead on what it meets, and the body
that threw it has to catch itself.

    effort   [(second, 0..1), ...]  how hard the muscles work. Let go just before a blow lands and gravity finishes it.
    help     0..1                   the unseen hand that keeps the hips near the plan. Low: it can lose its balance.
    foe      (x, z) or None         a person of 75 kg stands there, and gives way when hit.
    power    0 or 1 and up          0: the slam, as it was approved. Otherwise `drive` moves the body, this many times as strong; for quick blows.
    air      [(second, 0..1), ...]  1 while it is off the ground: the legs hang from the hips and go where those go. 0: the feet stand where they were planned.
    foe_in   (from, to)             the seconds in which that person can be touched.

`carry` is the zombie, `fly` the Warden, who hangs in the air on engines that push only so hard. Set OPENBLAS_NUM_THREADS=1.
"""
import mujoco
import numpy as np
import zombie_rig as R

STEP = .0005
KNEE = .1                                                 # lowest a knee may come, in metres
UP = {**R.UP, "Hips": None}
BONES = [b for b in R.BONES if not any(x in b for x in ("Leg", "Foot", "Toe"))]                    # the legs are a push from the floor, see `carry`
KG = dict(Hips=30, Spine=8, Spine1=9, Spine2=15, Neck=2, Head=6, Shoulder=2.5, Arm=4.2, ForeArm=3.2, Hand=1.8)     # big hands, on a big body
PULL = dict(Spine=1100, Spine1=950, Spine2=800, Neck=90, Head=60, Shoulder=620, Arm=430, ForeArm=240, Hand=40)     # newton metres
QUICK = dict(Spine=7, Spine1=7, Spine2=7, Neck=4, Head=4, Shoulder=8, Arm=7, ForeArm=6, Hand=5)                          # how tightly each part is held, in hertz
THICK = dict(Hips=.13, Spine=.12, Spine1=.13, Spine2=.15, Neck=.06, Head=.1, Shoulder=.06, Arm=.06, ForeArm=.055, Hand=.055)
BEND = dict(Spine=.6, Spine1=.45, Spine2=.45, Neck=.7, Head=.7, Shoulder=.55, ForeArm=2.45, Hand=.9)                                       # how far a joint goes, in radians
kind = lambda b: b.replace("Left", "").replace("Right", "")


def tip(b):
    """Where a part ends, from its own joint."""
    k = kind(b)
    if k == "Hand": return R.OFF[b] * .55
    if k == "Head": return np.array([0, .16, .04])
    if k == "Hips": return np.array([0, .06, 0])
    child = {"Spine2": "Neck"}.get(b) or next(c for c in R.BONES if R.UP.get(c) == b and not (b == "Hips"))
    return R.OFF[child]


def model(foe, solid=False):
    n = lambda v: " ".join(f"{x:.5f}" for x in np.atleast_1d(v)); kids = {b: [c for c in BONES if UP[c] == b] for b in BONES}
    # What may touch what: 1 the floor, 2 the trunk and legs, 4 arms, 8 the other person.
    def part(b, depth=0):
        k = kind(b); e = tip(b); arm = k in ("ForeArm", "Hand")
        at = R.OFF[b] if UP[b] else R.P0["Hips"]
        far = f' limited="true" range="0 {BEND[k]}" solreflimit=".03 1"' if k in BEND else ""
        s = f'<body name="{b}" pos="{n(at)}">' + ('<freejoint name="Hips"/>' if not UP[b] else f'<joint name="{b}" type="ball" armature=".03" damping="2"{far}/>')
        con, aff = (4, 1 | 2 | 8) if arm else (2, 1 | 4) if k in ("Hips", "Spine", "Spine1", "Spine2", "Head") else (0, 0)
        soft = ' solref=".012 .55" solimp=".7 .95 .03"' if arm else ""
        s += f'<geom name="{b}" type="capsule" size="{THICK[k]}" fromto="0 0 0 {n(e)}" mass="{KG[k]}" contype="{con}" conaffinity="{aff}" friction=".7 .01 .001"{soft}/>'
        return s + "".join(part(c) for c in kids[b]) + "</body>"
    other = "" if foe is None else f"""<body name="foe" pos="{foe[0]} 0 {foe[1]}"><joint name="foeX" type="slide" axis="1 0 0" damping="60"/><joint name="foeZ" type="slide" axis="0 0 1" damping="60"/>
        <joint name="foeY" type="slide" axis="0 1 0" stiffness="9000" damping="700"/><geom name="foe" type="capsule" size=".19" fromto="0 .4 0 0 1.27 0" mass="75" contype="8" conaffinity="4" friction=".5 .01 .001" solref=".02 .8"/></body>"""
    skip = "".join(f'<exclude body1="{a}" body2="{b}"/>' for s in ("Left", "Right") for a, b in ((s + "ForeArm", s + "Shoulder"), (s + "ForeArm", "Spine2"))[:1 if solid else 2])
    return mujoco.MjModel.from_xml_string(f"""<mujoco><compiler angle="radian"/><option timestep="{STEP}" gravity="0 -9.81 0" integrator="implicitfast" cone="elliptic" impratio="5"/>
      <worldbody><geom name="floor" type="plane" size="20 20 .1" euler="-1.5707963 0 0" contype="1" conaffinity="7" friction="1.2 .02 .002"/>{part("Hips")}{other}</worldbody><contact>{skip}</contact></mujoco>""")


def spin(m):
    """A turn as axis times angle, many at once."""
    v = np.stack([m[..., 2, 1] - m[..., 1, 2], m[..., 0, 2] - m[..., 2, 0], m[..., 1, 0] - m[..., 0, 1]], -1) / 2
    s = np.linalg.norm(v, axis=-1); a = np.arctan2(s, (np.trace(m, axis1=-2, axis2=-1) - 1) / 2)
    return v * (a / np.maximum(s, 1e-9))[..., None]


def muscles(m, d, ask, load, dof, hold, most):
    """What every joint has to pull to turn the way it is asked to, given how the masses lie at this moment, as far as it is strong enough."""
    ask[dof] *= hold[:, None]
    for _ in range(3):                                                                          # more than a joint can pull: it asks for less
        mujoco.mj_mulM(m, d, load, ask); ask[dof] *= np.minimum(1, most / np.maximum(np.linalg.norm(load[dof], axis=1), 1e-6))[:, None]
    mujoco.mj_mulM(m, d, load, ask); load += d.qfrc_bias; load[dof] *= np.minimum(1, 1.3 * most / np.maximum(np.linalg.norm(load[dof], axis=1), 1e-6))[:, None]
    d.qfrc_applied[:] = 0; d.qfrc_applied[dof] = load[dof] * hold[:, None]


def plan(m, d, root, order, rel, turn, at, F):
    """What every joint would have to pull, frame by frame, to move exactly as planned."""
    def clean(x):
        g = np.pad(x, ((3, 3), (0, 0)), "edge"); return sum(w * g[3+k:len(g)-3+k] for k, w in zip(range(-3, 4), (.015, .083, .235, .334, .235, .083, .015)))
    n = len(root); go = np.concatenate([spin(np.einsum("fji,fjk->fik", root[:-1], root[1:])) * F, np.zeros((1, 3))])
    v = np.zeros((n, m.nv)); v[:, :3] = np.gradient(at, axis=0) * F; v[:, 3:6] = go
    for i, b in enumerate(order): a = m.joint(b).dofadr[0]; v[:, a:a+3] = turn[:, i]
    v[:] = clean(v); acc = clean(np.gradient(v, axis=0) * F); out = np.zeros_like(v); full, m.opt.disableflags = m.opt.disableflags, int(mujoco.mjtDisableBit.mjDSBL_CONSTRAINT)
    for f in range(n):
        d.qpos[:3] = at[f]; d.qpos[3:7] = R.quat(root[f])[[3, 0, 1, 2]]
        for i, b in enumerate(order): a = m.joint(b).qposadr[0]; d.qpos[a:a+4] = R.quat(rel[f, i])[[3, 0, 1, 2]]
        d.qvel[:m.nv], d.qacc[:m.nv] = v[f], acc[f]; mujoco.mj_inverse(m, d); out[f] = d.qfrc_inverse
    m.opt.disableflags = full; d.qvel[:], d.qacc[:] = 0, 0
    return out


def drive(m, d, dof, e, v, pull, hold, w, most, still):
    """A joint held by a spring and a brake, both together no stronger than its muscles. The brake can only ever take speed out of
    the body, so it stays in one piece in the wildest swing. `pull` is what the plan says the move needs."""
    mujoco.mj_fullM(m, d, still); i = np.diagonal(still)[dof].max(1); brake = (1.6 * w * i * hold)[:, None]
    ahead = (w * w * i * hold)[:, None] * e + brake * v + pull * hold[:, None]; net = np.linalg.norm(ahead - brake * d.qvel[dof], axis=1)
    s = np.minimum(1, most / np.maximum(net, 1e-6))[:, None]; m.dof_damping[dof] = brake * s + .5; d.qfrc_applied[:] = 0; d.qfrc_applied[dof] = ahead * s


def carry(poses, effort=((0, 1),), help=.5, foe=None, foe_in=(0., 99.), let_go=("Arm", "ForeArm", "Hand", "Shoulder"), trunk=None, power=0, air=None):
    """The poses as this body manages them, and what it hit: (poses, [(second, 'foe' or 'floor', newton seconds), ...])."""
    m = model(foe, power > 0); d = mujoco.MjData(m); ids = {b: m.body(b).id for b in BONES}; order = [b for b in BONES if b != "Hips"]
    I, U = np.array([ids[b] for b in order]), np.array([ids[UP[b]] for b in order]); dof = np.array([m.joint(b).dofadr[0] for b in order])[:, None] + np.arange(3)
    n = len(poses); F = R.FPS; D = np.array([[p.D[b] for b in ["Hips", *order]] for p in poses]); at = np.array([p.p for p in poses]); up = [(["Hips", *order]).index(UP[b]) for b in order]
    rel = np.einsum("fbji,fbjk->fbik", D[:, up], D[:, 1:])                                     # each part inside the one it hangs from
    turn = np.concatenate([spin(np.einsum("fbji,fbjk->fbik", rel[:-1], rel[1:])) * F, np.zeros((1, len(order), 3))])
    # It starts as it stands, already moving.
    d.qpos[:3] = at[0]; q = R.quat(D[0, 0]); d.qpos[3:7] = q[[3, 0, 1, 2]]
    for i, b in enumerate(order): a = m.joint(b).qposadr[0]; q = R.quat(rel[0, i]); d.qpos[a:a+4] = q[[3, 0, 1, 2]]
    mujoco.mj_forward(m, d)
    fast, power = power, power or 1.; w = 2 * np.pi * power ** .5 * np.array([QUICK[kind(b)] for b in order]); most = power * np.array([PULL[kind(b)] for b in order], float); free = np.array([kind(b) in let_go for b in order])
    rush = np.concatenate([np.diff(turn, axis=0), np.zeros((1, len(order), 3))]) * F; going = np.gradient(at, axis=0) * F; gain = np.gradient(going, axis=0) * F; ask, load = np.zeros(m.nv), np.zeros(m.nv); total = m.body_mass[1:len(BONES)+1].sum()
    out, blows, last = [], [], -1.; t_all = np.arange(int((n - 1) / F / STEP) + 1) * STEP; E = R.curve(effort, t_all) if len(effort) > 1 else np.full(len(t_all), effort[0][1])
    B = np.ones(len(t_all)) if trunk is None else R.curve(trunk, t_all); aid = np.full(len(t_all), float(help)) if np.isscalar(help) else R.curve(help, t_all); held = m.geom("foe").id if foe is not None else -1; floor = m.geom("floor").id
    if fast:
        for i, b in enumerate(order): j = m.joint(b).id; m.jnt_range[j, 1] = max(m.jnt_range[j, 1], np.linalg.norm(spin(rel[:, i]), axis=1).max() + .08)
        need = plan(m, d, D[:, 0], order, rel, turn, at, F); every = np.concatenate([[[0, 1, 2], [3, 4, 5]], dof]); still = np.zeros((m.nv, m.nv)); W = np.concatenate([[20, 20], w])
        d.qpos[:3] = at[0]; d.qpos[3:7] = R.quat(D[0, 0])[[3, 0, 1, 2]]
        for i, b in enumerate(order): a = m.joint(b).qposadr[0]; d.qpos[a:a+4] = R.quat(rel[0, i])[[3, 0, 1, 2]]
        d.qvel[:3] = going[0]; d.qvel[dof] = turn[0]; mujoco.mj_forward(m, d)
    arms = {m.geom(s + k).id for s in ("Left", "Right") for k in ("ForeArm", "Hand")}; push = np.zeros(6)
    for s, t in enumerate(t_all):
        f = t * F; i = min(int(f), n - 2); k = f - i
        X = d.xmat.reshape(-1, 3, 3); now = np.einsum("bji,bjk->bik", X[U], X[I]); e = spin(np.einsum("bji,bjk->bik", now, rel[i]))                      # in the part's own frame
        e = e + turn[i] * k / F; v = d.qvel[dof]; hold = np.where(free, E[s], B[s])
        P = at[i] * (1 - k) + at[i+1] * k; V = going[i] * (1 - k) + going[i+1] * k; H = X[ids["Hips"]]; lean = spin(H.T @ (D[i, 0] @ R.mix(np.eye(3), D[i, 0].T @ D[i+1, 0], k)))
        if fast:
            drive(m, d, every, np.concatenate([[P - d.qpos[:3], lean], e]), np.concatenate([[V, np.zeros(3)], turn[i]]), (need[i] * (1 - k) + need[i+1] * k)[every], np.concatenate([[1, 1], hold]), W, np.concatenate([[total * 9.81 * 1.8 * aid[s], 2600 * power * aid[s]], most]), still)
        else:
            ask[:3] = np.clip(gain[i] + 400 * (P - d.qpos[:3]) + 34 * (V - d.qvel[:3]), -60, 60); ask[3:6] = np.clip(400 * lean - 34 * d.qvel[3:6], -260, 260)
            ask[dof] = rush[i] * .5 + (w * w)[:, None] * e + (w * 1.8)[:, None] * (turn[i] - v)
            muscles(m, d, ask, load, dof, hold, most)
            # The hips: the legs push them up and along, as far as legs can and feet hold, and keep them upright.
            cap = total * 9.81 * np.array([.8, 1.6, .8]) * aid[s]; r = np.linalg.norm(load[3:6])
            d.qfrc_applied[:3] = np.clip(load[:3], -cap, cap); d.qfrc_applied[3:6] = load[3:6] * min(1, 2600 * power * aid[s] / max(r, 1e-6))
        if foe is not None: m.geom_contype[held], m.geom_conaffinity[held] = (8, 4) if foe_in[0] <= t < foe_in[1] else (0, 0)
        if s % round(1 / F / STEP) == 0: out.append((d.qpos[:3].copy(), {b: X[ids[b]].copy() for b in BONES}))
        mujoco.mj_step(m, d)
        for c in range(d.ncon):
            g = {int(d.contact[c].geom1), int(d.contact[c].geom2)}
            if g & arms and g & {held, floor}:
                mujoco.mj_contactForce(m, d, c, push); what = "foe" if held in g else "floor"
                if t - last > .12 or not blows or blows[-1][1] != what: blows.append([t, what, 0.])
                blows[-1][2] += push[0] * STEP; last = t
    done = []; loose = np.zeros(n) if air is None else R.curve(air, np.arange(n) / F)
    for (p, got), was, off in zip(out, poses, loose):
        for b in R.BONES:
            if b not in got: got[b] = got["Hips"] @ was.D["Hips"].T @ was.D[b]
        p = R.Pose(p, got)
        sunk = p.p - was.p; feet = {x: was.at(x + "Foot") + sunk * off for x in ("Left", "Right")}
        for x in feet: feet[x][1] = max(feet[x][1], min(was.at(x + "Foot")[1], .11))
        for _ in range(4):                                                                       # it can sink to a deep crouch, never until a knee is in the floor
            for x in feet: R.leg(p, x, feet[x]); p.D.update({x + e: was.D[x + e] for e in ("Foot", "ToeBase")})
            low = KNEE - min(p.at(x + "Leg")[1] for x in feet)
            if low <= 0 or not power: break
            p.p = p.p + [0, low * 1.1 + .005, 0]
        if air is not None:                                                                      # nor do toes go through it as it pushes off and lands
            for i, x in enumerate(("Left", "Right")):
                under = p.soles()[i*2:i*2+2, 1].min()
                if under < 0: R.leg(p, x, p.at(x + "Foot") - [0, under, 0]); p.D.update({x + e: was.D[x + e] for e in ("Foot", "ToeBase")})
        done.append(p)
    while len(done) < n: done.append(done[-1].copy())
    return done, [(round(a, 3), b, round(c, 1)) for a, b, c in blows if c > 2]


# ── The drones ────────────────────────────────────────────────────────────────

D_UP = dict(pelvis=None, spine="pelvis", chest="spine", head="chest", shoulderL="chest", shoulderR="chest", elbowL="shoulderL", elbowR="shoulderR", handL="elbowL", cannonR="elbowR")
D_AT = dict(pelvis=(0, 1.05, 0), spine=(0, 1.27, 0), chest=(0, 1.69, 0), head=(0, 2.31, 0), shoulderL=(.42, 2.05, 0), shoulderR=(-.5, 2.05, 0), elbowL=(.42, 1.5544, 0), elbowR=(-.5, 1.63, 0), handL=(.42, 1.0588, 0), cannonR=(-.5, 1.21, 0))
D_KG = dict(pelvis=62, spine=26, chest=88, head=13, shoulderL=17, shoulderR=20, elbowL=16, elbowR=22, handL=13, cannonR=30)
D_PULL = dict(spine=11000, chest=10000, head=500, shoulderL=5200, shoulderR=5200, elbowL=2200, elbowR=2200, handL=300, cannonR=1100)
D_QUICK = dict(spine=6, chest=6, head=4, shoulderL=8, shoulderR=7.5, elbowL=8, elbowR=7.5, handL=8, cannonR=9)
D_BEND = dict(spine=.8, chest=.9, head=1.3, elbow=2.2, handL=1.3, canno=1.)
D_SIZE = dict(pelvis=((0, -.25, 0), .2), spine=((0, .3, 0), .13), chest=((0, .4, 0), .26), head=((0, .3, 0), .14), shoulderL=((0, -.45, 0), .1), shoulderR=((0, -.38, 0), .11), elbowL=((0, -.45, 0), .09), elbowR=((0, -.38, 0), .11), handL=((0, -.2, 0), .08), cannonR=((0, -.42, 0), .1))


def fly(film, kick, engines, arms, mass=1., power=0):
    """The Warden's version: nothing under it but its engines. `film` is what drone_rig.sample gives, and is changed in place.
    kick     (second, newton seconds) back along the barrel, which also runs back in its sleeve on a real spring.
    engines  [(second, 0..1), ...]    how much of its weight they carry and how hard they steer. Low: it is thrown about, and sinks.
    arms     [(second, 0..1), ...]    how hard the arms work.
    mass     of the Warden's          the Seraph and the Cherub are built on the same bones, lighter.
    power    0 or 1 and up            0: the Warden's two shots, as approved. Otherwise `drive` moves the body, this many times as strong for its mass."""
    from mathutils import Quaternion, Vector
    n = lambda v: " ".join(f"{x:.4f}" for x in v); names = [*D_UP]; order = names[1:]; rest = {b: np.array(D_AT[b], float) - (D_AT[D_UP[b]] if D_UP[b] else 0) for b in names}
    def part(b):
        to, r = D_SIZE[b]; joint = '<freejoint name="pelvis"/>' if b == "pelvis" else f'<joint name="{b}" type="ball" armature="{.5 * mass}" damping="{16 if b[-1] in "LR" else 40}"{f' limited="true" range="0 {D_BEND[b[:5]]}" solreflimit=".03 1"' if b[:5] in D_BEND else ""}/>'
        sleeve = '<joint name="sleeve" type="slide" axis="0 1 0" stiffness="5200" damping="380" limited="true" range="-.02 .24" solreflimit=".01 1"/>' if b == "cannonR" else ""
        return f'<body name="{b}" pos="{n(rest[b])}">{sleeve}{joint}<geom type="capsule" size="{r}" fromto="0 0 0 {n(to)}" mass="{D_KG[b] * mass}" contype="0" conaffinity="0"/>' + "".join(part(c) for c in names if D_UP[c] == b) + "</body>"
    m = mujoco.MjModel.from_xml_string(f'<mujoco><compiler angle="radian"/><option timestep="{STEP}" gravity="0 -9.81 0" integrator="implicitfast"/><worldbody>{part("pelvis")}</worldbody></mujoco>'); d = mujoco.MjData(m)
    F = 60; mat = lambda q: np.array(q.to_matrix()); N = len(film); inside = {"elbowL": "forearmL", "elbowR": "forearmR"}
    rel = np.array([[mat(p[b][1]) @ (mat(p[inside[b]][1]) if b in inside else np.eye(3)) for b in order] for p in film]); root = np.array([mat(p["pelvis"][1]) for p in film]); at = np.array([np.array(p["pelvis"][0]) + D_AT["pelvis"] for p in film])
    look = np.array([R0 @ r[0] @ r[1] @ r[2] for R0, r in zip(root, rel)])                       # where its eyes are, in the world: they stay on you
    turn = np.concatenate([spin(np.einsum("fbji,fbjk->fbik", rel[:-1], rel[1:])) * F, np.zeros((1, len(order), 3))]); rush = np.concatenate([np.diff(turn, axis=0), np.zeros((1, len(order), 3))]) * F
    going = np.gradient(at, axis=0) * F; gain = np.gradient(going, axis=0) * F
    ids = {b: m.body(b).id for b in names}; I, U = np.array([ids[b] for b in order]), np.array([ids[D_UP[b]] for b in order]); dof = np.array([m.joint(b).dofadr[0] for b in order])[:, None] + np.arange(3)
    wxyz = lambda r: R.quat(r)[[3, 0, 1, 2]]; d.qpos[:3], d.qpos[3:7] = at[0], wxyz(root[0])
    for i, b in enumerate(order): a = m.joint(b).qposadr[0]; d.qpos[a:a+4] = wxyz(rel[0, i])
    mujoco.mj_forward(m, d)
    w = 2 * np.pi * np.array([D_QUICK[b] for b in order]); most = mass * (power or 1) * np.array([D_PULL[b] for b in order], float); arm = np.array([b[-1] in "LR" and b != "head" for b in order]); eyes = order.index("head"); slide = m.joint("sleeve").qposadr[0]
    times = np.arange(int((N - 1) / F / STEP) + 1) * STEP; E, A = R.curve(engines, times), R.curve(arms, times); total = m.body_mass.sum(); ask, load = np.zeros(m.nv), np.zeros(m.nv); every = round(1 / F / STEP); out = []; gun = ids["cannonR"]
    if power:
        for i, b in enumerate(order): j = m.joint(b).id; m.jnt_range[j, 1] = max(m.jnt_range[j, 1], np.linalg.norm(spin(rel[:, i]), axis=1).max() + .08)
        need = plan(m, d, root, order, rel, turn, at, F); parts = np.concatenate([[[0, 1, 2], [3, 4, 5]], dof]); still = np.zeros((m.nv, m.nv)); W = np.concatenate([[13, 26], w * power ** .5]); d.qpos[:] = 0; d.qpos[:3], d.qpos[3:7] = at[0], wxyz(root[0])
        for i, b in enumerate(order): a = m.joint(b).qposadr[0]; d.qpos[a:a+4] = wxyz(rel[0, i])
        d.qvel[:3] = going[0]; d.qvel[dof] = turn[0]; mujoco.mj_forward(m, d)
    for s, t in enumerate(times):
        f = t * F; i = min(int(f), N - 2); k = f - i; X = d.xmat.reshape(-1, 3, 3)
        if f >= len(out): out.append((d.qpos[:3].copy(), {b: X[ids[b]].copy() for b in names}, d.qpos[slide]))
        want = rel[i].copy(); want[eyes] = X[ids["chest"]].T @ look[i]
        now = np.einsum("bji,bjk->bik", X[U], X[I]); v = d.qvel[dof]; go = turn[i].copy(); go[eyes] = 0
        e = spin(np.einsum("bji,bjk->bik", now, want)) + go * k / F; hold = np.where(arm, A[s], 1.)
        P = at[i] * (1 - k) + at[i+1] * k; V = going[i] * (1 - k) + going[i+1] * k; lean = spin(X[ids["pelvis"]].T @ (root[i] @ R.mix(np.eye(3), root[i].T @ root[i+1], k)))
        if power:
            drive(m, d, parts, np.concatenate([[P - d.qpos[:3], lean], e]), np.concatenate([[V, np.zeros(3)], go]), (need[i] * (1 - k) + need[i+1] * k)[parts], np.concatenate([[E[s], .6 + .4 * E[s]], hold]), W, np.concatenate([[total * 48, 20000 * mass * power], most]), still)
            d.qfrc_applied[1] += total * 9.81 * .7 * (1 - E[s])
        else:
            ask[:] = 0; ask[:3] = E[s] * np.clip(gain[i] + 130 * (P - d.qpos[:3]) + 15 * (V - d.qvel[:3]), -34, 34); ask[3:6] = np.array([.12 + .88 * E[s], 1, .12 + .88 * E[s]]) * np.clip(260 * lean - 25 * d.qvel[3:6], -160, 160)
            # Pitch and roll it can lose, its facing never: nobody may turn right round.
            ask[dof] = rush[i] * .5 + (w * w)[:, None] * e + (w * 1.7)[:, None] * (go - v)
            muscles(m, d, ask, load, dof, hold, most)
            d.qfrc_applied[:3] = total * (ask[:3] + [0, 9.81 * (.7 + .3 * E[s]), 0])            # engines push the whole of it; what an arm does, the body feels
            d.qfrc_applied[3:6] = load[3:6]
        for b in ("elbowL", "elbowR"):                                                            # an elbow stops when the arm is straight
            j = order.index(b); axis = now[j].T @ [1, 0, 0]; bend = np.arctan2(now[j][2, 1], now[j][1, 1]); over = bend + .1; go_on = axis @ v[j]
            if 0 < over < 2: d.qfrc_applied[dof[j]] += axis * np.clip(-9000 * over - 260 * go_on, -6000, 6000)
        if kick and kick[0] <= t < kick[0] + .07:                                                 # a part of it runs the barrel back in its sleeve, the rest goes up the braced arm into the shoulder
            back = X[gun] @ [0, 1, 0] * kick[1] * np.pi / .14 * np.sin(np.pi * (t - kick[0]) / .07)
            for b, share in (("cannonR", .2), ("elbowR", .07), ("shoulderR", .07), ("chest", .47), ("pelvis", .19)): mujoco.mj_applyFT(m, d, back * share, np.zeros(3), d.xpos[ids[b]] * .6 + d.xpos[ids["shoulderR"]] * .4 if b == "chest" else d.xipos[ids[b]], ids[b], d.qfrc_applied)
        mujoco.mj_step(m, d)
    while len(out) < N: out.append(out[-1])
    q = lambda r: Quaternion(wxyz(r)); peak = max(o[2] for o in out)
    for p, (hips, X, back) in zip(film, out):
        p["pelvis"] = (Vector(hips - D_AT["pelvis"]), q(X["pelvis"]))
        for b in order:
            t = X[D_UP[b]].T @ X[b]
            if b in inside:                                                                      # bending and rolling are two bones
                x, y, z, c = R.quat(t); roll = Quaternion((c, 0, y, 0)).normalized(); p[inside[b]] = (p[inside[b]][0], roll); p[b] = (p[b][0], q(t) @ roll.inverted())
            else: p[b] = (Vector((0, back, 0)) if b == "cannonR" else p[b][0], q(t))
        chest = np.array(hips) + X["pelvis"] @ rest["spine"] + X["spine"] @ rest["chest"]
        p["hipsWorld"], p["chestWorld"] = (Vector(hips), q(X["pelvis"])), (Vector(chest), q(X["chest"])); p["upper"] = {s: Vector(X["chest"].T @ X["shoulder" + s] @ [0, -1, 0]) for s in "LR"}
    print(f"  thrown {max(np.linalg.norm(o[0] - a) for o, a in zip(out, at)):.2f} m from the plan, barrel back {peak:.2f} m")
