// The avenue's reflection probe (the "street look" trial).
//
// A real-time reflection of the street would mean drawing the whole city a second time every frame.
// Instead the city is photographed ONCE into a small cube from the middle of the avenue, prefiltered
// for every roughness like the sky light is, and the wet road and paving read it with box projection
// (exterior_map.js useStreetProbe): a ray off the road is followed to the box of the street's fronts,
// so a window or sign shows in the puddles under where it really is and slides correctly as you move.
//
// Cost: nothing per frame but one extra texture read on the road. When the weather changes the picture
// is taken again, one cube face every third frame over 21 frames, so no frame pays more than ~1/6 of a bake.
// The near plane (30 m) leaves out everything standing in the avenue (statue, cars, people, rain):
// those would only smear over the fronts, since the box projection puts every reflection on the box.
// No light is added or toggled, so the shader cache's light count never changes.
import type * as ThreeTypes from "three";

export interface StreetProbeHolder {
  probe: { value: any }; mix: { value: number };
  pos: { value: ThreeTypes.Vector3 };
}

export function createStreetProbe(THREE: typeof ThreeTypes, renderer: any, scene: ThreeTypes.Scene, holder: StreetProbeHolder,
  opts: { strength?: number; hide?: () => ThreeTypes.Object3D[]; layers?: number; ownPrograms?: boolean } = {}) {
  const SIZE = 256; // must match the sky light's PMREM (fromScene: 256), so the road's shader program is unchanged
  const cube = new THREE.WebGLCubeRenderTarget(SIZE, { type: THREE.HalfFloatType, generateMipmaps: false,
    minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, colorSpace: THREE.LinearSRGBColorSpace });
  const eye = new THREE.CubeCamera(30, 480, cube);
  eye.position.copy(holder.pos.value);
  eye.updateMatrixWorld(true);
  // Lights are counted only on the layers the camera sees, and that count is part of every shader: the six
  // face cameras must see exactly the game camera's layers, or every material links again for them.
  if (opts.layers !== undefined) for (const c of eye.children) (c as any).layers.mask = opts.layers;
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileCubemapShader();
  let out: any = null;
  let face = -1; // -1 idle; 0..5 taking faces; 6 prefiltering
  let hidden: { o: ThreeTypes.Object3D; v: boolean }[] = [];

  // Anything whose shader the main view has never linked (pooled effects, the interior slab seen through
  // the gates) would link a new program here, ~0.5 s each. Those stay out of the picture.
  // Without the finishing passes (lower levels) the screen and this picture need a program each, so there only what the
  // first picture held may be in the later ones: rain and crew would link theirs in the middle of a wave.
  const taken = new WeakSet<object>(); let first = true;
  const linked = (m: any) => !m || (!!renderer.properties.get(m)?.currentProgram && (first || !opts.ownPrograms || taken.has(m)));
  const holdsLight = (o: any) => { let l = false; o.traverse((c: any) => { if (c.isLight) l = true; }); return l; };
  let unlinked: ThreeTypes.Object3D[] = [];
  function hideActors() {
    unlinked = [];
    scene.traverseVisible((o: any) => {
      if (!(o.isMesh || o.isPoints || o.isLine || o.isSprite)) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      if (!mats.every(linked) && !holdsLight(o)) unlinked.push(o);
    });
    // Never hide anything that carries a light: the visible-light count is baked into every shader, and one light
    // fewer for these six renders relinked ~70 programs (35 s of loading). Those are left to the near plane.
    if (first && opts.ownPrograms) scene.traverseVisible((o: any) => { for (const m of Array.isArray(o.material) ? o.material : [o.material]) if (m && linked(m)) taken.add(m); });
    hidden = [...(opts.hide?.() ?? []).filter(o => o && !holdsLight(o)), ...unlinked].map(o => ({ o, v: o.visible }));
    for (const h of hidden) h.o.visible = false;
  }
  function restore() { for (const h of hidden) h.o.visible = h.v; hidden = []; }
  function shoot(i: number) {
    if (eye.coordinateSystem !== renderer.coordinateSystem) { eye.coordinateSystem = renderer.coordinateSystem; eye.updateCoordinateSystem(); }
    const old = renderer.getRenderTarget(), oldFace = renderer.getActiveCubeFace(), oldMip = renderer.getActiveMipmapLevel();
    const xr = renderer.xr.enabled; renderer.xr.enabled = false;
    const auto = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false; // the sun's shadow is static: never redraw it six times
    hideActors();
    renderer.setRenderTarget(cube, i);
    renderer.render(scene, eye.children[i]);
    restore();
    renderer.shadowMap.autoUpdate = auto; renderer.xr.enabled = xr;
    renderer.setRenderTarget(old, oldFace, oldMip);
  }
  function filter() {
    out = pmrem.fromCubemap(cube.texture, out);
    holder.probe.value = out.texture;
    holder.mix.value = opts.strength ?? 1;
  }
  return {
    /** Takes the whole picture now (boot). */
    bakeNow() { for (let i = 0; i < 6; i++) shoot(i); filter(); face = -1; first = false; },
    /** Starts a spread-out retake; step() finishes it over the next frames. */
    retake() { if (face < 0) face = 0; },
    busy: () => face >= 0,
    step() {
      if (face < 0) return;
      if (face < 6) shoot(face++);
      else { filter(); face = -1; }
    },
    setStrength(k: number) { opts.strength = k; if (out) holder.mix.value = k; },
    texture: () => out?.texture ?? null,
    lastSkipped: () => unlinked.length,
  };
}
