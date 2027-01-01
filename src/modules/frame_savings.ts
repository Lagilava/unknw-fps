/**
 * Work the processor does for every frame that changes nothing in the picture. A strong graphics chip waits for the
 * processor in this game, so what is left out here is what makes frames come on time.
 */
import type * as ThreeTypes from "three";

/**
 * Hidden things (guns not in hand, enemies waiting their turn) keep their old places until they are shown again: three works
 * out where every part of them is each frame, about a thousand of them. Whatever is shown is worked out that same frame,
 * because its parent asks for it. All of them still get a turn every 16 frames.
 */
export function skipHiddenParts(THREE: typeof ThreeTypes, scene: any) {
  const plain = THREE.Object3D.prototype.updateMatrixWorld;
  let turn = 0;
  function place(o: any, force: boolean) {
    const own = o.updateMatrixWorld !== plain;
    if (own && !o.isCamera && !o.isSkinnedMesh) { o.updateMatrixWorld(force); return; } // lights' helpers and the like
    if (o.matrixAutoUpdate) o.updateMatrix();
    if (o.matrixWorldNeedsUpdate || force) {
      if (o.matrixWorldAutoUpdate) { if (o.parent) o.matrixWorld.multiplyMatrices(o.parent.matrixWorld, o.matrix); else o.matrixWorld.copy(o.matrix); }
      o.matrixWorldNeedsUpdate = false; force = true;
    }
    const children = o.children;
    for (let i = 0, l = children.length; i < l; i++) { const child = children[i]; if (child.visible || ((turn + child.id) & 15) === 0) place(child, force); }
    if (!own) return;
    if (o.isCamera) o.matrixWorldInverse.copy(o.matrixWorld).invert();
    else if (o.bindMode === THREE.AttachedBindMode) o.bindMatrixInverse.copy(o.matrixWorld).invert();
    else o.bindMatrixInverse.copy(o.bindMatrix).invert();
  }
  scene.updateMatrixWorld = function (force?: boolean) {
    if (force) return plain.call(this, true); // somebody wants everything
    turn++; place2(this);
  };
  // The scene itself has the function above, so it goes the plain way here.
  function place2(root: any) {
    if (root.matrixAutoUpdate) root.updateMatrix();
    const force = root.matrixWorldNeedsUpdate;
    if (force) { root.matrixWorld.copy(root.matrix); root.matrixWorldNeedsUpdate = false; }
    for (const child of root.children) if (child.visible || ((turn + child.id) & 15) === 0) place(child, force);
  }
}

/** The same sums as three's, without a matrix in between. Bones never carry a projection, so the last row is 0 0 0 1. */
export function quickBones(THREE: typeof ThreeTypes) {
  const none = new THREE.Matrix4().elements;
  THREE.Skeleton.prototype.update = function () {
    const { bones, boneInverses, boneMatrices: out } = this as any;
    for (let i = 0, at = 0, n = bones.length; i < n; i++, at += 16) {
      const a = bones[i] ? bones[i].matrixWorld.elements : none, b = boneInverses[i].elements;
      const a0 = a[0], a1 = a[1], a2 = a[2], a4 = a[4], a5 = a[5], a6 = a[6], a8 = a[8], a9 = a[9], a10 = a[10];
      let x = b[0], y = b[1], z = b[2];
      out[at] = a0 * x + a4 * y + a8 * z; out[at + 1] = a1 * x + a5 * y + a9 * z; out[at + 2] = a2 * x + a6 * y + a10 * z; out[at + 3] = 0;
      x = b[4]; y = b[5]; z = b[6];
      out[at + 4] = a0 * x + a4 * y + a8 * z; out[at + 5] = a1 * x + a5 * y + a9 * z; out[at + 6] = a2 * x + a6 * y + a10 * z; out[at + 7] = 0;
      x = b[8]; y = b[9]; z = b[10];
      out[at + 8] = a0 * x + a4 * y + a8 * z; out[at + 9] = a1 * x + a5 * y + a9 * z; out[at + 10] = a2 * x + a6 * y + a10 * z; out[at + 11] = 0;
      x = b[12]; y = b[13]; z = b[14];
      out[at + 12] = a0 * x + a4 * y + a8 * z + a[12]; out[at + 13] = a1 * x + a5 * y + a9 * z + a[13]; out[at + 14] = a2 * x + a6 * y + a10 * z + a[14]; out[at + 15] = 1;
    }
    if ((this as any).boneTexture) (this as any).boneTexture.needsUpdate = true;
  };
}

const KINDS = (gl: any) => Object.fromEntries(["FLOAT", "FLOAT_VEC2", "FLOAT_VEC3", "FLOAT_VEC4", "FLOAT_MAT2", "FLOAT_MAT3", "FLOAT_MAT4", "INT", "INT_VEC2", "INT_VEC3", "INT_VEC4", "BOOL"].map((k) => [k, gl[k]]));

/**
 * Changing from one surface to the next is the dearest thing a draw does: every setting of the new surface is handed over.
 * - Solid things are drawn grouped by shader, so the shader changes as seldom as it can (three groups by material only).
 * - A setting that several surfaces share (weather, baked light, water) is handed to a shader once per picture.
 * Neither changes the picture: solid things are sorted out by depth.
 */
export function fewerChanges(THREE: typeof ThreeTypes, renderer: any) {
  const stats = { skipped: 0, enabled: true }, ranks = new WeakMap<object, number>();
  // Kept on the material itself: this is asked about ten times per thing and frame.
  const rank = (m: any) => m.rbRank ?? 0;
  renderer.setOpaqueSort((a: any, b: any) => a.groupOrder - b.groupOrder || a.renderOrder - b.renderOrder
    || (stats.enabled ? rank(a.material) - rank(b.material) : 0) || a.material.id - b.material.id || a.z - b.z || a.id - b.id);

  let picture = 0, patched = false, look = 0;
  const draw = renderer.render;
  function patch() {
    const program = renderer.info.programs?.[0];
    if (!program) return;
    patched = true;
    const Uniforms: any = program.getUniforms().constructor, gl = KINDS(renderer.getContext()), numbers = new Set(Object.values(gl));
    Uniforms.upload = (g: any, seq: any[], values: any, textures: any) => {
      for (let i = 0, n = seq.length; i < n; i++) {
        const u = seq[i], v = values[u.id];
        if (v.needsUpdate === false) continue;
        if (u.rbNumber === undefined) { u.rbNumber = numbers.has(u.type); u.rbFrom = null; u.rbPicture = -1; }
        // Pictures always go through: they are given their places in order.
        if (u.rbNumber) { if (u.rbFrom === v && u.rbPicture === picture && stats.enabled) { stats.skipped++; continue; } u.rbFrom = v; u.rbPicture = picture; }
        u.setValue(g, v.value, textures);
      }
    };
  }
  renderer.render = function (scene: any, camera: any) {
    picture++;
    if (!patched) patch();
    if (scene.isScene && scene.children.length > 50 && look-- <= 0) {
      look = 90;
      scene.traverse((o: any) => {
        for (const m of Array.isArray(o.material) ? o.material : o.material ? [o.material] : []) {
          const id = renderer.properties.get(m).currentProgram?.id ?? 0;
          if (ranks.get(m) !== id) { ranks.set(m, id); m.rbRank = id; }
        }
      });
    }
    return draw.call(this, scene, camera);
  };
  return { stats };
}

const quiet = { on: false };
/** From now on glows at zero are left out. Not before: behind the loading screen everything has to be drawn once. */
export const leaveOutDarkGlows = (on = true) => { quiet.on = on; (window as any).__rbDarkGlows = leaveOutDarkGlows; };

/**
 * Same picture, fewer draws. Run it when everything is built and before the shaders are made.
 * - three draws see-through things with two sides twice, the backs first. Light that is only added up, and flat cards, come
 *   out the same in one go.
 * - A glow at zero adds nothing, and the drones carry several each.
 * - One material on a body with bones and on a loose part makes three pick its shader again for every draw: the loose parts get
 *   a twin that reads everything from the first one.
 */
export function plainerDraws(THREE: typeof ThreeTypes, root: any) {
  const list = (o: any): any[] => Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
  const flat = /^(Plane|Circle|Ring)Geometry$/, kinds = new Map<any, Map<string, any[]>>();
  const count = { once: 0, glows: 0, twins: 0 }, builtIn = THREE.Material.prototype.onBeforeCompile;
  root.traverse((o: any) => {
    for (const m of list(o)) {
      if (m.transparent && !m.isShaderMaterial) {
        const adds = m.blending === THREE.AdditiveBlending && !m.depthWrite;
        if (m.side === THREE.DoubleSide && !m.forceSinglePass && (adds || flat.test(o.geometry?.type))) { m.forceSinglePass = true; count.once++; }
        const simple = (m.isMeshBasicMaterial || m.isLineBasicMaterial || m.isSpriteMaterial) && m.onBeforeCompile === builtIn;
        if (adds && simple && !m.premultipliedAlpha && !m.rbGlow) {
          m.rbGlow = true; count.glows++;
          let shown = m.visible;
          Object.defineProperty(m, "visible", { configurable: true, enumerable: true, set(v) { shown = v; }, get() { return shown && !(quiet.on && this.opacity <= 0); } });
        }
      }
      if (!m.isMeshStandardMaterial || !(o.isMesh || o.isInstancedMesh)) continue;
      const colour = m.vertexColors ? o.geometry.attributes.color?.itemSize === 4 ? 4 : 3 : 0;
      const kind = [!!o.isSkinnedMesh, !!o.isInstancedMesh, !!o.instanceColor, colour, !!o.geometry.morphAttributes.position].join();
      const of = kinds.get(m) ?? new Map<string, any[]>(); kinds.set(m, of);
      const users = of.get(kind) ?? []; of.set(kind, users); users.push(o);
    }
  });
  for (const [m, of] of kinds) {
    if (of.size < 2) continue;
    const groups = [...of.values()].sort((a, b) => Number(b.some((o) => Array.isArray(o.material))) - Number(a.some((o) => Array.isArray(o.material))) || b.length - a.length);
    for (const users of groups.slice(1)) {
      if (users.some((o) => Array.isArray(o.material))) continue;
      const twin = Object.create(m);
      Object.defineProperty(twin, "id", { value: new THREE.Material().id });
      for (const o of users) o.material = twin;
      count.twins++;
    }
  }
  return count;
}
