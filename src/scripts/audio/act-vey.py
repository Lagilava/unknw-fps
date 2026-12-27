"""Records Lucan Vey, the host, with Qwen3-TTS (Apache 2.0): an invented voice, one man in every line.

  python src/scripts/audio/act-vey.py design <dir> <takes> <seed>          invents him: a few men read AUDITION
  python src/scripts/audio/act-vey.py act <dir> <takes> <seed> [moment ...]  he reads the lines (modules/vey_lines.ts)

A described voice comes out as a slightly different man on every recording, and players heard it. So he is described
once: one reading of AUDITION, chosen with check-vey.py and kept as <dir>/vey.wav, holds all his moods, and every line is
spoken by a copy of that one recording, starting from the mood it needs. Needs `pip install qwen-tts soundfile`.
"""
import json
import sys
from pathlib import Path

LINES = json.loads((Path(__file__).resolve().parents[3] / "src/modules/vey_lines.ts").read_text().split("export default ", 1)[1])
WHO = ("A British man of fifty with a firm, deep, steady baritone. He presents the biggest live show on television and used to read the news: "
       "confident, plain-spoken, masculine, polished, persuasive like a politician or a very good salesman. Warm on the surface, calculating underneath. "
       "Straight, controlled delivery at a natural pace; he never purrs, coos, sighs, giggles or sings his words, and he is never camp or theatrical. "
       "The four paragraphs: friendly and sure of himself; quiet, grave concern; loud excitement to a crowd; solemn regret.")
AUDITION = {
    "warm": "Good evening, and welcome back. It is good to see you all. We have a very special night for you, so sit down and get comfortable.",
    "worried": "This is hard to watch. I mean that. Stay with us, please. Nobody in this building wants to see it end like this.",
    "excited": "Would you look at that! I have never seen anything like it. Come on, everybody, let them hear you!",
    "sorry": "I am so sorry. We all wanted it to go the other way. Thank you for everything you gave us tonight.",
}
MOOD = {"low": "worried", "plea": "worried", "plea_late": "worried", "hiding": "warm", "streak": "excited", "death": "sorry", "vey_clear_2": "excited",
        "vey_weeks_2": "excited", "vey_dark_30": "excited", "vey_grid_2": "excited", "vey_weeks_34": "worried", "vey_weeks_37": "worried", "vey_weeks_41": "worried", "vey_weeks_45": "sorry"}


def named():
    """Every line under the name of its file: vey_clear_3, vey_weeks_41."""
    return {f"vey_{name}_{key}": text for name, lines in LINES.items()
            for key, text in (lines.items() if isinstance(lines, dict) else ((i + 1, t) for i, t in enumerate(lines)))}


def mood(name):
    return MOOD.get(name) or MOOD.get(name.split("_", 1)[1].rsplit("_", 1)[0], "warm")


if __name__ == "__main__":
    import soundfile as sf
    import torch
    from qwen_tts import Qwen3TTSModel

    job, out, count, seed = sys.argv[1], Path(sys.argv[2]), int(sys.argv[3]), int(sys.argv[4])
    out.mkdir(parents=True, exist_ok=True)
    model = Qwen3TTSModel.from_pretrained(f"Qwen/Qwen3-TTS-12Hz-1.7B-{'VoiceDesign' if job == 'design' else 'Base'}",
        device_map="cuda:0" if torch.cuda.is_available() else "cpu", dtype=torch.float32)
    torch.manual_seed(seed)
    if job == "design":
        takes, rate = model.generate_voice_design(text=["\n\n".join(AUDITION.values())] * count, language=["English"] * count, instruct=[WHO] * count, max_new_tokens=560)
        for k, take in enumerate(takes): sf.write(out / f"audition.{seed + k}.wav", take, rate)
        sys.exit()
    # vey.wav is the chosen audition; vey.json says where each mood starts and stops in it (check-vey.py audition).
    him, rate = sf.read(out / "vey.wav", dtype="float32")
    spans = json.loads((out / "vey.json").read_text())
    whole = model.create_voice_clone_prompt(ref_audio=(him, rate), x_vector_only_mode=True)[0]
    said = {}
    for m, (a, b) in spans.items():
        said[m] = model.create_voice_clone_prompt(ref_audio=(him[int(a * rate):int(b * rate)], rate), ref_text=AUDITION[m])[0]
        said[m].ref_spk_embedding = whole.ref_spk_embedding  # the same man, whichever mood he starts from
    todo = sorted((n for n in named() if len(sys.argv) < 6 or n.split("_", 1)[1].rsplit("_", 1)[0] in sys.argv[5:] or n in sys.argv[5:]), key=lambda n: len(named()[n]))
    for k in range(count):
        for some in (todo[i:i + 6] for i in range(0, len(todo), 6)):
            torch.manual_seed(seed + k)
            texts = [named()[n] for n in some]
            takes, rate = model.generate_voice_clone(text=texts, language=["English"] * len(some), voice_clone_prompt=[said[mood(n)] for n in some],
                max_new_tokens=int(max(map(len, texts)) / 11 * 12.5 * 1.5) + 40)
            for n, take in zip(some, takes): sf.write(out / f"{n}.{seed + k}.wav", take, rate)
            print(len(some), "lines", seed + k, flush=True)
