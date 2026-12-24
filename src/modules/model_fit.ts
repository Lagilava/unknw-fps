// Fits a freshly built character to its size in the game: height in metres, a small nudge and a small turn.
const FITS = {
  angel: { height: 1.848, lift: 0.05, yaw: 0.05 },
  clone: { height: 1.65, lift: 0, yaw: -0.08 },
  player: { height: 1.65, lift: 0, yaw: 0.12 },
};

/** Call once, when the model is built. `userData.builtHeight` is its height before fitting. */
export function fitModel(root, kind: keyof typeof FITS) {
  const { height, lift, yaw } = FITS[kind];
  const built = root.userData.builtHeight;
  if (built > 0) root.scale.multiplyScalar(height / built);
  root.position.y += lift;
  root.rotation.y += yaw;
  root.updateMatrixWorld(true);
}
