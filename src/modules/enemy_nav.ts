// modules/enemy_nav.ts — how enemies find their way around the whole world.
// ─────────────────────────────────────────────────────────────────────────────
// A 1 m walkability grid over the building AND the street, plus "distance to the
// target" fields shared by everyone hunting the same target. Each field is a
// Dijkstra search that starts at the target and only grows until it covers the
// enemy that asked, so a pack in one room costs almost nothing.
//
// The MAP grid has 4 m cells and stops at the south exits: it cannot see a crate
// between two cell centres, and knows no street at all. Do not route on it.

export const NAV_RADIUS = 0.75;       // clearance a route guarantees; wider than any enemy body
const COMFORT_RADIUS = 1.25;          // routes prefer this much room when there is a choice
const TIGHT_COST = 8;                 // extra cost of a metre without it (a free metre costs 10)
const BUCKETS = 64;                   // must exceed the dearest single step
const FAR = 0x7fffffff;
const FIELD_LIMIT = 16;              // the player, and the places a squad has been sent to
const FIELD_REUSE_MS = 350;           // a moving target may borrow a field this fresh...
const FIELD_REUSE_DIST = 2;           // ...if its goal is this close
const MAX_SEED = 30;                  // 3 m: how far from the target a route may start

export interface NavPoint { x: number; z: number }
export interface NavBounds { xMin: number; xMax: number; zMin: number; zMax: number }

interface Field {
  goal: number; goalX: number; goalZ: number; born: number; used: number;
  dist: Int32Array; done: Uint8Array;
  buckets: number[][]; cost: number; pending: number;
}

const DX = [1, -1, 0, 0, 1, 1, -1, -1];
const DZ = [0, 0, 1, -1, 1, -1, 1, -1];

/** `blocked(x, z, radius)` says whether a body of that radius overlaps anything solid. */
export function createEnemyNav(bounds: NavBounds, blocked: (x: number, z: number, radius: number) => boolean) {
  const width = Math.round(bounds.xMax - bounds.xMin) + 1;
  const depth = Math.round(bounds.zMax - bounds.zMin) + 1;
  const state = new Uint8Array(width * depth); // 0 unknown, 1 roomy, 2 tight, 3 blocked
  const fields: Field[] = [];
  let clock = 0;

  const xOf = (cell: number) => bounds.xMin + cell % width;
  const zOf = (cell: number) => bounds.zMin + Math.floor(cell / width);

  function look(ix: number, iz: number): number {
    if (ix < 0 || iz < 0 || ix >= width || iz >= depth) return 3;
    const cell = iz * width + ix;
    if (!state[cell]) {
      const x = bounds.xMin + ix, z = bounds.zMin + iz;
      state[cell] = blocked(x, z, NAV_RADIUS) ? 3 : blocked(x, z, COMFORT_RADIUS) ? 2 : 1;
    }
    return state[cell];
  }

  /** Is the straight line between two points free for something thin? */
  function sees(ax: number, az: number, bx: number, bz: number): boolean {
    const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 0.3));
    for (let i = 0; i <= steps; i++) {
      if (blocked(ax + (bx - ax) * i / steps, az + (bz - az) * i / steps, 0.1)) return false;
    }
    return true;
  }

  /** Open cells around a point, nearest first. Cells across a wall only if nothing else exists. */
  function openCellsNear(x: number, z: number): { cell: number; cost: number }[] {
    const cx = Math.round(x - bounds.xMin), cz = Math.round(z - bounds.zMin);
    const near: { cell: number; cost: number }[] = [];
    for (let iz = cz - 3; iz <= cz + 3; iz++) for (let ix = cx - 3; ix <= cx + 3; ix++) {
      if (look(ix, iz) === 3) continue;
      const cost = Math.round(10 * Math.hypot(bounds.xMin + ix - x, bounds.zMin + iz - z));
      if (cost <= MAX_SEED) near.push({ cell: iz * width + ix, cost });
    }
    near.sort((a, b) => a.cost - b.cost);
    const visible: { cell: number; cost: number }[] = [];
    for (const n of near) {
      if (visible.length && n.cost > visible[0].cost + 10) break;
      if (sees(x, z, xOf(n.cell), zOf(n.cell))) visible.push(n);
    }
    return visible.length ? visible : near.slice(0, 1);
  }

  function push(field: Field, cell: number, cost: number) {
    field.dist[cell] = cost;
    field.buckets[cost % BUCKETS].push(cell);
    field.pending++;
  }

  function fieldFor(x: number, z: number, now: number): Field {
    clock++;
    const goal = Math.round(z - bounds.zMin) * width + Math.round(x - bounds.xMin);
    let field = fields.find(f => f.goal === goal)
      || fields.find(f => now - f.born < FIELD_REUSE_MS && Math.hypot(f.goalX - x, f.goalZ - z) < FIELD_REUSE_DIST);
    if (!field) {
      if (fields.length < FIELD_LIMIT) {
        field = { dist: new Int32Array(state.length), done: new Uint8Array(state.length),
          buckets: Array.from({ length: BUCKETS }, () => [] as number[]) } as Field;
        fields.push(field);
      } else field = fields.reduce((a, b) => a.used < b.used ? a : b);
      field.goal = goal; field.goalX = x; field.goalZ = z; field.born = now;
      field.cost = field.pending = 0;
      field.dist.fill(FAR); field.done.fill(0);
      for (const bucket of field.buckets) bucket.length = 0;
      for (const seed of openCellsNear(x, z)) push(field, seed.cell, seed.cost);
    }
    field.used = clock;
    return field;
  }

  /** Grow the search until `cell` is settled. False when the target cannot be reached from it. */
  function settle(field: Field, cell: number): boolean {
    const { dist, done, buckets } = field;
    while (!done[cell] && field.pending > 0) {
      const bucket = buckets[field.cost % BUCKETS];
      if (!bucket.length) { field.cost++; continue; }
      const at = bucket.pop()!;
      field.pending--;
      if (done[at] || dist[at] !== field.cost) continue;
      done[at] = 1;
      const ix = at % width, iz = Math.floor(at / width);
      for (let d = 0; d < 8; d++) {
        const kind = look(ix + DX[d], iz + DZ[d]);
        if (kind === 3) continue;
        // Never cut a corner diagonally.
        if (d > 3 && (look(ix + DX[d], iz) === 3 || look(ix, iz + DZ[d]) === 3)) continue;
        const next = at + DX[d] + DZ[d] * width;
        const cost = field.cost + (d > 3 ? 14 : 10) + (kind === 2 ? TIGHT_COST : 0);
        if (cost < dist[next]) push(field, next, cost);
      }
    }
    return done[cell] === 1;
  }

  return {
    /** Forget everything: call when solid things were added to the world. */
    reset() { state.fill(0); fields.length = 0; },

    /** Classify every cell now instead of the first time a route crosses it. */
    survey() { for (let iz = 0; iz < depth; iz++) for (let ix = 0; ix < width; ix++) look(ix, iz); },

    /** Closest place with room to stand, or null when there is none within 3 m. */
    nearestOpen(x: number, z: number): NavPoint | null {
      const [spot] = openCellsNear(x, z);
      return spot ? { x: xOf(spot.cell), z: zOf(spot.cell) } : null;
    },

    /** The next `length` metres-ish of the way from one point to another, or null if there is no way. */
    route(x: number, z: number, goalX: number, goalZ: number, now: number, length = 16): NavPoint[] | null {
      const start = openCellsNear(x, z)[0];
      if (!start) return null;
      const field = fieldFor(goalX, goalZ, now);
      if (!settle(field, start.cell)) return null;
      const path: NavPoint[] = [{ x: xOf(start.cell), z: zOf(start.cell) }];
      let at = start.cell;
      while (path.length < length) {
        const ix = at % width, iz = Math.floor(at / width);
        let best = -1, bestCost = field.dist[at];
        for (let d = 0; d < 8; d++) {
          if (look(ix + DX[d], iz + DZ[d]) === 3) continue;
          if (d > 3 && (look(ix + DX[d], iz) === 3 || look(ix, iz + DZ[d]) === 3)) continue;
          const next = at + DX[d] + DZ[d] * width;
          if (field.done[next] && field.dist[next] < bestCost) { bestCost = field.dist[next]; best = next; }
        }
        if (best < 0) break; // at the target
        at = best;
        path.push({ x: xOf(at), z: zOf(at) });
      }
      return path;
    },
  };
}
