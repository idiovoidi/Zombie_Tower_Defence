import type { Graphics } from 'pixi.js';
import { CAMP_DETAILS, COLORS } from '../../config/visualConstants';
import type { Waypoint } from '../../managers/PathfindingManager';
import { createSeededRandom } from '../../utils/seededRandom';
import { CampAnimationRenderer } from './CampAnimationRenderer';
import { CampPerimeterRenderer } from './CampPerimeterRenderer';
import { CampPropsRenderer } from './CampPropsRenderer';
import { tint } from './GravestoneRenderer';

/**
 * CampRenderer handles all survivor camp rendering including:
 * - Static camp structures (tents, fences, sandbags, etc.)
 * - Animated elements (campfire, survivors)
 * - Camp decorations and details
 */
export class CampRenderer {
  private pathGraphics: Graphics;
  private perimeter: CampPerimeterRenderer;
  private props: CampPropsRenderer;
  private animation: CampAnimationRenderer;
  private campX = 0;
  private campY = 0;
  private campAnimationTime = 0;

  constructor(pathGraphics: Graphics, campAnimationContainer: Graphics) {
    this.pathGraphics = pathGraphics;
    this.perimeter = new CampPerimeterRenderer(pathGraphics);
    this.props = new CampPropsRenderer(pathGraphics);
    this.animation = new CampAnimationRenderer(campAnimationContainer);
  }

  public render(endpoint: Waypoint): void {
    const campX = endpoint.x;
    const campY = endpoint.y;
    this.campX = campX;
    this.campY = campY;
    this.renderStaticCampElements(campX, campY);
  }

  public updateAnimations(deltaTime: number): void {
    if (this.campX === 0 || this.campY === 0) {
      return;
    }
    this.campAnimationTime += deltaTime * 0.001;
    this.animation.render(this.campX, this.campY, this.campAnimationTime);
  }

  public getCampPosition(): { x: number; y: number } {
    return { x: this.campX, y: this.campY };
  }

  private renderStaticCampElements(campX: number, campY: number): void {
    this.renderGround(campX, campY);
    this.perimeter.render(campX, campY);
    this.props.render(campX, campY);
  }

  private renderGround(campX: number, campY: number): void {
    const g = this.pathGraphics;
    const rand = createSeededRandom(Math.floor(campX * 13 + campY * 17));

    // Trampled clearing around the wall, then the packed-dirt yard inside it
    g.ellipse(campX - 4, campY + 2, 84, 76).fill({ color: COLORS.CAMP_GROUND, alpha: 0.22 });
    g.roundRect(campX - 66, campY - 58, 132, 116, 10).fill({
      color: CAMP_DETAILS.DIRT,
      alpha: 0.92,
    });
    g.roundRect(campX - 66, campY - 58, 132, 116, 10).stroke({
      width: 6,
      color: CAMP_DETAILS.DIRT_EDGE,
      alpha: 0.35,
    });
    // Worn, paler ground where people walk: gate to fire, fire to tents
    g.ellipse(campX + 2, campY + 10, 34, 22).fill({ color: CAMP_DETAILS.DIRT_WORN, alpha: 0.55 });
    g.ellipse(campX - 34, campY + 2, 30, 12).fill({ color: CAMP_DETAILS.DIRT_WORN, alpha: 0.4 });

    // Duckboard walkway from the gate toward the fire
    for (let i = 0; i < 7; i++) {
      const px = campX - 62 + i * 6.5;
      const py = campY + 2 + i * 0.7;
      const tone = tint(CAMP_DETAILS.DUCKBOARD, (rand() - 0.5) * 0.2);
      g.rect(px + 1, py - 5, 5, 12).fill({ color: COLORS.CAMP_SHADOW, alpha: 0.25 });
      g.rect(px, py - 6, 5, 12).fill(tone);
      g.moveTo(px, py + 6)
        .lineTo(px, py - 6)
        .lineTo(px + 5, py - 6)
        .stroke({ width: 0.6, color: tint(tone, 0.3) });
    }

    // Mud, ash and small debris scattered over the yard
    for (let i = 0; i < 26; i++) {
      const x = campX - 60 + rand() * 120;
      const y = campY - 50 + rand() * 102;
      const kind = rand();
      if (kind < 0.5) {
        g.ellipse(x, y, 2 + rand() * 4, 1 + rand() * 2).fill({
          color: CAMP_DETAILS.DIRT_EDGE,
          alpha: 0.25 + rand() * 0.2,
        });
      } else if (kind < 0.75) {
        g.circle(x, y, 0.8 + rand() * 1.2).fill({ color: CAMP_DETAILS.STONE, alpha: 0.7 });
      } else {
        g.rect(x, y, 1.5 + rand() * 2, 1).fill({ color: COLORS.CAMP_DEBRIS, alpha: 0.6 });
      }
    }

    // Rain puddles by the gate and a boot-print trail
    g.ellipse(campX - 52, campY + 14, 6, 2.5).fill({ color: CAMP_DETAILS.PUDDLE, alpha: 0.6 });
    g.ellipse(campX - 53, campY + 13.5, 3, 0.8).fill({ color: 0x8aa0b0, alpha: 0.25 });
    for (let i = 0; i < 5; i++) {
      g.ellipse(campX - 22 + i * 4, campY + 26 + (i % 2) * 2, 1, 0.6).fill({
        color: COLORS.CAMP_FOOTPRINT,
        alpha: 0.5,
      });
    }

    // Grass tufts surviving along the foot of the wall
    for (let i = 0; i < 18; i++) {
      const onTop = i % 2 === 0;
      const x = campX - 60 + rand() * 120;
      const y = onTop ? campY - 52 + rand() * 3 : campY + 50 + rand() * 3;
      this.tuft(x, y, rand);
    }
    for (let i = 0; i < 6; i++) {
      this.tuft(campX + 56 + rand() * 5, campY - 20 + rand() * 50, rand);
    }

    // Old blood stain where something got through the gate once
    g.ellipse(campX - 58, campY - 6, 5, 2.5).fill({ color: 0x4a1010, alpha: 0.3 });
  }

  private tuft(x: number, y: number, rand: () => number): void {
    const g = this.pathGraphics;
    const tone = tint(CAMP_DETAILS.GRASS, (rand() - 0.5) * 0.3);
    for (let b = -1; b <= 1; b++) {
      g.moveTo(x + b * 1.2, y + 1.5).lineTo(x + b * 2.2, y - 1.5 - rand() * 1.5);
    }
    g.stroke({ width: 0.7, color: tone, alpha: 0.9 });
  }
}
