// environment.js
// Full replacement: map data, helpers, procedural textures, level geometry, sky, and optimized room lighting.
(function () {
  "use strict";

  // ── Developer Engine hook ──────────────────────────────────────────────────
  // Read the resolved dev-config snapshot straight from localStorage (classic
  // script — no ES import). Only categories a developer explicitly activated are
  // present; absent categories fall through to the built-in constants below so
  // default behavior is byte-for-byte unchanged.
  let DEV_ACTIVE = (function readDevActive() {
    try {
      const raw = localStorage.getItem("rb-dev-active-v1");
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch (_) {
      return {};
    }
  })();

  // Live-update hook: the game calls this on a dev re-apply so a subsequent
  // setupEnvironmentLighting() picks up new lighting/quality overrides WITHOUT a
  // page reload. (MAP/CELL are structural and only read once at load, by design.)
  function applyDevOverrides(next) {
    DEV_ACTIVE = next && typeof next === "object" ? next : {};
  }

  function devMapRows() {
    const m = DEV_ACTIVE.map;
    if (m && Array.isArray(m.rows) && m.rows.length >= 3) {
      const w = m.rows[0].length;
      if (w >= 3 && m.rows.every((r) => typeof r === "string" && r.length === w)) return m.rows.slice();
    }
    return null;
  }

  // UNKNW outdoor arena — open urban plaza with freestanding tall cover "islands"
  // (each is '#', so enemy pathfinding routes around them). Boundary + north wall
  // (row 0) + the three south exit doors (row 39) preserved so the facade, exterior
  // seam, spawn (~mx16-17,my20) and pack-a-punch (~mx16-17,my15) stay aligned.
  // Generated + validated (see scratchpad/genmap.mjs): every row is exactly 34 wide,
  // spawn / pack / all three door approaches kept clear.
  const BUILTIN_MAP = [
    "##################################",
    "#................................#",
    "#................................#",
    "#................................#",
    "#................................#",
    "#.............######.............#",
    "#................................#",
    "#......###..............###......#",
    "#......###..............###......#",
    "#......###..............###......#",
    "#...............##...............#",
    "#................................#",
    "#................................#",
    "#................................#",
    "#................................#",
    "#................................#",
    "#..##........................##..#",
    "#..##........................##..#",
    "#..##........................##..#",
    "#..##........................##..#",
    "#..##.......#........#.......##..#",
    "#..##........................##..#",
    "#..##........................##..#",
    "#................................#",
    "#................................#",
    "#..........###......###..........#",
    "#..........###......###..........#",
    "#..........###......###..........#",
    "#................................#",
    "#................................#",
    "#................................#",
    "#.......###............###.......#",
    "#.......###............###.......#",
    "#.......###............###.......#",
    "#................................#",
    "#................................#",
    "#................................#",
    "#................................#",
    "#................................#",
    "#####++#########++#########++#####",
  ];

  // A dev preset may replace the whole grid; otherwise the built-in map is used.
  const MAP = devMapRows() || BUILTIN_MAP;

  const MAP_W = MAP[0].length;
  const MAP_H = MAP.length;
  const CELL = (DEV_ACTIVE.map && Number.isFinite(DEV_ACTIVE.map.cell) && DEV_ACTIVE.map.cell > 0)
    ? DEV_ACTIVE.map.cell
    : 4;
  const MAP_WORLD_ANCHOR_H = 20;
  const MAP_WORLD_CENTER_Z = (MAP_H - MAP_WORLD_ANCHOR_H) * CELL * 0.5;
  const WALL_H = 5;
  const PLAYER_H = 1.65;
  // The original interior is an unfinished building shell: its roof has not
  // been poured yet. Keep daylight and open access above the construction slab.
  const OUTDOOR_MODE = true;

  // Original, deterministic construction textures. Color is sRGB; the relief
  // map stays linear. A tile represents 4 metres, so seams have a physical scale.
  const constructionTextureCache = new Map();
  // Shared image sources across repeat variants. ORM packs AO (R), roughness (G),
  // metalness (B), so three physical properties share a single GPU texture.
  const photoTextureCaches = new WeakMap();
  function applyPhotographicMaterial(THREE, renderer, material, kind, repeatX = 1, repeatY = 1) {
    let cache = photoTextureCaches.get(renderer);
    if (!cache) { cache = new Map(); photoTextureCaches.set(renderer, cache); }
    const key = `${kind}/${repeatX}/${repeatY}`;
    let maps = cache.get(key);
    if (!maps) {
      const load = (suffix, color) => {
        const sourceKey = `${kind}/${suffix}`;
        let entry = cache.get(sourceKey);
        if (!entry) {
          entry = { texture:null, variants:[] };
          entry.texture = new THREE.TextureLoader().load(`../assets/textures/photoreal/${kind}-${suffix}.webp`,
            () => entry.variants.forEach(texture => { texture.needsUpdate = true; }));
          cache.set(sourceKey, entry);
        }
        const texture = entry.texture.clone();
        entry.variants.push(texture);
        texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
        texture.repeat.set(repeatX, repeatY);
        texture.anisotropy = Math.min(4, renderer.capabilities?.getMaxAnisotropy?.() || 1);
        texture.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        texture.name = `Photographic / ${kind} / ${suffix}`;
        return texture;
      };
      maps = { map: load('color', true), normalMap: load('normal', false), orm: load('orm', false) };
      cache.set(key, maps);
    }
    material.map = maps.map;
    material.normalMap = maps.normalMap;
    material.roughnessMap = maps.orm;
    material.aoMap = maps.orm;
    material.aoMapIntensity = .35;
    material.normalScale.setScalar(kind === 'brick' || kind === 'paving' ? .45 : kind === 'metal' ? .16 : .3);
    if (kind === 'metal') material.metalnessMap = maps.orm;
    material.userData.photographicSurface = kind;
    material.needsUpdate = true;
    return material;
  }
  /** Which surface is in front where two materials share a plane or nearly do: the higher level wins, at any distance.
   *  Without it the depth buffer cannot tell them apart and they flicker (z-fighting). A level is 3 of its smallest steps. */
  function layerSurface(material, level) {
    material.polygonOffset = level > 0;
    material.polygonOffsetFactor = -.05 * level; material.polygonOffsetUnits = -3 * level;
    return material;
  }

  function constructionMaterial(THREE, renderer, kind, repeatX = 1, repeatY = 1) {
    useSiteSky(THREE);
    let source = constructionTextureCache.get(kind);
    if (!source) {
      const color = document.createElement("canvas"), relief = document.createElement("canvas");
      color.width = color.height = relief.width = relief.height = 512;
      const c = color.getContext("2d"), h = relief.getContext("2d");
      const rng = seededRandom(`construction-${kind}`);
      c.fillStyle = kind === "plywood" ? "#b78b53" : kind === "block" ? "#999c96" : "#a9aba6";
      c.fillRect(0, 0, 512, 512); h.fillStyle = "#b8b8b8"; h.fillRect(0, 0, 512, 512);
      // Aggregate, cement mottling, and wood grain; no baked-in highlights.
      for (let i = 0; i < 5500; i++) {
        const x = rng()*512, y = rng()*512, dark = rng()>.5;
        c.fillStyle = dark ? "rgba(54,45,32,.12)" : "rgba(244,237,213,.14)";
        c.fillRect(x,y,kind==="plywood"?20+rng()*70:.4+rng()*1.2,.4+rng());
      }
      // Large stains are NOT baked here: this tile repeats every 4 m, so any
      // blotch in it becomes an identical blotch on every wall cell. Broad
      // staining is world-space, in patchConstructionSurface.
      if (kind === "plywood") for (let i=0;i<40;i++) {
        const x=rng()*512,y=rng()*512,r=12+rng()*50;
        const g=c.createRadialGradient(x,y,0,x,y,r);
        g.addColorStop(0,"rgba(73,66,53,.07)");g.addColorStop(1,"rgba(73,66,53,0)");
        c.fillStyle=g;c.fillRect(x-r,y-r,r*2,r*2);
      } else if (kind === "formwork") for (let i=0;i<420;i++) {
        // Bug holes: trapped-air pits in the cast face, dark core, pale rim.
        // Clustered toward the bottom of each lift, where air gets trapped.
        const x=rng()*512,y=Math.pow(rng(),.7)*512,r=.35+rng()*rng()*1.5;
        c.fillStyle="rgba(214,211,202,.18)";c.beginPath();c.arc(x,y+.5,r+.5,0,Math.PI*2);c.fill();
        c.fillStyle=`rgba(46,41,33,${.18+rng()*.22})`;c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fill();
        h.fillStyle="#707070";h.beginPath();h.arc(x,y,r,0,Math.PI*2);h.fill();
      } else for (let i=0;i<9000;i++) {
        // Concrete block is an open, gritty mix: tiny pores, no cast pits.
        const x=rng()*512,y=rng()*512;
        c.fillStyle=`rgba(40,36,30,${.06+rng()*.1})`;c.fillRect(x,y,.8+rng()*.8,.8+rng()*.8);
        h.fillStyle="#8a8a8a";h.fillRect(x,y,1,1);
      }
      const joint = (x,y,w,d) => {
        c.fillStyle="rgba(48,48,44,.3)";c.fillRect(x,y,w,d);
        h.fillStyle="#555555";h.fillRect(x,y,w,d);
        if (kind !== "formwork") return;
        // Grout bleed: slurry leaked through the shutter joint and dried darker,
        // wandering a few millimetres either side of the seam.
        const vertical = d > w, len = vertical ? d : w;
        for (let s = 0; s < len; s += 3) {
          const spread = 1 + Math.abs(Math.sin(s * .05 + rng() * .4)) * 3.5 * rng();
          c.fillStyle = `rgba(62,56,45,${.05 + rng() * .08})`;
          if (vertical) c.fillRect(x - spread, y + s, spread * 2 + w, 3);
          else c.fillRect(x + s, y - spread, 3, spread * 2 + d);
        }
      };
      if (kind === "block") {
        // 400 x 250 mm concrete masonry, staggered mortar beds.
        for(let row=0;row<16;row++) {
          joint(0,row*32,512,1.6);
          for(let x=(row%2)*25.6;x<512;x+=51.2) joint(x,row*32,1.4,32);
        }
      } else {
        // Large shuttering panels / plywood sheets, with recessed form ties.
        for(let x=0;x<512;x+=128) joint(x,0,1.5,512);
        for(let y=0;y<512;y+=256) joint(0,y,512,1.5);
        for(let x=32;x<512;x+=64) for(let y=48;y<512;y+=128) {
          c.fillStyle="rgba(53,47,36,.45)";c.beginPath();c.arc(x,y,2.1,0,Math.PI*2);c.fill();
          h.fillStyle="#404040";h.beginPath();h.arc(x,y,1.8,0,Math.PI*2);h.fill();
          if(kind!=="plywood") {c.fillStyle="rgba(102,73,41,.1)";c.fillRect(x-1,y+2,2,10+rng()*20);}
        }
      }
      source={color,relief};constructionTextureCache.set(kind,source);
    }
    const tex = (canvas, color) => {
      const t=new THREE.CanvasTexture(canvas);t.wrapS=t.wrapT=THREE.RepeatWrapping;
      t.repeat.set(repeatX,repeatY);t.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy());
      if(color)t.colorSpace=THREE.SRGBColorSpace;
      return t;
    };
    const material=new THREE.MeshStandardMaterial({map:tex(source.color,true),bumpMap:tex(source.relief,false),bumpScale:kind==="block"?.022:.016,roughness:.96,metalness:0,envMapIntensity:.22});
    material.name=`Construction / ${kind}`;
    material.userData.impactSurface = kind === "plywood" ? "wood" : "concrete";
    applyPhotographicMaterial(THREE, renderer, material,
      kind === 'plywood' ? 'wood' : kind === 'block' ? 'block' : 'concrete', repeatX, repeatY);
    if (kind === "plywood") material.normalScale.setScalar(.06); // its own coordinates no longer follow the grain you see
    patchConstructionSurface(THREE, material, kind);
    return material;
  }

  // ── World-space surface variation ────────────────────────────────────────────
  // Every tiled texture repeats; what made the site read as a 2000s level was that
  // nothing sat on top of the repeat. These patches add variation keyed to WORLD
  // position, so no two wall cells or floor bays match. WebGL only: WebGPU's node
  // materials ignore onBeforeCompile and simply keep the plain tiled look.
  // customProgramCacheKey is required: every patched material shares this code
  // text, and three would otherwise hand one kind's program to another.
  // The noise under all of it was four sums per read, a dozen reads per pixel. The numbers at its grid points never
  // change, so they are worked out once here and the chip's own filtering blends them: one read, the same pattern.
  const LATTICE = 1024;
  let latticeValues = null;
  const lattice = { value: null };
  function latticeAt(x, y) { return latticeValues[(y & (LATTICE - 1)) * LATTICE + (x & (LATTICE - 1))]; }
  function buildLattice() {
    if (latticeValues) return;
    latticeValues = new Float32Array(LATTICE * LATTICE);
    const f = Math.fround, fract = (v) => f(v - Math.floor(v)), k = f(.1031), add = f(33.33);
    for (let j = 0; j < LATTICE; j++) for (let i = 0; i < LATTICE; i++) {
      // rbHash12, at whole numbers from -512 to 511.
      const x = i < LATTICE / 2 ? i : i - LATTICE, y = j < LATTICE / 2 ? j : j - LATTICE;
      const a = fract(f(x * k)), b = fract(f(y * k)), d = f(f(f(a * f(b + add)) + f(b * f(a + add))) + f(a * f(a + add)));
      latticeValues[j * LATTICE + i] = fract(f(f(f(a + d) + f(b + d)) * f(a + d)));
    }
  }
  function useLattice(THREE, shader) {
    if (!lattice.value) {
      buildLattice();
      const half = new Uint16Array(latticeValues.length);
      for (let i = 0; i < half.length; i++) half[i] = THREE.DataUtils.toHalfFloat(latticeValues[i]);
      const t = new THREE.DataTexture(half, LATTICE, LATTICE, THREE.RedFormat, THREE.HalfFloatType);
      t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = t.magFilter = THREE.LinearFilter;
      t.name = "Noise lattice"; t.needsUpdate = true;
      lattice.value = t;
    }
    shader.uniforms.rbLattice = lattice;
  }
  const RB_LATTICE_GLSL = `
    #ifndef RB_LATTICE
    #define RB_LATTICE
    uniform highp sampler2D rbLattice;
    float rbNoise(vec2 p) {
      vec2 i = floor(p), f = p - i;
      return textureLod(rbLattice, (i + f * f * (3. - 2. * f) + .5) / ${LATTICE}., 0.).r;
    }
    #endif
  `;
  const RB_NOISE_GLSL = `
    ${RB_LATTICE_GLSL}
    varying vec3 vRbWorld;
    varying vec3 vRbNormal;
    float rbHash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
    float rbFbm(vec2 p) {
      float s = 0., a = .5;
      for (int i = 0; i < 3; i++) { s += a * rbNoise(p); p = p * 2.03 + vec2(17.1, 9.7); a *= .5; }
      return s / .875;
    }
  `;
  // Weather and arena light, written by modules/arena_weather.ts and shared by every patched
  // material (plain {value} objects, so one write reaches all of them).
  const atmo = {
    state: { value: { x: 0, y: 0, z: 0, w: 0 } },  // wetness, rain, seconds, night
    lines: { value: { x: .34, y: .86, z: 1, w: 0 } }, // light-line colour, strength
    pulse: { value: { x: 0, y: 0, z: 0, w: 0 } },  // ring through the lines when the wave turns: x, z, radius, strength
    siteMap: { value: null }, siteSky: { value: null }, siteBox: { value: { x: 0, y: 0, z: 1, w: 1 } },
    // Rain on surfaces (modules/rain.ts): how soaked, how hard it falls, seconds; and the height of
    // whatever is first below the sky, with the rectangle it covers.
    rain: { state: { value: { x: 0, y: 0, z: 0, w: 0 } }, top: { value: null }, box: { value: { x: 0, y: 0, z: 1, w: 1 } } },
    // Waves and wiped water round the player (modules/water_wake.ts): the picture, its corner, 1 / metres, and 1 while in use.
    wake: { map: { value: null }, box: { value: { x: 0, y: 0, z: 1, w: 0 } } },
    // Baked light of the street (modules/street_light.ts fills these in): three volumes,
    // x = strength (0 until loaded) and y = lamp glow, and the colour of sunlight coming off the walls.
    street: { sky: { value: null }, lamp: { value: null }, sun: { value: null }, amount: { value: { x: 0, y: 0, z: 0, w: 0 } }, sunColor: { value: { x: 0, y: 0, z: 0 } } },
    // How the eye has adapted to this weather's light: red, green, blue (modules/color_grade.ts).
    eye: { value: { x: 1, y: 1, z: 1 } },
    // Cinematic Mode's grade for the weather now, a new object whenever it changes.
    film: { value: null },
    // What the distant city fades into (modules/skyline.ts): direction to the sun, and the sky above the horizon.
    air: { sun: { value: { x: 0, y: 1, z: 0, w: 0 } }, mid: { value: { x: .4, y: .5, z: .6, w: 0 } }, zenith: { value: { x: .1, y: .2, z: .4, w: 0 } } },
  };
  function useWake(THREE, shader) {
    if (!atmo.wake.map.value) { atmo.wake.map.value = new THREE.DataTexture(new Uint8Array(4), 1, 1); atmo.wake.map.value.needsUpdate = true; }
    shader.uniforms.rbWake = atmo.wake.map; shader.uniforms.rbWakeBox = atmo.wake.box;
  }
  /** xy: how the water leans there, z: how much of the film is wiped away. */
  const RB_WAKE_GLSL = `
    uniform highp sampler2D rbWake; uniform vec4 rbWakeBox;
    vec3 rbWakeAt(vec2 p) {
      vec2 u = (p - rbWakeBox.xy) * rbWakeBox.z;
      if (rbWakeBox.w < .5 || min(u.x, u.y) < .01 || max(u.x, u.y) > .99) return vec3(0.);
      vec4 c = textureLod(rbWake, u, 0.); float d = 1. / 256.;
      return vec3((c.r - textureLod(rbWake, u + vec2(d, 0.), 0.).r) * 25., (c.r - textureLod(rbWake, u + vec2(0., d), 0.).r) * 25., c.b);
    }
  `;
  function useAtmo(shader) {
    shader.uniforms.rbState = atmo.state; shader.uniforms.rbLines = atmo.lines; shader.uniforms.rbPulse = atmo.pulse;
  }
  const RB_ATMO_GLSL = `
    uniform vec4 rbState, rbLines, rbPulse;
    // Thin light set into a surface. x = the line itself, y = its spill on the surface around it.
    vec2 rbLine(float d, float w) {
      float aa = fwidth(d) + 1e-4;
      return vec2((1. - smoothstep(w, w + aa * 1.5, abs(d))) * min(1., w * 2.5 / aa), exp(-abs(d) * 3.2) * .5 + exp(-abs(d) * 16.));
    }
    // Packets of light running along a line.
    float rbRun(float along, float id) {
      float p = fract(along / 44. - rbState.z * (.10 + .09 * fract(id * 7.7)) + id);
      return pow(p, 22.) + .5 * pow(fract(p + .37), 40.);
    }
    float rbRing(vec2 xz) { float d = length(xz - rbPulse.xy) - rbPulse.z; return exp(-d * d * .02) * rbPulse.w; }
  `;
  const RB_RAIN_GLSL = `
    vec2 rbRipples(vec2 p) {
      vec2 g = vec2(0.);
      for (int i = 0; i < 5; i++) {
        // As in footage: rings open to a forearm across, three or four crests deep, run through one another and are gone in a second.
        float z = i < 2 ? 2.3 + .5 * float(i) : 2.9 + 1.2 * float(i);
        vec2 q = p * z + float(i) * 13.7, c = floor(q), f = fract(q) - .5;
        float h = rbHash12(c), t = rbState.z * (i < 2 ? 1. + .5 * h : 1.7 + h) + h * 9., n = floor(t), k = t - n;
        f -= (vec2(rbHash12(c + n), rbHash12(c.yx + n + 3.)) - .5) * .3;
        float d = length(f), r = d - k * .4, w = r + .055;
        float m = rbHash12(c.yx * 1.7 + n + 7.), far = .16 + .26 * m; r = d - k * far; w = r + .05;
        g += f / max(d, .01) * sin(r * (92. - 34. * k)) * exp(-w * w * (520. - 260. * k)) * (1. - k) * (1. - k) * smoothstep(0., .08, k) * (.5 + 2.1 * m * m) * (.72 + .28 * (f.x * f.x - f.y * f.y) / max(d * d, 1e-4) * (h > .5 ? 1. : -1.)) * step(d, .5);
      }
      return g;
    }
  `;
  const RB_WORLD_VERTEX = `
    #include <worldpos_vertex>
    vec4 rbWp = vec4(transformed, 1.0);
    #ifdef USE_INSTANCING
      rbWp = instanceMatrix * rbWp;
    #endif
    vRbWorld = (modelMatrix * rbWp).xyz;
    vRbNormal = normalize(mat3(modelMatrix) * objectNormal);
  `;
  function patchWorldVertex(shader) {
    shader.vertexShader = "varying vec3 vRbWorld;\nvarying vec3 vRbNormal;\n" +
      shader.vertexShader.replace("#include <worldpos_vertex>", RB_WORLD_VERTEX);
  }

  // Fine concrete grain (photoreal/grain.webp, bake-ground-textures.py), laid on in metres so close surfaces stay
  // sharp. R = tone (.5 is no change), GB = slope. Mip levels fade it out by themselves.
  const grainMap = { value: null };
  function useGrain(THREE, shader) {
    if (!grainMap.value) {
      grainMap.value = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1); // no change until it loads
      grainMap.value.needsUpdate = true;
      new THREE.TextureLoader().load("../assets/textures/photoreal/grain.webp", (t) => {
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.anisotropy = 4; t.name = "Concrete grain";
        grainMap.value = t;
      });
    }
    shader.uniforms.rbGrain = grainMap;
  }
  const grainGLSL = () => `
    uniform sampler2D rbGrain;
    vec3 rbGrainAt(vec3 p, vec3 n, float size) {
      ${window.__rbLite ? "return vec3(0.);" : ""}
      vec3 a = abs(n);
      return texture2D(rbGrain, (a.y > .6 ? p.xz * mat2(.8, -.6, .6, .8) : vec2(a.x > a.z ? p.z : p.x, p.y)) / size).rgb - vec3(.5);
    }
    vec3 rbGrainBump(vec3 g, vec3 n, float k) { // view space, to add to the normal
      vec3 a = abs(n), w = a.y > .6 ? vec3(dot(g.yz, vec2(.8, -.6)), 0., dot(g.yz, vec2(.6, .8))) : a.x > a.z ? vec3(0., g.z, g.y) : vec3(g.y, g.z, 0.);
      return mat3(viewMatrix) * w * k;
    }
  `;

  // Light on the slab, baked with the interior set: R = sky visibility, G = glow of
  // the festoon lamps (no real lights: the scene's light count must not change). Neutral until
  // it loads. It dims only the sky's light, never the sun's, so the ground under
  // the deck goes cool and dark while sun patches on it stay bright.
  const siteLamp = { value: 1 }; // festoon lamps: 1 = on, 0 = the power is out
  // The very holder ArenaPost was given: it once got a new one here, and the site's wet ground never mirrored anything.
  const siteSky = atmo.siteSky, siteSkyOrigin = { value: null }, siteSkySize = { value: null };
  function useSiteSky(THREE) {
    if (siteSky.value) return;
    siteSky.value = new THREE.DataTexture(new Uint8Array([255, 0, 0, 255]), 1, 1);
    siteSky.value.needsUpdate = true;
    for (const slot of [atmo.street.sky, atmo.street.lamp, atmo.street.sun]) {
      if (slot.value) continue;
      slot.value = new THREE.Data3DTexture(new Uint8Array(8), 1, 1, 2); slot.value.needsUpdate = true;
    }
    atmo.siteBox.value = { x: -MAP_W * CELL / 2, y: MAP_WORLD_CENTER_Z - MAP_H * CELL / 2, z: MAP_W * CELL, w: MAP_H * CELL };
    siteSkyOrigin.value = new THREE.Vector2(-MAP_W * CELL / 2, MAP_WORLD_CENTER_Z - MAP_H * CELL / 2);
    siteSkySize.value = new THREE.Vector2(MAP_W * CELL, MAP_H * CELL);
  }
  const RB_SKY_UNIFORMS = "uniform sampler2D rbSky;\nuniform float rbLamp;\nuniform vec2 rbSkyOrigin;\nuniform vec2 rbSkySize;\n";
  // Interior-set meshes carry their own visibility in vertex alpha; grid walls
  // read the slab's, a metre out from the face, fading out towards the wall head. The hoarding stands in the middle
  // of its cells, 2 m back, and has to look further or it is as dark as the inside of a wall.
  const RB_SKY_FRAGMENT = `
    #include <aomap_fragment>
    vec2 rbSite2 = texture2D(rbSky, (vRbWorld.xz + normalize(vRbNormal).xz * RB_SKY_OUT - rbSkyOrigin) / rbSkySize).rg;
    #ifdef USE_COLOR_ALPHA
      float rbSkyVis = vColor.a;
    #else
      float rbSkyVis = mix(min(1., rbSite2.r * RB_SKY_FACE), 1., step(5.02, vRbWorld.y));
    #endif
    // Never quite black: enemies have to read against the darkest corner.
    rbSkyVis = .25 + .75 * rbSkyVis;
    reflectedLight.indirectDiffuse *= rbSkyVis;
    reflectedLight.indirectSpecular *= rbSkyVis;
    float rbUnder = 1. - smoothstep(4.9, 5.3, vRbWorld.y);
    #define RB_AIR_SHADE mix(1., .72 + .28 * rbSite2.r, rbUnder) // the haze is only as bright as the sky it can see
    reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(1., .72, .45) * (rbSite2.g * rbLamp * rbUnder * 4.4);
  `;
  function patchSky(shader, faceGain, out = .9) {
    shader.uniforms.rbSky = siteSky; shader.uniforms.rbLamp = siteLamp; shader.uniforms.rbSkyOrigin = siteSkyOrigin; shader.uniforms.rbSkySize = siteSkySize;
    shader.fragmentShader = `#define RB_SKY_FACE ${faceGain.toFixed(2)}\n#define RB_SKY_OUT ${out.toFixed(2)}\n${RB_SKY_UNIFORMS}` +
      shader.fragmentShader.replace("#include <aomap_fragment>", RB_SKY_FRAGMENT);
  }

  // The site's floodlights: where each hangs, what it points at. No real lights: their light and its
  // shadows are baked (bake-street-light.py reads this list), so bake again after changing it. The
  // one with `post: 0` is the light tower already in the set. `rests`: how high what it stands on is; without it, it is bolted to the crane.
  const WARM = [1, .74, .44], WHITE = [1, .9, .74];
  const SITE_FLOODS = [
    { at: [.6, 15, 3.4], to: [5, 0, 30], color: WHITE, power: 45 }, { at: [-1.4, 15, 2.4], to: [-32, 0, 14], color: WHITE, power: 45 },
    { at: [1.4, 15, 2.4], to: [34, 0, 16], color: WHITE, power: 45 }, { at: [0, 15, .6], to: [0, 0, -26], color: WHITE, power: 28 },
    { at: [-18, 6.4, 38.9], to: [-18, 0, 54], color: WARM, power: 24, post: 0 },
    { at: [-47.2, 10.6, 50], to: [-34, 0, 66], color: WARM, power: 30, rests: 8.02 }, { at: [47.2, 10.6, 28], to: [30, 0, 42], color: WARM, power: 30, rests: 8.02 },
    { at: [-12.4, 9.5, 71.6], to: [-2, 0, 90], color: WARM, power: 30, rests: 5.1 }, { at: [23.6, 9.5, 71.6], to: [34, 0, 88], color: WARM, power: 26, rests: 5.1 },
    { at: [-35.6, 9.5, 95.6], to: [-46, 0, 108], color: WARM, power: 26, rests: 5.1 }, { at: [24.4, 9.5, 95.6], to: [14, 0, 112], color: WARM, power: 30, rests: 5.1 },
  ];
  /** The floodlights and what holds them up, lit glass, and plain beams for when lamp_light.ts is not drawing them. */
  function buildSiteFloods(THREE, scene) {
    const m = new THREE.Matrix4(), one = new THREE.Vector3(1, 1, 1), all = [];
    const steel = new THREE.MeshStandardMaterial({ color: 0x23272a, roughness: .55, metalness: .5 }), galv = new THREE.MeshStandardMaterial({ color: 0x858b8c, roughness: .5, metalness: .6 });
    const glass = new THREE.MeshStandardMaterial({ color: 0x9a9a92, emissive: 0xffd9a0, emissiveIntensity: 0, roughness: .25 }); layerSurface(glass, 1);
    const make = (name, geometry, material, list, place) => {
      const mesh = new THREE.InstancedMesh(geometry, material, list.length);
      list.forEach((f, i) => { place(f); mesh.setMatrixAt(i, m); });
      mesh.name = `Site floodlights / ${name}`; mesh.userData.noInstancing = true; mesh.frustumCulled = false; scene.add(mesh); all.push(mesh);
      return mesh;
    };
    // +z down the beam and x level, so no lamp hangs askew in its yoke.
    const facing = (f, pitched = true) => {
      const way = new THREE.Vector3(...f.to).sub(new THREE.Vector3(...f.at)); if (!pitched) way.y = 0; way.normalize();
      const x = new THREE.Vector3(0, 1, 0).cross(way).normalize();
      return { way, turn: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, way.clone().cross(x), way)) };
    };
    const turned = (f, off, scale = one) => { const { way, turn } = facing(f); m.compose(new THREE.Vector3(...f.at).addScaledVector(way, off), turn, scale); };
    const hung = SITE_FLOODS.filter((f) => f.post !== 0);

    // Everything solid goes into two still meshes: dark housings, galvanised steel.
    const dark = [], bright = [], V = (...p) => new THREE.Vector3(...p), UP = V(0, 1, 0), spin = new THREE.Quaternion();
    const add = (list, geometry, at) => { const g = geometry.index ? geometry.toNonIndexed() : geometry.clone(); if (at) g.applyMatrix4(at); list.push(g); };
    const block = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
    const bar = (list, from, to, r, sides = 10) => { const way = to.clone().sub(from), long = way.length();
      add(list, new THREE.CylinderGeometry(r, r, long, sides), new THREE.Matrix4().compose(from.clone().addScaledVector(way, .5), spin.setFromUnitVectors(UP, way.normalize()), one)); };
    const plate = (list, x, y, z, half) => { // a foot, bolted down
      add(list, block(half * 2, .025, half * 2, x, y + .0125, z));
      for (const i of [-1, 1]) for (const k of [-1, 1]) add(list, new THREE.CylinderGeometry(.018, .018, .03, 6).translate(x + i * half * .72, y + .04, z + k * half * .72));
    };
    const outline = new THREE.Shape(), W = .555, H = .29, R = .07;
    outline.moveTo(-W + R, -H); outline.lineTo(W - R, -H); outline.quadraticCurveTo(W, -H, W, -H + R); outline.lineTo(W, H - R); outline.quadraticCurveTo(W, H, W - R, H);
    outline.lineTo(-W + R, H); outline.quadraticCurveTo(-W, H, -W, H - R); outline.lineTo(-W, -H + R); outline.quadraticCurveTo(-W, -H, -W + R, -H);
    const head = [new THREE.ExtrudeGeometry(outline, { depth: .09, bevelEnabled: true, bevelThickness: .02, bevelSize: .02, bevelSegments: 2, curveSegments: 5 }).translate(0, 0, -.18), block(.5, .3, .1, 0, 0, -.32)];
    for (let i = -8; i <= 8; i++) head.push(block(.012, .48, .1, i * .06, 0, -.24)); // cooling fins
    head.push(block(1.14, .012, .16, 0, .302, .0), block(.012, .2, .13, -.565, .2, -.01), block(.012, .2, .13, .565, .2, -.01)); // hood
    const yoke = [block(1.3, .05, .06, 0, -.5, -.14)];
    for (const s of [-1, 1]) yoke.push(block(.018, .54, .06, s * .641, -.25, -.14), new THREE.CylinderGeometry(.045, .045, .06, 12).rotateZ(Math.PI / 2).translate(s * .625, 0, -.14));
    for (const f of hung) {
      const at = V(...f.at), foot = at.clone().addScaledVector(facing(f, false).way, -.14); foot.y -= .5;
      const place = new THREE.Matrix4().compose(at, facing(f).turn, one), stand = new THREE.Matrix4().compose(at, facing(f, false).turn, one);
      for (const g of head) add(dark, g, place);
      for (const g of yoke) add(bright, g, stand);
      if (f.rests !== undefined) {
        const tall = foot.y - f.rests;
        bar(bright, V(foot.x, f.rests, foot.z), foot, .045, 12);
        if (tall > 3) { // a mast on a wall block: foot plate and gussets
          plate(bright, foot.x, f.rests, foot.z, .2);
          for (let k = 0; k < 4; k++) add(bright, new THREE.CylinderGeometry(.0, .14, .34, 3).scale(1, 1, .12).translate(.045, .17, 0), new THREE.Matrix4().makeRotationY(k * Math.PI / 2).setPosition(foot.x, f.rests + .02, foot.z));
        } else for (let k = 0; k < 3; k++) { // on the scaffold boards: a tripod
          const a = k * 2.0944 + .5, toe = V(foot.x + Math.cos(a) * .46, f.rests + .02, foot.z + Math.sin(a) * .46);
          bar(bright, V(foot.x, f.rests + 1.05, foot.z), toe, .018, 8); bar(bright, V(foot.x, f.rests + .3, foot.z), toe.clone().lerp(V(foot.x, f.rests + 1.05, foot.z), .28), .01, 6);
          plate(bright, toe.x, f.rests, toe.z, .05);
        }
      } else {
        // On the crane: two rails bolted across the face of the mast, an arm out to the lamp and a strut under it.
        const side = Math.abs(f.at[0]) > 1 ? V(Math.sign(f.at[0]), 0, 0) : V(0, 0, Math.sign(f.at[2] - 2)), along = V(side.z, 0, side.x), mid = V(0, 0, 2).addScaledVector(side, .9);
        for (const y of [foot.y - .06, foot.y - .72]) {
          bar(bright, mid.clone().addScaledVector(along, -1).setY(y), mid.clone().addScaledVector(along, 1).setY(y), .036, 8);
          for (const s of [-.8, .8]) { const c = mid.clone().addScaledVector(along, s).addScaledVector(side, -.05); add(bright, block(.2, .13, .2, c.x, y, c.z)); }
        }
        const root = foot.clone().sub(mid).dot(along), near = (y) => mid.clone().addScaledVector(along, root).setY(y);
        bar(bright, near(foot.y - .06), foot.clone().setY(foot.y - .06).addScaledVector(side, .06), .034, 8);
        bar(bright, near(foot.y - .72), foot.clone().setY(foot.y - .08), .024, 8);
        bar(bright, foot.clone().setY(foot.y - .1), foot.clone(), .05, 10);
      }
    }
    // The small lamps of the set, over the office door and the street exits, only touched the air: give each an arm and a foot.
    for (const [x, y, z, back] of [[16.5, 10.32, 70.5, .26], [19.5, 10.32, 70.5, .26], ...[-44, 0, 44].flatMap((x) => [[x - 3, 9.45, 118.08, .06], [x + 3, 9.45, 118.08, .06]])]) {
      plate(bright, x, y, z - back, .07); bar(bright, V(x, y, z - back), V(x, y + .1, z - back), .02, 8); bar(bright, V(x, y + .1, z - back), V(x, y + .24, z), .02, 8);
    }
    const weld = (name, list, material) => {
      const g = new THREE.BufferGeometry(), size = list.reduce((n, p) => n + p.attributes.position.count, 0);
      for (const [key, n] of [["position", 3], ["normal", 3], ["uv", 2]]) { const a = new Float32Array(size * n); let at = 0; for (const p of list) { a.set(p.attributes[key].array, at); at += p.attributes[key].array.length; } g.setAttribute(key, new THREE.BufferAttribute(a, n)); }
      const mesh = new THREE.Mesh(g, material); mesh.name = `Site floodlights / ${name}`; mesh.userData.noInstancing = true; mesh.castShadow = mesh.receiveShadow = true; scene.add(mesh);
    };
    weld("housings", dark, steel); weld("mountings", bright, galv);
    const lit = make("glass", new THREE.PlaneGeometry(1.02, .5), glass, hung, (f) => turned(f, -.065));
    // A beam is a cone with its narrow end in the lamp; it thins with distance and at its rim.
    const cone = new THREE.CylinderGeometry(.35, 1, 1, 24, 1, true); cone.rotateX(-Math.PI / 2); cone.translate(0, 0, .5);
    const air = new THREE.ShaderMaterial({
      uniforms: { uGain: { value: 0 } }, transparent: true, depthWrite: false, side: THREE.FrontSide, blending: THREE.AdditiveBlending, fog: false,
      vertexShader: `varying float vH; varying vec3 vN, vV; varying vec3 vC; varying float vAside;
        void main() { vH = position.z; vC = instanceColor; vec4 p = modelMatrix * instanceMatrix * vec4(position, 1.);
          vN = mat3(instanceMatrix) * vec3(position.xy / max(length(position.xy), 1e-3), 0.); vV = cameraPosition - p.xyz;
          // Seen end on, a cone is only a blot: it shows from the side.
          vec3 at = instanceMatrix[3].xyz; vAside = length(cross(normalize(instanceMatrix[2].xyz), normalize(cameraPosition - at))); gl_Position = projectionMatrix * viewMatrix * p; }`,
      fragmentShader: `varying float vH; varying vec3 vN, vV; varying vec3 vC; varying float vAside; uniform float uGain;
        void main() { float f = abs(dot(normalize(vN), normalize(vV))), near = smoothstep(1., 7., length(vV));
          gl_FragColor = vec4(vC * uGain * f * f * f * pow(1. - vH, 3.) * smoothstep(0., .22, vH) * .8 * near * smoothstep(.55, 1., vAside), 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    const beams = make("beams", cone, air, SITE_FLOODS, (f) => turned(f, 0, new THREE.Vector3(5.5, 5.5, 16)));
    SITE_FLOODS.forEach((f, i) => beams.setColorAt(i, new THREE.Color(...f.color)));
    beams.renderOrder = 3;
    /** Puts single lamps out (by their place in SITE_FLOODS); an empty list lights them all again. */
    scene.userData.siteFloodsOut = (list) => {
      SITE_FLOODS.forEach((f, i) => { f.out = list.includes(i); });
      for (const [mesh, floods, off, size] of [[lit, hung, -.065, one], [beams, SITE_FLOODS, 0, new THREE.Vector3(5.5, 5.5, 16)]]) {
        floods.forEach((f, i) => { turned(f, off, list.includes(SITE_FLOODS.indexOf(f)) ? new THREE.Vector3(1e-5, 1e-5, 1e-5) : size); mesh.setMatrixAt(i, m); });
        mesh.instanceMatrix.needsUpdate = true;
      }
    };
    /** 0..1 how brightly they burn, and how much of it the air shows. */
    scene.userData.siteFloods = (on, haze) => { glass.emissiveIntensity = on * 9; air.uniforms.uGain.value = on * haze; beams.visible = on > 0 && !scene.userData.lampLight; };
  }

  // The baked light of the street and the site. `sky` holds an average (alpha) and a direction (rgb) per spot; `lamp`
  // and `sun` hold a colour in their lower half and its direction in the upper half. The numbers
  // are the grid of src/scripts/bake-street-light.py. Sampling happens a little off the surface.
  const RB_STREET_UNIFORMS = `
    varying vec3 vRbStreet;
    uniform highp sampler3D rbStreetSky, rbStreetLamp, rbStreetSun;
    uniform vec4 rbStreetAmount; uniform vec3 rbStreetSunColor;
    vec3 rbStreetPair(highp sampler3D vol, vec3 at, vec3 n) {
      float d = float(textureSize(vol, 0).z), w = clamp(at.z * .5, .5 / d, .5 - .5 / d);
      vec3 c = max((texture(vol, vec3(at.xy, w)).rgb * 255. - 2.) / 252., 0.), way = (texture(vol, vec3(at.xy, w + .5)).rgb * 255. - 2.) / 252. * 4. - 2.;
      return c * c * max(1. + dot(way, n), 0.);
    }
  `;
  const streetFragment = (floor, lift) => `
    if (rbStreetAmount.x > 0.) {
      vec3 sN = inverseTransformDirection(normal, viewMatrix), sP = vRbStreet + sN * .32;
      float sIn = smoothstep(-44., -42., vRbStreet.z) * (1. - smoothstep(231., 234., vRbStreet.z)) * (1. - smoothstep(73.5, 76., abs(vRbStreet.x))) * (1. - smoothstep(30., 38., vRbStreet.y));
      vec3 sAt = vec3((sP.x + 76.) / 152., (sP.z + 44.) / 278., (log(max(sP.y - .12, 0.) / 3.16 + 1.) / .105 + .5) / 26.);
      float sOut = sIn * smoothstep(119., 124., vRbStreet.z); // the site has its own, finer sky shade
      if (sOut > 0.) {
      vec4 sSky = (texture(rbStreetSky, sAt) * 255. - 2.) / 252.;
      float sSeen = max(sSky.a + dot(sSky.rgb * 2. - 1., sN), 0.) / (.5 + .5 * sN.y + .175 * (1. - sN.y));
      sSeen = mix(1., ${floor.toFixed(2)} + ${(1 - floor).toFixed(2)} * pow(min(sSeen, 1.1), 1.6) * ${lift.toFixed(2)}, sOut * rbStreetAmount.x);
      reflectedLight.indirectDiffuse *= sSeen; reflectedLight.indirectSpecular *= sSeen;
      }
      vec3 sExtra = rbStreetPair(rbStreetSun, sAt, sN) * rbStreetSunColor;
      if (rbStreetAmount.y > 0.) sExtra += rbStreetPair(rbStreetLamp, sAt, sN) * rbStreetAmount.y;
      reflectedLight.indirectDiffuse += material.diffuseColor * sExtra * sIn;
    }
  `;
  // `floor` = the least sky anything keeps, `lift` = open spots gain what the corners lose, so the
  // street keeps its overall brightness and gains depth instead of just going dark.
  function useStreet(shader, floor, lift) {
    const s = atmo.street;
    shader.uniforms.rbStreetSky = s.sky; shader.uniforms.rbStreetLamp = s.lamp; shader.uniforms.rbStreetSun = s.sun;
    shader.uniforms.rbStreetAmount = s.amount; shader.uniforms.rbStreetSunColor = s.sunColor;
    shader.vertexShader = "varying vec3 vRbStreet;\n" + shader.vertexShader.replace("#include <worldpos_vertex>", `#include <worldpos_vertex>
      { vec4 rbSp = vec4(transformed, 1.);
      #ifdef USE_INSTANCING
        rbSp = instanceMatrix * rbSp;
      #endif
      vRbStreet = (modelMatrix * rbSp).xyz; }`);
    shader.fragmentShader = RB_STREET_UNIFORMS + shader.fragmentShader.replace("#include <aomap_fragment>", "#include <aomap_fragment>\n" + streetFragment(floor, lift));
  }
  // Rain on things. It goes in after the normal is known, so one block can darken the colour, take the
  // roughness down and push the normal. `kind`: "world" (walls run, flat tops ripple), "own" (the same,
  // for site walls that already darken by themselves), "coat" (paint and glass: beads and runs) and
  // "body" (beads that travel with the limbs, because they are laid out on the unposed body).
  const RB_WET_UNIFORMS = `
    varying vec3 vRbRain, vRbSkin;
    uniform highp sampler2D rbRainTop; uniform vec4 rbRainBox, rbFall;
    float rwHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
    // All three return a push on the surface in xy and how much of it is water in z.
    vec3 rwBeads(vec2 p) {
      vec2 c = floor(p), f = fract(p) - .5; float h = rwHash(c), k = fract(h * 7.3 + rbFall.z * (.04 + .12 * h));
      f -= (vec2(rwHash(c + 3.1), rwHash(c + 9.7)) - .5) * .5;
      float r = (.13 + .2 * h) * smoothstep(0., .12, k) * (1. - smoothstep(.94, 1., k)), m = smoothstep(r, r * .55, length(f)) * step(.3, rwHash(c + 5.3));
      return vec3(f / max(r, .02) * m, m);
    }
    vec3 rwRuns(vec2 p, float cols) {
      float x = p.x * cols + (rwNoise(p * vec2(1.7, 2.3)) - .5) * 1.3, c = floor(x), f = fract(x) - .5, h = rwHash(vec2(c, 4.1)), h2 = rwHash(vec2(c, 9.2));
      float v = fract(p.y * (.35 + .5 * h) + rbFall.z * (.35 + .6 * h2) + h * 17.), w = .1 + .16 * h2 * (1. - v * .6);
      float m = smoothstep(w, w * .35, abs(f)) * step(.4, h) * smoothstep(0., .025, v) * (1. - smoothstep(.15, .9, v));
      return vec3(f / w * m, 0., m);
    }
    vec2 rwRings(vec2 p) {
      vec2 g = vec2(0.);
      for (int i = 0; i < 5; i++) {
        // As in footage: rings open to a forearm across, three or four crests deep, run through one another and are gone in a second.
        float z = i < 2 ? 2.3 + .5 * float(i) : 2.9 + 1.2 * float(i);
        vec2 q = p * z + float(i) * 13.7, c = floor(q), f = fract(q) - .5;
        float h = rwHash(c), t = rbFall.z * (i < 2 ? 1. + .5 * h : 1.7 + h) + h * 9., n = floor(t), k = t - n;
        f -= (vec2(rwHash(c + n), rwHash(c.yx + n + 3.)) - .5) * .3;
        float d = length(f), r = d - k * .4, w = r + .055;
        float m = rwHash(c.yx * 1.7 + n + 7.), far = .16 + .26 * m; r = d - k * far; w = r + .05;
        g += f / max(d, .01) * sin(r * (92. - 34. * k)) * exp(-w * w * (520. - 260. * k)) * (1. - k) * (1. - k) * smoothstep(0., .08, k) * (.5 + 2.1 * m * m) * (.72 + .28 * (f.x * f.x - f.y * f.y) / max(d * d, 1e-4) * (h > .5 ? 1. : -1.)) * step(d, .5);
      }
      return g;
    }
  `;
  // Bodies already fill nearly every texture slot there is (16), so they add their noise up the long way.
  const wetNoise = (kind) => kind !== "body" ? `${RB_LATTICE_GLSL}\n#define rwNoise rbNoise\n` : `
    float rwHash(vec2 p);
    float rwNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
      return mix(mix(rwHash(i), rwHash(i + vec2(1., 0.)), f.x), mix(rwHash(i + vec2(0., 1.)), rwHash(i + vec2(1.)), f.x), f.y); }
  `;
  const wetFragment = (kind) => `
    if (rbFall.x > .004) {
      vec3 rwN = inverseTransformDirection(nonPerturbedNormal, viewMatrix); // the plain face: bumps would scatter the runs
      float rwFar = length(vViewPosition), rwUp = smoothstep(.55, .85, rwN.y), rwSide = 1. - smoothstep(.35, .75, abs(rwN.y));
      // Open to the sky? Asked a hand's width off the face, so a wall is not in its own way.
      // And again further out: a cornice does not keep a house front dry when the wind blows.
      float rwRoof = texture2D(rbRainTop, (vRbRain.xz + rwN.xz * .4 - rbRainBox.xy) * rbRainBox.zw).r;
      float rwRoof2 = texture2D(rbRainTop, (vRbRain.xz + rwN.xz * 1.6 - rbRainBox.xy) * rbRainBox.zw).r;
      float rwOpen = max(1. - smoothstep(.12, .6, rwRoof - vRbRain.y - rwN.y * .1), .85 * rwSide * (1. - smoothstep(.12, .6, rwRoof2 - vRbRain.y)));
      vec3 rwPush = vec3(0.), rwAcross = normalize(cross(vec3(0., 1., .001), rwN) + 1e-5);
      ${kind === "body" ? `
        // Whoever is out in this is soaked, and stays soaked for a while under a roof.
        float rwWet = rbFall.x * (.55 + .45 * max(rwUp, rwOpen * .5 + .5 * rwSide));
        // Cloth drinks it: it goes dark and a little smooth, deepest where it lies open to the sky. Only what is hard and smooth carries beads.
        float rwHard = max(1. - smoothstep(.4, .6, roughnessFactor), metalnessFactor);
        diffuseColor.rgb *= 1. - mix(.52, .3, rwHard) * rwWet * (.7 + .3 * rwNoise(vRbSkin.xy * 9.));
        roughnessFactor = mix(roughnessFactor, min(roughnessFactor, mix(.44, .22, rwHard)), rwWet * .85);
        float rwNear = rwWet * (1. - smoothstep(4., 9., rwFar));
        if (rwNear > .01) {
          vec2 rwAt = rwUp > .5 ? vRbSkin.xz : vec2(vRbSkin.x + vRbSkin.z, vRbSkin.y);
          vec3 rwB = rwBeads(rwAt * 62.), rwR = rwRuns(rwAt * 1.6, 15.) * rwSide * (.35 + .65 * rwOpen * rbFall.y);
          rwB *= rwHard; rwR *= .25 + .75 * rwHard;
          float rwM = max(rwB.z, rwR.z) * rwNear;
          rwPush = (rwAcross * (rwB.x + rwR.x) + vec3(0., rwB.y, 0.)) * .62 * rwNear;
          roughnessFactor = mix(roughnessFactor, .06, rwM); 
        }` : `
        float rwWet = rbFall.x * rwOpen * step(-.4, rwN.y);
        #ifdef RB_LAID
          diffuseColor.a *= 1. - .62 * rwWet * rwUp; // dust and chalk soak through and the wet slab shows
        #endif
        ${kind === "coat" ? "" : `diffuseColor.rgb *= 1. - ${kind === "own" ? ".12" : "mix(.3, .52, rwUp)"} * rwWet * (1. - metalnessFactor * .6);
        roughnessFactor = mix(roughnessFactor, min(roughnessFactor, mix(.36, .17, rwUp)), rwWet * mix(.75, .92, rwUp));`}
        float rwNear = rwWet * (1. - smoothstep(${kind === "coat" ? "7., 14." : "14., 26."}, rwFar));
        if (rwNear > .01) {
          vec2 rwWall = vec2(abs(rwN.x) > abs(rwN.z) ? vRbRain.z * -sign(rwN.x) : vRbRain.x * sign(rwN.z), vRbRain.y);
          if (rwSide > .01) {
            vec3 rwR = rwRuns(rwWall, ${kind === "coat" ? "11." : "7."}) * rwSide;
            float rwM = rwR.z * rwNear * (.3 + .7 * rbFall.y);
            rwPush += rwAcross * rwR.x * .8 * rwNear;
            // The lit edge is painted as well as bent: on a wall in shade there is nothing to catch.
            diffuseColor.rgb = diffuseColor.rgb * (1. - .4 * rwM) + .16 * max(rwR.x, 0.) * rwM; roughnessFactor = mix(roughnessFactor, .1, rwM);
          }
          ${kind === "coat" ? `
          vec3 rwB = rwBeads((rwUp > .3 ? vRbRain.xz : rwWall) * 46.) * (1. - smoothstep(2., 5., rwFar)); // further off they are finer than a pixel and only sparkle
          rwPush += (rwUp > .3 ? vec3(rwB.x, 0., rwB.y) : rwAcross * rwB.x + vec3(0., rwB.y, 0.)) * .55 * rwNear;
          ` : ""}
          if (rwUp > .01) {
            // Standing water gathers in the hollows; the rest is a film that every drop breaks.
            float rwPool = ${kind === "coat" ? ".25" : "smoothstep(.5 - .09 * rbFall.y, .66 - .07 * rbFall.y, rwNoise(vRbRain.xz * .27 + 3.) * .65 + .35 * rwNoise(vRbRain.xz * .9)) * step(vRbRain.y, .3)"};
            normal = normalize(mix(normal, nonPerturbedNormal, rwPool * rwNear * rwUp));
            roughnessFactor = mix(roughnessFactor, .07, rwPool * rwNear * rwUp);
            vec2 rwRing = vec2(0.); float rwRingK = rbFall.y * rwUp * rwNear * rwPool * (1. - smoothstep(4., 11., rwFar));
            if (rwRingK > .004) rwRing = rwRings(vRbRain.xz) * rwRingK * .32;
            rwPush += vec3(rwRing.x, 0., rwRing.y);
            ${kind !== "world" ? "" : `if (vRbRain.y < .3) {
              vec3 rwWk = rbWakeAt(vRbRain.xz); float rwOff = rwWk.z * (1. - rwPool) * rwNear * rwUp;
              rwPush += vec3(rwWk.x, 0., rwWk.y) * (.3 + .7 * rwPool) * rwNear * rwUp;
              diffuseColor.rgb *= 1. + .25 * rwOff; roughnessFactor = mix(roughnessFactor, .6, rwOff * .6);
            }`}
          }
        }`}
      normal = normalize(normal + mat3(viewMatrix) * rwPush);
    }
  `;
  /** Occlusion, roughness and metal usually sit in one picture, which three reads once for each. Read it once. */
  function shareSurfaceMap(THREE, m) {
    const map = m.roughnessMap, C = THREE.ShaderChunk;
    if (!map || (m.aoMap !== map && m.metalnessMap !== map)) return;
    if (!C.aomap_fragment.includes("RB_AO_SHARED")) {
      C.aomap_fragment = C.aomap_fragment.replace("texture2D( aoMap, vAoMapUv ).r", "RB_AO_READ");
      C.aomap_fragment = "#ifdef RB_AO_SHARED\n#define RB_AO_READ texelRoughness.r\n#else\n#define RB_AO_READ texture2D( aoMap, vAoMapUv ).r\n#endif\n" + C.aomap_fragment;
      C.metalnessmap_fragment = C.metalnessmap_fragment.replace("texture2D( metalnessMap, vMetalnessMapUv )", "RB_METAL_READ");
      C.metalnessmap_fragment = "#ifdef RB_METAL_SHARED\n#define RB_METAL_READ texelRoughness\n#else\n#define RB_METAL_READ texture2D( metalnessMap, vMetalnessMapUv )\n#endif\n" + C.metalnessmap_fragment;
    }
    m.defines = { ...m.defines };
    if (m.aoMap === map) m.defines.RB_AO_SHARED = "";
    if (m.metalnessMap === map) m.defines.RB_METAL_SHARED = "";
    m.needsUpdate = true;
  }
  const soaked = new WeakSet();
  function soak(THREE, material, kind) {
    if (soaked.has(material)) return;
    soaked.add(material);
    shareSurfaceMap(THREE, material);
    if (window.__rbLite) return; // the lowest graphics level: rain falls, but nothing gets wet close up
    if (!atmo.rain.top.value) { atmo.rain.top.value = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); atmo.rain.top.value.needsUpdate = true; }
    const prev = material.onBeforeCompile, key = `${material.customProgramCacheKey()}|rb-wet-${kind}`;
    material.customProgramCacheKey = () => key;
    material.onBeforeCompile = function (shader, renderer) {
      prev.call(this, shader, renderer);
      const w = atmo.rain;
      if (kind !== "body") useLattice(THREE, shader);
      if (kind === "world") useWake(THREE, shader);
      shader.uniforms.rbRainTop = w.top; shader.uniforms.rbRainBox = w.box; shader.uniforms.rbFall = w.state;
      shader.vertexShader = "varying vec3 vRbRain, vRbSkin;\n" + shader.vertexShader.replace("#include <worldpos_vertex>", `#include <worldpos_vertex>
        { mat4 rwM = modelMatrix;
        #ifdef USE_INSTANCING
          rwM = modelMatrix * instanceMatrix;
        #endif
        vRbRain = (rwM * vec4(transformed, 1.)).xyz;
        #ifdef USE_SKINNING
          rwM = modelMatrix * skinMatrix;
        #endif
        vRbSkin = position * length(rwM[0].xyz); }`); // metres on the unposed body
      shader.fragmentShader = wetNoise(kind) + RB_WET_UNIFORMS + (kind === "world" ? RB_WAKE_GLSL : "") + shader.fragmentShader.replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\n" + wetFragment(kind));
    };
    material.needsUpdate = true;
  }
  /** The last word on the finished world: whatever was added along the way (machines, signs, the statue) is lit and shaded like the
   *  rest and takes the sun's shadows. A new prop needs nothing of its own as long as it is in the scene by then. */
  function settleWorld(THREE, root) {
    const far = /^(DistantSkyline|Pet store exterior)$/;
    const visit = (o) => {
      if (far.test(o.name) || o.userData.rbActor) return;
      if (o.isMesh && !o.receiveShadow) o.receiveShadow = [o.material].flat().every((m) => m?.isMeshStandardMaterial && !(m.emissiveIntensity > .5 && m.emissive.getHex() && !m.emissiveMap));
      if (o.isMesh) lightStreet(THREE, { traverse: (each) => each(o) });
      o.children.forEach(visit);
    };
    visit(root);
  }
  /** Let the weather reach everything that stands still under `root`. Call once the world is built. */
  function soakWorld(THREE, root) {
    root.traverse((o) => {
      if (!o.isMesh || o.userData.rbActor) return;
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
        if (!m?.isMeshStandardMaterial) continue;
        const key = m.customProgramCacheKey();
        if (key.startsWith("rb-site-floor")) { shareSurfaceMap(THREE, m); continue; } // the slab has its own puddles
        soak(THREE, m, /saloon|district-rooms/.test(key) ? "coat" : /rb-construction/.test(key) ? "own" : "world");
      }
    });
  }

  // Machines, signs and props on the site come from other kits, so they do not carry the set's own sky shade. Without this
  // they were lit by the whole sky under a deck, brighter than the slab they stand on. On the street it does nothing.
  const RB_PROP_SKY = `
    #include <aomap_fragment>
    {
      vec3 propOut = inverseTransformDirection(normal, viewMatrix);
      vec2 propAt = (vRbStreet.xz + propOut.xz * .7 - rbSkyOrigin) / rbSkySize;
      float propIn = (1. - smoothstep(119., 121., vRbStreet.z)) * (1. - smoothstep(4.9, 5.3, vRbStreet.y));
      if (propIn > 0. && all(greaterThan(propAt, vec2(0.))) && all(lessThan(propAt, vec2(1.)))) {
        vec2 propSite = texture2D(rbSky, propAt).rg;
        float propVis = mix(1., .25 + .75 * min(1., propSite.r * (1. + .7 * (1. - abs(propOut.y)))), propIn); // sides see more sky than the slab, as the walls do
        reflectedLight.indirectDiffuse *= propVis; reflectedLight.indirectSpecular *= propVis;
        reflectedLight.indirectDiffuse += material.diffuseColor * vec3(1., .72, .45) * (propSite.g * rbLamp * propIn * 4.4);
      }
    }
  `;
  const ownSiteShade = /rb-construction|rb-site-floor|rb-set2/; // these read it themselves
  const streetMaterials = new WeakSet();
  /** Give everything under `root` its baked light, on the street and on the site. Call when it is built. */
  function lightStreet(THREE, root) {
    useSiteSky(THREE);
    root.traverse((o) => {
      if (!o.isMesh || o.userData.rbActor) return;
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
        if (!m?.isMeshStandardMaterial || streetMaterials.has(m) || actorMaterials.has(m)) continue;
        streetMaterials.add(m);
        const prev = m.onBeforeCompile, was = m.customProgramCacheKey(), own = ownSiteShade.test(was) || /^Exterior \//.test(m.name) || /^Exterior \//.test(o.name), key = `${was}|rb-street${own ? "" : "-prop"}`;
        m.customProgramCacheKey = () => key;
        m.onBeforeCompile = function (shader, renderer) {
          prev.call(this, shader, renderer);
          if (!own) {
            shader.uniforms.rbSky = siteSky; shader.uniforms.rbLamp = siteLamp; shader.uniforms.rbSkyOrigin = siteSkyOrigin; shader.uniforms.rbSkySize = siteSkySize;
            shader.fragmentShader = RB_SKY_UNIFORMS + shader.fragmentShader.replace("#include <aomap_fragment>", RB_PROP_SKY);
          }
          useStreet(shader, .17, 2.1);
        };
        m.needsUpdate = true;
      }
    });
  }

  // Characters and guns: they take the sun's shadow map like the world does, and the
  // same baked sky visibility as the slab, so they darken under the deck and against
  // walls instead of staying lit by the whole sky.
  const RB_ACTOR_SKY = `
    #include <aomap_fragment>
    vec2 rbActorUv = (vRbActor.xz - rbSkyOrigin) / rbSkySize;
    if (all(greaterThan(rbActorUv, vec2(0.))) && all(lessThan(rbActorUv, vec2(1.)))) {
      vec2 rbSite = texture2D(rbSky, rbActorUv).rg;
      float rbUnder = 1. - smoothstep(4.9, 5.3, vRbActor.y);
      // A higher floor than the walls have: enemies must still read in the dark.
      float rbVis = mix(1., .3 + .7 * rbSite.r, rbUnder);
      reflectedLight.indirectDiffuse *= rbVis;
      reflectedLight.indirectSpecular *= rbVis;
      reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(1., .72, .45) * (rbSite.g * rbLamp * rbUnder * 3.4);
    }
  `;
  const actorMaterials = new WeakSet();
  function patchActorMaterial(material) {
    if (actorMaterials.has(material)) return;
    actorMaterials.add(material);
    const prev = material.onBeforeCompile;
    // Read the key before replacing the hook: three's default key is the hook's source.
    const key = `${material.customProgramCacheKey()}|rb-actor3`;
    material.customProgramCacheKey = () => key;
    material.onBeforeCompile = function (shader, renderer) {
      prev.call(this, shader, renderer);
      shader.uniforms.rbSky = siteSky; shader.uniforms.rbLamp = siteLamp;
      shader.uniforms.rbNight = atmo.state; shader.uniforms.rbEdge = atmo.lines;
      shader.uniforms.rbRimGain = { value: material.userData.rimGain ?? 1 };
      shader.uniforms.rbSkyOrigin = siteSkyOrigin; shader.uniforms.rbSkySize = siteSkySize;
      shader.vertexShader = "varying vec3 vRbActor;\n" + shader.vertexShader.replace("#include <worldpos_vertex>",
        "#include <worldpos_vertex>\n  vRbActor = (modelMatrix * vec4(transformed, 1.0)).xyz;");
      shader.fragmentShader = "varying vec3 vRbActor;\n" + RB_SKY_UNIFORMS +
        "uniform vec4 rbNight, rbEdge; uniform float rbRimGain;\n" + shader.fragmentShader.replace("#include <aomap_fragment>", RB_ACTOR_SKY)
          // After dark the arena's light picks out the edge of every body, so nobody melts into the night.
          .replace("#include <opaque_fragment>", `{
            float rbRim = 1. - clamp(dot(normalize(normal), normalize(vViewPosition)), 0., 1.);
            outgoingLight += (rbEdge.rgb * .7 + .15) * rbRim * rbRim * rbRim * smoothstep(.35, 1., rbNight.w) * .55 * rbRimGain;
          }
          #include <opaque_fragment>`);
      useStreet(shader, .35, 1.4); // a higher floor, for the same reason as above
    };
    material.needsUpdate = true;
  }

  /** Light a character or gun like the world. `cast`: skinned bodies also throw a sun shadow. */
  // The player shares one texture set from boots to hard hat (bake-player.py). Its alpha is how rough each spot is, and
  // player-cloth.webp is the weave close up: a picture with mipmaps, so it fades with distance instead of crawling.
  const clothSheet = { value: null };
  // The shader's half of modules/cloth_folds.ts. Each garment carries two simulated shapes (foldA, foldB) and how the
  // surface faces in them; the numbers say how much of each is worn, left (x) and right. Without them nothing moves.
  function letFold(THREE, m) {
    m.fold ??= { foldWear: { value: new THREE.Vector4() }, foldSwingL: { value: new THREE.Vector3() }, foldSwingR: { value: new THREE.Vector3() } };
    return m.fold;
  }
  function foldVertices(shader, fold) {
    Object.assign(shader.uniforms, fold);
    shader.vertexShader = `attribute vec4 foldA, foldB; attribute vec3 foldNA, foldNB;
      uniform vec4 foldWear; uniform vec3 foldSwingL, foldSwingR;\n` + shader.vertexShader
      .replace("#include <beginnormal_vertex>", `#include <beginnormal_vertex>
        float foldSide = smoothstep(-.03, .03, position.x);
        vec2 foldOn = mix(foldWear.yw, foldWear.xz, foldSide);
        objectNormal = normalize(objectNormal + 2. * (foldNA * foldOn.x + foldNB * foldOn.y));`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>
        transformed += (foldA.xyz * foldOn.x + foldB.xyz * foldOn.y) * 1e-5 + mix(foldSwingR, foldSwingL, foldSide) * foldA.w * 1e-3;`);
  }
  /** Something lying on a garment (the pack's straps) folds with it. `fold` is that garment's material.fold. */
  function foldAlong(THREE, material, fold) {
    const prev = material.onBeforeCompile, key = (prev === THREE.Material.prototype.onBeforeCompile ? "" : material.customProgramCacheKey() + "|") + "fold-along";
    material.fold = fold;
    material.customProgramCacheKey = () => key;
    material.onBeforeCompile = function (shader, renderer) { prev.call(this, shader, renderer); foldVertices(shader, fold); };
    material.needsUpdate = true;
  }
  // Living skin, for the player, the crew and the zombies: pores and fine lines the pictures are too coarse for, light that goes
  // in and comes out red where the shadow starts, and ears that glow with the sun behind them. `mm` is the place on the skin in
  // millimetres. The pores go before they are smaller than a pixel, so past two metres it costs one comparison.
  const skinGLSL = {
    /** The functions below, put where vViewPosition is known. */
    put: (source) => source.replace("#include <clipping_planes_pars_fragment>", "#include <clipping_planes_pars_fragment>\n" + skinGLSL.head),
    head: `
      float skHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      float skNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f *= f * (3. - 2. * f); return mix(mix(skHash(i), skHash(i + vec2(1., 0.)), f.x), mix(skHash(i + vec2(0., 1.)), skHash(i + 1.), f.x), f.y); }
      vec3 skPores(vec3 n, vec2 mm, float face, float deep) {
        float wide = max(length(dFdx(mm)), length(dFdy(mm))), near = 1. - smoothstep(.35, .95, wide);
        if (near < .01) return n;
        float a = skNoise(mm * 1.05), b = skNoise(mm * vec2(.45, .62) + 7.), high = (-.055 * smoothstep(.55, .95, a) + .050 * b) * deep * near * .001;
        vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, n), r2 = cross(n, sx);
        float det = dot(sx, r1) * face;
        return normalize(abs(det) * n - sign(det) * (clamp(dFdx(high), -.0015, .0015) * r1 + clamp(dFdy(high), -.0015, .0015) * r2));
      }`,
    // amount: how much of this spot is living skin. thin: ears and nostrils.
    light: (amount, thin) => `
      #if NUM_DIR_LIGHTS > 0
        {
          vec3 skSun = directionalLights[0].direction, skCol = directionalLights[0].color * diffuseColor.rgb * (${amount});
          float skDot = dot(normal, skSun), skEdge = smoothstep(-.36, .04, skDot) * (1. - smoothstep(.04, .50, skDot));
          reflectedLight.directDiffuse += skCol * vec3(.32, .085, .045) * skEdge * .30;
          reflectedLight.directDiffuse += skCol * vec3(.85, .13, .05) * (${thin}) * pow(max(dot(normalize(vViewPosition), -skSun), 0.), 3.) * .55;
        }
      #endif`,
  };
  function workwear(THREE, root) {
    const vest = root.getObjectByName("Ch17_Vest");
    if (!vest?.isSkinnedMesh || vest.userData.siteFabric) return;
    clothSheet.value = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1); // plain until it loads
    clothSheet.value.needsUpdate = true;
    new THREE.TextureLoader().load("../assets/textures/player-cloth.webp", (t) => {
      t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; t.name = "Player cloth"; clothSheet.value = t;
    });
    // tint, how strong the scan's folds are, brightness, and what it is made of.
    const finishes = {
      Vest: [0xffffff, 1.05, 1, "knit"], Shirt: [0xb9c8d2, 1.15, 1.45, "twill"], Pants: [0xc6cccb, 1.15, 1.7, "twill"],
      Boots: [0xc4ae98, 1.1, .9, "hide"], Helmet: [0xf0b548, .8, .86, "shell"], Body: [0xffffff, .9, .96, "skin"],
    };
    for (const [part, [tint, folds, lift, kind]] of Object.entries(finishes)) {
      const mesh = root.getObjectByName("Ch17_" + part);
      if (!mesh?.material?.isMeshStandardMaterial) continue;
      const m = mesh.material.clone();
      m.color.set(tint).multiplyScalar(lift); // the scan's trousers were nearly black
      m.roughnessMap = m.metalnessMap = null;
      m.roughness = { shell: .5, skin: .55 }[kind] ?? .9;
      m.metalness = 0;
      m.normalScale.setScalar(folds);
      m.userData.rimGain = .3; // the player is always close: a strong night edge made the sleeves glow
      mesh.material = m;
      if (!m.map) continue;
      const cloth = kind === "twill" || kind === "knit";
      if (cloth) letFold(THREE, m); // Shirt, Pants and Vest
      m.customProgramCacheKey = () => "yard-fabric4-" + kind;
      m.onBeforeCompile = (shader) => {
        shader.uniforms.clothSheet = clothSheet;
        if (cloth) foldVertices(shader, m.fold);
        shader.vertexShader = "varying vec3 clothPos;\n" + shader.vertexShader.replace("#include <begin_vertex>",
          "#include <begin_vertex>\n clothPos=position;");
        shader.fragmentShader = "varying vec3 clothPos; uniform sampler2D clothSheet;\n" + (kind === "skin" && !window.__rbLite ? skinGLSL.put(shader.fragmentShader) : shader.fragmentShader).replace("#include <color_fragment>", `
          float ownRough = texture2D(map, vMapUv).a;
          #include <color_fragment>
          ${cloth ? `vec3 weave = texture2D(clothSheet, vMapUv * ${kind === "knit" ? "46." : "74."}).rgb;` : ""}
          ${kind === "knit" ? `
            float tape = smoothstep(.80, .66, ownRough); // the sewn-on strips are smoother than the knit
            diffuseColor.rgb *= 1. - .34 * (1. - weave.b) * (1. - tape);
          ` : kind === "twill" ? `
            // Dust climbs from the boots; it is laid out on the unposed body, so it moves with the legs.
            float soil = 1. - smoothstep(.06, .62, clothPos.y + .1 * sin(clothPos.x * 31. + sin(clothPos.y * 43.)));
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.165, .125, .088), .42 * soil);
            diffuseColor.rgb *= 1. + (weave.r - weave.g) * .55;
          ` : ""}
        `).replace("#include <roughnessmap_fragment>", `
          float roughnessFactor = clamp(ownRough, .12, 1.);
        `).replace("#include <normal_fragment_maps>", `
          #include <normal_fragment_maps>
          ${kind === "twill" && !window.__rbLite /* the lowest graphics level has no bumps, so no tbn */ ? "normal = normalize(normal + tbn * vec3((weave.rg - .502) * .62, 0.));" : ""}
          ${kind === "skin" && !window.__rbLite ? "normal = skPores(normal, vec2(clothPos.x * 1000. + clothPos.z * 700., clothPos.y * 1000. - clothPos.z * 400.), faceDirection, smoothstep(.2, .3, ownRough));" : ""}
        `).replace("#include <lights_fragment_end>", `
          #include <lights_fragment_end>
          ${kind === "skin" && !window.__rbLite ? `
          ${skinGLSL.light("smoothstep(.2, .3, ownRough)", "smoothstep(.066, .078, abs(clothPos.x)) * smoothstep(1.5, 1.52, clothPos.y) * step(abs(clothPos.x), .12)")}` : ""}
          ${kind === "knit" ? `
          #if NUM_DIR_LIGHTS > 0
            { // Glass beads send light back the way it came.
              float back = pow(max(dot(normalize(vViewPosition), directionalLights[0].direction), 0.), 6.);
              reflectedLight.directDiffuse += diffuseColor.rgb * directionalLights[0].color * back * smoothstep(.6, .45, ownRough) * .16;
            }
          #endif` : ""}
        `);
      };
    }
    // The waistband stood a millimetre proud of the vest at the hip and showed as a black patch: tuck it in under there.
    const trousers = root.getObjectByName("Ch17_Pants")?.geometry;
    if (trousers && !trousers.userData.tucked) {
      const p = trousers.attributes.position, n = trousers.attributes.normal;
      trousers.userData.tucked = true;
      for (let i = 0; i < p.count; i++) {
        const by = .014 * Math.min(1, Math.max(0, (p.getY(i) - .955) / .03));
        if (by) p.setXYZ(i, p.getX(i) - n.getX(i) * by, p.getY(i), p.getZ(i) - n.getZ(i) * by);
      }
      p.needsUpdate = true;
    }
    const hair = root.getObjectByName("Ch17_Hair")?.material;
    if (hair) { hair.transparent = false; hair.alphaTest = .36; }
    vest.userData.siteFabric = true;
  }

  // The Blender kits (yard-kit, yard-press, fleet, street, transit, district) and the cars carry flat vertex colours
  // and no texture. This paints wear on them: brushed or chipped paint, scratches, worn corners, road dirt. It is laid on in
  // metres in the part's own space, so it moves with the part. The sheet is the drones' (bake-drone-plate.py).
  // Kinds: coach (car paint), alloy (bare metal), gear (things you hold), laminate (flight cases: plywood under a plastic
  // skin, nothing on it rusts), timber (painted wood; its dark legs and brackets are iron), and enamel, painted steel.
  const propSheet = { value: null };
  function useWearSheet(THREE, shader) {
    if (!propSheet.value) {
      propSheet.value = new THREE.DataTexture(new Uint8Array([128, 128, 0, 255]), 1, 1); // plain until it loads
      propSheet.value.needsUpdate = true;
      new THREE.TextureLoader().load("../assets/textures/drones/plate.webp", (t) => {
        t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 2; t.name = "Prop wear"; propSheet.value = t;
      });
    }
    shader.uniforms.propSheet = propSheet;
  }
  function dressProp(THREE, material, kind) {
    if (material.userData.propFinish) return;
    material.userData.propFinish = kind;
    const prev = material.onBeforeCompile, key = (prev === THREE.Material.prototype.onBeforeCompile ? "" : material.customProgramCacheKey() + "|") + "prop-" + kind;
    material.customProgramCacheKey = () => key;
    material.onBeforeCompile = function (shader, renderer) {
      prev.call(this, shader, renderer);
      useWearSheet(THREE, shader);
      shader.vertexShader = "varying vec3 vPropPos, vPropNor; varying float vPropY;\n" + shader.vertexShader.replace("#include <worldpos_vertex>", `
        #include <worldpos_vertex>
        {
          mat4 propM = modelMatrix;
          #ifdef USE_INSTANCING
            propM = modelMatrix * instanceMatrix;
          #endif
          vPropPos = position * vec3(length(propM[0].xyz), length(propM[1].xyz), length(propM[2].xyz));
          vPropNor = objectNormal; vPropY = (propM * vec4(transformed, 1.)).y;
        }`);
      shader.fragmentShader = "varying vec3 vPropPos, vPropNor; varying float vPropY; uniform sampler2D propSheet;\n" + shader.fragmentShader.replace("#include <color_fragment>", `
        #include <color_fragment>
        vec3 propA = abs(vPropNor);
        vec2 propUv = propA.y > max(propA.x, propA.z) ? vPropPos.xz : propA.x > propA.z ? vPropPos.zy : vPropPos.xy;
        ${kind === "gear" ? "propUv *= 4.;" : ""} // things you hold are seen closer
        vec3 propFine = texture2D(propSheet, propUv * 1.7).rgb, propBroad = texture2D(propSheet, propUv.yx * .47 + .3).rgb;
        float propBend = length(fwidth(normalize(vPropNor))) / max(length(fwidth(vPropPos)), 1e-5); // rounded corners
        float propWorn = smoothstep(9., 30., propBend) * smoothstep(.3, .6, propFine.g * .6 + propBroad.g * .5);
        float propLow = 1. - smoothstep(.05, .75, vPropY + propBroad.g * .4 - .2);
        float propUp = smoothstep(.6, .95, vPropNor.y);
      ` + (kind === "coach" ? `
        // Car paint: sound, but nobody has washed it. Dust on top, road film along the sills.
        diffuseColor.rgb *= .80 + .12 * propBroad.g;
        float propFilm = clamp(propLow * (.55 + .5 * propFine.g) + propUp * (.05 + .13 * propBroad.g) + .1 * propBroad.g, 0., .85); // an even film: in patches it read as peeling paint
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.19, .155, .115), propFilm);
      ` : kind === "alloy" ? `
        diffuseColor.rgb *= (.7 + .42 * propBroad.g) * (1. + (propFine.r - .5) * .7) * (1. + propWorn * .35);
        float propFilm = clamp(propLow * .5 * propFine.g + smoothstep(.72, .9, propBroad.g) * .3, 0., .7);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.13, .085, .05), propFilm);
      ` : kind === "laminate" ? `
        // Loaded in and out of trucks for years: scuffs that show pale, corners rubbed through, dust.
        diffuseColor.rgb *= .84 + .26 * propBroad.g;
        vec3 propLong = texture2D(propSheet, propUv.yx * .83 + .61).rgb; // the same scratches again, lying down
        float propRub = smoothstep(.44, .86, propBroad.g) * .55 + .12;
        float propScuff = smoothstep(.60, .74, propLong.r) * propRub + smoothstep(.62, .78, propFine.r) * propRub * .6;
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * .5 + vec3(.155, .155, .15), clamp(propScuff + propWorn * .5, 0., .75));
        float propFilm = clamp(propLow * (.05 + .28 * propFine.g) + propUp * .28 * propBroad.g + .03, 0., .5);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.17, .15, .125), propFilm);
      ` : kind === "timber" ? `
        // Brushed-on paint: thin along the grain, flaked off to grey wood at the edges and where hands and feet go.
        float propIron = 1. - smoothstep(.02, .05, max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)));
        diffuseColor.rgb *= .80 + .30 * propBroad.g;
        float propGrain = texture2D(propSheet, propUv.yx * vec2(5.5, .9)).g * .6 + propFine.g * .4; // stretched into streaks along the plank
        float propFlake = smoothstep(.70, .75, propGrain * .62 + propBroad.g * .42 + propLow * .03 + propWorn * .22);
        vec3 propBare = mix(vec3(.30, .235, .165), vec3(.22, .195, .165), propBroad.g) * (.7 + .5 * propGrain);
        diffuseColor.rgb = mix(diffuseColor.rgb, propIron > .5 ? diffuseColor.rgb + .05 : propBare, propFlake * .9);
        float propFilm = clamp(propLow * (.25 + .35 * propFine.g) + propUp * .16 * propBroad.g, 0., .6);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.17, .145, .115), propFilm);
      ` : kind === "enamel" ? `
        // Painted steel. Paint goes first at the edges and low down, in small sharp flakes; each has a rim of rust
        // and a faint run below it. Between them the coat is sound, only chalked.
        diffuseColor.rgb *= .80 + .32 * propBroad.g;
        vec3 propTiny = texture2D(propSheet, propUv * 3.9 + .17).rgb;
        float propLoss = propTiny.g * .42 + propFine.g * .28 + propBroad.g * .30 + propLow * .055 + propWorn * .17;
        float propStain = smoothstep(.73, .85, propLoss), propChip = smoothstep(.80, .815, propLoss);
        float propRun = texture2D(propSheet, vec2(propUv.x * 2.3, propUv.y * .22) + .4).g;
        propRun = smoothstep(.72, .95, propRun) * smoothstep(.45, .8, propBroad.g) * (1. - propUp);
        vec3 propRust = mix(vec3(.052, .032, .022), vec3(.090, .058, .040), propTiny.g);
        diffuseColor.rgb = mix(diffuseColor.rgb, propRust, max(propStain * .5, propRun * .28));
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(propRust, vec3(.17, .165, .16), step(.86, propLoss + propWorn * .06)), propChip * .92);
        diffuseColor.rgb *= 1. - .22 * smoothstep(.6, .72, propFine.r);
        float propFilm = clamp(propLow * (.35 + .4 * propFine.g) + propUp * .2 * propBroad.g, 0., .7);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.16, .13, .10), propFilm);
      ` : `
        diffuseColor.rgb *= .72 + .46 * propBroad.g;
        float propChip = ${kind === "gear" ? ".6 * " : ""}smoothstep(.75, .79, propBroad.g * .55 + propFine.g * .5 + propLow * .06);
        propChip = max(propChip, propWorn * ${kind === "gear" ? ".5" : ".9"});
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(.17, .075, .035), vec3(.34, .33, .31), step(.5, propFine.g)), propChip * .85);
        diffuseColor.rgb *= 1. - .3 * smoothstep(.6, .72, propFine.r);
        float propFilm = clamp(propLow * (.4 + .4 * propFine.g) + propUp * .2 * propBroad.g, 0., .7);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.16, .13, .10), propFilm);
      `)).replace("#include <roughnessmap_fragment>", `
        #include <roughnessmap_fragment>
        roughnessFactor = clamp(roughnessFactor + (propBroad.g - .5) * .3 + (propFine.r - .5) * .3 + propFilm * .5 - propWorn * .12, .12, 1.);
      `).replace("#include <metalnessmap_fragment>", `
        #include <metalnessmap_fragment>
        metalnessFactor *= 1. - propFilm * .8;
      `);
    };
    material.needsUpdate = true;
  }
  /** Dress a whole loaded kit by its Blender material names. `made` says what the paint of a piece is on, where that is not
   *  steel: { Market: "timber" }. */
  function dressProps(THREE, root, skip = /^$/, made = {}) {
    root?.traverse((o) => {
      if (!o.isMesh) return;
      let on = "enamel";
      for (let a = o; a; a = a.parent) { if (skip.test(a.name)) return; on = made[a.name] ?? on; }
      for (const m of Array.isArray(o.material) ? o.material : [o.material])
        if (/^(Enamel|Alloy)/.test(m.name)) dressProp(THREE, m, m.name.startsWith("Alloy") ? "alloy" : on);
    });
    return root;
  }

  function shadeActor(THREE, root, cast = false) {
    useSiteSky(THREE);
    workwear(THREE, root);
    root.traverse((o) => {
      o.userData.rbActor = true; // parts that load later (weapon models) check this
      if (!o.isMesh) return;
      const lit = (Array.isArray(o.material) ? o.material : [o.material])
        .filter((m) => m?.isMeshStandardMaterial && !m.transparent);
      if (!lit.length) return; // glows, rings and auras stay as they are
      lit.forEach(patchActorMaterial);
      lit.forEach((m) => soak(THREE, m, "body"));
      o.receiveShadow = true;
      if (cast && o.isSkinnedMesh) o.castShadow = true;
    });
  }

  const RB_KIND_ID = { formwork: 0, block: 1, plywood: 2 };
  function patchConstructionSurface(THREE, material, kind) {
    const kindId = RB_KIND_ID[kind] ?? 0;
    material.customProgramCacheKey = () => `rb-construction-5-${kindId}`;
    material.onBeforeCompile = (shader) => {
      patchWorldVertex(shader);
      useLattice(THREE, shader);
      useGrain(THREE, shader);
      useAtmo(shader);
      shader.fragmentShader = `#define RB_KIND ${kindId}\n#define RB_WALL_H ${WALL_H.toFixed(2)}\n${RB_NOISE_GLSL}\n${RB_ATMO_GLSL}\n${grainGLSL()}\n` +
        shader.fragmentShader.replace("#include <map_fragment>", `
          #include <map_fragment>
          vec3 rbN = normalize(vRbNormal);
          float rbSide = step(abs(rbN.y), .5);             // 1 on vertical faces
          float rbU = abs(rbN.x) > .5 ? vRbWorld.z : vRbWorld.x;
          vec2 rbP = vec2(rbU, vRbWorld.y);
          // Each shutter panel / block / plywood sheet cured or weathered a little
          // differently. Ids line up with the texture's own seams (faces start on
          // 4 m boundaries; panels are 1 x 2 m, blocks 0.4 x 0.25 m, odd courses
          // offset half a block).
          #if RB_KIND == 1
            float rbRow = floor(vRbWorld.y / .25);
            vec2 rbCell = vec2(floor((rbU - mod(rbRow + 1., 2.) * .2) / .4), rbRow);
            float rbAmp = .13;
          #elif RB_KIND == 2
            // Plywood comes in sheets of 1.22 x 2.44 m, stood on end, the upper row staggered.
            vec2 rbPly = rbSide > .5 ? rbP : vRbWorld.xz;
            float rbCourse = floor((rbPly.y - .06) / 2.44);
            vec2 rbOnSheet = vec2(rbPly.x + rbCourse * .61, rbPly.y - .06);
            vec2 rbCell = floor(rbOnSheet / vec2(1.22, 2.44));
            float rbAmp = .10;
          #else
            vec2 rbCell = vec2(floor(rbU), floor(vRbWorld.y / 2.));
            float rbAmp = .14;
          #endif
          // Whole numbers only: a hash of the exact normal is a different number at every pixel of a
          // round pipe, and it crawls as the camera moves.
          vec2 rbFace = floor(rbN.xz + .5) * 31.7;
          float rbTone = 1. + (rbHash12(rbCell + rbFace + .5) - .5) * rbAmp;
          vec3 rbTint = mix(vec3(.985, 1., 1.02), vec3(1.035, 1., .95), rbHash12(rbCell.yx + rbFace + 7.3));
          // Broad mottling (metres) and fine speckle, both non-repeating.
          float rbMott = rbFbm(rbP * vec2(.42, .55) + rbFace);
          float rbFine = rbNoise(rbP * 3.3 + rbFace);
          vec3 rbGr = rbGrainAt(vRbWorld + rbHash12(rbCell) * (RB_KIND == 1 ? 3. : 0.), rbN, 1.7);
          #if RB_KIND != 2
            diffuseColor.rgb *= 1. + rbGr.r * 1.7;
          #else
          {
            // The scan's grain at its real size, running the long way of the sheet; another cut of it on every sheet.
            vec2 rbCut = vec2(rbOnSheet.y * .62 + rbHash12(rbCell + 3.1) * 7., rbOnSheet.x * .62 + rbHash12(rbCell.yx + 9.4) * 5.);
            float rbGrain1 = dot(texture2D(map, rbCut).rgb, vec3(.333)) / .136;
            // Birch veneer: pale, the figure soft. A year outside has greyed it, unevenly.
            vec3 rbVeneer = mix(vec3(.43, .315, .195), vec3(.36, .315, .25), smoothstep(.3, .75, rbNoise(rbPly * vec2(1.1, .5) + rbCell * 3.7)));
            diffuseColor.rgb = rbVeneer * (.60 + .40 * min(rbGrain1, 1.8));
            // Joints: a dark gap, the edge beside it knocked pale and furry; screws 9 mm across every 30 cm along it.
            vec2 rbIn = (.5 - abs(fract(rbOnSheet / vec2(1.22, 2.44)) - .5)) * vec2(1.22, 2.44);
            float rbEdge = min(rbIn.x, rbIn.y), rbPx = max(fwidth(rbPly.x), fwidth(rbPly.y)) + 1e-4;
            diffuseColor.rgb *= 1. + .16 * (1. - smoothstep(.006, .02 + rbPx, rbEdge)) * (1. - smoothstep(.006, .03, rbPx));
            diffuseColor.rgb *= 1. - .88 * (1. - smoothstep(.0022, .0022 + rbPx, rbEdge)) * min(1., .0035 / rbPx + .25);
            vec2 rbScrew = vec2(rbIn.x - .035, (fract(rbOnSheet.y / .305) - .5) * .305);
            float rbHead = length(rbScrew);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.085, .07, .055), (1. - smoothstep(.0045, .0045 + rbPx, rbHead)) * (1. - smoothstep(.004, .012, rbPx)));
            diffuseColor.rgb *= 1. - .35 * (1. - smoothstep(.0, .011, abs(rbScrew.x + (rbFine - .5) * .01))) * step(rbScrew.y, 0.) * (1. - smoothstep(.0, .11, -rbScrew.y)) * (1. - smoothstep(.004, .012, rbPx));
          }
          #endif
          vec3 rbC = diffuseColor.rgb * rbTint * rbTone * (.86 + .28 * rbMott) * (.95 + .1 * rbFine);
          // Rain streaks: run down from the wall head, only on some columns.
          // Clustered where the cap leaks (low-frequency mask), each run its own
          // length, so they gather in dirty bays instead of combing the wall.
          float rbCluster = smoothstep(.45, .8, rbNoise(vec2(rbU * .55, 2.) + rbFace));
          float rbCol = rbHash12(vec2(floor(rbU * 3.1), 3.1) + rbFace);
          float rbStreakN = rbNoise(vec2(rbU * 4.3, vRbWorld.y * .28 + rbCol * 11.));
          float rbFromTop = smoothstep(RB_WALL_H - .6 - rbCol * 3.6, RB_WALL_H - .1, vRbWorld.y);
          float rbStreak = smoothstep(.55, .9, rbStreakN) * rbFromTop * rbCluster * rbSide;
          rbC *= 1. - rbStreak * .24;
          // Shadowed, drip-stained band right under the timber cap.
          rbC *= 1. - .14 * smoothstep(RB_WALL_H - .45, RB_WALL_H - .05, vRbWorld.y) * rbSide;
          // Splash-back and damp at the foot: mud thrown up off the slab.
          float rbFootN = rbFbm(vec2(rbU * 1.4, 3.) + rbFace);
          float rbFoot = (1. - smoothstep(.02, .45 + rbFootN * .8, vRbWorld.y)) * rbSide;
          rbC = mix(rbC, rbC * vec3(.6, .54, .46), rbFoot * .8);
          // Efflorescence: salt bloom wicking up the lower wall in patches.
          float rbEff = smoothstep(.6, .8, rbFbm(rbP * vec2(.8, 1.3) + rbFace + 41.)) * (1. - smoothstep(.25, 1.7, vRbWorld.y)) * rbSide;
          rbC = mix(rbC, vec3(.62, .61, .57), rbEff * (RB_KIND == 2 ? .08 : .3));
          #if RB_KIND == 0
            // Rust below the shutter ties: pick a different leak length per
            // fixing, then let the existing mottling break up its edges.
            vec2 rbTieGrid = vec2(rbU * 2., vRbWorld.y - .625);
            vec2 rbTieID = vec2(floor(rbTieGrid.x), ceil(rbTieGrid.y));
            float rbLeak = rbHash12(rbTieID + rbFace + 14.);
            float rbDrop = rbTieID.y - rbTieGrid.y;
            float rbSpan = abs(fract(rbTieGrid.x) - .5 + (rbFine - .5) * rbDrop * .13);
            float rbTrail = (1. - smoothstep(.016, .097, rbSpan + rbDrop * .07))
                          * (1. - smoothstep(.01, .09 + .78 * rbLeak, rbDrop));
            float rbOxide = rbSide * smoothstep(.49, .89, rbLeak) * rbTrail;
            rbC = mix(rbC, rbC * vec3(.73,.35,.15), rbOxide * .86);
            // Recessed tie sockets, with a chipped lower lip. Fade the fine
            // edge as soon as its projected width drops below one pixel.
            vec2 rbSocket = (fract(rbTieGrid + vec2(0., .5)) - .5) * vec2(.5, 1.);
            float rbDist = length(rbSocket) + (rbFine - .5) * .006;
            float rbAA = max(.001, fwidth(rbDist));
            float rbDetail = rbSide * (1. - smoothstep(.008, .034, rbAA));
            float rbRecess = 1. - smoothstep(.014 - rbAA, .014 + rbAA, rbDist);
            float rbLip = 1. - smoothstep(.022 - rbAA, .022 + rbAA, rbDist);
            rbC *= 1. + rbDetail * ((rbLip - rbRecess) * clamp(-rbSocket.y * 22., -.36, .36) - .68 * rbRecess);
            // Uneven curing bands within each two-metre concrete lift.
            float rbPour = fract((vRbWorld.y + .044 * rbFine + .023 * rbMott) * .5);
            rbC *= 1. - rbSide * (.09 + .12 * rbMott) * (1. - smoothstep(.002,.044,rbPour));
          #endif
          #if RB_KIND == 1
            // Match the half-block offset above. Irregular mortar and a
            // narrow abrasion line on the raised edges disappear at distance.
            vec2 rbBrick = vec2(rbU - mod(rbRow + 1., 2.) * .2, vRbWorld.y);
            vec2 rbUnits = vec2(.4, .25);
            vec2 rbEdgeDist = (.5 - abs(fract(rbBrick / rbUnits) - .5)) * rbUnits;
            float rbJoint = min(rbEdgeDist.x, rbEdgeDist.y) + .005 * (rbFine - .5);
            float rbPixel = max(.001, fwidth(rbJoint));
            float rbClose = rbSide * (1. - smoothstep(.004, .024, rbPixel));
            float rbGap = 1. - smoothstep(.003 - rbPixel, .006 + rbPixel, rbJoint);
            float rbWear = 1. - smoothstep(.006, .012 + rbPixel, rbJoint);
            rbC *= 1. + rbClose * (.27 * (rbWear - rbGap) - .55 * rbGap);
          #endif
          // Weather: running water darkens the face, most of all where it already streaks.
          float rbWetWall = rbState.x * rbSide * (.35 + .65 * max(rbStreakN, rbFoot));
          rbC *= 1. - .34 * rbWetWall;
          diffuseColor.rgb = rbC;
        `).replace("#include <roughnessmap_fragment>", `
          #include <roughnessmap_fragment>
          roughnessFactor = clamp(roughnessFactor - rbFoot * .18 - rbStreak * .08 + (rbTone - 1.) * .6, .45, 1.);
          roughnessFactor = mix(roughnessFactor, .3, rbWetWall * .75);
        `).replace("#include <normal_fragment_maps>", `
          #include <normal_fragment_maps>
          #if RB_KIND != 2
            normal = normalize(normal + rbGrainBump(rbGr, rbN, 1.));
          #endif
        `).replace("#include <emissivemap_fragment>", `
          #include <emissivemap_fragment>
          #if RB_KIND != 2
          {
            // The arena under the building site: a conduit along the wall head, and a riser here
            // and there. Whole four-metre runs are dead, so it reads as wiring and not as trim.
            float rbBay = floor(rbU / 4.), rbId = rbHash12(vec2(rbBay, 5.) + rbFace);
            vec2 rbH = rbLine(vRbWorld.y - (RB_WALL_H - .42), .016) * step(.3, rbHash12(vec2(floor(rbU / 12.), 2.) + rbFace));
            vec2 rbV = rbLine(rbU - (rbBay + .5) * 4., .014) * step(.8, rbId) * step(vRbWorld.y, RB_WALL_H - .41);
            float rbHi = max(rbRun(rbU, rbHash12(rbFace + 1.7)) * step(rbV.x, .01), rbRun(vRbWorld.y * 3., rbId) * rbV.x);
            vec2 rbG = max(rbH, rbV) * step(.97, max(abs(rbN.x), abs(rbN.z))) * step(vRbWorld.y, RB_WALL_H + .1);
            float rbR = rbRing(vRbWorld.xz);
            totalEmissiveRadiance += rbLines.rgb * rbLines.w * (rbG.x * (.9 + 5. * rbHi + 7. * rbR) + rbG.y * (.012 + .10 * rbR) * diffuseColor.rgb * 9.);
          }
          #endif
        `);
      patchSky(shader, 1.7, kind === "plywood" ? 3 : .9);
    };
  }

  // Floor: texture bombing + a baked whole-slab site map (RGB = albedo multiplier
  // encoded x0.5, A = wetness). Wet areas go glossy and flat so puddles mirror
  // the sky; the site map carries contact shadows, dust, damp, oil and tracks.
  /** The slab's slow patterns, four in one map (a texel every 25 cm, where the finest is metres wide). */
  function buildFloorBroad(THREE, origin, size) {
    buildLattice();
    const w = Math.round(size.x * 4), h = Math.round(size.y * 4), data = new Uint16Array(w * h * 4), half = THREE.DataUtils.toHalfFloat;
    const noise = (x, y) => {
      const i = Math.floor(x), j = Math.floor(y); let u = x - i, v = y - j;
      u *= u * (3 - 2 * u); v *= v * (3 - 2 * v);
      const a = latticeAt(i, j), b = latticeAt(i + 1, j), c = latticeAt(i, j + 1), d = latticeAt(i + 1, j + 1);
      return a + (b - a) * u + (c + (d - c) * u - a - (b - a) * u) * v;
    };
    const fbm = (x, y) => (noise(x, y) * .5 + noise(x * 2.03 + 17.1, y * 2.03 + 9.7) * .25 + noise((x * 2.03 + 17.1) * 2.03 + 17.1, (y * 2.03 + 9.7) * 2.03 + 9.7) * .125) / .875;
    for (let j = 0, o = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const x = origin.x + (i + .5) / w * size.x, z = origin.y + (j + .5) / h * size.y;
      data[o++] = half(fbm(x * .045, z * .045)); data[o++] = half(fbm(x * .13 + 3, z * .13 + 3));
      data[o++] = half(fbm(x * .11 + 5, z * .11 + 5)); data[o++] = half(noise(x * .31 + 11, z * .31 + 11));
    }
    const map = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.HalfFloatType);
    map.minFilter = map.magFilter = THREE.LinearFilter; map.name = "Slab patterns"; map.needsUpdate = true;
    return map;
  }
  function patchSiteFloor(THREE, material, siteMap, origin, size) {
    material.customProgramCacheKey = () => "rb-site-floor-4";
    material.onBeforeCompile = (shader) => {
      shader.uniforms.rbSiteMap = { value: siteMap };
      shader.uniforms.rbSiteOrigin = { value: origin };
      shader.uniforms.rbSiteSize = { value: size };
      shader.uniforms.rbBroadMap = { value: buildFloorBroad(THREE, origin, size) };
      patchWorldVertex(shader);
      useLattice(THREE, shader);
      useAtmo(shader);
      useWake(THREE, shader);
      useGrain(THREE, shader);
      shader.fragmentShader = `${RB_NOISE_GLSL}\n${RB_ATMO_GLSL}\n${RB_RAIN_GLSL}\n${RB_WAKE_GLSL}\n${grainGLSL()}\nuniform sampler2D rbSiteMap;\nuniform highp sampler2D rbBroadMap;\nuniform vec2 rbSiteOrigin;\nuniform vec2 rbSiteSize;\n` +
        shader.fragmentShader.replace("#include <map_fragment>", `
          vec4 rbBroad = textureLod(rbBroadMap, (vRbWorld.xz - rbSiteOrigin) / rbSiteSize, 0.);
          #ifdef USE_MAP
            // Second read of the same slab texture, rotated ~38 deg and rescaled,
            // blended in by a world-space mask: the 6 m repeat stops lining up.
            #ifndef RB_MIP
              #define rbMip vec2(0.)  // set by modules/upscale.ts while the 3D is drawn smaller
            #endif
            vec4 sampledDiffuseColor = texture2D(map, vMapUv, rbMip.x);
            vec4 rbAlt = texture2D(map, mat2(.788, -.616, .616, .788) * vMapUv * .73 + vec2(.31, .57), rbMip.x);
            sampledDiffuseColor = mix(sampledDiffuseColor, rbAlt, smoothstep(.36, .64, rbBroad.r));
            diffuseColor *= sampledDiffuseColor;
          #endif
          vec4 rbSite = texture2D(rbSiteMap, (vRbWorld.xz - rbSiteOrigin) / rbSiteSize);
          float rbWet = rbSite.a;
          diffuseColor.rgb *= rbSite.rgb * 2.;
          // Weather: damp everywhere the sky reaches, standing water in the hollows. The same
          // sums are in arena_post.ts, which draws the reflections.
          float rbOpen = smoothstep(.12, .45, texture2D(rbSky, (vRbWorld.xz - rbSkyOrigin) / rbSkySize).r);
          float rbPool = smoothstep(.5 - .09 * rbState.y, .66 - .07 * rbState.y, rbBroad.g) * smoothstep(.1, .6, rbState.x);
          float rbDamp = rbState.x * rbOpen;
          vec3 rbWk = rbWakeAt(vRbWorld.xz);
          rbWk.z *= 1. - max(rbWet, rbPool); // a puddle closes behind you, a film is wiped off
          rbDamp *= 1. - .55 * rbWk.z;
          diffuseColor.rgb *= 1. - (.42 + .2 * rbState.y) * rbDamp;
          rbWet = max(rbWet, rbPool * rbDamp);
          diffuseColor.rgb *= (.84 + .32 * rbBroad.b) * (.95 + .1 * rbNoise(vRbWorld.xz * 2.7));
          // Two sizes of grain, traded by a broad mask: float marks, pits, stones and hairlines.
          vec3 rbGr = rbGrainAt(vRbWorld, vec3(0., 1., 0.), 1.7), rbGr2 = rbGrainAt(vRbWorld.zyx + 3.7, vec3(0., 1., 0.), 4.3);
          float rbBare = smoothstep(.3, .7, rbBroad.a * .7 + rbNoise(vRbWorld.xz * 1.1) * .3); // swept clean, or under cement dust
          diffuseColor.rgb *= 1. + rbGr.r * (1. + 1.3 * rbBare) + rbGr2.r * 1.4;
          diffuseColor.rgb *= mix(vec3(1.08, 1.05, 1.), vec3(.86, .88, .9), rbBare);
        `).replace("#include <roughnessmap_fragment>", `
          #include <roughnessmap_fragment>
          roughnessFactor = clamp(roughnessFactor - rbBare * .2 - rbGr.r * .5, .5, 1.);
          roughnessFactor = mix(mix(roughnessFactor, .42 - .2 * rbState.y, rbDamp * (.8 + .12 * rbState.y)), .07, rbWet);
        `).replace("#include <normal_fragment_maps>", `
          #include <normal_fragment_maps>
          normal = normalize(normal + rbGrainBump(rbGr * (.5 + rbBare) + rbGr2 * .5, vec3(0., 1., 0.), 1.1));
          normal = normalize(mix(normal, nonPerturbedNormal, rbWet));
          normal = normalize(normal + mat3(viewMatrix) * vec3(rbWk.x, 0., rbWk.y) * (.3 * rbDamp + .9 * rbWet));
          if (rbState.y > .01) {
            vec2 rbRip = vec2(0.); float rbRipK = rbState.y * rbOpen * rbWet * smoothstep(18., 5., length(vViewPosition));
            if (rbRipK > .004) rbRip = rbRipples(vRbWorld.xz) * rbRipK * .3; // only where water stands
            normal = normalize(normal + mat3(viewMatrix) * vec3(rbRip.x, 0., rbRip.y));
          }
        `).replace("#include <emissivemap_fragment>", `
          #include <emissivemap_fragment>
          {
            // Light lines run in the slab's saw cuts (every 8 m). Some runs are dead.
            vec2 rbQ = vRbWorld.xz - rbSkyOrigin, rbN8 = floor(rbQ / 8. + .5);
            vec2 rbOff = rbQ - rbN8 * 8.;
            float rbIx = rbHash12(vec2(rbN8.x, 1.3)), rbIz = rbHash12(vec2(rbN8.y, 8.1));
            vec2 rbA = rbLine(rbOff.x, .008) * step(.62, rbHash12(vec2(rbN8.x, floor(rbQ.y / 16.))));
            vec2 rbB = rbLine(rbOff.y, .008) * step(.66, rbHash12(vec2(floor(rbQ.x / 16.), rbN8.y + 40.)));
            float rbR = rbRing(vRbWorld.xz), rbDust = 1.;
            float rbE = rbA.x * (.8 + 6. * rbRun(rbQ.y, rbIx) + 9. * rbR) + rbB.x * (.8 + 6. * rbRun(rbQ.x, rbIz) + 9. * rbR);
            if (rbE > 0.) rbDust = .55 + .45 * rbNoise(vRbWorld.xz * 3.1);
            float rbS = rbA.y * (.12 + rbRun(rbQ.y, rbIx) + rbR) + rbB.y * (.12 + rbRun(rbQ.x, rbIz) + rbR);
            totalEmissiveRadiance += rbLines.rgb * rbLines.w * (rbE * rbDust + rbS * diffuseColor.rgb * .75);
          }
        `);
      patchSky(shader, 1);
    };
  }

  for (let y = 0; y < MAP.length; y++) {
    if (MAP[y].length !== MAP_W) {
      throw new Error(`Invalid MAP row ${y}: expected ${MAP_W}, got ${MAP[y].length}`);
    }
  }

  const ROOM_LIGHTS = [
    // Primary overhead banks — bright cool-white office fluorescents
    { x: 0,   y: 4.88, z: 0,   color: 0xf4f8ff, i: 7.8,  d: 42, real: true },
    { x: -14, y: 4.84, z: 0,   color: 0xecf4ff, i: 5.2,  d: 36, real: true },
    { x: 14,  y: 4.84, z: 0,   color: 0xecf4ff, i: 5.2,  d: 36, real: true },
    { x: 0,   y: 4.84, z: -14, color: 0xeef5ff, i: 4.8,  d: 34, real: true },
    { x: 0,   y: 4.84, z: 14,  color: 0xeef5ff, i: 4.8,  d: 34, real: true },

    // Secondary mid-room fill lights
    { x: -8,  y: 4.72, z: -8,  color: 0xf0f6ff, i: 3.8,  d: 28, real: true },
    { x: 8,   y: 4.72, z: 8,   color: 0xf0f6ff, i: 3.8,  d: 28, real: true },
    { x: -8,  y: 4.72, z: 8,   color: 0xf0f6ff, i: 3.6,  d: 28, real: true },
    { x: 8,   y: 4.72, z: -8,  color: 0xf0f6ff, i: 3.6,  d: 28, real: true },

    // Corner fill — neutral cool-white, same family as the primary banks
    { x: -14, y: 4.60, z: -14, color: 0xf0f5ff, i: 2.4,  d: 22, real: true },
    { x: 14,  y: 4.60, z: 14,  color: 0xf0f5ff, i: 2.4,  d: 22, real: true },
    { x: -14, y: 4.60, z: 14,  color: 0xeef4ff, i: 2.2,  d: 22, real: true },
    { x: 14,  y: 4.60, z: -14, color: 0xeef4ff, i: 2.2,  d: 22, real: true },

    // Extended south zone coverage
    { x: -12, y: 4.68, z: 30,  color: 0xedf4ff, i: 3.8,  d: 30, real: true },
    { x: 12,  y: 4.68, z: 30,  color: 0xedf4ff, i: 3.8,  d: 30, real: true },
    { x: 0,   y: 4.70, z: 40,  color: 0xeef6ff, i: 4.2,  d: 32, real: true },
    { x: -12, y: 4.68, z: 54,  color: 0xedf4ff, i: 3.4,  d: 28, real: true },
    { x: 12,  y: 4.68, z: 54,  color: 0xedf4ff, i: 3.4,  d: 28, real: true },
    { x: -10, y: 4.66, z: 70,  color: 0xebf3ff, i: 3.0,  d: 26, real: true },
    { x: 10,  y: 4.66, z: 70,  color: 0xebf3ff, i: 3.0,  d: 26, real: true },

    // Low-hung ambient fill (wall-wash glow at mid-height)
    { x: -16, y: 2.60, z: 0,   color: 0xd8e8ff, i: 1.8,  d: 16, real: true },
    { x: 16,  y: 2.60, z: 0,   color: 0xd8e8ff, i: 1.8,  d: 16, real: true },
    { x: 0,   y: 2.60, z: -16, color: 0xd8e8ff, i: 1.6,  d: 14, real: true },
    { x: 0,   y: 2.60, z: 30,  color: 0xd8e8ff, i: 1.6,  d: 14, real: true },
  ];

  function mapToWorld(mx, my) {
    return {
      x: (mx - MAP_W * 0.5 + 0.5) * CELL,
      z: (my - MAP_WORLD_ANCHOR_H * 0.5 + 0.5) * CELL,
    };
  }

  function worldToMap(x, z) {
    return {
      mx: Math.floor(x / CELL + MAP_W * 0.5),
      my: Math.floor(z / CELL + MAP_WORLD_ANCHOR_H * 0.5),
    };
  }

  function wallAt(mx, my) {
    if (mx < 0 || my < 0 || mx >= MAP_W || my >= MAP_H) return true;
    return MAP[my][mx] === "#";
  }

  function wallAtWorld(x, z) {
    const c = worldToMap(x, z);
    if (c.mx < 0 || c.my < 0 || c.mx >= MAP_W || c.my >= MAP_H) {
      return window.__extWallAt ? window.__extWallAt(x, z, 0) : true;
    }
    return wallAt(c.mx, c.my);
  }

  function wallAtWorldRadius(x, z, radius) {
    const d = radius * 0.7071;
    return (
      wallAtWorld(x, z) ||
      wallAtWorld(x + radius, z) ||
      wallAtWorld(x - radius, z) ||
      wallAtWorld(x, z + radius) ||
      wallAtWorld(x, z - radius) ||
      wallAtWorld(x + d, z + d) ||
      wallAtWorld(x + d, z - d) ||
      wallAtWorld(x - d, z + d) ||
      wallAtWorld(x - d, z - d)
    );
  }

  function isOpenCell(mx, my) {
    return mx >= 0 && my >= 0 && mx < MAP_W && my < MAP_H && MAP[my][mx] !== "#";
  }

  function cellCenter(mx, my) {
    return mapToWorld(mx, my);
  }

  function seededRandom(seedText) {
    let seed = 2166136261;
    for (let i = 0; i < seedText.length; i++) {
      seed ^= seedText.charCodeAt(i);
      seed = Math.imul(seed, 16777619);
    }

    return function () {
      seed += 0x6d2b79f5;
      let t = seed;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function clearEnvironmentLighting(scene) {
    const toRemove = [];

    scene.traverse(obj => {
      if (obj && obj.userData && obj.userData.environmentLight === true) {
        toRemove.push(obj);
      }
    });

    for (const obj of toRemove) {
      if (obj.parent) obj.parent.remove(obj);
    }
  }

  // Apply dev lighting overrides (multipliers + additive point count) on top of
  // the auto-selected device profile. No dev preset → identity, profile unchanged.
  function applyDevLighting(profile) {
    const L = DEV_ACTIVE.lighting;
    if (L && typeof L === "object") {
      const mul = (v, m) => (Number.isFinite(v) && Number.isFinite(m) ? v * m : v);
      profile.ambient = mul(profile.ambient, L.ambientMul);
      profile.hemi = mul(profile.hemi, L.hemiMul);
      profile.dir = mul(profile.dir, L.dirMul);
      profile.pointIntensity = mul(profile.pointIntensity, L.pointIntensityMul);
      profile.bounceIntensity = mul(profile.bounceIntensity, L.bounceIntensityMul);
      if (Number.isFinite(L.pointDecay)) profile.pointDecay = Math.max(0.1, L.pointDecay);
      if (Number.isFinite(L.pointCountAdd)) profile.pointCount = Math.max(0, Math.round(profile.pointCount + L.pointCountAdd));
    }
    // Performance preset (independent of the lighting category): hard cap on
    // active interior point lights, for weaker GPUs on all devices.
    const cap = DEV_ACTIVE.quality && Number.isFinite(DEV_ACTIVE.quality.maxActiveLights)
      ? DEV_ACTIVE.quality.maxActiveLights : 0;
    if (cap > 0) profile.pointCount = Math.min(profile.pointCount, cap);
    return profile;
  }

  function getLightingProfile(renderer) {
    return applyDevLighting(getBaseLightingProfile(renderer));
  }

  function getBaseLightingProfile(renderer) {
    const caps = renderer?.capabilities || {};
    const rendererName = renderer?.constructor?.name || "";
    const isWebGPU = !!renderer?.isWebGPURenderer || /WebGPU/i.test(rendererName);
    const maxTextures = caps.maxTextures || (isWebGPU ? 32 : 8);
    const maxAnisotropy = caps.getMaxAnisotropy ? caps.getMaxAnisotropy() : (isWebGPU ? 8 : 1);
    const isWebGL2 = !!caps.isWebGL2;
    const modernRenderer = isWebGPU || isWebGL2;

    const cores = navigator.hardwareConcurrency || 4;
    // deviceMemory is only exposed on secure contexts (localhost / HTTPS).
    // Treat undefined (LAN http:// origins) as capable rather than downgrading.
    const memoryRaw = navigator.deviceMemory;
    const memoryKnown = typeof memoryRaw === "number";
    const memory = memoryKnown ? memoryRaw : 8;
    const ua = navigator.userAgent || "";
    const mobile = /Mobi|Android|iPhone|iPad|iPod/i.test(ua);

    const weakGpu = !modernRenderer || maxTextures < 8 || maxAnisotropy < 2;
    const low  = mobile || cores <= 2 || (memoryKnown && memory <= 2) || weakGpu;
    const high = !mobile && modernRenderer && cores >= 8 && memory >= 8 && maxTextures >= 16;

    if (low) {
      return {
        tier: "low",
        ambient: 0.26,
        hemi: 0.32,
        dir: 0.94,
        pointCount: 2,
        pointIntensity: 19.3,
        pointDistanceScale: 1.28,
        pointDecay: 2.0,
        bounceCount: 1,
        bounceIntensity: 0.48,
        areaCount: 0,
        lightMapSize: 384,
        lightMapIntensity: 0.58,
      };
    }

    if (high) {
      return {
        tier: "high",
        ambient: 0.22,
        hemi: 0.34,
        dir: 1.10,
        pointCount: 5,
        pointIntensity: 20.0,
        pointDistanceScale: 1.30,
        pointDecay: 2.0,
        bounceCount: 2,
        bounceIntensity: 0.54,
        areaCount: 0,         // area lights removed — too expensive
        lightMapSize: 768,
        lightMapIntensity: 0.70,
      };
    }

    return {
      tier: "medium",
      ambient: 0.24,
      hemi: 0.32,
      dir: 1.02,
      pointCount: 3,
      pointIntensity: 19.6,
      pointDistanceScale: 1.28,
      pointDecay: 2.0,
      bounceCount: 1,
      bounceIntensity: 0.52,
      areaCount: 0,           // area lights removed — too expensive
      lightMapSize: 512,
      lightMapIntensity: 0.64,
    };
  }

  function createSurfaceLightMapTexture(THREE, renderer, profile, surface) {
    const size = profile.lightMapSize || 512;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;

    const ctx = canvas.getContext("2d");
    const base = surface === "ceiling" ? 98 : 76;
    ctx.fillStyle = `rgb(${base},${base},${base})`;
    ctx.fillRect(0, 0, size, size);

    const worldW = MAP_W * CELL;
    const worldH = MAP_H * CELL;
    const toCanvasX = x => (x / worldW + 0.5) * size;
    const toCanvasY = z => (1 - ((z - MAP_WORLD_CENTER_Z) / worldH + 0.5)) * size;
    const rng = seededRandom(`surface-lightmap-${surface}`);

    ctx.globalCompositeOperation = "screen";
    for (const light of ROOM_LIGHTS) {
      if (!light.real || light.y < 3) continue;
      const x = toCanvasX(light.x);
      const y = toCanvasY(light.z);
      const distToSurface = surface === "ceiling" ? Math.max(0.1, WALL_H - light.y) : Math.max(0.1, light.y);
      const projR = distToSurface < light.d ? Math.sqrt(light.d * light.d - distToSurface * distToSurface) : light.d * 0.1;
      const radius = Math.max(18, (projR / worldW) * size * (surface === "ceiling" ? 0.95 : 1.55));
      const strength = Math.min(0.52, 0.14 + light.i * (surface === "ceiling" ? 0.035 : 0.024));
      const grad = ctx.createRadialGradient(x, y, 1, x, y, radius);
      grad.addColorStop(0.00, `rgba(255,255,255,${strength.toFixed(3)})`);
      grad.addColorStop(0.28, `rgba(220,236,255,${(strength * 0.58).toFixed(3)})`);
      grad.addColorStop(0.72, `rgba(150,178,205,${(strength * 0.18).toFixed(3)})`);
      grad.addColorStop(1.00, "rgba(0,0,0,0)");
      ctx.fillStyle = grad;
      ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    }

    ctx.globalCompositeOperation = "multiply";
    for (let i = 0; i < 30; i++) {
      const x = rng() * size;
      const y = rng() * size;
      const rx = size * (0.08 + rng() * 0.18);
      const ry = size * (0.03 + rng() * 0.08);
      const grad = ctx.createRadialGradient(x, y, 1, x, y, Math.max(rx, ry));
      grad.addColorStop(0, `rgba(185,195,205,${(0.025 + rng() * 0.035).toFixed(3)})`);
      grad.addColorStop(1, "rgba(255,255,255,1)");
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(1, ry / Math.max(1, rx));
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.globalCompositeOperation = "source-over";

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = Math.min(renderer?.capabilities?.getMaxAnisotropy?.() || 1, 4);
    tex.needsUpdate = true;
    return tex;
  }

  function scoreRoomLight(light, index) {
    const centerWeight = Math.max(0, 1 - Math.hypot(light.x, light.z) / 42);
    const southWeight = light.z > 24 ? 0.24 : 0;
    // Favour the most central light as hero rather than blindly picking index 0
    const centralBonus = centerWeight > 0.85 ? 2.5 : centerWeight > 0.55 ? 1.2 : 0;
    // Warm corner accents and cool fills both carry a small variety bonus
    const colorVarietyBonus =
      light.color === 0xffe8c8 ? 0.18 :  // warm south-east corner
      light.color === 0xffd8d8 ? 0.18 :  // warm north-east corner
      light.color === 0xdde4ff ? 0.10 :  // cool north-west corner
      light.color === 0xe0ffee ? 0.10 :  // cool south-west corner
      light.color === 0xd8e8ff ? 0.06 :  // low-hung wall-wash fills
      0.0;

    return light.i * 1.35 + centerWeight * 1.25 + southWeight + centralBonus + colorVarietyBonus;
  }

  function tagEnvironmentLight(light) {
    light.userData.environmentLight = true;
    return light;
  }

  function setupEnvironmentLighting(THREE, scene, renderer) {
    clearEnvironmentLighting(scene);

    const profile = getLightingProfile(renderer);
    scene.userData.environmentLightingProfile = profile;

    const devLight = DEV_ACTIVE.lighting || {};
    const hexOr = (v, fallback) => {
      if (typeof v !== "string" || !/^#[0-9a-fA-F]{6}$/.test(v)) return fallback;
      return parseInt(v.slice(1), 16);
    };

    // Warm filament ambient — fills shadows so far walls don't go pitch black
    const ambient = tagEnvironmentLight(
      new THREE.AmbientLight(hexOr(devLight.ambientColor, 0xf2f1e9), profile.ambient)
    );
    scene.add(ambient);

    // Daytime hemisphere — bright sky-blue overhead, warm ground bounce.
    const hemi = tagEnvironmentLight(
      new THREE.HemisphereLight(
        hexOr(devLight.hemiSkyColor, 0xc6d9ed),
        hexOr(devLight.hemiGroundColor, 0x6a5f50),
        profile.hemi
      )
    );
    hemi.position.set(0, WALL_H + 6, MAP_WORLD_CENTER_Z);
    scene.add(hemi);

    // Broad overhead fill. Outdoors this is kept LOW so the exterior sun's cast shadows
    // aren't washed flat by a second directional; indoors it carries the room.
    // 0.55 folds in the old separate `moonlight` fill (buildEveningSky, removed —
    // a second near-identical warm overhead DirectionalLight covering the same
    // whole-scene area with no falloff) so the combined wash intensity is unchanged.
    const ceilFill = tagEnvironmentLight(
      new THREE.DirectionalLight(0xfff3e0, profile.dir * (OUTDOOR_MODE ? 0.55 : 1.35))
    );
    ceilFill.position.set(2, WALL_H + 10, MAP_WORLD_CENTER_Z + 8);
    ceilFill.target.position.set(0, 0, MAP_WORLD_CENTER_Z);
    ceilFill.castShadow = false;
    scene.add(ceilFill);
    scene.add(ceilFill.target);
    tagEnvironmentLight(ceilFill.target);

    // This open construction shell has no ceiling fixtures or artificial room fills.
    // Apply on every lighting refresh too, so saved developer presets cannot restore them.
    if (OUTDOOR_MODE) return;

    const activeLights = ROOM_LIGHTS.filter(light =>
      light &&
      light.real &&
      Number.isFinite(light.x) &&
      Number.isFinite(light.y) &&
      Number.isFinite(light.z) &&
      Number.isFinite(light.i) &&
      light.i > 0 &&
      Number.isFinite(light.d) &&
      light.d > 0
    );

    const selectedLights = activeLights
      .map((light, index) => ({ light, score: scoreRoomLight(light, index) }))
      .sort((a, b) => b.score - a.score)
      .slice(0, profile.pointCount)
      .map(entry => entry.light);

    for (let i = 0; i < selectedLights.length; i++) {
      const light = selectedLights[i];
      const isHero = i === 0;

      const point = tagEnvironmentLight(
        new THREE.PointLight(
          light.color,
          light.i * profile.pointIntensity * (isHero ? 1.18 : 1.0),
          light.d * profile.pointDistanceScale * (isHero ? 1.08 : 1.0),
          profile.pointDecay
        )
      );

      point.position.set(light.x, light.y - 0.28, light.z);
      point.castShadow = false;
      point.name = isHero ? "HeroCeilingLight" : "CeilingLight";
      scene.add(point);
    }

    if (THREE.RectAreaLight && profile.areaCount > 0) {
      for (let i = 0; i < Math.min(profile.areaCount, selectedLights.length); i++) {
        const light = selectedLights[i];
        const area = tagEnvironmentLight(
          new THREE.RectAreaLight(light.color, 2.4 + light.i * 0.18, 3.1, 1.15)
        );
        area.position.set(light.x, WALL_H - 0.16, light.z);
        area.rotation.x = -Math.PI * 0.5;
        area.name = "CeilingPanelAreaLight";
        scene.add(area);
      }
    }

    // Low-hung bounce fills simulate indirect light bounced from floor/walls.
    const bounceSeeds = [
      { x:  0,  z:  0,  color: 0xa0b4c8, distance: 36 },   // central cool floor bounce
      { x: -14, z: -14, color: 0xc8b090, distance: 26 },   // warm NW corner bounce
      { x:  14, z:  14, color: 0xaabcda, distance: 26 },   // cool SE corner bounce
      { x:  0,  z:  30, color: 0x9ab0c0, distance: 32 },   // south zone fill
      { x: -12, z:  54, color: 0xb8c8d8, distance: 28 },   // far south NW
      { x:  12, z:  54, color: 0xc8b898, distance: 28 },   // far south NE — warm contrast
    ];

    for (let i = 0; i < Math.min(profile.bounceCount, bounceSeeds.length); i++) {
      const seed = bounceSeeds[i];

      const bounce = tagEnvironmentLight(
        new THREE.PointLight(
          seed.color,
          profile.bounceIntensity,
          seed.distance,
          2.0
        )
      );

      bounce.position.set(seed.x, 0.85, seed.z);
      bounce.castShadow = false;
      bounce.name = "SoftBounceLight";
      scene.add(bounce);
    }
  }

  function loadMaterialTexture(THREE, renderer, url, repeatX, repeatY, color = false) {
    const tex = new THREE.TextureLoader().load(url);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.anisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), 2);
    if (color) tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  function copyUvToUv2(geometry) {
    const uv = geometry.attributes.uv;
    if (uv && !geometry.attributes.uv2) geometry.setAttribute("uv2", uv.clone());
  }

  function loadEnvironmentMaterialMaps(THREE, renderer, kind, repeatX, repeatY) {
    const sets = {
      floor: {
        base: "../assets/textures/floor/Concrete034_1K-JPG",
        color: "Color",
        normal: "NormalGL",
        roughness: "Roughness",
      },
      wall: {
        base: "../assets/textures/wall/Metal063_1K-JPG",
        color: "Color",
        normal: "NormalGL",
        roughness: "Roughness",
      },
      ceiling: {
        base: "../assets/textures/ceiling/OfficeCeiling001_1K-JPG",
        color: "Color",
        normal: "NormalGL",
        roughness: "Roughness",
      },
    };

    const set = sets[kind];
    const maps = {
      map: loadMaterialTexture(THREE, renderer, `${set.base}_${set.color}.jpg`, repeatX, repeatY, true),
      normalMap: loadMaterialTexture(THREE, renderer, `${set.base}_${set.normal}.jpg`, repeatX, repeatY),
      roughnessMap: loadMaterialTexture(THREE, renderer, `${set.base}_${set.roughness}.jpg`, repeatX, repeatY),
    };

    if (set.metalness) {
      maps.metalnessMap = loadMaterialTexture(
        THREE,
        renderer,
        `${set.base}_${set.metalness}.jpg`,
        repeatX,
        repeatY
      );
    }

    return maps;
  }

  function makePatternTexture(THREE, renderer, kind) {
    const size = kind === "wall" ? 256 : 224;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;

    const ctx = canvas.getContext("2d");
    const rand = seededRandom(kind);

    if (kind === "floor") {
      ctx.fillStyle = "#2c353f";
      ctx.fillRect(0, 0, size, size);

      const cx = size * 0.5;
      const cy = size * 0.5;
      const tile = size / 8;

      for (let y = 0; y < 8; y++) {
        for (let x = 0; x < 8; x++) {
          const px = x * tile;
          const py = y * tile;
          const dx = px + 8 - cx;
          const dy = py + 8 - cy;
          const dist = Math.sqrt(dx * dx + dy * dy) / 90;
          const bounce = Math.max(0, 1 - dist) * 9;

          const base = 38 + ((x + y) % 2) * 6 + Math.floor(rand() * 4) + bounce;
          ctx.fillStyle = `rgb(${base + 2}, ${base + 5}, ${base + 8})`;
          ctx.fillRect(px, py, tile, tile);

          ctx.fillStyle = `rgba(255,255,255,${0.025 + rand() * 0.03})`;
          ctx.fillRect(px + 1, py + 1, tile - 2, 1 + rand() * 2);

          ctx.fillStyle = `rgba(0,0,0,${0.045 + rand() * 0.06})`;
          ctx.fillRect(px + rand() * 4, py + rand() * 4, tile * 0.22 + rand() * 3, 1 + rand() * 2);
        }
      }

      ctx.strokeStyle = "rgba(0,0,0,0.42)";
      ctx.lineWidth = 1.1;

      for (let i = 0; i <= 8; i++) {
        const p = i * tile + 0.5;

        ctx.beginPath();
        ctx.moveTo(p, 0);
        ctx.lineTo(p, size);
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(0, p);
        ctx.lineTo(size, p);
        ctx.stroke();
      }

      ctx.fillStyle = "rgba(210,230,245,0.045)";
      for (let i = 0; i < 30; i++) {
        ctx.fillRect(rand() * size, rand() * size, 1 + rand() * 7, 1);
      }

      ctx.fillStyle = "rgba(0,0,0,0.12)";
      for (let i = 0; i < 52; i++) {
        ctx.fillRect(rand() * size, rand() * size, 2 + rand() * 6, 1 + rand() * 4);
      }

      ctx.fillStyle = "rgba(16,22,30,0.08)";
      for (let i = 0; i < 18; i++) {
        const x = rand() * size;
        const y = rand() * size;
        const w = 12 + rand() * 18;
        ctx.fillRect(x, y, w, 2 + rand() * 3);
      }

      ctx.fillStyle = "rgba(255,255,255,0.02)";
      for (let i = 0; i < 26; i++) {
        ctx.fillRect(rand() * size, rand() * size, 2 + rand() * 10, 1 + rand() * 2);
      }

      for (let i = 0; i < 18; i++) {
        const x = rand() * size;
        const y = rand() * size;
        const r = 8 + rand() * 22;
        const oil = ctx.createRadialGradient(x, y, 1, x, y, r);
        oil.addColorStop(0, `rgba(12,18,22,${0.10 + rand() * 0.06})`);
        oil.addColorStop(0.55, `rgba(58,70,76,${0.035 + rand() * 0.035})`);
        oil.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = oil;
        ctx.fillRect(x - r, y - r, r * 2, r * 2);
      }

      ctx.strokeStyle = "rgba(210,232,246,0.055)";
      ctx.lineWidth = 0.7;
      for (let i = 0; i < 42; i++) {
        const x = rand() * size;
        const y = rand() * size;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + 8 + rand() * 28, y + (rand() - 0.5) * 3);
        ctx.stroke();
      }
    } else if (kind === "wall") {
      ctx.fillStyle = "#8a97a4";
      ctx.fillRect(0, 0, size, size);

      const tile = size / 8;
      for (let y = 0; y < 8; y++) {
        const rowOffset = (y % 2) * (tile * 0.5);

        for (let x = -1; x < 8; x++) {
          const px = x * tile + rowOffset;
          const py = y * tile;

          const heightLight = Math.max(0, 1 - Math.abs(py - 34) / 90) * 8;
          const r = 116 + ((x + y) % 3) * 6 + Math.floor(rand() * 5) + heightLight;
          const g = 128 + (y % 2) * 5 + Math.floor(rand() * 5) + heightLight;
          const b = 140 + (x % 2) * 5 + Math.floor(rand() * 5) + heightLight;

          ctx.fillStyle = `rgb(${r}, ${g}, ${b})`;
          ctx.fillRect(px, py, tile, tile);

          ctx.fillStyle = "rgba(255,255,255,0.035)";
          ctx.fillRect(px + 1, py + 1, tile * 0.28, 1.5 + rand() * 2);

          ctx.fillStyle = "rgba(0,0,0,0.08)";
          ctx.fillRect(px + tile * 0.15, py + tile * 0.72, tile * 0.72, 1 + rand() * 2);

          ctx.strokeStyle = "rgba(12,16,28,0.34)";
          ctx.strokeRect(px + 0.5, py + 0.5, tile - 1, tile - 1);
        }
      }

      ctx.fillStyle = "rgba(0,0,0,0.13)";
      for (let i = 0; i < 70; i++) {
        ctx.fillRect(rand() * size, rand() * size, 4 + rand() * 18, 1 + rand() * 5);
      }

      ctx.fillStyle = "rgba(255,255,255,0.06)";
      for (let i = 0; i < 36; i++) {
        ctx.fillRect(rand() * size, rand() * size, 1 + rand() * 4, 2 + rand() * 10);
      }

      ctx.strokeStyle = "rgba(62,72,84,0.24)";
      ctx.lineWidth = 1;
      for (let i = 0; i < 12; i++) {
        const x = rand() * size;
        const y = rand() * size;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + (rand() - 0.5) * 24, y + (rand() - 0.5) * 18);
        ctx.stroke();
      }

      for (let i = 0; i < 20; i++) {
        const x = rand() * size;
        const y = rand() * size * 0.35;
        const h = 18 + rand() * 74;
        const w = 2 + rand() * 7;
        const drip = ctx.createLinearGradient(x, y, x, y + h);
        drip.addColorStop(0, `rgba(12,18,24,${0.10 + rand() * 0.07})`);
        drip.addColorStop(1, "rgba(12,18,24,0)");
        ctx.fillStyle = drip;
        ctx.fillRect(x, y, w, h);
      }

      ctx.strokeStyle = "rgba(220,238,248,0.08)";
      ctx.lineWidth = 0.75;
      for (let i = 0; i < 30; i++) {
        const x = rand() * size;
        const y = rand() * size;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + (rand() - 0.5) * 38, y + (rand() - 0.5) * 8);
        ctx.stroke();
      }
    } else {
      ctx.fillStyle = "#303943";
      ctx.fillRect(0, 0, size, size);

      ctx.strokeStyle = "rgba(178,202,224,0.12)";
      ctx.lineWidth = 2;

      for (let i = 0; i < 12; i++) {
        const x = (i * 13) % size;
        const y = (i * 19) % size;

        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, size);
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(size, y);
        ctx.stroke();
      }

      const gradient = ctx.createRadialGradient(64, 64, 4, 64, 64, 80);
      gradient.addColorStop(0, "rgba(180,205,235,0.08)");
      gradient.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, size, size);

      ctx.fillStyle = "rgba(0,0,0,0.18)";
      for (let i = 0; i < 38; i++) {
        ctx.fillRect(rand() * size, rand() * size, 4 + rand() * 14, 1);
      }

      ctx.strokeStyle = "rgba(220,240,255,0.08)";
      ctx.lineWidth = 1;
      for (let i = 0; i < 20; i++) {
        const x = rand() * size;
        const y = rand() * size;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + (rand() - 0.5) * 26, y + (rand() - 0.5) * 26);
        ctx.stroke();
      }

      ctx.fillStyle = "rgba(5,9,14,0.12)";
      for (let i = 0; i < 18; i++) {
        ctx.fillRect(rand() * size, rand() * size, 10 + rand() * 28, 2 + rand() * 4);
      }
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), 4);
    tex.needsUpdate = true;

    return tex;
  }

  function makeBumpTexture(THREE, renderer, kind) {
    const size = kind === "wall" ? 256 : 224;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    const rand = seededRandom(kind + "-bump");
    const base = kind === "floor" ? 118 : kind === "wall" ? 132 : 108;

    ctx.fillStyle = `rgb(${base},${base},${base})`;
    ctx.fillRect(0, 0, size, size);

    const grid = kind === "wall" ? 8 : 7;
    const tile = size / grid;
    ctx.strokeStyle = `rgb(${base - 42},${base - 42},${base - 42})`;
    ctx.lineWidth = kind === "ceiling" ? 1.2 : 1.5;

    for (let i = 0; i <= grid; i++) {
      const p = i * tile + 0.5;
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, size);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(0, p);
      ctx.lineTo(size, p);
      ctx.stroke();
    }

    for (let i = 0; i < (kind === "floor" ? 92 : 64); i++) {
      const tone = base + Math.floor((rand() - 0.5) * 70);
      ctx.fillStyle = `rgba(${tone},${tone},${tone},${0.18 + rand() * 0.22})`;
      ctx.fillRect(rand() * size, rand() * size, 2 + rand() * 24, 1 + rand() * 5);
    }

    ctx.strokeStyle = `rgba(${base + 55},${base + 55},${base + 55},0.28)`;
    ctx.lineWidth = 0.8;
    for (let i = 0; i < 36; i++) {
      const x = rand() * size;
      const y = rand() * size;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + (rand() - 0.5) * 32, y + (rand() - 0.5) * 20);
      ctx.stroke();
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), 4);
    tex.needsUpdate = true;
    return tex;
  }

  function makeInstancedBoxes(THREE, scene, geometry, material, items, castShadow, receiveShadow) {
    if (!items.length) return null;

    const mesh = new THREE.InstancedMesh(geometry, material, items.length);
    const matrix = new THREE.Matrix4();
    const position = new THREE.Vector3();
    const quaternion = new THREE.Quaternion();
    const scale = new THREE.Vector3();

    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      position.set(item.x, item.y, item.z);
      quaternion.setFromEuler(new THREE.Euler(item.rx || 0, item.ry || 0, item.rz || 0));
      scale.set(item.sx || 1, item.sy || 1, item.sz || 1);

      matrix.compose(position, quaternion, scale);
      mesh.setMatrixAt(i, matrix);
    }

    mesh.instanceMatrix.needsUpdate = true;
    mesh.castShadow = !!castShadow;
    mesh.receiveShadow = !!receiveShadow;
    scene.add(mesh);

    return mesh;
  }

  // Formerly added a second whole-scene warm DirectionalLight fill here (`moonlight`);
  // folded into setupEnvironmentLighting's `ceilFill` instead (same uniform, no-falloff
  // coverage, so one light does the job — see the comment at ceilFill's definition).
  // ---------------------------------------------------------------------------
  // North-wall glass — three room-width window bands looking out to the exterior
  // ---------------------------------------------------------------------------
  function buildNorthWindowGlass(THREE, scene, wallMeshes, renderer) {
    const northZ = mapToWorld(0, 0).z; // wall cell centres at z = -38

    // Temporary plywood enclosure in the existing collision openings.
    const glassMat = layerSurface(constructionMaterial(THREE, renderer, "plywood", 10, 1.15), 1);
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x725234, roughness: .92, metalness: 0 });
    frameMat.userData.impactSurface = "wood";
    const sillMat = frameMat;

    // Three window groups, one per room
    const windowGroups = [
      { startCol: 1,  endCol: 10 },
      { startCol: 12, endCol: 21 },
      { startCol: 23, endCol: 32 },
    ];

    const paneH   = WALL_H - 0.52;
    const paneY   = paneH * 0.5 + 0.28;
    const glassZ  = northZ;          // same z-centre as the wall cells we removed
    const frameZ  = northZ - 0.08;  // the frames are behind the boards, clear of their face

    for (const grp of windowGroups) {
      const xStart = mapToWorld(grp.startCol, 0).x - CELL * 0.5;
      const xEnd   = mapToWorld(grp.endCol,   0).x + CELL * 0.5;
      const width  = xEnd - xStart;
      const cx     = (xStart + xEnd) * 0.5;

      // --- Glass pane (full group width, thin)
      const glassGeo = new THREE.BoxGeometry(width - 0.22, paneH, 0.06);
      const glass    = new THREE.Mesh(glassGeo, glassMat);
      glass.position.set(cx, paneY, glassZ);
      glass.frustumCulled = false;
      scene.add(glass);
      wallMeshes.push(glass);   // bullets stop at glass

      // --- Bottom sill
      const sillGeo = new THREE.BoxGeometry(width + 0.12, 0.14, 0.28);
      const sill    = new THREE.Mesh(sillGeo, sillMat);
      sill.position.set(cx, 0.24, frameZ - 0.10);
      scene.add(sill);

      // --- Top header
      const header = new THREE.Mesh(sillGeo, sillMat);
      header.position.set(cx, WALL_H - 0.24, frameZ - 0.10);
      scene.add(header);

      // --- Side jambs
      const jambGeo = new THREE.BoxGeometry(0.12, WALL_H, 0.28);
      [-1, 1].forEach(side => {
        const jamb = new THREE.Mesh(jambGeo, frameMat);
        jamb.position.set(cx + side * (width * 0.5 - 0.04), WALL_H * 0.5, frameZ - 0.10);
        scene.add(jamb);
      });

      // --- Vertical mullions dividing each group into three equal panes
      const paneCount = 3;
      for (let i = 1; i < paneCount; i++) {
        const mx = xStart + (width / paneCount) * i;
        const mullionGeo = new THREE.BoxGeometry(0.09, WALL_H, 0.22);
        const mullion    = new THREE.Mesh(mullionGeo, frameMat);
        mullion.position.set(mx, WALL_H * 0.5, frameZ - 0.06);
        scene.add(mullion);
      }

      // --- Thin horizontal mid-rail at roughly chest height
      const railGeo = new THREE.BoxGeometry(width - 0.22, 0.07, 0.14);
      const rail    = new THREE.Mesh(railGeo, frameMat);
      rail.position.set(cx, WALL_H * 0.46, frameZ - 0.04);
      scene.add(rail);
    }
  }

  // Deterministic 2D value noise for the baked maps (the GLSL twin is RB_NOISE_GLSL).
  function makeValueNoise(seedText) {
    const seedInt = Math.floor(seededRandom(seedText)() * 2147483647);
    const hash = (x, y) => {
      let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + seedInt;
      h = Math.imul(h ^ (h >>> 13), 1274126177);
      return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
    };
    const noise = (x, y) => {
      const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
      const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
      const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
      return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
    };
    noise.fbm = (x, y) => (noise(x, y) * .5 + noise(x * 2.03 + 17, y * 2.03 + 9) * .25 + noise(x * 4.1 + 3, y * 4.1 + 31) * .125) / .875;
    return noise;
  }

  // The floor map's own pixels, so what splashes is exactly what shines.
  let siteWetness = null;
  /** Standing water at a world position: 0 dry .. 1 the middle of a puddle. Oil stays under .35. */
  function wetnessAt(x, z) {
    const m = siteWetness;
    if (!m) return 0;
    const px = Math.floor((x - m.x0) * m.PPM), py = Math.floor((z - m.z0) * m.PPM);
    return px < 0 || py < 0 || px >= m.w || py >= m.h ? 0 : m.data[(py * m.w + px) * 4 + 3] / 255;
  }

  /** Rain on the ground at a world position, as the shaders draw it: how wet the film is, and how much of a puddle. `open` is 1 under the sky. */
  function waterAt(x, z, open = 1) {
    const soaked = atmo.state.value.x, standing = wetnessAt(x, z);
    if (soaked < .02) return { film: 0, pool: standing > .4 ? standing : 0 };
    buildLattice();
    let s = 0, a = .5, px = x * .13 + 3, pz = z * .13 + 3;
    for (let i = 0; i < 3; i++) {
      const c = Math.floor(px), d = Math.floor(pz); let u = px - c, v = pz - d; u *= u * (3 - 2 * u); v *= v * (3 - 2 * v);
      const top = latticeAt(c, d) * (1 - u) + latticeAt(c + 1, d) * u, low = latticeAt(c, d + 1) * (1 - u) + latticeAt(c + 1, d + 1) * u;
      s += a * (top + (low - top) * v); a *= .5; px = px * 2.03 + 17.1; pz = pz * 2.03 + 9.7;
    }
    const rain = atmo.state.value.y, k = Math.min(1, Math.max(0, (s / .875 - .5 + .09 * rain) / (.16 + .02 * rain))), film = soaked * open;
    return { film, pool: Math.max(k * k * (3 - 2 * k) * Math.min(1, soaked * 1.6) * film, standing > .4 ? standing : 0) };
  }

  // Whole-slab site map, 4 px per metre (25 cm texels: large features only; the
  // crisp marks are decals). RGB = albedo multiplier x0.5, A = wetness.
  function buildSiteFloorMap(THREE) {
    const PPM = 4, W = MAP_W * CELL, H = MAP_H * CELL;
    const x0 = -W / 2, z0 = MAP_WORLD_CENTER_Z - H / 2;
    const w = W * PPM, h = H * PPM, n = w * h;
    const R = new Float32Array(n).fill(1), G = new Float32Array(n).fill(1), B = new Float32Array(n).fill(1), WET = new Float32Array(n);
    const noise = makeValueNoise("site-floor"), rng = seededRandom("site-floor-layout");
    const solid = (mx, my) => MAP[my]?.[mx] === "#";
    const smooth = (a, b, t) => { const k = Math.min(1, Math.max(0, (t - a) / (b - a))); return k * k * (3 - 2 * k); };
    const mul = (i, r, g, b) => { R[i] *= r; G[i] *= g; B[i] *= b; };
    const openAt = (x, z) => !solid(Math.floor((x - x0) / CELL), Math.floor((z - z0) / CELL));

    const bayCache = [];
    // Contact shadow + dust drifts along every wall foot.
    for (let py = 0; py < h; py++) {
      const z = z0 + (py + .5) / PPM, my = Math.floor((z - z0) / CELL);
      for (let px = 0; px < w; px++) {
        const x = x0 + (px + .5) / PPM, mx = Math.floor((x - x0) / CELL);
        if (solid(mx, my)) continue;
        let d = 9;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          if (!solid(mx + dx, my + dy)) continue;
          const cx = x0 + (mx + dx + .5) * CELL, cz = z0 + (my + dy + .5) * CELL;
          const ex = Math.max(0, Math.abs(x - cx) - CELL / 2), ez = Math.max(0, Math.abs(z - cz) - CELL / 2);
          d = Math.min(d, Math.hypot(ex, ez));
        }
        if (d > 3) continue;
        const i = py * w + px, var_ = noise.fbm(x * .45, z * .45);
        const ao = 1 - .42 * (1 - smooth(0, 1.1 + var_ * .5, d));
        const dust = smooth(.1, .45, d) * (1 - smooth(.7, 2.4, d)) * smooth(.35, .7, noise.fbm(x * .7 + 40, z * .7));
        mul(i, ao * (1 + dust * .2), ao * (1 + dust * .18), ao * (1 + dust * .1));
      }
    }

    // Pour bays: the slab was cast in strips on different days, so each cured to its
    // own tone, with a darker line and a little spalling along the day joints.
    const bayTone = (bx, bz) => { const r = seededRandom(`bay-${bx}-${bz}`); r(); return [.86 + r() * .26, r()]; };
    for (let py = 0; py < h; py++) for (let px = 0; px < w; px++) {
      const lx = (px + .5) / PPM, lz = (py + .5) / PPM, bz = Math.floor(lz / 16), sx = lx + (bz % 2) * 6, bx = Math.floor(sx / 12);
      bayCache[bx + bz * 32] ||= bayTone(bx, bz);
      const [t, warm] = bayCache[bx + bz * 32], fx = sx - bx * 12, fz = lz - bz * 16;
      const edge = Math.min(fx, 12 - fx, fz, 16 - fz), j = edge < .3 ? 1 - .3 * noise.fbm(lx * 1.9, lz * 1.9) * 2 * (1 - edge / .3) : 1;
      // Trowel dust and traffic grime, metres across, much stronger than the scan's own.
      const grime = .78 + .44 * noise.fbm(lx * .09 + 9, lz * .09) * (.75 + .5 * noise.fbm(lx * .5, lz * .5 + 30));
      const k = t * j * grime * 1.12;
      mul(py * w + px, k * (.985 + .04 * warm), k, k * (1.02 - .07 * warm));
    }

    // Stamp helper: irregular blob, weight 1 in the middle to 0 at a noisy rim.
    function blob(cx, cz, r, rough, fn) {
      const pr = Math.ceil((r * 1.6) * PPM), cpx = Math.floor((cx - x0) * PPM), cpy = Math.floor((cz - z0) * PPM);
      for (let py = Math.max(0, cpy - pr); py < Math.min(h, cpy + pr); py++) for (let px = Math.max(0, cpx - pr); px < Math.min(w, cpx + pr); px++) {
        const x = x0 + (px + .5) / PPM, z = z0 + (py + .5) / PPM;
        const t = Math.hypot(x - cx, z - cz) / r + (noise.fbm(x * 1.1 / Math.sqrt(r), z * 1.1 / Math.sqrt(r)) - .5) * rough;
        if (t < 1) fn(py * w + px, 1 - smooth(.55, 1, t), t);
      }
    }
    const randomOpen = () => {
      for (let k = 0; k < 40; k++) {
        const x = x0 + 2 + rng() * (W - 4), z = z0 + 2 + rng() * (H - 4);
        if (openAt(x, z)) return [x, z];
      }
      return [0, 42];
    };
    // Damp (cool, darker) and cement-dust (warm, paler) patches.
    for (let k = 0; k < 55; k++) { const [x, z] = randomOpen(); blob(x, z, 1.5 + rng() * 4, 1.1, (i, a) => mul(i, 1 - .15 * a, 1 - .14 * a, 1 - .11 * a)); }
    for (let k = 0; k < 45; k++) { const [x, z] = randomOpen(); blob(x, z, 1.2 + rng() * 3.5, 1.2, (i, a) => mul(i, 1 + .13 * a, 1 + .12 * a, 1 + .09 * a)); }
    // Puddles: dark damp ring, glossy flat water inside.
    for (let k = 0; k < 18; k++) {
      const [x, z] = randomOpen(), r = .7 + rng() * 2.2;
      blob(x, z, r, 1.4, (i, a, t) => {
        mul(i, 1 - .3 * a, 1 - .3 * a, 1 - .27 * a);
        WET[i] = Math.max(WET[i], 1 - smooth(.35, .7, t));
      });
    }
    // Oil / diesel drips from plant: very dark, faint sheen.
    for (let k = 0; k < 16; k++) {
      const [x, z] = randomOpen();
      blob(x, z, .25 + rng() * .7, 1.3, (i, a) => { mul(i, 1 - .5 * a, 1 - .5 * a, 1 - .47 * a); WET[i] = Math.max(WET[i], .3 * a); });
    }
    // Mud tracked in from the three street exits (south wall, z ~ 117-124).
    for (let py = 0; py < h; py++) {
      const z = z0 + (py + .5) / PPM;
      if (z < 88) continue;
      for (let px = 0; px < w; px++) {
        const x = x0 + (px + .5) / PPM;
        let m = 0;
        for (const ex of [-44, 0, 44]) m = Math.max(m, Math.exp(-((x - ex) ** 2) / (2 * 7 * 7)));
        m *= smooth(88, 121, z) * smooth(.3, .75, noise.fbm(x * .35, z * .35));
        if (m > .01) mul(py * w + px, 1 - .3 * m, 1 - .36 * m, 1 - .45 * m);
      }
    }
    // Dumper / barrow ruts: twin wheel tracks wandering in from the exits.
    for (let k = 0; k < 9; k++) {
      const start = randomOpen();
      let x = k < 6 ? [-44, 0, 44][k % 3] + (rng() - .5) * 4 : start[0];
      let z = k < 6 ? 120 : start[1];
      let a = k < 6 ? Math.PI + (rng() - .5) * .6 : rng() * Math.PI * 2;
      const gauge = .55 + rng() * .35, len = 30 + rng() * 60;
      for (let s = 0; s < len; s += .2) {
        a += (noise(k * 13.1, s * .08) - .5) * .06;
        x += Math.sin(a) * .2; z += Math.cos(a) * .2;
        if (!openAt(x, z)) break;
        const fade = Math.min(1, (len - s) / 12) * (.6 + .4 * noise(s * .3, k));
        for (const side of [-1, 1]) {
          const wx = x + Math.cos(a) * gauge * side, wz = z - Math.sin(a) * gauge * side;
          const i = Math.floor((wz - z0) * PPM) * w + Math.floor((wx - x0) * PPM);
          if (i >= 0 && i < n) mul(i, 1 - .24 * fade, 1 - .27 * fade, 1 - .31 * fade);
        }
      }
    }

    const data = new Uint8Array(n * 4);
    for (let i = 0; i < n; i++) {
      data[i * 4] = Math.min(255, R[i] * 127.5); data[i * 4 + 1] = Math.min(255, G[i] * 127.5);
      data[i * 4 + 2] = Math.min(255, B[i] * 127.5); data[i * 4 + 3] = Math.min(255, WET[i] * 255);
    }
    const tex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
    tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true; tex.needsUpdate = true;
    siteWetness = { data, w, h, x0, z0, PPM };
    return { tex, origin: new THREE.Vector2(x0, z0), size: new THREE.Vector2(W, H) };
  }

  // ── Site marks: one merged mesh, one atlas, one draw call ───────────────────
  // Survey marks, stencils, permits, rust runs, patches and bloom on the walls;
  // chalk lines, spray marks and spills on the slab. 4x4 atlas of 256 px cells.
  const DECAL = { level: 0, drill: 1, grid: 2, stencilA: 3, stencilB: 4, permit: 5, rust: 6, patch: 7,
    bloom: 8, tape: 9, chalk: 10, sprayX: 11, arrow: 12, oil: 13, spill: 14, survey: 15 };
  function buildDecalAtlas(THREE, renderer) {
    const S = 256, cv = document.createElement("canvas");
    cv.width = cv.height = S * 4;
    const c = cv.getContext("2d"), rng = seededRandom("site-decals-atlas");
    const cell = (id, draw) => {
      c.save(); c.translate((id % 4) * S, Math.floor(id / 4) * S);
      c.beginPath(); c.rect(0, 0, S, S); c.clip(); draw(); c.restore();
    };
    const spray = (col, width) => { c.strokeStyle = col; c.fillStyle = col; c.lineWidth = width; c.lineCap = "round"; c.shadowColor = col; c.shadowBlur = width * .9; };
    const speckle = (col, count, cx, cy, r) => {
      c.shadowBlur = 0; c.fillStyle = col;
      for (let i = 0; i < count; i++) { const a = rng() * 6.283, d = r * Math.sqrt(rng()); c.fillRect(cx + Math.cos(a) * d, cy + Math.sin(a) * d, 1.4, 1.4); }
    };
    const stencilText = (text, col, size, y) => {
      c.save(); c.beginPath(); c.rect(0, y - 62, S, 124); c.clip();   // stay in this half
      c.font = `900 ${size}px Impact, "Arial Black", Arial`; c.textAlign = "center"; c.textBaseline = "middle";
      spray(col, 2); c.fillText(text, S / 2, y);
      // Stencil bridges: thin gaps cut through each glyph.
      c.globalCompositeOperation = "destination-out"; c.shadowBlur = 0; c.fillStyle = "#000";
      for (let x = 20; x < S; x += size * .58) c.fillRect(x, y - size * .5, 3, size);
      c.globalCompositeOperation = "source-over";
      speckle(col, 200, S / 2, y, S * .45);
      c.restore();
    };
    const RED = "rgba(196,38,28,.88)", ORANGE = "rgba(236,108,22,.9)", BLUE = "rgba(38,96,196,.85)", BLACK = "rgba(22,20,18,.85)";
    cell(DECAL.level, () => {
      spray(RED, 7); c.beginPath(); c.moveTo(22, 150); c.lineTo(236, 150); c.stroke();
      c.beginPath(); c.moveTo(70, 150); c.lineTo(50, 118); c.lineTo(90, 118); c.closePath(); c.stroke();
      c.font = "700 40px Arial"; c.textAlign = "left"; c.fillText("+1.000", 104, 124);
      c.font = "700 26px Arial"; c.fillText("FFL", 114, 186);
      speckle(RED, 120, 128, 150, 120);
    });
    cell(DECAL.drill, () => {
      spray(ORANGE, 8); c.beginPath(); c.arc(128, 128, 70, 0, 6.283); c.stroke();
      c.beginPath(); c.moveTo(70, 70); c.lineTo(186, 186); c.moveTo(186, 70); c.lineTo(70, 186); c.stroke();
      c.font = "700 30px Arial"; c.textAlign = "center"; c.fillText("Ø150", 128, 232);
      speckle(ORANGE, 150, 128, 128, 110);
    });
    cell(DECAL.grid, () => {
      spray(BLUE, 6); c.beginPath(); c.moveTo(128, 250); c.lineTo(128, 118); c.stroke();
      c.beginPath(); c.arc(128, 74, 44, 0, 6.283); c.stroke();
      c.font = "700 42px Arial"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText("C7", 128, 76);
      speckle(BLUE, 90, 128, 150, 100);
    });
    // Four different labels, two per cell (top / bottom half), so neighbouring
    // walls stop repeating the same stencil.
    cell(DECAL.stencilA, () => { stencilText("BAY 04", BLACK, 62, 64); stencilText("POUR 3B", RED, 56, 192); });
    cell(DECAL.stencilB, () => { stencilText("NO LOAD", BLACK, 56, 64); stencilText("BAY 11", BLACK, 62, 192); });
    cell(DECAL.permit, () => {
      c.translate(128, 128); c.rotate(-.04); c.translate(-128, -128);
      c.shadowColor = "rgba(0,0,0,.35)"; c.shadowBlur = 8; c.fillStyle = "#e6e0cf"; c.fillRect(46, 22, 164, 216);
      c.shadowBlur = 0; c.fillStyle = "#d9a51f"; c.fillRect(46, 22, 164, 34);
      c.fillStyle = "#2a2620"; c.font = "700 17px Arial"; c.textAlign = "center"; c.fillText("PERMIT TO WORK", 128, 45);
      c.fillStyle = "rgba(60,56,50,.55)";
      for (let y = 72; y < 222; y += 13) c.fillRect(58, y, 60 + rng() * 80, 4);
      const g = c.createLinearGradient(0, 22, 0, 238); g.addColorStop(0, "rgba(120,100,60,0)"); g.addColorStop(1, "rgba(120,100,60,.28)");
      c.fillStyle = g; c.fillRect(46, 22, 164, 216);                // rain-stained lower edge
      c.fillStyle = "rgba(220,215,190,.5)"; c.fillRect(38, 14, 34, 16); c.fillRect(186, 14, 34, 16);
    });
    cell(DECAL.rust, () => {
      // Runs from a form-tie hole at the very top of the cell.
      for (let k = 0; k < 9; k++) {
        const x = 128 + (rng() - .5) * 110, len = 80 + rng() * 176, wd = 3 + rng() * 11;
        const g = c.createLinearGradient(0, 0, 0, len);
        g.addColorStop(0, "rgba(118,58,22,.8)"); g.addColorStop(.4, "rgba(132,74,34,.45)"); g.addColorStop(1, "rgba(132,74,34,0)");
        c.fillStyle = g; c.beginPath(); c.moveTo(x - wd / 2, 0);
        for (let y = 0; y <= len; y += 16) c.lineTo(x - wd / 2 + Math.sin(y * .05 + k) * 3, y);
        c.lineTo(x + wd / 2, len); c.lineTo(x + wd / 2, 0); c.fill();
      }
      const g = c.createRadialGradient(128, 6, 2, 128, 6, 60); g.addColorStop(0, "rgba(96,46,18,.85)"); g.addColorStop(1, "rgba(96,46,18,0)");
      c.fillStyle = g; c.fillRect(0, 0, S, 70);
    });
    const irregular = (cx, cy, r, jag, fill) => {
      c.fillStyle = fill; c.beginPath();
      for (let a = 0; a <= 6.3; a += .18) { const rr = r * (1 - jag / 2 + jag * rng()); c.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); }
      c.closePath(); c.fill();
    };
    cell(DECAL.patch, () => {
      c.shadowColor = "rgba(122,120,112,.6)"; c.shadowBlur = 10;
      irregular(128, 128, 96, .35, "rgba(122,120,112,.6)");
      c.shadowBlur = 0; c.strokeStyle = "rgba(150,146,134,.5)"; c.lineWidth = 2;
      for (let k = 0; k < 7; k++) { c.beginPath(); c.arc(90 + rng() * 76, 150 + rng() * 60, 50 + rng() * 40, 3.6, 5.6); c.stroke(); }
    });
    cell(DECAL.bloom, () => {
      for (let k = 0; k < 26; k++) {
        const x = 30 + rng() * 196, y = 90 + rng() * 150, r = 14 + rng() * 44;
        const g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, "rgba(220,216,204,.06)"); g.addColorStop(1, "rgba(238,236,226,0)");
        c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2);
      }
      speckle("rgba(230,226,214,.1)", 260, 128, 170, 110);
    });
    cell(DECAL.tape, () => {
      // Barrier tape remnant, stretched 8:1 on its quad, so bands are pre-squashed.
      for (let x = 0; x < S; x += 16) { c.fillStyle = (x / 16) % 2 ? "#1d1b18" : "#e2b21c"; c.fillRect(x, 70, 16, 116); }
      c.globalCompositeOperation = "destination-out";
      for (let x = 0; x < S; x += 4) { c.fillRect(x, 60, 4, 10 + rng() * 22); c.fillRect(x, 186 - rng() * 22, 4, 40); }
      c.fillRect(0, 0, 10 + rng() * 26, S); c.fillRect(S - 8 - rng() * 30, 0, 40, S);
      c.globalCompositeOperation = "source-over";
    });
    cell(DECAL.chalk, () => {
      // Snapped chalk line: dense core, dusty spread (quad is ~100:1, so the
      // whole cell height is only a few centimetres on the slab).
      const g = c.createLinearGradient(0, 0, 0, S);
      g.addColorStop(0, "rgba(60,110,210,0)"); g.addColorStop(.42, "rgba(60,110,210,.35)"); g.addColorStop(.5, "rgba(70,120,220,.9)");
      g.addColorStop(.58, "rgba(60,110,210,.35)"); g.addColorStop(1, "rgba(60,110,210,0)");
      c.fillStyle = g; c.fillRect(0, 0, S, S);
      c.globalCompositeOperation = "destination-out"; c.fillStyle = "#000";
      for (let k = 0; k < 40; k++) c.fillRect(rng() * S, 0, 1 + rng() * 5, S);
      c.globalCompositeOperation = "source-over";
    });
    cell(DECAL.sprayX, () => {
      spray(RED, 12); c.beginPath(); c.moveTo(56, 56); c.lineTo(200, 200); c.moveTo(200, 56); c.lineTo(56, 200); c.stroke();
      spray(RED, 5); c.beginPath(); c.arc(128, 128, 104, 0, 6.283); c.stroke();
      speckle(RED, 260, 128, 128, 124);
    });
    cell(DECAL.arrow, () => {
      spray(ORANGE, 12); c.beginPath(); c.moveTo(128, 230); c.lineTo(128, 50); c.moveTo(78, 104); c.lineTo(128, 44); c.lineTo(178, 104); c.stroke();
      speckle(ORANGE, 200, 128, 140, 110);
    });
    cell(DECAL.oil, () => {
      for (let k = 0; k < 5; k++) {
        const x = 128 + (rng() - .5) * 70, y = 128 + (rng() - .5) * 70, r = 40 + rng() * 60;
        const g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, "rgba(22,20,17,.34)"); g.addColorStop(.7, "rgba(26,24,20,.18)"); g.addColorStop(1, "rgba(24,22,18,0)");
        c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2);
      }
    });
    cell(DECAL.spill, () => {
      // Cement dust tipped out and trodden about: soft clumps, thick in the middle, no outline.
      for (let k = 0; k < 170; k++) {
        const a = rng() * 6.283, d = Math.pow(rng(), .8) * 92 * (.72 + .28 * Math.sin(a * 3 + 1.1)), rad = 4 + rng() * (26 - d * .2), x = 128 + Math.cos(a) * d, y = 128 + Math.sin(a) * d;
        const g = c.createRadialGradient(x, y, 0, x, y, rad), v = 142 + Math.floor(rng() * 26);
        g.addColorStop(0, `rgba(${v},${v - 4},${v - 13},.17)`); g.addColorStop(1, `rgba(${v},${v - 4},${v - 13},0)`);
        c.fillStyle = g; c.fillRect(x - rad, y - rad, rad * 2, rad * 2);
      }
    });
    cell(DECAL.survey, () => {
      spray(BLUE, 6); c.beginPath(); c.arc(128, 128, 40, 0, 6.283); c.stroke();
      c.beginPath(); c.moveTo(128, 60); c.lineTo(128, 196); c.moveTo(60, 128); c.lineTo(196, 128); c.stroke();
      spray(RED, 5); c.beginPath(); c.moveTo(128, 20); c.lineTo(100, 58); c.lineTo(156, 58); c.closePath(); c.stroke();
      c.font = "700 30px Arial"; c.textAlign = "center"; c.fillText("TBM 2", 128, 236);
    });
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
    return tex;
  }

  function buildConstructionDecals(THREE, scene, renderer, wallCells) {
    const rng = seededRandom("site-decals-layout");
    const pos = [], nrm = [], uv = [], idx = [];
    const PAD = 2 / 1024;
    // `half`: 0 = whole cell, 1 = top half, 2 = bottom half.
    function quad(cx, cy, cz, rx, rz, ux, uy, uz, nx, ny, nz, hw, hh, id, half = 0) {
      const u0 = (id % 4) / 4 + PAD, u1 = (id % 4 + 1) / 4 - PAD;
      let v1 = 1 - Math.floor(id / 4) / 4 - PAD, v0 = 1 - (Math.floor(id / 4) + 1) / 4 + PAD;
      if (half === 1) v0 = (v0 + v1) / 2; else if (half === 2) v1 = (v0 + v1) / 2;
      const base = pos.length / 3;
      for (const [sr, su, u, v] of [[-1, -1, u0, v0], [1, -1, u1, v0], [1, 1, u1, v1], [-1, 1, u0, v1]]) {
        pos.push(cx + rx * hw * sr + ux * hh * su, cy + uy * hh * su, cz + rz * hw * sr + uz * hh * su);
        nrm.push(nx, ny, nz); uv.push(u, v);
      }
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
    const pick = (table) => {
      let t = rng() * table.reduce((s, e) => s + e[1], 0);
      for (const e of table) if ((t -= e[1]) <= 0) return e[0];
      return table[0][0];
    };
    const FORM = [["level", 14], ["drill", 7], ["grid", 8], ["stencilA", 7], ["stencilB", 6], ["permit", 5], ["rust", 22], ["patch", 13], ["bloom", 9], ["tape", 4]];
    const BLOCK = [["level", 12], ["grid", 10], ["stencilA", 8], ["stencilB", 6], ["permit", 6], ["patch", 10], ["bloom", 20], ["tape", 5]];
    const OUT = .013;
    for (const cellInfo of wallCells) {
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const next = MAP[cellInfo.my + dy]?.[cellInfo.mx + dx];
        if (next === undefined || next === "#") continue;           // hidden or outer face
        const count = rng() < .55 ? (rng() < .3 ? 2 : 1) : 0;
        const nx = dx, nz = dy, rx = nz, rz = -nx;                    // viewer's right on this face
        const fx = cellInfo.x + dx * (CELL / 2 + OUT), fz = cellInfo.z + dy * (CELL / 2 + OUT);
        for (let k = 0; k < count; k++) {
          const type = pick(cellInfo.block ? BLOCK : FORM);
          let off = (rng() - .5) * 2.6, y, hw, hh;
          switch (type) {
            case "rust": {
              // Hang off a real form-tie hole: ties sit 0.25 m + 0.5 m steps along
              // the face, at 2.625 / 3.625 / 4.625 m.
              off = -1.75 + Math.floor(rng() * 8) * .5;
              const top = [2.625, 3.625, 4.625][Math.floor(rng() * 3)];
              hw = .12 + rng() * .1; hh = .5 + rng() * .5; y = top - hh + .02; break;
            }
            case "tape": hw = .8 + rng() * .7; hh = .16; y = .9 + rng() * .3; break;
            case "permit": hw = hh = .22; y = 1.45 + rng() * .25; break;
            case "patch": hw = hh = .25 + rng() * .45; y = .8 + rng() * 2.6; break;
            case "bloom": hw = hh = .6 + rng() * .6; y = hh * .75 + .1; break;
            case "stencilA": case "stencilB": hw = .55 + rng() * .25; hh = hw / 2; y = 1.7 + rng() * .8; break;
            default: hw = hh = .35 + rng() * .25; y = 1 + rng() * .9;
          }
          const cx = fx + rx * off, cz = fz + rz * off;
          const layer = k * .003;
          const half = type.startsWith("stencil") ? 1 + Math.floor(rng() * 2) : 0;
          quad(cx + nx * layer, y, cz + nz * layer, rx, rz, 0, 1, 0, nx, 0, nz, hw, hh, DECAL[type], half);
        }
      }
    }
    // Slab marks. Chalk layout lines run parallel to walls, set off 0.3-1 m
    // (how setting-out is actually done), the rest scatter across open floor.
    const openCell = (mx, my) => MAP[my]?.[mx] !== undefined && MAP[my][mx] !== "#";
    const floorMark = (x, z, ang, hw, hh, id) => {
      const ux = Math.sin(ang), uz = Math.cos(ang);
      quad(x, .021 + rng() * .002, z, -uz, ux, ux, 0, uz, 0, 1, 0, hw, hh, id);
    };
    for (const cellInfo of wallCells) {
      if (rng() > .16) continue;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        if (!openCell(cellInfo.mx + dx, cellInfo.my + dy)) continue;
        const inset = CELL / 2 + .3 + rng() * .7, along = (rng() - .5) * 3;
        const x = cellInfo.x + dx * inset + (dy ? along : 0), z = cellInfo.z + dy * inset + (dx ? along : 0);
        const len = 2.5 + rng() * 5;
        floorMark(x, z, dx ? 0 : Math.PI / 2, .03, len / 2, DECAL.chalk);
        break;
      }
    }
    const FLOOR = [["sprayX", 12], ["arrow", 8], ["oil", 16], ["spill", 12], ["survey", 7], ["chalk", 10]];
    for (let k = 0; k < 90; k++) {
      const mx = Math.floor(rng() * MAP_W), my = Math.floor(rng() * MAP_H);
      if (!openCell(mx, my)) continue;
      const c = mapToWorld(mx, my), type = pick(FLOOR);
      const x = c.x + (rng() - .5) * CELL * .8, z = c.z + (rng() - .5) * CELL * .8;
      if (type === "chalk") floorMark(x, z, Math.floor(rng() * 4) * Math.PI / 2, .03, 1.5 + rng() * 3, DECAL.chalk);
      else { const s = type === "oil" ? .4 + rng() * .8 : type === "spill" ? .3 + rng() * .6 : .35 + rng() * .3; floorMark(x, z, rng() * 6.283, s, s, DECAL[type]); }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute("normal", new THREE.Float32BufferAttribute(nrm, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeBoundingSphere();
    const mat = new THREE.MeshStandardMaterial({
      map: buildDecalAtlas(THREE, renderer), transparent: true, depthWrite: false, roughness: .9, metalness: 0,
      envMapIntensity: .25, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -18,
    });
    mat.defines = { ...mat.defines, RB_LAID: "" };
    mat.name = "Construction / site marks";
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = "Construction / site marks";
    mesh.receiveShadow = true;
    mesh.userData.noInstancing = true;
    scene.add(mesh);
    return mesh;
  }

  function buildLevel(THREE, scene, renderer, wallMeshes) {
    scene.fog = new THREE.FogExp2(0xb4c5d4, 0.0036); // blue aerial haze (SKY_HAZE in three_fps_game.ts) so the distant skyline fades into it (density also set by applyWaveLighting)
    const lightingProfile = scene.userData.environmentLightingProfile || getLightingProfile(renderer);

    const floorMaps = {}; // Photographic maps below replace the uncompressed JPG triplet.
    const siteMap = buildSiteFloorMap(THREE);
    useSiteSky(THREE);
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x8b8981, // cured concrete, not white: leaves headroom for sunlit patches
      ...floorMaps,
      roughnessMap: null, // Dusty unfinished slab: uniformly dry, never polished
      // Under the open sky it would only add zero, at the price of a texture read per pixel.
      ...(OUTDOOR_MODE ? {} : { lightMap: createSurfaceLightMapTexture(THREE, renderer, lightingProfile, "floor"), lightMapIntensity: lightingProfile.lightMapIntensity }),
      normalScale: new THREE.Vector2(0.38, 0.38),
      roughness: 0.96,
      metalness: 0,
      envMapIntensity: 0.36,
    });
    applyPhotographicMaterial(THREE, renderer, floorMat, 'slab', MAP_W * CELL / 6, MAP_H * CELL / 6);
    atmo.siteMap.value = siteMap.tex;
    patchSiteFloor(THREE, floorMat, siteMap.tex, siteMap.origin, siteMap.size);

    const floorGeo = new THREE.PlaneGeometry(MAP_W * CELL, MAP_H * CELL, 1, 1);
    floorGeo.rotateX(-Math.PI * 0.5);
    copyUvToUv2(floorGeo);

    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.userData.hides = true; // drawn into the depth first (skipHiddenSurfaces in render_savings.ts)
    floor.position.z = MAP_WORLD_CENTER_Z;
    floor.receiveShadow = true;
    scene.add(floor);

    // Outdoor mode: no ceiling (open to the sky). Indoor mode builds it as before.
    let ceiling = null, ceilMat = null;
    if (!OUTDOOR_MODE) {
      const ceilMaps = loadEnvironmentMaterialMaps(THREE, renderer, "floor", MAP_W * 1.2, MAP_H * 1.2);
      ceilMat = new THREE.MeshStandardMaterial({
        color: 0xb8c3cf,
        ...ceilMaps,
        lightMap: createSurfaceLightMapTexture(THREE, renderer, lightingProfile, "ceiling"),
        lightMapIntensity: lightingProfile.lightMapIntensity * 0.92,
        normalScale: new THREE.Vector2(0.22, 0.22),
        roughness: 0.82,
        metalness: 0.02,
        envMapIntensity: 0.28,
        side: THREE.DoubleSide,
      });
      const ceilGeo = new THREE.PlaneGeometry(MAP_W * CELL, MAP_H * CELL, 1, 1);
      ceilGeo.rotateX(Math.PI * 0.5);
      copyUvToUv2(ceilGeo);
      ceiling = new THREE.Mesh(ceilGeo, ceilMat);
      ceiling.position.y = WALL_H;
      ceiling.position.z = MAP_WORLD_CENTER_Z;
      ceiling.receiveShadow = true;
      scene.add(ceiling);
    }

    const wallMat = constructionMaterial(THREE, renderer, "formwork", CELL / 4, WALL_H / 4);

    const wallGeo = new THREE.BoxGeometry(CELL, WALL_H, CELL);
    copyUvToUv2(wallGeo);

    // North wall cells replaced by glass — keep corners and the two room-divider
    // pillar columns solid so each room gets its own distinct window band.
    // x=11 and x=22 stay solid → three window groups: [1-10], [12-21], [23-32]
    function isNorthWindowCell(cx, cy) {
      if (cy !== 0) return false;
      if (cx === 0 || cx === MAP_W - 1) return false;
      if (cx === 11 || cx === 22) return false;
      return true;
    }

    const wallPositions = [], wallCells = [];
    for (let y = 0; y < MAP_H; y++) {
      for (let x = 0; x < MAP_W; x++) {
        if (MAP[y][x] === "#" && !isNorthWindowCell(x, y)) {
          const p = mapToWorld(x, y);
          wallPositions.push(p);
          wallCells.push({ mx: x, my: y, x: p.x, z: p.z, pos: p });
        }
      }
    }

    // Infill partitions expose masonry; structural perimeter walls retain their
    // cast-concrete shuttering. Both batches still use the exact collision grid.
    const blockPositions = wallPositions.filter(p => Math.abs(p.x) < MAP_W*CELL*.45 && p.z > 45);
    const blockSet = new Set(blockPositions);
    const formPositions = wallPositions.filter(p => !blockSet.has(p));
    const blockMat = constructionMaterial(THREE, renderer, "block", CELL / 4, WALL_H / 4);
    function wallBatch(positions, material, name) {
      const mesh = new THREE.InstancedMesh(wallGeo, material, positions.length);
      const matrix = new THREE.Matrix4(), tone = new THREE.Color();
      positions.forEach((p, i) => {
        matrix.makeTranslation(p.x, WALL_H*.5, p.z);mesh.setMatrixAt(i,matrix);
        const variation=.9+(Math.sin(p.x*.173+p.z*.091)+1)*.04;
        tone.setRGB(variation,variation*.99,variation*.97);mesh.setColorAt(i,tone);
      });
      mesh.name=name;mesh.instanceMatrix.needsUpdate=true;
      if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
      mesh.castShadow=true;mesh.receiveShadow=true;wallMeshes.push(mesh);scene.add(mesh);
      return mesh;
    }
    const walls=wallBatch(formPositions,wallMat,"Construction / cast concrete walls");
    const blockWalls=wallBatch(blockPositions,blockMat,"Construction / unfinished blockwork");
    scene.userData.environmentSurfaces = { floor, ceiling, walls, blockWalls, floorMat, ceilMat, wallMat, blockMat };

    scene.userData.propColliders = [];

    buildArenaFinishPass(THREE, scene, wallPositions, renderer);
    for (const cellInfo of wallCells) cellInfo.block = blockSet.has(cellInfo.pos);
    buildConstructionDecals(THREE, scene, renderer, wallCells);

    buildNorthWindowGlass(THREE, scene, wallMeshes, renderer);
    if (!OUTDOOR_MODE) buildCheapLightFixtures(THREE, scene); // no floating indoor lamps outdoors
    buildInteriorExteriorFacade(THREE, scene, renderer);
    // Cover is now the MAP-grid islands (pathfinding routes around them) rather than
    // free-floating prop crates, so the old soft-cover pass is disabled.
    // The building-site set (installInteriorSet) brings its own cover; the plain boxes
    // of buildInteriorProps are only the fallback when that file cannot load.
  }

  // Visual-only finish pass for the original arena. Everything hugs existing
  // floors/walls, so combat lanes, pathfinding, physics, and objective placement
  // remain unchanged. Shared instancing keeps the pass inexpensive.
  function buildArenaFinishPass(THREE, scene, wallPositions, renderer) {
    const darkMetal = new THREE.MeshStandardMaterial({ color: 0x493d31, roughness: .84, metalness: .35, envMapIntensity: .3 });
    applyPhotographicMaterial(THREE, renderer, darkMetal, 'metal');
    darkMetal.userData.impactSurface = "metal";
    const timber = constructionMaterial(THREE, renderer, "plywood", 1, .12);
    const footing = layerSurface(constructionMaterial(THREE, renderer, "block", 1, .25), 1);
    const routeMat = new THREE.MeshStandardMaterial({ color: 0xdacba7, roughness: 1, metalness: 0, transparent: true, opacity: 0.48, polygonOffset: true, polygonOffsetFactor: -2 });
    const cautionMat = new THREE.MeshStandardMaterial({ color: 0xdba539, roughness: .95, metalness: 0 });

    function instanceBoxes(geo, mat, positions, y) {
      const mesh = new THREE.InstancedMesh(geo, mat, positions.length);
      const matrix = new THREE.Matrix4();
      for (let i = 0; i < positions.length; i++) {
        matrix.makeTranslation(positions[i].x, y, positions[i].z);
        mesh.setMatrixAt(i, matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      scene.add(mesh);
      return mesh;
    }

    // Exposed masonry footings and timber shuttering replace finished metal trim.
    const plinth = instanceBoxes(new THREE.BoxGeometry(CELL * 1.005, 0.5, CELL * 1.005), footing, wallPositions, 0.25);
    plinth.name = "ArenaWallPlinths";
    const caps = instanceBoxes(new THREE.BoxGeometry(CELL * 1.01, 0.14, CELL * 1.01), timber, wallPositions, WALL_H + 0.04);
    caps.name = "ArenaWallCaps";

    // Rebar emerges from existing solid wall footprints, never from walk lanes.
    const rods=[];
    wallPositions.forEach((p,i)=>{
      if(i%5) return;
      for(const dx of [-.65,.65]) for(const dz of [-.65,.65]) rods.push({x:p.x+dx,z:p.z+dz});
    });
    const rebar=instanceBoxes(new THREE.CylinderGeometry(.035,.035,1.1,5),darkMetal,rods,WALL_H+.58);
    rebar.name="Construction / exposed reinforcement";

    // Saw-cut slab joints and powdery mortar spills establish scale on the floor.
    const jointMat=new THREE.MeshStandardMaterial({color:0x655e51,roughness:1,transparent:true,opacity:.24,depthWrite:false});
    const width=MAP_W*CELL, depth=MAP_H*CELL;
    const jointsX=[],jointsZ=[];
    for(let x=-width/2+8;x<width/2;x+=8) jointsX.push({x,z:MAP_WORLD_CENTER_Z});
    for(let z=MAP_WORLD_CENTER_Z-depth/2+8;z<MAP_WORLD_CENTER_Z+depth/2;z+=8) jointsZ.push({x:0,z});
    instanceBoxes(new THREE.BoxGeometry(.018,.002,depth),jointMat,jointsX,.007).name="Construction / slab joints X";
    instanceBoxes(new THREE.BoxGeometry(width,.002,.018),jointMat,jointsZ,.007).name="Construction / slab joints Z";
    const spillCanvas=document.createElement("canvas");spillCanvas.width=spillCanvas.height=128;
    const sc=spillCanvas.getContext("2d"),rng=seededRandom("mortar-spills");
    const gradient=sc.createRadialGradient(64,64,5,64,64,62);
    gradient.addColorStop(0,"rgba(215,200,168,.32)");gradient.addColorStop(1,"rgba(215,200,168,0)");
    sc.fillStyle=gradient;sc.fillRect(0,0,128,128);
    for(let i=0;i<170;i++) {sc.fillStyle="rgba(223,209,178,.24)";sc.fillRect(20+rng()*88,20+rng()*88,1+rng()*2,1);}
    const spillTex=new THREE.CanvasTexture(spillCanvas);spillTex.colorSpace=THREE.SRGBColorSpace;
    const spillMat=new THREE.MeshStandardMaterial({map:spillTex,transparent:true,depthWrite:false,roughness:1,polygonOffset:true,polygonOffsetFactor:-1});
    spillMat.defines={...spillMat.defines,RB_LAID:""};
    const spills=wallPositions.filter((p,i)=>i%9===0).map(p=>({x:p.x+CELL*.65,z:p.z}));
    const spillGeo=new THREE.PlaneGeometry(4.5,3);spillGeo.rotateX(-Math.PI/2);
    instanceBoxes(spillGeo,spillMat,spills,.012).name="Construction / mortar dust";

    // Worn route language: a restrained centre guide and three exit thresholds.
    // These are deliberately interrupted instead of drawing pristine videogame
    // lines across the entire arena.
    const routeSegments = [];
    for (let z = -28; z <= 108; z += 13.5) routeSegments.push({ x: 0, z, w: 0.18, d: 6.2 });
    for (const x of [-44, 0, 44]) routeSegments.push({ x, z: 116.9, w: 7.2, d: 0.22 });
    for (const seg of routeSegments) {
      const mark = new THREE.Mesh(new THREE.PlaneGeometry(seg.w, seg.d), routeMat);
      mark.rotation.x = -Math.PI * 0.5;
      mark.position.set(seg.x, 0.018, seg.z);
      mark.receiveShadow = true;
      scene.add(mark);
    }

    // Hazard ticks visually explain the three exterior breach points and make the
    // arena-to-street transition legible from across the map.
    for (const exitX of [-44, 0, 44]) {
      for (let i = -3; i <= 3; i++) {
        const tick = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.035, 1.5), i % 2 ? darkMetal : cautionMat);
        tick.position.set(exitX + i * 0.72, 0.035, 117.1);
        tick.rotation.y = -0.38;
        tick.receiveShadow = true;
        scene.add(tick);
      }
    }

    function makeSectorSign(text, x, z, ry) {
      const canvas = document.createElement("canvas");
      canvas.width = 512; canvas.height = 128;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#d7b85f"; ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = "#d3a64a"; ctx.fillRect(0, 0, 12, canvas.height);
      ctx.strokeStyle = "#607481"; ctx.lineWidth = 4; ctx.strokeRect(2, 2, canvas.width - 4, canvas.height - 4);
      ctx.fillStyle = "#28271e"; ctx.font = "700 32px Arial"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(text, 270, 64);
      const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace;
      const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: .95, metalness: 0 });
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 1.4), mat);
      sign.position.set(x, 3.25, z); sign.rotation.y = ry;
      scene.add(sign);
    }
    makeSectorSign("ZONE A / SLAB WORKS", -65.94, 28, Math.PI * 0.5);
    makeSectorSign("ZONE B / FORMWORK", 65.94, 78, -Math.PI * 0.5);

    // Repeated service panels add human scale to long boundary runs. They sit
    // almost flush to existing walls and are visual only.
    for (const [x, z] of [[-65.95,8],[-65.95,62],[65.95,35],[65.95,94]]) {
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.11, 1.35, 1.05), darkMetal);
      box.position.set(x, 1.15, z); box.castShadow = true; scene.add(box);
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.125, 0.08, 0.74), cautionMat);
      strip.position.set(x + (x < 0 ? 0.015 : -0.015), 1.48, z); scene.add(strip);
    }
  }

  // Interior cover / set-dressing — turns the empty rooms into a real combat map:
  // crate clusters, waist-high barriers (shoot-over cover) and tall server racks
  // (hard cover / sightline breaks). One shared box geometry + 3 shared materials, so
  // collapseStaticDrawCalls instances the whole set into ~3 draw calls. Every prop
  // registers an AABB in scene.userData.propColliders (the same list the player, enemy
  // and bullet collision all read). The central spawn / pack-a-punch room is left clear.
  function buildInteriorProps(THREE, scene, wallMeshes, renderer) {
    const pc = scene.userData.propColliders;
    const box = new THREE.BoxGeometry(1, 1, 1);
    const concrete = new THREE.MeshStandardMaterial({ color: 0x98958a, roughness: .9 });
    const crate = new THREE.MeshStandardMaterial({ color: 0x806443, roughness: .85 });
    concrete.color.setHex(0xd2cfc6);
    crate.color.setHex(0xe1cfad);
    applyPhotographicMaterial(THREE, renderer, concrete, 'concrete');
    applyPhotographicMaterial(THREE, renderer, crate, 'wood');
    concrete.name = 'Construction / concrete cover';
    crate.name = 'Construction / timber crates';
    concrete.userData.impactSurface = "concrete";
    crate.userData.impactSurface = "wood";
    // Eight cover clusters across the approach lanes: a low firing wall, a tall
    // crate and a perpendicular barrier form flanks without closing any route.
    for (const [x,z] of [[-24,-22],[24,-22],[-24,12],[24,12],[-24,52],[24,52],[-16,100],[16,100]]) {
      const flip = x < 0 ? -1 : 1;
      for (const [cx,cz,w,h,d,mat] of [[x,z,7,1.2,1,concrete],[x+5*flip,z+3,2.4,2.2,2.4,crate],[x-4*flip,z+3,1,1.4,5,concrete]]) {
        if (wallAtWorldRadius(cx, cz, Math.max(w,d) / 2 + .5)) continue;
        const mesh = new THREE.Mesh(box, mat); mesh.name = "Arena Cover";
        mesh.scale.set(w,h,d); mesh.position.set(cx,h/2,cz);
        mesh.castShadow = true; mesh.receiveShadow = true;
        scene.add(mesh); wallMeshes.push(mesh);
        pc.push({ minX:cx-w/2,maxX:cx+w/2,minZ:cz-d/2,maxZ:cz+d/2,minY:0,maxY:h });
      }
    }
  }

  // ── Interior set: the building site itself ──────────────────────────────────
  // assets/world/interior-set.glb, generated by src/scripts/build-interior-set.py:
  // deck and columns, crane, cores, scaffolds, upper storeys, plant and cover.
  // Meshes are named <material>_<solid|thin>_<region>; only `solid` ones stop
  // bullets. Colliders and roofed cells travel in the scene extras.
  function makeSetSignTexture(THREE, renderer) {
    const W = 512, H = 256, cv = document.createElement("canvas");
    cv.width = W * 4; cv.height = H * 4;
    const c = cv.getContext("2d"), rng = seededRandom("site-signs");
    const font = (px, face = "Arial Black, Arial") => { c.font = `900 ${px}px ${face}`; };
    const board = (id, bg, draw) => {
      c.save(); c.translate(id % 4 * W, Math.floor(id / 4) * H); c.beginPath(); c.rect(0, 0, W, H); c.clip();
      c.fillStyle = bg; c.fillRect(0, 0, W, H); c.textAlign = "center"; c.textBaseline = "middle"; draw();
      // Weather: dust from below, runs from the fixings, scuffs.
      const g = c.createLinearGradient(0, H * .45, 0, H); g.addColorStop(0, "rgba(120,104,80,0)"); g.addColorStop(1, "rgba(120,104,80,.34)");
      c.fillStyle = g; c.fillRect(0, 0, W, H);
      for (let i = 0; i < 34; i++) { c.fillStyle = `rgba(70,58,44,${.04 + rng() * .09})`; c.fillRect(rng() * W, rng() * H * .7, 1 + rng() * 3, 20 + rng() * 90); }
      for (const x of [14, W - 14]) for (const y of [14, H - 14]) { c.fillStyle = "#5b5a55"; c.beginPath(); c.arc(x, y, 5, 0, 7); c.fill(); }
      c.restore();
    };
    const lines = (rows, col, x = W / 2) => { c.fillStyle = col; for (const [t, y, px] of rows) { font(px); c.fillText(t, x, y, W - 50); } };
    const triangle = (x, y, r) => {
      c.fillStyle = "#17171a"; c.beginPath(); c.moveTo(x, y - r); c.lineTo(x + r, y + r * .75); c.lineTo(x - r, y + r * .75); c.fill();
      c.fillStyle = "#e7b01c"; c.beginPath(); c.moveTo(x, y - r * .72); c.lineTo(x + r * .74, y + r * .6); c.lineTo(x - r * .74, y + r * .6); c.fill();
      c.fillStyle = "#17171a"; font(r * .95); c.fillText("!", x, y + r * .12);
    };
    const YEL = "#e2ab1f", INK = "#1b1b1d", WHT = "#dedcd3", BLU = "#1f4a6b", RED = "#a92a1f";
    board(0, INK, () => { lines([["UNKNW", 104, 128], ["TOWER  \u00b7  LEVEL 01", 204, 40]], WHT); c.fillStyle = YEL; c.fillRect(56, 168, W - 112, 6); });
    board(1, WHT, () => {
      c.fillStyle = BLU; c.fillRect(0, 0, W, 62); lines([["SITE SAFETY", 33, 38]], WHT);
      ["HARD HATS", "HI-VIS", "BOOTS", "EYE CARE"].forEach((t, i) => { const x = 72 + i * 123; c.fillStyle = BLU; c.beginPath(); c.arc(x, 126, 44, 0, 7); c.fill(); c.fillStyle = WHT; font(17); c.fillText(t.split(" ")[0], x, 126); });
      c.fillStyle = RED; c.fillRect(0, 194, W, 62); lines([["NO UNAUTHORISED ACCESS", 225, 27]], WHT);
    });
    board(2, YEL, () => { triangle(96, 128, 74); lines([["DANGER", 74, 60], ["CRANE WORKING", 142, 34], ["OVERHEAD", 186, 34]], INK, 334); });
    board(3, "#1d6a3e", () => { lines([["SITE EXIT", 104, 78], ["STREET LEVEL", 188, 34]], WHT); });
    board(4, WHT, () => { c.fillStyle = BLU; c.fillRect(0, 0, 206, H); font(170); c.fillStyle = WHT; c.fillText("A", 103, 136); lines([["LIFT CORE", 92, 40], ["LEVELS 01-24", 158, 28]], INK, 356); });
    board(5, WHT, () => { c.fillStyle = RED; c.fillRect(0, 0, 206, H); font(170); c.fillStyle = WHT; c.fillText("B", 103, 136); lines([["LIFT CORE", 92, 40], ["POUR IN PROGRESS", 158, 24]], INK, 356); });
    board(6, BLU, () => { lines([["SITE OFFICE", 100, 62], ["ALL VISITORS REPORT HERE", 184, 27]], WHT); });
    board(9, YEL, () => { triangle(96, 128, 70); lines([["REBAR ENDS", 96, 42], ["CAP BEFORE CLIMBING", 160, 24]], INK, 336); });
    board(10, "#c9b48a", () => { c.save(); c.translate(W / 2, H / 2); c.rotate(-.04); c.fillStyle = RED; font(76); c.fillText("POUR 3B", 0, -26); font(34); c.fillText("DO NOT STRIKE", 0, 54); c.restore(); });
    board(11, BLU, () => { lines([["EYE PROTECTION", 92, 48], ["MUST BE WORN", 164, 48]], WHT); });
    board(12, YEL, () => { for (let x = -H; x < W; x += 72) { c.fillStyle = INK; c.beginPath(); c.moveTo(x, H); c.lineTo(x + 36, H); c.lineTo(x + 86, H - 50); c.lineTo(x + 50, H - 50); c.fill(); } lines([["PLANT CROSSING", 84, 46], ["GIVE WAY", 150, 40]], INK); });
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = Math.min(8, renderer.capabilities?.getMaxAnisotropy?.() || 1);
    return tex;
  }

  function makeNetTexture(THREE) {
    const cv = document.createElement("canvas"); cv.width = cv.height = 128;
    const c = cv.getContext("2d"), rng = seededRandom("debris-net");
    c.fillStyle = "rgba(78,102,86,.5)"; c.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 128; i += 4) { c.fillStyle = "rgba(104,130,110,.5)"; c.fillRect(i, 0, 2, 128); c.fillRect(0, i, 128, 2); }
    c.fillStyle = "rgba(44,74,56,.85)"; c.fillRect(0, 0, 128, 5); c.fillRect(0, 0, 4, 128);
    for (let i = 0; i < 26; i++) { c.fillStyle = `rgba(150,140,112,${rng() * .22})`; c.fillRect(rng() * 128, rng() * 128, 2 + rng() * 5, 14 + rng() * 60); }
    const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    return t;
  }

  function interiorSetMaterials(THREE, renderer) {
    // Paint, timber and spoil share one patch: world-space grime over vertex colour.
    const weathered = (material, id, body) => {
      material.vertexColors = true;
      material.customProgramCacheKey = () => `rb-set2-${id}`;
      material.onBeforeCompile = (shader) => {
        patchWorldVertex(shader);
        useLattice(THREE, shader);
        shader.fragmentShader = `${RB_NOISE_GLSL}\n` + shader.fragmentShader.replace("#include <color_fragment>", `
          #include <color_fragment>
          vec3 rbN = normalize(vRbNormal);
          vec2 rbP = abs(rbN.y) > .6 ? vRbWorld.xz : vec2(vRbWorld.x + vRbWorld.z, vRbWorld.y);
          float rbBroad = rbFbm(rbP * 1.7), rbFine = rbNoise(rbP * 23.);
          float rbLow = 1. - smoothstep(.05, .9 + rbBroad, vRbWorld.y);
          float rbTop = smoothstep(.6, .95, rbN.y);
          ${body}
        `).replace("#include <roughnessmap_fragment>", `
          #include <roughnessmap_fragment>
          roughnessFactor = clamp(roughnessFactor + (rbBroad - .4) * .35 + rbLow * .2, .3, 1.);
        `);
        patchSky(shader, 1);
      };
      return material;
    };
    const paint = new THREE.MeshStandardMaterial({ roughness: .62, metalness: .12, envMapIntensity: .8 });
    applyPhotographicMaterial(THREE, renderer, paint, "metal"); paint.map = null; paint.metalnessMap = null; paint.roughnessMap = null; paint.aoMap = null;
    weathered(paint, "paint", `
      diffuseColor.rgb *= .84 + .3 * rbBroad;
      // Small chips down to primer and rust, gathered in patches and along rounded edges; dust on ledges and low down.
      // Dark things (rubber, tracks, glass) have no paint to lose and show less dust.
      float rbPale = smoothstep(.012, .06, dot(diffuseColor.rgb, vec3(.33)));
      float rbBend = length(fwidth(rbN)) / max(length(fwidth(vRbWorld)), 1e-5);
      float rbEdge = smoothstep(14., 60., rbBend) * smoothstep(.35, .6, rbBroad + rbFine * .25);
      float rbChip = smoothstep(.78, .83, rbNoise(rbP * 61.) * .34 + rbNoise(rbP * 23. + 7.) * .16 + rbBroad * .62);
      rbChip = max(rbChip, rbEdge * .7) * rbPale;
      diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(.12, .055, .028), vec3(.23, .21, .19), rbFine), rbChip * .75);
      float rbRun = smoothstep(.62, .8, rbNoise(vec2(rbP.x * 19., rbP.y * 1.3))) * smoothstep(.4, .65, rbBroad) * (1. - rbTop); // rain through the dirt
      diffuseColor.rgb *= 1. - .22 * rbRun;
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.29, .25, .19), clamp(rbLow * .5 + rbTop * .3 * rbBroad * 1.6, 0., .7) * mix(.35, 1., rbPale));
    `).userData.impactSurface = "metal";
    const wood = new THREE.MeshStandardMaterial({ roughness: .92, metalness: 0, color: 0xf2e6cf });
    applyPhotographicMaterial(THREE, renderer, wood, "wood");
    weathered(wood, "wood", `
      // Site timber is pale spruce, so lift the scan and keep only its grain.
      float rbGrain = dot(sampledDiffuseColor.rgb, vec3(.33));
      diffuseColor.rgb = vColor.rgb * vec3(.60, .43, .25) * (.62 + 2.6 * rbGrain) * (.86 + .3 * rbBroad);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.21, .19, .16), rbLow * .35);
    `).userData.impactSurface = "wood";
    const earth = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
    applyPhotographicMaterial(THREE, renderer, earth, "asphalt"); earth.map = null; earth.roughnessMap = null; earth.aoMap = null; earth.normalScale.setScalar(1.1);
    weathered(earth, "earth", "diffuseColor.rgb *= (.62 + .62 * rbBroad) * (.8 + .4 * rbFine);").userData.impactSurface = "dirt";
    const built = (kind) => { const m = constructionMaterial(THREE, renderer, kind); m.vertexColors = true; return m; };
    const cast = built("formwork"), block = built("block"), ply = built("plywood");
    const sign = new THREE.MeshStandardMaterial({ map: makeSetSignTexture(THREE, renderer), roughness: .6, metalness: 0 });
    sign.userData.impactSurface = "metal";
    const net = new THREE.MeshStandardMaterial({ map: makeNetTexture(THREE), transparent: true, depthWrite: false, side: THREE.DoubleSide, roughness: 1, metalness: 0 });
    // Lit bulbs without lights: the scene's light count must never change.
    const lamp = new THREE.MeshStandardMaterial({ color: 0xfff1d6, emissive: 0xffc27a, emissiveIntensity: 2.4, roughness: .4 });
    const set = { paint, wood, earth, cast, block, ply, sign, net, lamp };
    for (const [name, material] of Object.entries(set)) material.name = `Interior set / ${name}`;
    for (const [level, names] of [[block, ply], [paint, wood], [sign, lamp, net]].entries()) for (const material of names) layerSurface(material, level + 1);
    return set;
  }

  /** Adds the loaded set to the scene. `gltf` null = file missing, use plain cover. */
  function installInteriorSet(THREE, scene, renderer, wallMeshes, gltf, skyTexture) {
    if (devMapRows()) return null; // a custom grid has other walls: leave it bare
    if (!gltf) { buildInteriorProps(THREE, scene, wallMeshes, renderer); return null; }
    const materials = interiorSetMaterials(THREE, renderer), group = new THREE.Group();
    group.name = "Interior set";
    const meshes = [];
    gltf.scene.updateMatrixWorld(true);
    gltf.scene.traverse(o => { if (o.isMesh) meshes.push(o); });
    for (const mesh of meshes) {
      const [kind, solidity] = mesh.name.split("_");
      // Unpack quantised positions into world space, so ray tests index plain floats.
      const src = mesh.geometry.attributes.position, pos = new Float32Array(src.count * 3), v = new THREE.Vector3();
      for (let i = 0; i < src.count; i++) v.fromBufferAttribute(src, i).applyMatrix4(mesh.matrixWorld).toArray(pos, i * 3);
      mesh.geometry.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      mesh.geometry.computeBoundingBox(); mesh.geometry.computeBoundingSphere();
      const out = new THREE.Mesh(mesh.geometry, materials[kind] || materials.paint);
      out.name = `Interior set / ${kind} ${solidity}`;
      out.userData.noInstancing = true;
      out.receiveShadow = kind !== "lamp";
      out.castShadow = solidity === "solid";
      out.matrixAutoUpdate = false;
      if (solidity === "solid") wallMeshes.push(out);
      group.add(out);
    }
    scene.add(group);
    if (!window.__mobileMode && !renderer.isWebGPURenderer) buildSiteFloods(THREE, scene);
    scene.userData.interiorLampMaterial = materials.lamp;
    const extras = gltf.scene.userData || {};
    for (const [minX, maxX, minZ, maxZ, minY, maxY] of extras.colliders || []) scene.userData.propColliders.push({ minX, maxX, minZ, maxZ, minY, maxY });
    scene.userData.interiorRoofs = { y: extras.roofY || WALL_H, cells: new Set((extras.roofs || []).map(([x, , z]) => `${Math.round(x / CELL)},${Math.round(z / CELL)}`)) };
    if (skyTexture) {
      skyTexture.flipY = false; skyTexture.colorSpace = THREE.NoColorSpace; skyTexture.needsUpdate = true;
      siteSky.value = skyTexture;
    }
    return group;
  }

  /** How much the lamps count for against the daylight, 0..1. */
  let siteLampOn = 1, siteLampLevel = 1;
  function dimInteriorLamps(level) { siteLampLevel = level; siteLamp.value = siteLampOn * level; }

  /** Festoon lamps on or off (they go out in a blackout wave). */
  function setInteriorLamps(scene, on) {
    siteLampOn = on ? 1 : 0; siteLamp.value = siteLampOn * siteLampLevel;
    const lamp = scene.userData.interiorLampMaterial;
    if (lamp) lamp.emissiveIntensity = on ? 2.4 : 0;
  }

  /** True where a cast deck hangs over this spot. */
  function roofedAt(scene, x, z) {
    return !!scene.userData.interiorRoofs?.cells.has(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`);
  }

  function buildInteriorExteriorFacade(THREE, scene, renderer) {
    // Geometry constants derived from the MAP grid
    const TOTAL_W  = MAP_W * CELL;                          // 136
    const SOUTH_Z  = (MAP_H - 1 - MAP_WORLD_ANCHOR_H * 0.5 + 0.5) * CELL + CELL * 0.5; // exterior face of south wall
    const NORTH_Z  = (0     - MAP_WORLD_ANCHOR_H * 0.5 + 0.5) * CELL - CELL * 0.5;     // exterior face of north wall
    const EAST_X   =  MAP_W * CELL * 0.5;                  // +68
    const WEST_X   = -MAP_W * CELL * 0.5;                  // -68
    const TOTAL_D  = MAP_H * CELL;                          // 160

    // ── Canvas textures ────────────────────────────────────────────────────
    function makeFacadeTex(w, h) {
      const cv = document.createElement("canvas"); cv.width = w; cv.height = h;
      const ctx = cv.getContext("2d");
      // Base concrete
      ctx.fillStyle = "#6e7278"; ctx.fillRect(0, 0, w, h);
      // Subtle aggregate noise
      const rng = (() => { let s=9312; return () => { s ^= s << 13; s ^= s >> 17; s ^= s << 5; return (s >>> 0) / 0xffffffff; }; })();
      for (let i = 0; i < 6000; i++) {
        const v = 85 + Math.floor(rng() * 40);
        ctx.fillStyle = `rgba(${v},${v+2},${v+4},0.22)`;
        ctx.fillRect(rng()*w, rng()*h, 1+rng()*2, 1);
      }
      // Horizontal form-tie lines every ~2.5 m (40 px at 16px/m)
      ctx.strokeStyle = "rgba(40,40,40,0.18)"; ctx.lineWidth = 1.5;
      for (let y = 32; y < h; y += 40) { ctx.beginPath(); ctx.moveTo(0,y); ctx.lineTo(w,y); ctx.stroke(); }
      // Vertical panel joints every ~4 m
      ctx.strokeStyle = "rgba(30,30,30,0.14)"; ctx.lineWidth = 1;
      for (let x = 64; x < w; x += 64) { ctx.beginPath(); ctx.moveTo(x,0); ctx.lineTo(x,h); ctx.stroke(); }
      const t = new THREE.CanvasTexture(cv);
      t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace;
      return t;
    }

    function makeRoofTex() {
      const cv = document.createElement("canvas"); cv.width = 256; cv.height = 256;
      const ctx = cv.getContext("2d");
      ctx.fillStyle = "#3a3d41"; ctx.fillRect(0, 0, 256, 256);
      const rng = (() => { let s=7777; return () => { s ^= s << 13; s ^= s >> 17; s ^= s << 5; return (s >>> 0) / 0xffffffff; }; })();
      for (let i = 0; i < 4000; i++) {
        const v = 45 + Math.floor(rng()*30);
        ctx.fillStyle = `rgba(${v},${v},${v},0.3)`;
        ctx.fillRect(rng()*256, rng()*256, 1+rng()*3, 1+rng()*2);
      }
      // Tar seams
      ctx.strokeStyle = "rgba(20,20,20,0.35)"; ctx.lineWidth = 2;
      for (let y = 40; y < 256; y += 40) { ctx.beginPath(); ctx.moveTo(0,y); ctx.lineTo(256,y); ctx.stroke(); }
      const t = new THREE.CanvasTexture(cv);
      t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace;
      return t;
    }

    function makeWindowTex() {
      const cv = document.createElement("canvas"); cv.width = 128; cv.height = 128;
      const ctx = cv.getContext("2d");
      // Dark tinted glass base
      ctx.fillStyle = "#1a2430"; ctx.fillRect(0, 0, 128, 128);
      // Interior glow variation
      const rng = (() => { let s=5151; return () => { s ^= s << 13; s ^= s >> 17; s ^= s << 5; return (s >>> 0) / 0xffffffff; }; })();
      const g = ctx.createRadialGradient(64,80,0,64,64,90);
      g.addColorStop(0,"rgba(200,220,255,0.12)"); g.addColorStop(1,"rgba(0,0,0,0)");
      ctx.fillStyle = g; ctx.fillRect(0,0,128,128);
      // Frame lines
      ctx.strokeStyle = "rgba(180,190,210,0.55)"; ctx.lineWidth = 3;
      ctx.strokeRect(4,4,120,120);
      ctx.beginPath(); ctx.moveTo(64,4); ctx.lineTo(64,124); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(4,72); ctx.lineTo(124,72); ctx.stroke();
      const t = new THREE.CanvasTexture(cv);
      t.colorSpace = THREE.SRGBColorSpace;
      return t;
    }

    const facadeTex = makeFacadeTex(512, 256);
    facadeTex.repeat.set(8, 2);
    const roofTex   = makeRoofTex();
    roofTex.repeat.set(14, 18);

    const facadeMat = new THREE.MeshStandardMaterial({ map: facadeTex, roughness: 0.88, metalness: 0.04, color: 0xd0d4d8 });
    const roofMat   = new THREE.MeshStandardMaterial({ map: roofTex,   roughness: 0.95, metalness: 0.02, color: 0xb0b2b4 });
    const parapetMat= new THREE.MeshStandardMaterial({ map: facadeTex, roughness: 0.90, metalness: 0.02, color: 0xc8ccd0 }); layerSurface(parapetMat, 1);
    const winMat = layerSurface(constructionMaterial(THREE, renderer, "plywood", 1, .4), 2);
    const darkMat   = new THREE.MeshStandardMaterial({ roughness: 0.60, metalness: 0.55, color: 0x303438 }); layerSurface(darkMat, 3);

    function box(w, h, d, x, y, z, mat) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z); scene.add(m); return m;
    }

    // ── ROOF ──────────────────────────────────────────────────────────────
    // Outdoor mode: no roof slab or parapets — the plaza is open to the sky.
    const ROOF_TOP = WALL_H + 0.7; // kept defined for scope (used by rooftop details below)
    if (!OUTDOOR_MODE) {
      // Main roof slab — bottom face at y=WALL_H+0.15 to avoid z-fighting with interior ceiling plane at y=WALL_H
      box(TOTAL_W + 1.6, 0.55, TOTAL_D + 1.6, 0, WALL_H + 0.425, MAP_WORLD_CENTER_Z, roofMat);
      // Parapet — roof top is at WALL_H + 0.425 + 0.275 = WALL_H + 0.7; parapets sit on top of that
      box(TOTAL_W + 1.6, 1.4, 0.55, 0, ROOF_TOP + 0.7, SOUTH_Z + 0.275, parapetMat);
      box(TOTAL_W + 1.6, 1.0, 0.45, 0, ROOF_TOP + 0.5, NORTH_Z - 0.225, parapetMat);
      box(0.45, 1.0, TOTAL_D + 1.6, EAST_X + 0.225, ROOF_TOP + 0.5, MAP_WORLD_CENTER_Z, parapetMat);
      box(0.45, 1.0, TOTAL_D + 1.6, WEST_X - 0.225, ROOF_TOP + 0.5, MAP_WORLD_CENTER_Z, parapetMat);
    }

    // ── SOUTH FACADE ──────────────────────────────────────────────────────
    // South wall exits (row 39): ++ at mx=5-6, 16-17, 27-28
    // Exit world-x spans (cell edge to cell edge):
    //   Exit 1: -48 to -40  (centre x=-44)
    //   Exit 2:  -4 to  +4  (centre x=  0)
    //   Exit 3:  40 to  48  (centre x= 44)
    const FACE_D = 0.35;  // facade slab depth
    const FACE_Z = SOUTH_Z + FACE_D * 0.5;

    // Solid facade panels between the three door openings
    const southSolid = [
      [-58, 20],   // x=-68 to -48
      [-22, 36],   // x=-40 to  -4
      [ 22, 36],   // x= +4 to +40
      [ 58, 20],   // x=+48 to +68
    ];
    for (const [cx, w] of southSolid) {
      // Bare blockwork, so the street side is the same building as the inside.
      box(w, WALL_H, FACE_D, cx, WALL_H * 0.5, FACE_Z, constructionMaterial(THREE, renderer, "block", w / 4, WALL_H / 4));
    }

    // Continuous header strip above doors (full width, bottom 0.8 m of top)
    box(TOTAL_W, 0.8, FACE_D, 0, WALL_H - 0.4, FACE_Z, parapetMat);

    // Door surrounds — dark recessed frames at each exit
    const exits = [[-44, 8], [0, 8], [44, 8]];
    for (const [ex, ew] of exits) {
      // Lintel
      box(ew + 0.4, 0.3, FACE_D + 0.05, ex, WALL_H - 0.55, FACE_Z, darkMat);
      // Side jambs
      box(0.22, WALL_H, FACE_D + 0.05, ex - ew * 0.5 - 0.11, WALL_H * 0.5, FACE_Z, darkMat);
      box(0.22, WALL_H, FACE_D + 0.05, ex + ew * 0.5 + 0.11, WALL_H * 0.5, FACE_Z, darkMat);
    }

    // Window strips on upper 1.6 m of each solid panel
    const winH = 1.3, winY = WALL_H - 0.9;
    const winPanels = [
      { cx: -58, w: 20 }, { cx: -22, w: 36 }, { cx: 22, w: 36 }, { cx: 58, w: 20 },
    ];
    for (const { cx, w } of winPanels) {
      const count = Math.max(1, Math.floor(w / 5));
      const spacing = w / count;
      for (let i = 0; i < count; i++) {
        const wx = cx - w * 0.5 + spacing * (i + 0.5);
        box(spacing * 0.65, winH, FACE_D + 0.002, wx, winY, FACE_Z, winMat); // flush: a proud edge caught the sun as a broken dotted line
      }
    }

    // ── EAST FACADE (visible from inside exterior zone east side) ─────────
    const sideD_face = 0.35;
    box(sideD_face, WALL_H, TOTAL_D, EAST_X + sideD_face * 0.5, WALL_H * 0.5, MAP_WORLD_CENTER_Z, facadeMat);
    // East parapet cap handled above

    // ── WEST FACADE ───────────────────────────────────────────────────────
    box(sideD_face, WALL_H, TOTAL_D, WEST_X - sideD_face * 0.5, WALL_H * 0.5, MAP_WORLD_CENTER_Z, facadeMat);

    // ── ROOFTOP DETAILS ───────────────────────────────────────────────────
    // Outdoor mode: no roof, so no rooftop HVAC / penthouse / antennas.
    if (!OUTDOOR_MODE) {
      const rng = (() => { let s=4242; return () => { s ^= s << 13; s ^= s >> 17; s ^= s << 5; return (s >>> 0) / 0xffffffff; }; })();
      const roofY = ROOF_TOP;

      // HVAC units along the south parapet (visible as silhouettes from exterior)
      const acPositions = [-52, -38, -10, 14, 36, 52];
      for (const ax of acPositions) {
        const aw = 1.4 + rng() * 0.6, ah = 0.9 + rng() * 0.5, ad = 1.0 + rng() * 0.4;
        box(aw, ah, ad, ax, roofY + ah * 0.5, SOUTH_Z - 3, darkMat);
        // Exhaust pipe
        box(0.14, 0.6 + rng() * 0.4, 0.14, ax + aw * 0.3, roofY + ah + 0.3, SOUTH_Z - 3 + ad * 0.3, darkMat);
      }

      // Rooftop stairwell / elevator penthouse (centre)
      box(6, 2.8, 5, 0, roofY + 1.4, MAP_WORLD_CENTER_Z - 4, parapetMat);
      box(6.2, 0.2, 5.2, 0, roofY + 2.8 + 0.1, MAP_WORLD_CENTER_Z - 4, roofMat);

      // Antenna masts near corners
      for (const [ax, az] of [[-60, -36], [60, -36], [-60, 110], [60, 110]]) {
        box(0.08, 4.5, 0.08, ax, roofY + 2.25, az, darkMat);
      }
    }

    // ── BASE TRIM ─────────────────────────────────────────────────────────
    // Dark plinth at ground level along south and side faces
    // Broken at the three exits: one strip across them stood as a kerb in every doorway.
    for (const [cx, w] of southSolid) box(w, 0.55, FACE_D + 0.1, cx, 0.275, SOUTH_Z + 0.05, darkMat);
    box(sideD_face + 0.1, 0.55, TOTAL_D, EAST_X + 0.05, 0.275, MAP_WORLD_CENTER_Z, darkMat);
    box(sideD_face + 0.1, 0.55, TOTAL_D, WEST_X - 0.05, 0.275, MAP_WORLD_CENTER_Z, darkMat);
  }

  function buildCheapLightFixtures(THREE, scene) {
    // Rectangular LED panel housing flush-mounted to ceiling
    const panelGeo    = new THREE.BoxGeometry(0.72, 0.06, 0.38);
    const diffuserGeo = new THREE.BoxGeometry(0.68, 0.052, 0.34);
    const trimGeo     = new THREE.BoxGeometry(0.76, 0.04, 0.42);

    const housingMat = new THREE.MeshStandardMaterial({
      color: 0x28303e,
      roughness: 0.42,
      metalness: 0.62,
    });

    const trimMat = new THREE.MeshStandardMaterial({
      color: 0x404858,
      roughness: 0.36,
      metalness: 0.68,
    });

    // Bright warm-white emissive panel face
    const diffuserMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xe8f4ff,
      emissiveIntensity: 6.2,
      roughness: 0.18,
      metalness: 0.0,
      transparent: true,
      opacity: 0.98,
    });

    const panelItems   = [];
    const diffItems    = [];
    const trimItems    = [];

    const ceilY = WALL_H;
    for (const l of ROOM_LIGHTS) {
      if (l.y < 3) continue; // skip low-hung fill lights — no fixture needed
      const fy = ceilY - 0.03;
      panelItems.push({ x: l.x, y: fy,        z: l.z });
      diffItems.push({  x: l.x, y: fy - 0.056, z: l.z });
      trimItems.push({  x: l.x, y: fy + 0.01,  z: l.z });
    }

    makeInstancedBoxesLikeMesh(THREE, scene, trimGeo,     trimMat,    trimItems);
    makeInstancedBoxesLikeMesh(THREE, scene, panelGeo,    housingMat, panelItems);
    makeInstancedBoxesLikeMesh(THREE, scene, diffuserGeo, diffuserMat, diffItems);
  }

  function makeInstancedBoxesLikeMesh(THREE, scene, geometry, material, items) {
    if (!items.length) return null;

    const mesh = new THREE.InstancedMesh(geometry, material, items.length);
    const matrix = new THREE.Matrix4();
    const position = new THREE.Vector3();
    const quaternion = new THREE.Quaternion();
    const scale = new THREE.Vector3();

    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      position.set(item.x, item.y, item.z);
      quaternion.identity();
      scale.set(item.sx || 1, item.sy || 1, item.sz || 1);

      matrix.compose(position, quaternion, scale);
      mesh.setMatrixAt(i, matrix);
    }

    mesh.instanceMatrix.needsUpdate = true;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    scene.add(mesh);

    return mesh;
  }

  window.RoomBreachEnvironment = {
    MAP,
    MAP_W,
    MAP_H,
    CELL,
    WALL_H,
    PLAYER_H,
    ROOM_LIGHTS,
    mapToWorld,
    worldToMap,
    wallAt,
    wallAtWorld,
    wallAtWorldRadius,
    isOpenCell,
    cellCenter,
    setupEnvironmentLighting,
    buildLevel,
    installInteriorSet,
    roofedAt,
    SITE_FLOODS,
    shadeActor, foldAlong, skinGLSL,
    layerSurface,
    dressProp,
    useWearSheet,
    dressProps,
    lightStreet,
    soakWorld, settleWorld,
    wetnessAt,
    waterAt,
    atmo,
    atmoGLSL: { lines: RB_ATMO_GLSL, use: useAtmo, get grain() { return grainGLSL(); }, useGrain, noise: RB_LATTICE_GLSL, useNoise: useLattice },
    setInteriorLamps,
    dimInteriorLamps,
    applyDevOverrides,
    applyPhotographicMaterial,
  };
})();
