# Cutscene scripts

The game's six cutscenes, written as scripts: what each one is about, what happens in every shot, and when the sound
comes in. The code (`src/modules/blackouts.ts`, the intro and first blackout in `src/three_fps_game.ts`) and the score's
`CUTS` (`src/scripts/audio/build-score.py`) carry these times out. Change a time here, there and there, then render the
cue and record the film again (`node src/scripts/record-films.cjs <cue>`).

## Rules every film keeps

These came out of one review: "the drones in smoke come fast, then slow, then fast", "the lightning hits the crane, then
there is no electricity, then it races down", and, for all of them, no script, no direction, sound that does not hold
together.

1. **One clock per action.** Anything that travels (smoke, current, drones, a ring) is one function of film time over
   every shot it is in. No shot restarts it with its own ease. A cut shows the same thing moving at the same speed, a
   little further on.
2. **Cause, then effect, at once.** What something does follows on screen within a beat (0.1 to 0.3 s). The strike sets
   the current going in the same shot; a lamp goes out when the dark reaches it, not before.
3. **One move per shot, at a steady pace.** A shot is a push, a pull, a pan, a tilt or a follow. It eases only into the
   film and out of the last hold. A move that starts fast and drifts to a stop reads as the film slowing down.
4. **The camera follows what the scene is about.** It tilts down the crane with the current, backs away in front of
   the smoke, looks where the next thing will happen a beat before it does.
5. **Shots of 1 to 3 s that get shorter towards the turn,** then one longer shot to land on (the player and the fire).
6. **Sound is cut to the picture, not to the cuts.** Every effect lands on the frame its event is seen. Ambience runs
   under the cuts without restarting. The music comes in once, late and low, and lands on the first frame of the wave.
   Nobody sings, nothing hits on a cut.

## Arrival (intro, wave 1) — 27.1 s

The city is drawn for a show; two Wardens are dropped into it; the player is beamed in and grabs a pistol. Its look and
pace were asked for and are kept. Times: `CUTS["intro"]`.

## The first blackout (wave 10) — 17.5 s, an accident

| Shot | Time | What we see | Camera |
| --- | --- | --- | --- |
| 1 | 0.5 to 4.3 | The operator small against the site, lights still on | High behind them, a slow steady push |
| 2 | 4.3 to 7.9 | Their face as the power stutters out (four flickers, then dark) | Close, a steady push in |
| 3 | 7.9 to 11.5 | The black sun over the city, its rim lighting | Tilt up from the city to the disc, steady |
| 4 | 11.5 to 16.1 | The flamethrower on the floor, pilot burning | Low, a slow push along the barrel; fade |

Sound: the tune, small and warm, over the lit site; the chord cut to pieces by the flickers; one great chord on the
sun; the wave's machine wakes note by note under the flamethrower and lands on the wave. Shot times stay as they were
(the pace was asked for); the moves are now steady instead of fast-then-stopping.

## Wave 20 — the show switches the lights off — 13.4 s

Too tidy to be an accident. The lamps go out row by row, walking away from you, in step (one row every 0.6 s, the
beat of the score's 100 to the minute). Then the show lowers a flamethrower to you on two wires.

| Shot | Time | What we see | Camera |
| --- | --- | --- | --- |
| 1 | 0.5 to 4.2 | The lit site from the south; the grid shows in the sky (1.0). Rows go out from the near end: 2.4, 3.0, 3.6, 4.2 | High, tilts down to the site by 2.2, then a steady push |
| 2 | 4.2 to 6.6 | The crane: its own lamps go out at 4.8 and 5.4; dark at 6.0 | Long lens from the side, tilting up the crane |
| 3 | 6.6 to 9.2 | The player alone under the grid | Low behind them, still but breathing |
| 4 | 9.2 to 13.4 | The flamethrower comes down on wires (9.6 to 11.3), its pilot lights (11.6) | Close beside the player, slow push; fade at 12.7 |

Sound: a breaker on every row, louder as they come nearer the crane; the crane's motor (9.0) and chain (9.7) as the
wires pay out; the pilot (11.6). Music: one low note once it is dark (6.0); the pulse starts far off as the
flamethrower comes down (9.6) and lands on the wave (13.4).

## Wave 30 — lightning takes the power — 14.7 s

Nobody planned this one. We follow the stroke: out of the sky, down the crane, over the wet ground, out. After that
only the flashes show anything, and every flash shows the drones a little nearer.

| Shot | Time | What we see | Camera |
| --- | --- | --- | --- |
| 1 | 0.5 to 2.7 | The crane climbing into the storm; flickers in the cloud (1.1, 2.0) | Low on the slab, tilting up the mast |
| 2 | 2.7 to 4.8 | The strike (3.5). The current starts down the mast at once | Wide, still; the shock shakes it |
| 3 | 4.8 to 7.6 | The current runs on down (to the ground at 6.3), arcs race over the wet slab, the lamps blow as they reach them (6.4, 6.8, 7.2), dark (7.45) | Follows the current down, steady, ends low on the ground |
| 4 | 7.6 to 10.0 | The player in the dark; two flashes show drones behind (8.4, 9.3); they turn (9.45) | Close on the face, lit by the flashes |
| 5 | 10.0 to 11.7 | The player from above; one drone close | High, still |
| 6 | 11.7 to 14.7 | The flamethrower lights (12.0) and fires (12.35) at them | Low, a slow push; fade at 14.0 |

The current goes down the mast at one speed from 3.5 to 6.3 (about 12 m a second), across the cut.

Sound: rain all through; far thunder with the cloud flickers; the crack on the strike and the current's buzz from that
same instant; a metal blow when it reaches the ground; glass as each lamp goes; a breaker on the dark. Music: one bare
fifth once it is dark (7.6), the pulse from the fire to the wave.

## Wave 40 — the drones bring the dark — 13.2 s

The dark comes off them like smoke. It rolls over the city and the site at one speed (about 40 m a second), reaches
the camera, and closes round the player as a ring. Then the player pushes the ring open with fire.

| Shot | Time | What we see | Camera |
| --- | --- | --- | --- |
| 1 | 0.5 to 3.5 | The wall of smoke rolls in over the city; the crane's lamps go as it reaches them (3.25) | High over the site, a slow push towards it |
| 2 | 3.5 to 5.9 | At ground level the same wall comes at us; lamps blow as it passes (3.9 to 5.55); the drones come out of it, one covers the lens (5.75) | Low, backing away, shaking more as it comes |
| 3 | 5.9 to 8.4 | The ring closes on the player, fast at first, slowing as it shuts | Looking down at an angle, moving in with it |
| 4 | 8.4 to 9.3 | Their face in the dark | Close |
| 5 | 9.3 to 10.2 | The pilot lights at the nozzle | Close on the gun |
| 6 | 10.2 to 13.2 | They spin, the fire pushes the ring open | Pulls back as it opens; fade at 12.5 |

Sound: wind, then the hover of drones far off; the dust and roar of the wall at ground level; glass as the lamps go;
a drone passing the lens. Music: one bass note that comes at you and stops dead as the body covers the lens, another
that closes with the ring and stops with it, then the pulse from the fire to the wave.

## Wave 50 — you cut the power — 13 s

You switch the show off. The lamps die outward from the cabinet you shot, the dome's panels come off, and behind them
is a real night sky, the only one in the year.

| Shot | Time | What we see | Camera |
| --- | --- | --- | --- |
| 1 | 0.5 to 2.6 | The player aims at the power cabinet | Over the shoulder, a slow push |
| 2 | 2.6 to 3.9 | The cabinet; the shot hits (3.4), sparks, its lights die | Close from the side |
| 3 | 3.9 to 6.1 | The site's lamps die outward (4.4, 4.75, 5.1), dark (5.5) | High from the south, a steady push |
| 4 | 6.1 to 8.8 | The dome comes off (6.3 to 8.1) and the stars are there | From beside the crane, tilting up into the sky |
| 5 | 8.8 to 13.0 | The player looking up; the pilot lights (11.2) | Low behind them, slow push; fade at 12.3 |

Sound: the shot and the metal hit, the power dying, a breaker for each ring of lamps, wind when the sky opens. Music:
Juno's first notes on one warm voice as the stars appear (7.0), the pulse from the pilot to the wave.
