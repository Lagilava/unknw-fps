// What co-op and PvP send many times a second, packed small: where a player is, and the whole pack of enemies.
// A full wave was about 5 KB as text, which the internet cuts into pieces, and losing any piece loses the lot.
// Packed it is around 500 bytes and travels whole. Pure code, no three.js: `npm run test:network`.
// Both ends must agree on the layout, so change NET_VERSION with it: players on different versions are told to reload.
export const NET_VERSION = 2;

const TAU = Math.PI * 2;
const text = new TextEncoder(), untext = new TextDecoder();
const room = new ArrayBuffer(32768), view = new DataView(room), bytes = new Uint8Array(room);
let at = 0;

const fit = (v: any, lo: number, hi: number) => { v = Math.round(Number.isFinite(v) ? v : 0); return v < lo ? lo : v > hi ? hi : v; };
const u8 = (v: any) => { view.setUint8(at, fit(v, 0, 255)); at += 1; };
const u16 = (v: any) => { view.setUint16(at, fit(v, 0, 65535)); at += 2; };
const u32 = (v: any) => { view.setUint32(at, fit(v, 0, 4294967295)); at += 4; };
const cm = (v: any) => { view.setInt16(at, fit((Number.isFinite(v) ? v : 0) * 100, -32767, 32767)); at += 2; };
/** Any number of turns, kept within half a turn either way. */
const angle = (v: any) => { const a = Number.isFinite(v) ? v - TAU * Math.round(v / TAU) : 0; view.setInt16(at, fit(a * 10000, -31416, 31416)); at += 2; };
const taken = () => bytes.slice(0, at);

/** Reads past the end throw, so a cut or made-up message is dropped as a whole. */
function reader(data: Uint8Array) {
  const v = new DataView(data.buffer, data.byteOffset, data.byteLength); let p = 0;
  return {
    u8: () => v.getUint8(p++), u16: () => { p += 2; return v.getUint16(p - 2); }, u32: () => { p += 4; return v.getUint32(p - 4); },
    cm: () => { p += 2; return v.getInt16(p - 2) / 100; }, angle: () => { p += 2; return v.getInt16(p - 2) / 10000; },
    text: () => { const n = v.getUint16(p); p += 2; if (p + n > data.byteLength) throw new RangeError("cut"); p += n; return untext.decode(data.subarray(p - n, p)); },
  };
}

// ── A player ─────────────────────────────────────────────────────────────────
const MOVES = ["", "roll", "slide", "crouch"];
const SWITCHES = ["sprinting", "jumping", "aiming", "firing", "reloading", "thirdPerson", "packActive", "dead"];

/** `guns` is the list of every gun, in the same order on both sides. */
export function packPlace(s: any, guns: string[]): Uint8Array {
  at = 0;
  u32(s.seq); u32(s.sentAt); cm(s.x); cm(s.y); cm(s.camY); cm(s.z); angle(s.yaw); angle(s.pitch); angle(s.moveDir);
  let on = 0; SWITCHES.forEach((name, i) => { if (s[name]) on |= 1 << i; }); u8(on);
  u8((Math.sign(s.f || 0) + 1) | (Math.sign(s.s || 0) + 1) << 2 | Math.max(0, MOVES.indexOf(s.move || "")) << 4);
  u8((s.ads || 0) * 200); u8(Math.max(0, guns.indexOf(s.gun))); u8(s.hp > 0 ? Math.max(1, s.hp) : 0);
  return taken();
}

export function unpackPlace(data: Uint8Array, guns: string[]): any {
  try {
    const r = reader(data), s: any = { t: "state", seq: r.u32(), sentAt: r.u32(), x: r.cm(), y: r.cm(), camY: r.cm(), z: r.cm(), yaw: r.angle(), pitch: r.angle(), moveDir: r.angle() };
    const on = r.u8(); SWITCHES.forEach((name, i) => { s[name] = !!(on & 1 << i); });
    const way = r.u8(); s.f = (way & 3) - 1; s.s = (way >> 2 & 3) - 1; s.move = MOVES[way >> 4 & 3];
    s.ads = r.u8() / 200; s.gun = guns[r.u8()]; s.hp = r.u8();
    return s;
  } catch { return null; }
}

// ── The enemies ──────────────────────────────────────────────────────────────
// Everybody has a place, a turn and health. The rest is only sent for those it is true of.
const HAS = { aggroed: 1, attacking: 2, strain: 4, blow: 8, pulse: 16, lift: 32, beam: 64, shock: 128, act: 256, hit: 512, ability: 1024, trade: 2048 };
const BEAM = ["ox", "oy", "oz", "ex", "ey", "ez", "p"];

export function packEnemies(m: any): Uint8Array {
  at = 0;
  u32(m.seq); u32(m.sentAt); u16(m.wave); u16(m.killed); u16(m.total); u32(m.score); u16(m.speedBonus || 0); u8(m.list.length);
  for (const e of m.list) {
    const av = e.av, busy = !!av && (av[0] || av[2] || av[3] || av[4] || av[5] || av[6]);
    u16(e.i); u8(e.ty); cm(e.x); cm(e.y); cm(e.z); angle(e.r); u16(e.hp); u16(e.mhp);
    u16((e.ag ? HAS.aggroed : 0) | (e.ia ? HAS.attacking : 0) | (e.zs != null ? HAS.strain : 0) | (e.zb ? HAS.blow : 0) | (e.ap || e.lb ? HAS.pulse : 0) | (e.vl ? HAS.lift : 0)
      | (e.mb ? HAS.beam : 0) | (e.sh != null ? HAS.shock : 0) | (e.ac ? HAS.act : 0) | (e.hi ? HAS.hit : 0) | (busy ? HAS.ability : 0) | (e.tr >= 0 ? HAS.trade : 0));
    if (e.tr >= 0) u8(e.tr);
    if (e.zs != null) u8(e.zs);
    if (e.zb) { u8(e.zb[0]); cm(e.zb[1]); }
    if (e.ap || e.lb) { u8(e.ap * 100); u8(e.lb * 100); }
    if (e.vl) cm(e.vl);
    if (e.mb) for (const k of BEAM) cm(e.mb[k]);
    if (e.sh != null) u8(e.sh);
    if (e.ac) { u8(e.ac[0]); cm(e.ac[1]); }
    if (e.hi) { const t = text.encode(JSON.stringify(e.hi)); u16(t.length); bytes.set(t, at); at += t.length; }
    if (busy) for (let i = 0; i < 9; i++) cm(av[i]);
  }
  return taken();
}

export function unpackEnemies(data: Uint8Array): any {
  try {
    const r = reader(data), m: any = { t: "enemies", seq: r.u32(), sentAt: r.u32(), wave: r.u16(), killed: r.u16(), total: r.u16(), score: r.u32(), speedBonus: r.u16(), list: [] };
    for (let n = r.u8(); n > 0; n--) {
      const e: any = { i: r.u16(), ty: r.u8(), x: r.cm(), y: r.cm(), z: r.cm(), r: r.angle(), hp: r.u16(), mhp: r.u16(), ap: 0, lb: 0, vl: 0 }, has = r.u16();
      e.ag = !!(has & HAS.aggroed); e.ia = !!(has & HAS.attacking);
      if (has & HAS.trade) e.tr = r.u8();
      if (has & HAS.strain) e.zs = r.u8();
      if (has & HAS.blow) e.zb = [r.u8(), r.cm()];
      if (has & HAS.pulse) { e.ap = r.u8() / 100; e.lb = r.u8() / 100; }
      if (has & HAS.lift) e.vl = r.cm();
      if (has & HAS.beam) { e.mb = {}; for (const k of BEAM) e.mb[k] = r.cm(); }
      if (has & HAS.shock) e.sh = r.u8();
      if (has & HAS.act) e.ac = [r.u8(), r.cm()];
      if (has & HAS.hit) e.hi = JSON.parse(r.text());
      e.av = [0, .34, 0, 0, 0, 0, 0, 0, 0];
      if (has & HAS.ability) for (let i = 0; i < 9; i++) e.av[i] = r.cm();
      m.list.push(e);
    }
    return m;
  } catch { return null; }
}
