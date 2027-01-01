// The things on the map a player can use: gas bottles to shoot, the crane's load to drop, generators to overload, hydrants to
// burst, drinks to buy and footballs to kick. This file is the rules: where everything stands, what state it is in, what can be
// done to it. It knows no three.js, so the test runs it in Node. map_object_props.ts draws it; the game carries out what `on` reports.
// Co-op: whoever sets a thing off tells the others, everybody plays it, and only the host hurts enemies with it.

export type ThingKind = "gas" | "crane" | "generator" | "hydrant" | "vending" | "ball" | "switch";
export interface Thing {
  id: number; kind: ThingKind;
  /** Its model is ours. The rest already stand on the map: the site's generators, the street's hydrants. */
  own: boolean;
  x: number; y: number; z: number; ry: number;
  /** ready -> on (running, falling, spraying) -> rest (cooling down) -> ready. Gas bottles stay spent until the next wave. */
  state: "ready" | "on" | "rest" | "spent";
  /** Seconds in this state. */
  t: number;
  /** Seconds until a neighbour's blast sets these bottles off; negative: not lit. */
  fuse: number;
  /** Who set it off. */
  by: string | null;
  stock: number;
  /** Generators and hydrants: it has been started and stays on until somebody throws the main switch. */
  done: boolean;
  /** Hydrants: how far the valve is open, 0 to 1. Turned by hand, or by itself once a bullet has cracked it (`leak`). */
  valve: number; leak: boolean;
  vx: number; vy: number; vz: number;
  /** A ball that was just kicked hard hits once per kick. */
  live: number;
  spinX: number; spinZ: number;
}
export type ThingEvent =
  | { type: "blast"; thing: Thing }
  | { type: "drop" | "land" | "winch"; thing: Thing }
  | { type: "overload" | "arc" | "calm"; thing: Thing }
  | { type: "burst" | "shut"; thing: Thing }
  | { type: "thrown"; thing: Thing }
  | { type: "bounce"; thing: Thing; speed: number };

export const GAS = { reach: 6.2, playerReach: 4.6, damage: 170, share: .45, playerDamage: 42, chain: 7 };
export const CRANE = { x: 8.03, z: 26.7, hang: 10.18, reach: 3.1, fall: 1.44, down: 1.6, winch: 9, rest: 32, damage: 420, share: .9, playerDamage: 60 };
export const GENERATOR = { reach: 7.5, seconds: 6, every: .5, targets: 3, damage: 26, share: .05, rest: 34 };
/** `turn`: seconds at the valve until it is fully open. `left`: the pressure that stays once the first rush is over. */
export const HYDRANT = { reach: 5.2, seconds: 10, push: 6.4, rest: 26, turn: 2, left: .2 };
/** Wet through: how long it lasts, how many times harder a shock hits, and how far it jumps from one wet body to the next. */
export const SOAK = { seconds: 14, shock: 3.5, jump: 5.5, most: 7 };
/** The main switch, once every generator runs and the ground is wet. grid_storm.ts is what happens then. */
export const SWITCH = { rest: 20 };
/** Weather that wets the ground by itself (0 to 1). */
export const RAIN_ENOUGH = .3;
export const VENDING = { cost: 80, heal: 50, stock: 3 };
export const BALL = { radius: .15, gravity: 9.8, bounce: .62, hard: 9, damage: 45, share: .08 };

const S = Math.PI / 2;
/** [kind, x, y, z, turn, own model]. Water and electricity belong together: every generator has a standpipe close by. Trolleys stand against something, so nobody's way through is narrower than it was. */
const PLACES: Array<[ThingKind, number, number, number, number, true?]> = [
  // The building site, north to south.
  ["gas", -12.6, 0, -18.6, -S], ["gas", 12.6, 0, -15.6, S], ["gas", -25.3, 0, -6, S], ["gas", 25.3, 0, -9, -S],
  ["gas", -15.4, 0, 42.6, S], ["gas", 15.4, 0, 40.8, -S], ["gas", -11.4, 0, 69.5, S], ["gas", 11.4, 0, 63.5, -S], ["gas", -23.4, 0, 87, S], ["gas", 23.4, 0, 92, -S],
  ["crane", 16, 0, 32, .98],
  ["generator", -41, 0, -28, 0], ["generator", 39, 0, 46, 0], ["generator", 34, 0, 106, 0],
  ["hydrant", -36, 0, -31.2, 0, true], ["hydrant", 46.4, 0, 43, -S, true], ["hydrant", 39.2, 0, 109.2, 0, true],
  ["vending", 18, 0, 44.42, 0], ["vending", -24.42, 0, 64, -S],
  ["ball", 5.6, .15, 33.2, 0],
  // In front of the crane, so whoever throws it looks straight at where the lightning will strike.
  ["switch", 0, 0, 13.6, 0, true],
  // The street.
  ["gas", -1.75, 0, 137, S], ["gas", 33.6, .12, 150.6, -S], ["gas", -33.6, .12, 184, S], ["gas", 12.75, 0, 204, -S],
  ["hydrant", -33.3, .12, 158, 0], ["hydrant", 33.3, .12, 158, 0], ["hydrant", -33.3, .12, 196, 0], ["hydrant", 33.3, .12, 196, 0],
  ["vending", -43.48, .12, 148.3, S], ["vending", 43.48, .12, 180, -S],
  ["ball", 9.5, .21, 182, 0],
];
/** Half width, height and half depth of what a bullet can set off. */
const SHOOTABLE: Partial<Record<ThingKind, [number, number, number]>> = { gas: [.36, 1.55, .36], hydrant: [.24, .95, .24], ball: [.2, .2, .2] };
const NEAR: Record<ThingKind, number> = { gas: 0, crane: 2, generator: 2.7, hydrant: 1.9, vending: 1.9, ball: 0, switch: 2.3 };

export interface ThingWorld {
  on(event: ThingEvent): void;
  /** Is there something solid here, between these two heights? */
  solid(x: number, z: number, radius: number, low: number, high: number): boolean;
}

export interface Shock<T> { body: T; wet: boolean; /** Who it jumped from; null: straight from the generator. */ from: T | null }
/** Whom one crack of the generator reaches: the nearest few, wet or dry, and from every wet one on to the wet ones near it. */
export function shockChain<T extends { x: number; z: number; wet: boolean }>(at: { x: number; z: number }, bodies: T[]): Shock<T>[] {
  const far = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
  const near = bodies.filter(b => far(b, at) <= GENERATOR.reach).sort((a, b) => far(a, at) - far(b, at));
  // A wet one within reach is always found, however many dry ones stand in front.
  const first = [...near.filter(b => b.wet), ...near.filter(b => !b.wet)].slice(0, GENERATOR.targets);
  const out: Shock<T>[] = first.map(body => ({ body, wet: body.wet, from: null })), hit = new Set(first);
  for (let i = 0; i < out.length && out.length < SOAK.most; i++) {
    const from = out[i].body;
    if (!from.wet) continue;
    for (const body of bodies.filter(b => b.wet && !hit.has(b) && far(b, from) <= SOAK.jump).sort((a, b) => far(a, from) - far(b, from))) {
      if (out.length >= SOAK.most) break;
      hit.add(body); out.push({ body, wet: true, from });
    }
  }
  return out;
}

export function createMapObjects(world: ThingWorld) {
  const make = ([kind, x, y, z, ry, own]: typeof PLACES[number], id: number): Thing => ({
    id, kind, own: !!own, x, y, z, ry, state: "ready", t: 0, fuse: -1, by: null, stock: VENDING.stock, done: false, valve: 0, leak: false, vx: 0, vy: 0, vz: 0, live: 0, spinX: 0, spinZ: 0 });
  const things = PLACES.map(make), of = (kind: ThingKind) => things.filter(t => t.kind === kind);
  const gas = of("gas"), balls = of("ball"), generators = of("generator"), hydrants = of("hydrant"), main = of("switch")[0];
  const turned = new Set<Thing>();
  const go = (thing: Thing, state: Thing["state"]) => { thing.state = state; thing.t = 0; };
  const floorAt = (x: number, z: number) => z > 122 && Math.abs(x) > 32 ? .12 : 0;

  /** How far the way to the main switch has come, and where it goes on from here. */
  function chain(raining: boolean, x = 0, z = 0) {
    const nearest = (list: Thing[]) => list.filter(t => !t.done).sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z))[0] ?? null;
    const running = generators.filter(t => t.done).length, open = hydrants.filter(t => t.done).length;
    const wet = raining || open === hydrants.length, live = running === generators.length && wet && main.state === "ready";
    // It leads you on from the first generator, never before. Rain does the hydrants' work.
    const next = !running || main.state !== "ready" ? null : nearest(generators) ?? (wet ? main : nearest(hydrants));
    return { running, generators: generators.length, open, hydrants: hydrants.length, wet, live, next };
  }

  /** Set a thing off. False if it is already running, resting or used up. `sure`: another player already did, so no asking. */
  function trigger(id: number, by: string | null, raining = false, sure = false) {
    const thing = things[id];
    if (sure && (thing?.kind === "generator" || thing?.kind === "hydrant")) thing.done = true;
    if (thing?.kind === "switch" && !sure && !chain(raining).live) return false;
    if (!thing || thing.state !== "ready" || thing.kind === "vending" || thing.kind === "ball") return false;
    thing.by = by; thing.fuse = -1;
    if (thing.kind === "gas") {
      go(thing, "spent");
      world.on({ type: "blast", thing });
      // The next trolley catches it a moment later, the nearer the sooner.
      for (const other of gas) {
        const far = Math.hypot(other.x - thing.x, other.z - thing.z);
        if (other.state === "ready" && other.fuse < 0 && far < GAS.chain) { other.fuse = .16 + far * .03; other.by = by; }
      }
      return true;
    }
    if (thing.kind === "switch") {
      go(thing, "on"); world.on({ type: "thrown", thing });
      return true;
    }
    thing.done = true; thing.valve = 0; thing.leak = false;
    go(thing, "on");
    world.on({ type: thing.kind === "crane" ? "drop" : thing.kind === "generator" ? "overload" : "burst", thing });
    return true;
  }

  function stepBall(b: Thing, dt: number) {
    b.live = Math.max(0, b.live - dt);
    const floor = floorAt(b.x, b.z) + BALL.radius;
    if (b.y <= floor + .002 && Math.abs(b.vy) < .5 && Math.hypot(b.vx, b.vz) < .08) { b.vx = b.vy = b.vz = 0; b.y = floor; return; }
    // Small steps, or a hard shot goes through a thin wall.
    const steps = Math.max(1, Math.ceil(Math.hypot(b.vx, b.vz) * dt / .12)), h = dt / steps;
    for (let i = 0; i < steps; i++) {
      const low = Math.max(.02, b.y - BALL.radius * .6), high = b.y + BALL.radius * .6;
      const nx = b.x + b.vx * h, nz = b.z + b.vz * h;
      // Started inside something (a trolley put back on top of it): let it roll out.
      const stuck = world.solid(b.x, b.z, BALL.radius, low, high);
      if (!stuck && world.solid(nx, b.z, BALL.radius, low, high)) { knock(b, Math.abs(b.vx)); b.vx *= -BALL.bounce; } else b.x = nx;
      if (!stuck && world.solid(b.x, nz, BALL.radius, low, high)) { knock(b, Math.abs(b.vz)); b.vz *= -BALL.bounce; } else b.z = nz;
      b.vy -= BALL.gravity * h; b.y += b.vy * h;
      const ground = floorAt(b.x, b.z) + BALL.radius;
      if (b.y < ground) {
        b.y = ground;
        if (b.vy < -1.1) { knock(b, -b.vy); b.vy *= -BALL.bounce; } else b.vy = 0;
      }
    }
    const rolling = b.vy === 0, slow = Math.exp(-(rolling ? .75 : .12) * dt);
    b.vx *= slow; b.vz *= slow;
    b.spinX += b.vz * dt / BALL.radius; b.spinZ -= b.vx * dt / BALL.radius;
  }
  const knock = (thing: Thing, speed: number) => { if (speed > 1.4) world.on({ type: "bounce", thing, speed }); };

  return {
    things, trigger, chain,

    /** One frame of somebody turning the valve. It only counts while it goes on: let go and it turns back. */
    turn(thing: Thing, by: string | null, dt: number) {
      if (thing.kind !== "hydrant" || thing.state !== "ready") return false;
      turned.add(thing); thing.by = by;
      thing.valve = Math.min(1, thing.valve + dt / HYDRANT.turn);
      return thing.valve >= 1 && trigger(thing.id, by);
    },
    /** A bullet has cracked it: from here it gives way by itself, as slowly as a hand would do it. */
    crack(id: number, by: string | null) {
      const thing = things[id];
      if (thing?.kind !== "hydrant" || thing.state !== "ready" || thing.leak) return false;
      thing.leak = true; thing.by = by;
      return true;
    },
    /** The pressure at the mouth, 0 to 1. */
    flow(thing: Thing) {
      const left = thing.done ? HYDRANT.left : 0;
      if (thing.state === "on") return Math.max(left, Math.min(1, .5 + thing.t * 3, (HYDRANT.seconds - thing.t) / 1.6));
      // At first only air and a dribble, then it climbs.
      return Math.max(left, thing.valve < .1 ? 0 : .03 + .4 * ((thing.valve - .1) / .9) ** 1.7);
    },

    /** The storm is over: everything is dead, and it can all be started again after a rest. */
    spend() {
      go(main, "rest");
      for (const thing of [...generators, ...hydrants]) {
        if (thing.state === "on") world.on({ type: thing.kind === "generator" ? "calm" : "shut", thing });
        thing.done = thing.leak = false; thing.valve = 0; go(thing, "rest");
      }
    },
    /** What has been started, for a saved game, and put back from one. */
    kept: () => things.filter(t => t.done).map(t => t.id),
    restore(ids: number[]) { for (const t of [...generators, ...hydrants]) t.done = ids.includes(t.id); },

    /** Seconds the player may still have to wait, or 0. */
    wait(thing: Thing) {
      const rest = { crane: CRANE.rest, generator: GENERATOR.rest, hydrant: HYDRANT.rest, switch: SWITCH.rest }[thing.kind as string] ?? 0;
      return thing.state === "rest" ? Math.ceil(rest - thing.t) : 0;
    },

    /** What the player stands at, if it can be used by hand. */
    near(x: number, z: number): Thing | null {
      let best: Thing | null = null, at = Infinity;
      for (const thing of things) {
        const d = Math.hypot(thing.x - x, thing.z - z);
        if (d < NEAR[thing.kind] && d < at) { best = thing; at = d; }
      }
      return best;
    },

    /** The first thing a bullet meets, or null. */
    shot(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, far: number): { thing: Thing; dist: number } | null {
      let hit: { thing: Thing; dist: number } | null = null;
      for (const thing of things) {
        const size = SHOOTABLE[thing.kind];
        if (!size || (thing.kind !== "ball" && thing.state !== "ready")) continue;
        const [w, h, d] = size, ball = thing.kind === "ball";
        let a = 0, b = far;
        for (const [o, v, lo, hi] of [[ox, dx, thing.x - w, thing.x + w], [oy, dy, thing.y - (ball ? h : 0), thing.y + h], [oz, dz, thing.z - d, thing.z + d]]) {
          if (Math.abs(v) < 1e-6) { if (o < lo || o > hi) b = -1; continue; }
          const p = (lo - o) / v, q = (hi - o) / v;
          a = Math.max(a, Math.min(p, q)); b = Math.min(b, Math.max(p, q));
        }
        if (a <= b && a < (hit?.dist ?? Infinity)) hit = { thing, dist: a };
      }
      return hit;
    },

    /** A drink, if there is one left. */
    buy(thing: Thing) { if (thing.kind !== "vending" || thing.stock <= 0) return false; thing.stock--; return true; },

    kick(thing: Thing, vx: number, vy: number, vz: number) {
      thing.vx = vx; thing.vy = vy; thing.vz = vz; thing.y += .01;
      thing.live = Math.hypot(vx, vy, vz) > BALL.hard ? 1.6 : 0;
    },

    update(dt: number) {
      for (const thing of things) {
        const before = thing.t;
        thing.t += dt;
        if (thing.kind === "gas") {
          if (thing.fuse >= 0 && thing.state === "ready" && (thing.fuse -= dt) <= 0) trigger(thing.id, thing.by);
        } else if (thing.kind === "crane" && thing.state === "on") {
          const up = CRANE.fall + CRANE.down;
          if (before < CRANE.fall && thing.t >= CRANE.fall) world.on({ type: "land", thing });
          if (before < up && thing.t >= up) world.on({ type: "winch", thing });
          if (thing.t >= up + CRANE.winch) go(thing, "rest");
        } else if (thing.kind === "generator" && thing.state === "on") {
          if (Math.floor(thing.t / GENERATOR.every) > Math.floor(before / GENERATOR.every)) world.on({ type: "arc", thing });
          if (thing.t >= GENERATOR.seconds) { go(thing, "rest"); world.on({ type: "calm", thing }); }
        } else if (thing.kind === "hydrant" && thing.state === "ready" && (thing.leak || thing.valve > 0)) {
          if (thing.leak) { if ((thing.valve = Math.min(1, thing.valve + dt / HYDRANT.turn)) >= 1) trigger(thing.id, thing.by, false, true); }
          else if (!turned.has(thing)) thing.valve = Math.max(0, thing.valve - dt * 1.4);
        } else if (thing.kind === "hydrant" && thing.state === "on" && thing.t >= HYDRANT.seconds) { go(thing, "rest"); world.on({ type: "shut", thing }); }
        if (thing.state === "rest" && this.wait(thing) <= 0) go(thing, "ready");
      }
      turned.clear();
      for (const b of balls) stepBall(b, dt);
    },

    /** How far the crane's load hangs below where it belongs. */
    loadDrop() {
      const { state, t } = things.find(o => o.kind === "crane")!;
      if (state !== "on") return 0;
      if (t < CRANE.fall) return CRANE.hang * (t / CRANE.fall) ** 2;
      const k = Math.min(1, Math.max(0, (t - CRANE.fall - CRANE.down) / CRANE.winch));
      return CRANE.hang * (1 - k * k * (3 - 2 * k));
    },

    /** A new wave: fresh bottles, fresh drinks. */
    refill() {
      for (const thing of things) { if (thing.kind === "gas") { go(thing, "ready"); thing.fuse = -1; } thing.stock = VENDING.stock; }
    },
    /** A new run: everything as it was. */
    reset() { PLACES.forEach((place, i) => Object.assign(things[i], make(place, i))); },
  };
}
export type MapObjects = ReturnType<typeof createMapObjects>;
