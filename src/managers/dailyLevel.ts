import {
  DAILY_LEVEL_ID,
  DAILY_START,
  DAILY_WAVES,
  type DailyChallenge,
  type DailyWaves,
} from '../config/daily';
import type { LevelData } from './LevelManager';

/** The sector as a daily run plays it: same map, its own length, cash and survivors. */
export function dailyLevel(challenge: DailyChallenge, sector: LevelData): LevelData {
  return {
    id: DAILY_LEVEL_ID,
    name: sector.name,
    description: sector.description,
    map: sector.map,
    // Twelve waves leave less time to build than the nightmare sectors are made for
    difficulty: sector.difficulty === 'Nightmare' ? 'Hard' : sector.difficulty,
    startingMoney: DAILY_START.MONEY + challenge.rules.extraMoney,
    startingLives: challenge.rules.survivors,
    totalWaves: DAILY_WAVES,
  };
}

export function dailyWaves(challenge: DailyChallenge): DailyWaves {
  return {
    date: challenge.date,
    sector: challenge.sector,
    waves: DAILY_WAVES,
    visitor: challenge.rules.visitor,
  };
}
