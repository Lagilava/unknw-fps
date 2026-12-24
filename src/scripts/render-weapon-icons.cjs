// Draws the HUD's gun icons from the real weapon models.
//   node src/tests/static-server.cjs &   then
//   node src/scripts/render-weapon-icons.cjs [http://127.0.0.1:8000] /tmp/guns
//   python3 src/scripts/ink-weapon-icons.py /tmp/guns
// Each gun is photographed side on, muzzle to the right: normals in RGB, shape in alpha.
const fs = require("node:fs");
const { chromium } = require("playwright");

const base = process.argv.length > 3 ? process.argv[2] : "http://127.0.0.1:8000";
const out = process.argv[process.argv.length - 1];
const GUNS = ["rifle", "shotgun", "sniper", "pistol", "smg", "lmg", "dmr", "akimbo", "flak", "flamethrower"];

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined, args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader"] });
  const page = await browser.newPage();
  page.on("pageerror", error => console.error(error.message));
  await page.route("**/__icons.html", route => route.fulfill({ contentType: "text/html", body:
    `<script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js","three/":"/node_modules/three/"}}</script>` }));
  await page.goto(`${base}/__icons.html`);
  for (const gun of GUNS) {
    const file = gun === "flamethrower" ? gun : `${gun}-reload`;
    const shot = await page.evaluate(async ({ file, gun }) => {
      const THREE = await import("three");
      const { GLTFLoader } = await import("three/examples/jsm/loaders/GLTFLoader.js");
      const { MeshoptDecoder } = await import("three/examples/jsm/libs/meshopt_decoder.module.js");
      const { scene: model } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(`/assets/models/weapons/${file}.glb`);
      const scene = new THREE.Scene(); scene.add(model);
      scene.overrideMaterial = new THREE.MeshNormalMaterial({ side: THREE.DoubleSide });
      const box = new THREE.Box3().setFromObject(model), size = box.getSize(new THREE.Vector3()), mid = box.getCenter(new THREE.Vector3());
      const width = 1600, height = Math.ceil(width * size.y / size.x);
      const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
      renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
      renderer.setSize(width, height, false); renderer.setClearColor(0, 0);
      const camera = new THREE.OrthographicCamera(-size.x / 2, size.x / 2, size.y / 2, -size.y / 2, 0.01, 1000);
      camera.position.set(mid.x, mid.y, box.max.z + 10);
      renderer.render(scene, camera);
      const url = renderer.domElement.toDataURL("image/png"); renderer.dispose();
      const parts = []; model.traverse(o => { if (o.isMesh) parts.push(o.name); });
      return { url, size: size.toArray(), parts };
    }, { file, gun });
    fs.writeFileSync(`${out}/${gun}.png`, Buffer.from(shot.url.split(",")[1], "base64"));
    console.log(gun, shot.size.map(n => n.toFixed(2)).join(" x "), shot.parts.join(","));
  }
  await browser.close();
})().catch(error => { console.error(error); process.exit(1); });
