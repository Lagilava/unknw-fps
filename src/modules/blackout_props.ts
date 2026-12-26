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

/** One big stroke of lightning from the clouds to `to`: flat ribbons that taper and fork, kept hidden until it strikes. */
export function createSkyBolt(THREE: typeof ThreeTypes, from: ThreeTypes.Vector3, to: ThreeTypes.Vector3) {
  let seed = 41; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647 - .5;
  const points: number[] = [], colors: number[] = [];
  const stroke = (a: ThreeTypes.Vector3, b: ThreeTypes.Vector3, wide: number, bright: number, wild: number) => {
    const count = 20, path = Array.from({ length: count + 1 }, (_, i) => {
      const p = a.clone().lerp(b, i / count), loose = wild * Math.sin(Math.PI * i / count);
      return p.add(new THREE.Vector3(rnd() * 2 * loose, rnd() * .4 * loose, rnd() * 2 * loose));
    });
    // A broad dim ribbon under a thin white one, each twice, crossed, so it has width from every side.
    for (const [w, k] of [[3.2, .07], [1, 1]]) for (const side of [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, 1)])
      for (let i = 0; i < count; i++) {
        const w0 = wide * w * (1 - .6 * i / count), w1 = wide * w * (1 - .6 * (i + 1) / count);
        const q = [path[i].clone().addScaledVector(side, -w0), path[i].clone().addScaledVector(side, w0), path[i + 1].clone().addScaledVector(side, -w1), path[i + 1].clone().addScaledVector(side, w1)];
        for (const j of [0, 1, 2, 2, 1, 3]) { points.push(q[j].x, q[j].y, q[j].z); colors.push(.72 * k * bright, .82 * k * bright, k * bright); }
      }
    return path;
  };
  const main = stroke(from, to, .13, 3, 3.2);
  stroke(main[6], main[6].clone().add(new THREE.Vector3(17, -22, 4)), .1, 1.4, 3);
  stroke(main[11], main[11].clone().add(new THREE.Vector3(-13, -15, 5)), .08, 1.1, 2.4);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  const material = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = "Lightning over the crane"; mesh.visible = false; mesh.renderOrder = 5;
  return {
    mesh,
    /** Seconds since it struck: it flares twice and is gone. */
    age(s: number) {
      const k = s < 0 ? 0 : s < .09 ? 1 : s < .14 ? .25 : Math.max(0, 1 - (s - .14) / .3);
      mesh.visible = k > 0; material.opacity = k;
    },
  };
}
