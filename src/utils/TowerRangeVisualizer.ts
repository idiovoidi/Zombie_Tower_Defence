import { type Container, Graphics } from 'pixi.js';
import { UI_COLORS } from '../config/uiTheme';

export class TowerRangeVisualizer {
  private static instance: TowerRangeVisualizer | null = null;
  private rangeIndicator: Graphics | null = null;
  private container: Container | null = null;

  public static setInstance(visualizer: TowerRangeVisualizer): void {
    TowerRangeVisualizer.instance = visualizer;
  }

  public static getInstance(): TowerRangeVisualizer {
    if (!TowerRangeVisualizer.instance) {
      TowerRangeVisualizer.instance = new TowerRangeVisualizer();
    }
    return TowerRangeVisualizer.instance;
  }

  public static resetInstance(): void {
    TowerRangeVisualizer.instance = null;
  }

  // Show range indicator for a tower
  public showRange(container: Container, x: number, y: number, range: number, inner = 0): void {
    this.hideRange();

    this.container = container;

    // Create a circle to represent the range
    this.rangeIndicator = new Graphics();
    this.rangeIndicator.circle(0, 0, range).fill({ color: UI_COLORS.RANGE, alpha: 0.12 });
    this.rangeIndicator.stroke({ width: 2, color: UI_COLORS.RANGE, alpha: 0.8 });

    if (inner > 0) {
      this.rangeIndicator.circle(0, 0, inner).fill({ color: UI_COLORS.RANGE, alpha: 0.12 });
      this.rangeIndicator.stroke({ width: 2, color: UI_COLORS.RANGE, alpha: 0.8 });
    }

    this.rangeIndicator.position.set(x, y);
    container.addChild(this.rangeIndicator);
  }

  // Hide range indicator
  public hideRange(): void {
    if (this.rangeIndicator && this.container) {
      this.container.removeChild(this.rangeIndicator);
      this.rangeIndicator.destroy({ children: true });
      this.rangeIndicator = null;
      this.container = null;
    }
  }

  // Update range indicator position
  public updatePosition(x: number, y: number): void {
    if (this.rangeIndicator) {
      this.rangeIndicator.position.set(x, y);
    }
  }
}
