import { Container, Graphics } from 'pixi.js';
import { describe, expect, it, vi } from 'vitest';
import { GameConfig } from '@/config/gameConfig';
import { TowerRenderer } from '@/renderers/towers/TowerRenderer';
import { muzzleDistance, TOWER_ART, towerTier } from '@/renderers/towers/towerArt';

const TYPES = Object.values(GameConfig.TOWER_TYPES);

describe('tower art', () => {
  it('has a drawing for every tower type', () => {
    expect(Object.keys(TOWER_ART).sort()).toEqual([...TYPES].sort());
  });

  it('changes look at levels 3 and 5', () => {
    expect([1, 2, 3, 4, 5].map(towerTier)).toEqual([0, 0, 1, 1, 2]);
  });

  describe.each(TYPES)('%s', type => {
    it('draws every level from a clean slate', () => {
      const renderer = new TowerRenderer();
      const visual = new Graphics();
      const barrel = new Container();
      const clear = vi.spyOn(visual, 'clear');
      for (let level = 1; level <= 5; level++) {
        expect(() => renderer.render(visual, barrel, type, level)).not.toThrow();
        expect(clear).toHaveBeenCalledTimes(level);
      }
      expect(barrel.children.length).toBeGreaterThan(0);
    });

    it('flashes at the muzzle and leaves the barrel position to the tower', () => {
      const renderer = new TowerRenderer();
      for (let level = 1; level <= 5; level++) {
        const barrel = new Container();
        const y = barrel.y;
        renderer.renderShootingEffect(barrel, type, level);
        expect(barrel.children.length).toBe(1);
        expect(barrel.y).toBe(y);
      }
    });

    it('never has a shorter muzzle at a higher level', () => {
      for (let level = 2; level <= 5; level++) {
        expect(muzzleDistance(type, level)).toBeGreaterThanOrEqual(muzzleDistance(type, level - 1));
      }
    });
  });
});
