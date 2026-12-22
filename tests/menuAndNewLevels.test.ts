import { describe, expect, test } from 'vitest';
import { CampaignProgress, type ProgressStorage } from '../src/managers/CampaignProgress';
import { CAMPAIGN_ORDER, type LevelData, LevelManager } from '../src/managers/LevelManager';
import { MapManager } from '../src/managers/MapManager';
import { campaignSummary, describeLevelDetail, levelCardStatus } from '../src/ui/levelCardInfo';
import { menuProgress } from '../src/ui/menuData';

function memoryStorage(): ProgressStorage {
  const data: Record<string, string> = {};
  return {
    getItem: key => data[key] ?? null,
    setItem: (key, value) => {
      data[key] = value;
    },
  };
}

const fresh = () => new LevelManager(new MapManager(), new CampaignProgress(memoryStorage()));

describe('new levels', () => {
  test('Crossroads, Switchback Hill and Twin Forks exist with their own maps', () => {
    const lm = fresh();
    const maps = new MapManager();
    for (const [id, map] of [
      ['level9', 'crossroads'],
      ['level10', 'switchback'],
      ['level11', 'twinforks'],
    ]) {
      const level = lm.getLevel(id);
      expect(level?.map).toBe(map);
      expect(maps.getPathPreview(map)?.segments.length).toBeGreaterThan(5);
    }
  });

  test('each opens after the level beside it in the campaign', () => {
    const lm = fresh();
    expect(lm.markCompleted('level7')).toContain('level9');
    expect(lm.markCompleted('level3')).toContain('level10');
    expect(lm.markCompleted('level4')).toContain('level11');
  });

  test('level select lists every campaign level in play order, Endless last', () => {
    const ids = fresh()
      .getAllCampaignLevels()
      .map(l => l.id);
    expect(ids).toEqual([...CAMPAIGN_ORDER]);
    expect(ids[ids.length - 1]).toBe('level8');
  });
});

describe('main menu continue', () => {
  test('a new player starts the campaign at Training Grounds', () => {
    const p = menuProgress(fresh());
    expect(p.next?.id).toBe('level1');
    expect(p.firstRun).toBe(true);
    expect(p.cleared).toBe(0);
    expect(p.total).toBe(CAMPAIGN_ORDER.length - 1);
  });

  test('continue moves to the next uncleared open level and counts stars', () => {
    const lm = fresh();
    lm.markCompleted('level1');
    lm.recordStars('level1', 3);
    const p = menuProgress(lm);
    expect(p.next?.id).toBe('level2');
    expect(p.firstRun).toBe(false);
    expect(p.cleared).toBe(1);
    expect(p.stars).toBe(3);
  });

  test('nothing to continue once every finite level is cleared', () => {
    const lm = fresh();
    for (const id of CAMPAIGN_ORDER) lm.markCompleted(id);
    expect(menuProgress(lm).next).toBeUndefined();
  });
});

const level = (over: Partial<LevelData> = {}): LevelData => ({
  id: 'level3',
  name: 'Urban Maze',
  description: 'Tight streets',
  map: 'city',
  difficulty: 'Hard',
  startingMoney: 600,
  startingLives: 60,
  totalWaves: 15,
  ...over,
});

describe('level card text', () => {
  const none = { isCompleted: () => false, bestWave: () => 0 };
  test('status reads NEW, BEST WAVE, stars or LOCKED', () => {
    expect(levelCardStatus(level(), none).text).toBe('NEW');
    expect(levelCardStatus(level(), { ...none, bestWave: () => 7 }).text).toBe('BEST WAVE 7');
    expect(
      levelCardStatus(level(), { isCompleted: () => true, bestWave: () => 15, stars: () => 2 })
        .stars
    ).toBe(2);
    expect(levelCardStatus(level(), { ...none, isUnlocked: () => false }).kind).toBe('locked');
  });

  test('briefing says how to open a locked level', () => {
    expect(describeLevelDetail(level(), true, 'Forest Path').advice).toBe(
      'Win Forest Path to open this sector.'
    );
    const open = describeLevelDetail(level(), false);
    expect(open.advice).toContain('Swarms');
    expect(open.facts).toEqual([
      ['Waves', '15'],
      ['Cash', '$600'],
      ['Survivors', '60'],
    ]);
  });

  test('summary skips Endless', () => {
    const levels = [level(), level({ id: 'level8', totalWaves: undefined })];
    expect(
      campaignSummary(levels, { isCompleted: () => true, bestWave: () => 1, stars: () => 3 })
    ).toEqual({ cleared: 1, total: 1, stars: 3, maxStars: 3 });
  });
});

describe('unlocks from older saves', () => {
  test('a cleared level opens the next one, including levels added later', () => {
    const progress = new CampaignProgress(memoryStorage());
    progress.markCompleted('level1');
    progress.markCompleted('level7');
    const levels = new LevelManager(new MapManager(), progress);
    expect(levels.isLevelUnlocked('level2')).toBe(true);
    expect(levels.isLevelUnlocked('level7')).toBe(true);
    expect(levels.isLevelUnlocked('level9')).toBe(true);
    expect(levels.isLevelUnlocked('level3')).toBe(false);
  });
});
