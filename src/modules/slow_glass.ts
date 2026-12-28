// Slow time, the pieces: when the player pulls the cord the air breaks like the glass of the studio, and the
// splinters hang where they are until time runs again. They stand in the world, so walking on moves you past them,
// and they take their light from the sky and the sun of the weather, with no colour of their own.
//
// The other half, the breaking picture itself, is in arena_post.ts. One instanced draw, only while it is in use,
// no lights. WebGL only.
import type * as ThreeTypes from "three";

/** Metres across the block of air that holds them; it repeats, so there are always some round the player. */
const AIR = 16;
/** Seconds they take to drop out of sight once time runs again. */
const FALL = .8;

const VERTEX = /* glsl */`
  attribute vec3 aAt; attribute vec4 aKind; // place in the block, 0..1; size, turn, speed, chance
  uniform vec3 uCentre; uniform vec3 uTime;  // how long ago it began, how long ago it ended (or -1), the arena's clock
  varying vec3 vN, vP; varying vec2 vIn; varying float vA;
  vec3 spin(vec3 v, vec3 a, float r) { return v * cos(r) + cross(a, v) * sin(r) + a * dot(a, v) * (1. - cos(r)); }
  void main() {
    vec3 p = aAt * vec3(${AIR}., 4.2, ${AIR}.);
    p.xz = uCentre.xz + mod(p.xz - uCentre.xz + ${AIR / 2}., ${AIR}.) - ${AIR / 2}.;
    p.y += uCentre.y + .15;
    vec3 way = p - uCentre - vec3(0., 1.1, 0.); float away = length(way); way /= max(away, .01);
    float t = uTime.x - .06 - .045 * sqrt(away) - aKind.w * .05; // since the blow got here
    float thrown = 1. - exp(-max(t, 0.) * 7.), gone = max(uTime.y, 0.);
    p += way * (thrown - 1.) * (.5 + aKind.z) + vec3(0., -.03 * uTime.z, 0.);
    p += way * gone * .5 * aKind.z - vec3(0., 4.9 * gone * gone, 0.);      // and then they simply fall
    vec3 axis = normalize(fract(aAt.zxy * 7.31 + aKind.w) - .5 + 1e-3);
    float turn = aKind.y + thrown * 3. * aKind.z + uTime.z * .5 * aKind.z + gone * 6. * (aKind.z - .5);
    float eye = -(viewMatrix * vec4(p, 1.)).z;
    vA = smoothstep(0., .06, t) * smoothstep(${AIR / 2}., ${AIR / 2 - 2}., length(p.xz - uCentre.xz)) * (1. - smoothstep(${FALL / 2}, ${FALL}, gone)) * smoothstep(.7, 1.7, eye);
    p += spin(position * aKind.x * step(.001, vA), axis, turn);
    vN = spin(vec3(0., 0., 1.), axis, turn); vP = p; vIn = uv;
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
  }`;

const FRAGMENT = /* glsl */`
  varying vec3 vN, vP; varying vec2 vIn; varying float vA;
  uniform vec4 uSun, uMid, uZenith; uniform float uDay;
  void main() {
    if (vA < .004) discard;
    vec3 n = normalize(vN), v = normalize(vP - cameraPosition);
    n *= -sign(dot(n, v) + 1e-5);
    float rim = smoothstep(.74, 1., vIn.x);                                 // the broken edge is ground, and catches light
    vec3 r = reflect(v, n);
    float glance = .16 + .84 * pow(1. - abs(dot(n, v)), 4.);
    vec3 sky = mix(uMid.rgb, uZenith.rgb, clamp(r.y, 0., 1.)) * (r.y > 0. ? 1. : .35);
    float sun = pow(max(dot(r, uSun.xyz), 0.), 90.) + .5 * pow(max(dot(v, uSun.xyz), 0.), 24.) * rim;
    float body = clamp(glance + rim * .75, 0., 1.);
    vec3 c = sky * body * 1.5 + vec3(1., .95, .86) * sun * 2.6 * uDay;
    gl_FragColor = vec4(c * vA, clamp(body * .75 + sun, 0., 1.) * vA);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

export function createSlowGlass(THREE: typeof ThreeTypes, atmo: any, count: number) {
  // Splinters of five corners: a fan, so the uv can say how near the edge a point is.
  const g = new THREE.InstancedBufferGeometry(), corners = [[.95, -.1], [.3, .5], [-.55, .34], [-.8, -.2], [.1, -.42]];
  const at: number[] = [], edge: number[] = [];
  corners.forEach((a, i) => { const b = corners[(i + 1) % corners.length]; at.push(0, 0, 0, a[0], a[1], 0, b[0], b[1], 0); edge.push(0, 0, 1, 0, 1, 0); });
  g.setAttribute("position", new THREE.Float32BufferAttribute(at, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(edge, 2));
  let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const places = new Float32Array(count * 3), kinds = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    places.set([rnd(), rnd(), rnd()], i * 3);
    kinds.set([.022 + .15 * rnd() ** 3, rnd() * 6.28, rnd(), rnd()], i * 4); // most are slivers, a few are pieces
  }
  g.setAttribute("aAt", new THREE.InstancedBufferAttribute(places, 3));
  g.setAttribute("aKind", new THREE.InstancedBufferAttribute(kinds, 4));
  g.instanceCount = count;
  const uniforms = {
    uCentre: { value: new THREE.Vector3() }, uTime: { value: new THREE.Vector3() }, uDay: { value: 1 },
    uSun: atmo.air.sun, uMid: atmo.air.mid, uZenith: atmo.air.zenith,
  };
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, depthWrite: false,
    fog: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }));
  mesh.name = "Slow time / splinters"; mesh.frustumCulled = false; mesh.renderOrder = 6; mesh.visible = false; mesh.userData.noInstancing = true;
  let clock = 0;
  return {
    mesh,
    /** Every frame. `x, y, z`: the player's feet. */
    update(slow: { active: boolean; since: number; after: number; clock: number }, x: number, y: number, z: number, night: number) {
      const show = slow.active || (slow.after < FALL && slow.since > 0);
      mesh.visible = show;
      if (!show) return;
      if (slow.active && slow.since < .05) clock = slow.clock;
      uniforms.uTime.value.set(slow.since, slow.active ? -1 : slow.after, slow.active ? slow.clock - clock : uniforms.uTime.value.z);
      uniforms.uCentre.value.set(x, y, z);
      uniforms.uDay.value = 1 - .8 * night;
    },
  };
}
export type SlowGlass = ReturnType<typeof createSlowGlass>;
