"""Cuts act-vey.py's recordings into lines, scores every take, keeps the best and builds the game's files.

  python src/scripts/audio/check-vey.py score <takes dir>    finds and scores the lines: <takes dir>/scores.json
  python src/scripts/audio/check-vey.py build <takes dir>    the best take of each into assets/audio/vo/vey_*.ogg

A take is scored by what a speech recogniser hears (acc), a predicted listener's rating out of five (mos), how far the
pitch travels in semitones (melody: a flat reading is under about 4) and how much it sounds like the same man (same).
Needs `pip install faster-whisper distillmos transformers librosa pedalboard`. Look at any line printed with !!.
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


def find(words, lines):
    """Where each line is among the words heard: (first word, last word + 1, likeness)."""
    heard = [" ".join(spoken(w.word)) for w in words]
    script = [(w, i) for i, (_, text) in enumerate(lines) for w in spoken(text)]
    flat = [(w, k) for k, h in enumerate(heard) for w in h.split()]
    match = difflib.SequenceMatcher(None, [w for w, _ in script], [w for w, _ in flat], autojunk=False)
    spans = {}
    for a, b, size in match.get_matching_blocks():
        for k in range(size): spans.setdefault(script[a + k][1], []).append(flat[b + k][1])
    out = {}
    for i, ks in spans.items():
        a, b = min(ks), max(ks) + 1
        # Words that match nothing belong to the line they stand next to, and count against it.
        before = max((max(v) + 1 for j, v in spans.items() if j < i), default=0)
        after = min((min(v) for j, v in spans.items() if j > i), default=len(words))
        while a > before and words[a].start - words[a - 1].end < .3: a -= 1
        while b < after and words[b].start - words[b - 1].end < .3: b += 1
        out[i] = a, b, difflib.SequenceMatcher(None, spoken(lines[i][1]), [w for h in heard[a:b] for w in h.split()], autojunk=False).ratio()
    return out


def score(folder):
    import distillmos
    import librosa
    import torch
    from faster_whisper import WhisperModel
    from transformers import AutoFeatureExtractor, WavLMForXVector

    ears = WhisperModel("Systran/faster-whisper-medium.en", device="cpu", compute_type="int8", cpu_threads=2)
    listener = distillmos.ConvTransformerSQAModel().eval()
    features = AutoFeatureExtractor.from_pretrained("microsoft/wavlm-base-plus-sv")
    print_of = WavLMForXVector.from_pretrained("microsoft/wavlm-base-plus-sv").eval()
    store = folder / "scores.json"
    scores = json.loads(store.read_text()) if store.exists() else {}
    for path in sorted(folder.glob("*.wav")):
        if any(k.startswith(path.name) for k in scores): continue
        lines, (x, _) = acting.script(path.stem.split(".")[0]), sf.read(path)
        y = resample_poly(x, 2, 3).astype(np.float32)
        words = [w for s in ears.transcribe(y, word_timestamps=True, beam_size=5, condition_on_previous_text=False)[0] for w in s.words]
        n = RATE // 100
        e = np.array([np.abs(x[k:k + n]).max() for k in range(0, len(x), n)]); quiet = e.max() * .012
        for i, (a, b, acc) in find(words, lines).items():
            left, right = int(words[a].start * 100), min(int(words[b - 1].end * 100), len(e) - 1)
            floor, roof = int(words[a - 1].end * 100) if a else 0, int(words[b].start * 100) if b < len(words) else len(e) - 1
            while left > floor and e[left] > quiet: left -= 1
            while right < roof and e[right] > quiet: right += 1
            part = y[left * 160:(right + 1) * 160]
            f0, voiced, _ = librosa.pyin(part, fmin=60, fmax=420, sr=16000, frame_length=1024)
            f0 = f0[voiced & ~np.isnan(f0)]
            steps = 12 * np.log2(f0 / np.median(f0)) if len(f0) else np.zeros(1)
            with torch.no_grad():
                mos = float(listener(torch.tensor(part)[None]))
                emb = torch.nn.functional.normalize(print_of(**features(part, sampling_rate=16000, return_tensors="pt")).embeddings, dim=-1)[0]
            scores[f"{path.name}:{lines[i][0]}"] = dict(file=path.name, line=lines[i][0], start=left / 100, end=(right + 1) / 100, acc=round(acc, 2), mos=round(mos, 2),
                pitch=round(float(np.median(f0))) if len(f0) else 0, melody=round(float(np.percentile(steps, 90) - np.percentile(steps, 10)), 1),
                heard="".join(w.word for w in words[a:b]).strip(), emb=emb.tolist())
        print(path.name, len(lines), "lines", flush=True)
        store.write_text(json.dumps(scores))


def pick(folder):
    """The best take of every line."""
    scores = list(json.loads((folder / "scores.json").read_text()).values())
    good = np.array([s["emb"] for s in scores if s["acc"] > .9])
    middle = good.mean(0); middle /= np.linalg.norm(middle)
    middle = good[good @ middle > np.median(good @ middle)].mean(0); middle /= np.linalg.norm(middle)
    best = {}
    for s in scores:
        s["same"] = round(float(np.dot(s["emb"], middle)), 3)
        s["worth"] = s["acc"] * 6 + s["mos"] * .5 + min(s["melody"], 11) * .09 + s["same"] * 4 - max(0, s["pitch"] - 165) / 40  # he is a baritone, however pleased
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
        x = x[int(s["start"] * RATE):int(s["end"] * RATE)].copy()
        k = RATE // 80
        x[:k] *= np.linspace(0, 1, k); x[-k * 3:] *= np.linspace(1, 0, k * 3)
        y = np.repeat(resample_poly(x, SR, RATE).astype(np.float32)[:, None], 2, 1)
        # A good microphone, close, then the studio's loudspeakers: every word stays clear and the room answers a little.
        y = fx(y, pb.HighpassFilter(95), pb.PeakFilter(260, -2, .9), pb.PeakFilter(3000, 2.5, .8), pb.Compressor(-24, 3, 5, 110), pb.LowpassFilter(9500))
        slap = np.concatenate([np.zeros((int(.062 * SR), 2), np.float32), y])
        y = mix((y, 0), (fx(slap, pb.HighpassFilter(500), pb.LowpassFilter(3200)), -17), (convolve(fx(y, pb.HighpassFilter(300)), room("hall"), -23, None, .8), 0))
        save(OUT / f"{name}.ogg", level(y, -15), 1, 3)
        flag = "!!" if s["acc"] < .95 or s["same"] < .85 or s["melody"] < 4 or s["pitch"] > 185 else ""
        print(f"{name:18} {s['file']:18} {s['end'] - s['start']:.1f}s acc {s['acc']} mos {s['mos']} pitch {s['pitch']} melody {s['melody']} same {s['same']} {flag} {s['heard'] if s['acc'] < 1 else ''}")


if __name__ == "__main__":
    {"score": score, "build": build}[sys.argv[1]](Path(sys.argv[2]))
