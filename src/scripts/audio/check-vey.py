"""Chooses Lucan Vey, checks every line act-vey.py records, and builds the game's files.

  python src/scripts/audio/check-vey.py audition <dir>        scores the auditions, and where each mood is in them
  python src/scripts/audio/check-vey.py choose <dir> <seed>   makes one of them him: vey.wav and vey.json
  python src/scripts/audio/check-vey.py score <dir>           scores the lines: scores.json
  python src/scripts/audio/check-vey.py build <dir>           the best take of each into assets/audio/vo/vey_*.ogg

A take is scored by what a speech recogniser hears (acc), a predicted listener's rating out of five (mos), the pitch and
how far it travels in semitones (melody), and how much the voice print is the chosen man's (same). `build` marks with !!
what needs a look. Needs `pip install faster-whisper distillmos transformers librosa pedalboard`.
"""
import difflib
import importlib
import json
import sys
from pathlib import Path

import numpy as np
import soundfile as sf
from scipy.signal import resample_poly

from spoken import spoken

acting = importlib.import_module("act-vey")
OUT = Path(__file__).resolve().parents[3] / "assets/audio/vo"
RATE = 24000


def ear():
    """What is needed to judge a recording: a function from its samples to its scores."""
    import distillmos
    import librosa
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
        f0, voiced, _ = librosa.pyin(y, fmin=60, fmax=420, sr=16000, frame_length=1024)
        f0 = f0[voiced & ~np.isnan(f0)]
        steps = 12 * np.log2(f0 / np.median(f0)) if len(f0) else np.zeros(1)
        with torch.no_grad():
            mos = float(listener(torch.tensor(y)[None]))
            emb = torch.nn.functional.normalize(print_of(**features(y, sampling_rate=16000, return_tensors="pt")).embeddings, dim=-1)[0]
        heard = "".join(w.word for w in words).strip()
        return dict(acc=round(difflib.SequenceMatcher(None, spoken(text), spoken(heard), autojunk=False).ratio(), 2), mos=round(mos, 2),
            pitch=round(float(np.median(f0))) if len(f0) else 0, melody=round(float(np.percentile(steps, 90) - np.percentile(steps, 10)), 1),
            heard=heard, emb=emb.tolist()), words
    return judge


def audition(folder):
    judge, found = ear(), {}
    for path in sorted(folder.glob("audition.*.wav")):
        x, _ = sf.read(path)
        whole, words = judge(x, " ".join(acting.AUDITION.values()))
        script = [(w, m) for m, text in acting.AUDITION.items() for w in spoken(text)]
        flat = [(w, k) for k, h in enumerate(words) for w in spoken(h.word)]
        match = difflib.SequenceMatcher(None, [w for w, _ in script], [w for w, _ in flat], autojunk=False)
        ks = {}
        for a, b, size in match.get_matching_blocks():
            for k in range(size): ks.setdefault(script[a + k][1], []).append(flat[b + k][1])
        spans = {m: (max(0, round(words[min(v)].start - .1, 2)), round(words[max(v)].end + .15, 2)) for m, v in ks.items()}
        moods = {m: judge(x[int(a * RATE):int(b * RATE)], acting.AUDITION[m])[0] for m, (a, b) in spans.items()}
        found[path.stem.split(".")[1]] = spans
        print(path.name, f"{len(x) / RATE:.0f}s acc {whole['acc']} mos {whole['mos']} |", " | ".join(
            f"{m} pitch {s['pitch']} melody {s['melody']} mos {s['mos']} same {np.dot(s['emb'], whole['emb']):.2f}" for m, s in moods.items()), flush=True)
    (folder / "auditions.json").write_text(json.dumps(found))


def choose(folder):
    seed = sys.argv[3]
    (folder / "vey.wav").write_bytes((folder / f"audition.{seed}.wav").read_bytes())
    (folder / "vey.json").write_text(json.dumps(json.loads((folder / "auditions.json").read_text())[seed]))


def score(folder):
    judge, store = ear(), folder / "scores.json"
    scores = json.loads(store.read_text()) if store.exists() else {}
    him = np.array(judge(sf.read(folder / "vey.wav")[0], "")[0]["emb"])
    for path in sorted(folder.glob("vey_*.*.wav")):
        name = path.name.split(".")[0]
        if path.name in scores: continue
        x, _ = sf.read(path)
        s, _ = judge(x, acting.named()[name])
        s["same"] = round(float(np.dot(s.pop("emb"), him)), 3)
        scores[path.name] = dict(s, file=path.name, line=name, seconds=round(len(x) / RATE, 1))
        store.write_text(json.dumps(scores))
        print(path.name, {k: v for k, v in s.items() if k != "heard" or s["acc"] < 1}, flush=True)


def pick(folder):
    """The best take of every line."""
    best = {}
    for s in json.loads((folder / "scores.json").read_text()).values():
        s["worth"] = s["acc"] * 6 + s["mos"] * .5 + min(s["melody"], 9) * .06 + s["same"] * 8 - max(0, s["pitch"] - 165) / 40 - (not s["pitch"]) * .6  # high is not him, no pitch at all is a rasp
        if s["worth"] > best.get(s["line"], {"worth": -1})["worth"]: best[s["line"]] = s
    return best


def build(folder):
    import pedalboard as pb
    from audiolib import SR, convolve, fx, level, mix, room, save

    best, every = pick(folder), acting.named()
    for name, text in every.items():
        s = best.get(name)
        if not s: print(name, "!! never heard"); continue
        x, _ = sf.read(folder / s["file"])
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
        print(f"{name:18} {s['file']:18} {len(x) / RATE:.1f}s acc {s['acc']} mos {s['mos']} pitch {s['pitch']} melody {s['melody']} same {s['same']} {flag} {s['heard'] if s['acc'] < 1 else ''}")


if __name__ == "__main__":
    {"audition": audition, "choose": choose, "score": score, "build": build}[sys.argv[1]](Path(sys.argv[2]))
