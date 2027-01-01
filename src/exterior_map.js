/**
 * exterior_map.js — Outdoor zone for UNKNW
 * A connected civic street with parking, storefronts and a statue square.
 * Geometry is batched by material and shares the interior lighting/asset pipeline.
 */
(function () {
  "use strict";

  // ── Ensure facade function exists (called by environment.js) ──────────
  if (typeof window.buildInteriorExteriorFacade === 'undefined') {
    window.buildInteriorExteriorFacade = function() {
      // Stub – no operation
    };
  }

  // ── Zone constants ────────────────────────────────────────────────────────
  // EXT_Z_NEAR must line up exactly with the interior floor's south edge
  // (MAP_WORLD_CENTER_Z + MAP_H*CELL/2 = 120). If it doesn't, a dead band forms
  // between interior and exterior that both blocks the exits and z-fights the
  // two ground planes. 120 makes them meet edge-to-edge.
  const EXT_Z_NEAR = 120;
  const EXT_Z_FAR  = 380;   // extended: the exterior is now a deep city district
  const EXT_X_MIN  = -135;  // widened: a full city grid flanks the central avenue
  const EXT_X_MAX  =  135;

  // PLAYABLE box — deliberately the ORIGINAL pre-expansion plaza. The city grid
  // beyond it is pure vista: fully built and visible so the world reads as vast,
  // but movement (extWallAt), the boundary colliders and the world-clamp
  // (__extBounds) all stop at these bounds. Cheap "big world" feel, zero cost.
  const PLAY_X_MIN = -72;
  const PLAY_X_MAX =  72;
  const PLAY_Z_FAR = 230;

  // ── Collision (runs immediately) ──────────────────────────────────────────
  const colliders = [];
  // Who stands in each 4 m square: every enemy asks many times a frame, and there are hundreds of footprints.
  const SQUARE = 4, squares = new Map();
  const squareAt = (x, z) => Math.floor(x / SQUARE) * 4096 + Math.floor(z / SQUARE);
  function addCollider(cx, cz, w, d) {
    const c = { x: cx, z: cz, hw: w * 0.5, hd: d * 0.5 };
    colliders.push(c);
    const fromX = Math.floor((Math.max(cx - c.hw, PLAY_X_MIN)) / SQUARE), toX = Math.floor(Math.min(cx + c.hw, PLAY_X_MAX) / SQUARE);
    const fromZ = Math.floor((Math.max(cz - c.hd, EXT_Z_NEAR)) / SQUARE), toZ = Math.floor(Math.min(cz + c.hd, PLAY_Z_FAR) / SQUARE);
    for (let i = fromX; i <= toX; i++) for (let j = fromZ; j <= toZ; j++) {
      const key = i * 4096 + j, there = squares.get(key);
      if (there) there.push(c); else squares.set(key, [c]);
    }
  }
  function extWallAt(px, pz) {
    // Solid outside the exterior box on every side. The near edge (pz < EXT_Z_NEAR)
    // is critical: below it lies only the interior, which is always inside the MAP
    // grid and never delegates here. Without this check the side "wings" beside the
    // interior and the empty space north of it read as open and the player escapes.
    if (px < PLAY_X_MIN || px > PLAY_X_MAX || pz > PLAY_Z_FAR || pz < EXT_Z_NEAR) return true;
    const near = squares.get(squareAt(px, pz));
    if (near) for (let i = 0; i < near.length; i++) {
      const c = near[i];
      if (Math.abs(px - c.x) < c.hw && Math.abs(pz - c.z) < c.hd) return true;
    }
    return false;
  }
  window.__extWallAt = extWallAt;
  // Expose collider registration so the landmark loader (and other systems) can add
  // AABB footprints that block movement in the exterior zone. (cx,cz)=centre, (w,d)=full size.
  window.__extAddCollider = addCollider;
  // Publish the exterior play-area box so the game's world-boundary failsafe stays in sync.
  window.__extBounds = { xMin: PLAY_X_MIN, xMax: PLAY_X_MAX, zNear: EXT_Z_NEAR, zFar: PLAY_Z_FAR };

  // ── Minimap layout export ─────────────────────────────────────────────────
  // The GTA-style minimap (three_fps_game.js renderMinimap) pre-renders the FULL
  // world — interior MAP grid + this exterior street — into one offscreen
  // texture. It reads:
  //  - __extMapFootprints: LIVE reference to the collider list (building AABBs,
  //    parked cars, props, boundary walls). Late registrations (landmark statue
  //    via __extAddCollider) are picked up because the texture rebuilds when the
  //    list length changes.
  //  - __extMapLayout: static street layout (road/sidewalk rects, crosswalk) —
  //    mirrors the queueBox calls in buildGround().
  window.__extMapFootprints = colliders;
  window.__extMapLayout = {
    bounds: window.__extBounds,
    roadHalfW: 19,                                  // asphalt spans x −19..19
    sidewalks: [{ x: -37, w: 10 }, { x: 37, w: 10 }],
    crosswalkZ: 153,
  };

  // ── Builder ───────────────────────────────────────────────────────────────
  window.buildExteriorPlayArea = async function (THREE, scene, renderer) {

    // seededRandom — reproducible noise
    function seededRandom(seedText) {
      let h = 2166136261 >>> 0;
      for (let i = 0; i < seedText.length; i++) {
        h ^= seedText.charCodeAt(i);
        h = Math.imul(h, 16777619) >>> 0;
      }
      return function () {
        h ^= h << 13; h ^= h >>> 17; h ^= h << 5;
        return ((h >>> 0) / 4294967296);
      };
    }

    // mergeGeometries — inlined, no CDN dependency
    function mergeGeometries(geometries) {
      let vertCount = 0, idxCount = 0, hasIndex = false;
      for (const g of geometries) {
        vertCount += g.attributes.position.count;
        if (g.index) { hasIndex = true; idxCount += g.index.count; }
      }
      const merged = new THREE.BufferGeometry();
      const attrs = Object.keys(geometries[0].attributes);
      const out = {};
      for (const name of attrs) {
        const item = geometries[0].attributes[name];
        out[name] = new Float32Array(vertCount * item.itemSize);
      }
      let vOff = 0, iOff = 0;
      const indices = hasIndex ? new Uint32Array(idxCount) : null;
      for (const g of geometries) {
        const vc = g.attributes.position.count;
        for (const name of attrs) {
          const src = g.attributes[name];
          if (!src) continue;
          const dst = out[name];
          const sz = src.itemSize;
          for (let i = 0; i < vc * sz; i++) dst[vOff * sz + i] = src.array[i];
        }
        if (indices && g.index) {
          const si = g.index.array;
          for (let i = 0; i < si.length; i++) indices[iOff + i] = si[i] + vOff;
          iOff += si.length;
        }
        vOff += vc;
      }
      for (const name of attrs) {
        const sz = geometries[0].attributes[name].itemSize;
        merged.setAttribute(name, new THREE.BufferAttribute(out[name], sz));
      }
      if (indices) merged.setIndex(new THREE.BufferAttribute(indices, 1));
      return merged;
    }

    if (!window.__wallMeshes) window.__wallMeshes = [];
    const extWallMeshes = window.__wallMeshes;

    // Lighting profile
    function getExtLightingProfile() {
      const aniso = renderer.capabilities?.getMaxAnisotropy?.() ?? 1;
      const mem = renderer.info?.memory;
      const low = (mem && mem.textures > 80) || (aniso < 2);
      const high = aniso >= 8 && !low;
      if (low)  return { tier:"low",    lampLit:12, lampIntensity:180, lampDistance:55, lampDecay:1.4, aniso:1,                 texSize:256 };
      if (high) return { tier:"high",   lampLit:12, lampIntensity:180, lampDistance:55, lampDecay:1.4, aniso:Math.min(aniso,8), texSize:512 };
      return           { tier:"medium", lampLit:12, lampIntensity:180, lampDistance:55, lampDecay:1.4, aniso:Math.min(aniso,4), texSize:384 };
    }
    const profile = getExtLightingProfile();

    // Texture helpers
    function makeTex(canvas, repeatX, repeatY, srgb) {
      const tex = new THREE.CanvasTexture(canvas);
      if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(repeatX, repeatY);
      tex.anisotropy = profile.aniso;
      tex.needsUpdate = true;
      return tex;
    }
    function loadLocal(path, repeatX, repeatY, colorSpace = false) {
      const tex = new THREE.TextureLoader().load(path);
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(repeatX, repeatY);
      if (colorSpace) tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = profile.aniso;
      return tex;
    }

    function makeRoadTex(W = 512, H = 512) {
      const canvas = document.createElement("canvas");
      canvas.width = W; canvas.height = H;
      const ctx = canvas.getContext("2d");
      // Asphalt base. Kept at a physically plausible albedo (~0.08 once multiplied by
      // the material colour): the HDRI is the only sky light, and the old rgb(60) base
      // x grey tint came to ~0.02 albedo, so the street rendered near-black in shade.
      const grad = ctx.createLinearGradient(0, 0, 0, H);
      grad.addColorStop(0, "rgb(105,108,110)"); grad.addColorStop(1, "rgb(98,101,103)");
      ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
      const rng = seededRandom("road-v3");
      // Surface imperfections
      ctx.fillStyle = "rgba(0,0,0,0.08)";
      for (let i = 0; i < 80; i++) ctx.fillRect(rng()*W, rng()*H, 1+rng()*4, 1+rng()*3);
      // Wet sheen streaks
      ctx.globalCompositeOperation = "screen";
      for (let i = 0; i < 40; i++) {
        const x = rng()*W, len = 12+rng()*80, a = (0.06+rng()*0.12);
        const g = ctx.createLinearGradient(x, rng()*H, x+len*0.3, rng()*H+len);
        g.addColorStop(0,"rgba(180,195,210,0)"); g.addColorStop(0.5,`rgba(180,195,210,${a})`); g.addColorStop(1,"rgba(180,195,210,0)");
        ctx.fillStyle = g; ctx.fillRect(x, rng()*H, Math.max(1,len*0.15), len);
      }
      ctx.globalCompositeOperation = "source-over";
      // Subtle tar patches
      ctx.fillStyle = "rgba(0,0,0,0.10)";
      for (let i = 0; i < 30; i++) ctx.fillRect(rng()*W, rng()*H, 10+rng()*50, 2+rng()*6);
      return makeTex(canvas, 3, 4, true);
    }

    function makeRoadNormalTex(size = 256) {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = size;
      const ctx = canvas.getContext("2d");
      const img = ctx.createImageData(size, size);
      const rng = seededRandom("road-normal-v2");
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const f = (2*Math.PI)/size;
          // Ripple/puddle normal detail
          const dhdx = Math.sin(x*f*5)*0.5 + Math.sin(x*f*11)*0.2 + (rng()-0.5)*0.25;
          const dhdy = Math.cos(y*f*4)*0.4 + Math.cos(y*f*9)*0.15 + (rng()-0.5)*0.25;
          const i = (y*size+x)*4;
          img.data[i]   = Math.floor(128+dhdx*60);
          img.data[i+1] = Math.floor(128+dhdy*60);
          img.data[i+2] = 215;
          img.data[i+3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
      return makeTex(canvas, 3, 4);
    }

    function makeWetRoadNormalTex(size = 256) {
      // More pronounced ripple normals for the wet surface layer
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = size;
      const ctx = canvas.getContext("2d");
      const img = ctx.createImageData(size, size);
      const rng = seededRandom("wet-road-normal");
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const f = (2*Math.PI)/size;
          const dhdx = Math.sin(x*f*3.1)*0.7 + Math.sin(x*f*7.8)*0.3 + (rng()-0.5)*0.2;
          const dhdy = Math.cos(y*f*2.7)*0.6 + Math.cos(y*f*6.4)*0.25 + (rng()-0.5)*0.2;
          const i = (y*size+x)*4;
          img.data[i]   = Math.floor(128+dhdx*70);
          img.data[i+1] = Math.floor(128+dhdy*70);
          img.data[i+2] = 200;
          img.data[i+3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
      return makeTex(canvas, 2, 3);
    }

    function makePuddleNormalTex(size = 128) {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = size;
      const ctx = canvas.getContext("2d");
      const img = ctx.createImageData(size, size);
      const rng = seededRandom("puddle-normal");
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const f = (2*Math.PI)/size;
          const dhdx = Math.sin(x*f*2)*0.9 + (rng()-0.5)*0.1;
          const dhdy = Math.cos(y*f*2)*0.9 + (rng()-0.5)*0.1;
          const i = (y*size+x)*4;
          img.data[i]   = Math.floor(128+dhdx*80);
          img.data[i+1] = Math.floor(128+dhdy*80);
          img.data[i+2] = 190;
          img.data[i+3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
      const tex = new THREE.CanvasTexture(canvas);
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(1,1);
      tex.needsUpdate = true;
      return tex;
    }

    function makeSidewalkTex(W = 512, H = 512) {
      const canvas = document.createElement("canvas");
      canvas.width = W; canvas.height = H;
      const ctx = canvas.getContext("2d");
      const rng = seededRandom("sidewalk-v2");
      ctx.fillStyle = "rgb(140,134,124)"; ctx.fillRect(0,0,W,H);
      // Base variation
      for (let i = 0; i < 120; i++) {
        const v = Math.floor(128 + (rng()-0.5)*30);
        ctx.fillStyle = `rgba(${v},${v-5},${v-10},0.12)`;
        ctx.fillRect(rng()*W, rng()*H, 4+rng()*18, 2+rng()*8);
      }
      // Tile lines
      ctx.strokeStyle = "rgba(85,80,72,0.85)"; ctx.lineWidth = 2;
      for (let x = 0; x < W; x += 52) { ctx.beginPath(); ctx.moveTo(x,0); ctx.lineTo(x,H); ctx.stroke(); }
      for (let y = 0; y < H; y += 36) { ctx.beginPath(); ctx.moveTo(0,y); ctx.lineTo(W,y); ctx.stroke(); }
      // Cracks
      ctx.strokeStyle = "rgba(60,55,48,0.5)"; ctx.lineWidth = 1;
      for (let i = 0; i < 15; i++) {
        ctx.beginPath();
        let cx2 = rng()*W, cy2 = rng()*H;
        ctx.moveTo(cx2, cy2);
        for (let s = 0; s < 4; s++) { cx2 += (rng()-0.5)*30; cy2 += (rng()-0.5)*30; ctx.lineTo(cx2, cy2); }
        ctx.stroke();
      }
      // Stains
      for (let i = 0; i < 8; i++) {
        const sx = rng()*W, sy = rng()*H;
        const sg = ctx.createRadialGradient(sx,sy,0,sx,sy,12+rng()*20);
        sg.addColorStop(0,`rgba(50,48,44,${(0.08+rng()*0.12).toFixed(2)})`);
        sg.addColorStop(1,"rgba(0,0,0,0)");
        ctx.fillStyle = sg; ctx.fillRect(sx-32,sy-32,64,64);
      }
      return makeTex(canvas, 4, 6, true);
    }

    function makeBrickTex(W = 256, H = 256) {
      const canvas = document.createElement("canvas");
      canvas.width = W; canvas.height = H;
      const ctx = canvas.getContext("2d");
      const rng = seededRandom("brick-v2");
      ctx.fillStyle = "rgb(110,58,34)"; ctx.fillRect(0,0,W,H);
      const bw = 40, bh = 18;
      for (let row = 0; row < Math.ceil(H/bh)+1; row++) {
        const off = (row%2)*bw*0.5;
        for (let col = -1; col < Math.ceil(W/bw)+1; col++) {
          const bx = col*bw+off, by = row*bh;
          const r = Math.floor(105+rng()*30), g2 = Math.floor(52+rng()*20), b = Math.floor(28+rng()*18);
          ctx.fillStyle = `rgb(${r},${g2},${b})`;
          ctx.fillRect(bx+1, by+1, bw-2, bh-2);
          ctx.strokeStyle = "rgba(60,32,18,0.7)"; ctx.lineWidth = 1;
          ctx.strokeRect(bx+0.5, by+0.5, bw-1, bh-1);
        }
      }
      return makeTex(canvas, 3, 4, true);
    }

    function makeBrickNormalTex(size = 256) {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = size;
      const ctx = canvas.getContext("2d");
      const img = ctx.createImageData(size, size);
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const bw = 40, bh = 18;
          const row = Math.floor(y/bh);
          const off = (row%2)*(bw*0.5);
          const lx = ((x+off)%bw)/bw, ly = (y%bh)/bh;
          const edge = Math.min(lx, 1-lx, ly, 1-ly) * 8;
          const bump = Math.min(1, edge);
          const i = (y*size+x)*4;
          img.data[i]   = Math.floor(128+(bump*2-1)*40);
          img.data[i+1] = Math.floor(128+(bump*2-1)*40);
          img.data[i+2] = 200;
          img.data[i+3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
      return makeTex(canvas, 3, 4);
    }

    function makeConcreteWallTex(W = 256, H = 256) {
      const canvas = document.createElement("canvas");
      canvas.width = W; canvas.height = H;
      const ctx = canvas.getContext("2d");
      const rng = seededRandom("concrete-v2");
      ctx.fillStyle = "rgb(148,148,148)"; ctx.fillRect(0,0,W,H);
      ctx.fillStyle = "rgba(0,0,0,0.04)";
      for (let i = 0; i < 50; i++) ctx.fillRect(rng()*W, rng()*H, 4+rng()*20, 1+rng()*3);
      return makeTex(canvas, 2, 3, true);
    }

    function makeWoodTex(W = 256, H = 256) {
      const canvas = document.createElement("canvas");
      canvas.width = W; canvas.height = H;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "rgb(120,78,38)"; ctx.fillRect(0,0,W,H);
      ctx.strokeStyle = "rgba(80,48,18,0.4)"; ctx.lineWidth = 1;
      for (let y = 0; y < H; y += 6) { ctx.beginPath(); ctx.moveTo(0,y); ctx.lineTo(W,y); ctx.stroke(); }
      return makeTex(canvas, 2, 4, true);
    }

    function makeWaterNormalTex(size = 256) {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = size;
      const ctx = canvas.getContext("2d");
      const img = ctx.createImageData(size, size);
      const rng = seededRandom("ext-water-normal");
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const f = (2*Math.PI)/size;
          const dhdx = Math.cos(x*f*3.2+0.8)*3.2*f + (rng()-0.5)*0.3;
          const dhdy = -Math.sin(y*f*2.1)*2.1*f + (rng()-0.5)*0.3;
          const i = (y*size+x)*4;
          img.data[i]   = Math.floor(128+dhdx*60);
          img.data[i+1] = Math.floor(128+dhdy*60);
          img.data[i+2] = 225;
          img.data[i+3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
      return makeTex(canvas, 3, 3);
    }

    function makeParticleTex(size = 64) {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = size;
      const ctx = canvas.getContext("2d");
      const grad = ctx.createRadialGradient(size/2, size/2, 0, size/2, size/2, size/2);
      grad.addColorStop(0, "rgba(255,220,160,1)");
      grad.addColorStop(0.4, "rgba(255,200,120,0.6)");
      grad.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);
      const tex = new THREE.CanvasTexture(canvas);
      tex.needsUpdate = true;
      return tex;
    }

    function makeGlowSpriteTex(size = 128, r, g, b) {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = size;
      const ctx = canvas.getContext("2d");
      const grad = ctx.createRadialGradient(size/2, size/2, 0, size/2, size/2, size/2);
      grad.addColorStop(0, `rgba(${r},${g},${b},0.9)`);
      grad.addColorStop(0.35, `rgba(${r},${g},${b},0.4)`);
      grad.addColorStop(0.7, `rgba(${r},${g},${b},0.1)`);
      grad.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);
      const tex = new THREE.CanvasTexture(canvas);
      tex.needsUpdate = true;
      return tex;
    }

    function makeAuroraTex(W = 512, H = 128) {
      const canvas = document.createElement("canvas");
      canvas.width = W; canvas.height = H;
      const ctx = canvas.getContext("2d");
      // Horizontal aurora bands
      const rng = seededRandom("aurora-v1");
      for (let band = 0; band < 6; band++) {
        const y = H * (0.1 + band * 0.15);
        const alpha = 0.08 + rng() * 0.18;
        const hue = 160 + rng() * 60; // cyan to blue-green
        const g2 = ctx.createLinearGradient(0, y - 20, 0, y + 20);
        g2.addColorStop(0, "rgba(0,0,0,0)");
        g2.addColorStop(0.5, `hsla(${hue},90%,60%,${alpha.toFixed(2)})`);
        g2.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = g2;
        ctx.fillRect(0, 0, W, H);
        // Wavy vertical variation
        for (let x = 0; x < W; x += 4) {
          const wave = Math.sin(x * 0.04 + band) * 8;
          const pa = alpha * (0.5 + 0.5 * Math.sin(x * 0.02));
          ctx.fillStyle = `hsla(${hue + rng()*20},90%,65%,${pa.toFixed(3)})`;
          ctx.fillRect(x, y + wave - 4, 4, 8);
        }
      }
      const tex = new THREE.CanvasTexture(canvas);
      tex.needsUpdate = true;
      return tex;
    }

    function makeLightDomeTex(size = 256) {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = size;
      const ctx = canvas.getContext("2d");
      const grad = ctx.createRadialGradient(size/2, size/2, 0, size/2, size/2, size/2);
      grad.addColorStop(0, "rgba(255,140,40,0.8)");
      grad.addColorStop(0.3, "rgba(220,100,20,0.35)");
      grad.addColorStop(0.65, "rgba(160,60,10,0.08)");
      grad.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);
      const tex = new THREE.CanvasTexture(canvas);
      tex.needsUpdate = true;
      return tex;
    }

    function makeGroundFogTex(size = 256) {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = size;
      const ctx = canvas.getContext("2d");
      const grad = ctx.createRadialGradient(size/2, size/2, 0, size/2, size/2, size/2);
      grad.addColorStop(0, "rgba(200,210,230,0.9)");
      grad.addColorStop(0.5, "rgba(180,190,210,0.4)");
      grad.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);
      const tex = new THREE.CanvasTexture(canvas);
      tex.needsUpdate = true;
      return tex;
    }

    function makeDebrisTex(W = 128, H = 128) {
      const canvas = document.createElement("canvas");
      canvas.width = W; canvas.height = H;
      const ctx = canvas.getContext("2d");
      ctx.clearRect(0, 0, W, H);
      const rng = seededRandom("debris-v1");
      // Dark stains and cracks
      for (let i = 0; i < 12; i++) {
        const x = rng()*W, y = rng()*H;
        const r = 4 + rng()*20;
        const g2 = ctx.createRadialGradient(x,y,0,x,y,r);
        g2.addColorStop(0, `rgba(10,8,5,${(0.2+rng()*0.3).toFixed(2)})`);
        g2.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = g2; ctx.fillRect(x-r,y-r,r*2,r*2);
      }
      const tex = new THREE.CanvasTexture(canvas);
      tex.needsUpdate = true;
      return tex;
    }

    // Texture cache
    const T = {
      // Major surfaces now use compressed photographic sets; avoid generating
      // and uploading the procedural textures that those maps replace.
      puddleNormal:  makePuddleNormalTex(),
      waterNormals:  makeWaterNormalTex(),
      particle:      makeParticleTex(),
      debris:        makeDebrisTex(),
    };

    // Material factory — MeshStandardMaterial everywhere so lights work
    function std(params) { return new THREE.MeshStandardMaterial(params); }
    const white_c  = new THREE.Color(0xf0f0e8);
    const yellow_c = new THREE.Color(0xffe060);
    const M = {
      // polygonOffset pushes the exterior ground slightly deeper so it never
      // z-fights with the interior floor where the two overlap near the exits.
      ground:    std({ color:0xa5a6aa, roughness:0.96, metalness:0, polygonOffset:true, polygonOffsetFactor:1.5, polygonOffsetUnits:1.5 }),
      asphalt:   std({ color:0xe1e3e5, roughness:0.94, metalness:0 }),
      wetRoad:   std({ color:0x646a70, roughness:0.24, metalness:0, normalScale:new THREE.Vector2(0.6,0.6), envMapIntensity:0.7 }),
      sidewalk:  std({ color:0xe7e0d4, roughness:0.88, metalness:0 }),
      concrete:  std({ color:0xf0eade, roughness:0.85, metalness:0 }),
      brick:     std({ color:0xeee0d1, roughness:0.88, metalness:0, normalScale:new THREE.Vector2(0.45,0.45) }),
      brickDark: std({ color:0xc9bfb0, roughness:0.90, metalness:0, normalScale:new THREE.Vector2(0.40,0.40) }),
      stone:     std({ color:0xe5ded0, roughness:0.92, metalness:0 }),
      roof:      std({ color:0x282828, roughness:0.95, metalness:0.15 }),
      metal:     std({ color:0x9098a0, roughness:0.24, metalness:0.85, normalScale:new THREE.Vector2(0.5,0.5) }),
      metalDark: std({ color:0x404040, roughness:0.39, metalness:0.80 }),
      metalBase: std({ color:0x1a1a1a, roughness:0.35, metalness:0.90 }),
      lampPole:  std({ color:0x606058, roughness:0.50, metalness:0.70 }),
      wood:      std({ color:0x7a4e26, roughness:0.85, metalness:0 }),
      glass:     std({ color:0x1a2030, roughness:0.05, metalness:0.1, transparent:true, opacity:0.45, emissive:new THREE.Color(0x121e34), emissiveIntensity:0.18 }),
      winLit:    std({ color:0x201808, roughness:0.10, metalness:0,   emissive:new THREE.Color(0xffb030), emissiveIntensity:0.28 }),
      winLitCool:std({ color:0x080c18, roughness:0.10, metalness:0,   emissive:new THREE.Color(0x50d8ff), emissiveIntensity:0.22 }),
      winBlue:   std({ color:0x080c18, roughness:0.10, metalness:0,   emissive:new THREE.Color(0x2870c0), emissiveIntensity:0.22 }),
      winDim:    std({ color:0x101418, roughness:0.15, metalness:0,   emissive:new THREE.Color(0x182030), emissiveIntensity:0.12 }),
      winOff:    std({ color:0x0c0e12, roughness:0.20, metalness:0 }),
      neon1:     std({ color:0x200008, roughness:0.10, metalness:0,   emissive:new THREE.Color(0xff1840), emissiveIntensity:0.7 }),
      neon2:     std({ color:0x001810, roughness:0.10, metalness:0,   emissive:new THREE.Color(0x00ffcc), emissiveIntensity:0.55 }),
      neon3:     std({ color:0x001020, roughness:0.10, metalness:0,   emissive:new THREE.Color(0x4488ff), emissiveIntensity:0.55 }),
      white:     std({ color:white_c,  roughness:0.60, metalness:0 }),
      yellow:    std({ color:yellow_c, roughness:0.60, metalness:0 }),
      rust:      std({ color:0x7a4a2c, roughness:0.95, metalness:0 }),
      water:     std({ color:0x3366aa, roughness:0.05, metalness:0.3, transparent:true, opacity:0.75, normalMap:T.waterNormals, normalScale:new THREE.Vector2(0.8,0.8) }),
      manhole:   std({ color:0x5a5650, roughness:0.60, metalness:0.60 }),
      tireTrack: std({ color:0x0a0a0a, roughness:0.95, metalness:0, depthWrite:false, polygonOffset:true, polygonOffsetFactor:-1, polygonOffsetUnits:-1 }),
    };

    const ARENA = window.RoomBreachEnvironment.atmoGLSL; // weather and light lines
    const photo = window.RoomBreachEnvironment.applyPhotographicMaterial;
    const photoSets = {
      ground:'asphalt', asphalt:'asphalt', wetRoad:'asphalt', sidewalk:'paving',
      concrete:'concrete', brick:'brick', brickDark:'brick', stone:'slab',
      wood:'wood', roof:'asphalt', metal:'metal', metalDark:'metal',
      metalBase:'metal', lampPole:'metal', manhole:'metal', rust:'metal',
    };
    for (const [name, set] of Object.entries(photoSets)) {
      photo(THREE, renderer, M[name], set);
      // Scans already contain their natural colour. Multiplying them by the old
      // painted brown/grey stand-ins crushed the brick and timber into black.
      if (['wood','asphalt','ground','sidewalk','concrete','brick','stone'].includes(name))
        M[name].color.setHex(name === 'ground' ? 0xb8b6b0 : 0xffffff);
    }
    M.brickDark.color.setHex(0xb9a99d);
    M.wetRoad.color.setHex(0x929ba2);
    M.wetRoad.normalScale.setScalar(.12);
    M.wood.roughness = .95;
    M.metal.roughness = .65;
    M.lampPole.roughness = .75;
    M.rust.metalness = .18; // Oxidised surfaces are predominantly dielectric.
    // Dark, reflective glazing sits behind the frames; diffuse grey windows
    // flattened entire facades even after the brickwork gained surface detail.
    for (const name of ['winDim','winOff','winBlue']) {
      M[name].color.setHex(name === 'winOff' ? 0x142028 : 0x344957);
      M[name].metalness = .32;
      M[name].roughness = name === 'winOff' ? .25 : .14;
      M[name].envMapIntensity = .85;
      M[name].emissiveIntensity *= .18;
    }
    const paintWear = loadLocal('../assets/textures/photoreal/paint-color.webp',1,1,true);
    for(const name of ['white','yellow']) {
      M[name].map = paintWear;
      M[name].roughnessMap = M.asphalt.roughnessMap;
      M[name].roughness = .92;
      M[name].envMapIntensity = .3;
    }
    // Diagnostic access for material previews and repeatable screenshots.
    scene.userData.exteriorMaterials = M;

    // The avenue's reflection: one cube picture of the street (taken by the game once, from the middle of
    // the avenue, and again only when the weather changes), sampled with box projection so the wet road
    // and paving mirror the real fronts, signs and windows beside them instead of only the sky.
    // No light, no extra draw; ?streetLook=0 leaves the old sky-only reflection (mix 0).
    const streetProbe = {
      probe: { value: null }, mix: { value: 0 },
      pos: { value: new THREE.Vector3(0, 7, 176) },
      min: { value: new THREE.Vector3(-44, -0.5, 118) }, max: { value: new THREE.Vector3(44, 42, 300) },
    };
    window.__extStreetProbe = streetProbe;
    function useStreetProbe(shader) {
      shader.uniforms.streetProbe = streetProbe.probe; shader.uniforms.streetProbeMix = streetProbe.mix;
      shader.uniforms.streetProbePos = streetProbe.pos; shader.uniforms.streetProbeMin = streetProbe.min; shader.uniforms.streetProbeMax = streetProbe.max;
      // Standing water: puddles along the gutters, the tyre ruts and the low spots, glass-smooth and darker
      // than the wet road round them. How much water lies there follows the weather's wetness.
      shader.fragmentShader = shader.fragmentShader.replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
        float streetPuddle = 0.; // after the surface's own wetness, which floors roughness at .32
        {
          vec3 inB = smoothstep(streetProbeMin, streetProbeMin + vec3(4.), vPhotoWorld) * (1. - smoothstep(streetProbeMax - vec3(4.), streetProbeMax, vPhotoWorld));
          float ax = abs(vPhotoWorld.x);
          float low = photoNoise(vPhotoWorld.xz * .12 + 13.) * .6 + photoNoise(vPhotoWorld.xz * .45 + 4.) * .26 + photoNoise(vPhotoWorld.xz * 2.1) * .14;
          float gutter = max(1. - smoothstep(.2, 1.6, abs(ax - 18.9)), 1. - smoothstep(.2, 1.3, abs(ax - 31.6)));
          float rut = 1. - smoothstep(.15, .55, abs(abs(ax - 8.6) - .85));
          float water = low + .22 * gutter + .1 * rut + .2 * rbState.x - .29;
          float onSlab = step(vPhotoWorld.y, .14) * inB.x * inB.z * step(.15, rbState.x) * min(streetProbeMix, 1.);
          streetPuddle = smoothstep(.51, .545, water) * onSlab;
          float rim = smoothstep(.43, .51, water) * onSlab; // the soaked margin a puddle leaves round itself
          roughnessFactor = mix(roughnessFactor, mix(.2, .04, streetPuddle), rim);
          diffuseColor.rgb *= 1. - .22 * rim - .3 * streetPuddle;
        }`).replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { // still water is flat, but not glass: a faint wind-shiver keeps it reading as water
          vec2 shiver = vec2(photoNoise(vPhotoWorld.xz * 1.3 + 3.), photoNoise(vPhotoWorld.zx * 1.3 + 8.)) - .5;
          vec3 flatUp = normalize((viewMatrix * vec4(shiver.x * .016, 1., shiver.y * .016, 0.)).xyz);
          normal = normalize(mix(normal, flatUp, streetPuddle * .94)); }`);
      shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
        vec3 streetDebug = vec3(-1.);
        #if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular ) && defined( ENVMAP_TYPE_CUBE_UV )
        {
          vec3 inBox = smoothstep(streetProbeMin, streetProbeMin + vec3(4.), vPhotoWorld) * (1. - smoothstep(streetProbeMax - vec3(4.), streetProbeMax, vPhotoWorld));
          float probeK = streetProbeMix > 1.5 ? 1. : streetProbeMix * inBox.x * inBox.z * (1. - smoothstep(.42, .72, material.roughness));
          if (probeK > .001) {
            vec3 rv = reflect(-geometryViewDir, geometryNormal);
            rv = inverseTransformDirection(normalize(mix(rv, geometryNormal, material.roughness * material.roughness)), viewMatrix);
            rv.y = max(rv.y, .002);
            vec3 t1 = (streetProbeMax - vPhotoWorld) / rv, t0 = (streetProbeMin - vPhotoWorld) / rv, tf = max(t1, t0);
            vec3 hit = vPhotoWorld + rv * min(min(tf.x, tf.y), tf.z);
            // Lit windows and signs are a few times the sky's brightness in the picture; standing water returns them
            // nearly whole at a glancing view, which a dielectric's Fresnel alone undersells at this exposure.
            vec3 cityLight = textureCubeUV(streetProbe, hit - streetProbePos, material.roughness).rgb * envMapIntensity * (1.35 + 1.4 * streetPuddle);
            radiance = mix(radiance, cityLight, min(probeK, 1.));
            if (streetProbeMix > 3.5) streetDebug = vec3(streetPuddle, rbState.x, material.roughness);
            else if (streetProbeMix > 2.5) streetDebug = textureCubeUV(streetProbe, hit - streetProbePos, 0.).rgb;
          }
        }
        #endif`).replace('#include <opaque_fragment>', `if (streetDebug.x >= 0.) outgoingLight = streetDebug;
        #include <opaque_fragment>`);
      shader.fragmentShader = 'uniform sampler2D streetProbe; uniform float streetProbeMix; uniform vec3 streetProbePos, streetProbeMin, streetProbeMax;\n' + shader.fragmentShader;
    }

    // Broad stains in world space break visible tile repetition without decals,
    // lights, extra meshes, or per-frame CPU work. WebGPU keeps the scanned maps.
    function weatherSurface(material, road) {
      const paint = /^Exterior \/ paint (green|rust|cream|navy|ochre)$/.test(material.name);
      const plaster = material.name === 'Exterior / paint plaster';
      const wall = plaster || [M.brick, M.brickDark, M.concrete, M.stone].includes(material);
      const paving = material === M.sidewalk, marking = material === M.white || material === M.yellow;
      const grain = plaster || paving || material === M.concrete || material === M.stone;
      material.customProgramCacheKey = () => "street-v7-" + (road ? "road" : paint ? "paint" : plaster ? "plaster" : wall ? "wall" : paving ? "paving" : marking ? "marking" : "base") + (grain ? "-g" : "") + (road || paving || marking ? "-probe1" : "");
      material.onBeforeCompile = shader => {
        ARENA.use(shader); ARENA.useNoise(THREE, shader);
        if (grain) ARENA.useGrain(THREE, shader);
        if (paint) window.RoomBreachEnvironment.useWearSheet(THREE, shader);
        if (marking) shader.uniforms.roadMap = { value: M.asphalt.map };
        shader.vertexShader = 'varying vec3 vPhotoWorld;\n' + shader.vertexShader;
        shader.vertexShader = shader.vertexShader.replace('#include <worldpos_vertex>', `
          #include <worldpos_vertex>
          vec4 photoPosition = vec4(transformed, 1.);
          #ifdef USE_INSTANCING
            photoPosition = instanceMatrix * photoPosition;
          #endif
          vPhotoWorld = (modelMatrix * photoPosition).xyz;
        `);
        shader.fragmentShader = `varying vec3 vPhotoWorld;
          ${ARENA.lines}
          ${grain ? ARENA.grain : ''}
          ${marking ? 'uniform sampler2D roadMap;' : ''}
          ${paint ? 'uniform sampler2D propSheet;' : ''}
          float photoHash(vec2 p) { return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
          ${ARENA.noise}
          #define photoNoise rbNoise
          float photoFine(vec2 p) { // exact between its grid points too: for cracks and hard edges, a hair wide
            vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
            return mix(mix(photoHash(i),photoHash(i+vec2(1,0)),f.x),
                       mix(photoHash(i+vec2(0,1)),photoHash(i+vec2(1,1)),f.x),f.y);
          }\n` + shader.fragmentShader;
        shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `
          #include <map_fragment>
          float photoMottle = photoNoise(vPhotoWorld.xz*.19 + vPhotoWorld.y*.11);
          float photoDamp = ${road ? 'smoothstep(.48,.84,photoMottle)*.4' : '(1.-smoothstep(.1,1.25,vPhotoWorld.y))*smoothstep(.2,.8,photoMottle)*.5'};
          diffuseColor.rgb *= mix(vec3(.91,.89,.85),vec3(1.04,1.03,1.01),photoMottle);
          diffuseColor.rgb *= 1.-photoDamp*.28;
          ${grain || marking ? 'vec3 flatN = normalize(cross(dFdx(vPhotoWorld), dFdy(vPhotoWorld)));' : ''}
          ${grain ? `
          vec3 grit = rbGrainAt(vPhotoWorld, flatN, 1.6);
          diffuseColor.rgb *= 1. + grit.r * ${plaster ? '1.1' : '1.5'};` : ''}
          ${paving ? `
          float stoneId = texture2D(roughnessMap, vRoughnessMapUv).b;
          if (flatN.y > .6) {
            // The scan has bright moss in every joint. Turn it to sandy dirt, and let moss live in a few damp patches.
            float moss = smoothstep(.015, .09, diffuseColor.g - max(diffuseColor.r, diffuseColor.b)), lum = dot(diffuseColor.rgb, vec3(.33));
            float damp = smoothstep(.62, .8, photoNoise(vPhotoWorld.xz * .31 + 5.) + .16 * photoNoise(vPhotoWorld.xz * 2.3));
            diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(.62, .54, .44), vec3(.42, .55, .22), damp) * lum * .8, moss);
            // Every stone its own tone: its number is in the blue of the ORM map, shuffled per tile.
            float turnId = photoHash(floor(vRoughnessMapUv));
            float tone = .5 + .5 * sin(6.2832 * (stoneId + turnId)), warm = .5 + .5 * sin(6.2832 * (stoneId * 2. + turnId * 3.));
            diffuseColor.rgb *= mix(vec3(1.), mix(vec3(.72, .74, .78), vec3(1.16, 1.12, 1.06), tone) * mix(vec3(1.04, .98, .92), vec3(.97, 1., 1.03), warm), 1. - moss);
            // Foot traffic: trodden gum and dark spills.
            vec2 gc = vPhotoWorld.xz / .7, gi = floor(gc); float gh = photoHash(gi);
            float gum = step(.62, gh) * (1. - smoothstep(.024, .034, length(fract(gc) - .2 - .6 * vec2(gh, photoHash(gi + 9.))) * (.7 + .6 * photoHash(gi + 3.))));
            diffuseColor.rgb *= 1. - .5 * gum;
            float spill = smoothstep(.7, .86, photoNoise(vPhotoWorld.xz * .9 + 21.) * .8 + .25 * photoNoise(vPhotoWorld.xz * 4.));
            diffuseColor.rgb *= 1. - .34 * spill;
          }` : ''}
          ${marking ? `
          vec3 tar = texture2D(roadMap, vPhotoWorld.xz / 3.).rgb;
          if (flatN.y > .6 && vPhotoWorld.y < .12) {
            // Road paint: tyres polish it off the stones, it cracks with the road and greys where it is driven on.
            float stones = tar.g * 9.;
            float track = 1. - smoothstep(.25, .8, abs(abs(abs(vPhotoWorld.x) - 8.6) - .85));
            float loss = photoNoise(vPhotoWorld.xz * .8) * .42 + photoNoise(vPhotoWorld.xz * 5.1) * .26 + photoNoise(vPhotoWorld.xz * 21.) * .24 + track * .1;
            loss = smoothstep(.5, .66, loss + (stones - .55) * .16);
            diffuseColor.rgb *= (.5 + .26 * photoNoise(vPhotoWorld.xz * 1.9 + 7.)) * (1. - .2 * track) * mix(.55, 1., smoothstep(.12, .3, stones));
            diffuseColor.rgb = mix(diffuseColor.rgb, tar * 1.1, loss * .92);
          }` : ''}
          ${!road ? '' : `
          if (vPhotoWorld.z > 121.) {
            // Years of repairs: trenches dug and refilled, tar run into the cracks, lanes
            // polished by tyres. Drawn in world space, so nothing repeats and nothing is added.
            vec2 rp = vPhotoWorld.xz, cellId = floor(rp / vec2(6.5, 11.)), q = fract(rp / vec2(6.5, 11.)) * vec2(6.5, 11.);
            float rh = photoHash(cellId), rh2 = photoHash(cellId + 17.);
            vec2 lo = vec2(.4 + 2. * rh, .5 + 4. * rh2), hi = lo + vec2(1.2 + 2.6 * rh2, 1.4 + 5. * rh);
            vec2 inside = min(q - lo, hi - q); float edgeD = min(inside.x, inside.y), pw = fwidth(edgeD) + .004;
            float on = step(.52, photoHash(cellId + 5.)), patchA = smoothstep(-pw, pw, edgeD) * on;
            diffuseColor.rgb *= 1. - patchA * (.34 - .5 * step(.5, rh2) * rh);
            diffuseColor.rgb *= 1. - .55 * on * (1. - smoothstep(.03, .05 + pw, abs(edgeD)));
            float crackN = photoFine(rp * .62) + .5 * photoFine(rp * 1.7 + 9.) + .2 * photoFine(rp * 6.);
            float crack = (1. - smoothstep(.001, .009 + fwidth(crackN), abs(crackN - .85))) * (1. - smoothstep(.009,.04,fwidth(crackN)));
            diffuseColor.rgb *= 1. - .38 * crack * smoothstep(.45, .7, photoNoise(rp * .11 + 3.));
            float lane = abs(abs(rp.x) - 8.6); lane = abs(lane - .85);
            diffuseColor.rgb *= 1. + .2 * (1. - smoothstep(.0, .9, abs(abs(rp.x) - 8.6))) - .16 * (1. - smoothstep(.1, .5, lane));
          }`}
          ${paint ? `
          // Sound paint, chalked by the weather. It has gone in small sharp flakes, most of them low down, each with a stain
          // of rust round it and a thin run under it.
          vec2 coatUV = vec2(vPhotoWorld.x + vPhotoWorld.z, vPhotoWorld.y);
          float coatFine = texture2D(propSheet, coatUV * 2.6).g, coatMid = texture2D(propSheet, coatUV.yx * .9 + .3).g, coatWide = photoNoise(coatUV * vec2(1.3, .7) + 11.);
          float coatLow = 1. - smoothstep(.25, 1.5, vPhotoWorld.y);
          float coatLoss = coatFine * .40 + coatMid * .34 + coatWide * .24 + coatLow * .05;
          float coatRun = texture2D(propSheet, vec2(coatUV.x * 1.7, coatUV.y * .13) + .4).g;
          vec3 coatRust = mix(vec3(.080, .040, .024), vec3(.150, .076, .040), coatFine);
          diffuseColor.rgb *= .82 + .22 * coatMid * coatWide + .10 * photoNoise(coatUV * vec2(9., .8));
          diffuseColor.rgb = mix(diffuseColor.rgb, coatRust, max(.42 * smoothstep(.74, .87, coatLoss), .20 * smoothstep(.70, .95, coatRun) * smoothstep(.5, .85, coatWide)));
          diffuseColor.rgb = mix(diffuseColor.rgb, coatRust, .9 * smoothstep(.825, .84, coatLoss));
          ` : ''}
          ${plaster ? `
          {
            // Render over brick: patched, floated in uneven bays, crazed here and there.
            vec2 w = vec2(vPhotoWorld.x + vPhotoWorld.z, vPhotoWorld.y);
            float bays = photoNoise(w * vec2(.55, .4) + 3.), mend = smoothstep(.70, .715, photoFine(w * vec2(.8, 1.1) + 31.) + .03 * photoNoise(w * 9.));
            diffuseColor.rgb *= (.8 + .3 * bays) * mix(vec3(1.), vec3(.86, .88, .9), mend);
            float craze = photoFine(w * 1.3 + 50.) + .4 * photoFine(w * 3.7), thin = fwidth(craze);
            diffuseColor.rgb *= 1. - .35 * (1. - smoothstep(.002, .008 + thin, abs(craze - .72))) * (1. - smoothstep(.01, .05, thin)) * smoothstep(.4, .7, bays);
          }` : ''}
          ${wall ? `
          vec3 facing=abs(normalize(cross(dFdx(vPhotoWorld),dFdy(vPhotoWorld))));
          vec2 facade=vec2(vPhotoWorld.x+vPhotoWorld.z,vPhotoWorld.y);
          float trails=photoNoise(facade*vec2(4.7,.19)+photoMottle);
          float splash=1.-smoothstep(.15,1.2+photoMottle,vPhotoWorld.y);
          float stain=(1.-facing.y)*(.29*splash+.32*smoothstep(.55,.93,trails));
          diffuseColor.rgb*=1.-stain*vec3(.89,1.,1.16);
          ` : ""}
          float photoWet = rbState.x * ${road ? '1.' : '(.45+.55*photoDamp)'};
          diffuseColor.rgb *= 1.-photoWet*.38;
        `).replace('#include <roughnessmap_fragment>', `
          #include <roughnessmap_fragment>
          roughnessFactor = clamp(roughnessFactor - photoDamp*.22, .32, 1.);
          roughnessFactor = mix(roughnessFactor, ${road ? 'mix(.38,.12,smoothstep(.45,.7,photoMottle))' : '.4'}, photoWet*.85);
        `).replace('#include <normal_fragment_maps>', `
          #include <normal_fragment_maps>
          ${grain ? 'normal = normalize(normal + rbGrainBump(grit, flatN, .9));' : ''}
        `).replace('#include <emissivemap_fragment>', `
          #include <emissivemap_fragment>
          if (rbState.w > .3 && vPhotoWorld.z > 118. && vPhotoWorld.z < 232.) {
            // Street lamps, worked out on the surface instead of adding twelve real lights
            // (the scene's light count must not change). Positions: buildLampposts.
            vec3 lampAt = vec3(sign(vPhotoWorld.x) * 35.7, 6.8, clamp(floor((vPhotoWorld.z - 130.) / 18. + .5), 0., 5.) * 18. + 130.);
            vec3 toLamp = lampAt - vPhotoWorld, faceN = normalize(cross(dFdx(vPhotoWorld), dFdy(vPhotoWorld)));
            float ld = length(toLamp);
            totalEmissiveRadiance += diffuseColor.rgb * vec3(1., .69, .38) * (rbState.w - .3) * 130. * max(dot(faceN, toLamp / ld), 0.)
              * smoothstep(-.1, .75, toLamp.y / ld) / (4. + ld * ld);
          }
        ` + (!road ? '' : `
          {
            // The district's own lines: along both kerbs, and across the avenue every 24 m.
            float side = abs(vPhotoWorld.x), id = sign(vPhotoWorld.x) * .21 + .4;
            vec2 k = max(rbLine(side - 31.2, .022), rbLine(side - 19.1, .014));
            float cz = floor(vPhotoWorld.z / 24. + .5);
            vec2 x = rbLine(vPhotoWorld.z - cz * 24., .016) * step(side, 19.1) * step(.35, photoHash(vec2(cz, 3.)));
            float on = step(122., vPhotoWorld.z), r = rbRing(vPhotoWorld.xz);
            totalEmissiveRadiance += rbLines.rgb * rbLines.w * on * (k.x * (.8 + 6. * rbRun(vPhotoWorld.z, id) + 9. * r)
              + x.x * (.7 + 6. * rbRun(vPhotoWorld.x, cz * .13) + 9. * r)
              + (k.y * (.14 + rbRun(vPhotoWorld.z, id) + r) + x.y * (.12 + r)) * diffuseColor.rgb * .8);
          }
        `));
        if (road || paving || marking) useStreetProbe(shader);
      };
    }
    // Rooms behind the glass. Each pane casts the view ray into a box of its own: walls, floor,
    // ceiling, a lamp, sometimes a blind. No geometry, and it moves correctly as you walk past.
    const windowRng = seededRandom('district-windows');
    function roomSurface(material) {
      material.userData.rooms = true;
      material.customProgramCacheKey = () => 'district-rooms-2';
      material.onBeforeCompile = shader => {
        ARENA.use(shader);
        shader.vertexShader = 'varying vec3 vRoomWorld, vRoomNormal;\nvarying vec2 vRoomUv;\n' + shader.vertexShader.replace('#include <worldpos_vertex>', `
          #include <worldpos_vertex>
          vRoomWorld = (modelMatrix * vec4(transformed, 1.)).xyz;
          vRoomNormal = mat3(modelMatrix) * objectNormal;
          vRoomUv = uv;`);
        shader.fragmentShader = `varying vec3 vRoomWorld, vRoomNormal;\nvarying vec2 vRoomUv;\nuniform vec4 rbState;
          float roomHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }\n` +
          shader.fragmentShader.replace('#include <emissivemap_fragment>', `
          #include <emissivemap_fragment>
          vec3 rN = normalize(vRoomNormal);
          if (abs(rN.y) < .5) {
            vec2 id = floor(vRoomUv), f = clamp(fract(vRoomUv), .001, .999);
            float h = roomHash(id), h2 = roomHash(id.yx + 7.), h3 = roomHash(id + 31.);
            vec3 V = normalize(vRoomWorld - cameraPosition), T = cross(vec3(0., 1., 0.), rN);
            vec3 d = vec3(dot(V, T) / 2.2, V.y / 1.9, max(-dot(V, rN), .02) / (2.4 + 2. * h3));
            vec2 room = vec2(.2 + .6 * f.x, .12 + .76 * f.y);
            vec2 t2 = (step(0., d.xy) - room) / (d.xy + sign(d.xy + 1e-7) * 1e-4);
            float t = min(min(t2.x, t2.y), 1. / d.z);
            vec3 q = vec3(room, 0.) + d * t;
            vec3 wall = mix(vec3(.62, .55, .45), vec3(.42, .5, .55), step(.55, h2));
            vec3 c = wall * (.35 + .65 * q.y) * (1. - .45 * q.z);
            if (t == t2.y) c = d.y > 0. ? vec3(.75) + 2.5 * (1.-smoothstep(.05, .2, length(q.xz - vec2(.5, .45)))) : vec3(.22, .17, .13);
            // Something stands in some of the rooms.
            if (q.z > .55 && q.y < .3 + .4 * h3 && abs(q.x - h) < .16 + .1 * h2) c *= .3;
            vec3 lampC = mix(vec3(1., .66, .34), vec3(.55, .85, 1.), step(.78, h2));
            float lit = step(1. - (.18 + .34 * rbState.w), h) * step(.02, rbState.w);
            float blind = step(1. - .45 * step(.5, h3), f.y) * (.75 + .25 * step(.5, fract(f.y * 26.)));
            // At street level it is a shop: open, lit even by day, with goods on the shelves at the back.
            float shop = step(vRoomWorld.y, 3.3) * step(.12, h), day = 1. - rbState.w;
            if (shop > .5 && t == 1. / d.z && q.y < .74) {
              // Half have shelves of small goods, a kind to each stretch; the others a counter with somebody's things on it.
              vec2 shelf = vec2(q.x * 26., q.y * 8.), item = floor(shelf); float gh = roomHash(item + id * 3.), sort = roomHash(vec2(floor(item.x / 5.), item.y) + id);
              vec3 goods = mix(mix(vec3(.46, .30, .20), vec3(.52, .47, .36), step(.4, sort)), vec3(.25, .31, .31), step(.75, sort)) * (.65 + .6 * gh);
              float stands = step(fract(shelf.y), .4 + .4 * gh) * step(.14, fract(shelf.x));
              c = h2 > .45 ? mix(vec3(.17, .13, .1), goods, stands) : q.y < .42 ? vec3(.2, .14, .09) * (1. - .5 * step(.39, q.y)) : q.y < .5 && gh > .6 ? vec3(.12) : c;
            }
            blind *= 1. - shop;
            // Curtains drawn to the sides, in the cloth of whoever lives there.
            float drape = (1. - shop) * step(h2, .5) * step(.5 - abs(f.x - .5), .09 + .16 * h3);
            vec3 cloth = mix(mix(vec3(.62, .57, .48), vec3(.42, .27, .2), step(.7, h3)), vec3(.32, .4, .42), step(.72, h)) * (drape > 0. ? .8 + .2 * sin(f.x * 95.) : 1.);
            float fabric = max(blind, drape);
            vec3 inside = c * (lit * lampC * (.1 + 2.25 * rbState.w) + vec3(.035, .04, .05) * (1. - rbState.w * .8) + shop * (vec3(.17, .14, .1) * day + vec3(1., .74, .45) * .75 * rbState.w * (1. - lit)));
            inside = mix(inside, cloth * lit * lampC * (.05 + .85 * rbState.w), fabric);
            float bar = max(step(abs(f.x - .5), .018), step(abs(f.y - .62), .014));
            // A long reflection of the opposite roof line, broken by
            // the sash. Keep occupied rooms visible through the glazing.
            vec3 sight=reflect(V,rN);
            float bay=floor(dot(sight,T)*12.);
            float skyline=.11+.31*roomHash(vec2(bay,2.));
            float reflectedSky=smoothstep(skyline-.035,skyline+.035,sight.y);
            float grazing=pow(1.-abs(dot(V,rN)),3.);
            vec3 outside=mix(vec3(.032,.04,.044),vec3(.34,.46,.57),reflectedSky);
            float film=(1.-.55*fabric)*(.21+.49*grazing)*(.72+.45*h3)*(1.-.93*rbState.w);
            totalEmissiveRadiance=(inside+outside*film)*(1.-bar);
            diffuseColor.rgb = mix(diffuseColor.rgb * .25, cloth * .5, fabric * (1. - bar)); // daylight falls on the cloth
          }
        `).replace('#include <roughnessmap_fragment>', `
          #include <roughnessmap_fragment>
          roughnessFactor = .08;
        `);
      };
    }
    for (const name of ['winDim','winOff','winBlue','winLit','winLitCool']) roomSurface(M[name]);
    for (const name of ['ground','asphalt','wetRoad','sidewalk','concrete','brick','brickDark','stone','wood','white','yellow'])
      weatherSurface(M[name], ['ground','asphalt','wetRoad'].includes(name));

    // Trim, frames and signs share planes with the walls that carry them: say once who is in front (layerSurface).
    const layer = window.RoomBreachEnvironment.layerSurface;
    ['stone winLit winLitCool winBlue winDim winOff', 'concrete metal wood', 'metalDark white yellow'].forEach((names, i) => {
      for (const name of names.split(' ')) if (M[name]) layer(M[name], i + 1);
    });

    // Buckets merge geometry by material, so material tags survive the merge.
    for (const [name, mat] of Object.entries(M)) {
      mat.name = `Exterior / ${name}`;
      mat.userData.impactSurface = name === "wood" ? "wood"
        : /^(glass|win|neon)/.test(name) ? "glass"
        : name === "water" ? "water"
        : /^brick/.test(name) ? "brick"
        : /metal|lampPole|rust|manhole/.test(name) ? "metal" : "concrete";
    }

    // A texture tile covers a fixed number of metres on every box face.
    // Previously each facade/road slab received the same repeat count regardless
    // of size, stretching brickwork and asphalt across entire city blocks.
    const surfaceTileSize = new Map([
      [M.ground, 3], [M.asphalt, 3], [M.wetRoad, 3], [M.sidewalk, 2],
      [M.concrete, 3], [M.stone, 4], [M.brick, 2], [M.brickDark, 2], [M.wood, 2],
      [M.roof, 3], [M.metal, 2], [M.metalDark, 2], [M.metalBase, 2],
      [M.lampPole, 2], [M.manhole, 1], [M.rust, 2],
      [M.white, 2], [M.yellow, 2],
    ]);
    for (const mat of surfaceTileSize.keys()) {
      for (const tex of [mat.map, mat.normalMap, mat.roughnessMap, mat.aoMap]) if (tex) tex.repeat.set(1, 1);
    }
    function mapSurfaceUV(geo, mat) {
      const tile = surfaceTileSize.get(mat);
      if (!tile) return;
      const pos = geo.attributes.position, normal = geo.attributes.normal, uv = geo.attributes.uv;
      for (let i = 0; i < pos.count; i++) {
        const nx = Math.abs(normal.getX(i)), ny = Math.abs(normal.getY(i));
        const u = nx > 0.5 ? pos.getZ(i) : pos.getX(i);
        const v = ny > 0.5 ? pos.getZ(i) : pos.getY(i);
        uv.setXY(i, u / tile, v / tile);
      }
      uv.needsUpdate = true;
    }

    // UV helper
    function copyUvToUv2(geo) {
      const uv = geo.attributes.uv;
      if (uv && !geo.attributes.uv2) geo.setAttribute("uv2", uv.clone());
    }

    // Geometry bucket system (merge per material for draw call efficiency)
    const _buckets = new Map();
    const _q = new THREE.Quaternion();
    const _m4 = new THREE.Matrix4();

    function addMesh(w, h, d, cx, cy, cz, mat, addToWalls) {
      const geo = new THREE.BoxGeometry(w, h, d);
      mapSurfaceUV(geo, mat);
      copyUvToUv2(geo);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(cx, cy, cz);
      mesh.receiveShadow = true;
      mesh.castShadow = mat.transparent !== true; // opaque props/buildings cast sun shadows
      scene.add(mesh);
      if (addToWalls) extWallMeshes.push(mesh);
      return mesh;
    }

    function bucket(mat) {
      if (!_buckets.has(mat)) _buckets.set(mat, []);
      return _buckets.get(mat);
    }

    function queueBox(w, h, d, cx, cy, cz, mat, ry) {
      const geo = new THREE.BoxGeometry(w, h, d);
      mapSurfaceUV(geo, mat);
      if (mat.userData.rooms) {
        // Whole numbers name the window, the fraction is the place on the pane.
        const uv = geo.attributes.uv, a = 1 + Math.floor(windowRng() * 200), b = 1 + Math.floor(windowRng() * 200);
        for (let i = 0; i < uv.count; i++) uv.setXY(i, a + .002 + uv.getX(i) * .996, b + .002 + uv.getY(i) * .996);
      }
      copyUvToUv2(geo);
      _q.setFromEuler(new THREE.Euler(0, ry || 0, 0));
      _m4.compose(new THREE.Vector3(cx, cy, cz), _q, new THREE.Vector3(1,1,1));
      geo.applyMatrix4(_m4);
      bucket(mat).push(geo);
    }

    function queueCyl(rT, rB, h, cx, cy, cz, mat, segs) {
      const geo = new THREE.CylinderGeometry(rT, rB, h, segs || 8);
      copyUvToUv2(geo);
      _m4.makeTranslation(cx, cy, cz);
      geo.applyMatrix4(_m4);
      bucket(mat).push(geo);
    }

    function flushBuckets(shadows = true) {
      for (const [mat, geos] of _buckets) {
        if (!geos.length) continue;
        const merged = geos.length === 1 ? geos[0] : mergeGeometries(geos);
        const mesh = new THREE.Mesh(merged, mat);
        mesh.receiveShadow = true;
        // Opaque merged geometry (buildings, kerbs, planters, poles…) must CAST too —
        // this was the missing half of the exterior shadow setup: everything received
        // but nothing cast, so the outdoors had no shadows at all. Transparent mats
        // (glass, water, decals) stay non-casting.
        mesh.castShadow = shadows && mat.transparent !== true;
        mesh.name = "ext_merged";
        mesh.userData.hides = true; // drawn into the depth first (skipHiddenSurfaces in render_savings.ts)
        scene.add(mesh);
        extWallMeshes.push(mesh);
        for (const g of geos) if (g !== merged) g.dispose();
      }
      _buckets.clear();
    }

    // ── NEW SKY IMPLEMENTATION ──────────────────────────────────────────
    async function setupExtSky() {
      // Remove any previous sky objects (from old versions)
      ['ExtSkyDome', 'ExtStars', 'ExtMilkyWay', 'ExtMoon', 'ExtMoonGlow'].forEach(n => {
        const o = scene.getObjectByName(n); if (o) scene.remove(o);
      });

      // 1. Night sky background — deep navy, no atmospheric scattering shader.
      // Three.js Sky shader produces a black disc at the zenith on night settings,
      // so we skip it entirely and use a simple gradient dome instead.
      // ── DAYTIME SKY ──────────────────────────────────────────────────────
      // Just a solid bright-blue clear colour — no dome/sun/starfield meshes. The
      // old night build stacked a painted sky sphere + moon + stars + Milky Way,
      // which were both a cost and (against the new daylight) a source of floating
      // disc/blob artifacts. A plain background fills the whole sky, can't misrender,
      // and costs nothing. (A stylised sun/clouds can come back in the polish pass.)
      // Fallback flat sky colour only. The main game builds a procedural equirect sky
      // + IBL environment map AFTER the exterior (buildSkyEnvironment in three_fps_game.js),
      // which overrides this background and supplies the visible sun — so there is no
      // separate sun sprite here (a second sun would double up).
      scene.background = new THREE.Color(0xb4c5d4);
    }


    // ── Lighting ──────────────────────────────────────────────────────────
    function setupExtLighting() {
      // ── DAYTIME LIGHTING ─────────────────────────────────────────────────
      // The night build evaluated ~24 dynamic point lights per fragment (12 lamps
      // + ground bounces + window glows + fountain + billboard) and its own comment
      // flagged that as the dominant exterior cost on WebGPU. Daylight only needs a
      // sun + sky fill, so every point light is gone — a large, safe perf win that
      // also delivers the bright daytime look. Sun shadows are intentionally off to
      // avoid a second real-time shadow map (perf-first, per the redesign brief).
      // GOLDEN HOUR: aimed at the ACTUAL sun in the kloppenheim_06 HDR skybox so the
      // cast shadows point away from the visible sun. Azimuth measured from the HDR by
      // scripts/find-sun.mjs (brightest-pixel centroid → the dome's equirect mapping,
      // u = (PI - atan2(z,x))/2PI): azimuth -39.3deg. The old hand-guessed
      // (0.86,0.30,0.18) put the light on the WRONG side (+Z), so shadows fell opposite
      // the sky's sun. Elevation nudged up from the measured 7deg to 14deg so the
      // golden-hour shadows stay long/dramatic but readable for gameplay.
      const sunDir = new THREE.Vector3(0.751, 0.48, -0.615).normalize();
      // Shadows only on medium/high tier (low tier disables them for performance).
      const sunShadows = true; // Shadow removal requires the player's performance-prompt choice.
      // No shadows → lean on fill for even light across the whole scene.
      // With shadows → keep fill low so the cast shadows read as contrast.
      scene.add(new THREE.AmbientLight(0xe3eaf0, sunShadows ? 0.16 : 0.24));
      // Dusk sky fill: cool blue-grey from above, warm earth bounce from below.
      // With shadows on, fill is kept LOW on purpose — it's what pools inside cast
      // shadows, so every bit of it lightens them and kills contrast.
      const hemi = new THREE.HemisphereLight(0xa9c6ec, 0x827568, sunShadows ? 0.55 : 0.75);
      hemi.position.set(0, 40, 176);
      scene.add(hemi);
      // Warm late-afternoon sun, only lightly tinted: the blue sky fill makes it read warm. The KEY light (+ shadow caster on medium/high).
      const sun = new THREE.DirectionalLight(0xffddb0, sunShadows ? 4.4 : 3.4);
      const SUN_CENTER_Z = 60; // between the arena (z<120) and exterior plaza
      sun.position.set(sunDir.x * 200, sunDir.y * 200, SUN_CENTER_Z + sunDir.z * 200);
      sun.target.position.set(0, 0, SUN_CENTER_Z);
      sun.castShadow = sunShadows;
      if (sunShadows) {
        // High tier gets a denser map (sharper edges).
        const shadowRes = profile.tier === "high" ? 4096 : 2048;
        sun.shadow.mapSize.set(shadowRes, shadowRes);
        // Both offsets eat shadows from the ground up: at .25 and -.0005 (17 cm) a football had none and feet seemed to hover.
        // One texel is 7.5 cm at High, twice that below: under that, surfaces shade themselves in stripes.
        const BIAS_METRES = shadowRes > 2048 ? 0.085 : 0.135;
        sun.shadow.normalBias = shadowRes > 2048 ? 0.09 : 0.18;
        // Fit the ortho shadow frustum TIGHTLY to the actual playable world instead
        // of a fixed ±185 box: project the world AABB's corners into light space and
        // size the frustum to them. The old fixed box wasted well over half the map
        // (play area is x ±74, z -40..232) so texel density was needlessly low.
        // Exposed as window.__extFitSunShadow so the game can refit after moving the
        // sun (blackout waves reposition it to the fiery horizon).
        const fitSunShadow = () => {
          const sc = sun.shadow.camera;
          const target = sun.target.position;
          // World AABB of everything that matters for gameplay shadows:
          // interior (x ±68, z -40..122) + exterior (x ±74, z 118..232), y 0..26.
          const min = new THREE.Vector3(-76, -1, -42);
          const max = new THREE.Vector3(76, 34, 246);
          const look = new THREE.Matrix4().lookAt(sun.position, target, new THREE.Vector3(0, 1, 0));
          const toLight = new THREE.Matrix4().copy(look).transpose(); // rotation only, world->light
          const p = new THREE.Vector3();
          let lx0 = Infinity, lx1 = -Infinity, ly0 = Infinity, ly1 = -Infinity, lz0 = Infinity, lz1 = -Infinity;
          for (let i = 0; i < 8; i++) {
            p.set(i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z)
              .sub(sun.position).applyMatrix4(toLight);
            lx0 = Math.min(lx0, p.x); lx1 = Math.max(lx1, p.x);
            ly0 = Math.min(ly0, p.y); ly1 = Math.max(ly1, p.y);
            lz0 = Math.min(lz0, p.z); lz1 = Math.max(lz1, p.z);
          }
          const pad = 4;
          sc.left = lx0 - pad; sc.right = lx1 + pad;
          sc.bottom = ly0 - pad; sc.top = ly1 + pad;
          // Whatever stands between the map and the sun shades it, the far towers too (skyline.ts: 940 m across, 200 m high), so
          // the depth starts behind the last of them. Without that a sun 9 degrees up shone through the city onto the slab.
          for (let i = 0; i < 4; i++) {
            p.set(i & 1 ? 470 : -470, 200, i & 2 ? 510 : -430).sub(sun.position).applyMatrix4(toLight);
            lz1 = Math.max(lz1, p.z);
          }
          sc.near = -lz1 - pad; sc.far = -lz0 + pad; // below zero is fine: this camera has no perspective
          sun.shadow.bias = -BIAS_METRES / (sc.far - sc.near); // bias is a share of that depth
          sc.updateProjectionMatrix();
        };
        fitSunShadow();
        window.__extFitSunShadow = fitSunShadow;
      }
      scene.add(sun);
      scene.add(sun.target);
      // Expose sun + hemisphere so the game can dim them when the player is inside the
      // roofed interior (global lights don't self-occlude, so this is how we make the
      // interior read darker than the sunny exterior).
      sun.userData.baseIntensity = sun.intensity;
      hemi.userData.baseIntensity = hemi.intensity;
      window.__extSun = sun;
      window.__extHemi = hemi;
    }

    // ── Ground ────────────────────────────────────────────────────────────
    function buildGround() {
      const depth = EXT_Z_FAR - EXT_Z_NEAR;
      const cz = EXT_Z_NEAR + depth * 0.5;
      queueBox(360, 0.10, 640, 0, -0.20, 90, M.ground);
      queueBox(270, 0.10, depth, 0, -0.05, cz, M.ground);
      queueBox(38, 0.08, depth, 0, 0, cz, M.asphalt);
      // Service parking lies between the avenue and continuous pedestrian walks.
      for (const side of [-1, 1]) {
        queueBox(13, 0.08, depth, side * 25.5, 0, cz, M.asphalt);
        queueBox(12.5, 0.16, depth, side * 38.25, 0.04, cz, M.sidewalk); // runs in under the fronts, so no road shows at their foot
        queueBox(0.22, 0.22, depth, side * 32, 0.05, cz, M.concrete);
        // Parking bays frame the existing cars, without moving any of them.
        for (let z = side < 0 ? 134 : 138; z <= 210; z += 8) {
          queueBox(6.4, 0.012, 0.12, side * 27.8, 0.049, z, M.white);
        }
        queueBox(0.12, 0.012, 88, side * 24.6, 0.049, 170, M.white);
        for (let z = 128; z < 380; z += 12) {
          queueBox(0.14, 0.012, 5, side * 18.6, 0.049, z, M.white);
        }
      }
      // A pedestrian square gives the statue its own place in the street.
      queueBox(24, 0.10, 28, 0, 0.01, 175, M.sidewalk);
      for (const x of [-12, 12]) queueBox(0.18, 0.012, 28, x, 0.068, 175, M.stone);
      for (const z of [161, 189]) queueBox(24, 0.012, 0.18, 0, 0.068, z, M.stone);
      queueBox(7, 0.02, 7, 0, 0.071, 175, M.concrete);
      for (let z = 198; z < EXT_Z_FAR; z += 10) {
        queueBox(0.15, 0.012, 4.2, 0, 0.049, z, M.yellow);
      }
      for (let i = -6; i <= 6; i++) {
        queueBox(0.95, 0.012, 4.5, i * 2.4, 0.049, 153, M.white);
      }
      for (const z of [149.8, 156.2]) queueBox(37, 0.012, 0.18, 0, 0.049, z, M.white);
      // Drainage and maintenance details follow the kerb, rather than scattered decals.
      for (const side of [-1, 1]) for (const z of [136, 168, 200]) {
        queueBox(0.5, 0.012, 0.8, side * 31.5, 0.049, z, M.metalDark);
        for (let i = -2; i <= 2; i++) queueBox(0.48, 0.014, 0.035, side * 31.5, 0.057, z + i * 0.13, M.metal);
      }
      for (const z of [145, 207, 263]) queueCyl(0.5, 0.5, 0.02, -6, 0.049, z, M.manhole, 20);
    }

    // ── Street kit ────────────────────────────────────────────────────────
    // Buildings are assembled from real parts (piers, spandrels, sills, panes set back in
    // the wall) instead of a box with windows drawn on it. put() writes plain boxes straight
    // into one buffer per material, so thousands of parts still cost one draw per material.
    const _parts = new Map();
    const FACES = [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]];
    function put(mat, x0, y0, z0, x1, y1, z1, hidden = 0) {
      if (x1 <= x0 || y1 <= y0 || z1 <= z0) return;
      let b = _parts.get(mat);
      if (!b) _parts.set(mat, b = { p: [], n: [], t: [], i: [] });
      const tile = surfaceTileSize.get(mat), room = mat.userData.rooms;
      const ra = room ? 1 + Math.floor(windowRng() * 200) : 0, rb = room ? 1 + Math.floor(windowRng() * 200) : 0;
      for (let f = 0; f < 6; f++) {
        if (hidden & (1 << f) || (f === 3 && y0 <= .06)) continue;
        const [nx, ny, nz] = FACES[f], base = b.p.length / 3;
        // Right-hand direction of the face as you look at it, and its up.
        const r = ny ? [1, 0, 0] : [nz, 0, -nx], u = ny ? [0, 0, -ny] : [0, 1, 0];
        for (let c = 0; c < 4; c++) {
          const su = c === 1 || c === 2 ? 1 : -1, sv = c > 1 ? 1 : -1;
          const dx = nx + r[0] * su + u[0] * sv, dy = ny + r[1] * su + u[1] * sv, dz = nz + r[2] * su + u[2] * sv;
          const x = dx > 0 ? x1 : x0, y = dy > 0 ? y1 : y0, z = dz > 0 ? z1 : z0;
          b.p.push(x, y, z); b.n.push(nx, ny, nz);
          if (tile) b.t.push((nx ? z : x) / tile, (ny ? z : y) / tile);
          else if (room) b.t.push(ra + (su > 0 ? .998 : .002), rb + (sv > 0 ? .998 : .002));
          else b.t.push(su > 0 ? 1 : 0, sv > 0 ? 1 : 0);
        }
        b.i.push(base, base + 1, base + 2, base, base + 2, base + 3);
      }
    }
    function flushParts() {
      for (const [mat, b] of _parts) {
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3));
        geo.setAttribute('normal', new THREE.Float32BufferAttribute(b.n, 3));
        geo.setAttribute('uv', new THREE.Float32BufferAttribute(b.t, 2));
        geo.setIndex(b.i);
        copyUvToUv2(geo);
        bucket(mat).push(geo);
      }
      _parts.clear();
    }
    // Any other geometry: positioned, turned and merged with its material.
    function queueGeo(geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) {
      if (geo.index === null) geo.setIndex([...Array(geo.attributes.position.count).keys()]);
      for (const name of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv'].includes(name)) geo.deleteAttribute(name);
      _q.setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ'));
      _m4.compose(new THREE.Vector3(x, y, z), _q, new THREE.Vector3(1, 1, 1));
      geo.applyMatrix4(_m4);
      copyUvToUv2(geo);
      bucket(mat).push(geo);
    }
    const queueTilt = (w, h, d, x, y, z, mat, rx, ry, rz) => {
      const geo = new THREE.BoxGeometry(w, h, d);
      mapSurfaceUV(geo, mat); queueGeo(geo, mat, x, y, z, rx, ry, rz);
    };
    // A straight bar between two points (cables, braces, stair strings).
    function queueBar(ax, ay, az, bx, by, bz, size, mat) {
      const dx = bx - ax, dy = by - ay, dz = bz - az, len = Math.hypot(dx, dy, dz);
      queueGeo(new THREE.BoxGeometry(size, size, len), mat, (ax + bx) / 2, (ay + by) / 2, (az + bz) / 2, -Math.asin(dy / len), Math.atan2(dx, dz));
    }

    // Painted metal and cloth shared by awnings, doors, bins, the tram and the laundry.
    const PAINT = {};
    for (const [name, color, rough] of [['green', 0x2f4f46, .7], ['rust', 0x8a4630, .75], ['cream', 0xd9cdb2, .7], ['navy', 0x24364f, .65], ['ochre', 0xc08a35, .75], ['plaster', 0xcfc4b0, .92], ['tile', 0x2c5652, .3], ['black', 0x15171a, .6]]) {
      const m = std({ color, roughness: rough });
      if (name !== 'plaster' && name !== 'tile' && name !== 'black') {
        photo(THREE, renderer, m, 'metal');
        m.map = null;
        m.metalnessMap = null;
        m.roughnessMap = null;
        m.aoMap = null;
        m.normalScale.setScalar(.21);
        surfaceTileSize.set(m,1.6);
      }
      m.name = `Exterior / paint ${name}`;
      if (!/plaster|tile|black/.test(name)) layer(m, 1);
      m.userData.impactSurface = name === 'plaster' || name === 'tile' ? 'concrete' : 'metal';
      weatherSurface(m, false);
      PAINT[name] = m;
    }

    // ── Signs, posters, screens ───────────────────────────────────────────
    // One canvas holds everything printed or painted in the district. Three materials read it:
    // printed boards, boards and screens that light up after dark, and flat paint on surfaces.
    const SIGN_SIZE = 2048, SIGN_H = 3072, signCells = new Map();
    const signCanvas = document.createElement('canvas');
    signCanvas.width = SIGN_SIZE; signCanvas.height = SIGN_H;
    {
      const g = signCanvas.getContext('2d');
      let sx = 4, sy = 4, row = 0;
      const cell = (id, w, h, paint) => {
        if (sx + w + 4 > SIGN_SIZE) { sx = 4; sy += row + 8; row = 0; }
        g.save(); g.translate(sx, sy); g.beginPath(); g.rect(0, 0, w, h); g.clip(); paint(w, h); g.restore();
        signCells.set(id, [sx / SIGN_SIZE, 1 - (sy + h) / SIGN_H, (sx + w) / SIGN_SIZE, 1 - sy / SIGN_H]);
        sx += w + 8; row = Math.max(row, h);
      };
      const text = (s, x, y, size, color, font = '700', align = 'center', max) => {
        g.font = `${font} ${size}px Arial, Helvetica, sans-serif`; g.textAlign = align; g.textBaseline = 'middle'; g.fillStyle = color; g.fillText(s, x, y, max);
      };
      const board = (w, h, back, edge) => { g.fillStyle = back; g.fillRect(0, 0, w, h); if (edge) { g.strokeStyle = edge; g.lineWidth = 5; g.strokeRect(9, 9, w - 18, h - 18); } };
      cell('market', 800, 110, (w, h) => { board(w, h, '#23443a', '#cdb981'); text('WEST END MARKET', w / 2, h / 2 + 3, 62, '#efe2bd', '700', 'center', w - 60); });
      cell('records', 800, 110, (w, h) => { board(w, h, '#b9b2a0'); text('C I V I C   R E C O R D S', w / 2, h / 2 + 3, 52, '#3a3933', '700', 'center', w - 60); });
      cell('coffee', 800, 110, (w, h) => { board(w, h, '#5b2f22'); text('Corner Coffee', w / 2, h / 2 + 3, 72, '#f1d9b4', 'italic 700', 'center', w - 60); });
      cell('pharmacy', 800, 110, (w, h) => { board(w, h, '#e8ebe6'); g.fillStyle = '#187a53'; g.fillRect(34, 41, 60, 26); g.fillRect(51, 24, 26, 60); text('EAST PHARMACY', w / 2 + 40, h / 2 + 3, 62, '#1d4a3a', '700', 'center', w - 160); });
      cell('hardware', 800, 110, (w, h) => { board(w, h, '#a93a24', '#f0cf6a'); text('UNION HARDWARE', w / 2, h / 2 + 3, 64, '#fbe6a5', '900', 'center', w - 60); });
      cell('transit', 800, 110, (w, h) => { board(w, h, '#1d3152'); text('DISTRICT TRANSIT', w / 2 + 30, h / 2 + 3, 58, '#eef3f6', '700', 'center', w - 160); g.strokeStyle = '#f0b13a'; g.lineWidth = 14; g.beginPath(); g.arc(70, 55, 30, 0, 7); g.stroke(); });
      cell('blade-coffee', 110, 330, (w, h) => { board(w, h, '#5b2f22', '#f1d9b4'); 'COFFEE'.split('').forEach((c, i) => text(c, w / 2, 36 + i * 51, 46, '#f1d9b4')); });
      cell('blade-rooms', 110, 330, (w, h) => { board(w, h, '#1b2a33', '#d8c48e'); 'ROOMS'.split('').forEach((c, i) => text(c, w / 2, 46 + i * 60, 52, '#f3e2b2')); });
      cell('blade-cross', 160, 160, (w, h) => { board(w, h, '#0c2a20'); g.fillStyle = '#4fe0a0'; g.fillRect(20, 60, 120, 40); g.fillRect(60, 20, 40, 120); });
      cell('blade-tools', 110, 330, (w, h) => { board(w, h, '#a93a24', '#f0cf6a'); 'TOOLS'.split('').forEach((c, i) => text(c, w / 2, 46 + i * 60, 52, '#fbe6a5', '900')); });
      cell('stop', 300, 420, (w, h) => { board(w, h, '#e9e6da'); g.fillStyle = '#1d3152'; g.fillRect(0, 0, w, 96); text('TRAM 7', w / 2, 52, 58, '#f0b13a', '900');
        for (let i = 0; i < 9; i++) { text(['Civic', 'Union St', 'West End', 'The Square', 'Hospital', 'Ferry Pier', 'Block 9', 'Depot', 'Closed'][i], 70, 130 + i * 31, 21, i === 8 ? '#a93a24' : '#333', '600', 'left'); g.fillStyle = i === 3 ? '#a93a24' : '#1d3152'; g.beginPath(); g.arc(42, 130 + i * 31, 8, 0, 7); g.fill(); } });
      cell('poster-live', 300, 420, (w, h) => { board(w, h, '#0e1b26'); g.strokeStyle = '#59d6e8'; g.lineWidth = 5; for (let r = 40; r < 190; r += 26) { g.beginPath(); for (let k = 0; k < 7; k++) g[k ? 'lineTo' : 'moveTo'](150 + r * Math.cos(k * Math.PI / 3), 180 + r * Math.sin(k * Math.PI / 3)); g.stroke(); } text('LIVE', w / 2, 180, 84, '#fff', '900'); text('STAY IN.', w / 2, 338, 38, '#ffd58a'); text('STAY LIVELY.', w / 2, 382, 38, '#ffd58a'); });
      cell('poster-send', 300, 420, (w, h) => { board(w, h, '#e2a23c'); g.fillStyle = '#7a2a1c'; g.beginPath(); g.moveTo(150, 250); g.lineTo(80, 150); g.lineTo(125, 150); g.lineTo(125, 40); g.lineTo(175, 40); g.lineTo(175, 150); g.lineTo(220, 150); g.fill(); text('SEND', w / 2, 296, 58, '#7a2a1c', '900'); text('SOMETHING', w / 2, 344, 42, '#7a2a1c', '900'); text('DOWN', w / 2, 390, 50, '#7a2a1c', '900'); });
      cell('poster-tram', 300, 420, (w, h) => { board(w, h, '#a9c4bd'); g.fillStyle = '#23443a'; g.fillRect(60, 120, 180, 170); g.fillStyle = '#eadfbe'; g.fillRect(74, 140, 152, 70); g.fillStyle = '#ffd98a'; g.beginPath(); g.arc(100, 260, 13, 0, 7); g.arc(200, 260, 13, 0, 7); g.fill(); text('LINE 7', w / 2, 60, 52, '#23443a', '900'); text('to the ferry pier', w / 2, 346, 31, '#23443a', '600'); text('every 12 minutes', w / 2, 386, 27, '#23443a', '600'); });
      cell('billboard', 960, 400, (w, h) => { const s = g.createLinearGradient(0, 0, 0, h); s.addColorStop(0, '#12283b'); s.addColorStop(1, '#c4623e'); g.fillStyle = s; g.fillRect(0, 0, w, h); g.fillStyle = '#0b1018'; for (let i = 0; i < 26; i++) g.fillRect(i * 38, h - 70 - ((i * 53) % 90), 34, 200); text('STAY IN.', 60, 120, 110, '#fff3dc', '900', 'left'); text('STAY LIVELY.', 60, 232, 110, '#fff3dc', '900', 'left'); text('THE GALLERY', w - 40, h - 34, 34, '#ffd58a', '700', 'right'); });
      cell('screen-live', 960, 440, (w, h) => { board(w, h, '#071a22'); g.strokeStyle = '#1c5866'; g.lineWidth = 2; for (let y = 0; y < 14; y++) for (let x = 0; x < 24; x++) { g.beginPath(); for (let k = 0; k < 7; k++) g[k ? 'lineTo' : 'moveTo'](x * 42 + (y % 2) * 21 + 22 * Math.sin(k * Math.PI / 3), y * 36 + 22 * Math.cos(k * Math.PI / 3)); g.stroke(); } g.fillStyle = '#e5344a'; g.fillRect(40, 40, 170, 68); text('LIVE', 125, 77, 50, '#fff', '900'); text('SEND SOMETHING', w / 2, 210, 96, '#dffaff', '900', 'center', w - 80); text('DOWN', w / 2, 330, 130, '#8df0ff', '900'); });
      cell('screen-side', 440, 440, (w, h) => { board(w, h, '#071a22', '#59d6e8'); text('GRID', w / 2, 130, 90, '#8df0ff', '700'); text('07', w / 2, 290, 210, '#fff', '900'); });
      cell('dest', 360, 64, (w, h) => { board(w, h, '#0a0a08'); text('7  FERRY PIER', w / 2, h / 2 + 2, 42, '#ffb340', '700'); });
      cell('van', 640, 210, (w, h) => { text('THE GALLERY', 20, 74, 82, '#e9eef0', '900', 'left', w - 40); text('outside broadcast unit 4', 22, 150, 44, '#9fd9e4', '600', 'left', w - 40); });
      cell('flat-1', 760, 200, (w, h) => { g.globalAlpha = .85; text('W. ELEVATION  2 of 6', 14, 60, 66, '#1c1a17', '900', 'left', w - 30); text('THIS FACE NOT ON CAMERA', 14, 144, 52, '#1c1a17', '900', 'left', w - 30); });
      cell('flat-2', 760, 200, (w, h) => { g.globalAlpha = .85; text('STREET 7 / FRONTS ONLY', 14, 60, 60, '#7a2016', '900', 'left', w - 30); text('RETURN TO STORE AFTER USE', 14, 144, 48, '#7a2016', '900', 'left', w - 30); });
      cell('ghost', 700, 460, (w, h) => { g.globalAlpha = .42; g.strokeStyle = '#efe6d2'; g.lineWidth = 12; g.strokeRect(12, 12, w - 24, h - 24); text('ADLER & SONS', w / 2, 110, 88, '#efe6d2', '900', 'center', w - 80); text('FURNITURE', w / 2, 230, 112, '#efe6d2', '900', 'center', w - 80); text('CARRIED TO YOUR DOOR', w / 2, 350, 46, '#efe6d2', '700', 'center', w - 80);
        g.globalCompositeOperation = 'destination-out'; g.globalAlpha = .8; for (let i = 0; i < 260; i++) { const a = (i * 131) % w, b = (i * 197) % h; g.fillRect(a, b, 4 + i % 21, 2 + i % 7); } });
      cell('tag-1', 420, 170, (w, h) => { g.translate(12, 120); g.rotate(-.07); text('WHO IS WATCHING', 0, 0, 44, '#d8e4e6', 'italic 900', 'left', w - 40); g.fillStyle = '#d8e4e6'; for (const x of [40, 150, 262]) g.fillRect(x, 16, 4, 20 + x % 23); });
      cell('tag-2', 330, 170, (w, h) => { g.strokeStyle = '#6fd6cf'; g.lineWidth = 13; g.lineJoin = 'round'; g.beginPath(); g.moveTo(24, 130); g.lineTo(60, 30); g.lineTo(96, 130); g.moveTo(120, 34); g.lineTo(120, 128); g.lineTo(178, 128); g.moveTo(206, 34); g.lineTo(206, 130); g.moveTo(236, 34); g.lineTo(272, 130); g.lineTo(306, 34); g.stroke(); });
      cell('slow', 330, 330, (w, h) => { g.globalAlpha = .8; g.scale(1, 1.55); text('SLOW', w / 2, h / 3.1, 118, '#e8e6dd', '900', 'center', w); });
      cell('arrow', 150, 420, () => { g.globalAlpha = .8; g.fillStyle = '#e8e6dd'; g.fillRect(62, 150, 26, 260); g.beginPath(); g.moveTo(75, 6); g.lineTo(136, 176); g.lineTo(14, 176); g.fill(); });
      cell('tram-only', 330, 330, (w, h) => { g.globalAlpha = .75; g.scale(1, 1.5); text('TRAM', w / 2, h * .2, 104, '#e2b64a', '900', 'center', w); text('ONLY', w / 2, h * .48, 104, '#e2b64a', '900', 'center', w); });
      const blot = (w, h, color, count, spread, seed) => { const r = seededRandom(seed); for (let i = 0; i < count; i++) { const a = r() * 6.283, d = Math.pow(r(), 1.6) * spread * w / 2, s = (1 - d / w) * w * (.05 + .16 * r()); const x = w / 2 + Math.cos(a) * d, y = h / 2 + Math.sin(a) * d * h / w; const k = g.createRadialGradient(x, y, 0, x, y, s); k.addColorStop(0, color); k.addColorStop(1, color.replace(/[\d.]+\)$/, '0)')); g.fillStyle = k; g.fillRect(x - s, y - s, s * 2, s * 2); } };
      cell('oil', 250, 250, (w, h) => blot(w, h, 'rgba(8,8,10,.34)', 60, .62, 'oil'));
      cell('litter', 250, 250, (w, h) => { const r = seededRandom('litter'); for (let i = 0; i < 34; i++) { g.save(); g.translate(16 + r() * (w - 32), 16 + r() * (h - 32)); g.rotate(r() * 6.3); g.fillStyle = ['#d9d4c4', '#b9b3a2', '#94714a', '#a8b9bb', '#c9a75a'][i % 5]; g.fillRect(-6, -4, 5 + r() * 11, 4 + r() * 8); g.restore(); } });
      cell('leaves', 250, 250, (w, h) => { const r = seededRandom('leaves'); for (let i = 0; i < 120; i++) { const a = r() * 6.283, d = Math.sqrt(r()) * w * .46; g.save(); g.translate(w / 2 + Math.cos(a) * d, h / 2 + Math.sin(a) * d); g.rotate(r() * 6.3); g.fillStyle = ['#8a6a2c', '#6f5a26', '#a2783a', '#5b5a2a'][i % 4]; g.beginPath(); g.ellipse(0, 0, 5, 2.6, 0, 0, 7); g.fill(); g.restore(); } });
      cell('soot', 200, 400, (w, h) => { const k = g.createLinearGradient(0, 0, 0, h); k.addColorStop(0, 'rgba(18,14,10,.5)'); k.addColorStop(1, 'rgba(18,14,10,0)'); const r = seededRandom('soot'); g.fillStyle = k; for (let i = 0; i < 34; i++) { const x = r() * w; g.globalAlpha = .16; g.fillRect(x, 0, 6 + r() * 34, h * (.3 + .7 * r())); } });
      ['LIMES', 'TOMATOES', 'LEMONS', 'LINE 7   /   FERRY PIER', 'OB 04', 'CABLE'].forEach((title, i) => {
        cell('kit-' + i, i === 3 ? 400 : 154, 52, (w, h) => {
          board(w, h, i === 3 ? '#103c40' : '#17242b');
          text(title, w / 2, 27, i === 3 ? 32 : 28, i >= 4 ? '#ffbd53' : '#fff2cc', '800', 'center', w - 12);
        });
      });
    }
    const signTex = new THREE.CanvasTexture(signCanvas);
    signTex.colorSpace = THREE.SRGBColorSpace;
    signTex.anisotropy = Math.min(8, renderer.capabilities?.getMaxAnisotropy?.() || 1);
    const signBoard = std({ map: signTex, roughness: .7 }), signGlow = std({ map: signTex, roughness: .5, emissive: 0xffffff, emissiveMap: signTex, emissiveIntensity: .12 });
    const signPaint = std({ map: signTex, roughness: .9, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -18 });
    const screenMat = std({ color: 0x050708, map: signTex, roughness: .25, emissive: 0xffffff, emissiveMap: signTex, emissiveIntensity: 1.6 });
    for (const m of [signBoard, signGlow, screenMat]) layer(m, 5);
    signBoard.name = 'Exterior / signs'; signGlow.name = 'Exterior / lit signs'; signPaint.name = 'Exterior / painted marks'; screenMat.name = 'Exterior / broadcast screens';
    signBoard.userData.impactSurface = signGlow.userData.impactSurface = 'metal'; signPaint.userData.impactSurface = 'concrete'; screenMat.userData.impactSurface = 'glass';
    weatherSurface(signPaint, false); weatherSurface(signBoard, false);
    // The screens are live pictures: rows of diodes, a slow roll bar, and dead with the lines in a blackout.
    screenMat.customProgramCacheKey = () => 'district-screens';
    screenMat.onBeforeCompile = shader => {
      ARENA.use(shader);
      shader.fragmentShader = 'uniform vec4 rbState, rbLines;\n' + shader.fragmentShader.replace('#include <emissivemap_fragment>', `
        #include <emissivemap_fragment>
        vec2 px = vMapUv * vec2(1024., 1536.), led = fract(px), aa = fwidth(px);
        float dots = mix(smoothstep(.62, .3, length(led - .5)) * 1.5, .75, smoothstep(.3, .9, max(aa.x, aa.y)));
        float roll = 1. + .35 * smoothstep(.96, 1., sin(vMapUv.y * 26. + rbState.z * 1.3));
        totalEmissiveRadiance *= dots * roll * min(1., rbLines.w);`);
    };
    // arena_weather.ts turns these up after dark: [material, by day, by night].
    scene.userData.nightGlow = [[signGlow, .12, 1.15], [screenMat, 1.3, 2.1]];
    function sign(id, x, y, z, width, ry = 0, mat = signBoard, rx = 0) {
      const c = signCells.get(id), geo = new THREE.PlaneGeometry(width, width * (c[3] - c[1]) * SIGN_H / ((c[2] - c[0]) * SIGN_SIZE)), uv = geo.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) > .5 ? c[2] : c[0], uv.getY(i) > .5 ? c[3] : c[1]);
      queueGeo(geo, mat, x, y, z, rx, ry);
    }
    const mark = (id, x, z, width, ry = 0, y = .062) => sign(id, x, y, z, width, ry, signPaint, -Math.PI / 2);

    // ── Fronts ────────────────────────────────────────────────────────────
    // A front is a wall plane: u runs along it, y up, o out of it (0 = the building line).
    const REVEAL = .35; // how deep the windows sit in the wall
    const front = (x, z, rx, rz, nx, nz, len) => ({ x, z, rx, rz, nx, nz, len,
      hide: nx > 0 ? 2 : nx < 0 ? 1 : nz > 0 ? 32 : 16 });
    function on(f, mat, u0, u1, y0, y1, o0, o1, hidden) {
      const ax = f.x + f.rx * u0 + f.nx * o0, bx = f.x + f.rx * u1 + f.nx * o1, az = f.z + f.rz * u0 + f.nz * o0, bz = f.z + f.rz * u1 + f.nz * o1;
      put(mat, Math.min(ax, bx), y0, Math.min(az, bz), Math.max(ax, bx), y1, Math.max(az, bz), hidden ?? f.hide);
    }
    const at = (f, u, o) => [f.x + f.rx * u + f.nx * o, f.z + f.rz * u + f.nz * o];
    const facing = f => Math.atan2(f.nx, f.nz);
    const signOn = (f, id, u, y, o, width, mat) => { const [x, z] = at(f, u, o); sign(id, x, y, z, width, facing(f), mat); };

    const FRONTS = {
      walkup:  { pitch: 2.9, ww: 1.2, wh: 2.0, sill: .75, trim: 'stone', heads: true, cornice: 'brackets', quoins: true },
      deco:    { pitch: 3.1, ww: 1.6, wh: 2.3, sill: .95, trim: 'stone', fins: .34, dark: true, panels: true, cornice: 'steps' },
      loft:    { pitch: 4.4, ww: 3.4, wh: 2.5, sill: .65, trim: 'concrete', mullions: 3, cornice: 'plain', piers: .16 },
      oriel:   { pitch: 3.0, ww: 1.3, wh: 2.1, sill: .65, trim: 'stone', heads: true, cornice: 'brackets', oriels: true },
      flats:   { pitch: 3.8, ww: 2.3, wh: 2.35, sill: .12, trim: 'concrete', cornice: 'plain', balconies: true, bands: true },
      modern:  { pitch: 5.0, ww: 4.5, wh: 2.1, sill: .8, trim: 'concrete', mullions: 4, cornice: 'plain', bands: true, dark: true },
    };
    const bronze = std({ color: 0x5a4630, roughness: .62, metalness: .25 });
    bronze.name = 'Exterior / bronze panels'; layer(bronze, 1); bronze.userData.impactSurface = 'metal';
    const pane = rng => rng() < .3 ? M.winOff : rng() < .5 ? M.winBlue : M.winDim;

    function windowGrid(f, spec, style, rng, near, y0, rows, fh, openings) {
      const { body, trim } = spec, n = Math.max(1, Math.floor((f.len - 1.4) / style.pitch)), pitch = (f.len - 1.4) / n;
      const ww = Math.min(style.ww * pitch / style.pitch, pitch - .5), yTop = y0 + rows * fh, spots = [];
      let last = 0;
      for (let c = 0; c < n; c++) {
        const mid = .7 + (c + .5) * pitch, a = mid - ww / 2, b = mid + ww / 2;
        on(f, body, last, a, y0, yTop, -REVEAL, 0);
        last = b;
        let y = y0;
        for (let r = 0; r < rows; r++) {
          const wy = y0 + r * fh + style.sill, wt = Math.min(wy + style.wh, yTop - .2);
          on(f, style.panels ? bronze : style.dark ? M.metalDark : body, a, b, y, wy, -REVEAL, style.dark ? -.12 : 0);
          if (style.panels && near && r) for (let k = 0; k < 3; k++) { // a stepped fan on every panel, as on the towers behind
            on(f, bronze, a + .2 + k * .2, b - .2 - k * .2, y + .28 + k * .3, y + .44 + k * .3, -.12, -.05); on(f, bronze, mid - .05, mid + .05, y + .1, wy - .16, -.12, -.03);
          }
          y = wt;
          on(f, pane(rng), a, b, wy, wt, -REVEAL, -.29);
          on(f, trim, a - .1, b + .1, wy - .12, wy, -.29, .11);
          if (near) {
            // Sash: a ring of frame, a meeting rail, and glazing bars on the big panes.
            const w = .07, F = spec.sash;
            on(f, F, a, a + w, wy, wt, -.29, -.2); on(f, F, b - w, b, wy, wt, -.29, -.2);
            on(f, F, a + w, b - w, wt - w, wt, -.29, -.2); on(f, F, a + w, b - w, wy, wy + w, -.29, -.2);
            for (let k = 1; k < (style.mullions || 1); k++) { const u = a + (b - a) * k / style.mullions; on(f, F, u - .03, u + .03, wy, wt, -.29, -.21); }
            if (style.mullions) on(f, F, a, b, wt - .62, wt - .57, -.29, -.22);
          }
          if (style.heads) { on(f, trim, a - .14, b + .14, wt, wt + .26, -.29, .07); if (near) on(f, trim, mid - .12, mid + .12, wt - .02, wt + .34, -.2, .13); }
          spots.push({ c, r, mid, a, b, wy, wt });
        }
        on(f, body, a, b, y, yTop, -REVEAL, 0);
      }
      on(f, body, last, f.len, y0, yTop, -REVEAL, 0);
      if (style.bands) for (let r = 0; r <= rows; r++) on(f, trim, 0, f.len, y0 + r * fh - .14, y0 + r * fh + .1, -.05, .14);
      if (style.quoins) { // dressed stone at the corners, and a course of it round the building over the shops and under the top storey
        for (let y = y0 + .3, k = 0; y < yTop - .9; y += .62, k++) for (const end of [0, 1]) { const w = k % 2 ? .62 : .4; on(f, trim, end ? f.len - w : -.05, end ? f.len + .05 : w, y, y + .54, -.02, .05); }
        for (const y of [y0 + .02, yTop - fh]) { on(f, trim, 0, f.len, y, y + .2, -.02, .09); on(f, trim, 0, f.len, y + .2, y + .28, -.02, .15); }
      }
      if (style.fins) for (let c = 0; c <= n; c++) { const u = .7 + c * pitch; on(f, trim, u - .16, u + .16, y0, yTop + (c % 2 ? 1.5 : 2.3), 0, style.fins); }
      if (style.piers) for (let c = 0; c <= n; c++) { const u = Math.min(f.len - .45, Math.max(.45, .7 + c * pitch)); on(f, body, u - .38, u + .38, y0, yTop, 0, style.piers); on(f, trim, u - .44, u + .44, yTop - .5, yTop - .2, 0, style.piers + .07); }
      return spots;
    }

    function cornice(f, spec, style, y, near) {
      const { trim } = spec, E = f.len;
      if (style.cornice === 'brackets') {
        on(f, trim, -.1, E + .1, y - .5, y - .3, 0, .14); on(f, trim, -.42, E + .42, y - .02, y + .16, -.3, .5); on(f, trim, -.55, E + .55, y + .16, y + .3, -.3, .62);
        if (near) for (let u = .3; u < E; u += .72) on(f, trim, u - .1, u + .1, y - .34, y - .02, 0, .4);
      } else if (style.cornice === 'steps') {
        on(f, trim, 0, E, y - .3, y, 0, .12); on(f, trim, E * .12, E * .88, y, y + .9, -.3, .06); on(f, trim, E * .3, E * .7, y + .9, y + 1.7, -.3, .1);
      } else { on(f, trim, -.12, E + .12, y - .12, y + .14, -.3, .16); }
    }

    // Balcony: slab, railing, a door behind it, and whatever the tenant keeps out there.
    function balcony(f, s, rng) {
      const y = s.wy - .1, a = s.a - .35, b = s.b + .35, D = 1.25;
      on(f, M.concrete, a, b, y - .16, y, 0, D, 0);
      on(f, M.metalDark, a, b, y + 1.0, y + 1.06, D - .08, D - .02, 0); on(f, M.metalDark, a, b, y + .08, y + .12, D - .07, D - .03, 0);
      for (const u of [a, b - .06]) { on(f, M.metalDark, u, u + .06, y + 1.0, y + 1.06, 0, D - .02, 0); on(f, M.metalDark, u, u + .06, y, y + 1.0, D - .08, D - .02, 0); for (let o = .16; o < D - .1; o += .16) on(f, M.metalDark, u + .02, u + .045, y, y + 1.0, o, o + .025, 0); }
      for (let u = a + .14; u < b - .1; u += .14) on(f, M.metalDark, u, u + .025, y + .1, y + 1.0, D - .065, D - .04, 0);
      const k = rng();
      if (k < .35) { const cloth = [PAINT.cream, PAINT.rust, PAINT.navy, M.white, PAINT.ochre]; let u = a + .25; while (u < b - .6) { const w = .35 + rng() * .4; on(f, cloth[Math.floor(rng() * 5)], u, u + w, y + 1.08 - .5 - rng() * .5, y + 1.09, D, D + .03, 0); u += w + .08; } }
      else if (k < .65) for (let i = 0; i < 3; i++) { const u = a + .35 + i * .55; on(f, PAINT.rust, u, u + .28, y, y + .26, D - .5, D - .22, 0); const [x, z] = at(f, u + .14, D - .36); queueGeo(new THREE.IcosahedronGeometry(.2 + rng() * .12, 0), PAINT.green, x, y + .45, z, rng() * 3, rng() * 3); }
      else on(f, PAINT.cream, b - 1.0, b - .15, y, y + .62, .05, .42, 0);
    }

    const plywood = M.wood.clone();
    plywood.color.setRGB(2.1, 1.75, 1.3); plywood.name = 'Exterior / set plywood'; layer(plywood, 1); surfaceTileSize.set(plywood, 2); weatherSurface(plywood, false);
    // The stage-set back: what looks like a street from the avenue is a front held up from behind.
    function setBack(f, h, rng, label) {
      on(f, plywood, 0, f.len, 0, h, -REVEAL, -.24);
      for (let u = .06; u <= f.len; u += 1.22) on(f, M.wood, Math.min(u, f.len - .1), Math.min(u, f.len - .1) + .09, 0, h, -.24, -.08);
      for (let y = .02; y < h; y += 2.44) on(f, M.metalDark, 0, f.len, y, y + .1, -.08, 0);
      for (let u = 1.8; u < f.len; u += 4.9) {
        on(f, M.metalDark, u - .06, u + .06, 0, h, -.08, .06);
        const [ax, az] = at(f, u, .1), [bx, bz] = at(f, u + 2.6, .1);
        for (let y = .2; y + 4.9 < h; y += 4.9) queueBar(ax, y, az, bx, y + 4.8, bz, .07, M.metalDark);
        on(f, M.concrete, u - .35, u + .35, 0, .3, -.08, .36);
      }
      signOn(f, label, Math.min(f.len / 2, 7), 3.4, -.07 + .02, 6, signPaint);
    }

    function roofTop(cx, cz, w, d, h, spec, rng, near) {
      put(M.roof, cx - w / 2 + .3, h - .3, cz - d / 2 + .3, cx + w / 2 - .3, h + .02, cz + d / 2 - .3);
      // Parapet and coping, so the roof has an edge with thickness.
      const P = 1.05, T = .3;
      for (const [x0, z0, x1, z1] of [[-w / 2, -d / 2, w / 2, -d / 2 + T], [-w / 2, d / 2 - T, w / 2, d / 2], [-w / 2, -d / 2 + T, -w / 2 + T, d / 2 - T], [w / 2 - T, -d / 2 + T, w / 2, d / 2 - T]]) {
        put(spec.body, cx + x0, h - .02, cz + z0, cx + x1, h + P, cz + z1);
        put(spec.trim, cx + x0 - .06, h + P, cz + z0 - .06, cx + x1 + .06, h + P + .12, cz + z1 + .06);
      }
      // Stair head with a door, then plant.
      const sx = cx + (rng() - .5) * w * .3, sz = cz + (rng() - .5) * d * .4;
      put(spec.body, sx - 1.6, h, sz - 2.1, sx + 1.6, h + 2.7, sz + 2.1); put(spec.trim, sx - 1.8, h + 2.7, sz - 2.3, sx + 1.8, h + 2.86, sz + 2.3);
      put(M.metalDark, sx - .5, h, sz - 2.16, sx + .5, h + 2.1, sz - 2.1);
      for (let i = 0; i < (near ? 5 : 3); i++) {
        const x = cx + (rng() - .5) * (w - 5), z = cz + (rng() - .5) * (d - 5), s = .8 + rng() * .7;
        put(M.metal, x - s, h + .25, z - s * .7, x + s, h + 1.3 + rng() * .6, z + s * .7); put(M.metalBase, x - s * .9, h, z - s * .6, x + s * .9, h + .25, z + s * .6);
        if (near) { queueCyl(.42, .42, .16, x, h + 1.95, z, M.metalDark, 12); put(M.metal, x + s, h + .5, z - .22, x + s + 2.2, h + .9, z + .22); }
      }
      for (let i = 0; i < (near ? 6 : 2); i++) queueCyl(.09, .09, 1.1 + rng(), cx + (rng() - .5) * (w - 2), h + .7, cz + (rng() - .5) * (d - 2), M.metalDark, 6);
      if (near) for (let i = 0; i < 3; i++) { // aerials
        const x = cx + (rng() - .5) * (w - 2), z = cz + (rng() - .5) * (d - 2), t = 2.4 + rng() * 2;
        put(M.metalDark, x - .025, h, z - .025, x + .025, h + t, z + .025);
        for (let k = 0; k < 4; k++) put(M.metalDark, x - .5 + k * .07, h + t - .15 - k * .2, z - .012, x + .5 - k * .07, h + t - .125 - k * .2, z + .012);
      }
    }
    function waterTower(x, y, z) {
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { put(M.metalDark, x + a * 1.05 - .07, y, z + b * 1.05 - .07, x + a * 1.05 + .07, y + 3.2, z + b * 1.05 + .07); queueBar(x + a * 1.05, y + .2, z + b * 1.05, x - b * 1.05, y + 3, z + a * 1.05, .05, M.metalDark); }
      put(M.metalDark, x - 1.5, y + 3.2, z - 1.5, x + 1.5, y + 3.34, z + 1.5);
      queueCyl(1.35, 1.42, 2.7, x, y + 4.7, z, M.wood, 20);
      for (const k of [.5, 1.3, 2.1]) queueCyl(1.45, 1.45, .05, x, y + 3.5 + k, z, M.metalDark, 20);
      queueCyl(.05, 1.6, 1.1, x, y + 6.6, z, M.metalDark, 20);
    }

    // Zig-zag fire escape down a front.
    function fireEscape(f, y0, rows, fh, u0) {
      const L = 4.6, D = 1.15;
      for (let r = 0; r < rows; r++) {
        const y = y0 + r * fh + .55;
        on(f, M.metalDark, u0, u0 + L, y - .07, y, .02, D, 0);
        for (const q of [.5, 1.0]) { on(f, M.metalDark, u0, u0 + L, y + q, y + q + .04, D - .05, D - .01, 0); for (const u of [u0, u0 + L - .04]) on(f, M.metalDark, u, u + .04, y + q, y + q + .04, .02, D, 0); }
        for (let u = u0; u <= u0 + L; u += L / 10) on(f, M.metalDark, u, u + .03, y, y + 1.0, D - .045, D - .015, 0);
        for (const u of [u0 + .2, u0 + L - .25]) { const [ax, az] = at(f, u, .02), [bx, bz] = at(f, u, D - .1); queueBar(ax, y - .75, az, bx, y - .05, bz, .05, M.metalDark); }
        if (r < rows - 1) for (const o of [.38, .92]) {
          const [ax, az] = at(f, u0 + (r % 2 ? L - .5 : .5), o), [bx, bz] = at(f, u0 + (r % 2 ? 1.1 : L - 1.1), o); queueBar(ax, y, az, bx, y + fh, bz, .06, M.metalDark);
          if (o < .5) for (let k = 1; k < 11; k++) { const t = k / 11, u = u0 + (r % 2 ? L - .5 + (1.6 - L) * t : .5 + (L - 1.6) * t); on(f, M.metalDark, u - .1, u + .1, y + fh * t - .02, y + fh * t + .02, .38, .92, 0); }
        }
      }
      for (const o of [.55, .95]) on(f, M.metalDark, u0 + .4, u0 + .44, y0 - 1.2, y0 + .5, o, o + .04, 0);
      for (let y = y0 - 1.1; y < y0 + .5; y += .3) on(f, M.metalDark, u0 + .4, u0 + .43, y, y + .03, .55, .99, 0);
    }

    // Bay window running up the front, with glass on three sides.
    function oriel(f, spec, u0, u1, y0, rows, fh, rng) {
      const D = .95, y1 = y0 + rows * fh - .3;
      on(f, spec.trim, u0 - .1, u1 + .1, y0 - .1, y0 + .12, 0, D + .1, 0); on(f, spec.trim, u0 + .3, u1 - .3, y0 - .5, y0 - .1, 0, D * .55, 0);
      for (let r = 0; r < rows; r++) {
        const y = y0 + r * fh, t = Math.min(y + fh, y1);
        on(f, PAINT.plaster, u0, u1, y, y + .85, 0, D, 0); on(f, spec.trim, u0 - .04, u1 + .04, y + .8, y + .92, 0, D + .06, 0);
        on(f, PAINT.plaster, u0, u1, y + 2.85, t, 0, D, 0);
        on(f, pane(rng), u0 + .1, u1 - .1, y + .9, y + 2.87, .02, D - .1, 0);
        for (const u of [u0, (u0 + u1) / 2 - .05, u1 - .1]) on(f, spec.sash, u, u + .1, y + .85, y + 2.9, D - .12, D, 0);
        on(f, spec.sash, u0, u1, y + 2.2, y + 2.27, D - .1, D - .02, 0);
        for (const u of [u0, u1 - .1]) on(f, spec.sash, u, u + .1, y + .85, y + 2.9, 0, .1, 0);
      }
      on(f, M.metalDark, u0 - .12, u1 + .12, y1, y1 + .16, 0, D + .12, 0); on(f, M.metalDark, u0 + .3, u1 - .3, y1 + .16, y1 + .4, 0, D - .2, 0);
    }

    // `plan` lists the shop from one end to the other in metres from the middle of the front:
    // wall, glass, door, shutter. Whatever is not listed is wall, so things can hang on it.
    function shopFront(f, shop, spec, rng) {
      const mid = f.len / 2, half = (f.len - 3) / 2, B = .35, wall = shop.wall, H = 3.3; // the wall face the story props hang on
      let last = -half;
      const plan = [...shop.plan].sort((a, b) => a[1] - b[1]);
      on(f, spec.body, 0, mid - half, 0, 3.9, -REVEAL, .02); on(f, spec.body, mid + half, f.len, 0, 3.9, -REVEAL, .02);
      for (const [kind, a, b] of [...plan, ['end', half, half]]) {
        on(f, wall, mid + last, mid + a, 0, H + .15, -REVEAL, B); on(f, M.stone, mid + last - .02, mid + a + .02, 0, .32, B - .02, B + .05);
        if (kind === 'end') break;
        const u0 = mid + a, u1 = mid + b; last = b;
        on(f, wall, u0, u1, H - .25, H + .15, -REVEAL, B);
        if (kind === 'glass') {
          on(f, shop.accent, u0, u1, 0, .55, -REVEAL, .12); on(f, M.stone, u0 - .05, u1 + .05, .55, .64, -REVEAL, .22);
          const n = Math.max(1, Math.round((u1 - u0) / 1.7));
          for (let k = 0; k < n; k++) {
            const p = u0 + (u1 - u0) * k / n, q = u0 + (u1 - u0) * (k + 1) / n;
            on(f, M.winDim, p, q, .64, H - .25, -REVEAL, -.2); on(f, shop.accent, p, p + .07, .64, H - .25, -.2, -.08);
          }
          on(f, shop.accent, u1 - .07, u1, .64, H - .25, -.2, -.08); on(f, shop.accent, u0, u1, 2.35, 2.42, -.2, -.09);
        } else if (kind === 'door') {
          on(f, M.winDim, u0 + .1, u1 - .1, .3, 2.25, -REVEAL, -.24); on(f, M.winOff, u0 + .1, u1 - .1, 2.4, H - .25, -REVEAL, -.24);
          for (const [p, q] of [[u0, u0 + .14], [u1 - .14, u1]]) on(f, shop.accent, p, q, 0, H - .25, -.24, -.1);
          on(f, shop.accent, u0, u1, 0, .32, -REVEAL, -.18); on(f, shop.accent, u0, u1, 2.22, 2.42, -.24, -.1); on(f, M.metal, u1 - .3, u1 - .25, .95, 1.45, -.24, -.12);
          on(f, M.stone, u0 - .1, u1 + .1, 0, .16, -.2, B + .25);
        } else {
          for (let y = .05, k = 0; y < H - .3; y += .11, k++) on(f, M.metal, u0, u1, y, y + .11, -REVEAL, k % 2 ? .02 : .05);
          on(f, M.metalDark, u0, u0 + .1, 0, H - .25, -.1, .14); on(f, M.metalDark, u1 - .1, u1, 0, H - .25, -.1, .14); on(f, M.metalDark, u0, u1, H - .6, H - .25, -.1, .3);
          signOn(f, shop.tag || 'tag-1', (u0 + u1) / 2, 1.35, .062, Math.min(3, u1 - u0 - .3), signPaint);
        }
      }
      // Fascia, the name, and lamps bent over it.
      const F0 = mid - half - .15, F1 = mid + half + .15;
      on(f, shop.accent, F0, F1, H + .15, 4.35, 0, .5); on(f, spec.trim, F0 - .12, F1 + .12, 4.35, 4.5, 0, .72); on(f, spec.trim, F0, F1, H + .06, H + .15, 0, .58);
      const W = Math.min(8.4, half * 1.5);
      signOn(f, shop.name, mid, 3.88, .515, W, signGlow);
      for (let k = -1; k <= 1; k++) { const u = mid + k * W * .36, [ax, az] = at(f, u, .6), [bx, bz] = at(f, u, 1.2); queueBar(ax, 4.5, az, bx, 4.86, bz, .035, M.metalDark); on(f, M.metalDark, u - .16, u + .16, 4.7, 4.84, 1.06, 1.36, 0); on(f, lampLens, u - .12, u + .12, 4.68, 4.7, 1.1, 1.32, 0); }
      // Awnings: striped cloth on a slope with a hanging edge.
      for (const [a, b] of shop.awnings) {
        const n = Math.max(2, Math.round((b - a) / .62)), step = (b - a) / n, slope = Math.atan2(.72, 1.5), ry = facing(f);
        for (let k = 0; k < n; k++) {
          const u = mid + a + (k + .5) * step, mat = k % 2 ? PAINT.cream : shop.cloth, [x, z] = at(f, u, 1.2);
          queueTilt(step, .035, 1.66, x, 2.98, z, mat, slope, ry, 0); on(f, mat, u - step / 2, u + step / 2, 2.36, 2.63, 1.93, 1.96, 0);
        }
        for (const u of [mid + a, mid + b]) { const [ax, az] = at(f, u, .4), [bx, bz] = at(f, u, 1.92); queueBar(ax, 2.6, az, bx, 2.6, bz, .035, M.metalDark); }
      }
      if (shop.blade) {
        const [id, u, y, w] = shop.blade, [x, z] = at(f, mid + u, 1.0), ry = facing(f), c = signCells.get(id), h = w * (c[3] - c[1]) * SIGN_H / ((c[2] - c[0]) * SIGN_SIZE);
        for (const s of [-1, 1]) { const [px, pz] = at(f, mid + u + s * .075, 1.0); sign(id, px, y, pz, w, ry + s * Math.PI / 2 * (f.rx * f.nz - f.rz * f.nx > 0 ? 1 : -1), signGlow); }
        on(f, M.metalDark, mid + u - .07, mid + u + .07, y - h / 2 - .04, y + h / 2 + .04, 1.0 - w / 2 - .03, 1.0 + w / 2 + .03, 0);
        for (const k of [-.35, .35]) on(f, M.metalDark, mid + u - .025, mid + u + .025, y + h * k, y + h * k + .05, 0, 1.0 - w / 2, 0);
      }
      for (const [id, u] of shop.posters || []) { const [x, z] = at(f, mid + u, B + .012); sign(id, x, 1.62, z, .95, facing(f), signBoard); }
    }

    function buildBuilding(spec) {
      const { cx, cz, w, d, h, side } = spec, near = !!spec.shop, rng = seededRandom(`bld-${cx}-${cz}`), style = FRONTS[spec.style];
      spec.trim = M[style.trim]; spec.sash = spec.sash || (style.dark || style.mullions ? PAINT.black : PAINT.cream);
      addCollider(cx, cz, w + 0.1, d + 0.1);
      put(spec.body, cx - w / 2 + REVEAL, 0, cz - d / 2 + REVEAL, cx + w / 2 - REVEAL, h - .3, cz + d / 2 - REVEAL);
      const street = front(cx - side * w / 2, cz - d / 2, 0, 1, -side, 0, d), rear = front(cx + side * w / 2, cz - d / 2, 0, 1, side, 0, d);
      const north = front(cx - w / 2, cz - d / 2, 1, 0, 0, -1, w), south = front(cx - w / 2, cz + d / 2, 1, 0, 0, 1, w);
      const G = 4.5, rows = Math.max(2, Math.round((h - G) / 3.45)), fh = (h - G) / rows;
      const upper = f => windowGrid(f, spec, style, rng, near, G, rows, fh);
      const sideWall = f => {
        // The flank: brick to the ground, high windows, pipes, meters, a unit or two.
        on(f, spec.body, 0, f.len, 0, G, -REVEAL, 0); on(f, M.stone, 0, f.len, 0, .5, 0, .06);
        const spots = upper(f); cornice(f, spec, style, h, false);
        if (!near) return spots;
        for (const u of [.35, f.len - .5]) { const pier = style.piers || 0; on(f, M.metalDark, u, u + .13, .2, h - .3, .02, .15 + pier, 0); for (let y = 2; y < h; y += 3) on(f, M.metalDark, u - .04, u + .17, y, y + .08, 0, .17 + pier, 0); }
        for (const s of spots) if (rng() < .22) { on(f, M.metal, s.mid - .42, s.mid + .42, s.wy - .02, s.wy + .55, -.2, .5, 0); on(f, M.metalDark, s.mid - .36, s.mid + .36, s.wy + .06, s.wy + .47, .5, .52, 0); }
        for (const s of spots) if (rng() < .3) signOn(f, 'soot', s.mid, s.wy - .95, .012, .8, signPaint);
        return spots;
      };
      const spots = upper(street);
      cornice(street, spec, style, h, near);
      sideWall(north); sideWall(south);
      if (near) {
        shopFront(street, spec.shop, spec, rng);
        setBack(rear, h + .8, rng, side > 0 ? 'flat-1' : 'flat-2');
        on(street, spec.body, 0, d, 3.9, G, -REVEAL, 0);
      } else {
        // Out in the district nobody gets close: plain shop bays are enough.
        for (let u = .4; u + 3 < d; u += 3.6) { on(street, spec.body, u - .4, u + .2, 0, G, -REVEAL, .1); on(street, rng() < .3 ? M.metalDark : M.winDim, u + .2, u + 3.2, .5, 3.4, -REVEAL, -.2); on(street, M.stone, u + .2, u + 3.2, 0, .5, -REVEAL, 0); }
        on(street, spec.body, 0, d, 3.4, G, -REVEAL, .1); on(street, spec.trim, 0, d, 3.3, 3.5, 0, .5);
        if (spec.outer) sideWall(rear); else on(rear, spec.body, 0, d, 0, h, -REVEAL, 0);
      }
      if (style.balconies) for (const s of spots) if ((s.c + s.r) % 2 === 0 || !near) near ? balcony(street, s, rng) : on(street, M.concrete, s.a - .3, s.b + .3, s.wy - .2, s.wy + .8, 0, 1.0, 0);
      if (style.oriels && near) for (const [a, b] of [[2.2, 5.4], [d - 5.4, d - 2.2]]) oriel(street, spec, a, b, G + .35, rows, fh, rng);
      if (spec.escape) fireEscape(street, G, rows, fh, spec.escape);
      roofTop(cx, cz, w, d, h, spec, rng, near);
      if (spec.tower) waterTower(cx - side * 5.5, h, cz + spec.tower);
      if (spec.billboard) {
        const x = cx - side * (w / 2 - 1.6), y = h + 5.2, z = cz + spec.billboard;
        sign('billboard', x - side * .13, y, z, 10.5, -side * Math.PI / 2, signGlow);
        put(M.metalDark, x - .1, y - 2.35, z - 5.4, x + .1, y + 2.35, z + 5.4);
        for (const k of [-4.4, -1.5, 1.5, 4.4]) { put(M.metalDark, x - .08, h, z + k - .08, x + .08, y, z + k + .08); queueBar(x, y + 1, z + k, x + side * 2.6, h, z + k, .09, M.metalDark); }
        put(M.metalDark, x - side * .5 - .4, y - 2.7, z - 5.4, x - side * .5 + .4, y - 2.62, z + 5.4);
        for (const k of [-3.6, 0, 3.6]) put(lampLens, x - side * .8 - .1, y - 2.5, z + k - .3, x - side * .8 + .1, y - 2.42, z + k + .3);
      }
      return { street, north, south, rear };
    }

    const lampLens = std({ color: 0xffedcc, roughness: 0.38, metalness: 0, emissive: 0xffcf88, emissiveIntensity: 0.25 });
    lampLens.name = 'Exterior / lamp lens'; layer(lampLens, 3); lampLens.userData.impactSurface = 'glass';
    scene.userData.streetLampLens = lampLens; // brightened after dark by arena_weather.ts

    function buildAllBuildings() {
      // The story props (lore_data.ts BEATS) hang on these fronts: at 142 on both corner shops,
      // 170 on Civic Records and 172 on Union Hardware the plan must stay wall.
      const west = buildBuilding({ side: -1, cx: -55, cz: 140, w: 22, d: 24, h: 15.5, body: M.brick, style: 'walkup', escape: 14.6, shop: { name: 'market', wall: M.stone, accent: PAINT.green, cloth: PAINT.green,
        plan: [['glass', -9.9, -5.4], ['glass', -4.9, -1.3], ['door', -.9, .6], ['glass', 3.6, 6.6], ['shutter', 7.1, 9.9]], awnings: [[-9.9, -1.3], [3.6, 6.6]], blade: ['blade-rooms', 10.4, 7, .9], posters: [] } });
      buildBuilding({ side: -1, cx: -55, cz: 177, w: 22, d: 28, h: 24, body: M.concrete, style: 'deco', shop: { name: 'records', wall: M.stone, accent: M.metalDark, cloth: PAINT.navy,
        plan: [['glass', -11.8, -8.6], ['door', -3.6, -1.7], ['door', -1.3, .6], ['glass', 1.8, 5.8], ['glass', 6.6, 11.6]], awnings: [], posters: [['poster-live', -4.4]] } });
      buildBuilding({ side: -1, cx: -55, cz: 211, w: 22, d: 22, h: 18.5, body: M.brickDark, style: 'loft', tower: 4, shop: { name: 'coffee', wall: M.brickDark, accent: PAINT.rust, cloth: PAINT.rust,
        plan: [['glass', -9, -3.4], ['door', -2.6, -1.1], ['glass', -.4, 4.4], ['shutter', 5.4, 8.8]], tag: 'tag-2', awnings: [[-9, -3.4], [-.4, 4.4]], blade: ['blade-coffee', -9.6, 6.6, .85] } });
      buildBuilding({ side: 1, cx: 55, cz: 140, w: 22, d: 24, h: 19, body: PAINT.plaster, style: 'oriel', sash: PAINT.green, shop: { name: 'pharmacy', wall: M.stone, accent: PAINT.tile, cloth: PAINT.tile,
        plan: [['glass', -9.9, -6.2], ['glass', -5.5, -1.6], ['door', -1, .6], ['glass', 3.6, 9.9]], awnings: [[-9.9, -1.6]], blade: ['blade-cross', 10.3, 5.6, 1.1], posters: [['poster-tram', 1.1]] } });
      buildBuilding({ side: 1, cx: 55, cz: 177, w: 22, d: 28, h: 16.5, body: M.brickDark, style: 'flats', shop: { name: 'hardware', wall: M.brickDark, accent: PAINT.rust, cloth: PAINT.ochre,
        plan: [['shutter', -11.8, -8], ['glass', -2.6, 1.8], ['door', 2.4, 4], ['glass', 4.6, 11.4]], awnings: [[-2.6, 1.8], [4.6, 11.4]], blade: ['blade-tools', 11.9, 6.6, .85], posters: [['poster-live', -7.2]] } });
      buildBuilding({ side: 1, cx: 55, cz: 211, w: 22, d: 22, h: 25, body: M.brick, style: 'modern', billboard: 0, shop: { name: 'transit', wall: M.concrete, accent: PAINT.navy, cloth: PAINT.navy,
        plan: [['glass', -9, -4.6], ['glass', -4, .4], ['door', 1, 2.4], ['door', 2.7, 4.1], ['glass', 5, 9]], awnings: [[.6, 4.5]], posters: [['poster-tram', 4.55]] } });
      signOn(west.south, 'ghost', 11, 9.4, .014, 9, signPaint);
      signOn(west.south, 'tag-1', 5, 1.7, .014, 3.4, signPaint);
    }

    // The city beyond the barrier: the same fronts with less detail. Nothing out there throws
    // a shadow on the playable street (the sun is always to the north), so it casts none.
    function buildProceduralCity(far) {
      const mats = [M.brickDark, M.concrete, M.brick, M.stone, PAINT.plaster], styles = ['loft', 'deco', 'walkup', 'modern', 'flats', 'oriel'];
      for (const side of [-1, 1]) {
        if (!far) { for (let row = 0; row < 3; row++) buildBuilding({ side, cx: side * 106, cz: 140 + row * 37, w: 24, d: 25, h: 24 + row * 7, body: mats[row], style: styles[(row * 2 + (side > 0 ? 1 : 0)) % 6] }); continue; }
        for (let row = 0; row < 7; row++) for (let col = 0; col < 3; col++) {
          const z = 254 + row * 38;
          if (z > EXT_Z_FAR) continue;
          const i = row + col * 2 + (side > 0 ? 1 : 0);
          buildBuilding({ side, cx: side * (55 + col * 31), cz: z, w: 22, d: 26, h: [21, 30, 17.5, 38, 26][i % 5] + (row > 1 ? 8 : 0), body: mats[(row + col + (side > 0 ? 2 : 0)) % 5], style: styles[(i * 5 + row) % 6], outer: col === 0 });
        }
      }
    }

    function addStreetSign(text, x, y, z, width, rotation = 0) {
      const canvas = document.createElement('canvas');
      canvas.width = 1024; canvas.height = 256;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#243b40'; ctx.fillRect(0, 0, 1024, 256);
      ctx.strokeStyle = '#bca984'; ctx.lineWidth = 10; ctx.strokeRect(18, 18, 988, 220);
      ctx.fillStyle = '#e8e0cf'; ctx.font = '600 66px Arial';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text, 512, 130, 940);
      const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace;
      const mat = std({ map: tex, roughness: 0.85 });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, width / 4), mat);
      mesh.position.set(x, y, z); mesh.rotation.y = rotation;
      scene.add(mesh); extWallMeshes.push(mesh);
    }


    // ── Benches ──────────────────────────────────────────────────────────
    function buildBenches() {
      for (const side of [-1, 1]) for (const bz of [150, 184, 207]) {
        const bx = side * 37;
        if (furniture) { placeKit("Bench", bx, .12, bz); addCollider(bx, bz, 2.6, 0.9); continue; }
        queueBox(2.4, 0.12, 0.65, bx, 0.7, bz, M.wood);
        for (const dx of [-0.9, 0.9]) queueBox(0.12, 0.6, 0.55, bx + dx, 0.4, bz, M.metalDark);
        for (const y of [1.0, 1.25]) queueBox(2.4, 0.16, 0.1, bx, y, bz + 0.3, M.wood);
        for (const dx of [-1, 1]) queueBox(0.08, 0.8, 0.1, bx + dx, 0.9, bz + 0.3, M.metalDark);
        addCollider(bx, bz, 2.6, 0.9);
      }
    }

    // ── Lampposts ────────────────────────────────────────────────────────
    function buildLampposts() {
      const posts = [
        [-37,130],[37,130],[-37,148],[37,148],
        [-37,166],[37,166],[-37,184],[37,184],
        [-37,202],[37,202],[-37,220],[37,220],
      ];
      for (const [lx, lz] of posts) {
        const poleX = lx;
        const towardRoad = poleX < 0 ? 1 : -1;
        const groundY = 0.12;
        if (furniture) { placeKit("Lamppost", poleX, 0, lz, towardRoad > 0 ? 0 : Math.PI); addCollider(poleX, lz, 0.2, 0.2); continue; }
        queueCyl(0.06, 0.08, 7 - groundY, poleX, (7 + groundY) / 2, lz, M.lampPole, 8);
        // A horizontal arm joins the pole to the housing. The old second
        // cylinder stood vertically beside the pole, leaving both parts floating.
        queueBox(1.3, 0.10, 0.10, poleX + towardRoad * 0.65, 6.95, lz, M.lampPole);
        queueBox(0.72, 0.22, 0.40, poleX + towardRoad * 1.3, 6.99, lz, M.metalDark);
        queueBox(0.58, 0.025, 0.29, poleX + towardRoad * 1.3, 6.885, lz, lampLens);
        addCollider(poleX, lz, 0.2, 0.2);
      }
    }

    // ── Hydrants & props ─────────────────────────────────────────────────
    function buildHydrantsAndProps() {
      const hydrantMat = std({ color: 0x864438, roughness: 0.85 });
      hydrantMat.userData.impactSurface = "metal";
      for (const side of [-1, 1]) {
        for (const z of [158, 196]) {
          const x = side * 33.3;
          if (furniture) placeKit("Hydrant", x, .12, z, -side * (Math.PI / 2 + .2));
          else {
            queueCyl(0.13, 0.17, 0.68, x, 0.46, z, hydrantMat, 10);
            queueBox(0.5, 0.13, 0.18, x, 0.7, z, hydrantMat);
          }
          addCollider(x, z, 0.5, 0.4);
        }
        for (const z of [151, 185, 208]) {
          const x = side * 39;
          if (furniture) placeKit("Bin", x, .12, z, -side * Math.PI / 2 + z);
          else {
            queueCyl(0.3, 0.3, 0.85, x, 0.545, z, M.metalDark, 12);
            queueCyl(0.34, 0.34, 0.08, x, 1.0, z, M.metalDark, 12);
          }
          addCollider(x, z, 0.7, 0.7);
        }
      }
    }

    // ── Procedural cars ──────────────────────────────────────────────────
    // Each car is ~24 boxes and cylinders. Drawn one mesh each, the seven cars cost 168 draw
    // calls (plus 112 in the shadow pass) for a few hundred triangles. They never move, so the
    // parts are merged per material once built (mergeMeshesByMaterial): the same triangles,
    // normals and materials, so the same image, in a handful of draws. Chrome, trim, tyres and
    // rims look the same on every car, so those materials are shared and merged across all
    // seven; body and lamps stay per car (paint colour, and the alarm flashes one car).
    let sharedCarMats = null;
    function getSharedCarMats() {
      if (sharedCarMats) return sharedCarMats;
      const chromeMat = std({ color:0xd0d0d0, roughness:0.22, metalness:0.69 });
      const darkMat   = std({ color:0x181818, roughness:0.80, metalness:0.2 });
      const tireMat   = std({ color:0x29292b, roughness:0.92, metalness:0 });
      const rimMat    = std({ color:0xb0b8c0, roughness:0.32, metalness:0.56 });
      darkMat.userData.impactSurface = "metal";
      tireMat.userData.impactSurface = "rubber";
      sharedCarMats = { chromeMat, darkMat, tireMat, rimMat };
      return sharedCarMats;
    }

    // Replace `meshes` (static, all under `parent` or its descendants) with one mesh per
    // (material, shadow flags), geometry baked into `parent`'s space. Returns the new meshes.
    const _mergeInv = new THREE.Matrix4(), _mergeRel = new THREE.Matrix4();
    function mergeMeshesByMaterial(meshes, parent, name) {
      parent.updateMatrixWorld(true);
      _mergeInv.copy(parent.matrixWorld).invert();
      const groups = new Map();
      for (const m of meshes) {
        m.updateMatrixWorld(true);
        const key = m.material.uuid + "|" + (m.castShadow ? 1 : 0) + (m.receiveShadow ? 1 : 0);
        let g = groups.get(key);
        if (!g) { g = { mat: m.material, cast: m.castShadow, receive: m.receiveShadow, geos: [] }; groups.set(key, g); }
        _mergeRel.multiplyMatrices(_mergeInv, m.matrixWorld);
        const geo = m.geometry.clone();
        geo.applyMatrix4(_mergeRel);
        g.geos.push(geo);
        m.removeFromParent();
        m.geometry.dispose();
      }
      const out = [];
      for (const g of groups.values()) {
        const merged = g.geos.length === 1 ? g.geos[0] : mergeGeometries(g.geos);
        if (merged !== g.geos[0]) for (const geo of g.geos) geo.dispose();
        merged.computeBoundingSphere();
        const mesh = new THREE.Mesh(merged, g.mat);
        mesh.name = name;
        mesh.castShadow = g.cast;
        mesh.receiveShadow = g.receive;
        parent.add(mesh);
        out.push(mesh);
      }
      return out;
    }

    // One smooth saloon body, lofted from cross-sections along its length: each station has a
    // sill, a shoulder and a roof line, and the sill lifts over the wheels to cut the arches.
    let _carShell = null;
    function carShell() {
      if (_carShell) return _carShell;
      const N = 88, ROWS = 13, L = 2.2, smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
      const lerp = (a, b, t) => a + (b - a) * t, pos = [], cab = [];
      for (let i = 0; i <= N; i++) {
        const x = -L + 2 * L * i / N, end = Math.abs(x) / L;
        const nose = Math.sqrt(Math.max(0, 1 - Math.pow(smooth(.8, 1.015, end), 2)));       // rounded ends
        const w = lerp(.72, .925, nose) * lerp(1, .965, smooth(.3, .9, end));
        const belt = x > 0 ? lerp(.90, .70, smooth(.7, 2.25, x)) - .07 * (1 - nose) : lerp(.90, .88, smooth(.6, 2, -x)) - .08 * (1 - nose);
        const up = smooth(1.12, .22, x) * smooth(-1.92, -.95, x);                          // 0 = bonnet or boot, 1 = roof
        const roof = belt + .52 * up * (1 - .05 * x * x);
        let sill = .25 + .12 * (1 - nose);
        for (const wx of [1.32, -1.32]) { const d = Math.abs(x - wx); if (d < .415) sill = Math.max(sill, .34 + Math.sqrt(.415 * .415 - d * d)); }
        cab.push(up);
        const section = [
          [w * .955, sill], [w * .99, lerp(sill, belt, .3)], [w, lerp(sill, belt, .6)], [w * .985, belt - .055], [w * .95, belt - .008],
          [lerp(w * .92, w * .905, up), belt + .012],                                       // window sill
          [lerp(w * .86, .80, up), lerp(belt + .02, roof - .36, up)], [lerp(w * .78, .72, up), lerp(belt + .026, roof - .20, up)],
          [lerp(w * .68, .65, up), lerp(belt + .032, roof - .06, up)],                      // top of the side glass
          [lerp(w * .60, .59, up), lerp(belt + .036, roof - .012, up)], [lerp(w * .42, .42, up), lerp(belt + .042, roof + .012, up)],
          [w * .2, lerp(belt + .046, roof + .022, up)], [0, lerp(belt + .048, roof + .025, up)],
        ];
        for (const s of [1, -1]) for (const [z, y] of section) pos.push(x, y, z * s);
      }
      const at = (i, side, r) => (i * 2 + side) * ROWS + r, body = [], glass = [];
      for (let i = 0; i < N; i++) {
        const u = (cab[i] + cab[i + 1]) / 2, x = -L + 2 * L * (i + .5) / N;
        for (let r = 0; r < ROWS - 1; r++) for (const side of [0, 1]) {
          const pillar = Math.abs(x + .28) < .045;
          const sideGlass = r >= 5 && r < 8 && u > .62 && !pillar, screen = r >= 9 && u > .10 && u < .93;
          const q = [at(i, side, r), at(i + 1, side, r), at(i + 1, side, r + 1), at(i, side, r + 1)];
          (sideGlass || screen ? glass : body).push(...(side ? [q[0], q[2], q[1], q[0], q[3], q[2]] : [q[0], q[1], q[2], q[0], q[2], q[3]]));
        }
      }
      for (const [i, flip] of [[0, true], [N, false]]) for (let r = 0; r < ROWS - 1; r++) {   // bumpers
        const q = [at(i, 0, r), at(i, 1, r), at(i, 1, r + 1), at(i, 0, r + 1)];
        body.push(...(flip ? [q[0], q[2], q[1], q[0], q[3], q[2]] : [q[0], q[1], q[2], q[0], q[2], q[3]]));
      }
      const whole = new THREE.BufferGeometry();
      whole.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      whole.setIndex([...body, ...glass]); whole.computeVertexNormals();
      // The two halves meet on the roof centre line: point both copies straight up the middle.
      const n = whole.attributes.normal;
      for (let i = 0; i <= N; i++) for (const side of [0, 1]) { const k = at(i, side, ROWS - 1), l = Math.hypot(n.getX(k), n.getY(k)) || 1; n.setXYZ(k, n.getX(k) / l, n.getY(k) / l, 0); }
      const uv = new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2);
      const cut = (index) => { const g = new THREE.BufferGeometry(); g.setAttribute("position", whole.attributes.position); g.setAttribute("normal", n); g.setAttribute("uv", uv); g.setIndex(index); return g; };
      // The body is a skin with nothing behind it: over each wheel goes a tub, a wall behind the wheel, a roof out to the
      // edge of the arch, and a lip up behind the skin so that no chink is left between them.
      const tub = [], tubIndex = [], STEPS = 26;
      for (const wx of [1.32, -1.32]) for (const s of [1, -1]) {
        const base = tub.length / 3;
        for (let k = 0; k <= STEPS; k++) {
          const a = -.215 + (Math.PI + .43) * k / STEPS, c = Math.cos(a), h = Math.sin(a);
          const edge = r => { const x = Math.abs(wx + c * r) / L; return .925 * lerp(1, .965, smooth(.3, .9, x)) * .955 - .006; };
          for (const [r, z] of [[0, .56], [.42, .56], [.42, edge(.42)], [.475, edge(.475)]]) tub.push(wx + c * r, Math.max(.255, .34 + h * r), s * z);
          if (k) for (let r = 0; r < 3; r++) {
            const p = base + (k - 1) * 4 + r, q = p + 4;
            tubIndex.push(...(s > 0 ? [p, p + 1, q, q, p + 1, q + 1] : [p, q, p + 1, q, q + 1, p + 1]));
          }
        }
      }
      let arches = new THREE.BufferGeometry();
      arches.setAttribute("position", new THREE.Float32BufferAttribute(tub, 3)); arches.setIndex(tubIndex);
      arches = arches.toNonIndexed(); arches.computeVertexNormals(); arches.setIndex([...Array(arches.attributes.position.count).keys()]);
      arches.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array(arches.attributes.position.count * 2), 2));
      return (_carShell = { body: cut(body), glass: cut(glass), arches });
    }

    // Vehicle paint and glass reflect what is really round them: the weather's own sky (the scene's environment), with the
    // six house fronts and the site wall standing in it where they stand on the street. No windows are drawn on them: that
    // was a street that is not there. Behind the glass the view ray goes into a box with seats and the windows opposite.
    // `room`: [centre x, y, z, 0], [half x, y, z, seat pitch], [sill, top, seat top, aisle axis z = 1 / x = 0].
    const NO_ROOM = [new THREE.Vector4(0, -99, 0, 0), new THREE.Vector4(1, 1, 1, 1), new THREE.Vector4(0, 1, 0, 1)];
    function coachFinish(material, glass, rooms = []) {
      if (renderer.isWebGPURenderer) return;
      const boxes = [...rooms, NO_ROOM, NO_ROOM, NO_ROOM].slice(0, 3).flat();
      material.customProgramCacheKey=()=>glass?"saloon-glazing-2":"saloon-enamel-2";
      material.onBeforeCompile=shader=>{
        ARENA.use(shader); ARENA.useNoise(THREE, shader);
        if (glass) shader.uniforms.coachBox = { value: boxes };
        shader.vertexShader = "varying vec3 vCoachAt;\n" + shader.vertexShader.replace("#include <worldpos_vertex>", "#include <worldpos_vertex>\n vCoachAt = (modelMatrix * vec4(transformed, 1.)).xyz;");
        shader.fragmentShader=`varying vec3 vCoachAt; uniform vec4 rbState; ${ARENA.noise}
          ${glass ? "uniform vec4 coachBox[9];" : ""}
          // How much of a front stands in the way of this ray (x), and how high up it the ray lands (y).
          vec2 coachStreet(vec3 p, vec3 r) {
            float west = step(r.x, 0.), t = ((west > .5 ? -44. : 44.) - p.x) / (abs(r.x) < 1e-3 ? 1e-3 : r.x), z = p.z + r.z * t, y = p.y + r.y * t;
            float soft = .5 + t * .012;
            vec3 h = west > .5 ? vec3(15.5, 24., 18.5) : vec3(19., 16.5, 25.);
            vec3 on = smoothstep(vec3(12., 14., 11.) + soft, vec3(12., 14., 11.) - soft, abs(z - vec3(140., 177., 211.))) * (1. - smoothstep(h - soft, h + soft, vec3(y)));
            float front = max(on.x, max(on.y, on.z)) * step(0., t) * exp(-t * .006);
            float s = (121. - p.z) / min(r.z, -1e-3), wy = p.y + r.y * s;   // the building site's wall, across the north end
            float site = step(r.z, -1e-3) * (1. - smoothstep(4.6, 5.4, wy)) * step(0., s);
            return front > site ? vec2(front, y) : vec2(site * exp(-s * .006), wy + 6.);
          }\n`+shader.fragmentShader.replace("#include <lights_fragment_maps>",`#include <lights_fragment_maps>
          vec3 coachRay = inverseTransformDirection(reflect(-geometryViewDir, geometryNormal), viewMatrix), coachSky = vec3(0.), coachIn = vec3(0.);
          float coachEdge = pow(1. - clamp(dot(geometryNormal, geometryViewDir), 0., 1.), 5.);
          #if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular ) && defined( RE_IndirectDiffuse )
          {
            vec2 cs = coachStreet(vCoachAt, coachRay);
            // Masonry in the light there is: paler towards the roof line, floors barely told apart.
            vec3 masonry = (iblIrradiance * .16 + radiance * .10) * vec3(1.06, .97, .88) * (.72 + .022 * min(cs.y, 18.)) * (.93 + .07 * sin(cs.y * 1.85));
            masonry += vec3(1., .66, .34) * rbState.w * .09 * (1. - smoothstep(2.5, 5., cs.y)) * step(0., cs.y); // shop light after dark
            // Below the horizon: the road.
            float road = smoothstep(.03, -.06, coachRay.y);
            coachSky = mix(mix(radiance, masonry, cs.x), iblIrradiance * .07, road);
            radiance = coachSky;
            coachIn = iblIrradiance;
          }
          #endif
        `).replace("#include <opaque_fragment>",glass ? `
          {
            vec3 V = normalize(vCoachAt - cameraPosition), inside = vec3(.016, .017, .018);
            for (int k = 0; k < 9; k += 3) {
              vec3 q = vCoachAt - coachBox[k].xyz, h = coachBox[k + 1].xyz;
              if (any(greaterThan(abs(q), h + .12))) continue;
              q = clamp(q, -h + .002, h - .002);
              vec4 lay = coachBox[k + 2];
              vec3 far = (sign(V) * h - q) / (V + sign(V) * 1e-4);
              float t = min(far.x, min(far.y, far.z)); vec3 e = q + V * t; float y = e.y + coachBox[k].y;
              // The far side: panels, and daylight through the windows there. Above it the lining, below it the floor.
              vec3 trim = vec3(.20, .17, .13);
              inside = trim * .10;
              if (t < far.y) {
                float along = t == far.x ? (lay.w > .5 ? e.z : e.x) : 0., post = abs(fract(along / coachBox[k + 1].w + .5) - .5) * coachBox[k + 1].w;
                float pane = smoothstep(lay.x, lay.x + .03, y) * (1. - smoothstep(lay.y - .03, lay.y, y)) * (t == far.x ? smoothstep(.04, .07, post) : 1.);
                inside = mix(inside, vec3(.38, .36, .33), pane);
              } else inside = V.y > 0. ? trim * .32 : trim * .05;
              // Seats: a row a little way in, seen against that light.
              vec2 flat2 = lay.w > .5 ? vec2(q.x, V.x) : vec2(q.z, V.z);
              float half2 = lay.w > .5 ? h.x : h.z, row = (flat2.y > 0. ? -.42 : .42) * half2, st = (row - flat2.x) / (abs(flat2.y) < 1e-3 ? 1e-3 : flat2.y);
              if (st > 0. && st < t) {
                vec3 s = q + V * st; float sy = s.y + coachBox[k].y, a = lay.w > .5 ? s.z : s.x, c = abs(fract(a / coachBox[k + 1].w) - .5) * coachBox[k + 1].w;
// low backs with round shoulders; with a head rest on top they read as somebody sitting there
                float back = (1. - smoothstep(.27, .29, c)) * (1. - smoothstep(lay.z - .01, lay.z + .01, sy + pow(c * 3.5, 6.) * .09));
                inside = mix(inside, vec3(.022, .020, .019), back * .92);
              }
            }
            float F = .085 + .9 * coachEdge;
            // Greenish tinted glass, dust in the corners of it, and the street on top.
            float dust = .010 * (.4 + rbNoise(vCoachAt.xy * 3. + vCoachAt.z * 3.)) * (1. - .8 * rbState.x);
            outgoingLight = inside * vec3(.80, .92, .88) * coachIn * .42 * (1. - F) + dust * coachIn + coachSky * F + reflectedLight.directSpecular + totalEmissiveRadiance;
          }
          #include <opaque_fragment>
        ` : `
          outgoingLight += coachSky * (.03 + .30 * coachEdge); // the lacquer over the colour
          #include <opaque_fragment>
        `);
      };
      if (!glass) window.RoomBreachEnvironment.dressProp(THREE, material, 'coach');
    }

    function buildCar(cx, cz, ry, bodyColor) {
      const bodyMat = std({ color:bodyColor, roughness:0.24, metalness:0.35 });
      bodyMat.color.lerp(new THREE.Color(0x707579), .18);
      const glassMat = std({ color:0x0a0e12, roughness:0.05, metalness:0, emissive:new THREE.Color(0x0a1020), emissiveIntensity:0.12 });
      const { chromeMat, darkMat, tireMat, rimMat } = getSharedCarMats();
      coachFinish(bodyMat,false);
      const flip = Math.cos(ry);
      coachFinish(glassMat,true,[[new THREE.Vector4(cx - .28 * flip, 1.12, cz, 0), new THREE.Vector4(1.25, .34, .84, .86), new THREE.Vector4(.93, 1.36, 1.13, 0)]]);
      contact(cx,.04,cz,5.5,2.64,ry);
      glassMat.userData.impactSurface = "glass";
      const lightMat  = std({ color:0xcfd6da, roughness:0.05, metalness:0, emissive:new THREE.Color(0xffd9a8), emissiveIntensity:0.7 });
      const bLightMat = std({ color:0x080008, roughness:0.05, metalness:0, emissive:new THREE.Color(0xff1420), emissiveIntensity:1.1 });
      lightMat.userData.impactSurface = bLightMat.userData.impactSurface = "glass";

      const g = new THREE.Group();
      g.name = "Exterior / procedural parked car";
      g.position.set(cx, 0, cz);
      g.rotation.y = ry;
      scene.add(g);
      extWallMeshes.push(g);

      function part(geo, mat, px, py, pz, rx, rz) {
        const m = new THREE.Mesh(geo, mat);
        m.position.set(px||0, py||0, pz||0);
        if (rx) m.rotation.x = rx;
        if (rz) m.rotation.z = rz;
        m.receiveShadow = true;
        m.castShadow = mat.transparent !== true; // car bodies cast; glass doesn't
        g.add(m); return m;
      }

      const shell = carShell();
      part(shell.body.clone(), bodyMat);
      part(shell.glass.clone(), glassMat);
      part(shell.arches.clone(), darkMat);
      part(new THREE.BoxGeometry(3.5, 0.34, 1.3), darkMat, 0, 0.42, 0); // underbody, seen through the arches
      part(new THREE.BoxGeometry(0.05, 0.15, 1.0), darkMat, 2.2, 0.42, 0);
      part(new THREE.BoxGeometry(0.05, 0.10, 0.9), darkMat, -2.2, 0.36, 0);
      part(new THREE.BoxGeometry(0.03, 0.02, 1.1), chromeMat, 2.2, 0.55, 0);
      for (const side of [-1, 1]) {
        part(new THREE.BoxGeometry(1.75, 0.05, 0.05), darkMat, 0, 0.27, side * 0.9);
        part(new THREE.BoxGeometry(0.14, 0.092, 0.186), bodyMat, 0.78, 0.99, side * 0.97);
        part(new THREE.BoxGeometry(0.08, 0.068, 0.22), darkMat, 0.78, 0.956, side * 0.845);
        // Back the daytime strip even when the detailed projector kit is absent.
        const housing=part(new THREE.BoxGeometry(.113,.124,.445),darkMat,2.158,.601,side*.58);
        housing.rotation.y=side*.22;
        const lamp = part(new THREE.BoxGeometry(0.027, 0.024, 0.40), lightMat, 2.224, 0.653, side * 0.58);
        lamp.rotation.y = side * 0.22;
        part(new THREE.BoxGeometry(0.06, 0.05, 1.42 / 2), bLightMat, -2.218, 0.72, side * 0.355);
        for (const hx of [0.12, -0.78]) part(new THREE.BoxGeometry(0.15, 0.025, 0.03), chromeMat, hx, 0.80, side * 0.925);
        for (const wx of [1.32, -1.32]) {
          part(new THREE.CylinderGeometry(0.337, 0.337, 0.19, 36), tireMat, wx, 0.34, side * 0.80, Math.PI / 2);
          part(new THREE.CylinderGeometry(0.235, 0.235, 0.012, 24), darkMat, wx, 0.34, side * 0.912, Math.PI / 2);
          part(new THREE.TorusGeometry(.294,.047,8,36),tireMat,wx,.34,side*.865);
          part(new THREE.TorusGeometry(.258,.004,5,32),tireMat,wx,.34,side*.903);
          part(new THREE.TorusGeometry(0.232, 0.014, 6, 28), rimMat, wx, 0.34, side * 0.915);
          for (let k = 0; k < 5; k++) {
            const spoke = part(new THREE.BoxGeometry(0.045, 0.225, 0.018), rimMat, wx + Math.sin(k * 1.2566) * 0.115, 0.34 + Math.cos(k * 1.2566) * 0.115, side * 0.918);
            spoke.rotation.z = -k * 1.2566;
          }
        }
      }

      // Car head/tail lights: DISABLED. This is a bright daytime scene, so 7 cars ×
      // 2 real-time PointLights = 14 lights added huge per-fragment forward-lighting
      // cost across the whole outdoor arena (a top FPS sink) for effectively zero
      // visible gain under the sun. The light housings keep their emissive glow, so
      // the cars still read correctly. Flip CAR_LIGHTS_ENABLED to true for a night build.
      const CAR_LIGHTS_ENABLED = false;
      if (CAR_LIGHTS_ENABLED) {
        const carDir = new THREE.Vector3(Math.sin(ry), 0, Math.cos(ry));
        const headL = new THREE.PointLight(0xfff8e0, 60, 14, 2.0);
        headL.position.set(cx + carDir.x*2.15, 0.64, cz + carDir.z*2.15);
        scene.add(headL);
        const tailL = new THREE.PointLight(0xff0808, 40, 8, 2.0);
        tailL.position.set(cx - carDir.x*2.15, 0.64, cz - carDir.z*2.15);
        scene.add(tailL);
      }

      addCollider(cx, cz, 4.4, 2.1);

      // Per-car parts merge here; the shared-material ones are merged across all cars by
      // placeParkedCars once every car exists.
      const shared = new Set([chromeMat, darkMat, tireMat, rimMat]);
      // Glass stays one mesh per pane: transparent objects are depth-sorted per object, and a
      // merged pane set would draw in a fixed order and change how overlapping panes blend.
      mergeMeshesByMaterial(g.children.filter(c => c.isMesh && !c.material.transparent && !shared.has(c.material)), g,
        "Exterior / procedural parked car / merged");

      // Car-alarm registry: the game (three_fps_game.js) lets the player trigger a
      // 10 s alarm on any parked car (KeyE). It flashes these emissive materials in
      // sync with the two-tone — emissive-only, NO real lights (light-count invariant).
      window.__extCarAlarms = window.__extCarAlarms || [];
      window.__extCarAlarms.push({
        x: cx, z: cz, cooldownUntil: 0,
        mats: [
          { mat: lightMat,  base: lightMat.emissiveIntensity,  scale: 1 },
          { mat: bLightMat, base: bLightMat.emissiveIntensity, scale: 1 },
          { mat: glassMat,  base: glassMat.emissiveIntensity,  scale: 0.35 },
        ],
      });
    }

    // Keep the alarm lenses and damage surfaces on the original car. The trim
    // is instanced per material so all seven vehicles share the fittings.
    function fitDetails(template, groups) {
      window.RoomBreachEnvironment.dressProps(THREE, template, undefined, { Freight: "timber" });
      template.updateMatrixWorld(true);
      const matrix = new THREE.Matrix4(), scale = new THREE.Vector3();
      for (const [name, locations] of Object.entries(groups)) {
        if (!locations.length) continue;
        template.getObjectByName(name)?.traverse(part => {
          if (!part.isMesh) return;
          const batch = new THREE.InstancedMesh(part.geometry, part.material, locations.length);
          batch.name = "Exterior / " + name;
          batch.receiveShadow = true;
          batch.userData.noInstancing = true;
          locations.forEach(({ cx, cz, ry, y = 0, size = 1 }, index) => {
            matrix.makeRotationY(ry).scale(scale.setScalar(size)).setPosition(cx, y, cz).multiply(part.matrixWorld);
            batch.setMatrixAt(index, matrix);
          });
          batch.computeBoundingSphere();
          scene.add(batch);
        });
      }
    }

    async function placeParkedCars() {
      const CAR_SPOTS = [
        { cx:-28, cz:138, ry:0,         color:0x6e2420 },
        { cx:-28, cz:154, ry:0,         color:0x2a3b55 },
        { cx: 28, cz:142, ry:Math.PI,   color:0xb9bcbe, rack:true },
        { cx: 28, cz:160, ry:Math.PI,   color:0x23262a },
        { cx:-28, cz:170, ry:0,         color:0xd8d6cf, rack:true },
        { cx: 28, cz:178, ry:Math.PI,   color:0x4d5a52 },
        { cx:-28, cz:196, ry:0,         color:0x565b61 },
      ];
      for (const { cx, cz, ry, color } of CAR_SPOTS) buildCar(cx, cz, ry, color);
      const sharedMats = new Set(Object.values(getSharedCarMats()));
      const sharedParts = [];
      scene.children.forEach(c => {
        if (c.name !== "Exterior / procedural parked car") return;
        c.children.forEach(m => { if (m.isMesh && sharedMats.has(m.material)) sharedParts.push(m); });
      });
      const sharedRoot = new THREE.Group();
      sharedRoot.name = "Exterior / parked cars shared parts";
      scene.add(sharedRoot);
      extWallMeshes.push(sharedRoot);
      mergeMeshesByMaterial(sharedParts, sharedRoot, "Exterior / parked cars shared parts / merged");
      if (!window.__mobileMode && profile.tier !== "low") {
        try {
          const loader = await createExteriorGLTFLoader();
          const fleet = await loader.loadAsync("../assets/world/fleet.glb");
          fitDetails(fleet.scene, { SaloonTrim: CAR_SPOTS, CrewRack: CAR_SPOTS.filter(s => s.rack) });
        } catch (err) {
          console.warn("[Exterior] Using standard parked cars", err);
        }
      }
    }

    // ── Procedural trees ─────────────────────────────────────────────────
    function buildTrees(positions) {
      const rng = seededRandom('ext-trees-v3');
      for (const { cx, cz, h, cr } of positions) {
        const trunkH = h * 0.32;
        queueCyl(cr*0.08, cr*0.12, trunkH, cx, trunkH*0.5, cz, M.wood, 6);
        const layers = 5;
        for (let li = 0; li < layers; li++) {
          const t = li / (layers-1);
          const layerR = cr * (0.9 - t*0.55);
          const layerH = (h - trunkH) * 0.38;
          const layerY = trunkH + (h - trunkH) * (t * 0.72);
          const foliageMat = std({ color: new THREE.Color().setHSL(0.30 + rng()*0.06, 0.55+rng()*0.15, 0.16+rng()*0.06), roughness:0.95, metalness:0 });
          queueCyl(layerR*0.12, layerR, layerH, cx + (rng()-0.5)*0.3, layerY + layerH*0.5, cz + (rng()-0.5)*0.3, foliageMat, 7);
        }
        addCollider(cx, cz, cr*0.3, cr*0.3);
      }
    }

    const TREE_SPOTS = [];
    for (const side of [-1, 1]) for (const z of [135, 166, 198]) {
      TREE_SPOTS.push({ cx: side * 38.5, cz: z, h: 6.8, cr: 2.1 });
    }

    function buildPlantedAreas() {
      const soil = std({ color: 0x4e4a36, roughness: 1 });
      soil.userData.impactSurface = "dirt";
      for (const { cx, cz } of TREE_SPOTS) {
        if (furniture) placeKit("TreeBed", cx, .02, cz, cx < 0 ? 0 : Math.PI);
        else {
          queueBox(3.6, 0.20, 5.5, cx, 0.15, cz, M.concrete);
          queueBox(3.25, 0.08, 5.15, cx, 0.265, cz, soil);
        }
        addCollider(cx, cz, 3.6, 5.5);
      }
    }

    // ── The avenue ────────────────────────────────────────────────────────
    const TRACKS = [-14.5, 14.5];
    const setts = M.sidewalk.clone(); // stone setts between the rails: the paving scan, darkened by traffic
    setts.color.setHex(0x8d8984); setts.name = 'Exterior / track setts'; surfaceTileSize.set(setts, 1.6); weatherSurface(setts, false);
    function buildTramway() {
      for (const x of TRACKS) {
        queueBox(2.5, .012, EXT_Z_FAR - EXT_Z_NEAR - 2, x, .046, (EXT_Z_FAR + EXT_Z_NEAR) / 2 + 1, setts);
        for (const s of [-1, 1]) { put(M.metal, x + s * .72 - .035, .04, EXT_Z_NEAR + 2, x + s * .72 + .035, .06, EXT_Z_FAR); put(PAINT.black, x + s * .72 - .09, .04, EXT_Z_NEAR + 2, x + s * .72 - .035, .056, EXT_Z_FAR); }
        for (const z of [128, 190, 222]) mark('tram-only', x, z, 1.9, x > 0 ? 0 : Math.PI);
      }
      // Poles and wires: the avenue gets a ceiling of fine lines.
      let before = null;
      for (let z = 128; z <= EXT_Z_FAR; z += 25) {
        for (const s of [-1, 1]) {
          const x = s * 20.1;
          queueCyl(.09, .13, 8.2, x, 4.1, z, M.lampPole, 8); queueCyl(.2, .24, .5, x, .25, z, M.metalBase, 8);
          put(M.lampPole, Math.min(x, s * 13.6), 7.0, z - .04, Math.max(x, s * 13.6), 7.08, z + .04); queueBar(x, 8, z, s * 14, 7.08, z, .03, M.metalDark);
          put(M.metalDark, s * 14.5 - .05, 6.4, z - .05, s * 14.5 + .05, 7.0, z + .05);
          if (z < PLAY_Z_FAR) addCollider(x, z, .3, .3);
        }
        if (before !== null) for (const s of [-1, 1]) for (const [y, x, sag] of [[6.38, 14.5, .05], [7.9, 20.1, .7]]) {
          let pz = before, py = y;
          for (let k = 1; k <= 4; k++) { const t = k / 4, nz = before + (z - before) * t, ny = y - sag * 4 * t * (1 - t); queueBar(s * x, py, pz, s * x, ny, nz, .022, PAINT.black); pz = nz; py = ny; }
        }
        before = z;
      }
    }
    function plan(w, len, r) { // rounded rectangle seen from above
      const s = new THREE.Shape(), a = w / 2, b = len / 2;
      s.moveTo(-a + r, -b); s.lineTo(a - r, -b); s.quadraticCurveTo(a, -b, a, -b + r * 1.4); s.lineTo(a, b - r * 1.4); s.quadraticCurveTo(a, b, a - r, b); s.lineTo(-a + r, b); s.quadraticCurveTo(-a, b, -a, b - r * 1.4); s.lineTo(-a, -b + r * 1.4); s.quadraticCurveTo(-a, -b, -a + r, -b);
      return s;
    }
    const queuePlan = (shape, h, x, y, z, mat, bevel = 0) => queueGeo(new THREE.ExtrudeGeometry(shape, { depth: h, curveSegments: 6, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelOffset: -bevel, bevelSegments: 2 }), mat, x, y, z, -Math.PI / 2);
    const carGlass = std({ color: 0x10181d, roughness: .06, metalness: 0 });
    // The two trams and the cab of the broadcast truck (buildTram, buildBroadcastTruck).
    coachFinish(carGlass, true, [...[[14.5, 204], [-14.5, 268]].map(([x, z]) => [new THREE.Vector4(x, 1.85, z, 0), new THREE.Vector4(1.24, 1.05, 6.68, 1.22), new THREE.Vector4(1.70, 2.74, 1.98, 1)]),
      [new THREE.Vector4(-6.5, 1.75, 207.4, 0), new THREE.Vector4(1.18, .8, 1.05, 1.5), new THREE.Vector4(1.46, 2.32, 1.78, 1)]]);
    carGlass.name = 'Exterior / vehicle glass'; layer(carGlass, 2); carGlass.userData.impactSurface = 'glass';
    const redLamp = std({ color: 0x300406, roughness: .3, emissive: 0xff2430, emissiveIntensity: 1.2 });
    redLamp.name = 'Exterior / red lamp'; redLamp.userData.impactSurface = 'glass';

    const transit = { Tram: [], Broadcast: [] };
    async function finishTransit() {
      if (window.__mobileMode || profile.tier === "low") return;
      try {
        const loader = await createExteriorGLTFLoader();
        const kit = await loader.loadAsync("../assets/world/transit.glb");
        fitDetails(kit.scene, transit);
      } catch (err) {
        console.warn("[Exterior] Using basic transit bodies", err);
      }
    }

    function buildTram(x, z, solid) {
      transit.Tram.push({ cx: x, cz: z, ry: 0 });
      if (solid) contact(x, .04, z, 3.5, 15);
      const L = 13.4, W = 2.5, R = .8;
      queuePlan(plan(W - .1, L - .1, R), .5, x, .26, z, PAINT.black);
      queuePlan(plan(W, L, R), .95, x, .72, z, PAINT.green, .03);
      queuePlan(plan(W + .03, L + .03, R), .09, x, 1.6, z, PAINT.ochre);
      queuePlan(plan(W - .07, L - .07, R), 1.1, x, 1.68, z, carGlass);
      queuePlan(plan(W, L, R), .42, x, 2.76, z, PAINT.cream, .03);
      queuePlan(plan(W - .16, L - .3, R), .16, x, 3.17, z, PAINT.cream, .07);
      for (const s of [-1, 1]) {
        const px = x + s * W / 2;
        function panel(mat, a, b, center, half, bottom, top) {
          put(mat, px + (s > 0 ? a : -b), bottom, z + center - half,
            px + (s > 0 ? b : -a), top, z + center + half);
        }
        for (let k = -4; k <= 4; k++) panel(PAINT.cream, -.05, .012, k * 1.22, .06, 1.68, 2.78);
        for (const edge of [-5.86, 5.86]) panel(PAINT.cream, -.065, .012, edge, .055, 1.68, 2.78);
        panel(PAINT.cream, -.05, .012, 0, 5.86, 2.42, 2.47);
        for (const dz of [-3.66, 3.66]) {
          panel(PAINT.black, -.03, .022, dz, .62, .5, 2.72);
          for (const q of [-.31, .31]) {
            panel(PAINT.cream, .023, .04, dz + q, .275, .56, 2.65);
            panel(carGlass, .041, .046, dz + q, .23, 1.2, 2.59);
          }
        }
        for (const e of [-1, 1]) {
          queueGeo(new THREE.CylinderGeometry(.105, .105, .19, 16), e < 0 ? lampLens : redLamp,
            x + s * .67, 1.1, z + e * 6.716, Math.PI / 2);
        }
        for (const w of [-4.1, -2.4, 2.4, 4.1]) queueGeo(new THREE.CylinderGeometry(.33, .33, .12, 18), M.metalDark, x + s * .72, .36, z + w, 0, 0, Math.PI / 2);
      }
      for (const e of [-1, 1]) sign('dest', x, 2.98, z + e * (L / 2 + .035), 1.5, e > 0 ? 0 : Math.PI, signGlow);
      put(M.metal, x - .6, 3.36, z - 4.4, x + .6, 3.66, z - 2.2); put(M.metal, x - .5, 3.36, z + 2.6, x + .5, 3.58, z + 4.2);
      for (const s of [-.5, .5]) { queueBar(x + s, 3.5, z, x + s * .6, 4.9, z + 1.1, .045, M.metalDark); queueBar(x + s * .6, 4.9, z + 1.1, x + s * .8, 6.32, z + .1, .04, M.metalDark); }
      put(M.metalDark, x - .75, 6.3, z + .02, x + .75, 6.36, z + .2);
      if (solid) addCollider(x, z, W + .1, L + .1);
    }

    function buildBroadcastTruck(x, z) {
      transit.Broadcast.push({ cx: x, cz: z, ry: 0 });
      contact(x, .04, z, 3.6, 10.6);
      for (const s of [-1, 1]) {
        contact(x + s * .98, .04, z - 3.1, .86, 1.18);
        contact(x + s * .98, .04, z + 2.55, .86, 2.45);
      }
      // Cab at the north end, a tall control room behind it, a dish on the roof.
      const side = new THREE.Shape();
      side.moveTo(0, .5); side.lineTo(2.05, .5); side.lineTo(2.05, 1.35); side.lineTo(1.75, 2.45); side.lineTo(0, 2.55); side.lineTo(0, .5);
      const cab = new THREE.ExtrudeGeometry(side, { depth: 2.2, bevelEnabled: true, bevelSize: .06, bevelThickness: .06, bevelOffset: -.06, bevelSegments: 2 });
      queueGeo(cab, PAINT.navy, x - 1.1, 0, z - 2.1, 0, Math.PI / 2);
      queueTilt(1.95, 1.02, .04, x, 1.9, z - 4.045, carGlass, .27, 0, 0);
      for (const s of [-1, 1]) {
        const wx = x + s * 1.164;
        put(carGlass, wx - .012, 1.47, z - 3.75, wx + .012, 2.31, z - 2.39);
        put(lampLens, x + s * .8 - .16, .85, z - 4.2, x + s * .8 + .16, 1.05, z - 4.12);
        put(M.metalDark, x + s * 1.3 - .12, 1.5, z - 3.75, x + s * 1.3 + .12, 2.05, z - 3.68);
      }
      put(M.metalDark, x - 1.1, .42, z - 4.24, x + 1.1, .72, z - 4.05);
      put(PAINT.navy, x - 1.25, .85, z - 2.05, x + 1.25, 3.55, z + 4.1); put(PAINT.cream, x - 1.27, 1.25, z - 2.0, x + 1.27, 1.38, z + 4.0);
      put(M.metalBase, x - .95, .5, z - 2.2, x + .95, .85, z + 4.0);
      sign('van', x - 1.262, 2.45, z + 1, 4.4, -Math.PI / 2, signPaint); sign('van', x + 1.262, 2.45, z + 1, 4.4, Math.PI / 2, signPaint);
      for (const s of [-1, 1]) for (const w of [-3.1, 2.1, 3.0]) { queueGeo(new THREE.CylinderGeometry(.44, .44, .28, 22), PAINT.black, x + s * .98, .46, z + w, 0, 0, Math.PI / 2); queueGeo(new THREE.CylinderGeometry(.24, .24, .3, 14), M.metal, x + s * .985, .46, z + w, 0, 0, Math.PI / 2); }
      for (const s of [-1, 1]) put(redLamp, x + s * 1.0 - .1, 1.0, z + 4.1, x + s * 1.0 + .1, 1.2, z + 4.13);
      queueCyl(.1, .14, .8, x, 3.95, z + 2.4, M.metalDark, 10);
      const dish = M.white.clone(); dish.color.set(0x8f9699); dish.roughness = .75; // pressed aluminium, not a white ball
      dish.side = THREE.DoubleSide;
      queueGeo(new THREE.SphereGeometry(2.1, 32, 6, 0, Math.PI * 2, 0, .62), dish, x, 5.36, z + 4.09, -2.0, 0);
      // Feed at the dish focus, held by three stays from the rim.
      for (const dx of [-.88, .88]) queueBar(x + dx, 4.18, z + 2.75, x, 5.2, z + 3.75, .022, M.metalDark);
      queueBar(x, 5.57, z + 2.12, x, 5.2, z + 3.75, .022, M.metalDark);
      put(M.metalDark, x - .11, 5.1, z + 3.64, x + .11, 5.3, z + 3.88);
      addCollider(x, z - .05, 2.6, 8.5);
    }

    // The arena shows itself here: a lighting truss over the avenue with the live feed on it.
    function buildGantry(z) {
      const X = 21.6, Y = 9.4, S = .55, B = 1.55;
      for (const s of [-1, 1]) {
        for (const a of [-1, 1]) for (const b of [-1, 1]) put(M.metal, s * X + a * S - .05, .3, z + b * S - .05, s * X + a * S + .05, Y + 2.4, z + b * S + .05);
        for (let y = .4, k = 0; y < Y + 1; y += 1.4, k++) {
          for (const b of [-1, 1]) { const q = k % 2 ? 1 : -1; queueBar(s * X - S * q, y, z + b * S, s * X + S * q, y + 1.4, z + b * S, .045, M.metal); queueBar(s * X + b * S, y, z - S * q, s * X + b * S, y + 1.4, z + S * q, .045, M.metal); }
        }
        put(M.concrete, s * X - 1.0, 0, z - 1.0, s * X + 1.0, .5, z + 1.0); addCollider(s * X, z, 2, 2);
      }
      for (const y of [Y, Y + 1.1]) for (const b of [-1, 1]) put(M.metal, -X, y - .05, z + b * S - .05, X, y + .05, z + b * S + .05);
      for (let x = -X, k = 0; x < X - .1; x += B, k++) for (const b of [-1, 1]) queueBar(x, k % 2 ? Y + 1.1 : Y, z + b * S, x + B, k % 2 ? Y : Y + 1.1, z + b * S, .045, M.metal);
      sign('screen-live', 0, Y - .1, z - .86, 9.8, Math.PI, screenMat); put(PAINT.black, -5, Y - 2.45, z - .84, 5, Y + 2.25, z - .56);
      for (const s of [-1, 1]) { sign('screen-side', s * 11.6, Y - .1, z - .86, 3.4, Math.PI, screenMat); put(PAINT.black, s * 11.6 - 1.8, Y - 1.9, z - .84, s * 11.6 + 1.8, Y + 1.7, z - .56); }
      for (const x of [-18.5, -16.4, -8, -6.4, 6.4, 8, 16.4, 18.5]) { // lamps under the truss
        put(M.metalDark, x - .03, Y - .55, z - .03, x + .03, Y, z + .03); queueTilt(.5, .5, .55, x, Y - .75, z - .1, PAINT.black, -.6, 0, 0); queueTilt(.42, .42, .03, x, Y - .92, z - .33, lampLens, -.6, 0, 0);
      }
    }

    function buildCrossing() {
      for (const s of [-1, 1]) for (const z of [147.6, 158.4]) {
        const x = s * 20.2, n = z < 153 ? -1 : 1;
        queueCyl(.07, .1, 5.6, x, 2.8, z, M.metalDark, 8); addCollider(x, z, .3, .3);
        put(M.metalDark, Math.min(x, s * 13), 5.5, z - .05, Math.max(x, s * 13), 5.6, z + .05);
        for (const [px, py] of [[s * 13.4, 5.1], [x, 3.0]]) {
          if (furniture) {
            placeKit("Signal", px, py, z, n > 0 ? 0 : Math.PI);
            [redLamp, PAINT.ochre, PAINT.green].forEach((m, i) => queueGeo(new THREE.SphereGeometry(.29, 16, 4, 0, Math.PI * 2, 0, .42), m, px, py + .3 - i * .33, z - n * .155, n * Math.PI / 2));
            continue;
          }
          put(PAINT.black, px - .19, py - .55, z - .15, px + .19, py + .5, z + .15); put(PAINT.black, px - .32, py - .68, z - n * .02 - .02, px + .32, py + .63, z - n * .02 + .02);
          [redLamp, PAINT.ochre, PAINT.green].forEach((m, i) => { queueGeo(new THREE.CylinderGeometry(.115, .115, .04, 14), m, px, py + .3 - i * .33, z + n * .16, Math.PI / 2); put(PAINT.black, px - .14, py + .41 - i * .33, n > 0 ? z + .15 : z - .34, px + .14, py + .44 - i * .33, n > 0 ? z + .34 : z - .15); });
        }
      }
    }

    // ── Street furniture ─────────────────────────────────────────────────
    // Modelled in src/scripts/build-furniture.py. placeKit puts one piece out; flushKit merges everything into one mesh per
    // material (two for paint and metal, one for each end of the street). Without the file (phones, low end) the
    // plain shapes further down stand in: `furniture` is null and every builder asks for it.
    let furniture = null;
    const WASHING = { WashA: 0xd3d1c9, WashB: 0x8f9ea8, WashC: 0x4a5568, WashD: 0xa8aba2, WashE: 0xc9c2b2 }; // sheet, shirt, trousers, towel, shirt
    async function furnitureModels() {
      if (window.__mobileMode || profile.tier === "low") return null;
      try {
        const loader = await createExteriorGLTFLoader(), { scene: kit } = await loader.loadAsync("../assets/world/furniture.glb"), pieces = {};
        kit.updateMatrixWorld(true);
        kit.traverse(part => {
          if (!part.isMesh) return;
          // The file is packed into whole numbers: unpack once, in metres.
          const from = part.geometry, out = new THREE.BufferGeometry(), n = from.attributes.position.count;
          for (const [name, size] of [["position", 3], ["normal", 3], ["uv", 2], ["color", 3]]) {
            const a = from.attributes[name], b = new Float32Array(n * size);
            for (let i = 0; i < n; i++) for (let k = 0; k < size; k++) b[i * size + k] = a.getComponent(i, k);
            out.setAttribute(name, new THREE.BufferAttribute(b, size));
          }
          out.setIndex(new THREE.BufferAttribute(new Uint32Array(from.index.array), 1));
          out.applyMatrix4(part.matrixWorld);
          const [, piece, material] = /([A-Za-z]+)_([A-Za-z]+)$/.exec(part.name);
          if (material === "Cloth") { // the shade baked into so few points came out as square stains
            const c = new THREE.Color(WASHING[piece] ?? 0xc9c5ba);
            for (let i = 0; i < n; i++) out.attributes.color.setXYZ(i, c.r, c.g, c.b);
          }
          (pieces[piece] ||= []).push([material, out]);
        });
        return pieces;
      } catch (err) {
        console.warn("[Exterior] Using basic street furniture", err);
        return null;
      }
    }
    // Washing on a line: folds that hang from the pegs, creases, a hem, and daylight coming through the cotton.
    function cottonSurface(material) {
      if (renderer.isWebGPURenderer) return;
      material.customProgramCacheKey = () => "alley-cotton";
      material.onBeforeCompile = shader => {
        ARENA.use(shader); ARENA.useNoise(THREE, shader);
        shader.vertexShader = "varying vec3 vCottonAt;\n" + shader.vertexShader.replace("#include <worldpos_vertex>", "#include <worldpos_vertex>\n vCottonAt = (modelMatrix * vec4(transformed, 1.)).xyz;");
        shader.fragmentShader = `varying vec3 vCottonAt; ${ARENA.lines} ${ARENA.noise}
          float cottonFold(vec2 p) { // height of the cloth, in metres
            float sway = rbNoise(p * vec2(1.6, 1.1)) * .22;
            float hang = rbNoise(vec2((p.x + sway) * 7.5, p.y * .55)), fine = rbNoise(vec2((p.x + sway * .6) * 19., p.y * 1.3 + 7.));
            return hang * .034 + fine * .009 + rbNoise(p * vec2(4.1, 4.7) + 21.) * .006;
          }\n` + shader.fragmentShader.replace("#include <color_fragment>", `#include <color_fragment>
          vec2 cottonP = vec2(vCottonAt.z + vCottonAt.x * 1.7, vCottonAt.y);
          float cottonH = cottonFold(cottonP);
          diffuseColor.rgb *= .80 + .24 * smoothstep(.008, .036, cottonH);
          diffuseColor.rgb *= 1. - .05 * rbNoise(cottonP * vec2(1.7, 1.3) + 40.);
          `).replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
          {
            float e = .012; vec2 slope = vec2(cottonFold(cottonP + vec2(e, 0.)) - cottonH, cottonFold(cottonP + vec2(0., e)) - cottonH) / e;
            normal = normalize(normal - mat3(viewMatrix) * vec3(0., slope.y, slope.x) * .8 * min(1., 14. / length(vViewPosition)));
          }`).replace("#include <lights_fragment_end>", `#include <lights_fragment_end>
          #if NUM_DIR_LIGHTS > 0
            reflectedLight.directDiffuse += diffuseColor.rgb * directionalLights[0].color * max(-dot(normal, directionalLights[0].direction), 0.) * .16;
          #endif
          reflectedLight.indirectDiffuse *= 1.7; // and the sky, from the other side`);
      };
    }
    const kitSurfaces = {}, kitParts = new Map();
    function kitSurface(name) {
      if (kitSurfaces[name]) return kitSurfaces[name];
      if (name === "Lamp") return lampLens;
      if (name === "Red") return redLamp;
      if (name === "Glass") return carGlass;
      const [roughness, metalness, hit, finish] = { Enamel: [.6, .1, "metal", "enamel"], Alloy: [.42, .55, "metal", "alloy"], Rubber: [.78, 0, "rubber", "coach"], Bag: [.36, 0, "rubber", "coach"],
        Timber: [.9, 0, "wood"], Stone: [.92, 0, "concrete"], Soil: [1, 0, "dirt"], Clay: [.85, 0, "concrete"], Cloth: [1, 0, "rubber"] }[name];
      const m = std({ roughness, metalness, vertexColors: true }), scan = { Timber: "wood", Stone: "slab", Soil: "asphalt", Clay: "concrete" }[name];
      if (scan) { photo(THREE, renderer, m, scan); m.color.setScalar({ Timber: 2.6, Stone: 1.9, Soil: 3.2, Clay: 2.2 }[name]); }
      m.name = `Exterior / furniture ${name}`; m.userData.impactSurface = hit;
      if (name === "Timber") m.color.multiply(new THREE.Color(.86, 1.05, 1.16)); // years outside take the red out
      if (finish) window.RoomBreachEnvironment.dressProp(THREE, m, finish);
      if (name === "Cloth") cottonSurface(m);
      return kitSurfaces[name] = m;
    }
    function placeKit(piece, x, y, z, ry = 0, size = 1) {
      const half = z < 178 ? 0 : 1;
      _m4.makeRotationY(ry).scale(new THREE.Vector3(size, size, size)).setPosition(x, y, z);
      for (const [name, geo] of furniture[piece]) {
        const material = kitSurface(name), key = material.uuid + (/Enamel|Alloy/.test(name) ? half : 0);
        if (!material.vertexColors) { // lenses and glass join what the street already has of them
          const plain = geo.clone().applyMatrix4(_m4);
          plain.deleteAttribute("color"); copyUvToUv2(plain); bucket(material).push(plain);
          continue;
        }
        if (!kitParts.has(key)) kitParts.set(key, { material, geos: [] });
        kitParts.get(key).geos.push(geo.clone().applyMatrix4(_m4));
      }
    }
    function flushKit() {
      for (const { material, geos } of kitParts.values()) {
        const mesh = new THREE.Mesh(mergeGeometries(geos), material);
        mesh.name = "Exterior / furniture"; mesh.castShadow = mesh.receiveShadow = true;
        mesh.userData.hidesLittle = true; // too thin to be worth drawing in the depth-first pass as well
        scene.add(mesh); extWallMeshes.push(mesh);
        for (const g of geos) g.dispose();
      }
      kitParts.clear();
    }

    // Works, crates, bins, a cafe: each has a collider if you could walk into it.
    const fittings = { Freight: [], Refuse: [], Barricade: [], Post: [], Garden: [] };
    async function finishStreet() {
      if (window.__mobileMode || profile.tier === "low") return;
      try {
        const loader = await createExteriorGLTFLoader();
        const kit = await loader.loadAsync("../assets/world/street.glb");
        const { Freight, Refuse, Barricade, Post } = fittings;
        kit.scene.traverse(o => { if (o.material) layer(o.material, 4); }); // drawn over the plain props they dress
        fitDetails(kit.scene, { Freight, Refuse, Barricade, Post });
      } catch (err) {
        console.warn("[Exterior] Using basic street furniture", err);
      }
    }
    // One cutout spray, curved blades and flowers. Mipmaps thin the outer
    // leaves at distance. The inner stems stay dense down to the soil.
    function plantBeds() {
      const rand = seededRandom("quay-salvia");
      const cv = document.createElement("canvas");
      cv.width = cv.height = 512;
      const ctx = cv.getContext("2d");
      function blade(x, y, a, len, width, v) {
        ctx.save(); ctx.translate(x,y); ctx.rotate(a);
        ctx.fillStyle = "rgb(" + [v*.69,v,v*.36].map(Math.floor).join(",") + ")";
        ctx.beginPath(); ctx.moveTo(0,0);
        ctx.bezierCurveTo(-width,-len*.2,-width*.56,-len*.84,4,-len);
        ctx.bezierCurveTo(width*.65,-len*.66,width,-len*.12,0,0);
        ctx.fill();
        ctx.fillStyle = "rgba(238,238,161,.21)";
        ctx.beginPath(); ctx.moveTo(0,0); ctx.lineTo(4,-len);
        ctx.quadraticCurveTo(width,-len*.4,0,0); ctx.fill();
        ctx.restore();
      }
      for (let i=0; i<18; i++) {
        const x = 63+rand()*385, y=34+rand()*235, start=220+rand()*72;
        ctx.lineWidth=4; ctx.strokeStyle="#696238"; ctx.beginPath();
        ctx.moveTo(start,512); ctx.quadraticCurveTo(start,y+90,x,y); ctx.stroke();
        for (let j=0;j<16;j++) {
          const t=j/17, u=1-t;
          blade(start+(x-start)*u*u, y*u*u+2*t*u*(y+90)+512*t*t,
            (x-256)*.002+(j%2?1:-1)*(.45+rand()*.94),28+rand()*43,9+rand()*9,72+rand()*92+38*u);
        }
        if(i%5===0) for(let j=0;j<14;j++){
          ctx.fillStyle=j%3?"#c1a4d9":"#8a6ca8";
          ctx.beginPath();ctx.arc(x+rand()*13-6,y-j*2.2,2+rand()*3,0,Math.PI*2);ctx.fill();
        }
      }
      const map=new THREE.CanvasTexture(cv);
      map.colorSpace=THREE.SRGBColorSpace;
      const shrub=std({map,side:THREE.DoubleSide,alphaTest:.39,roughness:.95});
      // Orient light response to the whole hedge. Individual two-sided
      // cards otherwise alternate almost black and yellow in direct sun.
      shrub.customProgramCacheKey=()=>"hedge-light-v1";
      shrub.onBeforeCompile=shader=>{
        shader.fragmentShader=shader.fragmentShader.replace("#include <normal_fragment_begin>",`
          #include <normal_fragment_begin>
          normal=normalize(mat3(viewMatrix)*vec3(0.,1.,0.) + normal*.23);
          diffuseColor.rgb*=.29+.63*vMapUv.y;
        `);
      };
      shrub.name="Exterior / flowering hedge";
      const soil=std({color:0xab8768,roughness:1});
      photo(THREE,renderer,soil,'asphalt');
      surfaceTileSize.set(soil,.64);
      for(const {cx,cz} of fittings.Garden){
        put(soil,cx-1.55,.57,cz-.51,cx+1.55,.649,cz+.51);
        for(const side of [-1,1]){
          put(M.stone,cx-1.7,.605,cz+side*.58-.07,cx+1.7,.707,cz+side*.58+.07);
          put(M.stone,cx+side*1.62-.08,.605,cz-.51,cx+side*1.62+.08,.707,cz+.51);
        }
        const rows = window.__mobileMode ? 2 : 5;
        for(let i=0;i<12;i++) for(let k=0;k<rows;k++){
          const h=.38+rand()*.49, x=cx-1.39+i*.251+rand()*.09;
          const z=cz-.41+.82*k/(rows-1)+rand()*.07;
          const frond=new THREE.PlaneGeometry(.58+rand()*.29,h,2,2);
          // Bow the spray towards the light and soften the normals at joins.
          const v=frond.attributes.position, n=frond.attributes.normal;
          for(let j=0;j<v.count;j++){
            v.setZ(j,.17*(v.getY(j)/h+.5)**2-.34*v.getX(j)**2);
            n.setXYZ(j,v.getX(j)*.45,.84,.54);
          }
          queueGeo(frond,shrub,x,.55+h*.5,z,(rand()-.5)*.53,rand()*Math.PI*2,(rand()-.5)*.64);
        }
      }
    }

    // A single batch of soft occlusion footprints supplements the moving sun.
    const footprints = [];
    function contact(x,y,z,w,d,angle=0) {
      const g=new THREE.PlaneGeometry(w,d);
      g.rotateX(-Math.PI/2); g.rotateY(angle); g.translate(x,y+.002,z);
      footprints.push(g);
    }
    function finishContacts(){
      const cv=document.createElement("canvas");cv.width=cv.height=128;
      const ctx=cv.getContext("2d"), data=ctx.createImageData(128,128);
      for(let i=0;i<16384;i++){
        const x=Math.abs((i%128-63.5)/64),z=Math.abs(((i>>7)-63.5)/64);
        const r=Math.pow(x**4+z**4,.25), t=Math.max(0,Math.min(1,(1-r)*2.1));
        data.data[i*4+3]=Math.round(192*t*t*(3-2*t));
      }
      ctx.putImageData(data,0,0);
      const mesh=new THREE.Mesh(mergeGeometries(footprints),new THREE.MeshBasicMaterial({
        map:new THREE.CanvasTexture(cv),transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1
      }));
      mesh.name="Exterior / pavement occlusion";
      mesh.raycast=()=>{};
      scene.add(mesh);
    }

    async function districtModels() {
      if (window.__mobileMode || profile.tier === "low") return null;
      try {
        const loader = await createExteriorGLTFLoader();
        const { scene: kit } = await loader.loadAsync("../assets/world/district.glb");
        if (["Flight", "Spool", "Shelter", "Bistro", "Market", "Lime", "Tomato", "Lemon"].every(name => kit.getObjectByName(name))) return window.RoomBreachEnvironment.dressProps(THREE, kit, /^(Lime|Tomato|Lemon)$/, { Market: "timber", Bistro: "timber", Flight: "laminate", Spool: "timber" });
      } catch (err) {
        console.warn("[Exterior] Using basic district props", err);
      }
      return null;
    }

    function buildStreetLife(kit) {
      const pieces = { Flight: [], Spool: [], Shelter: [], Bistro: [], Market: [], Lime: [], Tomato: [], Lemon: [] };
      const rng = seededRandom('street-life');
      const crate = (x, y, z, s, mat = M.wood, ry = 0) => { fittings.Freight.push({ cx:x, y, cz:z, ry, size:s }); queueBox(s, s * .8, s, x, y + s * .4, z, mat, ry); };
      const barrier = (x, z, ry = 0) => { contact(x,.04,z,2.48,.93,ry); fittings.Barricade.push({ cx:x, cz:z, ry }); const c = Math.cos(ry), s = -Math.sin(ry); for (const [y, m] of [[.95, M.white], [.62, PAINT.rust]]) queueBox(2, .22, .05, x, y, z, m, ry); for (const k of [-.85, .85]) { queueBox(.07, 1.05, .07, x + c * k, .55, z + s * k, M.metalDark, ry); queueBox(.1, .06, .6, x + c * k, .08, z + s * k, M.metalDark, ry); } if (furniture) placeKit("Beacon", x + c * .85, 1.09, z + s * .85, ry); else put(redLamp, x + c * .85 - .07, 1.08, z + s * .85 - .07, x + c * .85 + .07, 1.24, z + s * .85 + .07); };
      const bin = (x, z, mat, ry = 0) => { // four-wheeled street bin
        contact(x,0,z,2.62,1.77,ry);
        fittings.Refuse.push({ cx:x, cz:z, ry });
        const g = new THREE.CylinderGeometry(1.0, .82, 1.05, 4, 1); g.rotateY(Math.PI / 4); g.scale(1.35, 1, .82); queueGeo(g, mat, x, .72, z, 0, ry);
        queueTilt(1.98, .08, 1.24, x, 1.28, z, PAINT.black, 0, ry, 0); const c = Math.abs(Math.cos(ry)) > .5; addCollider(x, z, c ? 2 : 1.3, c ? 1.3 : 2);
      };
      const plastic = std({color:0x282a2c,roughness:.48});
      const bags = (x, z, n) => {
        for (let i=0;i<n;i++) {
          const radius=.3+rng()*.14, px=x+(rng()-.5)*.9, pz=z+(rng()-.5)*.9, yaw=rng()*6, half=radius*.85;
          // Low things go in the list that knows heights: you can jump on them, and shots pass over.
          scene.userData.propColliders?.push({ minX: px-half, maxX: px+half, minZ: pz-half, maxZ: pz+half, minY: 0, maxY: .62 });
          if (furniture) { placeKit(i % 2 ? "BagA" : "BagB", px, 0, pz, yaw, radius * 2.9); contact(px, 0, pz, radius * 2.7, radius * 2.7); continue; }
          const bag=new THREE.SphereGeometry(radius,14,10);
          const v=bag.attributes.position;
          for(let j=0;j<v.count;j++){
            const h=v.getY(j)/radius, a=Math.atan2(v.getX(j),v.getZ(j));
            const fold=1+.065*Math.cos(8*a+h*1.7)+.04*Math.sin(5*a-h*3);
            const pinch=fold*(1-.58*Math.max(0,h));
            v.setXYZ(j,v.getX(j)*pinch,Math.max(-.27,h*.31),v.getZ(j)*pinch);
          }
          bag.computeVertexNormals();
          queueGeo(bag,plastic,px,.27,pz,0,yaw);
          queueCyl(.074,.032,.09,px,.602,pz,plastic,7);
          contact(px,0,pz,radius*2.7,radius*2.7);
        }
      };

      // Road works on the west lane: an open trench, spoil, pipes, a ring of barriers.
      // Dug clay and gravel. In plain black paint the bottom shone like a table top.
      const dug = M.ground.clone(); dug.color.setHex(0x4c4034); dug.roughness = 1; dug.roughnessMap = dug.metalnessMap = null; dug.polygonOffset = false; dug.name = "Exterior / dug earth"; dug.userData.impactSurface = "dirt"; weatherSurface(dug, true);
      put(dug, -8.4, .04, 134.4, -5.6, .056, 141.6);
      for (const [x0, z0, x1, z1] of [[-8.5, 134.3, -8.4, 141.7], [-5.6, 134.3, -5.5, 141.7], [-8.5, 134.2, -5.5, 134.3], [-8.5, 141.7, -5.5, 141.8]]) put(M.wood, x0, .04, z0, x1, .24, z1);
      { const g = new THREE.ConeGeometry(1.5, 1.05, 11, 3), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) * (1 + .22 * Math.sin(i * 2.7)), p.getY(i), p.getZ(i) * (1 + .22 * Math.cos(i * 1.9))); g.computeVertexNormals(); queueGeo(g, M.ground, -3.7, .55, 139.4); }
      if (furniture) for (let i = 0; i < 5; i++) placeKit("Pipe", -4.2 + (i % 3) * .41 + (i > 2 ? .205 : 0), i > 2 ? .6 : .25, 135.6 + (i % 2) * .12, i % 2 ? Math.PI : 0);
      else for (let i = 0; i < 5; i++) queueGeo(new THREE.CylinderGeometry(.16, .16, 3.4, 12, 1, true), PAINT.rust, -3.9 + (i % 3) * .33 + (i > 2 ? .17 : 0), i > 2 ? .5 : .2, 135.6, Math.PI / 2);
      for (const z of [133.4, 142.6]) for (const x of [-8.2, -5.9, -3.6]) barrier(x, z);
      for (const x of [-9.3, -2.2]) for (const z of [135, 138, 141]) barrier(x, z, Math.PI / 2);
      addCollider(-5.75, 138, 7.3, 9.4);

      // Dirt caught against the timber edges and the repeated steel feet.
      const rubble=seededRandom("trench backfill");
      for(let i=0;i<94;i++){
        const a=rubble()*Math.PI*2,d=.85+rubble()*1.24,r=.035+rubble()**3*.19;
        const rock=new THREE.DodecahedronGeometry(r,0);
        rock.scale(1,.55,.84);
        queueGeo(rock,i%3?M.concrete:M.ground,-3.7+d*Math.sin(a),.04+r*.3,139.4+d*Math.cos(a),.18,a);
      }
      for(const {cx,cz,ry} of fittings.Barricade){
        for(let i=0;i<13;i++){
          const x=rubble()*2.4-1.2,z=rubble()*.94-.47;
          const d=.018+.067*rubble();
          const pebble=new THREE.IcosahedronGeometry(d,0);
          pebble.scale(1,.46,.69);
          queueGeo(pebble,i%3?M.ground:M.stone,cx+x*Math.cos(ry)+z*Math.sin(ry),.04+d*.14,cz+z*Math.cos(ry)-x*Math.sin(ry),0,rubble()*6);
        }
      }
      // Kit for the broadcast: cases, cable drums, cables run to the truss.
      buildBroadcastTruck(-6.5, 210.5);
      const laminate = std({ color: 0x24344a, roughness: .5 }); // the cases' plywood has a plastic skin
      laminate.name = "Exterior / flight case laminate"; laminate.userData.impactSurface = "wood"; layer(laminate, 1);
      window.RoomBreachEnvironment.dressProp(THREE, laminate, "laminate");
      for (const [cx, cz, size, y] of [[-2.9,212.6,1.1,.11], [-1.7,212.7,1.1,.11], [-2.9,214,.9,.1], [-2.3,212.6,.85,1.06]]) {
        if (kit) {
          pieces.Flight.push({cx, cz, size, y, ry:0});
          queueBox(size, size*.8, size, cx, y+size*.4, cz, laminate, 0);
          for (const s of [-1,1]) sign('kit-4', cx, y+.445*size, cz+s*.506*size, .24*size, s>0 ? 0 : Math.PI);
        } else crate(cx, y < 1 ? .05 : .93, cz, size, PAINT.black);
        if (y < 1) {
          contact(cx,.04,cz,size*1.7,size*1.7);
          addCollider(cx,cz,size,size);
        }
      }
      for (const [x, z] of [[2.6, 213.6], [4.5, 212.8]]) {
        for (const s of [-1, 1]) {
          queueGeo(new THREE.CylinderGeometry(.75,.75,.08,32), M.wood, x+s*.45,.8,z,0,0,Math.PI/2);
          if (kit) sign('kit-5', x+s*.501,1.35,z,.38,s*Math.PI/2);
        }
        if (kit) pieces.Spool.push({cx:x,cz:z,ry:0});
        else queueGeo(new THREE.CylinderGeometry(.42,.42,.84,14),PAINT.black,x,.8,z,0,0,Math.PI/2);
        contact(x,.04,z,1.85,1.64);
        addCollider(x,z,1.1,1.5);
      }
      // Slack at the reel and truck connectors, straight runs to the gantry feet.
      const cable = points => {
        const path = new THREE.CatmullRomCurve3(points.map(([x,z,h=.061]) => new THREE.Vector3(x,h,z)));
        // Clamp the spline's vertical overshoot where the leads meet the road.
        const tube = new THREE.TubeGeometry(path, points.length*9, .019, 6, false);
        const pos = tube.attributes.position;
        for (let i=0; i<pos.count; i+=7) {
          const lift = Math.max(0, .061 - (pos.getY(i) + pos.getY(i+3))*.5);
          for (let k=i; k<i+7; k++) pos.setY(k, pos.getY(k)+lift);
        }
        queueGeo(tube, PAINT.black, 0,0,0);
      };
      cable([[-5.23,211.75,1.03],[-5.02,212,.62],[-4.98,213.1,.15],[-4.67,213.45],[-4.23,215.2],[-3.79,215.66],
        [-2.08,215.58],[-.19,216.21],[4.8,216.5],[12.6,216.72],[20.7,216.9]]);
      cable([[-5.23,211.93,1.03],[-4.99,212.3,.56],[-4.92,213.47,.12],[-4.8,214],[-5.47,215.19],[-8,215.96],[-20.7,216.6]]);
      cable([[2.65,214.13,.71],[2.67,214.24,.26],[2.58,214.53,.092],[2,214.81],[1.7,215.21],
        [2.12,215.51],[2.65,215.25],[2.35,214.9,.11],[1.61,214.98],[.8,215.32],[-1.34,214.99],[-2.12,214.51],[-2.27,214.29,.072],[-2.45,214.22,.31]]);
      cable([[4.48,213.34,.64],[4.53,213.49,.14],[4.94,213.81],[5.61,214.68],[5.93,216.49],[10,216.59],[20.65,216.76]]);
      for (const [x, z] of [[-1.24,215.86],[.48,216.29],[6.13,216.55]]) {
        queueBox(.43,.058,1.12,x,.071,z,PAINT.black,0);
        for (const dz of [-.38,-.15,.08,.31]) queueBox(.38,.017,.11,x,.104,z+dz,PAINT.ochre,0);
      }

      // Tram stop.
      put(PAINT.ochre, 16.3, .04, 194, 16.7, .06, 214);
      for (const z of [201, 206]) { put(M.metalDark, 18.3, 0, z - .06, 18.42, 2.6, z + .06); put(M.metalDark, 17, 2.5, z - .05, 18.4, 2.6, z + .05); }
      put(PAINT.navy, 16.8, 2.6, 200.6, 18.7, 2.72, 206.4); put(M.glass, 18.34, .5, 201.1, 18.38, 2.3, 205.9); put(M.wood, 17.75, .5, 201.6, 18.2, .58, 205.4);
      for (const z of [202, 205]) put(M.metalDark, 17.9, 0, z - .05, 18.05, .5, z + .05);
      sign('stop', 18.32, 1.5, 200.2, .9, -Math.PI / 2); put(M.metalDark, 18.33, .1, 199.7, 18.4, 2.3, 200.7); addCollider(18.1, 203.2, .8, 7.2);

      if (kit) {
        pieces.Shelter.push({cx:17.75,cz:203.5,ry:0});
        sign('kit-3',16.743,2.665,203.5,1.46,-Math.PI/2,signGlow);
        put(PAINT.green,18.28,.63,205.12,18.32,2.21,206.18);
        sign('poster-tram',18.269,1.425,205.65,1,-Math.PI/2);
        sign('poster-live',18.397,1.425,205.65,1,Math.PI/2);
      }
      contact(17.96,.04,203.5,1.21,5.1);
      contact(18.34,.04,200.2,.73,1.57);

      // Market stall, cafe tables, hardware on the pavement.
      for (const [stall, z] of [131.2, 133, 134.8].entries()) {
        contact(-42.4,.122,z,1.7,2.21);
        if (kit) {
          pieces.Market.push({cx:-42.4,cz:z,ry:0});
          const types = ["Lime", "Tomato", "Lemon"];
          for (let row=0; row<2; row++) for (let j=0; j<3; j++) {
            const kind = (j + stall + row) % 3;
            const cx = -42.16 - row*.48, cz = z-.5+j*.5, y = .62+row*.175;
            pieces[types[kind]].push({cx, cz, y, ry:0});
            sign('kit-'+kind, cx+.249, y+.089, cz, .302, Math.PI/2);
          }
          // Preserve the seeded layout of the remaining pavement decorations.
          for (let i=0;i<60;i++) rng();
          continue;
        }
        put(M.wood, -42.9, .5, z - .75, -41.9, .62, z + .75); for (const k of [-.6, .6]) put(M.wood, -42.8, .1, z + k - .05, -42, .5, z + k + .05); for (let i = 0; i < 2; i++) for (let j = 0; j < 3; j++) { const m = [PAINT.rust, PAINT.ochre, PAINT.green][(i + j) % 3], cx = -42.65 + i * .48, cz = z - .5 + j * .5; put(M.wood, cx - .22, .62, cz - .22, cx + .22, .74, cz + .22); for (let k = 0; k < 5; k++) queueGeo(new THREE.IcosahedronGeometry(.085, 0), m, cx + (rng() - .5) * .28, .79, cz + (rng() - .5) * .28); }
      }
      addCollider(-42.4, 133, 1.1, 5.2);
      for (const z of [204, 206.6, 212, 214.4]) {
        const x = -41.2;
        contact(x,.122,z,1.18,2.53);
        if (kit) pieces.Bistro.push({cx:x,cz:z,ry:z===204 ? -.125 : z===212 ? .14 : Math.PI});
        else {
          queueCyl(.38, .38, .04, x, .84, z, PAINT.cream, 16); queueCyl(.035, .035, .72, x, .48, z, M.metalDark, 6); queueCyl(.24, .24, .03, x, .14, z, M.metalDark, 12); for (const s of [-1, 1]) { put(PAINT.rust, x - .2, .52, z + s * .68 - .2, x + .2, .57, z + s * .68 + .2); put(PAINT.rust, x - .2, .57, z + s * .87 - .02, x + .2, 1.0, z + s * .87 + .02); for (const a of [-.16, .16]) for (const b of [-.16, .16]) put(M.metalDark, x + a - .012, .12, z + s * .68 + b - .012, x + a + .012, .52, z + s * .68 + b + .012); }
        }
        addCollider(x,z,.8,1.9);
      }
      if (kit) fitDetails(kit, pieces);
      if (furniture) placeKit("Lumber", 43.05, .12, 184, -Math.PI / 2);
      else for (let i = 0; i < 6; i++) queueTilt(.05, 2.1, .16, 42.95, 1.12, 184 + i * .26, M.wood, 0, 0, -.16);
      for (const z of [186.6, 187.5]) { if (furniture) placeKit("Bucket", 42.4, .12, z, z); else queueCyl(.27, .22, .5, 42.4, .37, z, M.metal, 14); }
      addCollider(42.6, 185.8, .9, 4.4);

      // Kerbside: post box, news boxes, meters, bollards, planters.
      for (const s of [-1, 1]) {
        fittings.Post.push({ cx:s * 33.5, cz:146, ry:-s * Math.PI / 2 });
        queueCyl(.26, .28, 1.3, s * 33.5, .8, 146, PAINT.rust, 16); queueCyl(.05, .3, .16, s * 33.5, 1.53, 146, PAINT.rust, 16); addCollider(s * 33.5, 146, .6, .6);
        for (const [i, m] of [PAINT.navy, PAINT.ochre, PAINT.green].entries()) { const z = 161.5 + i * .62; if (furniture) { placeKit(["NewsA", "NewsB", "NewsC"][i], s * 33.6, .12, z, s * Math.PI / 2 + (i - 1) * .04); continue; } put(m, s * 33.6 - .25, .4, z - .25, s * 33.6 + .25, 1.25, z + .25); put(M.winOff, s * 33.6 - .26, .8, z - .18, s * 33.6 + .26, 1.18, z + .18); put(M.metalDark, s * 33.6 - .2, .12, z - .2, s * 33.6 + .2, .4, z + .2); }
        addCollider(s * 33.6, 162.1, .6, 1.8);
        for (let z = 132; z <= 208; z += 8) { if (furniture) { placeKit("Meter", s * 32.6, .12, z, s * Math.PI / 2); continue; } put(M.metalDark, s * 32.6 - .03, .12, z - .03, s * 32.6 + .03, 1.2, z + .03); queueGeo(new THREE.CapsuleGeometry(.1, .16, 3, 8), M.metal, s * 32.6, 1.32, z); }
        for (let z = 162; z <= 188; z += 3.7) { if (furniture) { placeKit("Bollard", s * 12.4, .05, z, z); continue; } queueCyl(.11, .13, .8, s * 12.4, .45, z, M.metalBase, 10); queueCyl(.115, .115, .06, s * 12.4, .72, z, M.white, 10); }
        for (const z of [163.5, 186.5]) {
          const x=s*8;
          fittings.Garden.push({cx:x,cz:z,ry:0});
          put(M.concrete,x-1.6,.06,z-.55,x+1.6,.62,z+.55);
          contact(x,.06,z,4.38,1.92);
          addCollider(x,z,3.4,1.3);
          // Preserve seeded placement of the neighbouring alley props.
          for(let n=0;n<45;n++) rng();
        }
        // Alleys between the fronts: bins, pallets, washing overhead.
        for (const [z0, z1] of [[152, 163], [191, 200]]) {
          bin(s * 49, z0 + 1.1, s > 0 ? PAINT.green : PAINT.navy); bin(s * 52, z0 + 1.1, PAINT.rust); bags(s * 54.4, z0 + 1, 5); bags(s * 47, z0 + .9, 3);
          if (furniture) for (let i = 0; i < 5; i++) placeKit("Pallet", s * 61 + Math.sin(i * 7 + z0) * .03, .02 + i * .147, z1 - 1.2 + Math.cos(i * 5) * .03, Math.sin(i * 3 + s) * .05);
          else for (let i = 0; i < 5; i++) for (let k = 0; k < 5; k++) put(M.wood, s * 61 - .6, .05 + i * .15, z1 - 1.8 + k * .26, s * 61 + .6, .14 + i * .15, z1 - 1.66 + k * .26);
          addCollider(s * 61, z1 - 1.2, 1.3, 1.3); crate(s * 58.6, .02, z1 - 1, .9); crate(s * 58.5, .74, z1 - 1, .7, M.wood, .3); addCollider(s * 58.6, z1 - 1, 1, 1);
          for (const [x, y] of [[47, 8.4], [51, 11.2], [57, 9.6]]) {
            queueBar(s * x, y, z0, s * x, y - .1, z1, .02, PAINT.black);
            for (let z = z0 + .9; z < z1 - 1; z += .75 + rng() * .5) { const w = .45 + rng() * .3, h = .6 + rng() * .8; if (furniture) { placeKit(["WashA", "WashB", "WashE", "WashC", "WashD"][Math.floor(rng() * 5)], s * x, y - .09, z + w / 2, s > 0 ? 0 : Math.PI); continue; } put([PAINT.cream, M.white, PAINT.rust, PAINT.navy, PAINT.ochre][Math.floor(rng() * 5)], s * x - .012, y - .08 - h, z, s * x + .012, y - .06, z + w); }
          }
          mark('litter', s * 50, z0 + 4, 3, 1); mark('oil', s * 56, z0 + 5, 3.6, 2);
        }
      }
      // Wear on the road: words, arrows, drips under the parked cars, what the wind leaves.
      for (const [x, ry] of [[-8.6, Math.PI], [8.6, 0]]) { mark('slow', x, ry ? 128.5 : 162.5, 3, ry); mark('arrow', x, ry ? 146 : 170, 1, ry); mark('arrow', x, 203, 1, ry); }
      for (const [x, z] of [[-28, 138], [-28, 154], [28, 142], [28, 160], [-28, 170], [28, 178], [-28, 196], [24, 188], [-23, 184]]) mark('oil', x, z, 2.6 + rng() * 1.6, rng() * 6);
      for (let i = 0; i < 14; i++) mark(i % 3 ? 'leaves' : 'litter', (i % 2 ? 1 : -1) * (30 + rng() * 1.2), 128 + i * 6.6, 1.8 + rng() * 1.4, rng() * 6);
      for (const { cx, cz } of TREE_SPOTS) mark('leaves', cx - Math.sign(cx) * 2.6, cz + 1, 3.4, rng() * 6, .125);
    }

    // ── GLTF loaders ─────────────────────────────────────────────────────
    // The built page has no importmap, so a bare "three/examples/..." import from this classic
    // script fails there. three_fps_game.ts publishes its configured loader (MeshoptDecoder set;
    // assets/ GLBs are meshopt-compressed) as window.__rbCreateGLTFLoader; the dynamic import is
    // only the path for pages without it.
    async function createExteriorGLTFLoader() {
      if (typeof window.__rbCreateGLTFLoader === "function") return window.__rbCreateGLTFLoader();
      const { GLTFLoader } = await import("three/examples/jsm/loaders/GLTFLoader.js");
      const { MeshoptDecoder } = await import("three/examples/jsm/libs/meshopt_decoder.module.js");
      const loader = new GLTFLoader();
      loader.setMeshoptDecoder(MeshoptDecoder);
      return loader;
    }

    // Geometry uuids of the car/tree GLB templates. The game's collapseStaticDrawCalls turns the
    // shared-material clones of these into InstancedMeshes that are never frustum-culled; the game
    // reads this set afterwards (cullExteriorInstancedGroups) to give just those batches a bounding
    // sphere over all their instances.
    window.__extCullGeometries = window.__extCullGeometries || new Set();
    const markCullable = root => root.traverse(o => { if (o.isMesh) window.__extCullGeometries.add(o.geometry.uuid); });

    async function loadAndPlaceCars() {
      try {
        const loader = await createExteriorGLTFLoader();
        const gltf = await new Promise((res, rej) => loader.load(
          "../assets/models/ferrari.glb",
          res, undefined, rej
        ));
        const templateScene = gltf.scene;
        markCullable(templateScene);
        const box = new THREE.Box3().setFromObject(templateScene);
        const sz = new THREE.Vector3(); box.getSize(sz);
        const scaleFactor = 3.8 / Math.max(sz.x, sz.z);
        const yOff = -box.min.y * scaleFactor;
        const CAR_SPOTS = [
          { cx:-28, cz:138, ry:0,         color:0x6e2420 },
          { cx:-28, cz:154, ry:0,         color:0x2a3b55 },
          { cx: 28, cz:142, ry:Math.PI,   color:0xb9bcbe },
          { cx: 28, cz:160, ry:Math.PI,   color:0x23262a },
          { cx:-28, cz:170, ry:0,         color:0xd8d6cf },
          { cx: 28, cz:178, ry:Math.PI,   color:0x4d5a52 },
          { cx:-28, cz:196, ry:0,         color:0x565b61 },
        ];
        for (const { cx, cz, ry, color } of CAR_SPOTS) {
          const clone = templateScene.clone(true);
          clone.scale.setScalar(scaleFactor);
          clone.position.set(cx, yOff, cz);
          // ferrari.glb is long along Z with its nose at -Z; the procedural car (and the
          // 4.2 x 2.2 collider below) is long along X with its nose at +X, so turn it -90deg.
          clone.rotation.y = ry - Math.PI / 2;
          // Per-car lamp materials so the KeyE car alarm (window.__extCarAlarms, which the
          // procedural cars register in buildCar) can flash them without lighting every car.
          const lampMats = [];
          clone.traverse(c => {
            if (!c.isMesh) return;
            c.receiveShadow = true;
            if (c.material?.isMeshBasicMaterial) c.material = new THREE.MeshStandardMaterial({ color: c.material.color });
            const matName = c.material && c.material.name ? c.material.name.toLowerCase() : "";
            if (matName.includes("body")) {
              c.material = c.material.clone(); c.material.color.setHex(color);
            } else if (/taillight|turn_signal|projector/.test(matName)) {
              c.material = c.material.clone();
              c.material.emissive = new THREE.Color(matName.includes("taillight") ? 0xcc0010 : 0xff6010);
              c.material.emissiveIntensity = 0;
              lampMats.push({ mat: c.material, base: 0, scale: 1 });
            }
          });
          window.__extCarAlarms = window.__extCarAlarms || [];
          window.__extCarAlarms.push({ x: cx, z: cz, cooldownUntil: 0, mats: lampMats });
          scene.add(clone); addCollider(cx, cz, 4.2, 2.2); extWallMeshes.push(clone);
        }
        // The GLB cars do not cast shadows (40 meshes x 7 cars would triple the shadow pass), so
        // a single instanced 24-triangle hull (lower body + cabin) casts for all of them. Its
        // material writes neither colour nor depth, so it is invisible in the main pass; the
        // shadow pass uses its own depth material and ignores that.
        const hullParts = [[3.7, 0.55, 1.85, 0.5, 0], [1.9, 0.5, 1.55, 0.98, -0.2]].map(([w, h, d, y, x]) => {
          const g = new THREE.BoxGeometry(w, h, d).toNonIndexed(); g.translate(x, y, 0); return g;
        });
        const hull = new THREE.BufferGeometry();
        for (const name of ["position", "normal", "uv"]) {
          const parts = hullParts.map(g => g.attributes[name].array), len = parts.reduce((n, a) => n + a.length, 0);
          const merged = new Float32Array(len); let off = 0;
          for (const a of parts) { merged.set(a, off); off += a.length; }
          hull.setAttribute(name, new THREE.BufferAttribute(merged, hullParts[0].attributes[name].itemSize));
        }
        const proxy = new THREE.InstancedMesh(hull, new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }), CAR_SPOTS.length);
        proxy.name = "car-shadow-proxy";
        proxy.castShadow = true;
        const m4 = new THREE.Matrix4();
        CAR_SPOTS.forEach(({ cx, cz, ry }, i) => { m4.makeRotationY(ry); m4.setPosition(cx, 0, cz); proxy.setMatrixAt(i, m4); });
        proxy.computeBoundingSphere();   // over all 7 instances, so it culls with the rest of the exterior
        scene.add(proxy);
      } catch (err) {
        console.warn("[Exterior] ferrari.glb could not be loaded; using procedural parked cars.", err);
        await placeParkedCars();
      }
    }

    // The model ships as blended, part-metal plastic with a canary-yellow trunk on
    // its palette. Make it opaque matte and repaint the warm swatches as bark.
    function dressTreeMaterial(m) {
      if (!m || m.userData.dressed) return;
      m.userData.dressed = true;
      m.transparent = false; m.depthWrite = true; m.metalness = 0; m.roughness = 0.95;
      const img = m.map?.image;
      if (!img?.width) return;
      const cv = document.createElement("canvas");
      cv.width = img.width; cv.height = img.height;
      const ctx = cv.getContext("2d");
      ctx.drawImage(img, 0, 0);
      const data = ctx.getImageData(0, 0, cv.width, cv.height), d = data.data;
      for (let i = 0; i < d.length; i += 4) {
        const r = d[i], g = d[i + 1], b = d[i + 2];
        if (r > g * 1.02 && g > b) { const l = (r + g) / 510; d[i] = 112 * l; d[i + 1] = 82 * l; d[i + 2] = 58 * l; }
      }
      ctx.putImageData(data, 0, 0);
      const map = m.map.clone();
      map.source = new THREE.Source(cv);
      map.needsUpdate = true;
      m.map = map;
    }

    // Bark, drawn once at boot: long plates between deep upright cracks that run into each other, 42 x 84 cm, and it repeats.
    function barkSurface() {
      const W = 256, H = 512, NX = 11, NY = 4, rnd = seededRandom("bark"), seeds = [], height = new Float32Array(W * H), tone = new Float32Array(W * H);
      for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) seeds.push([(i + .5 * (j % 2) + .15 + rnd() * .7) / NX, (j + rnd()) / NY, rnd()]);
      const grid = Array.from({ length: 128 * 128 }, rnd);
      const noise = (x, y, px, py) => { const at = (i, j) => grid[(j % py) * 128 + i % px], i = Math.floor(x), j = Math.floor(y); let u = x - i, v = y - j; u *= u * (3 - 2 * u); v *= v * (3 - 2 * v); return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v; };
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        // `u` and `v` wander so that no crack is straight; the wander repeats with the tile.
        const u = x / W + (noise(x / 16, y / 32, 16, 16) - .5) * .03 + (noise(x / 4, y / 16, 64, 32) - .5) * .022, v = y / H + (noise(x / 8 + 9, y / 64, 32, 8) - .5) * .10;
        let a = 9, b = 9, id = 0;
        for (const [sx, sy, sid] of seeds) {
          let dx = Math.abs(u - sx) % 1, dy = Math.abs(v - sy) % 1; if (dx > .5) dx = 1 - dx; if (dy > .5) dy = 1 - dy;
          const d = Math.hypot(dx * NX, dy * NY * .34);
          if (d < a) { b = a; a = d; id = sid; } else if (d < b) b = d;
        }
        const crack = Math.min(1, (b - a) / .30), rise = crack * crack * (3 - 2 * crack), fibre = noise(x / 2, y / 32, 128, 16) * .6 + noise(x, y / 8, 128, 64) * .4;
        height[y * W + x] = rise * (.74 + .16 * id) + fibre * .26 * (.35 + .65 * rise);
        tone[y * W + x] = id;
      }
      const picture = put => { const cv = document.createElement("canvas"); cv.width = W; cv.height = H; const c = cv.getContext("2d"), img = c.createImageData(W, H); for (let i = 0; i < W * H; i++) { put(img.data, i * 4, i % W, (i / W) | 0); img.data[i * 4 + 3] = 255; } c.putImageData(img, 0, 0); const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t; };
      const h = (x, y) => height[((y + H) % H) * W + (x + W) % W];
      const map = picture((d, o, x, y) => {
        const k = h(x, y), id = tone[y * W + x], l = .56 + .44 * Math.min(1, k * 1.05);
        d[o] = (94 + 12 * id) * l; d[o + 1] = (87 + 12 * id) * l; d[o + 2] = (78 + 14 * id) * l;
      });
      map.colorSpace = THREE.SRGBColorSpace;
      const normalMap = picture((d, o, x, y) => {
        const nx = (h(x - 1, y) - h(x + 1, y)) * 1.9, ny = (h(x, y + 1) - h(x, y - 1)) * 1.9, l = Math.hypot(nx, ny, 1);
        d[o] = 127.5 + 127.5 * nx / l; d[o + 1] = 127.5 + 127.5 * ny / l; d[o + 2] = 127.5 + 127.5 / l;
      });
      const m = std({ map, normalMap, roughness: .95, metalness: 0 });
      m.name = "Exterior / bark"; m.userData.impactSurface = "wood";
      weatherSurface(m, false);
      return m;
    }

    // Street trees: a forked trunk and a crown of leaf sprays, all six in one draw. The sprays
    // are lit as one round crown (normals point out from its middle) and move with the wind.
    function buildLeafTrees() {
      const cv = document.createElement("canvas"); cv.width = cv.height = 256;
      const c = cv.getContext("2d"), rnd = seededRandom("leaf-spray");
      c.translate(128, 128);
      for (let i = 0; i < 150; i++) {
        const a = rnd() * 6.283, r = Math.pow(rnd(), .6) * 104, s = 9 + rnd() * 9;
        c.save(); c.rotate(a); c.translate(r, 0); c.rotate(rnd() * 2.4 - 1.2);
        const v = 105 + rnd() * 110; c.fillStyle = `rgb(${v * .93 | 0},${v | 0},${v * .62 | 0})`;
        c.beginPath(); c.moveTo(-s, 0); c.quadraticCurveTo(0, -s * .62, s, 0); c.quadraticCurveTo(0, s * .62, -s, 0); c.fill(); c.restore();
      }
      const map = new THREE.CanvasTexture(cv); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
      const PER = 230, leaf = std({ color: 0x8fa55c, map, alphaTest: .45, side: THREE.DoubleSide, roughness: .85, metalness: 0 });
      leaf.name = "Exterior / leaves"; leaf.userData.impactSurface = "wood";
      leaf.customProgramCacheKey = () => "street-leaves";
      leaf.onBeforeCompile = shader => {
        ARENA.use(shader);
        shader.vertexShader = "uniform vec4 rbState;\n" + shader.vertexShader
          .replace("#include <beginnormal_vertex>", "vec3 objectNormal = normalize(transpose(mat3(instanceMatrix)) * instanceColor);")
          .replace("#include <color_vertex>", "vColor = vec3(.8 + .4 * fract(instanceMatrix[3].x * 7.3 + instanceMatrix[3].y * 3.1));")
          .replace("#include <begin_vertex>", `#include <begin_vertex>
            transformed.xy += .05 * sin(rbState.z * vec2(1.7, 2.3) + instanceMatrix[3].xz * 1.9 + uv * 3.);`);
        // Leaves are thin: light from behind comes through, and both faces shade alike.
        shader.fragmentShader = shader.fragmentShader.replace("float faceDirection = gl_FrontFacing ? 1.0 : - 1.0;", "float faceDirection = 1.0;")
          .replace("#include <normal_fragment_begin>", "vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;");
      };
      const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), leaf, PER * TREE_SPOTS.length);
      const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), sc = new THREE.Vector3(), n = new THREE.Vector3();
      const normals = new Float32Array(PER * TREE_SPOTS.length * 3); let k = 0;
      const up = new THREE.Vector3(0, 1, 0), bark = barkSurface(), grown = seededRandom("bark-shape");
      const limb = (from, to, r0, r1) => {
        const d = to.clone().sub(from), len = d.length(), root = from.y < .01, SIDES = root ? 18 : 9, RINGS = root ? 12 : 5;
        const geo = new THREE.CylinderGeometry(r1, r0, len, SIDES, RINGS, true), v = geo.attributes.position, uv = geo.attributes.uv;
        const turn = grown() * 6.283, wide = Math.max(1, Math.round((r0 + r1) * Math.PI / .42)); // the bark goes round a whole number of times
        for (let i = 0; i < v.count; i++) {
          const t = v.getY(i) / len + .5, a = Math.atan2(v.getZ(i), v.getX(i)), y = t * len;
          // Never a turned post: ribs run up from the roots, the foot flares out in toes (the soil lies 28 cm up it), the stem sways and swells under the fork.
          let k = 1 + .05 * Math.sin(a * 3 + turn + y * 1.1) + .035 * Math.sin(a * 5 - y * 2.3 + turn * 2);
          if (root) { const foot = Math.exp(-Math.max(0, y - .28) / .16); k += foot * (.55 + .28 * Math.sin(a * 5 + turn)) + .16 * Math.pow(t, 7); }
          const bend = Math.sin(t * Math.PI) * (root ? .045 : .05), s = Math.sin(t * 5 + turn);
          v.setX(i, v.getX(i) * k + bend * Math.cos(turn) * s); v.setZ(i, v.getZ(i) * k + bend * Math.sin(turn) * s);
          uv.setXY(i, uv.getX(i) * wide, (y + turn) / .84);
        }
        geo.computeVertexNormals();
        // The seam's two edges are one line on the tree: give both the same normal.
        const n = geo.attributes.normal;
        for (let j = 0; j <= RINGS; j++) { const p = j * (SIDES + 1), q = p + SIDES, x = n.getX(p) + n.getX(q), y = n.getY(p) + n.getY(q), z = n.getZ(p) + n.getZ(q), l = Math.hypot(x, y, z); for (const i of [p, q]) n.setXYZ(i, x / l, y / l, z / l); }
        copyUvToUv2(geo);
        geo.applyMatrix4(_m4.compose(from.clone().add(to).multiplyScalar(.5), _q.setFromUnitVectors(up, d.normalize()), new THREE.Vector3(1, 1, 1)));
        bucket(bark).push(geo);
      };
      for (const { cx, cz, h, cr } of TREE_SPOTS) {
        const fork = new THREE.Vector3(cx + (rnd() - .5) * .3, h * .36, cz + (rnd() - .5) * .3), blobs = [];
        limb(new THREE.Vector3(cx, 0, cz), fork, .2, .13);
        for (let i = 0; i < 6; i++) {
          const a = i * 1.047 + rnd() * .7, reach = i ? cr * (.45 + .3 * rnd()) : .2, y = h * (i ? .58 + .22 * rnd() : .84);
          const tip = new THREE.Vector3(cx + Math.cos(a) * reach, y, cz + Math.sin(a) * reach);
          limb(fork, tip, .085, .025); blobs.push([tip, cr * (.42 + .16 * rnd())]);
        }
        const mid = new THREE.Vector3(cx, h * .62, cz);
        for (let i = 0; i < PER; i++, k++) {
          const [tip, r] = blobs[i % blobs.length], z = rnd() * 2 - 1, a = rnd() * 6.283, rr = r * Math.cbrt(.25 + .75 * rnd()), f = Math.sqrt(1 - z * z);
          p.set(tip.x + Math.cos(a) * f * rr, tip.y + z * rr * .8, tip.z + Math.sin(a) * f * rr);
          m.compose(p, q.setFromEuler(e.set(rnd() * 6.283, rnd() * 6.283, rnd() * 6.283)), sc.setScalar(.75 + rnd() * .5));
          mesh.setMatrixAt(k, m);
          n.copy(p).sub(mid).normalize().toArray(normals, k * 3);
        }
        addCollider(cx, cz, Math.max(2, cr), Math.max(2, cr));
      }
      mesh.instanceColor = new THREE.InstancedBufferAttribute(normals, 3); // carries the crown normal, see the shader
      mesh.name = "Exterior / street tree leaves"; mesh.userData.noInstancing = true;
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.computeBoundingSphere(); scene.add(mesh);
    }

    async function loadAndPlaceTrees() {
      try {
        const loader = await createExteriorGLTFLoader();
        const gltf = await new Promise((res, rej) => loader.load("../assets/models/tree.glb", res, undefined, rej));
        const template = gltf.scene;
        markCullable(template);
        const box = new THREE.Box3().setFromObject(template);
        const sz = new THREE.Vector3(); box.getSize(sz);
        if (sz.y < 0.1) { buildTrees(TREE_SPOTS); return; }
        const rng2 = seededRandom('trees-gltf-v2');
        for (const { cx, cz, h, cr } of TREE_SPOTS) {
          const clone = template.clone(true);
          clone.name = "Exterior / street tree";
          const sf = h / sz.y;
          clone.scale.setScalar(sf);
          clone.position.set(cx, -box.min.y * sf, cz);
          clone.rotation.y = rng2() * Math.PI * 2;
          clone.traverse(c => {
            if (!c.isMesh) return;
            c.receiveShadow = true;
            c.castShadow = true;
            if (c.material?.isMeshBasicMaterial) c.material = new THREE.MeshStandardMaterial({ color: c.material.color });
            dressTreeMaterial(c.material);
          });
          scene.add(clone); addCollider(cx, cz, Math.max(2, cr), Math.max(2, cr));
        }
      } catch (err) {
        console.warn("[Exterior] tree.glb could not be loaded; using procedural trees.", err);
        buildTrees(TREE_SPOTS);
      }
    }

    // ── Boundaries ───────────────────────────────────────────────────────
    function buildBoundaries() {
      // Boundary colliders sit at the PLAYABLE box, not the visual city extents —
      // the district beyond is scenery the player can see but never reach.
      const zc = (EXT_Z_NEAR + PLAY_Z_FAR) / 2;
      const zlen = PLAY_Z_FAR - EXT_Z_NEAR;
      const xlen = PLAY_X_MAX - PLAY_X_MIN + 2;
      addCollider(PLAY_X_MIN - 0.5, zc, 1, zlen);
      addCollider(PLAY_X_MAX + 0.5, zc, 1, zlen);
      addCollider(0, PLAY_Z_FAR + 0.5, xlen, 1);
    }

    // Polish: the play boundary reads as DESIGNED, not as an invisible wall — a
    // jersey-barrier line closes the avenue where the vista district begins.
    // Purely visual (the collider above already blocks); merges into buckets.
    function buildBoundaryDressing() {
      // Side walls enclose the service alleys; visible railings close the rear walks.
      for (const side of [-1, 1]) {
        queueBox(0.8, 2.4, 110, side * 71.5, 1.2, 175, M.brick);
        addCollider(side * 71.5, 175, 0.8, 110);
        queueBox(1, 0.16, 110, side * 71.5, 2.48, 175, M.concrete);
        for (let z = 123; z <= 230; z += 9) queueBox(1.2, 2.65, 1.2, side * 71.5, 1.325, z, M.stone);
        queueBox(46, 0.6, 0.6, side * 48, 0.3, 229.7, M.concrete);
        addCollider(side * 48, 229.7, 46, 0.6);
        for (const y of [0.75, 1.4]) queueBox(46, 0.08, 0.06, side * 48, y, 229.7, M.metalDark);
        for (let x = 26; x < 71; x += 2) queueBox(0.08, 1.5, 0.08, side * x, 0.75, 229.7, M.metalDark);
      }
      for (let x = -24; x <= 24; x += 4) {
        queueBox(3.7, 0.85, 0.85, x, 0.425, 229.3, M.concrete);
        addCollider(x, 229.3, 3.7, 0.85);
        queueBox(3.7, 0.15, 0.88, x, 0.8, 229.3, M.yellow);
      }
      addStreetSign('DISTRICT CLOSED', 0, 1.5, 228.82, 4.8, Math.PI);
      // The board has physical supports and faces the playable approach.
      for (const x of [-2.3, 2.3]) queueBox(0.1, 2.1, 0.1, x, 1.05, 229, M.metalDark);
    }

    // ── Assemble ─────────────────────────────────────────────────────────
    buildBoundaries();
    const district = districtModels(), furnished = furnitureModels();
    await setupExtSky();
    setupExtLighting();
    buildGround();
    buildAllBuildings();
    buildProceduralCity(false);
    buildTramway();
    furniture = await furnished;
    buildCrossing();
    buildGantry(217);
    buildTram(14.5, 204, true);
    buildStreetLife(await district);
    plantBeds();
    buildBoundaryDressing();
    buildBenches();
    buildLampposts();
    buildHydrantsAndProps();
    buildPlantedAreas();
    const leafTrees = !window.__mobileMode && !renderer.isWebGPURenderer;
    if (leafTrees) buildLeafTrees();
    flushKit();
    flushParts();
    flushBuckets();
    buildProceduralCity(true);
    buildTram(-14.5, 268, false);
    flushParts();
    flushBuckets(false);
    // Preserve the cars used by the HTTP game on every platform. The unused Ferrari
    // file requires Draco and previously fell back silently. Only trees need streaming.
    await Promise.all([placeParkedCars(), finishStreet(), finishTransit()]);
    finishContacts();
    if (window.__mobileMode) {
      buildTrees(TREE_SPOTS);
    } else {
      if (!leafTrees) await loadAndPlaceTrees();
    }
    window.RoomBreachEnvironment.lightStreet(THREE, scene);
    console.info("[Exterior] Built — tier=%s, %d colliders, %d wall meshes",
      profile.tier, colliders.length, extWallMeshes.length);
  };

})();
