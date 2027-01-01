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

/**
 * Lets the graphics chip filter the sun's shadows itself. three reads 16 packed depths per pixel and compares
 * them one by one. Four hardware compares, placed and weighted between the texels, add up to the very same soft
 * edge. Call before any compile; keepStillShadows then hands the shaders the map's depth.
 */
export function hardwareShadows(THREE: typeof ThreeTypes) {
  const chunks = THREE.ShaderChunk as any, old = chunks.shadowmap_pars_fragment as string;
  const sampler = "uniform sampler2D directionalShadowMap[", hook = "\tvec2 cubeToUV(";
  if (old.includes("uniform sampler2DShadow directionalShadowMap[")) return true;
  if (!old.includes(sampler) || !old.includes(hook)) return false;
  chunks.shadowmap_pars_fragment = old.replace(sampler, "uniform sampler2DShadow directionalShadowMap[").replace(hook, /* glsl */`
	float getShadow( sampler2DShadow shadowMap, vec2 shadowMapSize, float shadowIntensity, float shadowBias, float shadowRadius, vec4 shadowCoord ) {
		vec3 p = shadowCoord.xyz / shadowCoord.w;
		p.z += shadowBias;
		if ( p.x < 0.0 || p.x > 1.0 || p.y < 0.0 || p.y > 1.0 || p.z > 1.0 ) return 1.0;
		#ifdef SHADOWMAP_TYPE_BASIC
			float lit = textureLod( shadowMap, p, 0.0 );
		#else
			// Weights 1-f, 1, 1, f on each axis, as two bilinear reads: one between the first two texels, one between the last two.
			vec2 f = fract( p.xy * shadowMapSize + 0.5 ), base = p.xy * shadowMapSize - f;
			vec2 wa = 2.0 - f, wb = 1.0 + f;
			vec2 a = ( base - 1.0 + 1.0 / wa ) / shadowMapSize, b = ( base + 1.0 + f / wb ) / shadowMapSize;
			float lit = ( wa.x * wa.y * textureLod( shadowMap, vec3( a, p.z ), 0.0 )
				+ wb.x * wa.y * textureLod( shadowMap, vec3( b.x, a.y, p.z ), 0.0 )
				+ wa.x * wb.y * textureLod( shadowMap, vec3( a.x, b.y, p.z ), 0.0 )
				+ wb.x * wb.y * textureLod( shadowMap, vec3( b, p.z ), 0.0 ) ) / 9.0;
		#endif
		return mix( 1.0, lit, shadowIntensity );
	}

${hook}`);
  return true;
}

/** Frames a caster must hold still before it joins the kept part of the shadow map: a few for
 *  the world, longer for something that has already been seen moving. */
const SUN_STEP_MS = 50; // how often the still shadows follow a moving sun: drawn a share a frame, so no frame costs more than its neighbours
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
 * While the sun itself moves (the 6 s of a weather change) the still ones follow it about twenty times a second, in a third
 * map that is drawn a share a frame and then takes the second one's place;
 * in between, bodies are drawn every frame under the sun the map was made with, so they never lag.
 */
export function keepStillShadows(THREE: typeof ThreeTypes, renderer: any) {
  const shadowMap = renderer.shadowMap, drawAll = shadowMap.render, gl: WebGL2RenderingContext = renderer.getContext();
  const known = new WeakMap<object, Caster>();
  const still: any[] = [], moving: any[] = [];
  const sunNow = new Float32Array(35), sunKept = new Float32Array(35);
  const centre = new THREE.Vector3(), sphere = new THREE.Sphere();
  type Box = [number, number, number, number];
  let kept: any = null, keptFor: any = null, valid = false, frame = 0, stillCount = 0;
  /** The next map of still shadows, on its way while the sun moves. `at` counts the casters already in it. */
  let next: any = null, coming: { sun: ReturnType<typeof place>; list: any[]; weight: number; at: number; done: number } | null = null, lastAt = 0, frameMs = 16;
  let dirty: Box[] | null = null; // where bodies were drawn last frame; null = everywhere
  const stats = { still: 0, moving: 0, rebuilds: 0, mode: "off" };

  // With hardwareShadows() the shaders read the map's depth, not its packed colours.
  const byDepth = (THREE.ShaderChunk as any).shadowmap_pars_fragment.includes("uniform sampler2DShadow directionalShadowMap[");
  const faces = new WeakMap<object, any>(), DEPTH = byDepth ? gl.DEPTH_BUFFER_BIT : gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT;
  function newMap(w: number, h: number) {
    const map: any = new THREE.WebGLRenderTarget(w, h, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    if (byDepth) {
      const depth: any = map.depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);
      depth.compareFunction = THREE.LessEqualCompare;
      depth.minFilter = depth.magFilter = THREE.LinearFilter;
    }
    return map;
  }
  /** Draw into the real map, then show the shaders its depth in place of its colours. */
  function draw(lights: any[], work: () => void) {
    if (!byDepth) return work();
    for (const { shadow } of lights) {
      shadow.map = shadow.map?.real ?? shadow.map;
      if (!shadow.map) { shadow.map = newMap(shadow.mapSize.x, shadow.mapSize.y); shadow.camera.updateProjectionMatrix(); }
    }
    try { work(); } finally {
      for (const { shadow } of lights) {
        const real = shadow.map;
        let face = faces.get(real);
        if (!face) faces.set(real, face = { real, texture: real.depthTexture, width: real.width, height: real.height, dispose: () => { real.depthTexture.dispose(); real.dispose(); } });
        shadow.map = face;
      }
    }
  }

  /** Where the sun stands and what its shadow map covers. */
  const EDGES = ["left", "right", "top", "bottom", "near", "far"] as const;
  const place = (light: any, cam: any) => ({ sun: light.matrixWorld.toArray(), aim: light.target.matrixWorld.toArray(), edges: EDGES.map((k) => cam[k] as number) });
  function put(light: any, cam: any, p: ReturnType<typeof place>) {
    light.matrixWorld.fromArray(p.sun); light.target.matrixWorld.fromArray(p.aim);
    EDGES.forEach((k, i) => { cam[k] = p.edges[i]; }); cam.updateProjectionMatrix();
  }
  let held: ReturnType<typeof place>;
  const forget = () => { valid = false; };
  renderer.domElement.addEventListener("webglcontextrestored", () => { kept?.dispose(); next?.dispose(); kept = next = coming = null; valid = false; });

  function copyMap(from: any, to: any, boxes: Box[] | null) {
    const w = to.width, h = to.height, handle = (t: any) => renderer.properties.get(t).__webglFramebuffer;
    renderer.setRenderTarget(to);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, handle(from));
    for (const [x0, y0, x1, y1] of boxes ?? [[0, 0, w, h] as Box]) {
      gl.blitFramebuffer(x0, y0, x1, y1, x0, y0, x1, y1, DEPTH, gl.NEAREST);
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
      if (o.isSkinnedMesh) {
        // A rig's origin says little about where its body is: go by the bones.
        for (const bone of o.skeleton.bones) { // in line: a helper that changed these numbers made every one of them an object
          centre.setFromMatrixPosition(bone.matrixWorld).applyMatrix4(cam.matrixWorldInverse);
          x0 = Math.min(x0, centre.x); x1 = Math.max(x1, centre.x); y0 = Math.min(y0, centre.y); y1 = Math.max(y1, centre.y);
        }
      } else {
        if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
        sphere.copy(o.geometry.boundingSphere).applyMatrix4(o.matrixWorld);
        centre.copy(sphere.center).applyMatrix4(cam.matrixWorldInverse); r = sphere.radius + .1;
        x0 = x1 = centre.x; y0 = y1 = centre.y;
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

  /** Draws just these. three looks for casters through the whole scene, thousands of parts: here it gets the list. */
  const NONE: any[] = [];
  const few: any = { visible: true, layers: new THREE.Layers(), children: NONE, isScene: false };
  function drawOnly(list: any[], lights: any[], camera: any) {
    const kin: any[] = [];
    // The ones that are drawn alike together: a depth material that goes back and forth between bodies and boxes is looked up anew each time.
    few.children = [...list].sort((a, b) => kindOf(a) - kindOf(b));
    for (const o of list) if (o.children.length) { kin.push(o, o.children); o.children = NONE; }
    try { drawAll.call(shadowMap, lights, few, camera); }
    finally { few.children = NONE; for (let i = 0; i < kin.length; i += 2) kin[i].children = kin[i + 1]; }
  }
  const kindOf = (o: any) => (o.isSkinnedMesh ? 1 : 0) + (o.isInstancedMesh ? 2 : 0) + (o.instanceColor ? 4 : 0) + (o.geometry.morphAttributes.position ? 8 : 0);

  function drawWithout(hidden: any[], lights: any[], scene: any, camera: any) {
    for (const o of hidden) o.castShadow = false;
    try { drawAll.call(shadowMap, lights, scene, camera); }
    finally { for (const o of hidden) o.castShadow = true; }
  }

  /**
   * A body in several materials was drawn once per material into the shadow map, where only its shape counts. If all of them
   * would leave the same depth and together they are the whole body, one of them draws it in one go, in its `shadowShape` if it has one.
   */
  const whole = new WeakMap<object, any>();
  function oneMaterial(o: any) {
    let m = whole.get(o);
    if (m === undefined || (m && !o.material.includes(m))) {
      const list = o.material as any[], groups = o.geometry.groups, first = list[0], size = (o.geometry.index ?? o.geometry.attributes.position).count;
      const plain = (x: any) => x.visible && !x.alphaTest && !x.alphaMap && !x.wireframe && !x.displacementMap && !x.clippingPlanes?.length
        && x.side === first.side && x.shadowSide === first.shadowSide;
      let at = 0;
      const joined = groups.every((g: any) => { const next = g.start === at; at += g.count; return next; }) && at === size;
      whole.set(o, m = joined && !o.customDepthMaterial && list.every(plain) ? first : null);
    }
    return m;
  }
  function drawMoving(lights: any[], camera: any) {
    const changed: any[] = [];
    for (const o of moving) if (Array.isArray(o.material)) { const one = oneMaterial(o); if (one) { changed.push(o, o.material, o.geometry); o.material = one; o.geometry = o.geometry.userData.shadowShape ?? o.geometry; } }
    try { drawOnly(moving, lights, camera); }
    finally { for (let i = 0; i < changed.length; i += 3) { changed[i].material = changed[i + 1]; changed[i].geometry = changed[i + 2]; } }
  }

  shadowMap.render = function (lights: any[], scene: any, camera: any) {
    if (lights.length) draw(lights, () => render(lights, scene, camera)); // none: full-screen passes and previews
  };
  function render(lights: any[], scene: any, camera: any) {
    const light = lights[0], shadow = light.shadow;
    frame++;
    collect(scene, camera.layers); // always: skipHiddenSurfaces works from this list too
    if (!shadowMap.enabled || !shadowMap.autoUpdate || lights.length !== 1 || !light.isDirectionalLight || shadowMap.type === THREE.VSMShadowMap) {
      forget(); stats.mode = "three";
      return drawAll.call(shadowMap, lights, scene, camera);
    }
    if (still.length !== stillCount) { stillCount = still.length; valid = false; }
    if (!valid) coming = null;
    stats.still = still.length; stats.moving = moving.length;

    const cam = shadow.camera;
    sunNow.set(light.matrixWorld.elements, 0); sunNow.set(light.target.matrixWorld.elements, 16);
    sunNow[32] = cam.left * 3 + cam.right; sunNow[33] = cam.top * 3 + cam.bottom; sunNow[34] = cam.near * 3 + cam.far;
    let sunMoved = false;
    for (let i = 0; i < 35; i++) if (sunNow[i] !== sunKept[i]) { sunMoved = true; break; }
    // Nothing worth keeping yet: the ordinary way.
    if (!still.length || !shadow.map) { sunKept.set(sunNow); held = place(light, cam); valid = false; stats.mode = "all"; dirty = null; return drawAll.call(shadowMap, lights, scene, camera); }
    const now = performance.now();
    frameMs += (Math.min(100, now - lastAt) - frameMs) * .2; lastAt = now;
    if (sunMoved && valid && keptFor === shadow.map
      && Math.hypot(sunNow[12] - sunKept[12], sunNow[13] - sunKept[13], sunNow[14] - sunKept[14]) < 30) { // a sweep, not a cut to another sky
      const exact = place(light, cam);
      try {
        if (follow(lights, camera, shadow, exact)) { sunKept.set(comingSun); held = coming!.sun; coming = null; [kept, next] = [next, kept]; dirty = null; stats.rebuilds++; }
        put(light, cam, held);
        fill(lights, scene, camera, shadow);
      } finally { put(light, cam, exact); }
      stats.mode = "held";
      return;
    }
    coming = null;
    if (sunMoved) { sunKept.set(sunNow); held = place(light, cam); valid = false; }
    fill(lights, scene, camera, shadow);
  }
  /** Draws the next share of the still casters under the sun the coming map was begun with. True when it is complete. */
  const comingSun = new Float32Array(35);
  const cost = (o: any) => 3000 + (o.geometry.index ?? o.geometry.attributes.position).count * (o.isInstancedMesh ? o.count : 1); // a draw has its own price
  function follow(lights: any[], camera: any, shadow: any, exact: ReturnType<typeof place>) {
    const light = lights[0], cam = shadow.camera, map = shadow.map, before = renderer.getRenderTarget(), face = renderer.getActiveCubeFace(), mip = renderer.getActiveMipmapLevel();
    if (!next || next.width !== map.width || next.height !== map.height) { next?.dispose(); next = newMap(map.width, map.height); renderer.initRenderTarget(next); coming = null; }
    if (!coming) { coming = { sun: exact, list: [...still], weight: still.reduce((sum, o) => sum + cost(o), 0), at: 0, done: 0 }; comingSun.set(sunNow); }
    const share = coming.weight / Math.min(8, Math.max(3, Math.round(SUN_STEP_MS / frameMs))), first = coming.at, upTo = coming.done + share;
    while (coming.at < coming.list.length && (coming.at === first || coming.done < upTo)) coming.done += cost(coming.list[coming.at++]);
    const clear = renderer.clear;
    put(light, cam, coming.sun);
    shadow.map = next;
    if (first) renderer.clear = () => {};
    try { drawOnly(coming.list.slice(first, coming.at), lights, camera); }
    finally { renderer.clear = clear; shadow.map = map; }
    renderer.setRenderTarget(before, face, mip);
    return coming.at >= coming.list.length;
  }
  function fill(lights: any[], scene: any, camera: any, shadow: any) {
    const map = shadow.map, before = renderer.getRenderTarget(), face = renderer.getActiveCubeFace(), mip = renderer.getActiveMipmapLevel();
    if (!kept || kept.width !== map.width || kept.height !== map.height || keptFor !== map) {
      kept?.dispose();
      kept = newMap(map.width, map.height);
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
      try { drawMoving(lights, camera); } finally { renderer.clear = clear; }
    }
    renderer.setRenderTarget(before, face, mip);
  }
  return { stats, still: still as readonly any[], forget, drawAll: (lights: any[], scene: any, camera: any) => { forget(); dirty = null; draw(lights, () => drawAll.call(shadowMap, lights, scene, camera)); } };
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
  const depthMaterial = (side: ThreeTypes.Side, back: number) => new THREE.MeshBasicMaterial({
    colorWrite: false, side, fog: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: 1 + back, polygonOffsetUnits: 4 + back });
  const materials = new Map<number, ThreeTypes.Material>();
  const doubles = new Map<any, any>(), stats = { occluders: 0, enabled: true };
  /** Big still things that cast no shadow (the slab, house fronts, the far city) say so with `userData.hides`. */
  let big: any[] = [], lookAgain = 0;

  /** Only solid surfaces that sit exactly where their geometry says, or a hair nearer (layerSurface): a shader that moves vertices must not qualify
   *  (the swaying leaves are cut out with alphaTest, so they do not). */
  const solid = (m: any) => m.visible && !m.transparent && m.opacity >= 1 && !m.alphaTest && !m.alphaMap && !m.alphaHash && !m.wireframe
    && !m.displacementMap && m.colorWrite && m.depthWrite && m.depthTest;
  const shown = (o: any, scene: any) => { for (; o; o = o.parent) { if (!o.visible) return false; if (o === scene) return true; } return false; };

  function gather(scene: any) {
    for (const d of doubles.values()) d.visible = false;
    stats.occluders = 0;
    if (lookAgain-- <= 0) { big = []; lookAgain = 120; scene.traverse((o: any) => { if (o.isMesh && o.userData.hides) big.push(o); }); }
    for (const list of [still, big]) for (const o of list) {
      if (list === big && o.castShadow && doubles.get(o)?.visible) continue; // already among the casters
      if (o.userData.hidesLittle || o.isBatchedMesh || !solid(o.material) || !shown(o, scene)) continue;
      let d = doubles.get(o);
      if (!d || d.geometry !== o.geometry) {
        if (d) depthScene.remove(d);
        d = o.isInstancedMesh ? new THREE.InstancedMesh(o.geometry, undefined, 0) : new THREE.Mesh(o.geometry);
        d.matrixAutoUpdate = d.matrixWorldAutoUpdate = false;
        doubles.set(o, d); depthScene.add(d);
      }
      if (o.isInstancedMesh) { d.instanceMatrix = o.instanceMatrix; d.count = o.count; d.boundingSphere = o.boundingSphere; }
      // The ground is pushed back a little by its own material: keep its depth behind that too.
      const m = o.material, back = m.polygonOffset && m.polygonOffsetUnits > 0 ? 2 : 0, kind = m.side * 4 + back + (o.isInstancedMesh ? 16 : 0); // one that has to serve both kinds is looked up anew at each change
      if (!materials.has(kind)) materials.set(kind, depthMaterial(m.side, back));
      d.material = materials.get(kind);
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

/**
 * From the grade on, the picture is finished colour: 8 bits a channel, like the canvas. The composer's own buffers are
 * twice that size, for light brighter than white. Handing the finished picture on in buffers of its own size halves
 * what the passes after the grade have to fetch, which is what holds a built-in chip back.
 * `passes` are the grade and everything after it, in order.
 */
export function keepFinishedPictureSmall(THREE: typeof ThreeTypes, passes: any[]) {
  const targets = [0, 1].map(() => new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false }));
  let latest: any = null;
  passes.forEach((pass, i) => {
    const draw = pass.render;
    pass.render = function (renderer: any, _write: any, read: any, ...rest: any[]) {
      const from = i && latest ? latest : read, to = targets[i % 2];
      if (!this.renderToScreen) to.setSize(read.width, read.height);
      draw.call(this, renderer, to, from, ...rest);
      latest = to;
    };
  });
  return targets;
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
