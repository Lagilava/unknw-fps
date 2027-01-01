import type * as Three from 'three';
import { fxData } from './celestial_fx_data.js';

type Kind = 'warden' | 'seraph' | 'cherub';
const colors = {warden:0x55caff, seraph:0xc475ff, cherub:0x47ffcb};
export function celestialKind(name:string):Kind {
  return name==='Blink Seraph'?'seraph':name==='Null Cherub'?'cherub':'warden';
}

// A single indexed draw per event. Keep transient effects outside the rig so
// neither model fitting nor collision bounds include the expanding ribbons.
export function createCelestialFX(T:typeof Three,scene:Three.Scene,camera:Three.Camera,low=false) {
  const eye=new T.Vector3(),point=new T.Vector3(),orientation=new T.Quaternion();
  const range=low?21:42;
  const geometries=new Map<string,Three.BufferGeometry>();
  function geometry(key:string) {
    const existing=geometries.get(key);
    if(existing)return existing;
    const data=fxData[key],g=new T.BufferGeometry();
    g.setIndex(data.index);
    g.setAttribute('position',new T.Float32BufferAttribute(data.position,3));
    g.setAttribute('color',new T.Float32BufferAttribute(data.levels.flatMap(v=>[v,v,v]),3));
    g.computeBoundingSphere();
    geometries.set(key,g);
    return g;
  }
  function makeSlot() {
    const material=new T.MeshBasicMaterial({transparent:true,side:T.DoubleSide,vertexColors:true,
      depthWrite:false,blending:T.AdditiveBlending,toneMapped:false});
    material.forceSinglePass=true;
    const mesh=new T.Mesh(geometry('warden_hit'),material);
    mesh.visible=false;
    mesh.name='Celestial pulse';
    mesh.renderOrder=4;
    scene.add(mesh);
    return {mesh, key:'',size:1,age:0,life:0,spin:0,ground:false,owner:null as Three.Object3D|null,refresh:false};
  }
  type Slot=ReturnType<typeof makeSlot>;
  const bursts=Array.from({length:low?6:16},makeSlot);
  const charges=Array.from({length:low?3:8},makeSlot);
  let cursor=0;
  const lamp=low?null:new T.PointLight(0xffffff,0,3.3,2);
  if(lamp)scene.add(lamp);

  function sample(slot:Slot,t:number) {
    const frames=fxData[slot.key].frames;
    const u=Math.min(1,Math.max(0,t))*(frames.length-1),i=Math.floor(u);
    const a=frames[i], b=frames[Math.min(i+1,frames.length-1)],f=u-i;
    const mesh=slot.mesh;
    mesh.scale.setScalar(slot.size*(a[0]+(b[0]-a[0])*f));
    mesh.material.opacity=(a[2]+(b[2]-a[2])*f)*.92;
    if(slot.ground)mesh.rotation.set(-Math.PI/2,0,0);
    else mesh.quaternion.copy(orientation);
    mesh.rotateZ(slot.spin+a[1]+(b[1]-a[1])*f);
  }
  function begin(slot:Slot,kind:Kind,phase:string,at:Three.Vector3,size:number) {
    slot.key=kind+'_'+phase;
    slot.mesh.geometry=geometry(slot.key);
    slot.mesh.position.copy(at);
    slot.mesh.material.color.setHex(colors[kind]);
    slot.mesh.visible=true;
    slot.size=size;
    slot.age=0;
  }
  function burst(kind:Kind,phase:'hit'|'release',at:Three.Vector3,size:number,ground=false) {
    camera.getWorldPosition(eye);
    const dist=eye.distanceTo(at);
    if(dist>range || dist<.35)return;
    camera.getWorldQuaternion(orientation);
    const slot=bursts[cursor++%bursts.length];
    begin(slot,kind,phase,at,Math.min(size,dist*.39));
    slot.life=phase==='hit'?(kind==='cherub'?.38:.28):kind==='warden'?.44:.62;
    slot.spin=kind==='seraph'?.08:Math.random()*Math.PI*2;
    slot.ground=ground;
    if(ground)slot.mesh.position.y+=.055;
    else slot.mesh.position.addScaledVector(eye.sub(at).normalize(),phase==='hit'?.065:.03);
    sample(slot,0);
  }
  function charge(owner:Three.Object3D,enemy:any) {
    if(!enemy?.alive)return;
    const kind=celestialKind(enemy.typeName);
    const channel=enemy.megaBlastTimer>0, phasing=enemy.phaseOut>0;
    if(!channel && !phasing && !(enemy.empWindUp>0) && !(enemy.lightningWindUp>0) && !enemy.barrageActive)return;
    owner.getWorldPosition(point);
    camera.getWorldPosition(eye);
    if(eye.distanceToSquared(point)>range*range)return;
    const slot=charges.find(s=>s.owner===owner) ?? charges.find(s=>!s.owner);
    if(!slot)return;
    const t=phasing ? 1-(enemy.blinkHold??.18)/.35 :
      enemy.empWindUp>0 ? 1-enemy.empWindUp/1.3 :
      channel ? .68+.23*Math.sin(enemy.megaBlastTimer*11) :
      enemy.barrageActive ? .72 : 1-enemy.lightningWindUp/(enemy.lightningWindUpDuration||.34);
    if(!slot.owner)slot.spin=0;
    slot.owner=owner;
    slot.refresh=true;
    begin(slot,kind,'charge',point,phasing?1.23:channel?.95:.64);
    camera.getWorldQuaternion(orientation);
    sample(slot,t);
  }
  function update(dt:number) {
    camera.getWorldQuaternion(orientation);
    let best=0;
    for(const s of bursts) {
      if(!s.mesh.visible)continue;
      s.age+=dt;
      if(s.age>=s.life){s.mesh.visible=false;continue;}
      sample(s,s.age/s.life);
      const strength=s.mesh.material.opacity*(s.ground?1.1:1.8);
      if(lamp && strength>best) {
        best=strength;
        lamp.color.copy(s.mesh.material.color);
        lamp.position.copy(s.mesh.position);
        lamp.position.y+=s.ground?.32:.08;
      }
    }
    if(lamp)lamp.intensity=best;
    for(const s of charges){
      if(!s.refresh){s.mesh.visible=false;s.owner=null;}
      else s.spin+=dt*(s.key==='seraph_charge'?.44:2.2);
      s.refresh=false;
    }
  }
  function clear(){
    for(const s of [...bursts,...charges]){s.mesh.visible=false;s.owner=null;s.refresh=false;}
    if(lamp)lamp.intensity=0;
  }
  function dispose(){
    for(const s of [...bursts,...charges]){scene.remove(s.mesh);s.mesh.material.dispose();}
    for(const g of geometries.values())g.dispose();
    if(lamp){scene.remove(lamp);lamp.dispose();}
  }
  return {burst,charge,update,clear,dispose};
}
