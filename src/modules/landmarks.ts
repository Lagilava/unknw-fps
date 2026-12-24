// UNKNW — world landmark manifest (asset-pipeline drop-in point).
//
// HOW TO ADD A LANDMARK:
//   1. Put a CC0/licensed .glb (or .gltf) into  assets/landmarks/
//   2. Add an entry to the LANDMARKS array below.
//   3. Reload — it loads at boot, is placed in the world, picks up the scene's
//      image-based lighting (scene.environment) automatically, and can register a
//      collider so it blocks the player + enemies.
//
// COORDINATE REFERENCE (world units, y=0 is ground):
//   Interior building : x -68..68,  z -40..120  (collision is the MAP grid)
//   Exterior day zone : x -72..72,  z 120..230  (player exits south through 3 doors)
//   Colliders registered here apply to the EXTERIOR zone only.
//
// ENTRY FIELDS:
//   url        (required) e.g. "../assets/landmarks/statue.glb"
//   x, z       (required) world position (z into the exterior zone for big props)
//   y          (optional) vertical offset; default 0
//   scale      (optional) number for uniform, or [sx,sy,sz]; default 1
//   rotationY  (optional) yaw in radians; default 0
//   collider   (optional) { w, d } full-size AABB footprint (exterior) that blocks movement
//   castShadow (optional) default false (this build runs shadows off for performance)
//
// Keep model poly/texture budgets modest — the renderer is draw-call bound, so a few
// well-made hero landmarks beat many small props.

// The city around the arena is generated: modules/skyline.ts.
const B = "../assets/world/";
export const LANDMARKS = [
  // ── Hero landmark: statue centrepiece in the reachable exterior plaza ──
  { url: B + "quay-guardian.glb", x: 0, z: 175, scale: 6, rotationY: Math.PI, collider: { w: 4, d: 4 } },
];
