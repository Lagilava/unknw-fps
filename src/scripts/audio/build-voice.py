"""Renders the announcer into assets/audio/vo/*.ogg with Kokoro-82M (Apache-2.0).

  python src/scripts/audio/build-voice.py <dir with kokoro-v1.0.onnx and voices-v1.0.bin>

The texts here are also the subtitles in modules/sound_bank.ts (VOICE_LINES): change both.
"""
import sys
from pathlib import Path

import numpy as np
import pedalboard as pb
from kokoro_onnx import Kokoro

from audiolib import *

OUT = Path(__file__).resolve().parents[3] / "assets/audio/vo"
LINES = {
    "vo_game_start": ["Containment protocol active. Hold the relay."],
    "vo_wave_start": ["Hostiles incoming.", "New contacts on the grid.", "Multiple hostiles. Stay sharp."],
    "vo_wave_start_final": ["Power lost. Blackout protocol active."],
    "vo_wave_clear": ["Wave clear.", "Sector secure.", "All hostiles down."],
    "vo_grid_restored": ["Grid restored. Power is back online."],
    "vo_mission_fail": ["Mission failed.", "Operator down. Mission failed."],
    "vo_pack_ready": ["Weapon upgrade ready."],
    "vo_low_health": ["Warning: low health.", "Vitals critical. Find cover."],
}

if __name__ == "__main__":
    src = Path(sys.argv[1])
    tts = Kokoro(str(src / "kokoro-v1.0.onnx"), str(src / "voices-v1.0.bin"))
    voice = tts.get_voice_style("af_kore") * .6 + tts.get_voice_style("bf_emma") * .4
    for name, texts in LINES.items():
        for i, text in enumerate(texts, 1):
            y, sr = tts.create(text, voice=voice, speed=.96, lang="en-us")
            from scipy.signal import resample_poly
            y = resample_poly(np.asarray(y, np.float64), SR, sr).astype(np.float32)
            x = np.repeat(y[:, None], 2, 1)
            # A comms channel: band-limited, compressed, a little grit, and a machine double an
            # octave-ish below that keeps it from sounding like a person in the room.
            clean = fx(x, pb.HighpassFilter(180), pb.PeakFilter(2600, 4, .8), pb.LowpassFilter(8500), pb.Compressor(-24, 5, 3, 90))
            grit = bp(fx(x, pb.Distortion(22), pb.Bitcrush(9)), 600, 3800)
            low = pitch(clean, -5)[:len(clean)]
            out = mix((clean, 0), (level(grit, -26), 0), (low, -13))
            slap = np.concatenate([np.zeros((int(.021 * SR), 2), np.float32), out * .16])[:, ::-1]
            out = mix((out, 0), (slap, 0), (convolve(out, room("hall"), -21, None, .9), 0))
            save(OUT / f"{name}_{i}.ogg", level(out, -15), 1, 4)
            print(name, i, f"{len(out) / SR:.2f}s", flush=True)
