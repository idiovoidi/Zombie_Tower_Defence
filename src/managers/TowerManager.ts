import { priceForCopy } from '../config/balanceConstants';
import { DebugConstants } from '../config/debugConstants';
import { GameConfig } from '../config/gameConfig';
import {
  calculateTowerDamage as calcDamageFromConstants,
  calculateTowerFireRate as calcFireRateFromConstants,
  calculateTowerRange as calcRangeFromConstants,
  calculateUpgradeCost as calcUpgradeCostFromConstants,
  TowerConstants,
  type TowerStats,
} from '../config/towerConstants';
import { debugMul, debugMulFloor } from '../debug/debugScale';

/** What a daily challenge forbids. */
interface BuildLimits {
  banned: string | null;
  maxTowers: number | null;
}

export class TowerManager {
  private static instance: TowerManager | null = null;
  private towerData: Map<string, TowerStats>;
  /** Multiplier on build cost, e.g. 0.9 for a 10% camp discount. */
  private costMultiplier = 1;
  private countOwned: (type: string) => number = () => 0;
  private countAll: () => number = () => 0;
  private limits: BuildLimits = { banned: null, maxTowers: null };

  public constructor() {
    this.towerData = new Map<string, TowerStats>();
    this.initializeTowerData();
  }

  /** Composition root registers the shared catalog used by getInstance() callers. */
  public static setInstance(manager: TowerManager): void {
    TowerManager.instance = manager;
  }

  public static getInstance(): TowerManager {
    if (!TowerManager.instance) {
      TowerManager.instance = new TowerManager();
    }
    return TowerManager.instance;
  }

  /** Test helper */
  public static resetInstance(): void {
    TowerManager.instance = null;
  }

  private initializeTowerData(): void {
    this.towerData.set(GameConfig.TOWER_TYPES.MACHINE_GUN, TowerConstants.MACHINE_GUN);
    this.towerData.set(GameConfig.TOWER_TYPES.SNIPER, TowerConstants.SNIPER);
    this.towerData.set(GameConfig.TOWER_TYPES.SHOTGUN, TowerConstants.SHOTGUN);
    this.towerData.set(GameConfig.TOWER_TYPES.FLAME, TowerConstants.FLAME);
    this.towerData.set(GameConfig.TOWER_TYPES.TESLA, TowerConstants.TESLA);
    this.towerData.set(GameConfig.TOWER_TYPES.GRENADE, TowerConstants.GRENADE);
    this.towerData.set(GameConfig.TOWER_TYPES.SLUDGE, TowerConstants.SLUDGE);
    this.towerData.set(GameConfig.TOWER_TYPES.FLOODLIGHT, TowerConstants.FLOODLIGHT);
  }

  public getTowerStats(type: string): TowerStats | undefined {
    return this.towerData.get(type);
  }

  public getTowerTypes(): string[] {
    return Array.from(this.towerData.keys());
  }

  /** Damage at display level — L1 equals catalog base (see balanceConstants). */
  public calculateTowerDamage(type: string, upgradeLevel: number): number {
    return debugMulFloor(
      calcDamageFromConstants(type, upgradeLevel),
      DebugConstants.TOWER_DAMAGE_MULTIPLIER
    );
  }

  public calculateTowerRange(type: string, upgradeLevel: number): number {
    return debugMulFloor(
      calcRangeFromConstants(type, upgradeLevel),
      DebugConstants.TOWER_RANGE_MULTIPLIER
    );
  }

  public calculateTowerFireRate(type: string, upgradeLevel: number): number {
    return debugMul(
      calcFireRateFromConstants(type, upgradeLevel),
      DebugConstants.TOWER_FIRE_RATE_MULTIPLIER
    );
  }

  public calculateUpgradeCost(type: string, upgradeLevel: number): number {
    return calcUpgradeCostFromConstants(type, upgradeLevel);
  }

  /** What the next tower of this type costs right now. */
  public getTowerCost(type: string): number {
    const baseStats = this.towerData.get(type);
    if (!baseStats) {
      return 0;
    }
    const base = debugMulFloor(baseStats.cost, DebugConstants.TOWER_COST_MULTIPLIER);
    return Math.floor(priceForCopy(base, this.countOwned(type)) * this.costMultiplier);
  }

  /** Lets prices follow how many of a type already stand on the map. */
  public setOwnedCounter(count: (type: string) => number, all: () => number = () => 0): void {
    this.countOwned = count;
    this.countAll = all;
  }

  public setBuildLimits(limits: BuildLimits): void {
    this.limits = limits;
  }

  /** Why another tower of this type can't be built now, in a word for the shop (null = it can). */
  public getBuildBlock(type: string): 'NONE LEFT' | 'FULL' | null {
    const { banned, maxTowers } = this.limits;
    if (type === banned) {
      return 'NONE LEFT';
    }
    return maxTowers !== null && this.countAll() >= maxTowers ? 'FULL' : null;
  }

  /** Set by the camp's Workshop. */
  public setCostMultiplier(multiplier: number): void {
    this.costMultiplier = Math.max(0, multiplier);
  }
}
