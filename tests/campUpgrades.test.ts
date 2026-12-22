import { describe, expect, it, vi } from 'vitest';
import { CAMP_UPGRADES, CampUpgradeManager } from '../src/managers/CampUpgradeManager';
import { TowerManager } from '../src/managers/TowerManager';

function memoryStorage(initial: Record<string, string> = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
  };
}

describe('Camp upgrades', () => {
  it('start with no effect', () => {
    const camp = new CampUpgradeManager(() => 0, memoryStorage());
    expect(camp.getStartingLivesBonus()).toBe(0);
    expect(camp.getStartingMoneyBonus()).toBe(0);
    expect(camp.getRewardMultiplier()).toBe(1);
    expect(camp.getTowerCostMultiplier()).toBe(1);
    expect(camp.getCallInCostMultiplier()).toBe(1);
  });

  it('cost stars, apply one step per level and notify listeners', () => {
    const camp = new CampUpgradeManager(() => 5, memoryStorage());
    const changed = vi.fn();
    camp.onChange(changed);

    expect(camp.buy('walls')).toBe(true); // 1 star
    expect(camp.buy('scavengers')).toBe(true); // 1 star
    expect(camp.buy('scavengers')).toBe(true); // 2 stars
    expect(camp.getStarsFree()).toBe(1);
    expect(camp.buy('scavengers')).toBe(false); // level 3 costs 3
    expect(camp.buy('workshop')).toBe(true);

    expect(camp.getStarsFree()).toBe(0);
    expect(camp.getStartingLivesBonus()).toBe(10);
    expect(camp.getRewardMultiplier()).toBeCloseTo(1.16);
    expect(camp.getTowerCostMultiplier()).toBeCloseTo(0.96);
    expect(changed).toHaveBeenCalledTimes(4);
  });

  it('every upgrade maxed takes exactly the 30 stars the campaign has', () => {
    const camp = new CampUpgradeManager(() => 30, memoryStorage());
    for (const { id } of CAMP_UPGRADES) {
      while (camp.buy(id)) {
        // keep going to the top
      }
      expect(camp.getNextCost(id)).toBeNull();
    }
    expect(camp.getStarsFree()).toBe(0);
  });

  it('are saved, and handing them back returns every star', () => {
    const storage = memoryStorage();
    new CampUpgradeManager(() => 6, storage).buy('radio');
    const camp = new CampUpgradeManager(() => 6, storage);
    expect(camp.getLevel('radio')).toBe(1);
    camp.refundAll();
    expect(camp.getStarsFree()).toBe(6);
    expect(new CampUpgradeManager(() => 6, storage).getLevel('radio')).toBe(0);
  });

  it('ignore a damaged save, or one worth more stars than were earned', () => {
    const broken = memoryStorage({ 'ztd.camp.v1': '{nope' });
    expect(new CampUpgradeManager(() => 6, broken).getStarsSpent()).toBe(0);
    const rich = memoryStorage({ 'ztd.camp.v1': '{"walls":3}' });
    expect(new CampUpgradeManager(() => 2, rich).getLevel('walls')).toBe(0);
  });

  it('Workshop discount lowers tower prices', () => {
    const towers = new TowerManager();
    const type = towers.getTowerTypes()[0];
    const full = towers.getTowerCost(type);
    towers.setCostMultiplier(0.88);
    expect(towers.getTowerCost(type)).toBeLessThan(full);
  });
});
