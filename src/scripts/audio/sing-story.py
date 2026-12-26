"""The two times Juno sings in the story, dry: `python sing-story.py <out folder> <SoulX-Singer repo> <weights folder>`

juno_2 (age 23) sings the first and third lines and stops before the last. juno_9 (age 44) sings the third line
again and then the last one, the only place its words are heard.
"""
import importlib
import sys
from pathlib import Path

import numpy as np
import soundfile as sf
from faster_whisper import WhisperModel

from singer import LYRIC

takes = importlib.import_module("sing-takes")
FIRST = [(1, 62), (1, 65), (1, 69), (3, 71), (3, 69), (2, 64), (3, 65), (6, 62)]
THIRD = [(1, 64), (1, 67), (1, 71), (3, 72), (3, 71), (2, 67), (3, 69), (3, 65), (3, 64), (5, 62)]
LAST = [(2, 65), (3, 64), (1, 60), (3, 64), (2.5, 57), (9, 62)]
BREATH = 2  # eighths


def score(phrases, eighth):
    """[(melody, words)] to notes in seconds, with a breath between phrases."""
    notes, at = [], 0
    for melody, words in phrases:
        for (length, midi), word in zip(melody, words, strict=True):
            notes.append((round(at * eighth, 3), midi, round(length * eighth * .97, 3), word))
            at += length
        at += BREATH
    return notes


if __name__ == "__main__":
    out, repo, weights = map(Path, sys.argv[1:4])
    ears = WhisperModel("Systran/faster-whisper-small.en", device="cpu", compute_type="int8")
    sing = takes.singer_model(repo, weights)
    last_line = "let go the oars you're home".split()
    for name, voice, eighth, phrases in (
        ("juno_2", "juno_23", .27, [(FIRST, LYRIC[0]), (THIRD, LYRIC[2])]),
        ("juno_9", "juno_44", .28, [(THIRD, LYRIC[2]), (LAST, last_line)]),
    ):
        notes = score(phrases, eighth)
        words = [w for *_note, w in notes]
        best = None
        for seed in range(1, 7):
            y = sing(voice, takes.score_of(notes), seed, 32)
            off = [9 if d is None else abs(d) for d in takes.off_pitch(y, notes)]
            missed, heard = takes.misheard(ears, y, words)
            wrong = sum(d > .7 for d in off) + 2 * missed
            print(f"{name} seed {seed}: {wrong} wrong, heard: {heard}", flush=True)
            if best is None or wrong < best[0]:
                best = wrong, y
            if not wrong:
                break
        sf.write(out / f"{name}.wav", takes.finished(best[1], notes) * 1.4, takes.RATE, subtype="PCM_24")
