# Beta review implementation — 2026-10-05

This implements the actionable priorities in [BETA_REVIEW.md](../BETA_REVIEW.md). The original review remains a historical record of the earlier build.

| Review item | Result |
| --- | --- |
| F1 / E1 | Losing an established pointer lock or window focus pauses play and clears held input. Explicit menus/command prompts retain their own input handling. |
| F2 / E6 | Wave one opens with two drones at safe spawn distances, a six-second opening shield, and a ten-second first-use controls/objective card. Briefing and both entrypoints describe controls accurately. F3, 1–9/wheel, G and C are listed; shotgun damage is per shot. |
| F3 / E9 | Intro plays once per session. Hold any key for 550 ms, or tap/click, to skip intro and blackout cinematics. Cleanup restores the operator, world and HUD. Restart bypasses the terminal and intro. |
| F4 / E8 | Low FPS produces a persistent one-time, non-blocking Settings hint. It never pauses, clears controls or opens a modal. Performance Mode disables shadows and reduces pose updates to 30/15/8 Hz by distance. Lower-resource devices default to lower quality; saved choices take precedence. Warden armor geometry now has four material groups instead of one group per piece. |
| F5 / E10 | All 26 player animations are extracted into a track-only gzip bank: **266.1 MB of source FBXs → 1.32 MB**. Every original track, timestamp and value is preserved. Boot fetches the bank once and Pete.glb once. Source clips remain a fallback and can rebuild the bank. HTTP asset serving supports gzip and cache validation; the loading screen mentions the first download. |
| F6 / E2 / E4 | Host session heartbeats continue outside simulation, including while paused. Guests show “HOST PAUSED”, suspend gameplay, and resume with the host. Genuine host loss still times out. Remote avatars quarantine a large jump until a second ordered packet confirms the destination, then snap and continue interpolating. Sender authority, sequence and world-bound checks remain. |
| F7 / E3 | New waves refill `maxHp` on host and guest. PAP costs 60/85/110/135/160/185/210 XP: **945 total**, approximately two 475-XP box rolls. Nearby solo kills heal 8 HP, capped at max HP. |
| F8 | Twenty-four cover pieces across eight clusters add low walls, tall crates and flanking barriers. Player/AI collision and bullet raycasts use their real bounds. Spawn, station and gate routes stay clear; custom developer maps retain their own layout. Relay candidates lie 35–60 m away and retain repeat-site avoidance. |
| F9 | Actual grounded displacement triggers alternating footstep samples; walking into a wall does not generate steps. Jump/landing feedback remains connected. A quiet wind bed and original looping synth score use the existing audio context and world/music buses. Music has its own persistent slider; announcer cues have optional captions. |
| F10 / E5 / E7 | Pellet/flame damage numbers merge within a 120 ms window. Close flame impacts cap cinematic bloom. Feed is separated from the radar. Multiplayer/PvP glyphs are corrected and Escape closes the lobby first. Accessibility adds subtitles, camera motion scale, Y invert, toggle ADS and keyboard rebinding. Onboarding/captions fit narrow screens. |

## Validation

- TypeScript check and production Vite build.
- Source-to-bank comparison of all 26 animations, including every track name/time/value; ordered position discontinuity tests.
- Chrome beta regression: one bank/model fetch, no pistol FBX fetches, safe opening, cover/relay placement, pointer-lock pause, performance settings, rebinding, cinematic cleanup, direct restart, Vitality, pause heartbeats and position resynchronization.
- **37.66 MB cold asset transfer** through the local HTTP server in that browser regression; below the review's 60 MB target. This measures assets, not all JS/HTML or the installer size.
- Offline boot with external requests blocked; zero new GL shader programs and unchanged six point lights at mission start; collision parity across 4,864 probes.
- Desktop/mobile HUD and menu tests; audio metering plus observed footstep/landing sample playback.
- Real two-client PeerJS co-op: guest survives a nine-second host pause, resumes, tracks a large host teleport, and keeps host-authoritative kills in sync.
- Local HTTP launcher now starts its PeerJS broker at `/peerjs`, matching the client's default path. Production HTTP gzip/cache behavior was also checked against the actual Express server.
- Electron shell and rebuilt unpacked Windows application both reached the boot gate over `app://` with the compressed animation bank. Web/page/code/bank files were checked for parity with the packaged application. Installers were not regenerated.

The review's 40–60 FPS goal and first-time-player survival percentage need fresh representative hardware/player measurements. Audio metering verifies signal and event wiring; it does not judge the mix by ear. Deferred “can wait” design ideas (meta progression, extra maps, additional enemy types, full colour-blind palettes and deeper PvP/mobile work) are unchanged.
