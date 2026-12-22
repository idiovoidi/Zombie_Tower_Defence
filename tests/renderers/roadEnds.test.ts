import { Graphics } from 'pixi.js';
import { describe, expect, it, vi } from 'vitest';
import { LevelManager } from '../../src/managers/LevelManager';
import { MapManager } from '../../src/managers/MapManager';
import { FogRenderer } from '../../src/renderers/effects/FogRenderer';
import { CampRenderer } from '../../src/renderers/map/CampRenderer';
import { campStyle, NO_CAMP_LEVELS } from '../../src/renderers/map/campLayout';
import { drawGraveyard } from '../../src/renderers/map/GraveyardRenderer';
import { graveyardStyle } from '../../src/renderers/map/graveyardStyles';

vi.mock('pixi.js');

/** Every campaign map; Endless and custom maps share the classic look. */
const campaign = new LevelManager(new MapManager())
  .getAllCampaignLevels()
  .filter(l => l.id !== 'level8')
  .map(l => l.map);

describe('both ends of the road', () => {
  it('gives every campaign map its own graveyard and camp', () => {
    expect(campaign.length).toBe(10);
    const looks = new Set(campaign.map(m => JSON.stringify(graveyardStyle(m))));
    const homes = new Set(campaign.map(m => campStyle(m).home));
    expect(looks.size).toBe(campaign.length);
    expect(homes.size).toBe(campaign.length);
  });

  it('draws and animates them on every map, custom ones included', () => {
    for (const map of [...campaign, 'my-custom-map']) {
      drawGraveyard(new Graphics(), map);
      const fog = new FogRenderer(new Graphics());
      fog.setMap(map);
      const camp = new CampRenderer(new Graphics());
      camp.render({ x: 928, y: 384 }, map, NO_CAMP_LEVELS);
      expect(() => {
        for (let i = 0; i < 20; i++) {
          fog.update(400);
          fog.render();
          camp.updateAnimations(400);
        }
      }).not.toThrow();
    }
  });

  it('draws the camp at every upgrade level', () => {
    for (const n of [1, 2, 3]) {
      const camp = new CampRenderer(new Graphics());
      camp.render({ x: 928, y: 384 }, 'forked', {
        walls: n,
        scavengers: n,
        cache: n,
        workshop: n,
        radio: n,
      });
      expect(() => camp.updateAnimations(16)).not.toThrow();
    }
  });
});
