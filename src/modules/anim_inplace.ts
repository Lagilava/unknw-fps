// Binds a Mixamo clip to a rig in this game: no travel, no scale keys, optionally the pelvis height.

export function trackNode(THREE: any, trackName: string) {
  try {
    return THREE.PropertyBinding.parseTrackName(trackName).nodeName;
  } catch (err) {
    const dot = trackName.lastIndexOf(".");
    return dot > 0 ? trackName.slice(0, dot) : "";
  }
}

export function inPlaceClip(THREE: any, clip: any, model: any, options: any = {}) {
  const nodeNames = new Set();
  model.traverse(obj => {
    if (obj.name) nodeNames.add(obj.name);
  });
  const preserveBonePositions = options.preserveBonePositions === true;

  const tracks = clip.tracks.filter(track => {
    const nodeName = trackNode(THREE, track.name);
    if (nodeName && !nodeNames.has(nodeName)) return false;
    // Drop bone SCALE tracks. Mixamo animation FBXs bound onto the converted GLB
    // skeleton can carry stray/near-zero scale keys; when a clip that has them plays
    // (e.g. run/walk) it scales bones to garbage and the skinned mesh visibly
    // deforms/explodes. Humanoid locomotion never legitimately scales bones, so this
    // is always safe and fixes the zombie deformation.
    if (track.name.endsWith(".scale")) return false;
    if (!track.name.endsWith(".position")) return true;
    return preserveBonePositions && nodeName && nodeName !== model.name;
  });

  // Death needs vertical hip travel or the collapsed pose floats at standing
  // height. Retarget centimetre FBX translation into the target skeleton units,
  // preserving X/Z in place so the visual cannot escape its collision location.
  if (options.preserveHipsHeight) {
    const heightTrack = clip.tracks.find(t => /Hips\.position$/.test(t.name));
    const hips = heightTrack && model.getObjectByName(trackNode(THREE, heightTrack.name));
    if (hips && Math.abs(heightTrack.values[1]) > 0.001) {
      const referenceHeight = options.sourceHipsHeight || heightTrack.values[1];
      const ratio = hips.position.y / referenceHeight;
      const values = new Float32Array(heightTrack.values.length);
      for (let i = 0; i < values.length; i += 3) {
        values[i] = hips.position.x;
        values[i + 1] = hips.position.y + (heightTrack.values[i + 1] - referenceHeight) * ratio;
        values[i + 2] = hips.position.z;
      }
      tracks.push(new THREE.VectorKeyframeTrack(heightTrack.name, heightTrack.times, values));
    }
  }
  const kept = new THREE.AnimationClip(`${clip.name || "walk"}_in_place`, clip.duration, tracks);
  kept.optimize();
  return kept;
}
