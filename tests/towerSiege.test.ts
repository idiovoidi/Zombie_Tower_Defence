import { describe, expect, test } from 'vitest';
import { towerRepairCost } from '../src/managers/EconomyState';
import { SMASHERS, TowerSiegeManager } from '../src/managers/TowerSiegeManager';
import { EventBus, GameEvents } from '../src/utils/EventBus';

function zombie(type: string, x: number, y = 0) {
  let swings = 0;
  return {
    position: { x, y },
    getType: () => type,
    getIsDying: () => false,
    playSmash: () => {
      swings++;
    },
    swings: () => swings,
  };
}

function tower(x: number, y = 40, health = 100) {
  let hp = health;
  return {
    position: { x, y },
    isAlive: () => hp > 0,
    takeDamage: (d: number) => {
      const dealt = Math.min(hp, d);
      hp -= dealt;
      return dealt;
    },
    hp: () => hp,
  };
}

describe('tanks and bosses smash towers', () => {
  test('a tank swings at a tower in reach after half a cooldown, then every cooldown', () => {
    const bus = EventBus.create();
    const smashed: Array<{ damage: number; wrecked: boolean }> = [];
    bus.on(GameEvents.TOWER_SMASHED, e => smashed.push(e));
    const siege = new TowerSiegeManager(bus);
    const tank = zombie('Tank', 0);
    const t = tower(0, 40);
    const { cooldownMs, damage } = SMASHERS['Tank'];

    siege.update(cooldownMs * 0.5 - 10, [tank], [t]);
    expect(smashed).toHaveLength(0);
    siege.update(20, [tank], [t]);
    expect(smashed).toHaveLength(1);
    expect(t.hp()).toBe(100 - damage);
    expect(tank.swings()).toBe(1);

    siege.update(cooldownMs - 50, [tank], [t]);
    expect(smashed).toHaveLength(1);
    siege.update(60, [tank], [t]);
    expect(smashed).toHaveLength(2);
  });

  test('ordinary zombies never smash and towers out of reach are safe', () => {
    const bus = EventBus.create();
    const siege = new TowerSiegeManager(bus);
    const near = tower(0, 30);
    const far = tower(0, 300);
    siege.update(10_000, [zombie('Basic', 0), zombie('Fast', 0)], [near]);
    expect(near.hp()).toBe(100);
    siege.update(10_000, [zombie('Boss', 0)], [far]);
    expect(far.hp()).toBe(100);
  });

  test('a wrecked tower is skipped for the next working one', () => {
    const bus = EventBus.create();
    const events: boolean[] = [];
    bus.on(GameEvents.TOWER_SMASHED, e => events.push(e.wrecked));
    const siege = new TowerSiegeManager(bus);
    const boss = zombie('Boss', 0);
    const weak = tower(0, 20, 40);
    const other = tower(0, 60, 200);

    siege.update(SMASHERS['Boss'].cooldownMs, [boss], [weak, other]);
    expect(weak.hp()).toBe(0);
    expect(events).toEqual([true]);
    siege.update(SMASHERS['Boss'].cooldownMs, [boss], [weak, other]);
    expect(other.hp()).toBe(200 - SMASHERS['Boss'].damage);
  });
});

describe('repair cost', () => {
  test('scales with missing health and charges extra for a wreck', () => {
    expect(towerRepairCost(0, 100, 200, false)).toBe(0);
    expect(towerRepairCost(50, 100, 200, false)).toBe(50);
    expect(towerRepairCost(100, 100, 200, true)).toBe(120);
    expect(towerRepairCost(1, 100, 40, false)).toBe(5);
  });
});
