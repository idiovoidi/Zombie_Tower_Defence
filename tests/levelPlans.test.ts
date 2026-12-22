import { describe, expect, it, vi } from 'vitest';
import { earlyCallBonus, priceForCopy, waveClearBonus } from '../src/config/balanceConstants';
import { LEVEL_THEMES } from '../src/config/levelThemes';
import { CAMPAIGN_ORDER, LevelManager } from '../src/managers/LevelManager';
import { MapManager } from '../src/managers/MapManager';
import { countByType, planWave } from '../src/managers/wavePlanner';
import { mapTheme } from '../src/renderers/map/mapThemes';

vi.mock('pixi.js');

const levels = new LevelManager(new MapManager());

describe('level wave plans', () => {
  it('give the same wave every time, so the preview tells the truth', () => {
    for (const id of CAMPAIGN_ORDER) {
      expect(planWave(id, 7, 1)).toEqual(planWave(id, 7, 1));
    }
  });

  it('every wave of every level brings somebody, in order', () => {
    for (const id of CAMPAIGN_ORDER) {
      const total = levels.getLevel(id)?.totalWaves ?? 40;
      for (let wave = 1; wave <= total; wave++) {
        const { squads } = planWave(id, wave, 1);
        expect(squads.length, `${id} wave ${wave}`).toBeGreaterThan(0);
        const starts = squads.map(s => s.atMs);
        expect(starts).toEqual([...starts].sort((a, b) => a - b));
      }
    }
  });

  it('no two sectors open their fifth wave the same way', () => {
    const fifth = CAMPAIGN_ORDER.map(id => JSON.stringify(countByType(planWave(id, 5, 1).squads)));
    expect(new Set(fifth).size).toBe(CAMPAIGN_ORDER.length);
  });

  it('every finite sector ends on a named wave', () => {
    for (const id of CAMPAIGN_ORDER) {
      const total = levels.getLevel(id)?.totalWaves;
      if (total !== undefined) {
        expect(LEVEL_THEMES[id].specials[total]?.title, id).toBeTruthy();
      }
    }
  });
});

describe('money rules', () => {
  it('each copy of a tower costs more than the last', () => {
    const prices = [0, 1, 2, 3, 4].map(owned => priceForCopy(100, owned));
    expect(prices[0]).toBe(100);
    for (let i = 1; i < prices.length; i++) {
      expect(prices[i]).toBeGreaterThan(prices[i - 1]);
    }
  });

  it('sending a wave early pays most right away and nothing after the window', () => {
    expect(earlyCallBonus(5, 0)).toBe(50);
    expect(earlyCallBonus(5, 10_000)).toBe(25);
    expect(earlyCallBonus(5, 60_000)).toBe(0);
    expect(waveClearBonus(10)).toBeGreaterThan(waveClearBonus(1));
  });
});

describe('map looks', () => {
  it('every finite sector has a ground and a horizon of its own', () => {
    const looks = CAMPAIGN_ORDER.filter(id => id !== 'level8').map(id => {
      const { map } = levels.getLevel(id) ?? { map: '' };
      return JSON.stringify(mapTheme(map));
    });
    expect(new Set(looks).size).toBe(looks.length);
  });
});
