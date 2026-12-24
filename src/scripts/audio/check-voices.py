"""Listens to recordings of the story lines and scores each one, so weak takes are found before players hear them.

  python src/scripts/audio/check-voices.py <scores.json> <files...>      files are named <line id>.<part>.<take>.wav
                                                                         or <line id>.ogg for a finished line

Per file: how much of the script a speech recogniser hears (acc), predicted listener rating out of five (mos,
DistillMOS), pitch and how far it travels in semitones (melody; a flat reading is under about 4), the emotion
(emotion2vec), and a voice print (emb) to keep one person sounding like one person across takes.
Needs `pip install faster-whisper distillmos transformers funasr librosa`. Runs on a CPU, about 20 s a take.
"""
import difflib
import json
import re
import sys
from pathlib import Path

import distillmos
import librosa
import numpy as np
import torch
from faster_whisper import WhisperModel
from funasr import AutoModel
from huggingface_hub import snapshot_download
from transformers import AutoFeatureExtractor, WavLMForXVector

LINES = json.loads((Path(__file__).resolve().parents[3] / "src/modules/juno_lines.ts").read_text().split("export default ", 1)[1])
# "Ferry" is heard as "fairy" in this accent; the phonemes are right.
SPELLINGS = {"-": " ", "fairy": "ferry", "27": "twenty seven", "forty": "40", "nine": "9", "eight": "8"}


def plain(text):
    text = text.lower()
    for a, b in SPELLINGS.items():
        text = text.replace(a, b)
    return re.sub(r"[^a-z0-9 ]", "", text).split()


def script(path):
    name, *rest = path.name.split(".")
    say = [phrase for phrase, _ in LINES[name]["say"]]
    if "♪" in say:
        k = say.index("♪")
        say = {"0": say[:k], "1": say[k + 1:]}.get(rest[0], say[:k] + say[k + 1:])
    return " ".join(say)


def main(store, files):
    ears = WhisperModel("Systran/faster-whisper-small.en", device="cpu", compute_type="int8")
    listener = distillmos.ConvTransformerSQAModel().eval()
    feeling = AutoModel(model=snapshot_download("emotion2vec/emotion2vec_plus_base"), disable_update=True)
    features = AutoFeatureExtractor.from_pretrained("microsoft/wavlm-base-plus-sv")
    print_of = WavLMForXVector.from_pretrained("microsoft/wavlm-base-plus-sv").eval()
    scores = json.loads(store.read_text()) if store.exists() else {}
    for path in map(Path, files):
        y, _ = librosa.load(path, sr=16000)
        segments, _ = ears.transcribe(y, word_timestamps=True, beam_size=5, condition_on_previous_text=False)
        words = [(w.word.strip(), round(w.start, 2), round(w.end, 2), round(w.probability, 2)) for s in segments for w in s.words]
        heard = " ".join(w[0] for w in words)
        with torch.no_grad():
            mos = float(listener(torch.tensor(y)[None]))
            emb = torch.nn.functional.normalize(print_of(**features(y, sampling_rate=16000, return_tensors="pt")).embeddings, dim=-1)[0]
        f0, voiced, _ = librosa.pyin(y, fmin=65, fmax=600, sr=16000, frame_length=1024)
        f0 = f0[voiced & ~np.isnan(f0)]
        steps = 12 * np.log2(f0 / np.median(f0)) if len(f0) else np.zeros(1)
        told = feeling.generate(str(path), granularity="utterance", extract_embedding=False, disable_pbar=True)[0]
        emo = {label.split("/")[-1]: round(float(p), 2) for label, p in zip(told["labels"], told["scores"]) if p > .05}
        scores[str(path)] = s = dict(
            path=str(path), sec=round(len(y) / 16000, 1), words=words, heard=heard, emo=emo, emb=emb.tolist(), mos=round(mos, 2),
            acc=round(difflib.SequenceMatcher(None, plain(script(path)), plain(heard), autojunk=False).ratio(), 2),
            pitch=round(float(np.median(f0))) if len(f0) else 0, melody=round(float(np.percentile(steps, 90) - np.percentile(steps, 10)), 1))
        print(path.name, s["sec"], "acc", s["acc"], "mos", s["mos"], "pitch", s["pitch"], "melody", s["melody"], emo, "|", heard if s["acc"] < .99 else "", flush=True)
        store.write_text(json.dumps(scores))


if __name__ == "__main__":
    main(Path(sys.argv[1]), sys.argv[2:])
