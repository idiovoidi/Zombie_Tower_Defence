import type { BossId } from '../config/bosses';
import { DAILY_WAVES } from '../config/daily';
import { GameConfig } from '../config/gameConfig';
import { LEVEL_THEMES, levelThreat } from '../config/levelThemes';
import { zombieType } from '../config/zombieTypes';
import type { GameManager } from '../managers/GameManager';
import type { TipsManager } from '../managers/TipsManager';
import type { BossCard } from '../ui/BossCard';
import type { BottomBar } from '../ui/BottomBar';
import type { TowerShop } from '../ui/TowerShop';
import type { WaveBanner } from '../ui/WaveBanner';
import { announceWaveClear, announceWaveStart, previewWave } from '../ui/waveAnnouncement';
import { GameEvents } from '../utils/EventBus';

interface HudParts {
  bottomBar: BottomBar;
  towerShop: TowerShop;
  waveBanner: WaveBanner;
  bossCard: BossCard;
  tips: TipsManager;
}

export function canAffordSelectedTower(towerShop: TowerShop, gameManager: GameManager): boolean {
  const type = towerShop.getSelectedTowerType();
  return (
    type !== null && gameManager.getMoney() >= gameManager.getTowerManager().getTowerCost(type)
  );
}

function refreshMoney(gameManager: GameManager, ui: HudParts): void {
  const money = gameManager.getMoney();
  ui.bottomBar.updateMoney(money);
  ui.towerShop.updateAffordability(money);
  const placement = gameManager.getTowerPlacementManager();
  if (placement.isInPlacementMode()) {
    placement.setCanAfford(canAffordSelectedTower(ui.towerShop, gameManager));
  }
}

function refreshWave(gameManager: GameManager, ui: HudParts): void {
  const total = gameManager.getCurrentLevel()?.totalWaves;
  // Wave 1 is announced before it starts, so the readout never says "wave 0"
  ui.bottomBar.updateWave(gameManager.getWave(), total);
  const next = gameManager.getUpcomingWave();
  const waves = gameManager.getWaveManager();
  const level = gameManager.getCurrentLevel();
  ui.bottomBar.setPreview(
    level ? previewWave(next, waves.getWaveCounts(next), total, waves.getWaveTitle(next)) : null
  );
}

/** Push everything on the in-game bars from the game's state (also used after a level start). */
export function syncGameHud(gameManager: GameManager, ui: HudParts): void {
  ui.towerShop.refreshCosts();
  refreshMoney(gameManager, ui);
  ui.bottomBar.updateLives(gameManager.getLives());
  refreshWave(gameManager, ui);
  if (gameManager.getCurrentState() === GameConfig.GAME_STATES.WAVE_COMPLETE) {
    ui.bottomBar.showNextWaveButton();
  } else {
    ui.bottomBar.hideNextWaveButton();
  }
}

/** Level name and threat on the shop card and the opening banner. */
function briefLevel(gameManager: GameManager, ui: HudParts): void {
  const level = gameManager.getCurrentLevel();
  if (!level) {
    return;
  }
  const daily = gameManager.getDaily();
  if (daily) {
    const [bad, good] = daily.twists;
    const signature = LEVEL_THEMES[daily.sector]?.signature ?? GameConfig.ZOMBIE_TYPES.BASIC;
    ui.towerShop.setBriefing({
      levelName: level.name,
      levelLine: `DAILY, ${DAILY_WAVES} WAVES`,
      threat: `${bad.line} ${good.line}`,
      signature,
    });
    ui.waveBanner.announce(
      { title: `${bad.name}, ${good.name}`, subtitle: `${bad.line} ${good.line}`, tone: 'normal' },
      4
    );
    return;
  }
  const waves = level.totalWaves === undefined ? 'ENDLESS' : `${level.totalWaves} WAVES`;
  const signature = LEVEL_THEMES[level.id]?.signature ?? GameConfig.ZOMBIE_TYPES.BASIC;
  const threat = levelThreat(level.id) ?? 'Your own map. Build first, then send the waves.';
  ui.towerShop.setBriefing({
    levelName: level.name,
    levelLine: `${level.difficulty.toUpperCase()}, ${waves}`,
    threat,
    signature,
  });
  ui.waveBanner.announce(
    { title: level.name.toUpperCase(), subtitle: threat, tone: 'normal' },
    zombieType(signature).elite ? 4 : 3.4
  );
}

/** Keep the in-game bars, banner and tips in step with the game through its events. */
export function bindGameHud(gameManager: GameManager, ui: HudParts): void {
  const bus = gameManager.getEventBus();
  const { bottomBar, towerShop, tips, waveBanner } = ui;

  bus.on(GameEvents.RUN_START, ({ levelId }) => {
    tips.begin(levelId === 'level1');
    briefLevel(gameManager, ui);
    syncGameHud(gameManager, ui);
  });

  bus.on(GameEvents.MONEY_EARNED, () => refreshMoney(gameManager, ui));
  bus.on(GameEvents.MONEY_SPENT, () => refreshMoney(gameManager, ui));
  bus.on(GameEvents.LIFE_LOST, () => bottomBar.updateLives(gameManager.getLives()));
  bus.on(GameEvents.LIVES_CHANGED, () => bottomBar.updateLives(gameManager.getLives()));

  // Each named boss gets one entrance a wave (the Twins share theirs)
  const met = new Set<string>();
  bus.on(GameEvents.BOSS_ACT, ({ boss, act }) => {
    if (act === 'arrive' && !met.has(boss)) {
      met.add(boss);
      waveBanner.dismiss();
      ui.bossCard.announce(boss as BossId);
    }
  });

  bus.on(GameEvents.WAVE_START, ({ wave }) => {
    met.clear();
    tips.notify('waveStarted');
    bottomBar.hideNextWaveButton();
    refreshWave(gameManager, ui);
    const waves = gameManager.getWaveManager();
    waveBanner.announce(
      announceWaveStart(wave, waves.getWaveCounts(wave), waves.getWaveTitle(wave))
    );
  });
  bus.on(GameEvents.WAVE_COMPLETE, ({ wave, livesLost }) => {
    bottomBar.showNextWaveButton();
    ui.bossCard.dismiss();
    refreshWave(gameManager, ui);
    waveBanner.announce(announceWaveClear(wave, livesLost));
  });

  // Each copy of a tower costs more, so the price list follows what is standing
  const refreshPrices = (): void => {
    towerShop.refreshCosts();
    refreshMoney(gameManager, ui);
  };
  bus.on(GameEvents.TOWER_PLACED, () => {
    tips.notify('towerPlaced');
    refreshPrices();
  });
  bus.on(GameEvents.TOWER_SOLD, refreshPrices);
  bus.on(GameEvents.TOWER_UPGRADED, () => tips.notify('towerUpgraded'));
  bus.on(GameEvents.ABILITY_USED, () => tips.notify('abilityUsed'));
  for (const over of [GameEvents.GAME_OVER, GameEvents.GAME_VICTORY] as const) {
    bus.on(over, () => {
      tips.stop();
      ui.bossCard.dismiss();
    });
  }

  syncGameHud(gameManager, ui);
}
