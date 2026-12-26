# Moving faces

The player and one clone (the groundworker) can move their faces. It is a test on those two. The other five wear glasses, masks or a
visor that hide the eyes, the mouth or both.

## How it is made

1. **Read real faces.** `src/scripts/face/read-faces.py` runs MediaPipe Face Landmarker over film of actors (CREMA-D) and writes the parts
   the game plays to `src/modules/face_clips.ts`: 3 blinks, 3 shouts, 3 pains, 1 look down the sights.
   Pain comes from the strongest "disgust" takes, which use the same muscles (brow down, eyes shut, lip up); nobody was hurt for it.
   MediaPipe never reports a wrinkled nose, so `sneer` is worked out from the brow and the upper lip.
2. **Build the shapes.** `src/scripts/face/build-faces.py` (Blender) lays ICT-FaceKit's scanned expressions over the character's own head and
   stores 23 shapes in the GLB. It adds teeth and a tongue, and the inside of the mouth for the crew, coloured from the character's own texture. Still one mesh, one draw.
3. **Play them.** `src/modules/face.ts` mixes the recordings with blinking, glances, strain, breath and wounds, and sets morph weights.

**Run step 2 again whenever a face model is rebuilt** (`build-site-crew.py`, `convert-pete.mjs`), or the face goes still. `npm run test:faces`
fails if it was forgotten.

## Points on the faces

`src/scripts/face/landmarks.npz` holds where MediaPipe saw its 478 points on a straight-on picture of three heads: `ict`, `pete` and `scan`
(`assets/models/character.glb`, which every worker is cut from), in metres. The two characters never change shape there, so it only has to
be made again for a new head.

## Who plays what

- Worker: `crewSay` opens the mouth with the voice, `hurt` in `crew_body.ts` gives pain, `updateCrewFall` lets the face go slack. The eyes
  reach the player before the head does. Beyond 22 m nothing moves.
- Player (`updatePlayerFace`): the eye off the sights half shuts when aiming, teeth show in a long burst, a shout goes with the knife.
- WebGPU: off (`stillFace`).

## Looking at one

In a `?test=1` game: `__rbTest.pauseForAnimationReview()`, then
`__rbTest.filmFace("player", [[1, "aim"], [3, "relax"], [3.5, "hurt"]], { seconds: 5 })`. It returns pictures. Use a worker's name for a clone.

## Sources

- CREMA-D, Cao et al. 2014, Open Database License 1.0. Only the measured movements are in the repository, no film. Credit it if the game is released.
- ICT-FaceKit, USC Institute for Creative Technologies, MIT.
- MediaPipe Face Landmarker, Google, Apache 2.0 (used while building, not shipped).
