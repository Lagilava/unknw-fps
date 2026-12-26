import type * as ThreeTypes from "three";

/** The site's power cabinet, for the opening of the last blackout: the player shoots it. Built with the world, so its
 *  materials are ready, and kept hidden. Local +z is the door. */
export function createPowerBox(THREE: typeof ThreeTypes) {
  const root = new THREE.Group();
  root.name = "Power cabinet"; root.visible = false;

  const c = document.createElement("canvas"); c.width = 704; c.height = 1024;
  const g = c.getContext("2d")!, W = c.width, H = c.height;
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  g.fillStyle = "#c98f1c"; g.fillRect(0, 0, W, H);
  const shade = g.createLinearGradient(0, 0, 0, H); shade.addColorStop(0, "rgba(255,225,150,.16)"); shade.addColorStop(.7, "rgba(0,0,0,0)"); shade.addColorStop(1, "rgba(40,22,8,.5)");
  g.fillStyle = shade; g.fillRect(0, 0, W, H);
  // Two doors, their gaps, hinges and vents.
  const gap = (x: number, y: number, w: number, h: number) => { g.fillStyle = "rgba(255,220,140,.35)"; g.fillRect(x + 3, y + 3, w, h); g.fillStyle = "#1c1408"; g.fillRect(x, y, w, h); };
  gap(24, 24, W - 48, 5); gap(24, H - 60, W - 48, 5); gap(24, 24, 5, H - 84); gap(W - 29, 24, 5, H - 84); gap(W / 2 - 3, 24, 6, H - 84);
  for (const x of [70, W / 2 + 46]) for (let i = 0; i < 9; i++) gap(x, H - 260 + i * 19, 236, 7);
  for (const y of [120, 470, 820]) for (const x of [14, W - 34]) { g.fillStyle = "#59400f"; g.fillRect(x, y, 20, 62); }
  // The one sign: a symbol, no words.
  g.save(); g.translate(180, 300);
  g.fillStyle = "#0f0e0c"; g.beginPath(); g.moveTo(0, -112); g.lineTo(120, 96); g.lineTo(-120, 96); g.closePath(); g.fill();
  g.fillStyle = "#f2b51f"; g.beginPath(); g.moveTo(0, -84); g.lineTo(95, 81); g.lineTo(-95, 81); g.closePath(); g.fill();
  g.fillStyle = "#0f0e0c"; g.beginPath(); g.moveTo(14, -52); g.lineTo(-26, 22); g.lineTo(-2, 18); g.lineTo(-16, 68); g.lineTo(28, -4); g.lineTo(4, 0); g.closePath(); g.fill();
  g.restore();
  for (let i = 0; i < 260; i++) { // chips, and dirt thrown up from the slab
    const low = rnd() < .6, y = low ? H - rnd() * rnd() * 380 : rnd() * H, r = 1 + rnd() * (low ? 5 : 3);
    g.fillStyle = rnd() < .4 ? "rgba(62,56,48,.75)" : `rgba(58,38,18,${.12 + rnd() * .3})`; g.beginPath(); g.ellipse(rnd() * W, y, r * (1 + rnd() * 2), r, rnd() * 3, 0, 7); g.fill();
  }
  for (let i = 0; i < 26; i++) { const x = rnd() * W, y = rnd() * H * .7, l = 60 + rnd() * 240, s = g.createLinearGradient(0, y, 0, y + l); s.addColorStop(0, "rgba(60,34,12,.28)"); s.addColorStop(1, "rgba(60,34,12,0)"); g.fillStyle = s; g.fillRect(x, y, 2 + rnd() * 7, l); }
  const face = new THREE.CanvasTexture(c); face.colorSpace = THREE.SRGBColorSpace; face.anisotropy = 4;

  const paint = new THREE.MeshStandardMaterial({ color: 0xa87816, roughness: .62, metalness: .1 });
  const door = new THREE.MeshStandardMaterial({ map: face, roughness: .58, metalness: .1 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x17191a, roughness: .7, metalness: .2 });
  const lamp = new THREE.MeshStandardMaterial({ color: 0x0c3a1c, emissive: 0x37ff78, emissiveIntensity: 3, roughness: .3 });
  const add = (geometry: ThreeTypes.BufferGeometry, material: ThreeTypes.Material, x: number, y: number, z: number) => {
    const mesh = new THREE.Mesh(geometry, material); mesh.position.set(x, y, z); mesh.castShadow = mesh.receiveShadow = true; mesh.userData.noInstancing = true; root.add(mesh); return mesh;
  };
  add(new THREE.BoxGeometry(1.1, 1.5, .5), paint, 0, .89, 0);
  add(new THREE.BoxGeometry(1.04, 1.44, .03), door, 0, .89, .262);
  add(new THREE.BoxGeometry(1.22, .06, .64), paint, 0, 1.67, .02);
  for (const x of [-.46, .46]) add(new THREE.BoxGeometry(.12, .15, .56), dark, x, .075, 0);
  add(new THREE.BoxGeometry(.03, .2, .05), dark, .07, .95, .3);
  add(new THREE.CylinderGeometry(.045, .045, .03, 16).rotateX(Math.PI / 2), dark, .3, 1.42, .28);
  add(new THREE.SphereGeometry(.03, 12, 8), lamp, .3, 1.42, .297);
  const hole = add(new THREE.CircleGeometry(.035, 9), dark, .19, 1.22, .279); hole.visible = false;
  for (const [x, a, b] of [[-.34, -1.7, 2.1], [-.2, -.7, 2.6], [.28, 1.5, 2.2]]) {
    const run = new THREE.CatmullRomCurve3([[x, .3, -.2], [x, .05, -.34], [x + a * .3, .03, -.9], [x + a * .5, .03, -1.5], [a * 2, .03, -b], [a * 4, .03, -b - 1.2]].map(p => new THREE.Vector3(...p as [number, number, number])));
    add(new THREE.TubeGeometry(run, 40, .028, 7), dark, 0, 0, 0);
  }
  return {
    root,
    /** Where the round goes in, in the world. */
    target: (v: ThreeTypes.Vector3) => root.localToWorld(v.set(.19, 1.22, .3)),
    power(on: boolean) { lamp.emissiveIntensity = on ? 3 : 0; hole.visible = !on; },
  };
}

/** The storm's lightning: glowing ribbons that always face the camera, one shader, four shapes, all built with the world and
 *  kept hidden. `sky` is the stroke that hits the crane, `mast` the current running down it, `ground` what spreads over the
 *  wet slab from its foot, `behind` a stroke that can be put anywhere, to stand figures against. */
export function createLightning(THREE: typeof ThreeTypes, crane: { x: number; z: number; tip: number; half: number }) {
  type V = ThreeTypes.Vector3;
  let seed = 41;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, side = () => rnd() * 2 - 1, v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false,
    uniforms: { uGain: { value: 0 }, uGrown: { value: 0 }, uBand: { value: 0 }, uTime: { value: 0 } },
    vertexShader: /* glsl */`
      attribute vec3 along; attribute vec4 trait; // across -1..1, half width in metres, brightness, when it is reached 0..1
      attribute float seed; varying float vX, vGain, vAt, vSeed;
      void main() {
        vec4 p = modelMatrix * vec4(position, 1.); vec3 look = p.xyz - cameraPosition; float far = length(look);
        float w = max(trait.y, far * .0024);
        p.xyz += normalize(cross(normalize(mat3(modelMatrix) * along), look / far) + vec3(1e-5)) * trait.x * w * 9.;
        vX = trait.x; vGain = trait.z * min(1., trait.y / w + .35); vAt = trait.w; vSeed = seed;
        gl_Position = projectionMatrix * viewMatrix * p;
      }`,
    fragmentShader: /* glsl */`
      uniform float uGain, uGrown, uBand, uTime; varying float vX, vGain, vAt, vSeed;
      void main() {
        float on = step(vAt, uGrown);
        if (uBand > 0.) { // short-lived: only what the head has just passed, and it stutters
          float n = fract(sin(vSeed * 91.7 + floor(uTime * 26.) * 7.13) * 4371.3);
          on *= smoothstep(uBand, 0., uGrown - vAt) * step(.42, n) * (.5 + n);
        }
        float x = abs(vX), core = exp(-x * x * 420.), halo = exp(-x * x * 30.) * .16 + pow(1. - x, 3.) * .05;
        gl_FragColor = vec4((vec3(.86, .93, 1.) * core * 9. + vec3(.30, .48, 1.) * halo * 7.) * vGain * uGain * on, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  function build(name: string, write: (stroke: (path: V[], wide: number, bright: number, from: number, to: number, seed?: number) => void) => void) {
    const position: number[] = [], along: number[] = [], trait: number[] = [], seeds: number[] = [], index: number[] = [];
    write((path, wide, bright, from, to, id = 0) => {
      const first = position.length / 3;
      path.forEach((p, i) => {
        const t = path[Math.min(i + 1, path.length - 1)].clone().sub(path[Math.max(i - 1, 0)]).normalize(), k = i / (path.length - 1);
        for (const s of [-1, 1]) { position.push(p.x, p.y, p.z); along.push(t.x, t.y, t.z); trait.push(s, wide * (1 - .55 * k), bright * (1 - .35 * k), from + (to - from) * k); seeds.push(id); }
        if (i) { const a = first + i * 2; index.push(a - 2, a - 1, a, a, a - 1, a + 1); }
      });
    });
    const geometry = new THREE.BufferGeometry();
    for (const [key, list, size] of [["position", position, 3], ["along", along, 3], ["trait", trait, 4], ["seed", seeds, 1]] as const) geometry.setAttribute(key, new THREE.Float32BufferAttribute(list, size));
    geometry.setIndex(index);
    const mesh = new THREE.Mesh(geometry, material.clone());
    mesh.name = `Lightning / ${name}`; mesh.visible = false; mesh.frustumCulled = false; mesh.renderOrder = 6; mesh.userData.noInstancing = true;
    return mesh;
  }
  /** A path broken again and again at its middle, the way a discharge wanders. */
  function jag(a: V, b: V, wild: number, depth: number): V[] {
    if (!depth) return [a, b];
    const m = a.clone().lerp(b, .5 + side() * .12).add(v(side(), side() * .35, side()).multiplyScalar(wild));
    return [...jag(a, m, wild * .54, depth - 1).slice(0, -1), ...jag(m, b, wild * .54, depth - 1)];
  }
  type Stroke = Parameters<Parameters<typeof build>[1]>[0];
  /** One stroke with its forks. Everything hangs down, and thins out as it goes. */
  function fork(stroke: Stroke, a: V, b: V, wide: number, bright: number, from: number, to: number, forks: number, deep = 0) {
    const path = jag(a, b, a.distanceTo(b) * .085, deep ? 5 : 7);
    stroke(path, wide, bright, from, to);
    for (let i = 0; i < forks; i++) {
      const k = .12 + .7 * (i + rnd()) / forks, at = path[Math.floor(k * (path.length - 1))], long = a.distanceTo(b) * (.16 + .26 * rnd()) * (1 - .4 * k);
      const way = b.clone().sub(a).normalize().multiplyScalar(.55).add(v(side(), -.35 * rnd(), side() * .7)).normalize();
      const born = from + (to - from) * k;
      fork(stroke, at.clone(), at.clone().addScaledVector(way, long), wide * .5, bright * .6, born, born + (to - from) * .35, deep ? 0 : 2 + Math.floor(rnd() * 2), deep + 1);
    }
  }
  const { x: cx, z: cz, tip, half } = crane;
  const sky = build("sky", stroke => fork(stroke, v(cx - 26, 150, cz - 46), v(cx, tip, cz), .62, 1, 0, 1, 11));
  const behind = build("behind", stroke => fork(stroke, v(14, 120, 0), v(0, 0, 0), .42, 1, 0, 1, 9));
  const mast = build("mast", stroke => {
    const legs = [[1, 1], [1, -1], [-1, -1], [-1, 1]];
    for (let i = 0; i < 150; i++) {
      const y = tip - (tip - 1) * (i + rnd()) / 150, leg = Math.floor(rnd() * 4), next = (leg + (rnd() < .5 ? 1 : 3)) % 4, out = (y < 5.6 ? 2.15 : half) * (1.04 + .25 * rnd()), born = (tip - y) / tip;
      const a = v(cx + legs[leg][0] * out, y, cz + legs[leg][1] * out), down = 1 + 2.6 * rnd(), hop = rnd() < .55 ? next : leg;
      const b = v(cx + legs[hop][0] * out, Math.max(.1, y - down), cz + legs[hop][1] * out);
      stroke(jag(a, b, .34, 4), .018 + .02 * rnd(), 1.1, born, born + down / tip, i);
      if (rnd() < .4) stroke(jag(a, a.clone().add(v(legs[leg][0] * (.5 + 1.5 * rnd()), side(), legs[leg][1] * (.5 + 1.5 * rnd()))), .3, 4), .012, .8, born, born + .02, i + 200);
    }
  });
  const ground = build("ground", stroke => {
    for (let i = 0; i < 26; i++) {
      const angle = (i + rnd() * .8) / 26 * Math.PI * 2, long = 9 + 15 * rnd(), start = 1.9;
      const at = (r: number, a = angle) => v(cx + Math.cos(a) * r, .05, cz + Math.sin(a) * r);
      const flat = (path: V[]) => path.map(p => p.setY(.05 + .05 * rnd()));
      stroke(flat(jag(at(start), at(long), 1.5, 6)), .03, 1, start / 24, long / 24, i);
      for (let k = 0; k < 3; k++) { const r = start + (long - start) * (.25 + .6 * rnd()); stroke(flat(jag(at(r), at(r + 2 + 3 * rnd(), angle + side() * .3), .7, 4)), .018, .7, r / 24, (r + 4) / 24, i + 50 + k * 30); }
    }
  });
  const set = (mesh: ThreeTypes.Mesh, gain: number, grown = 1, band = 0, time = 0) => {
    const u = (mesh.material as ThreeTypes.ShaderMaterial).uniforms;
    mesh.visible = gain > .002; u.uGain.value = gain; u.uGrown.value = grown; u.uBand.value = band; u.uTime.value = time;
  };
  /** A stroke's life, in seconds since its leader left the cloud: it feels its way down, strikes, and strikes again twice. */
  const life = (s: number, leader: number) => {
    if (s < 0) return [0, 0];
    if (s < leader) return [.05, (s / leader) ** 1.3];
    const t = s - leader, burst = (at: number, much: number) => t < at ? 0 : much * Math.exp(-(t - at) * 11);
    return [Math.min(1.5, burst(0, 1.5) + burst(.17, .9) + burst(.36, 1.1) + (t < .7 ? .10 * (1 - t / .7) : 0)), 1];
  };
  return {
    parts: [sky, mast, ground, behind],
    strike(s: number, leader = .3) { const [gain, grown] = life(s, leader); set(sky, gain, grown); },
    /** 0..1: how far down the crane the current has come, then how far out over the ground. */
    run(down: number, over: number, time: number) {
      set(mast, down > 0 && down < 1.25 ? 1 : 0, Math.min(1.25, down), .16, time);
      set(ground, over > 0 && over < 1.5 ? 1.1 * Math.min(1, (1.5 - over) * 2) : 0, over, .5, time);
    },
    back(s: number, at?: V, size = 1) { if (at) { behind.position.copy(at); behind.scale.setScalar(size); behind.rotation.y = at.x + at.z; } const [gain, grown] = life(s, .05); set(behind, gain, grown); },
    off() { for (const mesh of [sky, mast, ground, behind]) set(mesh, 0); },
  };
}
