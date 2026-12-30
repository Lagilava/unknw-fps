"""Gives the site crew new shouts in the voices they already have.

  python src/scripts/audio/act-crew-more.py <crew takes dir> <out dir> <takes> [worker ...]

act-crew.py makes a voice from a description, so a line read later would come from somebody else. This one listens to a
worker's old recording and copies both the person and the shouting (Qwen3-TTS Base, Apache 2.0). It writes
<worker>.<what>_<n>.<take>.wav. Pick the takes by ear or with a speech recogniser and list them in <out dir>/picks.json:
`build-enemies.py <clips> <takes> crew_calls` finishes them. Same rule as act-crew.py: about the fight and nothing else.
"""
import importlib
import os
import sys
from pathlib import Path

# The machine that was leading them has just come down. They are frightened, and they still have a job.
MORE = {
    "lost": {
        "rigger": ["The big one's gone!", "Get back! Get behind something!"],
        "groundworker": ["It's gone! Get back, lads!", "Get down! Find some cover!"],
        "welder": ["The big one is down!", "Go back! Find cover!"],
        "sprayer": ["It's gone! Get behind something!", "The drone's down! Move!"],
        "foreman": ["We've lost the drone! Fall back!", "Get to cover! All of you!"],
        "carpenter": ["Drone's down! Back up!", "It's gone! Take cover!"],
    },
}

if __name__ == "__main__":
    import soundfile as sf
    import torch
    from qwen_tts import Qwen3TTSModel

    old, out, count = Path(sys.argv[1]), Path(sys.argv[2]), int(sys.argv[3])
    out.mkdir(parents=True, exist_ok=True)
    said = importlib.import_module("act-crew").script
    model = Qwen3TTSModel.from_pretrained(os.environ.get("QWEN_TTS", "Qwen/Qwen3-TTS-12Hz-1.7B-Base"), device_map="cuda:0" if torch.cuda.is_available() else "cpu", dtype=torch.float32)
    for worker in sys.argv[4:] or list(MORE["lost"]):
        voice = model.create_voice_clone_prompt(ref_audio=str(old / f"{worker}.shout.11.wav"), ref_text=" ".join(said(worker, "shout")))
        for what, lines in MORE.items():
            for k in range(count):
                torch.manual_seed(40 + k)
                takes, rate = model.generate_voice_clone(text=lines[worker], language=["English"] * len(lines[worker]), voice_clone_prompt=voice, max_new_tokens=90)
                for i, take in enumerate(takes, 1):
                    sf.write(out / f"{worker}.{what}_{i}.{k}.wav", take, rate); print(worker, what, i, k, round(len(take) / rate, 2), flush=True)
