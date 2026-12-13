import { Container, Graphics, Text } from 'pixi.js';
import { UI_COLORS, UI_FONTS } from '../config/uiTheme';
import { UIComponent } from './UIComponent';
import type { WavePreview } from './waveAnnouncement';

export const NEXT_WAVE_PREVIEW_WIDTH = 176;
const PANEL_WIDTH = NEXT_WAVE_PREVIEW_WIDTH;
const PAD = 8;
const TITLE_HEIGHT = 18;
const ROW_HEIGHT = 15;
const WARNING_HEIGHT = 18;

/**
 * Small panel in the top-left of the play area listing what the next wave brings, with a
 * flashing warning when a Boss or Necro Tank is coming. Non-interactive so it never blocks
 * clicks on towers underneath it.
 */
export class NextWavePreview extends UIComponent {
  private readonly content = new Container();
  private warningText: Text | null = null;
  private hasPreview = false;
  /** Whether the current UI state wants the panel (it still hides with nothing to show). */
  private wanted = false;

  constructor() {
    super();
    this.eventMode = 'none';
    this.position.set(10, 10);
    this.addChild(this.content);
  }

  /** Show what is coming next, or hide the panel when there is no next wave. */
  public setPreview(preview: WavePreview | null): void {
    for (const child of this.content.removeChildren()) {
      child.destroy();
    }
    this.warningText = null;
    this.hasPreview = preview !== null;
    this.visible = this.wanted && this.hasPreview;
    if (!preview) {
      return;
    }

    const height =
      PAD * 2 +
      TITLE_HEIGHT +
      Math.max(1, preview.rows.length) * ROW_HEIGHT +
      (preview.warning ? WARNING_HEIGHT : 0);
    const border = preview.warning ? UI_COLORS.ALERT : UI_COLORS.METAL_LIGHT;

    const bg = new Graphics();
    bg.roundRect(0, 0, PANEL_WIDTH, height, 4)
      .fill({ color: UI_COLORS.METAL_DARK, alpha: 0.72 })
      .stroke({ width: 2, color: border, alpha: 0.9 });
    this.content.addChild(bg);

    const title = this.makeText(preview.title, 12, UI_COLORS.WARNING, true);
    title.position.set(PAD, PAD);
    this.content.addChild(title);

    let y = PAD + TITLE_HEIGHT;
    if (preview.rows.length === 0) {
      const empty = this.makeText('QUIET... FOR NOW', 11, UI_COLORS.TEXT_MUTED);
      empty.position.set(PAD, y);
      this.content.addChild(empty);
      y += ROW_HEIGHT;
    }
    for (const row of preview.rows) {
      const text = this.makeText(
        `${String(row.count).padStart(3, ' ')} × ${row.label}`,
        11,
        row.elite ? UI_COLORS.ALERT : UI_COLORS.TEXT_DIM,
        row.elite
      );
      text.position.set(PAD, y);
      this.content.addChild(text);
      y += ROW_HEIGHT;
    }

    if (preview.warning) {
      this.warningText = this.makeText(`!! ${preview.warning}`, 11, UI_COLORS.ALERT, true);
      this.warningText.position.set(PAD, y + 2);
      this.content.addChild(this.warningText);
    }
  }

  public hasNextWave(): boolean {
    return this.hasPreview;
  }

  public override show(): void {
    // The UI state says "show", but there may be nothing left to preview
    this.wanted = true;
    this.visible = this.hasPreview;
  }

  public override hide(): void {
    this.wanted = false;
    this.visible = false;
  }

  /** Wall-clock flash so the warning keeps blinking while the game is paused. */
  public update(_deltaTime: number): void {
    if (this.warningText && this.visible) {
      this.warningText.alpha = 0.55 + 0.45 * Math.abs(Math.sin(performance.now() / 260));
    }
  }

  private makeText(text: string, size: number, fill: number, bold = false): Text {
    return new Text({
      text,
      style: {
        fontFamily: UI_FONTS.MONO,
        fontSize: size,
        fill,
        fontWeight: bold ? 'bold' : 'normal',
      },
    });
  }
}
