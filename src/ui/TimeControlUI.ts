import { Container, Graphics, type Text } from 'pixi.js';
import { UI_COLORS } from '../config/uiTheme';
import {
  type TimeControlManager,
  type TimeControlState,
  TimeSpeed,
} from '../managers/TimeControlManager';
import { MetalUI } from './theme/MetalUI';
import { UIComponent } from './UIComponent';

const SIZE = 34;
const GAP = 3;

interface SpeedButton extends Container {
  bg: Graphics;
  labelText: Text;
}

const SPEEDS: ReadonlyArray<[string, TimeSpeed]> = [
  ['½x', TimeSpeed.SLOW],
  ['1x', TimeSpeed.NORMAL],
  ['2x', TimeSpeed.FAST],
  ['4x', TimeSpeed.VERY_FAST],
];

/** Pause and four speeds, in one strip on the bottom bar. */
export class TimeControlUI extends UIComponent {
  public static readonly WIDTH = (SPEEDS.length + 1) * SIZE + SPEEDS.length * GAP;
  private readonly pauseButton: SpeedButton;
  private readonly pauseGlyph = new Graphics();
  private readonly speedButtons: Array<{ button: SpeedButton; speed: TimeSpeed }> = [];

  constructor(timeControlManager: TimeControlManager) {
    super();
    this.pauseButton = this.addButton('', 0, () => timeControlManager.togglePause());
    this.pauseButton.label = 'pause-button';
    this.pauseButton.addChild(this.pauseGlyph);
    SPEEDS.forEach(([label, speed], i) => {
      const button = this.addButton(label, i + 1, () => timeControlManager.setSpeed(speed));
      this.speedButtons.push({ button, speed });
    });
    timeControlManager.setOnStateChangeCallback(state => this.paint(state));
    this.paint(timeControlManager.getState());
  }

  private addButton(label: string, index: number, onClick: () => void): SpeedButton {
    const button = new Container() as SpeedButton;
    button.eventMode = 'static';
    button.cursor = 'pointer';
    button.bg = new Graphics();
    button.labelText = MetalUI.createText(label, 18, UI_COLORS.TEXT, '700');
    button.labelText.anchor.set(0.5);
    button.labelText.position.set(SIZE / 2, SIZE / 2);
    button.addChild(button.bg, button.labelText);
    button.position.set(index * (SIZE + GAP), 0);
    button.on('pointerdown', event => {
      event.stopPropagation();
      onClick();
    });
    MetalUI.padHitArea(button, SIZE, SIZE, GAP / 2, 14);
    this.addChild(button);
    return button;
  }

  private paint(state: TimeControlState): void {
    this.paintButton(this.pauseButton, state.isPaused);
    const glyph = state.isPaused ? UI_COLORS.INK : UI_COLORS.TEXT;
    this.pauseGlyph.clear();
    if (state.isPaused) {
      this.pauseGlyph.poly([12, 9, 25, 17, 12, 25]).fill(glyph);
    } else {
      this.pauseGlyph.rect(11, 10, 4, 14).rect(19, 10, 4, 14).fill(glyph);
    }
    for (const { button, speed } of this.speedButtons) {
      this.paintButton(button, !state.isPaused && state.speed === speed);
    }
  }

  private paintButton(button: SpeedButton, active: boolean): void {
    button.bg
      .clear()
      .rect(0, 0, SIZE, SIZE)
      .fill(active ? UI_COLORS.ACCENT : UI_COLORS.RAISED)
      .stroke({ width: 1, color: active ? 0x7d5216 : UI_COLORS.LINE });
    button.labelText.style.fill = active ? UI_COLORS.INK : UI_COLORS.TEXT;
  }

  public update(_deltaTime: number): void {
    // Event driven
  }
}
