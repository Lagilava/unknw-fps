"""Juno singing, for the score and the sound effects.

`sing()` hands back a take that a singing model has already recorded. A line nobody has sung yet is
written down as a request and comes back silent, so a new or changed melody takes three commands:

    python build-score.py <sources> ...      (writes down what is missing)
    python sing-takes.py <sources>/sung <SoulX-Singer repo> <its weights>
    python build-score.py <sources> ...      (now with the voice)

Do not go back to stretching spoken syllables onto notes: that is what sounded like a machine.
"""
import hashlib
import json
from pathlib import Path

import numpy as np

from audiolib import *

SYLLABLES = ("la", "da", "loo", "na", "oo", "mm")
# The crowd in the dark is Juno at every age, never a stranger.
AGES = ("juno_44", "juno_77", "juno_26", "juno_23")


def sing(folder, notes, seconds, voice="juno_23", seed=1):
    """notes: [(start s, midi, length s, syllable)] to a stereo take of `seconds`, dry, peak at .5."""
    assert all(word in SYLLABLES for *_note, word in notes), notes
    line = [[round(float(a), 3), int(m), round(float(d), 3), w] for a, m, d, w in notes]
    key = hashlib.sha1(json.dumps([voice, seed, line]).encode()).hexdigest()[:16]
    folder = Path(folder)
    out = np.zeros((round(seconds * SR), 2), np.float32)
    if not (folder / f"{key}.wav").exists():
        folder.mkdir(parents=True, exist_ok=True)
        (folder / f"{key}.json").write_text(json.dumps({"voice": voice, "seed": seed, "notes": line}))
        return out
    x = load(folder / f"{key}.wav")[:len(out)]
    out[:len(x)] = x
    return out
