"""Builds assets/audio/bank/*.ogg: every recorded and designed sound effect in the game.

  python src/scripts/audio/build-sfx.py <sources> [name-prefix ...]

<sources> is a folder holding checkouts of the libraries listed in
assets/audio/CREDITS.md (ff, meta, kenney, oga-N). With prefixes, only matching groups
are rebuilt. One-shots are levelled to one loudness, so the numbers in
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

SRC = Path(sys.argv[1])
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
    crack = load(SRC / "oga-6/various-sound-effects-0/snd_bullethit.wav")
    rocks = [load(FALLING / f"bfh1_rock_{n}.ogg") for n in ("falling_01", "falling_09", "breaking_02", "falling_02", "falling_03")]

    def snap(i, decay=.035):
        n = bp(noise(.12, 30 + i), 1200, 9000) * env(.12, (0, 1), (decay, .2), (.12, 0))
        return level(n, -14)

    def write(name, i, *layers, **kw):
        x = fx(mix(*layers), pb.HighpassFilter(80), pb.Compressor(-20, 3, 2, 60))
        out(f"hit_{name}_{i + 1}", x, kw.get("target", -14))

    for i in range(5):
        mining = level(trim(load(IMPACT / f"impactMining_00{i}.ogg")), -14)
        debris = level(fade(trim(rocks[i])[:int(.55 * SR)], 0, .3), -14)
        write("concrete", i, (snap(i), 0), (level(pitch(crack, -2 + i * .7), -14), -5), (mining, -3), (debris, -9, .03))
        plate = level(trim(load(IMPACT / f"impactPlate_heavy_00{i}.ogg")), -14)
        ring = level(trim(load(IMPACT / f"impactMetal_medium_00{i}.ogg")), -14)
        write("metal", i, (snap(i, .02), -1), (plate, -3), (pitch(ring, 3), -2))
        wood = level(trim(load(IMPACT / f"impactWood_heavy_00{i}.ogg")), -14)
        plank = level(trim(load(IMPACT / f"impactPlank_medium_00{i}.ogg")), -14)
        write("wood", i, (snap(i), -4), (wood, 0), (plank, -3, .004))
        glass = level(trim(load(IMPACT / f"impactGlass_heavy_00{i}.ogg")), -14)
        shards = level(trim(load(FALLING / f"bfh1_glass_falling_0{i % 4 + 1}.ogg"))[:int(.7 * SR)], -14)
        write("glass", i, (snap(i, .02), -3), (glass, 0), (shards, -6, .04))
        soft = level(trim(load(IMPACT / f"impactSoft_heavy_00{i}.ogg")), -14)
        spray = level(trim(meta(f"FEETHmn_ShoeDirtRun_OS_0{i + 1}")), -14)
        write("dirt", i, (soft, 0), (spray, -3), (lp(snap(i), 2500), -6))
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
    for i in range(4):
        x = mix((metal[i], 0), (level(pitch(metal[(i + 2) % 5], -7), -14), 0), (sweep(75, 34, .5, .13), 1), (level(servo[i % 2][:int(.5 * SR)], -14), -11, .06),
                (level(trim(load(FALLING / f"bfh1_rock_falling_0{i + 1}.ogg")), -14), -14, .05))
        out(f"warden_step_{i + 1}", fade(convolve(x, room("hall"), -16, 0)[:int(1.2 * SR)], 0, .6), -11, squash=9)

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
        spell(f"pw_lightningCast_{i + 1}", (L(lightning[i * 3]), 0), (L(fx(thunder, pb.HighShelfFilter(1500, 8, .7))[:int(2 * SR)]), -4, .03), (bp(noise(.09, 70 + i), 1500, 11000) * env(.09, (0, 1), (.09, 0)), 2), target=-10)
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
    riser = noise(3.0, 21, .4) * env(3.0, (0, .02), (2.4, .5), (3, 1))
    tone = np.repeat(np.sin(2 * np.pi * np.cumsum(55 * 2 ** (np.arange(3 * SR) / SR / 1.5)) / SR)[:, None], 2, 1).astype(np.float32) * env(3.0, (0, 0), (3, .6))
    out("cine_riser", mix((level(hp(riser, 250), -14), 0), (level(tone, -14), -5), (level(reverse(bell(4, -12)), -14), -3, 1.2)), -13, 2, window=.3)
    out("cine_whoosh", fade(mix((level(pitch(meta("SWSH_Swoosh_OS_04"), -9), -13), 0), (level(load(glob(str(SRC / "oga-12/**/qubodup-megaswosh1.wav"), recursive=True)[0]), -13), 0, .1)), .02, .3), -14, 2)
    out("cine_boom", fade(convolve(mix((sweep(88, 24, 2.6, .8), 0), (level(load(ELECTRIC / "deathboom.wav", .2), -12), -3), (level(meta("DSGNImpt_ImpactCreepyReverb_OS_02"), -12), -2)), room("hall"), -10, 0)[:int(4 * SR)], 0, 2.2), -10, 2, window=.2)
    x = mix((reverse(level(load(MAGIC / "Lightning Spell Impact 1_s06.wav", .4, 1.6), -12)), -2), (level(load(ELECTRIC / "teleport_1.wav"), -12), 0, 1.15), (level(load(MAGIC / "Lightning Spell Impact 5_s06.wav"), -12), -1, 1.2), (sweep(100, 27, 1.5, .4), 1, 1.2))
    out("cine_teleport", fade(convolve(x, room("street"), -11, 0)[:int(4 * SR)], 0, 1.8), -10, 2)
    out("cine_grab", fade(convolve(mix((level(trim(load(IMPACT / "impactPunch_heavy_003.ogg")), -11), 0), (level(meta("CLOTHMvmt_MovementWithGear_OS_03"), -13), 0), (level(pitch(load(IMPACT / "impactPlate_heavy_001.ogg"), -6), -11), -1), (sweep(90, 30, 1, .25), 0)), room("hall"), -9, 0)[:int(2.4 * SR)], 0, 1.2), -10, 2)
    out("cine_servo", fade(level(meta("MOTRSrvo_Servo_OS_02", .2, 2.2), -15), .05, .6), -16, 2)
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
    def wind(seconds, s, lo, hi):
        n = noise(seconds, s, .55)
        slow = lp(noise(seconds, s + 1), .35, 1)
        slow = .55 + .45 * slow / np.abs(slow).max()
        whistle = bp(noise(seconds, s + 2), 520, 760) * np.clip(slow - .5, 0, 1) * 2.2
        return bp(n, lo, hi) * slow + whistle * .5

    n = 34
    site = meta("AMBCnst_ConstructionSiteMedium_LOOP_01", 0, n)
    room_tone = meta("AMBInd_RoomToneMachineRoom_LOOP_01", 0, n)
    creak = [level(meta(f"METLFric_ScratchCreepyReverb_OS_0{i}"), -20) for i in (1, 2)]
    drips = mix(*[(level(pitch(trim(load(IMPACT / f"impactGlass_light_00{i % 5}.ogg")), 5)[:int(.1 * SR)], -24), -4, 2.1 + 3.7 * i) for i in range(8)])
    inside = mix((level(lp(convolve(site, room("hall"), 0, None)[:n * SR], 1500), -20), -9), (level(room_tone, -20), 0),
                 (level(wind(n, 41, 60, 900), -20), -3), (convolve(mix((creak[0], 0, 7), (creak[1], 0, 21)), room("hall"), 0, -8)[:n * SR], -17),
                 (convolve(drips, room("hall"), 0, -4), -12))
    out_loop("amb_interior", loop(width(inside[:n * SR], 1.5), 30, 3), -24, 2, 3)
    city = meta("AMBUrbn_CityAmerican_LOOP_01", 4, 4 + n)
    trees = meta("WINDVege_LightWindTreesBirds_LOOP_01", 12, 12 + n)
    far = mix(*[(level(load(OUT / f"explosion_far_{k}.ogg"), -22), g, at) for k, g, at in ((1, -4, 5.5), (2, -8, 16), (3, -5, 26))]) if (OUT / "explosion_far_1.ogg").exists() else silence(1)
    outside = mix((level(lp(city, 420), -20), -5), (level(hp(trees, 300), -20), -8), (level(wind(n, 51, 90, 2400), -20), 0), (far, -4))
    out_loop("amb_exterior", loop(width(outside[:n * SR], 1.5), 30, 3), -24, 2, 3)
    drone = meta("DSGNDron_DroneCreepy_OS_02", 3, 3 + n)
    fire = load(SRC / "oga-5/some-sounds-0/all-in-one_0/fire seamless.wav")
    blaze = np.tile(fire, (5, 1))[:n * SR]
    embers = load(glob(str(SRC / "oga-10/**/torchBurning.ogg"), recursive=True)[0], 30, 30 + n)
    dark = mix((level(lp(shift(drone, -12), 900), -20), -2), (level(lp(blaze, 220), -20), 0), (level(wind(n, 61, 50, 700), -20), -2), (level(embers, -20), -15))
    out_loop("amb_blackout", loop(width(dark[:n * SR], 1.5), 30, 3), -23, 2, 3)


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
