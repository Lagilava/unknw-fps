"""Animates the three drones in Blender and exports what the game plays.

    python choreography/drones.py            # `pip install bpy==5.3.1`, or run it inside Blender:
    blender --background --factory-startup --python-exit-code 1 --python choreography/drones.py

Writes choreography/Drone-Motion.blend (one action per move, to open and look at) and assets/models/drones/motion.json.gz.
After changing actions by hand in the .blend, export them without rebuilding: add `-- --export`.
The bodies in the .blend come from the game itself: node src/scripts/export-drone-bodies.cjs
"""
import bpy, gzip, json, sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import drone_rig as R
from drone_moves import KIND, MOVES

BLEND, BANK = HERE / "Drone-Motion.blend", HERE.parent / "assets/models/drones/motion.json.gz"
BODIES = HERE / "drone-bodies.json.gz"
EVERY = 2                                                                  # the game keeps 30 frames a second
STILL = 6e-4
GLOW = {"Siege Drone": (.1, .55, 1), "Blink Seraph": (.6, .25, 1), "Null Cherub": (.1, 1, .7)}
PLATE = {"Siege Drone": (.06, .1, .2), "Blink Seraph": (.16, .05, .28), "Null Cherub": (.03, .2, .15)}


def author():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bodies = json.loads(gzip.decompress(BODIES.read_bytes()))
    for index, (name, moves) in enumerate(MOVES.items()):
        palette = [("lacquer", PLATE[name]), ("steel", (.5, .53, .57)), ("alloy", (.12, .11, .11)), ("gold", (.75, .48, .14)), ("crystal", GLOW[name])]
        rig = R.build(name, bodies[KIND[name]], (index - 1) * 3.6, palette)
        for move, m in moves.items():
            if move == "stance":
                continue
            stance = m.get("stance", moves["stance"])
            keys = m.get("keys") or [(0, {}, True), (m["seconds"], {}, True)]
            action = R.write(rig, move, keys, m["seconds"], stance, m.get("waves", ()), m.get("loop", False))
            action["scrub"] = bool(m.get("scrub"))
            if m.get("weight"): action["weight"] = json.dumps(m["weight"])


def weigh(name, wind, release, over, kick, engines, arms, **body):
    """A wind-up and its release on one clock, handed to a body with mass, and cut in two again. The wind-up lasts `over` seconds in the game."""
    from weight import fly
    if not wind: fly(release, kick, engines, arms, **body); R.follow(name, release, False); return None, release
    n = round(over * R.FPS); film = [*R.stretch(wind, n + 1), *release[1:]]
    fly(film, kick and (over + kick[0], kick[1]), engines, arms, **body); R.follow(name, film, False)
    return R.stretch(film[:n+1], len(wind)), film[n:]


def squeeze(values, scale):
    """Whole numbers, each as the step from the last: that is what gzip packs well."""
    out, last = [], 0
    for v in values:
        n = round(v * scale)
        out.append(n - last)
        last = n
    return out


def export():
    scene = bpy.context.scene
    scene.render.fps = R.FPS
    bank = {"version": 1, "fps": R.FPS / EVERY, "kinds": {}}
    for name, kind in KIND.items():
        rig, moves = bpy.data.objects[name], {}
        actions = [a for a in bpy.data.actions if a.name.startswith(name + " | ")]
        films = {a.name.split(" | ")[1]: R.sample(rig, a, a.use_cyclic) for a in actions}
        weighed = set()
        for a in actions:                                                  # these two are one movement, and it is a body that makes it
            if a.get("weight"):
                then, how = a.name.split(" | ")[1], json.loads(a["weight"]); first = how.pop("after")
                wind, films[then] = weigh(name, films.get(first), films[then], **how); weighed.add(then)
                if wind: films[first] = wind; weighed.add(first)
        for action in actions:
            loop = action.use_cyclic
            played = films[action.name.split(" | ")[1]]
            if action.name.split(" | ")[1] not in weighed: R.follow(name, played, loop)
            R.keep(rig, action, played)
            frames = played[::EVERY] if (len(played) - 1) % EVERY == 0 else [*played[::EVERY], played[-1]]
            turns, shifts = {}, {}
            for bone in [*R.SOLID, *(b for b in frames[0]["out"] if b != "fan")]:
                got = [f["out"][bone] if bone in f["out"] else f[bone] for f in frames]
                qs, last = [], None
                for _, q in got:
                    q = q.normalized()
                    q = q if q.w >= 0 else -q
                    qs.append(q)
                if max(abs(c) for q in qs for c in (q.x, q.y, q.z)) > STILL:
                    turns[bone] = [squeeze([getattr(q, axis) for q in qs], 8000) for axis in "xyz"]
                if max(abs(c) for t, _ in got for c in t) > STILL:
                    shifts[bone] = [squeeze([t[axis] for t, _ in got], 4000) for axis in range(3)]
            moves[action.name.split(" | ")[1]] = {
                "seconds": round((len(played) - 1) / R.FPS, 4), "frames": len(frames), "loop": loop, "scrub": bool(action.get("scrub")),
                "turn": turns, "shift": shifts, "fan": squeeze([f["out"]["fan"] for f in frames], 1000)}
        bank["kinds"][kind] = moves
        print(name, len(moves), "moves")
        rig.animation_data.action = bpy.data.actions[name + " | idle"]
    BANK.parent.mkdir(parents=True, exist_ok=True)
    BANK.write_bytes(gzip.compress(json.dumps(bank, separators=(",", ":")).encode(), 9, mtime=0))
    print(BANK, BANK.stat().st_size // 1024, "KB")
    scene.frame_start, scene.frame_end = 0, 288
    scene.frame_set(0)
    bpy.ops.wm.save_as_mainfile(filepath=str(BLEND), compress=True)


if "--export" in sys.argv:
    bpy.ops.wm.open_mainfile(filepath=str(BLEND))
else:
    author()
export()
