# Graphics improvement with no added performance cost

Status: the graphics candidate is implemented. Matched desktop checks preserve the fixed rendering budgets; strict timing neutrality and mobile coverage remain unverified. See [implementation and validation](graphics-without-added-cost-results.md) for changes, measurements and limitations. The acceptance rule below remains unchanged.

## Objective and acceptance rule

Improve depth, material identity, surface detail, and combat readability within the game's current rendering and loading budgets. Preserve its golden-hour urban construction setting and blackout contrast.

The user requires **no additional performance cost**. There is no allowance for a small slowdown. A candidate must preserve the relevant workload and pass repeatable before/after measurements. An unchanged FPS counter or draw count alone does not qualify it. Uncertain results remain unverified; they are not treated as a pass.

Measurements establish evidence on the tested devices, not a mathematical guarantee for every GPU and browser. If a supported backend or target device cannot be checked, record that gap and do not claim universal validation.

## Existing systems to improve

| System | Current implementation | Opportunity within the existing work |
| --- | --- | --- |
| Lighting and sky | `src/three_fps_game.ts`, `setupEnvironmentLighting` in `src/environment.js`, exterior lighting in `src/exterior_map.js` | Tune existing color/intensity/exposure uniforms; keep light placement, visibility, count, and shadow settings fixed. |
| Material response | Existing construction materials and exterior material table `M` | Tune existing color, roughness, metalness, environment intensity, bump/normal strength without enabling new material features. |
| Floor shading | `buildSiteFloorMap` and `patchSiteFloor` in `src/environment.js` | Retune existing contact shading, dust, damp, oil, and track data in the current map. |
| Construction markings | `buildConstructionDecals` and existing atlas in `src/environment.js` | Replace artwork in existing slots; preserve geometry, placement, coverage, and atlas dimensions. |
| Color treatment | Existing cinematic configuration, grade uniforms, and canvas treatment in `src/three_fps_game.ts` | Refine existing exposure and grade values; preserve shader source, pass topology, filters, and mode behavior. |
| Diagnostics | `__rbTest.getFrameStats()`, `__rbCountLights()`, `__rbPrograms()`, `__rbDraws()` | Reuse for baseline checks; collect any missing evidence through a development-only harness. |

These are candidates, not conclusions about current visual defects. Capture the current game before deciding what needs adjustment. Source code is authoritative where older architecture notes differ from it.

## Fixed budgets

Record the baseline separately for each scene, quality mode, and renderer backend. Preserve or reduce each budget; do not trade a regression in one scene/device for a gain elsewhere.

- Render resolution, device pixel ratio, antialiasing settings, adaptive-quality configuration, shadow configuration and update policy.
- Render passes, render-target dimensions/formats/counts, shader source/defines/variants, texture fetches and shader operations.
- Visible light count by type, light ancestry, placement and shadow caster/receiver assignments. Never introduce a visibility toggle to switch a light off.
- Mesh count, geometry/instance count, vertex/index attributes and bytes, triangle count, material count and batching.
- Transparency flags, blend/depth state, alpha-test behavior, decal/sprite coverage and effect budgets.
- Texture count, dimensions, formats, channels, mip policy, filtering, anisotropy and GPU allocation. Do not introduce AO, normal, roughness, emissive or light maps where none exists.
- Per-frame CPU work, allocation rate, startup generation loops/stamp counts, texture uploads, and shader warm-up work.
- Asset requests, total transferred bytes, cold-start decode/generation time and time to the real ready gate.
- Gameplay, collision, enemy/particle counts, camera/FOV, UI and default graphics settings.

Changing an existing numeric value must also preserve feature branches. Do not move a zero-valued material control across a boundary that enables a new shader path, force material recompilation, or increase light influence/transparent coverage. Inspect the installed Three.js r166 implementation rather than assuming current online docs match it.

## Work sequence

### 1. Establish the baseline and visual targets

Deliverable: paired capture recipe and a baseline report under `test-artifacts/graphics-budget/`.

1. Record the base revision/working-tree state, browser version, actual renderer backend, GPU, viewport, pixel ratio and resolved settings.
2. Stage matched views of the arena cover, floor/wall junction, exterior road/buildings, statue/interactables, and player/weapon/enemies. Include a normal wave, sustained combat and blackout flamethrower scene.
3. Capture a short matched movement sequence as well as still images to expose shimmer, tiling and lost enemy readability. Use real GPU rendering; software/headless rendering is not the performance acceptance environment.
4. Collect the fixed-budget inventory and frame/startup/memory measurements described below. Do not overwrite the existing README screenshots.
5. Choose concrete visual defects from the captures: for example clipped highlights, weak separation between metal and concrete, or contact shading that is too diffuse. Avoid making the entire scene darker as a proxy for quality.

Gate: a reproducible baseline exists before visual edits begin.

### 2. Tune existing lighting and material values

Deliverable: one independently reversible patch with paired screenshots and measurements.

- Adjust the balance of existing sun, hemisphere and ambient colors/intensities to improve depth while keeping the HDR sky and lighting coherent.
- Preserve current sun direction, light positions/ranges, shadow camera and all shadow parameters. Moving these can change shadow/render workload; it is outside this pass.
- Tune exposure for highlight detail and readable shadowed enemies. Check daytime and blackout separately.
- Give existing concrete, asphalt, metal, brick and wet materials more distinct responses through their current controls. Keep concrete nonmetallic and within the existing construction-material contract.
- Adjust existing bump/normal strength only where that map is already present; do not change its sampling or add relief features.
- Keep existing material sharing and batches. Do not clone materials to create per-object variation.

Gate: visible improvement in the selected captures, unchanged fixed budgets, and no measured cost regression. Revert any individual value group that fails.

### 3. Improve detail inside existing texture work

Deliverable: a second reversible patch, limited to selected existing maps and atlas artwork.

- Retune the floor map's existing contact-shadow falloff and dust/damp/oil contrast. Keep texture dimensions, channel meanings, loops, stamps and allocations fixed. The current map has RGB albedo multipliers and alpha wetness; retain that contract.
- Keep large marks in the existing whole-floor map and small repeated material detail in tiles. Do not add a new anti-tiling shader, noise octave or sampling operation.
- Replace selected existing construction atlas artwork with clearer wear, repairs and markings. Keep the same slots, sampling gutters, UVs, geometry and world placement; preserve alpha coverage/discard behavior where applicable.
- For existing procedural texture generators, tune parameters within the present generation work. More canvas paths, stamps or noise evaluations would increase startup work and do not qualify.
- If an existing file-backed texture is replaced, preserve GPU format/resolution/mips and request count. Check encoded bytes and decode cost: identical dimensions alone do not guarantee identical loading cost.
- Do not bake sun-dependent highlights or directional shadows into repeating albedo. Favor local contact shading and wear that remain plausible in blackout lighting.

Gate: the selected detail reads better in motion and at low resolution, with unchanged runtime work, no larger memory footprint, and no loading/startup regression. If richer artwork cannot meet this gate, retain the original artwork.

### 4. Refine existing grade values only if still needed

Deliverable: a small final tuning patch, optional if the previous stages already achieve the visual target.

- Evaluate the existing exposure/contrast/saturation/shadow-tint controls after lighting and materials settle.
- Change existing uniform/filter parameter values only. Keep the same shader source, CSS filter operations, overlays and pass topology.
- Preserve cinematic-off behavior and the existing blackout-specific grade logic. Do not force players onto cinematic mode for the improvement.
- Keep bloom configuration, chromatic aberration, grain, motion blur and other effect behavior fixed for this project.

Gate: the grade improves material and enemy readability rather than hiding detail. The same budget and timing checks apply.

### 5. Validate and assemble the result

Deliverable: final patch, before/after images, budget comparison and device-specific acceptance report.

- Integrate only candidates that passed their individual gates, then repeat the matched final scenarios to catch interactions.
- Run `npm run typecheck` and `npm run build` for code changes.
- Run the existing shader-stability and construction-material checks, plus blackout/weapon rendering checks relevant to the changed values. Extend tests only for missing meaningful budget checks; avoid tests that merely repeat new constants.
- Verify the built Vite entry point. The legacy test entry remains useful, but must not be the sole release validation.
- Keep changes separated by lighting/materials, baked detail, and grade so a regression can be reverted without losing the other work.

## Measurement protocol

### Scenes and modes

Use the same camera path, player/enemy state, effect counts and duration on each side of the comparison. Reuse existing staging hooks; control randomness and game time through a development-only harness where required. Do not compare uncontrolled live waves.

Required coverage: static arena, exterior vista, representative sustained combat, and blackout sustained fire. Check cinematic on/off and shadows on/off without changing defaults. Run desktop WebGL and the intended mobile WebGPU/fallback paths on actual representative hardware. Start with a desktop and the weakest supported target; if no mobile target is available, mark mobile performance unverified.

### Timing

- Finish boot at `document.body.dataset.rbReady === '1'`, then warm up shader/effect paths and stabilize temperature before steady-state sampling.
- Lock matching settings, resolution and render scale for comparisons. Verify the adaptive governor did not lower quality or switch backends on either side. Keep the shipping governor behavior unchanged; use test-only controls for the benchmark.
- Start with five alternating baseline/candidate pairs, at least 60 seconds of steady-state data per scenario. Add runs when variance prevents a decision; this is a starting sample size, not an automatic proof.
- Compare median and p95/p99 frame time, CPU update/render-submission time and hitch events. GPU timing must be measured separately where reliable tooling is available: the existing `jsFrameMs` excludes GPU execution.
- Use nonblocking development-only GPU timestamp queries where supported, or an external GPU profiler. Reject invalid/disjoint samples. If GPU timing cannot be obtained, document the limitation and use additional real-device evidence; FPS capped at 60 does not establish GPU neutrality.
- Separate lightweight timing runs from intrusive profiling and screenshot capture. Keep collection overhead identical on both sides and out of production code.
- Establish natural baseline-to-baseline variance. A reproducible slowdown fails even if small. If a possible slowdown is indistinguishable from measurement noise, gather more data or leave the candidate unverified; do not grant a percentage slowdown allowance.

### Work, memory and startup

- Count all render passes, including shadow/post-processing work. `renderer.info` may reset per render call; do not mistake the final pass's counters for whole-frame totals.
- Compare lights by type, active program variants, material/geometry/texture inventories and known resource byte sizes. Three.js object counts are not byte-accurate GPU memory measurements.
- Check there are zero new WebGL programs after mission start and first use of relevant effects, using the existing shader-stability instrumentation.
- Collect separate repeated cold-start and warm-start measurements: transferred bytes, decode/generation cost, shader warm-up and time to readiness. Use matched cache conditions and compare peak as well as steady memory where tooling permits.

## Explicit exclusions

No new lights, SSAO, screen-space reflections, fog layers, god rays, fake-shadow planes, decals, meshes, particles, texture maps, shader noise, render passes, larger textures, higher anisotropy, added vertex attributes or increased render scale. A feature described as cheap still fails the scope if it adds work.

No optimization work to create a larger graphics budget during this project. The requested improvements must fit the existing budget directly. Backend/engine rewrites and new art-generation toolchains are separate projects.

## Completion criteria

1. Paired images and movement captures show specific improvements without reducing gameplay readability.
2. Every fixed budget is preserved or reduced in matched scenarios, on each checked backend/mode.
3. No reproducible frame-time, hitch, startup, transfer or memory regression appears on tested target hardware.
4. Required existing checks pass and first-use shader behavior remains stable.
5. The report names validated devices/modes, any unverified coverage and every candidate reverted or omitted for cost.

Until those conditions are met, describe the work as a candidate improvement, not a verified zero-cost upgrade.

## Supporting references

- [Three.js shadows guide](https://threejs.org/manual/pages/shadows.html): shadow-map rendering adds scene work; baked/fake shading has different tradeoffs. This plan reuses existing baked data and adds no fake-shadow geometry.
- [Three.js material documentation](https://threejs.org/docs/pages/Material.html): material compilation and render-state controls matter to cost. For this repository, verify behavior against installed Three.js r166 before editing.
