"""Gives the site crew new shouts in the voices they already have.

  python src/scripts/audio/act-crew-more.py <crew takes dir> <out dir> <takes> <what,what> [worker ...]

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
    # Sending somebody round the side, with an arm out that way. The arm says left or right, never the words.
    "flank": {
        "rigger": ["Go round the side! Go on!", "Get round behind them!"],
        "groundworker": ["Go on, lad, round the side!", "You! Get round the back of them!"],
        "welder": ["Go round! I'll keep them busy!", "Take the side! Go!"],
        "sprayer": ["Somebody go round the side!", "Quick, get round behind them!"],
        "foreman": ["You there! Round the side, now!", "Get round behind them! Move it!"],
        "carpenter": ["Try the side! Go round!", "Round the side, while I shoot!"],
    },
    # Firing so that the other one gets there.
    "cover": {
        "rigger": ["Go, go! I've got you!"], "groundworker": ["I'm shooting! Get going!"], "welder": ["I've got you covered!"],
        "sprayer": ["Okay, okay, I'm covering!"], "foreman": ["Covering you! Go!"], "carpenter": ["I'll cover you! Go!"],
    },
    # The player is out of sight.
    "where": {
        "rigger": ["Where did they go?", "I can't see them any more!"],
        "groundworker": ["Where've they gone?", "Anybody see them?"],
        "welder": ["I've lost them!", "Who can see them?"],
        "sprayer": ["Where are they? Where are they?", "They were just there!"],
        "foreman": ["I've lost sight of them! Look around!", "Who's got eyes on them?"],
        "carpenter": ["They've gone! Can you see them?", "Lost them! Keep looking!"],
    },
    # The player is changing magazines.
    "empty": {
        "rigger": ["They're reloading! Go!"], "groundworker": ["Reloading! Get in there!"], "welder": ["They're empty! Push up!"],
        "sprayer": ["They're reloading! Now, now!"], "foreman": ["They're reloading! Get forward!"], "carpenter": ["They're out of bullets! Go!"],
    },
    # The one who was going round was shot.
    "off": {
        "rigger": ["They got him! Stay where you are!"], "groundworker": ["No good! Forget the side!"], "welder": ["He's down! Hold it there!"],
        "sprayer": ["He's down! Don't go round there!"], "foreman": ["Man down! Forget the side!"], "carpenter": ["They got him! Leave it!"],
    },
}

if __name__ == "__main__":
    import soundfile as sf
    import torch
    from qwen_tts import Qwen3TTSModel

    old, out, count = Path(sys.argv[1]), Path(sys.argv[2]), int(sys.argv[3])
    out.mkdir(parents=True, exist_ok=True)
    said = importlib.import_module("act-crew").script
    model = Qwen3TTSModel.from_pretrained(os.environ.get("QWEN_TTS", "Qwen/Qwen3-TTS-12Hz-1.7B-Base"), device_map="cuda:0" if torch.cuda.is_available() else "cpu", dtype=getattr(torch, os.environ.get("TTS_DTYPE", "float32")))
    for worker in sys.argv[5:] or list(MORE["lost"]):
        voice = model.create_voice_clone_prompt(ref_audio=str(old / f"{worker}.shout.11.wav"), ref_text=" ".join(said(worker, "shout")))
        for what in sys.argv[4].split(","):
            lines = MORE[what]
            for k in range(count):
                if (out / f"{worker}.{what}_{len(lines[worker])}.{k}.wav").exists():
                    continue        # carry on where it was stopped
                torch.manual_seed(40 + k)
                takes, rate = model.generate_voice_clone(text=lines[worker], language=["English"] * len(lines[worker]), voice_clone_prompt=voice, max_new_tokens=90)
                for i, take in enumerate(takes, 1):
                    sf.write(out / f"{worker}.{what}_{i}.{k}.wav", take, rate); print(worker, what, i, k, round(len(take) / rate, 2), flush=True)
