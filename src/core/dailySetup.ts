import { type DailyChallenge, dateKey, scoreDaily } from '../config/daily';
import { GameConfig } from '../config/gameConfig';
import { DailyRecords } from '../managers/DailyRecords';
import { dailyFor } from '../managers/dailyChallenge';
import { dailyLevel } from '../managers/dailyLevel';
import type { GameManager } from '../managers/GameManager';
import { DailyEndScreen, dailyShareText } from '../ui/DailyEndScreen';
import { DailyScreen } from '../ui/DailyScreen';
import type { UIManager } from '../ui/UIManager';
import { GameEvents } from '../utils/EventBus';

interface DailyUI {
  screen: DailyScreen;
  endScreen: DailyEndScreen;
  open: () => void;
  /** Today in a few words, for the main menu. */
  menuLine: () => string;
}

/**
 * One challenge a day, the same for everyone, with its own scores. `hideCampaignEnd` clears the
 * campaign's victory or game over screen away for the daily one.
 */
export function setUpDaily(
  gameManager: GameManager,
  uiManager: UIManager,
  hideCampaignEnd: () => void
): DailyUI {
  const records = new DailyRecords();
  const levels = gameManager.getLevelManager();
  const screen = new DailyScreen();

  const start = (challenge: DailyChallenge): void => {
    gameManager.startDaily(challenge);
    uiManager.setState(gameManager.getCurrentState());
  };
  const endScreen = new DailyEndScreen(() => {
    const challenge = gameManager.getDaily();
    if (challenge) {
      start(challenge);
    }
  });

  const open = (): void => {
    const challenge = dailyFor(dateKey());
    const sector = levels.getLevel(challenge.sector);
    if (sector) {
      screen.open({
        challenge,
        level: dailyLevel(challenge, sector),
        preview: gameManager.getMapManager().getPathPreview(sector.map),
        best: records.getBest(challenge.date),
        streak: records.getStreak(challenge.date),
      });
    }
  };

  screen.setStartCallback(start);
  endScreen.setMainMenuCallback(() => uiManager.setState(GameConfig.GAME_STATES.MAIN_MENU));
  endScreen.setCopyCallback(summary => {
    const link = window.location.origin + window.location.pathname;
    const copying = navigator.clipboard?.writeText(dailyShareText(summary, link));
    (copying ?? Promise.reject(new Error('no clipboard'))).then(
      () => endScreen.confirmCopy(true),
      () => endScreen.confirmCopy(false)
    );
  });

  gameManager.getEventBus().on(GameEvents.DAILY_FINISHED, ({ challenge, run }) => {
    const { date, sector } = challenge;
    const newBest = records.record(date, scoreDaily(run).total);
    hideCampaignEnd();
    endScreen.showResult({
      date,
      sectorName: levels.getLevel(sector)?.name ?? '',
      run,
      best: records.getBest(date),
      newBest,
      streak: records.getStreak(date),
    });
  });

  return {
    screen,
    endScreen,
    open,
    menuLine: () => {
      const challenge = dailyFor(dateKey());
      const best = records.getBest(challenge.date);
      const sector = levels.getLevel(challenge.sector)?.name ?? '';
      return best > 0
        ? `Today: ${sector}. Your best is ${best.toLocaleString('en')}`
        : `Today: ${sector}. Not played yet`;
    },
  };
}
