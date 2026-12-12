# Graphics improvement: implementation and validation

The implementation changes existing lighting/material/grade values and existing baked texture data. It adds no game-loop work, shader code, geometry, lights, texture maps, post-processing passes, dependencies or asset requests.

The visible changes are deliberately restrained: more neutral concrete, clearer aggregate and joints, tighter contact shading, more distinct metal response, and less green/desaturation in the cinematic grade. The golden-hour setting, blackout treatment and graphics settings remain in place.

Validation status: desktop WebGL rendering workload parity passed. Strict timing neutrality, repeated production cold-start behavior, exact peak GPU memory and mobile/WebGPU performance remain unverified. The implementation is a fixed-budget candidate, not a universal zero-cost guarantee.

## Changes

| File | Change | Budget constraint |
| --- | --- | --- |
| `src/environment.js` | Neutral construction colors and stronger existing aggregate detail; existing bump/normal/roughness controls; tighter floor contact shading and less yellow dust; existing ambient/hemisphere colors. | Same canvas dimensions, generation loops, stamps, channels, allocations, textures, shader patches and draw batches. Floor wetness alpha is unchanged. |
| `src/exterior_map.js` | Existing sun/fill balance and existing metal finish values. | Same light count, positions, shadow settings, material types, maps and mesh batches. |
| `src/three_fps_game.ts` | Existing desaturation and shadow-tint uniforms, including their developer-setting fallbacks. | Same GLSL, CSS filter operations, post-processing passes, bloom, grain, chromatic aberration and motion behavior. Blackout still scales its shadow tint through the existing logic. |
| `src/modules/dev_engine.ts` | Matching lighting and cinematic editor defaults for reset and partial presets. | Literal substitutions only; no additional settings work. Explicit saved choices still override defaults. |

Decal-atlas retinting was excluded. The final atlas drawing code, RGB artwork, alpha, UVs and world coverage are unchanged from the saved baseline.

The original working sources were saved before editing under `test-artifacts/graphics-budget/`. They include the user's pre-existing work; the baseline is not Git HEAD.

## Rendering and resource checks

The development probe stages arena, construction junction, exterior, blackout, enemies/player and steady flamethrower views. It compares whole-frame render counts (including shadow and composer draws), exact compiled shader hashes, scene/material/geometry/texture inventories, geometry attribute/index bytes, texture layout and allocation controls, and construction texture alpha hashes.

The probe lives in `src/tests/perf/graphics-budget.cjs`. Its staging controls, GPU timestamp queries, diagnostics and source snapshots are not imported or shipped by the game.

A TypeScript syntax-tree comparison of the four edited runtime files also preserved every node kind and identifier. Source changes are restricted to existing literal values and an explanatory comment; no operations or control flow were added.

All five complete pairs passed every rendering/resource/shader/alpha comparison in all six scenes. All thirteen lights, including six point lights, were preserved. The frame budgets below match on both sides:

| Scene | Whole-frame draw calls | Triangles | Compiled programs |
| --- | ---: | ---: | ---: |
| Arena | 386 | 788,219 | 147 |
| Junction | 415 | 918,391 | 147 |
| Exterior | 350 | 883,226 | 147 |
| Blackout | 384 | 786,091 | 148 |
| Combat | 434 | 814,168 | 148 |
| Sustained flame | 411 | 796,133 | 151 |

The existing first-use variants remain identical; none were added. Scene texture dimensions, mip/filter/anisotropy settings, geometry attribute/index bytes and exact alpha masks also match. The four edited runtime files have identical uncompressed byte lengths. Their combined gzip size at the static server's compression level fell from 438,744 to 438,737 bytes. These source-size checks do not establish cold-start or peak-memory timing acceptance.

Additional paired arena and sustained-flame checks passed with cinematic off/shadows on, cinematic on/shadows off, and both off. These used two-second blocks to verify feature-mode budgets only; their timing samples are too short for timing acceptance. The shipped defaults remain cinematic and shadows on.

## Timing protocol and limits

- Hardware: AMD Radeon(TM) Graphics through Chrome's ANGLE D3D11 WebGL renderer.
- Desktop viewport: 1280 x 720; cinematic and shadows enabled; matching resolution and render scale with the adaptive governor disabled in the probe only.
  The actual render surface was 1177 x 662 on both sides.
- Five alternating-order pairs, each with ten-second sampling blocks per scene. These are shorter screening blocks than the original plan's sixty-second blocks; timing uncertainty must be reported rather than called a zero-cost guarantee.
- Actual asynchronous `EXT_disjoint_timer_query_webgl2` GPU measurements, separate render-submission CPU timing and frame intervals. No `gl.finish()` or spin-waiting.
- Frozen simulation during sampling, with staged enemies and a manually established steady flame stream. This measures rendering rather than full live-wave simulation.
- Fixed random seeds make flame particle counts comparable. The probe also fixes Canvas2D generation to CPU rasterization because Chrome produced different atlas alpha readbacks across launches with identical original artwork. WebGL rendering remains on the real GPU. This makes startup observations unsuitable as a production cold-start benchmark.
- GPU queries exclude CSS/browser compositing. Scene texture byte totals are estimates, not exact peak GPU memory. Internal render-target behavior is preserved by unchanged rendering code/settings, but is not independently measured in bytes.
- Physical mobile hardware, mobile WebGPU and universal device neutrality are unverified.

Structural workload parity is a stronger finding than an unchanged FPS counter. These measurements still do not prove identical execution time on every driver/device.

The table summarizes the mean of the five run medians, in milliseconds. Tail values are means of the five run-specific percentiles, rather than pooled percentiles.

| Scene | GPU median, before / after | GPU p95, before / after | GPU p99, before / after | Render CPU median, before / after |
| --- | ---: | ---: | ---: | ---: |
| Arena | 20.105 / 20.121 | 23.033 / 23.307 | 35.388 / 26.043 | 13.440 / 13.380 |
| Junction | 20.921 / 21.023 | 24.294 / 24.554 | 26.284 / 26.416 | 13.600 / 13.600 |
| Exterior | 22.587 / 22.675 | 25.747 / 26.706 | 27.345 / 28.927 | 12.400 / 12.360 |
| Blackout | 20.208 / 20.703 | 23.568 / 24.564 | 25.912 / 26.785 | 13.060 / 13.100 |
| Combat | 20.402 / 20.336 | 23.916 / 23.522 | 26.016 / 25.818 | 14.460 / 14.480 |
| Sustained flame | 20.901 / 20.840 | 23.898 / 23.893 | 26.481 / 27.023 | 14.060 / 14.000 |

Frame medians ranged from 17.96 to 18.18 ms and p95 frame intervals from 36.08 to 36.24 ms across these scene/version averages. No GPU samples were discarded as disjoint. Paired GPU differences changed sign; the short runs do not resolve strict timing neutrality. Blackout had the largest average median increase (0.495 ms), which prompted a separate sixty-second follow-up rather than a slowdown allowance.

The sixty-second blackout follow-up preserved every inventory and collected 2,632 baseline and 2,602 candidate GPU samples, with zero disjoint discards. GPU median was 20.124 / 20.202 ms, p95 23.200 / 23.556 ms and p99 25.063 / 25.364 ms. Render CPU median was 12.300 / 12.200 ms; frame median 17.900 / 18.000 ms. The GPU median difference shrank to 0.078 ms, within the short-run paired variation (-0.310 to +1.999 ms). This is further screening evidence, not strict timing acceptance.

## Checks

- `npm run typecheck`: passed.
- `npm run build`: passed after the final source changes.
- Shader stability, construction materials, blackout flamethrower and relay tests: four passed using Chrome.
- Developer-console tests: three passed. Their stale server URLs and navigation count were corrected to match the existing repository layout.
- Starting a mission compiled zero new GL programs and kept six point lights stable.
- The built Vite entry passed readiness, mission start, blackout sustained fire, release and daytime restoration. No browser errors or graphics-probe globals were present.

## Artifacts and reproduction

- Before/after gallery: `test-artifacts/graphics-budget/review.html`.
- Source manifest: `test-artifacts/graphics-budget/baseline-source.json`.
- Detailed paired inventories and timings: `test-artifacts/graphics-budget/pair-*-baseline.json` and `pair-*-candidate.json`.
- Longer blackout inventories and timings: `baseline-long.json` and `candidate-long.json` in the same directory.
- Feature-mode inventories: `baseline-cinematic-off.json`, `baseline-shadows-off.json`, `baseline-both-off.json` and their matching `candidate-*` reports in the same directory.
- Production smoke check: `test-artifacts/graphics-budget/built-smoke.json`.

With the existing static server running, reproduce a comparison in PowerShell:

```powershell
# Capture before edits, only when creating a new baseline:
node src/tests/perf/graphics-budget.cjs snapshot

$env:GRAPHICS_SECONDS = '10'
$env:GRAPHICS_PAIRS = '5'
node src/tests/perf/graphics-budget.cjs pairs

# Longer runs / other modes are available through GRAPHICS_SECONDS,
# GRAPHICS_SCENES, GRAPHICS_CINEMATIC, GRAPHICS_SHADOWS and viewport variables.
```

Do not run `snapshot` over the preserved original baseline when reviewing this change.
