"""Records Lucan Vey, the host, with VoxCPM2 (Apache 2.0): an invented voice, one man in every line, each line directed.

  python src/scripts/audio/act-vey.py <dir> <takes> <seed> [moment or name ...]

<dir>/vey.wav is the man: every line is spoken in the voice of that one recording, so he never turns into somebody else.
How a line is said comes from DIRECTION: what he wants, in what mood, the way you would tell an actor. An earlier voice
could copy the man but took no direction, and every line came out stiff and evenly paced. No two takes are alike, so
record several and let check-vey.py pick. Needs `pip install voxcpm soundfile`; about four seconds of work per second on a CPU.
"""
import json
import sys
from pathlib import Path

LINES = json.loads((Path(__file__).resolve().parents[3] / "src/modules/vey_lines.ts").read_text().split("export default ", 1)[1])
# How he talks whatever he feels: added to every direction.
ALWAYS = "a man in his fifties talking off the cuff, natural uneven rhythm"
DIRECTION = {
    "start_1": "pleased to see you, relaxed and friendly", "start_2": "low and reassuring, calming a nervous friend",
    "wave_1": "dry, amused, enjoying himself", "wave_2": "chatty and confident, proud of you", "wave_3": "gentle concern, then coaxing",
    "wave_4": "cheerful, teasing, light", "wave_5": "confiding, a little surprised, as if telling a secret", "wave_6": "brisk and upbeat, slightly wry at the end",
    "weeks_2": "delighted, loud, to a big crowd", "weeks_5": "laughing in disbelief, then owning up", "weeks_13": "warm, casual small talk, smiling",
    "weeks_26": "serious and sincere, slowing down", "weeks_34": "too casual, hurried, hiding something", "weeks_37": "awkward and hesitant, quiet guilt",
    "weeks_41": "coaxing, soft, a bit forced", "weeks_45": "solemn and quiet, then briskly changing the subject", "weeks_47": "quiet, almost meaning it",
    "weeks_49": "excited, urging you on, half joking", "weeks_52": "moved, slow, low voice",
    "clear_1": "breathless admiration, relieved", "clear_2": "shouting happily to a crowd", "clear_3": "choked up, then practical and quick, aside to the crew",
    "clear_4": "hushed wonder, listening, smiling", "clear_5": "teasing, warm, admitting it with a chuckle at the end", "clear_6": "softly sincere, grateful",
    "low_1": "alarmed and worried, then quick and quiet to the crew", "low_2": "tense, urgent, wincing", "low_3": "urgent, pleading, intense", "low_4": "anxious, wincing, then encouraging",
    "streak_1": "astonished, excited, talking fast", "streak_2": "laughing, out of breath, excited", "streak_3": "thrilled, loud, egging you on", "streak_4": "exhilarated, laughing",
    "relay_1": "tense, low, steadying you", "relay_2": "hushed, urgent, quick",
    "hiding_1": "puzzled and mildly annoyed, joking", "hiding_2": "soft, understanding, persuading", "hiding_3": "patient, coaxing, a little impatient underneath",
    "plea_1": "startled, quick, trying to stay calm", "plea_2": "alarmed, voice tight, trying to laugh it off", "plea_3": "shaken, begging under his breath, then forcing himself to be calm",
    "plea_late_1": "very gentle, slow, sorrowful, coaxing",
    "slow_1": "amazed, laughing, quick", "slow_2": "stunned, excited, turning to the crew",
    "pack_1": "pleased, approving, encouraging", "pack_2": "impressed, looking forward to it, sly", "pack_3": "amused, raised eyebrow, dry",
    "dark_10": "startled, hiding panic, talking fast to calm everyone", "dark_20": "smug, pleased with himself, casual", "dark_30": "shocked, then wildly excited, shouting to the crew",
    "dark_40": "hushed, tense, then dry", "dark_50": "stern and quiet, then breaking into delight",
    "grid_1": "relieved, breathing out, warm", "grid_2": "loud and relieved, then anxious aside to the crew",
    "back_1": "relieved, teasing", "back_2": "dry, sarcastic, friendly",
    "again_1": "thrilled, triumphant, then telling it to everyone", "again_2": "cheerful, getting back to business, joking",
    "death_1": "crushed, quiet, then switching back to his presenter's voice", "death_2": "sad, quiet, shaking his head", "death_3": "subdued, then rousing the crowd",
    "death_4": "disappointed, then dry and honest", "death_5": "tender and sorry, then flat and practical to the crew",
}


def named():
    """Every line under the name of its file: vey_clear_3, vey_weeks_41."""
    return {f"vey_{name}_{key}": text for name, lines in LINES.items()
            for key, text in (lines.items() if isinstance(lines, dict) else ((i + 1, t) for i, t in enumerate(lines)))}


if __name__ == "__main__":
    import torch
    torch.jit.script = lambda f=None, *a, **k: f if f is not None else (lambda g: g)  # gone from new torch, still asked for by voxcpm
    import soundfile as sf
    from voxcpm import VoxCPM

    out, count, seed, wanted = Path(sys.argv[1]), int(sys.argv[2]), int(sys.argv[3]), sys.argv[4:]
    him = str(out / "vey.wav")
    model = VoxCPM.from_pretrained("openbmb/VoxCPM2", load_denoiser=False, optimize=False)
    for k in range(count):
        for name, text in named().items():
            key = name.removeprefix("vey_")
            path = out / f"{name}.{seed + k}.wav"
            if (wanted and key not in wanted and key.rsplit("_", 1)[0] not in wanted) or path.exists(): continue
            torch.manual_seed(seed + k)
            take = model.generate(text=f"({DIRECTION[key]}, {ALWAYS}){text}", reference_wav_path=him, cfg_value=2.0, inference_timesteps=10)
            sf.write(path, take, model.tts_model.sample_rate)
            print(path.name, round(len(take) / model.tts_model.sample_rate, 1), flush=True)
