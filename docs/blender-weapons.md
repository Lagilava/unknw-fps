# Blender weapons

All nine guns are scripted in Blender 5.3 and exported to
`assets/models/weapons/<kind>-reload.glb`, next to an editable `.blend`.

| Script | Builds |
|---|---|
| `src/scripts/blender-longguns.py` | rifle, shotgun, sniper, smg, lmg, dmr, flak |
| `src/scripts/blender-arsenal.py` | pistol, akimbo |
| `src/scripts/gunsmith.py` | shared modelling kit, surfaces and texture baking |

```sh
python src/scripts/blender-longguns.py shotgun --draft --out /tmp/preview   # quick 512 px look
python src/scripts/blender-longguns.py                                      # all seven, 1024 px
node src/scripts/pack-weapons.mjs assets/models/weapons/*-reload.glb        # always run last
```

Use `pip install bpy==5.3.1` (Python 3.13), or `blender --background --python <script> -- shotgun`.

- Coordinates are game coordinates: X to the muzzle, Y up, Z to the shooter's right.
- Each gun is one material (colour, roughness/metal, normal; wear and grime are baked in)
  and one mesh per moving pivot. Add surfaces to `SURFACES`, not new runtime materials.
- The game looks up `ReloadMagazine`, `ReloadMagazineLeft/Right`, `ChargingHandle`,
  `AkimboLeftGrip` and `AkimboRightGrip` by name. Do not rename them.
- Size in the player's hands is `length` (metres) in `WEAPON_HAND_FITS`
  (`src/modules/weapon_hand_fit.ts`); `right` / `left` are the palm points on the model.
  Resizing a gun never needs a re-export.
- If a GLB fails to load, the old procedural gun stays visible.
