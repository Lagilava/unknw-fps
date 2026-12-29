"""Turns the renders of build-story-shots.py into the pictures the story stage films: assets/textures/story/<shot>.webp.
No grade here: light is stored the way story_stage.ts passes it about, sqrt(light / 3), and FILM develops it with the rest.
    python3 src/scripts/print-story-shots.py /tmp/story"""
import json, re, sys
from pathlib import Path
import bpy
import numpy as np
from PIL import Image

WORK, OUT = Path(sys.argv[1]), Path(__file__).resolve().parents[2] / "assets/textures/story"
# How bright each one is printed: the stage exposes them all alike, and its grade crushes what is too dark.
EXPOSURE = dict(corridor=1.3, table=1, sunday=1, gone=1, bus=1, phone=1, studio=.4, frozen=1, library=2.2, kerb=1, lights=.8, drawer=1, shoes=3, empty=1, supper=1,
                crowd=1, crowd_off=1, calendar=1, answer=1, ringing=1, plates=1, alone=1)
# And how much light falls on the people, on average: the grade is hard, and a face has to be read. A little more than there was, within reason.
def lift(name, light):
    there = max(1e-3, sum(light[:3]) / 3); return min(max(there * 1.8, .34), .72) / there * LIFT.get(name, 1)
LIFT = dict(party=.45, birthday=.7, lastbus=1.4, stopface=.5, ready=.6, host=1.5, doormat=.5, lockup=.55, kerb=.8, topdeck=.8)

OUT.mkdir(parents=True, exist_ok=True)
PLATES = Path(__file__).resolve().parents[1] / "modules/story_plates.ts"
HEAD = """// Written by scripts/print-story-shots.py. The cutaways that have people in them: the camera each was rendered with, and for
// everybody in it where their head is, what they do at the start, and the light there (spherical harmonics, nine colours).
// What happens after that is `parts` in SHOTS (story_stage.ts).
import type { Plate } from "./story_people";
"""
kept = dict(re.findall(r"^  (\w+): (\{.*\}),$", PLATES.read_text(), re.M)) if PLATES.exists() else {}
def read(file):
    image = bpy.data.images.load(str(file)); w, h = image.size
    pixels = np.empty(w * h * 4, np.float32); image.pixels.foreach_get(pixels); return pixels.reshape(h, w, 4)[::-1, :, :3]
for name in sorted(p.stem for p in WORK.glob("*.exr") if p.stem != "probe" and not p.stem.endswith("-far")):
    light = read(WORK / f"{name}.exr"); exposure = EXPOSURE.get(name) or float(np.clip(.055 / np.median(light), .4, 3)); light = light * exposure
    stored = (np.sqrt(np.clip(light / 3, 0, 1)) * 255 + .5).astype(np.uint8); film = OUT / f"{name}.webp"
    if (WORK / f"{name}.json").exists():  # people: how far off everything is goes into the alpha
        far = read(WORK / f"{name}-far.exr")[..., 0]; far = np.where(far < .02, 60, far)  # the night sky is nowhere
        alpha = np.clip((1 - np.log(np.clip(far, .2, 60) / .2) / np.log(300)) * 255 + .5, 1, 255).astype(np.uint8)
        Image.fromarray(np.dstack([stored, alpha])).save(film, quality=88, method=6, exact=True, alpha_quality=100)
        note = json.loads((WORK / f"{name}.json").read_text()); short = lambda v: [round(x, 4) for x in v]
        people = [{"who": p["who"], "head": short(p["head"]), "turn": round(p["turn"], 3), "move": p["move"], "from": p["from_"], "look": p["look"], **{k: v for k, v in p.items() if k not in ("who", "head", "turn", "move", "from_", "look", "light") and v is not None}, "light": [round(v * exposure * lift(name, [u * exposure for u in p["light"]]), 3) for v in p["light"]]} for p in note["people"]]
        kept[name] = json.dumps({"at": short(note["at"]), "turn": short(note["turn"]), "fov": round(note["fov"], 3), "people": people})
    else:
        kept.pop(name, None); Image.fromarray(stored).save(film, quality=88, method=6)
    print(name, "exposure", round(exposure, 2), film.stat().st_size // 1024, "KB", "middle", round(float(np.median(light)), 3), "bright", round(float(np.percentile(light, 98)), 2))
PLATES.write_text(HEAD + "export const PLATES = {\n" + "".join(f"  {k}: {v},\n" for k, v in sorted(kept.items())) + "} as unknown as Record<string, Plate>;\n")
