// Saves the three drones as the game builds them (plates, bones and where each corner rides) for choreography/drones.py.
//   node src/tests/static-server.cjs &   then   node src/scripts/export-drone-bodies.cjs
const fs = require("node:fs"), path = require("node:path"), { gzipSync } = require("node:zlib");
const { chromium } = require("playwright");
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined, args: ["--use-gl=angle", "--use-angle=swiftshader"] });
  const page = await browser.newPage();
  page.on("pageerror", error => console.error(error.message));
  await page.goto("http://127.0.0.1:8000/src/anim_lab.html");
  await page.waitForFunction(() => document.body.dataset.ready === "1");
  const bodies = await page.evaluate(async () => {
    const out = {}, tidy = n => +n.toFixed(4);
    for (const kind of ["warden", "seraph", "cherub"]) {
      const { body } = await animLab.actor(kind), { attributes, groups } = body.body.geometry, { bones, boneInverses } = body.skeleton;
      out[kind] = {
        bones: bones.map((b, i) => [b.name, bones.indexOf(b.parent), boneInverses[i].clone().invert().elements.slice(12, 15).map(tidy), b.quaternion.toArray().map(tidy)]),
        groups: groups.map(g => [g.start, g.count, g.materialIndex]), pos: Array.from(attributes.position.array, tidy),
        bone: Array.from({ length: attributes.position.count }, (_, i) => attributes.skinIndex.getX(i)),
      };
    }
    return out;
  });
  const file = path.join(__dirname, "../../choreography/drone-bodies.json.gz");
  fs.writeFileSync(file, gzipSync(JSON.stringify(bodies), { level: 9 }));
  console.log(file, fs.statSync(file).size >> 10, "KB");
  await browser.close();
})().catch(error => { console.error(error); process.exit(1); });
