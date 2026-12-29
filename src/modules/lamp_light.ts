// The light of the lamps, seen in the air: a cone under every street lamp and in front of every floodlight on the
// site, where mist, dust and rain catch it. Asked for in both looks. No real lights: each lamp is one hull in a single
// instanced draw, into a small picture that ArenaPost lays over the frame, so it costs next to nothing where no lamp is
// in view. It stops at what stands in front of it (scene depth) and at decks (the rain's map of what is under cover).
// Nothing at all by day, in a blackout, or where ArenaPost is off; there the site keeps its plain beams.
import type * as ThreeTypes from "three";

/** What the weather says about the lamps right now. */
export interface LampAir {
  /** 0..1, how brightly the site's floodlights and the street lamps burn. */
  floods: number; street: number;
  /** How much there is in the air to light up, and how much it drifts and swirls. */
  thick: number; swirl: number;
  /** Metres the air has carried it, added up frame by frame, so a change of wind never makes it jump. */
  drift: number; rise: number;
}

/** Strength of the whole effect. Kept low on purpose: haze must never lie over the picture. */
const FLOOD_GAIN = 1.05, STREET_GAIN = 3.2;
/** Cosines: where a beam ends, and where it is full. The hull is as wide as the first. */
const FLOOD_CONE = [.86, .985], STREET_CONE = [.66, .93];
const FLOOD_LONG = 34, STREET_LONG = 7;

const VERTEX = /* glsl */`
  in vec3 position;
  in vec4 aAt, aWay; in vec4 aTint; in vec2 aCone;
  uniform mat4 uView, uProj;
  out vec3 vWorld; flat out vec4 fAt, fWay, fTint; flat out vec2 fCone;
  void main() {
    fAt = aAt; fWay = aWay; fTint = aTint; fCone = aCone;
    vec3 z = aWay.xyz, x = normalize(abs(z.y) > .9 ? cross(vec3(1., 0., 0.), z) : cross(vec3(0., 1., 0.), z)), y = cross(z, x);
    float edge = mix(aCone.x, aCone.y, .12); // outside this a beam is too faint to see
    float wide = sqrt(1. - edge * edge) / edge * 1.06 * aWay.w; // the hull has flat sides: a little wider
    vWorld = aAt.xyz + (x * position.x + y * position.y) * wide * position.z + z * position.z * aWay.w;
    gl_Position = aTint.r + aTint.g > 0. ? uProj * uView * vec4(vWorld, 1.) : vec4(2., 2., 2., 1.);
  }`;

const FRAGMENT = /* glsl */`
  precision highp float;
  in vec3 vWorld; flat in vec4 fAt, fWay, fTint; flat in vec2 fCone;
  out vec4 oLight;
  uniform highp sampler2D tDepth, uRoofs; uniform vec4 uRoofBox;
  uniform mat4 uInvProj, uCam; uniform vec2 uSize; uniform vec3 uAir; // swirl, how far the air has moved, risen
  // Mist drifting through: slow, wide billows, nothing with an edge.
  float billow(vec3 p) {
    p.xz -= vec2(.8, .4) * uAir.y; p.y -= uAir.z;
    float a = sin(p.x * .9 + sin(p.z * .7 + p.y * .5) * 1.3) * sin(p.z * .8 + sin(p.y * 1.1 + p.x * .6) * 1.2);
    return a * .6 + .4 * sin(p.x * 2.3 + p.y * 1.7 + a * 2.) * sin(p.z * 2.1 - p.y * 1.3 + a * 1.6);
  }
  void main() {
    vec3 eye = uCam[3].xyz, ray = vWorld - eye; float far = length(ray); ray /= far;
    // Only as far as the first solid thing.
    vec2 uv = gl_FragCoord.xy / uSize; float d = textureLod(tDepth, uv, 0.).r;
    vec4 v = uInvProj * vec4(vec3(uv, d) * 2. - 1., 1.); v.xyz /= v.w;
    if (d < .999999) far = min(far, length(v.xyz));
    // Where the ray enters the cone (it leaves at the hull's back, which is what is drawn).
    vec3 o = eye - fAt.xyz, w = fWay.xyz; float edge = mix(fCone.x, fCone.y, .12), c2 = edge * edge, dw = dot(ray, w), ow = dot(o, w), near = 0.;
    float A = dw * dw - c2, B = dw * ow - dot(ray, o) * c2, C = ow * ow - dot(o, o) * c2;
    if (C < 0. || ow < 0. || ow > fWay.w) {
      near = 1e9; float q = B * B - A * C;
      if (q > 0.) { q = sqrt(q); for (int i = 0; i < 2; i++) { float t = (-B + (i == 0 ? -q : q)) / A, h = ow + t * dw; if (t > 0. && h > 0. && h < fWay.w) near = min(near, t); } }
      float t = (fWay.w - ow) / dw; vec3 e = o + ray * t; if (t > 0. && dot(e, e) * c2 < fWay.w * fWay.w) near = min(near, t);
    }
    if (near >= far) discard;
    // Samples crowd where the ray passes closest to the lamp, because the light does.
    float tc = -dot(o, ray), h = sqrt(max(dot(o, o) - tc * tc, 0.) + .16), a0 = atan(near - tc, h), a1 = atan(far - tc, h), sum = 0., mist = 0.;
    float ign = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))); int last = -9;
    for (int i = 0; i < TAPS; i++) {
      float t = tc + h * tan(mix(a0, a1, (float(i) + ign) / float(TAPS)));
      vec3 p = eye + ray * t, l = p - fAt.xyz; float r = length(l); l /= max(r, 1e-3);
      float beam = smoothstep(fCone.x, fCone.y, dot(l, w)); beam *= beam * (1. - smoothstep(.45, 1., r * dot(l, w) / fWay.w) * fTint.a);
      if (beam < .002) continue;
      // Under a deck there is no light from above it.
      vec2 s = (p.xz - uRoofBox.xy) * uRoofBox.zw; float roof = textureLod(uRoofs, s, 0.).r;
      beam *= 1. - smoothstep(p.y + .15, p.y + .5, roof) * step(roof, fAt.y - 1.6);
      if (beam < .002) continue;
      float turn = dot(l, ray); // towards the eye the drops throw far more light than to the side
      beam *= pow(r + .3, .8); // a reflector holds the beam together: it thins with distance, not with its square
      turn = max(-turn, 0.);
      if (i > last + 1) { mist = billow(p); last = i; } // the billows are wider than two samples are apart
      sum += beam * (1. + uAir.x * mist) * (.7 + .9 * turn * turn * turn);
    }
    float light = sum / float(TAPS) * (a1 - a0) / h;
    // Standing in a beam and looking up it, the veil would lie over everything there is to see: most of it is taken back.
    float off = length(o); light *= 1. - .62 * smoothstep(fCone.x - .03, fCone.y, ow / max(off, 1e-3));
    light *= smoothstep(.2, 2.5, off) * exp(-max(near, 0.) * .006); // never a white-out with the eye at the lamp
    oLight = vec4(min(fTint.rgb * light, vec3(4.)), 1.);
  }`;

export function createLampLight(THREE: typeof ThreeTypes, atmo: any, taps: number) {
  const floods: any[] = (window as any).RoomBreachEnvironment?.SITE_FLOODS || [];
  const lamps: { at: number[]; way: ThreeTypes.Vector3; long: number; tint: number[]; cone: number[]; flood?: any }[] = [];
  for (const f of floods) {
    const way = new THREE.Vector3(...(f.to as [number, number, number])).sub(new THREE.Vector3(...(f.at as [number, number, number]))).normalize();
    lamps.push({ at: f.at, way, long: FLOOD_LONG, tint: f.color.map((c: number) => c * f.power / 30), cone: FLOOD_CONE, flood: f });
  }
  // The street lamps: buildLampposts in exterior_map.js.
  for (const x of [-35.7, 35.7]) for (let z = 130; z <= 220; z += 18) lamps.push({ at: [x, 6.86, z], way: new THREE.Vector3(0, -1, 0), long: STREET_LONG, tint: [1, .69, .38], cone: STREET_CONE });

  // The hull: a cone with its point in the lamp, open side closed.
  const hull = new THREE.InstancedBufferGeometry(), N = 14, points: number[] = [];
  for (let i = 0; i < N; i++) {
    const a = i / N * Math.PI * 2, b = (i + 1) / N * Math.PI * 2;
    points.push(0, 0, 0, Math.cos(b), Math.sin(b), 1, Math.cos(a), Math.sin(a), 1, 0, 0, 1, Math.cos(a), Math.sin(a), 1, Math.cos(b), Math.sin(b), 1);
  }
  hull.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
  const tint = new THREE.InstancedBufferAttribute(new Float32Array(lamps.length * 4), 4);
  hull.setAttribute("aAt", new THREE.InstancedBufferAttribute(new Float32Array(lamps.flatMap(l => [...l.at, 0])), 4));
  hull.setAttribute("aWay", new THREE.InstancedBufferAttribute(new Float32Array(lamps.flatMap(l => [l.way.x, l.way.y, l.way.z, l.long])), 4));
  hull.setAttribute("aCone", new THREE.InstancedBufferAttribute(new Float32Array(lamps.flatMap(l => l.cone)), 2));
  hull.setAttribute("aTint", tint); hull.instanceCount = lamps.length;

  const uniforms = {
    uView: { value: new THREE.Matrix4() }, uProj: { value: new THREE.Matrix4() }, uInvProj: { value: new THREE.Matrix4() }, uCam: { value: new THREE.Matrix4() },
    tDepth: { value: null as any }, uSize: { value: new THREE.Vector2() }, uAir: { value: new THREE.Vector3() },
    uRoofs: atmo.roofs?.map ?? { value: null }, uRoofBox: atmo.roofs?.box ?? { value: new THREE.Vector4() },
  };
  const material = new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3, vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms, defines: { TAPS: taps },
    side: THREE.BackSide, depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, toneMapped: false,
  });
  const mesh = new THREE.Mesh(hull, material), scene = new THREE.Scene(), clear = new THREE.Color();
  mesh.frustumCulled = false; scene.add(mesh); scene.matrixWorldAutoUpdate = false;
  let warm = false;
  return {
    material,
    /** Draws the lamps' light into `target`. False when there is none, and then the target is left alone. */
    draw(renderer: ThreeTypes.WebGLRenderer, target: ThreeTypes.WebGLRenderTarget, depth: any, cam: ThreeTypes.PerspectiveCamera, air: LampAir | null) {
      const on = !!air && air.thick > 0 && (air.floods > 0 || air.street > 0);
      if (!on && warm) return false;
      warm = true; // drawn once at the start whatever the hour, so nothing compiles at dusk
      const a = tint.array as Float32Array;
      lamps.forEach((l, i) => {
        const gain = !on ? 0 : l.flood ? (l.flood.out ? 0 : air!.floods * FLOOD_GAIN) : air!.street * STREET_GAIN;
        for (let k = 0; k < 3; k++) a[i * 4 + k] = l.tint[k] * gain * air!.thick;
        a[i * 4 + 3] = l.flood ? 1 : 0; // a floodlight's beam dies away; a street lamp's reaches the ground
      });
      tint.needsUpdate = true;
      uniforms.uView.value.copy(cam.matrixWorldInverse); uniforms.uProj.value.copy(cam.projectionMatrix); uniforms.uInvProj.value.copy(cam.projectionMatrixInverse); uniforms.uCam.value.copy(cam.matrixWorld);
      uniforms.tDepth.value = depth; uniforms.uSize.value.set(target.width, target.height);
      if (air) uniforms.uAir.value.set(air.swirl, air.drift, air.rise);
      const alpha = renderer.getClearAlpha(), auto = renderer.autoClear; renderer.getClearColor(clear);
      renderer.setRenderTarget(target); renderer.setClearColor(0, 0); renderer.autoClear = false; renderer.clear(true, false, false);
      renderer.render(scene, cam);
      renderer.setClearColor(clear, alpha); renderer.autoClear = auto;
      return on;
    },
  };
}
