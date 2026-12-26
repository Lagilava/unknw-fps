// Pieces of a drone's armour that come off when it is hit hard: bent plates that spin, fall, ring on the ground and
// lie there for a moment. One pool, one instanced draw, no lights and no physics bodies.

const CAPACITY = 56, GRAVITY = 15, LIFE = 3.4, SHRINK = .5;

export interface DebrisColours { plate: number; trim: number }

export function createArmourDebris(THREE: any, scene: any, groundAt: (x: number, z: number, y: number) => number, onLand: (x: number, y: number, z: number, size: number) => void) {
  // One bent shard: a kite of plate, folded down its middle, with a little thickness.
  const outline = [[-.5, -.12], [-.1, -.42], [.52, -.2], [.3, .3], [-.28, .4]], fold = (x: number, y: number) => Math.abs(y + x * .3) * -.32;
  const p: number[] = [], tri = (a: number[], b: number[], c: number[]) => p.push(...a, ...b, ...c);
  const top = outline.map(([x, y]) => [x, fold(x, y), y]), low = top.map(([x, y, z]) => [x * .92, y - .09, z * .92]), mid = [0, .05, 0], under = [0, -.06, 0];
  for (let i = 0; i < 5; i++) {
    const j = (i + 1) % 5;
    tri(top[j], top[i], mid); tri(low[i], low[j], under); tri(top[i], top[j], low[i]); tri(top[j], low[j], low[i]);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(p, 3)); geometry.computeVertexNormals();
  const material = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .42, metalness: .45, name: "Armour debris" });
  const mesh = new THREE.InstancedMesh(geometry, material, CAPACITY);
  mesh.name = "Armour debris"; mesh.frustumCulled = false; mesh.castShadow = false; mesh.receiveShadow = true;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const none = new THREE.Matrix4().makeScale(0, 0, 0), colour = new THREE.Color();
  for (let i = 0; i < CAPACITY; i++) { mesh.setMatrixAt(i, none); mesh.setColorAt(i, colour.set(0xffffff)); }
  scene.add(mesh);

  const pieces = Array.from({ length: CAPACITY }, () => ({ life: 0, size: .1, landed: false, at: new THREE.Vector3(), v: new THREE.Vector3(), axis: new THREE.Vector3(1, 0, 0), spin: 0, turn: new THREE.Quaternion() }));
  const matrix = new THREE.Matrix4(), step = new THREE.Quaternion(), scale = new THREE.Vector3(), flat = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), way = new THREE.Vector3();
  let next = 0, live = 0;

  /** `normal` points out of the plate and `dir` is the way the round went: pieces come off between the two. */
  function burst(point: any, normal: any, dir: any, count: number, colours: DebrisColours, { speed = 3, size = .13, vx = 0, vz = 0 } = {}) {
    for (let i = 0; i < count; i++) {
      const index = next++ % CAPACITY, s = pieces[index];
      if (s.life <= 0) live++;
      s.life = LIFE * (.75 + Math.random() * .5); s.landed = false; s.size = size * (.35 + Math.random() * .8);
      s.at.copy(point);
      s.v.copy(normal).multiplyScalar(speed * (.35 + Math.random() * .8)).addScaledVector(dir, speed * (Math.random() * .7 - .1));
      s.v.x += (Math.random() - .5) * speed * .9 + vx; s.v.y += 1 + Math.random() * speed * .75; s.v.z += (Math.random() - .5) * speed * .9 + vz;
      s.axis.set(Math.random() - .5, Math.random() - .5, Math.random() - .5).normalize(); s.spin = 7 + Math.random() * 16;
      s.turn.setFromAxisAngle(s.axis, Math.random() * 6.28);
      mesh.setColorAt(index, colour.setHex(Math.random() < .84 ? colours.plate : colours.trim));
    }
    mesh.instanceColor.needsUpdate = true;
  }

  function update(dt: number) {
    if (!live) return;
    for (let i = 0; i < CAPACITY; i++) {
      const s = pieces[i];
      if (s.life <= 0) continue;
      s.life -= dt;
      if (s.life <= 0) { live--; mesh.setMatrixAt(i, none); continue; }
      const resting = s.spin === 0;
      if (!resting) {
        s.v.y -= GRAVITY * dt; s.at.addScaledVector(s.v, dt);
        s.turn.premultiply(step.setFromAxisAngle(s.axis, s.spin * dt));
        const floor = groundAt(s.at.x, s.at.z, s.at.y) + s.size * .1;
        if (s.at.y < floor && s.v.y < 0) {
          s.at.y = floor;
          if (!s.landed) { s.landed = true; onLand(s.at.x, floor, s.at.z, s.size); }
          if (s.v.y < -1.6) { s.v.y *= -.3; s.v.x *= .55; s.v.z *= .55; s.spin *= .55; }
          else {
            // Down for good: it lies on whichever side was nearly down already.
            s.v.set(0, 0, 0); s.spin = 0;
            way.set(0, 1, 0).applyQuaternion(s.turn); if (way.y < 0) way.negate();
            s.turn.premultiply(flat.setFromUnitVectors(way, up));
          }
        }
      }
      mesh.setMatrixAt(i, matrix.compose(s.at, s.turn, scale.setScalar(s.size * Math.min(1, s.life / SHRINK))));
    }
    mesh.instanceMatrix.needsUpdate = true;
  }
  function clear() { for (let i = 0; i < CAPACITY; i++) { pieces[i].life = 0; mesh.setMatrixAt(i, none); } live = 0; mesh.instanceMatrix.needsUpdate = true; }
  return { mesh, burst, update, clear, get live() { return live; } };
}
