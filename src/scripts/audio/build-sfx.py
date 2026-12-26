"""Builds assets/audio/bank/*.ogg: every recorded and designed sound effect in the game.

  python src/scripts/audio/build-sfx.py <sources> [name-prefix ...]

<sources> is a folder holding checkouts of the libraries listed in
assets/audio/CREDITS.md (ff, meta, kenney, oga-N). With prefixes, only matching groups
are rebuilt. The singing is recorded by sing-takes.py. One-shots are levelled to one loudness, so the numbers in
src/modules/sound_bank.ts ARE the mix. Needs numpy scipy pedalboard pyroomacoustics ffmpeg.
"""
import sys
import zlib
from concurrent.futures import ProcessPoolExecutor
from glob import glob
from pathlib import Path

import numpy as np
import pedalboard as pb

from audiolib import *
from singer import AGES, LYRIC, sing

SRC = Path(sys.argv[1])
SUNG = str(SRC / "sung")
OUT = Path(__file__).resolve().parents[3] / "assets/audio/bank"
ONE_SHOT, GUN = -15.0, -9.0

FF = SRC / "ff/Prepared SFX"
FOLEY = SRC / "ff/Master Tracks"
META = SRC / "meta/corpora/oculus-audio-pack/ogg"
IMPACT = SRC / "kenney/kenney_impact-sounds/Audio"
CREATURE1 = SRC / "oga-10/80-cc0-creature-sfx/80-CC0-creature-SFX_0"
CREATURE2 = SRC / "oga-10/80-cc0-creture-sfx-2/80-CC0-creature-sfx-2"
FALLING = SRC / "oga-10/75-cc0-breaking-falling-hit-sfx/sfx_breaking_and_falling"
MAGIC = SRC / "oga/150-combat-sound-effects/150gameeffectsounds/04_magic_spells"
BLAST = SRC / "oga/150-combat-sound-effects/150gameeffectsounds/03_explosions_destruction"
ELECTRIC = SRC / "oga-8/electricity-game-sound-pack"
SCIFI = SRC / "oga-10/50-cc0-sci-fi-sfx/sci-fi-sfx"
MISC = SRC / "oga-10/misc-sfx-pack/SFX/SFX"

GROUPS = {}


def group(fn):
    GROUPS[fn.__name__] = fn
    return fn


def seed(name):
    return zlib.crc32(name.encode())


def meta(name, start=0.0, end=None):
    return load(glob(str(META / f"{name}.ogg"))[0], start, end)


def out(name, x, target=ONE_SHOT, channels=1, window=0.1, squash=7.0, quality=5):
    x = level(fade(x, 0.0005, 0.02), target, window=window, squash=squash)
    save(OUT / f"{name}.ogg", x, channels, quality)


def out_loop(name, x, target=-22.0, channels=1, quality=4):
    save(OUT / f"{name}.ogg", limit(x * db(target - loudness(x, 3.0)), -2), channels, quality)


# --- Guns -----------------------------------------------------------------------------
# Close and mid-distance recordings of the same calibre: the close mic gives the crack and
# the action, the mid mic gives the size. A synthesized sub adds the chest hit a mic loses.

GUNS = {
    # name: close (file, onsets), mid (file, onsets), length, sub (from, to, decay, dB), pitch, drive, air dB
    "rifle": (("AR-15/D_32P", [.70, 5.64]), ("AR-15/D_24P", [.54, 3.91]), .42, (150, 52, .060, -5), 0, 9, 5),
    "smg": (("Carl Gustav M45/G_31P", [.31, 3.50, 6.72]), ("Carl Gustav M45/G_20P", [.34, 2.25]), .30, (170, 64, .040, -9), .8, 7, 4),
    "lmg": (("AK-47/C_28P", [.61, 3.25, 6.02, 9.15]), ("AK-47/C_31P", [.33, 4.41]), .46, (140, 46, .075, -3), -1.6, 11, 4),
    "dmr": (("SKS/U_14P", [3.57, 6.75, 10.21, 13.29]), ("SKS/U_19P", [2.61, 8.01, 12.78]), .55, (135, 44, .085, -3), -.6, 9, 5),
    "pistol": (("Walther PPQ/X_39P", [1.40, 6.44, 10.66]), ("1911/A_34P", [1.54, 6.65]), .36, (165, 58, .050, -6), -.5, 8, 5),
    "akimbo": (("PPSh/P_30P", [.96, 4.38, 8.24, 11.42]), ("PPSh/P_16P", [5.25, 9.04]), .28, (175, 66, .038, -9), 1.0, 7, 4),
    "shotgun": (("Nova/O_21P", [.43, 3.46]), ("Nova/O_17P", [.69, 3.70]), .75, (120, 38, .120, -1), -.6, 10, 5),
    "sniper": (("Mosin Nagant/M_21P", [1.03, 5.01, 9.15, 14.13]), ("Tikka/W_24P", [.75, 5.37]), .95, (125, 34, .150, 0), -1.2, 10, 6),
    "flak": (("Mossberg/N_30P", [1.69, 4.96]), ("Mossberg/N_26P", [.78, 4.57, 7.94]), .80, (105, 33, .170, -1), -3.4, 13, 3),
}


def gun_body(gun, i):
    (cf, ct), (mf, mt), length, (f0, f1, decay, sub_db), semis, drive, air = GUNS[gun]
    close = level(shot(FF / f"{cf}.wav", ct[i % len(ct)], length), -10)
    mid = level(shot(FF / f"{mf}.wav", mt[(i // 2 + i) % len(mt)], length), -10)
    tune = semis + (0 if i < len(ct) else [.35, -.35][i % 2])
    close, mid = pitch(close, tune), pitch(mid, tune - 1)
    crack = hp(close, 1800) * env(len(close) / SR, (0, 1), (.03, 1), (.12, .15), (.4, 0))[:len(close)]
    x = mix((close, 0), (hp(mid, 110), -4), (crack, 1),
            (sweep(f0, f1, length, decay), sub_db + 1, .001))
    x = fx(x, pb.HighpassFilter(28), pb.LowShelfFilter(110, 2.5, .7), pb.PeakFilter(420, -2.5, .9),
           pb.PeakFilter(2600, 2.5, .8), pb.HighShelfFilter(6500, air, .7),
           pb.Compressor(-20, 3.5, 2.5, 70), pb.Distortion(drive * .55), pb.Gain(-3))
    return fade(x[:int(length * SR)], 0, length * .5)


@group
def guns():
    for gun in GUNS:
        for i in range(4):
            out(f"gun_{gun}_{i + 1}", gun_body(gun, i), GUN, 2, window=.06, squash=10)


TAILS = {"light": ("smg", 1.5), "medium": ("rifle", 2.0), "heavy": ("shotgun", 2.8)}


@group
def gun_tails():
    """What the space does to a shot. Separate files, so one gun reads as indoors or outdoors."""
    for size, (gun, length) in TAILS.items():
        for i in range(2):
            body = gun_body(gun, i)
            for space in ("hall", "street"):
                if space == "hall":
                    wet = convolve(hp(body, 70), room("hall"), 0, None, length)
                    wet = fx(wet, pb.PeakFilter(300, 3, .7), pb.HighShelfFilter(4500, -3, .7), pb.Compressor(-26, 2.5, 5, 180))
                else:
                    (mf, mt) = GUNS[gun][1]
                    natural = fade(load(FF / f"{mf}.wav", mt[i % len(mt)] + .09, mt[i % len(mt)] + .09 + length), .02, length * .5)
                    slap = convolve(hp(body, 120), room("street"), 0, None, length)
                    wet = mix((level(natural, -20), 1), (level(slap, -20), 0, .035))
                    wet = fx(wet, pb.HighpassFilter(60), pb.HighShelfFilter(3500, -4, .7), pb.Compressor(-30, 2.5, 8, 220))
                    wet = width(wet, 1.4)
                out(f"tail_{size}_{'in' if space == 'hall' else 'out'}_{i + 1}", fade(wet, .008, length * .5), -17, 2, window=.2)


@group
def gun_far():
    """The same guns heard from across the street: enemy and team-mate fire."""
    for size, gun in (("light", "smg"), ("medium", "rifle"), ("heavy", "shotgun")):
        (mf, mt) = GUNS[gun][1]
        for i in range(3):
            x = shot(FF / f"{mf}.wav", mt[i % len(mt)], .7)
            x = pitch(x, [0, -.5, .4][i])
            x = mix((level(x, -14), 0), (level(convolve(x, room("street"), 0, None, 1.3), -14), -7, .02))
            x = fx(x, pb.HighpassFilter(70), pb.LowpassFilter(6500), pb.Compressor(-22, 3, 4, 90))
            out(f"far_{size}_{i + 1}", x, -11, 1, squash=9)


@group
def shell_casings():
    for i in range(3):
        out(f"casing_concrete_{i + 1}", fx(meta(f"BLLTShel_ShellCasingConcrete_OS_0{i + 1}"), pb.HighpassFilter(900)), -20)
        out(f"casing_metal_{i + 1}", meta(f"BLLTShel_ShellCasingMetal_OS_0{i + 1}"), -20)
        thud = pitch(meta(f"BLLTShel_ShellCasingConcrete_OS_0{i + 1}"), -9)
        out(f"casing_shell_{i + 1}", mix((thud, 0), (lp(meta(f"PLASImpt_PlasticObjDrop_OS_01"), 3500)[:len(thud)], -4)), -20)


# --- Reload and handling foley: real magazines, bolts and pumps, one step per file ----------

STEPS = {
    # name: file, start, end, semitones, low-end body dB
    "magout_rifle": ("AR-15/D_5", 1.20, 1.62, 0), "magin_rifle": ("AR-15/D_4", .92, 1.42, 0),
    "bolt_rifle": ("AR-15/D_14", .50, 1.05, 0), "boltdrop_rifle": ("AR-15/D_13", 1.20, 1.50, 0),
    "magout_pistol": ("Walther PPQ/X_5", 1.33, 1.60, 0), "magin_pistol": ("Walther PPQ/X_4", .86, 1.15, 0),
    "slide_pistol": ("Walther PPQ/X_14", .74, 1.10, 0), "slidedrop_pistol": ("Walther PPQ/X_11", .75, .92, 0),
    "magout_smg": ("Carl Gustav M45_Swedish K/G_8", .48, .75, 0), "magin_smg": ("Carl Gustav M45_Swedish K/G_10", .24, .62, 0),
    "bolt_smg": ("Carl Gustav M45_Swedish K/G_10", 1.0, 1.40, 0),
    "drumout": ("PPSh/P_8", .80, 1.15, -4), "drumin": ("PPSh/P_8", 2.78, 3.25, -4), "bolt_lmg": ("AK-47/C_14", .26, .75, -3),
    "shell_1": ("Nova/O_3", 1.34, 1.98, 0), "shell_2": ("Nova/O_3", 6.92, 7.48, 0), "shell_3": ("Nova/O_3", 14.84, 15.40, 0),
    "pump": ("Nova/O_6", 1.02, 1.62, 0),
    "boltup": ("Tikka/W_6", 1.02, 1.22, 0), "boltback": ("Tikka/W_9", .40, .72, 0), "boltfwd": ("Tikka/W_12", .50, .86, 0),
    "round_in": ("Tikka/W_21", .28, .55, 0), "boltcycle": ("Tikka/W_16", .38, 1.32, 0),
}


@group
def handling():
    for name, (path, a, b, semis) in STEPS.items():
        x = pitch(trim(load(FOLEY / f"{path}.wav", a, b)), semis)
        thump = sweep(190, 95, min(.12, len(x) / SR), .03)
        x = fx(mix((x, 0), (thump, -20)), pb.HighpassFilter(90), pb.PeakFilter(320, 5, .7), pb.PeakFilter(2400, 2, .9),
               pb.HighShelfFilter(7500, -3.5, .7), pb.Compressor(-24, 3, 3, 60), pb.Distortion(3))
        out(f"rl_{name}", x, -16)
    for i, f in enumerate(("AR-15/D_16", "Walther PPQ/X_18", "Nova/O_8")):
        out(f"dry_{i + 1}", fx(trim(load(FOLEY / f"{f}.wav"))[:int(.12 * SR)], pb.PeakFilter(900, 5, .8), pb.HighShelfFilter(8000, -5, .7)), -18)
    for i in range(4):
        out(f"gear_{i + 1}", hp(meta(f"CLOTHMvmt_MovementWithGear_OS_0{i + 1}"), 110), -20)
        out(f"cloth_{i + 1}", hp(meta(f"CLOTHMvmt_ClothingMovement_OS_0{i + 1}"), 140), -20)
    for i, f in enumerate(("AK-47/C_10", "SKS/U_6")):
        rattle = trim(load(FOLEY / f"{f}.wav"))[:int(.35 * SR)]
        out(f"equip_{i + 1}", mix((level(meta(f"CLOTHMvmt_MovementWithGear_OS_0{i + 2}"), -15), 0), (level(rattle, -15), -3, .13)), -17)


# --- Flamethrower: pressurised fuel, roar and crackle as separate loops the throttle mixes ----

@group
def flame():
    jet = load(MISC / "Flame.ogg", .05, 4.95)
    idle = load(MISC / "FlameIdle.ogg", .05, 4.95)
    big = load(glob(str(SRC / "oga*/**/LEGIT_FIR_Fire_Staff 25-Audio.wav"), recursive=True)[0], .9, 6.6)
    sub = load(SRC / "oga-5/some-sounds-0/all-in-one_0/fire seamless.wav")
    gas = load(SRC / "oga-3/compressed-gas-leak-sfx/compressed_gas_leak_0.ogg")
    crackle = load(glob(str(SRC / "oga-10/**/torchBurning.ogg"), recursive=True)[0], 5, 30)

    def tiled(x, seconds, cross=.5):
        step, n = len(x) - int(cross * SR), int(seconds * SR)
        y = np.zeros((n + len(x), 2), np.float32)
        ramp = np.sin(np.linspace(0, np.pi / 2, int(cross * SR)))[:, None]
        for k in range(n // step + 1):
            seg = x.copy()
            seg[:len(ramp)] *= ramp
            seg[-len(ramp):] *= ramp[::-1]
            y[k * step:k * step + len(seg)] += seg
        return y[len(ramp):n]

    # Low roar: burning mass. Two reads at different speeds hide the source loop.
    roar = mix((level(tiled(jet, 11), -15), 0), (level(tiled(pitch(jet, -5), 11), -15), 0),
               (level(lp(tiled(big, 11), 900), -15), 1), (level(lp(tiled(sub, 11), 160), -15), -5))
    roar = fx(roar, pb.HighpassFilter(38), pb.PeakFilter(95, 4, .7), pb.PeakFilter(520, 2, .8),
              pb.Compressor(-24, 3, 12, 160), pb.Distortion(5), pb.LowpassFilter(5200))
    out_loop("flame_roar", loop(width(roar, 1.5), 8.5, 1.0), -20, 2)
    # High pressure: fuel tearing out of the nozzle.
    hiss = mix((level(tiled(gas, 11, .25), -18), -6), (level(hp(tiled(pitch(jet, 9), 11), 1100), -18), 0),
               (level(bp(noise(11, 3, .35), 900, 7000), -18), -7))
    flutter = 1 + .28 * lp(noise(11, 4), 22) / .05 * .2
    hiss = fx(hiss * np.clip(flutter, .5, 1.6), pb.HighpassFilter(650), pb.PeakFilter(2300, 3, .7), pb.HighShelfFilter(8000, -5, .7),
              pb.Compressor(-26, 3, 4, 80))
    out_loop("flame_hiss", loop(width(hiss, 1.4), 7.3, 1.0), -22, 2)
    out_loop("flame_pilot", loop(mix((level(tiled(idle, 7), -20), 0), (level(hp(tiled(gas, 7, .25), 2500), -20), -14)), 5.1, .8), -24)
    burn = mix((level(crackle[:int(11 * SR)], -18), 0), (level(tiled(idle, 11), -18), -3), (level(pitch(crackle[int(8 * SR):], -5)[:int(11 * SR)], -18), -3))
    out_loop("fire_burn", loop(fx(burn, pb.Compressor(-26, 4, 2, 60)), 9.0, 1.0), -22)
    staff = [load(glob(str(SRC / f"oga*/**/LEGIT_FIR_Fire_Staff {n}-Audio.wav"), recursive=True)[0], 0, 2.4) for n in (17, 19, 1)]
    for i, s in enumerate(staff[:2]):
        x = mix((level(trim(s), -13), 0), (level(load(SRC / "oga-10/catching-fire/flame_0.ogg"), -13), -1), (sweep(120, 42, .5, .13), -6),
                (level(trim(load(SRC / "oga-12/flare-ignition/ignition.flac")), -13), -9))
        out(f"flame_ignite_{i + 1}", fade(fx(x, pb.Compressor(-20, 3, 6, 120), pb.Distortion(4))[:int(1.5 * SR)], 0, .9), -11, 2)
    for i in range(2):
        tail = pitch(big[int((1 + i) * SR):int((3 + i) * SR)], -3 - i)
        x = lp(tail, 1800) * env(len(tail) / SR, (0, 1), (.15, .5), (.6, .15), (1.5, 0))[:len(tail)]
        x = mix((level(x, -15), 0), (level(gas[:int(.5 * SR)] * env(.5, (0, 1), (.12, .4), (.5, 0)), -15), -13))
        out(f"flame_release_{i + 1}", fade(x[:int(1.4 * SR)], 0, .6), -14, 2)


# --- Movement ---------------------------------------------------------------------------

@group
def footsteps():
    grit = [load(IMPACT / f"footstep_concrete_00{i}.ogg") for i in range(5)]
    snow = [load(IMPACT / f"footstep_snow_00{i}.ogg") for i in range(5)]
    for surface, source in (("concrete", "Concrete"), ("metal", "Metal"), ("wood", "Wood"), ("dirt", "Dirt")):
        for i in range(5):
            for gait in ("walk", "run"):
                base = level(trim(meta(f"FEETHmn_Shoe{source}{gait.title()}_OS_0{i + 1}")), -15)
                top = level(trim(grit[(i + 2) % 5] if surface != "dirt" else snow[i]), -15)
                x = mix((base, 0), (hp(top, 500), {"concrete": -3, "metal": -9, "wood": -8, "dirt": -8}[surface], .004))
                if surface == "metal":  # the deck rings a little under a boot
                    ring = level(trim(load(IMPACT / f"impactPlate_light_00{i}.ogg")), -15)
                    x = mix((x, 0), (fade(lp(ring, 3800)[:int(.28 * SR)], 0, .2), -9))
                x = fx(x, pb.HighpassFilter(55), pb.PeakFilter(180, 2 if gait == "run" else 0, .8), pb.Compressor(-22, 3, 4, 60))
                out(f"step_{surface}_{gait}_{i + 1}", x, -17)
        for i in range(2):
            land = level(trim(meta(f"FEETHmn_Shoe{source}Land_OS_0{i + 1}")), -13)
            gear = level(hp(meta(f"CLOTHMvmt_MovementWithGear_OS_0{i + 1}"), 200), -13)
            x = mix((land, 0), (level(trim(grit[i + 1]), -13), -5), (sweep(95, 48, .22, .06), -9), (gear, -8, .02))
            out(f"land_{surface}_{i + 1}", x, -14)
    for i in range(3):
        push = level(trim(grit[i]), -15)
        out(f"jump_{i + 1}", mix((level(hp(meta(f"CLOTHMvmt_ClothingMovement_OS_0{i + 1}"), 150), -15), 0), (push, -5)), -18)
    # Heavy, wet, uneven: the same floor under the infected.
    for i in range(4):
        drag = level(pitch(trim(meta(f"FEETHmn_ShoeDirtWalk_OS_0{i + 1}")), -3), -15)
        out(f"step_zombie_{i + 1}", mix((drag, 0), (level(pitch(trim(grit[i]), -4), -15), -3)), -17)


# --- Impacts ----------------------------------------------------------------------------

@group
def impacts():
    """One voice per material. The first 20 ms say "bullet"; what follows says what it hit, and has to
    outlast the gunshot it is heard under: grit, ring, splinters, shards, splash."""
    crack = load(SRC / "oga-6/various-sound-effects-0/snd_bullethit.wav")
    rocks = [load(FALLING / f"bfh1_rock_{n}.ogg") for n in ("falling_01", "falling_09", "breaking_02", "falling_02", "falling_03")]
    WOOD = SRC / "oga-10/100-cc0-metal-and-wood-sfx/100-CC0-wood-metal-SFX"
    WATER = SRC / "oga-10/100-cc0-sfx/100-CC0-SFX_0"

    def snap(i, decay=.035):
        n = bp(noise(.12, 30 + i), 1200, 9000) * env(.12, (0, 1), (decay, .2), (.12, 0))
        return level(n, -14)

    def kenney(name, i, semis=0.0):
        return level(pitch(trim(load(IMPACT / f"impact{name}_00{i}.ogg")), semis), -14)

    def tail(x, seconds, start=0.0):
        return level(fade(trim(x)[int(start * SR):int((start + seconds) * SR)], .002, seconds * .6), -14)

    def ring(i, *partials):
        """A struck plate: inharmonic partials, the high ones dying first."""
        t = np.arange(int(.75 * SR)) / SR
        rng = np.random.default_rng(140 + i)
        base = 1050 * 2 ** (rng.uniform(-5, 5) / 12)
        x = sum(g * np.sin(2 * np.pi * base * r * t + rng.uniform(0, 6)) * np.exp(-t / d) for r, g, d in partials)
        return level(np.stack([x, x], 1).astype(np.float32), -14)

    def write(name, i, *layers, **kw):
        x = fx(mix(*layers), pb.HighpassFilter(80), pb.Compressor(-20, 3, 2, 60), *kw.get("tone", ()))
        out(f"hit_{name}_{i + 1}", x, kw.get("target", -14))

    for i in range(5):
        tune = [-1.5, 1, 0, 2, -.6][i]
        # Concrete: hard and dry, then grit raining on the slab.
        grit = hp(tail(rocks[i], .7), 700)
        write("concrete", i, (snap(i), 1), (level(pitch(crack, -2 + i * .7), -14), -4), (kenney("Mining", i, tune), -2), (grit, -6, .05))
        # Brick: hollower and softer, chunks instead of grit.
        chunks = lp(tail(pitch(rocks[(i + 2) % 5], -4), .65), 3800)
        write("brick", i, (lp(snap(i + 5), 4500), -3), (kenney("Mining", (i + 1) % 5, -5 + tune), 0), (kenney("Generic_light", i, -4), -3), (chunks, -4, .035),
              tone=(pb.PeakFilter(480, 4, .9), pb.HighShelfFilter(5000, -5, .7)))
        # Metal: a plate that keeps ringing.
        write("metal", i, (snap(i, .015), -1), (kenney("Plate_heavy", i, tune), -2), (kenney("Metal_medium", i, 3 + tune), -3),
              (ring(i, (1, 1, .22), (1.51, .7, .17), (2.76, .6, .11), (4.1, .4, .06), (5.4, .3, .04)), -5, .002))
        # Wood: a knock with a body, then fibres tearing.
        split = hp(tail(load(WOOD / f"wood_{['cracking_01', 'cracking_02', 'breaking_01', 'cracking_03', 'breaking_02'][i]}.ogg"), .4), 500)
        write("wood", i, (snap(i), -7), (kenney("Wood_heavy", i, tune), 0), (kenney("Plank_medium", i, tune), -3, .004), (split, -5, .025),
              tone=(pb.PeakFilter(320, 3, .9),))
        # Glass: the break, then shards tinkling down.
        smash = tail(load(FALLING / f"bfh1_glass_breaking_0{i + 1}.ogg"), .5)
        shards = hp(tail(load(FALLING / f"bfh1_glass_falling_0{i % 4 + 1}.ogg"), .9), 1500)
        write("glass", i, (snap(i, .02), -3), (kenney("Glass_heavy", i, tune), -1), (smash, -2), (shards, -5, .12), tone=(pb.HighShelfFilter(6000, 3, .7),))
        # Dirt: a thud with no edge and a spray of soil.
        spray = tail(meta(f"FEETHmn_ShoeDirtRun_OS_0{i + 1}"), .35)
        write("dirt", i, (kenney("Soft_heavy", i, -2 + tune), 0), (hp(spray, 600), 1, .012), (lp(snap(i), 2200), -8), (sweep(130, 60, .12, .03), -9),
              tone=(pb.LowpassFilter(5500),))
        # Rubber: a short dead slap, and the tyre letting go of some air.
        hiss = level(bp(noise(.32, 170 + i), 2500, 7500) * env(.32, (0, 0), (.02, 1), (.1, .4), (.32, 0)), -14)
        write("rubber", i, (kenney("Punch_medium", i, -3 + tune), 0), (kenney("Soft_medium", i, 3), -3), (sweep(210, 95, .14, .03), -4), (hiss, -13, .015),
              tone=(pb.LowpassFilter(5000),))
        # Water: the slap of the surface, the splash, drops coming back down.
        splash = level(pitch(trim(load(WATER / f"splash_0{i % 2 + 1}.ogg")), [5, 3, 7, 6, 4][i])[:int(.7 * SR)], -14)
        write("water", i, (hp(snap(i, .02), 1500), -5), (kenney("Soft_medium", i, 5), -5), (fade(splash, 0, .4), 0, .004), (sweep(620, 240, .09, .025), -6))
        punch = level(trim(load(IMPACT / f"impactPunch_heavy_00{i}.ogg")), -14)
        wet = level(meta(f"GORESqsh_BloodSquishSlimy_OS_0{i % 4 + 1}", .05 + .12 * i, .5 + .12 * i), -14)
        write("flesh", i, (punch, 0), (hp(wet, 500), -4), (lp(snap(i), 4000), -8))
        clang = level(trim(load(IMPACT / f"impactMetal_heavy_00{i}.ogg")), -14)
        shell = level(trim(load(IMPACT / f"impactPlate_medium_00{i}.ogg")), -14)
        write("armor", i, (snap(i, .015), 0), (pitch(clang, 5), -2), (shell, -3), (sweep(210, 90, .15, .035), -8))
    for i in range(3):
        skull = level(meta(f"GOREBone_SkullCracking_OS_0{i % 2 + 1}", .1 + .18 * i, .55 + .18 * i), -13)
        punch = level(trim(load(IMPACT / f"impactPunch_heavy_00{i + 1}.ogg")), -13)
        ping = level(pitch(trim(load(IMPACT / f"impactBell_heavy_00{i}.ogg")), 12)[:int(.35 * SR)], -13)
        out(f"headshot_{i + 1}", fx(mix((skull, 0), (punch, -2), (fade(hp(ping, 1500), 0, .25), -7), (snap(i, .02), -2)), pb.Compressor(-18, 3, 2, 60)), -13)
    for i in range(5):  # A deflected round tumbling away: a whine that falls and flutters.
        rng = np.random.default_rng(200 + i)
        t = np.arange(int(rng.uniform(.55, .85) * SR)) / SR
        f = rng.uniform(1900, 3300) * 2 ** (-t * rng.uniform(1.2, 2.4)) * (1 + .012 * np.sin(2 * np.pi * rng.uniform(28, 46) * t))
        phase = 2 * np.pi * np.cumsum(f) / SR
        flutter = .55 + .45 * np.sin(2 * np.pi * np.cumsum(rng.uniform(38, 60) * np.exp(-t)) / SR)
        whine = (np.sin(phase) + .35 * np.sin(2.01 * phase) + .15 * np.sin(3.03 * phase)) * flutter
        air = bp(noise(len(t) / SR, 210 + i), 1500, 6000)[:len(t)]
        shape = np.minimum(1, t / .012) * np.exp(-t / .2)
        x = (whine[:len(air), None] * .5 + air * .5 * flutter[:len(air), None]) * shape[:len(air), None]
        out(f"ricochet_{i + 1}", fade(x.astype(np.float32), 0, .15), -17)
    for i in range(5):  # supersonic near miss: a crack, then the air closing
        rng = np.random.default_rng(80 + i)
        n = bp(noise(.32, 60 + i, .2), 700, 6500)
        t = np.arange(len(n)) / SR
        f = 2600 * 2 ** (-t * rng.uniform(4, 6))
        tone = np.sin(2 * np.pi * np.cumsum(f) / SR)[:, None] * .18
        body = (n + tone) * env(.32, (0, 0), (.02, 1), (.08, .45), (.32, 0))
        out(f"whizz_{i + 1}", mix((level(body, -15), 0), (level(crack, -15), -3 if i % 2 else -7)), -16)
    # Melee
    for i in range(3):
        out(f"swing_{i + 1}", pitch(meta(f"SWSH_Swoosh_OS_0{i + 1}"), -2), -18)
        kick = level(meta(f"FGHTImpt_Kick_OS_0{i + 1}"), -12)
        out(f"melee_hit_{i + 1}", mix((kick, 0), (level(trim(load(IMPACT / f"impactPunch_heavy_00{i}.ogg")), -12), 0), (level(meta(f"GOREBone_BonesBreaking_OS_0{i + 1}", .1, .6), -12), -9, .02)), -12)


@group
def explosions():
    crunch = [load(f) for f in sorted(glob(str(BLAST / "explosion_crunch_*.wav")))]
    low = [load(f) for f in sorted(glob(str(BLAST / "low_frequency_explosion_*.wav")))]
    metal = load(glob(str(SRC / "oga*/**/ExplosionMetal.wav"), recursive=True)[0])
    chunky = load(SRC / "oga-11/chunky-explosion/Chunky Explosion.mp3")
    cannon = load(SRC / "oga-9/cannon-fire/cannon_fire_0.ogg")
    rocks = level(meta("DOORMetl_GarageDoorClose_OS_01", 9.35, 10.0), -14)
    fall = [level(load(FALLING / f"bfh1_rock_falling_0{k}.ogg"), -14) for k in (1, 3, 5, 7)]
    for i in range(3):
        x = mix((level(crunch[[1, 2, 4][i]], -9), 0), (level(trim(chunky)[:int(2.4 * SR)], -9), -2), (level(cannon, -9), -4),
                (level(low[i % 2], -9), -3), (level(shot(FF / "Mossberg/N_26P.wav", [.78, 4.57, 7.94][i], .8), -9), -3),
                (sweep(95, 27, 1.1, .32), -1), (fall[i], -13, .35), (fall[i + 1], -15, .62))
        x = fx(convolve(x, room("street"), -15, 0), pb.HighpassFilter(26), pb.PeakFilter(330, -2, .8), pb.HighShelfFilter(5000, 3, .7),
               pb.Compressor(-18, 3.5, 6, 200), pb.Distortion(7))
        out(f"explosion_{i + 1}", fade(x[:int(2.8 * SR)], 0, 1.4), -7, 2, squash=9)
        far = lp(convolve(x, room("street"), -4, 0), 620)
        out(f"explosion_far_{i + 1}", fade(far[:int(3 * SR)], 0, 1.6), -14, 1, window=.2)
    x = mix((level(metal, -10), 0), (rocks, -3), (level(crunch[3], -10), -2), (sweep(80, 30, .8, .22), -3))
    out("blast_metal", fade(convolve(x, room("hall"), -14, 0)[:int(2.4 * SR)], 0, 1), -9, 2)


# --- Enemies ------------------------------------------------------------------------------

@group
def zombies():
    """The infected: throat, not cartoon. Layer a human-scale voice with a lower, slower copy."""
    pack = [load(SRC / f"oga-12/zombies-sound-pack/zombies/zombies/zombie-{n}.wav") for n in range(1, 25)]

    def voice(k, semis, grit=6):
        a = pitch(trim(pack[k - 1]), semis)
        b = shift(a, -7)
        x = mix((level(a, -14), 0), (level(b, -14), -5))
        return fx(x, pb.HighpassFilter(80), pb.PeakFilter(350, 2, .8), pb.PeakFilter(1900, 3, .8), pb.Distortion(grit), pb.Compressor(-20, 3, 5, 90))

    for i, k in enumerate((17, 16, 21, 18, 20, 9)):
        out(f"zombie_idle_{i + 1}", voice(k, -2.5 - i * .3), -16)
    for i, k in enumerate((24, 7, 10, 6)):
        out(f"zombie_attack_{i + 1}", mix((voice(k, -1, 10), 0), (level(load(CREATURE2 / f"attack_0{i + 1}.ogg"), -14), -6)), -13)
    for i, k in enumerate((11, 5, 3, 13)):
        out(f"zombie_hurt_{i + 1}", voice(k, -.5), -14)
    for i, k in enumerate((1, 23, 15)):
        gore = level(meta(f"GORESqsh_BloodSquishSlimy_OS_0{i + 1}")[:int(1.1 * SR)], -14)
        out(f"zombie_death_{i + 1}", mix((voice(k, -3), 0), (gore, -8, .25)), -13)


@group
def angels():
    """Warden: plate, hydraulics and a giant's chest. Seraph: breath and glass. Cherub: bells gone wrong."""
    servo = [meta("MOTRSrvo_Servo_OS_01", 0, 1.1), meta("MOTRSrvo_Servo_OS_02", .3, 1.6)]
    metal = [level(trim(load(IMPACT / f"impactPlate_heavy_00{i}.ogg")), -14) for i in range(5)]

    def giant(name, semis=-2):
        x = pitch(trim(meta(name)), semis)
        return fx(x, pb.HighpassFilter(45), pb.PeakFilter(700, 4, .7), pb.PeakFilter(2200, 5, .8), pb.Distortion(9), pb.Compressor(-20, 3, 6, 120))

    for i, n in enumerate(("GiantEffort_OS_01", "GiantHurt_OS_02", "GiantLaugh_OS_02")):
        x = mix((level(giant(f"CREAHmn_{n}"), -13), 0), (level(servo[i % 2], -13), -8))
        out(f"warden_attack_{i + 1}", fade(convolve(x, room("hall"), -14, 0)[:int(2.4 * SR)], 0, .8), -12)
    for i, n in enumerate(("GiantHurt_OS_01", "GiantHurt_OS_03", "OgreHurt_OS_02")):
        out(f"warden_hurt_{i + 1}", fade(mix((level(giant(f"CREAHmn_{n}", -1), -13), 0), (metal[i], -5))[:int(1.4 * SR)], 0, .5), -13)
    for i, n in enumerate(("GiantDeathScream_OS_01", "GiantDeath_OS_01")):
        crash = level(meta("METLImpt_MetalObjDrop_OS_04"), -13)
        x = mix((level(giant(f"CREAHmn_{n}", -3), -12), 0), (crash, -4, .5), (metal[i], -3, .9), (metal[i + 2], -6, 1.25), (level(load(ELECTRIC / "powerdown.wav"), -13), -8, .2))
        out(f"warden_death_{i + 1}", fade(convolve(x, room("hall"), -12, 0)[:int(3.8 * SR)], 0, 1.4), -11)

    creepy = [meta(f"CREAMnstr_CreatureCreepy_OS_0{i}") for i in (1, 2, 3)]
    whisper = meta("VOXWhsp_WhispersCreepy_OS_01")
    for i in range(3):
        x = mix((level(shift(creepy[i], 5), -15), 0), (level(whisper[int(i * 1.3 * SR):int((i * 1.3 + 1.8) * SR)], -15), -3))
        out(f"seraph_idle_{i + 1}", fade(convolve(fx(x, pb.HighpassFilter(260), pb.Chorus(1.3, .3, 9, .2, .4)), room("hall"), -9, 0)[:int(2.8 * SR)], .04, 1), -17)
        cry = reverse(level(shift(trim(meta(f"CREAHmn_TrollHurt_OS_0{i + 1}")), 3), -13))
        x = mix((cry, -3), (level(shift(trim(meta(f"CREAHmn_TrollHurt_OS_0{i + 1}")), 4), -13), 0, len(cry) / SR * .8))
        out(f"seraph_attack_{i + 1}", fade(convolve(fx(x, pb.HighpassFilter(300)), room("hall"), -10, 0)[:int(1.7 * SR)], 0, .6), -13)
        out(f"seraph_hurt_{i + 1}", mix((level(shift(trim(meta(f"CREAHmn_TrollHurt_OS_0{i + 1}")), 6), -13), 0), (level(trim(load(IMPACT / f"impactGlass_medium_00{i}.ogg")), -13), -5)), -14)
    x = mix((level(shift(meta("CREAHmn_TrollDeathScream_OS_01"), 4), -12), 0), (level(meta("GLASBrk_WindowPaneSmallBreak_OS_01"), -12), -5, .3))
    out("seraph_death_1", fade(convolve(x, room("hall"), -8, 0)[:int(3.4 * SR)], 0, 1.3), -12)

    for i in range(3):
        bell = level(pitch(trim(load(IMPACT / f"impactBell_heavy_00{i}.ogg")), -4 - 3 * i), -14)
        choir = level(shift(creepy[(i + 1) % 3], 9), -15)
        x = mix((reverse(fade(bell, 0, .3)), -4), (bell, -1, len(bell) / SR * .92), (choir, -6))
        out(f"cherub_idle_{i + 1}", fade(convolve(fx(x, pb.HighpassFilter(180)), room("hall"), -7, 0)[:int(3 * SR)], .03, 1.2), -17)
        zap = level(load(ELECTRIC / "shieldhit.wav"), -14)
        out(f"cherub_attack_{i + 1}", fade(convolve(mix((bell, 0), (pitch(zap, 2 * i), -3), (choir[:int(.9 * SR)], -6)), room("hall"), -10, 0)[:int(2 * SR)], 0, .8), -13)
        out(f"cherub_hurt_{i + 1}", mix((level(pitch(bell, 7), -14), 0), (level(shift(trim(meta(f"CREAHmn_OgreHurt_OS_0{i + 1}")), 9), -14), -3)), -14)
    x = mix((level(meta("UIMisc_BelltreeDown_OS_01", 0, 2.6), -13), -3), (level(shift(meta("CREAHmn_OgreDeathScream_OS_01"), 8), -13), 0), (level(load(ELECTRIC / "deathboom.wav"), -13), -6, .3))
    out("cherub_death_1", fade(convolve(x, room("hall"), -8, 0)[:int(3.4 * SR)], 0, 1.3), -12)

    # Hover beds: each type can be recognised and located with the eyes shut.
    hum, shield = meta("MACHMisc_MachineHum_LOOP_01", 0, 12), load(ELECTRIC / "shieldloop.wav")
    t = np.arange(int(8 * SR)) / SR
    pulse = (.72 + .28 * np.sin(2 * np.pi * 2.0 * t))[:, None]
    warden = mix((level(pitch(hum, -5)[:len(t)], -18), 0), (level(lp(meta("MACHInd_Hydraulic_OS_01", .3, 2.8), 900), -18), -12, 1), (level(np.tile(shield, (9, 1))[:len(t)], -18), -6))
    out_loop("warden_loop", loop(fx(warden[:len(t)] * pulse, pb.PeakFilter(240, 4, .8), pb.Distortion(5), pb.LowpassFilter(3200)), 6.0, 1.5), -21)
    air = bp(noise(8, 11, .4), 500, 5000) * (.6 + .4 * np.sin(2 * np.pi * 1.25 * t))[:, None]
    glass = sum(np.sin(2 * np.pi * f * t + k) * (.5 + .5 * np.sin(2 * np.pi * (.25 + k * .125) * t)) for k, f in enumerate((622, 933, 1244, 1661)))[:, None]
    out_loop("seraph_loop", loop(mix((level(air.astype(np.float32), -18), 0), (level(np.repeat(glass, 2, 1).astype(np.float32), -18), -9), (level(shift(creepy[0], 7)[:int(3 * SR)], -18), -9, 2)), 6.0, 1.5), -23)
    buzz = level(load(SRC / "oga-5/some-sounds-0/all-in-one_0/oddelectricityseamless.wav", 0, 8), -18)
    out_loop("cherub_loop", loop(mix((buzz, -6), (level(np.repeat(np.sin(2 * np.pi * 311 * t + 2.2 * np.sin(2 * np.pi * 4 * t))[:, None], 2, 1).astype(np.float32), -18), -4), (level(np.tile(shield, (9, 1))[:len(t)], -18), 0)), 6.0, 1.5), -23)


@group
def puddles():
    """A boot in standing water: the slap, the sheet it throws up, and the drops coming back down."""
    splash = [trim(load(SRC / f"oga-10/100-cc0-sfx/100-CC0-SFX_0/splash_0{i}.ogg")) for i in (1, 2)]

    def drops(count, seconds, s):
        """Each drop traps a bubble that rings and rises in pitch as it closes."""
        rng, x = np.random.default_rng(s), silence(seconds)
        for _ in range(count):
            t = np.arange(int(rng.uniform(.012, .035) * SR)) / SR
            f = rng.uniform(700, 2600)
            drop = np.sin(2 * np.pi * f * (t + 6 * t * t)) * np.exp(-t / rng.uniform(.004, .010)) * np.minimum(1, t / .0008)
            at, pan = int(rng.beta(1.3, 2.2) * (seconds - .04) * SR), rng.uniform(.25, .75)
            x[at:at + len(t)] += (drop * rng.uniform(.25, 1))[:, None] * np.array([1 - pan, pan], np.float32)
        return x.astype(np.float32)

    def wade(i, size, boot):
        body = pitch(splash[i % 2], (-1, 2, -3, 3, 1)[i % 5] - 3 * (size - 1))[:int((.26 + .16 * size) * SR)]
        slap = bp(noise(.05, 300 + i), 350, 2600) * env(.05, (0, 1), (.012, .5), (.05, 0))
        suck = bp(noise(.16, 320 + i, .5), 180, 900) * env(.16, (0, 0), (.05, 1), (.16, 0))
        t = np.arange(int(.12 * SR)) / SR  # the hollow the boot leaves, closing
        plunk = np.repeat((np.sin(2 * np.pi * (230 - 14 * i) * (t + 3.2 * t * t)) * np.exp(-t / .035) * np.minimum(1, t / .004))[:, None], 2, 1).astype(np.float32)
        return mix((level(boot, -15), -7), (level(slap, -15), -4), (level(fade(body, 0, .2), -15), 0, .006), (level(suck, -15), -9, .05),
                   (level(plunk, -15), -5, .012), (level(drops(int(9 * size), .34 * size, 340 + i), -15), -7, .07))

    for i in range(5):
        for gait, size in (("walk", .8), ("run", 1.15)):
            boot = trim(meta(f"FEETHmn_ShoeConcrete{gait.title()}_OS_0{i + 1}"))
            out(f"step_water_{gait}_{i + 1}", fx(wade(i, size, boot), pb.HighpassFilter(80), pb.HighShelfFilter(4500, -5, .7), pb.Compressor(-22, 2.5, 5, 70)), -17)
    for i in range(2):
        boot = trim(meta(f"FEETHmn_ShoeConcreteLand_OS_0{i + 1}"))
        x = mix((wade(i, 1.9, boot), 0), (wade(i + 2, 1.4, boot), -4, .035), (sweep(95, 48, .22, .06), -8))
        out(f"land_water_{i + 1}", fx(x, pb.HighpassFilter(60)), -14)


@group
def drones():
    """What the three drones do: shift their weight, gather a cast, let it go, or lose it.

    Each keeps the material of its voice, so any of these names its owner: the Warden is plate,
    servo and mains hum, the Seraph glass and air, the Cherub detuned bells.
    """
    hall = lambda x, seconds, wet=-12, tail=.5: fade(convolve(x, room("hall"), wet, 0)[:int(seconds * SR)], 0, tail)
    L = lambda x, g=-14: level(trim(x), g)
    servo = [meta("MOTRSrvo_Servo_OS_01", 0, 1.1), meta("MOTRSrvo_Servo_OS_02", .3, 1.6)]
    plate = [L(load(IMPACT / f"impactPlate_heavy_00{i}.ogg")) for i in range(5)]
    glass = [L(load(IMPACT / f"impactGlass_medium_00{i}.ogg")) for i in range(5)]
    bell = [L(load(IMPACT / f"impactBell_heavy_00{i}.ogg")) for i in range(5)]
    shield, crackle = load(ELECTRIC / "shieldloop.wav"), load(ELECTRIC / "crackleelectricityloop.wav")
    bolt = [load(MAGIC / f"Lightning Spell Impact {i}_s06.wav") for i in range(1, 6)]
    ice = [load(MAGIC / f"Ice Spell Impact {i}_s06.wav") for i in range(1, 6)]
    swoosh = [meta(f"SWSH_Swoosh_OS_0{i}") for i in range(1, 7)]
    creepy = [meta(f"CREAMnstr_CreatureCreepy_OS_0{i}") for i in (1, 2, 3)]

    def tone(f0, f1, seconds, curve=1.6, partials=((1, 1),), wobble=0.0, rate=30.0):
        """A gliding stack of sines, optionally shaken by a tremolo that speeds up."""
        t = np.arange(int(seconds * SR)) / SR
        f = f0 * (f1 / f0) ** ((t / seconds) ** curve)
        phase = 2 * np.pi * np.cumsum(f) / SR
        x = sum(a * np.sin(k * phase) for k, a in partials)
        if wobble:
            x = x * (1 - wobble * (.5 + .5 * np.sin(2 * np.pi * np.cumsum(rate * (.4 + 1.2 * t / seconds)) / SR)))
        return np.repeat(x[:, None], 2, 1).astype(np.float32)

    def stretch(x, seconds):
        return np.tile(x, (int(seconds * SR / len(x)) + 1, 1))[:int(seconds * SR)]

    def shimmer(seconds, s):
        """High bell dust: a cloud of tiny inharmonic pings."""
        rng, x = np.random.default_rng(s), silence(seconds + .2)
        for at in np.sort(rng.random(int(46 * seconds))) * seconds:
            t, f, pan = np.arange(int(.16 * SR)) / SR, 311 * rng.choice([8.93, 11.34, 13.34, 17.1, 20.7]), rng.uniform(.2, .8)
            ping = np.sin(2 * np.pi * f * t) * np.exp(-t / rng.uniform(.012, .04)) * rng.uniform(.3, 1)
            i = int(at * SR)
            x[i:i + len(t)] += ping[:, None] * np.array([1 - pan, pan], np.float32)
        return x[:int(seconds * SR)].astype(np.float32)

    rise = lambda seconds, power=1.6: (np.linspace(.04, 1, int(seconds * SR)) ** power)[:, None].astype(np.float32)

    # Weight: every surge, lunge and drop of the body.
    for i in range(3):
        steam = level(hp(load(glob(str(SRC / "oga-3/compressed-gas-leak-sfx/*.ogg"), recursive=True)[-1], .1, .75), 900), -14)
        x = mix((fade(L(pitch(servo[i % 2], -5 + 2 * i))[:int(.8 * SR)], 0, .35), 0), (level(lp(pitch(swoosh[i], -10), 900), -14), -1), (pitch(plate[i], -5), -6, .3), (fade(steam, .05, .55), -12, .12), (tone(58, 92, .55) * env(.55, (0, 0), (.25, .6), (.55, 0)), -7))
        out(f"warden_move_{i + 1}", hall(fx(x, pb.HighpassFilter(38), pb.Distortion(5)), 1.3, -14), -14)
        x = mix((level(hp(pitch(swoosh[i + 3], 3), 500), -14), 0), (fade(hp(pitch(glass[i], 5), 1500), 0, .2), -8, .04), (tone(1500 + 200 * i, 780, .5, .7, ((1, .7), (1.5, .4), (2.02, .3))) * env(.5, (0, 0), (.08, 1), (.5, 0)), -21))
        out(f"seraph_move_{i + 1}", hall(x, 1.1, -10), -16)
        x = mix((reverse(fade(pitch(bell[i], 3 - 2 * i)[:int(.55 * SR)], 0, .3)), -2), (level(pitch(swoosh[(i + 2) % 6], -4), -14), -5, .1), (tone(420 - 40 * i, 250, .7, .8, ((1, .6), (1.06, .6)), .5, 14) * env(.7, (0, 0), (.2, 1), (.7, 0)), -20),
                (level(shimmer(.8, 120 + i) * env(.8, (0, 0), (.3, 1), (.8, 0)), -14), -9))
        out(f"cherub_move_{i + 1}", hall(x, 1.3, -9), -16)

    # Gathering a cast. The loudest instant is the last one: it lands on the release.
    t = .85
    x = mix((level(stretch(crackle, t) * rise(t), -14), -4), (level(ladder_like(tone(52, 208, t, 1.3, ((1, 1), (2, .6), (3, .45), (4, .3), (5, .2)), .6, 22)) * rise(t, 1), -14), 0), (fade(L(servo[1])[:int(.6 * SR)], 0, .2), -9), (level(hp(noise(t, 71), 2500) * rise(t, 3), -14), -9))
    out("warden_charge", fade(fx(x, pb.Distortion(8)), .005, .02), -13, window=.2)
    t = .45
    x = mix((level(tone(520, 2600, t, 1.2, ((1, .7), (1.5, .4), (2.01, .35)), .35, 40) * rise(t), -14), -3), (level(reverse(L(ice[2])[:int(t * SR)]), -14), 0), (level(hp(noise(t, 72), 3500) * rise(t, 2.5), -14), -6))
    out("seraph_charge", fade(x, .005, .015), -15, window=.15)
    t = .34
    x = mix((level(reverse(pitch(bell[1], 4)[:int(t * SR)]), -14), 0), (level(tone(310, 930, t, 1.1, ((1, .7), (1.06, .7), (2.4, .2)), .6, 34) * rise(t), -14), -2), (level(shimmer(t, 130) * rise(t), -14), -3), (level(stretch(crackle, t) * rise(t, 2), -14), -7))
    out("cherub_charge", fade(x, .004, .015), -15, window=.12)

    # Letting go, at the caster. The strike itself sounds where it lands.
    for i in range(2):
        x = mix((L(bolt[i * 3]), -1), (L(load(ELECTRIC / "groundhit.wav")), -4), (sweep(190, 38, .5, .12), 0), (pitch(plate[i + 1], -7), -5, .01))
        out(f"warden_fire_{i + 1}", hall(x, 1.7, -13, .8), -11, squash=9)
        x = mix((L(pitch(bolt[1 + i], 4)), -2), (hp(pitch(glass[i + 2], 2), 900), -2), (level(hp(swoosh[5 - i], 600), -14), -5), (tone(2400, 640, .3, .6) * env(.3, (0, 1), (.3, 0)), -18))
        out(f"seraph_fire_{i + 1}", hall(x, 1.3, -11, .6), -13)
        x = mix((pitch(bell[i], -3 + 5 * i), 0), (L(pitch(load(ELECTRIC / "shieldhit.wav"), 3 - 4 * i)), -3), (sweep(300, 90, .3, .08), -5),
                (level(shimmer(.7, 140 + i) * env(.7, (0, 1), (.7, 0)), -14), -5), (L(ice[3 - i]), -6))
        out(f"cherub_fire_{i + 1}", hall(x, 1.5, -10, .7), -13)
        # Interrupted: the charge falls out of the air. Good news, and it should sound like it.
        x = mix((level(tone(640 - 120 * i, 70, .55, .7, ((1, .8), (2, .4), (3.02, .25)), .7, 26) * env(.55, (0, 1), (.4, .5), (.55, 0)), -14), 0), (level(fade(load(ELECTRIC / "snaploop.wav", .2 + i, .75 + i), 0, .4), -14), -2))
        out(f"drone_fizzle_{i + 1}", hall(fx(x, pb.Bitcrush(8)), 1.0, -12, .4), -14)

    # Artillery: the marker calls it down, then the column hits the ground.
    x = tone(2100, 520, .7, 1.4, ((1, .8), (1.005, .8), (2, .15)), .25, 18) * env(.7, (0, .05), (.55, 1), (.7, .8))
    out("pw_strikeMark", fade(mix((level(x, -16), -4), (level(bp(noise(.7, 81), 900, 4200) * rise(.7, 2), -16), -2)), .02, .02), -17, window=.2)
    thunder = load(SRC / "oga-9/100-cc0-sfx-2/sfx_100_v2/sfx100v2_thunder_01.ogg", .75)
    for i in range(3):
        snap = bp(noise(.07, 90 + i), 1800, 12000) * env(.07, (0, 1), (.07, 0))
        rubble = L(load(FALLING / f"bfh1_rock_falling_0{i + 1}.ogg"))
        x = mix((level(snap, -14), 1), (L(bolt[(i * 2) % 5]), -1), (sweep(135 - 12 * i, 30, .9, .2), 2), (level(pitch(thunder, -2 + i)[:int(1.6 * SR)], -14), -5, .03), (rubble, -9, .12))
        x = convolve(x, room("street"), -13, 0)
        out(f"pw_skyStrike_{i + 1}", fade(x[:int(2.1 * SR)], 0, 1.1), -10, squash=9)

    x = mix((level(reverse(L(bolt[3])[:int(.12 * SR)]), -14), -4), (L(load(ELECTRIC / "teleport_1.wav"))[:int(.9 * SR)], -3, .1), (L(bolt[1]), 0, .11), (hp(glass[4], 700), -3, .12), (sweep(160, 44, .5, .13), 0, .11))
    out("pw_blinkArrive", hall(x, 1.6, -12, .8), -11, squash=9)

    closing = np.concatenate([lp(noise(.9, 96), f)[int(a * SR):int((a + .1) * SR)] for a, f in zip(np.arange(9) / 10, np.geomspace(12000, 260, 9))])
    # Null Field: a hollow inward gulp, the thump, and the high end going out with it.
    x = mix((L(load(ELECTRIC / "deathboom.wav")), 0), (sweep(210, 26, 1.3, .35), 2), (pitch(bell[3], -9), -4), (L(load(ELECTRIC / "shieldhit.wav")), -3), (level(lp(noise(1.2, 95, .5), 700) * env(1.2, (0, 1), (1.2, 0)), -14), -5), (level(closing * env(len(closing) / SR, (0, 1), (.85, 0)), -14), -4), (L(bolt[4]), -7))
    out("pw_empBlast", hall(x, 2.3, -10, 1.2), -10, squash=9)
    # In your own suit: systems dropping out, a dead carrier, systems back.
    x = mix((L(load(ELECTRIC / "powerdown.wav"))[:int(1.1 * SR)], 0), (level(tone(880, 110, .5, .6, ((1, .7), (3, .25))), -14), -8), (level(load(ELECTRIC / "snaploop.wav", 0, .5), -14), -5))
    out("null_lock", fade(fx(x, pb.Bitcrush(8), pb.LowpassFilter(5200)), 0, .4), -15, 2)
    carrier = mix((level(stretch(shield, 8), -20), -4), (level(stretch(load(ELECTRIC / "snaploop.wav"), 8), -20), -5), (level(bp(noise(8, 97), 900, 2400), -20), -8))
    out_loop("null_hum", loop(fx(carrier, pb.LowpassFilter(3400)), 4, 1), -25)
    x = mix((L(load(ELECTRIC / "powerup.wav")), 0), (L(meta("MECHSwtch_SwitchSmallOn_OS_01")), -3, .02))
    out("null_release", fade(x[:int(1.1 * SR)], 0, .4), -17, 2)

    # Presence, for enemies that had nothing to say until they reached you.
    for i in range(3):
        breath = level(lp(pitch(creepy[i], -7), 1500)[:int(2.2 * SR)], -15)
        x = mix((breath, 0), (L(servo[i % 2])[:int(.9 * SR)], -7, .5 + .3 * i), (pitch(plate[i + 1], -8), -9, 1.3), (tone(46, 41, 1.8) * env(1.8, (0, 0), (.6, 1), (1.8, 0)), -10))
        out(f"warden_idle_{i + 1}", hall(fx(x, pb.HighpassFilter(38), pb.PeakFilter(420, 4, .8), pb.Distortion(8)), 3.0, -9, 1.2), -15)
        # The clone's radio, talking to no one: chopped syllables behind a squelch.
        whisper = meta("VOXWhsp_WhispersCreepy_OS_01", .6 + 1.4 * i, 1.5 + 1.4 * i)
        talk = fx(shift(whisper, -4), pb.HighpassFilter(420), pb.LowpassFilter(3200), pb.PeakFilter(1500, 8, 1), pb.Distortion(20), pb.Bitcrush(8), pb.Compressor(-24, 4, 3, 60))
        squelch = level(bp(noise(.09, 110 + i, .2), 700, 3600), -15)
        x = mix((squelch, -4), (level(talk, -15), 0, .08), (level(load(ELECTRIC / "snaploop.wav", .3 * i, .3 * i + .9), -15), -12, .08), (squelch, -5, 1.0))
        out(f"ghost_idle_{i + 1}", x, -16)


def ladder_like(x):
    """Rounds a bare sine stack so it sits behind the crackle instead of on top of it."""
    return fx(x, pb.LowpassFilter(1800), pb.Distortion(10))


@group
def ghosts():
    """Cloned soldier: a man behind a failing radio."""
    def radio(x, semis):
        x = fx(shift(trim(x), semis), pb.HighpassFilter(380), pb.LowpassFilter(3400), pb.PeakFilter(1500, 7, 1), pb.Distortion(16), pb.Bitcrush(9), pb.Compressor(-22, 4, 3, 70))
        crackle = level(load(ELECTRIC / "snaploop.wav", .2, .2 + len(x) / SR), -14)
        return mix((level(x, -14), 0), (crackle, -13))
    for i in range(3):
        out(f"ghost_hurt_{i + 1}", radio(meta(f"VOXMale_Male02Hurt_OS_0{i + 1}"), -2), -15)
        out(f"ghost_death_{i + 1}", radio(meta(f"VOXMale_Male02Death_OS_0{i + 1}"), -2), -14)


@group
def player_voice():
    for i in range(3):
        x = fx(trim(meta(f"VOXMale_Male01Hurt_OS_0{i + 1}")), pb.HighpassFilter(110), pb.PeakFilter(200, 2, .8), pb.LowpassFilter(7500), pb.Compressor(-20, 3, 4, 80))
        out(f"player_hurt_{i + 1}", mix((level(x, -14), 0), (level(trim(load(IMPACT / f"impactPunch_heavy_00{i}.ogg")), -14), -4)), -15)
    out("player_death_1", mix((level(meta("VOXMale_Male01Death_OS_01"), -13), 0), (level(meta("OBJBag_CanvasCaseDrop_OS_01"), -13), -4, .75)), -13)
    breath = meta("HMNBrth_MaleBreathing_OS_01", 0, 10)
    out_loop("breath_loop", loop(lp(hp(breath, 160), 5500), 5.8, .5), -26)
    beat = silence(1.0)
    for at, g in ((.02, 0), (.24, -4)):
        b = mix((sweep(78, 44, .3, .07, .04), 8), (lp(noise(.05, 9), 200), -10))
        beat[int(at * SR):int(at * SR) + len(b)] += b * db(g)
    out("heartbeat", fx(beat[:int(.75 * SR)], pb.Distortion(18), pb.LowpassFilter(480)), -14)


# --- Powers ------------------------------------------------------------------------------

@group
def powers():
    def spell(name, *layers, length=2.6, wet=-13, target=-12, space="street", channels=1):
        x = convolve(mix(*layers), room(space), wet, 0)
        x = fx(x, pb.HighpassFilter(35), pb.Compressor(-20, 3, 5, 150))
        out(name, fade(x[:int(length * SR)], 0, length * .45), target, channels)

    lightning = [load(MAGIC / f"Lightning Spell Impact {i}_s06.wav") for i in range(1, 6)]
    fire = [load(MAGIC / f"Fire Spell Impact {i}_s06.wav") for i in range(1, 6)]
    ice = [load(MAGIC / f"Ice Spell Impact {i}_s06.wav") for i in range(1, 6)]
    L = lambda x, g=-12: level(trim(x), g)
    thunder = load(SRC / "oga-9/100-cc0-sfx-2/sfx_100_v2/sfx100v2_thunder_01.ogg", .75)
    spell("pw_judgmentLance", (L(lightning[2]), 0), (L(ice[3]), -6), (sweep(110, 30, .9, .25), 0))
    spell("pw_bulwark", (L(load(ELECTRIC / "shieldhit.wav")), 0), (L(meta("METLImpt_HammerAnvil_OS_01")), -3), (sweep(140, 45, .6, .15), -1))
    spell("pw_rollingBarrage", (L(fire[0]), 0), (L(fire[3]), -3, .22), (sweep(90, 30, .8, .2), -2))
    spell("pw_blinkStrike", (reverse(L(load(ELECTRIC / "teleport_1.wav"))), -4), (L(load(ELECTRIC / "teleport_1.wav")), 0, .5), (L(ice[4]), -5, .5), length=2.0, space="hall")
    spell("pw_sanctuaryCollapse", (reverse(L(lightning[1])[:int(1.0 * SR)]), -5), (L(lightning[4]), 0, .9), (sweep(80, 25, 1.4, .4), 0, .9), length=3.4)
    spell("pw_afterimageFeint", (L(meta("WHSH_WhooshMedium_OS_01")), 0), (L(shift(meta("VOXWhsp_WhispersCreepy_OS_01", 1, 1.8), 3)), -5), (L(ice[1])[:int(.8 * SR)], -9), length=1.5, space="hall", target=-14)
    spell("pw_nullField", (L(load(ELECTRIC / "powerdown.wav")), 0), (L(load(ELECTRIC / "charge.wav", 0, 1.4)), -5), (sweep(160, 28, 1.2, .5, .3), 0), length=2.6)
    for i in range(2):
        out(f"thunder_far_{i + 1}", fade(lp(convolve(pitch(thunder, -3 - 2 * i), room("street"), -2, 0), 500)[:int(5 * SR)], .05, 2.5), -17, 2, window=.4)
    # Siege beam: charge, then a ripping column
    charge = L(load(ELECTRIC / "recharge.wav", .2, 3.2))
    spell("pw_beamCharge", (charge * env(len(charge) / SR, (0, .1), (2.4, 1), (3, 1)), 0), length=3, wet=-16)
    spell("pw_beamFire", (L(lightning[2]), 0), (L(fire[4]), -2), (sweep(120, 34, 1.2, .3), 1), length=2.4, target=-10)
    arc = level(load(SRC / "oga-5/some-sounds-0/all-in-one_0/oddelectricityseamless.wav", 0, 8), -18)
    out_loop("pw_beamLoop", loop(fx(mix((arc, 0), (level(lp(noise(8, 5, .8), 400), -18), -2)), pb.Distortion(9)), 5, 1), -19)
    for i in range(3):
        out(f"energy_shot_{i + 1}", mix((L(meta(f"LASRGun_LaserShootUI_OS_0{i % 2 + 1}"), -13), 0), (L(pitch(load(IMPACT / f"impactPunch_heavy_00{i}.ogg"), -4), -13), -4), (sweep(260 - 20 * i, 60, .25, .06), -3)), -12)


# --- World, interface and cutscene pieces ---------------------------------------------------

@group
def world():
    # Buying from the statue, upgrading a gun, supply box
    up = load(ELECTRIC / "powerup.wav")
    bell = lambda i, s: level(pitch(trim(load(IMPACT / f"impactBell_heavy_00{i}.ogg")), s), -14)
    out("perk_buy", fade(convolve(mix((level(up, -14), -2), (bell(0, 0), 0, .1), (bell(1, 7), -3, .3), (bell(2, 12), -5, .5), (sweep(90, 45, .7, .2), -3)), room("hall"), -10, 0)[:int(2.6 * SR)], 0, 1.2), -13, 2)
    hammer = level(trim(meta("METLImpt_HammerAnvil_OS_01")), -13)
    drill = level(meta("TOOLPowr_PowerTool_OS_03", .1, .9), -15)
    out("pack_upgrade", fade(convolve(mix((level(meta("MECHLvr_LeverPull_OS_05"), -13), 0), (drill, -8, .35), (hammer, -2, .95), (hammer, 0, 1.3), (level(load(ELECTRIC / "charge.wav", 0, 1.8), -14), -6, .3), (level(up, -14), -2, 1.35), (sweep(90, 32, .9, .25), 0, 1.3)), room("hall"), -12, 0)[:int(3.4 * SR)], 0, 1.4), -12, 2)
    out("box_open", mix((level(meta("DOORMetl_HatchOpen_OS_01"), -14), 0), (level(meta("MECHLvr_LeverPull_OS_01"), -14), -4, .1), (level(meta("UIMisc_BelltreeUp_OS_01", .1, 2.2), -16), -7, .3)), -14, 2)
    for i in range(3):
        out(f"box_tick_{i + 1}", level(pitch(trim(load(SRC / f"kenney/kenney_interface-sounds/Audio/tick_00{[1, 2, 4][i]}.ogg")), -2), -18), -20)
    out("box_reveal", fade(convolve(mix((bell(0, 5), 0), (bell(3, 12), -3, .12), (level(meta("MECHLvr_LeverPull_OS_06"), -14), 0)), room("hall"), -12, 0)[:int(2 * SR)], 0, 1), -14, 2)
    out("pickup", mix((level(meta("CLOTHMvmt_MovementWithGear_OS_02"), -15), 0), (level(trim(load(FOLEY / "Walther PPQ/X_2.wav")), -15), -3, .06)), -16)
    out("denied", level(pitch(meta("UIAlert_ScifiHightechError_OS_01"), -5), -16), -18)
    # Site power
    out("power_down", fade(convolve(mix((level(load(ELECTRIC / "powerdown.wav"), -12), 0), (level(meta("MACHFan_FanOff_OS_01", 0, 4.5), -14), -2), (level(meta("MECHLvr_LeverPull_OS_05"), -11), -1), (sweep(120, 26, 2.2, .8, .5), 0)), room("hall"), -8, 0)[:int(5 * SR)], 0, 2.4), -11, 2)
    out("power_up", fade(convolve(mix((level(meta("MECHLvr_LeverPull_OS_01"), -12), 0), (level(load(ELECTRIC / "recharge.wav", 0, 3), -14), -5, .2), (level(meta("MACHHvac_HVACOn_OS_01", 0, 4), -14), -2, .2), (level(hammer, -13), -3, .9), (sweep(45, 70, 2.4, 1.2, .8), -5, .3)), room("hall"), -10, 0)[:int(4.6 * SR)], .0, 2), -12, 2)
    for i in range(3):
        zap = level(load(ELECTRIC / "crackleelectricityloop.wav"), -15)
        x = mix((level(trim(meta(f"MECHSwtch_SwitchSmallOn_OS_0{i % 2 + 1}")), -14), 0), (pitch(zap, 3 * i - 3), -3), (level(load(ELECTRIC / "snaploop.wav", .5 * i, .5 * i + .35), -15), 0), (sweep(100, 60, .3, .09), -6))
        out(f"lamp_flicker_{i + 1}", fade(convolve(x, room("hall"), -10, 0)[:int(1.1 * SR)], 0, .5), -14, 2)
    out("breaker", fade(convolve(mix((level(meta("MECHLvr_LeverPull_OS_06"), -11), 0), (level(trim(load(IMPACT / "impactPlate_heavy_002.ogg")), -11), -2, .03), (sweep(80, 35, .8, .2), 0)), room("hall"), -7, 0)[:int(2.2 * SR)], 0, 1.2), -11, 2)
    # Cutscene design
    out("cine_boom", fade(convolve(mix((sweep(88, 24, 2.6, .8), 0), (level(load(ELECTRIC / "deathboom.wav", .2), -12), -3), (level(meta("DSGNImpt_ImpactCreepyReverb_OS_02"), -12), -2)), room("hall"), -10, 0)[:int(4 * SR)], 0, 2.2), -10, 2, window=.2)
    out("cine_tinnitus", fade(np.repeat((np.sin(2 * np.pi * 3950 * np.arange(int(3.2 * SR)) / SR) * .5)[:, None], 2, 1).astype(np.float32) * env(3.2, (0, 1), (3.2, 0)), .03, 1.5), -26, 2)
    typing = meta("UIClick_KeyboardTyping_OS_01")
    for i, at in enumerate((.33, .95, 1.52, 2.40, 2.94)):
        out(f"type_{i + 1}", shot(META / "UIClick_KeyboardTyping_OS_01.ogg", at, .09), -21)


@group
def interface():
    ui = lambda n: load(SRC / f"kenney/kenney_interface-sounds/Audio/{n}.ogg")
    deep = lambda n, s: level(pitch(trim(meta(n)), s), -16)
    out("ui_hover", fx(level(trim(ui("tick_001")), -18), pb.HighShelfFilter(6000, -6, .7)), -22)
    out("ui_select", mix((deep("UIClick_ScifiTraditionalConfirm_OS_01", -2), 0), (level(trim(ui("click_003")), -16), -6)), -17, 2)
    out("ui_back", deep("UIClick_ScifiTraditionalBack_OS_01", -3), -18, 2)
    out("ui_open", deep("UIClick_ScifiTraditionalOpen_OS_01", -2), -18, 2)
    out("ui_start", fade(convolve(mix((deep("UIClick_ScifiTraditionalConfirm_OS_01", -5), 0), (sweep(85, 30, 1.6, .45), 0), (level(meta("DSGNImpt_ImpactCreepyReverb_OS_03"), -15), -6)), room("hall"), -10, 0)[:int(3 * SR)], 0, 1.6), -12, 2)
    out("kill_tick", mix((level(trim(load(IMPACT / "impactPunch_medium_002.ogg")), -16), 0), (level(pitch(trim(ui("click_002")), 3), -16), -3)), -17)
    out("hit_tick", level(pitch(trim(ui("click_005")), 2), -18), -21)
    for i in range(3):
        out(f"radio_{i + 1}", bp(level(noise(.07 + .02 * i, 90 + i, .2), -16), 700, 3600), -24)


# --- Ambience beds ---------------------------------------------------------------------------

@group
def ambience():
    """The place, in separate layers: modules/ambience.ts mixes them by zone, weather and time of day."""
    n = 34

    def layer(name, seconds, *parts, wide=1.4, target=-24):
        out_loop(name, loop(width(mix(*parts)[:round((seconds + 3) * SR)], wide), seconds, 3), target, 2, 3)

    def slow(seconds, s, low=.4):
        x = lp(noise(seconds, s), .35, 1)
        return low + (1 - low) * (.5 + .5 * x / np.abs(x).max())

    # Inside: a machine hum somewhere below, and the concrete giving back whatever the city does.
    works = meta("AMBCnst_ConstructionSiteMedium_LOOP_01", 0, n)
    hum = meta("AMBInd_RoomToneMachineRoom_LOOP_01", 0, n)
    layer("amb_interior", 30, (level(hum, -20), 0), (level(lp(convolve(works, room("hall"), 0, None)[:n * SR], 1300), -20), -8), wide=1.5)
    # Outside: a city that is behind a cordon, with something always going on past it.
    city = meta("AMBUrbn_CityAmerican_LOOP_01", 4, 4 + n)
    blasts = mix(*[(level(load(OUT / f"explosion_far_{k}.ogg"), -22), g, at) for k, g, at in ((1, -4, 5.5), (2, -8, 16), (3, -5, 26))])
    layer("amb_exterior", 30, (level(lp(city, 520), -20), 0), (blasts, -5), wide=1.5)
    # Weather. The wind is neutral and steady: the game does the gusting.
    m = 24
    air, moan = noise(m, 41, .55), bp(noise(m, 43), 380, 620) * slow(m, 44, 0) ** 2
    layer("amb_wind", 20, (level(bp(air, 70, 1800), -20), 0), (level(moan, -20), -9), (level(hp(noise(m, 45, .3), 2500) * slow(m, 46), -20), -17), wide=1.6)
    rain = meta("RAIN_CityRain_LOOP_01", 0, 24)
    rain = np.tile(rain, (int(np.ceil(m * SR / len(rain))), 1))
    layer("amb_rain", 20, (level(rain, -20), 0), (level(hp(noise(m, 47, .2), 3000), -20), -12), wide=1.5)
    cabin = meta("RAINInt_ForestCabinRain_LOOP_01", 0, 24)
    cabin = np.tile(cabin, (int(np.ceil(m * SR / len(cabin))), 1))
    layer("amb_rain_roof", 20, (level(lp(cabin, 2600), -20), 0), (convolve(level(cabin, -20), room("hall"), -8, None)[:m * SR], 0))
    grains = np.zeros((m * SR, 2), np.float32)  # sand: thousands of tiny ticks riding the gusts
    rng, ride = np.random.default_rng(48), slow(m, 49, .15)
    grains[rng.integers(0, len(grains), 60000), rng.integers(0, 2, 60000)] = rng.uniform(-1, 1, 60000)
    layer("amb_dust", 20, (level(bp(grains * ride, 2500, 9000), -20), -3), (level(bp(noise(m, 50, .4) * slow(m, 51, .3), 200, 1400), -20), 0), wide=1.6)
    crickets = meta("AMBForst_Night_LOOP_01", 0, 24)
    crickets = np.tile(crickets, (int(np.ceil(m * SR / len(crickets))), 1))
    layer("amb_night", 20, (level(hp(crickets, 900), -20), -4), (level(lp(city[:m * SR], 260), -20), -4))
    birds = meta("WINDVege_LightWindTreesBirds_LOOP_01", 12, 12 + m)
    layer("amb_day", 20, (level(hp(birds, 700), -20), 0))
    drone = meta("DSGNDron_DroneCreepy_OS_02", 3, 3 + n)
    fire = load(SRC / "oga-5/some-sounds-0/all-in-one_0/fire seamless.wav")
    blaze = np.tile(fire, (5, 1))[:n * SR]
    embers = load(glob(str(SRC / "oga-10/**/torchBurning.ogg"), recursive=True)[0], 30, 30 + n)
    layer("amb_blackout", 30, (level(lp(shift(drone, -12), 900), -20), -2), (level(lp(blaze, 220), -20), 0), (level(embers, -20), -15), wide=1.5, target=-23)


def tuned_tube(midi, hard):
    """A scaffold tube ringing: the same free-bar partials the score plays."""
    t = np.arange(int(2.6 * SR)) / SR
    x = sum(g * np.sin(2 * np.pi * 440 * 2 ** ((midi - 69) / 12) * r * t) * np.exp(-t / d)
            for r, g, d in ((1, 1, .9), (2.756, .5 * hard, .4), (5.404, .25 * hard, .15)))
    return np.stack([x, x], 1).astype(np.float32)


@group
def place():
    """Things that happen by themselves, one at a time, somewhere."""
    hall = lambda x, wet=-6: convolve(x, room("hall"), wet, 0)
    street = lambda x, wet=-4: convolve(x, room("street"), wet, 0)

    def put(name, x, target=-18, quality=4):
        out(name, x, target, 1, .3, quality=quality)

    for i in range(3):  # The crane: tonnes of steel turning a few degrees on a dry bearing.
        a = pitch(meta(f"METLFric_ScratchCreepy_OS_0{i % 2 + 1}"), [-14, -17, -11][i])
        groan = fade(lp(a[:int(3.6 * SR)], 1400), .5, 1.6)
        put(f"site_crane_{i + 1}", hall(mix((level(groan, -16), 0), (fade(sweep(74 - 6 * i, 52, 3, 1.4, 1.2), .6, 1.2), -8)), -3))
    for i, chord in enumerate(((62, 69), (65, 71), (69, 62), (71, 64))):  # Wind through the scaffold, in the song's key.
        put(f"site_tube_{i + 1}", hall(mix((tuned_tube(chord[0] + 12, .7), 0), (tuned_tube(chord[1] + 12, .5), -5, .35 + .2 * i)), -4), -20)
    flag = meta("CLOTHFlp_FlagFlapping_LOOP_01")
    for i in range(3):
        put(f"site_tarp_{i + 1}", fade(lp(pitch(flag[int((.3 + 1.7 * i) * SR):], -5)[:int(2.2 * SR)], 4200), .15, .9))
    for i in range(2):
        put(f"site_chain_{i + 1}", hall(fade(trim(meta(f"CHAINMvmt_ChainsCreepy_OS_0{i + 1}"))[:int(2.4 * SR)], .02, 1), -5))
    for i in range(4):
        t = np.arange(int(.12 * SR)) / SR
        f = [1150, 890, 1420, 1010][i] * (1 + 1.1 * np.exp(-t / .012)) ** -1 * 2
        plink = (np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / .022))[:, None].repeat(2, 1).astype(np.float32)
        put(f"site_drip_{i + 1}", hall(plink, -3), -22)
    for i, name in enumerate(("falling_02", "falling_03", "falling_09")):
        put(f"site_grit_{i + 1}", hall(fade(hp(load(FALLING / f"bfh1_rock_{name}.ogg"), 400)[:int(1.3 * SR)], 0, .6), -4), -21)
    # The city past the cordon.
    train = meta("TRNSbwy_SubwayPassbyEnter_OS_01")
    put("city_train", fade(lp(train[:int(8 * SR)], 170), 1.5, 3), -17)
    for i in range(2):
        put(f"city_dog_{i + 1}", street(lp(meta(f"ANMLDog_DogBark_OS_0{i + 1}"), 1500), 0), -20)
    t = np.arange(int(9 * SR)) / SR
    wail = np.sin(2 * np.pi * np.cumsum(760 + 290 * np.sin(2 * np.pi * t / 4.2)) / SR) * np.sin(np.pi * t / 9) ** 1.5
    put("city_siren", street(lp(np.stack([wail, wail], 1).astype(np.float32), 1100), 2), -21)
    # The arena's own public address: the song's first four notes, as a jingle, from tired loudspeakers.
    chime = mix(*[(tuned_tube(m + 12, .15) * env(2.6, (0, 1), (2.6, .6)), 0, k * .34) for k, m in enumerate((62, 65, 69, 71))])
    put("city_chime", street(fx(chime, pb.HighpassFilter(500), pb.LowpassFilter(3000), pb.Distortion(9)), 2), -20)
    # Thunder overhead: the tear, the crack, then the sky rolling away.
    for i in range(3):
        s = 300 + 10 * i
        tear = hp(noise(.5, s), 900) * env(.5, (0, 0), (.12 + .05 * i, .5), (.2 + .05 * i, 1), (.5, 0))
        roll = lp(noise(6.5, s + 1, .8), 240) * env(6.5, (0, 0), (.25, 1), (1, .55), (1.7, .8), (3.2, .3), (6.5, 0))
        body = mix((level(tear, -14), -5), (level(roll, -10), 0, .1), (sweep(90, 28, 1.6, .5), 0, .2))
        put(f"thunder_near_{i + 1}", street(fx(body, pb.Compressor(-20, 3, 5, 200)), -2), -11)
    # In the dark.
    rng = np.random.default_rng(320)  # A mop bucket with one bad wheel, somewhere two floors up.
    rolling = lp(noise(5.5, 321, .6), 500) * .25
    squeaks = [(rolling, 0)]
    for k in range(9):
        t = np.arange(int(.2 * SR)) / SR
        f = rng.uniform(1500, 1750) * (1 + .22 * np.sin(np.pi * t / .2))
        x = (np.sin(2 * np.pi * np.cumsum(f) / SR) + .4 * np.sin(4.02 * np.pi * np.cumsum(f) / SR)) * np.sin(np.pi * t / .2) ** 2
        squeaks.append((np.stack([x, x], 1).astype(np.float32) * .5, -rng.uniform(0, 5), .2 + k * .56 + rng.uniform(0, .05)))
    put("dark_mop", hall(fade(lp(mix(*squeaks), 2600), .8, 1.2), 2), -21)
    for i, line in enumerate((((62, .5), (65, .5), (69, .5), (71, 2.2)), ((71, 1.1), (69, 1.1), (64, 2.0)), ((69, .9), (65, .9), (62, 2.4)))):
        notes, at = [], .1
        for m, d in line:
            notes.append((at, m - 12, d * .97, "~" if notes else "oo"))
            at += d
        call = mix(*[(sing(SUNG, [(a + .05 * v, m + up, d, w) for a, m, d, w in notes], at + 1, AGES[v], v), g)
                     for v, (up, g) in enumerate(((0, 0), (-12, -1), (0, -4)))])
        put(f"dark_call_{i + 1}", hall(lp(call, 2000), 4), -20)
    # Behind the blue door: the song, as far as she ever gets.
    e = .3
    song = "62 1 65 1 69 1 71 3 69 3 64 2 65 3 62 8 62 1 65 1 69 1 71 3 74 3 72 2 69 3 67 8 64 1 67 1 71 1 72 3 71 3 67 2 69 3 65 3 64 3 62 2 65 2 64 1 60 3 64 3 57 2 0 11"
    words, notes, at = song.split(), [], 0
    for m, d in zip(words[::2], words[1::2]):
        if m != "0":
            notes.append((at * e, int(m), int(d) * e * .93))
        at += int(d)
    words = [w for phrase in LYRIC for w in phrase] + ["oo", "~", "~", "~", "~"]
    through = sing(SUNG, [(at_, m, d * (.6 if w == "foam" else 1), w) for (at_, m, d), w in zip(notes, words, strict=True)], at * e)
    behind = lp(convolve(through, room("hall"), -8, 0)[:len(through)], 2200)  # muffled, but the words come through
    out_loop("door_song", behind, -20, 1, 4)


@group
def slow_time():
    """The ability on G: the song's first four notes struck together on scaffold tube and dragged
    down like a tape under a thumb; then the same chord let go of. All synthesised."""
    chord = mix(*[(tuned_tube(m, .8), -2 * k, .012 * k) for k, m in enumerate((62, 65, 69, 71))])

    def tape(x, rate):  # play x at a changing speed
        pos = np.cumsum(rate)
        pos = pos[pos < len(x) - 1]
        return np.stack([np.interp(pos, np.arange(len(x)), x[:, c]) for c in range(2)], 1).astype(np.float32)

    t = np.arange(int(1.7 * SR)) / SR
    down = tape(chord, .16 + .84 * np.exp(-t / .22))
    air = lp(noise(1.7, 41, .5), 900) * env(1.7, (0, 0), (.05, 1), (.5, .25), (1.7, 0))
    x = mix((level(down, -14), 0), (level(air, -16), -7), (sweep(130, 32, 1.4, .4, .16), 0))
    out("slow_in", fade(convolve(fx(x, pb.LowpassFilter(5200)), room("hall"), -10, 0)[:int(2.4 * SR)], 0, 1.2), -14, 2)
    t = np.arange(int(.62 * SR)) / SR
    up = tape(chord, .16 + .84 * (t / .62) ** 2) * env(.62, (0, 0), (.62, 1))[:, :1]
    rush = hp(noise(.62, 42, .4), 500) * env(.62, (0, 0), (.5, 1), (.62, 0))
    x = mix((level(up, -14), 0), (level(rush, -16), -8), (level(tuned_tube(74, .5), -14), -4, .58), (sweep(95, 48, .4, .1), -3, .58))
    out("slow_out", fade(convolve(x, room("hall"), -9, 0)[:int(1.9 * SR)], 0, 1.0), -15, 2)
    # The device on your back. The lever going home, the cells dying, waking up again, and ready.
    clack = bp(noise(.09, 51, .3), 700, 5200) * env(.09, (0, 1), (.012, .4), (.09, 0))
    x = mix((level(clack, -12), 0), (level(tuned_tube(50, .3), -14), -3), (sweep(150, 52, .16, .03), 0), (level(clack, -12), -9, .055))
    out("pack_lever", fade(x[:int(.4 * SR)], 0, .15), -14, 2)
    x = mix((sweep(420, 46, .5, .12, .1), 0), (level(lp(noise(.4, 52, .5), 1400) * env(.4, (0, 1), (.4, 0)), -16), -8), (level(clack, -14), -6, .3))
    out("pack_dead", fade(x[:int(.7 * SR)], 0, .3), -16, 2)
    ticks = [(level(clack[:int(.03 * SR)], -16), -8 + k * .5, .03 + k * .055 - k * k * .0014) for k in range(10)]
    x = mix(*ticks, (sweep(60, 190, .75, .3, .2), -4), (level(tuned_tube(62, .5), -14), -5, .5))
    out("pack_wake", fade(x[:int(1.0 * SR)], 0, .4), -17, 2)
    x = mix((level(tuned_tube(69, .6), -14), 0), (level(tuned_tube(74, .7), -14), 0, .11))
    out("pack_full", fade(convolve(x, room("hall"), -14, 0)[:int(1.3 * SR)], 0, .7), -17, 2)


@group
def arrival():
    """The intro cutscene. Real things heard from where the camera stands: mains hum, wind, an arc welder, weight.
    No whooshes, chimes, lasers or voices, and no music in here: that is what made the first version corny."""
    street, hall = (lambda x, wet: convolve(x, room("street"), wet, 0)), (lambda x, wet: convolve(x, room("hall"), wet, 0))
    wide = lambda y: np.repeat(np.asarray(y)[:, None], 2, 1).astype(np.float32)
    clock = lambda seconds: np.arange(round(seconds * SR)) / SR

    def mains(seconds, seed, dirt=1.0):
        """Fifty-cycle hum with a loose connection in it."""
        t, rng = clock(seconds), np.random.default_rng(seed)
        x = sum(g * np.sin(2 * np.pi * f * t + rng.uniform(0, 6)) for f, g in ((50, .8), (100, 1), (150, .35), (200, .5), (300, .3), (400, .2), (600, .12)))
        flutter = np.interp(t, np.arange(0, seconds + .06, .05), rng.uniform(1 - .5 * dirt, 1, len(np.arange(0, seconds + .06, .05))))
        return wide(x * flutter)

    def arc(seconds, seed):
        """An electric arc: thousands of tiny cracks a second, bunched on the mains cycle."""
        rng, size = np.random.default_rng(seed), round(seconds * SR)
        t = np.arange(size) / SR
        bunched = np.abs(np.sin(2 * np.pi * 50 * t)) ** 3 * np.interp(t, np.arange(0, seconds + .04, .03), rng.uniform(.15, 1, len(np.arange(0, seconds + .04, .03))))
        cracks = (rng.random((size, 2)) < .035 * bunched[:, None]) * rng.normal(0, 1, (size, 2)) * rng.exponential(1, (size, 2))
        return mix((level(bp(cracks.astype(np.float32), 900, 9000), -14), 0), (level(bp(cracks.astype(np.float32), 250, 1200), -14), -2))

    # The grid: current coming on in an empty place. It stops dead when the city appears.
    seconds = 2.37
    grow = env(seconds, (0, 0), (.25, .12), (1.6, .45), (seconds, 1))
    out("cine_grid", fade(mix((level(mains(seconds, 1), -16) * grow, 0), (level(arc(seconds, 2), -20) * grow ** 2, -6),
                              (level(lp(noise(seconds, 3, .8), 300), -18) * grow, -3)), .01, .006), -20, 2)
    # The city: a push of air, then height. Wind over a roof, traffic a long way down.
    t = clock(9.5)
    gust = wide(.55 + .3 * np.sin(2 * np.pi * .13 * t + 1) + .15 * np.sin(2 * np.pi * .31 * t))
    air = mix((level(bp(noise(9.5, 4, .6), 160, 1100), -18) * gust, 0), (level(lp(noise(9.5, 5, 1), 110), -18), 1), (level(bp(noise(9.5, 6, .3), 1800, 5200), -26) * gust ** 2, 0))
    out("cine_air", fade(mix((air * env(9.5, (0, 0), (.5, 1), (4, .8), (9.5, .5)), 0), (sweep(58, 27, 1.6, .5, .08), -4)), .005, 3), -21, 2, window=.5)
    # A Warden put on the street, cut to tron_spawn.ts: struck at .18 s, drawn upwards until it is solid at 1.5 s.
    crack = mix((hp(noise(.02, 7), 1500) * env(.02, (0, 1), (.02, 0)), 0), (bp(noise(.3, 8, .3), 150, 3000) * env(.3, (0, 1), (.03, .3), (.3, 0)), -4))
    draw = arc(1.32, 9) * env(1.32, (0, 1), (.15, .5), (1.2, .9), (1.32, 1)) + level(mains(1.32, 10), -17) * env(1.32, (0, .3), (1.32, 1)) * .7
    x = mix((level(crack, -9), 0, .18), (fade(draw, .004, .004), -5, .18), (sweep(72, 29, 1.5, .4, .05), 6, 1.5), (level(lp(noise(.5, 11, .7), 500) * env(.5, (0, 1), (.5, 0)), -13), 0, 1.5))
    out("cine_rez", fade(street(x, -9)[:int(4 * SR)], 0, 1.8), -14, 2)
    # Something very heavy that touches nothing: two low tones that beat against each other, and the dust moving.
    t = clock(3.4)
    slow = wide(.65 + .35 * np.sin(2 * np.pi * .55 * t - 1))
    weight = sum(g * np.sin(2 * np.pi * f * t) for f, g in ((43, 1), (45.6, 1), (86, .5), (91.2, .5), (129, .3), (137, .3), (215, .12), (228, .12)))
    x = mix((level(fx(wide(weight), pb.Distortion(8)), -16), 0), (level(bp(noise(3.4, 12, .7), 120, 900), -20) * slow, 0), (level(bp(noise(3.4, 13), 3000, 7000), -32) * slow, 0))
    out("cine_hover", fade(street(x, -14)[:int(4 * SR)], .5, .7), -18, 2, window=.5)
    # The column, over the whole shot: it hits the slab at .64 s, roars, lets go of a body at 2.16 s and burns on, low.
    seconds = 4.0
    roar = mix((level(lp(noise(seconds, 14, .8), 420), -12), 0), (level(bp(noise(seconds, 15, .5), 500, 2600), -18), -2), (level(arc(seconds, 16), -20), -5), (level(mains(seconds, 17), -18), -3))
    roar *= env(seconds, (0, 0), (.3, .05), (.62, .3), (.66, 1), (1.6, .75), (2.1, .9), (2.2, .22), (3.6, .14), (seconds, 0))
    body = pitch(load(OUT / "land_concrete_1.ogg"), -3)
    x = mix((roar, 0), (sweep(64, 25, 1.4, .45, .06), 7, .64), (level(crack, -10), 0, .64), (level(body, -12), 0, 2.16), (sweep(70, 34, .6, .16), 2, 2.16))
    out("cine_teleport", fade(hall(mix((x, 0), (silence(4.6), 0)), -9)[:int(4.6 * SR)], 0, .7), -12, 2)


@group
def impulse_responses():
    for kind in ("hall", "street"):
        save(OUT / f"ir_{kind}.ogg", room(kind) / np.abs(room(kind)).max() * .9, 2, 5)


def run(name):
    try:
        GROUPS[name]()
    except Exception as error:
        raise RuntimeError(f"group {name}: {error!r}") from error
    return name


if __name__ == "__main__":
    wanted = [g for g in GROUPS if not sys.argv[2:] or any(g.startswith(p) for p in sys.argv[2:])]
    first = [g for g in wanted if g != "ambience"]
    with ProcessPoolExecutor(4) as pool:
        for done in pool.map(run, first):
            print("built", done, flush=True)
    if "ambience" in wanted:  # reuses the finished distant explosions
        print("built", run("ambience"))
