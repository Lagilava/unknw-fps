import { defineConfig, type Plugin } from 'vite';
import { cpSync, existsSync, statSync, readFileSync, realpathSync, readdirSync, createReadStream } from 'node:fs';
import { resolve, join, extname, basename, relative, sep } from 'node:path';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';

const projectRoot = process.cwd();
const srcRoot = resolve(projectRoot, 'src');
// Windows restricted workspaces can permit ordinary file reads while rejecting
// realpathSync.native with EPERM. Vite uses that call when resolving every asset.
// Avoid the native lookup only in that specific environment; regular installs
// retain Vite's usual symlink behavior.
const preserveSymlinks = (() => {
  try { realpathSync.native(srcRoot); return false; }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EPERM') return true;
    throw error;
  }
})();
// Keep the CJS HTTP helper outside Vite's ESM config bundle.
const assetServing = createRequire(import.meta.url)(resolve(projectRoot, 'src/http_assets.cjs'));

// The HTTP launcher and desktop build use the same page, including HUD and menus.
// Only module loading differs: the standalone server uses an import map; Vite bundles it.
function canonicalGamePage(): Plugin {
  return {
    name: 'canonical-game-page',
    transformIndexHtml: {
      order: 'pre',
      handler(html, context) {
        if (resolve(context.filename) !== resolve(srcRoot, 'index.html')) return html;
        // The classic script is copied verbatim, outside Vite's hashed module graph.
        const environmentVersion = createHash('sha256')
          .update(readFileSync(resolve(srcRoot, 'environment.js'))).digest('hex').slice(0, 12);
        return readFileSync(resolve(srcRoot, 'first_person_shooter_room_game (1).html'), 'utf8')
          .replace(/<script type="importmap">[\s\S]*?<\/script>/, '')
          .replace('src="./environment.js"', `src="./environment.js?v=${environmentVersion}"`)
          .replace('href="/src/menu_halo.css"', 'href="./menu_halo.css"')
          .replace(/<!-- Inject the game module[\s\S]*?<\/script>/,
            '<script type="module" src="./three_fps_game.ts"></script>');
      },
    },
  };
}

// The game keeps `environment.js`, `exterior_map.js`, and `modules/sjm.js` as
// classic global scripts (not ES imports) and `assets/` as runtime URL strings,
// so they live outside Vite's module graph even though the first three now sit
// inside `src/`. `assets/` itself stays a sibling of `src/` (kept out of the
// module graph, and out of the source tree, on purpose — it's ~440MB of
// FBX/GLB/audio, not code). Vite's dev server only auto-serves files under its
// configured `root` (src/), so assets/ needs an explicit dev-time middleware;
// `vite build` only bundles the HTML's module graph, so all four need an
// explicit copy into dist on build.
function serveSiblingAssetsInDev(): Plugin {
  const assetsDir = resolve(projectRoot, 'assets');
  return {
    name: 'serve-sibling-assets-dev',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (!req.url || !req.url.startsWith('/assets/')) return next();
        const rel = decodeURIComponent(req.url.slice('/assets/'.length).split('?')[0]);
        const filePath = join(assetsDir, rel);
        if (!filePath.startsWith(assetsDir) || !existsSync(filePath) || !statSync(filePath).isFile()) {
          return next();
        }
        const types: Record<string, string> = { glb: 'model/gltf-binary', json: 'application/json', jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', svg: 'image/svg+xml', mp3: 'audio/mpeg', ogg: 'audio/ogg', wav: 'audio/wav' };
        assetServing.serveAsset(req, res, filePath, types[filePath.split('.').pop()!] || 'application/octet-stream');
      });
    },
  };
}

function copySiblingAssetsOnBuild(): Plugin {
  const assetsDir = resolve(projectRoot, 'assets');
  const buildCopyEntries = ['environment.js', 'exterior_map.js', 'modules/sjm.js'];
  return {
    name: 'copy-sibling-assets-build',
    apply: 'build',
    closeBundle() {
      const out = resolve(projectRoot, 'dist');
      for (const entry of buildCopyEntries) {
        const from = resolve(srcRoot, entry);
        if (existsSync(from)) cpSync(from, resolve(out, entry), { recursive: true });
      }
      if (existsSync(assetsDir)) {
        // Every runtime loader tries the .glb first and only falls back to the
        // .fbx (see asset_paths.ts / loadPlayerCharacterAssets), so an .fbx with
        // a same-named sibling .glb is ~355 MB of dead weight on Pages. Skip it
        // unless KEEP_FBX=1. The source files in assets/ are never touched, and
        // the dev server (serveSiblingAssetsInDev) still serves them.
        const keepFbx = process.env.KEEP_FBX === '1';
        // Also never requested at runtime: the zombie BASE MESH FBX (legacy FBX 6100,
        // already converted to parasite_zombie.glb) and FBX2glTF's extracted-texture
        // folders (*.fbm). KEEP_ALL_ASSETS=1 disables just these never-requested/orphan filters (KEEP_FBX covers the shadowed FBX).
        const keepAll = process.env.KEEP_ALL_ASSETS === '1';
        const NEVER_REQUESTED_FILES = new Set(['Parasite L Starkie.fbx']);
        // Orphans: no file in the repo (src/, html, js, mjs, cjs, ts, json) mentions them.
        // Matched by path under assets/ so same-named files elsewhere are unaffected.
        const ORPHAN_PATHS = [
          /^models\/player\/editor-generated_[^/]*\.png$/,
          /^landmarks\/(GlassVaseFlowers|ScatteringSkull|ToyCar|AntiqueCamera|Lantern)\.glb$/,
        ];
        const relToAssets = (p: string) => relative(assetsDir, p).split(sep).join('/');
        let skipped = 0;
        let skippedBytes = 0;
        const skipSize = (p: string) => {
          const st = statSync(p);
          if (st.isFile()) return st.size;
          return readdirSync(p).reduce((n, f) => n + skipSize(join(p, f)), 0);
        };
        cpSync(assetsDir, resolve(out, 'assets'), {
          recursive: true,
          filter(src) {
            const base = basename(src);
            if (!keepAll && (base.toLowerCase().endsWith('.fbm') || NEVER_REQUESTED_FILES.has(base) || ORPHAN_PATHS.some(re => re.test(relToAssets(src))))) {
              skipped++;
              skippedBytes += skipSize(src);
              return false;
            }
            if (keepFbx || extname(src).toLowerCase() !== '.fbx') return true;
            if (!existsSync(src.slice(0, -4) + '.glb')) return true;
            skipped++;
            skippedBytes += statSync(src).size;
            return false;
          },
        });
        if (skipped) {
          console.log(`[copy-sibling-assets] skipped ${skipped} never-requested/shadowed entries (${(skippedBytes / 1048576).toFixed(1)} MB); KEEP_FBX=1 / KEEP_ALL_ASSETS=1 to keep`);
        }
      }
    },
  };
}

export default defineConfig({
  root: 'src',
  // Relative URLs so the build works from any sub-path (GitHub Pages serves the
  // game under /<repo>/play/, see .github/workflows/deploy-pages.yml).
  base: './',
  resolve: { preserveSymlinks },
  plugins: [canonicalGamePage(), serveSiblingAssetsInDev(), copySiblingAssetsOnBuild()],
  // assets/ is outside the Vite root; menu_halo.css loads its fonts from there.
  server: { port: 3000, fs: { allow: [projectRoot] } },
  build: {
    outDir: resolve(projectRoot, 'dist'),
    emptyOutDir: true,
    target: 'esnext',
    // Vite's own chunks go to bundle/, so dist/assets/ holds only the game's
    // runtime assets and can be hoisted to a sibling of the page on deploy
    // (the game loads them as '../assets/...' relative to the page URL).
    assetsDir: 'bundle',
    // Three.js + the ~13.5k-line game file produce large chunks by design;
    // silence the default 500 kB warning rather than chasing artificial splits.
    chunkSizeWarningLimit: 4000,
  },
});
