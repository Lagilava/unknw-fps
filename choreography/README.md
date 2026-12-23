# UNKNW motion sources

Open Pete-Motion.blend in Blender 5.3 and use the Action Editor to select Reload | pistol, Reload | akimbo or another weapon. Each reload uses a normalized 110-frame timeline. The game maps the action to each weapon duration, overlays the moving legs and solves the final grip against the rendered model. Props live in assets/models/weapons. The player file shows body poses alone.

Parasite-Motion.blend holds the zombie rotation actions. The runtime retains original translation tracks, damage timing and ground contact. Celestial-Motion.blend animates the armor plates as a preview of the three procedural flight rigs. The game samples the spine, bank and head controls at 60 Hz on ability release.

## Rebuild from the project root

1. Run Blender with --background --factory-startup --python-exit-code 1 --python choreography/bake.py. This reads base.gz and the original zombie GLBs in this directory. It writes the two skeletal scenes, motion.gz and the runtime zombie GLBs.
2. Copy choreography/motion.gz to assets/models/player/animation-bank.json.gz. The generic FBX animation optimizer replaces this bank, so repeat the copy after using it.
3. Run Blender with --background --factory-startup --python-exit-code 1 --python src/scripts/blender-arsenal.py to regenerate the two pistol models and their .blend files, then node src/scripts/pack-weapons.mjs on the two GLBs. See docs/blender-weapons.md.
4. Run Blender with --background --factory-startup --python-exit-code 1 --python choreography/celestial.py to regenerate the celestial scene and sampled curves.
5. Run node choreography/check.cjs, then npm run typecheck and npm run build with Node 24.
6. Run npx playwright test -c playwright.offline.config.cjs motion-offline pose-review reload-contact angel-offline in the built project.

The Python scripts are the reproducible sources. Manual edits to the saved actions need a separate export before they can affect the game. Rebuilding replaces the generated scenes.

## Sidearm review

The Service Pistol uses an independent slide, trigger guard and detachable magazine. Gemini uses a pair of captive cassettes. Each cassette stays engaged while the pistols cycle in sequence. The final hand orientations and finger articulation come from weapon_hand_fit.ts. Open Animation Lab to inspect the combined pose.

For a frame-stepped recording run the sidearm-video Playwright test with the offline config after building. Run Blender in background mode with --python choreography/review.py to assemble the captured sequence at 30 fps. Each weapon appears at normal speed in three-quarter view followed by half speed in profile.
