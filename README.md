# UNKNW — Containment Protocol

A third-person survival shooter you can play in a browser. Hold a relay in an abandoned city district, fight off drones and the returning dead, and spend your kill XP on weapons and upgrades. Every tenth wave cuts the power and changes the fight.

**[Play UNKNW](https://lagilava.github.io/unknw-fps/)** · **[Report a bug](https://github.com/Lagilava/unknw-fps/issues)**

![Assault rifle aiming view in the city district](docs/screenshots/handling-rifle.png)

## Playing with friends

Open the play link on a desktop with a keyboard and mouse. Chrome or Edge is a good starting point. No installation is needed.

Normal waves aren't a clear-the-room kill quota: reach the relay marker (shown on the HUD and radar) and hold it — 7 uncontested seconds within 3.5 m — to advance. A living enemy within 5 m stalls the upload, so killing everyone isn't required, but it isn't optional against pressure either. Each wave opens with a brief damage shield while the squad spawns in. Blackout waves keep their own distinct survive-and-fight rule instead.

Multiplayer uses PeerJS/WebRTC. The host must keep their tab open. Room creation alone does not guarantee that two different networks can connect: restrictive NATs may need a TURN relay.

The first load downloads large model, texture and audio files and compiles shaders. Give the loading screen time to finish. If play feels slow, try **Settings → Performance Mode** or accept the session's **Disable shadows** prompt.

## The objective

Start with a Service Pistol. Reach the marked relay and hold it for **7 uncontested seconds**. Nearby living enemies interrupt the upload; the HUD shows the objective distance, progress and contested state. Keep moving, clear space, and return to the relay.

Kills earn XP. Use it at the mystery box for new weapons, the Pack-a-Punch station for weapon upgrades, and the plaza statue for perks. Other weapons are locked until acquired; the loadout screen shows their profiles.

The first mission of a session plays a directed intro — the district draws itself in as a Tron wireframe, the choir arrives, and the operator materialises into the arena. Hold any key or tap to skip cinematics. Retries return directly to gameplay; blackout waves get their own cut.

## Quick start

### Requirements

- Node.js 20.19+ (or 22.12+) and npm
- A Chromium-based browser with WebGL; WebGPU is used automatically where supported
- About 38 MB of mission assets on a cold local HTTP load; assets are cached for repeat visits (hosting and compression affect transfer size)

```bash
npm install
npm run dev        # Vite dev server → http://localhost:3000
```

Then open `http://localhost:3000/` and hit **New Mission**. First boot takes 15–60 s (world build, enemy pools, shader warm-up); the menu unlocks only when it's genuinely ready.

The normal Vite entry point is `src/index.html` (Vite's `root` points at `src/`, so `/` is correct above). The file `src/first_person_shooter_room_game (1).html` is a legacy standalone entry point retained for Playwright coverage and offline testing; it's served by the test server rather than Vite, at `http://127.0.0.1:8000/src/first_person_shooter_room_game%20(1).html`.

```bash
npm run build      # self-contained static site in dist/
npm run typecheck  # tsc --noEmit
```

For internet multiplayer on Windows, run `Start Internet Multiplayer.bat`. It starts the local server and a Cloudflare tunnel; install `cloudflared` first or place the executable beside the batch file. For peer-to-peer connections that fail behind strict NAT, copy `turn-config.example.txt` to the ignored `turn-config.txt`, fill in the relay values, and restart the multiplayer launcher. Never commit relay credentials.

## Controls

| Input | Action |
|---|---|
| WASD | Move |
| Mouse | Look |
| Left mouse button | Fire |
| Right mouse button (hold) | Aim |
| Shift (hold) | Sprint; aiming takes priority |
| Space | Jump |
| R | Reload |
| V | Melee |
| G | Throw a grenade |
| E | Use a nearby station or interactable |
| Mouse wheel / 1–9 | Select an owned weapon |
| E / F (hold) | After a blackout: keep / leave the flamethrower |
| 0 | Kept flamethrower |
| I | Inspect weapon |
| C (hold) | Look back |
| Esc | Pause / release the cursor |
| F9 | Performance overlay |

## Weapons and handling

Settings includes key rebinding, subtitles, camera-motion scale, inverted mouse Y, toggle aim, music volume and a shadow toggle. Performance Mode also reduces enemy animation work. The first mission shows a short controls/relay card. Close-range kills restore 8 HP in solo play; new waves refill your full maximum HP, including Vitality.

## Features

- **Per-enemy AI brains** — a dispatcher hands each type its own brain, writing advance/lateral/retreat weights and a phase the character rig poses to. Every ability is telegraphed and dodgeable.
- **Rapier physics** — world collision runs as shape queries against a Rapier world mirrored from the map grid and the exterior footprints. Kills throw physics debris, firing ejects physics shell casings, and grenades are real rigid bodies. The movement *integrator* stays hand-written on purpose: query-based collision keeps the tuned FPS feel that a character controller would flatten.
- **XP economy** — kills fund Pack-a-Punch tiers, mystery-box rolls and five stacking perks.
- **Golden-hour HDR world** — a single HDRI drives both the visible sky and the image-based lighting, with a fixed signature colour grade over it.
- **Directed cutscenes** — an intro sequence for New Mission and a separate blackout cut, both tunable live from the developer console.
- **Pooled GPU particles** — every effect in the game (sparks, smoke, blood, debris, explosions) runs through two draw calls total, with a WebGPU fallback path.
- **Layered audio**: recorded guns with indoor and outdoor echoes, 3D positioned enemies, surface-aware footsteps, a recorded-orchestra and synth score that follows the fight and is cut to the cutscenes, mixed through weapons/voices/world/music buses.
- **Multiplayer** — peer-to-peer co-op and PvP FFA via PeerJS/WebRTC. Run **`Start Internet Multiplayer.bat`** (needs [cloudflared](https://github.com/cloudflare/cloudflared): `winget install Cloudflare.cloudflared`): it starts the game server plus a free Cloudflare tunnel, opens the game in Chrome, and prints one link to send your friends — no port forwarding. Heads-up: a friend's **first load pulls mission assets** through the tunnel, so the loading screen can take a few minutes once. For friends on mobile data or strict networks, add a free TURN relay: copy `turn-config.example.txt` → `turn-config.txt` and follow the instructions inside.
- **WebGL + WebGPU aware** — device-appropriate backend selection (desktop → WebGL, mobile → WebGPU) with automatic fallback if a session runs slow.

Reloads share one gameplay clock for ammo, HUD progress and the character animation. Ammo transfers at completion. Switching cancels an unfinished reload and clears its magazine/round props. Weapon upgrades shorten the next reload. The shotgun shows individual rounds rather than a detached tube magazine; weapons select their own reload sound.

The Precision Rifle, LMG and DMR use shorter body-relative fits. Long-gun stocks receive a chest-clearance correction with the hands fitted back onto their grips.

### Current weapon views

| Service Pistol | Precision Rifle |
|---|---|
| ![Pistol aiming view](docs/screenshots/handling-pistol.png) | ![Precision rifle scope](docs/screenshots/handling-sniper.png) |
| **Bastion LMG** | **Combat Shotgun** |
| ![LMG body fit](docs/screenshots/fit-lmg.png) | ![Shotgun aiming view](docs/screenshots/handling-shotgun.png) |

These aiming and external body-fit views are captured by the browser regression test with shadows disabled. They show the running game, not concept art.

## Enemies and progression

- **Siege Drones:** telegraphed artillery attacks and area pressure.
- **Blink Seraphs:** reposition around your flank.
- **Null Cherubs:** deny safe ground and suppress sprint/reload with their Null Field.
- **Cloned Ghosts:** armed operators that strafe and return fire.
- **Zombies:** close-range pressure from the horde.

Pack-a-Punch has seven tiers, and five more for the flamethrower while it is in your hands. Perks improve damage, health, shields, movement and recovery. Parked-car alarms can distract enemies. A failed run can be restarted from the result screen.

## Local development

Use Node.js **22.19+** and npm.

```sh
npm ci
npm run dev
```

Open **http://localhost:3000/**. Vite uses `src/index.html` as its entry point.

```sh
npm run build       # static output in dist/
npm run typecheck   # TypeScript checks
```

Use `PLAYWRIGHT_CHANNEL=chrome` to run the specs with installed Chrome if the bundled browser is unavailable (PowerShell: `$env:PLAYWRIGHT_CHANNEL='chrome'`). The beta changes and validation results are recorded in [`docs/beta-review-implementation.md`](docs/beta-review-implementation.md). Rebuild the track-only player animation bank with `npm run optimize:animations` after changing source player FBXs.

Loading the game with `?test=1` exposes the read-only `window.__rbTest` harness the specs drive. The README gallery above is generated by one of them:

```text
index.html          redirects to play/
play/               compiled game, bundle/, classic world scripts
assets/             models, textures and audio
```

Pushing to `main` builds and deploys through [deploy-pages.yml](.github/workflows/deploy-pages.yml).

For local internet multiplayer, `Start Internet Multiplayer.bat` starts the local server and a Cloudflare tunnel. Install `cloudflared` first. See `turn-config.example.txt` for relay configuration; keep credentials out of Git.

## Animation lab

**[Open the animation lab](https://lagilava.github.io/unknw-fps/play/?animationLab=1)** to test weapons and character motion without enemies or the city scene. It uses the production rig and pose code, with pitch/yaw controls, armed movement profiles, orbit cameras, slow motion, pause and frame stepping.

See [the lab guide](docs/animation-lab.md) for controls, clip choices and repeatable checks.

## Tests and play-test feedback

Run the fast weapon-handling checks:

```sh
node --experimental-strip-types --test tests/weapon-handling.test.mjs
```

Run the all-weapon browser check; its configuration starts Vite:

```sh
npx playwright install chromium
npx playwright test --config .github/weapon-handling.config.cjs
```

The handling checks cover ammo conservation, partial reserves, cancellation, upgraded reload durations, reticle projection and frame-rate-independent aim blending. The browser check exercises reload completion, switching, aiming and body-fit diagnostics for every weapon, and captures the images above.

The wider Playwright suite lives in `src/tests/`. Many existing specs use the legacy entry point and their own test-server configuration; they are separate from the Vite handling check.

When reporting a play-test issue, include:

- Browser, device/GPU and whether Performance Mode was enabled.
- Weapon, wave and solo/co-op/PvP mode.
- Steps to reproduce, plus a screenshot or short clip.
- FPS from F9 if the issue involves stutter or slow rendering.

Automated checks do not replace testing on real GPUs or between friends on different networks.

## Source layout

| Location | Responsibility |
|---|---|
| `src/three_fps_game.ts` | Game loop, combat, character posing and integration |
| `src/modules/gun_config.ts` | Weapon roster and stats |
| `src/modules/weapon_handling.ts` | Reload state and aiming math |
| `src/modules/weapon_ads.ts` | Aim profiles and sight overlays |
| `src/modules/weapon_hand_fit.ts` | Grip fitting, scale and torso clearance |
| `src/modules/weapon_hud.ts` | Equipped weapon readout |
| `src/environment.js`, `src/exterior_map.js` | World construction |
| `src/modules/netcode.ts` | Peer-to-peer multiplayer |
| `assets/` | Runtime models, textures and audio |

Built with Three.js r166, TypeScript, Rapier physics, Web Audio and PeerJS. The world builders remain classic scripts so both entry points can load them.

The renderer keeps pooled lights allocated and changes their intensity rather than their visibility. Changing the light count can invalidate the material shader cache. Boot readiness is exposed as `body[data-rb-ready="1"]`; tests wait for it rather than guessing a loading delay.

## Asset credits

- HDRI skies — [Poly Haven](https://polyhaven.com), CC0.
- City kit buildings and props — [Kenney](https://kenney.nl), CC0.
- Landmark models — [Khronos glTF Sample Assets](https://github.com/KhronosGroup/glTF-Sample-Assets), CC0.
- Character models and animations — [Mixamo](https://www.mixamo.com), Adobe Mixamo license.
- Sound, music and voice — see [assets/audio/CREDITS.md](assets/audio/CREDITS.md). Includes "Oculus Audio Pack 01" by Oculus VR, LLC, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), edited.
