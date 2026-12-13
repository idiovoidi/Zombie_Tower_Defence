import { Container } from 'pixi.js';
import { describe, expect, it, vi } from 'vitest';
import { WaveManager } from '../src/managers/WaveManager';
import { ZombieManager } from '../src/managers/ZombieManager';

vi.mock('../src/utils/BloodParticleSystem', () => ({
  BloodParticleSystem: class {
    update(): void {
      /* mock */
    }
  },
}));
vi.mock('../src/managers/CorpseManager', () => ({
  CorpseManager: class {
    update(): void {
      /* mock */
    }
  },
}));

function runWave(wave = 1, frames = 3000, frameMs = 16.67): { total: number; times: number[] } {
  const waveManager = new WaveManager();
  while (waveManager.getCurrentWave() < wave) {
    waveManager.nextWave();
  }
  const zombieManager = new ZombieManager(new Container(), waveManager, {} as never);
  const times: number[] = [];
  let t = 0;
  // Record spawn times instead of building real zombies
  (zombieManager as unknown as { spawnZombie: () => void }).spawnZombie = () => times.push(t);
  zombieManager.startWave();
  const total = (zombieManager as unknown as { spawnQueue: unknown[] }).spawnQueue.length;
  for (let i = 0; i < frames; i++) {
    t += frameMs;
    zombieManager.update(frameMs);
  }
  return { total, times };
}

describe('Zombie spawn timing', () => {
  it('spreads a wave out over seconds, not all at once', () => {
    const { total, times } = runWave(1);
    expect(total).toBeGreaterThan(1);
    expect(times).toHaveLength(total);
    // Wave intervals are seconds; the gap between spawns must be at least the 0.5s minimum
    for (let i = 1; i < times.length; i++) {
      expect(times[i] - times[i - 1]).toBeGreaterThanOrEqual(480);
    }
  });

  it('finishes a wave with no zombies instead of spawning forever', () => {
    const waveManager = new WaveManager();
    vi.spyOn(waveManager, 'getCurrentWaveZombies').mockReturnValue([]);
    const zombieManager = new ZombieManager(new Container(), waveManager, {} as never);
    zombieManager.startWave();
    expect(zombieManager.isWaveComplete()).toBe(true);
  });
});
