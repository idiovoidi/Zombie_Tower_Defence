import type { BossId } from './bosses';

/**
 * The daily challenge: one short run a day, worked out from the date alone, so everyone who plays
 * on that date gets the same sector, the same waves and the same two twists.
 */

/** Id of the level a daily run registers. It never counts towards the campaign. */
export const DAILY_LEVEL_ID = 'daily';
export const DAILY_WAVES = 12;
export const DAILY_START = { MONEY: 600, SURVIVORS: 20 } as const;

/** What the twists change. Every number is a multiplier unless it says otherwise. */
export interface DailyRules {
  zombieSpeed: number;
  zombieHealth: number;
  crowd: number;
  bounty: number;
  prices: number;
  callIns: number;
  /** Extra fire rate for every tower (0.15 = 15%). */
  rapid: number;
  extraMoney: number;
  survivors: number;
  maxTowers: number | null;
  banned: string | null;
  /** A second sector's boss turns up halfway. */
  visitor: BossId | null;
}

export interface Twist {
  name: string;
  line: string;
  good: boolean;
}

export interface DailyChallenge {
  /** YYYY-MM-DD on the player's own calendar. */
  date: string;
  /** Campaign level whose map, zombies and boss it uses. */
  sector: string;
  twists: readonly [bad: Twist, good: Twist];
  rules: DailyRules;
}

/** What the wave planner needs to know about a daily run. */
export interface DailyWaves {
  date: string;
  sector: string;
  waves: number;
  visitor: BossId | null;
}

export const PLAIN_RULES: DailyRules = {
  zombieSpeed: 1,
  zombieHealth: 1,
  crowd: 1,
  bounty: 1,
  prices: 1,
  callIns: 1,
  rapid: 0,
  extraMoney: 0,
  survivors: DAILY_START.SURVIVORS,
  maxTowers: null,
  banned: null,
  visitor: null,
};

/** Today on the player's calendar, as YYYY-MM-DD. */
export function dateKey(date: Date = new Date()): string {
  const two = (n: number): string => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

/** The day before a YYYY-MM-DD date. */
export function dayBefore(date: string): string {
  const [y, m, d] = date.split('-').map(Number);
  return dateKey(new Date(y, m - 1, d - 1, 12));
}

/** "Tuesday 22 December" */
export function longDate(date: string): string {
  const [y, m, d] = date.split('-').map(Number);
  const day = new Date(y, m - 1, d, 12);
  const weekday = day.toLocaleDateString('en', { weekday: 'long' });
  return `${weekday} ${d} ${day.toLocaleDateString('en', { month: 'long' })}`;
}

export interface DailyRun {
  wavesCleared: number;
  won: boolean;
  survivors: number;
  /** Cash earned by sending waves early. */
  earlyCash: number;
}

export interface DailyScore {
  waves: number;
  survivors: number;
  early: number;
  total: number;
}

/** 100 a wave, 25 a survivor and 500 for holding the camp, and 1 for each dollar of early cash. */
export function scoreDaily(run: DailyRun): DailyScore {
  const waves = run.wavesCleared * 100;
  const survivors = run.won ? 500 + run.survivors * 25 : 0;
  const early = run.earlyCash;
  return { waves, survivors, early, total: waves + survivors + early };
}
