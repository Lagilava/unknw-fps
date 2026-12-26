// Saves the game's Warden (modules/storm_warden.ts, built in code) as a GLB, for scripts that need it in Blender.
//   node src/tests/static-server.cjs &   then   node src/scripts/export-warden.cjs /tmp/shots/warden.glb
const fs = require("node:fs");
const { chromium } = require("playwright");
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined });
  const page = await browser.newPage();
  await page.route("**/__warden.html", route => route.fulfill({ contentType: "text/html", body:
    `<script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js","three/":"/node_modules/three/"}}</script>` }));
  page.on("pageerror", error => console.error(error.message));
  await page.goto("http://127.0.0.1:8000/__warden.html");
  const data = await page.evaluate(async () => {
    const THREE = await import("three");
    const { mergeGeometries } = await import("three/examples/jsm/utils/BufferGeometryUtils.js");
    const { GLTFExporter } = await import("three/examples/jsm/exporters/GLTFExporter.js");
    const { studioDrone } = await import("/src/scripts/studio-drone.mjs");
    const root = studioDrone(THREE, mergeGeometries, "warden");
    const scene = new THREE.Scene(); scene.add(root); scene.updateMatrixWorld(true);
    // Bake the pose: only the shape is wanted.
    const plain = new THREE.Scene(), grey = new THREE.MeshStandardMaterial();
    root.traverseVisible(o => {
      if (!o.isMesh || o.material.transparent) return; // the armour, not the glow around it
      const source = o.geometry, position = source.attributes.position, geometry = new THREE.BufferGeometry(), v = new THREE.Vector3(), out = new Float32Array(position.count * 3);
      for (let i = 0; i < position.count; i++) { o.getVertexPosition(i, v); v.applyMatrix4(o.matrixWorld).toArray(out, i * 3); }
      geometry.setAttribute("position", new THREE.BufferAttribute(out, 3)); if (source.index) geometry.setIndex(source.index.clone());
      geometry.computeVertexNormals(); const mesh = new THREE.Mesh(geometry, grey); mesh.name = o.name || "part"; plain.add(mesh);
    });
    const buffer = await new GLTFExporter().parseAsync(plain, { binary: true });
    let text = ""; for (const byte of new Uint8Array(buffer)) text += String.fromCharCode(byte);
    return btoa(text);
  });
  fs.writeFileSync(process.argv[2], Buffer.from(data, "base64"));
  await browser.close();
})().catch(error => { console.error(error); process.exit(1); });
