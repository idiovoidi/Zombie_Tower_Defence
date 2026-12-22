import { DebugConstants } from '../config/debugConstants';
import { zombieType } from '../config/zombieTypes';
import { debugMulFloor } from '../debug/debugScale';

/**
 * ZombieStats - Static utility for calculating zombie statistics
 * This file is separate from WaveManager to avoid circular dependencies
 */
// biome-ignore lint/complexity/noStaticOnlyClass: Stateless utility for stats
export class ZombieStats {
  /** Extra health per wave after the first, for the current run (0.2 = +20% per wave). */
  private static waveHealthGrowth = 0;
  /** A daily twist on every zombie of the run. */
  private static twist = { health: 1, speed: 1 };

  /** Set by the game at the start of a run from the level's difficulty. */
  public static setWaveHealthGrowth(growth: number): void {
    ZombieStats.waveHealthGrowth = Math.max(0, growth);
  }

  public static setTwist(health: number, speed: number): void {
    ZombieStats.twist = { health, speed };
  }

  /** Walking speed of a type in this run. */
  public static getSpeed(type: string): number {
    return zombieType(type).speed * ZombieStats.twist.speed;
  }

  public static getWaveHealthGrowth(): number {
    return ZombieStats.waveHealthGrowth;
  }

  /**
   * Calculate zombie health based on type and wave number
   */
  public static calculateZombieHealth(type: string, wave: number): number {
    const baseHealth = zombieType(type).health;

    // Scale health based on wave: a little flat growth, plus the run's per-wave growth so late
    // waves keep pace with a fully built defence (see WaveManager.FINAL_WAVE_TOUGHNESS)
    const growth = 1 + ZombieStats.waveHealthGrowth * Math.max(0, wave - 1);
    const health = Math.floor((baseHealth + wave * 15) * growth * ZombieStats.twist.health);
    return Math.max(1, debugMulFloor(health, DebugConstants.ZOMBIE_HEALTH_MULTIPLIER));
  }
}
