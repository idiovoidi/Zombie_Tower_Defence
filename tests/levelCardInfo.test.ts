import { describe, expect, test } from 'vitest';
import type { LevelData } from '../src/managers/LevelManager';
import { levelCardStatus, wavesText } from '../src/ui/levelCardInfo';

const level = (over: Partial<LevelData> = {}): LevelData => ({
  id: 'level3',
  name: 'Urban Maze',
  description: '',
  map: 'city',
  difficulty: 'Hard',
  startingMoney: 600,
  startingLives: 60,
  totalWaves: 15,
  ...over,
});

describe('level cards', () => {
  test('say how many waves, or that there is no end', () => {
    expect(wavesText(level())).toBe('15 waves');
    expect(wavesText(level({ totalWaves: undefined }))).toBe('Endless');
  });

  test('completed levels show CLEARED, otherwise the best wave if any', () => {
    expect(levelCardStatus(level(), { isCompleted: () => true, bestWave: () => 15 }).text).toBe(
      'CLEARED'
    );
    expect(levelCardStatus(level(), { isCompleted: () => false, bestWave: () => 7 }).text).toBe(
      'BEST WAVE 7'
    );
    expect(levelCardStatus(level(), { isCompleted: () => false, bestWave: () => 0 }).text).toBe(
      'NEW'
    );
  });

  test('locked levels say LOCKED regardless of earlier progress', () => {
    expect(
      levelCardStatus(level(), {
        isCompleted: () => false,
        bestWave: () => 3,
        isUnlocked: () => false,
      }).text
    ).toBe('LOCKED');
  });
});
