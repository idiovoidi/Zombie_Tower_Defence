import type { DailyWaves } from '../config/daily';
import { DebugConstants } from '../config/debugConstants';
import { GameConfig } from '../config/gameConfig';
import {
  buildDefaultWaveTable,
  SPAWN_INTERVAL_SCALE,
  shouldIncludeNecroTank,
  type ZombieGroup,
} from '../config/waveTable';
import { createSeededRandom } from '../utils/seededRandom';
import { ZombieStats } from '../utils/ZombieStats';
import {
  countByType,
  hasLevelPlan,
  planDailyWave,
  planWave,
  type Squad,
  type TypeCount,
  type WavePlan,
} from './wavePlanner';

export type { ZombieGroup };

/**
 * Which zombies come, when. Campaign levels follow their own plan (wavePlanner); custom maps use
 * the shared wave table plus whatever the map's author changed.
 */
export class WaveManager {
  /** Multiplier on authored spawn intervals (wider spacing between zombies). */
  public static readonly SPAWN_INTERVAL_SCALE = SPAWN_INTERVAL_SCALE;

  /**
   * Level difficulty -> horde pressure. Scales zombie counts up and spawn intervals down
   * (harder = more zombies, arriving closer together).
   */
  public static readonly DIFFICULTY_SCALE: Readonly<
    Record<'Easy' | 'Normal' | 'Hard' | 'Nightmare', number>
  > = {
    Easy: 0.9,
    Normal: 1.0,
    Hard: 1.1,
    Nightmare: 1.2,
  };

  /**
   * Level difficulty -> how many times tougher zombies are on a level's final wave than on its
   * first. Without this, health barely grew while kill money did, so a built-up defence won every
   * level with nothing leaking (tests/CampaignBalanceSim.test.ts). Tuned with that simulator: a
   * strong player wins every level, a lighter defence struggles from Hard up. Nightmare was 3.2
   * until the bot playtest finished those levels with $10,000+ unspent and a casual defence won
   * Factory Complex; at 3.6 a strong player still wins every Nightmare level.
   */
  public static readonly FINAL_WAVE_TOUGHNESS: Readonly<
    Record<'Easy' | 'Normal' | 'Hard' | 'Nightmare', number>
  > = {
    Easy: 2,
    Normal: 3,
    Hard: 3.5,
    Nightmare: 3.6,
  };

  /** Endless levels grow as if they were this long. */
  private static readonly ENDLESS_REFERENCE_WAVES = 22;

  /** Extra zombie health per wave after the first, so the final wave hits FINAL_WAVE_TOUGHNESS. */
  public static healthGrowthPerWave(
    difficulty: 'Easy' | 'Normal' | 'Hard' | 'Nightmare',
    totalWaves?: number
  ): number {
    const toughness = WaveManager.FINAL_WAVE_TOUGHNESS[difficulty] ?? 1;
    const waves = totalWaves ?? WaveManager.ENDLESS_REFERENCE_WAVES;
    return (toughness - 1) / Math.max(1, waves - 1);
  }

  private currentWave: number;
  private waveData: Map<number, ZombieGroup[]>;
  /** Sparse per-wave overrides from custom maps; null means use built-in table. */
  private waveOverrides: Map<number, ZombieGroup[]> | null;
  /** Per-level pressure from the level's difficulty label (1 = Normal). */
  private baseDifficulty = 1.0;
  /** Campaign level whose plan is running, or null for the shared wave table. */
  private planLevel: string | null = null;
  /** The daily run in progress; it wins over planLevel. */
  private daily: DailyWaves | null = null;

  constructor() {
    this.currentWave = 1;
    this.waveData = buildDefaultWaveTable();
    this.waveOverrides = null;
  }

  /** Necro Tank appears on wave 12, then every 5th wave from 15 onward. */
  public static shouldIncludeNecroTank(wave: number): boolean {
    return shouldIncludeNecroTank(wave);
  }

  private static isEliteZombieType(type?: string): boolean {
    return type === GameConfig.ZOMBIE_TYPES.BOSS || type === GameConfig.ZOMBIE_TYPES.NECRO_TANK;
  }

  /**
   * Set sparse wave composition overrides (custom maps).
   * Waves without an override fall back to the built-in table.
   */
  public setWaveOverrides(overrides: Map<number, ZombieGroup[]> | null): void {
    if (!overrides) {
      this.waveOverrides = null;
      return;
    }
    this.waveOverrides = new Map(
      Array.from(overrides.entries()).map(([wave, groups]) => [wave, groups.map(g => ({ ...g }))])
    );
  }

  public clearWaveOverrides(): void {
    this.waveOverrides = null;
  }

  // Get zombie groups for current wave
  public getCurrentWaveZombies(): ZombieGroup[] {
    return this.getZombiesForWave(this.currentWave);
  }

  /** Composition for a specific wave (honors custom overrides). */
  public getZombiesForWave(wave: number): ZombieGroup[] {
    const override = this.waveOverrides?.get(wave);
    if (override) {
      return override.map(g => ({ ...g }));
    }
    return this.waveData.get(wave) ?? WaveManager.beyondTable(this.waveData, wave);
  }

  /**
   * Waves past the built-in table (Endless): repeat the last 20-wave block with
   * 5% more zombies per wave beyond it, so the run keeps going and keeps rising.
   */
  public static beyondTable(table: Map<number, ZombieGroup[]>, wave: number): ZombieGroup[] {
    const last = table.size;
    if (wave <= last || last < 20) {
      return [];
    }
    const source = table.get(last - 19 + ((wave - last - 1) % 20)) ?? [];
    const scale = 1 + (wave - last) * 0.05;
    return source.map(g => ({
      ...g,
      count:
        g.type === GameConfig.ZOMBIE_TYPES.BOSS
          ? g.count + Math.floor((wave - last) / 20)
          : Math.ceil(g.count * scale),
    }));
  }

  /** Built-in composition for a wave (ignores custom overrides). Useful for editor copy-from-default. */
  public getDefaultWaveZombies(wave: number): ZombieGroup[] {
    return (this.waveData.get(wave) || []).map(g => ({ ...g }));
  }

  /** Follow a campaign level's own waves (anything else falls back to the shared table). */
  public setLevel(levelId: string | null): void {
    this.planLevel = levelId !== null && hasLevelPlan(levelId) ? levelId : null;
    this.daily = null;
  }

  /** Follow the daily challenge's waves. */
  public setDaily(daily: DailyWaves): void {
    this.daily = daily;
  }

  private plan(wave: number): WavePlan | null {
    if (this.daily) {
      return planDailyWave(this.daily, wave, this.baseDifficulty);
    }
    return this.planLevel === null ? null : planWave(this.planLevel, wave, this.baseDifficulty);
  }

  /** The packs of a wave, in spawn order, with their timing. */
  public getSquads(wave: number): Squad[] {
    return this.plan(wave)?.squads ?? this.squadsFromTable(wave);
  }

  /** Name of a set-piece wave, if this is one. */
  public getWaveTitle(wave: number): string | null {
    return this.plan(wave)?.title ?? null;
  }

  /** How many of each type a wave brings, as they will actually spawn. */
  public getWaveCounts(wave: number): TypeCount[] {
    return countByType(this.getSquads(wave));
  }

  /**
   * The shared table lists groups; mix them into short packs so types arrive together instead of
   * one group after another.
   */
  private squadsFromTable(wave: number): Squad[] {
    const rand = createSeededRandom(wave * 7919 + 13);
    const packs: Array<{ type: string; count: number; gapMs: number; key: number }> = [];
    const groups =
      wave === this.currentWave ? this.getCurrentWaveZombies() : this.getZombiesForWave(wave);
    for (const group of groups) {
      let left = this.calculateZombieCount(group.count, wave, group.type);
      const gapMs = this.calculateSpawnRate(group.spawnInterval, wave, group.type) * 1000;
      while (left > 0) {
        const count = Math.min(left, 2 + Math.floor(rand() * 4));
        packs.push({ type: group.type, count, gapMs, key: rand() });
        left -= count;
      }
    }
    packs.sort((a, b) => a.key - b.key);
    let atMs = 0;
    return packs.map(({ type, count, gapMs }) => {
      const squad = { type, count, gapMs, atMs };
      atMs += count * gapMs;
      return squad;
    });
  }

  // Advance to next wave
  public nextWave(): void {
    this.currentWave++;
  }

  // Reset wave manager to initial state (for new game)
  public reset(startWave = 1): void {
    this.currentWave = Math.max(1, Math.floor(startWave));
    // Intentionally keep waveOverrides — they belong to the active custom map session.
  }

  // Get current wave number
  public getCurrentWave(): number {
    return this.currentWave;
  }

  // Calculate zombie health based on wave number and type
  public static calculateZombieHealth(type: string, wave: number): number {
    return ZombieStats.calculateZombieHealth(type, wave);
  }

  /** Set the level's base difficulty (see DIFFICULTY_SCALE). Survives reset(). */
  public setBaseDifficulty(scale: number): void {
    this.baseDifficulty = scale > 0 ? scale : 1.0;
  }

  public getBaseDifficulty(): number {
    return this.baseDifficulty;
  }

  // Calculate spawn rate with scaling (from design document)
  public calculateSpawnRate(baseInterval: number, wave: number, type?: string): number {
    // Elites stay spaced out — milder interval decay than the horde
    const isElite = WaveManager.isEliteZombieType(type);
    const decayBase = isElite ? 0.98 : 0.95;
    const minInterval = isElite ? 4.0 : 0.5;
    const scaledInterval = (baseInterval * decayBase ** wave) / this.baseDifficulty;
    // ZOMBIE_SPAWN_RATE_MULTIPLIER: lower = fewer spawns (longer interval)
    const debugFactor =
      DebugConstants.ENABLED && DebugConstants.ZOMBIE_SPAWN_RATE_MULTIPLIER > 0
        ? 1 / DebugConstants.ZOMBIE_SPAWN_RATE_MULTIPLIER
        : 1;
    return Math.max(minInterval, scaledInterval * debugFactor);
  }

  // Calculate zombie count with scaling (from design document)
  public calculateZombieCount(baseCount: number, wave: number, type?: string): number {
    // Elites are singletons — skip horde exponential scaling
    if (WaveManager.isEliteZombieType(type)) {
      let count = baseCount;
      // Extra Boss only on milestone waves (Necro Tank stays at base count)
      if (type === GameConfig.ZOMBIE_TYPES.BOSS && wave % 10 === 0) {
        count += 1;
      }
      return Math.max(baseCount > 0 ? 1 : 0, Math.floor(count));
    }

    let count = baseCount * 1.08 ** wave * this.baseDifficulty;

    // 20% spikes every 5 waves
    if (wave % 5 === 0) {
      count *= 1.2;
    }

    // A group that asks for zombies always spawns at least one
    return Math.max(baseCount > 0 ? 1 : 0, Math.floor(count));
  }
}
