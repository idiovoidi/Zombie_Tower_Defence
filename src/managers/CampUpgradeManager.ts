export interface CampUpgrade {
  id: string;
  name: string;
  description: string;
  baseCost: number;
  level: number;
  maxLevel: number;
}

/** Effect of one level of each camp upgrade. */
export const CAMP_UPGRADE_EFFECTS = {
  LIVES_PER_DEFENSE_LEVEL: 5,
  REWARD_BONUS_PER_ECONOMY_LEVEL: 0.1,
  COST_DISCOUNT_PER_TRAINING_LEVEL: 0.05,
} as const;

export class CampUpgradeManager {
  private upgrades: Map<string, CampUpgrade>;
  private purchaseListeners: Array<(upgradeId: string, level: number) => void> = [];

  constructor() {
    this.upgrades = new Map();
    this.initializeUpgrades();
  }

  private initializeUpgrades(): void {
    // Define available camp upgrades
    this.upgrades.set('defense', {
      id: 'defense',
      name: 'Fortifications',
      description: '+5 lives now and at the start of every level',
      baseCost: 500,
      level: 0,
      maxLevel: 5,
    });

    this.upgrades.set('economy', {
      id: 'economy',
      name: 'Scavenging',
      description: '+10% money from every kill',
      baseCost: 400,
      level: 0,
      maxLevel: 5,
    });

    this.upgrades.set('training', {
      id: 'training',
      name: 'Training Grounds',
      description: 'Towers cost 5% less per level',
      baseCost: 600,
      level: 0,
      maxLevel: 5,
    });
  }

  public getAvailableUpgrades(): CampUpgrade[] {
    return Array.from(this.upgrades.values());
  }

  public canUpgrade(upgradeId: string): boolean {
    const upgrade = this.upgrades.get(upgradeId);
    if (!upgrade) {
      return false;
    }
    return upgrade.level < upgrade.maxLevel;
  }

  public getUpgradeCost(upgradeId: string): number {
    const upgrade = this.upgrades.get(upgradeId);
    if (!upgrade) {
      return 0;
    }

    // Cost increases with each level
    return Math.floor(upgrade.baseCost * 1.5 ** upgrade.level);
  }

  public purchaseUpgrade(upgradeId: string): boolean {
    const upgrade = this.upgrades.get(upgradeId);
    if (!upgrade || !this.canUpgrade(upgradeId)) {
      return false;
    }

    upgrade.level++;
    for (const listener of this.purchaseListeners) {
      listener(upgradeId, upgrade.level);
    }
    return true;
  }

  /** Called after each successful purchase, so the game can apply the effect. */
  public onPurchase(listener: (upgradeId: string, level: number) => void): void {
    this.purchaseListeners.push(listener);
  }

  /** Extra lives granted at the start of each level by Fortifications. */
  public getStartingLivesBonus(): number {
    return this.getUpgradeLevel('defense') * CAMP_UPGRADE_EFFECTS.LIVES_PER_DEFENSE_LEVEL;
  }

  /** Kill-reward multiplier from Scavenging (1 = no bonus). */
  public getRewardMultiplier(): number {
    return (
      1 + this.getUpgradeLevel('economy') * CAMP_UPGRADE_EFFECTS.REWARD_BONUS_PER_ECONOMY_LEVEL
    );
  }

  /** Tower cost multiplier from Training Grounds (1 = full price). */
  public getTowerCostMultiplier(): number {
    return (
      1 - this.getUpgradeLevel('training') * CAMP_UPGRADE_EFFECTS.COST_DISCOUNT_PER_TRAINING_LEVEL
    );
  }

  public getUpgradeLevel(upgradeId: string): number {
    const upgrade = this.upgrades.get(upgradeId);
    return upgrade ? upgrade.level : 0;
  }
}
