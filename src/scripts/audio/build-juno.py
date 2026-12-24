"""Renders the story voices (Juno, you, Vey) into assets/audio/vo/<id>.ogg with Kokoro-82M.

  python src/scripts/audio/build-juno.py <dir with kokoro-v1.0.onnx and voices-v1.0.bin>

The words live in modules/juno_lines.ts, which the game shows as the text; this writes each
clip's length back into it. Juno ages: seventeen plus three years for every wave cleared.
"""
import json
import sys
from pathlib import Path

import numpy as np
import pedalboard as pb
import pyworld as pw
from kokoro_onnx import Kokoro
from scipy.signal import resample_poly

import singer
from audiolib import *


def note(name):
    """"D4" to a MIDI number."""
    base = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}[name[0]]
    return base + 12 * (int(name[-1]) + 1) - (1 if "b" in name else 0)

ROOT = Path(__file__).resolve().parents[3]
OUT = ROOT / "assets/audio/vo"
LINES = ROOT / "src/modules/juno_lines.ts"
RATE = 24000
rng = np.random.default_rng(9)


def say(tts, text, blend, speed, lang="en-us"):
    style = sum(tts.get_voice_style(v) * w for v, w in blend.items())
    y, sr = tts.create(text, voice=style, speed=speed, lang=lang)
    assert sr == RATE
    return np.asarray(y, np.float64)


def aged(y, age):
    """The same person at another age: lower, breathier and less steady with the years."""
    old = max(0.0, (age - 45) / 32)
    f0, t = pw.harvest(y, RATE, f0_floor=70, f0_ceil=600, frame_period=5)
    sp, ap = pw.cheaptrick(y, f0, t, RATE), pw.d4c(y, f0, t, RATE)
    shift = 1.07 - .2 * min(1.0, (age - 20) / 50)
    wobble = 1 + old * (.035 * np.sin(2 * np.pi * 5.6 * t) + rng.normal(0, .014, len(t)))
    ap = np.clip(ap + .16 * old, 0, 1)
    out = pw.synthesize(f0 * shift * wobble, np.ascontiguousarray(sp), np.ascontiguousarray(ap), RATE, 5)
    return out * (1 + .09 * old * np.sin(2 * np.pi * 4.3 * np.arange(len(out)) / RATE))


def stereo(y):
    y = resample_poly(y, SR, RATE).astype(np.float32)
    return np.repeat(y[:, None], 2, 1)


def recorded(x):
    """A message left on a phone, played to somebody lying still."""
    x = fx(x, pb.HighpassFilter(200), pb.PeakFilter(1900, 2.5, .8), pb.LowpassFilter(6200), pb.Compressor(-24, 3, 5, 120))
    return mix((x, 0), (convolve(x, room("hall"), -24, None, .9), 0))


def applause(seconds):
    n = round(seconds * SR)
    x = np.zeros((n, 2), np.float32)
    clap = np.exp(-np.arange(round(.012 * SR)) / (.002 * SR))
    for _ in range(int(seconds * 260)):
        at = rng.integers(0, n - len(clap))
        x[at:at + len(clap)] += (rng.standard_normal(len(clap)) * clap * rng.uniform(.2, 1))[:, None] * rng.uniform(.3, 1, 2)
    x = bp(x, 700, 6500)
    env = np.minimum(1, np.arange(n) / (.25 * SR)) * np.minimum(1, (n - np.arange(n)) / (1.2 * SR))
    return level(x * env[:, None].astype(np.float32), -24)


def silence(seconds):
    return np.zeros((round(seconds * SR), 2), np.float32)


def song(folder):
    """The bar she never sang, from the tune in build-score.py, with her own syllables."""
    if not (folder / "syllables.npz").exists():
        singer.speak(folder)
    eighth = .27
    notes = [("F4", 2, "la"), ("E4", 1, "da"), ("C4", 3, "loo"), ("E4", 3, "la"), ("A3", 2, "na"), ("D4", 9, "oo")]
    part, at = [], 0
    for name, length, word in notes:
        part.append((at * eighth, note(name), length * eighth * .96, word))
        at += length
    # The last note cracks: a short jump above it before it settles.
    last = part[-1]
    part[-1:] = [(last[0], last[1], .7, "oo"), (last[0] + .72, last[1] + 5, .09, "oo"), (last[0] + .86, last[1] - 1, last[2] - .86, "oo")]
    x = singer.sing(folder, part, at * eighth + .4, "juno", .45, .4, .05, 1.02, 9)
    return level(x, -15)


if __name__ == "__main__":
    src = Path(sys.argv[1])
    tts = Kokoro(str(src / "kokoro-v1.0.onnx"), str(src / "voices-v1.0.bin"))
    juno, vey, you = {"af_sky": .5, "af_heart": .5}, {"bm_george": .6, "bm_fable": .4}, {"am_puck": .5, "am_michael": .5}
    head, body = LINES.read_text().split("export default ", 1)
    lines = json.loads(body)
    for name, line in lines.items():
        text = line["text"]
        if name.startswith("juno_"):
            age = 17 + 3 * line["wave"]
            speed = 1.04 - .2 * min(1.0, (age - 20) / 55)
            x = recorded(stereo(aged(say(tts, text, juno, speed), age)))
            if "after" in line:
                x = np.concatenate([x, silence(.9), recorded(song(src)), silence(.8), recorded(stereo(aged(say(tts, line["after"], juno, speed), age)))])
        elif name == "gran_22":
            x = recorded(stereo(say(tts, text, {"af_bella": .6, "af_sky": .4}, .9)))
        elif name.startswith("end_"):
            age = 70 if name.endswith("old") else 29
            voice = you if name == "end_ferry" else juno
            y = say(tts, text, voice, .85)
            x = stereo(y if name == "end_ferry" else aged(y, age))
            x = mix((x, 0), (convolve(x, room("hall"), -22, None, .9), 0))
        elif name.startswith("vey_"):
            x = stereo(say(tts, text, vey, 1.02 if name == "vey_welcome" else .96, "en-gb"))
            x = fx(x, pb.HighpassFilter(90), pb.Compressor(-22, 4, 3, 90), pb.HighShelfFilter(4000, 3, .7))
            x = mix((x, 0), (convolve(x, room("hall"), -16, None, .9), 0))
            if name == "vey_welcome":
                x = mix((applause(len(x) / SR + 1.8), 0), (np.concatenate([silence(.8), level(x, -15)]), 0))
        else:  # the recording you left, cut off mid-sentence
            x = recorded(stereo(say(tts, text + ",", you, 1.0)))
            bus = bp(rng.standard_normal((len(x), 2)).astype(np.float32), 50, 260)
            x = mix((level(x, -17), 0), (level(bus, -36), 0))
        x = level(x, -16)
        save(OUT / f"{name}.ogg", x, 1, 4)
        line["seconds"] = round(len(x) / SR, 2)
        print(name, line["seconds"], flush=True)
    LINES.write_text(head + "export default {\n" + ",\n".join(f"  {json.dumps(k)}: {json.dumps(v)}" for k, v in lines.items()) + "\n}\n")
