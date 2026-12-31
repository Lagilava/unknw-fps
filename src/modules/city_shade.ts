// The distant city's shadows on itself. The sun's shadow map only covers the playable map (where the towers do cast),
// so the city keeps one small map of its own: R = the height up to which each spot lies in another tower's shadow, G = how built-up it is.
// The first is swept across the height field again only when the sun has moved, a slice of it per frame.
import type * as ThreeTypes from "three";

const N = 400, X0 = -470, Z0 = -430, SIZE = 940, CELL = SIZE / N;
const TALLEST = 200; // metres in a full channel (skyline.ts multiplies it back)

export function createCityShade(THREE: typeof ThreeTypes) {
  const height = new Float32Array(N * N), shadow = new Float32Array(N * N), data = new Uint8Array(N * N * 2);
  const texture = new THREE.DataTexture(data, N, N, THREE.RGFormat, THREE.UnsignedByteType);
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.unpackAlignment = 1;
  const last = { x: 0, y: -2, z: 0 };
  const byte = (metres: number) => Math.max(0, Math.min(255, Math.round(metres / TALLEST * 255)));

  /** One tier of a tower. */
  function add(x: number, z: number, w: number, d: number, top: number) {
    if (w < 3 || d < 3) return;
    const x0 = Math.max(0, Math.ceil((x - w / 2 - X0) / CELL - .5)), x1 = Math.min(N - 1, Math.floor((x + w / 2 - X0) / CELL - .5));
    const z0 = Math.max(0, Math.ceil((z - d / 2 - Z0) / CELL - .5)), z1 = Math.min(N - 1, Math.floor((z + d / 2 - Z0) / CELL - .5));
    for (let j = z0; j <= z1; j++) for (let i = x0; i <= x1; i++) height[j * N + i] = Math.max(height[j * N + i], top);
  }

  /** Call once every tower stands: averages the heights around each spot. */
  function finish() {
    const R = 12, half = new Float32Array(N * N);
    const at = (v: number) => Math.max(0, Math.min(N - 1, v));
    for (const [from, to, step, row] of [[height, half, 1, N], [half, shadow, N, 1]] as [Float32Array, Float32Array, number, number][]) {
      for (let line = 0; line < N; line++) {
        let sum = 0;
        for (let k = -R; k <= R; k++) sum += from[line * row + at(k) * step];
        for (let k = 0; k < N; k++) {
          to[line * row + k * step] = sum / (2 * R + 1);
          sum += from[line * row + at(k + R + 1) * step] - from[line * row + at(k - R) * step];
        }
      }
    }
    for (let i = 0; i < N * N; i++) data[i * 2 + 1] = byte(shadow[i]);
    texture.needsUpdate = true;
  }

  /** Sweeps the shadows out again when the sun (a unit vector towards it) has moved half a degree. The first time at once,
   *  then a tenth per frame: a wave change moves the sun for seconds, and the whole map in one frame was a stutter each time. */
  let row = N;
  function follow(to: { x: number; y: number; z: number }) {
    const first = last.y < -1;
    if (row >= N) {
      if (to.x * last.x + to.y * last.y + to.z * last.z > .99996) return;
      last.x = to.x; last.y = to.y; last.z = to.z; row = 0;
    }
    const sun = last, end = first ? N : Math.min(N, row + N / 10);
    const flat = Math.hypot(sun.x, sun.z) || 1e-4, alongX = Math.abs(sun.x) >= Math.abs(sun.z);
    const major = alongX ? sun.x : sun.z, minor = alongX ? sun.z : sun.x;
    const lean = minor / (Math.abs(major) || 1e-4), towards = major < 0 ? -1 : 1;
    // Never lower than 17 degrees: a truer sunset would leave only the spires in the light.
    const fall = CELL * Math.hypot(1, lean) * Math.max(sun.y / flat, .3);
    const a = alongX ? 1 : N, b = alongX ? N : 1; // steps along and across the sun's way
    for (let n = row; n < end; n++) {
      const i = towards > 0 ? N - 1 - n : n, before = i + towards;
      for (let j = 0; j < N; j++) {
        const at = i * a + j * b;
        let s = 0;
        if (n > 0) {
          const q = Math.max(0, Math.min(N - 1.001, j + lean)), k = Math.floor(q), f = q - k;
          const p = before * a + k * b, r = p + b;
          s = Math.max(0, Math.max(shadow[p], height[p]) * (1 - f) + Math.max(shadow[r], height[r]) * f - fall);
        }
        shadow[at] = s;
        data[at * 2] = byte(s);
      }
    }
    row = end;
    if (row >= N) texture.needsUpdate = true;
  }

  /** Does a tower stand between this point and the sun? For what the shadow map cannot answer. */
  function blocks(from: { x: number; y: number; z: number }, to: { x: number; y: number; z: number }) {
    for (let t = CELL; t < 900; t += CELL) {
      const y = from.y + to.y * t, i = Math.floor((from.x + to.x * t - X0) / CELL), j = Math.floor((from.z + to.z * t - Z0) / CELL);
      if (y > TALLEST || i < 0 || j < 0 || i >= N || j >= N) return false;
      if (height[j * N + i] > y) return true;
    }
    return false;
  }

  return { add, finish, blocks, follow, texture, box: new THREE.Vector4(X0, Z0, SIZE, SIZE) };
}
