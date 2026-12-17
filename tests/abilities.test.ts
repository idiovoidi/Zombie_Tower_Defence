import { describe, expect, test } from 'vitest';
import { ABILITIES, AIRSTRIKE, BARRICADE } from '../src/config/abilityConfig';
import {
  AbilityManager,
  type AbilityTower,
  type AbilityZombie,
} from '../src/managers/AbilityManager';

function zombie(x: number, y = 0, hp = 1000) {
  const z = {
    position: { x, y },
    hp,
    slow: 0,
    takeDamage(d: number) {
      z.hp -= d;
      return d;
    },
    setAbilitySlow(s: number) {
      z.slow = s;
    },
  };
  return z;
}

function tower(missing: number) {
  const t = {
    missing,
    getMissingHealth: () => t.missing,
    repair() {
      t.missing = 0;
    },
  };
  return t;
}

function setup(
  money: number,
  zombies: ReturnType<typeof zombie>[] = [],
  towers: AbilityTower[] = []
) {
  const wallet = { money };
  const used: string[] = [];
  const abilities = new AbilityManager({
    canAfford: a => wallet.money >= a,
    spend: a => {
      if (wallet.money < a) return false;
      wallet.money -= a;
      return true;
    },
    zombiesNear: (x, y, r) =>
      zombies
        .map(z => ({
          zombie: z as AbilityZombie,
          distance: Math.hypot(z.position.x - x, z.position.y - y),
        }))
        .filter(e => e.distance <= r),
    towers: () => towers,
    toughness: () => 1,
    onUsed: id => used.push(id),
  });
  return { abilities, wallet, used };
}

describe('call-in abilities', () => {
  test('airstrike waits for a target, charges, then bombs land over time', () => {
    const z = zombie(0);
    const { abilities, wallet } = setup(1000, [z]);
    expect(abilities.trigger('airstrike')).toBe(true);
    expect(abilities.isArmed()).toBe(true);
    expect(wallet.money).toBe(1000); // not charged until it lands somewhere

    abilities.useAt(0, 0);
    expect(wallet.money).toBe(1000 - ABILITIES.airstrike.baseCost);
    abilities.update(0);
    expect(z.hp).toBeLessThan(1000); // first bomb right away
    const afterFirst = z.hp;
    abilities.update(AIRSTRIKE.BLAST_SPACING_MS * AIRSTRIKE.BLASTS);
    expect(z.hp).toBeLessThan(afterFirst);
  });

  test('each use costs more and starts a cooldown', () => {
    const { abilities } = setup(10_000, [], [tower(50)]);
    const first = abilities.getCost('repair');
    abilities.trigger('repair');
    expect(abilities.getCost('repair')).toBe(first + ABILITIES.repair.costStep);
    expect(abilities.whyUnavailable('repair')).toBe('cooldown');
    abilities.update(ABILITIES.repair.cooldownMs);
    expect(abilities.whyUnavailable('repair')).toBe('nothing-to-do'); // already fixed
  });

  test('repair crew fixes every hurt tower at once', () => {
    const a = tower(30);
    const b = tower(0);
    const c = tower(100);
    const { abilities, used } = setup(1000, [], [a, b, c]);
    expect(abilities.trigger('repair')).toBe(true);
    expect(a.missing + c.missing).toBe(0);
    expect(used).toEqual(['repair']);
  });

  test("can't use what you can't afford", () => {
    const { abilities } = setup(10);
    expect(abilities.whyUnavailable('barricade')).toBe('money');
    expect(abilities.trigger('barricade')).toBe(false);
    expect(abilities.isArmed()).toBe(false);
  });

  test('barricade slows zombies inside it and lets them go after', () => {
    const inside = zombie(10);
    const outside = zombie(500);
    const { abilities } = setup(1000, [inside, outside]);
    abilities.trigger('barricade');
    abilities.useAt(0, 0);
    abilities.update(16);
    expect(inside.slow).toBe(BARRICADE.SLOW);
    expect(outside.slow).toBe(0);
    inside.position.x = 400; // walked out
    abilities.update(16);
    expect(inside.slow).toBe(0);
    inside.position.x = 0;
    abilities.update(BARRICADE.DURATION_MS);
    expect(inside.slow).toBe(0); // barricade gone
  });

  test('pressing an armed ability again cancels it; reset clears prices', () => {
    const { abilities } = setup(10_000, [], [tower(1)]);
    abilities.trigger('airstrike');
    abilities.trigger('airstrike');
    expect(abilities.isArmed()).toBe(false);
    abilities.trigger('repair');
    abilities.reset();
    expect(abilities.getCost('repair')).toBe(ABILITIES.repair.baseCost);
    expect(abilities.getCooldownLeft('repair')).toBe(0);
  });
});
