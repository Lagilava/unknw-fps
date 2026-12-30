# UNKNW motion sources

Open Pete-Motion.blend in Blender 5.3 and use the Action Editor to select Reload | pistol, Reload | akimbo or another weapon. Each reload uses a normalized 110-frame timeline. The game maps the action to each weapon duration, overlays the moving legs and solves the final grip against the rendered model. Props live in assets/models/weapons. The player file shows body poses alone.

Parasite-Motion.blend holds the zombie rotation actions. The runtime retains original translation tracks, damage timing and ground contact.

Drone-Motion.blend holds the three drones, each on its own control rig, and every move they make (Action Editor: `Siege Drone | releaseA` and so on). The game plays these moves as they are, from assets/models/drones/motion.json.gz.

## The drones

- `drones.py` runs everything: it builds the rigs on the game's own bodies (`drone-bodies.json.gz`), keys the moves, works out what hangs loose, and writes the .blend and the game's file. `pip install bpy==5.3.1`, then `python choreography/drones.py`. About 15 seconds.
- `drone_moves.py` is the animation: poses and timing per drone. Change a move here.
- `drone_rig.py` is the rig: hands that are placed and elbows that follow, a head that keeps its own direction, and `follow`, which gives feathers, shoulder armour, skirt plates, waist rings and fingers their own weight.
- To animate by hand instead, edit an action in Drone-Motion.blend, save, and run `blender --background choreography/Drone-Motion.blend --python choreography/drones.py -- --export`. A plain run of drones.py replaces hand edits.
- If the drones' shapes or joints change in storm_warden.ts, run src/scripts/export-drone-bodies.cjs first.
- Look at a move without booting the game: src/anim_lab.html, `animLab.film('seraph', 'play:habit1')`.

## The zombies

- `weight.py` gives a move real weight (`pip install mujoco==4.2.0`, and set `OPENBLAS_NUM_THREADS=1` or it takes minutes). The keyed move is what the body WANTS; a simulated body with mass, limited strength and gravity tries to do it, and the game gets what that body managed. All zombie blows (`heavy`, `two`, `slam` and `weigh` in `zombie_moves.py`) and all drone attacks (`weight=` and `heft` in `drone_moves.py`: strength of engines and arms over time) go through it. `power` is how strong the body is for its mass: too low and the blow lands late, too high and the weight is gone. The slam and the Warden's two shots were approved as they are and keep the older controller (`power` 0). For the drones' attacks the .blend holds the keyed intent, only the exported file has the result.
- `zombies.py <folder>` runs everything: it lays recordings of real people on the zombie's skeleton, adds the animator's keys, and writes `Zombie-Motion.blend` (one action per move) and `assets/zombies/motion.json.gz`. `pip install bpy==5.3.1 numpy scipy "jax[cpu]" numba mujoco==4.2.0`. About two minutes; set `OPENBLAS_NUM_THREADS=1`.
- `zombie_moves.py` is the animation: which stretch of which recording, how its timing is bent, and the keys on top. Change a move here.
- `zombie_rig.py` is the puppet: retargeting, closing a gait into a cycle, legs that keep the feet where they were, a head that stays on the target, and dead arms that swing by their own weight.
- The numbered recordings (`09_01` and so on) are the CMU Graphics Lab Motion Capture Database, free for any use, as single GLB files named `<subject>_<trial>.glb`: huggingface.co/datasets/codepawl/cmu-mocap-glb. They are not kept here. The data was obtained from mocap.cs.cmu.edu; the database was created with funding from NSF EIA-0196217. `running crawl`, `zombie attack`, `zombie biting` and `zombie neck bite` are the Mixamo files in this folder. The leap is a dive (128_10, 90_16), its miss and the climb get up off the floor with 140_01. How the player's body answers while held is baked apart, by `src/scripts/bake-held-clip.py` (19_03).
- `zombie_touch.py` keeps hands and forearms out of the body, measured on the real skin; every full run applies it. `python choreography/zombie_touch.py <folder> [move]` lists what is left (`--before` leaves the correction out). It only smooths over small contact: a hand that goes deep needs its own keys (`handL`, `handR`, `awayL`). Hand edits are not checked.
- **The player is in the scene.** `held-player.npz` is the player's skin and bones while they are grabbed, taken from the running game: `node src/scripts/export-held-player.cjs`, then `python choreography/held_player.py /tmp/held-player.json`. Make it again when the player's model, clothes, backpack or rifle hold changes.
- `zombie_holds.py <folder>` works out the bite, the leap and the climb against that body with `contact.py`: teeth pinned to the neck, palms to what they hold, feet to the floor, joints within limits, nothing through anything. About a minute a move; the result is `held-moves.npz`, which `zombies.py` puts in Blender and in the game's file. `pip install "jax[cpu]" scipy numba`.
- `zombie_joints.py` holds what a wrist, forearm and elbow can do and brings every move inside it, changing as little as it can and keeping the claws where they were. `python choreography/zombie_joints.py <folder> [moves] --before` shows what was wrong.
- `zombie_room.py` measures each blow against the player: how near the zombie may stand frame by frame, and the second a claw really touches (that is when it hurts).
- To animate by hand instead, edit an action in Zombie-Motion.blend, save, and run `python choreography/zombies.py --export`. A full run replaces hand edits.
- Look at a move without booting the game: src/anim_lab.html, `animLab.film('zombie', 'run:scuttler')`. `npm run test:enemies` checks the file.

## Rebuild from the project root

1. Run Blender with --background --factory-startup --python-exit-code 1 --python choreography/bake.py. This reads base.gz and the original zombie GLBs in this directory. It writes the two skeletal scenes, motion.gz and the runtime zombie GLBs.
2. Copy choreography/motion.gz to assets/models/player/animation-bank.json.gz. The generic FBX animation optimizer replaces this bank, so repeat the copy after using it.
3. Run Blender with --background --factory-startup --python-exit-code 1 --python src/scripts/blender-arsenal.py to regenerate the two pistol models and their .blend files, then node src/scripts/pack-weapons.mjs on the two GLBs. See docs/blender-weapons.md.
4. Run Blender with --background --factory-startup --python-exit-code 1 --python choreography/drones.py to regenerate the drones' scene and moves.
5. Run node choreography/check.cjs, then npm run typecheck and npm run build with Node 24.
6. Run npx playwright test -c playwright.offline.config.cjs motion-offline pose-review reload-contact angel-offline in the built project.

The Python scripts are the reproducible sources. Manual edits to the saved actions need a separate export before they can affect the game. Rebuilding replaces the generated scenes.

## Sidearm review

The Service Pistol uses an independent slide, trigger guard and detachable magazine. Gemini uses a pair of captive cassettes. Each cassette stays engaged while the pistols cycle in sequence. The final hand orientations and finger articulation come from weapon_hand_fit.ts. Open Animation Lab to inspect the combined pose.

For a frame-stepped recording run the sidearm-video Playwright test with the offline config after building. Run Blender in background mode with --python choreography/review.py to assemble the captured sequence at 30 fps. Each weapon appears at normal speed in three-quarter view followed by half speed in profile.
