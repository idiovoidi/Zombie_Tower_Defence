import { describe, expect, test, vi } from 'vitest';
import {
  DAILY_LEVEL_ID,
  DAILY_WAVES,
  dateKey,
  dayBefore,
  longDate,
  PLAIN_RULES,
  scoreDaily,
} from '../src/config/daily';
import { levelBoss } from '../src/config/levelThemes';
import type { ProgressStorage } from '../src/managers/CampaignProgress';
import { DailyRecords } from '../src/managers/DailyRecords';
import { dailyFor } from '../src/managers/dailyChallenge';
import { dailyLevel, dailyWaves } from '../src/managers/dailyLevel';
import { LevelManager } from '../src/managers/LevelManager';
import { MapManager } from '../src/managers/MapManager';
import { TowerManager } from '../src/managers/TowerManager';
import { planDailyWave } from '../src/managers/wavePlanner';
import { dailyShareText } from '../src/ui/DailyEndScreen';
import { simulateLevel } from './sim/campaignSim';

vi.mock('pixi.js');

/** Consecutive dates from the first of January 2027. */
function days(count: number): string[] {
  return Array.from({ length: count }, (_, i) => dateKey(new Date(2027, 0, 1 + i, 12)));
}

function memoryStorage(initial: Record<string, string> = {}): ProgressStorage {
  const data = new Map(Object.entries(initial));
  return {
    getItem: k => data.get(k) ?? null,
    setItem: (k, v) => {
      data.set(k, v);
    },
  };
}

describe('the day decides the challenge', () => {
  test('the same date always gives the same one', () => {
    expect(dailyFor('2026-12-22')).toEqual(dailyFor('2026-12-22'));
  });

  test('every twist and sector comes round, never the same sector twice running', () => {
    const run = days(120).map(dailyFor);
    expect(new Set(run.map(c => c.twists[0].name)).size).toBe(7);
    expect(new Set(run.map(c => c.twists[1].name)).size).toBe(5);
    expect(new Set(run.map(c => c.sector)).size).toBe(9);
    run.slice(1).forEach((c, i) => {
      expect(c.sector).not.toBe(run[i].sector);
    });
  });

  test('one twist hurts, one helps, and both change a rule', () => {
    for (const { twists, rules } of days(60).map(dailyFor)) {
      expect(twists.map(t => t.good)).toEqual([false, true]);
      const changed = Object.entries(PLAIN_RULES).filter(
        ([key, plain]) => rules[key as keyof typeof rules] !== plain
      );
      expect(changed).toHaveLength(2);
    }
  });

  test('dates are read on the player own calendar', () => {
    expect(dateKey(new Date(2026, 11, 5, 23, 59))).toBe('2026-12-05');
    expect(dayBefore('2027-01-01')).toBe('2026-12-31');
    expect(longDate('2026-12-22')).toBe('Tuesday 22 December');
  });
});

describe('daily waves', () => {
  test('twelve waves that end on the sector boss', () => {
    for (const challenge of days(9).map(dailyFor)) {
      const waves = dailyWaves(challenge);
      for (let wave = 1; wave <= DAILY_WAVES; wave++) {
        expect(planDailyWave(waves, wave).squads.length).toBeGreaterThan(0);
      }
      const last = planDailyWave(waves, DAILY_WAVES).squads.map(s => s.boss);
      expect(last).toContain(levelBoss(challenge.sector));
    }
  });

  test('an uninvited guest turns up halfway', () => {
    const challenge = days(60)
      .map(dailyFor)
      .find(c => c.rules.visitor);
    if (!challenge) {
      throw new Error('no guest in 60 days');
    }
    const squads = planDailyWave(dailyWaves(challenge), DAILY_WAVES / 2).squads;
    expect(squads.map(s => s.boss)).toContain(challenge.rules.visitor);
    expect(challenge.rules.visitor).not.toBe(levelBoss(challenge.sector));
  });
});

describe('daily limits, scores and records', () => {
  test('a banned tower and a full camp stop the shop', () => {
    const towers = new TowerManager();
    let built = 0;
    towers.setOwnedCounter(
      () => 0,
      () => built
    );
    towers.setBuildLimits({ banned: 'Tesla', maxTowers: 2 });
    expect(towers.getBuildBlock('Tesla')).toBe('NONE LEFT');
    expect(towers.getBuildBlock('Sniper')).toBeNull();
    built = 2;
    expect(towers.getBuildBlock('Sniper')).toBe('FULL');
    towers.setBuildLimits(PLAIN_RULES);
    expect(towers.getBuildBlock('Tesla')).toBeNull();
  });

  test('holding the camp beats falling on the last wave', () => {
    const lost = scoreDaily({ won: false, wavesCleared: 11, survivors: 0, earlyCash: 300 });
    const won = scoreDaily({ won: true, wavesCleared: 12, survivors: 1, earlyCash: 0 });
    expect(lost.total).toBe(1400);
    expect(won.total).toBe(1725);
  });

  test('keeps the best score of each day and counts days in a row', () => {
    const storage = memoryStorage({ 'ztd.daily.v1': '{"2026-12-21":900,"junk":5}' });
    const records = new DailyRecords(storage);
    expect(records.getStreak('2026-12-22')).toBe(1);
    expect(records.record('2026-12-22', 1200)).toBe(true);
    expect(records.record('2026-12-22', 800)).toBe(false);
    expect(new DailyRecords(storage).getBest('2026-12-22')).toBe(1200);
    expect(records.getStreak('2026-12-22')).toBe(2);
    expect(records.getStreak('2026-12-25')).toBe(0);
  });

  test('a broken record starts over instead of stopping the game', () => {
    expect(new DailyRecords(memoryStorage({ 'ztd.daily.v1': '{oops' })).getBest('x')).toBe(0);
  });

  test('is no part of the campaign', () => {
    const levels = new LevelManager(new MapManager());
    const before = levels.getAllCampaignLevels().map(l => l.id);
    const challenge = dailyFor('2026-12-22');
    const sector = levels.getLevel(challenge.sector);
    if (!sector) {
      throw new Error('no sector');
    }
    levels.registerLevel(dailyLevel(challenge, sector));
    expect(levels.loadLevel(DAILY_LEVEL_ID)).toBe(true);
    expect(levels.getAllCampaignLevels().map(l => l.id)).toEqual(before);
    expect(levels.getCampaignLevels().some(l => l.id === DAILY_LEVEL_ID)).toBe(false);
  });

  test('the copied result says how it went', () => {
    const run = { won: true, wavesCleared: 12, survivors: 1, earlyCash: 0 };
    const summary = { date: '2026-12-22', sectorName: 'Forest Path', run };
    const text = dailyShareText({ ...summary, best: 0, newBest: true, streak: 1 }, 'link');
    expect(text).toBe(
      'Zombie Tower Defence daily, Tuesday 22 December\nForest Path: held the camp with 1 survivor, 1,725 points\nlink'
    );
  });
});

/**
 * DAILY_REPORT=0/4 npx vitest --run tests/dailyChallenge.test.ts prints a quarter of the table:
 * how three kinds of player do over 63 days.
 */
const REPORT = process.env['DAILY_REPORT'];

describe('daily balance', () => {
  const levels = new LevelManager(new MapManager());
  const play = (date: string, seed: number, spotChoice: number, maxTowers: number) => {
    const daily = dailyFor(date);
    const sector = levels.getLevel(daily.sector);
    if (!sector) {
      throw new Error('no sector');
    }
    const buildsDuringWaves = maxTowers > 15;
    const options = { seed, spotChoice, maxTowers, buildsDuringWaves, daily };
    return simulateLevel(dailyLevel(daily, sector), options);
  };

  test('each of the first nine days can be won by a good player', () => {
    for (const date of days(9)) {
      const won = [11, 22].some(seed => play(date, seed, 1, 30).won || play(date, seed, 3, 20).won);
      expect(won, date).toBe(true);
    }
  }, 120_000);

  test.runIf(REPORT)(
    'report',
    () => {
      const [part, parts] = (REPORT ?? '0/1').split('/').map(Number);
      for (const date of days(63).filter((_, i) => i % parts === part)) {
        const cells = [
          [1, 30],
          [3, 20],
          [6, 15],
        ].map(([spots, max]) =>
          [11, 22, 33]
            .map(seed => play(date, seed, spots, max))
            .map(r => (r.won ? `${r.livesLeft}` : `w${r.wavesCleared + 1}`))
            .join(' ')
        );
        const { sector, twists } = dailyFor(date);
        process.stdout.write(
          `@ ${date} ${sector.padEnd(8)} ${twists
            .map(t => t.name)
            .join(' + ')
            .padEnd(40)} ${cells.join(' | ')}\n`
        );
      }
    },
    600_000
  );
});
