import * as THREE from 'three';

// Pete's rest pose faces +Z. Keep the hem and the back of the vest fixed.
// The two armholes can gather independently without changing the shared rig.
export function createVestMotion(model, bones) {
  const smooth=THREE.MathUtils.smoothstep;
  let vest,shirt;
  model.traverse(o => { if(o.isSkinnedMesh && /vest/i.test(o.name)) vest=o; if(o.isSkinnedMesh && /shirt/i.test(o.name)) shirt=o; });
  if (!vest || !bones?.leftUpperArm || !bones?.rightUpperArm || !bones.spine) return null;
  const layers=shirt && !shirt.geometry.morphAttributes.position?.length?[vest,shirt]:[vest];
  for(const layer of layers){
    const source=layer.geometry;
    if(source.morphAttributes.position?.length) return null;
    const geo=source.clone(), pos=geo.attributes.position;

    geo.morphTargetsRelative=true;
    geo.morphAttributes.position=[];
    geo.morphAttributes.normal=[];
    for(const sign of [1,-1]){
      const shape=geo.clone();
      const p=shape.attributes.position;
      for(let i=0;i<p.count;i++){
        const x=pos.getX(i)*sign, y=pos.getY(i), z=pos.getZ(i);
        const chest=smooth(y,1.08,1.30)*(1-smooth(y,1.405,1.51));
        const fold=chest*smooth(z,-.01,.07)*smooth(x,-.025,.125)*(1-smooth(x,.185,.245));
        const gather=Math.sin((y-1.25+x*.36)*78);
        p.setXYZ(i,pos.getX(i)-sign*.006*fold,y+.002*fold*gather,z-fold*((layer === shirt ? .014 : .008)+.002*gather));
      }
      shape.computeVertexNormals();
      for(const attr of ['position','normal']){
        const changed=shape.attributes[attr], base=geo.attributes[attr];
        const delta=new THREE.BufferAttribute(new Float32Array(pos.count*3),3);
        for(let i=0;i<pos.count;i++)delta.setXYZ(i,changed.getX(i)-base.getX(i),
          changed.getY(i)-base.getY(i),changed.getZ(i)-base.getZ(i));
        delta.name=sign===1?'LeftGather':'RightGather';
        geo.morphAttributes[attr].push(delta);
      }
      shape.dispose();
    }
    layer.geometry=geo;
    layer.updateMorphTargets();
  }
  const arms=[bones.leftUpperArm,bones.rightUpperArm], fore=[bones.leftForeArm,bones.rightForeArm];
  const a=new THREE.Vector3(),b=new THREE.Vector3(),c=new THREE.Vector3(),forward=new THREE.Vector3();
  return (dt,yaw)=>{
    forward.set(-Math.sin(yaw),0,-Math.cos(yaw));
    bones.spine.getWorldPosition(c);
    for(let i=0;i<2;i++){
      if(!fore[i])continue;
      arms[i].getWorldPosition(a);
      fore[i].getWorldPosition(b);
      const advance=b.sub(a).normalize().dot(forward);
      const protraction=a.sub(c).dot(forward);
      const target=smooth(advance,.06,.88)*.68+smooth(protraction,-.04,.09)*.32;
      const old=vest.morphTargetInfluences[i];
      const blend=THREE.MathUtils.damp(old,target,target>old?25:12,dt);
      for(const layer of layers)layer.morphTargetInfluences[i]=blend;
    }
  };
}

