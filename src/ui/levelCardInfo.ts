import { levelThreat } from '../config/levelThemes';
import type { LevelData } from '../managers/LevelManager';

/** Optional campaign progress used to annotate level cards. */
export interface LevelProgressInfo {
  isCompleted(levelId: string): boolean;
  bestWave(levelId: string): number;
  /** Best 1-3 star rating; 0 or omitted when unknown. */
  stars?(levelId: string): number;
  /** Defaults to unlocked when omitted. */
  isUnlocked?(levelId: string): boolean;
  /** Road layout for the card's map thumbnail. */
  pathPreview?(level: LevelData): PathPreview | undefined;
}

/** One colour per difficulty, shared by level cards and the main menu. */
export const DIFFICULTY_COLORS: Record<LevelData['difficulty'], number> = {
  Easy: 0x9ccc52,
  Normal: 0x7fc0d4,
  Hard: 0xf2a93b,
  Nightmare: 0xe2553a,
};

/** Road layout for a level card's thumbnail. */
export interface PathPreview {
  width: number;
  height: number;
  segments: { a: { x: number; y: number }; b: { x: number; y: number } }[];
  spawn: { x: number; y: number };
  camp: { x: number; y: number };
}

export interface LevelCardStatus {
  kind: 'locked' | 'stars' | 'cleared' | 'best' | 'new';
  /** Words for everything but stars, which are drawn. */
  text: string;
  stars: number;
}

/** Bottom line of a level card: stars once cleared, else best wave, LOCKED or NEW. */
export function levelCardStatus(level: LevelData, progress?: LevelProgressInfo): LevelCardStatus {
  if (progress?.isUnlocked && !progress.isUnlocked(level.id)) {
    return { kind: 'locked', text: 'LOCKED', stars: 0 };
  }
  const best = progress?.bestWave(level.id) ?? 0;
  if (level.totalWaves !== undefined && progress?.isCompleted(level.id)) {
    const stars = progress.stars?.(level.id) ?? 0;
    return stars > 0
      ? { kind: 'stars', text: '', stars }
      : { kind: 'cleared', text: 'CLEARED', stars: 0 };
  }
  return best > 0
    ? { kind: 'best', text: `BEST WAVE ${best}`, stars: 0 }
    : { kind: 'new', text: 'NEW', stars: 0 };
}

export function wavesText(level: LevelData): string {
  return level.totalWaves === undefined ? 'Endless' : `${level.totalWaves} waves`;
}

export interface LevelBriefing {
  title: string;
  description: string;
  /** What to plan for (campaign levels), or how to open it when locked. */
  advice: string | null;
  facts: Array<[label: string, value: string]>;
}

/** The briefing beside the level grid for the focused card. */
export function describeLevelDetail(
  level: LevelData,
  locked: boolean,
  previousName?: string
): LevelBriefing {
  return {
    title: level.name,
    description: level.description,
    advice: locked
      ? previousName
        ? `Win ${previousName} to open this sector.`
        : 'Locked.'
      : levelThreat(level.id),
    facts: [
      ['Waves', level.totalWaves === undefined ? 'Endless' : `${level.totalWaves}`],
      ['Cash', `$${level.startingMoney}`],
      ['Survivors', `${level.startingLives}`],
    ],
  };
}

/** Cleared levels and stars over the finite campaign levels (Endless has no stars). */
export function campaignSummary(
  levels: LevelData[],
  progress?: LevelProgressInfo
): { cleared: number; total: number; stars: number; maxStars: number } {
  const finite = levels.filter(l => l.totalWaves !== undefined);
  return {
    cleared: finite.filter(l => progress?.isCompleted(l.id)).length,
    total: finite.length,
    stars: finite.reduce((sum, l) => sum + (progress?.stars?.(l.id) ?? 0), 0),
    maxStars: finite.length * 3,
  };
}
