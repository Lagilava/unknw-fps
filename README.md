<div align="center">

# UNKNW — Containment Protocol

**A third-person survival shooter that runs in your browser.**
One wave is one week. Last all 52 and the show pays the rent.

[![Watch the 30-second trailer](docs/media/teaser.webp)](https://lagilava.github.io/unknw-fps/trailer.mp4)

**[▶ Play now, free, no install](https://lagilava.github.io/unknw-fps/)** · **[🎬 Watch the trailer](https://lagilava.github.io/unknw-fps/trailer.mp4)** ([file](docs/media/trailer.mp4)) · **[Report a bug](https://github.com/Lagilava/unknw-fps/issues)**

*Every picture on this page, and every frame and sound in the trailer, comes from the running game, captured on a real GPU by scripts in this repo. No concept art, no paint-overs.*

</div>

---

## The pitch

You told your sister you got a job on the ferries. You didn't. You signed up for a live show: one wave of machines a week, on air, for a year. Clear week 52 and the show pays everything your family owes. Go down before that and they get nothing.

So every week the grid draws a building site out of the dark, something comes down out of the sky to meet you, and you hold the line with a pistol and whatever you can earn.

- **Hold, don't just clear.** Each wave hides a relay somewhere new. Stand on it for seven uncontested seconds while the field fights back.
- **Five enemies, five minds, one squad.** Each type has its own brain and its own preferred distance. Above them, the squad decides who has seen you, who takes cover, and whose turn it is to attack.
- **Earn your arsenal.** Kills pay. Spend it at the mystery box, on seven engraved Pack-a-Punch tiers, and on perks at the plaza statue.
- **A different week every week.** Each wave brings its own sky, haze and rain, and its own chapter of the score.
- **Blackout weeks.** Every tenth wave the power dies, the horizon burns, and your gun becomes an incinerator.
- **A story told between the fights,** in short filmed scenes and in the Archive, which opens up the longer you last. Saved games keep a year from having to be one sitting.
- **Bring friends.** Peer-to-peer co-op and versus over WebRTC, with a one-click internet launcher.
- **Runs everywhere.** Browser, a Windows/macOS/Linux desktop app (Electron) and Android (Capacitor), all from one build.

<table>
<tr>
<td width="50%"><img src="docs/media/blackout_firesky.jpg" alt="Blackout wave: the incinerator burns down the horde under a dark sky"></td>
<td width="50%"><img src="docs/media/enemy_seraph.jpg" alt="Blink Seraphs over the building site in a dust storm"></td>
</tr>
<tr>
<td><img src="docs/media/intro_grid.jpg" alt="The arrival: the district drawn as a wireframe on black"></td>
<td><img src="docs/media/city_district.jpg" alt="Aerial view of the street district at dusk"></td>
</tr>
</table>

---

## Contents

1. [Play](#play) · [Controls](#controls) · [Playing with friends](#playing-with-friends)
2. [The world](#the-world) · [The enemies](#the-enemies) · [The arsenal](#the-arsenal)
3. [Under the hood](#under-the-hood)
4. **[Mini documentaries: how it was made](#mini-documentaries)**
5. [Build, run and test](#build-run-and-test) · [Source layout](#source-layout) · [Credits](#asset-credits)

---

## Play

Open **[the play link](https://lagilava.github.io/unknw-fps/)** on a desktop with a keyboard and mouse. Chrome or Edge is a good start; nothing needs installing. The first load downloads large models, textures and audio and links every shader, so give the loading screen time. The menu only unlocks when the game is truly ready. If play feels slow, try **Settings → Performance Mode** or accept the **Disable shadows** prompt; laptops are told how to switch to their faster graphics chip.

**The loop.** You start with a Service Pistol. Find the relay (on the HUD, the sea-chart radar and a waypoint at the edge of the screen) and hold it for **7 uncontested seconds** within 3.5 m. A living enemy within 5 m stalls the upload, so you don't have to kill everything, but you can't ignore it either. Each wave opens with a short damage shield while the squad comes in, and a new wave refills your health.

Your first mission opens with the arrival: the district draws itself in as a wireframe, two Wardens come down on the crossing, and you are set down in the yard. Hold any key to skip. Between waves the show cuts away to short scenes; Esc skips them. Pause → **Save or load** keeps three slots, and every cleared wave saves itself.

<p align="center">
<img src="docs/media/intro_beams.jpg" width="49%" alt="The arrival: two Wardens come down on the crossing in columns of light">
<img src="docs/media/intro_arrival.jpg" width="49%" alt="The arrival: a column of light comes down for you">
</p>

<p align="center">
<img src="docs/media/menu.jpg" width="49%" alt="The main menu: a rack of ferry-company tickets over the live building site">
<img src="docs/media/intel_records.jpg" width="49%" alt="The Archive, opened from the staff pass on the menu">
</p>

### Controls

| Input | Action | | Input | Action |
|---|---|---|---|---|
| WASD | Move | | E | Use a station, read a note |
| Mouse | Look | | Q | Melee |
| Left mouse | Fire | | G | Slow time (from wave 5) |
| Right mouse (hold) | Aim down the sights | | V (hold) | Look back |
| Shift (hold) | Sprint | | X | Change shoulder |
| Space | Jump | | I | Inspect weapon |
| Shift + Space + A/D/S | Dodge roll | | R | Reload |
| Shift + C (hold) | Crouch; slide at a sprint | | Wheel / 1–9 | Select an owned weapon |
| E / F (hold) | After a blackout: keep / leave the incinerator | | 0 | The kept incinerator |
| Esc | Pause, release the cursor | | F3 | Performance overlay |

Settings covers key rebinding, subtitles, difficulty for solo runs, camera motion, inverted Y, toggle aim, the over-the-shoulder aim view, the audio buses and the shadow toggle.

### Playing with friends

Multiplayer is peer to peer (PeerJS and WebRTC): co-op against the waves, or everyone against everyone. The host keeps their tab open.

On Windows, double-click **`Start Internet Multiplayer.bat`**. It starts the game server and a free Cloudflare tunnel (`winget install Cloudflare.cloudflared`), opens the game and prints one link to send your friends, with no port forwarding. A friend's first load pulls the assets through the tunnel, so it can take a few minutes once. Strict networks or mobile data may need a TURN relay: copy `turn-config.example.txt` to `turn-config.txt` and fill it in. Never commit relay credentials.

---

## The world

Two places stitched together through three doorways: a building site whose roof was never poured, and the street district outside it.

<p align="center"><img src="docs/media/diagrams/map.svg" alt="Top-down map of the building site and the street district, drawn from the game's collision data"></p>

That map is not a sketch. [`draw-readme-diagrams.cjs`](src/scripts/draw-readme-diagrams.cjs) draws the building from the `BUILTIN_MAP` grid in `environment.js`, and the city blocks from a 2 m sample of the live street collision (`window.__extWallAt`).

| The building site | The district |
|---|---|
| ![Inside the site: cast concrete, blockwork and site gear](docs/media/interior_construction.jpg) | ![The street: a pharmacy, parked cars and the avenue](docs/media/street.jpg) |
| Cast concrete with formwork seams, blockwork, plywood hoarding, rebar and site signs. Things to read turn up on the walls as the weeks go by. | A street grid around a central plaza. Parked cars have alarms: set one off and enemies chase the noise for ten seconds. |

**Stations.** Kills pay, and the money buys power at three places.

| Mystery box | Pack-a-Punch | Perk statue |
|---|---|---|
| ![The mystery box against the core pillar, under a crane warning](docs/media/mystery_box.jpg) | ![The Pack-a-Punch machine in the yard](docs/media/pack_a_punch.jpg) | ![The plaza statue, which sells perks](docs/media/perk_statue.jpg) |
| On the core pillar north of where you start. A random gun from the roster. | Seven tiers per gun, engraved in copper, silver and gold; five more for the incinerator while you hold it. | Perks for damage, health, shields, movement and recovery, flown as signal flags on your HUD. |

**Weather.** Waves 1 to 9 each have their own sky, light, haze and rain, swept in over six seconds; then the cycle repeats around the blackout. Rain is drawn from a height map of the finished site, so it only falls where the sky is open, beads on bodies and guns, and runs off roofs.

<p align="center">
<img src="docs/media/hero_combat.jpg" width="49%" alt="Rain on the yard while a Warden and a clone close in">
<img src="docs/media/enemy_ghost.jpg" width="49%" alt="Night and rain over the site, a Null Cherub on the right">
</p>

---

## The enemies

Every enemy type has its own brain. Each brain writes the same four numbers every frame (advance, sideways weave, retreat and a named **phase**), and the same phase drives both the mover and the body, so what an enemy decides is what it plays. Over the brains sits the **squad**: nobody knows where you are unless they see you, hear you or are told, roles send people to cover, and attacks take turns. Every ability is telegraphed and can be dodged.

<table>
<tr>
<td width="50%"><img src="docs/media/enemy_warden.jpg" alt="Siege Drones (Wardens) coming in under lightning"><br><b>Siege Drone, the Warden.</b> Hunts from range, plants to telegraph, then fires the Judgment Lance, a Rolling Barrage or a knockback Bulwark. A dead Warden cuts its squad's link for five seconds.</td>
<td width="50%"><img src="docs/media/enemy_seraph.jpg" alt="Blink Seraphs in a dust storm"><br><b>Blink Seraph.</b> A teleporting skirmisher that orbits a 5 to 11 m band. Shoot it or break its band and it phases out for a Blink Strike from your flank. Sometimes the first one you see is an afterimage.</td>
</tr>
<tr>
<td><img src="docs/media/enemy_cherub.jpg" alt="A Null Cherub at night"><br><b>Null Cherub.</b> Artillery from the air that weaves while its strikes fall. Its Null Field shuts off your sprint and reload, and when it is charged the Cherub comes closer to bait you. Sanctuary Collapse leaves you a shrinking ring of safe ground.</td>
<td><img src="docs/media/enemy_zombies.jpg" alt="Zombies charging across the yard in the rain"><br><b>Zombies.</b> They get up off the ground, charge on sight, weave when shot mid-charge and stagger under heavy rounds. Blows are aimed at you by IK, not canned clips, and a body falls the way the last hit pushed it.</td>
</tr>
<tr>
<td colspan="2"><b>Cloned Ghosts.</b> A site crew with rifles: six workers, each with their own height, build, clothes and kit, cloth simulated in Blender. They hold a 6 to 15 m band, kneel to fire, plant to land bursts, juke when hit and back off when you push inside 6 m. They move with the same virtual keys and speeds the player has, so they obey the same rules you do.</td>
</tr>
</table>

The drones are animated in Blender (65 authored moves played from one file), and their armour breaks where you hit it: up to eight wounds per drone, drawn in the shader, with debris in a single instanced draw.

<p align="center"><img src="docs/media/diagrams/enemy-bands.svg" alt="Chart of each enemy's phases by distance to the player"></p>

The brains, as `updateEnemyBrain` and the five `update*CombatState` functions in `three_fps_game.ts` implement them:

```mermaid
stateDiagram-v2
    direction LR
    state "Siege Drone (Warden)" as W {
        [*] --> hunt
        hunt --> advance: within 13 m
        advance --> anchor: within 8.5 m
        anchor --> recover: fired, stream cooling
        recover --> anchor: cooled
        advance --> hunt: beyond 13 m
    }
```

```mermaid
stateDiagram-v2
    direction LR
    state "Blink Seraph" as S {
        [*] --> close
        close --> orbit: 5.2 to 11 m
        orbit --> slip: inside 5.2 m
        slip --> orbit
        orbit --> blink: hit, or band broken
        blink --> orbit: arrives on a flank
        orbit --> close: beyond 11 m
    }
```

```mermaid
stateDiagram-v2
    direction LR
    state "Null Cherub" as C {
        [*] --> close
        close --> hold: 7.5 to 15 m
        hold --> fallback: inside 7.5 m
        fallback --> bait: Null Field charged, inside 7 m
        bait --> hold: field spent
        hold --> channel: Sanctuary Collapse or Null Field
        channel --> hold
    }
```

```mermaid
flowchart LR
    S[sees, hears<br/>or is told] --> B[belief:<br/>where you are]
    B --> R[role:<br/>cover, flank, push]
    R --> T{attack turn<br/>free?}
    T -- yes --> A[attack]
    T -- no --> W[wait a moment]
    A --> B
    W --> B
```

---

## The arsenal

Nine guns, each a baked Blender model with one mesh per moving part, its own fire cycle (blowback slide, pump, bolt, rattle, drum) and its own third-person reload: the support hand cradles the gun while the other carries a fresh clip into the mag well, on the same clock as the animation. Aiming looks down each gun's own sights.

<p align="center"><img src="docs/media/diagrams/weapons.svg" alt="Chart of all nine guns: rounds a minute, magazine, reload time and zoom when aiming"></p>

| Service Pistol | Precision Rifle | Bastion LMG | Combat Shotgun |
|---|---|---|---|
| ![Pistol aiming view](docs/screenshots/handling-pistol.png) | ![Precision rifle scope](docs/screenshots/handling-sniper.png) | ![LMG body fit](docs/screenshots/fit-lmg.png) | ![Shotgun aiming view](docs/screenshots/handling-shotgun.png) |

```mermaid
stateDiagram-v2
    direction LR
    [*] --> Ready
    Ready --> Firing: trigger, rounds left
    Firing --> Ready: cooldown (60 / rounds a minute)
    Ready --> Reloading: R, or empty with reserve
    Reloading --> Ready: clip seats, ammo moves
    Reloading --> Switching: a weapon change cancels it
    Ready --> Switching: wheel or 1 to 9
    Switching --> Ready: lower and raise
    Ready --> Incinerator: a blackout wave begins
    Incinerator --> Ready: lights back, and you leave it (F)
    Incinerator --> Kept: lights back, and you keep it (E)
    Kept --> Ready: 0 to swap
```

**Slow time.** There are no grenades. From wave 5, G slows the arena to 0.16 speed for five seconds while you keep full speed: the colour drains behind a line that sweeps out from you, and the gauge on your back drains with it. Kills take two seconds off the 30 s recharge. The arm reaching over the shoulder for the grip is a real person's motion capture, fitted in Blender.

**Body moves.** Shift + Space with a direction rolls you out of harm (nothing hurts in its first half), and Shift + C crouches, or slides first at a sprint. Both are fitted from recordings, never posed by hand.

Every number in the chart lives in [`gun_config.ts`](src/modules/gun_config.ts). The reload, switching and aim maths are covered by `tests/weapon-handling.test.mjs`, and the browser check captures the aiming images above for every gun.

---

## Under the hood

<p align="center"><img src="docs/media/diagrams/architecture.svg" alt="How the game is put together: where it runs, the world scripts, the game core, the tools and the system modules"></p>

**Built with** Three.js r166 · TypeScript · Vite 7 · Rapier (WASM) · Miniplex ECS · plain Web Audio · PeerJS/WebRTC · Blender · Electron · Capacitor · Playwright.

One frame, in the order the loop runs it. Several of these orders matter, and the documentaries below explain why.

```mermaid
flowchart LR
    A[input and<br/>pointer lock] --> B[slow time:<br/>world clock vs your clock]
    B --> C[your movement<br/>+ Rapier queries]
    C --> D[squads<br/>+ enemy brains]
    D --> E[enemy movers<br/>+ hit volumes]
    E --> F[animation layers<br/>that sum to one]
    F --> G[your body<br/>+ the gun's pose]
    G --> H[incinerator reads<br/>this frame's muzzle]
    H --> I[particles:<br/>2 draw calls]
    I --> J[weather, sound,<br/>camera]
    J --> K[render, ArenaPost,<br/>bloom, grade, FXAA, FSR]
```

<p align="center"><img src="docs/media/diagrams/render-pipeline.svg" alt="From frame to pixels: one sky and sun, then render, ArenaPost, bloom, grade, FXAA and FSR 1"></p>

---

## Mini documentaries

Short making-of stories: what went wrong, what we found, and what the game does now. Each one points at the code.

### Episode 1 — *One sky to light a city*

<img src="docs/media/perk_statue.jpg" alt="Late light on the plaza statue" width="45%" align="right">

The first street was lit the way most hobby scenes are: an ambient light, a hemisphere light and a sun, each tuned by eye. Shade went flat grey and the sky didn't match the light on the buildings.

Now one HDR photograph of the sky does both jobs. It is drawn as a dome locked to the camera and prefiltered into the image-based lighting; the only other light is one sun, aimed at the sun in the photo. Albedos are physically plausible (asphalt reflects about 8 %), because under real sky light a bright "grey" asphalt glowed and a black one swallowed the shade. On top of that, [`arena_weather.ts`](src/modules/arena_weather.ts) gives every wave its own sky, sun, haze and rain, and bakes the environment from that sky, all by uniforms, so nothing recompiles.

The colour is one module, [`color_grade.ts`](src/modules/color_grade.ts): ACES, then levels, an S-curve, a teal shift and split toning, in two settings. The standard look is clear daylight; Cinematic Mode is darker, with teal shadows, amber highlights, halation and grain. Both take about 10 % of the colour back out, because full saturation looked cartoony.
<br clear="all">

### Episode 2 — *The ten-second freeze*

Players reported that the game "freezes the second we click New Mission". The profiler showed no slow script, only the GPU driver linking shader programs, about 400 ms each, dozens of times.

The cause is a quiet three.js rule: **the number of visible lights is compiled into every shader**. Light loops are unrolled, and the count is pasted in as text, not passed as a uniform. When wave 1 spawned, enemy auras, muzzle lights and car lamps pushed it from 6 to 8, 13 and then 17, and every change sent every material in the scene back to the compiler.

The cure was a rule and a test. Lights are never hidden, only dimmed to zero. Pooled things (enemies, bolts, beams) never own real lights; one shared light follows the brightest live lightning bolt, and glows are faked with additive particles. At boot, `compileAllWarmables()` splices the pooled enemies into the scene so `renderer.compile()` links everything before the menu unlocks. [`shader-stability.spec.cjs`](src/tests/core/shader-stability.spec.cjs) fails if the light count moves during play, or if starting a mission compiles even one new program.

The other half of the freeze was a menu that showed **Start** at 5.2 s, mid-boot. Boot now sets `body[data-rb-ready="1"]` when it is truly done, the menu waits for it, and so does every test.

### Episode 3 — *Every explosion in two draw calls*

<img src="docs/media/enemy_zombies.jpg" alt="Zombies charging through the rain" width="45%" align="right">

The first particle system made a `THREE.Mesh` per particle: one draw call per spark, so the whole game was capped at 36 particles.

[`particle_fx.ts`](src/modules/particle_fx.ts) replaces it with two permanent `THREE.Points` layers, one blended additively (sparks, embers, energy) and one alpha-blended (smoke, dust, blood, debris). Particle state lives in flat typed arrays that *are* the GPU buffers. Dead slots are parked off-screen instead of removed, so the draw range never changes and the shader never recompiles. Presets (spark, ember, smoke, blood…) compose into effects (`bulletFlesh`, `headshot`, `explosion`…).

One small bug had large consequences. Particles first aged on the clamped physics step, so a slow frame kept them alive longer, which made more overdraw, which made the next frame slower. Ageing now uses real time and only motion uses the clamped step, so heavy scenes drain instead of feeding themselves.
<br clear="all">

### Episode 4 — *Throwing fire*

<p align="center"><img src="docs/media/blackout_flamethrower.jpg" width="49%" alt="The incinerator's stream across the yard"> <img src="docs/media/blackout_incinerator.jpg" width="49%" alt="The incinerator waiting on the slab"></p>

The first flamethrower placed particles at their final spots along the aim ray. Nothing travelled, and from a camera two metres behind the nozzle the whole depth of the stream stacked into one white fireball.

The incinerator in [`flame_jet.ts`](src/modules/flame_jet.ts) **throws** its fire. Each particle is a real projectile at about 25 m/s with drag, spawned with sub-frame interpolation of the muzzle's position and aim. The stream starts narrow and hot, then widens, cools and breaks up, and swinging the gun bends it like a hose. Smoke and embers fly with it invisibly and only appear downstream. Surfaces cost nothing per particle: each one gets a closed-form age at which it stalls. Where the stream lands it leaves burning residue for a second or two after you let go.

The light is borrowed, not added (see Episode 2). While the jet runs, the existing muzzle-flash light is recoloured, flickered and parked three metres down the stream. Damage ignores the particles: it is one cone test at 15 Hz, plus a burn timer on each enemy.

None of it was tuned in the game, which takes a while to reach a blackout. It was tuned in [`fx_lab.html`](src/fx_lab.html), a small dark room that loads the real particle code, steps it at a fixed 60 fps and renders through the game's own pipeline. One iteration takes about three seconds instead of ninety.

### Episode 5 — *Enemies that only know what they've seen*

<img src="docs/media/enemy_cherub.jpg" alt="A Null Cherub holding its band at night" width="45%" align="right">

Early enemies shared one chase routine with different stats, and they all knew exactly where you were. They read as one monster in different paint, homing in through walls.

Now each type has its own brain (see the chart under The enemies), and over them [`src/modules/ai/`](src/modules/ai) runs the squad. **Perception** comes first: an enemy aims, walks and faces where it *believes* you are, and only a hit is measured against where you really are. Shots carry; running carries a little. **Roles** last a few seconds and send people to places surveyed for cover, a row per frame. **Attacks take turns**: anything new asks first and waits a moment on a no. A dead Warden cuts its squad's link. The squad also learns your habits, fading over time, but those may only change where and when they go, never damage, accuracy or health.

Routes come from [`enemy_nav.ts`](src/modules/enemy_nav.ts): a 1 m grid over the building and the street with one distance field per target, shared by the whole pack, because the 4 m map cells missed crates between cell centres. The squad is pure code with no three.js, so `npm run test:enemies` runs the real AI on the real map in Node, with no browser, in about 45 s.
<br clear="all">

### Episode 6 — *Hitboxes that follow the bones*

The angels hover, pitch forward, have no legs and fling their arms around. Capsules taken from their bounding boxes at build time sat under the body: shots into the empty air below a Warden counted, and head shots sailed over.

Each angel hit volume is now a capsule in **bone space**, resolved through the bone's live matrix on every shot, with its radius scaled by the bone's live stretch rather than a scale baked at build time. Zombies and clones get the same idea as volumes running between joints, so they kneel, leap and lie down with the body. Every hit then becomes one record (`combat_impact.ts`) that the body, armour, sparks, sound and camera all read, so they can never disagree about where a round landed. [`angel-hitboxes.spec.cjs`](src/tests/ai/angel-hitboxes.spec.cjs) checks body coverage, that nothing registers under the body, and that a visible head reports `"head"`.

### Episode 7 — *Feet on the ground*

<img src="docs/media/intro_column.jpg" alt="The yard waiting for you, a ring marking where you'll land" width="45%" align="right">

Mocap clips are great until you blend them. Three problems stacked up.

**T-pose pops.** A cross-fade restarts the incoming clip at weight 0, so for a few frames the weights sum to less than 1 and three's mixer fills the gap with the bind pose. [`anim_blend.ts`](src/modules/anim_blend.ts) uses layers whose weights always sum to 1; a clip that is re-targeted keeps its phase, and locomotion adopts the outgoing stride.

**Floating feet.** Stripping root motion also dropped the hips, so idle hovered 4.5 cm up and runs never planted a foot. [`anim_grounding.ts`](src/modules/anim_grounding.ts) puts a hips track back, measured on this rig.

**Skating.** The game *measures* each clip: how far the planted foot slides in an in-place clip is that clip's ground speed at this rig's scale. Locomotion follows ground velocity, not keys, so walls stop the legs. The best clip is picked per direction and capped near four steps a second, about where a real run tops out. Jumps enter at lift-off, and their air time is warped to the physics.
<br clear="all">

### Episode 8 — *Concrete that doesn't tile*

<img src="docs/media/interior_blockwork.jpg" alt="Blockwork and hoarding on the site at dusk" width="45%" align="right">

Tiled textures alone made the site read like a 2003 game: the same stain every four metres. Baking larger stains into the tiles only repeated the stains.

Three layers in `environment.js` break the repetition without extra draw calls. A shader patch keyed to world position adds per-panel and per-block tone that lines up with the texture's seams, mottling that never repeats, rain streaks off wall caps and damp at the foot. A single baked texture covers the whole slab at 4 px per metre, with contact shadows, dust, puddles, oil, mud at the exits and wheel ruts; the weather's wetness reads it, so puddles splash underfoot. Survey marks, stencils, permits and rust runs hung off real form-tie holes are merged into **one** mesh with one atlas.
<br clear="all">

### Episode 9 — *Physics where it counts*

World collision runs through Rapier. The building grid and the street footprints are mirrored into fixed boxes at boot, and the player and enemies ask "is this circle blocked?" with a shape query, checked as identical to the old grid sampler across thousands of samples before it was switched on.

The movement **integrator** deliberately stays hand-written: momentum, the jump arc (apex capped at exactly 1.12 m), sliding along walls, and sub-steps. A full character controller was tried and flattened the tuned feel. Speeds are human-scaled for a 1.65 m worker in kit: jog 3.5 m/s, sprint about 7.6, slower backwards and sideways, and no sprinting backwards.

Slow time needed one more rule: `animate()` hands the arena a **world clock** and the player their own, so enemies, projectiles, warnings, weather, the voices and the score all slow together while you don't.

### Episode 10 — *A menu that is the game*

<img src="docs/media/menu.jpg" alt="The main menu over the live building site" width="45%" align="right">

You told your sister you work on the ferries, so the whole interface belongs to that ferry company: a painted hull, a rack of card tickets, a sea chart for the radar. Two typefaces (Besley and Archivo), sentence case, flat paint, and no glows, gradients or blur. The diagrams on this page wear the same look.

Behind the tickets the **live scene** renders through a second camera drifting over the yard, swapping only the camera and never the pipeline, so every pass is already compiled when the first wave starts. The HUD has no panels at all: lettering sits straight on the view, perks fly as signal flags, and every carried gun hangs on a rack drawn from its own model. The Archive behind the staff pass is a stack of different kinds of documents, each opening as you last longer.
<br clear="all">

### Episode 11 — *A score with a chapter for every week*

The sound is plain Web Audio with no library. Every sound is a finished file built offline and levelled, so the volumes in the code are the mix; nothing is synthesised in play, because a big fight once cost more than real time and the browser went silent. Enemy sounds are 3D (HRTF, air absorption, wall occlusion) and carry across the building, and one reverb send crossfades between hall and street.

The music is composed for the game. Each wave is a chapter with its own tempo, harmony and machine, in synced layers mixed by how hard the fight is, mostly in eleven eighths to the bar. The blackout is the one wave in four-four, as original French house. The cutscene cues are composed against the shots, and the arrival holds back: no risers, no hits on cuts, music and effects taking turns. The trailer's whole soundtrack is those same files.

### Episode 12 — *Ship it everywhere*

The same `dist/` folder ships four ways. Every push to `main` builds and tests it and publishes it to **GitHub Pages** ([workflow](.github/workflows/deploy-pages.yml)). The **Electron** shell loads it through a privileged `app://game/` scheme, because `file://` blocks the `fetch()` of models and WASM. **Capacitor** wraps it for Android. A **Cloudflare tunnel** launcher puts a home-hosted multiplayer session on the internet with no port forwarding.

Every runtime asset path is written `../assets/...` relative to the page, so the same strings resolve on Pages, in Electron and on a phone. The renderer is chosen per device: three r166's WebGPU issued about 43 800 draw calls for this scene against WebGL's ~424, so desktops always get WebGL and phones get WebGPU first. When a chip falls behind, the 3D is drawn a little smaller and rebuilt at full size by a WebGL2 port of AMD's FSR 1, which uses only the current frame, so nothing ghosts.

### Episode 13 — *Making this page*

This page is generated from the game. [`capture-readme-media.cjs`](src/scripts/capture-readme-media.cjs) boots the real game in headless Chrome on the GPU, stages each shot through the read-only `?test=1` harness (teleport, spawn, aim, fire, free camera) and records the trailer clips with the Chrome DevTools screencast. [`build-trailer.cjs`](src/scripts/trailer/build-trailer.cjs) re-times those frames to 30 fps from their timestamps, cuts them to the edit, lays the title cards over them and scores it from the game's own music and sound bank. The diagrams are drawn by [`draw-readme-diagrams.cjs`](src/scripts/draw-readme-diagrams.cjs), two of them straight from the code's own numbers.

---

## Build, run and test

### Requirements

- Node.js 22.12 or newer and npm (CI uses 22)
- A Chromium-based browser with WebGL

```bash
npm ci
npm run dev          # Vite dev server → http://localhost:3000/
npm run build        # static site in dist/
npm run typecheck    # tsc --noEmit
```

First boot takes 15 to 60 s (world build, enemy pools, shader warm-up). Vite's root is `src/`, so `/` is the game. The legacy entry `src/first_person_shooter_room_game (1).html` is kept for Playwright and offline testing; `src/tests/static-server.cjs` serves it at `http://127.0.0.1:8000/src/first_person_shooter_room_game%20(1).html`.

### Desktop and mobile

```bash
npm run app            # build + launch the Electron desktop app (F11 fullscreen)
npm run dist:win       # installer + portable build in release/   (also dist:mac, dist:linux)
npx cap add android && npm run mobile:sync   # Android project (needs JDK 21)
```

### Tools for developers

| Tool | What it is for |
|---|---|
| `src/dev.html` | Developer console: presets for player, camera, weapons, enemies, lighting, map and quality, applied live to a running game tab |
| `src/fx_lab.html` | VFX lab: the real particle and fire code in a lit room, stepped at a fixed 60 fps through the game's pipeline |
| `src/anim_lab.html` | Enemy bodies, moves, wear and deaths without booting the game |
| `?animationLab=1` | [Animation lab](https://lagilava.github.io/unknw-fps/play/?animationLab=1): the production player rig with orbit cameras, slow motion and frame stepping ([guide](docs/animation-lab.md)) |
| `window.__rb*()` | Live diagnostics in the console: `__rbCountLights`, `__rbDraws`, `__rbParticles`, `__rbFlame`, `__rbAnim`, `__rbAudio`, `__rbAiDebug`, `__rbRelay`, `__rbAA`… |

See [`docs/DEV_MANUAL.md`](docs/DEV_MANUAL.md) and [`docs/DESIGN.md`](docs/DESIGN.md) for more.

### Tests

```bash
node --experimental-strip-types --test tests/weapon-handling.test.mjs   # fast handling checks
npx playwright test --config .github/weapon-handling.config.cjs        # all-weapon browser check
npm run test:startup                                                    # startup suite (CI)
npm run test:enemies                                                    # the real AI on the real map, in Node
```

There are more: `test:combat`, `test:sound`, `test:saves`, `test:slow-time`, `test:moves`, `test:faces` and others in `package.json`. The wider Playwright suite lives in `src/tests/`. Specs wait for `body[data-rb-ready="1"]`, never a fixed delay. Use `PLAYWRIGHT_CHANNEL=chrome` to run against installed Chrome.

### Regenerating the README media

```bash
node src/scripts/capture-readme-media.cjs test-artifacts/trailer      # stills → docs/media, clips → the work folder
node src/scripts/trailer/sample-map.cjs                                 # street footprint sample for the map
node src/scripts/draw-readme-diagrams.cjs                               # all five diagrams
node src/scripts/trailer/render-cards.cjs test-artifacts/cards          # trailer title cards
FFMPEG=ffmpeg node src/scripts/trailer/build-trailer.cjs test-artifacts/trailer test-artifacts/cards docs/media/trailer.mp4
```

Capture needs a real GPU: it launches installed Chrome headless on ANGLE/D3D11. Under SwiftShader the scene renders at about 2 fps.

### Reporting a play-test issue

Include your browser, device and GPU, whether Performance Mode was on, the weapon, the wave, solo/co-op/versus, steps to reproduce, a screenshot or clip, and the F3 frame rate if it is about stutter.

---

## Source layout

| Location | Responsibility |
|---|---|
| `src/three_fps_game.ts` | Game loop, combat, enemy brains, character posing, integration |
| `src/environment.js`, `src/exterior_map.js` | World construction, the map grid, collision footprints |
| `src/modules/ai/` · `enemy_nav.ts` | Squads: perception, roles, cover, attack turns, morale; routes |
| `src/modules/gun_config.ts` · `weapon_*.ts` | Weapon roster, handling, sights, hand fit, upgrades, HUD |
| `src/modules/particle_fx.ts` · `flame_jet.ts` | Pooled GPU particles, the incinerator |
| `src/modules/anim_blend.ts` · `anim_grounding.ts` · `body_moves.ts` | Blending, grounded clips, roll, slide and crouch |
| `src/modules/storm_warden.ts` · `drone_motion.ts` · `armor_damage.ts` | Drone rigs, their Blender moves, breakable armour |
| `src/modules/zombie_body.ts` · `site_crew.ts` · `crew_body.ts` | Zombies, the clone crew and their acting |
| `src/modules/arena_weather.ts` · `rain.ts` · `color_grade.ts` · `upscale.ts` | Weather, rain, the two looks, FSR 1 |
| `src/modules/audio_engine.ts` · `music_director.ts` · `ambience.ts` | Mixer and 3D sound, the score, the place |
| `src/modules/slow_time.ts` · `time_pack.ts` | Slow time and the gauge on your back |
| `src/modules/story_stage.ts` · `archive.ts` · `save_game.ts` | Story scenes, the Archive, saved games |
| `src/modules/menu_shell.ts` · `game_hud.ts` · `hud_icons.ts` | Menus and HUD |
| `src/modules/netcode.ts` | Peer-to-peer multiplayer |
| `src/scripts/` | Asset builds, capture and README media |
| `electron/`, `capacitor.config.json` | Desktop and mobile shells |
| `assets/` | Runtime models, textures, music and sound (a sibling of `src/`) |

## Asset credits

- HDRI skies — [Poly Haven](https://polyhaven.com), CC0.
- City kit buildings and props — [Kenney](https://kenney.nl), CC0.
- Landmark models — [Khronos glTF Sample Assets](https://github.com/KhronosGroup/glTF-Sample-Assets), CC0.
- Character models and animations — [Mixamo](https://www.mixamo.com), Adobe Mixamo license. Body moves from the [CMU Graphics Lab Motion Capture Database](http://mocap.cs.cmu.edu) and the Universal Animation Library by Quaternius (CC0).
- Fonts — Besley and Archivo, SIL Open Font License ([assets/fonts/OFL.txt](assets/fonts/OFL.txt)).
- Upscaling — AMD FidelityFX Super Resolution 1, MIT licence (see `src/modules/upscale.ts`).
- Sound, music and voice — see [assets/audio/CREDITS.md](assets/audio/CREDITS.md). Includes "Oculus Audio Pack 01" by Oculus VR, LLC, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), edited.
