import { GameConfig } from './gameConfig';

/**
 * Every number that describes a zombie type, in one place. The game, the wave planner and the
 * balance simulator all read this table.
 */
export interface ZombieTypeStats {
  /** Health on wave 1 of an ungrown run (see ZombieStats for per-wave growth). */
  health: number;
  /** Walking speed in px per second. */
  speed: number;
  /** Money for the kill. */
  reward: number;
  /** Survivors lost if it reaches the camp. */
  campDamage: number;
  /** Rough cost to a wave's budget: 1 is a plain walker (see levelWaves). */
  threat: number;
  /** Gap between members of one pack, in ms. */
  packGapMs: number;
  /** Short name for previews and banners. */
  label: string;
  /** What the player needs to know, in a few words. */
  hint: string;
  elite?: boolean;
}

const T = GameConfig.ZOMBIE_TYPES;

const ZOMBIE_TYPES: Readonly<Record<string, ZombieTypeStats>> = {
  [T.BASIC]: {
    health: 500,
    speed: 34,
    reward: 6,
    campDamage: 1,
    threat: 1,
    packGapMs: 750,
    label: 'WALKER',
    hint: 'No surprises',
  },
  [T.FAST]: {
    health: 350,
    speed: 66,
    reward: 7,
    campDamage: 1,
    threat: 0.9,
    packGapMs: 480,
    label: 'RUNNER',
    hint: 'Quick, weak to shotguns and tesla',
  },
  [T.TANK]: {
    health: 2500,
    speed: 18,
    reward: 34,
    campDamage: 5,
    threat: 5,
    packGapMs: 2400,
    label: 'TANK',
    hint: 'Smashes towers it passes',
  },
  [T.ARMORED]: {
    health: 1500,
    speed: 27,
    reward: 20,
    campDamage: 3,
    threat: 3,
    packGapMs: 1200,
    label: 'ARMORED',
    hint: 'Bullets bounce until a grenade cracks it',
  },
  [T.SWARM]: {
    health: 250,
    speed: 42,
    reward: 3,
    campDamage: 1,
    threat: 0.5,
    packGapMs: 270,
    label: 'SWARMER',
    hint: 'Comes in crowds, use area damage',
  },
  [T.STEALTH]: {
    health: 600,
    speed: 44,
    reward: 11,
    campDamage: 2,
    threat: 1.5,
    packGapMs: 700,
    label: 'STALKER',
    hint: 'Hidden until it is close, hit or slimed',
  },
  [T.MECHANICAL]: {
    health: 1200,
    speed: 36,
    reward: 18,
    campDamage: 4,
    threat: 2.6,
    packGapMs: 1000,
    label: 'MACHINE',
    hint: 'Shrugs off fire, fries under tesla',
  },
  [T.BOSS]: {
    health: 5000,
    speed: 13,
    reward: 150,
    campDamage: 10,
    threat: 14,
    packGapMs: 5000,
    label: 'BOSS',
    hint: 'Calls a horde as it walks',
    elite: true,
  },
  [T.NECRO_TANK]: {
    health: 10000,
    speed: 14,
    reward: 200,
    campDamage: 8,
    threat: 20,
    packGapMs: 8000,
    label: 'NECRO TANK',
    hint: 'Raises the dead around it, burn it',
    elite: true,
  },
};

const FALLBACK = ZOMBIE_TYPES[T.BASIC];

export function zombieType(type: string): ZombieTypeStats {
  return ZOMBIE_TYPES[type] ?? FALLBACK;
}
