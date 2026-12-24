"""The two times Juno sings in the story, dry: `python sing-story.py <out folder> <SoulX-Singer repo> <weights folder>`

juno_2 (age 23) hums the opening and stops. juno_9 (age 44) sings the last line, the only place its words are heard.
"""
import importlib
import sys
from pathlib import Path

import numpy as np
import pyworld
import soundfile as sf

takes = importlib.import_module("sing-takes")
RATE = takes.RATE

# (phoneme, eighths, midi); midi 0 is a rest
OPENING = [("en_M", 1, 62), ("en_M", 1, 65), ("en_M", 1, 69), ("en_M", 3, 71), ("en_M", 3, 69), ("en_N-AA1", 2, 64), ("en_M", 3, 65), ("en_M", 4.4, 62)]
LAST_LINE = [("en_L-EH1-T", 2, 65), ("en_G-OW1", 3, 64), ("en_DH-AH0", 1, 60), ("en_AO1-R-Z", 3.6, 64), ("<SP>", .7, 0), ("en_Y-AO1-R", 1.7, 57), ("en_HH-OW1-M", 9, 62)]


def score(line, eighth, tail):
    return [("<SP>", .3, 0, 1)] + [(p, round(d * eighth, 3), m, 2 if m else 1) for p, d, m in line] + [("<SP>", tail, 0, 1)]


def save(path, y, start, end):
    y = y[int(start * RATE):int(end * RATE)].copy()
    fade_in, fade_out = int(.02 * RATE), int(.25 * RATE)
    y[:fade_in] *= np.linspace(0, 1, fade_in)
    y[-fade_out:] *= np.linspace(1, 0, fade_out)
    sf.write(path, y / np.abs(y).max() * .7, RATE, subtype="PCM_24")


if __name__ == "__main__":
    out, repo, weights = map(Path, sys.argv[1:4])
    sing = takes.singer_model(repo, weights)
    save(out / "juno_2.wav", sing("juno_23", score(OPENING, .28, .4), 1, 16), .3, 5.45)
    items = score(LAST_LINE, .29, .5)
    pitch = pyworld.harvest(sing("juno_44", items, 1, 16), RATE, f0_floor=80, f0_ceil=900, frame_period=20)[0]
    # Her voice gives way on "oars": it slips up, drops out for a moment and settles. Then she sings that curve.
    k = int((.3 + 6 * .29) * 50) + 16
    pitch[k:k + 3] *= 2 ** (4 / 12)
    pitch[k + 3:k + 6] = 0
    pitch[k + 6:k + 12] *= 2 ** (np.linspace(-.9, 0, 6) / 12)
    save(out / "juno_9.wav", sing("juno_44", items, 1, 16, pitch), .24, 6.45)
