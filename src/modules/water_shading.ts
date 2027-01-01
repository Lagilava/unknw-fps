// How the baked water becomes lit water. The flipbook (src/scripts/bake-water-flipbook.py) is two liquid simulations rendered to DATA:
// R = how light the water is, from its own shade to white, G = opacity, B = glints. Everything that shows it goes through here.

/** Page-relative, like every runtime asset path (see CLAUDE.md). */
export const WATER_FLIPBOOK_URL = "../assets/textures/fx/water-flipbook.webp";

/** Needs uniform sampler2D uWater. No backticks in here (template literal). */
export const WATER_GLSL = /* glsl */ `
// Clip 0 is a rope of water torn apart in flight, clip 1 water thrown up off the floor. 32 frames each, 8 to a row.
vec4 waterFrame(float clip, float f, vec2 at) {
  vec2 uv = clamp(at, 0.004, 0.996), cell = vec2(mod(f, 8.0), clip * 4.0 + floor(f / 8.0));
  return texture2D(uWater, (cell + vec2(uv.x, 1.0 - uv.y)) / 8.0);
}
// Never quite solid: what is behind a single string of it shows through, and only many together are white.
float waterCover(vec4 d) { float c = smoothstep(0.02, 0.9, d.g); return c * (0.42 + 0.38 * d.r); }
// Torn water is white with grey-green shade in its folds. The light on it is the scene's: the caller multiplies that in.
vec3 waterLight(vec4 d, vec3 tint, float glints) {
  float lit = d.r * d.r * (3.0 - 2.0 * d.r);
  return tint * mix(vec3(0.26, 0.33, 0.37), vec3(1.0), 0.25 * d.r + 0.75 * lit) + glints * d.b * d.b;
}
`;
