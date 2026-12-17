import type { LevelManager } from '../managers/LevelManager';
import type { MenuProgress } from './MainMenu';

/** Campaign numbers for the main menu (finite levels only; Endless shows its own record). */
export function menuProgress(levels: LevelManager): MenuProgress {
  const finite = levels.getAllCampaignLevels().filter(l => l.totalWaves !== undefined);
  const cleared = finite.filter(l => levels.isLevelCompleted(l.id)).length;
  const stars = finite.reduce((sum, l) => sum + levels.getStars(l.id), 0);
  const endless = levels.getAllCampaignLevels().find(l => l.totalWaves === undefined);
  return {
    next: levels.getNextCampaignLevel(),
    firstRun: cleared === 0,
    cleared,
    total: finite.length,
    stars,
    maxStars: finite.length * 3,
    endlessBest: endless ? levels.getBestWave(endless.id) : 0,
  };
}
