"""The mystery box's dud: a worn teddy bear in a site helmet, sitting. Faces +z, metres, y up.

    python src/scripts/build-teddy.py          # needs: pip install bpy==5.3.1; then node src/scripts/pack-weapons.mjs assets/world/teddy.glb

`Bear` is the body, `Paw` the arm that waves (built round its shoulder: PAW in three_fps_game.ts) and `Helmet` the hat
(built round the top of the head).
"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from prop_forge import *
ROOT = Path(__file__).resolve().parents[2]
FUR, PALE, DARK, NOSE, PATCH, THREAD, YELLOW, STRAP = 0x7a4a26, 0xb98d5c, 0x4d2d16, 0x1c1512, 0x4c6a7c, 0xd9cdb4, 0xe0a21c, 0x2a2724
def ball(f, c, size, col, puff=.92, seed=0, folds=.006): f.soft(c, size, col, "Fur", puff=puff, levels=2, folds=folds, seed=seed)
bear = Forge(3)
ball(bear, (0, .17, 0), (.30, .34, .25), FUR, .8, 1, .01); ball(bear, (0, .165, .055), (.21, .25, .18), PALE, .85, 2)
ball(bear, (0, .43, .005), (.27, .24, .235), FUR, .88, 3); ball(bear, (0, .395, .105), (.135, .105, .10), PALE, .9, 4)
ball(bear, (0, .425, .152), (.045, .032, .028), NOSE, .9, 5, 0)
bear.tube([(0, .41, .155), (0, .39, .158), (-.022, .374, .15)], .003, NOSE, "Fur"); bear.tube([(0, .39, .158), (.022, .374, .15)], .003, NOSE, "Fur")
for s in (-1, 1):
    ball(bear, (.115 * s, .525, -.005), (.10, .10, .05), FUR, .9, 6 + s); ball(bear, (.115 * s, .523, .015), (.06, .06, .03), PALE, .9, 8 + s)
    with bear.at((.10 * s, .055, .13), rx=-.05, ry=.34 * s): ball(bear, (0, 0, .03), (.125, .115, .26), FUR, .85, 10 + s, .008); ball(bear, (0, .01, .155), (.10, .105, .03), PALE, .9, 12 + s)
ball(bear, (-.175, .20, .03), (.095, .20, .10), FUR, .9, 14)                                       # the arm that hangs
bear.lathe([(.017, 0), (.017, .006), (.008, .010)], NOSE, "Fur", 14, (.052, .455, .112), (.32, .12, 1))      # one button eye
for a in (-1, 1): bear.tube([(-.052 - .016, .455 - .016 * a, .118), (-.052 + .016, .455 + .016 * a, .121)], .0035, THREAD, "Fur")     # the other is gone
with bear.at((.075, .20, .138), ry=.42, rx=-.08):
    bear.plate([(-.035, -.035), (.035, -.03), (.032, .036), (-.03, .034)], .006, PATCH, "Fur", r=.002)
    for i in range(4):
        for x, y, h in ((-.033, -.024 + i * .016, 1), (.033, -.024 + i * .016, 1), (-.024 + i * .016, .035, 0), (-.024 + i * .016, -.033, 0)):
            d = (.007, 0) if h else (0, .007); bear.tube([(x - d[0], y - d[1], .005), (x + d[0], y + d[1], .005)], .0018, THREAD, "Fur", seg=5)
paw = Forge(4); ball(paw, (.03, .085, .01), (.095, .20, .10), FUR, .9, 20); ball(paw, (.035, .155, .045), (.06, .06, .03), PALE, .9, 21)
hat = Forge(5)
hat.lathe([(.158, 0), (.160, .006), (.142, .010), (.138, .035), (.122, .075), (.085, .108), (.035, .122), (.001, .124)], YELLOW, "Enamel", 32)
with hat.at((0, .004, .095), rx=.16): hat.plate([(-.105, -.045), (-.06, .058), (0, .078), (.06, .058), (.105, -.045)], .008, YELLOW, "Enamel", r=.003, rx=1.5708)
for x, h in ((-.045, .104), (0, .121), (.045, .104)): hat.tube([(x, .03, .138 - abs(x) * .3), (x, .082, .102), (x, h, .035), (x, h, -.035), (x, .082, -.102), (x, .03, -.138 + abs(x) * .3)], .009, YELLOW, "Enamel", smooth=3)
hat.plate([(-.03, -.016), (.03, -.016), (.03, .016), (-.03, .016)], .004, 0xe9e4d6, "Enamel", r=.001, at=(0, .052, .137), rx=-.5)
props = {"Bear": bear, "Paw": paw, "Helmet": hat}
for f in props.values(): f.shade(rays=32, far=.3, floor=False)
write(ROOT / "assets/world/teddy.glb", props)
