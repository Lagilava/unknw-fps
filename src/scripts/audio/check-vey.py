"""Checks every line act-vey.py records and builds the game's files.

  python src/scripts/audio/check-vey.py score <dir>           scores the takes: scores.json
  python src/scripts/audio/check-vey.py build <dir>           the best take of each into assets/audio/vo/vey_*.ogg

A take is scored by what a speech recogniser hears (acc), a predicted listener's rating out of five (mos), the pitch,
how much the voice print is the chosen man's (same), how much of it rings rather than rasps (clear), and whether it sounds like somebody talking: how far the pitch
travels in semitones (melody), how unevenly the words fall (tempo), how fast they go (rate, syllables a second) and the
longest silence inside (gap). A stiff voice is flat, even and slow. `build` marks with !! what needs a look.
Needs `pip install faster-whisper distillmos transformers pedalboard`.
"""
import difflib
import importlib
import json
import re
import sys
from pathlib import Path

import numpy as np
import soundfile as sf
from scipy.signal import resample_poly

from spoken import spoken

acting = importlib.import_module("act-vey")
OUT = Path(__file__).resolve().parents[3] / "assets/audio/vo"
RATE = 24000


def heard(path):
    x, rate = sf.read(path)
    return x if rate == RATE else resample_poly(x, RATE, rate)


def british(words):
    """The recogniser spells the American way."""
    for theirs, ours in (("alright", "all right"), ("honor", "honour"), ("television", "TV")): words = re.sub(rf"\b{theirs}\b", ours, words, flags=re.I)
    return words


def tone(y):
    """The pitch of every ringing moment at 16 kHz, and how much of the speech rings: a hoarse take has little that does."""
    n, window = 800, np.hanning(800)
    lag = lambda w: np.fft.irfft(np.abs(np.fft.rfft(w, 2048)) ** 2)[:n]
    if len(y) < n: return np.zeros(0), 0
    frames = np.lib.stride_tricks.sliding_window_view(y, n)[::160]
    loud = np.sqrt((frames ** 2).mean(1))
    own, found = lag(window) / lag(window)[0] + 1e-3, []
    for w in frames[loud > .2 * loud.max()]:
        a = lag((w - w.mean()) * window)
        a = a / (a[0] + 1e-9) / own
        k = 40 + int(a[40:267].argmax())
        found.append((16000 / k, a[k]))
    found = np.array(found)
    rings = found[:, 1] > .6
    return found[rings, 0], float(rings.mean())


def ear():
    """What is needed to judge a recording: a function from its samples to its scores."""
    import distillmos
    import torch
    from faster_whisper import WhisperModel
    from transformers import AutoFeatureExtractor, WavLMForXVector

    ears = WhisperModel("Systran/faster-whisper-small.en", device="cpu", compute_type="int8", cpu_threads=4)
    listener = distillmos.ConvTransformerSQAModel().eval()
    features = AutoFeatureExtractor.from_pretrained("microsoft/wavlm-base-plus-sv")
    print_of = WavLMForXVector.from_pretrained("microsoft/wavlm-base-plus-sv").eval()

    def judge(x, text):
        y = resample_poly(x, 2, 3).astype(np.float32)
        words = [w for s in ears.transcribe(y, word_timestamps=True, beam_size=1, condition_on_previous_text=False)[0] for w in s.words]
        f0, clear = tone(y)
        steps = 12 * np.log2(f0 / np.median(f0)) if len(f0) else np.zeros(1)
        with torch.no_grad():
            mos = float(listener(torch.tensor(y)[None]))
            emb = torch.nn.functional.normalize(print_of(**features(y, sampling_rate=16000, return_tensors="pt")).embeddings, dim=-1)[0]
        beats = lambda w: max(1, len(re.findall(r"[aeiouy]+", w.lower())))
        pace = [beats(w.word) / max(.06, w.end - w.start) for w in words] or [1]
        gaps = [b.start - a.end for a, b in zip(words, words[1:])] or [0]
        talking = max(.1, words[-1].end - words[0].start) if words else 1
        said = "".join(w.word for w in words).strip()
        return dict(acc=round(difflib.SequenceMatcher(None, spoken(british(text)), spoken(british(said)), autojunk=False).ratio(), 2), mos=round(mos, 2),
            pitch=round(float(np.median(f0))) if len(f0) else 0, clear=round(clear, 2), melody=round(float(np.percentile(steps, 90) - np.percentile(steps, 10)), 1),
            tempo=round(float(np.std(np.log(pace))), 2), rate=round(float(sum(beats(w.word) for w in words) / talking), 1), gap=round(float(max(gaps)), 2),
            heard=said, emb=emb.tolist()), words
    return judge


def score(folder):
    judge, store = ear(), folder / "scores.json"
    scores = json.loads(store.read_text()) if store.exists() else {}
    him = np.array(judge(heard(folder / "vey.wav"), "")[0]["emb"])
    for path in sorted(folder.glob("vey_*.*.wav")):
        name = path.name.split(".")[0]
        if path.name in scores: continue
        x = heard(path)
        s, _ = judge(x, acting.named()[name])
        s["same"] = round(float(np.dot(s.pop("emb"), him)), 3)
        scores[path.name] = dict(s, file=path.name, line=name, seconds=round(len(x) / RATE, 1))
        store.write_text(json.dumps(scores))
        print(path.name, {k: v for k, v in s.items() if k != "heard" or s["acc"] < 1}, flush=True)


def pick(folder):
    """The best take of every line."""
    best = {}
    for s in json.loads((folder / "scores.json").read_text()).values():
        him = s["same"] * 8 - max(0, s["pitch"] - 145) / 22 - max(0, .7 - s["clear"]) * 3  # high is not him, and nor is hoarse
        alive = min(s["melody"], 13) * .1 + min(s["tempo"], .6) - max(0, s["gap"] - .8) * 3 - max(0, 3.6 - s["rate"]) * .6 - max(0, s["rate"] - 6.5) * .6
        s["worth"] = s["acc"] * 6 + s["mos"] * .5 + him + alive
        if s["worth"] > best.get(s["line"], {"worth": -1})["worth"]: best[s["line"]] = s
    return best


def build(folder):
    import pedalboard as pb
    from audiolib import SR, convolve, fx, level, mix, room, save

    best, every = pick(folder), acting.named()
    for name, text in every.items():
        s = best.get(name)
        if not s: print(name, "!! never heard"); continue
        x = heard(folder / s["file"])
        loud = np.flatnonzero(np.abs(x) > .012 * np.abs(x).max())
        x = x[max(0, loud[0] - RATE // 40):loud[-1] + RATE // 10].copy()
        k = RATE // 80
        x[:k] *= np.linspace(0, 1, k); x[-k * 3:] *= np.linspace(1, 0, k * 3)
        y = np.repeat(resample_poly(x, SR, RATE).astype(np.float32)[:, None], 2, 1)
        # A good microphone, close, then the studio's loudspeakers: every word stays clear and the room answers a little.
        y = fx(y, pb.HighpassFilter(95), pb.PeakFilter(260, -2, .9), pb.PeakFilter(3000, 2.5, .8), pb.Compressor(-24, 3, 5, 110), pb.LowpassFilter(9500))
        slap = np.concatenate([np.zeros((int(.062 * SR), 2), np.float32), y])
        y = mix((y, 0), (fx(slap, pb.HighpassFilter(500), pb.LowpassFilter(3200)), -17), (convolve(fx(y, pb.HighpassFilter(300)), room("hall"), -23, None, .8), 0))
        save(OUT / f"{name}.ogg", level(y, -15), 1, 3)
        flag = "!!" if s["acc"] < .95 or s["same"] < .85 or s["pitch"] > 185 else ""
        print(f"{name:18} {s['file']:18} {len(x) / RATE:.1f}s acc {s['acc']} mos {s['mos']} pitch {s['pitch']} melody {s['melody']} rate {s['rate']} gap {s['gap']} clear {s['clear']} same {s['same']} {flag} {s['heard'] if s['acc'] < 1 else ''}")


if __name__ == "__main__":
    {"score": score, "build": build}[sys.argv[1]](Path(sys.argv[2]))
