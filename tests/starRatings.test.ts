import { describe, expect, it } from 'vitest';
import { CampaignProgress, starsForWin, starText } from '../src/managers/CampaignProgress';
import type { LevelData } from '../src/managers/LevelManager';
import { describeCampaignLevel } from '../src/ui/levelCardInfo';

function memoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
  };
}

describe('star ratings', () => {
  it('gives 3 for no lives lost, 2 for half kept, 1 otherwise', () => {
    expect(starsForWin(20, 20)).toBe(3);
    expect(starsForWin(19, 20)).toBe(2);
    expect(starsForWin(10, 20)).toBe(2);
    expect(starsForWin(9, 20)).toBe(1);
    expect(starText(2)).toBe('★★☆');
  });

  it('keeps the best rating and survives reload', () => {
    const storage = memoryStorage();
    const progress = new CampaignProgress(storage);
    expect(progress.recordStars('a', 2)).toBe(true);
    expect(progress.recordStars('a', 1)).toBe(false);
    expect(progress.recordStars('a', 3)).toBe(true);
    expect(new CampaignProgress(storage).getStars('a')).toBe(3);
  });

  it('shows stars on a cleared level card', () => {
    const level = { id: 'a', difficulty: 'easy', totalWaves: 10 } as unknown as LevelData;
    const text = describeCampaignLevel(level, {
      isCompleted: () => true,
      bestWave: () => 10,
      stars: () => 2,
    });
    expect(text).toContain('★★☆ CLEARED');
  });
});
