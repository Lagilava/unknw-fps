// Photographs everything the menus print: the guns, the machines, and the people in the story.
//   node src/tests/static-server.cjs &   then
//   node src/scripts/photograph-menu.cjs /tmp/photos [guns,machines,people]
//   python3 src/scripts/print-menu-photos.py /tmp/photos
const fs = require("node:fs");
const { chromium } = require("playwright");

const out = process.argv[2], want = (process.argv[3] || "guns,machines,people").split(",");
const GUNS = ["pistol", "rifle", "shotgun", "sniper", "smg", "lmg", "dmr", "akimbo", "flak"];
const RED = [.20, .035, .02], GREEN = [.035, .095, .070];
// name: who, the pose (story_stage.ts), and how grey. Juno is as she stands on that visit.
const easy = { near: .55, yaw: -.22, pitch: 0, roll: .04, smile: .35, sad: 0, brows: .1 };
const juno = (who, grey, coat, height = 1.66, stoop = 0, more = {}) => ({ look: { who, grey, coat, height, stoop }, pose: { ...easy, ...more } });
const PEOPLE = {
  empty: juno("juno_17", 0, RED, 1.64, 0, { here: 0 }),   // the room alone, to cut the others out of it
  juno_1: juno("juno_17", 0, RED, 1.64, 0, { smile: 0, angry: .6 }),
  juno_2: juno("juno_17", 0, RED, 1.64, 0, { yaw: .2 }),
  juno_4: juno("juno_17", 0, RED, 1.64, 0, { smile: .7, roll: .08, brows: .4 }),
  juno_7: juno("juno_library", 0, GREEN, 1.64, 0, { smile: 1, brows: .4 }),
  juno_11: juno("juno_library", 0, GREEN, 1.64, .06, { yaw: .2, smile: .2, sad: .3, tired: .5 }),
  juno_16: juno("juno_library", 0, GREEN, 1.64, .10, { yaw: .35, smile: 0, sad: .6, tired: .6 }),
  juno_21: juno("juno_library", 0, GREEN, 1.64, .16, { smile: .1, sad: .8, tired: .9, pitch: .05 }),
  juno_26: juno("juno_17", 0, RED, 1.64, .08, { smile: .8, tired: .4 }),
  juno_31: juno("juno_17", 0, RED, 1.64, .24, { smile: .3, sad: .5, tired: 1.2, pitch: .1 }),
  vey: juno("vey_52", .55, [.10, .02, .03], 1.80, 0, { smile: 1, brows: .5, yaw: .18 }),
  adeyemi: juno("adeyemi_60", .55, [.12, .07, .16], 1.60, .1, { smile: .15, angry: .25 }),
};

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined, args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader"] });
  const save = (name, url) => { fs.writeFileSync(`${out}/${name}.png`, Buffer.from(url.split(",")[1], "base64")); console.log(name); };

  const studio = async (names, take) => {
    const page = await browser.newPage();
    page.on("pageerror", error => console.error(error.message));
    await page.route("**/__photo.html", route => route.fulfill({ contentType: "text/html", body:
      `<script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js","three/":"/node_modules/three/"}}</script>` }));
    await page.goto("http://127.0.0.1:8000/__photo.html");
    for (const name of names) save(name, await page.evaluate(take, name));
    await page.close();
  };

  const jobs = [];
  // Side on, muzzle to the right, lit from above with a white card behind the camera.
  if (want.includes("guns")) jobs.push(studio(GUNS, async gun => {
    const THREE = await import("three");
    const { GLTFLoader } = await import("three/examples/jsm/loaders/GLTFLoader.js");
    const { MeshoptDecoder } = await import("three/examples/jsm/libs/meshopt_decoder.module.js");
    const { RoomEnvironment } = await import("three/examples/jsm/environments/RoomEnvironment.js");
    const { scene: model } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(`/assets/models/weapons/${gun}-reload.glb`);
    const scene = new THREE.Scene(); scene.add(model);
    const box = new THREE.Box3().setFromObject(model), size = box.getSize(new THREE.Vector3()), mid = box.getCenter(new THREE.Vector3());
    const width = 1400, height = Math.ceil(width * size.y / size.x);
    const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
    renderer.setSize(width, height, false); renderer.setClearColor(0, 0);
    scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), .02).texture; scene.environmentIntensity = 1.2;
    const sun = new THREE.DirectionalLight(0xffffff, 5); sun.position.set(-.4, 1, .7); scene.add(sun);
    const camera = new THREE.OrthographicCamera(-size.x / 2, size.x / 2, size.y / 2, -size.y / 2, .01, 1000);
    camera.position.set(mid.x, mid.y, box.max.z + 10);
    renderer.render(scene, camera);
    return renderer.domElement.toDataURL("image/png");
  }));

  // Head and shoulders, from a little below, the way they look down at you.
  if (want.includes("machines")) jobs.push(studio(["warden", "seraph", "cherub", "clone", "you"], async kind => {
    const THREE = await import("three");
    const { RoomEnvironment } = await import("three/examples/jsm/environments/RoomEnvironment.js");
    const scene = new THREE.Scene(); let root, frame;
    if (kind === "clone" || kind === "you") {
      const { GLTFLoader } = await import("three/examples/jsm/loaders/GLTFLoader.js");
      const { MeshoptDecoder } = await import("three/examples/jsm/libs/meshopt_decoder.module.js");
      root = (await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(kind === "you" ? "/assets/Pete.glb" : "/assets/models/crew/foreman.glb")).scene;
      if (kind === "you") for (const [part, tint, lift] of [["Shirt", 0xb9c8d2, 1.45], ["Helmet", 0xf0b548, .86]]) { // as `finishes` in environment.js
        const mesh = root.getObjectByName("Ch17_" + part); mesh.material = mesh.material.clone(); mesh.material.color.set(tint).multiplyScalar(lift);
      }
      root.traverse(o => { const s = /(Left|Right)(Arm|UpLeg)$/.exec(o.name); if (s && s[2] === "Arm") o.rotation.x += 1.15; });
      frame = kind === "you" ? [.70, 1.03] : [.56, 1.03]; // the staff pass: you in your hat and vest, as you look in the game
    } else {
      const { mergeGeometries } = await import("three/examples/jsm/utils/BufferGeometryUtils.js");
      const { studioDrone } = await import("/src/scripts/studio-drone.mjs");
      root = studioDrone(THREE, mergeGeometries, kind);
      // One ink has no glow in it: the lit rings and crystals become plain white shapes, and the haze round them goes.
      root.traverse(o => {
        if (!o.isMesh || !o.material.transparent) return;
        if (o.material.map) o.visible = false;
        else o.material = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide });
      });
    }
    scene.add(root); scene.updateMatrixWorld(true);
    const box = new THREE.Box3(), v = new THREE.Vector3();
    root.traverseVisible(o => { if (o.isMesh) for (let i = 0; i < o.geometry.attributes.position.count; i += 7) box.expandByPoint(o.getVertexPosition(i, v).applyMatrix4(o.matrixWorld)); o.frustumCulled = false; });
    const size = box.getSize(new THREE.Vector3()), mid = box.getCenter(new THREE.Vector3());
    const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
    renderer.setSize(700, 840, false); renderer.setClearColor(0, 0);
    scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), .02).texture; scene.environmentIntensity = kind === "clone" ? .5 : .9;
    const key = new THREE.DirectionalLight(0xffffff, 5), rim = new THREE.DirectionalLight(0xffffff, 4);
    key.position.set(-1, 1.1, 1); rim.position.set(1, .5, -.6); scene.add(key, rim);
    if (!frame) { // the drones by the face: their blades and wings would push it out of the middle
      const face = root.userData.head.getWorldPosition(new THREE.Vector3());
      mid.x = face.x; mid.z = face.z; frame = [-.98, .62].map(up => (face.y + up - box.min.y) / size.y);
    }
    const tall = size.y * (frame[1] - frame[0]), camera = new THREE.PerspectiveCamera(24, 700 / 840, .01, 100);
    const look = new THREE.Vector3(mid.x, box.min.y + size.y * (frame[0] + frame[1]) / 2, mid.z), far = tall / 2 / Math.tan(12 * Math.PI / 180);
    const turn = { warden: -.38, seraph: .42, cherub: -.15, clone: .5, you: .3 }[kind];
    camera.position.set(look.x + Math.sin(turn) * far, look.y - tall * .25, look.z + Math.cos(turn) * far); camera.lookAt(look);
    renderer.render(scene, camera);
    return renderer.domElement.toDataURL("image/png");
  }));

  if (want.includes("people")) jobs.push((async () => {
    const page = await browser.newPage({ viewport: { width: 1000, height: 1200 } });
    page.on("pageerror", error => console.error(error.message));
    await page.goto("http://127.0.0.1:8000/src/story_lab.html"); await page.waitForSelector("body[data-ready]", { state: "attached" });
    const shoot = (name, { look, pose }) => page.evaluate(([look, pose]) => window.pose("visit", look,
      { near: 0, yaw: 0, pitch: 0, roll: 0, x: 0, smile: 0, sad: 0, angry: 0, brows: 0, cry: 0, talk: 0, shake: 0, hand: 0, handX: .2, handY: 1.5, tired: 0, zoom: 1, panX: 0, panY: 0, orbit: 0, here: 1, light: 1, ...pose }, 0, 1, true), [look, pose]).then(url => save(name, url));
    for (const name in PEOPLE) await shoot(name, PEOPLE[name]).catch(error => console.error(name, error.message));
  })());
  await Promise.all(jobs);
  await browser.close();
})().catch(error => { console.error(error); process.exit(1); });
