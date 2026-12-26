"""Records every line that singer.py is waiting for, with SoulX-Singer (Apache 2.0) on the CPU.

`python sing-takes.py <takes folder> <SoulX-Singer repo> <weights folder> [part/of parts]`
About three seconds of work per second of song. Lines with words are checked by a speech recogniser (faster-whisper)
and sung again until they are understood. The voices in `singer-voices/` are Juno's own from the story, an
invented voice that belongs to nobody; never use a recording of a real person here.
"""
import difflib
import json
import sys
import time
from pathlib import Path

import numpy as np
import soundfile as sf

sys.path.insert(0, str(Path(__file__).resolve().parent))
from singer import PHONEMES, text_of
from spoken import spoken

RATE, FRAME = 24000, 480
HERE = Path(__file__).resolve().parent
LOWEST, HIGHEST = 52, 76  # outside this she is sung in the next octave and moved afterwards
SHORTEST = .4  # nobody can sing less; shorter notes are cut from one of these
LEAD, TAIL = .3, .4


def singer_model(repo, weights):
    sys.path.insert(0, str(repo))
    import librosa
    import torch
    from omegaconf import OmegaConf
    from transformers.models.llama.modeling_llama import LlamaSdpaAttention
    import soulxsinger.utils.data_processor as data
    from soulxsinger.models.soulxsinger import SoulXSinger
    data.load_wav = lambda path, rate: torch.tensor(librosa.load(path, sr=rate, mono=True)[0])[None]
    model = SoulXSinger(OmegaConf.load(weights / "config.yaml"))
    model.load_state_dict(torch.load(weights / "model.pt", weights_only=True, map_location="cpu", mmap=True)["state_dict"])
    model.eval()
    model.cfm_decoder.to(torch.bfloat16)  # or every step converts the weights again
    for layer in model.cfm_decoder.modules():
        if type(layer).__name__ == "LlamaAttention":
            layer.__class__ = LlamaSdpaAttention
    vocode = model.vocoder.forward

    def full_precision(x):
        with torch.autocast("cpu", enabled=False):
            return vocode(x.float())
    model.vocoder.forward = full_precision
    process = data.DataProcessor(hop_size=FRAME, sample_rate=RATE, device="cpu",
                                 phoneset_path=str(repo / "soulxsinger/utils/phoneme/phone_set.json"))

    def sing(voice, items, seed, steps=10, pitch=None):
        """items: [(phoneme, seconds, midi, type)]. With `pitch` (Hz per 20 ms) she follows that curve exactly."""
        torch.manual_seed(seed)
        words = {name: " ".join(str(x[i]) for x in items) for i, name in enumerate(("phoneme", "duration", "note_pitch", "note_type"))}
        if pitch is not None:
            words["f0"] = " ".join(f"{v:.1f}" for v in pitch)
        prompt = process.process(json.loads((HERE / f"singer-voices/{voice}.json").read_text()), str(HERE / f"singer-voices/{voice}.ogg"))
        with torch.no_grad(), torch.autocast("cpu", dtype=torch.bfloat16):
            y = model.infer({"prompt": prompt, "target": process.process(words, None)}, n_steps=steps, cfg=3,
                            control="score" if pitch is None else "melody")
        return y.squeeze().float().numpy().astype(np.float64)
    return sing


def score_of(notes):
    """Notes in seconds to the model's score: no overlaps, every gap a rest."""
    items, at, phoneme = [("<SP>", LEAD, 0, 1)], 0, None
    for k, (start, midi, length, word) in enumerate(notes):
        end = min(start + length, notes[k + 1][0]) if k + 1 < len(notes) else start + length
        if k + 1 < len(notes) and notes[k + 1][0] - end < .09:
            end = notes[k + 1][0]  # joined up, as anyone sings
        if start - at > .001:
            items.append(("<SP>", round(start - at, 3), 0, 1))
        phoneme = phoneme if word == "~" else "en_" + PHONEMES[word]
        items.append((phoneme, round(end - start, 3), midi, 3 if word == "~" and items[-1][0] == phoneme else 2))
        at = end
    return items + [("<SP>", TAIL, 0, 1)]


def moved(y, octaves):
    """The same voice `octaves` lower from a bigger body (negative: higher, from a smaller one)."""
    import pyworld as pw
    f0, t = pw.harvest(y, RATE, f0_floor=80, f0_ceil=900)
    sp, ap = pw.cheaptrick(y, f0, t, RATE), pw.d4c(y, f0, t, RATE)
    bins = np.clip(np.arange(sp.shape[1]) * 1.16 ** np.sign(octaves), 0, sp.shape[1] - 1).astype(int)
    return pw.synthesize(f0 / 2.0 ** octaves, sp[:, bins].copy(order="C"), ap[:, bins].copy(order="C"), RATE)


def off_pitch(y, notes):
    """How far each note's middle is from the score, in semitones (None: not voiced)."""
    import pyworld as pw
    f0, _ = pw.harvest(y, RATE, f0_floor=80, f0_ceil=1000, frame_period=20)
    out = []
    for start, midi, length, _word in notes:
        v = f0[int((start + LEAD + .35 * length) * 50):int((start + LEAD + .9 * length) * 50) + 1]
        v = v[v > 0]
        out.append(float(69 + 12 * np.log2(np.median(v) / 440) - midi) if len(v) else None)
    return out


def misheard(ears, y, words):
    """How many of the words a listener would miss."""
    import librosa
    said = spoken(text_of(words))
    parts, _ = ears.transcribe(librosa.resample(y.astype(np.float32), orig_sr=RATE, target_sr=16000), beam_size=5, condition_on_previous_text=False)
    heard = " ".join(part.text for part in parts).replace("rowin'", "rowing").replace("rowan", "rowing")  # how it spells her accent
    match = difflib.SequenceMatcher(None, said, spoken(heard), autojunk=False)
    return len(said) - sum(block.size for block in match.get_matching_blocks()), heard.strip()


def finished(y, notes):
    """Cut to time zero, silent before she starts and after she stops, breaths between phrases kept."""
    y = y[int(LEAD * RATE):]  # she opens a note slowly: start it early, so the vowel is on the beat
    t = np.arange(len(y)) / RATE
    first, last = notes[0][0], notes[-1][0] + notes[-1][2]
    y = y * np.clip((t - first + .06) / .02, 0, 1) * np.clip((last + .3 - t) / .25, 0, 1)
    return y / (np.abs(y).max() + 1e-9) * .5


def main(folder, repo, weights, part="0/1"):
    index, parts = map(int, part.split("/"))
    waiting = [p for p in sorted(folder.glob("*.json")) if not p.with_suffix(".wav").exists()]
    jobs, rows = [], {}
    for path in waiting:
        want = json.loads(path.read_text())
        if len(want["notes"]) == 1:  # single notes of one register share a take, sung as a row of them
            kind = want["voice"], want["notes"][0][2] < .5, (want["notes"][0][1] - LOWEST) // 12
            size = max(want["notes"][0][2], SHORTEST) + .3
            row = rows.get(kind)
            if row is None or row["left"] < size:
                row = rows[kind] = {"left": 20, "job": []}
                jobs.append(row["job"])
            row["job"].append((path, want))
            row["left"] -= size
        else:
            jobs.append([(path, want)])
    from faster_whisper import WhisperModel
    ears = WhisperModel("Systran/faster-whisper-small.en", device="cpu", compute_type="int8")
    sing = singer_model(repo, weights)
    for job in jobs[index::parts]:
        clock, notes, starts, at = time.time(), [], [], 0
        for _path, want in job:
            starts.append(at)
            if len(want["notes"]) > 1:
                notes = want["notes"]
            else:
                _a, m, d, w = want["notes"][0]
                notes.append([at, m, max(d, SHORTEST), w])
                at += max(d, SHORTEST) + .3
        low = min(m for _a, m, _d, _w in notes)
        octaves = 0
        while low + 12 * octaves < LOWEST:
            octaves += 1
        if low >= HIGHEST:
            octaves = -1
        sung = [[a, m + 12 * octaves, d, w] for a, m, d, w in notes]
        words = [w for *_note, w in notes]
        lyric = bool(text_of(words))
        best = None
        for attempt in range(6 if lyric else 3):  # she gets more goes before a wrong note or an unclear word is kept
            y = sing(job[0][1]["voice"], score_of(sung), job[0][1]["seed"] + 100 * attempt,
                     16 if lyric else 10 if job[0][1]["voice"] == "juno_23" else 6)  # the crowd behind her needs less polish
            off = off_pitch(y, sung)
            wrong = sum(d is None or abs(d) > .7 for d in off)
            missed, heard = misheard(ears, y, words) if lyric else (0, "")
            if best is None or wrong + 2 * missed < best[0]:
                best = wrong + 2 * missed, y, f"{wrong} off pitch, {missed} words missed: {heard}"
            if wrong <= len(off) * .08 and not missed:
                break
        _score, y, report = best
        if octaves:
            y = moved(y, octaves)
        for (path, want), start in zip(job, starts):
            end = start + want["notes"][-1][0] + want["notes"][-1][2] + LEAD + TAIL
            piece = finished(y[int(start * RATE):int(end * RATE)], want["notes"])
            sf.write(path.with_suffix(".wav"), piece.astype(np.float32), RATE)
        print(f"{job[0][1]['voice']} {len(notes)} notes, {len(y) / RATE:.1f} s, {time.time() - clock:.0f} s, {report}", flush=True)


if __name__ == "__main__":
    main(*map(Path, sys.argv[1:4]), *sys.argv[4:5])
