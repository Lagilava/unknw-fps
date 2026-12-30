const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('src/three_fps_game.ts', 'utf8');

// Exercise the runtime controller with deterministic presentation intervals.
function controller({ dev = {}, auto = true, saved = {} } = {}) {
  const context = vm.createContext({
    quality: { scale: .8, minScale: .54, maxScale: .8, smoothDt: 1 / 60, sampleTimer: 0, hitchCooldown: 0, lastFps: 60 },
    document: { hidden: false }, game: { state: 'playing' }, cutscene: { active: false },
    overlay: { classList: { contains: () => true } }, upscalePass: null, savedSettings: saved,
    deviceProfile: { level: 'medium' }, shadows: true, notices: [], lowered: 0,
    mobileMode: false, lowEndMode: false, _autoFallbackStrikes: 0,
    devVal: (_category, key, fallback) => dev[key] ?? fallback,
    levelName: (level) => level, maybeAutoFallbackRenderer() {}, applyRenderScale() {},
  });
  Object.assign(context, {
    lowerAuto: () => (auto ? (context.lowered++, 'low') : null),
    setShadowsEnabled: (on) => { context.shadows = on; },
    flashPerfNotice: (text) => context.notices.push(text),
    saveSettings: (next) => Object.assign(saved, next),
  });
  const part = (from, to) => source.slice(source.indexOf(from), source.indexOf(to)).replace(/^  let /gm, '  var ');
  vm.runInContext(part('  function updateAdaptiveQuality(', '  // Self-healing renderer fallback:')
    + part('  let governorStrikes', '  // Brief, non-blocking on-screen perf notice.'), context);
  context.tick = (seconds, fps) => { for (let i = 0; i < seconds * fps; i++) context.updateAdaptiveQuality(1 / fps); };
  return context;
}

test('a slow game on Auto goes one level lower next time, once, and changes nothing in the middle of a fight', () => {
  assert.match(source, /updateAdaptiveQuality\(rawDt\)/);
  const c = controller();
  c.tick(40, 22);
  assert.equal(c.shadows, true); assert.equal(c.lowered, 1); assert.equal(c.notices.length, 1);
});

test('a level the player chose, and shadows they chose, are left alone', () => {
  const chosen = controller({ auto: false });
  chosen.tick(40, 22);
  assert.equal(chosen.shadows, true); assert.equal(chosen.notices.length, 1);
  const again = controller({ auto: false, saved: { performanceHintSeen: true } });
  again.tick(40, 22);
  assert.equal(again.notices.length, 0);
  for (const options of [{ dev: { shadows: 'on' } }, { saved: { shadows: true } }]) {
    const c = controller(options); c.tick(40, 22); assert.equal(c.shadows, true);
  }
});

test('healthy speed, a disabled governor, cutscenes and menus change nothing', () => {
  const healthy = controller(); healthy.tick(40, 60);
  const off = controller({ dev: { autoPerfGovernor: false } }); off.tick(40, 22);
  const film = controller(); film.cutscene.active = true; film.tick(40, 22);
  const menu = controller(); menu.game.state = 'menu'; menu.tick(40, 22);
  for (const c of [healthy, off, film, menu]) { assert.equal(c.lowered, 0); assert.equal(c.shadows, true); }
});

test('isolated hitches and tab suspension do not count as sustained poor performance', () => {
  const c = controller();
  c.tick(5, 22);
  c.updateAdaptiveQuality(5);
  assert.equal(c.governorStrikes, 0);
  c.document.hidden = true; c.tick(40, 22);
  c.document.hidden = false; c.tick(6, 60);
  assert.equal(c.lowered, 0);
  c.updateAdaptiveQuality(NaN);
  assert.ok(Number.isFinite(c.quality.smoothDt));
});
