import type { Container, Graphics } from 'pixi.js';
import { GameConfig } from '../config/gameConfig';
import { UI_COLORS } from '../config/uiTheme';
import { type MetalButton, MetalUI } from './theme/MetalUI';
import { UIComponent } from './UIComponent';

export const END_W = 560;
const END_PAD = 48;
const END_INNER = END_W - END_PAD * 2;

/** Shared frame of the two screens a level ends on: a panel, one big button and a row of small ones. */
export abstract class EndScreen extends UIComponent {
  protected readonly panel: Container;
  protected readonly mainButton: MetalButton;
  protected readonly body: Container[] = [];
  private readonly rowY: number;
  private rowButtons: MetalButton[] = [];

  constructor(title: string, titleColor: number, height: number, onMain: () => void) {
    super();
    const { SCREEN_WIDTH: w, SCREEN_HEIGHT: h } = GameConfig;
    const overlay: Graphics = MetalUI.createOverlay(w, h, 0.8);
    overlay.eventMode = 'static';
    this.addChild(overlay);
    this.panel = MetalUI.createMenuPanel({
      screenWidth: w,
      screenHeight: h,
      width: END_W,
      height,
      title,
      titleColor,
      titleSize: 52,
    });
    this.addChild(this.panel);

    this.rowY = height - 78;
    this.mainButton = MetalUI.createMetalButton({
      label: '',
      width: END_INNER,
      height: 64,
      fontSize: 27,
      onClick: onMain,
    });
    this.mainButton.position.set(END_PAD, this.rowY - 78);
    this.panel.addChild(this.mainButton);
    this.visible = false;
  }

  /** Secondary buttons, sharing the row under the big one. */
  protected setRow(buttons: Array<[label: string, onClick: () => void]>): void {
    for (const button of this.rowButtons) {
      button.destroy({ children: true });
    }
    const gap = 10;
    const width = (END_INNER - gap * (buttons.length - 1)) / buttons.length;
    this.rowButtons = buttons.map(([label, onClick], i) => {
      const button = MetalUI.createMetalButton({
        label,
        variant: 'neutral',
        width,
        height: 46,
        fontSize: 19,
        onClick,
      });
      button.position.set(END_PAD + i * (width + gap), this.rowY);
      this.panel.addChild(button);
      return button;
    });
  }

  /** Centred line of text that is rebuilt each time the screen shows. */
  protected addLine(text: string, y: number, size: number, fill: number = UI_COLORS.TEXT): void {
    const line = MetalUI.createText(text, size, fill, '600', END_INNER);
    line.style.align = 'center';
    line.anchor.set(0.5, 0);
    line.position.set(END_W / 2, y);
    this.addBody(line);
  }

  protected addBody(child: Container): void {
    this.body.push(child);
    this.panel.addChild(child);
  }

  protected clearBody(): void {
    for (const child of this.body.splice(0)) {
      child.destroy({ children: true });
    }
  }

  public update(_deltaTime: number): void {
    // Static
  }
}
