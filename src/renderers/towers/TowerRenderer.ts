import { type Container, Graphics } from 'pixi.js';
import { TOWER_MAX_LEVEL } from '../../config/balanceConstants';
import { getTowerLightingFilter } from '../lighting/TowerLightingFilter';
import { drawLevelPips, muzzleDistance, towerArt, towerTier } from './towerArt';

/** How long the muzzle flash shows, in game time. */
export const MUZZLE_FLASH_MS = 90;

/** Draws any tower from its entry in towerArt. */
export class TowerRenderer {
  /**
   * @param visual - what stays put: emplacement and level pips
   * @param barrel - what turns to face the target (forward is +Y)
   */
  public render(visual: Graphics, barrel: Container, type: string, level: number): void {
    const art = towerArt(type);
    const tier = towerTier(level);
    visual.clear();
    art.base(visual, tier);
    drawLevelPips(visual, level, TOWER_MAX_LEVEL);

    let gun = barrel.getChildByLabel?.('gun') as Graphics | null | undefined;
    if (!gun) {
      gun = new Graphics();
      gun.label = 'gun';
      // The filter works in screen space, so lit edges stay on the lit side as the gun turns
      const lighting = getTowerLightingFilter();
      if (lighting) {
        gun.filters = [lighting];
      }
      barrel.addChild(gun);
    }
    gun.clear();
    art.gun(gun, tier);
  }

  /**
   * Muzzle flash, drawn into one reused shape on the barrel. The tower hides it again after
   * MUZZLE_FLASH_MS (see hideFlash); the kick-back is animated by the tower too.
   */
  public renderShootingEffect(barrel: Container, type: string, level: number): void {
    const { color, core, size } = towerArt(type).flash;
    const y = muzzleDistance(type, level);
    const s = size * (1 + (level - 1) * 0.07);
    let flash = barrel.getChildByLabel?.('flash') as Graphics | null | undefined;
    if (!flash) {
      flash = new Graphics();
      flash.label = 'flash';
      barrel.addChild(flash);
    }
    flash.clear();
    flash.visible = true;
    flash.circle(0, y + s * 0.3, s * 1.5).fill({ color, alpha: 0.28 });
    flash
      .poly([-s * 0.55, y - 1, 0, y + s * 2.1, s * 0.55, y - 1, 0, y + s * 0.4])
      .fill({ color, alpha: 0.9 });
    flash
      .poly([-s, y + s * 0.9, 0, y - 2, s, y + s * 0.9, 0, y + s * 0.5])
      .fill({ color, alpha: 0.75 });
    flash.circle(0, y + s * 0.25, s * 0.45).fill(core);
  }

  public hideFlash(barrel: Container): void {
    const flash = barrel.getChildByLabel?.('flash');
    if (flash) {
      flash.visible = false;
    }
  }
}

/** A still picture of a tower for the shop and panels, centred, `size` px across. */
export function towerPortrait(type: string, level: number, size: number): Graphics {
  const art = towerArt(type);
  const tier = towerTier(level);
  const g = new Graphics();
  art.base(g, tier);
  const gun = new Graphics();
  art.gun(gun, tier);
  // Turned a little so the weapon shows in profile
  gun.rotation = -0.75;
  g.addChild(gun);
  g.scale.set(size / 58);
  return g;
}
