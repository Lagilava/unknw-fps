// Work the WebGL renderer can skip without changing a single pixel.
import type * as ThreeTypes from "three";

/**
 * Lights that add nothing to a pixel (switched off, or out of range) skip their shading.
 * The light count is fixed so shaders never relink, which leaves several pooled lights at zero
 * most of the time; three still runs the full surface maths for each. Call before any compile.
 */
export function skipIdleLights(THREE: typeof ThreeTypes) {
  const chunks = THREE.ShaderChunk as any;
  if (chunks.lights_fragment_begin.includes("if ( directLight.visible ) RE_Direct(")) return;
  chunks.lights_fragment_begin = chunks.lights_fragment_begin.replace(/RE_Direct\( directLight/g, "if ( directLight.visible ) RE_Direct( directLight");
}

/** Frames a caster must hold still before it joins the kept part of the shadow map: a few for
 *  the world, longer for something that has already been seen moving. */
const SETTLE_FRAMES = 10, SETTLE_AFTER_MOVING = 150;
/** How far a body's surface can stand off its bones (cloaks, plates, hands), in metres. */
const SKIN_MARGIN = 1.2;

interface Caster { seen: number; still: number; matrix: Float32Array; stamp: number; settled: boolean; mover: boolean }

/**
 * Keeps the sun shadows of everything that stands still, and redraws only what moves on top.
 *
 * three redraws every caster every frame. Here the still ones (the building, the street, parked cars)
 * are drawn once into a second map. Each frame then puts that back where bodies were drawn last time
 * and draws the moving casters over it, so the finished map is the same one three would have made.
 * While the sun itself moves (a weather change) three's own path runs untouched.
 */
export function keepStillShadows(THREE: typeof ThreeTypes, renderer: any) {
  const shadowMap = renderer.shadowMap, drawAll = shadowMap.render, gl: WebGL2RenderingContext = renderer.getContext();
  const known = new WeakMap<object, Caster>();
  const still: any[] = [], moving: any[] = [];
  const sunNow = new Float32Array(35), sunKept = new Float32Array(35);
  const centre = new THREE.Vector3(), sphere = new THREE.Sphere();
  type Box = [number, number, number, number];
  let kept: any = null, keptFor: any = null, valid = false, frame = 0, stillCount = 0, sunStill = 0;
  let dirty: Box[] | null = null; // where bodies were drawn last frame; null = everywhere
  const stats = { still: 0, moving: 0, rebuilds: 0, mode: "off" };

  const forget = () => { valid = false; };
  renderer.domElement.addEventListener("webglcontextrestored", () => { kept?.dispose(); kept = null; valid = false; });

  function copyMap(from: any, to: any, boxes: Box[] | null) {
    const w = to.width, h = to.height, handle = (t: any) => renderer.properties.get(t).__webglFramebuffer;
    renderer.setRenderTarget(to);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, handle(from));
    for (const [x0, y0, x1, y1] of boxes ?? [[0, 0, w, h] as Box]) {
      gl.blitFramebuffer(x0, y0, x1, y1, x0, y0, x1, y1, gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT, gl.NEAREST);
    }
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, handle(to)); // what three believes is bound
  }

  /** Has this caster moved, changed shape or just appeared? */
  function sort(o: any) {
    const m = o.matrixWorld.elements;
    const stamp = (o.geometry.attributes.position?.version ?? 0) + (o.instanceMatrix?.version ?? 0) * 1e3 + (o.count ?? 0) * 1e6 + o.material.id * 1e9;
    let c = known.get(o);
    if (!c) known.set(o, c = { seen: 0, still: 0, matrix: new Float32Array(16).fill(NaN), stamp: NaN, settled: false, mover: false });
    let same = c.stamp === stamp && c.seen === frame - 1;
    for (let i = 0; same && i < 16; i++) if (c.matrix[i] !== Math.fround(m[i])) same = false;
    if (!same) { c.mover = c.seen > 0; c.matrix.set(m); c.stamp = stamp; }
    c.seen = frame;
    c.still = same ? c.still + 1 : 0;
    const settled = !o.isSkinnedMesh && !o.morphTargetInfluences && c.still >= (c.mover ? SETTLE_AFTER_MOVING : SETTLE_FRAMES);
    if (settled !== c.settled) { c.settled = settled; valid = false; }
    (settled ? still : moving).push(o);
  }

  function collect(scene: any, layers: any) {
    still.length = moving.length = 0;
    const walk = (o: any) => {
      if (o.visible === false) return;
      if (o.castShadow && (o.isMesh || o.isLine || o.isPoints) && o.layers.test(layers)) {
        if (o.isMesh && !Array.isArray(o.material)) sort(o); else moving.push(o);
      }
      for (const child of o.children) walk(child);
    };
    walk(scene);
  }

  /** The part of the map the moving casters can touch. */
  function footprint(shadow: any, size: number): Box[] | null {
    const cam = shadow.camera, perMetre = size / (cam.right - cam.left), perMetreY = size / (cam.top - cam.bottom), boxes: Box[] = [];
    for (const o of moving) {
      if (o.isInstancedMesh || !o.isMesh) return null;
      let r = SKIN_MARGIN, x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      const reach = () => {
        centre.applyMatrix4(cam.matrixWorldInverse);
        x0 = Math.min(x0, centre.x); x1 = Math.max(x1, centre.x); y0 = Math.min(y0, centre.y); y1 = Math.max(y1, centre.y);
      };
      if (o.isSkinnedMesh) {
        // A rig's origin says little about where its body is: go by the bones.
        for (const bone of o.skeleton.bones) { centre.setFromMatrixPosition(bone.matrixWorld); reach(); }
      } else {
        if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
        sphere.copy(o.geometry.boundingSphere).applyMatrix4(o.matrixWorld);
        centre.copy(sphere.center); r = sphere.radius + .1; reach();
      }
      const b: Box = [
        Math.max(0, Math.floor((x0 - r - cam.left) * perMetre)), Math.max(0, Math.floor((y0 - r - cam.bottom) * perMetreY)),
        Math.min(size, Math.ceil((x1 + r - cam.left) * perMetre)), Math.min(size, Math.ceil((y1 + r - cam.bottom) * perMetreY)),
      ];
      if (!(b[2] > b[0] && b[3] > b[1])) continue;
      // Parts of one body overlap: grow a box instead of adding dozens.
      const near = boxes.find((q) => b[0] <= q[2] && b[2] >= q[0] && b[1] <= q[3] && b[3] >= q[1]);
      if (near) { near[0] = Math.min(near[0], b[0]); near[1] = Math.min(near[1], b[1]); near[2] = Math.max(near[2], b[2]); near[3] = Math.max(near[3], b[3]); }
      else boxes.push(b);
    }
    return boxes;
  }

  function drawWithout(hidden: any[], lights: any[], scene: any, camera: any) {
    for (const o of hidden) o.castShadow = false;
    try { drawAll.call(shadowMap, lights, scene, camera); }
    finally { for (const o of hidden) o.castShadow = true; }
  }

  shadowMap.render = function (lights: any[], scene: any, camera: any) {
    if (!lights.length) return; // full-screen passes and previews: nothing to draw, nothing to forget
    const light = lights[0], shadow = light.shadow;
    frame++;
    collect(scene, camera.layers); // always: skipHiddenSurfaces works from this list too
    if (!shadowMap.enabled || !shadowMap.autoUpdate || lights.length !== 1 || !light.isDirectionalLight || shadowMap.type === THREE.VSMShadowMap) {
      forget(); stats.mode = "three";
      return drawAll.call(shadowMap, lights, scene, camera);
    }
    if (still.length !== stillCount) { stillCount = still.length; valid = false; }
    stats.still = still.length; stats.moving = moving.length;

    const cam = shadow.camera;
    sunNow.set(light.matrixWorld.elements, 0); sunNow.set(light.target.matrixWorld.elements, 16);
    sunNow[32] = cam.left * 3 + cam.right; sunNow[33] = cam.top * 3 + cam.bottom; sunNow[34] = cam.near * 3 + cam.far;
    let sunMoved = false;
    for (let i = 0; i < 35; i++) if (sunNow[i] !== sunKept[i]) { sunMoved = true; break; }
    if (sunMoved) { sunKept.set(sunNow); sunStill = 0; valid = false; } else sunStill++;
    // Nothing worth keeping yet, or the sun is on the move: the ordinary way.
    if (sunStill < 3 || !still.length || !shadow.map) { stats.mode = "all"; dirty = null; return drawAll.call(shadowMap, lights, scene, camera); }

    const map = shadow.map, before = renderer.getRenderTarget(), face = renderer.getActiveCubeFace(), mip = renderer.getActiveMipmapLevel();
    if (!kept || kept.width !== map.width || kept.height !== map.height || keptFor !== map) {
      kept?.dispose();
      kept = new THREE.WebGLRenderTarget(map.width, map.height, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
      renderer.initRenderTarget(kept);
      keptFor = map; valid = false;
    }
    if (!valid) {
      drawWithout(moving, lights, scene, camera);
      copyMap(map, kept, null);
      valid = true; stats.rebuilds++; stats.mode = "rebuild";
    } else {
      copyMap(kept, map, dirty);
      stats.mode = "kept";
    }
    dirty = footprint(shadow, map.width);
    if (moving.length) {
      const clear = renderer.clear;
      renderer.clear = () => {}; // the still shadows are already in the map
      try { drawWithout(still, lights, scene, camera); } finally { renderer.clear = clear; }
    }
    renderer.setRenderTarget(before, face, mip);
  };
  return { stats, still: still as readonly any[], forget, drawAll: (lights: any[], scene: any, camera: any) => { forget(); dirty = null; drawAll.call(shadowMap, lights, scene, camera); } };
}

/**
 * Draws the depth of everything that stands still before the scene itself, so walls and shop fronts
 * hidden behind others are never shaded. The surface shaders are by far the biggest cost of a frame,
 * and from the street more than half of that went on pixels that were painted over again.
 * The depth is pushed a hair away from the camera, so the visible surface always passes.
 */
export function skipHiddenSurfaces(THREE: typeof ThreeTypes, renderPass: any, still: readonly any[]) {
  const depthScene = new THREE.Scene(), ink = new THREE.Color();
  depthScene.matrixWorldAutoUpdate = false;
  const depthMaterial = (side: ThreeTypes.Side) => new THREE.MeshBasicMaterial({
    colorWrite: false, side, fog: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 4 });
  const materials = new Map<ThreeTypes.Side, ThreeTypes.Material>();
  const doubles = new Map<any, any>(), stats = { occluders: 0, enabled: true };

  /** Only solid surfaces that sit exactly where their geometry says: a shader that moves vertices must not qualify
   *  (the swaying leaves are cut out with alphaTest, so they do not). */
  const solid = (m: any) => m.visible && !m.transparent && m.opacity >= 1 && !m.alphaTest && !m.alphaMap && !m.alphaHash && !m.wireframe
    && !m.displacementMap && !m.polygonOffset && m.colorWrite && m.depthWrite && m.depthTest;
  const shown = (o: any, scene: any) => { for (; o; o = o.parent) { if (!o.visible) return false; if (o === scene) return true; } return false; };

  function gather(scene: any) {
    for (const d of doubles.values()) d.visible = false;
    stats.occluders = 0;
    for (const o of still) {
      if (o.isBatchedMesh || !solid(o.material) || !shown(o, scene)) continue;
      let d = doubles.get(o);
      if (!d || d.geometry !== o.geometry) {
        if (d) depthScene.remove(d);
        d = o.isInstancedMesh ? new THREE.InstancedMesh(o.geometry, undefined, 0) : new THREE.Mesh(o.geometry);
        d.matrixAutoUpdate = d.matrixWorldAutoUpdate = false;
        doubles.set(o, d); depthScene.add(d);
      }
      if (o.isInstancedMesh) { d.instanceMatrix = o.instanceMatrix; d.count = o.count; d.boundingSphere = o.boundingSphere; }
      const side = o.material.side;
      if (!materials.has(side)) materials.set(side, depthMaterial(side));
      d.material = materials.get(side);
      d.matrixWorld.copy(o.matrixWorld); d.layers.mask = o.layers.mask; d.frustumCulled = o.frustumCulled; d.visible = true;
      stats.occluders++;
    }
    for (const [o, d] of doubles) if (!d.visible && !o.parent) { depthScene.remove(d); doubles.delete(o); }
  }

  const draw = renderPass.render;
  renderPass.render = function (renderer: any, writeBuffer: any, readBuffer: any, ...rest: any[]) {
    const { scene, camera } = this, background = scene.background;
    if (stats.enabled) gather(scene); else stats.occluders = 0;
    if (!stats.occluders || this.renderToScreen || (background && !background.isColor)) return draw.call(this, renderer, writeBuffer, readBuffer, ...rest);
    const autoClear = renderer.autoClear, alpha = renderer.getClearAlpha();
    renderer.getClearColor(ink);
    // three clears again whenever the scene has a background colour, so clear with it here instead.
    if (background) renderer.setClearColor(background, 1);
    renderer.autoClear = false;
    renderer.setRenderTarget(readBuffer);
    renderer.clear();
    camera.updateWorldMatrix(true, false);
    renderer.render(depthScene, camera);
    scene.background = null; this.clear = false;
    try { draw.call(this, renderer, writeBuffer, readBuffer, ...rest); }
    finally { scene.background = background; this.clear = true; renderer.setClearColor(ink, alpha); renderer.autoClear = autoClear; }
  };
  return { stats };
}

/** The graphics chip the browser is really using, and whether it is the weak one. */
export function graphicsChip(renderer: any): { name: string; weak: "" | "built-in" | "software" } {
  let name = "";
  try {
    const gl = renderer.getContext?.(), info = gl?.getExtension?.("WEBGL_debug_renderer_info");
    name = String(gl?.getParameter?.(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || "");
  } catch (_) { /* hidden by the browser */ }
  // "ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Laptop GPU (0x2520) Direct3D11 ..., D3D11)"
  const short = name.replace(/^ANGLE \([^,]*, */, "").replace(/ *(\(0x|Direct3D|OpenGL|vs_).*$/, "").replace(/^ANGLE Metal Renderer: */, "").trim() || "unknown";
  const weak = /SwiftShader|llvmpipe|Basic Render/i.test(name) ? "software"
    : /Intel.*(HD|UHD|Iris|Graphics)/i.test(name) && !/Arc/i.test(name) || /Radeon(\(TM\))? (Vega \d+ )?Graphics/i.test(name) ? "built-in" : "";
  return { name: short, weak };
}
