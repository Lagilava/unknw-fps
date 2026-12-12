const { test, expect } = require("@playwright/test");
const URL = "http://127.0.0.1:8000/src/first_person_shooter_room_game%20(1).html?test=1";

test("shots use the struck surface for particles and marks on grouped props", async ({ page }) => {
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(URL, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => document.body.dataset.rbReady === "1", null, { timeout: 180000 });
  await page.locator("#startBtn").click();
  await page.waitForFunction(() => window.__rbTest.getState() === "playing");
  await page.keyboard.down("Space");
  await page.waitForFunction(() => !document.body.classList.contains("rb-cutscene"));
  await page.keyboard.up("Space");
  await page.evaluate(() => window.__rbTest.setUnlimitedHealth(true));

  const tags = await page.evaluate(() => {
    const found = new Set();
    for (const root of window.__wallMeshes) root.traverse(o => {
      for (const mat of Array.isArray(o.material) ? o.material : [o.material]) {
        if (mat?.userData.impactSurface) found.add(mat.userData.impactSurface);
      }
    });
    return [...found];
  });
  for (const surface of ["concrete", "brick", "metal", "glass", "wood", "rubber", "dirt"]) expect(tags).toContain(surface);

  const textures = {};
  for (const surface of ["concrete", "brick", "metal", "wood", "glass", "dirt", "rubber", "water"]) {
    await page.waitForFunction(() => window.__rbTest.getAmmo().fireCooldown <= 0 && window.__rbTest.getAmmo().reloadTimer <= 0);
    const result = await page.evaluate(async kind => {
      const THREE = await import("three");
      const scene = window.__rbTest.getScene();
      const camera = scene.getObjectByProperty("isPerspectiveCamera", true);
      const group = new THREE.Group();
      const mat = new THREE.MeshStandardMaterial(); mat.userData.impactSurface = kind;
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(6, 6, .1), mat);
      group.add(mesh);
      camera.getWorldPosition(group.position);
      group.position.addScaledVector(camera.getWorldDirection(new THREE.Vector3()), 1);
      camera.getWorldQuaternion(group.quaternion);
      scene.add(group); group.updateMatrixWorld(true);
      window.__wallMeshes.unshift(group);
      const before = window.__rbTest.getSurfaceImpacts().length;
      const particlesBefore = window.__rbParticles().live;
      const ammoBefore = window.__rbTest.getAmmo().mag;
      const canvas = document.getElementById("gameCanvas");
      canvas.dispatchEvent(new MouseEvent("mousedown", { button: 0, bubbles: true }));
      window.dispatchEvent(new MouseEvent("mouseup", { button: 0 }));
      const holes = window.__rbTest.getSurfaceImpacts();
      const result = { before, after: holes.length, hole: holes.at(-1), particles: window.__rbParticles().live - particlesBefore,
        ammoBefore, ammoAfter: window.__rbTest.getAmmo().mag };
      window.__wallMeshes.shift(); scene.remove(group); mesh.geometry.dispose(); mat.dispose();
      return result;
    }, surface);
    expect(result.ammoAfter).toBe(result.ammoBefore - 1);
    expect(result.particles).toBeGreaterThan(0);
    if (surface === "water") expect(result.after).toBe(result.before);
    else {
      expect(result.after).toBe(result.before + 1);
      expect(result.hole.surface).toBe(surface);
      textures[surface] = result.hole.texture;
    }
  }
  expect(new Set([textures.concrete, textures.metal, textures.wood, textures.glass]).size).toBe(4);
  expect(errors).toEqual([]);
});
