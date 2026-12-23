// modules/burn_marks.ts — what fire does to the surface it burns on.
// ─────────────────────────────────────────────────────────────────────────────
// Flames that only stand ON a surface read as cut-outs pasted over it. What ties
// them down is the surface itself: burning fuel crawling across it, the light it
// throws around itself, the soot, and the embers left when it dies. Each burn
// patch (flame_jet.ts) owns one flat quad lying on its surface that draws all four.
//
// All patches are ONE instanced draw call and no lights (see the light-count
// invariant in CLAUDE.md). The pattern is a function of WORLD position, so
// neighbouring patches continue each other and read as one fire, not as discs.
//
// WebGL only, like every custom shader here: the WebGPU path gets no marks.

import { FIRE_GLSL } from "./fire_shading";

/** Directions around a patch in which the size of the surface is known. */
export const BURN_SIDES = 8;
/** Half the width of a mark's quad in metres; everything fades out inside it. */
const HALF = 2.5;
const STRIDE = 20;

export interface BurnMark {
  x: number; y: number; z: number;
  nx: number; ny: number; nz: number;
  /** Unit tangent; on walls it is horizontal, so the other one points up. */
  ax: number; ay: number; az: number;
  /** Radius of the burning area, metres. */
  size: number;
  /** 0..1: how hard it burns, how much is still glowing, how black the soot is. */
  level: number; ember: number; soot: number;
  /** Metres of surface there are in each of BURN_SIDES directions. */
  reach: Float32Array;
}

const VERT = /* glsl */ `
attribute vec4 aPosSize;
attribute vec4 aNormalLevel;
attribute vec4 aTangentEmber;
attribute vec4 aReach0;
attribute vec4 aReach1;
attribute float aSoot;
varying vec2 vLocal;
varying vec2 vWorld;
varying vec4 vState;   // level, ember, soot, size
varying vec4 vReach0;
varying vec4 vReach1;
varying float vWall;
void main() {
  vec3 n = aNormalLevel.xyz, a = aTangentEmber.xyz, b = cross(n, a);
  vLocal = position.xy * ${(HALF * 2).toFixed(1)};
  vec3 world = aPosSize.xyz + a * vLocal.x + b * vLocal.y;
  vWorld = vec2(dot(world, a), dot(world, b));
  vState = vec4(aNormalLevel.w, aTangentEmber.w, aSoot, aPosSize.w);
  vReach0 = aReach0; vReach1 = aReach1;
  vWall = 1.0 - smoothstep(0.4, 0.7, abs(n.y));
  gl_Position = projectionMatrix * viewMatrix * vec4(world + n * 0.02, 1.0);
}
`;

const FRAG = /* glsl */ `
varying vec2 vLocal;
varying vec2 vWorld;
varying vec4 vState;
varying vec4 vReach0;
varying vec4 vReach1;
varying float vWall;
uniform sampler2D uNoise;
uniform float uTime;
${FIRE_GLSL}
void main() {
  float level = vState.x, ember = vState.y, soot = vState.z, size = vState.w;
  float r = length(vLocal);
  if (r > ${HALF.toFixed(1)}) discard;

  // How far the surface goes this way: blend the two nearest measured directions.
  float turn = atan(vLocal.y, vLocal.x) * ${(BURN_SIDES / (Math.PI * 2)).toFixed(5)};
  vec4 d0 = abs(turn - vec4(0.0, 1.0, 2.0, 3.0)), d1 = abs(turn - vec4(4.0, 5.0, 6.0, 7.0));
  d0 = min(d0, abs(d0 - 8.0)); d1 = min(d1, abs(d1 - 8.0));
  d0 = min(d0, abs(turn + 8.0 - vec4(0.0, 1.0, 2.0, 3.0))); d1 = min(d1, abs(turn + 8.0 - vec4(4.0, 5.0, 6.0, 7.0)));
  float reach = dot(max(1.0 - d0, 0.0), vReach0) + dot(max(1.0 - d1, 0.0), vReach1);
  float inside = 1.0 - smoothstep(reach - 0.22, reach, r);
  if (inside <= 0.0) discard;

  vec4 coarse = texture2D(uNoise, vWorld * 0.13);
  // Fuel runs down and flames climb, so on a wall everything is drawn out upwards.
  vec2 shaped = vLocal * vec2(1.0, vLocal.y > 0.0 ? mix(1.0, 0.62, vWall) : 1.0);
  float ragged = length(shaped) + (coarse.r - 0.5) * 1.1;

  // Burning fuel: noise pushed around by slower noise, climbing on walls and
  // wandering on the ground.
  float t = uTime;
  vec2 flow = mix(vec2(0.05 * sin(t * 0.7), 0.06 * t), vec2(0.0, -0.42 * t), vWall);
  vec2 scale = mix(vec2(0.62), vec2(0.66, 0.24), vWall);
  vec2 warp = texture2D(uNoise, vWorld * scale * 0.6 + flow * 0.5).gb - 0.5;
  float a = texture2D(uNoise, vWorld * scale + warp * 0.30 + flow).r;
  float b = texture2D(uNoise, vWorld * scale * 2.3 - warp * 0.34 + flow * 1.7).g;
  float lick = a * 0.62 + b * 0.38;
  float bed = 1.0 - smoothstep(size * 0.25, size * 1.05, ragged);
  float heat = clamp(0.45 + (lick - 0.5) * 2.4, 0.0, 1.0) * sqrt(bed);
  heat *= smoothstep(0.0, 0.5, level) * (0.72 + 0.28 * level);
  vec3 light = fireLight(heat * 0.74);
  // Fine tongues inside it, and little cover: opaque at this brightness it is orange paint.
  light *= 0.35 + 1.3 * texture2D(uNoise, vWorld * scale * vec2(4.7, 3.1) + warp * 0.5 + flow * 2.6).r;
  float cover = smoothstep(0.35, 0.80, heat) * 0.6;

  // Soot, wider than the fire, and the coals that keep glowing in it.
  float black = (1.0 - smoothstep(size * 0.35, size * 1.45, ragged + (coarse.b - 0.5) * 0.7)) * soot;
  // Read at an angle and thinned out by the coarse noise, or the tile shows.
  vec2 tilted = mat2(0.83, 0.56, -0.56, 0.83) * vWorld;
  float coal = texture2D(uNoise, tilted * 0.47 + coarse.gb * 0.15).b * 0.55 + texture2D(uNoise, tilted.yx * 1.13).g * 0.45;
  coal = smoothstep(0.60, 0.80, coal + (coarse.r - 0.5) * 0.35);
  float pulse = 0.6 + 0.4 * sin(t * 2.3 + coarse.g * 30.0);
  light += vec3(1.0, 0.16, 0.015) * coal * ember * bed * pulse * 0.7;

  // Light thrown on the surroundings. Faked here because the game never adds lights.
  float glow = exp(-r * r * 0.75) - 0.0092;
  float flicker = 0.85 + 0.15 * sin(t * 13.0 + coarse.b * 9.0) * sin(t * 7.3);
  light += vec3(1.0, 0.27, 0.05) * max(glow, 0.0) * level * flicker * 0.12;

  float alpha = max(cover, black * 0.72) * inside;
  gl_FragColor = vec4(light * inside, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor.a = alpha;
}
`;

/** Tiling noise: three independent channels, each a few octaves. */
function noiseTexture(THREE: any, size = 128): any {
  const px = new Uint8Array(size * size * 4);
  for (let c = 0; c < 3; c++) {
    const sum = new Float32Array(size * size);
    for (let cells = 5, amp = 1; cells <= 40; cells *= 2, amp *= 0.55) {
      const grid = Float32Array.from({ length: cells * cells }, () => Math.random());
      const at = (x: number, y: number) => grid[(y % cells) * cells + (x % cells)];
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        const gx = (x / size) * cells, gy = (y / size) * cells;
        const ix = Math.floor(gx), iy = Math.floor(gy);
        let fx = gx - ix, fy = gy - iy;
        fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
        const top = at(ix, iy) * (1 - fx) + at(ix + 1, iy) * fx;
        const low = at(ix, iy + 1) * (1 - fx) + at(ix + 1, iy + 1) * fx;
        sum[y * size + x] += (top * (1 - fy) + low * fy) * amp;
      }
    }
    let lo = Infinity, hi = -Infinity;
    for (const v of sum) { if (v < lo) lo = v; if (v > hi) hi = v; }
    for (let i = 0; i < sum.length; i++) px[i * 4 + c] = Math.round(((sum[i] - lo) / (hi - lo)) * 255);
  }
  for (let i = 3; i < px.length; i += 4) px[i] = 255;
  const texture = new THREE.DataTexture(px, size, size);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

export function createBurnMarks(THREE: any, scene: any, capacity: number) {
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute([-.5, -.5, 0, .5, -.5, 0, .5, .5, 0, -.5, .5, 0], 3));
  geo.setIndex([0, 1, 2, 0, 2, 3]);
  const data = new Float32Array(capacity * STRIDE);
  const buffer = new THREE.InstancedInterleavedBuffer(data, STRIDE);
  buffer.setUsage(THREE.DynamicDrawUsage);
  ["aPosSize", "aNormalLevel", "aTangentEmber", "aReach0", "aReach1"].forEach((name, k) =>
    geo.setAttribute(name, new THREE.InterleavedBufferAttribute(buffer, 4, k * 4)));
  const soot = new THREE.InstancedBufferAttribute(new Float32Array(capacity), 1);
  soot.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute("aSoot", soot);
  geo.instanceCount = 0;
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);

  const uniforms = { uNoise: { value: noiseTexture(THREE) }, uTime: { value: 0 } };
  const mat = new THREE.ShaderMaterial({
    uniforms, vertexShader: VERT, fragmentShader: FRAG,
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    // Premultiplied: light adds, soot and flame cover.
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = "burnMarks";
  mesh.frustumCulled = false;
  mesh.matrixAutoUpdate = false;
  mesh.renderOrder = 32;        // under the particles
  mesh.raycast = () => {};
  scene.add(mesh);

  /** Draw the marks for which `live` is true. */
  function update(marks: BurnMark[], live: (m: any) => boolean, dt: number): void {
    // Wrapped where every use of it repeats closely enough not to notice.
    uniforms.uTime.value = (uniforms.uTime.value + dt) % 3600;
    let n = 0;
    for (const m of marks) {
      if (!live(m) || n >= capacity) continue;
      const o = n * STRIDE;
      data[o] = m.x; data[o + 1] = m.y; data[o + 2] = m.z; data[o + 3] = m.size;
      data[o + 4] = m.nx; data[o + 5] = m.ny; data[o + 6] = m.nz; data[o + 7] = m.level;
      data[o + 8] = m.ax; data[o + 9] = m.ay; data[o + 10] = m.az; data[o + 11] = m.ember;
      data.set(m.reach, o + 12);
      soot.array[n++] = m.soot;
    }
    geo.instanceCount = n;
    if (n) { buffer.needsUpdate = true; soot.needsUpdate = true; }
  }

  return { mesh, update };
}
