import { DebugConstants } from '../config/debugConstants';
import { GameConfig } from '../config/gameConfig';
import { debugMulFloor } from '../debug/debugScale';

/**
 * ZombieStats - Static utility for calculating zombie statistics
 * This file is separate from WaveManager to avoid circular dependencies
 */
// biome-ignore lint/complexity/noStaticOnlyClass: Stateless utility for stats
export class ZombieStats {
  /** Extra health per wave after the first, for the current run (0.2 = +20% per wave). */
  private static waveHealthGrowth = 0;

  /** Set by the game at the start of a run from the level's difficulty. */
  public static setWaveHealthGrowth(growth: number): void {
    ZombieStats.waveHealthGrowth = Math.max(0, growth);
  }

  public static getWaveHealthGrowth(): number {
    return ZombieStats.waveHealthGrowth;
  }

  /**
   * Calculate zombie health based on type and wave number
   */
  public static calculateZombieHealth(type: string, wave: number): number {
    let baseHealth = 500;

    switch (type) {
      case GameConfig.ZOMBIE_TYPES.BASIC:
        baseHealth = 500;
        break;
      case GameConfig.ZOMBIE_TYPES.FAST:
        baseHealth = 350;
        break;
      case GameConfig.ZOMBIE_TYPES.TANK:
        baseHealth = 2500;
        break;
      case GameConfig.ZOMBIE_TYPES.ARMORED:
        baseHealth = 1500;
        break;
      case GameConfig.ZOMBIE_TYPES.SWARM:
        baseHealth = 250;
        break;
      case GameConfig.ZOMBIE_TYPES.STEALTH:
        baseHealth = 600;
        break;
      case GameConfig.ZOMBIE_TYPES.MECHANICAL:
        baseHealth = 1200;
        break;
      case GameConfig.ZOMBIE_TYPES.BOSS:
        baseHealth = 5000;
        break;
      case GameConfig.ZOMBIE_TYPES.NECRO_TANK:
        baseHealth = 10000;
        break;
    }

    // Scale health based on wave: a little flat growth, plus the run's per-wave growth so late
    // waves keep pace with a fully built defence (see WaveManager.FINAL_WAVE_TOUGHNESS)
    const growth = 1 + ZombieStats.waveHealthGrowth * Math.max(0, wave - 1);
    const health = Math.floor((baseHealth + wave * 15) * growth);
    return Math.max(1, debugMulFloor(health, DebugConstants.ZOMBIE_HEALTH_MULTIPLIER));
  }

  /**
   * Calculate zombie damage based on type and wave number
   */
  public static calculateZombieDamage(type: string, wave: number): number {
    let baseDamage = 10;

    switch (type) {
      case GameConfig.ZOMBIE_TYPES.BASIC:
        baseDamage = 10;
        break;
      case GameConfig.ZOMBIE_TYPES.FAST:
        baseDamage = 15;
        break;
      case GameConfig.ZOMBIE_TYPES.TANK:
        baseDamage = 25;
        break;
      case GameConfig.ZOMBIE_TYPES.ARMORED:
        baseDamage = 20;
        break;
      case GameConfig.ZOMBIE_TYPES.SWARM:
        baseDamage = 8;
        break;
      case GameConfig.ZOMBIE_TYPES.STEALTH:
        baseDamage = 12;
        break;
      case GameConfig.ZOMBIE_TYPES.MECHANICAL:
        baseDamage = 18;
        break;
      case GameConfig.ZOMBIE_TYPES.BOSS:
        baseDamage = 40;
        break;
      case GameConfig.ZOMBIE_TYPES.NECRO_TANK:
        baseDamage = 35;
        break;
    }

    // Scale damage slightly with wave
    return Math.floor(baseDamage + wave * 0.5);
  }
}
