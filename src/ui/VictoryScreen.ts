import { Graphics } from 'pixi.js';
import { UI_COLORS } from '../config/uiTheme';
import { END_W, EndScreen } from './EndScreen';
import { starPoints } from './theme/icons';

export interface VictorySummary {
  wave: number;
  livesRemaining: number;
  startingLives: number;
  /** 1-3 stars for lives kept. */
  stars: number;
  /** Stars this win added to the campaign total. */
  starsGained: number;
  /** Stars waiting to be spent in the camp. */
  starsFree: number;
  /** Display names of levels unlocked by this win. */
  unlockedLevelNames: string[];
  /** Name of the level NEXT SECTOR leads to; null when there is none. */
  nextLevelName: string | null;
  isCustomMap: boolean;
}

/** The final wave of a level is cleared. */
export class VictoryScreen extends EndScreen {
  private hasNext = false;
  private onNextLevelCallback: (() => void) | null = null;
  private onCampCallback: (() => void) | null = null;
  private onLevelSelectCallback: (() => void) | null = null;
  private onMainMenuCallback: (() => void) | null = null;
  private onEditMapCallback: (() => void) | null = null;

  constructor() {
    super('SECTOR HELD', UI_COLORS.READY, 500, () =>
      this.hasNext ? this.onNextLevelCallback?.() : this.onLevelSelectCallback?.()
    );
  }

  public showVictory(summary: VictorySummary): void {
    this.clearBody();
    this.addStars(summary.stars);
    const lost = summary.startingLives - summary.livesRemaining;
    this.addLine(
      lost <= 0
        ? 'Nobody lost'
        : `${summary.livesRemaining} of ${summary.startingLives} survivors made it`,
      198,
      26
    );
    let hint = '';
    if (summary.stars === 2) {
      hint = 'Lose nobody for the third star';
    } else if (summary.stars === 1) {
      hint = 'Keep half your survivors for two stars, all of them for three';
    }
    if (hint) {
      this.addLine(hint, 234, 19, UI_COLORS.TEXT_DIM);
    }
    if (summary.unlockedLevelNames.length > 0) {
      this.addLine(`Opened: ${summary.unlockedLevelNames.join(' and ')}`, 276, 22, UI_COLORS.RANGE);
    }
    if (summary.starsGained > 0) {
      this.addLine(
        `+${summary.starsGained} star${summary.starsGained === 1 ? '' : 's'} for the camp`,
        306,
        22,
        UI_COLORS.ACCENT
      );
    }

    this.hasNext = summary.nextLevelName !== null;
    this.mainButton.labelText.text = summary.nextLevelName
      ? `NEXT: ${summary.nextLevelName.toUpperCase()}`
      : 'PICK A LEVEL';
    const camp = summary.starsFree > 0 ? `CAMP (${summary.starsFree})` : 'CAMP';
    this.setRow(
      summary.isCustomMap
        ? [
            ['EDIT MAP', () => this.onEditMapCallback?.()],
            ['MAIN MENU', () => this.onMainMenuCallback?.()],
          ]
        : [
            [camp, () => this.onCampCallback?.()],
            ['LEVELS', () => this.onLevelSelectCallback?.()],
            ['MAIN MENU', () => this.onMainMenuCallback?.()],
          ]
    );
    this.visible = true;
  }

  private addStars(stars: number): void {
    const g = new Graphics();
    for (let i = 0; i < 3; i++) {
      const size = i === 1 ? 44 : 34;
      const lit = i < stars;
      g.poly(starPoints((i - 1) * 92, i === 1 ? -6 : 4, size))
        .fill(lit ? UI_COLORS.ACCENT : UI_COLORS.INK)
        .stroke({ width: 3, color: lit ? 0x7d5216 : UI_COLORS.LINE });
    }
    g.position.set(END_W / 2, 140);
    this.addBody(g);
  }

  public setNextLevelCallback(callback: () => void): void {
    this.onNextLevelCallback = callback;
  }

  public setCampCallback(callback: () => void): void {
    this.onCampCallback = callback;
  }

  public setLevelSelectCallback(callback: () => void): void {
    this.onLevelSelectCallback = callback;
  }

  public setMainMenuCallback(callback: () => void): void {
    this.onMainMenuCallback = callback;
  }

  public setEditMapCallback(callback: () => void): void {
    this.onEditMapCallback = callback;
  }
}
