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
  function addCollider(cx, cz, w, d) {
    colliders.push({ x: cx, z: cz, hw: w * 0.5, hd: d * 0.5 });
  }
  function extWallAt(px, pz) {
    // Solid outside the exterior box on every side. The near edge (pz < EXT_Z_NEAR)
    // is critical: below it lies only the interior, which is always inside the MAP
    // grid and never delegates here. Without this check the side "wings" beside the
    // interior and the empty space north of it read as open and the player escapes.
    if (px < PLAY_X_MIN || px > PLAY_X_MAX || pz > PLAY_Z_FAR || pz < EXT_Z_NEAR) return true;
    for (let i = 0; i < colliders.length; i++) {
      const c = colliders[i];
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
      ground:    std({ color:0xa5a6aa, roughness:0.96, metalness:0, normalScale:new THREE.Vector2(0.04,0.04), polygonOffset:true, polygonOffsetFactor:1.5, polygonOffsetUnits:1.5 }),
      asphalt:   std({ color:0xe1e3e5, roughness:0.94, metalness:0, normalScale:new THREE.Vector2(0.035,0.035) }),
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

    // Broad stains in world space break visible tile repetition without decals,
    // lights, extra meshes, or per-frame CPU work. WebGPU keeps the scanned maps.
    function weatherSurface(material, road) {
      material.customProgramCacheKey = () => `photo-weather-v2-${road ? 1 : 0}`;
      material.onBeforeCompile = shader => {
        ARENA.use(shader);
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
          float photoHash(vec2 p) { return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
          float photoNoise(vec2 p) {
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
          float photoWet = rbState.x * ${road ? '1.' : '(.45+.55*photoDamp)'};
          diffuseColor.rgb *= 1.-photoWet*.38;
        `).replace('#include <roughnessmap_fragment>', `
          #include <roughnessmap_fragment>
          roughnessFactor = clamp(roughnessFactor - photoDamp*.22, .32, 1.);
          roughnessFactor = mix(roughnessFactor, ${road ? 'mix(.38,.12,smoothstep(.45,.7,photoMottle))' : '.4'}, photoWet*.85);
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
      };
    }
    // Rooms behind the glass. Each pane casts the view ray into a box of its own: walls, floor,
    // ceiling, a lamp, sometimes a blind. No geometry, and it moves correctly as you walk past.
    const windowRng = seededRandom('district-windows');
    function roomSurface(material) {
      material.userData.rooms = true;
      material.customProgramCacheKey = () => 'district-rooms';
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
            if (t == t2.y) c = d.y > 0. ? vec3(.75) + 2.5 * smoothstep(.2, .05, length(q.xz - vec2(.5, .45))) : vec3(.22, .17, .13);
            // Something stands in some of the rooms.
            if (q.z > .55 && q.y < .3 + .4 * h3 && abs(q.x - h) < .16 + .1 * h2) c *= .3;
            vec3 lampC = mix(vec3(1., .66, .34), vec3(.55, .85, 1.), step(.78, h2));
            float lit = step(1. - (.18 + .34 * rbState.w), h) * step(.02, rbState.w);
            float blind = step(1. - .45 * step(.5, h3), f.y) * (.75 + .25 * step(.5, fract(f.y * 26.)));
            vec3 inside = c * (lit * lampC * (.25 + 2.1 * rbState.w) + vec3(.035, .04, .05) * (1. - rbState.w * .8));
            inside = mix(inside, vec3(.5, .47, .42) * (lit * lampC * (.12 + .9 * rbState.w) + .03), blind);
            float bar = max(step(abs(f.x - .5), .018), step(abs(f.y - .62), .014));
            totalEmissiveRadiance = inside * (1. - bar);
            diffuseColor.rgb *= .25;
          }
        `).replace('#include <roughnessmap_fragment>', `
          #include <roughnessmap_fragment>
          roughnessFactor = .08;
        `);
      };
    }
    for (const name of ['winDim','winOff','winBlue','winLit','winLitCool']) roomSurface(M[name]);
    for (const name of ['ground','asphalt','wetRoad','sidewalk','concrete','brick','brickDark','stone','wood'])
      weatherSurface(M[name], ['ground','asphalt','wetRoad'].includes(name));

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

    function flushBuckets() {
      for (const [mat, geos] of _buckets) {
        if (!geos.length) continue;
        const merged = geos.length === 1 ? geos[0] : mergeGeometries(geos);
        const mesh = new THREE.Mesh(merged, mat);
        mesh.receiveShadow = true;
        // Opaque merged geometry (buildings, kerbs, planters, poles…) must CAST too —
        // this was the missing half of the exterior shadow setup: everything received
        // but nothing cast, so the outdoors had no shadows at all. Transparent mats
        // (glass, water, decals) stay non-casting.
        mesh.castShadow = mat.transparent !== true;
        mesh.name = "ext_merged";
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
        sun.shadow.bias = -0.0005;
        // normalBias 0.8 was eroding shadows: it pushes sample points ~a meter off
        // every surface, shrinking and lightening all shadow edges. The geometry here
        // is large merged boxes, so a much smaller bias still avoids acne.
        sun.shadow.normalBias = 0.25;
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
          const max = new THREE.Vector3(76, 34, EXT_Z_FAR + 4);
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
          sc.near = Math.max(0.5, -lz1 - pad); sc.far = -lz0 + pad;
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
        queueBox(10, 0.16, depth, side * 37, 0.04, cz, M.sidewalk);
        queueBox(0.22, 0.22, depth, side * 32, 0.05, cz, M.concrete);
        // Parking bays frame the existing cars, without moving any of them.
        for (let z = 130; z <= 210; z += 8) {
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

    // ── Buildings ─────────────────────────────────────────────────────────
    function buildBuilding(cx, cz, w, d, h, bodyMat) {
      const rng = seededRandom(`bld-${cx}-${cz}`);
      const pickWindow = () => rng() < 0.28 ? M.winOff : M.winDim;

      // Main body
      queueBox(w, h, d, cx, h*0.5, cz, bodyMat);
      addCollider(cx, cz, w+0.1, d+0.1);

      // Ledges at each floor boundary (every 3.5 units)
      const floors = Math.floor(h / 3.5);
      for (let f = 1; f < floors; f++) {
        const ly = f * 3.5;
        queueBox(w + 0.24, 0.12, d + 0.24, cx, ly, cz, M.concrete);
      }

      // Base trim (dark metallic)
      queueBox(w + 0.1, 0.5, d + 0.1, cx, 0.25, cz, M.metalBase);

      // Windows on front face (south-facing, lower Z side)
      const faceZ = cz - d*0.5 - 0.08;
      const cols = Math.max(2, Math.floor(w / 3.8));
      const rows = Math.max(2, Math.floor(h / 3.5));
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const wx = cx - w*0.5 + (c+0.5)*(w/cols);
          const wy = 2.0 + r*3.5;
          queueBox(1.56, 1.94, 0.06, wx, wy, faceZ + 0.02, M.concrete);
          queueBox(1.30, 1.70, 0.10, wx, wy, faceZ, pickWindow());
        }
      }

      // The old generator dressed only its south face, leaving the skyline as
      // giant beige proxy boxes from most gameplay angles. Dress all visible
      // elevations with a slightly sparser cadence on sides/rears.
      const sideCols = Math.max(2, Math.floor(d / 4.2));
      for (let r = 0; r < rows; r++) {
        const wy = 2.0 + r * 3.5;
        for (let c = 0; c < sideCols; c++) {
          const wz = cz - d * 0.5 + (c + 0.5) * (d / sideCols);
          queueBox(0.06, 1.9, 1.5, cx - w * 0.5 - 0.06, wy, wz, M.concrete);
          queueBox(0.10, 1.62, 1.22, cx - w * 0.5 - 0.08, wy, wz, pickWindow());
          queueBox(0.06, 1.9, 1.5, cx + w * 0.5 + 0.06, wy, wz, M.concrete);
          queueBox(0.10, 1.62, 1.22, cx + w * 0.5 + 0.08, wy, wz, pickWindow());
        }
        if (r % 2 === 0 || h < 18) {
          for (let c = 0; c < cols; c++) {
            const wx = cx - w * 0.5 + (c + 0.5) * (w / cols);
            queueBox(1.24, 1.58, 0.10, wx, wy, cz + d * 0.5 + 0.08, pickWindow());
          }
        }
      }

      // Corner piers and a shallow crown give each volume a readable frame and
      // keep roof silhouettes from ending as featureless rectangular cutouts.
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        queueBox(0.34, h + 0.5, 0.34, cx + sx * (w * 0.5 - 0.12), (h + 0.5) * 0.5, cz + sz * (d * 0.5 - 0.12), M.metalBase);
      }
      if (w > 13 && h > 18) {
        queueBox(w * 0.62, 1.1, d * 0.62, cx, h + 1.15, cz, bodyMat);
        queueBox(w * 0.66, 0.18, d * 0.66, cx, h + 1.76, cz, M.metalDark);
      }

      // Rooftop details
      queueBox(w + 0.3, 0.65, d + 0.3, cx, h + 0.32, cz, M.roof);
      // AC units on roof
      const acCount = Math.floor(2 + rng() * 3);
      for (let a = 0; a < acCount; a++) {
        const ax = cx + (rng()-0.5)*(w*0.7);
        const az = cz + (rng()-0.5)*(d*0.7);
        const aw = 0.8 + rng()*0.6, ah = 0.6 + rng()*0.5, ad = 0.7 + rng()*0.5;
        queueBox(aw, ah, ad, ax, h + 0.65 + ah*0.5, az, M.metalDark);
      }
      // Water tower (on taller buildings)
      if (h > 30) {
        const wtx = cx + (rng()-0.5)*w*0.4;
        const wtz = cz + (rng()-0.5)*d*0.4;
        queueCyl(0.06, 0.08, 2.5, wtx, h + 1.9, wtz, M.metalDark, 6);
        queueCyl(0.06, 0.08, 2.5, wtx + 0.9, h + 1.9, wtz, M.metalDark, 6);
        queueCyl(0.06, 0.08, 2.5, wtx - 0.9, h + 1.9, wtz, M.metalDark, 6);
        queueCyl(0.7, 0.8, 1.8, wtx, h + 3.5, wtz, M.wood, 10);
        queueCyl(0.75, 0.75, 0.15, wtx, h + 4.45, wtz, M.metalDark, 10);
      }
      // Antenna
      if (rng() > 0.4) {
        const antx = cx + (rng()-0.5)*w*0.5;
        const antz = cz + (rng()-0.5)*d*0.5;
        queueCyl(0.02, 0.03, 3.0 + rng()*2, antx, h + 2.1, antz, M.metalDark, 4);
      }

      // Fire escape on one face (if wide enough)
      if (w >= 18 && rng() > 0.3) {
        const feX = cx - w*0.5 + 3;
        const feZ = cz - d*0.5 - 0.2;
        const feLevels = Math.min(3, Math.floor(h / 3.5) - 1);
        for (let fl = 0; fl < feLevels; fl++) {
          const fy = 2.0 + fl * 3.5;
          // Platform
          queueBox(2.2, 0.08, 1.2, feX, fy, feZ - 0.7, M.metalDark);
          // Railing
          queueBox(2.2, 0.6, 0.05, feX, fy + 0.34, feZ - 1.25, M.metalDark);
          // Vertical rail posts
          queueCyl(0.04, 0.04, 0.7, feX - 1.0, fy + 0.35, feZ - 1.25, M.metalDark, 4);
          queueCyl(0.04, 0.04, 0.7, feX + 1.0, fy + 0.35, feZ - 1.25, M.metalDark, 4);
          // Ladder between levels
          if (fl < feLevels - 1) {
            queueBox(0.05, 3.5, 0.05, feX - 0.4, fy + 1.75, feZ - 0.7, M.metalDark);
            queueBox(0.05, 3.5, 0.05, feX + 0.4, fy + 1.75, feZ - 0.7, M.metalDark);
          }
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

    function dressStorefront(side, z, frontage, label, awningMat) {
      const faceX = side * 43.8;
      // Ground-floor shop fronts face the avenue, with recessed doors and framed glazing.
      queueBox(0.3, 3.8, frontage, faceX, 1.9, z, M.stone);
      for (const offset of [-frontage * 0.3, frontage * 0.3]) {
        queueBox(0.12, 2.5, frontage * 0.29, faceX - side * 0.21, 1.75, z + offset, M.winDim);
        for (const edge of [-1, 1]) queueBox(0.16, 2.7, 0.12, faceX - side * 0.3, 1.75, z + offset + edge * frontage * 0.145, M.metalDark);
        queueBox(0.16, 0.12, frontage * 0.31, faceX - side * 0.3, 0.48, z + offset, M.concrete);
        for (const split of [-1, 0, 1]) queueBox(0.16, 2.7, 0.06, faceX - side * 0.3, 1.75, z + offset + split * frontage * 0.07, M.metalDark);
        queueBox(0.16, 0.06, frontage * 0.31, faceX - side * 0.3, 2.4, z + offset, M.metalDark);
      }
      queueBox(0.15, 2.8, 1.5, faceX - side * 0.25, 1.45, z, M.metalDark);
      queueBox(0.16, 2.25, 1.15, faceX - side * 0.35, 1.55, z, M.winDim);
      queueBox(0.2, 0.08, 0.4, faceX - side * 0.46, 1.2, z + 0.4, M.metal);
      queueBox(2.2, 0.15, frontage + 0.6, faceX - side * 0.85, 3.55, z, awningMat);
      queueBox(0.12, 0.4, frontage + 0.6, faceX - side * 1.9, 3.4, z, awningMat);
      addStreetSign(label, faceX - side * 0.35, 4.65, z, Math.min(8, frontage * 0.7), -side * Math.PI / 2);
    }

    function buildAllBuildings() {
      const awningGreen = std({ color: 0x3f5750, roughness: 0.92 });
      const awningRust = std({ color: 0x805c46, roughness: 0.92 });
      const blocks = [
        [-1, 140, 24, 14, M.brick, 'WEST END / MARKET', awningGreen],
        [-1, 177, 28, 21, M.concrete, 'CIVIC / RECORDS', awningRust],
        [-1, 211, 22, 17.5, M.brickDark, 'CORNER / COFFEE', awningGreen],
        [ 1, 140, 24, 17.5, M.stone, 'EAST / PHARMACY', awningRust],
        [ 1, 177, 28, 14, M.brickDark, 'UNION / HARDWARE', awningGreen],
        [ 1, 211, 22, 21, M.brick, 'DISTRICT / TRANSIT', awningRust],
      ];
      for (const [side, z, depth, height, mat, label, awning] of blocks) {
        buildBuilding(side * 55, z, 22, depth, height, mat);
        dressStorefront(side, z, depth - 3, label, awning);
      }
    }

    // Procedural CITY GRID flanking the central avenue. A seeded (deterministic)
    // grid of blocks separated by cross-streets (skipped rows/cols). The central
    // avenue and the hand-authored near-plaza are kept clear. buildBuilding
    // auto-registers each as a movement + Rapier collider and merges geometry into
    // the shared buckets, so draw-call cost stays low even at city scale.
    function buildProceduralCity() {
      // Ordered urban blocks continue the street beyond the playable district.
      const mats = [M.brickDark, M.concrete, M.brick, M.stone];
      for (const side of [-1, 1]) {
        for (let row = 0; row < 7; row++) {
          for (let col = 0; col < 3; col++) {
            const x = side * (55 + col * 31);
            const z = 254 + row * 38;
            if (z > EXT_Z_FAR) continue;
            const height = [21, 28, 17.5, 35, 24.5][(row + col * 2 + (side > 0 ? 1 : 0)) % 5];
            buildBuilding(x, z, 22, 26, height, mats[(row + col) % mats.length]);
          }
        }
        for (let row = 0; row < 3; row++) buildBuilding(side * 106, 140 + row * 37, 24, 25, 21 + row * 7, mats[row]);
      }
    }

    // ── Neon signs ────────────────────────────────────────────────────────
    // Track neon meshes for flicker animation
    const _neonMeshes = []; // { mesh, baseIntensity, color }

    function addNeonWithGlow() { /* neon lights removed */ }

    function buildNeons() { /* neon lights removed per user request */ }

    // ── Benches ──────────────────────────────────────────────────────────
    function buildBenches() {
      for (const side of [-1, 1]) for (const bz of [150, 184, 207]) {
        const bx = side * 37;
        queueBox(2.4, 0.12, 0.65, bx, 0.7, bz, M.wood);
        for (const dx of [-0.9, 0.9]) queueBox(0.12, 0.6, 0.55, bx + dx, 0.4, bz, M.metalDark);
        for (const y of [1.0, 1.25]) queueBox(2.4, 0.16, 0.1, bx, y, bz + 0.3, M.wood);
        for (const dx of [-1, 1]) queueBox(0.08, 0.8, 0.1, bx + dx, 0.9, bz + 0.3, M.metalDark);
        addCollider(bx, bz, 2.6, 0.9);
      }
    }

    // ── Lampposts ────────────────────────────────────────────────────────
    function buildLampposts() {
      const lens = std({ color: 0xffedcc, roughness: 0.38, metalness: 0,
        emissive: 0xffcf88, emissiveIntensity: 0.25 });
      lens.userData.impactSurface = "glass";
      scene.userData.streetLampLens = lens; // brightened after dark by arena_weather.ts
      const posts = [
        [-37,130],[37,130],[-37,148],[37,148],
        [-37,166],[37,166],[-37,184],[37,184],
        [-37,202],[37,202],[-37,220],[37,220],
      ];
      for (const [lx, lz] of posts) {
        const poleX = lx;
        const towardRoad = poleX < 0 ? 1 : -1;
        const groundY = 0.12;
        queueCyl(0.06, 0.08, 7 - groundY, poleX, (7 + groundY) / 2, lz, M.lampPole, 8);
        // A horizontal arm joins the pole to the housing. The old second
        // cylinder stood vertically beside the pole, leaving both parts floating.
        queueBox(1.3, 0.10, 0.10, poleX + towardRoad * 0.65, 6.95, lz, M.lampPole);
        queueBox(0.72, 0.22, 0.40, poleX + towardRoad * 1.3, 6.99, lz, M.metalDark);
        queueBox(0.58, 0.025, 0.29, poleX + towardRoad * 1.3, 6.885, lz, lens);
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
          queueCyl(0.13, 0.17, 0.68, x, 0.46, z, hydrantMat, 10);
          queueBox(0.5, 0.13, 0.18, x, 0.7, z, hydrantMat);
          addCollider(x, z, 0.5, 0.4);
        }
        for (const z of [151, 185, 208]) {
          const x = side * 39;
          queueCyl(0.3, 0.3, 0.85, x, 0.545, z, M.metalDark, 12);
          queueCyl(0.34, 0.34, 0.08, x, 1.0, z, M.metalDark, 12);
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
      const chromeMat = std({ color:0xd0d0d0, roughness:0.12, metalness:0.98 });
      const darkMat   = std({ color:0x181818, roughness:0.80, metalness:0.2 });
      const tireMat   = std({ color:0x151515, roughness:0.92, metalness:0 });
      const rimMat    = std({ color:0xb0b8c0, roughness:0.18, metalness:0.95 });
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
      return (_carShell = { body: cut(body), glass: cut(glass) });
    }

    function buildCar(cx, cz, ry, bodyColor) {
      const bodyMat = std({ color:bodyColor, roughness:0.24, metalness:0.35 });
      bodyMat.color.lerp(new THREE.Color(0x707579), .18);
      const glassMat = std({ color:0x0a0e12, roughness:0.05, metalness:0.2, emissive:new THREE.Color(0x0a1020), emissiveIntensity:0.12 });
      const { chromeMat, darkMat, tireMat, rimMat } = getSharedCarMats();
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
      part(new THREE.BoxGeometry(3.5, 0.34, 1.3), darkMat, 0, 0.42, 0); // underbody, seen through the arches
      part(new THREE.BoxGeometry(0.05, 0.15, 1.0), darkMat, 2.2, 0.42, 0);
      part(new THREE.BoxGeometry(0.05, 0.10, 0.9), darkMat, -2.2, 0.36, 0);
      part(new THREE.BoxGeometry(0.03, 0.02, 1.1), chromeMat, 2.2, 0.55, 0);
      for (const side of [-1, 1]) {
        part(new THREE.BoxGeometry(1.75, 0.05, 0.05), darkMat, 0, 0.27, side * 0.9);
        part(new THREE.BoxGeometry(0.16, 0.11, 0.20), bodyMat, 0.78, 0.99, side * 0.97);
        const lamp = part(new THREE.BoxGeometry(0.10, 0.09, 0.42), lightMat, 2.13, 0.61, side * 0.58);
        lamp.rotation.y = side * 0.22;
        part(new THREE.BoxGeometry(0.06, 0.05, 1.42 / 2), bLightMat, -2.19, 0.72, side * 0.355);
        for (const hx of [0.12, -0.78]) part(new THREE.BoxGeometry(0.15, 0.025, 0.03), chromeMat, hx, 0.80, side * 0.925);
        for (const wx of [1.32, -1.32]) {
          part(new THREE.CylinderGeometry(0.34, 0.34, 0.22, 28), tireMat, wx, 0.34, side * 0.80, Math.PI / 2);
          part(new THREE.CylinderGeometry(0.235, 0.235, 0.012, 24), darkMat, wx, 0.34, side * 0.912, Math.PI / 2);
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

    function placeParkedCars() {
      const CAR_SPOTS = [
        { cx:-28, cz:138, ry:0,         color:0x6e2420 },
        { cx:-28, cz:154, ry:0,         color:0x2a3b55 },
        { cx: 28, cz:142, ry:Math.PI,   color:0xb9bcbe },
        { cx: 28, cz:160, ry:Math.PI,   color:0x23262a },
        { cx:-28, cz:170, ry:0,         color:0xd8d6cf },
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
        queueBox(3.6, 0.20, 5.5, cx, 0.15, cz, M.concrete);
        queueBox(3.25, 0.08, 5.15, cx, 0.265, cz, soil);
        addCollider(cx, cz, 3.6, 5.5);
      }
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
        placeParkedCars();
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
      const up = new THREE.Vector3(0, 1, 0);
      const limb = (from, to, r0, r1) => {
        const d = to.clone().sub(from), geo = new THREE.CylinderGeometry(r1, r0, d.length(), 9, 1);
        copyUvToUv2(geo);
        geo.applyMatrix4(_m4.compose(from.clone().add(to).multiplyScalar(.5), _q.setFromUnitVectors(up, d.normalize()), new THREE.Vector3(1, 1, 1)));
        bucket(M.wood).push(geo);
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
        queueBox(0.8, 2.4, 110, side * 71.5, 1.2, 175, M.brickDark);
        addCollider(side * 71.5, 175, 0.8, 110);
        queueBox(1, 0.16, 110, side * 71.5, 2.48, 175, M.concrete);
        for (let z = 123; z <= 230; z += 9) queueBox(1.2, 2.65, 1.2, side * 71.5, 1.325, z, M.stone);
        queueBox(46, 0.6, 0.6, side * 48, 0.3, 229.7, M.concrete);
        addCollider(side * 48, 229.7, 46, 0.6);
        for (const y of [0.75, 1.4]) queueBox(46, 0.08, 0.08, side * 48, y, 229.7, M.metalDark);
        for (let x = 26; x < 71; x += 2) queueBox(0.08, 1.5, 0.08, side * x, 0.75, 229.7, M.metalDark);
      }
      for (let x = -22; x <= 22; x += 4) {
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
    await setupExtSky();
    setupExtLighting();
    buildGround();
    buildAllBuildings();
    buildProceduralCity();
    buildBoundaryDressing();
    buildBenches();
    buildLampposts();
    buildNeons();
    buildHydrantsAndProps();
    buildPlantedAreas();
    const leafTrees = !window.__mobileMode && !renderer.isWebGPURenderer;
    if (leafTrees) buildLeafTrees();
    flushBuckets();
    // Preserve the cars used by the HTTP game on every platform. The unused Ferrari
    // file requires Draco and previously fell back silently. Only trees need streaming.
    if (window.__mobileMode) {
      placeParkedCars();
      buildTrees(TREE_SPOTS);
    } else {
      placeParkedCars();
      if (!leafTrees) await loadAndPlaceTrees();
    }
    console.info("[Exterior] Built — tier=%s, %d colliders, %d wall meshes",
      profile.tier, colliders.length, extWallMeshes.length);
  };

})();
