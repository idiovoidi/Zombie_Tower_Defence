import { describe, expect, it } from 'vitest';
import { GameConfig } from '../src/config/gameConfig';
import { UI_LAYOUT } from '../src/config/uiTheme';
import { UI_DIMENSIONS } from '../src/config/visualConstants';
import { TowerInfoPanel } from '../src/ui/TowerInfoPanel';

// The panel used to sit in the shop column and cover the lower shop buttons (found by the
// playtest bot). It now opens over the map, on the side away from the selected tower.
describe('tower info panel placement', () => {
  const width = UI_LAYOUT.TOWER_INFO_WIDTH;
  const height = UI_LAYOUT.TOWER_INFO_HEIGHT;
  const playWidth = UI_DIMENSIONS.PLAY_AREA_WIDTH;
  const visibleBottom = UI_DIMENSIONS.HEIGHT - GameConfig.UI_BOTTOM_BAR_HEIGHT;

  it.each([40, 300, 511, 513, 800, 1000])('tower at x=%i: stays clear of the shop', towerX => {
    const { x, y } = TowerInfoPanel.placementFor(towerX);
    expect(x).toBeGreaterThanOrEqual(0);
    expect(x + width).toBeLessThanOrEqual(playWidth);
    expect(y).toBeGreaterThanOrEqual(0);
    expect(y + height).toBeLessThanOrEqual(visibleBottom);
  });

  it('opens on the side away from the tower', () => {
    const forLeftTower = TowerInfoPanel.placementFor(100);
    const forRightTower = TowerInfoPanel.placementFor(900);
    expect(forLeftTower.x).toBeGreaterThan(playWidth / 2);
    expect(forRightTower.x + width).toBeLessThan(playWidth / 2);
  });
});
