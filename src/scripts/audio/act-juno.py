"""Records takes of the story lines with Qwen3-TTS VoiceDesign (Apache 2.0), which is directed in words like an actor.

  python src/scripts/audio/act-juno.py <takes dir> <takes per line> <first seed> [line ids]

Writes <takes dir>/<id>.<part>.<seed>.wav. Needs `pip install qwen-tts soundfile`; a CPU takes about five
seconds per second of speech. Then score the takes with check-voices.py and build with build-juno.py.
A line is spoken in one breath, never phrase by phrase, or the acting resets at every full stop.
"""
import json
import sys
from pathlib import Path

LINES = Path(__file__).resolve().parents[3] / "src/modules/juno_lines.ts"

JUNO = "A British woman from South London, warm slightly husky mezzo voice, dry sense of humour. "
DIRECTION = {
"you_ferry": ("A British man from South London, early twenties, soft light baritone. Leaving a voice message late at night on a bus, close to the phone, voice kept low so nobody hears. Casual and lying, trying to sound cheerful; then about Sunday it gets hard to talk, ashamed, hesitating, nearly whispering at the end."),
"bus_stop": ("A recorded British female bus announcement, neutral, pleasant, clear, evenly paced, completely unemotional."),
"end_ferry": ("A British man from South London, early twenties, soft light baritone. Just woken after a very long time, hoarse, weak, barely above a whisper, a tiny guilty joke with tears behind it."),
"vey_welcome": ("A British man in his fifties, rich velvety baritone, veteran Saturday night television host. Huge showman's welcome to a live audience, beaming, rolling the words; explains the rules briskly and cheerfully; drops to a quiet confiding aside about the years; brightens again for a sing-song catchphrase."),
"vey_stop": ("A British man in his fifties, rich velvety baritone, veteran television host. Losing control live on air: startled, then forced charm through gritted teeth, then quiet pleading with a threat under it."),
"juno_1": (JUNO + "Twenty years old, young bright voice. Furious and hurt, having a row, raised voice, spitting the word liar, close to angry tears; voice cracking when she says three years; then cold and clipped."),
"juno_2": (JUNO + "Twenty-three years old. Exhausted after a night shift, flat and quiet, chatty to hide it, a small embarrassed laugh at herself, missing someone badly."),
"juno_3": (JUNO + "Twenty-six years old, low warm voice. Serious and gentle, breaking impossible news slowly, nervous, trying to make it a joke; half laugh and half sob near the end, then a small pleading question."),
"juno_5": (JUNO + "Thirty-two years old. Giddy and happy, gossiping, quick and teasing; her voice softens about the chair, laughs through it, and the last sentence is quiet and serious."),
"juno_7": (JUNO + "Thirty-eight years old. A mother coaxing a shy toddler, soft and playful, whispering to the child, then turning tired and wry to an adult, and the last sentence is sad."),
"juno_9": (JUNO + "Forty-four years old. Quiet, careful, admitting something she has carried for decades, hurt, tries to laugh it off, then forgiving and warm."),
"juno_11": (JUNO + "Fifty years old. Just back from a funeral, voice low and worn out from crying, long breaths, then a faint fond smile."),
"juno_13": (JUNO + "Fifty-six years old, slightly deeper voice. A guilty, sad confession, tired, disgusted with herself, voice thick with tears she is holding back, then tender."),
"juno_15": (JUNO + "Sixty-two years old, deeper worn voice. Frightened that she is forgetting, asks it small and lost like a child, then shy, then quietly heartbroken."),
"juno_18": (JUNO + "Seventy-one years old, elderly, thin gentle quavering voice. Slow and polite, tender, a little unsure of herself, proud of her small news."),
"juno_20": (JUNO + "Seventy-seven years old, elderly, frail, low creaky gentle voice, quiet. Sad and at peace, unhurried, loving, small amused smile; voice catches on Sunday; then brisk to stop herself crying."),
"gran_22": ("A British girl of sixteen from South London, light shy voice. Awkward and nervous talking to a stranger behind glass, umming, careful to get the message right, near the end moved without knowing why."),
"end_shout": (JUNO + "Thirty years old. Sobbing with relief, furious and loving at once, voice breaking on the first words, shouting through tears, then almost laughing."),
"end_wake_young": (JUNO + "Forty years old. Stunned with relief, whispering at first, then trembling, half laughing at how absurd it is, close to tears."),
"end_wake_old": (JUNO + "Seventy years old, elderly, gentle voice. Stunned with relief, whispering at first, then trembling, half laughing at how absurd it is, close to tears."),
"end_little_young": (JUNO + "Thirty-five years old. Soft, full of wonder, crying and smiling, voice close and clear, unbearably tender, taking her time over each word."),
"end_little_old": (JUNO + "Seventy years old, elderly, gentle voice. Soft, full of wonder, crying and smiling, voice close and clear, unbearably tender, taking her time over each word."),
}


def parts(line):
    """The spoken phrases, split around the bar she sings."""
    words = [phrase for phrase, _ in line["say"]]
    if "\u266a" not in words:
        return [words]
    k = words.index("\u266a")
    return [words[:k], words[k + 1:]]


if __name__ == "__main__":
    import soundfile as sf
    import torch
    from qwen_tts import Qwen3TTSModel

    out, count, seed = Path(sys.argv[1]), int(sys.argv[2]), int(sys.argv[3])
    out.mkdir(parents=True, exist_ok=True)
    lines = json.loads(LINES.read_text().split("export default ", 1)[1])
    model = Qwen3TTSModel.from_pretrained("Qwen/Qwen3-TTS-12Hz-1.7B-VoiceDesign", device_map="cuda:0" if torch.cuda.is_available() else "cpu", dtype=torch.float32)
    for name in sys.argv[4:] or lines:
        for part, phrases in enumerate(parts(lines[name])):
            text = " ".join(phrases) + ("\u2014" if name == "you_ferry" else "")  # cut off mid-word
            cap = int(len(text) / 11 * 12.5 * 1.35) + 45  # frames: stops a take that will not end
            for k in range(0, count, 2):  # two at a time: four long ones need more than 15 GB
                torch.manual_seed(seed + k)
                takes, rate = model.generate_voice_design(text=[text] * 2, language=["English"] * 2, instruct=[DIRECTION[name]] * 2, max_new_tokens=cap)
                for i, take in enumerate(takes):
                    sf.write(out / f"{name}.{part}.{seed + k + i}.wav", take, rate)
                print(name, part, [round(len(t) / rate, 1) for t in takes], flush=True)
