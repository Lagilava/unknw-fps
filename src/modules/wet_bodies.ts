// What rain and standing water do to a body, and the body to them.
//
//   drops land on the real surface: points on the skinned body are followed, and only those with nothing above them
//     (seen along the way the rain falls) are hit. A hard hat throws the water off, cloth swallows most of it
//   water leaves again at the low edges: the brim, the elbows, the hem, the bottom of the pack
//   feet are watched, not timed: a foot that comes down in water throws it, one that leaves kicks some up behind
//   a slide pushes a sheet of water out to both sides and leaves a wiped track, a landing or a fall throws a ring
//
// Drops are drawn by rain.ts (`drop`), waves by water_wake.ts (`press`). Nothing here makes an object per drop.
import type * as ThreeTypes from "three";

const POINTS = { own: 340, other: 90 }, CELL = .07, GRID = 32;
const HARD = /helmet|hat|pack|plate|gun|steel|metal|enamel|alloy|visor/i;

interface Surface { mesh: any; vertex: number; hard: number; edge: boolean }
export interface WetBody {
  root: any; own?: boolean;
  /** Speed over the ground. */
  vx: number; vz: number;
  /** Height of what it stands on, and whether it does. */
  floor: number; grounded: boolean;
  /** Sliding on the hip, metres a second; 0 when not. */
  slide?: number; gun?: any;
  /** Caught by a hydrant, 0 to 1: it drips whatever the weather. */
  soaked?: number;
}
interface Water { film: number; pool: number }
export interface Splashes {
  drop(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, life: number, kind: number, floor: number): void;
  topAt(x: number, z: number): number;
  press(ax: number, az: number, bx: number, bz: number, radius: number, push: number, wipe?: number): void;
  waterAt(x: number, z: number): Water;
}
export const BEAD = 0, TUFT = 1, MIST = 2;

export function createWetBodies(THREE: typeof ThreeTypes, to: Splashes) {
  const known = new WeakMap<any, { points: Surface[]; edges: Surface[]; feet: any[]; hips: any; t: number; drip: number; sx: number; sz: number; slid: boolean }>();
  const v = new THREE.Vector3(), n = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const tall = new Float32Array(GRID * GRID), spots = new Float32Array(POINTS.own * 3), open: number[] = [];
  const any = (lo: number, hi: number) => lo + Math.random() * (hi - lo);
  let built = false;

  const place = (mesh: any, i: number, out: any) => { mesh.getVertexPosition(i, out); return out.applyMatrix4(mesh.matrixWorld); };
  /** Points spread evenly over everything that is drawn under `root`. */
  function survey(root: any, count: number): Surface[] {
    const parts: any[] = []; let total = 0;
    root.traverseVisible((m: any) => {
      if (!m.isMesh || m.isInstancedMesh || !m.geometry?.attributes.position || (Array.isArray(m.material) ? m.material[0] : m.material)?.blending === THREE.AdditiveBlending) return;
      const index = m.geometry.index, tris = Math.floor((index ? index.count : m.geometry.attributes.position.count) / 3), step = Math.max(1, Math.ceil(tris / 900)), sums: number[] = [], verts: number[] = [];
      let sum = 0, low = 1e9, high = -1e9;
      for (let t = 0; t < tris; t += step) {
        const id = (k: number) => index ? index.getX(t * 3 + k) : t * 3 + k;
        place(m, id(0), a); place(m, id(1), b); place(m, id(2), c); low = Math.min(low, a.y); high = Math.max(high, a.y);
        sum += b.sub(a).cross(c.sub(a)).length() * step; sums.push(sum); verts.push(id(0));
      }
      if (sum > 0 && Number.isFinite(sum)) { total += sum; parts.push({ m, sums, verts, sum, brim: low + (high - low) * .16 }); }
    });
    const out: Surface[] = [];
    for (const p of parts) {
      const name = `${p.m.name} ${p.m.material?.name || ""}`, share = Math.max(HARD.test(name) ? 8 : 2, Math.round(count * p.sum / total));
      for (let i = 0; i < share && out.length < count; i++) {
        const want = (i + Math.random()) / share * p.sum; let lo = 0, hi = p.sums.length - 1;
        while (lo < hi) { const mid = lo + hi >> 1; if (p.sums[mid] < want) lo = mid + 1; else hi = mid; }
        const vertex = p.verts[lo];
        out.push({ mesh: p.m, vertex, hard: !p.m.isSkinnedMesh || HARD.test(name) ? 1 : .3, edge: place(p.m, vertex, a).y < p.brim });
      }
    }
    return out;
  }
  function know(body: WetBody) {
    let k = known.get(body.root);
    if (k || built) return k;
    built = true; body.root.updateWorldMatrix(true, true);
    const points = survey(body.root, body.own ? POINTS.own : POINTS.other), feet: any[] = []; let hips: any = null;
    body.root.traverse((o: any) => {
      if (!o.isBone) return;
      if (/(Left|Right)ToeBase$/.test(o.name)) feet.push({ bone: o, x: 0, y: 0, z: 0, down: true, far: 0, seen: false }); else if (/Hips$/.test(o.name)) hips ||= o;
    });
    known.set(body.root, k = { points, edges: points.filter(p => p.edge), feet, hips, t: 0, drip: 0, sx: 0, sz: 0, slid: false });
    return k;
  }
  /** Which way the surface faces there: the point against one a centimetre out along its own normal. */
  function facing(s: Surface, at: any) {
    const g = s.mesh.geometry.attributes.normal; if (!g) return n.set(0, 1, 0);
    if (s.mesh.isSkinnedMesh) {
      n.fromBufferAttribute(s.mesh.geometry.attributes.position, s.vertex); a.fromBufferAttribute(g, s.vertex); b.copy(n).add(a);
      s.mesh.applyBoneTransform(s.vertex, n); s.mesh.applyBoneTransform(s.vertex, b); n.subVectors(b, n);
    } else n.fromBufferAttribute(g, s.vertex);
    return n.transformDirection(s.mesh.matrixWorld);
  }
  /** One drop bursts on the body. In footage of people out in heavy rain nothing is seen to burst: cloth and hair drink it and go
   *  dark (that is the wet shader's work). Only a hard hat, the pack and the gun throw back a speck, a finger's width at most. */
  function burst(x: number, y: number, z: number, hard: number, body: WetBody) {
    if (Math.random() > (hard > .5 ? .55 : .07)) return;
    const s = any(.6, 1.25), kx = body.vx * .92, kz = body.vz * .92, g = any(0, 6.283), f = any(.06, .35) * s, up = any(.2, .6) * s;
    to.drop(x, y, z, n.x * up + Math.cos(g) * f + kx, n.y * up + .12, n.z * up + Math.sin(g) * f + kz, any(.0004, .0009), any(.06, .13), BEAD, body.floor);
    if (hard > .5 && Math.random() < .3) to.drop(x + n.x * .004, y + n.y * .004, z + n.z * .004, n.x * .15 + kx, n.y * .15 + .05, n.z * .15 + kz, any(.006, .012), any(.05, .09), MIST, -9);
  }
  /** Water thrown out all round: a foot, a body landing. `size` 1 is a runner's foot in a puddle. */
  function ring(x: number, z: number, floor: number, size: number, vx: number, vz: number, water: Water) {
    const deep = water.pool, y = floor + .015;
    if (deep > .25) {
      for (let i = Math.round(22 + 46 * size * deep); i--;) {
        const g = any(0, 6.283), out = any(.5, 1.7) * (.45 + .6 * size), up = any(.7, 2.5) * (.35 + .65 * size) * deep;
        to.drop(x + Math.cos(g) * .07, y, z + Math.sin(g) * .07, Math.cos(g) * out + vx * .3, up, Math.sin(g) * out + vz * .3, any(.0018, .005) * (.7 + .3 * size), any(.3, .62), BEAD, floor);
      }
      for (let i = 0; i < 8; i++) { // the crown: ragged sheets that lean outwards
        const g = (i + Math.random()) / 8 * 6.283;
        to.drop(x + Math.cos(g) * .08, y, z + Math.sin(g) * .08, Math.cos(g) * .9 * size + vx * .2, .95 * size, Math.sin(g) * .9 * size + vz * .2, any(.08, .17) * (.45 + .55 * size), any(.18, .32), TUFT, floor);
      }
      if (size > .7) to.drop(x, y + .06, z, vx * .2, .35, vz * .2, .16 * size, .38, MIST, -9);
    } else if (water.film > .3) for (let i = Math.round(5 + 12 * size); i--;) {
      const g = any(0, 6.283), out = any(.3, 1.25) * (.4 + .6 * size);
      to.drop(x, y, z, Math.cos(g) * out + vx * .16, any(.2, .85) * (.4 + .6 * size), Math.sin(g) * out + vz * .16, any(.0014, .003), any(.14, .32), BEAD, floor);
    }
  }
  const water = (x: number, z: number, floor: number): Water | null => {
    if (floor > .3) return null; // on a crate there is a film at most
    const w = to.waterAt(x, z); return w.film > .2 || w.pool > .2 ? w : null;
  };

  function tread(k: any, body: WetBody, dt: number) {
    const pace = Math.hypot(body.vx, body.vz);
    for (const f of k.feet) {
      v.setFromMatrixPosition(f.bone.matrixWorld);
      const h = v.y - body.floor, vx = (v.x - f.x) / dt, vy = (v.y - f.y) / dt, vz = (v.z - f.z) / dt, moved = Math.hypot(v.x - f.x, v.z - f.z);
      if (f.seen && moved < 1 && body.grounded && !body.slide) {
        const down = f.down ? h < .085 : h < .05, w = down || f.down ? water(v.x, v.z, body.floor) : null;
        if (w) {
          const deep = Math.max(w.pool, .22 * w.film);
          if (down && !f.down) { // comes down
            const hit = Math.min(1.25, .22 + pace * .11 + Math.max(0, -vy) * .1);
            ring(v.x, v.z, body.floor, hit, body.vx, body.vz, w); to.press(v.x, v.z, v.x + body.vx * .02, v.z + body.vz * .02, .13, .028 * hit * deep, .85);
          } else if (!down && f.down) { // leaves: the toe flicks water up behind
            const kick = Math.min(1, pace / 6);
            for (let i = Math.round(kick * (w.pool > .25 ? 16 : 8)); i--;) to.drop(v.x, body.floor + .02, v.z, any(-.35, .35) - body.vx * any(.02, .16), any(.4, 1.9) * (.4 + .6 * kick), any(-.35, .35) - body.vz * any(.02, .16), any(.0013, .003), any(.25, .5), BEAD, body.floor);
            to.press(v.x, v.z, v.x, v.z, .09, -.012 * deep, 0);
          } else if (down && moved > .004) to.press(f.x, f.z, v.x, v.z, .1, .006 * deep * Math.min(1, moved / .03), .8); // drags through it
        }
        f.down = down;
      } else f.down = h < .06;
      f.x = v.x; f.y = v.y; f.z = v.z; f.seen = true;
    }
  }
  function plough(k: any, body: WetBody, dt: number) {
    if (!body.slide || !k.hips) { k.slid = false; return; }
    v.setFromMatrixPosition(k.hips.matrixWorld);
    const speed = body.slide, dx = body.vx / speed, dz = body.vz / speed;
    // The front edge is the foot that is furthest along.
    let lead = 0; for (const f of k.feet) { a.setFromMatrixPosition(f.bone.matrixWorld).sub(v); lead = Math.max(lead, a.x * dx + a.z * dz); }
    const x = v.x, z = v.z, hx = x + dx * lead, hz = z + dz * lead;
    const w = water(x, z, body.floor), front = water(hx, hz, body.floor);
    if (!k.slid) { k.slid = true; k.sx = x; k.sz = z; if (w && body.grounded) ring(x, z, body.floor, 1.1, body.vx, body.vz, w); }
    const wet = front || w;
    if (wet && body.grounded && speed > .6) {
      const deep = Math.max(wet.pool, .25 * wet.film), hard = Math.min(1, speed / 7);
      to.press(k.sx, k.sz, x, z, .24, .012 * deep * hard, 1); to.press(hx - body.vx * dt, hz - body.vz * dt, hx, hz, .15, .016 * deep * hard, 1);
      // Two fans off the leading leg and a lower spray along the hip; in a puddle a sheet as well.
      k.t += dt * hard * (wet.pool > .25 ? 900 : 420) * (.4 + .6 * deep);
      for (; k.t > 1; k.t--) {
        const side = Math.random() < .5 ? -1 : 1, along = Math.random() ** 1.6 * (lead + .15), px = hx - dx * along - dz * side * any(.05, .2), pz = hz - dz * along + dx * side * any(.05, .2);
        const out = any(.5, 2.6) * hard * (1 - along * .5), up = any(.3, 1.9) * hard * (wet.pool > .25 ? 1 : .55), keep = any(.35, .8) * speed;
        to.drop(px, body.floor + .02, pz, dx * keep - dz * side * out, up, dz * keep + dx * side * out, any(.0014, .0042) * (.7 + .5 * deep), any(.22, .55), BEAD, body.floor);
        if (Math.random() < .15 * (.35 + deep)) to.drop(px, body.floor + .015, pz, dx * keep * .8 - dz * side * out * .7, up * .3, dz * keep * .8 + dx * side * out * .7, any(.1, .24) * (.45 + .6 * deep), any(.16, .3), TUFT, body.floor);
        if (Math.random() < .05) to.drop(px, body.floor + .07, pz, dx * keep * .5 - dz * side * out * .4, .3, dz * keep * .5 + dx * side * out * .4, .13, .4, MIST, -9);
      }
    }
    k.sx = x; k.sz = z;
  }

  return {
    /** Once a frame, after everyone has been posed. `rain` 0..1, `soaked` 0..1, and how far the rain drifts per metre it falls. */
    update(dt: number, bodies: WetBody[], rain: number, soaked: number, leanX: number, leanZ: number) {
      if (dt <= 0) return;
      built = false;
      for (const body of bodies) {
        const k = know(body); if (!k?.points.length) continue;
        tread(k, body, dt); plough(k, body, dt);
        const wetThrough = Math.max(soaked, body.soaked || 0);
        if (wetThrough < .03) continue;
        const share = body.own ? 1 : .35;
        let due = rain * 800 * share * dt; due = Math.floor(due) + (Math.random() < due % 1 ? 1 : 0);
        const r = body.root.matrixWorld.elements, ox = r[12], oz = r[14];
        if (due > 0 && body.own) {
          // Seen from where the rain comes from: the highest point in each little square is the one it reaches.
          tall.fill(-1e3); open.length = 0;
          const cell = (i: number, y: number) => { const gx = Math.floor((spots[i] - ox - y * leanX) / CELL) + GRID / 2, gz = Math.floor((spots[i + 2] - oz - y * leanZ) / CELL) + GRID / 2; return gx < 1 || gz < 1 || gx >= GRID - 1 || gz >= GRID - 1 ? -1 : gz * GRID + gx; };
          k.points.forEach((s, i) => {
            if (!s.mesh.visible) { spots[i * 3 + 1] = -1e4; return; }
            place(s.mesh, s.vertex, v); spots[i * 3] = v.x; spots[i * 3 + 1] = v.y; spots[i * 3 + 2] = v.z;
            const g = cell(i * 3, body.floor - v.y); if (g >= 0) tall[g] = Math.max(tall[g], v.y);
          });
          k.points.forEach((s, i) => {
            const y = spots[i * 3 + 1]; if (y < -1e3) return;
            const g = cell(i * 3, body.floor - y); if (g < 0 || y < tall[g] - .05) return;
            for (const o of [-1, 1, -GRID, GRID]) if (tall[g + o] > y + .32) return; // under the brim, the chin, an arm
            open.push(i);
          });
          for (; due > 0 && open.length; due--) {
            const i = open[Math.floor(Math.random() * open.length)], s = k.points[i], x = spots[i * 3], y = spots[i * 3 + 1], z = spots[i * 3 + 2];
            facing(s, v); if (n.y < .05 || to.topAt(x, z) > y + .25) continue;
            burst(x, y, z, s.hard, body);
          }
          if (body.gun) for (let i = rain * 110 * Math.min(1, body.gun[0].distanceTo(body.gun[1])) * dt; i > Math.random(); i--) { // the gun is long and hard and always in the open
            const [from, tip] = body.gun, t = Math.random(), x = from.x + (tip.x - from.x) * t, y = from.y + (tip.y - from.y) * t + .025, z = from.z + (tip.z - from.z) * t;
            if (to.topAt(x, z) <= y + .25) { n.set(0, 1, 0); burst(x, y, z, 1, body); }
          }
        } else for (; due > 0; due--) { // the others: the highest of a few
          let best: Surface | null = null, top = -1e3;
          for (let t = 0; t < 5; t++) { const s = k.points[Math.floor(Math.random() * k.points.length)]; if (!s.mesh.visible) continue; place(s.mesh, s.vertex, v); if (v.y > top) { top = v.y; best = s; b.copy(v); c.copy(v); } }
          if (!best) break;
          facing(best, c); if (n.y > .1 && to.topAt(c.x, c.z) <= c.y + .25) burst(c.x, c.y, c.z, best.hard, body);
        }
        // It runs off at the low edges, and goes on for a while after the rain or under a roof.
        k.drip += dt * (wetThrough * (4 + 14 * rain) * (body.own ? 1 : .5) + (body.soaked || 0) * 40);
        for (; k.drip > 1; k.drip--) {
          const s = k.edges[Math.floor(Math.random() * k.edges.length)]; if (!s?.mesh.visible) continue;
          place(s.mesh, s.vertex, v);
          if (v.y > body.floor + .12) to.drop(v.x, v.y - .01, v.z, body.vx * .9, -.1, body.vz * .9, any(.0011, .0017), .75, BEAD, body.floor);
        }
      }
    },
    /** Someone lands, rolls or falls there. */
    fall(x: number, z: number, floor: number, size: number, vx = 0, vz = 0) {
      const w = water(x, z, floor); if (!w) return;
      ring(x, z, floor, size, vx, vz, w); to.press(x, z, x + vx * .03, z + vz * .03, .16 + .14 * size, .03 * size * Math.max(w.pool, .25 * w.film), .9);
    },
  };
}
