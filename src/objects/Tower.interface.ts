/**
 * Interface for Tower objects to be used in the UpgradeSystem
 */
export interface ITower {
  getType(): string;
  getUpgradeLevel(): number;
  getPricePaid(): number;
  getMaxUpgradeLevel(): number;
  getUpgradeCost(): number;
  canUpgrade(): boolean;
  upgrade(specialtyId?: string): void;
  repair(): void;
  isWrecked(): boolean;
  getMissingHealth(): number;
  getMaxHealth(): number;
  getDamage(): number;
  getRange(): number;
  getFireRate(): number;
}
