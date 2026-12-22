import { type Application, Container, Graphics } from 'pixi.js';
import { earlyCallBonus, waveClearBonus } from '../config/balanceConstants';
import { DAILY_LEVEL_ID, type DailyChallenge, PLAIN_RULES } from '../config/daily';
import { DebugConstants } from '../config/debugConstants';
import { GameConfig } from '../config/gameConfig';
import { CAMERA, UI_DIMENSIONS } from '../config/visualConstants';
import { configureTowerRuntime } from '../core/towerRuntime';
import { type CustomMapDocument, registerCustomMap } from '../customMaps';
import { preferredTargetMode, type Tower } from '../objects/Tower';
import type { ITower } from '../objects/Tower.interface';
import type { Zombie } from '../objects/Zombie';
import { PixiAbilityVisuals } from '../renderers/effects/AbilityVisuals';
import { AmbientTintOverlay } from '../renderers/effects/AmbientTintOverlay';
import { EffectManager } from '../renderers/effects/EffectManager';
import type { SludgePoolEffect } from '../renderers/effects/SludgePoolEffect';
import { VignetteOverlay } from '../renderers/effects/VignetteOverlay';
import { lightingManager } from '../renderers/lighting/LightingManager';
import { VisualMapRenderer } from '../renderers/VisualMapRenderer';
import type { IStatTracker } from '../types/gameProviders';
import { Camera } from '../utils/Camera';
import { EffectCleanupManager } from '../utils/EffectCleanupManager';
import { EventBus, GameEvents } from '../utils/EventBus';
import { HitStop } from '../utils/HitStop';
import { LogExporter } from '../utils/LogExporter';
import { OptimizationValidator } from '../utils/OptimizationValidator';
import { PerformanceMonitor } from '../utils/PerformanceMonitor';
import { ResourceCleanupManager } from '../utils/ResourceCleanupManager';
import { TowerRangeVisualizer } from '../utils/TowerRangeVisualizer';
import { VisualEffects } from '../utils/VisualEffects';
import { ZombieStats } from '../utils/ZombieStats';
import { AbilityManager } from './AbilityManager';
import { AnalyticsState } from './AnalyticsState';
import { SoundManager } from './audio/SoundManager';
import { starsForWin } from './CampaignProgress';
import { CampUpgradeManager } from './CampUpgradeManager';
import { dailyLevel, dailyWaves } from './dailyLevel';
import { EconomyState } from './EconomyState';
import { trackFrameTelemetry } from './FrameTelemetry';
import { LevelManager } from './LevelManager';
import { LevelState } from './LevelState';
import { exportManualGameLog } from './ManualGameLogExporter';
import { MapManager } from './MapManager';
import { ProjectileManager } from './ProjectileManager';
import { SludgePoolManager } from './SludgePoolManager';
import { TowerCombatManager } from './TowerCombatManager';
import { TowerManager } from './TowerManager';
import { TowerPlacementManager } from './TowerPlacementManager';
import { TowerSiegeManager } from './TowerSiegeManager';
import { WaveManager } from './WaveManager';
import { ZombieManager } from './ZombieManager';

export interface GameManagerDeps {
  eventBus?: EventBus;
  towerManager?: TowerManager;
  rangeVisualizer?: TowerRangeVisualizer;
}

/**
 * GameManager - Session orchestrator / composition root for a play session.
 *
 * Owns LevelState, EconomyState, and AnalyticsState. Prefer those for domain work;
 * manager getters remain for UI/debug/AI providers.
 */
export class GameManager {
  private app: Application;
  private currentState: string;
  private lives: number;
  private score: number;

  private readonly eventBus: EventBus;
  private readonly soundManager: SoundManager;
  private readonly hitStop = new HitStop();
  private readonly rangeVisualizer: TowerRangeVisualizer;

  private levelState!: LevelState;
  private abilityManager!: AbilityManager;
  private abilityVisuals!: PixiAbilityVisuals;
  private economyState!: EconomyState;
  private analyticsState!: AnalyticsState;

  private mapManager: MapManager;
  private levelManager: LevelManager;
  private visualMapRenderer: VisualMapRenderer | null = null;
  private effectManager: EffectManager;

  private towerManager: TowerManager;
  private campUpgradeManager: CampUpgradeManager;
  private towerPlacementManager: TowerPlacementManager;
  private zombieManager: ZombieManager;
  private waveManager: WaveManager;
  private projectileManager: ProjectileManager;
  private towerCombatManager: TowerCombatManager;
  private towerSiegeManager: TowerSiegeManager;
  private sludgePoolManager: SludgePoolManager;

  private viewportContainer: Container;
  private worldContainer: Container;
  private playAreaMask: Graphics;
  private gameContainer: Container;
  private camera: Camera;
  private waveStartLives = 0;
  private awaitingFirstWave = false;
  /** The daily challenge being played, or null for any other run. */
  private daily: DailyChallenge | null = null;
  private wavesCleared = 0;
  private earlyCash = 0;
  /** Game time since the last wave was cleared. */
  private breakMs = 0;
  /** Lives at the start of the current run (levels differ; used for logs and survival rate). */
  private startingLives = 0;

  constructor(app: Application, deps: GameManagerDeps = {}) {
    this.app = app;
    this.currentState = GameConfig.GAME_STATES.MAIN_MENU;

    this.lives = DebugConstants.ENABLED ? DebugConstants.STARTING_LIVES : GameConfig.STARTING_LIVES;
    this.score = 0;

    this.eventBus = deps.eventBus ?? EventBus.create();
    EventBus.setInstance(this.eventBus);
    this.soundManager = new SoundManager(this.eventBus);
    this.hitStop.bind(this.eventBus);

    this.towerManager = deps.towerManager ?? new TowerManager();
    TowerManager.setInstance(this.towerManager);

    this.rangeVisualizer = deps.rangeVisualizer ?? new TowerRangeVisualizer();
    TowerRangeVisualizer.setInstance(this.rangeVisualizer);

    configureTowerRuntime({
      towerManager: this.towerManager,
      eventBus: this.eventBus,
      rangeVisualizer: this.rangeVisualizer,
    });

    // Fixed play-area viewport (mask stays put); camera transforms only worldContainer.
    this.viewportContainer = new Container();
    app.stage.addChildAt(this.viewportContainer, 0);

    this.playAreaMask = new Graphics()
      .rect(0, 0, UI_DIMENSIONS.PLAY_AREA_WIDTH, UI_DIMENSIONS.HEIGHT)
      .fill(0xffffff);
    this.playAreaMask.eventMode = 'none';
    this.viewportContainer.addChild(this.playAreaMask);
    this.viewportContainer.mask = this.playAreaMask;

    this.worldContainer = new Container();
    this.worldContainer.sortableChildren = true;
    this.viewportContainer.addChild(this.worldContainer);

    // Time-of-day colour wash (hidden unless a day/night cycle is running)
    this.viewportContainer.addChild(
      new AmbientTintOverlay(UI_DIMENSIONS.PLAY_AREA_WIDTH, UI_DIMENSIONS.HEIGHT, lightingManager)
    );

    // Screen-space edge darkening above the (panning) world, clipped by the play-area mask
    this.viewportContainer.addChild(
      new VignetteOverlay(UI_DIMENSIONS.PLAY_AREA_WIDTH, UI_DIMENSIONS.HEIGHT)
    );

    this.gameContainer = new Container();
    this.gameContainer.sortableChildren = true;
    this.gameContainer.zIndex = CAMERA.GAME_CONTENT_Z_INDEX;
    this.worldContainer.addChild(this.gameContainer);

    this.camera = new Camera(
      this.worldContainer,
      {
        worldWidth: UI_DIMENSIONS.PLAY_AREA_WIDTH,
        worldHeight: UI_DIMENSIONS.HEIGHT,
        viewportWidth: UI_DIMENSIONS.PLAY_AREA_WIDTH,
        viewportHeight: UI_DIMENSIONS.HEIGHT,
      },
      { maxZoom: CAMERA.MAX_ZOOM, zoomStep: CAMERA.ZOOM_STEP }
    );

    this.effectManager = new EffectManager(this.gameContainer);

    this.mapManager = new MapManager();
    this.levelManager = new LevelManager(this.mapManager);
    // Permanent upgrades bought with the stars LevelManager keeps count of
    this.campUpgradeManager = new CampUpgradeManager(() => this.levelManager.getTotalStars());
    this.campUpgradeManager.onChange(() => this.applyPrices());
    this.applyPrices();

    this.waveManager = new WaveManager();
    this.zombieManager = new ZombieManager(this.gameContainer, this.waveManager, this.mapManager);
    this.projectileManager = new ProjectileManager(this.gameContainer);
    this.towerPlacementManager = new TowerPlacementManager(
      this.gameContainer,
      this.towerManager,
      this.mapManager,
      this.effectManager.getContainer()
    );
    this.zombieManager.setTowerJammer((x, y, radius, ms) => {
      const near = this.towerPlacementManager
        .getPlacedTowers()
        .filter(t => t.isAlive() && Math.hypot(t.position.x - x, t.position.y - y) <= radius);
      for (const tower of near) {
        tower.jam(ms);
      }
      return near.length;
    });
    this.towerManager.setOwnedCounter(
      type => this.towerPlacementManager.countPlaced(type),
      () => this.towerPlacementManager.getPlacedTowers().length
    );
    this.towerCombatManager = new TowerCombatManager(1024, 768, this.eventBus);
    this.sludgePoolManager = new SludgePoolManager();
    this.towerSiegeManager = new TowerSiegeManager(this.eventBus);

    this.waveManager.reset(this.getStartingWave());

    this.initializeStateObjects();
    this.createAbilities();
    this.setupEventListeners();
    this.setupTowerPlacementCallbacks();
  }

  /** Call-in abilities (airstrike, barricade, repair crew) bought with cash. */
  private createAbilities(): void {
    this.abilityVisuals = new PixiAbilityVisuals(
      this.effectManager.getContainer(),
      this.gameContainer
    );
    this.abilityManager = new AbilityManager({
      canAfford: amount => this.economyState.canAfford(amount),
      spend: amount => this.spendMoney(amount),
      zombiesNear: (x, y, radius) =>
        this.towerCombatManager.queryZombiesInRadiusWithDistance(x, y, radius),
      towers: () => this.towerPlacementManager.getPlacedTowers(),
      toughness: () => 1 + ZombieStats.getWaveHealthGrowth() * Math.max(0, this.getWave() - 1),
      visuals: this.abilityVisuals,
      costMultiplier: () =>
        this.daily?.rules.callIns ?? this.campUpgradeManager.getCallInCostMultiplier(),
      cooldownMultiplier: () =>
        this.daily ? 1 : this.campUpgradeManager.getCallInCooldownMultiplier(),
      onUsed: (id, cost) => this.eventBus.emit(GameEvents.ABILITY_USED, { id, cost }),
    });
  }

  /** Tower prices: the camp's workshop, or the day's twist (a daily run ignores the camp). */
  private applyPrices(): void {
    this.towerManager.setCostMultiplier(
      this.daily?.rules.prices ?? this.campUpgradeManager.getTowerCostMultiplier()
    );
  }

  public getAbilityManager(): AbilityManager {
    return this.abilityManager;
  }

  /** Single source of truth for session start wave (WaveManager owns the counter). */
  private getStartingWave(): number {
    return DebugConstants.ENABLED ? DebugConstants.START_AT_WAVE : 1;
  }

  private initializeStateObjects(): void {
    this.levelState = new LevelState({
      container: this.gameContainer,
      mapManager: this.mapManager,
      worldWidth: 1024,
      worldHeight: 768,
      towerManager: this.towerManager,
      waveManager: this.waveManager,
      zombieManager: this.zombieManager,
      projectileManager: this.projectileManager,
      towerPlacementManager: this.towerPlacementManager,
      towerCombatManager: this.towerCombatManager,
      effectManager: this.effectManager,
    });

    const startingMoney = DebugConstants.ENABLED
      ? DebugConstants.STARTING_MONEY
      : GameConfig.STARTING_MONEY;
    this.economyState = new EconomyState({
      startingMoney,
      costCatalog: this.towerManager,
      eventBus: this.eventBus,
    });

    this.analyticsState = new AnalyticsState({
      gameManager: this,
      eventBus: this.eventBus,
    });
  }

  private setupEventListeners(): void {
    this.eventBus.on(GameEvents.DAMAGE_DEALT, data => {
      if (data.killed && data.overkill > 600) {
        const intensity = Math.min(5, data.overkill / 300);
        VisualEffects.triggerScreenShake(this.gameContainer, intensity, 150);
      }
    });

    this.eventBus.on(GameEvents.BOSS_ACT, ({ act }) => {
      if (act === 'arrive' || act === 'broken') {
        VisualEffects.triggerScreenShake(this.gameContainer, act === 'arrive' ? 7 : 4, 320);
      }
    });

    this.eventBus.on(GameEvents.SLUDGE_POOL_CREATED, data => {
      const pool = data.pool as SludgePoolEffect | null;
      if (pool) {
        this.sludgePoolManager.addPool(pool);
      }
    });
  }

  private setupTowerPlacementCallbacks(): void {
    this.towerPlacementManager.setTowerPlacedCallback((tower: Tower) => {
      const cost = tower.getPricePaid();
      if (this.spendMoney(cost)) {
        tower.setTargetMode(preferredTargetMode());
        tower.playPop('place');
        this.eventBus.emit(GameEvents.TOWER_PLACED, {
          type: tower.getType(),
          cost: cost,
        });
      }
    });
  }

  public init(): void {
    // Initialization complete - GameManager ready
  }

  /** Shared start-of-run reset: clears state, restarts analytics and the wave counter. */
  private resetRunState(): void {
    this.waveManager.setBaseDifficulty(1);
    this.waveManager.setLevel(null);
    ZombieStats.setWaveHealthGrowth(WaveManager.healthGrowthPerWave('Normal'));
    // Every run starts in the morning, whatever time the last one ended
    lightingManager.restartDay();
    this.clearGameState();
    EffectCleanupManager.clearAll();
    LogExporter.newSession();

    this.analyticsState.getBalanceTrackingManager().reset();
    this.analyticsState.getBalanceTrackingManager().enable();

    this.score = 0;
    this.wavesCleared = 0;
    this.earlyCash = 0;
    this.applyDailyRules();
    this.waveManager.reset(this.getStartingWave());
    this.abilityManager.reset();
    this.abilityVisuals.clear();
  }

  /** Put the day's twists in place, or take the last ones away. */
  private applyDailyRules(): void {
    const rules = this.daily?.rules ?? PLAIN_RULES;
    ZombieStats.setTwist(rules.zombieHealth, rules.zombieSpeed);
    this.towerManager.setBuildLimits(rules);
    this.towerCombatManager.setRapid(rules.rapid);
    this.applyPrices();
  }

  /** The daily challenge being played, if this run is one. */
  public getDaily(): DailyChallenge | null {
    return this.daily;
  }

  /** Play a day's challenge. It leaves the campaign, its stars and the camp alone. */
  public startDaily(challenge: DailyChallenge): void {
    const sector = this.levelManager.getLevel(challenge.sector);
    if (!sector) {
      return;
    }
    this.levelManager.registerLevel(dailyLevel(challenge, sector));
    this.startRun(DAILY_LEVEL_ID, challenge);
  }

  /** Shared end-of-setup: start tracking and open the build phase before wave 1. */
  private launchRun(): void {
    const aiEnabled = this.analyticsState.getAIPlayerManager().isEnabled();
    this.analyticsState.getStatTracker().startTracking(aiEnabled);

    this.startingLives = this.lives;
    this.waveStartLives = this.lives;
    // Nothing walks until the player says so: build first, then send wave 1
    this.awaitingFirstWave = true;
    this.breakMs = 0;
    this.currentState = GameConfig.GAME_STATES.WAVE_COMPLETE;
    this.eventBus.emit(GameEvents.RUN_START, {
      levelId: this.levelManager.getCurrentLevel()?.id ?? '',
    });
  }

  /** The wave the next "send" starts. */
  public getUpcomingWave(): number {
    return this.awaitingFirstWave ? this.getWave() : this.getWave() + 1;
  }

  /** Cash for sending the next wave right now (0 outside a break). */
  public getEarlyBonus(): number {
    const inBreak = this.currentState === GameConfig.GAME_STATES.WAVE_COMPLETE;
    return inBreak && !this.awaitingFirstWave
      ? earlyCallBonus(this.getUpcomingWave(), this.breakMs)
      : 0;
  }

  /**
   * Draw a level's map behind the menus without starting a run, so the main menu and level
   * select sit over the battlefield instead of a black screen.
   */
  public showMenuBackdrop(levelId = 'level1'): void {
    const level = this.levelManager.getLevel(levelId);
    if (!level || !this.mapManager.loadMap(level.map)) {
      return;
    }
    this.visualMapRenderer?.renderMap(level.map);
    this.syncCameraToCurrentMap();
    lightingManager.restartDay(); // menus show the battlefield in daylight, not last run's night
  }

  public startGameWithLevel(levelId: string): void {
    this.startRun(levelId, levelId === DAILY_LEVEL_ID ? this.daily : null);
  }

  private startRun(levelId: string, daily: DailyChallenge | null): void {
    this.prepareWaveOverridesForLevel(levelId);

    if (!this.levelManager.loadLevel(levelId)) {
      return;
    }

    const level = this.levelManager.getCurrentLevel();
    if (!level) {
      return;
    }

    this.daily = daily;
    this.resetRunState();
    const pressure = WaveManager.DIFFICULTY_SCALE[level.difficulty] ?? 1;
    this.waveManager.setBaseDifficulty(pressure * (daily?.rules.crowd ?? 1));
    this.waveManager.setLevel(level.id);
    if (daily) {
      this.waveManager.setDaily(dailyWaves(daily));
    }
    ZombieStats.setWaveHealthGrowth(
      WaveManager.healthGrowthPerWave(level.difficulty, level.totalWaves)
    );

    if (!DebugConstants.ENABLED) {
      const camp = daily ? null : this.campUpgradeManager;
      this.economyState.reset(level.startingMoney + (camp?.getStartingMoneyBonus() ?? 0));
      this.lives = level.startingLives + (camp?.getStartingLivesBonus() ?? 0);
    }
    this.visualMapRenderer?.renderMap(level.map);
    this.syncCameraToCurrentMap();

    this.launchRun();
  }

  /**
   * Debug helper: load a map layout by name and restart play.
   * Prefers the campaign/custom level that owns the map when one exists.
   */
  public startGameWithMap(mapName: string): boolean {
    const levelId = this.levelManager.findLevelIdByMap(mapName);
    if (levelId) {
      this.levelManager.unlockLevel(levelId);
      this.startGameWithLevel(levelId);
      return true;
    }

    if (!this.mapManager.loadMap(mapName)) {
      return false;
    }

    this.prepareWaveOverridesForLevel('');
    // No level owns this map: don't let the previous level's id/totalWaves leak into this run
    this.levelManager.clearCurrentLevel();
    this.daily = null;
    this.resetRunState();

    this.visualMapRenderer?.renderMap(mapName);
    this.syncCameraToCurrentMap();

    this.launchRun();
    return true;
  }

  private prepareWaveOverridesForLevel(levelId: string): void {
    if (!levelId.startsWith('custom_')) {
      this.waveManager.clearWaveOverrides();
    }
  }

  /**
   * Register a custom map document into managers and start playing it.
   */
  public startCustomMap(doc: CustomMapDocument): void {
    const { levelId } = registerCustomMap(doc, {
      mapManager: this.mapManager,
      levelManager: this.levelManager,
      waveManager: this.waveManager,
    });
    this.startGameWithLevel(levelId);
  }

  private clearGameState(): void {
    ResourceCleanupManager.cleanupGameResources({
      zombieManager: this.zombieManager,
      towerPlacementManager: this.towerPlacementManager,
      projectileManager: this.projectileManager,
      effectManager: this.effectManager,
      towerCombatManager: this.levelState.getTowerCombatManager(),
      waveManager: this.waveManager,
    });
  }

  private cleanupWaveObjects(): void {
    ResourceCleanupManager.cleanupWaveResources({
      zombieManager: this.zombieManager,
      projectileManager: this.projectileManager,
      effectManager: this.effectManager,
    });

    // Clear sludge pools and goo effects
    this.sludgePoolManager.clear();

    this.levelState.cleanupWave();
  }

  public gameOver(): void {
    if (this.currentState === GameConfig.GAME_STATES.GAME_OVER) {
      return;
    }

    this.currentState = GameConfig.GAME_STATES.GAME_OVER;

    const finalScore = this.getWave() * 1000 + this.getMoney();
    this.score = finalScore;

    const level = this.daily ? null : this.levelManager.getCurrentLevel();
    const wave = this.getWave();
    let newBest = false;
    if (level) {
      newBest = this.levelManager.recordBestWave(level.id, wave);
    }
    const bestWave = level ? this.levelManager.getBestWave(level.id) : wave;

    // Emit game over event
    this.eventBus.emit(GameEvents.GAME_OVER, { score: finalScore, wave, bestWave, newBest });
    this.finishDaily(false);

    if (this.analyticsState.isBalanceTrackingEnabled()) {
      this.analyticsState.getBalanceTrackingManager().performEndGameAnalysis();
    }

    if (!this.analyticsState.getAIPlayerManager().isEnabled()) {
      this.exportManualGameLog();
    }

    setTimeout(() => {
      this.clearGameState();
    }, 100);
  }

  private exportManualGameLog(): void {
    const balanceData = this.analyticsState.isBalanceTrackingEnabled()
      ? (this.analyticsState.getBalanceTrackingManager().generateReportData() as Record<
          string,
          unknown
        >)
      : undefined;

    exportManualGameLog({
      highestWave: this.getWave(),
      finalMoney: this.getMoney(),
      finalLives: this.lives,
      startLives: this.startingLives > 0 ? this.startingLives : this.lives,
      balanceData,
    });
  }

  public victory(): void {
    if (this.currentState === GameConfig.GAME_STATES.VICTORY) {
      return;
    }
    this.currentState = GameConfig.GAME_STATES.VICTORY;

    const level = this.daily ? null : this.levelManager.getCurrentLevel();
    const wave = this.getWave();
    const finalScore = wave * 1000 + this.getMoney() + this.lives * 10;
    this.score = finalScore;

    const stars = starsForWin(this.lives, this.startingLives);
    let unlockedLevelIds: string[] = [];
    let newBestStars = false;
    const starsBefore = level ? this.levelManager.getStars(level.id) : stars;
    if (level) {
      unlockedLevelIds = this.levelManager.markCompleted(level.id);
      this.levelManager.recordBestWave(level.id, wave);
      newBestStars = this.levelManager.recordStars(level.id, stars);
    }

    this.eventBus.emit(GameEvents.GAME_VICTORY, {
      levelId: level?.id ?? '',
      wave,
      score: finalScore,
      livesRemaining: this.lives,
      unlockedLevelIds,
      stars,
      newBestStars,
      starsGained: Math.max(0, stars - starsBefore),
    });
    this.finishDaily(true);

    if (this.analyticsState.isBalanceTrackingEnabled()) {
      this.analyticsState.getBalanceTrackingManager().performEndGameAnalysis();
    }
    this.clearGameState();
  }

  /** Tell the screens how a daily run went (after the usual end-of-run event). */
  private finishDaily(won: boolean): void {
    if (this.daily) {
      this.eventBus.emit(GameEvents.DAILY_FINISHED, {
        challenge: this.daily,
        run: {
          won,
          wavesCleared: this.wavesCleared,
          survivors: this.lives,
          earlyCash: this.earlyCash,
        },
      });
    }
  }

  /** Give up the level being played: nothing is won, lost or recorded. */
  public leaveRun(): void {
    this.currentState = GameConfig.GAME_STATES.MAIN_MENU;
    this.cleanupWaveObjects();
    this.clearGameState();
  }

  public getCurrentState(): string {
    return this.currentState;
  }

  public addMoney(amount: number): void {
    this.economyState.addMoney(amount);
  }

  public spendMoney(amount: number): boolean {
    return this.economyState.spendMoney(amount);
  }

  public addLives(amount: number): void {
    this.lives += amount;
    this.eventBus.emit(GameEvents.LIVES_CHANGED, { lives: this.lives });
  }

  public loseLife(amount = 1): void {
    if (DebugConstants.ENABLED && DebugConstants.DISABLE_GAME_OVER) {
      return;
    }

    if (this.currentState === GameConfig.GAME_STATES.GAME_OVER) {
      return; // Other zombies reaching the end in the same frame
    }

    this.lives = Math.max(0, this.lives - amount);
    // Trigger screen shake scaling with damage
    VisualEffects.triggerScreenShake(this.gameContainer, Math.min(15, amount * 4), 250);

    // Emit life lost event (UI listens for damage flash)
    this.eventBus.emit(GameEvents.LIFE_LOST, { amount, lives: this.lives });
    this.eventBus.emit(GameEvents.LIVES_CHANGED, { lives: this.lives });
    if (this.lives <= 0) {
      this.gameOver();
    }
  }

  public nextWave(): void {
    this.currentState = GameConfig.GAME_STATES.WAVE_COMPLETE;
  }

  public addScore(points: number): void {
    this.score += points;
  }

  public getMoney(): number {
    return this.economyState.getMoney();
  }

  /** Lives the current run began with (0 before any run). */
  public getStartingLives(): number {
    return this.startingLives;
  }

  public getLives(): number {
    return this.lives;
  }

  /** Wave number — owned by WaveManager. */
  public getWave(): number {
    return this.waveManager.getCurrentWave();
  }

  // Manager getters - delegate to contextual state objects
  public getSoundManager(): SoundManager {
    return this.soundManager;
  }

  /** Hit pause: the game loop scales game speed by its step() each frame. */
  public getHitStop(): HitStop {
    return this.hitStop;
  }

  public getCampUpgradeManager(): CampUpgradeManager {
    return this.campUpgradeManager;
  }

  public getTowerManager(): TowerManager {
    return this.towerManager;
  }

  public getWaveManager(): WaveManager {
    return this.waveManager;
  }

  public getMapManager(): MapManager {
    return this.mapManager;
  }

  public getLevelManager(): LevelManager {
    return this.levelManager;
  }

  public getAvailableLevels() {
    return this.levelManager.getAvailableLevels();
  }

  public getCurrentLevel() {
    return this.levelManager.getCurrentLevel();
  }

  public getZombieManager(): ZombieManager {
    return this.zombieManager;
  }

  public getTowerPlacementManager(): TowerPlacementManager {
    return this.towerPlacementManager;
  }

  public getMapRenderer(): VisualMapRenderer | null {
    return this.visualMapRenderer;
  }

  public getWorldContainer(): Container {
    return this.worldContainer;
  }

  public getCamera(): Camera {
    return this.camera;
  }

  /** The map is drawn once there is a stage to draw it on. */
  public createMapRenderer(): void {
    if (!this.visualMapRenderer) {
      this.visualMapRenderer = new VisualMapRenderer(
        this.app,
        this.mapManager,
        this.worldContainer,
        () => this.campUpgradeManager.getLevels()
      );
    }
  }

  private syncCameraToCurrentMap(): void {
    const mapData = this.mapManager.getCurrentMap();
    const width = mapData?.width ?? UI_DIMENSIONS.PLAY_AREA_WIDTH;
    const height = mapData?.height ?? UI_DIMENSIONS.HEIGHT;
    this.camera.setWorldSize(width, height);
    this.camera.reset();
    this.towerCombatManager.setWorldSize(width, height);
  }

  public getAIPlayerManager() {
    return this.analyticsState.getAIPlayerManager();
  }

  public getStatTracker(): IStatTracker {
    return this.analyticsState.getStatTracker();
  }

  public getBalanceTrackingManager() {
    return this.analyticsState.getBalanceTrackingManager();
  }

  public getBalanceIssues() {
    return this.analyticsState.getBalanceTrackingManager().getBalanceIssues();
  }

  public getTowerCombatManager(): TowerCombatManager {
    return this.towerCombatManager;
  }

  // Interface implementations for granular state providers
  public getPlacedTowers(): Tower[] {
    return this.towerPlacementManager.getPlacedTowers();
  }

  public getPlacedTowerCount(): number {
    return this.towerPlacementManager.getPlacedTowers().length;
  }

  public getZombies(): Zombie[] {
    return this.zombieManager.getZombies();
  }

  public getZombieCount(): number {
    return this.zombieManager.getZombies().length;
  }

  public enableBalanceTracking(): void {
    this.analyticsState.enableBalanceTracking();
  }

  public disableBalanceTracking(): void {
    this.analyticsState.disableBalanceTracking();
  }

  public isBalanceTrackingEnabled(): boolean {
    return this.analyticsState.isBalanceTrackingEnabled();
  }

  // Contextual state getters (new API)
  public getEventBus(): EventBus {
    return this.eventBus;
  }

  public getEconomyState(): EconomyState {
    return this.economyState;
  }

  /**
   * Upgrade a tower through the economy owner (spend + mutate + events).
   */
  public upgradeTower(tower: ITower, specialtyId?: string): boolean {
    return this.economyState.upgradeTower(tower, specialtyId);
  }

  /** Pay to bring a damaged or wrecked tower back to full health. */
  public repairTower(tower: ITower): boolean {
    return this.economyState.repairTower(tower);
  }

  /**
   * Sell a tower through the economy owner (refund + events). Caller removes it from the map.
   */
  public sellTower(tower: ITower): number {
    return this.economyState.sellTower(tower);
  }

  public update(deltaTime: number): void {
    PerformanceMonitor.startFrame();
    OptimizationValidator.trackFrame();

    if (this.currentState === GameConfig.GAME_STATES.WAVE_COMPLETE) {
      this.breakMs += deltaTime;
    }

    // Update visual map renderer
    PerformanceMonitor.startMeasure('visualMapRenderer');
    if (this.visualMapRenderer) {
      this.visualMapRenderer.updateFog(deltaTime);
    }
    PerformanceMonitor.endMeasure('visualMapRenderer');

    // Update analytics state (includes AI, stat tracker, balance tracking)
    PerformanceMonitor.startMeasure('analyticsState');
    this.analyticsState.update(deltaTime);
    PerformanceMonitor.endMeasure('analyticsState');

    // Combat tick owned by LevelState (effects, zombies, sync, towers, projectiles)
    const isPlaying = this.currentState === GameConfig.GAME_STATES.PLAYING;
    PerformanceMonitor.startMeasure('levelState');
    this.levelState.update(
      deltaTime,
      isPlaying,
      this.currentState === GameConfig.GAME_STATES.WAVE_COMPLETE
    );
    PerformanceMonitor.endMeasure('levelState');

    // Call-in abilities: cooldowns, bombs in flight, barricades (game time, also between waves)
    this.abilityManager.update(deltaTime);
    this.abilityVisuals.update(deltaTime);

    // Tanks and bosses smash towers they pass
    if (isPlaying) {
      this.towerSiegeManager.update(
        deltaTime,
        this.zombieManager.getZombies(),
        this.towerPlacementManager.getPlacedTowers()
      );
    }

    // Update sludge pool manager
    PerformanceMonitor.startMeasure('sludgePoolManager');
    this.sludgePoolManager.update(this.towerCombatManager, deltaTime);
    PerformanceMonitor.endMeasure('sludgePoolManager');

    if (isPlaying) {
      // Process zombie rewards and end-of-path damage
      const zombies = this.zombieManager.getZombies();
      for (let i = zombies.length - 1; i >= 0; i--) {
        const zombie = zombies[i];

        const healthComponent = zombie.getComponent('Health') as unknown as {
          isAlive: () => boolean;
        };
        if (healthComponent && !healthComponent.isAlive()) {
          // Dead zombies stay listed while their death animation plays: pay out once only
          if (!zombie.claimKillReward()) {
            continue;
          }
          const reward = Math.round(
            zombie.getReward() *
              (this.daily?.rules.bounty ?? this.campUpgradeManager.getRewardMultiplier())
          );
          this.addMoney(reward);
          this.addScore(10);

          // Emit zombie killed event - AnalyticsState listens and handles detailed tracking
          this.eventBus.emit(GameEvents.ZOMBIE_KILLED, {
            reward,
            type: zombie.getType(),
          });
          continue;
        }

        if (zombie.hasReachedEnd()) {
          const damage = zombie.getDamage();
          this.loseLife(damage);
          this.zombieManager.removeZombie(i);
        }
      }

      // Wave completion (after rewards, so the last kill of a wave is paid before it ends).
      // Zombies still playing their death animation don't hold the wave open.
      if (
        this.currentState === GameConfig.GAME_STATES.PLAYING &&
        this.zombieManager.isWaveComplete()
      ) {
        this.onWaveComplete();
      }
    }

    if (isPlaying) {
      trackFrameTelemetry({
        zombieManager: this.zombieManager,
        towerPlacementManager: this.towerPlacementManager,
        projectileManager: this.projectileManager,
        effectManager: this.effectManager,
      });
    }

    PerformanceMonitor.endFrame();
  }

  private onWaveComplete(): void {
    this.currentState = GameConfig.GAME_STATES.WAVE_COMPLETE;
    this.cleanupWaveObjects();

    const wave = this.getWave();

    // Calculate wave stats for event
    const totalZombiesSpawned = this.waveManager
      .getWaveCounts(wave)
      .reduce((sum, group) => sum + group.count, 0);
    const livesLostThisWave = this.waveStartLives - this.lives;

    this.breakMs = 0;
    this.wavesCleared++;
    this.addMoney(waveClearBonus(wave));

    // Emit wave complete event - AnalyticsState listens and handles tracking
    this.eventBus.emit(GameEvents.WAVE_COMPLETE, {
      wave,
      zombiesSpawned: totalZombiesSpawned,
      livesLost: livesLostThisWave,
    });

    // Clearing the level's final wave wins it (levels without totalWaves are endless)
    const level = this.levelManager.getCurrentLevel();
    if (level) {
      if (!this.daily) {
        this.levelManager.recordBestWave(level.id, wave);
      }
      if (level.totalWaves !== undefined && wave >= level.totalWaves) {
        this.victory();
      }
    }
  }

  public startNextWave(): void {
    // A finished run (won or lost) must not start another wave via debug hotkeys / dev API
    if (
      this.currentState === GameConfig.GAME_STATES.VICTORY ||
      this.currentState === GameConfig.GAME_STATES.GAME_OVER
    ) {
      return;
    }

    if (this.awaitingFirstWave) {
      this.awaitingFirstWave = false;
    } else {
      const bonus = this.getEarlyBonus();
      if (bonus > 0) {
        this.addMoney(bonus);
        this.earlyCash += bonus;
      }
      this.waveManager.nextWave();
    }
    ResourceCleanupManager.cleanupWaveResources({
      projectileManager: this.projectileManager,
      effectManager: this.effectManager,
    });

    this.zombieManager.startWave();
    this.currentState = GameConfig.GAME_STATES.PLAYING;

    const wave = this.getWave();
    this.waveStartLives = this.lives;
    PerformanceMonitor.recordWaveMemory(wave);

    // WAVE_START is notification-only — startWave already owned above
    this.eventBus.emit(GameEvents.WAVE_START, { wave });
  }
}
