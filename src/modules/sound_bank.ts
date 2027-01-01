// UNKNW: what sounds exist, how many takes each has, and which bus it plays on.
//
// The files are built by scripts/audio/ (sources and licences: assets/audio/CREDITS.md). Every
// file is already levelled there, so the volumes in the game code ARE the mix.
// A sound with n takes is <name>_1.ogg … <name>_n.ogg; 0 takes means a single <name>.ogg.

import type { GunType } from "./gun_config";
import { veySounds } from "./vey";

export type SoundBus = "weapons" | "voices" | "world" | "cinema" | "ui" | "music";

const BANK_URL = "../assets/audio/bank/";
const VOICE_URL = "../assets/audio/vo/";
export const MUSIC_URL = "../assets/audio/music/";

const SURFACES = ["concrete", "metal", "wood", "dirt", "water"] as const;
export type StepSurface = (typeof SURFACES)[number];

const TAKES: Record<Exclude<SoundBus, "music">, Record<string, number>> = {
  weapons: {
    gun_rifle: 4, gun_smg: 4, gun_lmg: 4, gun_dmr: 4, gun_pistol: 4, gun_akimbo: 4, gun_shotgun: 4, gun_sniper: 4, gun_flak: 4,
    tail_light_in: 2, tail_medium_in: 2, tail_heavy_in: 2, tail_light_out: 2, tail_medium_out: 2, tail_heavy_out: 2,
    far_light: 3, far_medium: 3, far_heavy: 3,
    casing_concrete: 3, casing_metal: 3, casing_shell: 3,
    rl_magout_rifle: 0, rl_magin_rifle: 0, rl_bolt_rifle: 0, rl_boltdrop_rifle: 0,
    rl_magout_pistol: 0, rl_magin_pistol: 0, rl_slide_pistol: 0, rl_slidedrop_pistol: 0,
    rl_magout_smg: 0, rl_magin_smg: 0, rl_bolt_smg: 0,
    rl_drumout: 0, rl_drumin: 0, rl_bolt_lmg: 0, rl_shell: 3, rl_pump: 0,
    rl_boltup: 0, rl_boltback: 0, rl_boltfwd: 0, rl_round_in: 0, rl_boltcycle: 0,
    dry: 3, equip: 2, flame_ignite: 2, flame_release: 2, flame_roar: 0, flame_hiss: 0, flame_pilot: 0,
  },
  voices: {
    drone_fizzle: 2,
    // The site crew: one voice each, the same six workers as in site_crew.ts.
    ...Object.fromEntries(["rigger", "groundworker", "welder", "sprayer", "foreman", "carpenter"].flatMap(w => [
      [`crew_${w}_spot`, 3], [`crew_${w}_reload`, 2], [`crew_${w}_down`, 0], [`crew_${w}_push`, 0], [`crew_${w}_lost`, 2], [`crew_${w}_idle`, 3], [`crew_${w}_hurt`, 3], [`crew_${w}_death`, 2],
      [`crew_${w}_flank`, 2], [`crew_${w}_cover`, 0], [`crew_${w}_where`, 2], [`crew_${w}_empty`, 0], [`crew_${w}_off`, 0]])),
    player_hurt: 3, player_death: 1, breath_loop: 0, heartbeat: 0,
  },
  world: {
    ...Object.fromEntries(SURFACES.flatMap(s => [[`step_${s}_walk`, 5], [`step_${s}_run`, 5], [`land_${s}`, 2]])),
    jump: 3, step_zombie: 6, zombie_swing: 4, body_fall: 4, body_slap: 2, body_bones: 3, gear: 4, cloth: 4,
    hit_concrete: 5, hit_metal: 5, hit_wood: 5, hit_brick: 5, hit_glass: 5, hit_dirt: 5, hit_rubber: 5, hit_water: 5, ricochet: 5, hit_flesh: 5, armor_break: 4, armor_fault: 4, armor_debris: 4, core_burst: 2, wreck_land: 3,
    headshot: 3, whizz: 5, swing: 3,
    explosion: 3, explosion_far: 3, blast_metal: 0, fire_burn: 0,
    pw_judgmentLance: 0, pw_bulwark: 0, pw_rollingBarrage: 0, pw_blinkStrike: 0, pw_sanctuaryCollapse: 0,
    pw_afterimageFeint: 0, pw_nullField: 0, thunder_far: 2,
    pw_beamCharge: 0, pw_beamFire: 0, pw_beamLoop: 0,
    pw_strikeMark: 0, pw_skyStrike: 3, pw_blinkArrive: 0, pw_empBlast: 0, null_lock: 0, null_hum: 0, null_release: 0, slow_in: 0, slow_out: 0, pack_lever: 0, pack_dead: 0, pack_wake: 0, pack_full: 0, energy_shot: 3,
    perk_buy: 0, pack_upgrade: 0, box_open: 0, box_tick: 3, box_reveal: 0, box_teddy: 0, pickup: 0, denied: 0,
    power_down: 0, power_up: 0, lamp_flicker: 3, breaker: 0,
    amb_interior: 0, amb_exterior: 0, amb_day: 0, amb_night: 0, amb_wind: 0, amb_rain: 0, amb_rain_roof: 0, amb_dust: 0, amb_blackout: 0,
    site_crane: 3, site_tube: 4, site_tarp: 3, site_chain: 2, site_drip: 4, site_grit: 3,
    city_train: 0, city_dog: 2, city_siren: 0, city_chime: 0, dark_mop: 0, door_song: 0, thunder_near: 3, car_alarm: 0,
    crane_drop: 0, crane_land: 0, crane_winch: 0, generator_over: 0, generator_run: 0, switch_throw: 0, hydrant_burst: 0, hydrant_loop: 0, vending: 0, ball_kick: 3, ball_bounce: 3,
  },
  cinema: {
    cine_boom: 0, cine_grid: 0, cine_air: 0, cine_teleport: 0, cine_hover: 0, cine_rez: 0, grid_storm: 0, storm_run: 0, storm_strike: 0, storm_web: 0, storm_hit: 3, storm_last: 0, cine_tinnitus: 0,
  },
  ui: { ui_hover: 0, ui_select: 0, ui_back: 0, ui_open: 0, ui_start: 0, kill_tick: 0, hit_tick: 0, radio: 3, type: 5 },
};

/** The story scenes: their rooms (build-rooms.py) and the cue each has of its own (build-score.py, STORY). They have no voices. */
const STORY_SOUNDS = ["visit_room", "visit_bus", "visit_rain", "visit_touch", "visit_chime", "visit_audience", "visit_crowd", "visit_switch", "visit_beep", "visit_line",
  "story_opening", "story_1", "story_2", "story_4", "story_7", "story_11", "story_16", "story_21", "story_26", "story_31", "story_36", "story_40", "story_44", "story_ending", "story_phone", "story_home", "story_message"];

/**
 * Enemies and the bullets that land on them (build-foes.py). Each sound is finished twice, with the place already in it:
 * <name>_in for the building, <name>_out for the street. The game picks one and adds no reverb of its own (`playFoe`).
 */
const zombieLines = (blows: Record<string, number>) => ({ idle: 4, chase: 4, scream: 3, hurt: 4, hurtHeavy: 2, death: 3, rise: 2, sniff: 1, burn: 1, miss: 2, ...blows });
const droneLines = { idle: 4, idleHurt: 3, notice: 2, enter: 1, attack: 3, charge: 1, fire: 3, hurt: 4, reel: 2, move: 3, guard: 2, death: 2, loop: 0 };
export const FOE_VOICES: Record<string, Record<string, number>> = {
  sprinter: { ...zombieLines({ rake: 2, backhand: 2, latch: 2, frenzy: 2, leap: 2 }), chase: 5, scream: 4, hurtHeavy: 3, burn: 2, miss: 3 },
  reacher: zombieLines({ latch: 2, chop: 2, rake: 2, frenzy: 2, leap: 2 }),
  stooper: zombieLines({ rakeTwo: 2, backhand: 2, chop: 2, latch: 2, leap: 2 }),
  scuttler: zombieLines({ lowClaw: 2, climb: 2, leap: 2 }),
  brute: zombieLines({ hammer: 2, chop: 2, thrash: 2, backhand: 2 }),
  warden: { ...droneLines, soar: 2, crash: 2 }, seraph: { ...droneLines, lost: 1, stare: 2, stalk: 2 }, cherub: { ...droneLines, lost: 1 },          // `lost`: its Warden just fell; `stare`, `stalk`: its hunt; `soar`, `crash`: the Warden's drop
};
const FOE_BODIES: Record<string, number> = {
  ...Object.fromEntries(["zombie", "clone", "warden", "seraph", "cherub"].flatMap(k => [[`struck_${k}`, 5], [`struck_${k}Heavy`, 5], [`struck_${k}Torn`, 5], [`struck_${k}Head`, 4]])),
  warden_break: 2, seraph_break: 2, cherub_break: 2,
};
/** Nothing in these reaches past 12 kHz, so they are kept in memory at half the size. */
const FOE_RATE = 24000;

export interface SoundDef { bus: SoundBus; /** Kept at this sample rate. */ rate?: number; urls: string[]; /** Fetched when it is wanted (audio.fetch), not with the rest. */ onDemand?: boolean }

function buildBank(): Map<string, SoundDef> {
  const bank = new Map<string, SoundDef>();
  for (const [bus, sounds] of Object.entries(TAKES)) {
    for (const [name, takes] of Object.entries(sounds)) {
      const files = takes ? Array.from({ length: takes }, (_, i) => `${name}_${i + 1}`) : [name];
      bank.set(name, { bus: bus as SoundBus, urls: files.map(f => `${BANK_URL}${f}.ogg`) });
    }
  }
  const foe = (bus: SoundBus, name: string, takes: number) => {
    for (const place of ["in", "out"]) bank.set(`${name}_${place}`, { bus, rate: FOE_RATE,
      urls: (takes ? Array.from({ length: takes }, (_, i) => `_${i + 1}`) : [""]).map(take => `${BANK_URL}${name}_${place}${take}.ogg`) });
  };
  for (const [who, lines] of Object.entries(FOE_VOICES)) for (const [line, takes] of Object.entries(lines)) foe("voices", `${who}_${line}`, takes);
  for (const [name, takes] of Object.entries(FOE_BODIES)) foe("world", name, takes);
  for (const name of veySounds) bank.set(name, { bus: "ui", urls: [`${VOICE_URL}${name}.ogg`], onDemand: true });
  for (const id of STORY_SOUNDS) bank.set(id, { bus: "ui", urls: [`${VOICE_URL}${id}.ogg`], onDemand: id.startsWith("story_") });
  return bank;
}
export const SOUND_BANK = buildBank();
export const ROOM_URLS = { hall: `${BANK_URL}ir_hall.ogg`, street: `${BANK_URL}ir_street.ogg` };

/** How a gun sounds beyond its own shot: the echo class, the brass, and its handling set. */
export interface GunVoice {
  weight: "light" | "medium" | "heavy";
  volume: number;
  casing: "brass" | "shell" | null;
  /** Hand-worked action heard after each shot: [sound, seconds after the shot]. */
  action?: [string, number];
  /** Reload foley: [sound, fraction of the reload time, volume]. The fraction is where the file
   *  starts; several land their loud hit well after that (the magazine and drum seats), so time
   *  the hit, not the start, to the animation. */
  reload: Array<[string, number, number]>;
}

const magSwap = (set: string, last: string): GunVoice["reload"] =>
  [["cloth", 0, .35], [`rl_magout_${set}`, .1, .8], ["gear", .3, .3], [`rl_magin_${set}`, .52, .9], [last, .8, .85]];

export const GUN_VOICES: Record<GunType, GunVoice> = {
  rifle: { weight: "medium", volume: .8, casing: "brass", reload: magSwap("rifle", "rl_bolt_rifle") },
  smg: { weight: "light", volume: .74, casing: "brass", reload: magSwap("smg", "rl_bolt_smg") },
  lmg: { weight: "heavy", volume: .82, casing: "brass",
    reload: [["cloth", 0, .4], ["rl_drumout", .1, .9], ["gear", .3, .4], ["rl_drumin", .67, 1], ["rl_bolt_lmg", .8, .9]] },
  dmr: { weight: "medium", volume: .9, casing: "brass", reload: magSwap("rifle", "rl_boltdrop_rifle") },
  pistol: { weight: "light", volume: .8, casing: "brass", reload: magSwap("pistol", "rl_slidedrop_pistol") },
  akimbo: { weight: "light", volume: .74, casing: "brass",
    // The two magazines go one after the other: left out and back by .58, right from .54 to .87.
    reload: [["cloth", 0, .35], ["rl_magout_pistol", .1, .8], ["gear", .3, .3], ["rl_magin_pistol", .52, .9],
      ["rl_magout_pistol", .52, .6], ["rl_magin_pistol", .8, .7], ["rl_slide_pistol", .9, .85]] },
  shotgun: { weight: "heavy", volume: .95, casing: "shell", action: ["rl_pump", .13],
    reload: [["cloth", 0, .35], ["rl_shell", .14, .9], ["rl_shell", .36, .9], ["rl_shell", .58, .9], ["rl_pump", .82, .9]] },
  sniper: { weight: "heavy", volume: 1, casing: "brass", action: ["rl_boltcycle", .32],
    reload: [["rl_boltup", .04, .8], ["rl_boltback", .14, .85], ["rl_round_in", .77, .9], ["rl_boltfwd", .84, .9]] },
  flak: { weight: "heavy", volume: .95, casing: "shell",
    reload: [["cloth", 0, .4], ["rl_drumout", .1, .9], ["gear", .3, .4], ["rl_drumin", .64, 1], ["rl_pump", .82, .9]] },
};
