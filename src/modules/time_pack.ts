// The device on the player's back that slows time (the ability on G). It is the player's gauge:
// dark until the ability is earned, ten lit bars when it is charged, bars falling while time is
// slow, then it goes dead, restarts, and the bars climb back as it recharges.
//
// `createPackGauge` is only the behaviour (what is lit, and when), with no three.js in it.
// `createTimePack` is the model. Everything is in the rig's bind space, on top of the receiver
// from player-pack.glb (build-player-pack.py): +Z is the way the player faces, so the bars look towards -Z.
// Without that file a plain housing stands in. A few small draws, no lights: the bars are unlit colours above 1, which bloom picks up.

export const PACK_BARS = 10;
/** Dead, then waking, when it restarts. */
const DEAD = .55, WAKE = .55;
/** The first time it lights up it takes a moment longer. */
const FIRST_WAKE = .9;
/** The cord: seconds the hand pulls it for, seconds until the hand lets go, and how fast it runs back in.
 *  The hand is animated to these: PULL and FREE in src/scripts/animate-slow-reach.py. */
const CORD_PULL = .2, CORD_FREE = 14 / 60, CORD_BACK = 9;
/** How fast the bars may climb, in full gauges a second, so a refill is seen happening. */
const CLIMB = .9;

export type PackState = {
  /** The ability has been earned. */
  on: boolean;
  /** 0..1 of the slow time left while this player's own device is running, else 0. */
  running: number;
  /** 0..1, how far it has recharged. */
  charge: number;
};
export type PackEvent = "light" | "dead" | "wake" | "full";

export function createPackGauge() {
  let level = 0;                 // what the bars show, 0..1
  let mode: "off" | "wake" | "run" | "dead" | "charge" | "full" = "off";
  let t = 0, clock = 0, flash = 0, pulled = 0, sinceFired = 99, wakeFor = WAKE;
  const bars = new Float32Array(PACK_BARS); // brightness of each, bottom first
  const go = (next: typeof mode) => { mode = next; t = 0; };

  return {
    bars,
    get mode() { return mode; },
    get level() { return level; },
    /** 0..1: a burst over the whole gauge, on firing and on being ready. */
    get flash() { return flash; },
    /** How far the cord on the strap is pulled out, 0..1. */
    get cord() { return pulled; },
    /** Seconds in the current mode. */
    get time() { return t; },
    /** Real seconds, once a frame. Returns what just happened, for the sound. */
    update(dt: number, state: PackState): PackEvent | null {
      let event: PackEvent | null = null;
      t += dt; clock += dt; sinceFired += dt;
      flash = Math.max(0, flash - dt * 2.2);

      if (!state.on) { if (mode !== "off") go("off"); level = 0; }
      else if (state.running > 0) {
        if (mode !== "run") { go("run"); flash = 1; sinceFired = 0; }
        level = Math.min(1, state.running);
      } else if (mode === "run") { go("dead"); level = 0; event = "dead"; }
      else if (mode === "off") { go("wake"); wakeFor = FIRST_WAKE; event = "light"; }
      else if (mode === "dead" && t >= DEAD) { go("wake"); wakeFor = WAKE; event = "wake"; }
      else if (mode === "wake" && t >= wakeFor) go("charge");
      else if (mode === "charge" || mode === "full") {
        level = Math.min(state.charge, level + dt * CLIMB);
        if (mode === "charge" && level >= 1) { go("full"); flash = 1; event = "full"; }
        else if (mode === "full" && level < 1) go("charge");
      }

      const k = Math.min(1, sinceFired / CORD_PULL);
      pulled = sinceFired < CORD_FREE ? k * k * (3 - 2 * k) : Math.exp(-CORD_BACK * (sinceFired - CORD_FREE));
      if (pulled < .002) pulled = 0;

      const lit = level * PACK_BARS;
      for (let i = 0; i < PACK_BARS; i++) {
        const part = Math.max(0, Math.min(1, lit - i)); // the top bar dims before it goes
        let b = 0;
        if (mode === "run") b = part * 1.15;
        else if (mode === "full") b = .9 + .1 * Math.sin(clock * 2.4 - i * .35);
        else if (mode === "charge") {
          // Whole bars only, and the one being filled blinks.
          b = part >= 1 ? .8 : part > 0 || i === Math.floor(lit) ? .12 + .4 * (Math.sin(clock * 7) > 0 ? 1 : 0) : 0;
        } else if (mode === "wake") {
          // A stutter through every bar, then one line running up the stack.
          const k = t / wakeFor;
          if (k < .4) b = Math.sin(t * 61) * Math.sin(t * 37 + 1) > .1 ? .35 : 0;
          else { const d = (k - .4) / .6 * (PACK_BARS + 1) - i; b = d > 0 && d < 2.2 ? 1 - d / 2.2 : 0; }
        }
        bars[i] = b;
      }
      return event;
    },
  };
}

// Rig space. The receiver's face is at z -.16; the gauge stands proud of it.
const FACE = -.176, WIDE = .112, PITCH = .0172, BASE = 1.262;

export function createTimePack(THREE: typeof import("three"), mergeGeometries: (g: any[]) => any, model: { shell: any; grip: any } | null = null) {
  const group = new THREE.Group();
  group.name = "Time pack";
  const gauge = createPackGauge();

  const box = (x: number, y: number, z: number, w: number, h: number, d: number, hex: number, tilt = 0) => {
    const g = new THREE.BoxGeometry(w, h, d);
    if (tilt) g.rotateX(tilt);
    g.translate(x, y, z);
    const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
    g.setAttribute("color", new THREE.BufferAttribute(a, 3));
    return g;
  };
  const INK = 0x10171b, HULL = 0x215253, BRASS = 0xce8a37, STEEL = 0x88969c;
  const top = BASE + PITCH * PACK_BARS, mid = (BASE + top) / 2 - PITCH / 2, tall = top - BASE;

  // The housing: a dark well for the bars, between two painted rails.
  const parts = [box(0, mid, FACE + .004, WIDE + .03, tall + .022, .012, INK)];
  for (const s of [-1, 1]) {
    parts.push(box(s * (WIDE / 2 + .013), mid, FACE - .002, .015, tall + .03, .03, HULL));
    parts.push(box(s * (WIDE / 2 + .013), top + .001, FACE - .018, .009, .012, .004, BRASS));
    parts.push(box(s * (WIDE / 2 + .013), BASE - .016, FACE - .018, .009, .012, .004, BRASS));
  }
  parts.push(box(0, top + .001, FACE - .002, WIDE + .014, .01, .028, HULL), box(0, BASE - .019, FACE - .002, WIDE + .014, .01, .028, HULL));
  // The reel on the left shoulder strap that the cord runs into.
  parts.push(box(.112, 1.526, -.108, .038, .02, .028, HULL, -.5), box(.112, 1.541, -.096, .02, .014, .014, STEEL, -.5));
  const painted = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .55, metalness: .35 });
  painted.name = "Time pack housing";
  const housing = new THREE.Mesh(mergeGeometries(parts), painted);

  // The grip on the shoulder strap, pulled forward over the shoulder on its cord. It sits where a hand
  // reaching over the same shoulder really lands, and the hand is animated onto it: GRIP and PULLED in
  // src/scripts/animate-slow-reach.py are the same numbers.
  const GRIP = new THREE.Vector3(.118, 1.556, -.088), PULLED = new THREE.Vector3(.15, 1.54, .075), REEL = new THREE.Vector3(.112, 1.541, -.096);
  const grip = new THREE.Mesh(mergeGeometries([
    box(0, 0, 0, .085, .02, .02, BRASS), box(.046, 0, 0, .008, .026, .026, HULL), box(-.046, 0, 0, .008, .026, .026, HULL),
  ]), painted);
  const cord = new THREE.Mesh(box(0, 0, .5, .006, .006, 1, INK), painted);

  const BAR_VERTS = 24;
  const cells = new THREE.Mesh(
    mergeGeometries(Array.from({ length: PACK_BARS }, (_, i) => box(0, BASE + i * PITCH, FACE - .004, WIDE, PITCH * .68, .014, 0))),
    new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }));
  cells.material.name = "Time pack bars";
  const colour = cells.geometry.attributes.color;
  colour.setUsage(THREE.DynamicDrawUsage);

  if (model) {
    grip.geometry = new THREE.BufferGeometry(); // only its place is used: the modelled one rides on it
    grip.add(model.grip);
    group.add(model.shell);
  }
  for (const mesh of model ? [grip, cord, cells] : [housing, grip, cord, cells]) { mesh.frustumCulled = false; group.add(mesh); }
  group.traverse(part => { if (part instanceof THREE.Mesh && part !== cells) { part.receiveShadow = true; part.frustumCulled = false; } });

  // Amber when it is ready, hot while it runs, a deeper orange while it is still charging.
  const READY = [2.5, 1.42, .3], HOT = [2.1, 1.6, .85], LOW = [1.7, .5, .07], OFF = [.012, .017, .019];
  const AHEAD = new THREE.Vector3(0, 0, 1), along = new THREE.Vector3();
  const paint = () => {
    const from = gauge.mode === "run" ? HOT : gauge.mode === "charge" || gauge.mode === "wake" ? LOW : READY;
    for (let i = 0; i < PACK_BARS; i++) {
      const b = gauge.bars[i], f = b > 0 ? gauge.flash * .5 : 0;
      for (let v = i * BAR_VERTS; v < (i + 1) * BAR_VERTS; v++)
        colour.setXYZ(v, OFF[0] + from[0] * b + HOT[0] * f, OFF[1] + from[1] * b + HOT[1] * f, OFF[2] + from[2] * b + HOT[2] * f);
    }
    colour.needsUpdate = true;
  };
  const place = () => {
    grip.position.lerpVectors(GRIP, PULLED, gauge.cord);
    cord.visible = gauge.cord > 0;
    cord.position.copy(REEL);
    cord.scale.z = Math.max(.001, grip.position.distanceTo(REEL));
    cord.quaternion.setFromUnitVectors(AHEAD, along.subVectors(grip.position, REEL).normalize());
  };
  paint(); place();

  return {
    group, gauge, grip,
    update(dt: number, state: PackState) {
      const event = gauge.update(dt, state);
      if (state.on || event || gauge.time < .1) { paint(); place(); }
      return event;
    },
  };
}
export type TimePack = ReturnType<typeof createTimePack>;
