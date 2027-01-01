// The water out of a hydrant or a standpipe. Made the way the flamethrower's stream is (flame_jet.ts): every piece is really thrown, leaves
// the pipe at the speed the pressure gives it, and plays a simulated jet pinching off into drops (bake-water-flipbook.py) while it flies.
// So the column is a bundle of glassy threads low down, loose drops at the top, and comes back as streaks. It was solid and white once,
// and players said milk: keep it clear, sharp and cool, with the wall behind it showing through. `power` is the pressure, 0 to 1:
// the same code is the dribble while the valve is being turned and the full main.

const GRAVITY = 10.5;
export const WATER_PRESETS: Record<string, any> = {
  // The column itself, and what it sheds all round.
  waterRope: { layer: "alpha", shape: 17, life: [2, 2.35], size: [.62, 1.9], sizePow: .8, clip: [0, .96], color: [0xe6edf0, 0xdbe5e9], alpha: 1, gravity: GRAVITY, drag: .1, stretch: 1.5, gain: 1.2, occlusion: 1, cutKeep: .1, cutLife: .12 },
  waterShed: { layer: "alpha", shape: 17, life: [1.5, 2], size: [.42, 1.4], sizePow: .7, clip: [.14, 1], color: [0xe2eaee, 0xd6e1e6], alpha: .9, gravity: GRAVITY, drag: .25, stretch: 1.25, gain: 1.2, occlusion: 1, cutKeep: .1, cutLife: .12 },
  waterLand: { layer: "alpha", shape: 18, life: [.3, .5], size: [.3, .46], clip: [0, .95], color: [0xe2eaee, 0xd6e1e6], alpha: .6, gravity: 0, drag: 0, gain: 1.2, occlusion: 1 },
  // What hangs about it. Thin: it is there to soften the column's edge against the air, never to be the water.
  waterMist: { layer: "alpha", shape: 14, life: [.9, 1.7], size: [.8, 2.6], clip: [.1, .9], color: [0xc3d2da, 0xb4c6d0], alpha: .07, gravity: 1.6, drag: 1.3, attack: .2, occlusion: 1 },
};

interface Hands { particles: any; weather(): any; wake(): any }

export function createWaterJet({ particles, weather, wake }: Hands) {
  for (const [name, preset] of Object.entries(WATER_PRESETS)) particles.definePreset(name, preset);
  const rand = (a: number, b: number) => a + Math.random() * (b - a);
  const owed = new Map<string, number>();
  const due = (key: string, perSecond: number, dt: number) => { const all = (owed.get(key) ?? 0) + perSecond * dt, n = Math.floor(all); owed.set(key, all - n); return Math.min(n, 24); };
  /** Seconds until something thrown up from `high` at `v` is down on the floor. */
  const lands = (high: number, v: number) => (v + Math.sqrt(v * v + 2 * GRAVITY * high)) / GRAVITY;

  return {
    /**
     * One frame of it. (x, z) and `top` are the mouth of the pipe, `floor` the ground below it. `far`: metres from the eye.
     * `cough` 0..1: there is still air in the pipe, so it comes in gulps.
     */
    pour(id: number, x: number, top: number, z: number, floor: number, dt: number, t: number, power: number, far = 0, cough = 0) {
      if (power <= .01) return;
      const gulp = cough > 0 ? 1 - cough * (.35 + .65 * Math.max(0, Math.sin(t * 17 + id) * Math.sin(t * 7.3 + id * 2))) : 1;
      const p = power * gulp, pulse = 1 + .05 * Math.sin(t * 23 + id) + .04 * Math.sin(t * 9.1);
      const speed = (1.3 + 9.6 * p ** .8) * pulse, size = .42 + .58 * Math.sqrt(p), high = top - floor, near = far < 22 ? 1 : far < 45 ? .6 : .35, big = size * (near < 1 ? 1.2 : 1);
      for (let i = due(`rope${id}`, (36 + 56 * p) * near, dt); i > 0; i--) {
        const a = rand(0, 6.283), out = (.14 + .42 * p) * Math.random() ** .7, v = speed * rand(.86, 1.03);
        particles.spawn("waterRope", x, top, z, Math.sin(a) * out, v, Math.cos(a) * out, rand(0, dt), lands(high, v), big * rand(.85, 1.1));
      }
      for (let i = due(`shed${id}`, (22 + 38 * p) * near, dt); i > 0; i--) {
        const a = rand(0, 6.283), out = (.35 + 1.25 * p) * rand(.5, 1.15), v = speed * rand(.45, .88);
        particles.spawn("waterShed", x, top, z, Math.sin(a) * out, v, Math.cos(a) * out, rand(0, dt), lands(high, v), big * rand(.8, 1.15));
      }
      // Where it comes down. Most of it close in, under the column.
      const reach = .35 + 2.1 * p;
      for (let i = due(`land${id}`, (18 + 62 * p) * near, dt); i > 0; i--) {
        const a = rand(0, 6.283), d = reach * Math.sqrt(rand(.03, 1)), sx = x + Math.sin(a) * d, sz = z + Math.cos(a) * d;
        particles.spawn("waterLand", sx, floor + .01, sz, 0, 0, 0, 0, 0, (.5 + .7 * p) * rand(.75, 1.3));
        wake()?.press(sx, sz, sx, sz, .12 + .08 * p, .018 + .016 * p);
      }
      for (let i = due(`mist${id}`, 22 * p * p * near, dt); i > 0; i--) { const a = rand(0, 6.283), v = rand(.3, 1.3); particles.spawn("waterMist", x, top + speed * speed / 2 / GRAVITY * rand(.2, .9), z, Math.sin(a) * v, rand(-.8, .5), Math.cos(a) * v, 0, 0, 1); }
      // Single drops, far more and far finer than the pieces above.
      const drop = weather()?.drop;
      if (drop && near === 1) for (let i = due(`drop${id}`, 90 + 620 * p, dt); i > 0; i--) {
        const a = rand(0, 6.283), v = (.3 + 2.3 * p) * Math.random() ** .6;
        drop(x, top, z, Math.sin(a) * v, speed * rand(.55, 1.1), Math.cos(a) * v, rand(.003, .011), rand(1.1, 1.9), 0, floor);
      }
    },
    /** It gives way: a ring of water thrown out as the full pressure arrives. */
    burst(x: number, top: number, z: number, floor: number) {
      for (let i = 0; i < 22; i++) {
        const a = i / 22 * 6.283 + rand(-.15, .15), v = rand(2.2, 4.6), up = rand(1.5, 4.5);
        particles.spawn("waterShed", x, top, z, Math.sin(a) * v, up, Math.cos(a) * v, 0, lands(top - floor, up), rand(.8, 1.3));
      }
    },
  };
}
export type WaterJet = ReturnType<typeof createWaterJet>;
