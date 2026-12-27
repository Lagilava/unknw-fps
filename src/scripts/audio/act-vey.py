"""Records Lucan Vey, the host, with Qwen3-TTS VoiceDesign (Apache 2.0), an invented voice directed in words like an actor.

  python src/scripts/audio/act-vey.py <takes dir> <takes> <first seed> [group ...]

Needs `pip install qwen-tts soundfile`. Lines come from modules/vey_lines.ts. Those with one mood are read in one go, so
one man says them all and the mood builds; check-vey.py cuts them apart, scores them and builds the game's files.
"""
import json
import sys
from pathlib import Path

LINES = json.loads((Path(__file__).resolve().parents[3] / "src/modules/vey_lines.ts").read_text().split("export default ", 1)[1])
WHO = "A British man in his fifties, rich velvety baritone, veteran Saturday night television host, smooth, charming, never in a hurry. "
APART = " Natural conversational acting, close to the microphone. Every line is a separate remark with a long pause after it."

# Which lines are read together, and how he is directed. A name is a list in vey_lines.ts, or its `weeks` or `dark`.
GROUPS = {
    "wave_a": (["start", "wave:0-4"], "Purring, flattering, amused; talking somebody nervous back on stage as if they were his favourite person alive. A smile you can hear, slightly too intimate."),
    "wave_b": (["wave:4-8", "again", "back"], "Purring, confiding, intimate; a man who tells everybody they are his favourite. A small knowing chuckle under the words."),
    "weeks_a": (["weeks:0-4"], "Playful and glowing, a showman enjoying himself; the last remark quiet, tender and not quite sincere."),
    "weeks_b": (["weeks:4-8"], "Hushed, gentle, over-kind, like a man at a bedside who is hiding something; careful and a little too soft."),
    "weeks_c": (["weeks:8-11"], "Fond, wistful, warm, a catch in the voice that he is rather proud of."),
    "clear": (["clear"], "Overcome with emotion for the audience's benefit: trembling, moved, close to tears, beaming; then, whenever he speaks to his crew, instantly dry and businesslike."),
    "low": (["low"], "Breathless, whispering with worry, a hand on his heart, thrilled underneath; aside to his crew he is quick and hungry."),
    "streak": (["streak"], "Deep, low and hushed, chuckling in his chest, savouring somebody else's talent like good wine, greedy for more of it. His voice never goes high."),
    "relay": (["relay", "slow", "pack"], "Hushed excitement, murmuring, savouring it, delighted and impressed, drawing the words out."),
    "hiding": (["hiding"], "Coaxing and sweet like a man calling a cat, patience wearing thin under the charm."),
    "plea": (["plea", "plea_late"], "Startled, his charm slipping: alarm he tries to laugh off, then soft pleading, almost a whisper, with a threat underneath."),
    "dark": (["dark"], "Deep, low and hushed, half whispering in the dark, thrilled by the danger and hiding it badly; a slow showman's relish. His voice stays down in his chest, never high."),
    "grid": (["grid"], "Relieved, warm, low and velvety, opening his arms to somebody he missed; then a quick quiet word to his crew. His voice never goes high."),
    "death": (["death"], "Heartbroken in a rich theatrical way, sighing, voice breaking; then the last few words of each remark are suddenly light and practical."),
}


def named():
    """Every line under the name of its file: vey_clear_3, vey_weeks_41."""
    return {f"vey_{name}_{key}": text for name, lines in LINES.items()
            for key, text in (lines.items() if isinstance(lines, dict) else ((i + 1, t) for i, t in enumerate(lines)))}


def script(group):
    """The (file name, text) pairs of one group, in the order they are read."""
    every, out = named(), []
    for part in GROUPS[group][0]:
        name, _, span = part.partition(":")
        lines = [(k, t) for k, t in every.items() if k.rsplit("_", 1)[0] == f"vey_{name}"]
        a, b = map(int, span.split("-")) if span else (0, len(lines))
        out += lines[a:b]
    return out


assert sorted(k for g in GROUPS for k, _ in script(g)) == sorted(named()), "a line is in no group, or in two"

if __name__ == "__main__":
    import soundfile as sf
    import torch
    from qwen_tts import Qwen3TTSModel

    out, count, seed = Path(sys.argv[1]), int(sys.argv[2]), int(sys.argv[3])
    out.mkdir(parents=True, exist_ok=True)
    model = Qwen3TTSModel.from_pretrained("Qwen/Qwen3-TTS-12Hz-1.7B-VoiceDesign", device_map="cuda:0" if torch.cuda.is_available() else "cpu", dtype=torch.float32)
    groups = sorted(sys.argv[4:] or GROUPS, key=lambda g: len(str(script(g))))  # alike in length, so nobody waits long
    for k in range(count):
        for some in (groups[i:i + 3] for i in range(0, len(groups), 3)):
            torch.manual_seed(seed + k)
            texts = ["\n\n".join(t for _, t in script(g)) for g in some]
            takes, rate = model.generate_voice_design(text=texts, language=["English"] * len(some), instruct=[WHO + GROUPS[g][1] + APART for g in some],
                max_new_tokens=int(max(map(len, texts)) / 11 * 12.5 * 1.5) + 80)
            for g, take in zip(some, takes):
                sf.write(out / f"{g}.{seed + k}.wav", take, rate)
                print(g, seed + k, round(len(take) / rate, 1), flush=True)
