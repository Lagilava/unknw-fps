// How the baked water becomes lit water. The flipbook (src/scripts/bake-water-flipbook.py) is a jet breaking up into drops, rendered to DATA:
// R = what a drop shows, from the dark ground to the bright sky, G = opacity, B = glints. Everything that shows it goes through here.

/** Page-relative, like every runtime asset path (see CLAUDE.md). */
export const WATER_FLIPBOOK_URL = "../assets/textures/fx/water-flipbook.webp";

/** Needs uniform sampler2D uWater. No backticks in here (template literal). */
export const WATER_GLSL = /* glsl */ `
// Clip 0 is a piece of the jet beading up in flight, clip 1 drops thrown up off the floor. 32 frames each, 8 to a row.
vec4 waterFrame(float clip, float f, vec2 at) {
  vec2 uv = clamp(at, 0.004, 0.996), cell = vec2(mod(f, 8.0), clip * 4.0 + floor(f / 8.0));
  return texture2D(uWater, (cell + vec2(uv.x, 1.0 - uv.y)) / 8.0);
}
float waterCover(vec4 d) { return d.g * (0.42 + 0.56 * d.r); }
// Clear water has no colour: it is the ground and the sky seen in a lens, side by side. Never white all over, or it reads as milk.
vec3 waterLight(vec4 d, vec3 tint, float glints) {
  return tint * mix(vec3(0.15, 0.18, 0.19), vec3(1.0, 1.07, 1.1), d.r * d.r * 0.5 + d.r * 0.5) + glints * d.b * d.b;
}
`;
