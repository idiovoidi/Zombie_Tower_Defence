/**
 * Zombie Damage Resistance Configuration
 *
 * Defines damage modifiers for each zombie type against each tower type.
 * - Values > 1.0 = Weakness (takes more damage)
 * - Values < 1.0 = Resistance (takes less damage)
 * - Value = 1.0 = Normal damage
 */

export type ZombieType =
  | 'BASIC'
  | 'FAST'
  | 'TANK'
  | 'ARMORED'
  | 'SWARM'
  | 'STEALTH'
  | 'MECHANICAL'
  | 'BOSS'
  | 'NECRO_TANK';
export type TowerType = 'MACHINE_GUN' | 'SNIPER' | 'SHOTGUN' | 'FLAME' | 'TESLA' | 'GRENADE';

type DamageModifierMap = {
  [key in ZombieType]: {
    [key in TowerType]: number;
  };
};

/**
 * Damage modifier matrix
 * zombie.getDamageModifier(towerType) returns the multiplier
 */
const DAMAGE_MODIFIERS: DamageModifierMap = {
  // Basic Zombie - No special resistances or weaknesses
  BASIC: {
    MACHINE_GUN: 1.0,
    SNIPER: 1.0,
    SHOTGUN: 1.0,
    FLAME: 1.0,
    TESLA: 1.0,
    GRENADE: 1.0, // Normal explosive damage
  },

  // Fast Zombie - Weak to spread/instant, resistant to sustained
  FAST: {
    MACHINE_GUN: 0.9, // Harder to hit moving target
    SNIPER: 0.75, // Harder to hit moving target
    SHOTGUN: 1.25, // Spread catches fast targets
    FLAME: 0.75, // Runs through fire quickly
    TESLA: 1.25, // Instant hit, no dodging
    GRENADE: 1.15, // Area damage catches fast targets
  },

  // Tank Zombie - Weak to high damage/sustained, resistant to rapid fire
  TANK: {
    MACHINE_GUN: 0.7, // Bullets bounce off armor
    SNIPER: 1.2, // Armor-piercing rounds
    SHOTGUN: 0.8, // Pellets less effective
    FLAME: 1.4, // Sustained burn damage
    TESLA: 1.0, // Normal effectiveness
    GRENADE: 1.3, // High explosive damage effective
  },

  // Armored Zombie - Weak to armor-piercing/electricity, resistant to bullets/fire
  ARMORED: {
    MACHINE_GUN: 0.5, // Armor deflects bullets
    SNIPER: 1.15, // Armor-piercing
    SHOTGUN: 0.85, // Armor absorbs pellets
    FLAME: 0.25, // Heat-resistant armor
    TESLA: 1.2, // Electricity bypasses armor
    GRENADE: 1.5, // Explosives shred armor
  },

  // Swarm Zombie - Weak to area damage, resistant to single-target
  SWARM: {
    MACHINE_GUN: 1.2, // Bullet spray cuts through crowds
    SNIPER: 0.5, // Overkill, wasted damage
    SHOTGUN: 1.5, // Spread hits multiple
    FLAME: 1.4, // Area damage
    TESLA: 1.3, // Chain lightning
    GRENADE: 1.6, // Explosive area damage devastating to swarms
  },

  // Stealth Zombie - Weak to auto-targeting, resistant to precision
  STEALTH: {
    MACHINE_GUN: 0.95, // Slightly harder to track
    SNIPER: 0.7, // Hard to target precisely
    SHOTGUN: 1.15, // Spread coverage
    FLAME: 1.3, // Reveals and burns
    TESLA: 1.25, // Auto-targeting
    GRENADE: 1.2, // Area damage doesn't need precision
  },

  // Mechanical Zombie - VERY weak to electricity, VERY resistant to fire
  MECHANICAL: {
    MACHINE_GUN: 0.8, // Metal plating
    SNIPER: 1.0, // Precision targeting weak points
    SHOTGUN: 0.85, // Armor plating
    FLAME: 0.5, // Heat-resistant metal
    TESLA: 2.0, // Electricity fries circuits
    GRENADE: 0.9, // Metal frame absorbs some blast
  },

  // Boss Zombie - Massive threat; shrug off light weapons, weak to heavy hitters
  BOSS: {
    MACHINE_GUN: 0.5, // Bullets barely scratch hide
    SNIPER: 1.25, // Armor-piercing weak points
    SHOTGUN: 0.6, // Pellets scatter harmlessly
    FLAME: 1.1, // Slight fire vulnerability
    TESLA: 1.5, // High-voltage staggers
    GRENADE: 1.6, // Explosives crack the shell
  },

  // Necro Tank - Bone-plated mini-boss; flame cracks armor, then becomes less effective
  NECRO_TANK: {
    MACHINE_GUN: 0.4, // Heavy necrotic hide absorbs bullets
    SNIPER: 1.3, // Headshots disrupt necromantic energy
    SHOTGUN: 0.7, // Pellets scatter on bone plating
    FLAME: 2.0, // Burns armor off (flips to 0.8× after shed in subclass)
    TESLA: 1.4, // Electricity disrupts reanimation
    GRENADE: 1.2, // Explosives crack bone armor
  },
};

/**
 * Convert tower type string to TowerType enum
 * Handles conversion from GameConfig format (e.g., 'MachineGun') to resistance format (e.g., 'MACHINE_GUN')
 */
export function convertToTowerType(towerTypeString: string): TowerType {
  // Convert camelCase to UPPER_SNAKE_CASE
  const converted = towerTypeString
    .replace(/([A-Z])/g, '_$1')
    .toUpperCase()
    .replace(/^_/, '') as TowerType;
  return converted;
}

/**
 * Convert zombie type string to ZombieType enum
 * Handles GameConfig format (e.g., 'NecroTank') → 'NECRO_TANK'
 */
export function convertToZombieType(zombieTypeString: string): ZombieType {
  return zombieTypeString
    .replace(/([A-Z])/g, '_$1')
    .toUpperCase()
    .replace(/^_/, '') as ZombieType;
}

/**
 * Get damage modifier for a zombie type against a tower type
 */
export function getDamageModifier(zombieType: ZombieType, towerType: TowerType): number {
  return DAMAGE_MODIFIERS[zombieType]?.[towerType] ?? 1.0;
}
