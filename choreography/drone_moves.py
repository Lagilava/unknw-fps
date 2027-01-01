"""What the three drones do, as an animator would block it: (time, pose), only naming the parts that move.

Units are the game's: metres and radians on a body 2.3 m tall. Channels are listed in drone_rig.py.
Hands are measured from their own shoulder: x is OUT from the body on either side, y up, z forward. Straight down is
y = -.99 for the claw and y = -.84 for the cannon; a longer reach is pulled in.
`K(t, ...)` is a pose that each part reaches in its own time. `X(t, ...)` is a beat that lands on that very frame.

Siege Drone: a siege engine. Slow to start, hard to stop, everything thrown from the hips.
Blink Seraph: a duellist. Upright, exact, cuts and holds the line afterwards.
Null Cherub: a puppet. Hangs, then is yanked. Nothing eases politely.
"""
from drone_rig import CHANNELS

ZERO = {c: 0 for c in CHANNELS}


def heft(kind, after, over, hit, end, slack=.5, sag=.6, drop=.12, kick=None):
    """A blow with a body behind it (weight.py): `after` is its wind-up and `over` how long that lasts in the game. The arms let go as the blow lands, `hit`
    seconds in, and the engines sag under it to `sag`, so it overruns, sinks and has to catch itself. The Seraph is light and strong, the Cherub slack."""
    h = over + hit; end += over; cut = lambda keys: [k for n, k in enumerate(keys) if k[0] <= end and (n == 0 or k[0] > keys[n-1][0])]
    return dict(after=after, over=over, kick=kick, **dict(warden=dict(power=1.7), seraph=dict(mass=.32, power=2.2), cherub=dict(mass=.36, power=1.5))[kind],
                engines=cut([(0, 1), (max(.01, h - .03), 1), (h + .05, sag), (h + .05 + drop, sag), (h + .3 + drop, 1), (end, 1)]), arms=cut([(0, 1), (max(.02, h - .02), 1), (h + .05, slack), (h + .16, slack), (h + .42, .9), (end, 1)]))


def K(t, **pose): return (t, pose, False)
def X(t, **pose): return (t, pose, True)


FLIP = {"px", "hy", "hz", "sy", "sz", "cy", "cz", "ny", "nz"}


def mirror(keys):
    """The same move for the other side. The claw and the cannon change places."""
    out = []
    for t, pose, sharp in keys:
        p = {}
        for c, v in pose.items():
            if c in FLIP:
                p[c] = -v
            elif c in ("uL", "uR"):
                p["uR" if c == "uL" else "uL"] = v
            elif c[0] in "LR" and c not in ("Lf", "Rk"):
                p[("R" if c[0] == "L" else "L") + c[1]] = -v if c[1] in "vt" else v
            else:
                p[c] = v
        out.append((t, p, sharp))
    return out


def lean(keys, **more):
    return [(t, {**p, **more}, s) for t, p, s in keys]


# ══ Siege Drone ═══════════════════════════════════════════════════════════════
W = {**ZERO, "sx": .06, "nx": .03, "hx": .02, "Lx": .2, "Ly": -.74, "Lz": .3, "Le": .35, "Lw": -.25, "Lf": .4,
     "Rx": .16, "Ry": -.56, "Rz": .42, "Re": .3, "wo": -.14, "wl": -.02, "wc": .05}
W_UP = dict(py=.36, hx=-.1, sx=-.2, cx=-.14, nx=-.34, Lx=.34, Ly=.74, Lz=.18, Le=.8, Lw=-.5, Lf=.05, Rx=.28, Ry=.64, Rz=.16, Re=.7,
            uL=.07, uR=.07, wo=.1, wl=.55, wc=.2, fan=1.4)
W_GUARD = {**W, **dict(py=-.08, pz=-.12, hx=.16, sx=.2, cx=.1, nx=.12, Lx=-.36, Ly=-.18, Lz=.5, Le=.5, Lw=-.5, Lf=1, Rx=-.36, Ry=-.36, Rz=.46, Re=.5,
                       uL=.07, uR=.07, wo=.95, wl=.02, wc=.25, fan=-.6)}
W_DRAW = dict(py=.14, pz=-.2, hx=-.12, hy=-.22, sx=-.12, sy=-.2, cy=-.42, cx=-.06, nx=.04, Rx=.26, Ry=-.26, Rz=-.12, Re=.75, Rw=-.15, uR=.06,
              Lx=.02, Ly=-.06, Lz=.92, Le=.25, Lw=-.35, Lf=.05, wo=.32, wl=.4, wc=.15, fan=1.2)
W_LOB = dict(py=.2, pz=-.18, hx=-.16, hy=.18, sx=-.26, sy=.15, cx=-.16, cy=.4, cz=-.1, nx=-.08, Lx=.3, Ly=.66, Lz=-.34, Le=.9, Lw=-.6, Lf=.7, uL=.09,
             Rx=.12, Ry=-.42, Rz=.6, wo=.1, wl=.6, wc=.25, fan=1.3)
W_FIRE = dict(py=.04, pz=.3, hx=.12, hy=.1, sx=.1, sy=.1, cx=.04, cy=.24, nx=-.02, Rx=.33, Ry=.2, Rz=.73, Re=.5, Rw=0, uR=.03, Lx=.4, Ly=-.5, Lz=-.3, Le=.8, Lf=1, wo=-.55, wl=-.1, fan=-.4)      # the barrel points straight ahead, whatever the chest does
W_THROWN = dict(py=-.02, pz=.32, hx=.26, hy=-.22, sx=.3, sy=-.14, cx=.16, cy=-.36, cz=.08, nx=-.12, Lx=-.02, Ly=-.08, Lz=.97, Le=.5, Lw=.5, Lf=0, uL=.02, Rx=.34, Ry=-.5, Rz=-.2, wo=-.5, wl=-.3, fan=-.3)
W_SLAM = dict(py=.1, pz=.16, hx=.24, sx=.3, cx=.16, nx=-.1, Lx=.22, Ly=-.3, Lz=.72, Le=.6, Lw=.4, Lf=1, Rx=.2, Ry=-.28, Rz=.62, Re=.6, uL=0, uR=0,
              wo=-.45, wl=-.4, wc=-.1, fan=.2)
W_REEL = [
    X(0), X(.075, pz=-.34, py=.06, hx=-.3, hy=.32, sx=-.26, cy=.44, cz=-.14, nx=.42, ny=.35, nz=-.34, Lx=.72, Ly=.02, Lz=-.22, Le=1, Lw=.5, Lf=0,
            Rx=.5, Ry=-.3, Rz=.42, uL=.09, wo=-.6, wl=-.35, fan=-.9),
    K(.24, pz=-.62, py=.1, hx=-.36, hy=.38, cy=.52, nx=.1, ny=.1, nz=-.12, Lx=.8, Ly=.2, Lz=-.1, Rx=.55, Ry=-.1, Rz=.45),
    K(.5, pz=-.5, py=-.14, hx=.14, hy=.1, sx=.26, cx=.12, cy=.05, cz=.08, nx=.3, ny=0, nz=.1, Lx=.3, Ly=-.5, Lz=.62, Lw=-.4, Lf=.8, Rx=-.2, Ry=-.4, Rz=.5, uL=0, wo=.1, wl=.3, fan=.6),
    K(.78, pz=-.26, py=-.06, nx=.02, nz=-.14, sx=.18), K(.92, nz=.1), K(1.05, pz=-.1, nz=0, Lx=.24, Ly=-.7, Lz=.36), K(1.45)]

WARDEN = dict(
    stance=W,
    idle=dict(seconds=4.8, loop=True, keys=[
        K(0), K(1.5, ny=.16, cy=.05), K(1.9, ny=.17), K(2.35, ny=-.1, cy=-.06, uR=.05, Rz=.46, Ry=-.52),
        K(2.9, Lf=.95, Lw=-.55, Lz=.36, Ly=-.68, Lt=.3), K(3.15, Lf=.98, uR=.04), K(3.42, Lf=.02, Lw=.15, Lt=-.1), K(3.8, Lf=.3, Lt=0, ny=-.08, uR=0), K(4.8)],
        waves=[("py", .055, 3, 0), ("wl", .15, 3, .3), ("wo", .05, 3, .55), ("sx", .028, 3, .12), ("cx", .03, 3, .02), ("uL", .012, 3, .08), ("uR", .012, 3, .08),
               ("Ly", .03, 3, -.1), ("Ry", .028, 3, -.12), ("Lx", .025, 3, .3), ("px", .05, 1, 0), ("hz", .035, 1, .2), ("cz", -.02, 1, .12), ("hx", .02, 3, .4), ("Lw", .08, 3, -.25)]),
    fwd=dict(seconds=1.6, loop=True, stance={**W, **dict(hx=.28, sx=.1, cx=.02, nx=-.06, Lx=.34, Ly=-.66, Lz=-.42, Le=.7, Lw=.3, Lf=.7, Rx=.1, Ry=-.3, Rz=.66, Rw=.05,
                                                         wo=-.62, wl=.16, wc=.22, fan=-.7)},
             waves=[("wl", .17, 2, 0), ("py", .06, 2, -.3), ("hy", .07, 1, 0), ("cy", -.09, 1, -.05), ("hz", .05, 1, .25), ("Lz", .06, 1, .1), ("Ly", .04, 2, .1), ("Ry", .03, 2, -.2), ("sx", .03, 2, .1)]),
    back=dict(seconds=1.6, loop=True, stance={**W, **dict(hx=-.22, sx=-.08, cx=-.03, nx=.06, Lx=.28, Ly=-.3, Lz=.7, Le=.6, Lw=-.6, Lf=.05, Rx=.12, Ry=-.26, Rz=.68, wo=.32, wl=.34, fan=.4)},
              waves=[("wl", .16, 2, 0), ("py", .05, 2, -.3), ("hz", .04, 1, .2), ("cy", .05, 1, 0), ("Ly", .04, 2, .1), ("Ry", .03, 2, 0)]),
    left=dict(seconds=1.6, loop=True, stance={**W, **dict(hz=-.28, cz=.12, sz=.05, cy=.1, nz=.03, Lx=.5, Ly=-.56, Lz=.16, Le=.8, Rx=-.02, Ry=-.52, Rz=.5, wl=.2, wo=-.2)},
              waves=[("wl", .15, 2, 0), ("py", .05, 2, -.3), ("hy", .05, 1, 0), ("Ly", .05, 2, .15), ("Rz", .03, 2, 0), ("sx", .02, 2, 0)]),
    right=dict(seconds=1.6, loop=True, stance={**W, **dict(hz=.28, cz=-.12, sz=-.05, cy=-.1, nz=-.03, Lx=0, Ly=-.62, Lz=.52, Rx=.46, Ry=-.46, Rz=.2, Re=.8, wl=.2, wo=-.2)},
               waves=[("wl", .15, 2, 0), ("py", .05, 2, -.3), ("hy", .05, 1, 0), ("Lz", .04, 2, .15), ("Ry", .04, 2, 0), ("sx", .02, 2, 0)]),
    guard=dict(seconds=1.4, loop=True, stance=W_GUARD, waves=[("py", .03, 1, 0), ("sx", .025, 1, .2), ("Ly", .025, 2, 0), ("Ry", .02, 2, .3), ("wl", .05, 1, .4), ("hz", .03, 1, .1)]),
    # Its head snaps to you first. Then it opens right up, and beats its fists together.
    notice=dict(seconds=1.9, keys=[
        K(0), X(.1, nx=-.12, ny=.12), K(.2, py=-.12, hx=.14, sx=.24, cx=.1, nx=.02, ny=0, Lx=-.1, Ly=-.6, Lz=.5, Lf=.9, Rx=-.06, Ry=-.5, Rz=.5, wo=.4, wl=-.25, fan=-.5),
        K(.48, py=.26, hx=-.14, sx=-.24, cx=-.18, nx=-.14, Lx=.8, Ly=-.02, Lz=.3, Le=.9, Lw=-.5, Lf=0, Rx=.66, Ry=-.02, Rz=.28, Re=.9, uL=.06, uR=.06, wo=-.3, wl=.6, wc=.3, fan=1.4),
        K(.7, py=.28, Lx=.84, Ly=.05, Lz=.2, Rx=.7, Ry=.05, Rz=.18, sx=-.27, Lf=.85),
        X(.86, py=-.04, pz=.14, hx=.18, sx=.24, cx=.14, nx=-.06, Lx=-.36, Ly=-.32, Lz=.6, Lw=.1, Lf=1, Rx=-.36, Ry=-.32, Rz=.54, uL=0, uR=0, wo=.45, wl=-.12, fan=-.6),
        X(.94, Lx=-.2, Lz=.66, Ly=-.28, Rx=-.2, Rz=.6, sx=.19), K(1.12, Lx=-.24, Ly=-.36, Lz=.6, Rx=-.22, Ry=-.38, Rz=.54, py=0, sx=.14, wo=.1, wl=.2, fan=.3),
        K(1.45, pz=0, Lx=.1, Ly=-.62, Lz=.44, Lf=.5, Rx=.08, Ry=-.52, Rz=.5), K(1.9)]),
    # Checks its gun over: brings it up, racks it, sights along it.
    habit1=dict(seconds=4, keys=[
        K(0), K(.55, ny=-.3, nx=.34, cy=-.06, Rx=-.2, Ry=-.26, Rz=.52, Re=.8, Rt=.4, Lx=-.1, Ly=-.6, Lz=.5, Lf=.1), K(.95, Lx=-.5, Ly=-.24, Lz=.56, Lw=-.1, nz=-.14, Rt=.5),
        K(1.35, Rt=-.15, nz=.1, ny=-.26, Ry=-.22), K(1.6, Lf=.95, Rt=.1), X(1.72, Lx=-.3, Lz=.38, Ly=-.3, Rk=.1, sy=.06), K(1.95, Lx=-.28, Lz=.36), X(2.03, Lx=-.52, Lz=.6, Rk=0, Rz=.56, sy=-.03),
        K(2.2, Lf=0, Lx=-.3, Lz=.5, Rz=.5), K(2.6, nx=0, ny=-.04, nz=-.12, cy=.24, Rx=-.04, Ry=-.02, Rz=.82, Re=.5, Rt=0, uR=.05, Lx=.1, Ly=-.6, Lz=.42, wl=.12),
        K(3.05, Ry=0, ny=.06, cy=.3), K(3.3, uR=.02, nz=0), K(4)]),
    # Sweeps the ground, head first, chest after it, shoulders last.
    habit2=dict(seconds=4.6, keys=[
        K(0), K(.5, ny=.75, nz=.06), K(.95, cy=.32, sy=.14, hy=.12, nx=.1, Lx=.4, Ly=-.62, Lz=.1, Rx=.02, Ry=-.5, Rz=.52, uL=.03), K(1.5, ny=.85, nx=.12), K(1.95, ny=-.5, nx=.02),
        K(2.5, ny=-.8, cy=-.36, sy=-.16, hy=-.14, Lx=.02, Ly=-.6, Lz=.52, Rx=.42, Ry=-.52, Rz=.16, uL=0, uR=.04, nz=-.06), K(2.95, nx=.2, ny=-.72), K(3.3, nx=.04, ny=-.76), K(3.7, ny=0, nz=0, nx=0), K(4.6)]),
    quick1=dict(seconds=1.1, keys=[K(0), X(.16, Rk=.09, Rz=.32, Ry=-.44, Lx=-.34, Ly=-.34, Lz=.42, Lf=.9, nx=.1, ny=-.15, cy=-.1), X(.3, Rk=0, Rz=.6, Ry=-.42, Lx=-.1, Lz=.5, Lf=.2, cy=.06),
                                     K(.5, Rz=.46, nx=-.05, ny=0, wl=.2, fan=.5), K(1.1)]),
    quick2=dict(seconds=1.4, keys=[K(0), K(.22, nz=.36, uL=.09, cz=-.06, nx=.1), K(.45, nz=.4, Lf=1), X(.56, nz=-.3, uL=0, uR=.09, cz=.06), K(.8, nz=-.33, uR=.05, wl=.25, fan=.6), K(1.4)]),
    # Wind-ups are 0..1: the game runs them as fast as the telegraph lasts. The release starts where they end.
    # The poses here are only what it wants. `weight` hands the wind-up and the release together to a body of 300 kg in weight.py: the arm that
    # throws drags the rest after it, the shot kicks (newton seconds, at that second of the release), the engines let go and have to catch it.
    windA=dict(seconds=1, scrub=True, keys=[K(0), K(.2, py=-.2, pz=.04, hx=.16, sx=.24, cy=.2, nx=-.02, Rx=.08, Ry=-.7, Rz=.4, wo=.1, wl=-.25, Lf=.8), K(.5, **W_DRAW), X(.68, **{**W_DRAW, "cy": -.5, "hy": -.22, "Rz": -.24, "pz": -.3, "wl": .5}), X(.96, **W_FIRE), X(1, **W_FIRE)]),
    releaseA=dict(seconds=1.4, weight=dict(after="windA", over=.85, kick=(.03, 1800), engines=[(0, 1), (.86, 1), (.9, .05), (1.08, .12), (1.36, 1), (2.25, 1)], arms=[(0, 1), (.96, 1), (1.04, .8), (1.15, .8), (1.35, .95), (1.6, 1), (2.25, 1)]), keys=[
        X(0, **W_FIRE), X(.4, **W_FIRE), K(.75, py=-.03, hx=.06, sx=.1, cx=.03, cy=.08, hy=.04, sy=.05, Rx=.1, Ry=-.4, Rz=.6, nx=0, Lx=.3, Ly=-.7, Lz=.1, wo=-.1, wl=.1), K(1.4)]),
    windB=dict(seconds=1, scrub=True, keys=[K(0), K(.24, py=-.2, hx=.18, sx=.26, hy=-.14, Lx=.1, Ly=-.8, Lz=-.1, Lf=1, wl=-.3), K(.52, **W_LOB), X(.7, **{**W_LOB, "sx": -.36, "Lz": -.46, "py": .28, "wl": .7}), X(1, **{**W_THROWN, "Lx": .24, "Ly": .5, "Lz": .7})]),
    releaseB=dict(seconds=1.4, weight=dict(after="windB", over=.85, kick=None, engines=[(0, 1), (.9, 1), (.98, .65), (1.12, .65), (1.3, 1), (2.25, 1)], arms=[(0, 1), (.97, 1), (1.05, .5), (1.2, .5), (1.45, .9), (2.25, 1)]), keys=[
        X(0, **{**W_THROWN, "Lx": .24, "Ly": .5, "Lz": .7}), X(.1, **W_THROWN), K(.3, py=-.12, pz=.26, sx=.36, cy=-.44, Lx=-.46, Ly=-.6, Lz=.48, Lw=.2, nx=-.02), K(.62, pz=.08, hx=.1, sx=.18, cy=-.2, Lx=-.2, Ly=-.7, Lz=.4, Rx=.2, Ry=-.6, Rz=.2, wo=.05, wl=.25, fan=.5),
        K(.95, py=.02, pz=0, cy=-.04, Lx=.14, Ly=-.74), K(1.4)]),
    # The barrage: it holds the sky open with both arms, and pulls every shell down by hand.
    barrage=dict(seconds=1.6, loop=True, stance={**W, **W_UP}, waves=[("py", .05, 2, 0), ("Ly", .05, 2, .1), ("Ry", .05, 2, .4), ("Lx", .05, 1, 0), ("Rx", .04, 1, .3), ("sx", .03, 2, .2), ("cy", .06, 1, 0), ("wl", .12, 2, .3), ("Lf", .12, 2, .5)]),
    hammer=dict(seconds=.5, weight=heft("warden", None, 0, .09, .5, slack=.7, sag=.7, drop=.02), stance={**W, **W_UP}, keys=[K(0), X(.09, **W_SLAM), K(.17, py=.02, sx=.34, Ly=-.44, Ry=-.4), K(.36, sx=-.1, Ly=.5, Ry=.45, Lz=.3, Rz=.25), K(.5)]),
    barrageEnd=dict(seconds=1.6, weight=heft("warden", None, 0, .13, 1.6, slack=.4, sag=.3, drop=.2), keys=[X(0, **W_UP), X(.12, **{**W_SLAM, "py": -.12, "hx": .3}), K(.3, py=-.2, sx=.38, Ly=-.7, Lz=.5, Ry=-.62, Rz=.4, nx=.05), K(.62, py=-.18, hx=.16, sx=.32, cx=.18, nx=.42, Lx=.12, Ly=-.9, Lz=.2, Lf=.15, Rx=.1, Ry=-.78, Rz=.16, wo=-.3, wl=-.35, fan=-.5),
                                       K(.95, py=-.1, nx=.36, sx=.26), K(1.6)]),
    reelL=dict(seconds=1.45, keys=W_REEL), reelR=dict(seconds=1.45, keys=mirror(W_REEL)),
    # The drop (src/modules/ai/warden_drop.ts, the same seconds: gather .5, rise .5, hang 1, lock .65 with the fall in its last .2). It folds up,
    # tears itself off the ground, and up there it opens like a door and looks straight down at you. Then both fists, and all of it after them.
    soar=dict(seconds=2, keys=[
        K(0), K(.2, py=-.1, hx=.14, sx=.22, nx=.1), X(.44, **{**W_GUARD, "py": -.3, "hx": .34, "sx": .4, "cx": .2, "nx": -.28, "Lx": -.3, "Ly": -.5, "Rx": -.28, "Ry": -.5, "wo": 1.0, "wl": -.3}),
        X(.58, py=.3, hx=-.06, sx=-.14, cx=-.1, nx=-.3, Lx=.3, Ly=-.9, Lz=-.24, Le=.5, Lw=.2, Lf=0, Rx=.3, Ry=-.78, Rz=-.2, Re=.5, uL=.06, uR=.06, wo=-.2, wl=-.5, wc=-.1, fan=-.8),
        K(.86, py=.2, wl=-.2, Lx=.5, Ly=-.6, Rx=.44, Ry=-.5),
        K(1.25, py=.04, hx=.3, sx=.2, cx=.14, nx=.34, Lx=.84, Ly=.16, Lz=.22, Le=.8, Lw=-.5, Lf=0, Rx=.72, Ry=.12, Rz=.2, Re=.8, uL=.08, uR=.08, wo=.1, wl=.75, wc=.35, fan=1.5),
        K(1.6, ny=.1, Lx=.8, Ly=.34, Rx=.68, Ry=.28, wl=.66), K(2, py=.08, hx=.24, sx=.1, cx=.04, nx=.4, ny=0, Lx=.62, Ly=.6, Lz=.14, Rx=.52, Ry=.52, Rz=.12, wl=.8)]),
    plunge=dict(seconds=.65, keys=[
        X(0, **{**W_UP, "py": .08, "hx": .24, "sx": .1, "cx": .04, "nx": .4, "Lx": .62, "Ly": .6, "Lz": .14, "Rx": .52, "Ry": .52, "Rz": .12, "wl": .8}),
        K(.34, py=.26, hx=-.1, sx=-.26, cx=-.2, nx=.3, Lx=.14, Ly=.9, Lz=-.1, Lf=1, Rx=.12, Ry=.76, Rz=-.06, wo=.2, wl=.9, wc=.4, fan=1.6), K(.43, Ly=.92, Lz=-.16, Rz=-.12, sx=-.3),
        X(.57, py=.1, hx=.42, sx=.3, cx=.2, nx=-.3, Lx=.12, Ly=.2, Lz=.86, Rx=.1, Ry=.12, Rz=.76, wo=-.7, wl=.5, fan=-.6), X(.65, py=0, hx=.46, sx=.42, cx=.24, nx=-.34, Ly=-.5, Lz=.8, Lw=.3, Ry=-.44, Rz=.68, wl=.7)]),
    # It kneels in what it made, its weight still coming down after it, and is slow to get up.
    crash=dict(seconds=1.5, weight=heft("warden", None, 0, .05, 1.5, slack=.5, sag=.3, drop=.3), keys=[
        X(0, **{**W_SLAM, "py": 0, "hx": .46, "sx": .42, "cx": .24, "nx": -.34, "Lx": .12, "Ly": -.5, "Lz": .8, "Rx": .1, "Ry": -.44, "Rz": .68, "wl": .7}),
        X(.07, py=-.52, hx=.5, sx=.5, cx=.26, nx=-.1, Lx=.16, Ly=-.84, Lz=.42, Lw=.4, Lf=1, Rx=.16, Ry=-.72, Rz=.36, uL=.1, uR=.1, wo=-.2, wl=-.6, wc=-.25, fan=-1),
        K(.22, py=-.6, hx=.46, sx=.52, nx=.34, wl=-.66), K(.62, py=-.54, hx=.4, sx=.46, cx=.2, nx=.42, nz=.08, Lx=.18, Ly=-.9, Lz=.3, uL=.04, uR=.02, wl=-.5, fan=-.6),
        K(.95, py=-.34, hx=.28, sx=.3, nx=-.05, nz=-.06, ny=.06, Lf=.6, wo=.05, wl=-.1), K(1.2, py=-.1, sx=.14, nx=-.02, nz=0, ny=0, wl=.25, fan=.4), K(1.5)]),
    enter=dict(seconds=2.2, keys=[
        X(0, **{**W_GUARD, "hx": .3, "sx": .34, "nx": .45, "wo": 1.0, "Ly": -.3, "Ry": -.4}), K(.5, hx=.34, sx=.36, nx=.2),
        X(.72, py=-.3, hx=.26, sx=.34, cx=.16, nx=-.04, Lx=.5, Ly=-.72, Lz=.22, Le=.9, Lw=-.8, Lf=0, Rx=.42, Ry=-.62, Rz=.24, Re=.9, uL=.1, uR=.1, wo=-.1, wl=.8, wc=.35, fan=1.3), K(.92, py=-.24, wl=.5, uL=.05, uR=.05),
        K(1.25, py=.18, hx=-.1, sx=-.2, cx=-.16, nx=-.12, Lx=.62, Ly=-.38, Lz=.3, Lw=-.2, Lf=.3, Rx=.52, Ry=-.34, Rz=.28, uL=.03, uR=.03, wo=-.35, wl=.35, fan=.6), K(1.5, py=.16, Lf=1, Ly=-.44), K(2.2)]),
)

# ══ Blink Seraph ══════════════════════════════════════════════════════════════
S = {**ZERO, "sx": -.06, "cx": -.05, "nx": .05, "Lx": -.14, "Ly": -.36, "Lz": .5, "Le": .25, "Lw": -.35, "Lf": .3, "Rx": .08, "Ry": -.56, "Rz": .36, "Re": .25, "wo": -.3, "wl": .14, "wc": .08}
S_COIL = dict(py=-.3, hx=.42, hy=0, sx=.4, cx=.26, nx=.6, ny=0, nz=0, Lx=-.36, Ly=-.24, Lz=.28, Le=.4, Lw=-.6, Lf=1, Rx=-.34, Ry=-.24, Rz=.3, Re=.4, wo=1.15, wl=-.08, wc=.4, fan=-1)
S_GUARD = {**S, **dict(pz=-.12, hx=.1, sx=.14, nx=.16, Lx=-.4, Ly=.02, Lz=.42, Le=.35, Lw=-.3, Lf=.9, Rx=-.42, Ry=-.1, Rz=.44, Re=.35, uL=.03, uR=.03, wo=1.25, wl=.06, wc=.3, fan=-.7)}
S_DRAW = dict(py=-.14, pz=-.08, hx=.14, hy=.24, sx=.12, sy=.2, cx=.1, cy=.44, nx=0, ny=0, Rx=-.52, Ry=-.4, Rz=.3, Re=.5, Rt=-.6, Lx=-.02, Ly=-.62, Lz=.34, Lw=-.2, Lf=.95, wo=.75, wl=.1, wc=.2, fan=-.5)
S_AIM = dict(py=.1, pz=-.2, hx=-.06, hy=.2, sx=-.1, sy=.2, cy=.48, nx=.03, ny=0, Lx=.22, Ly=-.02, Lz=-.12, Le=.95, Lw=-.4, Lf=.35, uL=.04, Rx=-.02, Ry=-.08, Rz=.8, Re=.2, wo=.1, wl=.5, wc=.3, fan=.8)
S_ADRIFT = {**S, **dict(py=-.34, hx=.26, hz=.46, sx=.3, sz=.1, cx=.2, cz=.1, nx=.6, nz=.42, Lx=.42, Ly=-.84, Lz=.02, Le=.4, Lw=.35, Lf=.15, Rx=.08, Ry=-.8, Rz=.06, Re=.35, wo=.1, wl=-.42, wc=-.15, fan=-1)}
S_CUT = [
    X(.055, py=.02, pz=.26, hy=-.1, cy=-.05, Rx=-.05, Ry=-.12, Rz=.82, Rt=0),
    X(.1, py=.1, pz=.34, hx=.04, hy=-.24, sx=-.1, sy=-.2, cx=-.08, cy=-.46, nx=.02, Rx=.6, Ry=.02, Rz=.52, Re=.6, Rt=.4, Lx=.34, Ly=-.4, Lz=-.46, Le=.8, Lf=.1, wo=-.75, wl=.5, wc=.35, fan=1)]
S_REEL = [
    X(0), X(.06, pz=-.32, py=.08, hx=-.32, hy=.28, sx=-.3, cy=.4, cz=-.16, nx=.5, ny=.3, nz=-.38, Lx=.66, Ly=.16, Lz=-.1, Le=.9, Lw=.7, Lf=0, Rx=.4, Ry=-.2, Rz=.4, uL=.07, wo=-.75, wl=-.4, wc=-.2, fan=-.6),
    K(.2, pz=-.5, hx=-.38, sx=-.34, nx=.05, ny=.05, nz=-.1, Lx=.78, Ly=.3, Lz=.05, Rx=.55, Ry=.05, Rz=.35), K(.42, pz=-.42, py=-.1, hx=.12, hy=.05, sx=.18, cx=.1, cy=-.05, cz=.05, nx=.2, nz=.12, Lx=-.3, Ly=-.22, Lz=.4, Lf=.8, Rx=.1, Ry=-.6, Rz=.1, uL=0, wo=.5, wl=.25),
    K(.7, pz=-.18, py=0, nx=.02, nz=-.05, wo=.1, Ly=-.3), K(1.25)]
S_SLIP = [K(0), X(.05, px=.06, hz=-.28, cz=-.1), K(.2, px=.44, py=-.1, hz=-.52, sz=.12, cz=.24, hy=.16, nz=.02, Lx=.5, Ly=-.5, Lz=-.1, Lf=.1, Rx=-.2, Ry=-.46, Rz=.5, wo=-.7, wl=.4, wc=.3, fan=.6),
          K(.36, px=.5, hz=-.2, cz=.05), K(.52, px=.2, py=.04, hz=.14, sz=-.03, cz=-.06, hy=0, Lx=0, Ly=-.4, Lz=.4, wo=-.1, wl=.35), K(.85)]

SERAPH = dict(
    stance=S,
    idle=dict(seconds=4, loop=True, keys=[
        K(0), K(.9, ny=.12, nz=.05), K(1.3, Lt=.5, Lw=.1, Lf=.12, Lx=-.02, Ly=-.3), K(1.9, Lt=-.3, Lw=-.5, Lf=.45, Lx=-.16, ny=.1), K(2.3, ny=-.1, nz=-.05, Rx=.14, Rz=.3), K(3, Rt=.3, Rx=.12, Ry=-.52, ny=-.08), K(4)],
        waves=[("py", .05, 3, 0), ("wl", .17, 3, .3), ("wo", .06, 3, .55), ("px", .045, 1, .1), ("hz", .04, 1, .3), ("cz", -.03, 1, .2), ("sx", .025, 3, .1), ("cx", .025, 3, 0), ("Ly", .025, 3, -.12), ("Ry", .025, 3, -.15), ("Lz", .02, 3, .2), ("hy", .04, 1, .5), ("cy", -.05, 1, .42)]),
    fwd=dict(seconds=1.3, loop=True, stance={**S, **dict(hx=.38, sx=.1, cx=0, nx=-.08, Lx=.2, Ly=-.6, Lz=-.62, Le=.5, Lw=.35, Lf=.15, Rx=.16, Ry=-.5, Rz=-.52, Re=.5, wo=-.95, wl=.24, wc=.2, fan=-.8)},
             waves=[("wl", .16, 2, 0), ("py", .05, 2, -.3), ("hz", .06, 1, 0), ("hy", .05, 1, .3), ("cy", -.05, 1, .25), ("Lx", .05, 2, 0), ("Rx", .05, 2, .2), ("sx", .03, 2, .1), ("Lw", .15, 2, .4)]),
    back=dict(seconds=1.3, loop=True, stance={**S, **dict(hx=-.2, sx=-.06, nx=.08, Lx=-.1, Ly=-.16, Lz=.74, Lw=-.7, Lf=.05, Rx=.42, Ry=-.52, Rz=.12, Re=.7, wo=.15, wl=.4, fan=.3)},
              waves=[("wl", .18, 2, 0), ("py", .05, 2, -.3), ("hz", .04, 1, .1), ("Ly", .03, 2, .1), ("Ry", .04, 2, 0), ("cy", .05, 1, 0)]),
    left=dict(seconds=1.3, loop=True, stance={**S, **dict(hz=-.36, sz=.08, cz=.14, cy=.16, nz=.02, Lx=.36, Ly=-.2, Lz=.52, Lf=.1, Rx=.1, Ry=-.62, Rz=.02, wo=-.35, wl=.3)},
              waves=[("wl", .16, 2, 0), ("py", .05, 2, -.3), ("hy", .06, 1, 0), ("Ly", .04, 2, .1), ("Rz", .06, 2, 0), ("cy", .04, 1, .3)]),
    right=dict(seconds=1.3, loop=True, stance={**S, **dict(hz=.36, sz=-.08, cz=-.14, cy=-.16, nz=-.02, Lx=0, Ly=-.68, Lz=.05, Rx=.4, Ry=-.24, Rz=.5, wo=-.35, wl=.3)},
               waves=[("wl", .16, 2, 0), ("py", .05, 2, -.3), ("hy", .06, 1, 0), ("Ry", .04, 2, .1), ("Lz", .06, 2, 0), ("cy", .04, 1, .3)]),
    guard=dict(seconds=1.2, loop=True, stance=S_GUARD, waves=[("py", .03, 1, 0), ("sx", .02, 1, .2), ("Ly", .02, 2, 0), ("Ry", .02, 2, .3), ("wo", .05, 1, .4), ("hz", .025, 1, .1)]),
    # A duellist's salute: blade to the brow, held, cut away.
    notice=dict(seconds=1.7, keys=[
        K(0), K(.12, nx=-.08, py=-.05, Ry=-.62), K(.36, py=.1, sx=-.12, cx=-.1, nx=.12, Rx=-.44, Ry=.06, Rz=.42, Re=.2, Rw=-.5, Lx=.16, Ly=-.62, Lz=-.36, Le=.7, Lf=.8, wo=-.15, wl=.4, fan=.6),
        K(.66, Ry=.1, nx=.2, wl=.46), X(.8, py=.02, hy=-.12, cy=-.32, sx=-.04, nx=0, Rx=.6, Ry=-.42, Rz=.34, Re=.7, Rw=.2, Lx=.62, Ly=-.24, Lz=.12, Lf=0, wo=-.5, wl=.8, wc=.4, fan=1.3),
        K(.95, Rx=.66, Ry=-.3, Rz=.2, cy=-.38, wl=.7), K(1.2, hy=0, cy=-.14, hx=.08, sx=.08, nx=.12, Lx=.2, Ly=-.4, Lz=.4, wl=.2), K(1.7)]),
    # Draws one wing round in front of itself, strokes it straight, then shakes both out.
    habit1=dict(seconds=4, keys=[
        K(0), K(.6, wo=.72, wl=.2, ny=.7, nx=.18, nz=.2, cy=.24, sy=.08, Lx=.5, Ly=.02, Lz=.42, Le=.6, Lf=.1, Lw=-.2), K(1.05, Lx=.6, Ly=.2, Lz=.44, Lf=.25), K(1.65, Lx=.66, Ly=-.44, Lz=.46, nx=.34, Lt=.3),
        K(1.95, Lx=.54, Ly=.06, Lz=.46, nx=.2), K(2.45, Lx=.64, Ly=-.5, Lz=.42, nx=.36, Lt=.4), K(2.75, ny=.1, nz=0, nx=.04, cy=0, sy=0, wo=.1, wl=-.1, sx=.06, Lx=0, Ly=-.44, Lz=.44, Lt=0),
        X(2.92, wl=.7, wo=-.4, sx=-.14, fan=1.2, wc=.4), X(3.04, wl=.2), X(3.15, wl=.62), X(3.27, wl=.18), K(3.42, wl=.4, sx=-.08), K(4)]),
    # Finds something in the sky, reaches for it, and closes its hand.
    habit2=dict(seconds=4, keys=[
        K(0), K(.7, nx=-.42, nz=.1, sx=-.14, cx=-.12, py=.08), K(1.25, py=.16, Lx=.1, Ly=.4, Lz=.66, Le=.5, Lw=.5, Lt=.7, Lf=.1, wl=.4, wo=-.45, wc=.25), K(1.9, Ly=.48, Lz=.68, Lf=0, nx=-.5), K(2.2, Ly=.46, Lf=.95, Lw=.2),
        K(2.75, nx=.22, ny=.06, Lx=-.16, Ly=-.2, Lz=.42, Lt=.9, py=.02, sx=0, cx=0, wl=.16), K(3.15, Lf=.2, nx=.28), K(3.5, nx=.05, Lt=.1, ny=0), K(4)]),
    quick1=dict(seconds=1.1, keys=[K(0), K(.14, Rx=-.2, Ry=-.36, Rz=.5, Rt=-.6, cy=.1), X(.3, Rx=.46, Ry=.1, Rz=.5, Rt=.6, cy=-.16, wl=.4, fan=.8), K(.46, Rx=.6, Ry=-.42, Rz=.3, Rt=.2), K(.66, Rx=.16, Ry=-.62, Rz=.3, cy=0), K(1.1)]),
    quick2=dict(seconds=1.2, keys=[K(0), X(.14, nz=.3, ny=.08), K(.3, Lf=.05, Lw=.1, Ly=-.26), K(.42, Lf=.6), K(.54, Lf=.08), K(.66, Lf=.65, nz=.32), X(.8, nz=-.04, ny=0), K(1.2)]),
    windA=dict(seconds=1, scrub=True, keys=[K(0), K(.22, py=.05, cy=-.12, Rx=.3, Ry=-.5, Rz=.4, wl=.3), K(.66, **S_DRAW), X(1, **{**S_DRAW, "cy": .52, "py": -.18, "wo": .85, "Rx": -.56})]),
    releaseA=dict(seconds=1.2, weight=heft("seraph", "windA", .45, .09, 1.2, slack=.6, sag=.7), keys=[X(0, **{**S_DRAW, "cy": .52, "py": -.18, "wo": .85, "Rx": -.56}), *S_CUT,
                                    K(.2, Rx=.7, Ry=.16, Rz=.26, cy=-.54, pz=.3, wl=.62), K(.48, pz=.2, Rx=.68, Ry=.1, Rz=.24, cy=-.48, py=.06), K(.8, pz=.04, hy=-.04, cy=-.12, sy=0, Rx=.3, Ry=-.44, Rz=.34, Rt=0, Lx=.06, Ly=-.5, Lz=.2, wo=-.35, wl=.2, fan=0), K(1.2)]),
    windB=dict(seconds=1, scrub=True, keys=[K(0), K(.22, py=-.06, Lx=-.3, Ly=-.3, Lz=.5, Lf=.6, cy=-.14), K(.66, **S_AIM), X(1, **{**S_AIM, "cy": .56, "Lz": -.2, "pz": -.25, "wl": .6})]),
    releaseB=dict(seconds=1.2, weight=heft("seraph", "windB", .45, .07, 1.2, slack=.7, sag=.75), keys=[
        X(0, **{**S_AIM, "cy": .56, "Lz": -.2, "pz": -.25, "wl": .6}),
        X(.07, py=.04, pz=.4, hx=.14, hy=-.12, sx=.02, sy=-.1, cx=.02, cy=-.32, nx=0, Lx=-.2, Ly=.0, Lz=.96, Le=.3, Lw=0, Lf=0, uL=.05, Rx=.3, Ry=-.3, Rz=-.4, Re=.8, wo=-.9, wl=.2, wc=.2, fan=-.6),
        K(.2, pz=.34, Lz=.93, wl=.5), K(.42, pz=.26, Lx=-.16, Ly=.03, wo=-.6), K(.62, Lf=.8, Lx=-.14, Ly=-.2, Lz=.6, Lt=.5, pz=.1, cy=-.16, sy=0, hy=-.04, uL=0, Rx=.14, Ry=-.6, Rz=.1, fan=0), K(1.2)]),
    vanish=dict(seconds=.36, keys=[K(0), X(.08, py=.06, sx=-.1, Lx=.1, Rx=.2, wl=.3), X(.26, **S_COIL), X(.36, **S_COIL)], ends_open=True),
    arrive=dict(seconds=1.2, weight=heft("seraph", None, 0, .09, 1.2, slack=.5, sag=.4), keys=[
        X(0, **S_COIL), X(.09, py=.24, pz=.1, hx=-.18, hy=.1, sx=-.32, cx=-.24, nx=-.08, Lx=.82, Ly=.12, Lz=.24, Le=.8, Lw=-.5, Lf=0, Rx=.68, Ry=.08, Rz=.2, Re=.8, uL=.05, uR=.05, wo=-.5, wl=.75, wc=.45, fan=1.4),
        K(.3, py=.3, Lx=.85, Ly=.02, Rx=.72, Ry=-.02, wl=.45, sx=-.26), K(.55, py=.1, hx=.05, hy=0, sx=-.02, cx=0, Lx=.36, Ly=-.4, Lz=.44, Lf=.4, Rx=.34, Ry=-.46, Rz=.36, uL=0, uR=0, wo=-.2, wl=.05, fan=0), K(1.2)]),
    slipL=dict(seconds=.85, keys=S_SLIP), slipR=dict(seconds=.85, keys=mirror(S_SLIP)),
    # Its Warden is gone: whatever held it up is cut. Yanked straight by the last pull, it drops, tips over one shoulder and hangs there.
    cut=dict(seconds=1.15, keys=[
        X(0), X(.05, py=.12, sx=-.26, cx=-.2, nx=-.42, Lx=.7, Ly=.3, Lz=.1, Le=.8, Lw=.6, Lf=0, Rx=.62, Ry=.26, Rz=.1, Re=.8, uL=.08, uR=.08, wo=-.6, wl=.8, wc=.4, fan=1.4), K(.15, py=.14, nx=-.36, wl=.7),
        X(.32, py=-.36, hx=.3, hz=.22, sx=.36, sz=.1, cx=.22, cz=.1, nx=.72, nz=.34, Lx=.34, Ly=-.9, Lz=.1, Le=.4, Lw=.4, Lf=.1, Rx=.2, Ry=-.8, Rz=.02, Re=.4, uL=0, uR=0, wo=-.1, wl=-.5, wc=-.2, fan=-1),
        K(.48, py=-.24, hz=.42, nx=.55, nz=.5, Lx=.5, Ly=-.8, Lz=-.12, Rx=.05, wl=-.3), K(.72, py=-.4, hz=.5, nx=.68, nz=.42, Lx=.42, Lz=.06, wl=-.46), K(1.15, **S_ADRIFT)], ends_open=True),
    adrift=dict(seconds=2.6, loop=True, stance=S_ADRIFT, waves=[
        ("py", .08, 1, 0), ("hz", .14, 1, .2), ("hx", .08, 1, .55), ("cz", .06, 1, .4), ("nx", .12, 1, .35), ("nz", .16, 1, .45), ("Lx", .1, 1, .3), ("Lz", .1, 1, .5), ("Rz", .1, 1, .55), ("Lw", .2, 2, 0), ("wl", .1, 1, .6), ("wo", .12, 2, .2), ("fan", .3, 3, 0)]),
    # The link comes back all at once.
    regain=dict(seconds=1, keys=[X(0, **S_ADRIFT), X(.07, **S_COIL), X(.2, py=.2, hx=-.08, hz=0, sx=-.24, cx=-.18, nx=-.04, nz=0, Lx=.66, Ly=-.04, Lz=.3, Le=.7, Lf=0, Rx=.56, Ry=-.06, Rz=.26, wo=-.45, wl=.7, wc=.4, fan=1.2), K(.42, py=.12, wl=.4, Ly=-.2, Ry=-.3), K(1)]),
    reelL=dict(seconds=1.25, keys=S_REEL), reelR=dict(seconds=1.25, keys=mirror(S_REEL)),
    enter=dict(seconds=2.1, keys=[
        X(0, **S_COIL), K(.5, wo=1.2, nx=.5), X(.72, py=-.24, hx=.12, sx=.12, cx=.06, nx=.1, Lx=.5, Ly=-.6, Lz=.26, Le=.7, Lw=-.8, Lf=0, Rx=.44, Ry=-.52, Rz=.24, uL=.07, uR=.07, wo=-.1, wl=.95, wc=.45, fan=1.2),
        K(.92, py=-.16, wl=.55, uL=.02, uR=.02), K(1.2, py=.16, hx=-.06, sx=-.18, cx=-.14, nx=-.06, Lx=.62, Ly=-.1, Lz=.34, Lt=.6, Rx=.54, Ry=-.12, Rz=.32, wo=-.45, wl=.5), K(1.5, py=.14, Lx=.5, Ly=-.2), K(2.1)]),
)

# ══ Null Cherub ═══════════════════════════════════════════════════════════════
C = {**ZERO, "sx": .16, "cx": .08, "nx": .2, "nz": .24, "Lx": .46, "Ly": -.5, "Lz": .24, "Le": 1.1, "Lw": .7, "Lf": .2, "Rx": .38, "Ry": -.46, "Rz": .2, "Re": 1.1, "Rw": .35}
C_LIMP = dict(py=-.26, hx=.2, sx=.44, cx=.3, nx=.85, nz=.3, Lx=.06, Ly=-.94, Lz=.26, Le=.3, Lw=.4, Lf=.1, Rx=.05, Ry=-.8, Rz=.22, Re=.3, Rw=.3, uL=0, uR=0, wo=-.2, wl=-.25, fan=-.8)
C_SNAP = dict(py=.3, hx=-.1, sx=-.22, cx=-.14, nx=-.2, nz=-.5, Lx=.72, Ly=.2, Lz=.22, Le=1.2, Lw=1.1, Lf=0, Rx=.6, Ry=.18, Rz=.2, Re=1.2, Rw=.8, uL=.1, uR=.1, wo=.3, wl=.4, fan=1.2)
C_CURL = dict(py=-.22, hx=.44, hy=0, sx=.5, cx=.32, nx=.75, ny=0, nz=0, Lx=-.36, Ly=-.34, Lz=.3, Le=.3, Lw=-.5, Lf=1, Rx=-.38, Ry=-.32, Rz=.3, Re=.3, Rw=-.4, wo=.85, wl=-.35, wc=.5, fan=-1)
C_BALL = {**C, **C_CURL, **dict(py=-.26, hx=.2, sx=.44, cx=.3, nx=.7, Lx=-.3, Ly=.22, Lz=.3, Le=.7, Lw=-.9, Lf=.9, Rx=-.32, Ry=.24, Rz=.28, Re=.7, Rw=-.6, uL=.1, uR=.1, wo=1, wl=-.3, wc=.6, fan=-1)}
C_OVER = dict(py=.16, pz=-.14, hx=-.12, sx=-.2, cx=-.12, nx=-.12, nz=-.3, Lx=-.24, Ly=.72, Lz=-.02, Le=1, Lw=-.6, Lf=.8, Rx=-.3, Ry=.62, Rz=0, Re=1, Rw=-.5, uL=.1, uR=.1, wo=.35, wl=.3, wc=.2, fan=.8)
C_MILL = dict(py=.12, pz=-.12, hy=.28, sx=-.16, sy=.2, cy=.42, cz=-.16, nx=.04, ny=0, nz=.5, Lx=.42, Ly=.74, Lz=-.36, Le=1.2, Lw=.9, Lf=.3, uL=.12, Rx=.2, Ry=-.3, Rz=.6, Rw=.8, wo=.2, wl=.25, wc=.3, fan=.8)
C_HIDE = {**C, **dict(py=-.08, pz=-.16, hx=.06, sx=.28, cx=.14, nx=.42, nz=.1, Lx=-.34, Ly=.06, Lz=.38, Le=.5, Lw=-.7, Lf=.3, Rx=-.38, Ry=.06, Rz=.38, Re=.5, Rw=-.4, uL=.07, uR=.07, wo=.75, wl=-.15, wc=.2, fan=-.6)}
C_PULL = dict(py=.3, hx=-.14, sx=-.22, cx=-.16, nx=-.2, nz=.08, Lx=.7, Ly=.3, Lz=.42, Le=1.1, Lw=-.8, Lf=0, Rx=.58, Ry=.24, Rz=.4, Re=1.1, Rw=-.4, uL=.05, uR=.05, wo=-.35, wl=.55, wc=.35, fan=1.1)
C_REEL = [
    X(0), X(.05, pz=-.26, py=.1, hx=-.24, hy=.3, sx=-.3, cy=.4, cz=-.2, nx=.65, nz=-.7, Lx=.8, Ly=.3, Lz=-.1, Lw=1.2, Lf=0, Rx=.7, Ry=.1, Rz=.1, Rw=1, uL=.1, wo=-.6, wl=.6, wc=-.4, fan=-.7),
    K(.2, pz=-.46, nx=-.2, nz=.5, Lx=.5, Ly=-.75, Lz=.1, Rx=.6, Ry=.3, cy=.5), K(.36, pz=-.4, py=-.2, hx=.12, hy=-.1, sx=.34, cy=-.2, cz=.12, nx=.7, nz=-.3, Lx=.2, Ly=-.88, Lz=.34, Lw=.2, Rx=.2, Ry=-.8, Rz=.1, uL=0, wo=.2, wl=-.2),
    K(.55, nz=.45, Lx=.3, Lz=.04, cy=.1, Rz=.3), K(.74, pz=-.14, nz=-.1, nx=.5, Lz=.4, cy=0, Rz=.05), X(.9, py=.12, sx=.02, nx=.05, nz=.3, Ly=-.4, Ry=-.36), K(1.35)]

CHERUB = dict(
    stance=C,
    # Somebody up there has its strings, and keeps forgetting which is which.
    idle=dict(seconds=6, loop=True, keys=[
        K(0), K(.95), X(1.08, Ly=-.02, Lx=.56, Lw=1.2, uL=.1, cz=-.07), K(1.3, Ly=.02), X(1.55, Ly=-.66, Lw=.2, uL=0, cz=.02), K(1.72, Ly=-.44, Lw=.9), K(1.95, Ly=-.52, Lw=.65, cz=0),
        K(2.45, nz=.27), X(2.57, nz=-.48, nx=.1), K(2.8, nz=-.44), K(3.55, nz=-.46), X(3.68, Ry=.02, Rx=.46, Rw=.9, uR=.1, cz=.08, nz=-.5), K(3.95, Ry=.05), X(4.2, Ry=-.62, Rw=.1, uR=0, cz=-.02), K(4.38, Ry=-.4, Rw=.5), K(4.6, Ry=-.47, cz=0),
        K(4.8, nz=-.4), X(4.95, nz=.32, nx=.26), K(5.2, nz=.22), K(6)],
        waves=[("py", .06, 3, 0), ("px", .05, 2, .1), ("hz", .06, 2, .35), ("cz", -.03, 2, .2), ("sx", .03, 3, .15), ("Lz", .05, 2, .1), ("Rz", .05, 2, .35), ("hy", .08, 1, 0), ("wl", .05, 3, .2), ("wo", .08, 2, 0)]),
    fwd=dict(seconds=1.7, loop=True, stance={**C, **dict(hx=.34, sx=.14, cx=.04, nx=.02, nz=-.2, Lx=.12, Ly=-.06, Lz=.92, Le=1, Lw=.9, Lf=.15, Rx=.1, Ry=-.1, Rz=.8, Rw=.7, wo=-.35, wl=.1, fan=-.5)},
             waves=[("py", .07, 2, 0), ("Ly", .09, 2, .1), ("Ry", .09, 2, .6), ("hz", .08, 1, 0), ("cz", -.06, 1, .1), ("nz", .12, 1, .3), ("Lw", .25, 2, .3), ("Rw", .2, 2, .8), ("wo", .1, 2, 0), ("hy", .06, 1, .4)]),
    back=dict(seconds=1.7, loop=True, stance={**C, **dict(hx=-.2, sx=.04, nx=.18, nz=.34, Lx=-.24, Ly=-.2, Lz=.56, Lw=-.4, Lf=.7, Rx=-.28, Ry=-.22, Rz=.52, uL=.05, uR=.05, wo=.3, fan=.3)},
              waves=[("py", .06, 2, 0), ("hz", .07, 1, 0), ("Ly", .03, 3, .1), ("Ry", .03, 3, .6), ("nz", .06, 2, .3), ("wo", .1, 2, 0)]),
    left=dict(seconds=1.7, loop=True, stance={**C, **dict(hz=-.24, cz=.02, nz=.34, Lx=.02, Ly=-.88, Lz=.26, Le=.7, Rx=.62, Ry=-.42, Rz=.08, Rw=.9, wo=.1)},
              waves=[("py", .06, 2, 0), ("hz", .06, 1, 0), ("Lx", .08, 1, .2), ("Ry", .07, 2, .4), ("nz", .08, 1, .4), ("Rw", .2, 2, 0), ("wo", .08, 2, 0)]),
    right=dict(seconds=1.7, loop=True, stance={**C, **dict(hz=.24, cz=-.02, nz=-.34, Lx=.74, Ly=-.44, Lz=.08, Lw=1.1, Rx=.02, Ry=-.78, Rz=.2, Re=.7, wo=.1)},
               waves=[("py", .06, 2, 0), ("hz", .06, 1, 0), ("Rx", .08, 1, .2), ("Ly", .07, 2, .4), ("nz", .08, 1, .4), ("Lw", .2, 2, 0), ("wo", .08, 2, 0)]),
    guard=dict(seconds=1.1, loop=True, stance=C_HIDE, waves=[("py", .025, 2, 0), ("sx", .02, 3, .2), ("Ly", .015, 4, 0), ("Ry", .015, 4, .5), ("nz", .06, 1, .4), ("wo", .05, 1, 0)]),
    # The strings go slack. Then they do not.
    notice=dict(seconds=1.9, keys=[K(0), K(.2, **C_LIMP), K(.34, py=-.2, nx=.78), K(.62, **{**C_LIMP, "nz": .36}), X(.72, **C_SNAP), K(.82, Ly=.08, Ry=.06, Lw=.6), K(.95, Ly=.24, Ry=.2, Lw=1.2, nz=-.55),
                                      K(1.2, pz=.16, nz=.45, nx=-.05, sx=0, Lx=.6, Ly=-.1, Rx=.5, Ry=-.1, uL=.03, uR=.03, wl=.1), K(1.45, nz=.4, pz=.1), K(1.9)]),
    # Peekaboo.
    habit1=dict(seconds=3.4, keys=[
        K(0), K(.5, Lx=-.34, Ly=.1, Lz=.36, Le=.5, Lw=-.7, Lf=.3, Rx=-.38, Ry=.1, Rz=.36, Re=.5, Rw=-.4, nx=.36, nz=.05, sx=.24, uL=.05, uR=.05, wo=.5), K(.95, nz=.2, cz=.05), K(1.3, nz=-.1, cz=-.05, py=-.06),
        X(1.42, Lx=.36, Ly=.16, Lz=.6, Lw=1, Lf=0, Rx=.32, Ry=.16, Rz=.52, Rw=.8, nx=-.1, nz=-.55, sx=-.06, cx=-.06, py=.14, pz=.18, wo=-.3, wl=.4, fan=1.2), K(1.62, nz=-.48, Ly=.1, Ry=.1), K(2.1, nz=-.58, pz=.2),
        K(2.4, Lx=.5, Ly=-.62, Lz=.2, Lw=.4, Rx=.4, Ry=-.6, nz=.3, nx=.24, pz=0, py=0, uL=0, uR=0, wl=0), K(2.65, Ly=-.44, Ry=-.42, Lw=.8), K(3.4)]),
    # Waves at whoever is watching, from the wrist, for a bit too long.
    habit2=dict(seconds=3.6, keys=[
        K(0), X(.24, Lx=.46, Ly=.66, Lz=.24, Le=1.2, Lw=.2, Lf=0, uL=.09, nz=.5, nx=.02, sx=.04, cz=-.08), K(.5, Lv=.9, Lx=.58), K(.74, Lv=-.7, Lx=.4), K(.98, Lv=.9, Lx=.58, nz=.46), K(1.22, Lv=-.7, Lx=.4), K(1.46, Lv=.9, Lx=.58, nz=.54), K(1.7, Lv=-.4, Lx=.46),
        K(2.1, Lv=0, nz=.5), X(2.22, nz=-.2), K(2.45, nz=-.15), X(2.56, Ly=-.7, Lx=.4, Lz=.2, Lw=.3, uL=0, cz=.03, nz=.3), K(2.74, Ly=-.4, Lw=1, cz=0), K(2.95, Ly=-.54, Lw=.6), K(3.6)]),
    quick1=dict(seconds=1.2, keys=[K(0), K(.2, **{**C_LIMP, "py": -.14}), K(.4, nx=.75), X(.5, **{**C_SNAP, "py": .14, "Ly": -.1, "Ry": -.1}), K(.66, Ly=-.3, Ry=-.3, nz=.1), K(1.2)]),
    quick2=dict(seconds=1.3, keys=[K(0), X(.1, nz=-.4), K(.26), X(.34, nz=.5), K(.5), X(.58, nz=-.45, nx=.05), K(.8, nz=-.4), X(.9, nz=.2, nx=.2), K(1.3)]),
    windA=dict(seconds=1, scrub=True, keys=[K(0), K(.18, **{**C_LIMP, "py": -.12, "nx": .4}), K(.64, **C_OVER), X(1, **{**C_OVER, "sx": -.28, "Lz": -.16, "Rz": -.12, "py": .24})]),
    releaseA=dict(seconds=1.3, weight=heft("cherub", "windA", .5, .08, 1.3, slack=.3, sag=.35), keys=[
        X(0, **{**C_OVER, "sx": -.28, "Lz": -.16, "Rz": -.12, "py": .24}),
        X(.08, py=.02, pz=.24, hx=.22, sx=.3, cx=.2, nx=0, nz=.2, Lx=-.12, Ly=-.12, Lz=.95, Le=.9, Lw=.8, Lf=0, Rx=-.16, Ry=-.12, Rz=.8, Re=.9, Rw=.6, uL=.02, uR=.02, wo=-.6, wl=-.1, wc=-.2, fan=0),
        K(.2, sx=.42, Ly=-.6, Lz=.7, Ry=-.5, Rz=.6, nx=.4), K(.36, Ly=-.9, Lz=.1, Lx=.1, Lw=.3, Ry=-.78, Rz=.06, Rx=.1, Rw=.1, sx=.36, wo=0, wl=.2), K(.54, Lz=.5, Ly=-.74, Rz=.42, Ry=-.66, pz=.06, nz=-.2), K(.74, Lz=.1, Ly=-.7, Rz=.1, sx=.22), K(1.3)]),
    windB=dict(seconds=1, scrub=True, keys=[K(0), K(.2, Lx=.3, Ly=-.7, Lz=.55, cy=-.16, nz=-.1), K(.42, Lx=.4, Ly=-.62, Lz=-.6), K(.72, **C_MILL), X(1, **{**C_MILL, "cy": .5, "Lz": -.46, "py": .18})]),
    releaseB=dict(seconds=1.3, weight=heft("cherub", "windB", .5, .1, 1.3, slack=.3, sag=.4), keys=[
        X(0, **{**C_MILL, "cy": .5, "Lz": -.46, "py": .18}), X(.06, Lx=.3, Ly=.8, Lz=.45, cy=.1),
        X(.11, py=-.04, pz=.2, hx=.18, hy=-.1, sx=.26, sy=-.05, cy=-.22, cz=.1, nx=0, nz=-.4, Lx=0, Ly=-.1, Lz=.96, Lw=.7, Lf=0, uL=.02, Rx=.6, Ry=-.2, Rz=-.2, Rw=1, wo=-.45, wl=-.1, fan=.2),
        K(.24, Lx=-.4, Ly=-.7, Lz=.44, cy=-.36, hy=-.14), K(.42, Lx=-.1, Ly=-.9, Lz=.1, cy=-.2, hy=-.05, sx=.3, nz=.35, Rx=.3, Ry=-.7, Rz=.1), K(.62, Lx=.4, Ly=-.8, Lz=.3, cy=.08, pz=.05), K(.84, Lx=.26, Ly=-.6, Lz=.16, cy=0), K(1.3)]),
    channel=dict(seconds=2.4, loop=True, stance={**C, **C_PULL}, waves=[
        ("py", .05, 2, 0), ("Ly", .08, 3, 0), ("Ry", .08, 3, .45), ("Lx", .06, 2, .2), ("Rx", .05, 2, .6), ("Lz", .05, 5, .1), ("Rz", .05, 5, .4), ("sz", .06, 2, .1), ("cy", .08, 1, 0), ("nz", .14, 2, .3), ("nx", .06, 3, 0),
        ("Lv", .2, 3, .2), ("Lf", .12, 4, 0), ("wl", .1, 2, 0), ("wc", .25, 1, 0), ("hz", .05, 1, .4)]),
    channelEnd=dict(seconds=1.6, weight=heft("cherub", None, 0, .14, 1.6, slack=.25, sag=.2, drop=.25), keys=[X(0, **C_PULL), X(.1, pz=-.2, sx=-.3, nx=-.4, Lx=.82, Ly=.4, Lz=.1, Rx=.7, Ry=.34, Rz=.1, Lw=.8), K(.34, **C_LIMP), K(.52, Lz=.05, Rz=.02, py=-.2), K(.7, Lz=.36, Rz=.3, nx=.75, nz=-.1), K(.95, nx=.7, sx=.36), X(1.06, nx=.12, nz=.4, sx=.1, py=.05, Ly=-.56, Ry=-.5), K(1.6)]),
    charge=dict(seconds=1, scrub=True, keys=[K(0), K(.14, py=.06, sx=0, Lx=.6, Rx=.5), K(.7, **C_CURL), X(1, **{**C_CURL, "sx": .56, "py": -.28})]),
    burst=dict(seconds=1.5, weight=heft("cherub", None, 0, .2, 1.5, slack=.25, sag=.25, drop=.2), keys=[
        X(0, **{**C_CURL, "sx": .56, "py": -.28}), X(.07, **{**C_SNAP, "py": .38, "sx": -.32, "nz": 0, "nx": -.34, "Lx": .9, "Ly": .24, "Rx": .76, "Ry": .2, "Lw": 0, "wl": .9, "wo": -.4}), K(.24, py=.42, Lx=.92, Ly=.14, Rx=.78, Ry=.1, wl=.6),
        K(.5, **{**C_LIMP, "py": -.12}), K(.7, Lz=.06, Rz=.04, nx=.7), K(.88, Lz=.36, Rz=.3, nz=-.2), X(1.02, nx=.15, nz=.35, sx=.12, py=.04, Ly=-.6, Ry=-.52), K(1.5)]),
    # The hand that worked its strings lets go. It drops like a doll, then finds itself alone in the open and rolls up as small as it can.
    cut=dict(seconds=1.2, keys=[
        X(0), X(.05, **{**C_SNAP, "py": .2, "nz": .1, "nx": -.35, "Ly": .5, "Ry": .46}), K(.13, Ly=.44, Ry=.4), X(.28, **{**C_LIMP, "py": -.42, "Lx": .16, "Rx": .14}), K(.38, py=-.32, Ly=-.84, Ry=-.72, nx=.7), K(.5, py=-.4, Ly=-.94, Ry=-.8, nx=.88, nz=.42),
        X(.62, nx=.1, nz=-.45, py=-.3), K(.74, nz=.4, nx=.15), X(.92, **C_BALL), K(1.2, **C_BALL)], ends_open=True),
    adrift=dict(seconds=1.8, loop=True, stance=C_BALL, waves=[
        ("py", .035, 1, 0), ("sx", .02, 9, 0), ("Ly", .014, 9, .2), ("Ry", .014, 9, .7), ("nz", .05, 1, .3), ("nx", .05, 1, .1), ("hy", .16, 1, 0), ("hz", .06, 1, .3), ("wo", .04, 9, .4), ("wl", .05, 1, .2)]),
    # A look over its hands, and the strings are taut again.
    regain=dict(seconds=1.15, keys=[X(0, **C_BALL), K(.3, nx=.1, Ly=-.2, Ry=-.18, py=-.3, sx=.36), X(.42, nz=.4), X(.54, **{**C_SNAP, "py": .16}), K(.72, Ly=.05, Ry=.04, nz=-.4), K(1.15)]),
    reelL=dict(seconds=1.35, keys=C_REEL), reelR=dict(seconds=1.35, keys=mirror(C_REEL)),
    enter=dict(seconds=2.2, keys=[
        X(0, **C_CURL), K(.5, nx=.7), X(.72, **{**C_LIMP, "py": -.2, "Lx": .4, "Ly": -.84, "Rx": .36, "Ry": -.7, "wl": .6}), K(.86, py=-.02, Ly=-.6, Ry=-.5), K(1.04, py=-.16, Ly=-.86, Ry=-.74, nx=.8), K(1.2, Ly=-.84),
        X(1.32, **{**C_SNAP, "py": .16, "nz": .5}), K(1.55, Ly=.05, Ry=.05, nz=.44), K(1.75, Ly=-.62, Ry=-.56, uL=0, uR=0, Lw=.4), K(2.2)]),
)
MOVES = {"Siege Drone": WARDEN, "Blink Seraph": SERAPH, "Null Cherub": CHERUB}
KIND = {"Siege Drone": "warden", "Blink Seraph": "seraph", "Null Cherub": "cherub"}
