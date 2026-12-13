import { afterEach, describe, expect, test, vi } from 'vitest';
import { WaveManager } from '../src/managers/WaveManager';
import { ZombieStats } from '../src/utils/ZombieStats';

vi.mock('pixi.js');

describe('zombie health growth per wave', () => {
  afterEach(() => ZombieStats.setWaveHealthGrowth(0));

  test('no growth leaves the old health curve', () => {
    ZombieStats.setWaveHealthGrowth(0);
    expect(ZombieStats.calculateZombieHealth('Basic', 10)).toBe(500 + 10 * 15);
  });

  test('the final wave reaches the difficulty toughness, the first wave is unchanged', () => {
    const growth = WaveManager.healthGrowthPerWave('Hard', 15);
    ZombieStats.setWaveHealthGrowth(growth);
    expect(ZombieStats.calculateZombieHealth('Basic', 1)).toBe(515);
    const last = ZombieStats.calculateZombieHealth('Basic', 15);
    expect(last / (500 + 15 * 15)).toBeCloseTo(WaveManager.FINAL_WAVE_TOUGHNESS.Hard, 2);
  });

  test('endless levels grow at a steady rate', () => {
    expect(WaveManager.healthGrowthPerWave('Nightmare')).toBeGreaterThan(0);
    expect(WaveManager.healthGrowthPerWave('Easy', 10)).toBeLessThan(
      WaveManager.healthGrowthPerWave('Normal', 10)
    );
  });
});
