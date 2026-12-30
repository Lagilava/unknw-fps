"""Builds every sound an enemy makes with its own body: assets/audio/bank/{zombie,warden,seraph,cherub,crew}_*.ogg.

  python src/scripts/audio/build-enemies.py <clips> <crew takes> [group ...]

<clips> holds the CC0 recordings listed in assets/audio/CREDITS.md as <id>.wav: they are clips of FSD50K
(huggingface.co/datasets/Fhrozen/FSD50k, clips/dev or clips/eval), and the ids are Freesound's. <crew takes> is
written by act-crew.py and checked by check-crew.py. Casting sounds (charge, fire, move) are still built in build-sfx.py.
Real throats carry every voice: a person, an animal under them, and something wet or metal on top.
"""
import json
import sys
from concurrent.futures import ProcessPoolExecutor
from functools import lru_cache
from pathlib import Path

import numpy as np
import pedalboard as pb
from scipy.ndimage import uniform_filter1d
from scipy.signal import istft, stft

from audiolib import *

SRC, CREW = Path(sys.argv[1]), Path(sys.argv[2])
OUT = Path(__file__).resolve().parents[3] / "assets/audio/bank"
GROUPS = {}


def group(fn):
    GROUPS[fn.__name__] = fn
    return fn


@lru_cache(maxsize=None)
def clean(number):
    """A field recording with its own background taken out: the quietest moments show what the room sounds like."""
    x = hp(load(SRC / f"{number}.wav"), 65, 4)
    size = 2048
    f, t, z = stft(x, SR, nperseg=size, noverlap=size * 3 // 4, axis=0)
    mag = np.abs(z)
    room_tone = np.percentile(mag, 12, axis=2, keepdims=True)
    keep = np.clip(1 - 2.2 * room_tone / np.maximum(mag, 1e-9), .06, 1)
    keep = uniform_filter1d(keep, 3, axis=2)
    return _back(z * keep, size, len(x))


def _back(z, size, n):
    y = np.stack([istft(z[:, c], SR, nperseg=size, noverlap=size * 3 // 4)[1][:n] for c in range(2)], 1)
    return y.astype(np.float32)


def voice_of(number, start=0.0, end=None, gain=-14):
    return level(fade(trim(clean(number)[int(start * SR):None if end is None else int(end * SR)], -38), .004, .06), gain)


def clip(number, start=0.0, end=None, gain=-14):
    return level(trim(load(SRC / f"{number}.wav", start, end)), gain)


def out(name, x, target=-15.0, window=0.1, squash=7.0, quality=5):
    save(OUT / f"{name}.ogg", level(fade(x, .001, .03), target, window=window, squash=squash), 1, quality)


def out_loop(name, x, target):
    save(OUT / f"{name}.ogg", limit(x * db(target - loudness(x, 3.0)), -2), 1, 4)


def cut(x, seconds, tail=.2):
    return fade(x[:int(seconds * SR)], 0, tail)


def fit(x, seconds):
    """Repeat a texture until it is long enough."""
    return np.tile(x, (int(seconds * SR / len(x)) + 1, 1))[:int(seconds * SR)]


def follow(x, shape, depth=1.0):
    """Give a texture the loudness curve of a voice, so the two move as one throat."""
    n = int(.025 * SR)
    e = np.abs(shape).max(1)
    e = np.convolve(e, np.ones(n) / n, "same")
    e = np.interp(np.linspace(0, 1, len(x)), np.linspace(0, 1, len(e)), (e / e.max()) ** 1.25)
    return (x * (1 - depth + depth * e)[:, None]).astype(np.float32)


def tone(f0, f1, seconds, curve=1.0, partials=((1, 1),), shake=0.0, rate=20.0):
    t = np.arange(int(seconds * SR)) / SR
    phase = 2 * np.pi * np.cumsum(f0 * (f1 / f0) ** ((t / seconds) ** curve)) / SR
    x = sum(a * np.sin(k * phase) for k, a in partials) * (1 - shake * (.5 + .5 * np.sin(2 * np.pi * rate * t)))
    return np.repeat(x[:, None], 2, 1).astype(np.float32)


def big(x, seconds, wet=-13, tail=.7):
    return cut(convolve(x, room("hall"), wet, 0), seconds, tail)


# --- The infected -------------------------------------------------------------------------

@group
def zombie():
    """A ruined human throat with a pig, a dog or a lion under it, and fluid in the way."""
    gurgle, slime = voice_of(190580), clip(328816, 1.2, 3.0)

    def throat(person, beast, semis=-2, under=-5, wet=-10, grit=8):
        """The beast is pressed into the shape of the person's cry."""
        a = pitch(person, semis)
        b = follow(fit(beast, len(a) / SR), a, .85)
        w = follow(fit(hp(gurgle, 250), len(a) / SR), a)
        x = mix((level(a, -14), 0), (level(b, -14), under), (level(w, -14), wet), (level(lp(shift(a, -12), 900), -14), -8))
        return fade(fx(x, pb.HighpassFilter(80), pb.PeakFilter(320, 2, .8), pb.PeakFilter(1700, 3, .8), pb.Distortion(grit * .7), pb.LowpassFilter(9500), pb.Compressor(-16, 2, 8, 90)), .004, min(.18, len(x) / SR * .3))

    pig, pig2, boar = pitch(voice_of(233173, .74, 1.6), -3), pitch(voice_of(233171, .25, 1.1), -5), pitch(voice_of(233148, .1, .66), -4)
    dog, snarl, lion = pitch(voice_of(341090, 2.75, 4.76), -5), pitch(voice_of(341178, 4.75, 7.5), -4), voice_of(270383, .42, 2.15)
    cow = pitch(voice_of(233146, .45, 1.7), -3)
    groans = [voice_of(196718, .2, 2.4), voice_of(196721, .2, 2.6), voice_of(196720, .2, .85), voice_of(193759, .1, 1.75)]
    grunts = [voice_of(218893, a, b) for a, b in ((.02, .63), (1.86, 2.16), (3.54, 4.14), (5.94, 6.55), (7.7, 8.66), (13.2, 13.53), (15.47, 15.96))]
    breath = [voice_of(426229, a, b) for a, b in ((.26, 2.6), (3.1, 5.4), (5.8, 6.9))]
    bones = [clip(257926, .1, .46), clip(395423, 0, .5), clip(249811, .6, 1.58), clip(249811, 3.56, 4.1)]
    falls = [clip(346692, .46, 1.1), clip(346693, .7, 1.4), clip(346694, .42, 1.2), clip(346695, .58, 1.1), clip(187136, .34, 1.0)]

    # Wandering: long, low, and never the same body twice.
    idles = [(groans[0], dog, -3), (groans[1], snarl, -4), (breath[0], pig2, -3), (groans[2], pig, -4), (breath[1], cow, -5), (grunts[4], snarl, -5), (groans[0], cow, -6), (breath[2], dog, -4)]
    for i, (a, b, s) in enumerate(idles):
        out(f"zombie_idle_{i + 1}", fade(throat(cut(a, 1.9), b, s, -4 if i % 2 else -7, -8, 5), .06, .35), -16, window=.2)
    # A blow: short, from the belly.
    for i, (a, b) in enumerate(((0, pig), (2, dog), (3, boar), (6, snarl), (1, pig2), (5, lion))):
        out(f"zombie_attack_{i + 1}", mix((throat(grunts[a], b, -1.5 - .4 * i, -2, -9, 12), 0), (hp(level(cut(clip(160350, 7.35, 7.95), .4), -14), 900), -12)), -13)
    # Hit: a yelp knocked out of it, with whatever broke.
    for i, (a, b) in enumerate(((1, boar), (5, pig), (0, pig2), (6, pig), (3, dog), (2, boar))):
        out(f"zombie_hurt_{i + 1}", mix((cut(throat(pitch(grunts[a], 2), b, -.5 - .3 * i, -5, -7), .55, .15), 0), (hp(bones[i % 4], 400), -9, .01), (hp(cut(clip(402402), .3), 300), -9)), -14)
    # The fall is a separate sound, on the frame the body lands. This is only the voice running out.
    screams = [voice_of(104030, .95, 3.0), voice_of(104032, .2, 2.0), voice_of(249791, .4, 1.6), voice_of(166943, 4.95, 6.8), voice_of(222589, 0, 1.6)]
    for i, (a, b) in enumerate(((3, cow), (0, pig), (4, dog), (1, lion), (2, cow))):
        x = throat(cut(screams[a], 1.5, .7), b, -4 - .5 * i, -5, -5)
        rattle = level(fade(pitch(gurgle, -3 - i), .1, .5), -14)
        out(f"zombie_death_{i + 1}", cut(mix((x, 0), (rattle, -6, .9), (level(slime, -14), -14, .3)), 2.3, .8), -13)
    # It has seen you.
    for i, (a, b, s) in enumerate(((0, voice_of(233155, .3, 2.2), -5), (4, lion, -7), (1, voice_of(233152, .3, 2.0), -6), (2, voice_of(410343, .6, 2.6), -5))):
        gasp = level(pitch(voice_of(394732, .34, 1.0), -4), -14)
        x = mix((fade(gasp, .05, .1)[:int(.34 * SR)], -7), (throat(cut(screams[a], 1.5, .5), pitch(b, -3), s, -1, -9, 13), 0, .28))
        out(f"zombie_scream_{i + 1}", big(x, 2.4, -15), -11, window=.2)
    # At a run: snarling on every breath.
    for i, (a, b) in enumerate(((breath[2], snarl), (voice_of(233186, 0, 1.1), dog), (voice_of(341178, 2.4, 3.5), pig2), (voice_of(233186, 1.1, 2.2), snarl))):
        out(f"zombie_chase_{i + 1}", fade(throat(cut(a, 1.0), b, -3, 0, -9, 10), .04, .25), -15)
    for i, (a, b) in enumerate(((0, lion), (3, voice_of(410343, .8, 1.8)), (6, voice_of(429124, .2, 1.2)))):
        out(f"zombie_leap_{i + 1}", mix((throat(np.concatenate([grunts[a], fade(pitch(screams[4 - i], -3)[:int(.5 * SR)], .03, .3)]), b, -3, 0, -10, 14), 0), (level(clip(60002), -14), -8, .05)), -12)
    for i in range(2):
        s = voice_of(369590, (.65, 6.55)[i], (1.45, 7.4)[i])
        out(f"zombie_sniff_{i + 1}", mix((pitch(s, -4), 0), (pitch(voice_of(233157, .3, .7), -3), -5, .45), (level(lp(snarl, 500)[:int(.8 * SR)], -14), -12)), -18)
    for i, a in enumerate((4, 2)):
        out(f"zombie_burn_{i + 1}", cut(mix((throat(screams[a], voice_of(233155, .3, 2.6), -2, -2, -14, 14), 0), (level(clip(244926, .3, 2.0), -14), -9)), 1.8, .5), -12)

    # Getting up: weight dragged over grit, joints going back in, then air.
    drag = [clip(221650, 3.88, 4.5), clip(221650, 6.08, 6.65), clip(221650, 7.45, 8.5)]
    for i in range(3):
        x = mix((fade(pitch(drag[i], -2), .08, .2), -2), (hp(bones[i], 300), -3, .42), (hp(bones[(i + 1) % 4], 300), -5, .8), (fade(throat(cut(groans[i % 2], 1.0), (pig, cow, snarl)[i], -5, -3, -5), .15, .3), -1, .35), (pitch(drag[(i + 1) % 3], 1), -7, .75))
        out(f"zombie_rise_{i + 1}", cut(x, 1.7, .4), -15, window=.2)
    for i in range(3):
        out(f"body_bones_{i + 1}", mix((hp(bones[i], 250), 0), (hp(pitch(bones[(i + 2) % 4], 2), 400), -5, .13)), -18)
    for i in range(4):
        limb = level(pitch(clip((60002, 402181, 402262, 389458)[i]), -5), -14)
        out(f"zombie_swing_{i + 1}", mix((limb, 0), (level(lp(noise(.28, 40 + i, .5), 700) * env(.28, (0, 0), (.12, 1), (.28, 0)), -14), -6)), -17)
    # Bodies on concrete, for everyone who has one.
    for i in range(4):
        x = mix((falls[i], 0), (pitch(falls[(i + 1) % 5], -2), -6, .16), (sweep(88, 40, .3, .08), -3), (cut(clip(263619, (.45, 1.7, 2.5, 7.35)[i], (.8, 2.0, 2.95, 7.7)[i]), .3), -17, .05), (hp(level(noise(.35, 50 + i, .3) * env(.35, (0, 0), (.04, 1), (.35, 0)), -14), 1800), -16, .04))
        out(f"body_fall_{i + 1}", x, -13)
    for i in range(2):
        out(f"body_slap_{i + 1}", mix((clip(405705) if i else falls[4], 0), (hp(clip(360942), 500), -6), (fade(drag[i], .02, .3), -10, .06)), -16)
    # A shoe that is dragged, then dropped.
    for i, (a, b) in enumerate(((.7, .95), (2.9, 3.25), (5.13, 5.45), (3.88, 4.5), (6.08, 6.65), (7.45, 8.0))):
        step = clip(221650, a, b)
        out(f"step_zombie_{i + 1}", mix((cut(pitch(step, -2), .34, .1), 0), (cut(pitch(clip(406678, (1.42, 2.18)[i % 2], (1.62, 2.46)[i % 2]), -4), .2, .08), -4, .03), (hp(clip(148972), 500)[:int(.2 * SR)], -15, .05)), -17)


# --- The three drones ----------------------------------------------------------------------

def drone_layers():
    return dict(
        gong=clip(375530, .1, 5), hard=clip(375531, 0, 5), roll=clip(375549, .6, 5), scrape=[clip(n, 0, 4) for n in (375550, 375551, 375552)],
        anvil=clip(386113), anvil2=clip(386100), slam=clip(48980), door=clip(406197, .3, 1.5), creak=clip(429130, .5, 2.0), disk=[clip(340510, .1, .8), clip(340512, .1, .9), clip(340606, .24, 1.86)],
        chain=clip(386173), steam=clip(90143), hiss=clip(398077, .5, 2.4), drill=clip(386289, .25, 7.2), arc=clip(396240, 1.6, 4.2), glitch=clip(401756, 0, .5),
        bowl=clip(389523, 0, 6), bowl2=clip(415136, 0, 6), bowl3=clip(170671, 0, 8), swell=clip(280206, .4, 6), glass=clip(198403), bowed=clip(396536, .2, 1.6), rub=clip(344712, 9, 17),
        wing=voice_of(414671), wing2=voice_of(240469), rubble=clip(132929, 1.5, 5))


@group
def warden():
    """Siege Drone: a lion's chest inside a bell foundry. Everything it does moves weight."""
    d = drone_layers()
    lion, roar, bull, roar2 = voice_of(270383, .42, 2.15), voice_of(410343, .5, 3.6), voice_of(233141, .4, 1.4), voice_of(429124, .2, 1.25)

    def chest(x, semis, ring=-9):
        x = pitch(x, semis)
        body = mix((level(x, -14), 0), (level(lp(shift(x, -12), 600), -14), -3), (follow(fit(level(lp(pitch(d["gong"], -7), 900), -14), len(x) / SR), x), ring))
        return fx(body, pb.HighpassFilter(52), pb.PeakFilter(480, 3, .7), pb.PeakFilter(2100, 4, .8), pb.Distortion(11), pb.Compressor(-20, 3, 6, 120))

    servo = lambda up, s: level(fx(ladder(tone(70, 190, s, 1, ((1, 1), (2, .5), (3, .3)), .4, 38) if up else tone(170, 60, s, 1, ((1, 1), (2, .5), (3, .3)), .4, 30)), pb.Distortion(8)), -14)
    for i, (v, s) in enumerate(((lion, -8), (bull, -9), (cut(roar, 1.8, .6), -7), (voice_of(270383, 3.45, 4.5), -9))):
        x = mix((fade(chest(v, s), .1, .5), 0), (servo(i % 2, .6), -13, .5), (level(d["creak"][:int(.9 * SR)], -14), -15, .7))
        out(f"warden_idle_{i + 1}", big(x, 2.8, -11, 1.0), -15, window=.2)
    for i, (v, s) in enumerate(((roar2, -5), (cut(roar, 1.3), -6), (lion, -5), (bull, -6))):
        out(f"warden_attack_{i + 1}", big(mix((chest(v, s, -6), 0), (pitch(d["anvil2"], -9), -5), (level(d["steam"], -14), -12, .1)), 2.0, -13), -12)
    for i, (v, s) in enumerate(((voice_of(270383, 3.45, 4.0), -4), (roar2[:int(.6 * SR)], -3), (bull[:int(.6 * SR)], -5), (lion[:int(.7 * SR)], -4))):
        plate = (pitch(d["anvil2"], -5), pitch(d["slam"], -3), pitch(d["anvil"], -10), d["door"])[i]
        out(f"warden_hurt_{i + 1}", big(mix((fade(chest(v, s), 0, .25), 0), (cut(level(plate, -14), .7), -3)), 1.3, -14, .5), -13)
    # It has seen you: the halo rings, then the whole chest answers.
    for i in range(2):
        x = mix((cut(pitch(d["scrape"][i], -5), 1.6, .8), -5), (chest(cut(roar, 1.9, .7) if i else np.concatenate([lion, roar2]), -6 - i, -3), 0, .22), (cut(pitch(d["hard"], -5), 2.4, 1.2), -4, .24), (sweep(110, 34, .8, .22), 0, .24))
        out(f"warden_notice_{i + 1}", big(x, 3.0, -12, 1.1), -11, window=.2)
    # Dropping in: the air it pushes down, the stop, dust.
    fall = level(lp(noise(.76, 21, .5), 1400) * env(.76, (0, .05), (.7, 1), (.76, .2)), -14)
    x = mix((fall, -3), (level(tone(210, 64, .62, 1.3, ((1, 1), (2, .5), (3, .3)), .5, 26), -14), -6), (cut(pitch(d["slam"], -6), 1.4, .7), 0, .7), (sweep(125, 28, 1.1, .28), 3, .7), (cut(pitch(d["hard"], -8), 2.0, 1), -5, .71), (cut(level(d["rubble"], -14), 1.4, .8), -10, .8), (level(d["steam"], -14), -8, .95), (servo(True, .5), -11, 1.1))
    out("warden_enter", big(x, 2.9, -12, 1.1), -11, squash=9)
    # Shields up: plates closing one after another.
    for i in range(2):
        x = mix((cut(level(pitch(d["door"], -2 - 2 * i), -14), .5), 0), (cut(pitch(d["anvil2"], -7 + i), .5), -4, .13), (cut(pitch(d["anvil"], -12), .4), -4, .24), (servo(False, .4), -8), (level(d["chain"], -14), -10, .05), (level(d["steam"], -14), -11, .3))
        out(f"warden_guard_{i + 1}", big(x, 1.3, -14, .5), -14)
        x = mix((cut(pitch(d["hard"], -3 - i), 1.4, .8), -1), (fade(chest((roar2, cut(roar, 1.1))[i], -3, -5), 0, .4), 0, .04), (level(d["disk"][i], -14), -9, .1), (sweep(140, 36, .5, .14), 1), (servo(False, .8), -9, .3))
        out(f"warden_reel_{i + 1}", big(x, 2.0, -12, .8), -12)
        x = mix((chest(cut(roar, 2.9, 1.6), -8 - i), 0), (level(tone(190, 30, 2.2, .8, ((1, 1), (2, .5), (3, .35), (5, .2)), .5, 17), -14), -8), (cut(pitch(d["slam"], -5), 1.2, .6), -2, .95), (cut(pitch(d["hard"], -9), 2.2, 1.2), -4, 1.0), (cut(level(d["disk"][2], -14), 1.4, .5), -10, 1.1), (level(d["chain"], -14), -8, 1.5), (cut(pitch(d["anvil2"], -10), .6), -5, 1.75), (level(d["hiss"], -14), -14, 1.2))
        out(f"warden_death_{i + 1}", big(x, 3.9, -11, 1.5), -11, window=.2)
    # The hum: a slow engine turning over inside a gong.
    t = np.arange(int(8 * SR)) / SR
    beat = (.62 + .38 * np.maximum(0, np.sin(2 * np.pi * 1.5 * t)) ** 2)[:, None].astype(np.float32)
    x = mix((level(lp(pitch(fit(d["drill"], 5), -9), 1200)[:len(t)], -18), -2), (level(fit(lp(pitch(loop(clip(375549, 4, 14), 7, 2), -9), 1500), 8), -18), 0), (level(tone(46, 46, 8, 1, ((1, 1), (2, .8), (3, .5), (4, .25))), -18), -4))
    out_loop("warden_loop", loop(fx(x * beat, pb.PeakFilter(230, 4, .8), pb.Distortion(6), pb.LowpassFilter(3000)), 6.0, 4 / 3), -21)


def ladder(x):
    return fx(x, pb.LowpassFilter(1900))


@group
def seraph():
    """Blink Seraph: a scream breathed in, wings, and glass played with a bow."""
    d = drone_layers()
    cries = [voice_of(433735, a, b) for a, b in ((.1, 1.5), (1.8, 3.1), (5.0, 6.6), (9.0, 10.6))]
    howl, hisses = voice_of(369589, 1.2, 4.5), [clip(160350, a, b) for a, b in ((1.33, 2.06), (2.96, 4.3), (20.45, 21.9))]
    air = lambda x: fx(x, pb.HighpassFilter(280), pb.Chorus(1.1, .35, 9, .15, .35))
    flap = lambda s: level(hp(pitch(d["wing"], s), 120), -14)
    sheen = lambda s, seconds: fade(level(fit(pitch(d["bowed"], s), seconds), -14), .15, .4)

    def voice(x, semis, breath, seconds):
        x = pitch(x, semis)
        return cut(air(mix((level(x, -14), 0), (level(shift(x, 7), -14), -9), (follow(fit(breath, len(x) / SR), x, .7), -5), (follow(fit(level(hp(d["glass"], 300), -14), len(x) / SR), x), -8))), seconds, .3)

    for i, (v, s) in enumerate(((howl, 3), (cries[0], -4), (d["glass"], 5), (howl, 6))):
        x = mix((fade(voice(v, s, hisses[1], 1.5), .3, .5), 0), (sheen(-7 + 2 * i, 1.7), -11), (flap(-2), -10, .9))
        out(f"seraph_idle_{i + 1}", big(x, 2.6, -8, 1), -17, window=.2)
    for i, v in enumerate(cries):
        x = mix((reverse(voice(v, 1 + i, hisses[0], .5)), -5), (voice(v, 2 - i, hisses[0], 1.0), 0, .4), (hp(pitch(d["wing2"], -2), 100), -5, .4))
        out(f"seraph_attack_{i + 1}", big(x, 1.7, -11, .6), -13)
        crack = level(hp(clip(269483, 2.98, 3.6), 1500), -14)
        out(f"seraph_hurt_{i + 1}", big(mix((voice(v, 5 - i, hisses[0], .4), 0), (level(hp(pitch(d["bowl"], 7), 900)[:int(.5 * SR)], -14), -6), (crack, -7)), .9, -14, .4), -14)
    for i in range(2):
        x = mix((reverse(cut(level(pitch(d["bowl3"], 4 - 3 * i), -14), .6, .3)), -5), (voice(cries[2 + i], 2, hisses[2], 1.3), 0, .5), (sheen(-3, 1.4), -7, .5), (flap(-3), -4, .45), (flap(-1), -7, .75))
        out(f"seraph_notice_{i + 1}", big(x, 2.6, -9, 1), -12, window=.2)
        # Wings folded over itself.
        x = mix((flap(-4 - i), 0), (level(d["disk"][i][:int(.4 * SR)], -14), -9, .1), (level(hp(pitch(d["bowl"], 2 - 3 * i), 500)[:int(.7 * SR)], -14), -7, .16))
        out(f"seraph_guard_{i + 1}", big(x, 1.1, -12, .5), -16)
        x = mix((voice(cries[1 - i], 4, hisses[0], .9), 0), (level(pitch(clip(269483, .1, .95), 3), -14), -7), (level(hp(pitch(d["bowl2"], 6), 500)[:int(1.1 * SR)], -14), -4), (flap(1), -4, .2), (flap(3), -7, .42))
        out(f"seraph_reel_{i + 1}", big(x, 1.7, -11, .7), -13)
        shards = level(hp(clip(344712, 1.0, 2.6), 900), -14)
        x = mix((voice(cries[2 + i], -1, hisses[2], 1.6), 0), (level(tone(1900, 210, 1.7, .9, ((1, .7), (1.5, .4), (2.02, .3)), .3, 11), -14), -13), (level(hp(pitch(d["bowl"], -4), 300)[:int(2 * SR)], -14), -5, .5), (fade(shards, .02, .8), -8, .55), (flap(-3), -4, .9), (flap(-6), -5, 1.25), (cut(pitch(d["slam"], 1), .5), -8, 1.5))
        out(f"seraph_death_{i + 1}", big(x, 3.4, -9, 1.4), -12, window=.2)
    dive = level(bp(noise(.74, 31, .2), 500, 6000) * env(.74, (0, .02), (.64, 1), (.74, .1)), -14)
    x = mix((dive, -3), (level(tone(2400, 700, .6, 1.2, ((1, .6), (1.5, .4))), -14), -14), (flap(-5), 0, .62), (flap(-2), -4, .95), (level(pitch(d["bowl2"], 2)[:int(1.6 * SR)], -14), -4, .7), (voice(howl, 4, hisses[1], 1.0), -7, .7))
    out("seraph_enter", big(x, 2.6, -9, 1), -13)
    t = np.arange(int(9 * SR)) / SR
    swell = (.55 + .45 * np.sin(2 * np.pi * .5 * t) ** 2)[:, None].astype(np.float32)
    x = mix((level(fit(d["glass"][int(.2 * SR):int(2.9 * SR)], 9) * swell, -18), -3), (level(fit(loop(d["swell"], 4, 1), 9), -18), -6), (level(bp(noise(9, 33, .5), 350, 2800) * (.7 + .3 * np.sin(2 * np.pi * 1.5 * t))[:, None].astype(np.float32), -18), -2))
    out_loop("seraph_loop", loop(x, 6.0, 2.0), -23)


@group
def cherub():
    """Null Cherub: temple bowls struck wrong, a choir that is one voice, and a short circuit."""
    d = drone_layers()
    howl, moan = voice_of(380156, 1.8, 6.5), voice_of(377337, .4, 4.0)
    bowls = [d["bowl"], d["bowl2"], d["bowl3"], clip(127167, 0, 5)]
    bent = lambda x, s, seconds, tail=.6: cut(mix((level(pitch(x, s), -14), 0), (level(pitch(x, s + .7), -14), -2)), seconds, tail)  # two strikes that disagree
    spark = lambda a, seconds: level(hp(cut(load(SRC / "396240.wav", a, a + seconds), seconds, .05), 900), -14)

    def choir(x, semis, seconds):
        x = pitch(x, semis)[:int(seconds * SR)]
        return fade(level(fx(mix((x, 0), (shift(x, 5), -4), (shift(x, 11), -7)), pb.HighpassFilter(180), pb.Chorus(.7, .4, 11, .2, .5)), -14), .15, .4)

    for i in range(4):
        x = mix((reverse(bent(bowls[i], -3 - i, .7, .3)), -5), (bent(bowls[i], -3 - i, 1.8, 1.0), 0, .66), (choir(howl, 1 + 2 * i, 1.8), -6, .2), (spark(1.7 + .5 * i, .14), -13, .66))
        out(f"cherub_idle_{i + 1}", big(x, 3.0, -7, 1.1), -17, window=.2)
        x = mix((bent(bowls[i], 2 - i, 1.0), 0), (choir(howl, 7 + i, .9), -4), (spark(2.0 + .4 * i, .3), -5), (sweep(240, 80, .25, .07), -5))
        out(f"cherub_attack_{i + 1}", big(x, 1.9, -10, .8), -13)
        x = mix((bent(bowls[i], 7 + i, .6, .4), 0), (spark(1.8 + .5 * i, .18), -4), (cut(choir(voice_of(252257), -5 + i, .4), .35, .15), -4), (cut(pitch(d["anvil"], -2), .16, .1), -8))
        out(f"cherub_hurt_{i + 1}", big(x, 1.1, -12, .5), -14)
    for i in range(2):
        rolling = level(reverse(cut(pitch(d["scrape"][1 + i], -2), 1.0, .5)), -14)
        x = mix((rolling, -6), (bent(bowls[2 - i], -5, 1.8, 1.0), 0, .75), (bent(bowls[i], -1, 1.4), -5, .95), (choir(howl, 4 + 3 * i, 1.7), -2, .5), (spark(2.2, .4), -9, .72))
        out(f"cherub_notice_{i + 1}", big(x, 3.0, -8, 1.1), -12, window=.2)
        x = mix((bent(bowls[i], 5, .7, .5), -2), (level(tone(330, 620, .35, 1, ((1, .7), (1.06, .7), (2.4, .3)), .4, 30), -14), -9), (level(d["glitch"], -14), -9), (cut(pitch(d["anvil"], -5), .2), -7, .12))
        out(f"cherub_guard_{i + 1}", big(x, 1.3, -11, .6), -16)
        # Knocked spinning: the bowl wobbles as it goes round.
        wobble = bent(bowls[2 * i], 1, 1.4, .8)
        wobble = (wobble * (.55 + .45 * np.cos(2 * np.pi * np.cumsum(np.linspace(9, 3, len(wobble))) / SR))[:, None]).astype(np.float32)
        x = mix((wobble, 0), (cut(pitch(d["hard"], 2), .5), -3), (choir(howl, 9, .7), -5, .03), (spark(2.4 + i, .5), -7, .06))
        out(f"cherub_reel_{i + 1}", big(x, 2.0, -10, .8), -13)
        x = mix((choir(howl, 5 - 2 * i, 2.2), -1), (level(tone(520, 40, 2.0, .8, ((1, .6), (1.06, .6), (2.4, .3)), .6, 14), -14), -9), (bent(bowls[0], -7, 2.2, 1.4), -1, .5), (spark(1.7, 1.2), -8, .2), (bent(bowls[3], -12, 1.6, 1.0), 0, 1.25), (cut(pitch(d["slam"], -2), .7), -6, 1.3), (level(d["glitch"], -14), -9, 1.6))
        out(f"cherub_death_{i + 1}", big(x, 3.6, -8, 1.4), -12, window=.2)
    ringing = level(tone(1400, 310, .74, 1.1, ((1, .6), (1.06, .6), (2.4, .3)), .5, 24), -14)
    x = mix((ringing, -10), (spark(1.7, .7), -11), (bent(bowls[1], -6, 2.0, 1.2), 0, .7), (cut(pitch(d["hard"], -3), 1.2, .7), -5, .7), (sweep(130, 40, .6, .16), 0, .7), (choir(howl, 2, 1.3), -8, .7))
    out("cherub_enter", big(x, 2.8, -9, 1.1), -13)
    t = np.arange(int(9 * SR)) / SR
    steady = loop(clip(170671, 1.0, 8.5), 5.5, 1.5)
    x = mix((level(fit(pitch(steady, -5), 9), -18), -1), (level(fit(pitch(steady, -4.3), 9), -18), -4), (level(fit(hp(load(SRC / "396240.wav", 1.7, 4.2), 1200), 9) * (np.sin(2 * np.pi * .5 * t) > .55)[:, None], -18), -13), (level(tone(311, 311, 9, 1, ((.5, .8), (1, .4), (1.5, .2)), .5, 4), -18), -8))
    out_loop("cherub_loop", loop(x, 6.0, 2.0), -23)


# --- The site crew ------------------------------------------------------------------------

@group
def crew(calls=False):
    """Six people on a building site, heard across it: their own voice, and the radio on their chest a beat behind."""
    cuts = {} if calls else json.loads((CREW / "cuts.json").read_text())
    # How each one is hurt, and how each one dies: real grunts, chosen to sit near the speaking voice.
    pain = {
        "rigger": (1, [(218895, 1.2, 1.6), (218895, 4.17, 4.53), (319104, 2.8, 3.25)], [(218894, 10.54, 11.2), (166943, 7.02, 8.2)]),
        "groundworker": (-4, [(256603, .27, .9), (256603, 3.63, 4.18), (256603, 6.97, 7.56)], [(218893, 7.7, 8.66), (166943, 4.95, 6.3)]),
        "welder": (-2, [(218895, 0, .48), (218895, 5.77, 6.14), (319104, 3.73, 4.18)], [(218894, 6.12, 6.72), (218893, 3.53, 4.15)]),
        "sprayer": (0, [(242622, .06, .4), (242623, .02, .4), (384213, .66, 1.2)], [(169811, .32, 1.3), (384213, 1.9, 2.9)]),
        "foreman": (-3, [(218894, 0, .55), (218894, 4.05, 4.5), (218895, 8.31, 8.7)], [(166943, 4.95, 6.2), (218894, 10.54, 11.2)]),
        "carpenter": (0, [(218895, 9.73, 10.08), (128227, 1.18, 1.6), (319104, 4.67, 5.06)], [(218893, 5.93, 6.56), (166943, 7.02, 8.0)]),
    }
    muffled = {"sprayer": 3600, "welder": 5200, "carpenter": 5600}  # respirator, mask on the forehead, dust mask
    static = fx(clip(396240, 1.7, 4.2), pb.HighpassFilter(900), pb.LowpassFilter(3200))

    def squelch(seconds, s):
        return level(bp(noise(seconds, s, .2), 700, 3400) * env(seconds, (0, 1), (seconds * .7, .7), (seconds, 0)), -14)

    def speak(worker, x, loud):
        """Shouted lines carry by themselves. Muttered ones are mostly radio."""
        x = level(fx(x, pb.HighpassFilter(110)), -14)
        if worker in muffled:
            x = level(fx(x, pb.LowpassFilter(muffled[worker]), pb.PeakFilter(900, 5, 1.2)), -14)
        radio = fx(x, pb.HighpassFilter(480), pb.LowpassFilter(3000), pb.PeakFilter(1500, 7, 1), pb.Distortion(18), pb.Compressor(-24, 4, 3, 60))
        bed = follow(fit(static, len(x) / SR), x, .5)
        air = fx(x, pb.PeakFilter(2600, 4, .8), pb.Distortion(4 if loud else 1), pb.Compressor(-18, 3, 4, 80))
        if loud:
            return mix((air, 0), (level(radio, -14), -11, .035), (level(bed, -14), -26), (squelch(.05, 7), -17, len(x) / SR + .04))
        return mix((squelch(.07, 5), -9), (level(radio, -14), 0, .07), (air, -9, .07), (level(bed, -14), -19, .07), (squelch(.09, 6), -8, len(x) / SR + .08))

    def line(worker, mood, i):
        name, a, b, _ = cuts[f"{worker}.{mood}.{i}"]
        return fade(trim(load(CREW / name, max(0, a - .02), b + .04), -34), .004, .05)

    if calls:
        # Recorded later from the same six voices (act-crew-more.py); picks.json says which take of each: [file, start, end].
        for name, (take, a, b) in json.loads((CREW / "picks.json").read_text()).items():
            out(f"crew_{name}", speak(name.split("_")[0], fade(trim(load(CREW / take, max(0, a - .02), b + .04), -34), .004, .05), True), -13, window=.2)
        return

    parts = [("spot_1", 0), ("spot_2", 1), ("spot_3", 2), ("reload_1", 3), ("reload_2", 4), ("down", 5), ("push", 6)]
    for worker, (semis, hurts, deaths) in pain.items():
        for name, i in parts:
            out(f"crew_{worker}_{name}", speak(worker, line(worker, "shout", i), True), -13, window=.2)
        for i in range(3):
            out(f"crew_{worker}_idle_{i + 1}", speak(worker, line(worker, "mutter", i), False), -17, window=.2)
            out(f"crew_{worker}_hurt_{i + 1}", speak(worker, pitch(voice_of(*hurts[i]), semis), True), -14)
        for i in range(2):
            x = speak(worker, pitch(voice_of(*deaths[i]), semis - 1), True)
            out(f"crew_{worker}_death_{i + 1}", mix((x, 0), (squelch(.5, 60 + i) * env(.5, (0, 0), (.05, 1), (.5, 0)), -15, len(x) / SR)), -13)


@group
def crew_calls():
    """What they shout when the Warden goes down. <crew takes> is the folder act-crew-more.py wrote."""
    crew(calls=True)


def run(name):
    try:
        GROUPS[name]()
    except Exception as error:
        import traceback
        raise RuntimeError(f"group {name}: {traceback.format_exc()}") from error
    return name


if __name__ == "__main__":
    wanted = sys.argv[3:] or [g for g in GROUPS if g != "crew_calls"]
    with ProcessPoolExecutor(2) as pool:
        for done in pool.map(run, wanted):
            print("built", done, flush=True)
