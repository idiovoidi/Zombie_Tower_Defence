import type { Text } from 'pixi.js';
import { UI_COLORS } from '../config/uiTheme';
import type { Tip, TipsManager } from '../managers/TipsManager';
import { MetalUI } from './theme/MetalUI';
import { UIComponent } from './UIComponent';

const WIDTH = 470;
const HEIGHT = 78;

/** Small hint card over the bottom of the map. Click to skip a tip. */
export class TipBox extends UIComponent {
  public static readonly SIZE = { width: WIDTH, height: HEIGHT };
  private readonly title: Text;
  private readonly body: Text;
  private shownId: string | null = null;

  constructor(private readonly tips: TipsManager) {
    super();
    this.addChild(MetalUI.createPanel(WIDTH, HEIGHT, 0.94));
    this.title = MetalUI.createText('', 17, UI_COLORS.ACCENT, '700');
    this.title.position.set(18, 8);
    const skip = MetalUI.createText('Click to skip', 14, UI_COLORS.TEXT_MUTED, '400');
    skip.anchor.set(1, 0);
    skip.position.set(WIDTH - 20, 10);
    this.body = MetalUI.createText('', 18, UI_COLORS.TEXT, '600', WIDTH - 36);
    this.body.position.set(18, 30);
    this.addChild(this.title, skip, this.body);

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
}
