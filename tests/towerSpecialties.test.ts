import { describe, expect, test } from 'vitest';
import { GameConfig } from '../src/config/gameConfig';
import {
  applySpecialty,
  findSpecialty,
  getSpecialties,
  SPECIALTY_LEVEL,
} from '../src/config/towerSpecialties';

describe('tower upgrade paths', () => {
  test('every tower type has two distinct paths, picked at level 3', () => {
    expect(SPECIALTY_LEVEL).toBe(3);
    for (const type of Object.values(GameConfig.TOWER_TYPES)) {
      const paths = getSpecialties(type);
      if (!paths) {
        throw new Error(`no paths for ${type}`);
      }
      const [a, b] = paths;
      expect(a.id).not.toBe(b.id);
      expect(a.name.length).toBeLessThanOrEqual(14); // fits the half-width button
      expect(b.name.length).toBeLessThanOrEqual(14);
    }
  });

  test('a path is a trade-off, not a free upgrade', () => {
    // The Floodlight has no shots to multiply; tests/floodlight.test.ts covers its paths
    const shooters = Object.values(GameConfig.TOWER_TYPES).filter(t => t !== 'Floodlight');
    for (const type of shooters) {
      for (const path of getSpecialties(type) ?? []) {
        const power = path.damage * path.fireRate * path.range;
        // Extra chain jumps are their own bonus, so those paths can carry smaller multipliers
        const floor = (path.extraChain ?? 0) > 0 ? 1 : 1.1;
        expect(power, `${type} ${path.id}`).toBeGreaterThan(floor);
        expect(power, `${type} ${path.id}`).toBeLessThan(1.75);
      }
    }
  });

  test('applies multipliers and rounds like the game does', () => {
    const minigun = findSpecialty('MachineGun', 'minigun');
    expect(applySpecialty({ damage: 20, range: 150, fireRate: 4 }, minigun)).toEqual({
      damage: 17,
      range: 150,
      fireRate: 6.4,
    });
    expect(applySpecialty({ damage: 20, range: 150, fireRate: 4 }, null)).toEqual({
      damage: 20,
      range: 150,
      fireRate: 4,
    });
  });

  test('unknown ids find nothing', () => {
    expect(findSpecialty('MachineGun', 'nope')).toBeNull();
    expect(findSpecialty('MachineGun', null)).toBeNull();
    expect(getSpecialties('Catapult')).toBeNull();
  });
});
