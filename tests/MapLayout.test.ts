import { describe, expect, it } from 'vitest';
import { GameConfig } from '../src/config/gameConfig';
import { PATH, UI_DIMENSIONS } from '../src/config/visualConstants';
import { MapManager } from '../src/managers/MapManager';

// The bottom HUD bar is drawn over the play area, so a path below it is hidden
// (Forest Path's last leg and camp used to sit under it).
describe('built-in map layout', () => {
  const visibleBottom = UI_DIMENSIONS.HEIGHT - GameConfig.UI_BOTTOM_BAR_HEIGHT;
  const mapManager = new MapManager();

  for (const name of mapManager.getAvailableMaps()) {
    it(`${name}: every path node is above the bottom bar`, () => {
      expect(mapManager.loadMap(name)).toBe(true);
      const graph = mapManager.getPathGraph();
      const points = graph ? graph.nodes : mapManager.getCurrentMapWaypoints();
      for (const p of points) {
        expect(p.y + PATH.WIDTH / 2, `${name} node at ${p.x},${p.y}`).toBeLessThanOrEqual(
          visibleBottom
        );
      }
    });
  }
});
