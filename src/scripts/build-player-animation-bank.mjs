// Extract only animation tracks. Mixamo FBXs include a duplicate textured character
// in every file; none of that geometry is needed to animate Pete's existing rig.
// Run from the repository root: npm run optimize:animations
import { readFileSync, writeFileSync, mkdirSync, statSync } from 'node:fs';
import { Texture, TextureLoader, AnimationClip } from 'three';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { transformSync } from 'esbuild';
import { gzipSync } from 'node:zlib';

globalThis.window = { URL, innerWidth: 1280, innerHeight: 720 };
// Parsing tracks does not require fetching/decoding any embedded textures.
TextureLoader.prototype.load = function () { return new Texture(); };
const source = readFileSync('src/modules/asset_paths.ts', 'utf8');
const compiled = transformSync(source, { loader: 'ts', format: 'esm' }).code;
const { PLAYER_ANIMATION_PATHS } = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`);
const clips = {};
let inputBytes = 0;
for (const [key, path] of Object.entries(PLAYER_ANIMATION_PATHS)) {
  const file = path.replace(/^\.\.\//, '');
  const buffer = readFileSync(file);
  inputBytes += buffer.length;
  const model = new FBXLoader().parse(buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength), '');
  const clip = model.animations[0];
  if (!clip?.tracks.length || !(clip.duration > 0)) throw new Error(`Missing animation: ${file}`);
  clips[key] = AnimationClip.toJSON(clip);
  console.log(`${key}: ${clip.tracks.length} tracks, ${clip.duration.toFixed(2)}s`);
}
mkdirSync('assets/models/player', { recursive: true });
const dest = 'assets/models/player/animation-bank.json.gz';
writeFileSync(dest, gzipSync(JSON.stringify({ version: 1, clips }), { level: 9 }));
console.log(`${(inputBytes / 1048576).toFixed(1)} MB FBX -> ${(statSync(dest).size / 1048576).toFixed(2)} MB animation bank (${Object.keys(clips).length} clips)`);
