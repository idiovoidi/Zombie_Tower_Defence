import { debugMulFloor } from '../debug/debugScale';
import { BalanceConstants, scaleStat, upgradeTier } from './balanceConstants';
import { DebugConstants } from './debugConstants';

/**
 * Tower Constants - Centralized tower stats for easy balancing
 *
 * Base stats are what a freshly placed (level 1) tower uses.
 * Upgrade scaling is in balanceConstants.ts (tiers = level - 1).
 *
 * Prices climb with every copy (priceForCopy), so a few good towers of different kinds beat a
 * field of one kind. Sludge damage is per second to anything standing in the pool.
 */

export type IdleAnimationType =
  | 'none'
  | 'machineGun'
  | 'sniper'
  | 'shotgun'
  | 'flame'
  | 'tesla'
  | 'grenade'
  | 'sludge';

export interface TowerStats {
  cost: number;
  damage: number;
  range: number;
  fireRate: number; // shots per second
  health: number;
  specialAbility?: string;
  upgradeCostMultiplier?: number;
  idleAnimation: IdleAnimationType;
  projectileType: string;
}

export const TowerConstants = {
  // Machine Gun — cheap swarm shredder (mid range, high RoF)
  MACHINE_GUN: {
    cost: 60,
    damage: 7,
    range: 210,
    fireRate: 7,
    health: 120,
    specialAbility: 'High fire rate, upgrades increase speed',
    upgradeCostMultiplier: 0.75,
    idleAnimation: 'machineGun',
    projectileType: 'bullet',
  } as TowerStats,

  // Sniper — long-range single target; high overkill risk on swarms
  SNIPER: {
    cost: 160,
    damage: 105,
    range: 430,
    fireRate: 0.8,
    health: 80,
    specialAbility: 'High single-target damage, armor-piercing',
    upgradeCostMultiplier: 0.75,
    idleAnimation: 'sniper',
    projectileType: 'sniper',
  } as TowerStats,

  // Shotgun — short cone burst
  SHOTGUN: {
    cost: 90,
    damage: 78,
    range: 165,
    fireRate: 0.95,
    health: 100,
    specialAbility: 'Double barrel: 2 quick shots then reload, cone spread',
    upgradeCostMultiplier: 0.75,
    idleAnimation: 'shotgun',
    projectileType: 'shotgun',
  } as TowerStats,

  // Flame — short DoT / area burn (damage is burst; burn carries DPS)
  FLAME: {
    cost: 130,
    damage: 120,
    range: 165,
    fireRate: 0.6,
    health: 90,
    specialAbility: 'Area damage over time, burning effect',
    upgradeCostMultiplier: 0.75,
    idleAnimation: 'flame',
    projectileType: 'flame',
  } as TowerStats,

  // Tesla — mid chain lightning (ST DPS intentionally low; chains add value)
  TESLA: {
    cost: 190,
    damage: 82,
    range: 217,
    fireRate: 1.1,
    health: 110,
    specialAbility: 'Chain lightning, affects multiple targets',
    upgradeCostMultiplier: 0.75,
    idleAnimation: 'tesla',
    projectileType: 'tesla',
  } as TowerStats,

  // Grenade — slow inaccurate blast (ST weak; clumps are the job)
  GRENADE: {
    cost: 180,
    damage: 165,
    range: 235,
    fireRate: 0.42,
    health: 95,
    specialAbility: 'Explosive area damage, inaccurate arc (RNG cone)',
    upgradeCostMultiplier: 0.75,
    idleAnimation: 'grenade',
    projectileType: 'grenade',
  } as TowerStats,

  // Sludge — pure CC
  SLUDGE: {
    cost: 100,
    damage: 14,
    range: 170,
    fireRate: 0.3,
    health: 110,
    specialAbility: 'Creates toxic pools that slow zombies',
    upgradeCostMultiplier: 0.6,
    idleAnimation: 'sludge',
    projectileType: 'sludge',
  } as TowerStats,

  // Floodlight — never shoots; lights zombies up and speeds up its neighbours (floodlight.ts)
  FLOODLIGHT: {
    cost: 140,
    damage: 0,
    range: 185,
    fireRate: 0,
    health: 100,
    specialAbility: 'Lights hidden zombies and speeds up the towers beside it',
    upgradeCostMultiplier: 0.6,
    idleAnimation: 'none',
    projectileType: 'none',
  } as TowerStats,
};

/**
 * Get tower stats by type name
 */
export function getTowerStats(type: string): TowerStats | undefined {
  switch (type) {
    case 'MachineGun':
      return TowerConstants.MACHINE_GUN;
    case 'Sniper':
      return TowerConstants.SNIPER;
    case 'Shotgun':
      return TowerConstants.SHOTGUN;
    case 'Flame':
      return TowerConstants.FLAME;
    case 'Tesla':
      return TowerConstants.TESLA;
    case 'Grenade':
      return TowerConstants.GRENADE;
    case 'Sludge':
      return TowerConstants.SLUDGE;
    case 'Floodlight':
      return TowerConstants.FLOODLIGHT;
    default:
      return undefined;
  }
}

function withTowerStats<T>(type: string, fn: (stats: TowerStats) => T, defaultValue: T): T {
  const stats = getTowerStats(type);
  if (!stats) {
    return defaultValue;
  }
  return fn(stats);
}

/**
 * Calculate tower damage with upgrades.
 * Level 1 uses base damage; further levels add tiers from BalanceConstants.
 */
export function calculateTowerDamage(type: string, upgradeLevel: number): number {
  return withTowerStats(
    type,
    stats => {
      const { UPGRADE } = BalanceConstants;
      let perTier: number = UPGRADE.DAMAGE_PER_TIER;
      if (type === 'MachineGun') {
        perTier = UPGRADE.MG_DAMAGE_PER_TIER;
      } else if (type === 'Grenade') {
        perTier = UPGRADE.GRENADE_DAMAGE_PER_TIER;
      }
      return Math.floor(scaleStat(stats.damage, perTier, upgradeLevel));
    },
    0
  );
}

/**
 * Calculate tower range with upgrades (L1 = base range).
 */
export function calculateTowerRange(type: string, upgradeLevel: number): number {
  return withTowerStats(
    type,
    stats =>
      Math.floor(
        scaleStat(
          stats.range,
          type === 'Sniper'
            ? BalanceConstants.UPGRADE.SNIPER_RANGE_PER_TIER
            : BalanceConstants.UPGRADE.RANGE_PER_TIER,
          upgradeLevel
        )
      ),
    0
  );
}

/**
 * Calculate tower fire rate with upgrades (L1 = base fire rate).
 */
export function calculateTowerFireRate(type: string, upgradeLevel: number): number {
  return withTowerStats(
    type,
    stats => {
      const perTier =
        type === 'MachineGun'
          ? BalanceConstants.UPGRADE.MG_FIRE_RATE_PER_TIER
          : BalanceConstants.UPGRADE.FIRE_RATE_PER_TIER;
      return scaleStat(stats.fireRate, perTier, upgradeLevel);
    },
    0
  );
}

/**
 * Calculate upgrade cost for the next upgrade at the given level.
 * Formula: baseCost × (upgradeLevel + 1) × upgradeCostMultiplier × debug multiplier
 */
export function calculateUpgradeCost(type: string, upgradeLevel: number): number {
  return withTowerStats(
    type,
    stats => {
      const multiplier = stats.upgradeCostMultiplier || 0.75;
      const cost = Math.floor(stats.cost * (upgradeLevel + 1) * multiplier);
      return debugMulFloor(cost, DebugConstants.UPGRADE_COST_MULTIPLIER);
    },
    0
  );
}

/** Grenade blast radius at the given display level. */
export function calculateGrenadeBlastRadius(upgradeLevel: number): number {
  const { BASE_BLAST_RADIUS, BLAST_RADIUS_PER_TIER } = BalanceConstants.GRENADE;
  return BASE_BLAST_RADIUS + upgradeTier(upgradeLevel) * BLAST_RADIUS_PER_TIER;
}
