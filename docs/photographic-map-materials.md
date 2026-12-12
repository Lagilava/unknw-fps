# Photographic map materials

The map uses eight local PBR material sets: asphalt, moss-jointed paving, brick,
cast concrete, timber, slab concrete, metal, and concrete masonry. Masonry derives
from the concrete scan with the existing 400 × 250 mm block courses reconstructed
in the colour and OpenGL normal maps. Road paint adds a separate small wear map.

The scans come from ambientCG under CC0. Exact source links and licensing are in
`assets/textures/photoreal/LICENSE.txt`; dimensions and byte totals are in
`assets/textures/photoreal/manifest.json`.

## Compression and rendering

- 1024 × 1024 colour WebP, encoded at quality 84, sampled as sRGB.
- 512 × 512 lossless OpenGL normals and packed linear AO/roughness/metalness.
- 23.03 MiB of unique source colour/normal/roughness maps becomes 5.72 MiB of
  runtime maps, including the derived masonry set and worn paint.
- Repeat variants share texture image sources. Anisotropy is capped at 4.
- Materials retain physical tiling scales. World-space damp and colour variation
  soften obvious repetition without extra lights, geometry, or decal draws.
- Concrete and timber roughness has a dry lower bound; damp asphalt retains its
  separate sheen. Window reflections, car paint, cover blocks, crates, and metal
  fixtures have been refined as part of the material pass.
- The default cinematic grade now retains shadow detail and natural colour instead
  of stacking heavy exposure reduction, black crush, desaturation, and CSS dimming.
  Existing player brightness and explicit developer overrides still apply.

The package is compressed for transfer. WebP does **not** provide GPU block
compression; decoded dimensions and mipmaps still determine GPU memory use.

## Rebuilding

Download and extract the ambientCG 1K-JPG archives for Asphalt012, PavingStones036,
Bricks026, Concrete023, and Wood049 into one source directory. Keep their original
archive folder names. Concrete034 and Metal063 use the existing source maps in
`assets/textures/floor` and `assets/textures/wall`.

```powershell
npm run textures:map -- E:/workspace/unknw-texture-sources
npm run photos:map
npm run photos:map -- --game
```

`src/map_photo.html` renders the actual map builders and HDR illumination without
combat or the game's postprocessing, for material inspection. The photography
script can serve browser requests from disk, so it needs no localhost server.
`--game` boots the real game and captures its camera and postprocessing with HUD
and overlay elements hidden. Captures live in `docs/screenshots/photoreal/`.

## Verification

The material preview rendered 162 draw calls and 256,188 triangles, with 38 live
textures. Every photographic material decoded successfully; colour maps were
sRGB, data maps linear, and packed textures shared AO/roughness inputs. No browser
JavaScript or shader errors were recorded. These are scene diagnostics, not an FPS
benchmark. Game-mode photography also reached gameplay and captured three views.

The underlying building, tree, and car geometry remains stylised. This pass improves
surface realism; it does not turn the entire scene into a photogrammetry environment.
