import { UI_COLORS } from '../config/uiTheme';
import { EndScreen } from './EndScreen';

export interface DefeatSummary {
  wave: number;
  totalWaves?: number;
  bestWave: number;
  newBest: boolean;
  /** What this level is about, as a hint for the next try. */
  advice: string | null;
  /** Shows EDIT MAP, after playing a custom map. */
  isCustomMap: boolean;
}

/** The camp fell. */
export class GameOverScreen extends EndScreen {
  private onRestartCallback: (() => void) | null = null;
  private onLevelSelectCallback: (() => void) | null = null;
  private onMainMenuCallback: (() => void) | null = null;
  private onEditMapCallback: (() => void) | null = null;

  constructor() {
    super('OVERRUN', UI_COLORS.ALERT, 430, () => this.onRestartCallback?.());
    this.mainButton.labelText.text = 'TRY AGAIN';
  }

  public showGameOver(summary: DefeatSummary): void {
    this.clearBody();
    const of = summary.totalWaves === undefined ? '' : ` of ${summary.totalWaves}`;
    this.addLine(`The camp fell on wave ${summary.wave}${of}`, 96, 26);
    this.addLine(
      summary.newBest ? 'Your best run here so far' : `Your best here is wave ${summary.bestWave}`,
      132,
      20,
      summary.newBest ? UI_COLORS.READY : UI_COLORS.TEXT_DIM
    );
    if (summary.advice) {
      this.addLine(summary.advice, 184, 21, UI_COLORS.ACCENT);
    }
    this.setRow([
      ...(summary.isCustomMap
        ? [['EDIT MAP', () => this.onEditMapCallback?.()] as [string, () => void]]
        : []),
      ['LEVELS', () => this.onLevelSelectCallback?.()],
      ['MAIN MENU', () => this.onMainMenuCallback?.()],
    ]);
    this.visible = true;
  }

  public setRestartCallback(callback: () => void): void {
    this.onRestartCallback = callback;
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
