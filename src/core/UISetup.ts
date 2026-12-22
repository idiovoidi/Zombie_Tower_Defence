import type { Application } from 'pixi.js';
import { DebugConstants } from '../config/debugConstants';
import { GameConfig } from '../config/gameConfig';
import { levelThreat } from '../config/levelThemes';
import { UI_DIMENSIONS } from '../config/visualConstants';
import { customMapStore, syncCustomMapsToManagers } from '../customMaps';
import { type CustomMapDocument, customLevelId, customMapKey } from '../customMaps/types';
import type { GameManager } from '../managers/GameManager';
import type { TimeControlManager } from '../managers/TimeControlManager';
import { TipsManager } from '../managers/TipsManager';
import { AbilityBar } from '../ui/AbilityBar';
import { BossBar } from '../ui/BossBar';
import { BossCard } from '../ui/BossCard';
import { BottomBar } from '../ui/BottomBar';
import { CampScreen } from '../ui/CampScreen';
import { DebugInfoPanel } from '../ui/DebugInfoPanel';
import { DebugTestUIManager } from '../ui/DebugTestUIManager';
import { GameOverScreen } from '../ui/GameOverScreen';
import { LevelSelectMenu } from '../ui/LevelSelectMenu';
import { MainMenu } from '../ui/MainMenu';
import { MapEditorScreen } from '../ui/MapEditorScreen';
import { MoneyAnimation } from '../ui/MoneyAnimation';
import { menuProgress } from '../ui/menuData';
import { SettingsPanel } from '../ui/SettingsPanel';
import { TimeControlUI } from '../ui/TimeControlUI';
import { TipBox } from '../ui/TipBox';
import { TowerInfoPanel } from '../ui/TowerInfoPanel';
import { CALL_INS_Y, TowerShop } from '../ui/TowerShop';
import { UIManager } from '../ui/UIManager';
import { VictoryScreen } from '../ui/VictoryScreen';
import { WaveBanner } from '../ui/WaveBanner';
import { DebugUtils } from '../utils/DebugUtils';
import { GameEvents } from '../utils/EventBus';
import { PlayerPrefs } from '../utils/PlayerPrefs';
import { VisualEffects } from '../utils/VisualEffects';
import { setUpDaily } from './dailySetup';
import { bindGameHud, canAffordSelectedTower } from './hud';

/** Picking a call-in drops any tower being placed (one thing follows the mouse at a time). */
export function cancelPlacementForAbility(
  gameManager: GameManager,
  towerShop: TowerShop,
  timeControlManager: TimeControlManager
): void {
  const placementManager = gameManager.getTowerPlacementManager();
  if (placementManager.isInPlacementMode()) {
    placementManager.cancelPlacement();
    towerShop.clearSelection();
    timeControlManager.endPlacement();
  }
}

/** Pause and speed buttons, inside the bottom bar left of its send button. */
const SPEED_X = 676;
const SPEED_Y = 23;

export interface UIContext {
  /** Opens the settings and controls screen (pausing the game while it is open). */
  openSettings: () => void;
  uiManager: UIManager;
  bottomBar: BottomBar;
  towerShop: TowerShop;
  abilityBar: AbilityBar;
  tips: TipsManager;
  tipBox: TipBox;
  towerInfoPanel: TowerInfoPanel;
  campScreen: CampScreen;
  moneyAnimation: MoneyAnimation;
  debugTestUIManager: DebugTestUIManager;
  timeControlUI: TimeControlUI;
  gameOverScreen: GameOverScreen;
  victoryScreen: VictoryScreen;
  waveBanner: WaveBanner;
  bossCard: BossCard;
  settingsPanel: SettingsPanel;
  mainMenu: MainMenu;
  levelSelectMenu: LevelSelectMenu;
  mapEditorScreen: MapEditorScreen;
  debugInfoPanel: DebugInfoPanel;
}

export function createUI(
  app: Application,
  gameManager: GameManager,
  timeControlManager: TimeControlManager
): UIContext {
  const uiManager = new UIManager(app);

  const screenWidth = GameConfig.SCREEN_WIDTH;
  const screenHeight = GameConfig.SCREEN_HEIGHT;
  const shopWidth = GameConfig.UI_SHOP_WIDTH;
  const bottomBarHeight = GameConfig.UI_BOTTOM_BAR_HEIGHT;

  const playWidth = UI_DIMENSIONS.PLAY_AREA_WIDTH;
  const bottomBar = new BottomBar(playWidth);
  bottomBar.position.set(0, screenHeight - bottomBarHeight);
  bottomBar.setWaveProviders(
    () => gameManager.getEarlyBonus(),
    () => gameManager.getZombieManager().getRemainingCount()
  );
  uiManager.registerComponent('bottomBar', bottomBar);

  const mainMenu = new MainMenu();
  uiManager.registerComponent('mainMenu', mainMenu);

  const levelSelectMenu = new LevelSelectMenu();
  uiManager.registerComponent('levelSelectMenu', levelSelectMenu);

  const mapEditorScreen = new MapEditorScreen();
  uiManager.registerComponent('mapEditorScreen', mapEditorScreen);
  mapEditorScreen.hide();

  // Back returns to the screen the editor was opened from (not a stale Game Over / Victory)
  let mapEditorReturnState: string = GameConfig.GAME_STATES.MAIN_MENU;
  const openMapEditor = (doc?: CustomMapDocument): void => {
    const from = uiManager.getCurrentState();
    if (from && from !== GameConfig.GAME_STATES.MAP_EDITOR) {
      mapEditorReturnState = from;
    }
    if (doc) {
      mapEditorScreen.loadDocument(doc); // keeps the id, so saving updates this map
    } else {
      mapEditorScreen.newDocument();
    }
    uiManager.setState(GameConfig.GAME_STATES.MAP_EDITOR);
  };

  const gameOverScreen = new GameOverScreen();
  uiManager.registerComponent('gameOverScreen', gameOverScreen);

  const victoryScreen = new VictoryScreen();
  uiManager.registerComponent('victoryScreen', victoryScreen);

  const waveBanner = new WaveBanner();
  uiManager.registerComponent('waveBanner', waveBanner);
  const bossBar = new BossBar(() => gameManager.getZombieManager().getElites());
  uiManager.registerComponent('bossBar', bossBar);
  const bossCard = new BossCard();
  uiManager.registerComponent('bossCard', bossCard);

  const towerManager = gameManager.getTowerManager();
  const settingsPanel = new SettingsPanel(gameManager.getSoundManager());
  // Opening settings mid-game pauses it; closing resumes only if we did the pausing
  const openSettings = (): void => {
    if (settingsPanel.isOpen()) {
      return;
    }
    const state = gameManager.getCurrentState();
    const inGame =
      state === GameConfig.GAME_STATES.PLAYING || state === GameConfig.GAME_STATES.WAVE_COMPLETE;
    const pausedHere = inGame && !timeControlManager.getIsPaused();
    if (pausedHere) {
      timeControlManager.pause();
    }
    const resume = (): void => {
      if (pausedHere && timeControlManager.getIsPaused()) {
        timeControlManager.resume();
      }
    };
    const leave = (): void => {
      cancelPlacementForAbility(gameManager, towerShop, timeControlManager);
      gameManager.leaveRun();
      waveBanner.dismiss();
      bossCard.dismiss();
      tips.stop();
      uiManager.setState(GameConfig.GAME_STATES.MAIN_MENU);
    };
    settingsPanel.open(resume, inGame ? leave : null);
  };

  const towerShop = new TowerShop(towerManager, gameManager.getSoundManager(), openSettings);
  towerShop.position.set(screenWidth - shopWidth, 0);
  uiManager.registerComponent('towerShop', towerShop);

  // Call-in abilities sit under the tower buttons, so they show and hide with the shop
  const abilityBar = new AbilityBar(gameManager.getAbilityManager(), () =>
    cancelPlacementForAbility(gameManager, towerShop, timeControlManager)
  );
  abilityBar.position.set(8, CALL_INS_Y);
  towerShop.addChild(abilityBar);

  const tips = new TipsManager({
    isDone: () => PlayerPrefs.getTipsDone(),
    markDone: () => PlayerPrefs.setTipsDone(),
  });
  const tipBox = new TipBox(tips);
  tipBox.position.set(
    (UI_DIMENSIONS.PLAY_AREA_WIDTH - TipBox.SIZE.width) / 2,
    screenHeight - bottomBarHeight - TipBox.SIZE.height - 14
  );
  uiManager.registerComponent('tipBox', tipBox);

  // Placed in the play area when a tower is selected (see TowerInfoPanel.placementFor)
  const towerInfoPanel = new TowerInfoPanel(towerManager);
  uiManager.registerComponent('towerInfoPanel', towerInfoPanel);

  const timeControlUI = new TimeControlUI(timeControlManager);
  timeControlUI.position.set(SPEED_X, screenHeight - bottomBarHeight + SPEED_Y);
  uiManager.registerComponent('timeControlUI', timeControlUI);

  mainMenu.setSettingsCallback(openSettings);

  const debugTestUIManager = new DebugTestUIManager(app);
  debugTestUIManager.initialize(gameManager, gameManager.getWaveManager());

  debugTestUIManager.setZombieSpawnCallback((type: string) => {
    DebugUtils.debug(`🧟 Spawning test zombie: ${type}`);
    gameManager.getZombieManager().spawnZombieType(type);
  });

  const debugInfoPanel = new DebugInfoPanel();
  debugInfoPanel.position.set(screenWidth - 20, screenHeight - 48);
  uiManager.registerComponent('debugInfoPanel', debugInfoPanel);
  app.stage.addChild(debugInfoPanel.getContentContainer());

  debugInfoPanel.setStatsCallback(() => debugTestUIManager.openStatsPanel());
  debugInfoPanel.setWaveInfoCallback(() => debugTestUIManager.openWaveInfoPanel());
  debugInfoPanel.setBestiaryCallback(() => debugTestUIManager.openBestiaryPanel());
  debugInfoPanel.setAIControlCallback(() => debugTestUIManager.openAIControlPanel());
  debugInfoPanel.setProgressToNextLevelCallback(() => debugTestUIManager.progressToNextLevel());
  debugInfoPanel.setMapSelectCallback(() => debugTestUIManager.openMapSelectPanel());
  debugInfoPanel.setMapCreatorCallback(() => {
    DebugUtils.debug('Opening map creator from debug panel');
    openMapEditor();
  });

  debugTestUIManager.setAIToggleCallback((enabled: boolean) => {
    DebugUtils.debug(`AI Player ${enabled ? 'enabled' : 'disabled'}`);
    gameManager.getAIPlayerManager().setEnabled(enabled);
    gameManager.getStatTracker().setAIModeEnabled(enabled);
  });

  if (DebugConstants.ENABLED) {
    debugInfoPanel.show();
  } else {
    debugInfoPanel.hide();
  }

  // Stars buy upgrades here: opened over the main menu, the level list or the victory screen
  const camp = gameManager.getCampUpgradeManager();
  const campScreen = new CampScreen(camp);
  const openCamp = (): void => campScreen.open();
  camp.onChange(() => {
    mainMenu.refresh();
    levelSelectMenu.setStarsFree(camp.getStarsFree());
    towerShop.refreshCosts();
  });
  mainMenu.setCampCallback(openCamp);
  levelSelectMenu.setCampCallback(openCamp);
  victoryScreen.setCampCallback(openCamp);

  const daily = setUpDaily(gameManager, uiManager, () => {
    gameOverScreen.hide();
    victoryScreen.hide();
  });
  mainMenu.setDailyCallback(daily.open);
  mainMenu.setProgressProvider(() => ({
    ...menuProgress(gameManager.getLevelManager()),
    starsFree: gameManager.getCampUpgradeManager().getStarsFree(),
    daily: daily.menuLine(),
  }));

  const moneyAnimation = new MoneyAnimation(app.stage);
  const eventBus = gameManager.getEventBus();

  // UI reactions via typed EventBus (no GameManager callback setters)
  // A pause ends with the next level or wave: sending one while paused looked like a dead button
  eventBus.on(GameEvents.RUN_START, () => timeControlManager.resume());
  eventBus.on(GameEvents.WAVE_START, () => timeControlManager.resume());

  eventBus.on(GameEvents.MONEY_EARNED, amount => {
    moneyAnimation.showMoneyGain(amount);
  });

  eventBus.on(GameEvents.LIFE_LOST, () => {
    VisualEffects.createDamageFlash(app.stage, GameConfig.SCREEN_WIDTH, GameConfig.SCREEN_HEIGHT);
  });

  const isPlayingCustomMap = (): boolean =>
    gameManager.getCurrentLevel()?.id.startsWith('custom_') ?? false;

  /** Straight on to what this win opened, or the first sector still to be won. */
  const nextLevelAfter = (levelId: string, unlocked: string[]) => {
    const levelManager = gameManager.getLevelManager();
    if (levelId === '' || levelId.startsWith('custom_')) {
      return null;
    }
    const next = unlocked[0]
      ? levelManager.getLevel(unlocked[0])
      : levelManager.getNextCampaignLevel();
    return next && next.id !== levelId ? next : null;
  };
  let nextLevelId: string | null = null;

  eventBus.on(GameEvents.GAME_OVER, data => {
    waveBanner.dismiss();
    settingsPanel.close();
    const level = gameManager.getCurrentLevel();
    const wave = data.wave ?? gameManager.getWave();
    gameOverScreen.showGameOver({
      wave,
      totalWaves: level?.totalWaves,
      bestWave: data.bestWave ?? wave,
      newBest: data.newBest ?? false,
      advice: level ? levelThreat(level.id) : null,
      isCustomMap: isPlayingCustomMap(),
    });
    uiManager.setState(GameConfig.GAME_STATES.GAME_OVER);
  });

  eventBus.on(GameEvents.GAME_VICTORY, data => {
    waveBanner.dismiss();
    settingsPanel.close();
    const levelManager = gameManager.getLevelManager();
    const next = nextLevelAfter(data.levelId, data.unlockedLevelIds);
    nextLevelId = next?.id ?? null;
    victoryScreen.showVictory({
      wave: data.wave,
      livesRemaining: data.livesRemaining,
      startingLives: gameManager.getStartingLives(),
      stars: data.stars,
      starsGained: data.starsGained,
      starsFree: camp.getStarsFree(),
      unlockedLevelNames: data.unlockedLevelIds
        .map(id => levelManager.getLevel(id)?.name)
        .filter((name): name is string => name !== undefined),
      nextLevelName: next?.name ?? null,
      isCustomMap: isPlayingCustomMap(),
    });
    uiManager.setState(GameConfig.GAME_STATES.VICTORY);
  });

  // Event handlers

  const refreshLevelSelect = (): void => {
    syncCustomMapsToManagers(customMapStore.list(), {
      mapManager: gameManager.getMapManager(),
      levelManager: gameManager.getLevelManager(),
    });
    const levelManager = gameManager.getLevelManager();
    // Campaign sectors always listed (locked ones dimmed); custom maps only once saved
    levelSelectMenu.setStarsFree(camp.getStarsFree());
    levelSelectMenu.updateLevels(
      [...levelManager.getAllCampaignLevels(), ...levelManager.getCustomLevels()],
      {
        isCompleted: id => levelManager.isLevelCompleted(id),
        bestWave: id => levelManager.getBestWave(id),
        stars: id => levelManager.getStars(id),
        isUnlocked: id => levelManager.isLevelUnlocked(id),
        pathPreview: level => gameManager.getMapManager().getPathPreview(level.map),
      }
    );
  };

  mainMenu.setStartCallback(() => {
    DebugUtils.debug('Starting game from main menu');
    uiManager.setState(GameConfig.GAME_STATES.LEVEL_SELECT);
    refreshLevelSelect();
  });

  mainMenu.setMapCreatorCallback(() => {
    DebugUtils.debug('Opening map creator');
    openMapEditor();
  });

  mapEditorScreen.setBackCallback(() => {
    if (mapEditorReturnState === GameConfig.GAME_STATES.LEVEL_SELECT) {
      refreshLevelSelect(); // show renamed / newly saved maps
    }
    uiManager.setState(mapEditorReturnState);
  });

  mapEditorScreen.setDefaultWaveProvider(wave =>
    gameManager.getWaveManager().getDefaultWaveZombies(wave)
  );

  mapEditorScreen.setPlayCallback(doc => {
    DebugUtils.debug(`Playing custom map: ${doc.name}`);
    gameManager.startCustomMap(doc);
    uiManager.setState(gameManager.getCurrentState());
  });

  levelSelectMenu.setEditCustomCallback((levelId: string) => {
    const doc = customMapStore.get(levelId.slice('custom_'.length));
    if (doc) {
      openMapEditor(doc);
    }
  });

  levelSelectMenu.setDeleteCustomCallback((levelId: string) => {
    const docId = levelId.slice('custom_'.length);
    const doc = customMapStore.get(docId);
    if (!doc || !window.confirm(`Delete custom map "${doc.name}"? This can't be undone.`)) {
      return;
    }
    customMapStore.delete(docId);
    gameManager.getLevelManager().unregisterLevel(customLevelId(docId));
    gameManager.getMapManager().unregisterMap(customMapKey(docId));
    refreshLevelSelect();
  });

  const startChosenLevel = (levelId: string): void => {
    DebugUtils.debug(`Loading level: ${levelId}`);
    if (levelId.startsWith('custom_')) {
      const docId = levelId.slice('custom_'.length);
      const doc = customMapStore.get(docId);
      if (!doc) {
        DebugUtils.debug(`Custom map not found: ${docId}`);
        return;
      }
      gameManager.startCustomMap(doc);
    } else {
      gameManager.startGameWithLevel(levelId);
    }
    uiManager.setState(gameManager.getCurrentState());
  };
  levelSelectMenu.setLevelSelectCallback(startChosenLevel);
  mainMenu.setContinueCallback(startChosenLevel);

  // Keyboard for the two menu screens (in-game keys live in KeyboardBindings)
  window.addEventListener('keydown', event => {
    if (event.repeat || event.ctrlKey || event.metaKey || event.altKey || settingsPanel.isOpen()) {
      return;
    }
    if (daily.screen.isOpen()) {
      if (daily.screen.handleKey(event.key)) {
        event.preventDefault();
      }
      return;
    }
    if (campScreen.isOpen()) {
      if (campScreen.handleKey(event.key)) {
        event.preventDefault();
      }
      return;
    }
    const state = uiManager.getCurrentState();
    const used =
      state === GameConfig.GAME_STATES.MAIN_MENU
        ? mainMenu.handleKey(event.key)
        : state === GameConfig.GAME_STATES.LEVEL_SELECT
          ? levelSelectMenu.handleKey(event.key)
          : state === GameConfig.GAME_STATES.MAP_EDITOR
            ? mapEditorScreen.handleKey(event.key)
            : false;
    if (used) {
      event.preventDefault();
    }
  });

  levelSelectMenu.setBackCallback(() => {
    DebugUtils.debug('Returning to main menu');
    uiManager.setState(GameConfig.GAME_STATES.MAIN_MENU);
  });

  gameOverScreen.setRestartCallback(() => {
    DebugUtils.debug('Restarting game');
    const currentLevel = gameManager.getCurrentLevel();
    if (currentLevel) {
      if (currentLevel.id.startsWith('custom_')) {
        const docId = currentLevel.id.slice('custom_'.length);
        const doc = customMapStore.get(docId);
        if (doc) {
          gameManager.startCustomMap(doc);
        } else {
          gameManager.startGameWithLevel(currentLevel.id);
        }
      } else {
        gameManager.startGameWithLevel(currentLevel.id);
      }
      uiManager.setState(gameManager.getCurrentState());
    }
  });

  // After playing a custom map, jump straight back into the creator to tweak it
  const editCurrentCustomMap = (): void => {
    const level = gameManager.getCurrentLevel();
    const doc = level?.id.startsWith('custom_')
      ? customMapStore.get(level.id.slice('custom_'.length))
      : undefined;
    if (doc) {
      mapEditorReturnState = GameConfig.GAME_STATES.MAIN_MENU;
      uiManager.setState(GameConfig.GAME_STATES.MAP_EDITOR);
      mapEditorScreen.loadDocument(doc);
    }
  };
  gameOverScreen.setEditMapCallback(editCurrentCustomMap);
  victoryScreen.setEditMapCallback(editCurrentCustomMap);

  gameOverScreen.setMainMenuCallback(() => {
    DebugUtils.debug('Returning to main menu from game over');
    uiManager.setState(GameConfig.GAME_STATES.MAIN_MENU);
  });

  victoryScreen.setNextLevelCallback(() => {
    if (nextLevelId) {
      startChosenLevel(nextLevelId);
    }
  });

  gameOverScreen.setLevelSelectCallback(() => {
    refreshLevelSelect();
    uiManager.setState(GameConfig.GAME_STATES.LEVEL_SELECT);
  });

  victoryScreen.setLevelSelectCallback(() => {
    DebugUtils.debug('Returning to level select from victory');
    refreshLevelSelect();
    uiManager.setState(GameConfig.GAME_STATES.LEVEL_SELECT);
  });

  victoryScreen.setMainMenuCallback(() => {
    DebugUtils.debug('Returning to main menu from victory');
    uiManager.setState(GameConfig.GAME_STATES.MAIN_MENU);
  });

  bottomBar.setNextWaveCallback(() => gameManager.startNextWave());

  // Tower shop callbacks
  towerShop.setTowerSelectCallback((type: string) => {
    DebugUtils.debug(`Tower selected: ${type}`);
    const placementManager = gameManager.getTowerPlacementManager();
    placementManager.startPlacement(type);
    timeControlManager.startPlacement(true);
    placementManager.setCanAfford(canAffordSelectedTower(towerShop, gameManager));
  });

  // Tower placement callbacks
  const placementManager = gameManager.getTowerPlacementManager();

  placementManager.setTowerSelectedCallback(tower => {
    if (tower) {
      const screen = gameManager.getCamera().worldToDesign(tower.x, tower.y);
      const spot = TowerInfoPanel.placementFor(screen.x);
      towerInfoPanel.position.set(spot.x, spot.y);
      towerInfoPanel.showTowerInfo(tower);
    } else {
      towerInfoPanel.hide();
    }
  });

  // Tower info panel callbacks — economy owns spend/upgrade/sell; analytics listens on EventBus
  towerInfoPanel.setEconomyState(gameManager.getEconomyState());

  towerInfoPanel.setUpgradeCallback((specialtyId?: string) => {
    const tower = placementManager.getSelectedTower();
    if (!tower) {
      return;
    }
    if (gameManager.upgradeTower(tower, specialtyId)) {
      placementManager.refreshSelectedTowerVisuals();
      towerInfoPanel.showTowerInfo(tower);
      DebugUtils.debug(`Tower upgraded to level ${tower.getUpgradeLevel()}`);
    } else {
      DebugUtils.debug('Not enough money to upgrade');
    }
  });

  towerInfoPanel.setRepairCallback(() => {
    const tower = placementManager.getSelectedTower();
    if (tower && gameManager.repairTower(tower)) {
      towerInfoPanel.showTowerInfo(tower);
    }
  });

  towerInfoPanel.setSellCallback(() => {
    const tower = placementManager.getSelectedTower();
    if (!tower) {
      return;
    }
    const sellValue = gameManager.sellTower(tower);
    placementManager.removeSelectedTower();
    towerInfoPanel.hide();
    DebugUtils.debug(`Tower sold for $${sellValue}`);
  });

  // Registered last so they draw above every other screen
  uiManager.registerComponent('dailyScreen', daily.screen);
  uiManager.registerComponent('dailyEndScreen', daily.endScreen);
  uiManager.registerComponent('campScreen', campScreen);
  uiManager.registerComponent('settingsPanel', settingsPanel);

  const ui: UIContext = {
    openSettings,
    uiManager,
    bottomBar,
    towerShop,
    abilityBar,
    tips,
    tipBox,
    towerInfoPanel,
    campScreen,
    moneyAnimation,
    debugTestUIManager,
    timeControlUI,
    gameOverScreen,
    victoryScreen,
    waveBanner,
    bossCard,
    settingsPanel,
    mainMenu,
    levelSelectMenu,
    mapEditorScreen,
    debugInfoPanel,
  };

  bindGameHud(gameManager, ui);

  return ui;
}
