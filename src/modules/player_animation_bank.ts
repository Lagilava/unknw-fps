/** Tracks only: no duplicated character mesh, textures or skeleton. */
export async function readPlayerAnimationBank(buffer: ArrayBuffer, THREE: any) {
  const stream = new Blob([buffer]).stream().pipeThrough(new DecompressionStream('gzip'));
  const bank = await new Response(stream).json();
  if (bank.version !== 1 || !bank.clips) throw new Error('Invalid player animation bank');
  const clips: Record<string, any> = {};
  for (const [key, data] of Object.entries(bank.clips)) {
    const clip = THREE.AnimationClip.parse(data);
    if (!clip.tracks.length || !(clip.duration > 0)) throw new Error(`Invalid clip: ${key}`);
    clips[key] = clip;
  }
  return clips;
}
