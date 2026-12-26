// What a confirmed hit means to the body it lands on. Pure rules, no three.js and no scene: the game
// builds one CombatImpact per enemy per shot, and the pose, the armour, the sparks, the sound and the
// player's own feedback all read that one record. Damage is decided before this and never changed here.
//
// Two separate questions are answered:
//   force      how far the struck part is thrown (every hit, scaled by the body's mass)
//   stability  whether the body loses its footing (hits add up, then it breaks once and recovers)

export type ImpactWeapon = "rifle" | "shotgun" | "sniper" | "pistol" | "smg" | "lmg" | "dmr" | "akimbo" | "flak"
  | "melee" | "flame" | "explosion";
export type HitRegion = "head" | "core" | "chest" | "shoulderL" | "shoulderR" | "armL" | "armR" | "lower";
export type ImpactMaterial = "heavyArmour" | "lightArmour" | "mechanical" | "energy" | "organic" | "circuitry";
export type BodyKind = "warden" | "seraph" | "cherub" | "clone" | "zombie";
export type ImpactLevel = "light" | "medium" | "heavy" | "major";

export interface ImpactProfile {
  /** How hard the struck part is thrown, 1 = one rifle round on a man-sized body. */
  force: number;
  /** Stability taken by a full hit. */
  stagger: number;
  /** Metres per second of push on the whole body. */
  knock: number;
  /** 0 a shove spread over the body .. 1 a needle that moves only what it hits. */
  sharp: number;
  sparks: number;
  /** Chance that a hit on armour knocks a piece loose, before the wound's own depth counts. */
  fragments: number;
  /** Depth of the wound a full hit leaves, and its width in metres. */
  wound: number; woundSize: number;
  flash: number;
  camera: number;
  /** Pitch and level of the hit on armour: a big slow round rings lower. */
  pitch: number; volume: number;
}

/** Everything about how a weapon lands. None of these numbers changes damage. */
export const IMPACT_PROFILES: Record<ImpactWeapon, ImpactProfile> = {
  pistol:    { force: .95, stagger: 8, knock: 1.5, sharp: .7, sparks: .9, fragments: .05, wound: .2, woundSize: .09, flash: .6, camera: .03, pitch: 1.12, volume: .62 },
  rifle:     { force: .8, stagger: 4.2, knock: 1.5, sharp: .5, sparks: 1, fragments: .05, wound: .16, woundSize: .09, flash: .55, camera: .03, pitch: 1, volume: .62 },
  smg:       { force: .5, stagger: 2.6, knock: .9, sharp: .55, sparks: .7, fragments: .02, wound: .1, woundSize: .07, flash: .42, camera: .018, pitch: 1.24, volume: .5 },
  lmg:       { force: .85, stagger: 4.6, knock: 1.7, sharp: .35, sparks: 1.1, fragments: .07, wound: .17, woundSize: .11, flash: .55, camera: .03, pitch: .88, volume: .68 },
  dmr:       { force: 1.5, stagger: 22, knock: 2.6, sharp: .85, sparks: 1.3, fragments: .2, wound: .42, woundSize: .1, flash: .75, camera: .05, pitch: .94, volume: .78 },
  akimbo:    { force: .62, stagger: 4.4, knock: 1.1, sharp: .5, sparks: .8, fragments: .03, wound: .13, woundSize: .08, flash: .46, camera: .022, pitch: 1.16, volume: .55 },
  shotgun:   { force: 2.3, stagger: 58, knock: 4.8, sharp: .1, sparks: .55, fragments: .55, wound: .5, woundSize: .22, flash: .85, camera: .09, pitch: .78, volume: .95 },
  sniper:    { force: 2.6, stagger: 75, knock: 5.6, sharp: 1, sparks: 1.5, fragments: .8, wound: .85, woundSize: .12, flash: 1, camera: .07, pitch: .7, volume: 1 },
  flak:      { force: 2.4, stagger: 62, knock: 5.4, sharp: 0, sparks: .7, fragments: .6, wound: .5, woundSize: .26, flash: .85, camera: .1, pitch: .66, volume: 1 },
  melee:     { force: 1.7, stagger: 45, knock: 2.8, sharp: .3, sparks: .8, fragments: .1, wound: .3, woundSize: .12, flash: .7, camera: .05, pitch: .9, volume: .7 },
  flame:     { force: .16, stagger: .9, knock: .35, sharp: 0, sparks: 0, fragments: 0, wound: .02, woundSize: .3, flash: .12, camera: 0, pitch: 1, volume: 0 },
  explosion: { force: 2.8, stagger: 80, knock: 6.5, sharp: 0, sparks: 1, fragments: .8, wound: .6, woundSize: .34, flash: 1, camera: .1, pitch: .6, volume: 1 },
};

export interface BodySpec {
  /** Force is divided by this. A clone is 1. */
  mass: number;
  /** Stability, what comes back per second, and how long after the last hit it starts to. */
  stability: number; recovery: number; delay: number;
  /** Seconds a break lasts, and how long before it can break again. */
  stagger: number; cooldown: number;
  plated: boolean;
}

export const BODY_SPECS: Record<BodyKind, BodySpec> = {
  warden: { mass: 1.7, stability: 130, recovery: 26, delay: .8, stagger: .8, cooldown: 3, plated: true },
  seraph: { mass: .95, stability: 50, recovery: 24, delay: .7, stagger: .55, cooldown: 1.8, plated: true },
  cherub: { mass: 1.15, stability: 80, recovery: 24, delay: .75, stagger: .65, cooldown: 2.2, plated: true },
  clone:  { mass: 1, stability: 60, recovery: 26, delay: .7, stagger: .6, cooldown: 2.2, plated: false },
  zombie: { mass: .95, stability: 50, recovery: 18, delay: .9, stagger: .7, cooldown: 1.6, plated: false },
};

const KINDS: Record<string, BodyKind> = {
  "Siege Drone": "warden", "Storm Warden": "warden", "Blink Seraph": "seraph", "Null Cherub": "cherub", "Cloned Ghost": "clone", "Zombie": "zombie",
};
export const bodyKind = (typeName: string): BodyKind => KINDS[typeName] ?? "warden";

/** What an enemy is busy with changes how easily it is knocked out of it: below 1 it is braced, above 1 exposed. */
export type BodyAction = "none" | "windUp" | "barrage" | "channel" | "leap";
const BRACE: Record<BodyAction, number> = { none: 1, windUp: 1.25, barrage: .6, channel: .75, leap: 1.4 };

const REGION_STAGGER: Record<HitRegion, number> = { head: 1.4, core: 1.2, chest: 1, shoulderL: .85, shoulderR: .85, armL: .65, armR: .65, lower: .8 };

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/**
 * Which part was struck. `part` is the hit volume's name, `left` how far to the body's own left the round
 * went in and `up` how far above the middle of its chest, both in metres.
 */
export function hitRegion(kind: BodyKind, part: string | null | undefined, left: number, up: number): HitRegion {
  if (part === "head") return "head";
  if (part === "leftArm") return "armL";
  if (part === "rightArm") return "armR";
  if (part === "pelvis" || part === "leftLeg" || part === "rightLeg") return "lower";
  const drone = BODY_SPECS[kind].plated;
  if (Math.abs(left) > (drone ? .42 : .15)) return left > 0 ? "shoulderL" : "shoulderR";
  if (drone && Math.abs(left) < .2 && Math.abs(up) < .24) return "core";
  return "chest";
}

export function impactMaterial(kind: BodyKind, region: HitRegion, exposed = false): ImpactMaterial {
  if (!BODY_SPECS[kind].plated) return "organic";
  if (exposed) return "circuitry";
  if (region === "core") return "energy";
  if (region === "armL" || region === "armR") return "mechanical";
  return kind === "warden" ? "heavyArmour" : "lightArmour";
}

export interface Vec { x: number; y: number; z: number }
export interface CombatImpact {
  enemyId: number | string;
  weapon: ImpactWeapon;
  damage: number;
  /** Part of a full hit that landed: 3 pellets of 14 are .21. */
  share: number;
  point: Vec | null;
  normal: Vec | null;
  /** The way the round travels, flat on the ground, length 1. */
  dirX: number; dirZ: number;
  region: HitRegion;
  material: ImpactMaterial;
  critical: boolean;
  fatal: boolean;
  /** Throw of the struck part, after mass. About .3 for one light round, 2 at most. */
  impulse: number;
  knock: number;
  level: ImpactLevel;
  /** This hit is the one that broke its footing. */
  broke: boolean;
  time: number;
}

export interface EnemyStability {
  current: number; maximum: number;
  /** Seconds until it starts to come back, and until it can break again. */
  recoverIn: number; cooldown: number;
  /** Grows with every break and fades, so it cannot be held down. 0..MAX_RESISTANCE. */
  resistance: number;
  /** Seconds of the break still to run. */
  staggered: number;
  breaks: number;
}

export const MAX_RESISTANCE = .75;
const RESISTANCE_STEP = .3, RESISTANCE_FADE = .05;

/** `roll` 0..1 makes zombies differ from each other. */
export function newStability(kind: BodyKind, roll = .5): EnemyStability {
  const maximum = BODY_SPECS[kind].stability * (kind === "zombie" ? .8 + roll * .4 : 1);
  return { current: maximum, maximum, recoverIn: 0, cooldown: 0, resistance: 0, staggered: 0, breaks: 0 };
}

/** Takes stability away. True when this hit breaks it. */
export function strikeStability(s: EnemyStability, kind: BodyKind, amount: number, action: BodyAction = "none"): boolean {
  if (!(amount > 0)) return false;
  const body = BODY_SPECS[kind];
  s.recoverIn = body.delay;
  if (s.cooldown > 0) return false;          // still finding its feet: hits show, but do not add up
  s.current -= amount * BRACE[action] * (1 - s.resistance);
  if (s.current > 0) return false;
  s.current = s.maximum;
  s.staggered = body.stagger;
  s.cooldown = body.stagger + body.cooldown;
  s.resistance = Math.min(MAX_RESISTANCE, s.resistance + RESISTANCE_STEP);
  s.breaks++;
  return true;
}

export function stepStability(s: EnemyStability, kind: BodyKind, dt: number) {
  s.staggered = Math.max(0, s.staggered - dt);
  s.cooldown = Math.max(0, s.cooldown - dt);
  if (s.cooldown <= 0) s.resistance = Math.max(0, s.resistance - RESISTANCE_FADE * dt);
  if (s.recoverIn > 0) { s.recoverIn = Math.max(0, s.recoverIn - dt); return; }
  s.current = Math.min(s.maximum, s.current + BODY_SPECS[kind].recovery * dt);
}

export interface ImpactInput {
  enemyId: number | string;
  kind: BodyKind;
  weapon: ImpactWeapon;
  damage: number;
  /** What the weapon does when all of it lands on the body, crits aside. */
  fullDamage: number;
  part?: string | null;
  point?: Vec | null; normal?: Vec | null;
  /** Contact in the body's own frame, metres: to its left and above its chest. */
  left?: number; up?: number;
  dirX: number; dirZ: number;
  critical?: boolean; fatal?: boolean; exposed?: boolean;
  action?: BodyAction;
  time?: number;
}

/** One confirmed hit, worked out in full. Also takes the stability it costs. */
export function resolveImpact(input: ImpactInput, stability: EnemyStability): CombatImpact {
  const profile = IMPACT_PROFILES[input.weapon] ?? IMPACT_PROFILES.rifle, body = BODY_SPECS[input.kind];
  const critical = !!input.critical;
  const region = critical ? "head" : hitRegion(input.kind, input.part, input.left ?? 0, input.up ?? 0);
  const share = clamp(input.damage / Math.max(1, input.fullDamage * (critical ? 2 : 1)), .06, 1);
  const length = Math.hypot(input.dirX, input.dirZ);
  // A few pellets still sting, so force falls off slower than the share that landed.
  const force = profile.force * Math.sqrt(share) * (critical ? 1.25 : 1);
  const impulse = clamp(force / body.mass, .05, 2);
  const broke = strikeStability(stability, input.kind, profile.stagger * share * REGION_STAGGER[region], input.action);
  return {
    enemyId: input.enemyId, weapon: input.weapon, damage: input.damage, share,
    point: input.point ?? null, normal: input.normal ?? null,
    dirX: length > 1e-6 ? input.dirX / length : 0, dirZ: length > 1e-6 ? input.dirZ / length : 0,
    region, material: impactMaterial(input.kind, region, input.exposed), critical, fatal: !!input.fatal,
    impulse, knock: profile.knock * Math.sqrt(share) * (critical ? 1.2 : 1) / body.mass,
    level: broke ? "major" : impulse > 1.15 ? "heavy" : impulse > .6 ? "medium" : "light",
    broke, time: input.time ?? 0,
  };
}

/** How long each level of reaction holds the body up, in seconds. */
export const REACTION_SECONDS: Record<Exclude<ImpactLevel, "major">, number> = { light: .11, medium: .21, heavy: .38 };

/** 0 whole, 1 scratched, 2 panels gone, 3 faults, 4 about to go. */
export const armourStage = (hp: number, maxHp: number) => {
  const left = maxHp > 0 ? hp / maxHp : 1;
  return left > .75 ? 0 : left > .5 ? 1 : left > .25 ? 2 : left > .1 ? 3 : 4;
};
export const WEAPON_IDS = Object.keys(IMPACT_PROFILES) as ImpactWeapon[];
