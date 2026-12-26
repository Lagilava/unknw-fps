import type * as Three from "three";

export const RELAY_RADIUS = 3.5;
const TAU = Math.PI * 2;
const ROOTS = 10;
const STEPS = 20;
const ROWS = 10;

// Two atlas batches + one ground ribbon. No transparent sorting per fork,
// shader patches, scene lights, reflection buffers or runtime texture work.
export function createRelayGrove(T: typeof Three, lite: boolean) {
  const root = new T.Group();
  root.name = "Relay lightning";
  const eye = new T.Vector3();
  const right = new T.Vector3();
  const loader = new T.TextureLoader();
  function batch(name: string, count: number, indices: number[], map: Three.Texture | null) {
    const geometry = new T.BufferGeometry();
    const position = new T.BufferAttribute(new Float32Array(count * 3), 3).setUsage(T.DynamicDrawUsage);
    const color = new T.BufferAttribute(new Float32Array(count * 3), 3).setUsage(T.DynamicDrawUsage);
    geometry.setIndex(indices);
    geometry.setAttribute("position", position);
    geometry.setAttribute("color", color);
    geometry.boundingSphere = new T.Sphere(new T.Vector3(0, 3, 0), 9);
    const material = new T.MeshBasicMaterial({
      map, vertexColors: true, transparent: true, depthWrite: false, side: T.DoubleSide,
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
      height: [3.7, 1.45, 2.8, 1.9, 4.2, 2.3, 1.5, 3.6, 1.75, 2.85][i], phase: i * 2.39996, cycle: -1, period: 1.55 + .19 * (i % 6) };
  });
  const stride = (ROWS + 1) * 2;
  const sheets = [0, 1].map(sheet => {
    const texture = loader.load(`../assets/textures/relay-arc-${sheet}.webp`);
    texture.colorSpace = T.SRGBColorSpace;
    const indices: number[] = [];
    const uv = new T.BufferAttribute(new Float32Array(ROOTS / 2 * stride * 2), 2);
    // Retile only the fork that restrikes, while its brightness dips.
    uv.setUsage(T.DynamicDrawUsage);
    function retile(slot: number, cycle: number) {
      const tile = (slot + sheet + cycle * (slot % 2 ? 3 : 1)) % 4;
      const flip = ((cycle >> 1) + (slot === 4 ? 1 : 0)) % 2 ? -1 : 1;
      for (let row = 0; row <= ROWS; row++) {
        const h = row / ROWS;
        const half = .15 + .345 * Math.min(1, h * 1.95);
        const v = ((tile < 2 ? 1 : 0) + .032 + .96 * h) * .5;
        const j = slot * stride + 2 * row;
        uv.setXY(j, ((tile & 1) + .5 - flip * half) * .5, v);
        uv.setXY(j + 1, ((tile & 1) + .5 + flip * half) * .5, v);
      }
      uv.needsUpdate = true;
    }
    for (let slot = 0; slot < ROOTS / 2; slot++) {
      for (let row = 0; row < ROWS; row++) {
        const j = slot * stride + 2 * row;
        indices.push(j,j+1,j+2, j+2,j+1,j+3);
      }
    }
    const b = batch("Relay forks " + sheet, uv.count, indices, texture);
    b.geometry.setAttribute("uv", uv);
    return { ...b, retile };
  });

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
  const ring = batch("Relay ground arcs", base + ROOTS * perRoot, indices, null);
  let time = 0, nextTick = 0, lastCharge = 0, lingering = 0;

  function update(dt: number, camera: Three.Camera, charge: number, contested: boolean) {
    time += dt;
    camera.getWorldPosition(eye);
    eye.sub(root.position);
    const dist = Math.hypot(eye.x, eye.z);
    // Half the uprights at long range; the capture boundary stays complete.
    const far = dist > (lite ? 22 : 38);
    sheets[1].mesh.visible = !far && !!sheets[1].mesh.material.map?.image;
    sheets[0].mesh.visible = !!sheets[0].mesh.material.map?.image;
    right.setFromMatrixColumn(camera.matrixWorld, 0);
    right.y = 0; right.normalize();
    const rx = right.x, rz = right.z;
    // The last 5% of a live upload sweeps from ground to crown. No timer
    // delays the next wave or follows the player into the next relay.
    // Upload progress can stay parked when the player leaves the circle.
    lingering = charge > lastCharge ? .09 : Math.max(0, lingering - dt);
    lastCharge = charge;
    const surge = contested ? 0 : Math.max(0, (charge - .95) * 20) * Math.min(1, lingering / .075);
    const gain = 1 + charge * .48 + .35 * surge;
    const detail = dist < (lite ? 12 : 20);
    ring.geometry.setDrawRange(0, detail ? indices.length : stripCount);
    const r = contested ? 2.5 : .19, g = contested ? 1.04 : .94, b = contested ? .115 : 3.4;
    for (let i = 0; i < ROOTS; i++) {
      if (far && i % 2) continue;
      const a = anchors[i], sheet = sheets[i % 2];
      const j = (i >> 1) * stride;
      const age = time + (a.phase % a.period);
      const cycle = Math.floor(age / a.period);
      if (cycle !== a.cycle) {
        sheet.retile(i >> 1, cycle);
        a.cycle = cycle;
      }
      const since = age - cycle * a.period;
      const restrike = Math.min(1, .24 + 12 * Math.min(since, a.period - since));
      const range = Math.hypot(eye.x - a.x, eye.z - a.z);
      const fade = Math.min(1, Math.max(0, (range - 1.15) / 2.6));
      const wave = time * 7 + a.phase;
      const pulse = .84 + .11 * Math.sin(wave) + .05 * Math.sin(wave * 2.41);
      // Let the back of the circle read through the foreground forks.
      const nearSide = Math.max(0, (eye.x*a.x + eye.z*a.z) / (RELAY_RADIUS * Math.max(1, dist)));
      const power = gain * pulse * restrike * fade * (.65 + .35 * Math.min(1, dist / 6))
        * (1 - .73 * nearSide ** 4) * (i % 2 ? 1.23 : .92);
      const height = a.height * (.97 + .03 * Math.sin(wave * .38) + .09 * charge + .47 * surge);
      for (let row = 0; row <= ROWS; row++) {
        const h = row / ROWS;
        const width = height / (1 + .62 * surge) * (.15 + .345 * Math.min(1, h * 1.95)) * .67;
        const spread = 1 + h * h * height * (.052 + .032 * Math.sin(a.phase)) * (1 - surge);
        const sway = h * (.04 * Math.sin(wave + h * 5) + .035 * Math.sin(3 * wave - h * 13));
        const y = height * h - .029;
        const k = j + 2 * row;
        sheet.position.setXYZ(k, a.x * spread + rx * (sway - width), y, a.z * spread + rz * (sway - width));
        sheet.position.setXYZ(k+1, a.x * spread + rx * (sway + width), y, a.z * spread + rz * (sway + width));
        const front = Math.max(0, 1 - Math.abs(h - surge * 1.25) * 4);
        const intensity = power * (1 - .9 * h ** 4) * (1 + 2.1 * front * Math.min(1, surge * 8)) * (1 + .18 * Math.sin(wave * 2 - h * 9));
        sheet.color.setXYZ(k, r * intensity, g * intensity, b * intensity);
        sheet.color.setXYZ(k+1, r * intensity, g * intensity, b * intensity);
      }
    }
    for (const sheet of sheets) if (sheet.mesh.visible) {
      sheet.position.needsUpdate = sheet.color.needsUpdate = true;
    }
    if (time < nextTick && !surge) return;
    nextTick = time + (far ? .125 : lite ? .067 : .042);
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
      const hot = gain * Math.min(1, range * .65) * (.8 + .2 * Math.sin(time * 17 + a.phase));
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
