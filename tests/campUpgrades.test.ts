import { describe, expect, it } from 'vitest';
import { CampUpgradeManager } from '../src/managers/CampUpgradeManager';
import { TowerManager } from '../src/managers/TowerManager';

describe('Camp upgrades', () => {
  it('start with no effect', () => {
    const camp = new CampUpgradeManager();
    expect(camp.getStartingLivesBonus()).toBe(0);
    expect(camp.getRewardMultiplier()).toBe(1);
    expect(camp.getTowerCostMultiplier()).toBe(1);
  });

  it('apply one step per level bought and notify listeners', () => {
    const camp = new CampUpgradeManager();
    const bought: Array<[string, number]> = [];
    camp.onPurchase((id, level) => bought.push([id, level]));

    camp.purchaseUpgrade('defense');
    camp.purchaseUpgrade('economy');
    camp.purchaseUpgrade('economy');
    camp.purchaseUpgrade('training');

    expect(camp.getStartingLivesBonus()).toBe(5);
    expect(camp.getRewardMultiplier()).toBeCloseTo(1.2);
    expect(camp.getTowerCostMultiplier()).toBeCloseTo(0.95);
    expect(bought).toEqual([
      ['defense', 1],
      ['economy', 1],
      ['economy', 2],
      ['training', 1],
    ]);
  });

  it('Training Grounds discount lowers tower prices', () => {
    const towers = new TowerManager();
    const type = towers.getTowerTypes()[0];
    const full = towers.getTowerCost(type);
    towers.setCostMultiplier(0.9);
    expect(towers.getTowerCost(type)).toBe(Math.floor(full * 0.9));
  });
});
