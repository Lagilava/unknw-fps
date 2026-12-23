const fs=require('fs'),path=require('path');
const { test, expect } = require('@playwright/test');

test('Check skinned hands against the animated vest', async ({ page }) => {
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
  await page.evaluate(() => window.__animationLab.setPlaying(false));
  for (const weapon of ['akimbo','pistol','sniper','smg','rifle','shotgun','lmg','dmr','flak']) {
    await page.evaluate(weapon => window.__animationLab.set({weapon,motion:'idle',cameraPitch:0,yaw:0},false),weapon);
    // A placeholder can clear the head even when the animated model clips it.
    await page.waitForFunction(weapon => {
      const d=window.__animationLab.step(1,false);
      return d.weapon===weapon && d.modelReady;
    },weapon,{timeout:30000});
    const results=await page.evaluate(weapon=>{
      const l=window.__animationLab, root=window.__animationLab.getSubject();
      const meshes=[];root.traverse(o=>{if(o.isSkinnedMesh) meshes.push(o)});
      const vest=meshes.find(m=>/vest/i.test(m.name)),body=meshes.find(m=>/body/i.test(m.name));
      if(!body||!vest)throw Error(meshes.map(m=>m.name).join());
      const ids=[],idx=body.geometry.attributes.skinIndex,w=body.geometry.attributes.skinWeight;
      for(let i=0;i<idx.count;i++){
        const b=body.skeleton.bones[idx.getX(i)];
        if(/Hand/.test(b.name)&&w.getX(i)>.20)ids.push([i,b.name])
      }
      if(ids.length<50)throw Error('No hand skin');
      const v=root.position.clone(),front=new Map();
      function point(m,i){
        m.getVertexPosition(i,v);v.applyMatrix4(m.matrixWorld);if(!Number.isFinite(v.x+v.y+v.z))throw Error(m.name);
      }
      const poses=[['idle',0],['left',0],['right',1.1],['jog',-1.1]];
      if(weapon==='akimbo'||weapon==='pistol')poses.push(['right',0],['left',1.1],['left',-1.1],['right',-1.1],['jog',0],['idle',-1.1]);
      // Compare front depth within shared 2 cm cells. A hand outside the
      // projected outline has no depth comparison for that frame.
      return poses.map(([motion,cameraPitch])=>{
        l.set({motion,cameraPitch,yaw:0},false);l.step(35,false);l.reload();
        const lows=[1,1],frames=[0,0],names=['',''];let count=0;
        for(let f=1;f<170;f++){
          const d=l.step(1,false);if(!d.reloading&&++count>14)break;
          root.updateMatrixWorld(true);front.clear();
          for(let i=0;i<vest.geometry.attributes.position.count;i++){
            point(vest,i);
            const key=Math.floor(v.x*50)*1000+Math.floor(v.y*50);
            if(v.z<(front.get(key)??Infinity))front.set(key,v.z);
          }
          for(const [i,name] of ids){
            point(body,i);const key=Math.floor(v.x*50)*1000+Math.floor(v.y*50),s=name.includes('Right')?1:0;
            const gap=front.get(key)-v.z;
            if(gap<lows[s]){lows[s]=gap;frames[s]=f;names[s]=name}
          }
        }
        return [motion,lows.map(n=>n===1?null:Math.round(n*1000)),frames,names,vest.morphTargetInfluences.slice()];
      });
    },weapon);
    console.log(weapon,JSON.stringify(results));
    for(const [motion,gaps,frames,names,fold] of results){
      expect(fold).toHaveLength(2);
      for(const w of fold)expect(w>=0 && w<=1).toBeTruthy();
      for(const gap of gaps)if(gap!==null)expect(gap,JSON.stringify({weapon,motion,frames,names})).toBeGreaterThan(0);
    }
    if(weapon==='akimbo')expect(results[1][1].every(n=>n!=null && n>10)).toBe(true);
  }
})
