# UNKNW (Room Breach FPS) — Claude Code Helper

## Project at a Glance

Browser third-person wave shooter built on **Three.js r166**, branded **UNKNW** (internal APIs still say RoomBreach — deliberate, see Rebrand note). Core game logic lives in one large async IIFE in `three_fps_game.ts`. Environment geometry and collision live in `environment.js`. All game code lives under **`src/`**; `assets/` (textures/, hdri/, audio/, world/, zombies/, landmarks/, models/ — ~440MB of FBX/GLB/audio) is kept as a **sibling of `src/`**, not inside it, and `docs/` holds the written documentation. The repo root otherwise holds only config files (`package.json`, `vite.config.ts`, `tsconfig.json`, `playwright.config.cjs`, `.gitignore`) and the double-click launcher scripts (`Start Internet Multiplayer.bat`, `run_http.bat`, `run_internet.bat`, `start-multiplayer.ps1`, etc.) — those stay at root on purpose so testers can launch the game without opening the repo.

**Two entry points, both live:**
- `src/index.html` — the real entry. Vite (`root: 'src'` in `vite.config.ts`) resolves the
  bare `three` / `peerjs` imports, so it needs a dev server: `npm run dev` (then `/` — Vite's
  root already points at `src/`). There is no importmap.
- `src/first_person_shooter_room_game (1).html` — legacy standalone copy with an importmap,
  served by `src/tests/static-server.cjs` on :8000 (root = repo root, so it can also reach
  `assets/`; browse it at `/src/first_person_shooter_room_game (1).html`, **not** `/`).
  **The Playwright specs use this one.**

Both load the same `three_fps_game.ts`, so a game fix applies to both — but HTML/CSS
changes (e.g. the menu-reveal watchdog) must be made in **both** files.

Every runtime string path to `assets/` (in `src/modules/asset_paths.ts`, `sound_bank.ts`,
`landmarks.ts`, `zombie_assets.ts`, `intel_gallery.ts`, and a few call sites in
`three_fps_game.ts`/`environment.js`/`exterior_map.js`) is written `../assets/...` — one level
up from wherever the HTML entry point sits, since assets/ is a sibling of `src/`. These are
plain runtime strings passed to loaders (not ES import specifiers), so they resolve against
the **page's URL**, not the file that contains the string — the same `../assets/` prefix is
correct everywhere in `src/`, regardless of how deeply the containing file is nested under it.

```
Room breach fps11/
├── src/
│   ├── index.html                             ← Entry point (Vite root)
│   ├── first_person_shooter_room_game (1).html ← Legacy entry (importmap); used by tests
│   ├── three_fps_game.ts                      ← Main game loop, weapons, AI, networking (~24 000 lines)
│   ├── environment.js                         ← MAP grid, arena geometry, lighting, collision math
│   ├── exterior_map.js                        ← Outdoor street/plaza zone (procedural)
│   ├── server.js                              ← LAN/internet multiplayer server (launched via the root .bat/.ps1 scripts)
│   ├── menu_halo.css                          ← The whole UI's look ("The ferry company")
│   ├── dev.html                                ← Standalone Developer Console (preset UI, dev-only)
│   ├── modules/
│   │   ├── gun_config.ts                      ← GUN_SPECS (damage, ammo, spread, recoil, ADS FOV)
│   │   ├── dom_ui.ts                           ← getHudElements(), getMenuElements(), loading controller
│   │   ├── netcode.ts                          ← WebRTC peer-to-peer via PeerJS (+ optional TURN)
│   │   ├── asset_paths.ts                      ← Texture/model URL constants
│   │   ├── sound_bank.ts                       ← What sounds exist: takes, buses, per-gun voices
│   │   ├── vey.ts / vey_lines.ts              ← The host talking while you play: when he speaks, and every line
│   │   ├── audio_engine.ts                     ← `audio`: Web Audio graph, 3D voices, rooms, ducking
│   │   ├── footfalls.ts                       ← When the player's feet land, read off the running clips
│   │   ├── hud_picture.ts                     ← The HUD & Crosshair page's picture: a copy of the real HUD on a still
│   │   ├── hud_icons.ts                       ← HUD heart, perk flags and gun rack 
│   │   ├── touch_hud.ts                       ← Everything a thumb presses on a phone, and the phone HUD's layout
│   │   ├── relay_glitch.ts                    ← The HUD tearing apart while you stand in the relay
│   │   ├── ferry_ui.ts                        ← Shared UI drawings: ship's bow, boat, ten-wave punch card
│   │   ├── music_director.ts                   ← Reactive score: layers, stingers, cutscene cues
│   │   ├── ambience.ts                         ← Weather, wind and things that happen by themselves
│   │   ├── save_game.ts / save_screen.ts       ← Saved games: storage, and the sheet that lists them
│   │   ├── replay.ts / replay_screen.ts       ← Wave replays: the recorder and player, and the strip of controls
│   │   ├── settings.ts                         ← Persistent localStorage settings
│   │   ├── dev_engine.ts                       ← Developer preset engine (schema, presets, resolve/apply)
│   │   ├── dev_presets.ts                      ← Built-in preset library for the dev console
│   │   ├── landmarks.ts                        ← GLB landmark manifest (the statue)
│   │   ├── skyline.ts                          ← Distant city: one mesh, facades drawn in the shader
│   │   ├── city_shade.ts                       ← The distant towers' shadows on each other
│   │   ├── weapon_sights.ts                    ← Real sights on the guns: eye points, opened lenses, arms-only body
│   │   ├── weapon_ads.ts                       ← Reticles and the sniper scope
│   │   ├── workbench.ts / hand_work.ts        ← Pack-a-Punch and mystery box: the clock, and the player's hands at them
│   │   ├── recoil_feel.ts                      ← How each gun climbs and comes back
│   │   ├── street_light.ts                     ← Loads the street's baked light volumes
│   │   ├── lamp_light.ts                       ← The lamps' light seen in the air (mist, dust, rain)
│   │   ├── upscale.ts                         ← Smart upscaling: FSR 1 passes, GPU timer, resolution picker
│   │   ├── render_savings.ts                   ← Kept sun shadows, depth-first pass, idle-light skip, graphics chip check
│   │   ├── phone.ts                           ← Phones: smaller pictures in memory, WebGL check, whole screen
│   │   ├── chip_notice.ts                      ← Tells the player when the browser uses the weak chip
│   │   ├── story_people.ts                     ← Poses and lights the Blender people in the story scenes
│   │   ├── storm_warden.ts                     ← Procedural skinned Warden/Seraph/Cherub character rig
│   │   ├── drone_finish.ts                     ← The drones' lacquer, steel, gold and crystal
│   │   ├── drone_head.ts                      ← The drones' sculpted heads and necks
│   │   ├── drone_motion.ts                     ← Plays the drones' Blender moves (choreography/)
│   │   ├── tron_spawn.ts                       ← The grid drawing a body into the world (intro)
│   │   ├── perks.ts / perk_screen.ts          ← The perks the statue sells, and the screen that sells them
│   │   ├── map_objects.ts / map_object_props.ts ← Gas bottles, crane, generators, hydrants, drinks, footballs: rules, and looks
│   │   ├── water_jet.ts / water_shading.ts    ← The water out of a hydrant, and how its simulated flipbook is lit
│   │   ├── storm_film.ts                      ← The electrocution as a film: shots, slow motion, both clocks
│   │   ├── grid_storm.ts                      ← The main switch's lightning: its times, who it reaches, and the bolts
│   │   ├── slow_time.ts                        ← The G ability: its clock, recharge and numbers
│   │   ├── slow_air.ts                         ← Stone chips, dust and the paths of shots hanging in the air in slow time
│   │   ├── time_gesture.ts                     ← Plays the reach to that device, animated in Blender
│   │   ├── time_pack.ts                        ← The device on the player's back: the ability's gauge
│   │   ├── arc_fx.ts                           ← Lightning, arc rings and charges, suited to the light around them
│   │   ├── strike_fx.ts                        ← Drone warnings, strikes, blasts and scorched ground
│   │   ├── surface_hits.ts                     ← Bullet bursts and holes per material
│   │   ├── blackouts.ts / blackout_props.ts    ← The five blackouts: reason, sky, enemies and opening film of each
│   │   ├── burn_marks.ts                      ← Burning fuel, soot and glow drawn on surfaces
│   │   ├── body_moves.ts                       ← Dodge roll, slide and crouch: the rules, and laying the recordings on the body
│   │   ├── side_slide_clip.ts                  ← The slides to the left and right, baked from Blender
│   │   ├── body_rig.ts                        ← Joint maths and springs shared by the solved bodies
│   │   ├── cloth_folds.ts                     ← The player's clothes creasing as the joints bend, simulated in Blender
│   │   ├── crew_body.ts                       ← The clones' acting on top of the player's clips
│   │   ├── face.ts / face_clips.ts            ← Moving faces, played from recordings of real people
│   │   ├── zombie_character.ts                 ← Skinned zombie controller (clip layering)
│   │   ├── zombie_hold.ts                      ← A zombie taking hold of you: when, where the hands go, what gets it off
│   │   ├── held_clip.ts                        ← How the player's body answers meanwhile, baked from a recording
│   │   ├── zombie_motion.ts                    ← The zombies' Blender moves, and the five strains that share them out
│   │   ├── zombie_assets.ts                    ← Zombie model/animation asset list
│   │   ├── arena_weather.ts                    ← Weather per wave: sky dome, fog, rain, env light, lightning
│   │   ├── rain.ts                             ← Falling rain, splashes, run-off, thrown water, and the map of what is under cover
│   │   ├── wet_bodies.ts                       ← Rain bursting on bodies, dripping off them, and what feet and slides throw up
│   │   ├── water_wake.ts                      ← Waves and wiped tracks in the water round the player
│   │   ├── arena_post.ts                       ← Contact shade, wet reflections, light shafts (one pass)
│   │   ├── color_grade.ts                      ← Tone map + colour: standard look and Cinematic Mode
│   │   ├── soft_glow.ts                        ← Cinematic Mode's soft bloom
│   │   ├── camera_exposure.ts                  ← The camera metering what it sees
│   │   ├── interior_set.ts                     ← Loads the building-site set (GLB) into the interior
│   │   ├── model_fit.ts                        ← Standard size, height and turn of the imported character models
│   │   ├── menu_photos.ts                      ← The one-ink printed photographs in the menus
│   │   ├── sjm.js                              ← F8 diagnostics overlay (clone movement)
│   │   └── three_loaders.ts                    ← GLTFLoader / FBXLoader helpers
│   ├── scripts/                                ← optimize-textures.mjs, convert-zombie.mjs
│   └── tests/                                  ← Playwright specs + static test server (was `.tools/`)
├── assets/                                     ← textures/, hdri/, audio/, world/, zombies/, landmarks/, models/ (sibling of src/, not inside it)
├── docs/                                       ← DEV_MANUAL.md, DESIGN.md, and other written docs
├── vite.config.ts                              ← Build (root='src'; copies environment/exterior/sjm.js/assets into dist)
├── package.json / tsconfig.json / playwright.config.cjs / .gitignore
└── Start Internet Multiplayer.bat / run_http.bat / run_internet.bat / start-multiplayer.ps1 / ...
    ← double-click launchers, kept at repo root on purpose (testers shouldn't need to open the repo)
```

## Architecture

```
HTML loads:
  environment.js   → window.RoomBreachEnvironment  (MAP, collision, buildLevel)
  exterior_map.js  → window.buildExteriorPlayArea  (outdoor zone)
  three_fps_game.js (async IIFE, imports Three.js via CDN importmap)
```

Three.js is imported as an ES module inside `three_fps_game.js` (Vite bare import in `index.html`; importmap in the legacy HTML). All other files are classic scripts that receive THREE as a function parameter.

## Systems added after this doc's original sections (quick map)

- **Weather per wave** (`modules/arena_weather.ts`, WebGL): `WEATHER[1..9]` is a sky, light, fog, rain
  and line colour per wave (0 = menu), then it repeats; wave 10 is the blackout. `applyWaveLighting`
  sets it; the change sweeps over 6 s, by uniforms only, so nothing recompiles and no light is added.
  - **Every weather has its own clouds** (asked for: "the sky looks the same for all waves, why?"; it was one photograph, recoloured). `assets/textures/sky/<index>.webp`
    are real skies reduced by `src/scripts/print-skies.py` to one grey picture each (top half how much cloud, bottom half how light it is, the sun in the middle), 1.3 MB for all ten.
    `loadSkies` sends them to the chip while the game loads; a change dissolves from one to the next (`uBlend`), uniforms only. The colours stay in `WEATHER`. `overcast` only closes the gaps.
    Wave 1 keeps the photograph the arrival was filmed under. A sunset photograph with a warm haze and no real cloud makes a flat band: pick one with clouds against blue.
  - `installArenaFog` patches three's fog chunks (height fog + sun glow) and must run before any
    material compiles. `RoomBreachEnvironment.atmo` holds the uniforms every surface shares (wetness,
    rain, night, light lines); `atmoGLSL` / `useAtmo` add them to a material.
  - **Rain** (`modules/rain.ts`): at boot the finished map is drawn once from above into a height map (`captureRoofs`), and
    everything asks it where the sky is open. Streaks, distant curtains, splashes, roof run-off and thrown water are five instanced draws.
    Called fake four times, until it was drawn after real footage (stock clips of downpours) instead of from an idea of rain. Look at footage before changing it. What it shows:
    falling drops are barely there (faint, soft, only against something dark; at night only by a lamp or in lightning, `uFaint`); heavy rain shows on the GROUND,
    a dark mirror covered in small pale marks gone in a tenth of a second, most of them flat flecks, some a soft irregular tuft 3 to 5 cm high, never a neat crown.
    Judge it on filmed frames 1/60 s apart, not one still. Splashes are pulled 1% towards the eye, or `layerSurface` paving covers them.
    **Every drop belongs to the world, never to the view** ("it looks like it's following the player's view"): nothing may be placed, turned
    or slanted by where the camera looks or how it moves. The rain's travel is `uDrift`, added up per frame, never speed × clock.
    Film it while the camera turns and walks, not only standing still.
    - **On bodies** ("the way it hits the player, actual rain does not do that"): nothing visibly bursts on a person. Cloth goes dark, only smooth hard things carry beads,
      and a rare speck jumps off the hat, the pack or the gun (`burst` in `modules/wet_bodies.ts`). Never bring back sparks or tufts. Water drips off low edges.
      The balls of `listRainBodies` only keep rain off what is under a body.
    - **Wet ground**: pools widen while it rains, the film between them mirrors too, smeared upright (SMOOTH in `arena_post.ts`). Rings only where water stands, up to a
      A day that is only damp (`wet` .22, wave 1) must not mirror: `arena_post.ts` fades reflections in from .22 to .55.
      forearm across and running through one another. `atmo.siteSky` is shared with ArenaPost: never replace the object, only its value, or the whole site stops mirroring.
      Dust, chalk and paint lying on the slab carry `RB_LAID`, so they soak through.
    - **Underfoot** (asked for: walking and sliding must move the water): `RoomBreachEnvironment.waterAt(x, z, open)` says how much film and pool lies
      there, `modules/water_wake.ts` is a small wave simulation (4 cm dots, 10 m round the player, asleep when nothing moves) that the ground and the
      ArenaPost reflections read through `atmo.wake`. Feet, slides, rolls, landings, falling bodies and bullets `press` it; `wipe` pushes the film aside.
      New water comes from `arenaWeather.drop(...)`. Spray is many fine dim drops, never few big ones: those read as flakes.
    Surfaces react in `soak()` in `environment.js` (`soakWorld` for the map, `shadeActor` for bodies and guns): darker, shinier,
    beads, running water, rings. Kinds: `world`, `own`, `coat` (cars, glass), `body` (laid out on the unposed skin).
    Lay water out with the PLAIN normal, never the bumped one: bumps scatter it into noise. Things built after
    `captureRoofs` neither get wet nor stop rain. Compare on wave 3 and 7, and check wave 1 stays dry.
  - Dust is instanced and skips roofed ground. `window.__rbWeather` publishes
    wind/rain/dust/night/storm and a `lightning` counter for the ambience.
  - Street lamps, lit windows and the light lines are worked out in the surface shaders
    (`weatherSurface`, `roomSurface` in `exterior_map.js`), never real lights.
  - `window.__rbArena(wave)` jumps to a weather in-game; `map_photo.html` has `mapPhoto.wave(n)`.
- **The street** (`exterior_map.js`): `buildBuilding(spec)` puts up one building from a `FRONTS` style
  (walkup, deco, loft, oriel, flats, modern) with real reveals, ledges, balconies, fire escapes, roof
  clutter and a shopfront; `buildAllBuildings` is the list. Parts go through `put()` / `queueGeo` /
  `queueBar` into one merged bucket per material, so detail costs triangles, not draws.
  - All signs, posters, road words and grime are cells of ONE canvas atlas (`cell(...)`); add art there.
  - **No prop may be plain boxes and tubes** (asked for: "some assets ingame look procedural"). Street furniture is `assets/world/furniture.glb` from
    `src/scripts/build-furniture.py`, put out by `placeKit`; the simple shapes in the same builders are only for phones and low end. The site's machines are
    `src/scripts/site_plant.py`, used by `build-interior-set.py`. Both, and the backpack, are modelled with `prop_forge.py` (Blender: lathe, tube, plate, bevels, baked
    shade). `Forge(light=True)` for anything placed often: detail costs triangles. Flat glass deep in a frame needs points inside it (`pane`).
  - Shop walls at z 142, 170 and 172 stay solid: story props hang on them. The barrier row at z 229
    keeps a block centred on x = -12 for the same reason.
  - Emissive signs and screens register in `scene.userData.nightGlow`; `arena_weather.ts` fades them
    with the night. Never real lights.
  - `modules/skyline.ts` is everything past the playable street: 91 towers, one mesh, one draw. Asked for: "most of the far towers ... don't look
    like buildings". Never draw a front as a grid of equal windows again. Eight kinds of real front (`FRONT_SIZES`) are baked as relief by
    `src/scripts/bake-city-fronts.py` (numpy, 50 s) into `assets/textures/city/`: a repeating shaft, plus ground floors and a top storey. The shader
    looks into the reveals, throws the sun's shadow of every ledge, draws blinds, and lights homes, offices and shops differently at night.
    Whole bays always fit a wall (`quad`). Cornices, water tanks and plant are geometry. Varyings such as `vTower.z` are not exact: compare with .5
    margins. WebGPU gets a small printed bay (`plain`). `mesh.userData.ready` resolves when the pictures are in.
  - Street windows (`roomSurface`): curtains and blinds catch the daylight; panes under 3.3 m are shops, open day and night, with shelves or a counter.
  - Its haze (`RB_CITY_AIR` in the fog chunk) fades to the sky right behind each tower (`atmo.air`) and thins with height. Never fade it to the
    plain fog colour: that made the towers pale cut-outs, brighter than the sky.
  - The towers also cast onto the playable map, in the sun's own shadow map (reported: a patch of low sun on the slab with a solid city in front of it). `fitSunShadow`
    starts the depth behind the last tower. So under about 10 degrees (menu, waves 2 and 4) hardly any direct sun reaches the ground: that is right, do not light it another way.
  - `modules/city_shade.ts` is its own small shadow map, swept again only when the sun moves: tower shadows, and dim streets between them.
  - Values shared between modules belong in `atmo`: `map_photo.html` and the test server can load one `.ts` twice, so a plain export may be two copies.
- **Fine surface detail** (asked for: "texture work in this game is done poorly"). The scanned images were repaired and extended by
  `src/scripts/bake-ground-textures.py`: tar instead of red in the asphalt cracks, a number per paving stone in the blue of `paving-orm`,
  and `grain.webp`, concrete seen from standing height (`useGrain` / `rbGrainAt` in `environment.js`, used by the slab, site walls,
  paving, stone and plaster). `weatherSurface` turns the paving scan's moss to dirt, wears the road paint and patches the plaster.
  - Blender kits and cars have flat vertex colours: `dressProps(THREE, root)` paints wear on any material named `Enamel*` / `Alloy*`,
    `dressProp(THREE, material, 'coach')` does car paint. Call it when a new kit loads, before it is cloned or lit.
    Rust only on steel (`enamel`: small flakes at edges and low down). Say what else is: `dressProps(THREE, kit, skip, { Market: "timber", Flight: "laminate" })`.
  - Vehicle glass and paint (`coachFinish`) reflect the weather's own sky, with the real house fronts standing in it and no windows drawn on them; behind
    the glass the view ray goes into a box with seats (`rooms`). Seats have no head rests: those read as people sitting there. A moved tram, truck or front moves these numbers too.
  - Trunks are `barkSurface` (drawn at boot, one draw), washing is `cottonSurface` with its colours in `WASHING`, plywood lies in 1.22 x 2.44 m sheets (`RB_KIND == 2`).
    A landmark's own finish is `dress` in `landmarks.ts`: the statue is `weatherBronze`.
- **Everything is lit like the place it stands in** (asked for: "fix every single mismatched material and lighting on the asset for all waves"). `settleWorld` in
  `environment.js` runs once at boot, before `soakWorld`: whatever is in the scene by then gets the baked light, the site's deck shade and lamp glow (`RB_PROP_SKY`)
  and the sun's shadows. So a new prop must be in the scene before it. What moves or comes later (guns, bodies) needs `shadeActor`, before the shader warm-up.
  - A still prop must cast a shadow too; parts that move should not (each start redraws all still shadows). The sun's `bias` / `normalBias` are about one shadow texel: larger, and small things lose their shadow.
  - `bare` in the kit of `map_object_props.ts`: 1 is metal, -1 rubber, -2 concrete. Road dust on rubber made the cables look like clay.
  - Check a material in any weather with the grading room: `?grade&test=1`, H hides the panel, then `__rbTest.gradeRoom().look(wave, [x, y, z], [x, y, z], fov)`.
- **The map's baked light** (`modules/street_light.ts`, `assets/world/street-light.bin`): three volumes
  over the street and the building site hold open sky per spot, shop-window glow, and sunlight coming back off the walls (one per
  wave, blended on a wave change). `useStreet` in `environment.js` reads them, for the world
  (`lightStreet`, called at the end of `buildExteriorPlayArea`) and for characters (`shadeActor`). No
  lights and no draws. Off on low-end devices and WebGPU; a missing file just leaves the plain light.
  - The site takes only the bounced sun and the lamps from it (its sky shade is `interior-sky.png`).
  - **Floodlights** (`SITE_FLOODS` in `environment.js`): fittings on the crane, walls and posts that come on with the dusk
    (`scene.userData.siteFloods`). Their light and shadows are in the bake; none is a real light. Off in a blackout.
    `buildSiteFloods` also builds what holds each one up (reported: some floated): `rests` is the height of what it stands on, without it it is bolted to the crane.
  - **Lamp light in the air** (asked for; `modules/lamp_light.ts`): cones under the street lamps and before the floodlights, both looks. One instanced draw at half size
    inside ArenaPost, cut off by scene depth and by decks (`atmo.roofs`). Weather sets it in `lampAir()`: none by day or in a blackout. Without ArenaPost the site keeps its
    plain beams. Dust and rain light up in the same light (`LAMP_GLSL` in `rain.ts`). Looking up a beam it is held back, so it never veils the enemies: keep that.
    Compare with `mapPhoto.arena.lampGain = 0`. Its grain is taken out while it is small (SOFTEN in `arena_post.ts`), never in the full-size JOIN. The recorded films do not have it.
  - A flat, one-colour wave means sun, haze and sky share a hue: keep `horizon` (the haze) cooler than `sunColor`. Dusk colour belongs to the sun, the clouds and
    what the sun hits; `mid` and `horizon` stay near grey and `glowPower` under .8 (waves 2, 4 and 8 were calmed on request: "cartoony").
  - **Move a building, awning, lit window or floodlight, or change a wave's sun angle, and it must be baked again** (~5 min; 128 rays):
    `node src/scripts/export-street.cjs /tmp/street`, then `python3 src/scripts/bake-street-light.py /tmp/street`.
  - The grid numbers live in the bake script and in `RB_STREET_UNIFORMS` / `streetFragment`: change both.
  - Strength: `floor` / `lift` in the `useStreet(...)` calls, sun and window gains in `street_light.ts`.
    Compare with `map_photo.html?bake=0`.
- **Bodies at night** get a thin rim in the arena line colour (`patchActorMaterial`), so dark drones
  never melt into the background. **ArenaPost** runs at half resolution: read depth at texel centres
  (`texel()`), or flat walls grow vertical stripes.
- **Old sky** (WebGPU only; WebGL never downloads it): ONE HDR skybox (`assets/hdri/kloppenheim_06_puresky_2k.hdr`, golden hour) on a
  camera-locked dome (`buildSkyDome`, works on WebGL+WebGPU). `SKY_DOME_DAMP = 0.35`
  prevents the tone mapper bleaching the clouds; sun/fog/horizon colours are matched to the HDR.
  `?sky=<basename>` URL param previews any hdr in assets/hdri.
- **Blackout waves (wave%10)**: sky dome hidden, background/fog black, sun/hemi starved,
  and an animated **fire sky dome** (`buildFireSkyDome`) shows a burning horizon.
  The equipped weapon becomes the **incinerator** (flamethrower) — see below.
  **The player is in god mode for the whole blackout wave** (`blackoutGodMode()`:
  `damagePlayer`, `applyCoopTargetDamage` — returns "no local hit", so no flash /
  debuff / streak reset — the co-op guest `edamage` handler, and auras). Test hook
  `__rbTest.isGodMode()`.
  The HUD stays up, and the minimap shows EVERY enemy: `renderMinimap` zooms out to the
  farthest one (`MM_ZOOM_BLACKOUT_MIN`) and the caption reads the nearest one's distance.
- **Five blackouts, five reasons** (`modules/blackouts.ts`; asked for: the first film made no sense a second time). Wave 10 is an
  accident and its film is untouched. 20: the show switches the lights off (bare hexagon grid, searchlights and light lines stay on).
  30: lightning hits the crane (rain and storm go on in the dark, flashes show them). 40: the drones bring the dark (drones only, the
  wave starts in a ring round you). 50: you shoot the power cabinet (real stars, the only time in the year; `hunted: false`).
  - One entry holds the sky, the squad, the rules, the feed and objective lines and the film: camera (`view`), timed `marks`, drones,
    sounds. The game carries it out in `startFilm`, `playFilm`, `doFilmMark`, `endFilm`; `dressNight(wave)` puts on the sky, uniforms only.
  - **Every film has a script: `docs/cutscene-scripts.md`** (asked for: "lack of script, lack of good directing, poor soundtrack timing").
    It holds the shot list, times and sound of each, and the rules: one clock per moving thing across all its shots (the wave 40 smoke
    ran fast, slow, fast because each shot eased it again; the wave 30 current waited 1.3 s after the strike, then raced), effect
    follows cause at once, one steady move per shot. Change a film there first, then here, in `CUTS`, render the cue, record again.
  - A director set the shots: the dark travels a different way each time (away, all at once, towards you, up into the sky). No text, no
    voices, no hit on every cut. Shot times are also in `CUTS["blackout_20"]`... in `build-score.py` (`cue_blackout_20` to `_50`).
  - 30 and 40 were restaged ("needs much better visual effects and shot choices"). Keep to that: the camera always moves, no shot
    holds over about 3 s, the effect is in the frame and not only in the light, and both end on fire that really burns.
    Lightning is `createLightning` (strike, current down the mast, arcs on the ground); the rolling dark is `arenaPass.dark` (a wall or a
    closing ring of smoke, marched in the ArenaPost pass, so it needs Reflections and shading on); `fire`, `turn`, `key` (light on a face)
    and `current` in the film drive the rest. The only light used is `gunFlash`.
  - 40 was sent back again ("fix the wave 40 blackout cutscene"). The smoke is ash lit from the sky with air in front of it, never a flat black shape, and what
    stands higher than it stays in daylight. The ring shots look down at an angle, not straight down. A gun may only change in the player's hands on a cut.
    The slow close-up of one drone gliding in the smoke was cut on request: do not put it back.
  - Spots are [ahead, right, height] from the player, who is turned to the freest ground first. The wave's own drones act in it; everyone
    else waits below ground, because hiding them could change the light count. Props are in `modules/blackout_props.ts`, built at boot.
  - Film one by hand: `pauseForAnimationReview()`, `__rbTest.filmBlackout(40)`, `filmStep(seconds)`, `filmFrame()`. Report 8 cores
    to the page, or the low tier swaps the drones for simple ones.
- **There is no flashlight** (player, cutscene or remote): it was removed on request. The
  blackout's only fill is the exterior hemisphere (`applyWaveLighting`, 2.4); raise that if a
  room is unreadable, do not add a light.
- **Keep or leave the flamethrower**: when the last blackout enemy dies, `runBlackoutPayoff`
  asks (`modules/flame_choice.ts`, hold E / hold F) and the answer restarts the grid. Solo waits
  for an answer; co-op gives everyone `FLAME_CHOICE_SECONDS` (guests are asked by
  `maybeAskGuestFlameChoice` from the host's snapshot) and no answer keeps it. A kept one
  (`keptFlame`) is drawn with 0 or the wheel, has one tank (`KEPT_FLAME_SECONDS` of trigger)
  refilled each wave, and is lost on a new run. It upgrades at the Pack-a-Punch station while
  in hand, blackouts included (`flameLevel`, `MAX_FLAME_LEVEL` 5: damage, cone width, tank). Gate anything about "the flamethrower is in
  hand" on `flameEquipped()`, and only wave rules on `darkWaveActive`.
- **Blackout incinerator**: during a blackout the weapon is a continuous
  flamethrower, not an inventory item (no mag, no reload, locked weapon switch; see "Keep or
  leave" above for what happens afterwards).
  `fireGun()` steps aside entirely; `updateFlamethrower(dt)` owns the trigger.
  The stream, its impact splash, residue, burn and pilot effects and its light
  all live in **`modules/flame_jet.ts`**, which **`src/fx_lab.html`** drives
  against the same particle system — tune the look in the lab, never in the
  game. **Every fire number is in `FLAMETHROWER_CONFIG`** (particle_fx.ts holds
  no flame presets; flame_jet registers them via `definePreset`/`defineEffect`).
  - The stream is **thrown from the muzzle**: real projectiles at ~25 m/s with
    drag, spawned with sub-frame interpolation of the muzzle's position/aim, so
    it starts narrow and hot and widens, cools and breaks up downstream, and a
    swing bends it like a hose. (It used to SEED particles at their final spots
    along the ray — nothing travelled, and from the camera 2 m behind the nozzle
    the whole depth stacked into a white fireball.) Smoke and embers fly with
    it invisibly (`fadeInAt`) and appear only downstream. Surfaces cost nothing
    per particle: each gets a closed-form cutoff age at which it stalls.
  - The look is **simulated fire**: `assets/textures/fx/fire-flipbook.webp`, baked by
    `src/scripts/bake-fire-flipbook.py`, coloured by `modules/fire_shading.ts`
    (`fireLight`: temperature → light, the one fire colour ramp in the game).
  - `updateFlamethrower` runs **after** `updateThirdPersonCharacter` (so it
    reads this frame's muzzle) and **right before** `updateParticles` — the
    order `spawn()`'s sub-frame placement assumes.
  - Quality tiers (`FLAMETHROWER_CONFIG.quality`, live-particle budgets):
    low/medium/high ≈ 90/140/225 live particles. Picked from the device tier;
    override with `?fireQuality=` or `__rbFlameQuality(q)`. Live-tune the
    running game with `__rbFlameTune({...})` (not persisted). Gameplay does not
    follow the particles: damage stays one cone test on a 15 Hz tick. Enemies get a
  `burnTimer` DoT that keeps resolving after the lights come back. Sound is four
  loops (`setFlameAudio`: roar, gas hiss, pilot, embers) whose level and rate
  track the same throttle the visuals do. Diagnose with `window.__rbFlame()`;
  `__rbFlame(frames)` steps emitter + particles together to build a real 60 fps
  steady state inside one frame, and a second `true` renders and returns a PNG
  data URL in the same task, recording whole-frame renderer stats in
  `.lastCapture`. The info also reports muzzle/dir/reach/camera, the fire light,
  the impact point, per-component live counts (`.jet`) and the render path
  (`.render`). Tests: `src/tests/weapons/blackout-flamethrower.spec.cjs`,
  `src/tests/weapons/fx-lab.spec.cjs` (asserts the stream travels, stays
  attached to the nozzle, keeps smoke downstream, and respects tier budgets).
- **Residue fire** has two halves that only work together. `modules/burn_marks.ts` draws what
  happens ON the surface (crawling fuel, glow, soot, coals) as one instanced quad per patch: one
  draw call, no lights, pattern keyed to WORLD position so patches join up, WebGL only.
  `flame_jet.ts` stands flames in it: `flameBed` on the ground, `flameWallLick` on walls and props.
  A patch burns 4–6 s, then leaves soot that fades over ~20 s. `hasSurface` (game:
  `flameHasSurface`) is asked twice a frame at most, so a mark stops at the edge of a crate.
  Keep the mark dimmer than the flames: bright and opaque it reads as lava or orange paint.
- **Burning enemies**: `emitEnemyBurn` picks a point along the bones (`getBurnLimbs`), or on the
  mesh surface for the boneless drones (`getBurnPoints`), and `flame_jet.emitBody` lights a
  `flameBody` there that rides with the body. See one with `__fxLab.burnBody(true, { speed })`.
- **Lightning and arc rings** (`modules/arc_fx.ts`; the old zigzag lines and flat rings were called "2000s", the first new version "cartoony": "lightning looks
  different under different lighting"). `arcFX` draws every bolt, drone ring, charge and crackling warning edge in one mesh and one draw; `spawnLightningEffect` hands over to it.
  - It suits the light it is in, read off `scene.fog` (`airLight`): in the sun a thin, nearly white line without glow; at night thick, blooming, lighting the street; in fog and dust a
    wide glow in the colour of the air. Never saturated blue, never a smooth hoop, never one level of zigzag. A new weather needs nothing; check bright and dark ones.
  - Paths are split over and over (`jagged`), a leader comes first (`leader`), the stroke lights the SAME path again two or three times, then cools into beads. Rings are many arcs that break and catch.
  - It uses the light the old bolts had: add none. Charges are kept in `waiting` until `update`. The street lies 5 cm above the slab (`floorAt`), and strike_fx lifts its marks there too.
    WebGPU keeps the old bolts. Look: `__rbTest.castDroneStrike(kind, x, z)`, `__rbTest.arcs()`.
- **Drone strikes and warnings** (`modules/strike_fx.ts`): everything an ability does to the ground.
  Three instanced meshes (floor quads, shells, beams) plus particles, one shared light. A strike is
  flash → pressure wave → dust and rubble → a glowing scar that cools for ~7 s. `impactFx()` and
  `spawnLightningEffect({ rings: true })` start one; `spawnTelegraphRing(..., { kind })` draws the
  warning (`strike` fills up, `safe`, `blink`, `field`). Colours are deepened in daylight (`uDay`)
  because pale energy over sunlit concrete washes out white. WebGPU keeps `createAbilityImpacts`.
  Look with `__fxLab.strike(kind, ms, view)` / `__fxLab.zone(kind, t)`, in-game
  `__rbTest.castDroneStrike(kind, x, z)`.
- **Bullets into materials** (`modules/surface_hits.ts`): a burst per `ImpactSurface` (`HITS`; metal
  and stone sparks leave along the ricochet) and all holes in one draw call. Holes MULTIPLY the wall
  (0.5 = no change), so they need no lighting. `shotSurface(hit, normal)` says what was hit (puddles
  are `water`); the tag is `userData.impactSurface` on the material. A new surface also needs a
  `hit_<name>` sound. Look with `__fxLab.hit(surface, ms)`.
- **Muzzle flashes** (`modules/muzzle_flash.ts`): one mesh per gun, two cards (plume along
  the barrel + star facing the camera) from `muzzle-blast.webp`, crossfaded by view angle.
  Per-gun style/size/gain/smoke is `MUZZLE_BLASTS`. Gas and sparks are particles
  (`blastDebris`). WebGPU keeps the old sprite. Look at one with `__fxLab.muzzle(gun, ms,
  view)` or `__rbMuzzle(ms)` in-game: a flash is over before a slow browser's next frame.
- **Colour in a blackout**: `blackoutLook()` (color_grade.ts) flattens either look's curve,
  tints and exposure cut; a daylight curve on a ~0.15-luma frame renders pitch black.
  `applyWaveLighting` re-applies it on every blackout toggle (uniforms only).
- **The fire lights the world by REUSING `gunFlash`.** While the jet runs, that
  existing permanent PointLight (never a shadow caster) is recoloured, gently
  flickered and parked ~3 m down the stream instead of at the muzzle. `updateGunFlashPosition` must leave it there
  (it once pulled it back into the nozzle every frame, so the fire lit only the gun). In play it is `playGain` times
  the cutscene strength, so it carries past the blackout's fill; the flicker is slow and irregular and the light sways a
  little (`flicker`, `sway` in `FLAMETHROWER_CONFIG.lighting`). Free: the light is always there, only its numbers change. This is not an optimisation — creating a
  light for the fire would relink every shader in the scene (see the light-count
  invariant below). The blackout exposure also lifts with the jet's flicker.
- **Fire already out of the jet lights its surroundings too** (asked for: "the fire ... on the walls and ground and enemies, there is no light on that fire!").
  `fires()` in `flame_jet.ts` gathers burning patches into points, `updateAftermathLight` adds burning bodies, and ArenaPost's JOIN
  adds their light from the depth (`uFires`, up to `FIRE_LIGHTS` 8; normal from `dFdx`/`dFdy`, wrapped, soft, each fire flickering on its own).
  No real lights, nothing recompiles. Numbers in `FLAMETHROWER_CONFIG.aftermath`. Without ArenaPost (lower levels) `gunFlash` stands in the strongest fire while the trigger is off.

### `src/fx_lab.html` — the VFX lab (dev-only, like `dev.html`)

A continuous effect **cannot be judged from one still at one angle**, and the
game needs ~40 s of boot to reach a blackout wave. The lab loads the real
`particle_fx.ts` + `flame_jet.ts` into a small dark room with lit blocks and
steps everything by hand, so a headless browser at 2 fps produces the same image
as a desktop at 144. Iteration is ~3 s instead of ~90 s.
`http://127.0.0.1:8000/src/fx_lab.html` (via `src/tests/static-server.cjs`).
- **It renders through the game's pipeline by default** (`__fxLab.pipeline("game")`:
  HDR composer → bloom → the shared tone map + grade from `color_grade.ts`, at the blackout
  exposure). The game sums additive fire in linear HDR and tone-maps once;
  the canvas path (`"direct"`) tone-maps each sprite and shows saturated colour
  the game washes to peach. The fire was once tuned on the wrong one.
- `__fxLab.look(false)` shows the standard look (default), `look(true)` Cinematic Mode.
- `__fxLab.step(n)` / `settle(n)` — advance fixed 60 fps frames
- `__fxLab.shot(view, frames)` — render + read back a PNG **in the same task**
  (the next real frame would age the jet past most particles' lifetimes)
- `__fxLab.view(name)` — `gameplay`, `side`, `threeQuarter`, `top`, `headOn`,
  `closeLow`, `muzzleSide`; a cone fired away from the viewer needs all of them. `gameplay`
  is the real third-person geometry measured in-game (lens 1.7 m behind, 0.8 m
  right of, 0.4 m above the muzzle).
- `__fxLab.set({...})` — live-tune `FLAMETHROWER_CONFIG` (deep merge + re-register)
- `__fxLab.quality(q)`, `setWall(d)` (0 = open air), `motion({vx, vz, yawRate})`
  (walk / strafe / whip-pan while firing), `stats()` (per-component counts)
- `__fxLab.atlasSheet()` — labelled 4×2 contact sheet of every particle mask.
  When a stray silhouette shows up, this identifies the tile in one shot instead
  of guessing which preset is responsible. It found two real bugs.

### particle_fx gotchas (read before authoring any effect)

Earned the hard way on the flamethrower:
1. `emit()`'s `scale` multiplies particle **speed** as well as size, so it cannot
   grow an effect along its length — it accelerates the far end into an
   exploding cloud.
2. `hard` is a falloff **exponent** (`pow(a, hard*0.5)`) and applies to shape 0 only.
3. **Shapes 12 (burning fuel), 13 (standing flame), 14 (smoke), 15 (wide ground fire,
   1.7x as wide as `size`), 16 (fire clinging to a body or wall) play the simulated flipbook.** `clip` picks the part of the clip, `heat` scales temperature over life,
   `gain` brightness, `stretch` > 1 draws the sprite out along its velocity. 13, 15 and 16
   are upright in world space and rooted at their position. Do not draw fire by hand: the
   old mask-based flames read as torn paper however they were tuned.
   **17 (a rope of water in flight, along its way) and 18 (water thrown up off the floor) play the water flipbook**, tinted by `color`; `gain` is their glints.
4. Hand-drawn masks (0–7) keep a 190 px size cap; past that you see the drawing.
   Shape 1 (streak) always follows the particle's screen-space velocity.
5. There is a **near-camera alpha fade** (`smoothstep(0.30, 1.90, -mv.z)` in the
   vertex shader). Close up a sprite fills the screen and the viewer reads the
   mask instead of the effect; this matters here because the third-person camera
   sits only a few metres behind the muzzle.
6. The GLSL lives in template literals — **no backticks in shader comments.**
7. **The "additive" layer is premultiplied** (`One, OneMinusSrcAlpha`); a
   preset's `occlusion` (0..1) says how much it also covers what is behind it.
   0 is exactly the old additive result (sparks, energy). Fire needs ~1: pure
   additive flames stacked in the game's HDR composer sum past 1 and the grade
   washes them white; "over" blending converges to `colour / occlusion`.
8. Continuous emitters use `spawn()` (one particle, explicit velocity, sub-frame
   `age`, surface `cut` age, zero allocation). A spawned particle's FIRST
   `update()` does not move or age it — it is already where it belongs for this
   frame's render; advancing it would open a speed×dt gap at the emitter.
9. The alpha layer is UNLIT. Set `occlusion: 1` there and the particle follows `setAmbient()`
   (dark in a blackout); at 0 pale dust glows in the dark.
10. Other per-preset knobs: `colorMid` (3-stop colour ramp), `sizePow` (growth
   curve), `fadeInAt` (invisible until a life fraction), `turb` (coherent
   turbulence that grows with age), `cutKeep`/`cutLife`, `tag` (live counts).
- **Relay objective placement is randomised.** `beginRelay` floods the whole
  reachable region and weight-samples a cell from a depth band, penalising the
  last two relay sites, instead of taking whatever cell BFS visited last. A
  screen-space **waypoint** (`updateRelayWaypoint`, a JS-created `#relay-waypoint`
  so both HTML entry points get it) tracks the portal, pins to the screen edge
  with a bearing caret when off-screen, and shows distance / upload %.
  Diagnose with `window.__rbRelay()`.
- **Per-enemy AI brains** (`updateEnemyBrain` dispatcher): each type has a specialised
  brain writing `aiAdvanceMul/aiLateralMul/aiRetreat/aiPhase`; the Warden rig poses per
  aiPhase in `storm_warden.js`. Clones move via a virtual-WASD resolver mirroring the
  player's key mechanics; zombies layer an upper-body attack clip over running legs.
- **Angel ability kits** (telegraph-ring pool + pooled lightning only — no new lights):
  Warden = bolt / barrage / drop (below) and a blast up close; Seraph = the hunt (below) / Afterimage Feint; Cherub = Sanctuary Collapse (shrinking
  safe ring) / Null Field EMP (disables sprint+reload via `player.nullLockTimer`). Only the Seraph teleports.
- **The Warden** (`modules/ai/warden_drop.ts`; asked for: it "needs to feel more dangerous"; its bolt used to land behind anybody who walked). Every mark comes after you and then STOPS:
  that is the moment to change direction. Keep a stop of at least half a second, or nobody can react. Numbers are in `DROP`, `LANCE`, `BARRAGE`. Damage per hit is the old one.
  - The bolt's mark leads a runner; the barrage puts every other shell where you are going; it no longer backs away up close. The drop, from week 2 and only under open sky: it flies up, hangs 7 m in front of you
    (so that it is in the picture), and comes down fists first, 1.5 m short of the mark so that it never stands in the player. A wave runs out over the floor: jump it. Breaking its stance up there cancels it.
  - `enemy.soar` is its height, `dropPhase` what guests are told (`warnGuest`). It must work for the simple drones of Very low too (it stalled there once). While it is up there it is not solid to the player.
  - Simulated, one Warden at week 5, damage a minute: walking without looking 175 before, about 460 now; somebody who reacts in .25 s about 140. `arms: true` in `enemy-sim.cjs` gives it its attacks.
  - Film it: `__rbTest.wardenNext("drop" | "barrage" | "bolt")`. Moves `soar`, `plunge`, `crash`; sounds `warden_soar`, `warden_crash`.
- **The Seraph's hunt** (`modules/ai/seraph_hunt.ts`; asked for: its teleport was "underutilised and should be much more menacing"; the old one never hit anybody). It comes apart, is gone,
  stands 7 to 10 m in front of you and stares (none, one or two times), is gone again, and comes out behind you, low enough to look you in the face (`enemy.stoop`), for one blade stroke.
  - Every step can be read: sparks run over the floor to the next place, the `stalk` sound and a mark on the ground say where it comes out, a ring shows its reach. Stepping out, rolling or
    breaking its stance beats it, and then it stands still for .9 s. Keep those ways out if you change a number in `HUNT`.
  - While it is gone (`isAway`, `phaseOut` 2 or 3) it is really not there: no body, health bar, radar mark, hum, or hits. Anything new that finds enemies must ask `isAway`.
  - It uses the drone's own Blender moves. Guests work out the ground warnings themselves (`warnGuest`). Test: `seraph-hunt.test.cjs` in `npm run test:enemies`.
- **The Cherub's reach** (asked for: "area of effect is too small"): the null field is 8.5 m and takes `EMP_SECONDS` (also written in `storm_warden.ts` and `celestial_fx.ts`) to fill, so it can be
  outrun; its bolts (`SKY_STRIKE`) fall up to 12 m out and never into the shelter.
- **Using the Pack-a-Punch and the mystery box** (asked for: both "lack luster"; "from an animation standpoint what could make it way better?"). The player walks up, feeds the
  gun to the press with both hands and grabs it back, or throws the lid up and takes the gun out of the air, while the camera stands aside. About 2.8 s and 4 s.
  - `modules/workbench.ts` is the one clock (press, shutter, lid, the guns that come up), without three.js. The press falls on the two hammer blows of `pack_upgrade`: that sound
    plays at its own speed, never pitched. `npm run test:bench` checks it against `build-sfx.py` and the animation script.
  - The hands are animated in Blender on recordings of people: `src/scripts/animate-hand-work.py` (`check`, `film`, `bake`; needs the pose from `export-player-hold.cjs`) into
    `modules/hand_work_clip.ts`, played by `modules/hand_work.ts`. Never pose them in code. Move the mouth, box or standing place and it must be baked again.
  - In the game: `startBench` / `updateBench` / `applyBenchHands` / `aimBenchCamera`. **Nothing interrupts it** (asked for): while `bench` is set the player cannot move, look,
    jump, shoot, reload, change guns or use slow time, and nothing can hurt them (nor for .6 s after, `benchSafe`). Any new action must ask `bench` too. E in the air, in a roll or
    between two guns waits (`benchWait`); a wave won meanwhile waits (`waveWaits`). If the player cannot stand there, the machine does it alone. Co-op teammates see both work.
  - **Levels bought in a row are one animation** (asked for: players spam it): E keeps buying during the press, `startPress` adds it to the running show and all of it is engraved at once.
  - An empty hand turns only as far as a forearm does (`human` in the script; players saw "funny" hands): palms under the lid, then resting on the rim, never hanging in the air. `check` prints the turn.
  - `runPress` / `pressBlow`: every level winds higher and hits harder. The box: `boxShow` slows down and nearly gives a rare one; rare guns (`isRare`) come up in gold.
    The dud is `teddy.glb` (`build-teddy.py`, then `pack-weapons.mjs`), squeak by `build-teddy-sound.py`. The press's moving parts are `Shutter` and `Crosshead` in `yard-press.glb`.
  - The old ring and shockwave burst was removed on request: do not bring it back. The light in the box must never burn out the guns.
- **Mystery box** sits inside at (0, 4.95), on the core pillar north of the spawn, with a
  screen waypoint while the player can afford it (`updateBoxWaypoint`).
- **Exterior interactables** (Pack-a-Punch prompt pattern; unified through
  `tryInteract()` on KeyE): the landmark STATUE (0,175) sells perks (below; anchored in `loadWorldLandmarks`, its small warm lamps pulse
  when you can afford one; the green glow round it was removed on request, no halo there), and parked-car ALARMS (`window.__extCarAlarms`, 10 s two-tone WebAudio alarm +
  emissive flash, 30 s per-car cooldown, host-only in coop; enemies steer to the
  global `soundLure` while ringing). Wall-buy crates + horde beacon were removed.
  Currency = `player.xp`.
- **Things to use on the map** (asked for: "players want more interactive objects in the interior and exterior"). Gas trolleys (shoot or burn them), the crane's load
  (drop it, it winches back up), generators (E: arcs for 6 s, and the noise draws enemies in), hydrants (shoot or E: water that pushes them back and soaks them), vending machines (XP for health) and two footballs.
  - `modules/map_objects.ts` is the rules, numbers and places (`PLACES`), without three.js. `modules/map_object_props.ts` is the models, colliders and effects. The game's part is
    "Things to use on the map" before `tryInteract()`: `onThing` turns each event into damage, sound and picture. They run on `worldDt` and are refilled each wave.
  - **A generator that runs must be seen to** (asked for: "a proper indication that it is on"): a green beacon turning over its roof with two beams of plain glow, POWER ON lit up, black smoke at
    the start and a steady plume after it, and a line in the feed (`showChain`, `exhaust`). Dark red and dead letters until then.
  - **A valve takes two seconds** (asked for; `HYDRANT.turn`): hold E (`turnValve`; on a phone one press), and the water spits, climbs and then bursts out. Let go and it closes again. A shot one
    (`crack`) opens by itself as slowly. `flow(thing)` is the pressure, 0 to 1.
  - **The water is simulated and CLEAR** (asked for, "the same way it was done for the flamethrower fire"; then beta players said the first version "looks like milk" and worse: it was one thick
    white liquid). `src/scripts/bake-water-flipbook.py` (numba, seconds) is a jet beading up into drops, baked to `assets/textures/fx/water-flipbook.webp`, `modules/water_shading.ts` lights it,
    `modules/water_jet.ts` throws it: every piece leaves the pipe at a real speed and falls again. Drawn after real fountain footage: thousands of thin sharp streaks and drops, each half dark and
    half bright like a lens, with the wall showing between them. Never lumps, strings, soft edges, white mist or a cream tint. Check it against a sunny street AND a dark wall.
  - **Water and electricity work together** (asked for). A hydrant or site standpipe soaks whoever it reaches for `SOAK.seconds` (`enemy.soaked`, on hosts and guests alike);
    `shockChain` hits soaked bodies first, 3.5 times as hard, and jumps on from wet to wet. A drop over the head (`mark`, one instanced draw) says who is soaked: drips alone
    could not be seen. Every generator needs water within its reach, and the test checks it. `own` in `PLACES`: the model is ours and does not already stand on the map.
  - **The main switch** (asked for: "go to all three generators, either on all the hydrants or wait for the rain ... then go to a switch and turn it on
    and have all the enemies be electrocuted"). Three generators (exactly three, all on the site), then every hydrant or rain (`RAIN_ENOUGH`), then the switch in front of the
    crane: `chain()` in `map_objects.ts`. **Nothing explains it** (asked for): starting the first generator puts up a blue waypoint and a blue bolt on the map, and each stop leads to the
    next. What is started keeps running over waves and in saves (`done`, `SavedRun.running`); the storm uses it all up (`spend`).
    - **Alone it is a film** (asked for: "like a zack snyder ... enemies dying in slow motion then revamp to normal, and some nice camera angles", without a strong grade). `modules/storm_film.ts` is every
      shot and time: the current raced along the ground, the strike from under the crane, all of it from above, up to three deaths of their own, and everybody at once. It has two clocks: the
      film's (`t`, real seconds: camera, sound) and the arena's (`w` / `world(t)`: bodies, bolts, sparks, through `stormRate`). Every death happens at full speed, time catches on it, the body hangs, and time
      lets go before it lands. Bodies really fly (`throwBody`, `flyBody`), away from the lens. Places for the lens are looked for at the cut (`stormPlace`); the player is not drawn (`stormHidesPlayer`).
      No steam, damage numbers or thick bolts in front of whoever it is about. Sounds are `storm_*` in `build-things.py`, one per shot: change `HIT` or `LAST` and build them again.
    - The storm is `startStorm` / `updateStorm` / `aimStormCamera`, on the times in `STORM` (`modules/grid_storm.ts`, which also links the bodies and draws all bolts in one draw).
      Those times and `grid_storm` in `build-things.py` are what co-op gets. It kills everybody. Alone, the camera leaves the player, who cannot be hurt meanwhile (`stormWatched`); in co-op it does not.
      The camera answers to the electricity (asked for): blown out by each strike, shut fast, opened slowly (`createIris`). The day goes dark that way, never by lights. `nextWave` waits for it. Test hook: `__rbTest.grid(true)` starts everything, then `setOff(switch id)` and `stepCombat`.
  - Models: `src/scripts/build-map-objects.py`, then `pack-weapons.mjs`. Sounds: `src/scripts/audio/build-things.py`. No lights: blasts borrow the strike's.
  - Parts called `Alloy` in that kit (copper, brass, steel) carry a `bare` attribute, and `bareMetal` gives them a metal's shine inside the one painted material.
  - In co-op the host decides what is hurt; guests ask with the `mapThing` effect message. A new place must pass `npm run test:things` (walls, routes, spawns).
  - Look: `mapPhoto.things` in `map_photo.html`; in game `__rbTest.things()`, `setOff(i)`, `photographSpot(from, to, fov)`.
- **Perks** (asked for: E pauses the game and shows them all to choose from, and XP that keeps players interested). `modules/perks.ts` is every
  perk, level and price, `modules/perk_screen.ts` the screen, `player.perks` what is owned (`{ livewire: 2 }`). Ten perks, three levels each, any order.
  - `usePerks()` works out what they change; `perkKill`, `updatePerkEffects` and `takeSecondWind` are the three that act in a fight. Perk damage
    waits for the next step, never inside a loop over enemies. Co-op guests send it as a `hit`.
  - A new perk needs an entry in `PERKS` (at the end: old saves count the first five), a flag in `PERK_FLAGS`, and its effect. The HUD shows two
    halyards of five; more than ten needs a new layout. Bars under a flag are its level.
  - Prices follow what a run earns: `npm run test:perks` plays 52 waves and fails if there is nothing to buy for five waves or before wave 40.
    `wavePay` is the XP for clearing a wave. In game: `__rbTest.perks({ secondwind: 1 })`.
- **Slow time (G)** replaced grenades (there are none; do not bring them back). `modules/slow_time.ts` holds the numbers
  and the clock: 5 s at 0.16 speed, 30 s recharge, each kill takes 2 s off, refilled each wave, off in PvP. Earned by
  clearing wave 4, so it works from wave 5 (`slowUnlocked`). In co-op one use slows the arena for everyone.
  - `animate()` gives **`worldDt`** to everything that belongs to the arena and `dt` to the player. New arena things
    (enemies, projectiles, warnings, weather) must take `worldDt`, and timers read `slowTime.clock`, not wall time.
  - **It happens in the place, never on the screen.** Two looks were sent back: a scanline over the map, and a picture that broke like glass ("trash", "like the
    concept being planned, not a finished look"). So nothing flat may be laid over the view, and no bright or coloured lines. What it is now:
    the blow bends the air for half a second and throws up stone chips, dust or water, which fly under real gravity on the arena's clock, so they hang for the 5 s and
    come down as time runs again; every shot, anybody's, is a round you can see with its path standing in the air behind it; the light goes down a stop and
    keeps a third of its colour, cold in the shade; the far city and the corners go soft; the player walks in a pocket of full colour.
    `modules/slow_air.ts` is the chips (one instanced draw, none when idle) and the list of shots; `bend()` / `stopped()` / `heldAt()` in the last pass of
    `arena_post.ts` are the air, paths and light, on times from `slowTime.since` / `after`; `blowOutward` and `slowLens` in the game start it and move the lens.
    Uniforms only, no lights, no recompiles, no old frames. Keep warnings, cores and gunfire coloured. Paths that cross are not added up: that was noise.
    Without ArenaPost `uDrain` in the grade does the light, without a composer the class `slow-held` in `menu_halo.css`; the chips are always there.
    Look with `mapPhoto.slow(.12)`, `slow(1.6, -1, 12)` (seconds since start, since end, shots fired), `slow(6, .15)`, `slow()` off. In game use `__rbTest.tickFx(dt)` with
    `tickSlowTime`, or the dust stands still.
  - `audio.setTime(rate, glide)` slows the arena's voices and the score, never the player's own sounds. Test: `npm run test:slow-time`; in-game `__rbTest.slowTime()`.
  - The device on the player's back (`modules/time_pack.ts`, fitted by `fitReceiverPack` over the receiver from
    `yard-kit.glb`) is the gauge: dark until wave 5, ten bars when charged, draining over the 5 s, dead, restart, then
    climbing with the recharge. `createPackGauge` is the behaviour, tested without three.js. Three draws, no lights.
  - The gesture is **a recording of a real person, fitted in Blender** (an archer reaching over the shoulder for an arrow: CMU motion capture
    79_86, mirrored). Three invented versions were rejected, the last with "have you ever seen someone's arm do that in real life?" (an elbow
    up behind the shoulder). Never invent an arm's path: start from a recording, and keep the elbow under 146 degrees and the wrist under
    60 up or down and 30 to the sides (`limit` in the script). The left hand goes up over its own shoulder, takes the grip on the strap, pulls it forward on its cord, lets go
    and returns to the gun. `export-player-hold.cjs` exports the player from the running game, `animate-slow-reach.py` holds the recording, the
    keys around it and `film` (stills in seconds), and bakes `modules/time_gesture_clip.ts`, which `modules/time_gesture.ts` plays, blending
    both ends with the live hold. The grip's place and pull are in the script and in `time_pack.ts`.
    Time slows when the hand has the grip (`GESTURE_STRIKE`, `strikeSlowTime`), not on the key press. The arm runs after the gun is
    posed, so the barrel stays on target. With the twin pistols only the body and the cord move. Film it in game paused with
    `__rbTest.pauseForAnimationReview()`, then `slowTime()`, `tickSlowTime()`, `tickHandlingForTest()` and `photographBody(degrees, metres, height)`.
- **Radar**: a sea chart in hull green, run off the top-right corner and cut on the left to the bow's rake
  (`buildMinimapWorldTexture`, `renderMinimap`; `outward()` is its outline). Enemies are red, you are the white boat.
- **Rebrand**: user-facing name is UNKNW; `window.RoomBreachEnvironment` and internal
  names deliberately unchanged (API contract across classic scripts).

## The UI: the ferry company (`menu_halo.css`)

You told Juno you had a job on the ferries, so the whole interface is that company's: a painted hull,
card tickets, a sea chart, and water. The user rejected the earlier cyan sci-fi looks as "generic", so
**do not go back to**: dark navy with cyan or neon, glows, backdrop blur, gradients, hairline-bordered
translucent panels, tracked-out tiny capitals, eyebrow labels, card grids with icons, a circular radar.

- Everything is flat paint or card in the `:root` colours of `menu_halo.css`. Each menu entry has a ticket
  colour (`data-stock`), and the screen it opens is printed on the same colour.
- Two faces, in `assets/fonts/` (OFL): `--slab` (Besley) for names and speech, `--grot` (Archivo, width axis
  62 to 125) for numbers and labels. Sentence case, nothing under 13px.
- **The in-game HUD has no panels** (`game_hud.ts`, `weapon_hud.ts`): the user liked tickets in the menu and called
  the same cards in play "utterly trash". Lettering sits straight on the view with `--lift` for contrast, at the
  edges; ammo trouble is said by the crosshair.
- `modules/hud_icons.ts` draws the HUD's pictures: the heart by the health number, perks as signal flags on a
  halyard (a new perk needs a `PERK_FLAGS` entry), and every carried gun on a rack up the right edge, the one in
  hand painted yellow. The guns are drawn from the weapon models: rerun `src/scripts/render-weapon-icons.cjs`, then
  `ink-weapon-icons.py`, when a gun changes. Standing in
  the relay, contested or not, tears the whole HUD apart in bursts (`modules/relay_glitch.ts`). The user asked for it strong;
  the middle of the screen stays clear and the health and ammo figures stay true.
- **Printed photographs** (`modules/menu_photos.ts`, `assets/textures/menu/`) are the menus' only pictures of guns,
  machines and people: the game's own models as one-ink halftone masks, so they print in the card's text colour.
  Rerun `photograph-menu.cjs`, then `print-menu-photos.py` (both in `src/scripts/`) when a model changes. **When the drones change, rerun
  it and the loading screen's `warden` shot**: both take the game's drones from `src/scripts/studio-drone.mjs` (the user spotted old ones). Vey and
  Mrs. Adeyemi are models only for this; build them first (see the script's header) and do not commit their GLBs.
- Menu words are plain sentences a first-time teen player understands: no "render scale", "PvP FFA", "operator".
- Water belongs to the death screen only. A waterline over the game for health was tried and removed
  on request. The ten-wave punch card (`punchCard`) is the run, on pause and death.
- It must stay cheap: static SVG and CSS, and only `transform` animates.
- The stylesheet is linked **last** in both HTML entry points and overrides their older inline styles, which
  is what the `!important`s are for. The file name is historical.

- **Phones** (asked for: "an emulated duplicate of cod mobile's hud ... but in our own style"). Things stand where Call of Duty: Mobile has them; they look like a ferry's
  safety signs. `modules/touch_hud.ts` builds all of it in `#touch-controls`, with its own styles and the phone layout of the shared HUD.
  - Lifebuoys fire (large right, small left), the blue disc aims, green boards move the body, the yellow hourglass is slow time and counts its recharge, the stick is an engine telegraph:
    pushed past its ring you run, let go on the running figure and the run stays on. Dragging on a trigger or the aim disc turns the view too. "Use" shows only when there is something to use.
  - Chart top left and mirrored, perks beside it, week and objective top centre, health and two guns bottom centre (tap the yellow one for all of them).
  - Places are in pixels of a picture 384 high (`CONTROLS`, `touchScale`). Players move and resize them: Settings → Controls → "Move the buttons". A new action needs a `CONTROLS` entry.
  - `on: "touch"` / `"mouse"` in `PREF_DEFS` shows a setting on one kind of device only. Help with aiming (the view slows over an enemy) is on by default.
  - Menus on phones: "PHONES, held sideways" in `menu_halo.css` (`max-height: 560px`, landscape). Buttons at least 44px high, no key names on a phone. Upright shows "Turn your phone sideways".
  - Judge it at 832 x 384 (Galaxy A26), 667 x 375 and a tablet. A browser whose window was resized reports touches at 0, 0: start it again.

- **Loading screen**: the night you go on air, in four shots on the story scenes' film look: the crane and the unfinished
  floors at dusk, Juno in the one lit window of her block, your rifle and hat on a table, one Warden straight on. Two sets were sent back: small backs in
  the dark, then close-ups of faces and posed figures (no reason given; the models do look like dolls that near). So tell it with places, things and people far off. A small percentage follows the loading
  (`LOADING_SHOTS`, `createLoadingController` in `dom_ui.ts`; the look is in `menu_halo.css`). The game drops frames while it loads,
  so only transforms and opacity may move there, never a canvas. No captions, countdown or "On air in" (removed on request); the pictures carry the story scenes' grade. The pictures are Blender renders of the game's
  own models: `src/scripts/build-loading-shots.py` (~12 min), then `print-loading-shots.py`; keep the subject near the
  middle (phones crop the sides). Markup is in both HTML files.
- **Main menu**: `#overlay` is transparent and the **live game scene renders behind
  it** — `menuCam` (a second camera, so the player rig is never touched) drifts slowly over
  the yard north of the spawn, crane behind (`updateMenuBackdropCamera`).
  Diagnose with `window.__rbMenuCam()`.
- `menuBackdropActive()` requires `bootComplete`, the overlay visible, and
  `overlay.dataset.mode !== "pause"` — **pausing keeps the frozen gameplay view.**
  It renders through the composer (camera swap only, never a pipeline swap) so post
  passes stay compiled; the first `MENU_WARM_FRAMES` frames render the player camera.
- **Panel state lives on `overlay.dataset.panel`.** `"root"` = the Halo landing state
  (list only, no sub-screen); CSS keys off `#overlay[data-panel="root"]`. Nav order:
  New Mission / Multiplayer / Loadout / Briefing / Settings / Intel Records /
  Quit. ↑/↓/Enter drive the list, Esc backs out of a sub-screen —
  that listener is **capture-phase and calls `stopPropagation()`**, or the same Esc
  press would also hit the game's pause/resume handler.
- The HUD is hidden whenever `<body>` lacks `gameplay-view` (it used to be covered by
  the opaque menu).

### Grid shell, Archive and preferences (built in code, both entry points)

- `modules/menu_shell.ts` builds the main menu and pause screen: the bow on the left (`bow()`) with the nav as
  a rack of tickets, the highlighted ticket printed large bottom right, the false staff pass top right (opens
  the Archive), and in pause a card with the run so far. The nav ids are unchanged. A hovered ticket slides
  by transform only, so rows never move under the cursor.
- `modules/archive.ts` turns `#intelPanel` into The Archive, full screen: an index on the left and
  Story, Visits, People, Timeline, Found. Each chapter is drawn as its own
  kind of document (`DOCUMENTS`: voice message, cue cards, chat, night log...). Story text is
  `modules/lore_data.ts`, art is SVG in `modules/lore_art.ts`. Entries unlock by best wave
  cleared (`modules/career.ts`).
- `modules/result_screen.ts` draws the death screen into `#state-overlay` (score, the
  punch card, weeks lasted out of 52, next locked chapter; never anything about Juno's death). `modules/screens.ts` rebuilds Armory and Briefing (its numbered plan is `renderOverlayScan`) from the
  shared markup and draws the first-run coach card (`#mission-help`). Their CSS is at the end of
  `menu_halo.css`, along with Settings, Multiplayer, Quit and notice styling.
- `modules/player_prefs.ts` holds the newer preferences (`rb-prefs-v1`); add one to
  `PREF_DEFS` and it gets a settings row. `modules/settings_screen.ts` splits the panel into
  tabs and moves the original rows into them. Difficulty applies to solo runs only.
- Note: Vite serves and builds `first_person_shooter_room_game (1).html` in place of
  `index.html` (`canonicalGamePage` in `vite.config.ts`), so markup edits belong there.

### The story ("The Ferry Job")

**One wave is one week, one weekly live show, and the game is one year: it ends when wave 52 is cleared** (`LAST_WEEK`; all of
this was asked for, after "one wave is three years" was called stupid and dull). Time is the same inside and out. The player is
frozen between shows, so they hear a visitor but never answer, and Juno never sees them reach back.
- The show pays **only at week 52**; go down earlier and the family gets nothing. So Juno has to pay the rent herself: she misses
  weeks, takes a job at the library, works later and later, and in week 33 (`LOST_WEEK`) she is hit by the number 40 bus on her way
  home, tired. The player sees it coming before they are told: nobody comes in week 36, Vey lies in 40, Mrs. Adeyemi tells them in
  44 (and is cut off), and how it happened is only said in the last scenes. **Nothing readable before wave 44 may say she dies, or before 52 how.**
- **A new player must follow it from the scenes alone, without the Archive.** Testers could not follow the first script. Whole
  plain sentences; set a thing up in one visit, pay it off in a later one: Sunday and the unfinished song (opening → 2, 21, 26 → end),
  "I can't do this with you here" (opening → 21), "How does it" end (opening → end), eight months or nine (opening → end), the shoes by the brown door (2 → end), the number 40
  (opening → 11 → end), the driver who wakes her (11 → end), "already eaten" (16, and "Have you eaten?" chalked on the street), being tired (11 → 31 → end), the drawer (31 → end),
  the ferry lie (opening → 1 → 2), your phone (1 → 4 → end), the crowd that is only on a screen (end). Change one line and check its partners. You are never given a gender or a name.
- **The hidden layer (asked for; a first-time player should not notice it).** The show cuts the sound if a visitor says how to leave,
  so Juno hides it: the first letters of her nine visits spell LAY IT DOWN. Put the gun down before week 33 and she is alive when you
  wake. Never change the first word of a visit without keeping its letter. Hints: "careful how I start" (2), "I've told you
  everything now" (31), the big first letters on the Archive's Visits page (hers only), the staff rules on the wall, "one letter at a
  time" when you wake. Nothing may say it outright. The last line of her song, "Let go the oars, you're home", is only in the endings and the last chapter.
- **How they talk** (the first script was called "cringey, corny, and plain bad"): about the rent, the bus and the shoes, not about
  their feelings. No joke or neat saying at the end of a speech, no explained moral, no pantomime villain: Vey is polite. The weight
  comes from two feelings at once (Juno enjoys her birthday, then feels bad; Mrs. Adeyemi didn't want the money and took it every week).
- **No voices in the scenes, only subtitles** (asked for), a room (`build-rooms.py`), and music written for that one scene: `story_1`, `story_2`... `story_44`,
  `story_opening`, `story_ending`, `story_phone`, `story_home` (`STORY` and the class `Small` in `build-score.py`; "poor soundtrack choices" was said when one piano
  loop did for nearly all of them). Every scene has its own instruments, key and pace, taken from what happens in it. Never let two scenes share a piece.
  Space is the next line, Esc skips. A subtitle stays as long as a slow reader needs (`holds`).
- **Week 52** (`playFinale`, `told`, `home`; asked for: "a hollow victory ... a gut wrenching ending that will leave players crying"). You win; the cheering
  crowd is a picture on a screen over empty seats, and somebody switches it off. The show pays a rent Juno had already paid. You ride the number 40 home to
  nobody. She rang your phone in the weeks she couldn't visit: three small messages, then the last, from the bus stop, happy, where she sings the end of the song.
  Rules it was built on (Pixar's "Married Life", "Manchester by the Sea", a study of what brings film tears): she is happy in the last message and only the
  player knows; every object was set up earlier (shoes, calendar, plates, phone, song); faces close when somebody feels something, wide and still after;
  no music from the bus home until she sings, silence for four seconds after "I'll see you"; nobody explains a feeling. `story_message` is cut to `call_song`,
  7.4 s a line. The last message can be played again as often as you like (E).
- `modules/juno_lines.ts` is every line. Keep story data in `.ts`: the plain local servers cannot import `.json` modules.
- `modules/juno.ts` directs: `SCENES` (who comes, their music, and a cue per line: a pose to ease to, a `CUT` to another framing, `"@hug"` for what the
  body does, or the name of a cutaway), `visit`, `prologue` (last Sunday, the bus, the studio), `playFinale` (week 52), `playEnding` (you put the gun down) and
  `caption` (words over the action, used by the host). While `coversGame()` is true the main scene is not rendered. In co-op visits run by themselves.
- `modules/story_stage.ts` is the picture: its own small WebGL2 canvas (room, people, glass, film), blurred by distance from the
  glass (the user likes them blurred: keep it). Sets: `visit`, `bus`, `bed`. Pose, look and camera (`zoom`, `panX`, `panY`, `orbit`) are numbers.
  - `SHOTS` are the cutaways: Blender renders from `src/scripts/build-story-shots.py`, then `print-story-shots.py`, moved about in by the same camera.
    The kit is `shot_kit.py`, shared with the loading screen. **No picture may be used in two scenes** ("reusing same shots"): a new line that needs a
    cutaway needs a new one. A shot may come back only inside its own scene, closer in or further on (`of`).
  - **The people in a cutaway are alive**: Blender renders the room without them and writes down the camera, how far off everything is and the light where each head is
    (`survey`, into `modules/story_plates.ts`, generated); `parts` in `SHOTS` says what each does second by second (move, look, face, `talk`, `go`, a thing to `hold`).
    Rain and unsteady light (`rain`, `unsteady`) are live too. The first person in `parts` is the first `person(...)` in the shot. The printer sets the exposure: the grade is hard,
    so judge a shot in the lab after a second or two (`roll('kerb', [3])`), never the render; the first second is overexposed on purpose. **The accident is never shown**: headlights, then black and silence.
  - `FILM` is a harsh worn 16 mm print, then a hard, high-contrast grade (asked for) with a mood per scene in `GRADES`: shadows one
    way, lights the other, and after Juno dies the colour goes. Her red coat is the one red that stays. This look is for the story
    scenes and the loading screen only, never the game cutscenes.
- **How they move** ("stiff character animations"; the blur is meant, stiffness is not): nothing is posed by hand. `src/scripts/animate-story-people.py` fits recordings of real
  people (CMU motion capture, ids in the script) to the story bodies and writes `assets/models/story/moves.json.gz`: 19 moves (`MOVES`: still, wait, hips, hug, talk, tell, row, cry,
  break, laugh, phone, sit, lap, eat, walk...). `modules/story_moves.ts` plays and blends them, and the pose numbers of `juno.ts` go on top. Visitors walk in down the corridor and
  walk away. A new move is a new line in `MOVES`, from a recording. Film one with `film('juno_17', 'cry', {}, [0, .5, 1])` in the lab.
- The people are Blender models in `assets/models/story` (`juno_17`, `juno_library`, `you_21`, `vey_52`, `adeyemi_60`), built by
  `src/scripts/build-story-people.py` (`--only juno_17` for one; then `pack-weapons.mjs`). `you_21` is not: see "The player everywhere" below. Never hand-edit the GLBs. Only head, neck
  and hands are skin; there is no body under the clothes. `modules/story_people.ts` poses and lights them; their faces are acted (`docs/faces.md`).
- **The player everywhere** (asked for: "the player model for the story cutscenes and main menu need to match the player model ingame"): there is one
  player, `assets/Pete.glb`. When it changes, or its colours (`finishes` in `environment.js`, copied in `KIT` in `shot_kit.py`), make these again:
  `build-story-player.py` (`you_21.glb`, then `pack-weapons.mjs`), `photograph-menu.cjs` + `print-menu-photos.py` (staff pass), `build-story-shots.py`
  for the shots with `you(...)`, `build-loading-shots.py`, and the recorded films. Off work (home, bus) the hat and pack are off, never another person.
- `src/story_lab.html` plays any scene without booting the game: `storyLab.visit('juno_4')`, `prologue()`, `ending(20)`, `finale()`, and
  `shot('kerb', 3)` for a cutaway, `roll('kerb', [1, 3, 6])` for how it goes on. In game, the backquote prompt `wave 4` jumps through a visit, and `wave 53` plays the finale.
- **F9 on the main menu** lists every cutscene, the story's and the game's own, to play one or all in a row (`modules/scene_picker.ts`; Backspace goes
  back to it). The menu does not advertise it, because the list gives the story away. The game's (arrival, five blackouts) are run by `watchCutscene(wave)`
  in `three_fps_game.ts`, which sets the wave up, plays it and puts the menu back; in tests `__rbTest.watchCutscene(20)`. A new game cutscene goes in both.
- A year need not be one sitting: see "Saved games".

### Saved games

Solo only. A save is a **checkpoint at a cleared wave**; loading starts the next wave. Saving by hand (pause → Save or load, three
slots) writes that same checkpoint, so nobody is paid twice for half a wave.
- `modules/save_game.ts` stores them (`rb-saves-v1`; bad data is repaired or ignored), `modules/save_screen.ts` is the sheet.
  `nextWave` → `keepRun` (once at the clear, again after a visit); `loadRun` → `resetPlayer`, `restoreRun`, `startWaveAfter`.
- **Anything new that a run earns must go into `captureRun`, `restoreRun` and `readable`**, or it is lost on loading.
- Another run's autosave moves to "Previous run" when a new one first saves. Dying offers the wave again; clearing week 52 clears the autosave.
- **New game is always a whole new run** (asked for): clean arena, every visit, and the opening each time. Settings → "Skip the story opening"
  leaves out the story scene, never the arrival. "Go again" and "Restart" are the quick way back to wave one. Per-run state must be reset in `resetPlayer` / `resetStory`.
- `npm run test:saves` runs the real capture and restore without a browser.

### Replays

Asked for: "allow players to replay their wave gameplays, but only ... the player's POV", with V looking behind them "during gameplay and replay",
"a proper replay system". Solo only. Each wave is recorded as it is played and kept in memory for the run (six waves on a computer, two on a phone,
within `budget`); pause → "Watch a replay" plays this week so far, `[` / `]` go to the weeks before, and the death screen has "Watch the replay".
Never a free camera: the view is always the player's own camera as it was, and V (their look-back key) swings it round behind them.
- `modules/replay.ts` records and plays; `modules/replay_screen.ts` is the controls (Space, arrows 5 s, `,` `.` speed, V, Esc; click the picture to pause).
  The game's part is "Replays" just before `animate()`: the hooks, and which effects are recorded.
- **Nothing is simulated again.** Each frame (30 a second) keeps the local pose of every node under the player, each gun and magazine, and every
  enemy body, change-only (a still bone costs one key), plus the camera BEFORE the look-back swing (`replayEye`, taken in `updateCameraFX`) and the
  HUD numbers. Playback moves the same objects and puts everything back afterwards; `animate()` hands the whole frame to it, so the fight stands still.
- **Effects are recorded where they start**: `replay.wrap(object, method, kind)` for `audio.play` (not loops, menu or music), `particleFX.emit/spawn`,
  bullet holes, arcs, strikes, `celestialFX`, armour debris; `replay.note(...)` + `replay.on(...)` for tracers and warning rings (their moves and ends too).
  Effects started inside a recorded one are not recorded again. A new kind of effect that is not under one of these needs its own wrap or note,
  or it is missing from replays. Material fades and moving props are not recorded.
  - A frame also keeps the shared flash light (`gunFlash`) and the exposure, and the camera meters during playback as in play; the red hurt flash and
    direction arcs are recorded. What was on screen or in the air when the game stopped (hurt overlay, damage numbers, warning rings, fire light) is
    set aside in `cover` and put back on leaving.
- A body that was `disposeEnemy`d is marked `replayGone` and left out. A blackout can only be watched in the dark (weather cannot be swapped into one);
  other weeks get their own weather for the replay (`arenaWeather.setWave`).
- Settings → Gameplay → "Keep replays" turns recording off. `window.__rbReplay()` reports what is kept; `__rbReplay(wave)` plays one.
  Test: `npm run test:replay`.

### Story beats in the world

Readable props (notes, plates, the tally, the brown door) are `BEATS` in `modules/lore_data.ts`
(position, facing, `about` in plain words, `words` as written on it, and the `wave` it turns up after); `modules/story_beats.ts` paints and
places them. E reads one, walking away closes it: nothing is picked up, so never say "put it down" (that confused players).
Found ones are kept in `rb-story-found-v1` and listed on the Archive's Found tab. Place a new one
flat against a real wall (check it in `map_photo.html`).

### Settings screen (`#settingsPanel`)

Video / Audio / Controls, all applied live and persisted via `saveSettings`:
- **Video** — renderer backend (`localStorage.rb_renderer`, reloads), resolution cap
  (`quality.maxScale`), brightness (`userBrightness` → `baseToneMappingExposure`),
  FOV offset (`userFovOffset`, cancelled out as ADS blends in), cinematic FX (drives
  the legacy hidden `#cinematic-toggle` so the PvP lock stays authoritative), perf overlay.
- **Audio** — master plus `weapons` / `voices` / `world` / `music` (see "Sound"), and the
  library credit line the CC BY licence requires (`#sound-credit`).
  Plus mute-when-unfocused.

- **HUD & Crosshair** (asked for: "fix the hud and crosshair ui on the main menu"; the old preview was three grey blocks and the colour did nothing in play) stands beside a
  picture of the game with **a copy of the real `#hud`** on it (`modules/hud_picture.ts`), so every setting shows at once and nothing is drawn twice. The copy is made when the page opens
  and removed when it closes; `#hud` must stay before the menu in the HTML, because the copy repeats its ids. What is in `KEPT` is shown: a new HUD part needs adding there.
  - Crosshair colour and edge come only from `crosshairCss` in `player_prefs.ts`: never set them in the HUD's own styles. `rightEdge` keeps chart and gun rack apart at large sizes.
  - In `PREF_DEFS`: `look` shows options as pictures or colours, `group` starts a heading, `idle` dims a row that changes nothing. Stills: `hud-day`, `hud-night`, `hud-chart.webp` in `assets/textures/menu`
    (from the grading room's `look`); take them again when the player model changes.

### Intel Records (`#intelPanel`)

A recovered-document terminal: an index rail of file codes on the left, the selected
record on the right. Each of the eight records is a **different kind of document**
(incident log, works drawing, field survey, signal intercept, asset tag, observation
series, personnel roster, threat assessment) with its own metadata fields and voice —
that variety is the point, an earlier version read as eight identical prose boxes.
Selection is wired by `installIntelRecords()`.

## Developer Engine & Preset System

A centralized, versioned config layer lets developers tune the game from a
**standalone UI** (`dev.html`, not the in-game menu) with named presets per
category + layered master presets. See **`DEV_MANUAL.md`** for the full guide.

- **`modules/dev_engine.js`** — schema (`DEFAULTS`), validation (`sanitizeCategory`),
  preset CRUD, master layering, `resolveActive()`, export/import, migration.
  Categories: `player camera weapons enemies gameplay spawn lighting map quality debug`.
  **`quality`** = renderer backend + perf caps (see Renderer note below).
- **Two localStorage keys:** `rb-dev-store-v1` (full preset library) and
  `rb-dev-active-v1` (the resolved snapshot the game reads). Only *activated*
  categories appear in the snapshot → **default behavior is unchanged unless a
  preset is applied.**
- **Game hooks** (`three_fps_game.js`): the `DEV`/`devVal()` bootstrap right
  after the environment destructure applies overrides at real control points —
  `applyDevWeapons()` (mutates `GUN_SPECS`), `applyDevEnemies()` (mutates
  `ENEMY_TYPES`), player init, `JUMP_*`/`THIRD_PERSON_*` consts, camera
  near/far + the FOV block, `getWave*Scale`, and `getDevSpawnPositions()`.
- **World hooks** (`environment.js`): reads `rb-dev-active-v1` directly (classic
  script) to override `MAP`/`CELL` and lighting profile/colors.
- **Live apply (no reload):** `dev.html` writes the snapshot → the game tab's
  `storage` listener (`devReapply`) hot-applies **every** category in place via
  idempotent appliers that reset from captured bases (`GUN_SPECS_BASE`,
  `ENEMY_TYPE_BASE`, `PLAYER_BASE`) — player/camera/weapons/enemies/gameplay/
  spawn/lighting/debug/quality-caps all update live. Only **map** (geometry
  rebuild) and **quality.renderer** (GPU backend swap) reload the tab.
- Tests: `src/tests/dev/dev-console.spec.cjs`, `src/tests/dev/dev-game-boot.spec.cjs`;
  engine unit harness runs headless with mocked `localStorage`.

## Collision System

**Interior** (environment.js):
- `wallAt(mx, my)` — checks MAP grid character (`#` = wall, `.`/`+` = open)
- `wallAtWorld(x, z)` — converts world coords → map cell → `wallAt`
- `wallAtWorldRadius(x, z, radius)` — samples 9 points around a circle, returns true if any hits a wall
- `window.__extWallAt` — optional hook; if set, `wallAtWorld` delegates to it when coords are outside MAP bounds (exterior zone)

**Exterior** (exterior_map.js):
- Sets `window.__extWallAt(x, z)` with AABB checks against registered building footprints + boundary walls

**Player collision** (three_fps_game.ts, in the movement resolver):
```js
if (!wallBlock(nx, yaw.position.z) && !propBlocksAt(...)) yaw.position.x = nx;
if (!wallBlock(yaw.position.x, nz) && !propBlocksAt(...)) yaw.position.z = nz;
```

**Physics-backed collision (Phase 3 — Rapier).** World-geometry collision now runs
through the Rapier physics world (`modules/physics.ts`), not the MAP-grid sampler:
- `buildStaticWallColliders` / `buildExteriorColliders` mirror the interior MAP walls
  and exterior AABB footprints into Rapier as fixed cuboids at boot.
- `physicsBlocksAt(x, z, r)` (a Rapier `intersectionWithShape` ball query) replaces
  `wallAtWorldRadius` inside the **player** movement resolver (`PLAYER_PHYSICS_COLLISION`)
  and **enemy** `enemyBlockedAt` (`ENEMY_PHYSICS_COLLISION`). Both flags default true;
  set false to revert to the pure grid path. Verified 100% identical to
  `wallAtWorldRadius` across thousands of samples, so the feel is unchanged.
- The movement *integrator* (momentum, jump, axis-sliding, sub-stepping) is NOT on
  Rapier — this is deliberate (query-based collision preserves the tuned FPS feel; a
  full KinematicCharacterController was rejected).
- **`propBlocksAt` stays on its own 3D-aware AABB check** (props have vertical extent —
  you can stand on / jump over them — which a 2D ball query can't model). Grid-native
  systems (LOS sampling, spawn cells) also stay on the MAP grid intentionally.
- **Bodies are solid** (reported: the player ran through enemies, zombies most): `solveBodies` pushes the player out of every live enemy on each
  movement sub-step, and `tryMoveEnemy` refuses an enemy step deeper into the player. Gaps are `BODY_GAP` (zombie .95 m, others .8, a roll .6); during a claw
  blow it is the room that blow was measured to need (`roomAt`), a hold comes to .45, and `settleGaps` opens them slowly so nobody is thrown.
  A zombie holding you, a mid-blink Seraph and cutscenes are left out.
- **Nothing knee-high or taller may lack a collider** (reported: the player walked through objects). Low things go in `scene.userData.propColliders`, which knows
  heights. Site set: `collider(...)` in `build-interior-set.py`; if only those changed, `--colliders` writes them into the GLB without a new bake.
  Street footprints registered after boot reach Rapier through `syncExteriorColliders`, called every frame.
- Rapier is `@dimforge/rapier3d-compat` (inlined WASM), served locally from
  `node_modules` via the importmaps (CDN was flaky for the 2.2MB module).

## Enemy squads (`src/modules/ai/`)

`squad_director.ts` decides, `updateEnemies` carries it out. Pure code, no three.js, host only in co-op. `think(enemy, target)`
once per enemy per frame returns its `mind`; `update` once per frame runs one squad and finds one place at most.
- **Nobody knows where the player is unless they see, hear or are told** (`tactical_perception.ts`). `px/pz` in `updateEnemies` is
  what the enemy BELIEVES, `trueX/trueZ` is where the player is. Aim, walk and face with the first, measure hits with the second.
  Shots carry (`SHOT_HEARD`), running does a little. A squad with nothing to go on is told roughly, so a wave always ends.
  Relay rushes and blackouts are `informed`.
- **Roles** (`tactical_roles.ts`) last seconds and send people to a place (`cover_resolver.ts`: places are surveyed once, a row
  a frame, with a bit per side for cover). `takeStation` lays that over the type's own brain. `station()` is the peek and duck cycle.
- **Nobody falls back because they are hurt** (a standing rule). Health may not change where an enemy goes. Running when the Warden falls is something else, and stays.
- **Attacks take turns** (`attack_coordinator.ts`): ask `may(enemy, type)` before starting anything new, and wait a moment on a no.
- **When the Warden falls** (`warden_fall.ts`; stage one of making enemy decisions visible: a tell, one big act readable at 20 m without sound, then an opening).
  Everyone it was leading answers within half a second, `mind.shock`: a drone is `cut` (jerks, drifts, casts nothing), of the crew the nearest one shouts (`call`), one fires over
  your head (`wild`) and the rest run (`flee`, always away from you), zombies stop and lift their heads (`lift`), then all come at once (`rush`). `shake` deals it, `playShock` /
  `beginShock` in the game carry it out, guests get it in the snapshot (`sh`). Not in relay rushes or blackouts. Damage, health and top speed never change.
- **Decisions a player can see** (`squad_calls.ts`, `crew_characters.ts`; asked for as "smarter enemy fights"): about one every five seconds, each with a tell. `mind.acts` holds them,
  `act(enemy)` is the one now; `playAct` / `beginAct` / `moveDodge` in the game carry them out, guests get them in the snapshot (`ac`). None in relay rushes or blackouts (`quiet`).
  - Calls: sending one round (`flank`, then `go` and somebody's `cover` fire; `off` if he falls), you reloading in sight (`empty`), out of sight (`where`), the foreman shot (`rattled`).
    The arm goes straight up, then well out to the side he is sent (`call` in `crew_body.ts`): an arm that only pointed could not be told from aiming at 18 m.
  - Getting out of your aim: the crosshair held on one about .6 s. One per squad, then 4 to 6 s of peace, and a quick shot always beats it. Crew `step` or `dive` (the player's recorded roll),
    the Seraph `slip`, the Warden `guard`, only once its arms are free (`handsFull`), or nobody sees it. The Cherub and zombies do not care.
  - The six are characters: foreman orders, rigger goes round first, groundworker walks at you, welder fires long bursts and never dodges, sprayer is jumpy, carpenter fires single shots.
    They differ in choices, never in health, damage or shots a minute (tested). `enemy.trade`, `enemy.ranged` are set in `giveCharacter`.
  - Lines: `act-crew-more.py`; takes and `picks.json` are in `/mnt/project-files/audio/crew-takes/fight`. Look: `__rbTest.filmFace("foreman", [[.4, "order-80"]], { away: 5 })`, `spawnAt(type, x, z, trade)`.
- `enemy_morale.ts`: a dead Warden cuts its squad's link for 5.5 s. `player_habits.ts`: what the player is seen to do, fading. It may
  change where they go and when, never damage, accuracy or health.
- `navigation_recovery.ts`: steps for someone going nowhere. Nobody is moved by hand where a player could see.
- See it: `__rbAiDebug(true)` draws roles, beliefs, places and held attacks over the game; without an argument it only reports.
- `npm run test:enemies` covers this too. New game functions it needs go in `REAL` in `enemy-sim.cjs`.

## Hits, armour and deaths

- **One record per hit**: `applyEnemyHitFeedback` builds a `CombatImpact` (`modules/combat_impact.ts`) and the body, armour, sparks,
  sound and camera all read it. A gun's feel is `IMPACT_PROFILES`, a body's is `BODY_SPECS`. It never changes damage.
- A heavy round that does not break a drone still rocks it part of the way into the reel (`rocking` in `celestial_performance.ts`). Stability runs out under fire and `staggerEnemy` drops what they were casting. Guests send the weapon, region and direction with a hit.
- **Armour damage** (`armor_damage.ts`, shader in `drone_finish.ts`): up to 8 wounds per drone, in uniforms, plus wear by health
  stage. `armor_debris.ts` is one instanced draw. A drone taken from the pool must be `reset`.
- Drone deaths are `FALLS` in `storm_warden.ts`; `onDeath` reports 'core' and 'ground' for sound and effects.
- Sounds: `src/scripts/audio/build-armor.py`. The break must be known by ear alone.
- `npm run test:combat`. In `anim_lab.html`: wear, stage1 to stage4, deathLeft, deathBack, deathFlying. In game:
  `__rbTest.strikeEnemy(i, weapon, part, damage)` then `stepCombat(seconds)`.

## Enemy navigation

- Routes come from `modules/enemy_nav.ts`: a 1 m grid over the building AND the street, with one
  distance field per target shared by the whole pack. Never route on MAP cells: they are 4 m wide,
  miss crates between cell centres and end at the south exits.
- `enemyRouteTarget` gives the farthest point an enemy can walk straight to, `steerEnemyVelocity`
  turns the wanted velocity around whatever is a stride ahead, `tryMoveEnemy` moves with a wall
  slide, and `freeBlockedEnemy` walks out a body that ended up overlapping something.
- `ENEMY_WALK_RADIUS_MAX` must stay below `NAV_RADIUS`. New colliders are picked up by count.
- Zombies face where they walk, clones face the player while they can see them, drones always do.
- `npm run test:enemies` runs the real AI on the real map in Node (no browser, ~45 s), through
  `src/tests/helpers/enemy-sim.cjs`. Add AI helper functions you create to its `REAL` list, or
  they are silently stubbed.

## MAP Grid

`environment.js` defines a 34×41 character grid. Cell size = 4 world units.
- `#` = solid wall
- `.` = open floor
- `+` = doorway (open, but narrower than a full cell visually)

South wall (row 40) has three `++` exits into the exterior zone, matching the three interior room columns.

World origin: MAP center is approximately x=0, z=42. Player spawns near the center.

**World-to-map conversion:**
```js
mx = floor(x / CELL + MAP_W/2)   // x: -66 → 66 maps to mx: 0 → 33
my = floor(z / CELL + MAP_ANCHOR_H/2)  // z: -38 → 122 maps to my: 0 → 40
```

## Key Objects / Globals

| Name | Where | What |
|------|--------|------|
| `yaw` | game.js ~277 | Player root (rotates with mouse X, holds camera) |
| `pitch` | game.js | Child of yaw, rotates with mouse Y |
| `camera` | game.js ~270 | THREE.PerspectiveCamera, child of pitch |
| `weapon` | game.js | Current FP weapon viewmodel (child of camera) |
| `weaponAnim` | game.js | Spring-physics animation state for FP gun |
| `thirdPerson` | game.js | TP character rig, `.enabled` flag |
| `viewState.ads` | game.js | 0→1 ADS blend (used for FOV + gun pose) |
| `game.state` | game.js | `"idle"` / `"playing"` / `"transition"` / `"gameover"` |
| `game.wave` | game.js | Current wave number |
| `enemies[]` | game.js | Active enemy array |
| `currentGun` | game.js | `GUNS.RIFLE` / `GUNS.SHOTGUN` / `GUNS.SNIPER` |
| `gunState` | game.js | Live gun state (mag, ammo, cooldown, reloadTimer) |
| `cameraFX` | game.js | `{ shake, recoil, roll, targetFov }` spring values |
| `allGuns` | game.js | `{ rifle, shotgun, sniper }` gun states keyed by type |
| `player` | game.js | `{ hp, xp, speed, sprintSpeed, stamina, jumpVel, ... }` |

## Enemy System

`enemies[]` holds all live enemy objects. Drone enemies have:
- `mesh` — THREE.Group in scene
- `hp`, `maxHp` — health
- `hpBar` — overhead HP bar mesh
- `type` — enemy type definition from `ENEMY_TYPES`

**Enemy lifecycle:**
1. `getWaveEnemyCount(wave)` → how many this wave
2. `spawnEnemies(wave, options)` → async, places enemies from pool or creates new
3. `prepareEnemyForSpawn(enemy, x, z, wave)` → resets stats, positions enemy
4. `recycleEnemyToPool(enemy)` → removes from `enemies[]`, returns to pool
5. `pendingEnemyDeaths[]` → deferred kill processing queue (flush before wave transitions)

**Important:** Clear `pendingEnemyDeaths.length = 0` before `spawnEnemies()` on wave 1 restart, or stale death records corrupt kill counts.

**Angel hit volumes are bone-anchored** (Warden/Seraph/Cherub, `createDroneMesh`
angel branch). The rig is measured grounded at build time but hovers
`STORM_WARDEN_HOVER` rig units up in play, pitches, scatters its arms/head, and has
no legs — box-derived capsules sat under the body (phantom hits in the air below,
head shots sailing over). Each capsule is `{ bone, a, b, boneRadius, perpW }` in
bone space; `getEnemyShotDistance` resolves it through `bone.matrixWorld` and scales
the radius by the bone's LIVE smallest perpendicular stretch (`boneWorldScale`) —
never bake a scale at build time: the gameplay
pulse overwrites `mesh.scale` later. `getEnemyHitCenter` uses the chest
bone (`hitCenterBone`). Verify with `__rbTest.probeAngelHitboxes()` /
`src/tests/ai/angel-hitboxes.spec.cjs` (body coverage, no hits under the body,
visible head → "head").

**Hit feedback:** armour (angel) impacts emit `enemyArmorHit` /
`enemyArmorHeadshot` per pellet (capped at 4/shot) at the real entry point, along
the capsule surface normal, tinted `enemy.hitTint` (= type colour). The rig flares
its plates additively from `enemyRef.hitFlash` (`storm_warden.ts`
`ARMOR_FLASH_PEAK` — keep it low, the whole shell blooms). Damage numbers pop from
the hit point (`spawnDamageNumber` `options.point`).

## Weapon System

**Adding a new gun:**
1. Add to `GUNS` enum in `modules/gun_config.js`
2. Add spec to `GUN_SPECS` in `modules/gun_config.js`
3. Add geometry in `createWeaponViewModel(gunType)` (three_fps_game.js ~2587)
4. Add to `allGuns`, `gunUpgradeLevels`, `firstPersonWeaponCache` initialization

**Weapon models** are baked Blender GLBs (one material, one mesh per moving part): see
`docs/blender-weapons.md`. On-player size is `length` in `WEAPON_HAND_FITS`.

**FP gun animation pipeline (runs every frame ~line 10570):**
1. Reset: `weapon.gun.rotation.copy(weaponAnim.baseRot)` (always canonical `{0, π/2, 0}`)
2. Apply ADS pose blend (`aimPose` × `viewState.ads`)
3. Add bob/sway (only when moving)
4. Add recoil spring values
5. Add reload animation

**The hold is fitted in `modules/weapon_hand_fit.ts`** and checked by the "Weapon handling checks" workflow
(`.github/weapon-handling.config.cjs`, about a minute). The aim lean bends the spine only: never tilt
`thirdPerson.model` for aim, it slides the feet. For the pistol and Gemini, `relieveWrist` swings the elbow so a
wrist never folds past `WRIST_MAX`; it is off during a reload, where it would flip the arm.

**Aiming looks down the gun's own sights** (asked for: "greatly improve ADS looks for all weapons"). `cameraFX.sightT` moves the
camera from the shoulder to an eye point behind the third-person gun (`blendToSights`).
- `modules/weapon_sights.ts`: eye point per gun (`WEAPON_SIGHTS`, gun-local), and `fitSights`, which opens the baked models'
  closed lenses and adds the missing parts (pistol notch, LMG sight, DMR scope ring) when the GLB loads. Rebuild a gun's
  model and its cut boxes must be checked again.
- `rigTilt` keeps Euler angles. Never restore the root's quaternion: past 90 degrees of turn it comes back flipped and the body
  faces away from its own arms.
- At the sights (`BODY_HIDDEN_AT`) only the arms and gun are drawn (`splitArms`, `backGear`, head bone), and `tiltRig` turns them as one piece
  past the body's 7 degree elevation limit. Pose code must run on the untilted rig (`untiltRig`).
- `modules/weapon_ads.ts` draws only what is lit or etched in the glass, exactly where the shot goes. The sniper is a full scope overlay.
- `uAim` in the grade pass softens the edges. Settings → Gameplay → "When you aim" keeps the old over-the-shoulder view
  (`AIM_PROFILES[gun].view` is that framing). The flamethrower always uses it.
- **Upgraded guns are engraved, never tinted** (`modules/weapon_upgrade.ts`; the whole-gun recolour hid the detail and was hated).
  Copper, silver, then gold inlays in the gun's own shader: rings on the barrel and marks where the aiming eye looks, one per
  level, and a line on each flank. `PLACES` keeps them off the printed names, ports and vents. See one with
  `__rbTest.setGunLevel(5)`. WebGPU shows the plain gun.
  - The same shader brightens the baked steel (`STEEL_LIFT`): it was as dark as the plastic, so every gun read as one black lump. Plastic and brass are left alone.
- **Recoil per gun** is `modules/recoil_feel.ts`: the climb is real aim, and what the player pulls down by hand is not returned twice.
- To step it without real time: `__rbTest.pauseForAnimationReview()`, `fireForTest()`, `tickHandlingForTest()`.

## Reload staging (third-person)

The reload reads as a real mag change: the **left (support) hand cradles the gun**
while the **right hand carries a fresh clip into the mag well**. In
`updateThirdPersonWeaponPose` the grip anchor biases from the two-hand centre to
the left hand during reload (so the gun no longer drags toward the right hand as
it pulls away), and `updateThirdPersonReloadClip` shows a detached clip (cloned
from the gun's own `mag`) travelling from the right-hand bone into the seated
mag-well world position, hiding the gun's own mag mid-transit and restoring it on
seat. Timing is keyed off `reloadT` so it stays in lock-step with the character's
reload animation clip. Diagnose with `window.__rbReload()` (hand/gun/clip world
positions + visibility). Note: the TP rig/weapon only exists once the character
model finishes loading (~3 s) — it's absent very early in a session.

## Character animation (player, clones, zombies) — read before touching clips

- **Blending is weight-normalised** (`modules/anim_blend.ts` `createBlendLayer`).
  Never use `action.fadeIn/fadeOut` for a state change: it restarts the incoming
  clip at weight 0, the layer sums to < 1 for a few frames, and three's
  PropertyMixer fills the gap with the bind pose (Mixamo T-pose arms/knees pop).
  `setThirdPersonAction` / `setHumanoidEnemyAction` / zombie `fadeTo` all go
  through a layer; an action still in the stack keeps its phase when re-targeted,
  and looping locomotion adopts the outgoing stride phase (`sync`). The player's
  carry / arm-swing / reload-leg layers derive their weights from the base layer
  in `stepThirdPersonMixer`, so upper and lower body both sum to 1. Humanoid
  ghosts wrap `mixer.update` so every call site steps the layer.
- **Feet are grounded** (`modules/anim_grounding.ts`). The in-place strip drops the
  hips translation, which left the pelvis at T-pose height: idle hovered 4.5 cm and
  runs never put a foot within ~10 cm of the floor. `groundClip` re-adds a hips
  track in bone space (source pelvis bob + a correction measured on the rig; jumps
  per-sample at ground contact). Death/fallenIdle/grabPistol and zombie
  death/crawl keep their own hips handling (`TP_UNGROUNDED`).
- **Stride speed is measured, not assumed** (`measureGait`): the planted foot's
  slide in an in-place clip is the clip's ground speed at this rig's scale
  (player: strafe 1.1, walk-back 0.76, rifle run 2.75, sprint 6.9 m/s).
  `tpLocoRate` = real speed / clip speed, capped at 4.2 steps/s (`TP_MAX_STEPS_PER_SEC` — a real run tops out ~4; the old 6.5 cap read as scrambling legs); `tpPickBySpeed`
  picks the best-fitting clip per direction (foot slide + distance from 1× rate;
  at 3.5/7.56 m/s: jog → rifle run 1.27×, sprint → sprint clip 1.1× for BOTH
  rifle and pistol, strafe → strafe 2.2×, backpedal → run-back 1.2×; pistol strafe
  → sidestep sprint clip 0.5×) and `tpLocoSign` plays a clip in reverse when
  the body moves against its measured direction ("Strafe" steps LEFT, "Pistol
  Strafe" RIGHT). Locomotion follows **ground velocity**, not keys: walls stop the
  legs, released keys coast.
- **Jumps** enter at lift-off (`analyzeJumpClip` reads the source hips height),
  warp their air span onto `jumpAirTime()`, latch the clip at take-off, and play
  the authored landing while fading out. Walk-offs enter at the apex pose.
- **Turning on the spot** (`modules/turn_in_place.ts`, player and co-op teammates): the feet stay planted while the aim swings, then
  step round one at a time, and the hips follow. The hip turn is taken out again up the spine, so the gun never moves. It is laid on
  after the mixer and must come off before it (`restore`, called in `clearThirdPersonAimOffsets`). Numbers are in `TURN`; test with
  `npm run test:turning`. Film it with `reviewAnimation("player", "idle", { seconds: 2, count: 18, turn: 2.6, look: [[0, 0], [.8, 1.6]] })`.
- **Every base-layer clip needs a hips position track** (reported: strafing sank the player through the floor). The composed strafe and
  backpedal clips had none, so when the mixer let go of the pelvis it put back a height saved earlier, often a crouch's. Ground any new
  composed clip with `groundClip`; `__rbAnim(true)` shows `hipsTrack` per clip.
- Diagnose with `window.__rbAnim()` (live stack, weights, rates, gait table) and
  `window.__rbAnim(true)` (per-clip foot clearance; every clip should read ~0).
  Zombies: `userData.zombieAnim._diag()`, `window.__rbZombieGround`.
  Unit test: `src/tests/anim-blend.test.cjs`.

## Enemy bodies and performances

See any of it without booting the game in `src/anim_lab.html` (`src/tests/static-server.cjs`, :8000). A move
cannot be judged from one still: film it as a strip.
- **The drones are animated in Blender** (asked for: "the animation work needs to be done on blender"). `choreography/drone_moves.py` holds 68 moves
  as poses, `drones.py` builds the rigs, writes `Drone-Motion.blend` and `assets/models/drones/motion.json.gz` (15 s; see `choreography/README.md`).
  Never add a pose in the code: change the move and export again. `modules/drone_motion.ts` plays the file, `modules/celestial_performance.ts` picks
  the move (flight blend, then one action on top) and adds only what depends on the fight, by springs: hits, braking, looking, damage.
  `putPose` in `storm_warden.ts` lays both on the bones. Shoulder armour, waist rings, skirt plates and claw fingers are bones too.
  - Whoever shows a drone must `await loadDroneMotion()`, imported from `storm_warden` (one copy of the bank). Without the file the arms hang at rest.
  - In a move's keys a hand part left out keeps its last place; `X` lands on that frame, `K` lets each part arrive in its own time.
  - Shared by the intro's Wardens. Rigs face +z; no legs. The Seraph never turns right round (reported as a bug).
- **The drones' surfaces** (`modules/drone_finish.ts`): no unwrapped textures. `measurePlate` measures every part when a suit is
  built (distance to hard edges, rounded normals, metres along the plate, cover), and the shader draws rims, wear, engraving and
  dirt on that. Colours and character per drone are `FINISHES`; `applyAngelDroneVariant` must not recolour the plates. Judge it in the game:
  the lab is much brighter, and near-black or fully metallic plates vanish in play (`PLATE_FILL`). Scratch sheet: `bake-drone-plate.py`.
- **The zombies are animated in Blender from recordings of real people** (players: "corny and not scary enough", "the same animations over and over").
  `choreography/zombie_moves.py` is every move: which recording it stands on (a zombie, a gorilla, a bear, someone stumbling), then keys over it. `zombies.py`
  writes `Zombie-Motion.blend` and `assets/zombies/motion.json.gz` (seconds to run; see `choreography/README.md`). Never pose a zombie in code.
  - One new move: `zombies.py <clips> --only lift` remakes just that one in seconds and leaves the others untouched.
  - No hand may go through the body (reported in the frenzy): `zombie_touch.py` measures it on the skin and corrects it on every run. Check a new move with it.
  - `modules/zombie_motion.ts` reads the file and holds `STRAINS`: five ways of being a zombie (sprinter, reacher, stooper, scuttler on all fours,
    brute), each with its own run, walk, idle, blows, leap, rise and pace, dealt like cards. A new strain needs its own `chase` and `blows`; paces average 1.
  - What scares: the head stays on you while the body breaks up under it (`gaze`), dead arms with real weight (`limpR`), stillness and then too much speed.
    Never both arms held out in front.
  - Blows: `updateZombieStrike` in the game keeps the clock (`enemy.strike`), carries the body in and hits at the seconds in the file (`hits`), only if you
    are still within reach. Damage a second is about the same for every blow. The leap picks its landing as the feet leave the ground.
  - **Weight is simulated** (asked for: "an addition of physics to the animations for realistic movement and weight from gravity"; the trial was approved: "yes this is it!!").
    Every zombie blow, bite and leap and every drone attack runs through `choreography/weight.py` (MuJoCo) when the file is built. The keys are what the body wants, the file is what a body
    with mass managed. Rake, chop, backhand and slam have a second ending `<blow>Miss` for when nobody is there; `missed()` in `zombie_character.ts` switches. Nothing is simulated in play.
  - **Keep the arms the recorded person had** (the wild swings, with arms invented over a recording, "whole animation" had to be redone). They are now a man fighting off a wasp (76_05), only thrown
    further out. The simulation once let the leap sink until its knees were .3 m under the floor: `air` keeps the legs with the hips in flight, `KNEE` stops the sinking. Look at the last pose of a blow too, it is held.
  - **Every blow is animated against the player's body, never alone** (reported: "the zombie go through the player / wrong placement of hands and the mouth is not even biting the player /
    the zombie hands can do 360 movements"; they had been animated in an empty scene and code slid the hands on). `held-player.npz` is the player's real skin (`held_player.py`; make it
    again when the player's model or rifle hold changes). `zombies.py` measures against it: how near a zombie may stand (`zombie_room.py`, `room` in the file), and `hits` are the seconds a claw really touches.
  - **Joints have limits** (`zombie_joints.py`, every move, every run): wrist, forearm turn, elbow. A new move goes through it by itself; `zombie-joints.test.cjs` fails on a folded wrist or a forearm that spins.
  - **A zombie takes hold of you** (asked for: "that the zombie actually holds the player"): `latch` (standing), `pounce` (the leap) and `climb` (off the ground). `zombie_holds.py` says what each hand and
    the teeth are pinned to and when, `contact.py` solves the whole body against the player's skin (a minute each, kept in `held-moves.npz`; run it, then `zombies.py`). It hangs on your left, past the gun:
    one arm round the backpack, a hand on the upper arm, teeth in the bare side of the neck. The file carries its path round you and the grips (`hold`).
    - `modules/zombie_hold.ts` has the path, seconds and rules; `updateZombieStrike` decides at `hold.from`, `updateHeld` keeps it on the path as you move and turn, `grasp` in `zombie_body.ts` only corrects
      the last centimetres. Never let code carry a hand further: change the hold in Blender's scripts.
    - It only grabs from your front and left; from your right it claws. Held, you walk at a third, turn slower, cannot sprint, jump or crouch, can still shoot. A roll slips out; a third of its health in
      bullets gets it off (`letGo`). There is no knife: it was removed on request, do not bring it back. One at a time, then 3 s of peace (`grabRest`). Nobody there: the `...Miss` ending. The player's own answer is `held_clip.ts`
      (`bake-held-clip.py`); keep the chest from turning, or the rifle leaves the shoulder.
  - The scuttler attacks from all fours (asked for): `lowClaw`, `lowClawLeft`, `climb`. It never stands up to swing. The leap is a flat dive with the face first and the arms open;
    knees up and an upright body looked like hopscotch and was laughed at. Their bar for every zombie move: **does this look scary?** Judge it from the player's own camera too.
  - See any of it in the game: `__rbTest.attackWith(0, "climb", 3)` (zombie, move, strain) paused, then `stepCombat` and `tickMovesForTest` in turn, `held()`. Test: `zombie-hold.test.cjs`.
  - The frenzy is five claws in a second with the whole body in each (asked for: "still needs frenzy"). Do not slow it down again.
  - `modules/zombie_body.ts` adds only what depends on the moment: looking at you, hip weight, leg IK, hits, stumbles. Shots push the
    body from where they landed (`applyEnemyHitFeedback` writes `hitSerial`, `hitDirX/Z`, `hitPower`, `hitHigh`), and the fall is picked by the last hit.
  - Co-op guests get the strain and the blow (`zs`, `zb`). Lab: `run:scuttler`, `walk:`, `idle:`, `fight:` per strain, `blow:hammer`, `once:riseFront`. Roots of zombies and clones face -z.
  - Their surface is `deadSkin` (`zombie_assets.ts`): no metal, dull grey skin, wet wounds, cloth shorts. The model came with one plastic shine for everything.
- **Clones are a site crew** (`modules/site_crew.ts`, `assets/models/crew/`): six workers, each with a height,
  build, clothes and kit, dealt from a shuffled deck. `fitClip` turns the player's clips to their skeleton.
  They are GENERATED by `src/scripts/build-site-crew.py` (`--only welder` for one), then packed with
  `pack-weapons.mjs`; never hand-edit the GLBs. Nobody may wear the player's white helmet or orange vest.
  Hit volumes scale by height and girth. Review one in-game with `reviewAnimation("Cloned Ghost:welder", state)`.
- **The player** (asked for: "improve on the player model's lack of realism"; `assets/Pete.glb`): `bake-player.py` paints the skin, clothes, tape and hat, and
  `dress-player.mjs` puts them in (then `build-faces.py player` if the shape changed). ROUGHNESS is the alpha of the colour picture. The finish per cloth is `workwear` in
  `environment.js`. The hat is yellow, the hair shows, the scan's beard is cut away (nothing in the story speaks of one). `rimGain` keeps the night edge weak on the player.
  - The backpack, grip and straps are `player-pack.glb` (`dump-player.mjs`, then `build-player-pack.py`). The straps follow the vest (`fitPackStraps`).
- **The player's clothes fold as they move** (asked for: "the player's clothes don't fold realistic when moving"; the creases were only painted). Trousers, sleeves and vest are
  simulated as cloth in Blender while a joint bends (`src/scripts/player_folds/build.py`, 20 min) and kept as two shapes per garment in `assets/models/player-folds.bin.gz`:
  bent knee and lifted thigh, bent elbow and lowered arm, bent back and turned waist. Drawn after footage of a person climbing steps: a fan behind the knee, a smooth kneecap, a bunch at
  the hip, a stack over the boot. **Rebuild when Pete.glb changes** (`npm run test:folds` fails until then; in the game the clothes just stay stiff).
  - `modules/cloth_folds.ts` reads the joints each frame, lets the folds follow a little late, and swings loose cloth. The shader half is `letFold` in `environment.js`: vertex data only,
    because the body materials have no room for another picture. It also cuts the clothes into four times the triangles, so anything that searches the vest uses `geometry.userData.first`.
  - What lies on the vest (the straps) must wear the vest's folds too: `foldAlong`. The vest may hardly sink in, or the shirt shows through.
  - WebGPU, the clones, the story scenes and the recorded films do not have it.
- **Real cloth** (`REAL` in `build-site-crew.py`, all six workers; the foreman was the approved sample): shirt, trousers and what goes over them are simulated in Blender
  (`cloth_folds.py`) instead of the sine `folds`, painted with the `*_real` functions, and the red channel of the roughness map says what each
  texel wears so `wearThread` in `site_crew.ts` can add thread close up. Muted, worn colours; the hex dome and the glow stay, they are the show's set.
  - The painted creases were far too dark ("camouflage"): keep them faint in the script; `wearThread` only adds thread, and fades it before it turns to moire.
- **The crew up close** (asked for: "better characters up close"): hats with a brim and a worn shell, six different faces (`reshape`, `skin`, `beard`, `iris` in `CREW`), beards and hair as cards
  (`grow_hair`, `paint_strands`), gloves per trade. Cells on the right half of the sheet must not reach the left sleeve (it begins at .312 down), or holes open under the arm.
  After a rebuild of the groundworker carry his face over from the old GLB: `python3 src/scripts/face/carry-face.py <old.glb> groundworker`, then `npm run test:faces`. `CREW_OUT` builds elsewhere.
- **Living skin** is `skinGLSL` in `environment.js` (pores that fade by about two metres, red light at the shadow's edge), shared by the player, the crew (roughness red under .2 means bare skin) and the
  zombies (`deadSkin`, with wet patches). None of it on Very low.
- **The drones' heads** are sculpted in `modules/drone_head.ts`, one face each: Warden a knight, Seraph a blade, Cherub a porcelain child. `userData.round` on a part tells `measurePlate` how far
  faces may turn and still be one curved surface; .1 means moulded, nothing in it chips.
- **The crew's acting** (`modules/crew_body.ts`) sits on the player's clips the way `zombie_body.ts` sits on the zombie's:
  kneeling to fire (`enemy.kneels`), spotting you, recoil, flinches, reloads, a trade's habits on patrol. Order each frame:
  `restore` → mixer → `save` → `update` → weapon fit → `hands`. While `body.free`, the weapon fit leaves the left hand
  alone. A reload also stops him shooting (`rangedCooldown`). Co-op guests run the same `updateClonedGhostVisual`.
- **Faces** (`modules/face.ts`, `docs/faces.md`): the player and the groundworker, as a test. Real recordings drive 23 shapes stored in their GLBs. After
  rebuilding either model run `src/scripts/face/build-faces.py player|groundworker` again; `npm run test:faces` checks. Film one with `__rbTest.filmFace(...)`.
  - In the game's cutscenes `modules/player_acting.ts` says what the player's face does (then record the film again). In the story scenes actors' performances
    are solved onto the people (`story_acting.ts`, `story_takes.ts`): a new or changed line needs one mood letter per subtitle in `MOODS`.
- **Joint maths is shared** in `modules/body_rig.ts` (turn, two-joint reach, springs, pose keeper). Use it for a new body.
- **Entrances**: `enemy.enters` (set in `spawnEnemies`, never on wave one, which the intro cuts to) makes a zombie get up
  off the ground, a drone drop in, a clone rise from a knee. The body clears the flag.
- **The intro's Wardens** pass `staged: true`, which turns reactions and habits off.
- **Hit areas of zombies and clones run between joints** (`JOINT_AREAS`, `followBones`), so they kneel, leap and lie down
  with the body. The radii are still the measured ones.
- Film a clone in the `?test=1` game: `reviewAnimation("Cloned Ghost:welder", "reload", { seconds: 1.7, count: 12, turn: -.8 })`;
  states also: kneel, burst, spot, hit, patrol, deathBack, deathKnees, or a habit's name.
- **Deaths play out** (`keepFalling`, `finishDeathVisual`): the body sinks only in its last 0.7 s, and one still
  falling when a wave ends is not reused. Co-op guests play the fall too (`removeCoopProxy`).

## Player movement physics

- **Human-scaled speeds** for a 1.65 m operator in kit: jog `player.speed` 3.5 m/s,
  sprint `player.sprintSpeed` 7.56 m/s (6.3 made 1.2x faster on request; clones keep their own 1.8x sprint).
  `backpedalMul` 0.75 (2.6 m/s) and `strafeMul` 0.9 (3.15 m/s) scale the top speed
  by input direction, and there is **no sprinting backwards**. Ctrl+J boost and the
  animation-review hook read `PLAYER_BASE`, never literals.
- **Enemy speeds**: the three angel drones are deliberately slow drifting
  hunters — Siege Drone 2.4, Blink Seraph 1.7 (its blink covers distance),
  Null Cherub 1.9 — and `ANGEL_MAX_DRIFT_MUL` caps their summed
  advance+strafe+orbit+zigzag velocity at that speed (the vector sum used to
  drift them at ~1.4×). Cloned Ghost 3.0 (sprints ≈ 5.4), Zombie 3.2 (charges
  ×1.28 ≈ 4.1 — faster than a jog, slower than a sprint). Wave scaling (+2.2 %/wave, cap +45 %) is
  unchanged. The values live in `ENEMY_TYPES`, `sjm.js` `ghostSpeed`, and the dev
  engine `DEFAULTS` — change all three together. `window.__rbEnemySpeeds()`
  reports configured vs measured speed per live enemy.
- Jump: `JUMP_GRAVITY` 17.5 m/s² (~1.8 g), launch capped by `jumpLaunchVelocity()`
  so the apex is exactly `MAX_JUMP_OFFSET` (1.12 m, measured from the take-off
  surface) — the old launch overshot the cap and hung against it. Trapezoid
  integration (frame-rate independent); hitting the cap zeroes upward speed.
- `airborne` is `!player.grounded` — standing on a crate is grounded.
- A blocked axis zeroes that velocity component (no running in place against
  walls, no stored knockback). pvpDead / cutscene zero the momentum.
- **Dodge roll, slide, crouch** (`modules/body_moves.ts`; keys chosen by the user): Shift + Space with A, D or S rolls (straight ahead
  stays the sprint jump), holding C crouches, and pressing it at a sprint (Shift) slides first (plain C was asked for: "why can't crouch when i press c?"). Nothing hurts in the
  first half of a roll (`moves.safe`); no firing or aiming in it. Slide and crouch keep the gun on the aim. Enemies aim lower at a low player.
  - The camera drops with the body and pulls back (`moveBack`), or the player never sees the move. A roll pressed too early waits (`rollWaits`).
  - The roll is a recorded person (CMU 127_23); slide and crouch are clips of the Universal Animation Library (Quaternius, CC0). All fitted by
    `src/scripts/fit-body-moves.py` into `body_moves_clip.ts`: never pose them by hand. The first slide was the end of a roll and was rejected:
    a slide needs hips on the floor, the body lying back (`LIE`) and one leg out, and the arms brought down so the gun stays on the aim.
    In a slide the running clip stops (its shoulder swing showed), the chest squares up, `DEEP` stops the clip's dip, and `HOLD` (`RELOAD` while reloading)
    keeps the gun in front of it. The user checks moves at half speed: a gun in the vest shows.
  - **Slides to the left and right are animated in Blender** (`src/scripts/animate-side-slides.py` into `side_slide_clip.ts`; "i have never seen body
    anatomy bent like that", "use blender!"): down on the hip, feet first, the chest propped up over it. `slide()` blends them with the forward one by
    heading. Never turn the hips to the way the body goes under a chest that stays on the aim: that was 114 degrees at the waist. Crouch-walking shares
    the turn between back and legs (`TWIST`, `SWING`), and goes left in reverse. `plant()` keeps the feet out of the floor; the drop takes .28 s, as a fall does.
  - `legs()` goes on after the mixer and before the arms, `roll()` after the gun; `clearThirdPersonAimOffsets` takes them off in reverse order.
  - `npm run test:moves`; film it paused with `__rbTest.tickMovesForTest(["ShiftLeft","KeyD","Space"])` and `photographBody`.
- **All camera motion is in `updateCameraFX`**, tuned by `CAMERA_FEEL` (`__rbCamera()`).
  One head bob, phased on the body's footfalls (`thirdPerson.strideCycle`), moves the camera only:
  never add a second bob, and never rotate the view for locomotion (the crosshair must stay put).
  Step-ups and landings are eased there; the third-person boom pulls in at once and eases out.
- **Weight** (`trail*`): the camera keeps its old speed for a moment on starts, stops, turns and jumps. It moves; the aim never lags.
  Sprint sits lower and further back, looking up comes closer, X changes shoulder (`cameraFX.side`), and `BOOM_WHISKERS` plus a
  look-ahead ease the boom in before a wall. Test: `node --test src/tests/movement-camera.test.mjs`.
- **Looking back** (hold V): `updateLookBack` / `swingLookBack` turn the whole boom about the player, past the shoulder it is on,
  so the player stays in the picture with what follows them behind. The aim does not turn with it: anything that shoots, hits or points an arm
  asks `aimEye` / `getAimCursorDirectionWorld`, never the camera. Firing or aiming brings the view home.
- **Moving an action to another default key** needs a new `KEY_LAYOUT` and a step in `savedKeybindings` (`modules/settings.ts`), or saved keys end
  up on the wrong action. Test: `node --test src/tests/keybindings.test.mjs`.
- Clones hop on a real parabola under the same gravity (`CLONE_HOP_HEIGHT`).

## View Mode (third-person only)

First-person is **removed**: `const THIRD_PERSON_ONLY = true` (~line 675) forces
the over-shoulder camera always on. It makes `setThirdPersonEnabled` ignore
`false`, `toggleThirdPersonView` a no-op, `shouldUseFirstPersonAdsView()` return
`false` (ADS stays in TP), and `thirdPerson.enabled` default `true`. The FP
viewmodel/body is never shown (also saves its per-frame work). Set the flag
`false` to restore switchable FP/TP. Diagnose with `window.__rbView()`.

## Particle FX (`modules/particle_fx.ts`)

All particle effects run through **one pooled GPU system costing exactly two draw
calls**, replacing the old pool that allocated a `THREE.Mesh` per particle and so
capped the whole game at 36 particles (36 draws).

- **Two permanent layers** (instanced quads on WebGL, sorted far to near; `THREE.Points`
  on WebGPU) added to the scene at boot and never
  toggled: `particleFX:add` (additive — sparks, embers, energy, flash) and
  `particleFX:alpha` (smoke, dust, blood, debris). Particles live in flat SoA
  typed arrays, packed into one interleaved instance buffer per layer each frame.
- **Vocabulary:** `PRESETS` (spark, flash, ember, dust, smoke, debris, bloodMist,
  blood, energy, energyCore) compose into `EFFECTS` (`bulletWall`, `bulletFlesh`,
  `bulletMetal`, `headshot`, `enemyDeath`, `energyImpact`, `explosion`).
  Each preset animates size, colour, alpha and falloff hardness over life, with
  gravity, drag and floor bounce.
- **Call sites:** `spawnImpactParticles(pos, normal, strength, kind)` — the old
  signature still works; the third argument is now a *strength* multiplier (call
  sites always passed fractional values anyway) and the fourth picks the effect.
- **No lights, ever.** Bursts fake their flash with a bright additive `flash`
  particle. See the light-count invariant below — that is why enemy/impact
  lights do not exist.
- **Backend split:** WebGL gets the GLSL point-sprite `ShaderMaterial`; WebGPU
  (mobile default) gets a `PointsMaterial` fallback, because three r166's WebGPU
  backend cannot compile a ShaderMaterial (`sanitizeWebGPUMaterials` strips
  them). Do NOT add `<tonemapping_pars_fragment>` / `<colorspace_pars_fragment>`
  to the shader — three already injects both into every ShaderMaterial prefix and
  re-including them is a "function already has a body" link error.
- **Ageing uses real `dt`; only motion integration uses a clamped step.** Ageing
  on the clamped step made a slow frame hold particles alive proportionally
  longer, so heavy overdraw sustained itself instead of draining.
- **Diagnostics:** `window.__rbParticles()` (live/capacity + per-layer state) and
  `window.__rbFx(kind, distance)` to fire an effect in front of the camera for
  tuning. Test: `src/tests/audio/particles.spec.cjs`.
- **Testing note:** particles age in *game* time and headless Chrome runs this
  scene at ~2.5 fps, so never assert "drained" after a fixed `waitForTimeout` —
  poll with `waitForFunction`.

## Sound

Plain Web Audio, no library. Five files, each with one job:
- **`modules/sound_bank.ts`** — the manifest. Every sound is `assets/audio/bank/<name>[_take].ogg`;
  `GUN_VOICES` gives each gun its echo class, brass, hand action and reload foley. The files are
  levelled at build time, so **the volumes in the code are the mix**.
- **`modules/audio_engine.ts`** (`audio`) — `play(name, {at, volume, rate, delay, loop, bus, gap,
  priority, near, room})`. Buses `weapons|voices|world|cinema|ui|music` → duck gains → muffle filter
  (near death, concussion) → glue compressor → limiter. `at` makes it 3D (HRTF, air absorption, wall
  occlusion). One reverb send crossfades hall ↔ street with `indoors`. A missing file is silence.
  - **It must cost less than real time, or the browser goes silent** (it did in big fights). Every sound is a finished file:
    never synthesise one in play (no oscillators, no buffers filled in code). Never glide a panner or the listener with
    `setTargetAtTime`: that alone was a third of the cost. `BUDGET` caps the crowd apart from the player's sounds.
  - `keepAlive` compares the audio clock with the wall clock, thins the crowd when it lags, and rebuilds a poisoned or closed mixer.
    `__rbAudio()` shows `strain`, `crowd` and `rebuilds`. Test: `npm run test:crowd-sound`.
- **`modules/music_director.ts`** (`audio.music`) — combat score in synced layers mixed by
  `fightIntensity()`, separate blackout and menu music, stingers, and cutscene cues. Each wave is a
  chapter (`CHAPTERS` in `build-score.py`: its own tempo, harmony, machine) with files
  `w<n>_bed|song|drive|peak`; wave 10 is `w10_song` over the `dark_*` stems, then it starts again.
  `setScene(scene, wave)` swaps chapters on a four-bar line, loads them on demand and drops old ones.
  With nobody near, only a low bed plays, so the ambience is heard.
- **`modules/ambience.ts`** — the place by itself: loops mixed by zone, wind gusts, weather and night
  (`window.__rbWeather`, or a sky per wave without it), and `HAPPENINGS`, single sounds in real
  places (crane, scaffold, hoist, trains, dogs; a mop bucket in the dark). Juno sings behind the brown
  door on Union Street. Diagnose with `window.__rbAmbience()`.
- **`three_fps_game.ts` "Sound" section** — what each event plays. `updateSoundscape` (every frame:
  listener, ambience, heartbeat, score) and `updateEnemySounds` (10 Hz: hover loops, footfalls,
  voices, read off enemy state so co-op guests hear them too).

**The game's cutscenes play as recorded films** (`modules/recorded_films.ts`, `assets/films/`; asked for: "recorded in 4k so it doesn't chew
performance"). Only the picture is recorded: sound, bars and fades run live on top, the cutscene code still runs underneath undrawn, and the last
shot into the wave is live. 4K, 1080p or 720p by graphics level and screen; a missing film is simply drawn live.
- **A run plays exactly what the F9 list plays** (reported: wave 20 did not). One film per wave for everybody, whatever they carry. Every way into a
  blackout (played, loaded, jumped to) goes through `films.ready`, which waits and takes the small copy if the big one is late. 
- Changed a cutscene, or the map, weather or characters in one? Record it again: `node src/scripts/record-films.cjs cue_blackout_40` (needs a real
  graphics chip and ffmpeg). Its length also stands in `FILM_SECONDS`. Test: `npm run test:films`. The story scenes are not recorded.

Rules:
- **Game cutscenes cannot be skipped** (asked for, a standing rule): the arrival and the blackout films play to the end whatever is pressed. No
  skip key, hint or setting. Esc or leaving the window (`filmHolds`, `pauseAfterFilm`) pauses the game only once the player has the controls, because
  a pause used to end the film. Only story scenes (`juno.ts`) can be skipped, with Esc. `__rbTest.skipCutscene()` is for tests.
- **The intro (27.1 s) and blackout (17.5 s) cutscenes are paced slowly on request**: `INTRO_DUR_*` (also in
  `dev_engine.ts`) and `BLACKOUT_CUT`. Their look is liked; do not change it.
- **Intro shot L** (after the grid map, `INTRO_DUR_L`): one documentary-style take over the building site, panning to the
  street, where `modules/tron_spawn.ts` puts the two Wardens on the crossing (`INTRO_REZ`). Its strike and flash times are
  shared by three files: `tron_spawn.ts`, `cine_rez` in `build-sfx.py` and `CUTS["intro"]` in `build-score.py`.
- **The intro ends on the real wave.** Shot C2 stops the two actors on the live wave-one enemies' spots behind the
  Pack-a-Punch, and the real ones are swapped in off camera at `INTRO_T_ZOOM`. Never stage them anywhere else after that.
- **The angels have no legs.** Wardens float and glide: no footfalls, no ground shake, no drum on a walking beat, in
  the intro or anywhere else (`poseIntroChoir`, `cine_hover`, the brass in `cue_intro`).
- **The intro's sound holds back, and nobody sings in it** (both asked for: the first version was called corny). No risers,
  braams, cymbal swells, zaps or interface sounds, and never a hit on a cut. Music and effects take turns: the strikes and
  the column fall in near silence, there is one blow on the landing and one at the end. Effects are what you would hear
  standing there (mains hum, wind, an arc, weight, cloth), built in `arrival` in `build-sfx.py`.
- **Cutscene cues are cut to the shots.** `cue_intro` / `cue_blackout` are composed against `CUTS` in
  `src/scripts/audio/build-score.py`. Move a cut in the game and you must move it there and rebuild.
  `introSpots()` / `blackoutSpots()` hold the sound effects, on the cutscene clock.
- **Nobody sings while you play** (asked for): no voice, choir or sampled vowel in any wave, stinger, blackout, ability or
  cutscene, on the loading screen or in the menu, and the story scenes have no voices either. Juno's voice is heard only at the brown door on Union Street, where it stops for good after wave 33. In the score her tune is
  an instrument: `glow` (the soft synth lead), flute, horns.
- **The score has two signatures; keep both in anything new.** The song: Juno's tune (`JUNO` in `build-score.py`, first
  notes D F A B). It breaks off before its last bar everywhere except wave 9, `sting_grid`, the last message (`story_message`) and the way home (`story_home`). The number: eleven eighths to
  the bar, 3+3+3+2, everywhere but cutscenes, stingers, the menu and the blackout. Around them: struck and bowed scaffolding, site percussion, Tron
  synths, orchestra. Do not go back to four-four epic-trailer chords: that was called generic.
- **The menu and loading screen play one lofi track** (asked for: "ambience, lofi, mixed with the melody"; `menu` in `build-score.py`): four in the bar at 75,
  swung, on a worn tape. Instruments only: ambient sounds (waves, wind, crackle) were removed on request, in the track and from `ambience.ts`. Juno's tune goes round five times (felt piano, electric piano, flute, piano by heart,
  soft synth), a different way each time, and never finishes. No drums the first time round: that is what plays while the game loads.
- **The blackout is French house** ("a proper daft punk treatment" was asked for; original music, never samples or a known
  tune), synthesizers only, and the one wave in four-four (123 to the minute): `dark_base` (disco loop in a sweeping
  filter, 16 bars), `dark_drive` (kick on every beat, claps, funk bass, 48 bars), `w10_song` (six sections of eight:
  distorted riff, talk box, solo, breakdown, drop, everybody). `talk_box` is a machine with vowels, not a singer: no words,
  breath or vibrato. Every stem ducks under the same kick, so they must keep the same length of beat.
- **Where she does sing, she sings real words** (`LYRIC` in `singer.py`, one line per two-bar phrase) or one held vowel, never
  filler syllables or a hummed "mm": players heard "ma ma my can mime". `singer.py` has the three commands; `sing-takes.py`
  checks every line with a speech recogniser. Never stretch spoken syllables onto notes. The last line's words stay out of
  the game.
- **The melody must keep changing.** Each chapter's song and drive are four 8-bar sections (stated, answered,
  taken apart, brought home) and each wave treats Juno's tune differently (riff, jig, canon, half speed...). Lines are
  phrased by `phrased()`, never flat on the grid; backing stems step aside in the middle (`carve`). Keep the song
  stem louder than any one backing stem.
- **Enemies must be heard from across the building**: pass `carry: true` for anything an enemy does.
  `updateEnemySounds` / `updateDroneSounds` read the enemy's own state (wind-up, phase-out, channel,
  barrage, lift), so add new ability sounds there, not at the host-only attack code. Strikes on the
  ground are the exception (`sfxStrikeMark`, `sfxSkyStrike`; guests get them in `applyCoopFx`).
- **The player's steps are played off the legs** (reported: "the running sfx don't match the player's legs, especially with the perk"):
  `modules/footfalls.ts` measures where each foot lands in every clip and `updateFootsteps` plays the step as it does, crouching too. Never
  count distance. The speed perk also quickens the legs' top speed a little (`tpMaxRate`). Test: `npm run test:footsteps`.
- Puddles: `RoomBreachEnvironment.wetnessAt(x, z)` reads the floor map; over .4 is the `water` surface.
- **Bullet impacts**: `getImpactSurface` (surface_impacts.ts) says what was hit, `sfxImpact` plays that
  material's `hit_<surface>` with the travel delay that lifts it out from under the gunshot, plus an
  occasional `ricochet`. A new surface needs its own `hit_` sound (`npm run test:sound` checks).
- **The announcer is Lucan Vey, live** (asked for: "bring back hearing his voice during gameplay", a cunning man who "just wants you to keep playing"
  and sweet-talks you and the audience "with fake emotional words"; and "ensure his lines are not exposition thrown for no reason"). There is no other announcer.
  - `modules/vey_lines.ts` is every line, subtitle and script in one. **A line answers what just happened and he wants something by it. Never let him explain
    the show, the rules or the story.** A slick, plain-spoken presenter with a politician's charm, moved for the audience, then dry to his crew: the slip is the
    character. Never flirty, cooing or gushing (players called the first version "zesty"): no "darling", no remarks on looks, no sighing "oh". He never shouts or
    threatens outright. He may lie about Juno but nothing he says before week 44 may give her death away, and he never says you may stop.
  - `modules/vey.ts` decides: `vey.say(moment)` is asked at each moment and mostly answers nothing (`MANNERS`, `QUIET`). One remark at a time, no queue, a deck
    per moment so lines do not repeat. Settings → Audio → Lucan Vey. The death screen prints the line he just said.
  - **He talks, he does not announce** (asked for: "stiff and robotic", "no proper human timing of speech", "some lines are just non sensical"). Whole spoken
    sentences with a turn in them, never a row of two-word ones, and each line must make sense to somebody who hears only that one. Every line has its own acting
    direction in `DIRECTION` (`act-vey.py`): what he wants and in what mood, as you would tell an actor.
  - His files load when wanted (`onDemand`, `audio.fetch`). **One man**: every line is spoken in the voice of one recording, `vey.wav`, kept with the takes in
    `/mnt/project-files/audio/vey-takes/acted`. It is him telling a story to friends: his lines copy its manner too, and a newsreader's sample made all of them stiff.
    New line: write it and its direction, copy `vey.wav` to a folder, `act-vey.py <dir> 3 1 <moment>`, then `check-vey.py score` and `build`. Test: `npm run test:sound`.
- Keep spells (`playSpell`) restrained: they repeat and carry long tails.
- **Hits on enemies, drone voices and zombie voices** (`build-foes.py`; asked for: "integral in bringing the game together"; the trial: "sounds good"). The gun sounds
  "are amazing": never touch them. `FOE_VOICES` / `FOE_BODIES` in `sound_bank.ts` list them; the test holds them to the moves.
  - **Each sound is finished twice, `_in` for the building and `_out` for the street** (asked for: "all sfx should not be generated ingame but be prerecorded for
    different environments"). Play them with `playFoe`, which picks by where the enemy stands and adds no reverb. New enemy sounds go the same way.
  - Zombies are people, one performer per strain, and never animals. Drones are machines: Warden steel and horns, Seraph blades and bowed metal, Cherub hollow and electric.
  - `sfxHit`: a hit comes at least .05 s after its shot, by distance, or the gun covers it. Heavy guns, heads and bodies under 40% health (`Torn`) have their own.
  - **One mouth per enemy** (`sfxEnemyVoice`, `LINE_RANK`): a higher line cuts the last one off. Only the three nearest zombies pant and scream, and one goes quiet now and then.
  - A blow's voice starts with the blow (`updateBlowVoice`) and its efforts sit on the seconds in `motion.json.gz`: change a blow's timing and build its strain again.
    Never pitch it. A miss breaks it off. `npm run test:enemy-voices` runs a whole pack and says how many talk at once.
- **Enemy bodies** (`body_*`, `step_zombie`, `zombie_swing`, `drone_fizzle`) are built by `build-enemies.py` from CC0 recordings (ids in CREDITS.md; its voices are no longer used). Moves drive the
  sound: a body pushes what it just did onto `mesh.userData.cues` (leap, swing, reel, notice, enter, a habit's name) and
  `playBodyCue` answers it, on hosts and guests alike. Give a new move a cue, never a timer. `sfxBodyFall` waits for the hips to land.
- **The crew talk** (`crew_<worker>_<line>`, one voice per worker): `act-crew.py` records, `check-crew.py` checks the words and
  picks takes. Later lines: `act-crew-more.py`, then `build-enemies.py <clips> <takes> crew_calls` (reads `picks.json`; the takes are in `/mnt/project-files/audio/crew-takes`). One speaks at a time (`crewSay`). They are site workers at work: no line may explain the clones or hint at a way out.
- New sound: build it in `src/scripts/audio/build-sfx.py`, list it in `TAKES`, credit its source in
  `assets/audio/CREDITS.md`, run `npm run test:sound`. Diagnose in-game with `window.__rbAudio()`.

## Performance notes (perf-critical)

- **Post-processing is on by default at Medium and High** whichever look is chosen (`fullFinish`): render, shading, bloom, grade,
  FXAA. A big fill cost on weak GPUs; the lower graphics levels leave it out.
- The frame is bound by **both** CPU draw-issue (~760 draws) **and** GPU fill;
  lowering render scale alone doesn't help (that's the tell). Levers: fewer
  real-time lights (`window.__rbCountLights()`), fewer draws, post-FX off.
- Diagnostics: `__rbTest.getFrameStats()` now returns `jsUpdateMs` (game logic)
  and `jsFrameMs` (logic + render-issue, excludes GPU). Small jsFrameMs + long
  frame ⇒ GPU-bound; large jsFrameMs ⇒ CPU/draw-issue bound.
- **Nothing may be made or first drawn in a fight** (reported: "when a new wave starts there is frame drop and very bad lag"). Behind the loading screen `fillEnemyPools`
  builds enough of every type for the largest wave and `drawEverythingOnce` draws one frame with everything in it. A wave start must link no program and upload no shape.
  Do not switch shadows off in play (`setShadowsEnabled` rebuilds every shader; the governor did, now it only lowers the next start), and set `needsUpdate` on a material only when its shader changes.
- **Crowds**: `boundEnemyBody` gives skinned bodies a ball so three can leave them out when unseen (new body: same), bodies well outside the picture are posed 15 times a second
  (`outOfSight`), a body in several materials casts its shadow in one draw (`oneMaterial`, `shadowShape`), and a drone's twenty small glowing parts are one draw (`joinLights`; the parts
  themselves are on no layer). A full wave went from about 890 draws to 520 with the same picture. Do not go through a live enemy's whole tree every frame.
- **Measure on a real chip** with `node src/scripts/measure-frames.cjs` (fixed route, one line per scene; flags in its header). `sums` is the same calculation timed in the
  game's thread: when it swings, the processor was slowed by Windows, not by the game. `--hollow` compares script time in the sandbox, `--profile` and `--trace` name what held a late frame.
  `__rbTest.completeWave()` kills everybody in one go and stops the game for that reason; use `killNearest` one at a time.
- **`modules/frame_savings.ts`** (same picture): `skipHiddenParts`, `quickBones`, `fewerChanges`, and `plainerDraws`, which runs before the shader warm-up: glows are drawn once instead of back and front,
  glows at opacity 0 are left out (`__rbDarkGlows`), and a material shared by skinned, instanced and plain meshes gets a twin per kind, or three picks its shader anew at every draw.
- **Big work is spread over frames**: the street's sunlight volume is mixed in eight pieces (`work()` in `street_light.ts`), a chapter's music is decoded one file at a time, and the Archive redraws only while it is open.
  The simulation takes one step a frame down to 29 fps (`LONGEST_STEP`), so a late frame does not cost two.
- **Throwaway memory counts** (a big fight made 1.3 MB a frame, now 0.9): in code run per bone, per corner or per enemy use `Math.sqrt`, not `Math.hypot`, never grow a list anew each frame, and do not let an
  inner function change the outer one's numbers. Lists that thousands of parts keep must not all grow in the same frame: that made the replay recorder stop a fight for 15 ms now and then (`Keys` in `replay.ts`).
- **Never call `worldToLocal`, `getVertexPosition` or `updateWorldMatrix` once per corner**: that made every drone's death take 35 ms. Work out one matrix per bone (`startDeath` in `storm_warden.ts`).
- **Phones fill the enemy pools at the start too**, with at least one of each worker. The avenue's reflection picture (`street_probe.ts`) is not taken on Very low, and on levels without the composer it only holds
  what its first picture held: there the screen and that picture need a program each, and rain or crew linked theirs in the middle of a wave.
- **Never raycast against `wallMeshes` every frame.** The walls are merged into a
  few large meshes, so `raycaster.intersectObjects` tests thousands of triangles.
  The third-person camera's four collision probes cost ~9 ms/frame this way.
  `resolveThirdPersonCameraPosition` now marches the MAP grid instead
  (`firstWallHitDistance` → `wallAtWorldRadius`). Per-shot raycasts are fine.
- **Graphics levels** (`modules/graphics_level.ts`; Settings → Video → Graphics level: Auto, Very low, Low, Medium, High). First-time players
  get `suitableLevel` from their chip; players from before the levels keep what they had (`formerLevel`). The level is the whole device
  profile, read once at the start, so a change reloads (from pause: next start). It clears the separate switches (`LEVEL_SWITCHES`).
  On Auto a game that stays under 40 fps starts one level lower next time (`lowerAuto`); a chosen level is never moved.
  - Very low sets `window.__rbLite` before any surface is written (`environment.js` must read it lazily): no bumps, grain, wet surfaces
    or highlights on rough walls. See it with `map_photo.html?level=lowest`. Medium and High must keep the full picture.
  - Test: `npm run test:graphics`.
- Adaptive render scale recovers above **57** fps, not 61: `requestAnimationFrame`
  is vsync-capped at ~60, so the old `> 61` test never fired and the scale only
  ever ratcheted **down** — one hitch left the game permanently at min resolution.

- **Static props are merged per material at build time** (same triangles, same image, fewer
  draws): `mergeStaticChildren(parent, keep)` for props (Pack-a-Punch, mystery box), and
  `mergeLooseStaticMeshes()` right after `collapseStaticDrawCalls` for unnamed, childless,
  opaque scene-level boxes. Procedural cars merge in `exterior_map.js` (`mergeMeshesByMaterial`).
  Give a loose mesh a name or userData if code must find or animate it later, and never merge
  transparent meshes (per-object depth sort), except additive no-depth-write ones.

- **`modules/render_savings.ts`** (WebGL) skips work without changing a pixel. `keepStillShadows` draws the
  shadows of still casters once and redraws only what moves on top; `window.__rbShadows.stats.mode` should
  read `kept` in play. While the sun sweeps to the next weather the still shadows follow it about 20 times a second (`held`), drawn into a third map a share a frame: never whole in one frame again, that was uneven. Anything that casts and never stops moving costs a redraw,
  anything that starts moving costs one rebuild. `skipIdleLights` skips the maths of lights at zero.
  `skipHiddenSurfaces` draws the depth of still casters before the scene, so covered walls are never shaded
  (street scene pass: 821 -> 452 ms in the software renderer, picture identical). A material whose shader
  MOVES vertices must stay out of `solid()` there, or it gets holes. Compare with `__rbDepthFirst.stats.enabled = false`.
  `hardwareShadows` patches three's shadow chunk to four `sampler2DShadow` reads that give the exact result of its 16
  (`light.shadow.map` is then a stand-in whose `.texture` is the depth; the real target is `.real`).
  Big still things that cast no shadow join the depth pass with `userData.hides = true` (slab, house fronts, skyline). The sky dome is drawn
  last, at the far plane, so only where nothing covers it.
- **Shader costs**: `rbNoise` (`RB_LATTICE_GLSL` in `environment.js`, `atmoGLSL.noise` outside it) is one read of a baked lattice, not four hashes.
  Use it for tone; use `photoFine` where a hair-thin edge hangs on it. Bodies keep the hashes: they are near the 16-texture limit.
  `shareSurfaceMap` reads a shared occlusion/roughness/metal picture once. After the grade, passes hand on 8-bit buffers (`keepFinishedPictureSmall`).
  Compare on `map_photo.html?still=1` (it runs the game's own savings) with the SAME order of views before and after, or the clouds differ.
- **Smart upscaling** (`modules/upscale.ts`, desktop WebGL): `quality.scale` below 1 shrinks only the composer; FSR 1 (EASU +
  RCAS) rebuilds canvas size as the last pass, grain goes on after it, and `rbMip` keeps full-size texture detail.
  `createSmartResolution` moves between `SMART_STEPS` once a second, only when frames are late AND the chip (timer query)
  is why. At 100% the pass is off and nothing changes. Never go below 0.67 by itself, and never use past frames:
  ghosting was removed on request. Off switch: Settings → Video → Smart upscaling. Test: `src/tests/smart-resolution.test.cjs`.

## The visible-light count is a shader-cache invariant (read before touching lights)

three bakes the number of **visible** lights into every shader (the light loops are
unrolled, one iteration per light — `NUM_POINT_LIGHTS` is text-substituted, not a
uniform). **If that count changes at runtime, every material in the scene misses the
program cache and relinks**, and these shaders take ~400 ms each to link. That is
what made "New Mission" freeze for ~10 s: the count swung 6→8→13→17 as things spawned.

Rules:
- **Turn a light off with `intensity = 0`, never `visible = false`.** `gunFlash`
  already follows this.
- A light is counted only if **it and every ancestor** is visible. So a light parented
  to a group whose visibility toggles (an effect, an enemy) changes the count too.
- **Do not give pooled/spawned objects their own real-time lights.** Enemies, beams and
  bolts enter and leave the scene constantly. The lightning pool shares one permanent
  scene-level light (`getSharedLightningLight`, driven by the brightest live bolt);
  enemy aura / megaBlast / angel / Warden / car lights were all removed for this reason.
- `window.__rbCountLights()` reports the count **as three sees it** (ancestor-aware).
  **It must not change while playing.** `src/tests/core/shader-stability.spec.cjs` asserts that,
  plus that starting a mission compiles **zero** new GL programs.

`compileAllWarmables()` (called from `compileStartupScene`) links everything up front:
`renderer.compile()` walks the whole graph, but only for objects actually **in** it, so
the pooled enemies are spliced in for the compile. It only works while the light count
stays fixed afterwards.

## Boot readiness gate

`bootGame()` takes ~15–60 s (world, exterior, enemy pools, shader warm). The menu's
reveal animation in the HTML has its own **watchdog timer** that used to show the Start
button at 5.2 s — mid-boot. Clicking it ran wave 1 against a half-built scene while every
shader was still linking, which is what "it freezes the second we click new mission"
actually was.

- `bootGame()` sets `bootComplete` and `document.body.dataset.rbReady = "1"` when done.
- `beginMission()` returns early unless `bootComplete`.
- The HTML watchdog polls for `body[data-rb-ready]` before revealing the menu, with no time limit, in **both**
  `index.html` and `first_person_shooter_room_game (1).html`. It used to give up after 120 s: on a slow connection that showed a menu
  whose buttons did nothing ("i can't start game"). After 40 s without progress the loading screen says so and offers "Try again".
- **No download may hang the start** (`modules/steady_fetch.ts`): `window.fetch` and three's `ImageLoader` ask again for a game file that
  goes quiet or breaks off, up to 5 times, then fail so the stand-ins take over. Sound is fetched after the world. `npm run test:downloads`.
- **Tests must wait on `document.body.dataset.rbReady === "1"`**, not on
  `#loading-screen.hidden` and not on a fixed delay.

## Camera & FOV

| State | FOV |
|-------|-----|
| FP walking | 90° |
| FP sprinting | 100° |
| TP walking | 63° |
| TP sprinting | 70° |
| Rifle ADS | 68° |
| Shotgun ADS | 74° |
| Sniper ADS | 18° |

`camera.far` = 480 (covers full interior + full exterior zone).

## Lighting Architecture

**Characters and guns are lit like the world** (`RoomBreachEnvironment.shadeActor`): they
receive the sun's shadow map and sample the slab's baked sky visibility, so they darken
behind buildings and under the deck. Call it on any new character or third-person weapon,
when it is built (not at spawn), so the boot warm-up compiles the final shader. Enemy
skinned bodies also cast sun shadows outside low-end mode.

See **"The visible-light count is a shader-cache invariant"** above before adding,
removing, or toggling any light.

**Daylight is lit by the HDRI (image-based lighting).** The PMREM-prefiltered
sky HDR (`scene.environment`, `HDRI_ENV_INTENSITY = 1.1` in three_fps_game.ts) is
the only sky/ambient light, and the exterior sun DirectionalLight (aimed at the
HDR's sun) is the only direct light. No Ambient/Hemisphere fills in daylight: the
exterior hemisphere stays in the scene at intensity 0 (blackout + cutscene fill,
and the stand-in if the HDR fails), and `setupEnvironmentLighting` returns early
in `OUTDOOR_MODE`. In three r166 a material's `envMapIntensity` is IGNORED when it
lights from `scene.environment`; `scene.environmentIntensity` is the one knob.
Keep albedos physically plausible (asphalt ~0.08) or sky-lit shade goes black.
On WebGL the numbers below are only the starting point: `arena_weather.ts` sets sun, haze and sky light
per wave and bakes the environment from its own sky.
The daylight palette is a lightly warm sun (`0xffddb0`, 4.4) against blue sky fill and blue
haze (`SKY_HAZE`, also the clear colour and the fog in `environment.js`), with `SKY_LIGHT` 0.5
of HDR sky light and the grey HDR given its blue back in `SKY_GRADE`. Do not tint sun, sky and
haze all the same way: the old yellow sun + cream haze turned the whole frame beige.

**Interior** (environment.js `setupEnvironmentLighting`, indoor build only):
- `AmbientLight(0xfff4e4, 0.55)` — warm floor for all tiers
- `HemisphereLight(sky, ground)` — gradient fill
- `DirectionalLight` — ceiling fill
- Up to 9 `PointLight`s selected from `ROOM_LIGHTS` array by score
- Bounce lights at floor level, decay=2.0 (inverse-square, soft)
- Point light decay = 2.0 (changed from 3.5 to prevent black far zones)

**Exterior** (exterior_map.js):
- Three.js `Sky` shader (physically-based Rayleigh/Mie scattering)
- `HemisphereLight` (sky/ground tones)
- `DirectionalLight` (sun)
- Emissive building windows + car light housings for ambient glow (no real lights)
- **Car head/tail lights are DISABLED** (`CAR_LIGHTS_ENABLED = false` in `buildCar`):
  7 cars × 2 `PointLight`s = 14 real-time lights added huge per-fragment forward-
  lighting cost across the daytime arena for ~zero visible gain. Flip to `true`
  for a night build. Diagnose light cost with `window.__rbCountLights()` (logs
  a per-owner PointLight breakdown — WebGL evaluates every light per lit fragment,
  so light COUNT is a primary FPS factor).

## Renderer Backend (perf-critical)

Backend is chosen in the renderer-selection block (~line 280) and is **device-aware**:
- `auto` (default): **WebGL everywhere, phones included** (`modules/phone.ts`). A phone whose shaders fail to link, or whose first
  picture is black, starts again once with WebGPU (`leaveWebGL`).
- **Phones**: `suitableLevel` starts all but the better chips on Very low. Very low (and every phone level but High) shrinks pictures as they
  load (`installPictureBudget`; about 810 MB of picture memory became 340 on Very low). Data pictures must therefore survive being resized.
  Starting a run takes the whole screen, sideways. `?diag` shows the drawing method and errors on the phone. Test phone: Galaxy A26 (Mali-G68).
- **Why:** three r166's experimental WebGPU issues ~100× the draw calls of WebGL
  for this scene on many desktop GPUs (measured **43,800 vs ~424 draws**, ~16 fps
  vs smooth). The scene geometry is already well-optimized (InstancedMesh +
  per-material merge via `collapseStaticDrawCalls` / exterior `flushBuckets`); the
  bottleneck was the backend, not the geometry.
- **A desktop never runs WebGPU**, even with an old saved choice: it ran at ~13 fps on an RTX 3060 and
  crashed at startup (three r166 shares one shadow material between skinned and plain meshes). Only
  `?renderer=webgpu` forces it. If WebGPU fails to start on a phone, `bootGame` saves WebGL and reloads once.
- Laptops often hand the browser the built-in chip. `graphicsChip()` reads the real one (perf overlay,
  F3, "chip"), and `modules/chip_notice.ts` tells the player how to switch. `powerPreference` is ignored on Windows.
- Override precedence: `localStorage.rb_renderer` (`webgl|webgpu|auto`) >
  legacy `rb_force_webgl=1` > dev-console `quality.renderer` > `auto`.
- `maybeAutoFallbackRenderer()` (in `updateAdaptiveQuality`) self-heals a slow
  WebGPU session: <30 fps at min render scale for ~4 samples → persist WebGL +
  reload once (guarded by `sessionStorage.rb_autofb_done`).
- Diagnostics: `window.__rbDraws()` logs per-group draw counts; `src/tests/perf/perf-probe.spec.cjs`
  dumps the steady-state breakdown.

## Surfaces that share a place (z-fighting)

- Two faces in one plane flicker. Give the one that belongs on top a higher `layerSurface(material, level)`
  (`RoomBreachEnvironment`, 0 to 5): trim over wall, glass over trim, signs over all. Decals and bullet holes sit above every level.
  The depth-first pass takes negative offsets only; the ground keeps its positive one.
- Same material on same material cannot be sorted that way: move one apart. `separate()` in `build-interior-set.py` does it for the site set (5 mm).
- Never hash an exact normal in a surface shader (`rbFace`): on round things it is noise per pixel that crawls with the camera.

## Anti-aliasing (read before touching the composer)

- The WebGL canvas is created with `antialias: false` **on purpose**: post FX render
  the scene into the composer's offscreen targets, so canvas MSAA only ever saw the
  final full-screen triangle (cost, no smoothing).
- FXAA smooths the final image and must stay the **last** pass (only the upscaler may follow): it needs the tone-mapped sRGB
  luma the grade pass writes. On linear HDR it missed dark edges and smeared bright ones.
- Pass order: Render → ArenaPost → Bloom (standard look) → camera meter → soft bloom (Cinematic Mode, mixed in by the grade) → Grade (tone map + colour, display-referred out) → FXAA → (upscaler).
- `ArenaPost` (`modules/arena_post.ts`) reads the scene depth: half-res contact shade and wet-ground
  reflections, quarter-res light shafts. Off on low-end devices or with Settings → Video →
  Reflections and shading (`advancedLight`). Keep its NaN guard: bloom spreads one bad pixel to the frame.
- Film grain is keyed to `gl_FragCoord` (real target pixels), not `uv * resolution`
  (CSS pixels, which stair-stepped at non-1 pixel ratios).
- No motion blur: it was removed on request. three's AfterimagePass is a max() feedback of old
  frames, which in linear HDR left bright ghost copies of the sky and lamps whenever the view moved.
- Diagnose with `window.__rbAA()` (pass list, MSAA/FXAA state; `{msaa, fxaa}` toggles).

## Deployment (GitHub Pages)

`.github/workflows/deploy-pages.yml` builds on every push to `main` and publishes
`/play/` (the Vite build, `base: './'`, chunks in `bundle/`) with `assets/` as its
sibling, because runtime paths are `../assets/...`. Keep entry-point script/link
URLs relative (`./environment.js`, not `/environment.js`) or the sub-path breaks.

## Colour: the two looks (`modules/color_grade.ts`)

All colour lives in one module: a GLSL look (ACES → levels → S-curve → teal shift → saturation
and density → split tone) with two settings, both working on display-referred sRGB.
- **`STANDARD_LOOK`** is the default (asked for: "why does the game look unrealistic? i feel like colors are the reason why"): natural
  colour, no tint in shadows or highlights. Never push it teal or amber.
- **Cinematic Mode** (Settings → Video, `cinematicState.enabled`, saved as `filmLook`, off until chosen, locked off in PvP) has a film
  grade per weather: `film` in `arena_weather.ts`, what differs from `CINEMATIC_LOOK`. One teal and amber push for all was overdone: skies
  stay blue, fog white, dust not one yellow. `adapt` is how much of `eye` it takes. Dev-console category `cinematic` overrides
  it; its `DEFAULTS` in `dev_engine.ts` must match `CINEMATIC_LOOK`.
- **Grades change seamlessly** (asked for): `atmo.film` blends over the 6 s of the weather change, and a blackout's grade opens over
  `DAWN_SECONDS`. `showLook` / `followWeatherLook` write it, uniforms only. `blackoutLook` is the grade in the dark.
- **Cinematic Mode has its own soft bloom** (`modules/soft_glow.ts`; asked for: "not normal bloom, but soft bloom ... I don't want to hide details") in
  place of the standard look's UnrealBloom. Like a mist filter on a lens: soft knee instead of a threshold, light moved more than added, equally wide at every
  resolution, and the sharp picture is never blurred. `glow` per weather (`film`): .75 by day, 1.5 at night; more by day turns to haze. Nothing at 0. The
  recorded films do not have it. Compare in `map_photo.html`: `mapPhoto.look(true)`.
- **Cinematic Mode draws through a lens** (asked for: "real cameras naturally introduce lens softness, chromatic aberration ... slight focus falloff"): `soft`, `chroma`
  and `focus` in `CINEMATIC_LOOK`, one ring of 5 reads in the grade. Only the corners go soft and part their colours; only the city past about 50 m, and what
  nearly touches the lens, is out of focus (`arena_post.ts` leaves that per pixel in alpha, so every pass between must keep alpha). Where enemies fight stays sharp, and
  aiming brings everything into focus (`uFocusOn`). 0 in the standard look, which the films are recorded in. Compare: `mapPhoto.grade.uniforms.uSoft` / `uFocus`.
- Bloom, the -4° framing and the composer belong to both looks (`wantsFinish`, `wantsComposer`): off only by graphics level.
- The cutscene films keep the colours they were recorded in (`RECORDED_LOOK`, `RECORDED_DARK`, what `?record` draws; never change those). `modules/film_colours.ts` works out a
  filter from there to the look the game has now, both looks, by day and in the dark, so a new grade needs no new film. It repeats the grade in plain code: change `lookGLSL` and change it too.
- **The light is kept soft** (players: "artificial brightness"; the softer version was chosen from pictures): low `env` on sunny waves so shade is shade, thin haze and
  glow, light lines dim in daylight, bloom .09, quieter floodlights, a vest that is not fluorescent. Do not raise them again. Enemies must still read on every wave.
- **The camera meters the light** (`modules/camera_exposure.ts`; asked for: "our game camera does not capture exposure realistically"): with the sun in view
  it closes down about a stop, under a deck by day it opens up and the yard outside glares. One tiny pass before the grade, all on the graphics chip.
  - It only works in play. Cutscenes, films, blackouts and the menu keep the wave's own exposure, so films match and the last shot runs into play.
  - `meter` per weather is what an ordinary view reads: changed a wave's light, measure it again. The festoon lamps are dimmed by day (`LAMPS_BY_DAY`).
  - A shot must not brighten the whole picture. Lower levels have no pass: `guessExposure` opens up under a deck. See `__rbExposure()`; `map_photo.html?meter=0` is without.
- **`eye`** (per weather in `arena_weather.ts`, `uEye` in the grade) is white balance: it takes back part of the light's colour so white paint
  stays white under orange, red or blue light. Any new weather needs one; check the zebra crossing in `map_photo.html`. 1 in a blackout.
- **`COLOUR`** is the last step of both looks: about 10% less colour, most off the strongest (asked for: too much "looks cartoony").
  The player's saturation slider is separate and stays at 100% by default. Compare over all waves in `map_photo.html`.
- The composer's last colour pass (`cinematicPass`, always enabled) takes every number as a
  uniform, so switching looks never recompiles. With anti-aliasing AND Cinematic Mode off there
  is no composer: `installStandardToneMapping` puts the standard look in three's
  `CustomToneMapping`, so that path matches.
- WebGPU has neither: ACES plus a CSS filter, and `#cinematic-overlay` as a vignette. On WebGL
  the canvas filter is `none` unless the player moves the contrast/saturation sliders.
- Cinematic FOV offset: `-4°`.

### The colour grading room (`?grade`)

Asked for: a panel to grade both looks on every wave, "not to play but just to see the game with the players and enemies frozen". Open the game with `?grade`
(live: `play/?grade`). It is the game itself at the High level, without anybody's saved settings (`GRADING` in `settings.ts`), sound or menu.
- `modules/grade_sheet.ts` is the values (`FIELDS`, `npm run test:grading`), `modules/grade_panel.ts` the panel, neutral grey so it does not colour the eye. The game's part is
  "Colour grading room" in `three_fps_game.ts`: one cast on every wave, `GRADE_PLACES`, and `gradeRoom`, which `showLook`, `renderScene` and the meter ask first.
- Lagilava grades there and sends the copied text. `finished` holds the final numbers per wave, `shifts` how far each scope was moved. Put `default` → "all" into `STANDARD_LOOK`,
  `cinematic` → "all" into `CINEMATIC_LOOK` and every `film` in `arena_weather.ts` that sets that number itself, blackouts into `blackoutLook`, and mirror `CINEMATIC_LOOK` in
  `dev_engine.ts`. **Then change `GRADES_SINCE`** in `grade_sheet.ts`, or their saved shifts are added a second time, and put the numbers in the test. First set: 2026-12-30; those
  levels, contrasts and exposures are theirs, do not change them unasked. `bloom` is the strength of `bloomPass`. The default look has no grade per wave yet.
- The lower graphics levels have no grade pass: the materials' tone map holds the default look for day and blackout, told apart by a negative exposure (`drawPlain`).
- A new number in `Look` needs a `FIELDS` entry. `COLOUR` is applied after all of it and has no slider.

## Common Gotchas

1. **`captureWeaponAnimationBases` must be called on clean rotation.** The function resets `weapon.gun.rotation` to `{0, π/2, 0}` before saving. Never call it while recoil/pack-a-punch animations are mid-flight or the gun permanently drifts.

2. **Fog vs darkness.** There is no Three.js fog (`scene.fog = null`). "Dark far zones" were caused by point light decay=3.5 and camera.far=200. Both fixed. If darkness returns, check `setupEnvironmentLighting` decay and `camera.far`.

3. **Enemy wave 1 spawn.** `warmFirstWaveEnemyInstances()` pre-warms GPU shaders with hidden enemies. `activatePrimedFirstWave()` makes them visible. Both must be called in sequence from `beginMission()`. Do not recycle pre-warmed enemies back to pool.

4. **Gun flash through player model.** `gunFlash` is a `PointLight` child of `camera`. In TP mode, it repositions to the TP weapon muzzle world position each frame. If you see glow bleeding, check the TP branch in `updateWeaponVisuals()`.

5. **Jump animations.** The clip is latched at take-off: `pistolJump` for sidearms, else `jumpForward` / `jumpBack` by direction, `jumpRifle` while aiming, `jumpForward` otherwise. It enters at lift-off and its air span is warped to the physics air time (see "Character animation").

6. **Death screen.** The `#state-overlay` div needs `.active` class to become visible. CSS is now present in the HTML file. The JS correctly calls `stateOverlay?.classList.add("active")` in `endGame()`.

7. **`wallAtWorldRadius` is destructured in three_fps_game.js.** To extend collision (e.g., for the exterior), patch `wallAtWorld` in `environment.js` source — the destructured reference closes over it and will pick up the change automatically.

## Testing Checklist

Before a build:
- [ ] Wave 1 spawns 1 drone, stays visible
- [ ] Wave transitions work (kill counter matches spawn count)
- [ ] All 3 guns fire, ADS, reload correctly
- [ ] Sniper ADS: scope comes up to the eye, FOV zooms to 18°
- [ ] Death screen appears with stats + Restart/Quit buttons
- [ ] Sprint bob is faster than walk bob
- [ ] Jump enters at lift-off (no wind-up in the air), lands without a hang; `__rbAnim(true)` clips all read ~0 clearance
- [ ] TP mode: over-shoulder camera, no gun sway visible
- [ ] FP mode: gun sway only when moving (not idle)
- [ ] Cinematic mode: vignette, grain, no black bars
- [ ] Pack-a-punch: dramatic effect, gun doesn't permanently rotate
- [ ] Exterior zone: player can walk through south exits
- [ ] Exterior sky renders correctly (Three.js Sky shader)
- [ ] No muzzle flash bleeding through player model

## Adding New Features

**New enemy type:**
1. Add entry to `ENEMY_TYPES` array with mesh, HP, speed, AI profile
2. `getWaveEnemyCount` and `spawnEnemies` pick types by wave number

**New exterior prop:**
1. Add geometry in `exterior_map.js` inside the relevant zone builder
2. Call `addCollider(cx, cz, width, depth)` if it should block the player

**New gun upgrade level:**
1. `MAX_PACK_LEVEL` constant controls max level
2. `applyGunUpgradeStats(gunType, announce)` applies stat multipliers per level

**Networking (co-op and PvP):** PeerJS WebRTC, everybody linked to the host (a star), up to 8 players.
- `modules/netcode.ts` is the links: `host` / `join`, two channels per link. Events go over the reliable one, one pack per frame. Places (`sendState`, `sendWorld`, 20 a second)
  go over the fast one, which may lose things and never waits; without it they fall back to the first. `modules/net_codec.ts` is their binary form: a new field in
  an enemy's snapshot goes in there, with `NET_VERSION` raised, and a full wave must stay under 1,100 bytes. `modules/net_smoothing.ts` plays places back on the sender's clock.
- The host hands out numbers and wraps what it passes on (`__r`), so the receiver knows who sent it. Only the types in `RELAYED` are passed on: a new guest event goes there.
- A guest's enemies come out of `enemyPools` and go back (`takeProxy`): never build or dispose one in a fight. Teammates wear the plain cut of the clothes (`userData.plain`) and are posed less
  often when far or unseen. No lights, shaders or shapes may be made when somebody joins.
- The host leaves: the next in line takes over (`promoteToHost`); a line that breaks is called again for 7 s first. Somebody away meanwhile joins whoever took over (`followInstead`).
  A computer that stood still must not take the others for gone (the heartbeat).
- **Two homes need a relay** (reported: co-op worked locally, never between countries). Its login is the repository secret `RELAY`, put in by the deploy
  (`docs/multiplayer-relay.md`); without it only direct links work. `prepareRelay()` comes before `host` / `join`. `?relay=only` tests it from one computer.
- `server/` is an optional Linux server (rooms, coturn, https; `docs/multiplayer-server.md`). Its address goes on the first line of `RELAY`; the lines after it are the spare.
- Let go of a `Peer` with `dropPeer()`: its own "close" used to hide why a join failed and to end the game for the guest taking over as host.
- Test: `npm run test:network` is a made-up internet with 8 players, lag, lost packets, dropouts, floods and frozen computers (seconds). The type check does not read
  `three_fps_game.ts` closely: a name used twice only shows when it runs. Lag over the free relay is distance, not code.

## Quick Fixes

```js
// Force a specific wave for testing:
game.wave = 3;
beginMission();

// Spawn enemy at position:
spawnEnemies(game.wave, { minDistance: 5, preferVisible: true });

// Give player infinite ammo:
player.unlimitedAmmo = true;

// Trigger pack-a-punch:
attemptPackUpgrade();

// Go to exterior:
yaw.position.set(0, PLAYER_H, 135);  // just south of interior exit
```


## Interior art direction ? construction in progress

The user wants the original interior map to resemble a building under active construction. Keep exposed cast concrete with formwork seams, unfinished blockwork, dusty dry slabs, plywood hoarding, timber shuttering, exposed reinforcement, and temporary site signs. Avoid finished office ceilings, polished floors, decorative metal wall trim, and glazed storefront styling in this area. The open top represents an unfinished roof, not a finished plaza. Materials live in `src/environment.js`; preserve the existing navigation/collision grid and three exits when doing surface passes.

**Surface variation (anti-tiling).** Tiled textures alone read as early-2000s, so
three layers sit on top, all in `environment.js`:
- `patchConstructionSurface` (every `constructionMaterial`: formwork / block /
  plywood) — `onBeforeCompile` patch keyed to WORLD position: per-panel / per-block
  tone (ids match the texture seams: faces start on 4 m boundaries), non-repeating
  mottling, clustered rain streaks off the cap, splash-back and damp at the foot,
  efflorescence. Never bake large stains into the 512 px tiles — they repeat per cell.
- `patchSiteFloor` + `buildSiteFloorMap` — floor texture bombing (second rotated
  read blended by world noise) and a baked whole-slab DataTexture (4 px/m; RGB =
  albedo ×0.5, A = wetness): wall contact shadows, dust, damp/cement patches,
  puddles (glossy + flat normal), oil, exit mud, wheel ruts.
- `buildConstructionDecals` — ONE merged mesh + one 4×4 canvas atlas (survey marks,
  stencils, permits, rust runs hung off real form-tie holes, patches, tape; chalk
  lines, spray marks, spills on the slab). One draw call; add art to the atlas, not
  new meshes.
Each patched material sets `customProgramCacheKey` (they share code text; without
it three reuses one kind's program for another). WebGPU ignores the patches and
falls back to the plain tiled look.

**The building-site set** (`assets/world/interior-set.glb` + `interior-sky.png`) is everything
that stands on or between the MAP walls: concrete frames, tower crane, lift cores, scaffolds,
site office, steel frame, exit gates, cover. It is GENERATED by `src/scripts/build-interior-set.py`
(needs numpy + embreex + bpy; `--draft` = fewer rays, `--check` = layout only), then packed with
`node src/scripts/pack-weapons.mjs assets/world/interior-set.glb`. Never hand-edit the GLB.
- Loaded by `modules/interior_set.ts`; if the file is missing the old boxes
  (`buildInteriorProps`) stand in. Materials: `interiorSetMaterials` in `environment.js`.
- Meshes are named `<material>_<solid|thin>_<region>` (no dots, GLTFLoader strips them). Only
  `solid` ones stop bullets and cast shadows.
- Colliders travel in the scene extras and land in `scene.userData.propColliders`. Enemies path
  through CELL CENTRES, so columns go on cell corners; the script's `check()` fails if a layout
  cuts off a cell or covers a player spawn. Enemy spawn points skip prop colliders.
- `interior-sky.png`: R = sky visibility on the slab, G = lamp glow. The set carries sky
  visibility in vertex alpha. It darkens indirect light only. The festoon lamps are emissive +
  baked glow, never real lights, and `setInteriorLamps` turns them off in blackouts.
- `RoomBreachEnvironment.roofedAt(x, z)` says whether a deck is overhead (used for player shade).
- Look at it quickly with `src/map_photo.html` (NorthHall, Yard; for the street: Street, WestFront, EastFront, Alley, Gantry, SetBack, Menu, Exit).

## Desktop app (Electron shell)

The game also ships as a native desktop app — no browser UI. `electron/main.cjs` loads the
Vite build (`dist/`) through a privileged **`app://game/`** scheme (not `file://`, which blocks
`fetch()` of FBX/GLB/WASM); the `../assets/...` runtime strings resolve to `app://game/assets/...`
unchanged. Electron bundles the same Chromium the game is tuned on, so WebGL, pointer lock and
`unadjustedMovement` raw input behave the same on Windows/macOS/Linux.
- `npm run app` = build + launch. `npm run app:run` = launch existing `dist/`. `npm run app:dev` = launch against the Vite dev server (`npm run dev` first; F12 = devtools).
- `npm run dist:win|mac|linux` = installer/portable in `release/` (gitignored; `asar:false` because of ~500MB of media).
- F11 toggles fullscreen. Test: `src/tests/core/electron-shell.spec.cjs` (needs `npx vite build` first).
- **Gotcha:** if `ELECTRON_RUN_AS_NODE` is set in the shell (VS Code hosts set it) Electron runs as plain Node and `require("electron")` APIs are undefined — unset it.
- Mobile is not covered here (plan: Capacitor wrapping the same `dist/`). The LAN/internet `server.js` is still launched separately by the root .bat/.ps1 scripts.
- **Android (Capacitor 8)**: `capacitor.config.json` (webDir `dist`, served as `https://localhost`), project in `android/`. `npm run mobile:sync` = build + copy `dist/` in; open in Android Studio with `npm run mobile:open`, or CLI: `cd android && gradlew assembleDebug` → `app/build/outputs/apk/debug/app-debug.apk` (~500 MB). **Needs JDK 21** (17–21 only: JDK 20 fails "invalid source release: 21", JDK 26 breaks AGP's jlink) and `android/local.properties` with `sdk.dir`. Built but **not yet run on a device/emulator**. Play Store's base-size limit means the ~515 MB `assets/` must move to Play Asset Delivery packs before a store release; sideload/internal testing works as-is. iOS needs a Mac (`npx cap add ios`).

## Asset handoff — c50411e

The street fittings in `assets/world/street.glb` are instanced over the existing props in `src/exterior_map.js`. Mobile and low settings keep the basic geometry. Blender source is `art/street.blend`. Regenerate with `src/scripts/build-street.py` in Blender, then run `node src/scripts/pack-weapons.mjs assets/world/street.glb`.

Pete's workwear and the concrete and block shaders are in `src/environment.js`. The three drones share new head, shoulder and forearm details in `src/modules/storm_warden.ts`. Pages deployed c50411e successfully. Full gameplay performance remains unverified.
