// How the grid puts a body into the world: a line of light comes down, a scan line climbs from the
// ground drawing the body in wire, then it flashes and the wire has become the real thing. The same
// order as the city's own reveal at the start of the intro. No lights; about six draws while it runs.

const LINE = 0x35e6ff, HOT = 0xe9fdff;
/** Seconds from the strike to the flash that makes it solid, and to the last of the wire. */
export const TRON_SOLID_AT = 1.5, TRON_DONE_AT = 2.5;
const SKY = 60;

export function createTronSpawn(THREE: any, actor: any, height: number) {
  const { clamp, smoothstep } = THREE.MathUtils;
  // Drawn over daylight haze, where added light only bleaches: these cover what is behind them.
  const paint = (color: number, extra = {}) => new THREE.MeshBasicMaterial({
    color, transparent: true, opacity: 0, depthWrite: false, toneMapped: false, fog: false, side: THREE.DoubleSide, ...extra,
  });
  const group = new THREE.Group();
  const scan = new THREE.Plane(new THREE.Vector3(0, -1, 0), 0); // keeps the wire below the scan line
  const wire = paint(LINE, { wireframe: true, clippingPlanes: [scan] });
  const shells: any[] = [], parts: { mesh: any; shown: boolean }[] = [];
  actor.traverse((o: any) => {
    if (o.isMesh) parts.push({ mesh: o, shown: o.visible });
    if (o.isSkinnedMesh) shells.push(o);
  });
  const wires = shells.map(body => {
    const shell = new THREE.SkinnedMesh(body.geometry, wire);
    shell.bind(body.skeleton, body.bindMatrix);
    shell.bindMode = body.bindMode;
    shell.frustumCulled = false;
    shell.renderOrder = 20;
    shell.visible = false;
    body.parent.add(shell);
    return shell;
  });
  const sheath = paint(LINE), core = paint(HOT), ringMat = paint(HOT), floorMat = paint(LINE);
  const cylinder = new THREE.CylinderGeometry(1, 1, SKY, 14, 1, true).translate(0, SKY / 2, 0);
  const column = new THREE.Mesh(cylinder, sheath), heart = new THREE.Mesh(cylinder, core);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.25, .035, 6, 40).rotateX(Math.PI / 2), ringMat);
  // The square the grid marks on the road, then the wave that leaves it.
  const square = new THREE.Mesh(new THREE.RingGeometry(1.7, 1.86, 4, 1, Math.PI / 4).rotateX(-Math.PI / 2), floorMat);
  const wave = new THREE.Mesh(new THREE.RingGeometry(.96, 1, 64).rotateX(-Math.PI / 2), paint(LINE));
  for (const m of [column, heart, ring, square, wave]) { m.frustumCulled = false; group.add(m); }
  group.visible = false;

  let real = true;
  function showBody(on: boolean) {
    if (on !== real) for (const part of parts) {
      if (!on) part.shown = part.mesh.visible;
      part.mesh.visible = on && part.shown;
    }
    real = on;
  }

  /** `t` = seconds since the strike; before it there is nothing there at all. */
  function set(t: number) {
    showBody(t >= TRON_SOLID_AT);
    const running = t >= 0 && t < TRON_DONE_AT;
    group.visible = running;
    for (const shell of wires) shell.visible = running;
    if (!running) return;
    actor.updateMatrixWorld(true);
    group.position.set(actor.position.x, 0, actor.position.z);
    const fall = clamp(t / .18, 0, 1), climb = smoothstep(t, .15, TRON_SOLID_AT - .1), solid = t >= TRON_SOLID_AT;
    const after = Math.max(0, t - TRON_SOLID_AT), flash = solid ? Math.exp(-after * 7) : 0;
    const line = climb * (height + .3);
    scan.constant = solid ? 1e4 : line;
    wire.opacity = solid ? .8 * Math.max(0, 1 - after / .9) : .75;
    wire.color.setHex(LINE).lerp(new THREE.Color(HOT), flash);
    // The column drops from the sky, stands as a thread while the body is drawn, and is spent in the flash.
    const width = solid ? 1 + 5 * flash : 1 + 1.6 * Math.exp(-t * 6);
    column.position.y = heart.position.y = SKY * (1 - fall);
    column.scale.set(.2 * width, 1, .2 * width); heart.scale.set(.065 * width, 1, .065 * width);
    sheath.opacity = solid ? .75 * flash : .5; core.opacity = solid ? flash : .95;
    ring.position.y = line; ringMat.opacity = solid ? 0 : .95 * fall;
    ring.scale.setScalar(.85 + .15 * Math.sin(climb * Math.PI));
    square.scale.setScalar(.4 + .6 * smoothstep(t, 0, .3)); square.position.y = .06;
    floorMat.opacity = solid ? .9 * Math.max(0, 1 - after / .8) : .9 * fall;
    wave.position.y = .07; wave.scale.setScalar(1.5 + 9 * (1 - Math.exp(-after * 4)));
    wave.material.opacity = solid ? .9 * Math.max(0, 1 - after / .8) : 0;
  }

  /** Links its shaders ahead of time: everything is drawn once, invisibly. */
  function warm() {
    set(.5);
    for (const m of [wire, sheath, core, ringMat, floorMat, wave.material]) m.opacity = 0;
  }
  /** Done or cut short: only the real body is left. */
  function hide() {
    showBody(true);
    group.visible = false;
    for (const shell of wires) shell.visible = false;
  }
  return { group, set, warm, hide };
}
