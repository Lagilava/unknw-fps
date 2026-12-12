import type * as ThreeTypes from 'three';

/** Hexagonal tubes retain thickness from every view; no camera-facing ribbons. */
export function createBoltCore(THREE: typeof ThreeTypes, maxSegments: number, color: ThreeTypes.ColorRepresentation) {
  const geometry = new THREE.BufferGeometry();
  const data = new Float32Array(maxSegments * 108);
  const colors = new Float32Array(data.length);
  geometry.setAttribute('position', new THREE.BufferAttribute(data, 3).setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.setDrawRange(0, 0);
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color, vertexColors:true, transparent:true, depthWrite:false, toneMapped:false }));
  mesh.frustumCulled = false;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), side = new THREE.Vector3(), axis = new THREE.Vector3(), up = new THREE.Vector3();
  const points = [0,1,2,2,1,3];
  for (let i=0;i<maxSegments;i++) for (let f=0;f<6;f++) {
    const shade = .48 + .52 * (.5 + .5 * Math.cos(f * Math.PI / 3));
    for (let v=0;v<6;v++) colors.fill(shade, i*108+f*18+v*3, i*108+f*18+v*3+3);
  }
  return { mesh, update(segments: Float32Array, count: number, camera: ThreeTypes.Vector3, width: number) {
    count = Math.min(maxSegments, count);
    for(let i=0;i<count;i++) {
      a.fromArray(segments,i*6); b.fromArray(segments,i*6+3);
      axis.copy(b).sub(a).normalize();
      up.set(Math.abs(axis.y) > .9 ? 1 : 0, Math.abs(axis.y) > .9 ? 0 : 1, 0);
      side.crossVectors(axis,up).normalize(); up.crossVectors(side,axis).normalize();
      for(let f=0;f<6;f++) for(let v=0;v<6;v++) {
        const p=points[v], end=p>=2?b:a, angle=(f+p%2)*Math.PI/3, o=i*108+f*18+v*3;
        const cs=Math.cos(angle)*width/2, sn=Math.sin(angle)*width/2;
        data[o]=end.x+side.x*cs+up.x*sn;
        data[o+1]=end.y+side.y*cs+up.y*sn;
        data[o+2]=end.z+side.z*cs+up.z*sn;
      }
    }
    geometry.setDrawRange(0,count*36); geometry.attributes.position.needsUpdate=true;
  }};
}

/** Fixed pool of drone impact effects. The one light remains in the scene even at
 * zero intensity: changing the visible light count recompiles the game's shaders. */
export function createAbilityImpacts(THREE: typeof ThreeTypes, scene: ThreeTypes.Scene, capacity = 12, backend: 'webgl' | 'webgpu' = 'webgl') {
  const PARTICLES = backend === 'webgpu' ? 16 : 28;
  const sharedLight = new THREE.PointLight(0xffffff, 0, 11, 2);
  sharedLight.name = 'DroneImpactSharedLight';
  scene.add(sharedLight);
  // The floor wash is a radial shader, not a solid disc. A canvas fallback keeps
  // the same soft footprint on WebGPU, whose r166 renderer cannot compile GLSL.
  const washCanvas = document.createElement('canvas'); washCanvas.width = washCanvas.height = 128;
  const washCtx = washCanvas.getContext('2d')!;
  const gradient = washCtx.createRadialGradient(64,64,3,64,64,63);
  gradient.addColorStop(0,'rgba(255,255,255,.82)');
  gradient.addColorStop(.24,'rgba(255,255,255,.32)');
  gradient.addColorStop(.62,'rgba(255,255,255,.08)');
  gradient.addColorStop(1,'rgba(255,255,255,0)');
  washCtx.fillStyle=gradient; washCtx.fillRect(0,0,128,128);
  const washTexture = new THREE.CanvasTexture(washCanvas);
  const makeWashMaterial = () => backend === 'webgpu'
    ? new THREE.MeshBasicMaterial({map:washTexture,transparent:true,opacity:0,depthWrite:false,
        blending:THREE.AdditiveBlending,side:THREE.DoubleSide,toneMapped:false})
    : new THREE.ShaderMaterial({transparent:true,depthWrite:false,depthTest:true,
        blending:THREE.AdditiveBlending,side:THREE.DoubleSide,
        uniforms:{uColor:{value:new THREE.Color()},uTime:{value:0},uFade:{value:0},uKind:{value:0}},
        vertexShader:`varying vec2 vUv; void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
        fragmentShader:`uniform vec3 uColor; uniform float uTime,uFade,uKind; varying vec2 vUv;
          void main(){vec2 p=vUv*2.-1.;float r=length(p);float soft=exp(-r*r*8.);
          float a=atan(p.y,p.x);float spokes=pow(max(0.,cos(a*8.+uTime*5.)),12.)*exp(-r*r*3.);
          float lattice=pow(max(0.,cos(r*31.-uTime*9.)),14.)*smoothstep(.15,.35,r)*(1.-smoothstep(.82,1.,r));
          float pattern=mix(spokes,lattice,step(1.5,uKind));
          float alpha=(soft*.52+pattern*.15)*uFade*(1.-smoothstep(.82,1.,r));
          gl_FragColor=vec4(uColor,alpha);}`});
  const makeParticleMaterial = () => backend === 'webgpu'
    ? new THREE.PointsMaterial({size:.14,map:washTexture,vertexColors:true,transparent:true,opacity:.7,
        depthWrite:false,blending:THREE.AdditiveBlending,toneMapped:false,sizeAttenuation:true})
    : new THREE.ShaderMaterial({transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,
        vertexShader:`attribute float aSize;attribute float aAlpha;varying vec3 vColor;varying float vAlpha;
          void main(){vColor=color;vAlpha=aAlpha;vec4 mv=modelViewMatrix*vec4(position,1.);
            gl_PointSize=clamp(aSize*340./max(1.,-mv.z),1.,80.);gl_Position=projectionMatrix*mv;}`,
        fragmentShader:`varying vec3 vColor;varying float vAlpha;void main(){float r=length(gl_PointCoord-.5)*2.;
          float core=exp(-r*r*15.);float halo=exp(-r*r*3.)*.22;
          gl_FragColor=vec4(vColor,(core+halo)*vAlpha*(1.-smoothstep(.85,1.,r)));}`,
        vertexColors:true});
  const ringGeo = new THREE.TorusGeometry(.97, .035, 6, 48);
  const coreGeo: ThreeTypes.BufferGeometry = new THREE.IcosahedronGeometry(1, 2);
  const cageGeo = new THREE.IcosahedronGeometry(1, 1);
  const domeGeo = new THREE.SphereGeometry(1, 24, 12, 0, Math.PI*2, 0, Math.PI/2);
  const shardGeo = new THREE.ConeGeometry(.13, 1, 5);
  // These translucent traces carry their own colour at noon and in a blackout;
  // the shared point light provides the actual illumination on nearby surfaces.
  const material = () => new THREE.MeshBasicMaterial({transparent:true,depthWrite:false,side:THREE.DoubleSide,toneMapped:false});
  const dummy = new THREE.Object3D();
  const white = new THREE.Color(0xffffff);
  const pool = Array.from({length:capacity}, () => {
    const root = new THREE.Group(), ring = new THREE.Mesh(ringGeo,material()), core = new THREE.Mesh(coreGeo,material());
    const halo = new THREE.Mesh(ringGeo,material());
    const cageMaterial = material(); cageMaterial.wireframe = true;
    const cage = new THREE.Mesh(cageGeo,cageMaterial);
    const shards = new THREE.InstancedMesh(shardGeo,material(),8);
    const washMaterial = makeWashMaterial();
    const wash = new THREE.Mesh(new THREE.PlaneGeometry(2,2),washMaterial);
    wash.rotation.x=-Math.PI/2; wash.position.y=.025; wash.renderOrder=2;
    const particlePositions = new Float32Array(PARTICLES*3);
    const particleColors = new Float32Array(PARTICLES*3);
    const particleSizes = new Float32Array(PARTICLES);
    const particleAlphas = new Float32Array(PARTICLES);
    const particleVelocity = new Float32Array(PARTICLES*3);
    const particleGeometry = new THREE.BufferGeometry();
    particleGeometry.setAttribute('position',new THREE.BufferAttribute(particlePositions,3).setUsage(THREE.DynamicDrawUsage));
    particleGeometry.setAttribute('color',new THREE.BufferAttribute(particleColors,3).setUsage(THREE.DynamicDrawUsage));
    particleGeometry.setAttribute('aSize',new THREE.BufferAttribute(particleSizes,1).setUsage(THREE.DynamicDrawUsage));
    particleGeometry.setAttribute('aAlpha',new THREE.BufferAttribute(particleAlphas,1).setUsage(THREE.DynamicDrawUsage));
    particleGeometry.setDrawRange(0,0);
    const particles = new THREE.Points(particleGeometry,makeParticleMaterial());
    particles.frustumCulled=false;
    shards.frustumCulled = false;
    ring.rotation.x=-Math.PI/2; root.add(wash,ring,core,halo,cage,shards,particles); root.visible=false; scene.add(root);
    return {root,ring,core,halo,cage,shards,wash,particles,particlePositions,particleColors,
      particleSizes,particleAlphas,particleVelocity,age:0,duration:0,radius:1,kind:'strike',color:new THREE.Color()};
  });
  let cursor=0;
  let timeScale=1;
  return {
    spawn(x:number,y:number,z:number,color:number,radius=2,kind='strike') {
      const item=pool[cursor++%capacity];
      item.age=0; item.duration=kind==='emp'?.85:kind==='blink'?.68:.55;
      item.radius=Math.max(.2,Math.min(8,radius)); item.kind=kind;
      item.color.setHex(color);
      item.core.geometry=kind==='emp'?domeGeo:coreGeo;
      item.root.position.set(x,Math.max(.08,y),z); item.root.visible=true;
      for (const mesh of [item.ring,item.core,item.halo,item.cage,item.shards]) {
        mesh.material.color.setHex(color);
        mesh.material.opacity=0;
      }
      item.core.material.color.lerp(white,.08);
      item.ring.scale.setScalar(.1); item.core.scale.setScalar(.1);
      const washMat: any = item.wash.material;
      if (backend === 'webgl') { washMat.uniforms.uColor.value.copy(item.color); washMat.uniforms.uKind.value=kind==='emp'?2:kind==='blink'?1:0; }
      else washMat.color.copy(item.color);
      const pos=item.particlePositions, vel=item.particleVelocity, sizes=item.particleSizes, colors=item.particleColors;
      for(let i=0;i<PARTICLES;i++) {
        const a=(i+.37*(cursor%7))*Math.PI*2/PARTICLES, cs=Math.cos(a),sn=Math.sin(a);
        const speed=.65+(i*17%11)/10;
        const j=i*3;
        // Warden fragments burst up and out; Seraph fragments stretch into a
        // vertical tear; Cherub motes ride the expanding edge of the null field.
        pos[j]=cs*.035; pos[j+1]=kind==='blink'?.25:kind==='emp'?.12:.08; pos[j+2]=sn*.035;
        vel[j]=cs*speed*(kind==='emp'?radius*2.5:kind==='blink'?.7:2.4);
        vel[j+1]=kind==='blink'?2.4+speed*1.2:kind==='emp'?.16:1.2+speed*1.4;
        vel[j+2]=sn*speed*(kind==='emp'?radius*2.5:kind==='blink'?.7:2.4);
        sizes[i]=kind==='emp'?.10:kind==='blink'?.13:.16;
        const tint=item.color.clone().lerp(white,kind==='strike'?.6:.3+(i%4)*.08);
        colors[j]=tint.r;colors[j+1]=tint.g;colors[j+2]=tint.b;
        item.particleAlphas[i]=0;
      }
      item.particles.geometry.setDrawRange(0,PARTICLES);
      item.particles.geometry.attributes.position.needsUpdate=true;
      item.particles.geometry.attributes.color.needsUpdate=true;
      item.particles.geometry.attributes.aSize.needsUpdate=true;
      item.particles.geometry.attributes.aAlpha.needsUpdate=true;
    },
    update(dt:number) {
      dt*=timeScale;
      let brightest=0, lightItem=null;
      for(const item of pool) {
        if(!item.root.visible) continue;
        item.age+=Math.max(0,dt); const t=Math.min(1,item.age/item.duration), fade=(1-t)*(1-t);
        const r=item.radius*(1-Math.pow(1-t,3));
        const blink=item.kind==='blink', emp=item.kind==='emp';
        item.ring.scale.setScalar(Math.max(.08,r)); item.ring.material.opacity=fade*.58;
        // Seraph: two crossing fracture halos. Cherub: a rising geodesic dome.
        // Warden: a tight white-hot impact with a radial crown of electrical shards.
        item.halo.rotation.set(blink?.25:-Math.PI/2,blink?t*2:0,t*(blink?-2:.5));
        item.halo.position.y=blink?r*.65:emp?.25+t*1.8:.12;
        item.halo.scale.set(blink?r*.65:r*.76,blink?r*1.3:r*.76,Math.max(.2,r*.5));
        item.halo.material.opacity=fade*.48;
        item.cage.position.y=blink?r*.7:.1;
        item.cage.scale.set(r*(blink?.5:1),r*(emp?.65:blink?1.25:.28),r*(blink?.5:1));
        item.cage.rotation.set(t*.35,t*(blink?-2.4:1.2),blink?t*.8:0);
        item.cage.material.opacity=fade*(emp?.3:.16);
        const coreSize=emp?r:item.radius*(.09+t*.12);
        item.core.scale.set(coreSize,blink?coreSize*3.8:emp?coreSize*.65:coreSize*(3.5-t*2),coreSize);
        item.core.position.y=blink?coreSize*1.8:.04;
        item.core.rotation.y=t*1.8; item.core.material.opacity=fade*(emp?.14:.48);
        for(let i=0;i<8;i++) {
          const angle=i*Math.PI/4+t*(blink?2.4:.3);
          const reach=r*(emp?.85:blink?.7:.8);
          dummy.position.set(Math.cos(angle)*reach,blink?.4+Math.sin(angle)*r*.8:emp?.15:r*.3,Math.sin(angle)*reach);
          dummy.rotation.set(emp?Math.PI/2:blink?angle:t*.8,angle,blink?-angle:Math.PI*.2);
          dummy.scale.setScalar(Math.max(.01,item.radius*(emp?.32:.44)*(1-t*.75)));
          dummy.updateMatrix(); item.shards.setMatrixAt(i,dummy.matrix);
        }
        item.shards.instanceMatrix.needsUpdate=true;
        item.shards.material.opacity=fade*.46;
        const washMat: any=item.wash.material;
        const washStrength=(1-t)*(.7+Math.sin(Math.min(1,t*5)*Math.PI)*.3);
        item.wash.scale.setScalar(Math.max(.12,item.radius*(.65+t*.75)));
        if(backend==='webgl') {washMat.uniforms.uTime.value=item.age;washMat.uniforms.uFade.value=washStrength;}
        else washMat.opacity=washStrength*.75;
        const pos=item.particlePositions,vel=item.particleVelocity,alpha=item.particleAlphas;
        const drag=item.kind==='emp'?2.1:item.kind==='blink'?2.7:3.5;
        const keep=Math.exp(-drag*Math.min(dt,.05));
        for(let i=0;i<PARTICLES;i++) {
          const j=i*3, phase=(i%7)*.9;
          vel[j]*=keep;vel[j+2]*=keep;
          vel[j+1]+=(item.kind==='blink'?-1.2:item.kind==='emp'?.22:-4.2)*dt;
          pos[j]+=vel[j]*dt;pos[j+1]=Math.max(.04,pos[j+1]+vel[j+1]*dt);pos[j+2]+=vel[j+2]*dt;
          if(item.kind==='blink') {pos[j]+=Math.sin(item.age*19+phase)*dt*.25;pos[j+2]+=Math.cos(item.age*16+phase)*dt*.25;}
          alpha[i]=fade*(.55+.45*Math.sin(Math.PI*Math.min(1,t*2)))*(i%5===0?.85:.55);
        }
        item.particles.geometry.attributes.position.needsUpdate=true;
        if(backend==='webgl') item.particles.geometry.attributes.aAlpha.needsUpdate=true;
        else (item.particles.material as ThreeTypes.PointsMaterial).opacity=fade*.72;
        const lightPower=fade*(item.kind==='emp'?2.4:item.kind==='blink'?2.8:3.3);
        if(lightPower>brightest) {brightest=lightPower;lightItem=item;}
        if(t>=1) item.root.visible=false;
      }
      sharedLight.intensity=brightest;
      if(lightItem) {sharedLight.color.copy(lightItem.color);sharedLight.position.set(lightItem.root.position.x,1.2,lightItem.root.position.z);}
    },
    clear() { for(const item of pool) item.root.visible=false; sharedLight.intensity=0; },
    setTimeScale(scale:number) { timeScale=Math.max(0,Math.min(2,scale)); },
    get activeCount() { return pool.filter(item=>item.root.visible).length; },
    get lightIntensity() { return sharedLight.intensity; },
    dispose() {
      scene.remove(sharedLight); sharedLight.dispose(); washTexture.dispose();
      for(const item of pool) {
        scene.remove(item.root);
        for(const mesh of [item.ring,item.core,item.halo,item.cage,item.shards,item.wash,item.particles]) mesh.material.dispose();
        item.wash.geometry.dispose();item.particles.geometry.dispose();
        item.shards.dispose();
      }
      ringGeo.dispose();coreGeo.dispose();cageGeo.dispose();domeGeo.dispose();shardGeo.dispose();
    },
  };
}
