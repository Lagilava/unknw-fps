const {chromium}=require('playwright');
(async()=>{
const browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']});
try{
const page=await browser.newPage({viewport:{width:1200,height:480}});
page.on('pageerror',console.error);
const js=require('esbuild').buildSync({stdin:{resolveDir:process.cwd(),contents:`
import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {createStormWarden} from './src/modules/storm_warden.ts';
import {celestialPlates} from './src/modules/celestial_plates.ts';
import {createCelestialFX,celestialKind} from './src/modules/celestial_fx.ts';
let scene=new T.Scene(),r=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true}),cam=new T.OrthographicCamera(-4.7,4.7,3.95,.19,.01,40);
document.body.style.margin=0;document.body.append(r.domElement);r.setSize(1200,480);r.setClearColor(0x0c1425);cam.position.z=10;
scene.add(new T.HemisphereLight(0xf0faff,0x7883aa,1.65));
for(let x of [-3,4]){let l=new T.DirectionalLight(x<0?0xffeedc:0xaacfff,3);l.position.set(x,4,x<0?5:-2);scene.add(l)}
let fx=createCelestialFX(T,scene,cam),p=new T.Vector3();
let all=Object.entries(celestialPlates).map(([name,plates],i)=>{
let a=[0x4fc3ff,0xbc67ff,0x62ffd6][i],d=createStormWarden(T,mergeGeometries,{plates,palette:{accent:a,accent2:a,accent3:a}});
scene.add(d.root);d.root.position.x=(i-1)*3.12;
let e={typeName:name,alive:true,visualSpeed:0};for(let j=0;j<40;j++)d.update(1/60,e);return {d,e}});
window.draw=(mode,count)=>{
for(let j=0;j<count;j++){
all.forEach(({d,e},i)=>{
let charge=mode==='charge',k=celestialKind(e.typeName);
Object.assign(e,{lightningWindUp:i===0&&charge?.14:0,phaseOut:i===1&&charge?1:0,blinkHold:.17,empWindUp:i===2&&charge?.26:0,hitFlash:mode==='hit'&&j===0?.75:0});
d.update(1/60,e);
fx.charge(d.rig.reactorCore,e);
if(j===0&&mode==='release')fx.burst(k,mode,d.rig.reactorCore.getWorldPosition(p),1.28);
if(j===0&&mode==='hit')fx.burst(k,mode,d.rig.chest.localToWorld(p.set(-.5,.42,.32)),.49);
});
fx.update(1/60);
}
r.render(scene,cam);
return scene.children.filter(o=>o.name==='Celestial pulse'&&o.visible).length;
};
`},bundle:true,write:false}).outputFiles[0].text;
await page.addScriptTag({content:js});
for(const [mode,count] of [['charge',12],['release',12],['idle',48],['hit',6],['idle',36]]){
const active=await page.evaluate(([m,c])=>draw(m,c),[mode,count]);
console.log(mode,active);
if(active!==(mode==='idle'?0:3))throw Error('unexpected visible effects');
if(active)await page.screenshot({path:'docs/screenshots/celestial-'+mode+'.png'});
}
}finally{await browser.close()}
})();
