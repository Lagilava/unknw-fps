const { test, expect } = require('@playwright/test');

test('Pete reload clearance with authored assets, movement and full camera pitch', async ({ page }) => {
  test.setTimeout(420000);
  await page.goto('http://127.0.0.1:3000/?animationLab=1');
  await page.waitForFunction(() => document.body.dataset.animationLabReady === '1', null, {timeout:180000});
  await page.evaluate(() => window.__animationLab.setPlaying(false));
  for (const weapon of ['akimbo','sniper','pistol','smg','rifle','shotgun','lmg','dmr','flak']) {
    await page.evaluate(weapon => window.__animationLab.set({weapon,motion:'idle',cameraPitch:0,yaw:0},false),weapon);
    // A placeholder can clear the head even when the animated model clips it.
    await page.waitForFunction(weapon => {
      const d=window.__animationLab.step(1,false);
      return d.weapon===weapon && d.modelReady;
    },weapon,{timeout:30000});
    const results=await page.evaluate(() => {
      const lab=window.__animationLab;
      return [['idle',1.1],['left',0],['right',1.1],['jog',-1.1]].map(([motion,cameraPitch])=>{
        lab.set({motion,cameraPitch,yaw:0},false);
        lab.step(30,false);
        lab.reload();
        let frames=0,depth=0,contact=0;
        for(let i=0;i<280;i++) {
          if(motion!=='idle')lab.set({yaw:i/50},false);
          const d=lab.step(1,false);
          if(!d.reloading)break;
          if(!d.finite || !d.fit.valid || !d.modelReady)throw Error('Invalid reload pose');
          frames++;
          depth=Math.max(depth,d.fit.headFinal);
          contact=Math.max(contact,d.fit.contactError);
        }
        return {motion,cameraPitch,frames,depth,contact};
      });
    });
    for(const result of results){
      const label=weapon+' '+JSON.stringify(result);
      expect(result.frames,label).toBeGreaterThan(10);
      expect(result.frames,label).toBeLessThan(280);
      // headFinal includes the 30 mm buffer around the helmet.
      expect(result.depth,label).toBeLessThan(.03);
    }
  }
});
