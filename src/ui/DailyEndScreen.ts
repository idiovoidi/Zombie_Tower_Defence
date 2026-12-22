import { DAILY_WAVES, type DailyRun, longDate, scoreDaily } from '../config/daily';
import { UI_COLORS } from '../config/uiTheme';
import { EndScreen } from './EndScreen';

export interface DailySummary {
  date: string;
  sectorName: string;
  run: DailyRun;
  best: number;
  newBest: boolean;
  /** Days played in a row, today included. */
  streak: number;
}

const points = (n: number): string => n.toLocaleString('en');

/** What COPY RESULT puts on the clipboard. */
export function dailyShareText(summary: DailySummary, link: string): string {
  const { run } = summary;
  const how = run.won
    ? `held the camp with ${run.survivors} survivor${run.survivors === 1 ? '' : 's'}`
    : `fell after ${run.wavesCleared} of ${DAILY_WAVES} waves`;
  return [
    `Zombie Tower Defence daily, ${longDate(summary.date)}`,
    `${summary.sectorName}: ${how}, ${points(scoreDaily(run).total)} points`,
    link,
  ].join('\n');
}

/** Ends a daily run, won or lost, with its score. */
export class DailyEndScreen extends EndScreen {
  private summary: DailySummary | null = null;
  private onCopyCallback: ((summary: DailySummary) => void) | null = null;
  private onMainMenuCallback: (() => void) | null = null;

  constructor(onAgain: () => void) {
    super('DAILY CHALLENGE', UI_COLORS.ACCENT, 520, () => {
      this.hide();
      onAgain();
    });
    this.mainButton.labelText.text = 'TRY AGAIN';
  }

  public showResult(summary: DailySummary): void {
    this.summary = summary;
    this.clearBody();
    const { run } = summary;
    const score = scoreDaily(run);
    this.addLine(points(score.total), 92, 72, UI_COLORS.ACCENT);
    this.addLine(
      summary.newBest ? 'Your best today' : `Your best today is ${points(summary.best)}`,
      176,
      21,
      summary.newBest ? UI_COLORS.READY : UI_COLORS.TEXT_DIM
    );
    this.addLine(`${run.wavesCleared} of ${DAILY_WAVES} waves: ${points(score.waves)}`, 220, 21);
    this.addLine(
      run.won
        ? `Camp held, ${run.survivors} survivors: ${points(score.survivors)}`
        : 'The camp fell, so no points for survivors',
      250,
      21,
      run.won ? UI_COLORS.TEXT : UI_COLORS.TEXT_DIM
    );
    this.addLine(`Waves sent early: ${points(score.early)}`, 280, 21);
    if (summary.streak > 1) {
      this.addLine(`${summary.streak} days in a row`, 318, 20, UI_COLORS.RANGE);
    }
    this.drawRow('COPY RESULT');
    this.visible = true;
  }

  private drawRow(copyLabel: string): void {
    this.setRow([
      [copyLabel, () => this.copy()],
      [
        'MAIN MENU',
        () => {
          this.hide();
          this.onMainMenuCallback?.();
        },
      ],
    ]);
  }

  private copy(): void {
    if (this.summary) {
      this.onCopyCallback?.(this.summary);
    }
  }

  /** Say on the button whether the result reached the clipboard. */
  public confirmCopy(worked: boolean): void {
    this.drawRow(worked ? 'COPIED' : 'COULD NOT COPY');
  }

  public setCopyCallback(callback: (summary: DailySummary) => void): void {
    this.onCopyCallback = callback;
  }

  public setMainMenuCallback(callback: () => void): void {
    this.onMainMenuCallback = callback;
  }
}
