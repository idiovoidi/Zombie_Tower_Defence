/**
 * The named bosses. Every sector ends on its own, and each has one move the player can answer.
 * objects/zombies/BossBrain runs the moves (the balance simulator uses the same brain).
 */

export type BossId =
  | 'sergeant'
  | 'antlers'
  | 'roadkill'
  | 'lollipop'
  | 'landlord'
  | 'ironside'
  | 'foreman'
  | 'twins'
  | 'bogmother'
  | 'zero';

type BossMove =
  | 'rally'
  | 'hide'
  | 'charge'
  | 'stop'
  | 'evict'
  | 'plate'
  | 'weld'
  | 'fury'
  | 'devour'
  | 'adapt';

export interface BossProfile {
  name: string;
  /** Fits under a face in the wave preview. */
  short: string;
  move: BossMove;
  /** Called out over its head when the move lands. */
  shout: string;
  /** What it does and how to beat it, for the entrance card. */
  hint: string;
  /** Against the plain boss (see zombieTypes). */
  health: number;
  speed: number;
  /** Time until the first move, then between moves. */
  firstMs: number;
  everyMs: number;
  /** The boss stands and winds up this long first: the player's chance to answer. */
  windupMs: number;
  /** How long the move lasts, for moves that last. */
  lastsMs: number;
  /** Reach of the move, drawn on the ground during the wind-up (0 = only itself). */
  radius: number;
  color: number;
}

export const BOSSES: Readonly<Record<BossId, BossProfile>> = {
  // Training Grounds
  sergeant: {
    name: 'SERGEANT ROT',
    short: 'SGT ROT',
    move: 'rally',
    shout: 'DOUBLE TIME!',
    hint: 'One blast of the whistle and the whole pack runs. Stun it with Tesla to cut it short.',
    health: 1.4,
    speed: 1.15,
    firstMs: 5000,
    everyMs: 7000,
    windupMs: 1500,
    lastsMs: 4000,
    radius: 260,
    color: 0xe8c45a,
  },
  // Forest Path
  antlers: {
    name: 'OLD ANTLERS',
    short: 'ANTLERS',
    move: 'hide',
    shout: 'GONE!',
    hint: 'Fades into the trees and takes its pack along. Sludge, fire or a close tower finds it.',
    health: 1.1,
    speed: 1.2,
    firstMs: 8000,
    everyMs: 8500,
    windupMs: 1000,
    lastsMs: 5500,
    radius: 130,
    color: 0x9fc47a,
  },
  // The Long Road
  roadkill: {
    name: 'ROADKILL',
    short: 'ROADKILL',
    move: 'charge',
    shout: 'CHARGE!',
    hint: 'Revs up, then tears down the road. Sludge or a barricade in its way makes it crash.',
    health: 1.2,
    speed: 1.1,
    firstMs: 7000,
    everyMs: 8500,
    windupMs: 1500,
    lastsMs: 1700,
    radius: 0,
    color: 0xf07a3a,
  },
  // The Crossroads
  lollipop: {
    name: 'THE LOLLIPOP LADY',
    short: 'LOLLIPOP',
    move: 'stop',
    shout: 'STOP!',
    hint: 'Towers near the STOP sign hold their fire. Stun her with Tesla, or hit from far away.',
    health: 1.5,
    speed: 1.1,
    firstMs: 9000,
    everyMs: 10_000,
    windupMs: 1600,
    lastsMs: 3500,
    radius: 175,
    color: 0xe2553a,
  },
  // Urban Maze
  landlord: {
    name: 'THE LANDLORD',
    short: 'LANDLORD',
    move: 'evict',
    shout: 'EVERYBODY OUT!',
    hint: 'Throws a crowd of tenants onto the road again and again. Keep area damage close by.',
    health: 0.9,
    speed: 1,
    firstMs: 8000,
    everyMs: 11_000,
    windupMs: 1100,
    lastsMs: 0,
    radius: 40,
    color: 0xc79be0,
  },
  // Switchback Hill
  ironside: {
    name: 'IRONSIDE',
    short: 'IRONSIDE',
    move: 'plate',
    shout: 'PLATED!',
    hint: 'Bolts on plates that stop nearly everything. One grenade knocks them off.',
    health: 0.85,
    speed: 1,
    firstMs: 6000,
    everyMs: 9500,
    windupMs: 1000,
    lastsMs: 7000,
    radius: 0,
    color: 0xb9c4cc,
  },
  // Factory Complex
  foreman: {
    name: 'THE FOREMAN',
    short: 'FOREMAN',
    move: 'weld',
    shout: 'GOOD AS NEW!',
    hint: 'Stops to weld itself and its machines whole. Hit it hard while it is working.',
    health: 1.1,
    speed: 1,
    firstMs: 8000,
    everyMs: 12_000,
    windupMs: 2600,
    lastsMs: 0,
    radius: 170,
    color: 0xffc23d,
  },
  // Twin Forks
  twins: {
    name: 'THE TWINS',
    short: 'THE TWINS',
    move: 'fury',
    shout: 'FURIOUS!',
    hint: 'When one falls, the other runs for the camp. Wear both down together.',
    health: 1,
    speed: 1,
    firstMs: 0,
    everyMs: 0,
    windupMs: 0,
    lastsMs: 0,
    radius: 0,
    color: 0xe2553a,
  },
  // Toxic Swamp
  bogmother: {
    name: 'THE BOG MOTHER',
    short: 'BOG MOTHER',
    move: 'devour',
    shout: 'GULP!',
    hint: 'Eats the small ones around it to heal. Clear them away and it goes hungry.',
    health: 2.6,
    speed: 0.95,
    firstMs: 5000,
    everyMs: 6000,
    windupMs: 1100,
    lastsMs: 0,
    radius: 150,
    color: 0x9ad24a,
  },
  // Secret Laboratory
  zero: {
    name: 'PATIENT ZERO',
    short: 'ZERO',
    move: 'adapt',
    shout: 'ADAPTED!',
    hint: 'Learns to shrug off whichever tower hurts it most. Mix them up and it never catches up.',
    health: 2.2,
    speed: 1,
    firstMs: 6000,
    everyMs: 8000,
    windupMs: 900,
    lastsMs: 0,
    radius: 0,
    color: 0x7fe0c8,
  },
};

export const BOSS_RULES = {
  /** A move broken in its wind-up leaves the boss standing this long (snipers get headshots). */
  BROKEN_MS: 1300,
  /** Roadkill hitting sludge or a barricade at full speed. */
  CRASH_MS: 2800,
  RALLY_PACE: 1.75,
  CHARGE_PACE: 8,
  /** Share of a hit that still gets through Ironside's plates. */
  PLATED_DAMAGE: 0.2,
  /** Share of its own full health, and of everyone else's, that a weld puts back. */
  WELD_SELF: 0.07,
  WELD_OTHERS: 0.25,
  /** Damage in the wind-up, as a share of full health, that ruins the weld. */
  WELD_BREAK: 0.05,
  FURY_PACE: 2.3,
  DEVOUR_HEAL: 0.05,
  DEVOUR_MAX: 3,
  /** Share of the hit left once Patient Zero has learnt a tower. */
  ADAPTED_DAMAGE: 0.25,
  EVICT_BASE: 3,
  EVICT_MAX_CALLS: 6,
} as const;
