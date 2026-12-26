import type { GunType } from './gun_config';

/**
 * How each gun pushes the aim. The climb is real: shots land where the gun has walked to, and the
 * player can pull against it. Whatever is not pulled back by hand returns by itself.
 */
export interface RecoilFeel {
  /** Radians up per shot, and the most it will hold before it stops climbing. */
  climb: number; cap: number;
  /** Radians sideways per step of `walk`, the pattern a burst follows (-1 right, 1 left). */
  side: number; walk: number[];
  /** How sharply the kick arrives, and seconds after the last shot before it starts to return. */
  snap: number; hold: number;
  /** How fast it returns: high is a crisp little gun, low is a heavy one settling. */
  recover: number;
  /** Share of the climb left while aiming. */
  aimed: number;
  /** The jolt of the head on top: its size, and how stiffly it settles. */
  punch: number; settle: number;
}

export const RECOIL_FEEL: Record<GunType, RecoilFeel> = {
  // Snaps up, snaps back.
  pistol: { climb: .0085, cap: .06, side: .0016, walk: [-.4, .6, -.2, .3], snap: 42, hold: .05, recover: 11, aimed: .75, punch: 1, settle: 1.5 },
  // Walks up and to the right, then hooks left: learnable.
  rifle: { climb: .0055, cap: .085, side: .0022, walk: [0, -.3, -.6, -.8, -.6, 0, .6, .9, .7, .2, -.3], snap: 34, hold: .09, recover: 7, aimed: .7, punch: .9, settle: 1.35 },
  // One shove, slow to come back down.
  shotgun: { climb: .032, cap: .12, side: .005, walk: [-.6, .5], snap: 26, hold: .12, recover: 4.6, aimed: .7, punch: 1.15, settle: 1.1 },
  // Hardly climbs; it buzzes from side to side.
  smg: { climb: .0028, cap: .05, side: .0030, walk: [-1, .8, -.6, 1, -.8, .7], snap: 40, hold: .06, recover: 9, aimed: .7, punch: .75, settle: 1.6 },
  // Heavy and steady: each shot is small, a long burst is not.
  lmg: { climb: .0043, cap: .12, side: .0026, walk: [-.2, -.4, -.5, -.3, .1, .4, .5, .3], snap: 24, hold: .14, recover: 4, aimed: .65, punch: 1.1, settle: 1.05 },
  dmr: { climb: .015, cap: .08, side: .0028, walk: [-.5, .3, -.4, .5], snap: 32, hold: .09, recover: 6.5, aimed: .6, punch: 1, settle: 1.25 },
  // Two guns taking turns: it rocks left and right.
  akimbo: { climb: .0040, cap: .06, side: .0044, walk: [-1, 1], snap: 40, hold: .05, recover: 10, aimed: .75, punch: .85, settle: 1.5 },
  // A thump that lifts the whole view.
  flak: { climb: .026, cap: .12, side: .0045, walk: [.6, -.5], snap: 22, hold: .13, recover: 5, aimed: .75, punch: 1.2, settle: 1 },
  sniper: { climb: .040, cap: .08, side: .006, walk: [-.5, .4], snap: 28, hold: .16, recover: 3.6, aimed: .45, punch: 1, settle: 1.05 },
};
