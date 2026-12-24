// Step 1 of the street light bake: photograph the street's geometry, not its picture.
// Opens src/map_photo.html headless and writes every opaque triangle (position, colour, glow)
// plus the sun direction of each wave to <out>. Step 2 is bake-street-light.py.
//   node src/tests/static-server.cjs &   node src/scripts/export-street.cjs /tmp/street
// Set CHROMIUM_PATH if Playwright's own browser is not installed.
const { chromium } = require('playwright');
const fs = require('fs');
const out = process.argv[2] || '/tmp/street';
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 64, height: 36 } });
  page.on('pageerror', e => console.log('page error', e.message));
  await page.goto('http://127.0.0.1:8000/src/map_photo.html?still=1');
  await page.waitForFunction(() => document.body.dataset.ready === '1', null, { timeout: 200000 });
  await page.waitForTimeout(1500); // cars and trees finish loading
  const info = await page.evaluate(async () => {
    const THREE = await import('three');
    const { scene, weather } = mapPhoto;
    const fract = x => x - Math.floor(x);
    // Same hash as roomSurface() in exterior_map.js, so the bake lights the windows the shader lights.
    const roomHash = (x, y) => {
      let q = [fract(x * .1031), fract(y * .1031), fract(x * .1031)];
      const d = q[0] * (q[1] + 33.33) + q[1] * (q[2] + 33.33) + q[2] * (q[0] + 33.33);
      q = q.map(v => v + d); return fract((q[0] + q[1]) * q[2]);
    };
    // Average colour of the part of a picture a triangle shows, linear, from a small copy.
    const small = new Map(), S = 256;
    const lin = v => { v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; };
    const pixels = tex => {
      const img = tex.image; if (!img || !(img.width > 1)) return null;
      if (!small.has(img)) {
        try {
          const c = document.createElement('canvas'); c.width = c.height = S;
          const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, S, S);
          const d = g.getImageData(0, 0, S, S).data, a = [0, 0, 0];
          for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) a[k] += lin(d[i + k]) * d[i + 3] / 255 / (S * S);
          small.set(img, { d, a });
        } catch { small.set(img, null); }
      }
      return small.get(img);
    };
    const look = (tex, u, v) => {
      const p = tex && pixels(tex); if (!p) return [1, 1, 1];
      const w = Math.max(...u) - Math.min(...u), h = Math.max(...v) - Math.min(...v);
      if (w > .9 || h > .9 || tex.wrapS === THREE.RepeatWrapping && w < 1e-6) return p.a;
      const acc = [0, 0, 0];
      for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
        const x = fract(Math.min(...u) + w * (i + .5) / 4), y0 = fract(Math.min(...v) + h * (j + .5) / 4), y = tex.flipY ? 1 - y0 : y0;
        const o = (Math.min(S - 1, y * S | 0) * S + Math.min(S - 1, x * S | 0)) * 4;
        for (let k = 0; k < 3; k++) acc[k] += lin(p.d[o + k]) * p.d[o + 3] / 255 / 16;
      }
      return acc;
    };
    const night = new Map((scene.userData.nightGlow || []).map(([m, , n]) => [m, n]));
    const rows = [], names = {};
    scene.updateMatrixWorld(true);
    const m4 = new THREE.Matrix4(), v = new THREE.Vector3();
    scene.traverseVisible(o => {
      const mat = o.material;
      if (!o.isMesh || !mat || Array.isArray(mat) || !mat.isMeshStandardMaterial) return;
      const glow = night.get(mat) || 0, thin = mat.transparent || mat.alphaTest > 0;
      if (mat.transparent && !glow) return;
      const g = o.geometry, P = g.attributes.position, U = g.attributes.uv, I = g.index, n = I ? I.count : P.count;
      const lamp = mat === scene.userData.streetLampLens;
      let kept = 0;
      for (let k = 0; k < (o.isInstancedMesh ? o.count : 1); k++) {
        // Leaf cards are half holes: half of them stand in for all.
        if (thin && !glow && k % 2) continue;
        if (o.isInstancedMesh) { o.getMatrixAt(k, m4); m4.premultiply(o.matrixWorld); } else m4.copy(o.matrixWorld);
        for (let i = 0; i < n; i += 3) {
          const id = [0, 1, 2].map(c => I ? I.getX(i + c) : i + c), xyz = [];
          for (const c of id) { v.fromBufferAttribute(P, c).applyMatrix4(m4); xyz.push(v.x, v.y, v.z); }
          if (Math.max(xyz[2], xyz[5], xyz[8]) < 60) continue;
          const u = id.map(c => U ? U.getX(c) : 0), w = id.map(c => U ? U.getY(c) : 0);
          let e = [0, 0, 0], a = [mat.color.r, mat.color.g, mat.color.b];
          if (mat.userData.rooms) {
            const x = Math.floor(Math.min(...u)), y = Math.floor(Math.min(...w)), h = roomHash(x, y), h2 = roomHash(y + 7, x + 7);
            if (h >= .48) e = (h2 >= .78 ? [.55, .85, 1] : [1, .66, .34]).map(q => q * .85);
            a = [.05, .05, .05];
          } else {
            const t = look(mat.map, u, w); a = a.map((q, k2) => q * t[k2]);
            if (glow) { const t2 = mat.emissiveMap ? look(mat.emissiveMap, u, w) : [1, 1, 1]; e = [mat.emissive.r, mat.emissive.g, mat.emissive.b].map((q, k2) => q * t2[k2] * glow); }
          }
          if (lamp) e = [0, 0, 0]; // street lamps are worked out in the surface shader
          rows.push(...xyz, ...a.map(q => Math.min(q, .85)), ...e, glow && mat.transparent ? 1 : 0); kept++;
        }
      }
      names[mat.name || o.name] = (names[mat.name || o.name] || 0) + kept;
    });
    const suns = [];
    for (let w = 0; w <= 9; w++) { weather.setWave(w, true); suns.push(weather.sunDir.toArray()); }
    window.__rows = new Float32Array(rows);
    return { suns, count: window.__rows.length / 16, names };
  });
  const f = fs.openSync(out + '.tris', 'w'), CH = 1 << 20;
  for (let at = 0; at < info.count * 16; at += CH) {
    const b64 = await page.evaluate(([a, b]) => {
      const u = new Uint8Array(window.__rows.buffer, a * 4, (Math.min(b, window.__rows.length) - a) * 4); let s = '';
      for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768));
      return btoa(s);
    }, [at, at + CH]);
    fs.writeSync(f, Buffer.from(b64, 'base64'));
  }
  fs.closeSync(f);
  fs.writeFileSync(out + '.json', JSON.stringify(info, null, 1));
  console.log(info.count, 'triangles');
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
