const fs=require('fs'),path=require('path');
const { test, expect } = require('@playwright/test');

test('Capture real-time and half-speed reloads', async ({ page }) => {
  test.setTimeout(420000);
  const root = path.resolve('dist');
  const mime = { '.html':'text/html', '.js':'text/javascript', '.css':'text/css',
    '.json':'application/json', '.glb':'model/gltf-binary', '.wasm':'application/wasm',
    '.webp':'image/webp', '.png':'image/png', '.jpg':'image/jpeg', '.ogg':'audio/ogg',
    '.mp3':'audio/mpeg', '.wav':'audio/wav', '.svg':'image/svg+xml' };
  const loadedGuns = new Set();
  await page.route('http://127.0.0.1:3000/**', async route => {
    const url = new URL(route.request().url());
    const pathname = decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname);
    const file = path.resolve(root, `.${pathname}`);
    if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
      await route.fulfill({ status: 404, body: 'Not found' }); return;
    }
    if (pathname.endsWith('.glb')) {
      const match = pathname.match(/\/([a-z]+)-reload-[^/]+\.glb$/);
      if (match) loadedGuns.add(match[1]);
    }
    await route.fulfill({ status: 200, contentType: mime[path.extname(file)] || 'application/octet-stream', body: fs.readFileSync(file) });
  });
  page.on('pageerror',e=>console.log(e.message));
  await page.goto('http://127.0.0.1:3000/?animationLab=1');
  await page.waitForFunction(() => document.body.dataset.animationLabReady === '1', null, {timeout:180000});
  await page.evaluate(() => {window.__inspectHands=true;window.__animationLab.setPlaying(false)});
  for (const weapon of ['pistol','akimbo']) {
    await page.evaluate(weapon => window.__animationLab.set({weapon,motion:'idle',cameraPitch:0,yaw:0},false),weapon);
    // A placeholder can clear the head even when the animated model clips it.
    await page.waitForFunction(weapon => {
      const d=window.__animationLab.step(1,false);
      return d.weapon===weapon && d.modelReady;
    },weapon,{timeout:30000});
    for(const view of ['threeQuarter','handsSide']){
      await page.evaluate(view=>{
        const l=window.__animationLab;l.setLayout('single');l.step(70,false);l.reload();l.step(17);l.view(view);l.step(85,false)
      },view)
      const n=weapon==='pistol'?50:68
      const frames=await page.evaluate(n=>{
        const l=window.__animationLab, images=[];
        const target=document.createElement('canvas');target.width=920;target.height=528
        const ctx=target.getContext('2d')
        const canvas=[...document.querySelectorAll('canvas')].sort((a,b)=>b.width-a.width)[0];
        const k=canvas.width/innerWidth
        for(let i=0;i<n+34;i++){
          if(i===14)l.reload()
          l.step(1)
          ctx.drawImage(canvas,16*k,101*k,920*k,528*k,0,0,920,528)
          images.push(target.toDataURL('image/jpeg',.94).split(',')[1])
        }
        return images
      },n)
      fs.mkdirSync('choreography/frames',{recursive:true})
      frames.forEach((s,i)=>fs.writeFileSync('choreography/frames/'+weapon+view+String(i).padStart(3,'0')+'.jpg',Buffer.from(s,'base64')))
    }
  }
})
