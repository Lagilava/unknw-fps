// Other players and a guest's enemies, drawn a moment behind the newest news so that they move evenly however unevenly it
// arrives. Packets come late, in bunches, or not at all: each says when it was sent, and the picture is played back on that
// clock. The moment is as short as the connection allows and grows by itself on a bad one. Pure code: `npm run test:network`.

/** Seconds: never further behind than this, and how far ahead to guess when news stops. */
const LONGEST = .35, GUESS = .15, SLOWEST = .06;

/** One per sender: turns the time on its packets into time here. */
export class NetClock {
  private base = Infinity; private spread = 0; private gap = .05; private lastSent = -1; private head = NaN;
  /** Milliseconds: when it was sent there, and when it came here. */
  heard(sentAt: number, now: number) {
    const late = (now - sentAt) / 1000;
    if (!Number.isFinite(this.base) || Math.abs(late - this.base) > 5) { this.base = late; this.spread = 0; this.head = NaN; this.lastSent = -1; }
    // The quickest packet is the true distance. It creeps up, so that a longer route is believed in the end.
    this.base = Math.min(this.base + .0004, late);
    const over = Math.min(LONGEST, late - this.base);
    this.spread = over > this.spread ? this.spread + (over - this.spread) * .35 : this.spread + (over - this.spread) * .012;
    if (this.lastSent >= 0 && sentAt > this.lastSent) this.gap += (Math.min(.2, (sentAt - this.lastSent) / 1000) - this.gap) * .05;
    this.lastSent = Math.max(this.lastSent, sentAt);
  }
  get delay() { return Math.min(LONGEST, Math.max(SLOWEST, this.gap * 1.25 + this.spread * 1.15)); }
  /** Seconds on the sender's clock to draw now. It runs evenly: a little faster or slower to catch up, never a jump, unless it is far out. */
  tick(now: number, dt: number) {
    const want = now / 1000 - this.base - this.delay;
    if (!Number.isFinite(want)) return NaN;
    if (!Number.isFinite(this.head) || Math.abs(want - this.head) > .5) return this.head = want;
    const next = this.head + dt, off = want - next;
    return this.head = next + Math.max(-dt * .12, Math.min(dt * .12, off * .2));
  }
}

export type Place = { x: number; y: number; z: number; yaw: number };
type Heard = Place & { t: number };
const turn = (from: number, to: number) => { const d = to - from; return d - Math.PI * 2 * Math.round(d / (Math.PI * 2)); };

/** One per body: where it has been lately. */
export class NetTrack {
  private seen: Heard[] = [];
  /** `jump`: farther than this between two packets is a teleport, not a run. */
  constructor(private jump = 4) {}
  clear() { this.seen.length = 0; }
  push(sentAt: number, x: number, y: number, z: number, yaw: number) {
    const t = sentAt / 1000, list = this.seen, last = list[list.length - 1];
    if (last && t <= last.t) { if (last.t - t > 5) list.length = 0; else return; }
    const spare = list.length >= 12 ? list.shift()! : {} as Heard;
    spare.t = t; spare.x = x; spare.y = y; spare.z = z; spare.yaw = yaw; list.push(spare);
  }
  sample(t: number, out: Place): boolean {
    const list = this.seen, n = list.length;
    if (!n) return false;
    let i = n - 1; while (i > 0 && list[i].t > t) i--;
    const a = list[i], b = list[i + 1];
    if (b && t >= a.t) {
      const k = (t - a.t) / (b.t - a.t);
      if (Math.abs(b.x - a.x) + Math.abs(b.z - a.z) > this.jump) { out.x = a.x; out.y = a.y; out.z = a.z; out.yaw = a.yaw; return true; }
      out.x = a.x + (b.x - a.x) * k; out.y = a.y + (b.y - a.y) * k; out.z = a.z + (b.z - a.z) * k; out.yaw = a.yaw + turn(a.yaw, b.yaw) * k;
      return true;
    }
    out.x = a.x; out.y = a.y; out.z = a.z; out.yaw = a.yaw;
    const before = list[i - 1], ahead = Math.min(GUESS, t - a.t);
    if (before && ahead > 0 && Math.abs(a.x - before.x) + Math.abs(a.z - before.z) <= this.jump) {
      const k = (ahead - ahead * ahead / (2 * GUESS)) / Math.max(.02, a.t - before.t);   // runs out softly
      out.x += (a.x - before.x) * k; out.z += (a.z - before.z) * k;
    }
    return true;
  }
}
