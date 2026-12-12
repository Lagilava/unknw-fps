/** Quarantine a discontinuity until another ordered packet confirms its new region.
 * Sequence checks and world bounds belong to the caller. A single bad packet cannot
 * move the avatar; legitimate respawns and reconnects recover on the next packet.
 */
export function acceptPosition(avatar: any, x: number, z: number, maxDelta = 15) {
  const jump = Math.hypot(x - avatar.target.x, z - avatar.target.z) > maxDelta;
  if (!jump) { avatar.pendingPosition = null; return { accepted: true, snap: false }; }
  const previous = avatar.pendingPosition;
  avatar.pendingPosition = { x, z };
  if (!previous || Math.hypot(x - previous.x, z - previous.z) > maxDelta) {
    return { accepted: false, snap: false };
  }
  avatar.pendingPosition = null;
  return { accepted: true, snap: true };
}
