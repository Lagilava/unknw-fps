"""Records the site crew (the clones) with Qwen3-TTS VoiceDesign (Apache 2.0): what they shout, and what they mutter.

  python src/scripts/audio/act-crew.py <takes dir> <takes> <first seed> [worker ...]

Needs `pip install qwen-tts soundfile`. A worker's lines are read in one go, so one person says them all;
build-sfx.py (group `crew`) cuts them apart at the pauses and puts them on a site radio. Lines are about the
fight and nothing else: they never say who the crew are, where they come from, or that anybody could stop.
"""
import sys
from pathlib import Path

WHO = {
    "rigger": "A lean Scottish man in his thirties from Glasgow, sharp high tenor voice with a rasp.",
    "groundworker": "A huge heavy Yorkshireman in his forties, very deep, slow, gravelly bass voice.",
    "welder": "A stocky Polish man in his forties speaking English with a Polish accent, hoarse, rough baritone.",
    "sprayer": "A small wiry woman in her late twenties from Liverpool, quick, nasal, tough voice.",
    "foreman": "A Nigerian-British man in his late fifties from London, commanding, weathered, resonant deep voice, used to giving orders.",
    "carpenter": "A compact Welsh man in his thirties, clipped, tense, medium tenor voice.",
}
SHOUT = " Shouting orders across a loud building site in the middle of a gunfight: loud, urgent, breathless, barked, every line separate with a pause after it."
MUTTER = " Talking low into a walkie-talkie on a long night shift: flat, bored, close to the microphone, every line separate with a pause after it."

# Three on seeing you, two on reloading, one for a mate going down, one for closing in.
SHOUTED = {
    "rigger": ["There! Right there!", "Got eyes on them!", "Movement! On the deck!", "Changing mag!", "I'm out, cover me!", "Man down!", "Go round! Go round!"],
    "groundworker": ["Oi! You!", "Over here, lads!", "Got one!", "Reloading!", "Hang on, I'm empty!", "He's down!", "Push up!"],
    "welder": ["I see you!", "Contact! Contact!", "There, behind that!", "Reloading, wait!", "Empty! Empty!", "We lost one!", "Move, move, move!"],
    "sprayer": ["Found them!", "Over there, look!", "Eyes up! Eyes up!", "Swapping mags!", "I'm dry! Cover!", "We've lost one!", "Get in close!"],
    "foreman": ["You there!", "All of you, on them!", "In the yard! Now!", "Loading! Keep firing!", "I need a second!", "One down! Tighten up!", "Close them in!"],
    "carpenter": ["Contact, front!", "That's them!", "Watch it, there!", "Mag change!", "Out! I'm out!", "Man's down!", "Flank them! Go!"],
}
MUTTERED = {
    "rigger": ["Nothing up here.", "Lines are clear.", "Aye. Still looking."],
    "groundworker": ["Quiet at the south end.", "Nowt moving.", "Yeah. Go ahead."],
    "welder": ["Is nobody here.", "Checking the east wall.", "Okay. Okay, copy."],
    "sprayer": ["Can't see a thing.", "North hall's empty.", "Say that again?"],
    "foreman": ["All stations, report.", "Keep to your sections.", "Anything? Anybody?"],
    "carpenter": ["West side, clear.", "Thought I heard something.", "Copy that. Moving on."],
}


def script(worker, mood):
    return (SHOUTED if mood == "shout" else MUTTERED)[worker]


if __name__ == "__main__":
    import soundfile as sf
    import torch
    from qwen_tts import Qwen3TTSModel

    out, count, seed = Path(sys.argv[1]), int(sys.argv[2]), int(sys.argv[3])
    out.mkdir(parents=True, exist_ok=True)
    model = Qwen3TTSModel.from_pretrained("Qwen/Qwen3-TTS-12Hz-1.7B-VoiceDesign", device_map="cuda:0" if torch.cuda.is_available() else "cpu", dtype=torch.float32)
    for k in range(count):
        for mood in ("shout", "mutter"):
            workers = sys.argv[4:] or list(WHO)
            for some in (workers[i:i + 3] for i in range(0, len(workers), 3)):
                torch.manual_seed(seed + k)
                texts = ["\n\n".join(script(w, mood)) for w in some]
                takes, rate = model.generate_voice_design(text=texts, language=["English"] * len(some),
                    instruct=[WHO[w] + (SHOUT if mood == "shout" else MUTTER) for w in some], max_new_tokens=330 if mood == "shout" else 170)
                for w, take in zip(some, takes):
                    sf.write(out / f"{w}.{mood}.{seed + k}.wav", take, rate)
                    print(w, mood, seed + k, round(len(take) / rate, 1), flush=True)
