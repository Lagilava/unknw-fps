"""Finds each line inside act-crew.py's recordings and says how well it was spoken.

  python src/scripts/audio/check-crew.py <takes dir>

Writes <takes dir>/cuts.json: per worker and mood, the best recording of every line as [file, start, end, match],
which build-enemies.py cuts from. Needs `pip install faster-whisper soundfile`. Look at any line it prints with !!.
"""
import difflib
import importlib
import json
import re
import sys
from pathlib import Path

import numpy as np
import soundfile as sf
from faster_whisper import WhisperModel
from scipy.signal import resample_poly

script = importlib.import_module("act-crew").script
plain = lambda s: re.sub(r"[^a-z ]", "", s.lower().replace("-", " ")).strip()


if __name__ == "__main__":
    folder, ears, best = Path(sys.argv[1]), WhisperModel("Systran/faster-whisper-small.en", device="cpu", compute_type="int8", cpu_threads=2), {}
    for path in sorted(folder.glob("*.wav")):
        worker, mood, seed = path.stem.split(".")
        lines, (x, sr) = script(worker, mood), sf.read(path)  # 24 kHz
        words = [w for s in ears.transcribe(resample_poly(x, 2, 3).astype(np.float32), word_timestamps=True, condition_on_previous_text=False)[0] for w in s.words]
        # A line can hold a pause of its own, so the words decide where it starts and stops, not the silences.
        heard = [plain(w.word) for w in words]
        at = 0
        for i, line in enumerate(lines):
            want, found = plain(line), (0, 0, 0)
            size = len(want.split())
            for a in range(at, min(at + 5, len(heard))):
                for b in range(a + 1, min(a + size + 2, len(heard)) + 1):
                    score = difflib.SequenceMatcher(None, want, " ".join(heard[a:b])).ratio()
                    if score > found[0]: found = (score, a, b)
            score, a, b = found
            if not b: continue
            at = b
            n, start, end = sr // 100, words[a].start, words[b - 1].end
            # Grow to the silence on either side.
            e = np.array([np.abs(x[k:k + n]).max() for k in range(0, len(x), n)]); quiet = e.max() * .03
            left, right = int(start * 100), min(int(end * 100), len(e) - 1)
            floor_, roof = int(words[a - 1].end * 100) if a else 0, int(words[b].start * 100) if b < len(words) else len(e) - 1
            # A first word that reaches back over a pause has swallowed the end of the line before.
            hush = [k for k in range(left, int(words[a].end * 100) - 12) if e[k:k + 12].max() < quiet * 1.5]
            if hush: left = floor_ = hush[-1] + 11
            while left > floor_ and e[left] > quiet: left -= 1
            while right < roof and e[right] > quiet: right += 1
            key = f"{worker}.{mood}.{i}"
            if score > best.get(key, (0, 0, 0, -1))[3] + .02: best[key] = (path.name, left / 100, (right + 1) / 100, round(score, 2))
    for key, (name, a, b, score) in sorted(best.items()):
        print(key, name.split(".")[2], f"{a:.2f}-{b:.2f}", score, "!!" if score < .85 or not .25 < b - a < 2.6 else "", flush=True)
    (folder / "cuts.json").write_text(json.dumps(best))
