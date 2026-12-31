// Before/after stills of the avenue through the game's own render pipeline, on the real GPU.
// node src/scripts/street-look-shots.cjs <outDir> [extra query, e.g. "streetLook=0"]
// Serves the repo from disk through request interception (no server needed).
const fs = require('node:fs/promises');
const path = require('node:path');
const { chromium } = require('@playwright/test');
const { transformSync } = require('esbuild');
const root = path.resolve(__dirname, '../..');
const out = path.resolve(process.argv[2] || path.join(root, 'docs/screenshots/street-look'));
const extra = process.argv[3] ? '&' + process.argv[3] : '';
const setup = process.argv[4] || ''; // JS run in the page before the shots
const SHOTS = [
  ['avenue', [7, 1.7, 138], [1, 3.2, 230], 55],
  ['kerb', [-14, 1.1, 186], [34, 5, 196], 55],
  ['plaza', [16, 7.5, 128], [-4, 2, 200], 55],
  ['parking', [22, 1.6, 150], [30, 2.6, 205], 50],
];
(async () => {
  await fs.mkdir(out, { recursive: true });
  const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || 'chrome', headless: true,
    args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-unsafe-webgpu', '--disable-dev-shm-usage'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { const t = m.text(); if (m.type() === 'error') errors.push(t); if (/streetLook/.test(t)) console.log(t); });
    await page.route('**/*', async route => {
      const url = new URL(route.request().url());
      let file = path.resolve(root, '.' + decodeURIComponent(url.pathname));
      if (!file.startsWith(root + path.sep)) return route.abort();
      try {
        try { await fs.access(file); } catch {
          const ext = path.extname(file);
          for (const c of ext ? [file.slice(0, -ext.length) + '.ts'] : [file + '.ts', file + '.js', file + '.mjs']) {
            try { await fs.access(c); file = c; break; } catch {}
          }
        }
        let body = await fs.readFile(file);
        if (path.extname(file) === '.ts') body = Buffer.from(transformSync(body.toString(), { loader: 'ts', format: 'esm', target: 'esnext' }).code);
        const type = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.css': 'text/css',
          '.ts': 'text/javascript', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.wasm': 'application/wasm' }[path.extname(file)] || 'application/octet-stream';
        await route.fulfill({ status: 200, contentType: type, body });
      } catch (e) { await route.fulfill({ status: 404, body: 'Not found' }); }
    });
    await page.goto('http://street-look/src/first_person_shooter_room_game%20(1).html?test=1' + extra);
    const gpu = await page.evaluate(() => { const g = document.createElement('canvas').getContext('webgl2'); const d = g.getExtension('WEBGL_debug_renderer_info'); return g.getParameter(d.UNMASKED_RENDERER_WEBGL); });
    console.log('GPU:', gpu);
    await page.waitForFunction(() => document.body.dataset.rbReady === '1', null, { timeout: 300000 });
    await page.waitForTimeout(4000);
    if (setup) console.log('setup:', JSON.stringify(await page.evaluate(setup)));
    for (const [name, from, to, fov] of SHOTS) {
      // Two renders: camera-locked domes settle on the first.
      await page.evaluate(({ from, to, fov }) => window.__rbTest.photographAt(from, to, fov), { from, to, fov });
      const url = await page.evaluate(({ from, to, fov }) => window.__rbTest.photographAt(from, to, fov), { from, to, fov });
      await fs.writeFile(path.join(out, name + '.jpg'), Buffer.from(url.split(',')[1], 'base64'));
      console.log('shot', name);
    }
    const stats = await page.evaluate(() => { const r = window.__rbTest.getRenderer(); return { calls: r.info.render.calls, tris: r.info.render.triangles, programs: r.info.programs?.length }; });
    await fs.writeFile(path.join(out, 'report.json'), JSON.stringify({ gpu, stats, errors: errors.slice(0, 20) }, null, 2));
    console.log(JSON.stringify(stats), 'errors', errors.length);
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exit(1); });
