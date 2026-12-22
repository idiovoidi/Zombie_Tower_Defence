/**
 * Combat / economy balance framework.
 *
 * Tower catalog numbers live in towerConstants.ts; zombie rewards in Zombie.ts.
 * Upgrade scaling and AoE extras are defined here so L1 purchase == authored base stats.
 *
 * Roles (range bands):
 *   Point (150–165): Shotgun, Flame, Sludge
 *   Mid   (200–220): MachineGun, Grenade, Tesla
 *   Long  (~525):    Sniper
 *
 * Economy: kill reward ≈ ~1/50 of a mid-tier tower cost for a basic zombie,
 * so early waves fund placement without snowballing into free max upgrades.
 */

/** Display level is 1..MAX; stat formulas use (level - 1) tiers. */
export const TOWER_MAX_LEVEL = 5;

export const BalanceConstants = {
  TOWER_MAX_LEVEL,

  /**
   * Per-tier multipliers after purchase (tier = upgradeLevel - 1).
   * L1 → ×1.0, L2 → +one tier, … L5 → +4 tiers.
   */
  UPGRADE: {
    /** Default damage growth per tier. */
    DAMAGE_PER_TIER: 0.35,
    /** Default range growth per tier. */
    RANGE_PER_TIER: 0.12,
    /** Default fire-rate growth per tier. */
    FIRE_RATE_PER_TIER: 0.08,
    /** Sniper: smaller range tiers, so a maxed sniper no longer covers the whole map. */
    SNIPER_RANGE_PER_TIER: 0.06,
    /** Machine gun: weaker damage tiers, stronger fire-rate tiers. */
    MG_DAMAGE_PER_TIER: 0.2,
    MG_FIRE_RATE_PER_TIER: 0.22,
    /** Grenade: weaker damage tiers (blast radius carries upgrades). */
    GRENADE_DAMAGE_PER_TIER: 0.15,
  },

  TESLA: {
    /** Max distance for chain lightning jumps (world px). */
    CHAIN_RANGE: 100,
    /** Damage retained per hop. */
    DAMAGE_PER_HOP: 0.65,
  },

  GRENADE: {
    BASE_BLAST_RADIUS: 38,
    BLAST_RADIUS_PER_TIER: 8,
  },
} as const;

/** Convert display level (1-based) to upgrade tiers above base. */
export function upgradeTier(upgradeLevel: number): number {
  return Math.max(0, upgradeLevel - 1);
}

export function scaleStat(base: number, perTier: number, upgradeLevel: number): number {
  return base * (1 + upgradeTier(upgradeLevel) * perTier);
}

/** Sludge pool at a display level: size, how much it slows and how long it lasts. */
export function sludgePoolStats(upgradeLevel: number): {
  radius: number;
  slow: number;
  durationMs: number;
} {
  const tier = upgradeTier(upgradeLevel);
  return { radius: 42 + tier * 5, slow: 0.25 + tier * 0.075, durationMs: 5000 + tier * 900 };
}

/** Each copy of a tower you already have makes the next one of that type this much dearer. */
const COPY_PRICE_GROWTH = 0.12;

/** Price of the next tower of a type when `owned` of them already stand (rounded to $5). */
export function priceForCopy(baseCost: number, owned: number): number {
  return Math.round((baseCost * (1 + COPY_PRICE_GROWTH) ** Math.max(0, owned)) / 5) * 5;
}

/** Cash for clearing a wave. */
export function waveClearBonus(wave: number): number {
  return 60 + wave * 12;
}

const EARLY_CALL = {
  /** The bonus for calling the next wave runs down to nothing over this long. */
  WINDOW_MS: 20_000,
  BASE: 20,
  PER_WAVE: 6,
} as const;

/** Bonus for sending the next wave now, `waitedMs` into the break. */
export function earlyCallBonus(nextWave: number, waitedMs: number): number {
  const left = Math.max(0, 1 - waitedMs / EARLY_CALL.WINDOW_MS);
  return Math.round(((EARLY_CALL.BASE + EARLY_CALL.PER_WAVE * nextWave) * left) / 5) * 5;
}
