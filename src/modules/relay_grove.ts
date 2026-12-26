import type * as Three from "three";

export const RELAY_RADIUS = 3.5;
const TAU = Math.PI * 2;
const ROOTS = 10;
const STEPS = 24;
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
    geometry.boundingSphere = new T.Sphere(new T.Vector3(0, 2, 0), 8);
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
      height: 3.45 + .78 * Math.sin(i * 3.71 + .8), phase: i * 2.39996 };
  });
  const stride = (ROWS + 1) * 2;
  const sheets = [0, 1].map(sheet => {
    const texture = loader.load(`../assets/textures/relay-arc-${sheet}.webp`);
    texture.colorSpace = T.SRGBColorSpace;
    const indices: number[] = [];
    const uv = new T.BufferAttribute(new Float32Array(ROOTS / 2 * stride * 2), 2);
    for (let slot = 0; slot < ROOTS / 2; slot++) {
      const tile = (slot + sheet) % 4;
      const flip = slot === 4 ? -1 : 1;
      for (let row = 0; row <= ROWS; row++) {
        const h = row / ROWS;
        const half = .15 + .345 * Math.min(1, h * 1.95);
        const v = ((tile < 2 ? 1 : 0) + .032 + .96 * h) * .5;
        const j = slot * stride + 2 * row;
        uv.setXY(j, ((tile & 1) + .5 - flip * half) * .5, v);
        uv.setXY(j + 1, ((tile & 1) + .5 + flip * half) * .5, v);
        if (row < ROWS) indices.push(j,j+1,j+2, j+2,j+1,j+3);
      }
    }
    const b = batch("Relay forks " + sheet, uv.count, indices, texture);
    b.geometry.setAttribute("uv", uv);
    return b;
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
  const ring = batch("Relay ground arcs", segments * widths.length, indices, null);
  let time = 0, nextTick = 0;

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
    const gain = 1 + charge * .52 + Math.max(0, (charge - .9) * 5);
    const r = contested ? 2.5 : .66, g = contested ? 1.04 : 1.42, b = contested ? .115 : 3.4;
    for (let i = 0; i < ROOTS; i++) {
      if (far && i % 2) continue;
      const a = anchors[i], sheet = sheets[i % 2];
      const j = (i >> 1) * stride;
      const range = Math.hypot(eye.x - a.x, eye.z - a.z);
      const fade = Math.min(1, Math.max(0, (range - 1.15) / 2.6));
      const wave = time * 7 + a.phase;
      const pulse = .84 + .11 * Math.sin(wave) + .05 * Math.sin(wave * 2.41);
      const power = gain * pulse * fade * (.45 + .55 * Math.min(1, dist / 6)) * (i % 2 ? 1.42 : 1);
      const height = a.height * (.97 + .03 * Math.sin(wave * .38) + .09 * charge);
      for (let row = 0; row <= ROWS; row++) {
        const h = row / ROWS;
        const width = height * (.15 + .345 * Math.min(1, h * 1.95)) * .82;
        const sway = h * (.12 * Math.sin(wave + h * 5) + .035 * Math.sin(3 * wave - h * 13));
        const y = height * h - .029;
        const k = j + 2 * row;
        sheet.position.setXYZ(k, a.x + rx * (sway - width), y, a.z + rz * (sway - width));
        sheet.position.setXYZ(k+1, a.x + rx * (sway + width), y, a.z + rz * (sway + width));
        const intensity = power * (1 + .18 * Math.sin(wave * 2 - h * 9));
        sheet.color.setXYZ(k, r * intensity, g * intensity, b * intensity);
        sheet.color.setXYZ(k+1, r * intensity, g * intensity, b * intensity);
      }
    }
    for (const sheet of sheets) if (sheet.mesh.visible) {
      sheet.position.needsUpdate = sheet.color.needsUpdate = true;
    }
    if (time < nextTick) return;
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
    ring.position.needsUpdate = ring.color.needsUpdate = true;
  }
  return { root, update };
}
