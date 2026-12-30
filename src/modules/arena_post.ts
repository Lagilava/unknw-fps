// Screen-space light for the WebGL composer: contact shading, reflections on wet ground and
// shafts of light from the sun. Runs right after the scene, in linear HDR.
//
//   half size:    occlusion + reflection (two targets, one draw), then smoothed
//   quarter size: light shafts
//   half size:    the lamps' light in the air (lamp_light.ts)
//   full size:    join them onto the frame
//
// It needs the scene's depth, so prepareDepth() must be called on the composer.
import type * as ThreeTypes from "three";
import { Pass, FullScreenQuad } from "three/examples/jsm/postprocessing/Pass.js";
import { createLampLight, type LampAir } from "./lamp_light";

export function prepareDepth(THREE: typeof ThreeTypes, composer: any) {
  for (const target of [composer.renderTarget1, composer.renderTarget2]) {
    target.depthTexture = new THREE.DepthTexture(target.width, target.height, THREE.UnsignedIntType);
    target.dispose(); // rebuilt with the depth texture on next use
  }
}

const VERTEX = "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }";

const GATHER = /* glsl */`
  layout(location = 0) out vec4 oRefl;
  layout(location = 1) out vec4 oOcc;
  in vec2 vUv;
  uniform sampler2D tColor, tDepth, tSite, tSky;
  uniform mat4 uProj, uInvProj, uCam, uView;
  uniform vec2 uSize;         // full-size pixels
  uniform highp sampler2D tWake; uniform vec4 uWake; // waves round the player (water_wake.ts)
  uniform vec4 uState, uBox;  // wetness, rain, seconds, night / slab x0, z0, width, depth
  float h12(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float ns(vec2 p) { vec2 i = floor(p), f = fract(p), u = f * f * (3. - 2. * f);
    return mix(mix(h12(i), h12(i + vec2(1, 0)), u.x), mix(h12(i + vec2(0, 1)), h12(i + vec2(1, 1)), u.x), u.y); }
  float fbm(vec2 p) { float s = 0., a = .5; for (int i = 0; i < 3; i++) { s += a * ns(p); p = p * 2.03 + vec2(17.1, 9.7); a *= .5; } return s / .875; }
  float dep(vec2 uv) { return textureLod(tDepth, uv, 0.).r; }
  // The inverse of a perspective matrix is mostly zeros, and this runs dozens of times per pixel: only the terms that count.
  float zAt(float d) { return uInvProj[3][2] / (uInvProj[2][3] * (d * 2. - 1.) + uInvProj[3][3]); }
  vec3 viewAt(vec2 uv, float d) { vec2 c = uv * 2. - 1.; return vec3(uInvProj[0][0] * c.x + uInvProj[3][0], uInvProj[1][1] * c.y + uInvProj[3][1], uInvProj[3][2]) / (uInvProj[2][3] * (d * 2. - 1.) + uInvProj[3][3]); }
  // A half-size pixel sits on the corner between four depth texels, so read positions at a texel's
  // own centre: otherwise depth and place disagree and flat walls get stripes.
  vec2 texel(vec2 uv) { return (floor(uv * uSize + .01) + .5) / uSize; }
  vec3 posAt(vec2 uv) { uv = texel(uv); return viewAt(uv, dep(uv)); }
vec2 rings(vec2 p) {
    vec2 g = vec2(0.);
    for (int i = 0; i < 5; i++) {
      // As in footage: rings open to a forearm across, three or four crests deep, run through one another and are gone in a second.
      float z = i < 2 ? 2.3 + .5 * float(i) : 2.9 + 1.2 * float(i);
      vec2 q = p * z + float(i) * 13.7, c = floor(q), f = fract(q) - .5;
      float h = h12(c), t = uState.z * (i < 2 ? 1. + .5 * h : 1.7 + h) + h * 9., n = floor(t), k = t - n;
      f -= (vec2(h12(c + n), h12(c.yx + n + 3.)) - .5) * .3;
      float d = length(f), r = d - k * .4, w = r + .055;
      float m = h12(c.yx * 1.7 + n + 7.), far = .16 + .26 * m; r = d - k * far; w = r + .05;
        g += f / max(d, .01) * sin(r * (92. - 34. * k)) * exp(-w * w * (520. - 260. * k)) * (1. - k) * (1. - k) * smoothstep(0., .08, k) * (.5 + 2.1 * m * m) * (.72 + .28 * (f.x * f.x - f.y * f.y) / max(d * d, 1e-4) * (h > .5 ? 1. : -1.)) * step(d, .5);
    }
    return g;
  }
  void main() {
    oRefl = vec4(0.); oOcc = vec4(1., 1e4, 0., 1.);
    vec2 here = texel(vUv);
    float d = dep(here);
    if (d >= .999999) return;
    vec3 P = viewAt(here, d);
    vec2 px = 1. / uSize;
    // Normal from depth, taking the nearer neighbour on each axis so edges stay clean.
    vec3 r = posAt(here + vec2(px.x, 0.)) - P, l = P - posAt(here - vec2(px.x, 0.));
    vec3 u = posAt(here + vec2(0., px.y)) - P, b = P - posAt(here - vec2(0., px.y));
    vec3 N = cross(abs(r.z) < abs(l.z) ? r : l, abs(u.z) < abs(b.z) ? u : b);
    float nl = length(N);
    if (!(nl > 1e-12)) return;
    N /= nl;
    float ign = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));

    // Contact shading: a tight radius for feet and seams, a wide one for corners.
    float occ = 0., z = -P.z;
    if (z < 90.) {
      float R = 1.1, scr = min(R * uProj[1][1] * .5 / z, .22);
      for (int i = 0; i < AO_TAPS; i++) {
        float k = (float(i) + ign) / float(AO_TAPS), a = float(i) * 2.399963 + ign * 6.2831853;
        vec2 q = vUv + vec2(cos(a) * uSize.y / uSize.x, sin(a)) * scr * k * k;
        vec3 v = posAt(q) - P;
        float vv = dot(v, v);
        occ += max(0., dot(v, N) - .015 - z * .0012) / (vv + .02) * smoothstep(R * R * 1.6, 0., vv);
      }
      occ = occ * 1.7 / float(AO_TAPS) * (1. - smoothstep(55., 90., z));
    }
    oOcc = vec4(clamp(1. - occ, 0., 1.), z, 0., 1.);

    // Reflections: flat ground only, where it is wet. Matches the wetness in environment.js.
    vec3 W = (uCam * vec4(P, 1.)).xyz, Nw = mat3(uCam) * N;
    if (W.y > .25 || W.y < -.4 || Nw.y < .9 || z > 95.) return;
    vec2 s = (W.xz - uBox.xy) / uBox.zw;
    bool slab = s.x > 0. && s.y > 0. && s.x < 1. && s.y < 1.;
    float open = slab ? smoothstep(.12, .45, textureLod(tSky, s, 0.).r) : 1.;
    float puddle = slab ? textureLod(tSite, s, 0.).a : 0.;
    if (max(uState.x * open, puddle) < .05) return; // dry, whatever the pattern says
    float pool = smoothstep(.5 - .09 * uState.y, .66 - .07 * uState.y, fbm(W.xz * .13 + 3.));
    // Ground that is merely damp (wave 1) is dark in places but mirrors nothing: only the baked puddles do.
    float wet = max(uState.x * smoothstep(.22, .55, uState.x) * open * mix(.3 + .35 * uState.y, 1., pool), puddle);
    if (wet < .05) return;
    vec2 wk = (W.xz - uWake.xy) * uWake.z, lean = vec2(0.);
    if (uWake.w > .5 && min(wk.x, wk.y) > .01 && max(wk.x, wk.y) < .99) {
      vec4 c = textureLod(tWake, wk, 0.); float d = 1. / 256.;
      lean = vec2(c.r - textureLod(tWake, wk + vec2(d, 0.), 0.).r, c.r - textureLod(tWake, wk + vec2(0., d), 0.).r) * 25. * clamp(wet, .25, 1.);
      wet *= 1. - .7 * c.b * (1. - max(pool * open, puddle)); // the film is wiped off there
    }
    vec3 V = normalize(W - uCam[3].xyz);
    // Rain keeps a film on everything flat. It mirrors too, but every pit in it draws the picture out towards the eye: SMOOTH does that.
    float film = 1. - max(pool * open, puddle), rough = .035 * film * (1. - .8 * uState.y);
    vec3 n = normalize(vec3((ns(W.xz * 9. + uState.z * 3. * uState.y) - .5) * (rough + .012 * uState.y), 1., (ns(W.zx * 5. + 9.) - .5) * (rough + .012 * uState.y)));
    if (uState.y > .01 && film < .9 && z < 16.) lean += rings(W.xz) * uState.y * (1. - film) * .22 * smoothstep(16., 6., z);
    n = normalize(n + vec3(lean.x, 0., lean.y));
    vec3 D = reflect(V, n);
    D.y = abs(D.y);
    float t = .12 + z * .004, step_ = t; bool hit = false; vec2 at = vec2(-1.);
    vec3 Pv = P, Dv = mat3(uView) * D;
    t *= .6 + ign * .8;
    for (int i = 0; i < SSR_TAPS; i++) {
      vec3 q = Pv + Dv * t;
      if (q.z > -.05) break;
      vec4 c = uProj * vec4(q, 1.); vec2 uv = c.xy / c.w * .5 + .5;
      if (uv.x < 0. || uv.x > 1. || uv.y < 0. || uv.y > 1.) break;
      float sd = dep(uv), sz = zAt(sd);
      if (sd >= .999999) at = uv;
      else if (q.z < sz && q.z > sz - step_ * 1.4 - .25) {
        float lo = t - step_, hi = t;
        for (int j = 0; j < 4; j++) {
          float m = (lo + hi) * .5; vec3 qm = Pv + Dv * m; vec4 cm = uProj * vec4(qm, 1.); vec2 um = cm.xy / cm.w * .5 + .5;
          if (qm.z < zAt(dep(um))) hi = m; else lo = m;
          uv = um;
        }
        at = uv; hit = true; break;
      } else at = vec2(-1.);
      step_ = t * SSR_GROWTH; t += step_;
    }
    oOcc.b = .28 + .72 * film;
    if (at.x < 0.) return;
    float fres = .10 + .9 * pow(1. - clamp(dot(-V, n), 0., 1.), 4.);
    vec2 e = smoothstep(vec2(0.), vec2(.09), at) * smoothstep(vec2(0.), vec2(.09), 1. - at);
    float k = clamp(fres * wet * 1.15, 0., .85) * e.x * e.y * (1. - smoothstep(60., 95., z)) * (hit ? 1. : .7);
    oRefl = vec4(min(textureLod(tColor, at, 0.).rgb, vec3(1.8)) * k, k);
  }`;

const SHAFTS = /* glsl */`
  varying vec2 vUv;
  uniform sampler2D tColor, tDepth;
  uniform vec3 uSun;   // screen position, visibility
  uniform float uAspect;
  void main() {
    vec2 step_ = (uSun.xy - vUv) / 26. * .92;
    float ign = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
    vec2 p = vUv + step_ * ign; float sum = 0., w = 1.;
    for (int i = 0; i < 26; i++) {
      if (textureLod(tDepth, p, 0.).r >= .999999) { // only the open sky shines
        vec2 o = (p - uSun.xy) * vec2(uAspect, 1.);
        sum += exp(-dot(o, o) * 7.) * w * min(dot(textureLod(tColor, p, 0.).rgb, vec3(.33)), 1.6);
      }
      w *= .955; p += step_;
    }
    gl_FragColor = vec4(vec3(sum / 26. * uSun.z), 1.);
  }`;

// Evens out the grain of the shading and the reflections, never across a depth edge. Half size too:
// it is a blur, and at full size it was the dearest part of the whole effect.
const SMOOTH = /* glsl */`
  layout(location = 0) out vec4 oRefl;
  layout(location = 1) out vec4 oOcc;
  in vec2 vUv;
  uniform sampler2D tRefl, tOcc;
  uniform vec2 uHalf;
  void main() {
    vec3 o0 = textureLod(tOcc, vUv, 0.).rgb;
    float occ = o0.r, w = 1., wr = 1.;
    vec4 re = textureLod(tRefl, vUv, 0.);
    for (int i = 0; i < 8; i++) {
      float a = float(i) * .7854; vec2 q = vUv + vec2(cos(a), sin(a)) * (mod(float(i), 2.) < .5 ? 1.2 : 2.3) / uHalf;
      vec2 s = textureLod(tOcc, q, 0.).rg;
      float k = exp(-abs(s.g - o0.g) * 9. / (1. + o0.g * .12));
      occ += s.r * k; w += k;
    }
    // A wet floor smears what it mirrors up and down, never sideways; standing water hardly at all. Near ground smears more.
    if (o0.b > 0.) {
      float far = o0.b * uHalf.y * .085 / (1. + o0.g * .07), start = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) - .5;
      for (int i = -6; i <= 6; i++) {
        float t = (float(i) + start) / 6.; vec2 q = vUv + vec2((abs(t) * 2. - 1.) * 1.3 * float(i % 2), t * far) / uHalf;
        float k = exp(-t * t * 2.2) * step(.001, textureLod(tOcc, q, 0.).b);
        re += textureLod(tRefl, q, 0.) * k; wr += k;
      }
    }
    oRefl = re / wr; oOcc = vec4(occ / w, o0.g, 0., 1.);
  }`;

// Four reads between the pixels take the grain out of the lamps' light, while the picture of it is still small.
const SOFTEN = /* glsl */`
  varying vec2 vUv;
  uniform sampler2D tLamps;
  void main() {
    vec2 px = 1.5 / vec2(textureSize(tLamps, 0));
    gl_FragColor = vec4((textureLod(tLamps, vUv + px * vec2(.33, 1.), 0.).rgb + textureLod(tLamps, vUv + px * vec2(-1., .33), 0.).rgb
      + textureLod(tLamps, vUv + px * vec2(-.33, -1.), 0.).rgb + textureLod(tLamps, vUv + px * vec2(1., -.33), 0.).rgb) * .25, 1.);
  }`;

const JOIN = /* glsl */`
  varying vec2 vUv;
  uniform sampler2D tColor, tRefl, tOcc, tShaft, tLamps;
  uniform vec3 uGlow; uniform float uLamps; uniform vec2 uReach; // the camera's near and far
  // Slow time. The living picture is a pane of glass, the glass Juno stands behind. It breaks outward from the player, the
  // pieces fly past the eye, and behind them is the world with its time stopped. Some stay in the frame until it runs again,
  // and then the rest come back, close up and bring the colour with them. Nothing here crosses the map: it is all on the lens.
  uniform sampler2D tDepth;
  uniform mat4 uInvProj, uCam;
  uniform vec4 uBody;   // where the player stands; w: 1 while slow time is anywhere on screen
  uniform vec4 uBreak;  // seconds since it began, since it ended (or -1), seconds left, width over height
  uniform vec2 uStruck; // where the player is on the screen, which is where the glass is struck
  uniform vec3 uAir;    // the sky's light, for the cut edges
  const float SEAL = .32;
  float h11(float n) { n = fract(n * .1031 + .117); n *= n + 33.33; n *= n + n; return fract(n); }
  float away(vec2 uv) { float d = textureLod(tDepth, uv, 0.).r; vec4 v = uInvProj * vec4(vec3(uv, d) * 2. - 1., 1.); return distance((uCam * vec4(v.xyz / v.w, 1.)).xyz, uBody.xyz); }
  vec2 onto(vec2 p) { return uStruck + p / vec2(uBreak.w, 1.); }
  // The piece at p (screen heights from the blow): cracks run out from it and chords join them, as glass goes; then odd
  // corners are cut off. mid: the middle of the piece, edge: how far to its nearest edge, lean: which way that edge faces.
  float piece(vec2 p, out vec2 mid, out float edge, out vec2 lean) {
    const float N = 13.; float a = atan(p.y, p.x) / 6.2831853 * N + N, i = floor(a);
    #define RAY(k) ((k) + .62 * (h11(mod(k, N) + 3.) - .5))
    if (a < RAY(i)) i -= 1.; else if (a > RAY(i + 1.)) i += 1.;
    float a0 = RAY(i) / N * 6.2831853, a1 = RAY(i + 1.) / N * 6.2831853, am = (a0 + a1) * .5, own = h11(mod(i, N) + 41.);
    vec2 dir = vec2(cos(am), sin(am)), s0 = vec2(-sin(a0), cos(a0)), s1 = vec2(sin(a1), -cos(a1));
    float x = max(dot(p, dir), 1e-3), k = max(floor(log2(x / .09) * 1.35 + own), -1.);
    float x0 = k < 0. ? 0. : .09 * exp2((k - own) / 1.35), x1 = .09 * exp2((k + 1. - own) / 1.35);
    float e0 = dot(p, s0), e1 = dot(p, s1), r0 = x - x0, r1 = x1 - x;
    edge = e0; lean = -s0;
    if (e1 < edge) { edge = e1; lean = -s1; }
    if (k >= 0. && r0 < edge) { edge = r0; lean = -dir; }
    if (r1 < edge) { edge = r1; lean = dir; }
    mid = dir * (x0 + x1) * .5; float id = h11(mod(i, N) * 7. + k * 31. + 5.), wide = min(x1 - x0, x * .48);
    for (int j = 0; j < 4; j++) {
      if (wide < .07 || (id < .22 && wide < .16)) break;
      float t = id * 43.; vec2 n = vec2(cos(t), sin(t)); float c = dot(p - mid, n) - (id - .5) * wide * .3, side = c < 0. ? -1. : 1.;
      if (abs(c) < edge) { edge = abs(c); lean = -n * side; }
      mid += n * side * wide * .24; id = h11(id * 977. + side * 13. + 60.); wide *= .55;
    }
    return id;
  }
  bool stays(vec2 mid, float id) { vec2 o = abs(onto(mid) - .5); return max(o.x, o.y) > .455 && id < .62; }
  struct Look { vec2 at; float glass, light, cut; };
  /** What this pixel shows: glass 1 = a piece of the living picture, 0 = the stopped world behind it. */
  Look look() {
    Look o = Look(vUv, 0., 0., 0.);
    if (away(vUv) < 1.6) { o.glass = 1.; return o; }                      // the player, in their own time
    vec2 p = (vUv - uStruck) * vec2(uBreak.w, 1.), mid, lean; float edge, id = piece(p, mid, edge, lean);
    bool closing = uBreak.y >= 0.;
    float t = closing ? max(SEAL - uBreak.y, 0.) : max(uBreak.x - .07 - length(p) * .035, 0.);
    float cracked = closing ? 1. - smoothstep(SEAL, .5, uBreak.y) : step(length(p) * .55, uBreak.x * 9.);
    vec2 from = p, tilt = vec2(h11(id * 71.) - .5, h11(id * 133.) - .5); float gone = 0.;
    if (t > 0. && stays(mid, id)) {
      // Left in the frame. It shakes when time is about to run again.
      float shake = smoothstep(.9, 0., uBreak.z) * (closing ? t / SEAL : 1.) * sin(uBreak.x * 70. + id * 40.) * .004, in_ = min(t * 8., 1.);
      from = mid + (p - mid) * (1. + .10 * in_ * id) + tilt * (.05 * in_ + shake); edge -= .006 * in_ * (1. + id);
      if (edge < 0.) return o;
    } else if (t > .55) return o; // long gone
    else if (t > 0.) {
      // Flying past the eye: together they spread, each of them turns and shrinks, so gaps open between them.
      float spread = 1. + 1.1 * t + 8. * t * t; vec2 q = p / spread; id = piece(q, mid, edge, lean);
      if (stays(mid, id)) return o;
      float size = 1. - .62 * smoothstep(0., .5, t), turn = (h11(id * 271.) - .5) * 7. * t, c = cos(turn), s = sin(turn);
      vec2 d = (q - mid) / size; d = vec2(c * d.x - s * d.y, s * d.x + c * d.y); d.x /= max(cos(t * 5. * (h11(id * 19.) + .2)), .15);
      vec2 m2; if (abs(piece(mid + d, m2, edge, lean) - id) > 1e-4) return o;
      tilt = vec2(h11(id * 71.) - .5, h11(id * 133.) - .5);
      from = mid + d + tilt * min(t * 1.2, .22); gone = smoothstep(.34, .55, t);
    } else from += tilt * .012 * cracked;
    float bevel = (1. - smoothstep(.001, .0065, edge)) * cracked, line = (1. - smoothstep(.0004, .0019, edge)) * cracked;
    from += lean * bevel * .035;                                           // the ground edge bends what is behind it
    o.at = clamp(onto(from), vec2(.001), vec2(.999));
    if (away(o.at) < 1.6) { if (t > 0.) return Look(vUv, 0., 0., 0.); o.at = vUv; } // never a second player in the glass
    o.glass = 1. - gone;
    float facing = dot(lean, vec2(-.5, .866));
    o.light = tilt.x * min(t * 5., 1.) * 1.1 + bevel * facing * .5; o.cut = line * (.25 + .75 * max(facing, 0.));
    return o;
  }
  /** The world with its time stopped: a photograph of it. Silver, cold in the shade, a breath of warmth where the sun is. */
  vec3 stopped(vec3 c) {
    float l = dot(c, vec3(.2126, .7152, .0722)), hi = max(c.r, max(c.g, c.b)), lo = min(c.r, min(c.g, c.b));
    float lit = smoothstep(.68, .92, (hi - lo) / max(hi, 1e-4)) * smoothstep(.22, .8, hi); // cores, warnings and gunfire keep their colour
    vec3 still = l * mix(vec3(.78, .94, 1.16), vec3(1.06, 1., .91), smoothstep(.03, .42, l)) * mix(.84, 1.06, smoothstep(.02, .4, l));
    vec2 m = vUv - .5;
    return mix(c, still * (1. - .4 * smoothstep(.1, .6, dot(m, m))), .9 - .85 * lit);
  }
  // The dark the drones bring (wave 40's opening, modules/blackouts.ts): a wall of black smoke that rolls over the site,
  // or closes in round one spot. Marched through, so it has a face, a height and light inside it.
  uniform vec4 uDark;      // wall: the way it travels (x, z), how far it has come. ring: its centre (x, z), its radius. w: 1 = ring
  uniform vec4 uDarkState; // how much of it there is, its height in metres, seconds, how far its shadow falls ahead of it
  uniform vec4 uCores[6];  // lights inside it: x, y, z, strength
  uniform float uCoreFall; // how quickly that light dies away
  uniform vec3 uDarkDay;   // the daylight on its face
  float h13(vec3 p) { p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
  float n3(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
    return mix(mix(mix(h13(i), h13(i + vec3(1, 0, 0)), f.x), mix(h13(i + vec3(0, 1, 0)), h13(i + vec3(1, 1, 0)), f.x), f.y),
      mix(mix(h13(i + vec3(0, 0, 1)), h13(i + vec3(1, 0, 1)), f.x), mix(h13(i + vec3(0, 1, 1)), h13(i + vec3(1, 1, 1)), f.x), f.y), f.z); }
  float within(vec3 p) { return uDark.w > .5 ? distance(p.xz, uDark.xy) - uDark.z : uDark.z - dot(p.xz, uDark.xy); }
  vec3 rollAt(vec3 p) { float s = uDarkState.y > 15. ? .085 : .34; vec3 q = p * s; q.y -= uDarkState.z * .22 * (s > .2 ? 1.6 : 1.); q.xz += uDarkState.z * .07; return q; }
  float rolls(vec3 q) { float a = n3(q); return a * .62 + n3(q * 2.3 + 7.1 + a * .8) * .38; } // big rolls that turn over at the face, small ones on them
  vec3 theDark(vec3 c) {
    float d = textureLod(tDepth, vUv, 0.).r;
    vec4 v = uInvProj * vec4(vec3(vUv, d) * 2. - 1., 1.);
    vec3 w = (uCam * vec4(v.xyz / v.w, 1.)).xyz, eye = uCam[3].xyz, ray = w - eye;
    float len = length(ray), H = uDarkState.y, big = H > 15. ? 1. : .3; ray /= len;
    // What it is about to reach is already in its shadow. What stands higher than it is still in daylight.
    if (d >= .999999) len = 520.;
    else c *= mix(1., H > 15. ? .36 : .22, smoothstep(-uDarkState.w, 0., within(w)) * (1. - smoothstep(H * .8, H * 1.7, w.y) * step(15., H)) * uDarkState.x);
    float t0 = 0., run = H > 15. ? 62. : 15.;
    if (uDark.w < .5) { float s0 = within(eye), rate = -dot(ray.xz, uDark.xy); if (s0 < -9.) { if (rate < 1e-3) return c; t0 = (-9. - s0) / rate; } }
    else {
      if (eye.y > H + 2.) { if (ray.y > -1e-3) return c; t0 = (eye.y - H - 2.) / -ray.y; }
      vec2 o = eye.xz - uDark.xy; float R = max(uDark.z - 3., 0.), a = dot(ray.xz, ray.xz), b = dot(o, ray.xz), k = dot(o, o) - R * R;
      if (k < 0. && a > 1e-5) t0 = max(t0, (-b + sqrt(max(b * b - a * k, 0.))) / a);
    }
    if (t0 >= len) return c;
    float ign = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
    float step_ = min(run, len - t0) / float(DARK_TAPS), through = 1.; vec3 lit = vec3(0.);
    for (int i = 0; i < DARK_TAPS; i++) {
      float t = t0 + (float(i) + ign) * step_; vec3 p = eye + ray * t;
      vec3 q = rollAt(p); float s = within(p), r = rolls(q), b = r * .8 + .12 * n3(q * 5.1 + 3.3 - uDarkState.z * .1) + .08 * n3(q * 11.3 + 1.7);
      // Some of it towers and some of it lags, or its crest is a hedge.
      float tower = big > .5 ? .62 + .8 * n3(vec3(p.xz * .021, uDarkState.z * .05).xzy) : 1., top = H * tower * (1. - exp(-max(s + 6. * big, 0.) / (9. * big))) + (b - .5) * H * .6;
      float dens = smoothstep(0., 5. * big, s + (b - .5) * 26. * big) * smoothstep(0., big > .5 ? 11. : 1.6, top - p.y);
      if (dens < .004) continue;
      // Ash, lit from the sky: a roll is pale on top and dark beneath, and the light is gone a few metres in.
      float deep = exp(-max(min(s, top - p.y), 0.) / (9. * big)), shade = clamp(.42 + (r - rolls(q + vec3(0., .5, -.28))) * 2.4, 0., 1.);
      vec3 col = uDarkDay * (.006 + .15 * shade * shade * deep * (.3 + .7 * clamp(p.y / H, 0., 1.)));
      if (big > .5) col = mix(col, uDarkDay * .15, 1. - exp(-t * .0024)); // the air between it and us
      for (int k = 0; k < 6; k++) { vec3 o = p - uCores[k].xyz; col += vec3(.2, .46, .88) * uCores[k].w * (.2 + b * b * 1.6) / (1. + dot(o, o) * uCoreFall); }
      float gone = 1. - exp(-dens * step_ * (big > .5 ? .55 : 1.5));
      lit += col * gone * through; through *= 1. - gone;
      if (through < .01) break;
    }
    // Deep in it there is nothing left to see, however thinly it was sampled.
    vec3 end = eye + ray * min(t0 + run, len);
    through *= 1. - smoothstep(4. * big, 14. * big, within(end)) * step(end.y, H * .8);
    return mix(c, c * through + lit, uDarkState.x);
  }
  void main() {
    Look seen = Look(vUv, 1., 0., 0.);
    if (uBody.w > 0.) seen = look();
    vec2 at = seen.at;
    vec4 c = texture2D(tColor, at);
    if (seen.light != 0.) { vec2 split = normalize(at - vUv + 1e-5) * .0016; c.r = texture2D(tColor, at - split).r; c.b = texture2D(tColor, at + split).b; } // glass bends blue more than red
    if (any(isnan(c)) || any(isinf(c))) c = vec4(0., 0., 0., 1.); // bloom would spread one bad pixel over the frame
    float occ = textureLod(tOcc, at, 0.).r;
    vec4 re = textureLod(tRefl, at, 0.);
    // Light sources are not darkened by what stands near them.
    float l = dot(c.rgb, vec3(.2126, .7152, .0722));
    c.rgb *= mix(mix(vec3(occ), vec3(pow(occ, .8), occ, pow(occ, .92)), .3), vec3(1.), smoothstep(1.2, 2.6, l));
    c.rgb = c.rgb * (1. - re.a * .75) + re.rgb;
    c.rgb += uGlow * texture2D(tShaft, vUv).r;
    if (uLamps > 0.) c.rgb += textureLod(tLamps, at, 0.).rgb * uLamps;
    if (uDarkState.x > 0.) c.rgb = theDark(c.rgb);
    if (uBody.w > 0.) c.rgb = mix(stopped(c.rgb), c.rgb * (1. + seen.light) + uAir * seen.cut * .8, seen.glass);
    // For the lens in the grade (Cinematic Mode): how far out of focus this is. Sharp from an arm's length to well past any fight.
    float far = uReach.x * uReach.y / (uReach.y - textureLod(tDepth, at, 0.).r * (uReach.y - uReach.x));
    c.a = max(smoothstep(48., 150., far), 1. - smoothstep(.3, .9, far));
    gl_FragColor = c;
  }`;

export interface ArenaPostSource {
  camera: () => ThreeTypes.PerspectiveCamera;
  sunDir: () => ThreeTypes.Vector3 | null;
  shaft: () => number;
  glow: () => ThreeTypes.Color | null;
  lamps?: () => LampAir | null;
}

export function createArenaPost(THREE: typeof ThreeTypes, atmo: any, source: ArenaPostSource, high: boolean) {
  const half = new THREE.WebGLRenderTarget(4, 4, { count: 2, type: THREE.HalfFloatType, depthBuffer: false } as any);
  const smooth = half.clone();
  const quarter = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false });
  const lampLit = quarter.clone(), lampSoft = quarter.clone(), lampLight = createLampLight(THREE, atmo, high ? 8 : 6);
  const mat4 = () => ({ value: new THREE.Matrix4() }), tex = () => ({ value: null as any });
  const base = { vertexShader: VERTEX, depthTest: false, depthWrite: false, toneMapped: false };
  const size = new THREE.Vector2(4, 4);
  const twoOut = { ...base, glslVersion: THREE.GLSL3, vertexShader: "out vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }" };
  const gather = new THREE.ShaderMaterial({ ...twoOut, fragmentShader: GATHER,
    defines: { AO_TAPS: high ? 14 : 9, SSR_TAPS: high ? 26 : 18, SSR_GROWTH: high ? ".24" : ".36" },
    uniforms: { tColor: tex(), tDepth: tex(), tSite: atmo.siteMap, tSky: atmo.siteSky, uProj: mat4(), uInvProj: mat4(), uCam: mat4(), uView: mat4(),
      uSize: { value: size }, uState: atmo.state, uBox: atmo.siteBox, tWake: atmo.wake?.map ?? tex(), uWake: atmo.wake?.box ?? { value: new THREE.Vector4() } } });
  const shafts = new THREE.ShaderMaterial({ ...base, fragmentShader: SHAFTS,
    uniforms: { tColor: tex(), tDepth: tex(), uSun: { value: new THREE.Vector3() }, uAspect: { value: 1 } } });
  const blur = new THREE.ShaderMaterial({ ...twoOut, fragmentShader: SMOOTH,
    uniforms: { tRefl: { value: half.textures[0] }, tOcc: { value: half.textures[1] }, uHalf: { value: new THREE.Vector2(4, 4) } } });
  const join = new THREE.ShaderMaterial({ ...base, fragmentShader: JOIN, defines: { DARK_TAPS: high ? 26 : 16 },
    uniforms: { tColor: tex(), tRefl: { value: smooth.textures[0] }, tOcc: { value: smooth.textures[1] }, tShaft: tex(), uGlow: { value: new THREE.Color() }, tLamps: { value: lampSoft.texture }, uLamps: { value: 0 }, uReach: { value: new THREE.Vector2(.1, 480) },
      tDepth: tex(), uInvProj: mat4(), uCam: mat4(), uBody: { value: new THREE.Vector4() }, uStruck: { value: new THREE.Vector2() }, uBreak: { value: new THREE.Vector4() }, uAir: { value: new THREE.Color() },
      uDark: { value: new THREE.Vector4() }, uDarkState: { value: new THREE.Vector4() }, uDarkDay: { value: new THREE.Color() }, uCoreFall: { value: 1 }, uCores: { value: Array.from({ length: 6 }, () => new THREE.Vector4()) } } });
  const soften = new THREE.ShaderMaterial({ ...base, fragmentShader: SOFTEN, uniforms: { tLamps: { value: lampLit.texture } } });
  const sun = new THREE.Vector3(), struck = new THREE.Vector3(), forward = new THREE.Vector3();

  class ArenaPost extends Pass {
    quad = new FullScreenQuad(gather);
    /** How much of the lamps' light in the air to show; 0 is without. */
    lampGain = 1;
    softened = false;
    /** Slow time, written every frame by the game (see slow_time.ts). */
    slow = { on: false, centre: new THREE.Vector3(), since: 0, after: -1, left: 0 };
    /** The dark a film brings on (blackouts.ts), written by the game while one plays. `amount` 0 is off. */
    dark = { amount: 0, ring: false, x: 0, z: 0, reach: 0, height: 40, shadow: 20, coreFall: 1, time: 0, day: join.uniforms.uDarkDay.value as ThreeTypes.Color, cores: join.uniforms.uCores.value as ThreeTypes.Vector4[] };
    setSize(w: number, h: number) {
      size.set(Math.floor(w), Math.floor(h));
      const hw = Math.max(1, Math.round(w / 2)), hh = Math.max(1, Math.round(h / 2));
      half.setSize(hw, hh); smooth.setSize(hw, hh); blur.uniforms.uHalf.value.set(hw, hh);
      lampLit.setSize(high ? hw : Math.max(1, Math.round(w / 3)), high ? hh : Math.max(1, Math.round(h / 3)));
      lampSoft.setSize(lampLit.width, lampLit.height);
      quarter.setSize(Math.max(1, Math.round(w / 4)), Math.max(1, Math.round(h / 4)));
    }
    render(renderer: any, writeBuffer: any, readBuffer: any) {
      const cam = source.camera(), g = gather.uniforms;
      const draw = (material: ThreeTypes.ShaderMaterial, target: any) => {
        this.quad.material = material; renderer.setRenderTarget(target); this.quad.render(renderer);
      };
      g.tColor.value = readBuffer.texture; g.tDepth.value = readBuffer.depthTexture;
      g.uProj.value.copy(cam.projectionMatrix); g.uInvProj.value.copy(cam.projectionMatrixInverse);
      g.uCam.value.copy(cam.matrixWorld); g.uView.value.copy(cam.matrixWorldInverse);
      draw(gather, half);
      draw(blur, smooth);

      const dir = source.sunDir(), s = shafts.uniforms;
      let strength = 0;
      if (dir) {
        cam.getWorldDirection(forward);
        strength = source.shaft() * Math.max(0, forward.dot(dir) - .15) * 1.3;
        sun.setFromMatrixPosition(cam.matrixWorld).addScaledVector(dir, 300).project(cam);
      }
      s.tColor.value = readBuffer.texture; s.tDepth.value = readBuffer.depthTexture;
      s.uSun.value.set(sun.x * .5 + .5, sun.y * .5 + .5, strength); s.uAspect.value = size.x / size.y;
      // With the sun this far outside the picture nothing of its glow reaches the edge.
      const px = s.uSun.value.x, py = s.uSun.value.y;
      if (Math.hypot(Math.max(-px, px - 1, 0) * s.uAspect.value, Math.max(-py, py - 1, 0)) > .95) strength = 0;
      if (strength > 0) draw(shafts, quarter);

      const j = join.uniforms;
      j.uLamps.value = this.lampGain > 0 && lampLight.draw(renderer, lampLit, readBuffer.depthTexture, cam, source.lamps?.() ?? null) ? this.lampGain : 0;
      if (j.uLamps.value > 0 || !this.softened) { this.softened = true; draw(soften, lampSoft); } // once whatever the hour, so it is linked
      j.tColor.value = readBuffer.texture;
      j.uReach.value.set(cam.near, cam.far);
      j.tShaft.value = quarter.texture;
      j.uGlow.value.setRGB(0, 0, 0);
      if (strength > 0 && source.glow()) j.uGlow.value.copy(source.glow()!);
      const slow = this.slow;
      j.uBody.value.w = slow.on ? 1 : 0;
      j.tDepth.value = readBuffer.depthTexture;
      const dark = this.dark;
      j.uDark.value.set(dark.x, dark.z, dark.reach, dark.ring ? 1 : 0); j.uDarkState.value.set(dark.amount, dark.height, dark.time, dark.shadow); j.uCoreFall.value = dark.coreFall;
      if (slow.on || dark.amount > 0) {
        j.uInvProj.value.copy(cam.projectionMatrixInverse); j.uCam.value.copy(cam.matrixWorld);
        j.uBody.value.set(slow.centre.x, slow.centre.y, slow.centre.z, slow.on ? 1 : 0);
        j.uBreak.value.set(slow.since, slow.after, slow.left, size.x / size.y);
        struck.copy(slow.centre).applyMatrix4(cam.matrixWorldInverse);
        if (struck.z < -.3) { struck.applyMatrix4(cam.projectionMatrix); j.uStruck.value.set(struck.x, struck.y).multiplyScalar(.5).addScalar(.5).clampScalar(.12, .88); }
        else j.uStruck.value.set(.5, .4); // the eye is at the sights
        const air = atmo.air.mid.value;
        j.uAir.value.setRGB(air.x, air.y, air.z);
      }
      draw(join, this.renderToScreen ? null : writeBuffer);
    }
  }
 return new ArenaPost();
}
