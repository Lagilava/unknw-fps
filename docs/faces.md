# Moving faces

Three uses, all driven by film of real actors: the player and a clone in play, the player in the game's cutscenes, and the people in the
story scenes. No film is in the repository, only what was measured in it.

## In play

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

## The player in the game's cutscenes

`src/modules/player_acting.ts` says what the face does in each shot that shows it: the intro (waking on the deck) and the close-ups of blackouts
10, 20, 30 and 40. Expressions are the recordings `dread`, `alarm` and `resolve` in `face_clips.ts`; lids, eyes and the turn of the head are keys.
Shot times are not touched. **The cutscenes play as recorded films, so a change is seen only after** `record-films.cjs` **has run again.**

## The people in the story scenes

1. `build-story-people.py` gives each of the five models 15 small movements (jaw, grin, frown, inner brow...) beside the hand-set looks.
2. `src/scripts/face/read-performances.py` follows MediaPipe's 478 points through an actor's takes and solves, frame by frame, which mix of those
   movements puts Juno's own points in the same places (`story-landmarks.npz`), and how the head turned. It writes `src/modules/story_takes.ts`.
   The blendshape scores are not used for the mouth and brows: they hardly notice sadness.
3. `src/modules/story_acting.ts` picks takes for each subtitle by one letter in `MOODS` (plain, sad, angry, glad, worried): one letter per subtitle,
   checked by `npm run test:faces`. A new line needs its letters. Lines without them keep the old hand-set face.
4. `juno.ts` still directs where people stand, look and cry. Only the person on screen who says the line moves their mouth. In close-ups the glass is a little
   clearer while an actor plays, or the acting is lost in the blur.

One actor per person: Juno 1074, Mrs. Adeyemi 1061, Vey 1051, you 1059. Look at a scene in `src/story_lab.html`: `storyLab.visit('juno_1')`.
A performance of the real lines, filmed on a phone from the front, can go through the same script.

## Sources

- CREMA-D, Cao et al. 2014, Open Database License 1.0. Only the measured movements are in the repository, no film. Credited in Settings, Audio.
- ICT-FaceKit, USC Institute for Creative Technologies, MIT.
- MediaPipe Face Landmarker, Google, Apache 2.0 (used while building, not shipped).
