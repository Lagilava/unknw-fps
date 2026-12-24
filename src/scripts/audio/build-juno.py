"""Renders the story voices (Juno, you, Vey) and the rooms they are heard in into assets/audio/vo/<id>.ogg with Kokoro-82M.

  python src/scripts/audio/build-juno.py <dir with kokoro-v1.0.onnx and voices-v1.0.bin>

The words live in modules/juno_lines.ts, phrase by phrase with the silences between; this writes
each phrase's timing back into it, which drives the captions and the acting. Juno ages: seventeen plus three years for every wave cleared.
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


def trim(y, floor=.012):
    """Speech with its silent ends cut off, so the pauses are the ones in the script."""
    loud = np.flatnonzero(np.abs(y) > floor * np.abs(y).max())
    a, b = max(0, loud[0] - int(.03 * RATE)), min(len(y), loud[-1] + int(.09 * RATE))
    y = y[a:b].copy()
    k = int(.012 * RATE)
    y[:k] *= np.linspace(0, 1, k); y[-k:] *= np.linspace(1, 0, k)
    return y


def room_tone(seconds, lo, hi, gain, seed):
    r = np.random.default_rng(seed)
    n = round(seconds * SR)
    f = np.fft.rfftfreq(n, 1 / SR)
    # Built in the frequency domain, so the end meets the start and it loops without a click.
    shape = (f > lo) * np.minimum(1, (hi / np.maximum(f, 1)) ** 1.5) / np.maximum(f, 30) ** .5
    x = np.stack([np.fft.irfft(shape * np.exp(2j * np.pi * r.random(len(f))), n) for _ in range(2)], 1)
    return x / np.abs(x).max() * gain


def beds():
    """Room sounds under the scenes, and the hand on the glass."""
    t = np.arange(8 * SR) / SR
    hum = sum(np.sin(2 * np.pi * h * t) * g for h, g in ((100, .010), (200, .006), (300, .002)))[:, None]
    save(OUT / "visit_room.ogg", (room_tone(8, 40, 260, .05, 1) + hum).astype(np.float32), 2, 3)
    engine = sum(np.sin(2 * np.pi * h * t + .6 * np.sin(2 * np.pi * .25 * t)) * g for h, g in ((38, .10), (76, .06), (114, .025)))[:, None]
    rain = room_tone(8, 1800, 6000, .035, 2)
    save(OUT / "visit_bus.ogg", (room_tone(8, 30, 160, .16, 3) + engine + rain).astype(np.float32), 2, 3)
    n = int(.5 * SR); u = np.arange(n) / SR
    thud = np.sin(2 * np.pi * 120 * u * (1 - .4 * u)) * np.exp(-u * 30) * .5
    skin = bp(rng.standard_normal((n, 2)).astype(np.float32), 500, 2600) * (np.exp(-u * 45) * .5)[:, None]
    save(OUT / "visit_touch.ogg", level((thud[:, None] + skin).astype(np.float32), -24), 1, 4)


if __name__ == "__main__":
    src = Path(sys.argv[1])
    tts = Kokoro(str(src / "kokoro-v1.0.onnx"), str(src / "voices-v1.0.bin"))
    juno, vey, you = {"af_sky": .5, "af_heart": .5}, {"bm_george": .6, "bm_fable": .4}, {"am_puck": .5, "am_michael": .5}
    head, body = LINES.read_text().split("export default ", 1)
    lines = json.loads(body)
    beds()
    for name, line in lines.items():
        age = 17 + 3 * line["wave"] if "wave" in line else 70 if name.endswith("old") else 29
        blend, speed, lang = juno, 1.0 - .2 * min(1.0, max(0, age - 20) / 55), "en-us"
        if name.startswith("vey"):
            blend, speed, lang = vey, .98, "en-gb"
        elif name in ("you_ferry", "end_ferry"):
            blend, speed = you, .94
        elif name == "gran_22":
            blend, speed = {"af_bella": .6, "af_sky": .4}, .92
        parts, cues, at = [], [], .15 if name != "vey_welcome" else .9
        parts.append(silence(at))
        for phrase, pause in line["say"]:
            if phrase == "♪":
                x = song(src)
            else:
                y = trim(say(tts, phrase, blend, speed, lang))
                x = level(stereo(aged(y, age) if blend is juno else y), -17)
            cues.append([round(at, 2), round(at + len(x) / SR, 2)])
            parts += [x, silence(pause)]
            at += len(x) / SR + pause
        x = np.concatenate(parts)
        if name.startswith("vey"):
            x = fx(x, pb.HighpassFilter(90), pb.Compressor(-22, 4, 3, 90), pb.HighShelfFilter(4000, 3, .7))
            x = mix((x, 0), (convolve(x, room("hall"), -16, None, .9), 0))
            if name == "vey_welcome":
                x = mix((applause(len(x) / SR + 1.2), 3), (x, 0))
        elif name.startswith("end"):
            x = mix((x, 0), (convolve(x, room("hall"), -24, None, .5), 0))
        elif name == "you_ferry":  # close to the phone, keeping it down
            x = fx(x, pb.HighpassFilter(130), pb.LowpassFilter(7500), pb.Compressor(-24, 3, 5, 120))
        else:  # through a thick pane: the top is dulled, the corridor rings a little
            x = fx(x, pb.HighpassFilter(150), pb.HighShelfFilter(3200, -5, .7), pb.Compressor(-24, 2.5, 8, 140))
            x = mix((x, 0), (convolve(x, room("hall"), -21, None, .9), 0))
        x = limit(x * db(2), -1.0)
        save(OUT / f"{name}.ogg", x, 1, 4)
        line["cues"], line["seconds"] = cues, round(at, 2)
        print(name, line["seconds"], flush=True)
    LINES.write_text(head + "export default {\n" + ",\n".join(f"  {json.dumps(k)}: {json.dumps(v, ensure_ascii=False)}" for k, v in lines.items()) + "\n}\n")
