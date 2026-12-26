import type * as Three from "three";

export const RELAY_RADIUS = 3.5;
const TAU = Math.PI * 2;
const ROOTS = 10;
const STEPS = 10;

// Two reusable meshes, one for the discharges and one for the boundary.
export function createRelayGrove(T: typeof Three, lite: boolean) {
  const root = new T.Group();
  root.name = "Relay lightning";
  const eye = new T.Vector3();
  const right = new T.Vector3();

  function batch(name: string, count: number, indices: number[]) {
    const geometry = new T.BufferGeometry();
    const position = new T.BufferAttribute(new Float32Array(count * 3), 3).setUsage(T.DynamicDrawUsage);
    const color = new T.BufferAttribute(new Float32Array(count * 3), 3).setUsage(T.DynamicDrawUsage);
    geometry.setIndex(indices);
    geometry.setAttribute("position", position);
    geometry.setAttribute("color", color);
    geometry.boundingSphere = new T.Sphere(new T.Vector3(0, 3, 0), 9);
    const material = new T.MeshBasicMaterial({
      vertexColors: true, transparent: true, depthWrite: false, side: T.DoubleSide,
      blending: T.AdditiveBlending, toneMapped: false, fog: false,
    });
    material.forceSinglePass = true;
    const mesh = new T.Mesh(geometry, material);
    mesh.name = name;
    mesh.userData.noInstancing = true;
    mesh.renderOrder = 3;
    root.add(mesh);
    return { position, color, geometry, mesh };
  }
  const anchors = Array.from({length: ROOTS}, (_, i) => {
    const angle = i * TAU / ROOTS;
    return { x: Math.cos(angle) * RELAY_RADIUS, z: Math.sin(angle) * RELAY_RADIUS,
      phase: i * 2.39996, cycle: -1, period: .41 + .047 * (i % 6), heat: 0 };
  });

  // Each sector conducts between adjacent contacts. Subdivide the channel
  // only on a restrike, so it holds its shape during the return stroke.
  const steps = lite ? 16 : 32;
  const split = steps / 2;
  const twig = steps / 4;
  const stride = steps + split + twig + 3;
  const points = Array.from({length: ROOTS * stride}, () => new T.Vector3());
  const profile = [-1, -.13, 0, .13, 1];
  const arcIndices: number[] = [];
  for (let i = 0; i < points.length; i++) {
    if (i % stride === steps || i % stride === steps + split + 1 || i % stride === stride - 1) continue;
    for (let j = 0; j < profile.length - 1; j++) {
      const v = i * profile.length + j, w = v + profile.length;
      arcIndices.push(v,w,v+1,w,w+1,v+1);
    }
  }
  // A second index range reuses every other channel point at distance.
  const fullCount = arcIndices.length;
  for (let i = 0; i < ROOTS; i++) {
    for (let j = 0; j < steps; j += 2) {
      for (let k = 0; k < profile.length-1; k++) {
        const v = (i*stride+j)*profile.length+k, w = v+2*profile.length;
        arcIndices.push(v,w,v+1,w,w+1,v+1);
      }
    }
  }
  const arcs = batch("Relay discharges", points.length * profile.length, arcIndices);
  const tangent = new T.Vector3(), normal = new T.Vector3(), view = new T.Vector3();
  let seed = 1;
  function noise() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296 - .5;
  }
  function fracture(start: number, count: number, amplitude: number) {
    for (let half = count >> 1; half; half >>= 1) {
      for (let i = start + half; i < start + count; i += half * 2) {
        const p = points[i].lerpVectors(points[i-half], points[i+half], .5);
        p.x += noise() * amplitude;
        p.y = Math.max(.035, p.y + noise() * amplitude);
        p.z += noise() * amplitude;
      }
      amplitude *= .65;
    }
  }
  function strike(i: number, cycle: number) {
    seed = Math.imul(i + 1, 73856093) ^ Math.imul(cycle + 1, 19349663);
    const a = anchors[i], b = anchors[(i+1) % ROOTS];
    const start = i * stride, mid = start + split, fork = start + steps + 1;
    const peak = .63 + (noise() + .5) ** 1.6 * 1.85;
    points[start].set(a.x, 0, a.z);
    points[start + steps].set(b.x, 0, b.z);
    points[mid].lerpVectors(points[start], points[start+steps], .5 + noise() * .55)
      .multiplyScalar(1.06 + noise() * .11).y = peak;
    fracture(start, split, .87);
    fracture(mid, split, .87);
    points[fork].copy(points[mid + Math.round(noise() * split)]);
    const tip = points[fork+split].copy(points[fork]);
    tip.x += noise() * 1.65 + .08 * a.x;
    tip.y += .89 + noise() * 1.1;
    tip.z += noise() * 1.65 + .08 * a.z;
    fracture(fork, split, .48);
    const spur = fork + split + 1;
    points[spur].copy(points[start + (noise() < 0 ? twig : steps-twig)]);
    const end = points[spur+twig].copy(points[spur]);
    end.x += noise() * 1.3;
    end.z += noise() * 1.3;
    end.y += .34 + noise() * .58;
    fracture(spur, twig, .32);
  }

  // Thin jagged conductor, a soft spill on either side and hotter footpoints.
  const segments = ROOTS * STEPS;
  const widths = [-1, -.14, -.035, 0, .035, .14, 1];
  const powers = [0, .055, .32, 2.4, .32, .055, 0];
  const indices: number[] = [];
  const samples = Array.from({length: segments}, (_, i) => {
    const angle = i * TAU / segments;
    const foot = Math.pow(Math.max(0, Math.cos(angle * ROOTS)), 3);
    for (let k = 0; k < widths.length - 1; k++) {
      const a = i * widths.length + k, b = (i+1) % segments * widths.length + k;
      indices.push(a,b,a+1,b,b+1,a+1);
    }
    return { x: Math.cos(angle), z: Math.sin(angle), foot, angle };
  });
  // Reuse the ground batch for a soft pool of light and tiny
  // ballistic sparks. Draw only the original strip outside the detail range.
  const stripCount = indices.length;
  const base = segments * widths.length;
  const sparks = lite ? 1 : 4;
  const perRoot = 17 + sparks * 3;
  for (let i = 0; i < ROOTS; i++) {
    const v = base + i * perRoot;
    for (let j = 0; j < 8; j++) {
      const a = v + 1 + j, b = v + 1 + (j + 1) % 8;
      indices.push(v,a,b, a,b,a+8, b,b+8,a+8);
    }
    for (let j = v + 17; j < v + perRoot; j += 3) indices.push(j,j+1,j+2);
  }
  const ring = batch("Relay ground arcs", base + ROOTS * perRoot, indices);
  let lastContested = false;
  let time = 0, nextTick = 0, lastCharge = 0, lingering = 0;

  function update(dt: number, camera: Three.Camera, charge: number, contested: boolean) {
    time += dt;
    camera.getWorldPosition(eye);
    eye.sub(root.position);
    const dist = Math.hypot(eye.x, eye.z);
    const far = dist > (lite ? 22 : 38);
    right.setFromMatrixColumn(camera.matrixWorld, 0);
    right.y = 0; right.normalize();
    const rx = right.x, rz = right.z;
    // The last 5% of a live upload sweeps from ground to crown. No timer
    // delays the next wave or follows the player into the next relay.
    // Upload progress can stay parked when the player leaves the circle.
    lingering = charge > lastCharge ? .09 : Math.max(0, lingering - dt);
    lastCharge = charge;
    const surge = contested ? 0 : Math.max(0, (charge - .95) * 20) * Math.min(1, lingering / .075);
    if (time < nextTick && !surge && lastContested === contested) return;
    lastContested = contested;
    const gain = 1 + charge * .48 + .35 * surge;
    const detail = dist < (lite ? 12 : 20);
    arcs.geometry.setDrawRange(far ? fullCount : 0, far ? arcIndices.length-fullCount : fullCount);
    ring.geometry.setDrawRange(0, detail ? indices.length : stripCount);
    const r = contested ? 2.5 : .19, g = contested ? 1.04 : .94, b = contested ? .115 : 3.4;
    for (let i = 0; i < ROOTS; i++) {
      const a = anchors[i], bNext = anchors[(i+1) % ROOTS];
      const age = time / a.period + i * .618034;
      const cycle = Math.floor(age), t = age - cycle;
      if (a.cycle !== cycle) {
        strike(i, cycle);
        a.cycle = cycle;
      }
      // A brief strike, secondary pulse, then a dim thread that dies
      // before the next path forms. Adjacent sectors fire out of phase.
      const pulse = Math.min(1, t * 27, (1-t)*9) *
        (.065 + 1.3 * Math.exp(-6*t) + .46 * Math.max(0, 1-Math.abs(t-.34)*13));
      a.heat = pulse;
      const start = i * stride;
      const nearSide = Math.max(0, (eye.x*(a.x+bNext.x) + eye.z*(a.z+bNext.z)) /
        (2 * RELAY_RADIUS * Math.max(1, dist)));
      const power = gain * pulse * (1 - .75 * nearSide ** 4);
      for (let j = 0; j < (far ? steps+1 : stride); j += far ? 2 : 1) {
        const n = start + j, p = points[n];
        const branch = j > steps;
        const spur = j > steps + split + 1;
        const u = spur ? (j-steps-split-2)/twig : branch ? (j-steps-1)/split : j/steps;
        const taper = branch ? .85 * (1-u) : 1;
        tangent.subVectors(points[u === 1 ? n : n+1], points[u === 0 ? n : n-1]);
        view.subVectors(eye, p);
        normal.crossVectors(tangent, view).normalize();
        const fade = Math.min(1, Math.max(0, (view.length() - .85) / 2));
        const front = Math.max(0, 1 - Math.abs(p.y - surge * 2.9) * 2);
        const light = power * fade * taper * (1 + 2 * front * Math.min(1, surge * 8));
        const width = (.085 + .045*pulse) * (branch ? .65 : 1) * Math.max(1, dist / 17);
        for (let k = 0; k < profile.length; k++) {
          const v = n * profile.length + k, offset = profile[k] * width;
          arcs.position.setXYZ(v, p.x + normal.x*offset, p.y*(1 + surge*.85) + normal.y*offset, p.z + normal.z*offset);
          const core = k === 2;
          const intensity = light * (core ? 2.05 : k === 1 || k === 3 ? .15 : 0);
          arcs.color.setXYZ(v, intensity * (core ? r + .51 : r*.32), intensity * (core ? g + .45 : g*.56), intensity * b * 1.4);
        }
      }
    }
    arcs.position.needsUpdate = arcs.color.needsUpdate = true;
    nextTick = time + (far ? .08 : lite ? .04 : .022);
    for (let i = 0; i < segments; i++) {
      const a = samples[i];
      const jitter = (1 - a.foot) * (.036 * Math.sin(i * 13.97 + time * 28) + .026 * Math.sin(i * 9.7 - time * 17));
      const sweep = Math.pow(.5 + .5 * Math.cos(a.angle * 2 - time * 4), 10);
      const power = gain * (.55 + .42 * sweep + 1.5 * a.foot);
      for (let k = 0; k < widths.length; k++) {
        const radius = RELAY_RADIUS + jitter + widths[k] * (.19 + .22 * a.foot);
        const v = i * widths.length + k;
        const light = power * powers[k];
        ring.position.setXYZ(v, radius * a.x, 0, radius * a.z);
        ring.color.setXYZ(v, light * r * .27, light * g * .42, light * b);
      }
    }
    if (detail) for (let i = 0; i < ROOTS; i++) {
      const a = anchors[i], start = base + i * perRoot;
      const dx = eye.x - a.x, dz = eye.z - a.z;
      const range = Math.max(.01, Math.hypot(dx, dz));
      const hot = gain * Math.min(1, range * .65) * (.35 + a.heat + anchors[(i+ROOTS-1) % ROOTS].heat * .5);
      ring.position.setXYZ(start, a.x, 0, a.z);
      ring.color.setXYZ(start, hot*r, hot*g, hot*b);
      for (let j = 0; j < 8; j++) {
        const k = start + 1 + j;
        const x = Math.cos(j * TAU / 8), z = Math.sin(j * TAU / 8);
        ring.position.setXYZ(k, a.x + .14*x, 0, a.z + .14*z);
        ring.position.setXYZ(k+8, a.x + .46*x, 0, a.z + .46*z);
        ring.color.setXYZ(k, hot*r*.035, hot*g*.04, hot*b*.05);
      }
      for (let n = 0; n < sparks; n++) {
        const k = start + 17 + 3 * n;
        const seed = a.phase + n * 1.73;
        const t = (time * (1.4 + n * .29) + seed) % 1;
        const angle = seed * 3.11 + Math.floor(time * (1.4 + n * .29) + seed) * 2.4;
        const vx = Math.cos(angle) * .5, vz = Math.sin(angle) * .5;
        const x = a.x + vx*t, z = a.z + vz*t;
        const y = t * (1-t) * (.54 + .12*n + surge);
        const light = hot * (1-t);
        ring.position.setXYZ(k, x-rx*.012, y, z-rz*.012);
        ring.position.setXYZ(k+1, x+rx*.012, y, z+rz*.012);
        ring.position.setXYZ(k+2, x-vx*.12, Math.max(0, y-.07*(1-2*t)), z-vz*.12);
        ring.color.setXYZ(k, light*r, light*g, light*b);
        ring.color.setXYZ(k+1, light*r, light*g, light*b);
      }
    }
    ring.position.needsUpdate = ring.color.needsUpdate = true;
  }
  return { root, update };
}
