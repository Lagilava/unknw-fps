<div align="center">

# UNKNW

A third-person wave shooter that runs in your browser.

[![Trailer](docs/media/teaser.webp)](https://lagilava.github.io/unknw-fps/trailer.mp4)

**[Play now](https://lagilava.github.io/unknw-fps/)** · [Trailer](https://lagilava.github.io/unknw-fps/trailer.mp4) · [Report a bug](https://github.com/Lagilava/unknw-fps/issues)

</div>

## What it is

You play a site worker on a live TV show: survive 52 waves on a half-built construction site and the city block around it. Each wave you hold a relay point for seven seconds while drones, zombies and armed clones try to stop you. Kills earn money for new guns, upgrades and perks. Every tenth wave the power goes out and you get a flamethrower.

- Five enemy types, each with its own way of fighting, working together as a squad
- Nine guns, seven upgrade tiers each
- Weather and music that change every wave
- Story scenes between waves, three save slots plus autosave
- Co-op and versus multiplayer, peer to peer
- Runs in Chrome or Edge, and as a desktop app

<table>
<tr>
<td width="50%"><img src="docs/media/blackout_firesky.jpg" alt="Flamethrower during a blackout wave"></td>
<td width="50%"><img src="docs/media/enemy_warden.jpg" alt="Siege Drones attacking"></td>
</tr>
<tr>
<td><img src="docs/media/hero_combat.jpg" alt="Fighting in the rain"></td>
<td><img src="docs/media/city_district.jpg" alt="The city block from above"></td>
</tr>
</table>

## How to play

Open the [play link](https://lagilava.github.io/unknw-fps/) on a computer with a keyboard and mouse. The first load takes a while because it downloads models and prepares the graphics. The menu unlocks when it's ready. If it runs slowly, lower the graphics level in Settings.

Find the relay marker (shown on screen and on the radar) and stand inside it for 7 seconds. An enemy within 5 m pauses the timer. You don't have to kill everything, but you can't ignore them either.

| Key | Action | | Key | Action |
|---|---|---|---|---|
| WASD | Move | | E | Use / buy |
| Mouse | Aim | | G | Slow time (from wave 5) |
| Left click | Shoot | | V | Look behind |
| Right click | Aim down sights | | X | Swap shoulder |
| Shift | Sprint | | R | Reload |
| Space | Jump | | 1–9, wheel | Switch gun |
| Shift + Space + direction | Roll | | Esc | Pause |
| Shift + C | Crouch, or slide while sprinting | | | |

All keys can be changed in Settings.

### Multiplayer

Co-op or free-for-all over WebRTC. The host keeps their tab open. On Windows, run `Start Internet Multiplayer.bat`. It starts a server and a free Cloudflare tunnel (`winget install Cloudflare.cloudflared`) and gives you a link to send to friends. If friends can't connect on strict networks, set up a TURN relay using `turn-config.example.txt`.

## The map

<p align="center"><img src="docs/media/diagrams/map.svg" alt="Map of the construction site and the city block"></p>

The map is drawn from the game's own collision data.

| Construction site | City block |
|---|---|
| ![Inside the construction site](docs/media/interior_construction.jpg) | ![The street outside](docs/media/street.jpg) |

| Mystery box | Pack-a-Punch | Perk statue |
|---|---|---|
| ![Mystery box](docs/media/mystery_box.jpg) | ![Pack-a-Punch](docs/media/pack_a_punch.jpg) | ![Perk statue](docs/media/perk_statue.jpg) |
| Buy a random gun | Upgrade your gun (7 tiers) | Pick from ten perks, three levels each |

Parked cars have alarms. Shoot one and enemies go after the noise for 10 seconds.

## Enemies

| | |
|---|---|
| ![Siege Drone](docs/media/enemy_warden.jpg) | **Siege Drone.** Its mark on the ground follows you, so move when it stops. If it flies up, it is about to land on you. |
| ![Blink Seraph](docs/media/enemy_seraph.jpg) | **Blink Seraph.** Vanishes, lets you see it once, then strikes from behind. |
| ![Null Cherub](docs/media/enemy_cherub.jpg) | **Null Cherub.** Fires from range and can switch off your sprint and reload for a few seconds. |
| ![Zombies](docs/media/enemy_zombies.jpg) | **Zombies.** Fast and in groups. They rush you. |
| ![Clones](docs/media/enemy_ghost.jpg) | **Clones.** Construction workers with rifles. They take cover and shoot back. |

Enemies only know where you are if they see or hear you. They take turns attacking instead of all firing at once.

<p align="center"><img src="docs/media/diagrams/enemy-bands.svg" alt="The distance each enemy prefers to fight at"></p>

## Guns

<p align="center"><img src="docs/media/diagrams/weapons.svg" alt="Stats for all nine guns"></p>

You start with a pistol. Everything else comes from the mystery box. Stats live in [`gun_config.ts`](src/modules/gun_config.ts).

## How it's built

<p align="center"><img src="docs/media/diagrams/architecture.svg" alt="How the code is organised"></p>

Three.js r166, TypeScript, Vite, Rapier physics, Web Audio and PeerJS. Most of the game logic is in `src/three_fps_game.ts`. The world is built by `src/environment.js` and `src/exterior_map.js`.

<p align="center"><img src="docs/media/diagrams/render-pipeline.svg" alt="Render pipeline"></p>

Some of the problems we solved along the way:

- **Freezing on New Mission.** three.js recompiles every shader when the number of visible lights changes. Spawning enemies used to add lights, so starting a wave froze for about 10 seconds. Now lights are only ever dimmed, never added or removed, and a test checks for it.
- **Particles.** Every spark, puff of smoke and explosion is drawn in two draw calls in total. The old system used one per particle and capped out at 36.
- **Flamethrower.** The fire is made of real moving particles shot from the nozzle, so it bends when you turn. It was tuned in a separate test room (`src/fx_lab.html`) instead of inside the game.
- **Lighting.** One HDR sky photo lights the whole outdoor scene, plus one sun.
- **Animation.** Blends always add up to 100%, so characters don't flash into a T-pose. Run speed is measured from each clip's foot movement so feet don't slide.
- **Concrete that doesn't repeat.** Shaders vary the walls and floor by world position. Stains, puddles and markings are baked into one texture and one mesh.
- **Hitboxes.** Drone hitboxes follow the bones, so shots hit where the body actually is.
- **Upscaling.** On slower machines the game renders smaller and scales up with AMD FSR 1.

## Running it locally

Needs Node.js 22.12+.

```bash
npm ci
npm run dev        # http://localhost:3000/
npm run build      # static site in dist/
npm run typecheck
npm run app        # desktop app (Electron)
```

Tests:

```bash
npm run test:startup
npm run test:enemies
npx playwright test --config .github/weapon-handling.config.cjs
```

Dev tools: `src/dev.html` (tuning presets), `src/fx_lab.html` (effects), `src/anim_lab.html` (enemy animation) and the [animation lab](https://lagilava.github.io/unknw-fps/play/?animationLab=1) ([guide](docs/animation-lab.md)). More in [`docs/DEV_MANUAL.md`](docs/DEV_MANUAL.md).

The images, diagrams and trailer on this page are made by `src/scripts/capture-readme-media.cjs`, `src/scripts/draw-readme-diagrams.cjs` and `src/scripts/trailer/`. Capture needs a real GPU.

When reporting a bug, include your browser, GPU, graphics level, wave, gun, and steps to reproduce.

## Credits

- HDRI skies: [Poly Haven](https://polyhaven.com), CC0
- City buildings and props: [Kenney](https://kenney.nl), CC0
- Landmark models: [Khronos glTF Sample Assets](https://github.com/KhronosGroup/glTF-Sample-Assets), CC0
- Characters and animations: [Mixamo](https://www.mixamo.com); [CMU Motion Capture Database](http://mocap.cs.cmu.edu); Universal Animation Library by Quaternius, CC0
- Fonts: Besley and Archivo, [SIL Open Font License](assets/fonts/OFL.txt)
- Upscaling: AMD FidelityFX Super Resolution 1, MIT
- Sound, music and voice: see [assets/audio/CREDITS.md](assets/audio/CREDITS.md). Includes "Oculus Audio Pack 01" by Oculus VR, LLC, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), edited.
