import { starText } from '../managers/CampaignProgress';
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

/** Accent per difficulty, shared by level cards and the main menu. */
export const DIFFICULTY_COLORS: Record<LevelData['difficulty'], number> = {
  Easy: 0x44cc44,
  Normal: 0x66ccff,
  Hard: 0xff9933,
  Nightmare: 0xff4444,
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
  text: string;
}

/** Bottom line of a level card: stars once cleared, else best wave, LOCKED or NEW. */
export function levelCardStatus(level: LevelData, progress?: LevelProgressInfo): LevelCardStatus {
  if (progress?.isUnlocked && !progress.isUnlocked(level.id)) {
    return { kind: 'locked', text: 'LOCKED' };
  }
  const best = progress?.bestWave(level.id) ?? 0;
  if (level.totalWaves !== undefined && progress?.isCompleted(level.id)) {
    const stars = progress.stars?.(level.id) ?? 0;
    return stars > 0
      ? { kind: 'stars', text: starText(stars) }
      : { kind: 'cleared', text: 'CLEARED' };
  }
  return best > 0 ? { kind: 'best', text: `BEST WAVE ${best}` } : { kind: 'new', text: 'NEW' };
}

/** Briefing strip under the level grid for the focused card. */
export function describeLevelDetail(
  level: LevelData,
  locked: boolean,
  previousName?: string
): { title: string; body: string } {
  const title = level.name.toUpperCase();
  if (locked) {
    return {
      title,
      body: previousName ? `LOCKED · CLEAR ${previousName.toUpperCase()} TO OPEN` : 'LOCKED',
    };
  }
  const waves = level.totalWaves === undefined ? 'ENDLESS' : `${level.totalWaves} WAVES`;
  const facts = `$${level.startingMoney} · ${level.startingLives} LIVES · ${waves}`;
  return { title, body: `${level.description}   ·   ${facts}` };
}

/** "4/10 CLEARED · ★ 9/30" over the finite campaign levels (Endless has no stars). */
export function campaignSummary(levels: LevelData[], progress?: LevelProgressInfo): string {
  const finite = levels.filter(l => l.totalWaves !== undefined);
  const cleared = finite.filter(l => progress?.isCompleted(l.id)).length;
  const stars = finite.reduce((sum, l) => sum + (progress?.stars?.(l.id) ?? 0), 0);
  return `${cleared}/${finite.length} CLEARED  ·  ★ ${stars}/${finite.length * 3}`;
}

/**
 * Card subtitle for a campaign level: "HARD · 15 WAVES", plus a second line
 * "LOCKED", "CLEARED" or "BEST WAVE 7" once the player has progress on it.
 */
export function describeCampaignLevel(level: LevelData, progress?: LevelProgressInfo): string {
  const lines = [
    `${level.difficulty.toUpperCase()} · ${
      level.totalWaves === undefined ? 'ENDLESS' : `${level.totalWaves} WAVES`
    }`,
  ];
  if (progress?.isUnlocked && !progress.isUnlocked(level.id)) {
    lines.push('LOCKED');
  } else if (progress?.isCompleted(level.id)) {
    const stars = progress.stars?.(level.id) ?? 0;
    lines.push(stars > 0 ? `${starText(stars)} CLEARED` : 'CLEARED');
  } else {
    const best = progress?.bestWave(level.id) ?? 0;
    if (best > 0) {
      lines.push(`BEST WAVE ${best}`);
    }
  }
  return lines.join('\n');
}
