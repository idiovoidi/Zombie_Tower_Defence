import { DebugConstants } from '../config/debugConstants';
import { CampaignProgress } from './CampaignProgress';
import type { MapManager } from './MapManager';

export interface LevelData {
  id: string;
  name: string;
  description: string;
  map: string; // Reference to map name in MapManager
  difficulty: 'Easy' | 'Normal' | 'Hard' | 'Nightmare';
  startingMoney: number;
  startingLives: number;
  /** Waves to clear for victory. Omit for an endless level. */
  totalWaves?: number;
  resourceModifiers: {
    wood: number;
    metal: number;
    energy: number;
  };
  unlockConditions?: {
    previousLevel?: string;
    minimumScore?: number;
  };
}

/** Play order for menus: branches sit next to the level that unlocks them; Endless last. */
export const CAMPAIGN_ORDER: readonly string[] = [
  'level1',
  'level2',
  'level7',
  'level9',
  'level3',
  'level10',
  'level4',
  'level11',
  'level5',
  'level6',
  'level8',
];

function campaignRank(id: string): number {
  const index = CAMPAIGN_ORDER.indexOf(id);
  return index === -1 ? CAMPAIGN_ORDER.length : index;
}

export class LevelManager {
  private levels: Map<string, LevelData>;
  private currentLevel: string;
  private unlockedLevels: Set<string>;
  private mapManager: MapManager;
  private progress: CampaignProgress;

  constructor(mapManager: MapManager, progress: CampaignProgress = new CampaignProgress()) {
    this.levels = new Map<string, LevelData>();
    this.currentLevel = '';
    this.unlockedLevels = new Set<string>();
    this.mapManager = mapManager;
    this.progress = progress;
    this.initializeLevels();
  }

  private initializeLevels(): void {
    // Initialize predefined levels
    this.levels.set('level1', {
      id: 'level1',
      name: 'Training Grounds',
      description: 'A basic level for learning the game mechanics',
      map: 'forked',
      difficulty: 'Easy',
      startingMoney: 1000,
      startingLives: 100,
      totalWaves: 10,
      resourceModifiers: { wood: 1.0, metal: 1.0, energy: 1.0 },
    });

    this.levels.set('level2', {
      id: 'level2',
      name: 'Forest Path',
      description: 'Navigate through the dense forest with limited sight',
      map: 'forest',
      difficulty: 'Normal',
      startingMoney: 800,
      startingLives: 80,
      totalWaves: 12,
      resourceModifiers: { wood: 1.5, metal: 0.8, energy: 1.0 },
      unlockConditions: { previousLevel: 'level1' },
    });

    this.levels.set('level3', {
      id: 'level3',
      name: 'Urban Maze',
      description: 'Defend against waves in the tight city streets',
      map: 'city',
      difficulty: 'Hard',
      startingMoney: 600,
      startingLives: 60,
      totalWaves: 15,
      resourceModifiers: { wood: 0.8, metal: 1.5, energy: 1.2 },
      unlockConditions: { previousLevel: 'level2' },
    });

    this.levels.set('level4', {
      id: 'level4',
      name: 'Factory Complex',
      description: 'Navigate the industrial maze with limited resources',
      map: 'industrial',
      difficulty: 'Nightmare',
      startingMoney: 500,
      startingLives: 50,
      totalWaves: 18,
      resourceModifiers: { wood: 0.6, metal: 1.8, energy: 1.5 },
      unlockConditions: { previousLevel: 'level3' },
    });

    this.levels.set('level5', {
      id: 'level5',
      name: 'Toxic Swamp',
      description: 'Survive the treacherous wetlands with scarce metal',
      map: 'swamp',
      difficulty: 'Nightmare',
      startingMoney: 400,
      startingLives: 40,
      totalWaves: 20,
      resourceModifiers: { wood: 2.0, metal: 0.5, energy: 1.0 },
      unlockConditions: { previousLevel: 'level4' },
    });

    this.levels.set('level6', {
      id: 'level6',
      name: 'Secret Laboratory',
      description: 'The final challenge - hold the lab until the outbreak ends',
      map: 'laboratory',
      difficulty: 'Nightmare',
      startingMoney: 300,
      startingLives: 30,
      totalWaves: 22,
      resourceModifiers: { wood: 0.5, metal: 0.5, energy: 2.0 },
      unlockConditions: { previousLevel: 'level5' },
    });

    // Post-campaign survival mode: no final wave, unlocked by clearing the Secret Laboratory
    this.levels.set('level8', {
      id: 'level8',
      name: 'Endless Siege',
      description: 'Beyond the last wave - how long can the camp hold?',
      map: 'laboratory',
      difficulty: 'Nightmare',
      startingMoney: 300,
      startingLives: 30,
      resourceModifiers: { wood: 0.5, metal: 0.5, energy: 2.0 },
      unlockConditions: { previousLevel: 'level6' },
    });

    this.levels.set('level7', {
      id: 'level7',
      name: 'The Long Road',
      description: 'A wider battlefield — pan the camera to defend the full stretch',
      map: 'highway',
      difficulty: 'Normal',
      startingMoney: 900,
      startingLives: 80,
      totalWaves: 15,
      resourceModifiers: { wood: 1.0, metal: 1.0, energy: 1.0 },
      unlockConditions: { previousLevel: 'level1' },
    });

    this.levels.set('level9', {
      id: 'level9',
      name: 'The Crossroads',
      description: 'The horde splits three ways - cover every lane before they meet',
      map: 'crossroads',
      difficulty: 'Normal',
      startingMoney: 850,
      startingLives: 80,
      totalWaves: 14,
      resourceModifiers: { wood: 1.0, metal: 1.2, energy: 1.0 },
      unlockConditions: { previousLevel: 'level7' },
    });

    this.levels.set('level10', {
      id: 'level10',
      name: 'Switchback Hill',
      description: 'A long hairpin climb - place towers where the road doubles back',
      map: 'switchback',
      difficulty: 'Hard',
      startingMoney: 600,
      startingLives: 60,
      totalWaves: 16,
      resourceModifiers: { wood: 1.2, metal: 1.0, energy: 1.0 },
      unlockConditions: { previousLevel: 'level3' },
    });

    this.levels.set('level11', {
      id: 'level11',
      name: 'Twin Forks',
      description: 'Two forks in a row - the dead split, rejoin, then split again',
      map: 'twinforks',
      difficulty: 'Nightmare',
      startingMoney: 450,
      startingLives: 45,
      totalWaves: 20,
      resourceModifiers: { wood: 0.8, metal: 1.4, energy: 1.2 },
      unlockConditions: { previousLevel: 'level4' },
    });

    // Unlock the first level by default, plus anything earned in earlier sessions
    this.unlockedLevels.add('level1');
    for (const id of this.progress.getUnlocked()) {
      if (this.levels.has(id)) {
        this.unlockedLevels.add(id);
      }
    }
    // Work unlocks out from wins too, so levels added after a save was made (or saves from
    // before unlocks were stored) open as soon as the level before them is cleared.
    for (const level of this.levels.values()) {
      const previous = level.unlockConditions?.previousLevel;
      if (
        this.progress.isCompleted(level.id) ||
        (previous && this.progress.isCompleted(previous))
      ) {
        this.unlockedLevels.add(level.id);
      }
    }

    if (DebugConstants.ENABLED && DebugConstants.UNLOCK_ALL_LEVELS) {
      for (const id of this.levels.keys()) {
        this.unlockedLevels.add(id);
      }
    }
  }

  /** Register or replace a level (used by custom map creator). */
  public registerLevel(data: LevelData, options?: { unlock?: boolean }): void {
    this.levels.set(data.id, { ...data });
    if (options?.unlock !== false) {
      this.unlockedLevels.add(data.id);
    }
  }

  public unregisterLevel(levelId: string): boolean {
    this.unlockedLevels.delete(levelId);
    if (this.currentLevel === levelId) {
      this.currentLevel = '';
    }
    return this.levels.delete(levelId);
  }

  public loadLevel(levelId: string): boolean {
    if (!this.levels.has(levelId) || !this.unlockedLevels.has(levelId)) {
      return false;
    }

    this.currentLevel = levelId;
    const level = this.levels.get(levelId);
    if (!level) {
      return false;
    }

    // Load the map for this level
    this.mapManager.loadMap(level.map);

    return true;
  }

  /** Forget the active level (e.g. a run started from a bare map that no level owns). */
  public clearCurrentLevel(): void {
    this.currentLevel = '';
  }

  public getCurrentLevel(): LevelData | undefined {
    return this.levels.get(this.currentLevel);
  }

  public getAvailableLevels(): LevelData[] {
    return Array.from(this.levels.values()).filter(level => this.unlockedLevels.has(level.id));
  }

  /** Every built-in campaign level, locked or not, in play order (for level-select display). */
  public getAllCampaignLevels(): LevelData[] {
    return Array.from(this.levels.values())
      .filter(level => !level.id.startsWith('custom_'))
      .sort((a, b) => campaignRank(a.id) - campaignRank(b.id));
  }

  /**
   * The level a "Continue" button should open: the first unlocked campaign level (in play
   * order) that has not been cleared, skipping Endless. Undefined once everything is cleared.
   */
  public getNextCampaignLevel(): LevelData | undefined {
    return this.getAllCampaignLevels().find(
      level =>
        level.totalWaves !== undefined &&
        this.unlockedLevels.has(level.id) &&
        !this.progress.isCompleted(level.id)
    );
  }

  /** Built-in campaign levels only (excludes custom_* ids). */
  public getCampaignLevels(): LevelData[] {
    return this.getAvailableLevels().filter(level => !level.id.startsWith('custom_'));
  }

  public getCustomLevels(): LevelData[] {
    return this.getAvailableLevels().filter(level => level.id.startsWith('custom_'));
  }

  /** Find a level that uses the given map name (first match). */
  public findLevelIdByMap(mapName: string): string | undefined {
    for (const level of this.levels.values()) {
      if (level.map === mapName) {
        return level.id;
      }
    }
    return undefined;
  }

  /**
   * Record a victory: marks the level completed and unlocks every level that lists it as
   * its `previousLevel`. Returns the ids that were newly unlocked.
   */
  public markCompleted(levelId: string): string[] {
    if (!this.levels.has(levelId)) {
      return [];
    }
    this.progress.markCompleted(levelId);

    const newlyUnlocked: string[] = [];
    for (const level of this.levels.values()) {
      if (level.unlockConditions?.previousLevel !== levelId) {
        continue;
      }
      // Save the unlock even when this session already had the level open (a test or debug
      // session can open levels early), so the win still counts next time the game loads.
      this.progress.addUnlocked(level.id);
      if (!this.unlockedLevels.has(level.id)) {
        this.unlockedLevels.add(level.id);
        newlyUnlocked.push(level.id);
      }
    }
    return newlyUnlocked;
  }

  public isLevelCompleted(levelId: string): boolean {
    return this.progress.isCompleted(levelId);
  }

  public getBestWave(levelId: string): number {
    return this.progress.getBestWave(levelId);
  }

  /** Remember the furthest wave reached on a level. Returns true for a new best. */
  public getStars(levelId: string): number {
    return this.progress.getStars(levelId);
  }

  public recordStars(levelId: string, stars: number): boolean {
    return this.progress.recordStars(levelId, stars);
  }

  public recordBestWave(levelId: string, wave: number): boolean {
    return this.progress.recordBestWave(levelId, wave);
  }

  public getLevel(levelId: string): LevelData | undefined {
    return this.levels.get(levelId);
  }

  public unlockLevel(levelId: string): void {
    if (this.levels.has(levelId)) {
      this.unlockedLevels.add(levelId);
    }
  }

  public isLevelUnlocked(levelId: string): boolean {
    return this.unlockedLevels.has(levelId);
  }
}
