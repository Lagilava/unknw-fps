# Audio credits

Every file here is built by `src/scripts/audio/` from the libraries below: cut, layered,
filtered, reverberated and levelled. None is an untouched original.

## Attribution required

**"Oculus Audio Pack 01" by Oculus VR, LLC**
(https://developers.meta.com/vr/downloads/package/oculus-audio-pack-1/), licensed under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Files were renamed to the UCS naming
convention and OGG previews transcoded from the original WAVs; this project then edited, layered
and processed them.

**Voices of the zombies**, recorded by these people for Freesound and reached through NCSOFT's
[Designed Vocalizations Dataset](https://huggingface.co/datasets/NCSOFT/Designed-Vocalizations-Dataset). Cut, layered, filtered and placed in a room by `build-foes.py`:

- **enochrooted** ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)): ["Toni-HighGrowl2.wav"](https://freesound.org/s/49467/), ["Toni-DeepGrowl2.wav"](https://freesound.org/s/49465/), ["Toni-DeepGrowl.wav"](https://freesound.org/s/49464/)
- **jessepash** ([CC BY 3.0](https://creativecommons.org/licenses/by/3.0/)): ["Creature6.wav"](https://freesound.org/s/235374/), ["Creature7.wav"](https://freesound.org/s/235379/), ["Creature8.wav"](https://freesound.org/s/235378/), ["Creature9.wav"](https://freesound.org/s/235380/), ["Creature10.wav"](https://freesound.org/s/235373/), ["Creature11.wav"](https://freesound.org/s/235372/), ["Creature2.wav"](https://freesound.org/s/235370/), ["Creature3.wav"](https://freesound.org/s/235377/), ["Creature4.wav"](https://freesound.org/s/235376/)
- **l4red0** ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)): ["Zombie eating flesh.wav"](https://freesound.org/s/181370/), ["Zombie drool.wav"](https://freesound.org/s/181371/), ["zombie_01.wav"](https://freesound.org/s/181372/)
- **malexmedia** ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)): ["malexmedia_man_scream.wav"](https://freesound.org/s/31818/)
- **TRNGLE** ([CC BY 3.0](https://creativecommons.org/licenses/by/3.0/)): ["zombie moan 01.wav"](https://freesound.org/s/390614/), ["zombie moan 03.wav"](https://freesound.org/s/390618/)

The game shows these credits under Settings → Audio. Keep them there while any of these sounds ship.

## Made for this game

The drones' armour (`armor_*`, `core_burst_*`, `wreck_land_*`) is synthesised from nothing by `build-armor.py`.

## Public domain (CC0)

| Library | Used for |
|---|---|
| Free Firearm Sound Library | gunshots, echoes, reload handling |
| [VSCO 2 Community Edition](https://github.com/sgossner/VSCO-2-CE), Versilian Studios | the orchestra in the score |
| [Kenney](https://kenney.nl) Impact Sounds, Interface Sounds | footsteps, impacts, interface |
| [OpenGameArt](https://opengameart.org) packs, by page name below | creatures, fire, magic, electricity, explosions, sci-fi |

[FSD50K](https://huggingface.co/datasets/Fhrozen/FSD50k) clips released as CC0, for the enemies' voices, bodies and falls
(`build-enemies.py`), each at `freesound.org/s/<id>`: 60002, 104030, 104032, 127167, 128227, 132929, 160350, 166943, 169811, 170671, 187136, 193759, 196718, 196720, 196721, 218893, 218894, 218895, 221650, 222589, 233141, 233146, 233148, 233152, 233155, 233157, 233171, 233173, 233186, 242622, 242623, 244926, 249791, 249811, 256603, 257926, 263619, 269483, 270383, 280206, 319104, 328816, 340510, 340512, 340606, 341090, 341178, 344712, 346692, 346693, 346694, 346695, 369589, 369590, 375530, 375531, 375549, 375550, 377337, 380156, 384213, 386289, 389523, 394732, 395423, 396240, 396536, 398077, 401756, 406197, 406678, 410343, 415136, 426229, 429124, 429130, 433735.

More of them for hits, the drones and the zombies' bodies (`build-foes.py`): 33931, 33932, 33934, 48980, 90143, 101733, 116608, 127543, 141563, 145362, 154466, 159663, 162865, 170671, 171994, 172000, 175415, 186933, 188828, 193058, 198403, 200978, 202003, 202015, 202016, 203368, 203372, 203373, 203375, 203377, 208689, 209392, 209393, 209490, 209627, 210897, 217389, 217390, 217393, 234237, 253580, 257350, 264480, 319996, 326782, 326795, 326800, 326838, 326841, 328541, 332668, 336574, 336578, 336586, 336587, 336590, 336591, 336592, 340577, 346108, 353793, 360796, 367125, 369910, 369924, 386102, 386103, 386105, 386106, 386108, 386109, 386113, 386129, 386130, 386195, 386196, 386214, 386215, 386218, 386238, 386241, 386306, 386309, 386331, 396240, 398077, 400784, 403642, 403644, 403645, 406197, 414848, 420716, 429130.

Zombie voices in the public domain, from the same dataset as the ones above, each at `freesound.org/s/<id>`: 151215, 196718, 196721, 196723, 344005, 518210, 518214, 518334, 518335, 518336, 518337, 520261, 520263, 520264, 520267, 520268, 520269, 520270, 520271, 520272, 520274, 520275, 520277, 520281, 520282, 520283, 520286, 547181, 547182, 547183, 547184, 547185, 547187, 547188, 547190, 547191, 547192, 547195, 547196, 547197, 547205, 547206, 547207, 547209, 743298.

More of them for the things to use on the map (`build-things.py`): 57939, 88499, 177959, 250194, 328760, 349263, 349264, 349266, 349268, 369981, 406110.

OpenGameArt pages (`opengameart.org/content/<name>`): 150-combat-sound-effects,
80-cc0-creature-sfx, 80-cc0-creture-sfx-2, 75-cc0-breaking-falling-hit-sfx, 50-cc0-sci-fi-sfx,
100-cc0-sfx-2, misc-sfx-pack, catching-fire, zombies-sound-pack, flare-ignition,
fire-staff-sound-effects, electricity-game-sound-pack, some-sounds-0, various-sound-effects-0,
compressed-gas-leak-sfx, 100-cc0-sfx (water), 100-cc0-metal-and-wood-sfx (splintering wood), chunky-explosion, cannon-fire, and single files by qubodup.

## Made for this game

- **Score** (`music/`): composed in `build-score.py`; orchestra and piano samples from VSCO 2 CE, site percussion from the
  libraries above, synths generated. Juno's singing is [SoulX-Singer](https://github.com/Soul-AILab/SoulX-Singer)
  (Apache-2.0) in `sing-takes.py`, given an invented voice; no real singer is imitated.
- **Lucan Vey** (`vo/vey_*`): an invented voice, first described to [Qwen3-TTS](https://huggingface.co/Qwen/Qwen3-TTS-12Hz-1.7B-VoiceDesign) and acted line by line by [VoxCPM2](https://huggingface.co/openbmb/VoxCPM2) (both Apache-2.0), directed in `act-vey.py`, checked in `check-vey.py`; no real person is imitated.
- **Story scenes** (`vo/visit_*`, `story_*`): rooms, rain, the crowd on the loudspeaker and the phone generated in `build-rooms.py`; piano and strings from VSCO 2 CE in `build-score.py`. They have no voices.
- **The site crew** (`bank/crew_*`): six invented voices by the same model from `act-crew.py` and `act-crew-more.py`; their grunts are FSD50K recordings.
- **Intro cutscene** (`bank/cine_grid`, `cine_air`, `cine_rez`, `cine_hover`, `cine_teleport`): synthesised in `build-sfx.py`,
  with the landing taken from `land_concrete_1.ogg`.
- **Car alarm** (`bank/car_alarm.ogg`): synthesised in `build-sfx.py`, no recordings.
- **Teddy bear in the mystery box** (`bank/box_teddy.ogg`): synthesised in `build-teddy-sound.py`, no recordings.
- **Hydrant** (`bank/hydrant_*.ogg`): the water is synthesised in `build-things.py`.
- **Slow time** (`bank/slow_*.ogg`, `pack_*.ogg`): synthesised in `build-sfx.py`, no recordings.
- **Room reverbs** (`bank/ir_*.ogg`): simulated with pyroomacoustics.
