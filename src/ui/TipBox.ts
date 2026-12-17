import { Graphics, Text } from 'pixi.js';
import { UI_COLORS, UI_FONTS } from '../config/uiTheme';
import type { Tip, TipsManager } from '../managers/TipsManager';
import { UIComponent } from './UIComponent';

const WIDTH = 440;
const HEIGHT = 58;

/** Small hint card over the bottom of the map. Click to skip a tip. */
export class TipBox extends UIComponent {
  private readonly title: Text;
  private readonly body: Text;
  private shownId: string | null = null;

  constructor(private readonly tips: TipsManager) {
    super();
    const bg = new Graphics();
    bg.roundRect(0, 0, WIDTH, HEIGHT, 6).fill({ color: 0x101010, alpha: 0.88 });
    bg.roundRect(0, 0, WIDTH, HEIGHT, 6).stroke({ width: 2, color: UI_COLORS.WARNING });
    bg.rect(0, 6, 6, HEIGHT - 12).fill(UI_COLORS.WARNING);
    this.addChild(bg);

    this.title = new Text({
      text: '',
      style: {
        fontFamily: UI_FONTS.HEADER,
        fontSize: 14,
        fill: UI_COLORS.WARNING,
        letterSpacing: 2,
      },
    });
    this.title.position.set(16, 7);
    this.addChild(this.title);

    const skip = new Text({
      text: 'TIP · CLICK TO SKIP',
      style: {
        fontFamily: UI_FONTS.BODY,
        fontSize: 9,
        fill: UI_COLORS.TEXT_MUTED,
        letterSpacing: 1,
      },
    });
    skip.anchor.set(1, 0);
    skip.position.set(WIDTH - 10, 9);
    this.addChild(skip);

    this.body = new Text({
      text: '',
      style: {
        fontFamily: UI_FONTS.BODY,
        fontSize: 13,
        fill: UI_COLORS.TEXT,
        wordWrap: true,
        wordWrapWidth: WIDTH - 30,
      },
    });
    this.body.position.set(16, 28);
    this.addChild(this.body);

    this.eventMode = 'static';
    this.cursor = 'pointer';
    this.on('pointerdown', event => {
      event.stopPropagation();
      this.tips.dismiss();
      this.sync(true);
    });
    this.visible = false;
  }

  /** Call every frame; `inPlay` is false outside a running level. */
  public sync(inPlay: boolean): void {
    const tip: Tip | null = inPlay ? this.tips.getCurrent() : null;
    this.visible = tip !== null;
    if (tip && tip.id !== this.shownId) {
      this.shownId = tip.id;
      this.title.text = tip.title;
      this.body.text = tip.text;
    }
  }

  public update(_deltaTime: number): void {
    // Driven by sync() from the game loop
  }

  public static readonly SIZE = { width: WIDTH, height: HEIGHT };
}
