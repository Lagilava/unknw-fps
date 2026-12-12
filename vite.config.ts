import { defineConfig, type Plugin } from 'vite';
import { cpSync, existsSync, statSync, readFileSync, realpathSync } from 'node:fs';
import { resolve, join } from 'node:path';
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
        return readFileSync(resolve(srcRoot, 'first_person_shooter_room_game (1).html'), 'utf8')
          .replace(/<script type="importmap">[\s\S]*?<\/script>/, '')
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
      if (existsSync(assetsDir)) cpSync(assetsDir, resolve(out, 'assets'), { recursive: true });
    },
  };
}

export default defineConfig({
  root: 'src',
  base: './',
  resolve: { preserveSymlinks },
  plugins: [canonicalGamePage(), serveSiblingAssetsInDev(), copySiblingAssetsOnBuild()],
  server: { port: 3000 },
  build: {
    assetsDir: 'bundle',
    outDir: resolve(projectRoot, 'dist'),
    emptyOutDir: true,
    target: 'esnext',
    // Three.js + the ~13.5k-line game file produce large chunks by design;
    // silence the default 500 kB warning rather than chasing artificial splits.
    chunkSizeWarningLimit: 4000,
  },
});
