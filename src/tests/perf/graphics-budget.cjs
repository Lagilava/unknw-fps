// Development-only before/after probe. Never imported by either game entry point.
// Start the static server, then:
// node src/tests/perf/graphics-budget.cjs snapshot
// node src/tests/perf/graphics-budget.cjs baseline
// node src/tests/perf/graphics-budget.cjs candidate
// Baseline and baseline-* labels use the snapshot; other labels use working sources.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { gzipSync } = require('node:zlib');
const { transformSync } = require('esbuild');
const { chromium } = require('playwright');

const root = path.resolve(__dirname, '../../..');
const out = path.join(root, 'test-artifacts/graphics-budget');
const sources = ['src/environment.js', 'src/exterior_map.js', 'src/three_fps_game.ts', 'src/modules/dev_engine.ts'];
const label = process.argv[2] || 'candidate';
const useBaseline = label === 'baseline' || label.startsWith('baseline-');
fs.mkdirSync(out, { recursive: true });
const hash = value => crypto.createHash('sha256').update(value).digest('hex');
if (label === 'snapshot') {
  const manifest = {};
  for (const name of sources) {
    const data = fs.readFileSync(path.join(root, name));
    fs.writeFileSync(path.join(out, path.basename(name)), data);
    manifest[name] = { sha256: hash(data), bytes: data.length, gzipBytes: gzipSync(data).length };
  }
  fs.writeFileSync(path.join(out, 'baseline-source.json'), JSON.stringify(manifest, null, 2));
  console.log('Saved current working sources as the baseline.');
  process.exit(0);
}

const seconds = Number(process.env.GRAPHICS_SECONDS || 10);
const repeats = Number(process.env.GRAPHICS_REPEATS || 1);
const cinematic = process.env.GRAPHICS_CINEMATIC !== 'off';
const shadows = process.env.GRAPHICS_SHADOWS !== 'off';
const width = Number(process.env.GRAPHICS_WIDTH || 1280);
const height = Number(process.env.GRAPHICS_HEIGHT || 720);
const selected = (process.env.GRAPHICS_SCENES || '').split(',').filter(Boolean);

if (label === 'pairs') {
  const { spawnSync } = require('node:child_process');
  const count = Number(process.env.GRAPHICS_PAIRS || 5);
  for (let pair = 1; pair <= count; pair++) {
    // Reverse order on alternate pairs to reduce warm-up/order bias.
    const order = pair % 2 ? ['baseline', 'candidate'] : ['candidate', 'baseline'];
    for (const version of order) {
      const result = spawnSync(process.execPath, [__filename, version], { cwd: root, env: process.env, stdio: 'inherit', windowsHide: true });
      if (result.status !== 0) process.exit(result.status || 1);
      fs.copyFileSync(path.join(out, `${version}.json`), path.join(out, `pair-${pair}-${version}.json`));
    }
    const result = spawnSync(process.execPath, [__filename, 'compare'], { cwd: root, env: process.env, stdio: 'inherit', windowsHide: true });
    if (result.status !== 0) process.exit(result.status || 1);
    console.log(`Completed matched pair ${pair}/${count}`);
  }
  process.exit(0);
}

if (label === 'compare') {
  const assert = require('node:assert/strict');
  const baseline = JSON.parse(fs.readFileSync(path.join(out, `${process.argv[4] || 'baseline'}.json`)));
  const candidate = JSON.parse(fs.readFileSync(path.join(out, `${process.argv[3] || 'candidate'}.json`)));
  assert.deepEqual(candidate.settings, baseline.settings, 'Comparison settings differ');
  assert.deepEqual(candidate.reports.map(r => r.stage), baseline.reports.map(r => r.stage), 'Comparison scenes differ');
  for (const a of baseline.reports) {
    const b = candidate.reports.find(r => r.stage.name === a.stage.name);
    assert.ok(b, `Missing ${a.stage.name}`);
    for (const key of ['hardware', 'meshCount', 'geometries', 'materials', 'textures', 'attributeBytes',
      'indexBytes', 'textureBaseBytes', 'textureLayout', 'lights', 'memory', 'shaderHashes', 'viewport', 'constructionAlpha']) {
      assert.deepEqual(b.inventory[key], a.inventory[key], `${a.stage.name}: ${key} changed`);
    }
    for (const key of ['calls', 'triangles', 'points', 'lines']) {
      assert.equal(b.inventory.render[key], a.inventory.render[key], `${a.stage.name}: render.${key} changed`);
    }
    console.log(`${a.stage.name}: identical rendering/resource/shader inventories`);
    for (const kind of ['cpu', 'gpu', 'frame']) {
      const med = r => r.runs.reduce((sum, t) => sum + t[kind].median, 0) / r.runs.length;
      console.log(`  ${kind} median ms: ${med(a).toFixed(3)} -> ${med(b).toFixed(3)}`);
    }
  }
  console.log('Workload parity passed. Timing acceptance requires repeated paired runs; this command does not grant it.');
  process.exit(0);
}

async function main() {
  const browser = await chromium.launch({ channel: 'chrome', headless: true,
    args: ['--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] });
  try {
    const cdp = await browser.newBrowserCDPSession();
    const system = await cdp.send('SystemInfo.getInfo');
    const context = await browser.newContext({ viewport: { width, height } });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    const manifest = {};
    for (const name of sources) {
      const data = fs.readFileSync(useBaseline ? path.join(out, path.basename(name)) : path.join(root, name));
      manifest[name] = { sha256: hash(data), bytes: data.length, gzipBytes: gzipSync(data).length };
      if (name === 'src/three_fps_game.ts') {
        let code = data.toString();
        // All observation/control instrumentation stays in this HTTP response.
        code = code.replace('function animate(now) {', 'function animate(now) { if (window.__graphicsFreeze) { requestAnimationFrame(animate); return; }');
        code = code.replace('function updateAdaptiveQuality(dt) {', 'function updateAdaptiveQuality(dt) { return;');
        code = code.replace('function maybePerfGovernor() {', 'function maybePerfGovernor() { return;');
        code = code.replace('window.__rbTest = {', 'window.__graphicsBudget = { scene, camera, renderer, renderScene, quality, setCinematicEnabled, setShadowsEnabled, enemies, player, game, mouse, updateFlamethrower, updateParticles, updateThirdPersonCharacter, thirdPerson, updateWeapon, particleFX }; window.__rbTest = {');
        const js = transformSync(code, { loader: 'ts', format: 'esm', target: 'esnext' }).code;
        await page.route('**/src/three_fps_game.js', route => route.fulfill({ contentType: 'text/javascript', body: js }));
      } else if (name.endsWith('.ts')) {
        const js = transformSync(data.toString(), { loader: 'ts', format: 'esm', target: 'esnext' }).code;
        await page.route('**/src/modules/dev_engine', route => route.fulfill({ contentType: 'text/javascript', body: js }));
      } else {
        await page.route(`**/${path.basename(name)}`, route => route.fulfill({ contentType: 'text/javascript', body: data }));
      }
    }
    await page.addInitScript(({ cinematic, shadows }) => {
      // Chrome can alternate GPU/CPU Canvas2D rasterization across launches,
      // changing a few atlas alpha bytes even for identical source artwork.
      // Keep asset generation deterministic; the measured WebGL renderer still
      // uses the real GPU. This test-only choice is recorded as a limitation.
      const getContext = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (kind, options) {
        return getContext.call(this, kind, kind === '2d' ? { ...options, willReadFrequently: true } : options);
      };
      localStorage.setItem('rb_renderer', 'webgl');
      localStorage.setItem('room-breach-settings-v2', JSON.stringify({ cinematic, shadows, performanceHintSeen: true }));
      let seed = 11939;
      window.__graphicsSeed = value => { seed = value >>> 0; };
      Math.random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
    }, { cinematic, shadows });
    const start = Date.now();
    await page.goto('http://127.0.0.1:8000/src/first_person_shooter_room_game%20(1).html?test=1', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => document.body.dataset.rbReady === '1', null, { timeout: 240000 });
    const readyMs = Date.now() - start;
    console.log(`${label}: ready in ${readyMs} ms`);
    await page.locator('#startBtn').click();
    await page.waitForFunction(() => window.__rbTest?.getState() === 'playing', null, { timeout: 120000 });
    await page.evaluate(() => { window.__rbTest.skipCutscene(); window.__rbTest.setUnlimitedHealth(true); });
    await page.waitForTimeout(2500);
    await page.evaluate(({ cinematic, shadows }) => {
      const b = window.__graphicsBudget;
      window.__rbTest.freeCamOff();
      b.setCinematicEnabled(cinematic); b.setShadowsEnabled(shadows);
      window.__graphicsFreeze = true;
      b.renderer.info.autoReset = false;
      for (const e of b.enemies) e.mesh.visible = false;
    }, { cinematic, shadows });
    const cases = [
      { name: 'arena', eye: [10, 3, 36], target: [-12, 2, 3], wave: 1 },
      { name: 'junction', eye: [24, 2, 88], target: [10, 1.5, 68], wave: 1 },
      { name: 'exterior', eye: [0, 3, 157], target: [-14, 5, 190], wave: 1 },
      { name: 'blackout', eye: [10, 3, 36], target: [-12, 2, 3], wave: 10 },
      { name: 'combat', eye: [.9, 2.6, 42], target: [0, 1.6, 25], wave: 1, actors: true },
      { name: 'flame', eye: [.9, 2.6, 42], target: [0, 1.6, 25], wave: 10, flame: true },
    ];
    const reports = [];
    for (const stage of cases) {
      if (selected.length && !selected.includes(stage.name)) continue;
      const inventory = await page.evaluate(stage => {
        const b = window.__graphicsBudget, { scene, camera, renderer } = b;
        for (const e of b.enemies) e.mesh.visible = false;
        if (stage.actors || stage.flame) {
          window.__graphicsSeed(33841);
          window.__rbTest.tpTo(0, 40, 0, 0);
          b.thirdPerson.mixer?.setTime(0);
          b.updateThirdPersonCharacter(1 / 60, b.thirdPerson.lastMove);
        }
        window.__rbTest.setWaveLighting(stage.wave);
        camera.position.set(...stage.eye);
        if (camera.parent) { camera.parent.updateWorldMatrix(true, false); camera.parent.worldToLocal(camera.position); }
        camera.lookAt(...stage.target); camera.fov = 65; camera.updateProjectionMatrix();
        camera.updateMatrixWorld(true);
        if (stage.actors) {
          window.__rbTest.spawnAt('Zombie', -2, -10);
          window.__rbTest.spawnAt('Zombie', 2, -12);
          window.__rbTest.spawnAt('Siege Drone', 5, -18);
        }
        if (stage.flame) {
          b.particleFX.clear();
          window.__graphicsSeed(91739);
          b.mouse.down = true;
          for (let i = 0; i < 120; i++) { b.updateFlamethrower(1 / 60); b.updateParticles(1 / 60); }
          b.updateWeapon(0);
        }
        renderer.info.reset(); b.renderScene(); b.renderScene();
        const geometries = new Set(), materials = new Set(), textures = new Set();
        let meshes = 0, attributeBytes = 0, indexBytes = 0, textureBaseBytes = 0;
        scene.traverse(o => {
          if (o.isMesh || o.isPoints || o.isSprite) meshes++;
          if (o.geometry) geometries.add(o.geometry);
          for (const m of (Array.isArray(o.material) ? o.material : o.material ? [o.material] : [])) materials.add(m);
        });
        for (const g of geometries) {
          for (const a of Object.values(g.attributes)) attributeBytes += a.array?.byteLength || a.data?.array?.byteLength || 0;
          indexBytes += g.index?.array?.byteLength || 0;
        }
        for (const m of materials) for (const v of Object.values(m)) if (v?.isTexture) textures.add(v);
        for (const m of materials) for (const u of Object.values(renderer.properties.get(m).uniforms || {})) {
          if (u?.value?.isTexture) textures.add(u.value);
        }
        const textureLayout = [];
        const constructionAlpha = [];
        for (const t of textures) {
          const img = t.image || t.source?.data || {};
          textureBaseBytes += img.data?.byteLength || (img.width || 0) * (img.height || 0) * 4;
          textureLayout.push([img.width || 0, img.height || 0, t.format, t.type, t.generateMipmaps, t.minFilter, t.magFilter, t.anisotropy, t.colorSpace]);
        }
        for (const m of materials) {
          if (!m.name.startsWith('Construction /')) continue;
          const img = m.map?.image;
          if (!img?.getContext) continue;
          const rgba = img.getContext('2d').getImageData(0, 0, img.width, img.height).data;
          let mask = 2166136261;
          for (let i = 3; i < rgba.length; i += 4) mask = Math.imul(mask ^ rgba[i], 16777619) >>> 0;
          constructionAlpha.push([m.name, mask]);
        }
        const gl = renderer.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info');
        renderer.info.reset(); b.renderScene();
        return {
          hardware: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
          timerAvailable: !!gl.getExtension('EXT_disjoint_timer_query_webgl2'),
          meshCount: meshes, geometries: geometries.size, materials: materials.size, textures: textures.size,
          attributeBytes, indexBytes, textureBaseBytes, textureLayout: textureLayout.sort(), constructionAlpha: constructionAlpha.sort(),
          lights: window.__rbCountLights(), render: { ...renderer.info.render }, memory: { ...renderer.info.memory },
          shaderSources: (renderer.info.programs || []).map(p => [gl.getShaderSource(p.vertexShader), gl.getShaderSource(p.fragmentShader)]),
          frameStats: window.__rbTest.getFrameStats(), viewport: [renderer.domElement.width, renderer.domElement.height],
          stagedEffects: stage.flame ? window.__rbFlame() : null,
          // Scene-texture estimates exclude internal render targets. Record GL render-target allocation separately in follow-up profiling.
        };
      }, stage);
      inventory.shaderHashes = inventory.shaderSources.map(pair => hash(pair.join('\n'))).sort();
      delete inventory.shaderSources;
      if (stage.flame && !(inventory.stagedEffects.throttle > .9 && inventory.stagedEffects.firing)) {
        throw new Error('Flame stage failed to establish sustained fire');
      }
      await page.screenshot({ path: path.join(out, `${label}-${stage.name}.png`) });
      const runs = [];
      for (let run = 0; run < repeats; run++) {
        const timing = await page.evaluate(async seconds => {
          const b = window.__graphicsBudget, gl = b.renderer.getContext();
          const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
          const pending = [], gpu = [], cpu = [], frames = [];
          let discarded = 0, last = 0;
          const end = performance.now() + seconds * 1000;
          await new Promise(resolve => {
            const tick = now => {
              if (last) frames.push(now - last); last = now;
              if (ext && gl.getParameter(ext.GPU_DISJOINT_EXT)) {
                for (const q of pending) gl.deleteQuery(q); pending.length = 0; discarded++;
              }
              while (pending.length && gl.getQueryParameter(pending[0], gl.QUERY_RESULT_AVAILABLE)) {
                const q = pending.shift(); gpu.push(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6); gl.deleteQuery(q);
              }
              const query = ext && pending.length < 8 ? gl.createQuery() : null;
              if (query) gl.beginQuery(ext.TIME_ELAPSED_EXT, query);
              const begin = performance.now(); b.renderer.info.reset(); b.renderScene(); cpu.push(performance.now() - begin);
              if (query) { gl.endQuery(ext.TIME_ELAPSED_EXT); pending.push(query); }
              if (now < end) requestAnimationFrame(tick); else resolve();
            };
            requestAnimationFrame(tick);
          });
          // Asynchronous drain: never gl.finish() or spin-wait on the GPU.
          for (let i = 0; i < 30 && pending.length; i++) {
            await new Promise(requestAnimationFrame);
            if (ext && gl.getParameter(ext.GPU_DISJOINT_EXT)) { discarded += pending.length; break; }
            while (pending.length && gl.getQueryParameter(pending[0], gl.QUERY_RESULT_AVAILABLE)) {
              const q = pending.shift(); gpu.push(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6); gl.deleteQuery(q);
            }
          }
          for (const q of pending) gl.deleteQuery(q);
          const summary = values => {
            values.sort((a, b) => a - b);
            return { n: values.length, median: values[Math.floor(values.length * .5)] ?? null,
              p95: values[Math.floor(values.length * .95)] ?? null, p99: values[Math.floor(values.length * .99)] ?? null };
          };
          return { cpu: summary(cpu), gpu: summary(gpu), frame: summary(frames), discarded };
        }, seconds);
        runs.push(timing);
        console.log(`${label}/${stage.name}/${run + 1}: ${JSON.stringify(timing)}`);
      }
      reports.push({ stage, inventory, runs });
    }
    const report = { label, measuredAt: new Date().toISOString(), browser: browser.version(),
      gpu: { devices: system.gpu.devices, renderer: system.gpu.auxAttributes.glRenderer },
      settings: { cinematic, shadows, width, height, seconds, repeats }, readyMs, sourceManifest: manifest, reports, errors,
      limitations: ['Frozen scene rendering; excludes live simulation and CSS compositing from GPU query.',
        'Canvas2D asset generation forced to CPU for stable alpha readback; WebGL uses real GPU.',
        'One desktop device; no mobile/WebGPU acceptance.', 'Startup is a single observation, not cold-start acceptance.',
        'Texture byte values are scene-data estimates, not exact peak GPU memory.'] };
    fs.writeFileSync(path.join(out, `${label}.json`), JSON.stringify(report, null, 2));
    if (errors.length) throw new Error(`${errors.length} browser errors; inspect ${label}.json`);
    console.log(`Saved ${path.join(out, `${label}.json`)}`);
  } finally { await browser.close(); }
}
main().catch(e => { console.error(e); process.exitCode = 1; });
