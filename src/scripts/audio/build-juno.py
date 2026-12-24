"""Cuts the chosen takes of the story voices (Juno, you, Vey) into assets/audio/vo/<id>.ogg, with the rooms they are heard in.

  python src/scripts/audio/build-juno.py <scores.json> <picks.json> <dir with the sung takes>

act-juno.py records the takes, check-voices.py scores them, picks.json names the winners: {"juno_9.0": "path.wav"}.
The words live in modules/juno_lines.ts, phrase by phrase with the silences between; this cuts each take at
its phrases, sets those silences, and writes the timing back, which drives the captions and the acting.
"""
import difflib
import json
import sys
from pathlib import Path

import numpy as np
import pedalboard as pb
import soundfile as sf
from scipy.signal import resample_poly

from audiolib import *
from spoken import spoken

ROOT = Path(__file__).resolve().parents[3]
OUT = ROOT / "assets/audio/vo"
LINES = ROOT / "src/modules/juno_lines.ts"
RATE = 24000
rng = np.random.default_rng(9)


def cut(take, phrases):
    """One take, split where its phrases meet: in the quietest moment between the two words."""
    y, rate = sf.read(take["path"], dtype="float64")
    assert rate == RATE
    script = [(w, i) for i, p in enumerate(phrases) for w in spoken(p)]
    heard = [(w, start, end) for word, start, end, _ in take["words"] for w in spoken(word)]
    match = difflib.SequenceMatcher(None, [w for w, _ in script], [w for w, *_ in heard], autojunk=False)
    first, last = {}, {}
    for a, b, size in match.get_matching_blocks():
        for k in range(size):
            i = script[a + k][1]
            first.setdefault(i, heard[b + k][1])
            last[i] = heard[b + k][2]
    hop = RATE // 100
    loud = np.array([np.sqrt(np.mean(y[i:i + hop * 3] ** 2)) for i in range(0, len(y) - hop * 3, hop)])
    edges = [0]
    for i in range(1, len(phrases)):
        a, b = int((last[i - 1] - .12) * 100), int((first[i] + .12) * 100)
        edges.append((a + int(np.argmin(loud[a:max(b, a + 1)])) + 1) * hop)
    edges.append(len(y))
    return [trim(y[a:b]) for a, b in zip(edges, edges[1:])]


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


def song(folder, name):
    """What she sings on a line: the dry take <folder>/<line id>.wav."""
    y, rate = sf.read(folder / f"{name}.wav", always_2d=True)
    return level(np.repeat(resample_poly(y.mean(1), SR, rate).astype(np.float32)[:, None], 2, 1), -15)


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
    scores, picks = (json.loads(Path(p).read_text()) for p in sys.argv[1:3])
    head, body = LINES.read_text().split("export default ", 1)
    lines = json.loads(body)
    beds()
    for name, line in lines.items():
        words = [phrase for phrase, _ in line["say"]]
        k = words.index("♪") if "♪" in words else None
        halves = [words] if k is None else [words[:k], words[k + 1:]]
        pieces = []
        for part, phrases in enumerate(halves):
            got = cut(scores[picks[f"{name}.{part}"]], phrases)
            # One gain for the whole take: a whisper stays a whisper next to a shout.
            whole = np.concatenate(got)
            gain = 10 ** (-20 / 20) / np.sqrt(np.mean(whole[np.abs(whole) > .02 * np.abs(whole).max()] ** 2))
            pieces += [stereo(p * gain) for p in got]
            if k is not None and part == 0:
                pieces.append(level(song(Path(sys.argv[3]), name), -21))
        parts, cues, at = [], [], {"vey_welcome": .9, "bus_stop": 1.1}.get(name, .15)
        parts.append(silence(at))
        for x, (_, pause) in zip(pieces, line["say"]):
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
        elif name == "bus_stop":  # two chimes and a small tired loudspeaker
            t = np.arange(round(1.3 * SR)) / SR
            chime = sum(np.sin(2 * np.pi * f * np.maximum(t - t0, 0)) * np.exp(-np.maximum(t - t0, 0) * 5) * (t > t0) for f, t0 in ((784, 0), (587, .42)))
            x = mix((x, 0), (np.repeat(chime[:, None], 2, 1).astype(np.float32) * .16, 0))
            x = fx(x, pb.HighpassFilter(380), pb.LowpassFilter(3600), pb.Compressor(-22, 4, 3, 90))
            x = mix((x, -3), (convolve(x, room("hall"), -24, None, .4), -3))
        else:  # through a thick pane: the top is dulled, the corridor rings a little
            x = fx(x, pb.HighpassFilter(150), pb.HighShelfFilter(4500, -2.5, .7), pb.Compressor(-24, 2.5, 8, 140))
            x = mix((x, 0), (convolve(x, room("hall"), -25, None, .9), 0))
        x = limit(x * db(2), -1.0)
        save(OUT / f"{name}.ogg", x, 1, 4)
        line["cues"], line["seconds"] = cues, round(at, 2)
        print(name, line["seconds"], flush=True)
    LINES.write_text(head + "export default {\n" + ",\n".join(f"  {json.dumps(k)}: {json.dumps(v, ensure_ascii=False)}" for k, v in lines.items()) + "\n}\n")
