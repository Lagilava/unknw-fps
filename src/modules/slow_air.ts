// Slow time, what it does to the place. The blow that stops the clock lifts stone chips, grit and dust off the ground round
// the player, and then they hang there. Nothing about that is staged: every piece is thrown up as it would be and falls under
// gravity on the arena's own clock, so five seconds of slow time are the one second such a chip is in the air, and it comes
// down as time runs again. Every shot leaves its path standing in the air behind it (drawn in arena_post.ts).
//
// One instanced draw, only while something is in the air. No lights. WebGL only.
import type * as ThreeTypes from "three";

const GRAVITY = 9.8, REACH = 11;
/** Seconds a shot's path takes to close again: real seconds, for the player sees it from outside the slowed time. */
const WAKE = 2;

export interface Ground {
  /** Is this spot inside a wall or a prop? */
  blocked(x: number, z: number): boolean;
  /** The colour of what lies about there. */
  tint(x: number, z: number): number;
  /** 0 dry, 1 standing water. */
  wet(x: number, z: number): number;
  /** A handful of dust off the ground, or a splash. */
  puff(x: number, y: number, z: number, outX: number, outZ: number, wet: boolean): void;
}

export function createSlowAir(THREE: typeof ThreeTypes, count: number, wakes = 12) {
  let s = 11; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647, any = (a: number, b: number) => a + (b - a) * Math.random();
  // A broken bit of concrete: a rough ball with some of its corners knocked in, flat faces.
  const ball = new THREE.IcosahedronGeometry(1, 1), at = ball.attributes.position as ThreeTypes.BufferAttribute, moved = new Map<string, number>();
  for (let i = 0; i < at.count; i++) {
    const key = [at.getX(i), at.getY(i), at.getZ(i)].map((v) => v.toFixed(3)).join();
    if (!moved.has(key)) moved.set(key, .62 + .5 * rnd());
    const k = moved.get(key)!; at.setXYZ(i, Math.min(at.getX(i) * k, .62), at.getY(i) * k * .62, Math.max(at.getZ(i) * k, -.55) * .85);
  }
  ball.computeVertexNormals();
  const material = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .94, metalness: 0, name: "Slow time chips" });
  const mesh = new THREE.InstancedMesh(ball, material, count);
  mesh.name = "Slow time / chips"; mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.castShadow = false; mesh.userData.noInstancing = true;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const none = new THREE.Matrix4().makeScale(0, 0, 0), colour = new THREE.Color(), matrix = new THREE.Matrix4(), step = new THREE.Quaternion(), scale = new THREE.Vector3();
  const chips = Array.from({ length: count }, () => ({ live: false, size: 0, rest: 0, at: new THREE.Vector3(), v: new THREE.Vector3(), axis: new THREE.Vector3(1, 0, 0), spin: 0, turn: new THREE.Quaternion(), shape: new THREE.Vector3(1, 1, 1) }));
  for (let i = 0; i < count; i++) { mesh.setMatrixAt(i, none); mesh.setColorAt(i, colour); }
  mesh.count = 0; // drawn once at the start of the game all the same, so its program is linked

  /** Where shots went: start and how long ago; end and how much of it is left. Newest first. */
  const from = Array.from({ length: wakes }, () => new THREE.Vector4()), to = Array.from({ length: wakes }, () => new THREE.Vector4());
  let shots = 0, live = 0, clock = 0, began = false;

  function burst(x: number, y: number, z: number, ground: Ground) {
    live = 0;
    for (let i = 0; i < count; i++) {
      // Thick near the feet, thinner further out, in clumps: ground does not break evenly.
      const c = chips[i], clump = Math.floor(i / 5), a = clump * 2.39996 + any(-.16, .16), r = 1.1 + (REACH - 1.1) * ((clump * .618034) % 1) ** 1.35 + any(-.5, .5);
      const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
      c.live = !ground.blocked(px, pz) && ground.wet(px, pz) < .6;
      if (!c.live) { mesh.setMatrixAt(i, none); continue; }
      const big = Math.random() ** 2.4, up = any(3.9, 7.2) * (1 - .25 * big) * (1 - .35 * r / REACH), out = any(.25, 1.5);
      c.size = .013 + .066 * big; c.rest = 0;
      c.at.set(px, y + c.size * .4, pz); c.v.set(Math.cos(a) * out + any(-.5, .5), up, Math.sin(a) * out + any(-.5, .5));
      c.axis.set(any(-1, 1), any(-1, 1), any(-1, 1)).normalize(); c.spin = any(2, 11) * (1 - .6 * big); c.turn.setFromAxisAngle(c.axis, any(0, 6.28));
      c.shape.set(any(.8, 1.35), any(.6, 1), any(.75, 1.15));
      mesh.setColorAt(i, colour.setHex(ground.tint(px, pz)).multiplyScalar(any(.42, .85)));
      live++;
    }
    mesh.count = count; mesh.instanceColor!.needsUpdate = true;
    for (let i = 0; i < 26; i++) {
      const a = i * 2.39996, r = 1 + 7 * (i / 26) ** .8, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
      if (!ground.blocked(px, pz)) ground.puff(px, y + .06, pz, Math.cos(a), Math.sin(a), ground.wet(px, pz) > .25);
    }
  }

  function fly(dt: number, floor: number) {
    if (!live) return;
    for (let i = 0; i < count; i++) {
      const c = chips[i];
      if (!c.live) continue;
      if (c.rest > 0) { // lies there a moment, then it is one of the thousands that were always there
        c.rest += dt;
        if (c.rest > 1.6) { c.live = false; live--; mesh.setMatrixAt(i, none); continue; }
      } else {
        c.v.y -= GRAVITY * dt; c.at.addScaledVector(c.v, dt); c.turn.premultiply(step.setFromAxisAngle(c.axis, c.spin * dt));
        const ground = floor + c.size * .35;
        if (c.at.y < ground && c.v.y < 0) {
          c.at.y = ground;
          if (c.v.y < -1.2) { c.v.y *= -.28; c.v.x *= .5; c.v.z *= .5; c.spin *= .6; } else c.rest = 1e-3;
        }
      }
      mesh.setMatrixAt(i, matrix.compose(c.at, c.turn, scale.copy(c.shape).multiplyScalar(c.size * (1 - Math.max(0, c.rest - 1.1) * 2))));
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (!live) mesh.count = 0;
  }

  return {
    mesh, from, to, burst,
    get shots() { return shots; },
    get live() { return live; },
    /** A shot was fired while time is slow. */
    shot(a: ThreeTypes.Vector3, b: ThreeTypes.Vector3) {
      if (!began || a.distanceToSquared(b) < 1) return;
      const f = from.pop()!, t = to.pop()!; from.unshift(f); to.unshift(t);
      f.set(a.x, a.y, a.z, 0); t.set(b.x, b.y, b.z, 1);
      shots = Math.min(wakes, shots + 1);
    },
    /** Every frame, with the player's seconds. `floor`: the height of the ground. */
    update(slow: { active: boolean; after: number; clock: number; showing: boolean }, dt: number, floor: number) {
      const world = clock ? Math.min(Math.max(slow.clock - clock, 0), .1) : 0; clock = slow.clock; began = slow.active;
      fly(world, floor);
      let kept = 0;
      for (let i = 0; i < shots; i++) {
        const age = from[i].w += dt, rank = Math.min(1, (wakes - i) / 3); // the oldest are on their way out before their place is needed
        const left = Math.max(0, 1 - age / WAKE) * (slow.active ? 1 : Math.max(0, 1 - slow.after * 4));
        to[i].w += (left * rank - to[i].w) * Math.min(1, dt * 14);
        if (to[i].w > .004 && slow.showing) kept = i + 1;
      }
      shots = kept;
    },
    clear() { live = shots = 0; mesh.count = 0; for (const c of chips) c.live = false; },
  };
}
export type SlowAir = ReturnType<typeof createSlowAir>;
