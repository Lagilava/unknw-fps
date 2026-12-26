"""Juno singing, for the score and the sound effects.

`sing()` hands back a take that a singing model has already recorded. A line nobody has sung yet is
written down as a request and comes back silent, so a new or changed melody takes three commands:

    python build-score.py <sources> ...      (writes down what is missing)
    python sing-takes.py <sources>/sung <SoulX-Singer repo> <its weights>
    python build-score.py <sources> ...      (now with the voice)

She sings words, or one held vowel. Never give her filler syllables (la, da, na) or a hummed "mm": she was heard
as "ma ma my can mime". And do not go back to stretching spoken syllables onto notes: that sounded like a machine.
"""
import hashlib
import json
from pathlib import Path

import numpy as np

from audiolib import *

# Her song, one list per two-bar phrase. It has a last line, sung once, in the story after wave 9 (sing-story.py).
# The soundtrack never sings that line: there she leaves the words and holds a vowel.
LYRIC = [line.split() for line in (
    "oh who's that row- -ing in the dark",
    "with one more cross- -sing one more mark",
    "it's cold black wa- -ter wind and rain and foam",
)]
# Written syllable to the singing model's phonemes. "~" holds the syllable before it over another note.
PHONEMES = {
    "oo": "UW1", "ah": "AA1", "~": None,
    "oh": "OW1", "who's": "HH-UW1-Z", "that": "DH-AE1-T", "row-": "R-OW1", "-ing": "IH0-NG", "in": "IH0-N", "the": "DH-AH0", "dark": "D-AA1-R-K",
    "with": "W-IH1-DH", "one": "W-AH1-N", "more": "M-AO1-R", "cross-": "K-R-AO1", "-sing": "S-IH0-NG", "mark": "M-AA1-R-K",
    "it's": "IH1-T-S", "cold": "K-OW1-L-D", "black": "B-L-AE1-K", "wa-": "W-AO1", "-ter": "T-ER0", "wind": "W-IH1-N-D", "and": "AE1-N-D",
    "rain": "R-EY1-N", "foam": "F-OW1-M",
    "let": "L-EH1-T", "go": "G-OW1", "oars": "AO1-R-Z", "you're": "Y-AO1-R", "home": "HH-OW1-M",
}
# The crowd in the dark is Juno at every age, never a stranger.
AGES = ("juno_44", "juno_77", "juno_26", "juno_23")


def sing(folder, notes, seconds, voice="juno_23", seed=1):
    """notes: [(start s, midi, length s, a key of PHONEMES)] to a stereo take of `seconds`, dry, peak at .5."""
    assert all(word in PHONEMES for *_note, word in notes), notes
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


def text_of(syllables):
    """What a listener should hear: "row- -ing" is one word, vowels and held notes are none."""
    return " ".join(w for w in syllables if w not in ("oo", "ah", "~")).replace("cross- -sing", "crossing").replace("- -", "")
