import type { Application, Container } from 'pixi.js';
import { DebugConstants } from '../config/debugConstants';
import { GameConfig } from '../config/gameConfig';
import { UI_DIMENSIONS } from '../config/visualConstants';
import { customMapStore, syncCustomMapsToManagers } from '../customMaps';
import { type CustomMapDocument, customLevelId, customMapKey } from '../customMaps/types';
import type { GameManager } from '../managers/GameManager';
import type { TimeControlManager } from '../managers/TimeControlManager';
import { TipsManager } from '../managers/TipsManager';
import { AbilityBar } from '../ui/AbilityBar';
import { BottomBar } from '../ui/BottomBar';
import { CampUpgradePanel } from '../ui/CampUpgradePanel';
import { DebugInfoPanel } from '../ui/DebugInfoPanel';
import { DebugTestUIManager } from '../ui/DebugTestUIManager';
import { GameOverScreen } from '../ui/GameOverScreen';
import { LevelSelectMenu } from '../ui/LevelSelectMenu';
import { MainMenu } from '../ui/MainMenu';
import { MapEditorScreen } from '../ui/MapEditorScreen';
import { MoneyAnimation } from '../ui/MoneyAnimation';
import { menuProgress } from '../ui/menuData';
import { NextWavePreview } from '../ui/NextWavePreview';
import { SettingsPanel } from '../ui/SettingsPanel';
import { TimeControlUI } from '../ui/TimeControlUI';
import { TipBox } from '../ui/TipBox';
import { TowerInfoPanel } from '../ui/TowerInfoPanel';
import { TowerShop } from '../ui/TowerShop';
import { MetalUI } from '../ui/theme/MetalUI';
import { UIManager } from '../ui/UIManager';
import { VictoryScreen } from '../ui/VictoryScreen';
import { WaveBanner } from '../ui/WaveBanner';
import { announceWaveClear, announceWaveStart, previewWave } from '../ui/waveAnnouncement';
import { DebugUtils } from '../utils/DebugUtils';
import { GameEvents } from '../utils/EventBus';
import { PlayerPrefs } from '../utils/PlayerPrefs';
import { VisualEffects } from '../utils/VisualEffects';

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

export interface UIContext {
  /** Opens the settings and controls screen (pausing the game while it is open). */
  openSettings: () => void;
  uiManager: UIManager;
  bottomBar: BottomBar;
  towerShop: TowerShop;
  abilityBar: AbilityBar;
  tips: TipsManager;
  tipBox: TipBox;
  /** Steel plate behind the shop column; only shown in a level. */
  sidePlate: Container;
  towerInfoPanel: TowerInfoPanel;
  campUpgradePanel: CampUpgradePanel;
  moneyAnimation: MoneyAnimation;
  debugTestUIManager: DebugTestUIManager;
  timeControlUI: TimeControlUI;
  gameOverScreen: GameOverScreen;
  victoryScreen: VictoryScreen;
  waveBanner: WaveBanner;
  nextWavePreview: NextWavePreview;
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

  // Steel plate under all UI for the column beside the 1024px map (the shop covers it in-game)
  const sidePlateX = UI_DIMENSIONS.PLAY_AREA_WIDTH;
  const sidePlate = MetalUI.createSidePlate(
    GameConfig.SCREEN_WIDTH - sidePlateX,
    GameConfig.SCREEN_HEIGHT
  );
  sidePlate.position.set(sidePlateX, 0);
  app.stage.addChild(sidePlate);

  const screenWidth = GameConfig.SCREEN_WIDTH;
  const screenHeight = GameConfig.SCREEN_HEIGHT;
  const shopWidth = GameConfig.UI_SHOP_WIDTH;
  const bottomBarHeight = GameConfig.UI_BOTTOM_BAR_HEIGHT;

  // Bottom bar and speed bar line up with the 1024px map, not the shop column (the metal
  // rail between map and shop sits in the 36px gap; both bars used to hang over it)
  const playWidth = UI_DIMENSIONS.PLAY_AREA_WIDTH;
  const bottomBarWidth = playWidth;
  const bottomBar = new BottomBar(bottomBarWidth);
  bottomBar.position.set(0, screenHeight - bottomBarHeight);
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

  const nextWavePreview = new NextWavePreview();
  uiManager.registerComponent('nextWavePreview', nextWavePreview);
  nextWavePreview.hide();

  const towerManager = gameManager.getTowerManager();
  const towerShop = new TowerShop(towerManager);
  towerShop.position.set(screenWidth - shopWidth, 0);
  uiManager.registerComponent('towerShop', towerShop);

  // Call-in abilities sit under the tower buttons, so they show and hide with the shop
  const abilityBar = new AbilityBar(gameManager.getAbilityManager(), () =>
    cancelPlacementForAbility(gameManager, towerShop, timeControlManager)
  );
  abilityBar.position.set(8, 688);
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
    settingsPanel.open(() => {
      if (pausedHere && timeControlManager.getIsPaused()) {
        timeControlManager.resume();
      }
    });
  };

  const timeControlUI = new TimeControlUI(
    timeControlManager,
    gameManager.getSoundManager(),
    openSettings
  );
  const timeControlWidth = timeControlUI.getControlWidth();
  timeControlUI.position.set(playWidth - timeControlWidth - 10, 10);
  uiManager.registerComponent('timeControlUI', timeControlUI);

  mainMenu.setSettingsCallback(openSettings);
  mainMenu.setProgressProvider(() => menuProgress(gameManager.getLevelManager()));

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

  const campUpgradeManager = gameManager.getCampUpgradeManager();
  const campUpgradePanel = new CampUpgradePanel();
  campUpgradePanel.setCampUpgradeManager(campUpgradeManager);
  uiManager.registerComponent('campUpgradePanel', campUpgradePanel);
  campUpgradePanel.hide();
  // Training Grounds changes tower prices: refresh the shop's cost labels
  campUpgradeManager.onPurchase(() => towerShop.refreshCosts());

  campUpgradePanel.setUpgradeCallback((upgradeId: string, cost: number) => {
    if (gameManager.getMoney() >= cost) {
      gameManager.spendMoney(cost);
      DebugUtils.debug(`Purchased camp upgrade: ${upgradeId} for $${cost}`);
      return true;
    }
    DebugUtils.debug('Not enough money for camp upgrade');
    return false;
  });

  const moneyAnimation = new MoneyAnimation(app.stage);
  const eventBus = gameManager.getEventBus();

  // UI reactions via typed EventBus (no GameManager callback setters)
  eventBus.on(GameEvents.MONEY_EARNED, amount => {
    moneyAnimation.showMoneyGain(amount);
  });

  eventBus.on(GameEvents.LIFE_LOST, () => {
    VisualEffects.createDamageFlash(app.stage, GameConfig.SCREEN_WIDTH, GameConfig.SCREEN_HEIGHT);
  });

  const isPlayingCustomMap = (): boolean =>
    gameManager.getCurrentLevel()?.id.startsWith('custom_') ?? false;

  eventBus.on(GameEvents.GAME_OVER, data => {
    waveBanner.dismiss();
    settingsPanel.close();
    gameOverScreen.setEditMapVisible(isPlayingCustomMap());
    gameOverScreen.showGameOver(data.score, data);
    uiManager.setState(GameConfig.GAME_STATES.GAME_OVER);
  });

  eventBus.on(GameEvents.GAME_VICTORY, data => {
    waveBanner.dismiss();
    settingsPanel.close();
    const levelManager = gameManager.getLevelManager();
    victoryScreen.setEditMapVisible(isPlayingCustomMap());
    victoryScreen.showVictory({
      score: data.score,
      wave: data.wave,
      livesRemaining: data.livesRemaining,
      stars: data.stars,
      newBestStars: data.newBestStars,
      unlockedLevelNames: data.unlockedLevelIds
        .map(id => levelManager.getLevel(id)?.name)
        .filter((name): name is string => name !== undefined),
    });
    uiManager.setState(GameConfig.GAME_STATES.VICTORY);
  });

  // Event handlers
  let hudUi: UIContext | null = null;

  const refreshLevelSelect = (): void => {
    syncCustomMapsToManagers(customMapStore.list(), {
      mapManager: gameManager.getMapManager(),
      levelManager: gameManager.getLevelManager(),
    });
    const levelManager = gameManager.getLevelManager();
    // Campaign sectors always listed (locked ones dimmed); custom maps only once saved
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

  const pushHudAfterPlayStart = (): void => {
    if (hudUi) {
      syncGameHud(gameManager, hudUi);
    }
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
    setupCampClickCallback(gameManager, campUpgradePanel);
    pushHudAfterPlayStart();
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
    setupCampClickCallback(gameManager, campUpgradePanel);
    pushHudAfterPlayStart();
  };
  levelSelectMenu.setLevelSelectCallback(startChosenLevel);
  mainMenu.setContinueCallback(startChosenLevel);

  // Keyboard for the two menu screens (in-game keys live in KeyboardBindings)
  window.addEventListener('keydown', event => {
    if (event.repeat || event.ctrlKey || event.metaKey || event.altKey || settingsPanel.isOpen()) {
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
      setupCampClickCallback(gameManager, campUpgradePanel);
      pushHudAfterPlayStart();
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

  victoryScreen.setLevelSelectCallback(() => {
    DebugUtils.debug('Returning to level select from victory');
    refreshLevelSelect();
    uiManager.setState(GameConfig.GAME_STATES.LEVEL_SELECT);
  });

  victoryScreen.setMainMenuCallback(() => {
    DebugUtils.debug('Returning to main menu from victory');
    uiManager.setState(GameConfig.GAME_STATES.MAIN_MENU);
  });

  // Next wave callback (BottomBar owns the button)
  bottomBar.setNextWaveCallback(createNextWaveCallback(bottomBar, gameManager));

  // Tower shop callbacks
  towerShop.setTowerSelectCallback((type: string) => {
    DebugUtils.debug(`Tower selected: ${type}`);
    const placementManager = gameManager.getTowerPlacementManager();
    placementManager.startPlacement(type);
    timeControlManager.startPlacement(true);
    const { affordable } = canAffordSelectedTower(towerShop, gameManager);
    placementManager.setCanAfford(affordable);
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

  // Registered last so it draws above every other screen
  uiManager.registerComponent('settingsPanel', settingsPanel);

  const ui: UIContext = {
    openSettings,
    uiManager,
    bottomBar,
    towerShop,
    abilityBar,
    tips,
    tipBox,
    sidePlate,
    towerInfoPanel,
    campUpgradePanel,
    moneyAnimation,
    debugTestUIManager,
    timeControlUI,
    gameOverScreen,
    victoryScreen,
    waveBanner,
    nextWavePreview,
    settingsPanel,
    mainMenu,
    levelSelectMenu,
    mapEditorScreen,
    debugInfoPanel,
  };

  hudUi = ui;
  bindGameHudEvents(gameManager, ui);

  return ui;
}

/** Update everything that depends on the player's current money. */
function refreshMoneyDependents(gameManager: GameManager, ui: UIContext, money: number): void {
  ui.towerShop.updateAffordability(money);
  ui.campUpgradePanel.setMoneyAvailable(money);

  const placementManager = gameManager.getTowerPlacementManager();
  if (placementManager.isInPlacementMode()) {
    const { affordable } = canAffordSelectedTower(ui.towerShop, gameManager);
    placementManager.setCanAfford(affordable);
  }
}

/**
 * Push money/lives/wave/next-wave UI from game state (also used after level start).
 */
export function syncGameHud(gameManager: GameManager, ui: UIContext): void {
  const money = gameManager.getMoney();
  ui.bottomBar.updateMoney(money);
  ui.bottomBar.updateLives(gameManager.getLives());
  ui.bottomBar.updateWave(gameManager.getWave());
  refreshMoneyDependents(gameManager, ui, money);

  if (gameManager.getCurrentState() === GameConfig.GAME_STATES.WAVE_COMPLETE) {
    ui.bottomBar.showNextWaveButton();
  } else {
    ui.bottomBar.hideNextWaveButton();
  }
  refreshNextWavePreview(gameManager, ui);
}

/** Final (scaled) zombie counts for a wave, as the spawner will produce them. */
function waveGroupCounts(gameManager: GameManager, wave: number) {
  const waveManager = gameManager.getWaveManager();
  return waveManager.getZombiesForWave(wave).map(group => ({
    type: group.type,
    count: waveManager.calculateZombieCount(group.count, wave, group.type),
  }));
}

/** The upcoming wave is always the current one + 1 (the counter advances when a wave starts). */
function refreshNextWavePreview(gameManager: GameManager, ui: UIContext): void {
  const next = gameManager.getWave() + 1;
  ui.nextWavePreview.setPreview(
    previewWave(next, waveGroupCounts(gameManager, next), gameManager.getCurrentLevel()?.totalWaves)
  );
}

/**
 * Subscribe HUD surfaces to economy/wave events instead of polling every frame.
 */
function bindGameHudEvents(gameManager: GameManager, ui: UIContext): void {
  const eventBus = gameManager.getEventBus();

  const refreshMoney = (): void => {
    const money = gameManager.getMoney();
    ui.bottomBar.updateMoney(money);
    refreshMoneyDependents(gameManager, ui, money);
  };

  const refreshLives = (): void => {
    ui.bottomBar.updateLives(gameManager.getLives());
  };

  const refreshWave = (): void => {
    ui.bottomBar.updateWave(gameManager.getWave());
  };

  eventBus.on(GameEvents.MONEY_EARNED, refreshMoney);
  eventBus.on(GameEvents.MONEY_SPENT, refreshMoney);
  eventBus.on(GameEvents.LIFE_LOST, refreshLives);
  eventBus.on(GameEvents.LIVES_CHANGED, refreshLives);
  eventBus.on(GameEvents.WAVE_START, ({ wave }) => {
    if (wave === 1) {
      ui.tips.begin(gameManager.getCurrentLevel()?.id === 'level1');
    } else {
      ui.tips.notify('waveStarted');
    }
    refreshWave();
    ui.bottomBar.hideNextWaveButton();

    ui.waveBanner.announce(announceWaveStart(wave, waveGroupCounts(gameManager, wave)));
    refreshNextWavePreview(gameManager, ui);
  });
  eventBus.on(GameEvents.TOWER_PLACED, () => ui.tips.notify('towerPlaced'));
  eventBus.on(GameEvents.TOWER_UPGRADED, () => ui.tips.notify('towerUpgraded'));
  eventBus.on(GameEvents.ABILITY_USED, () => ui.tips.notify('abilityUsed'));
  eventBus.on(GameEvents.GAME_OVER, () => ui.tips.stop());
  eventBus.on(GameEvents.GAME_VICTORY, () => ui.tips.stop());
  eventBus.on(GameEvents.WAVE_COMPLETE, ({ wave, livesLost }) => {
    ui.bottomBar.showNextWaveButton();
    ui.waveBanner.announce(announceWaveClear(wave, livesLost));
    refreshNextWavePreview(gameManager, ui);
  });

  syncGameHud(gameManager, ui);
}

function createNextWaveCallback(
  uiComponent: { hideNextWaveButton: () => void },
  gameManager: GameManager
): () => void {
  return () => {
    DebugUtils.debug('Starting next wave');
    gameManager.startNextWave();
    uiComponent.hideNextWaveButton();
  };
}

export function setupCampClickCallback(
  gameManager: GameManager,
  campUpgradePanel: CampUpgradePanel
): void {
  const mapRenderer = gameManager.getMapRenderer();
  if (mapRenderer) {
    DebugUtils.debug('Setting up camp click callback');
    mapRenderer.setCampClickCallback(() => {
      DebugUtils.debug('🏕️ Camp clicked - opening upgrade panel');
      campUpgradePanel.show();
    });
    DebugUtils.debug('Camp click callback set successfully');
  } else {
    DebugUtils.debug('⚠️ Map renderer not available');
  }
}

export function canAffordSelectedTower(
  towerShop: TowerShop,
  gameManager: GameManager
): { affordable: boolean; cost: number; selectedType: string | null } {
  const selectedType = towerShop.getSelectedTowerType();
  if (!selectedType) {
    return { affordable: false, cost: 0, selectedType: null };
  }
  const cost = gameManager.getTowerManager().getTowerCost(selectedType);
  return { affordable: gameManager.getMoney() >= cost, cost, selectedType };
}
