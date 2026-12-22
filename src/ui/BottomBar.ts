import { Container, Graphics, type Text } from 'pixi.js';
import { GameConfig } from '../config/gameConfig';
import { UI_COLORS } from '../config/uiTheme';
import { cashIcon, survivorIcon, zombieIcon } from './theme/icons';
import { type MetalButton, MetalUI } from './theme/MetalUI';
import { UIComponent } from './UIComponent';
import type { WavePreview } from './waveAnnouncement';

const HEIGHT = GameConfig.UI_BOTTOM_BAR_HEIGHT;
const NEXT_X = 402;
const CHIP_W = 68;
const SEND_W = 140;
const SEND_H = 60;

interface Readout {
  value: Text;
  label: Text;
}

/** Under the map: survivors, cash, the wave count, what is coming and the button that sends it. */
export class BottomBar extends UIComponent {
  private readonly lives: Readout;
  private readonly money: Readout;
  private readonly wave: Readout;
  private readonly nextTitle = MetalUI.createText('', 14, UI_COLORS.ACCENT, '700');
  private readonly chips = new Container();
  private readonly sendButton: MetalButton;
  private readonly sendNote = MetalUI.createText('', 15, UI_COLORS.INK, '700');
  private readonly waveLeft: Text;
  private nextWaveCallback: (() => void) | null = null;
  private getBonus: () => number = () => 0;
  private getZombiesLeft: () => number = () => 0;
  private warning = false;

  constructor(width = 1024) {
    super();
    this.cullableChildren = false; // always on screen
    const bg = new Graphics();
    bg.rect(0, 0, width, HEIGHT).fill(UI_COLORS.PANEL);
    bg.rect(0, 0, width, 3).fill(UI_COLORS.INK);
    bg.rect(0, 3, width, 1).fill(UI_COLORS.LINE);
    for (const x of [142, 276, NEXT_X - 14]) {
      bg.rect(x, 16, 1, HEIGHT - 32).fill(UI_COLORS.LINE);
    }
    this.addChild(bg);

    this.lives = this.addReadout(16, survivorIcon(), 'SURVIVORS');
    this.money = this.addReadout(156, cashIcon(), 'CASH');
    this.wave = this.addReadout(290, null, 'WAVE');

    this.nextTitle.position.set(NEXT_X, 10);
    this.chips.position.set(NEXT_X, 32);
    this.addChild(this.nextTitle, this.chips);

    this.sendButton = MetalUI.createMetalButton({
      label: 'SEND WAVE',
      variant: 'ready',
      width: SEND_W,
      height: SEND_H,
      fontSize: 23,
      onClick: () => this.nextWaveCallback?.(),
    });
    this.sendButton.position.set(width - SEND_W - 10, 11);
    this.sendNote.anchor.set(0.5);
    this.sendButton.labelText.y = 24;
    this.sendNote.position.set(SEND_W / 2, 47);
    this.sendButton.addChild(this.sendNote);
    this.addChild(this.sendButton);

    this.waveLeft = MetalUI.createText('', 20, UI_COLORS.TEXT_DIM, '700');
    this.waveLeft.anchor.set(0.5);
    this.waveLeft.position.set(width - SEND_W / 2 - 10, HEIGHT / 2 + 1);
    this.addChild(this.waveLeft);
    this.hideNextWaveButton();
  }

  private addReadout(x: number, icon: Graphics | null, caption: string): Readout {
    let textX = x;
    if (icon) {
      icon.position.set(x + 12, 36);
      this.addChild(icon);
      textX += 32;
    }
    const value = MetalUI.createText('0', 33, UI_COLORS.TEXT, '700');
    value.position.set(textX, 10);
    const label = MetalUI.createText(caption, 13, UI_COLORS.TEXT_MUTED);
    label.position.set(textX, 49);
    this.addChild(value, label);
    return { value, label };
  }

  public updateMoney(money: number): void {
    const { value } = this.money;
    value.text = `$${money}`;
    value.scale.x = 1;
    value.scale.x = Math.min(1, 92 / value.width);
  }

  public updateLives(lives: number): void {
    this.lives.value.text = `${lives}`;
    this.lives.value.style.fill = lives <= 10 ? UI_COLORS.ALERT : UI_COLORS.TEXT;
  }

  public updateWave(wave: number, total?: number): void {
    this.wave.value.text = total === undefined ? `${wave}` : `${wave}/${total}`;
  }

  /** Faces and counts of the next wave, or nothing after the last one. */
  public setPreview(preview: WavePreview | null): void {
    for (const child of this.chips.removeChildren()) {
      child.destroy({ children: true });
    }
    this.warning = preview?.warning ?? false;
    this.nextTitle.alpha = 1;
    this.nextTitle.style.fill = this.warning ? UI_COLORS.ALERT : UI_COLORS.ACCENT;
    this.nextTitle.text = preview?.title ?? '';
    preview?.rows.forEach((row, i) => {
      const x = i * CHIP_W;
      const face = zombieIcon(row.boss ?? row.type);
      face.position.set(x + 13, 13);
      const count = MetalUI.createText(`${row.count}`, 21, UI_COLORS.TEXT, '700');
      count.position.set(x + 31, 0);
      const label = MetalUI.createText(
        row.label,
        12,
        row.elite ? UI_COLORS.ALERT : UI_COLORS.TEXT_MUTED
      );
      label.position.set(x, 28);
      this.chips.addChild(face, count, label);
    });
  }

  public showNextWaveButton(): void {
    this.sendButton.visible = true;
    this.waveLeft.visible = false;
  }

  public hideNextWaveButton(): void {
    this.sendButton.visible = false;
    this.waveLeft.visible = true;
  }

  public setNextWaveCallback(callback: () => void): void {
    this.nextWaveCallback = callback;
  }

  /** Live numbers for the button: cash for going early, and zombies still to come. */
  public setWaveProviders(bonus: () => number, zombiesLeft: () => number): void {
    this.getBonus = bonus;
    this.getZombiesLeft = zombiesLeft;
  }

  public update(_deltaTime: number): void {
    if (this.sendButton.visible) {
      const bonus = this.getBonus();
      this.sendNote.text = bonus > 0 ? `+$${bonus} for going early` : 'Space';
    } else {
      const left = this.getZombiesLeft();
      this.waveLeft.text = left > 0 ? `${left} TO GO` : '';
    }
    if (this.warning) {
      this.nextTitle.alpha = 0.6 + 0.4 * Math.abs(Math.sin(performance.now() / 260));
    }
  }
}
