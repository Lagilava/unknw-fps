const { test, expect } = require('@playwright/test');
const fs = require('node:fs');
const path = require('node:path');
const sharp = require('sharp');

test('drone effects read from eight angles in normal and blackout waves', async ({ page }) => {
  test.setTimeout(600000);
  const out = path.resolve('test-artifacts/drone-effects');
  fs.mkdirSync(out, { recursive: true });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/favicon/i.test(m.text())) errors.push(m.text()); });
  await page.goto('http://127.0.0.1:8000/src/first_person_shooter_room_game%20(1).html?test=1');
  await page.waitForFunction(() => document.body.dataset.rbReady === '1', null, { timeout: 180000 });
  await page.locator('#startBtn').click();
  await page.waitForFunction(() => window.__rbTest?.getState() === 'playing', null, { timeout: 60000 });
  await page.evaluate(() => {
    window.__rbTest.setUnlimitedHealth(true);
    window.__rbTest.pauseForAnimationReview(true);
    window.__rbTest.hideEnemiesForDroneReview();
  });
  const center = {x:5,z:36};
  const samples=[];
  const lightsBefore = await page.evaluate(() => window.__rbCountLights().PointLight);
  for (const wave of [1,10]) {
    await page.evaluate(w => window.__rbTest.setWave(w), wave);
    for (const [kind, angleBase] of [['strike',0],['blink',0],['emp',0]]) {
      for (let a=0;a<8;a++) {
        const angle=(a/8)*Math.PI*2 + angleBase;
        const r=a%2===0?5.4:7.2;
        const x=center.x+Math.sin(angle)*r, z=center.z+Math.cos(angle)*r;
        const yaw=Math.atan2(x-center.x,z-center.z);
        const high=a%2===1;
        const capture=await page.evaluate(({x,z,yaw,kind,center,high}) => {
          window.__rbTest.tpTo(x,z,yaw,high?-.42:-.13);
          window.__rbTest.setDroneReviewHeight(high?2:-.35);
          const effect=window.__rbTest.reviewDroneImpact(kind,center.x,center.z);
          return {effect,image:window.__rbTest.renderDroneReview()};
        }, {x,z,yaw,kind,center,high});
        expect(capture.effect.active).toBe(1);
        expect(capture.effect.light).toBeGreaterThan(0);
        const file=path.join(out,`${wave}-${kind}-${a}.jpg`);
        fs.writeFileSync(file,Buffer.from(capture.image.split(',')[1],'base64'));
        samples.push({wave,kind,angle:a,file});
        expect(await page.evaluate(() => window.__rbCountLights().PointLight)).toBe(lightsBefore);
      }
    }
  }
  fs.writeFileSync(path.join(out,'manifest.json'),JSON.stringify(samples,null,2));
  const tiles=[];
  for(let i=0;i<samples.length;i++) {
    const s=samples[i], x=(i%8)*294, y=Math.floor(i/8)*186;
    tiles.push({input:await sharp(s.file).resize(280,158).toBuffer(),left:x,top:y});
    const label=Buffer.from(`<svg width="280" height="23"><rect width="280" height="23" fill="#08121c"/><text x="8" y="16" fill="#d7e9fa" font-family="Arial" font-size="14">wave ${s.wave} · ${s.kind} · view ${s.angle}</text></svg>`);
    tiles.push({input:label,left:x,top:y+158});
  }
  await sharp({create:{width:294*8,height:186*6,channels:3,background:'#08121c'}})
    .composite(tiles).png().toFile(path.join(out,'all-angles.png'));
  expect(errors).toEqual([]);
});
