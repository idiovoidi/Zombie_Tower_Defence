import type { Container, Text } from 'pixi.js';
import { GameConfig } from '../config/gameConfig';
import { UI_COLORS } from '../config/uiTheme';
import { MetalUI } from './theme/MetalUI';

const DURATION_MS = 1100;
const BATCH_MS = 450;
const MAX_LIVE = 4;
/** Just above the cash readout on the bottom bar. */
const X = 188;
const Y = GameConfig.SCREEN_HEIGHT - GameConfig.UI_BOTTOM_BAR_HEIGHT - 4;

/** "+$24" rising off the cash readout. Gains close together are added up into one. */
export class MoneyAnimation {
  private live: Array<{ text: Text; age: number }> = [];
  private batched = 0;
  private batchAge = 0;

  constructor(private readonly container: Container) {}

  public showMoneyGain(amount: number): void {
    this.batched += amount;
  }

  /** @param deltaTime real milliseconds since the last frame */
  public update(deltaTime: number): void {
    this.batchAge += deltaTime;
    if (this.batched > 0 && this.batchAge >= BATCH_MS) {
      this.spawn(this.batched);
      this.batched = 0;
      this.batchAge = 0;
    }
    for (let i = this.live.length - 1; i >= 0; i--) {
      const gain = this.live[i];
      gain.age += deltaTime;
      const t = gain.age / DURATION_MS;
      if (t >= 1) {
        gain.text.destroy();
        this.live.splice(i, 1);
        continue;
      }
      gain.text.y = Y - 46 * (1 - (1 - t) ** 2);
      gain.text.alpha = t < 0.5 ? 1 : 2 - t * 2;
    }
  }

  private spawn(amount: number): void {
    if (this.live.length >= MAX_LIVE) {
      this.live.shift()?.text.destroy();
    }
    const text = MetalUI.createText(`+$${Math.round(amount)}`, 26, UI_COLORS.ACCENT, '700');
    text.style.stroke = { color: UI_COLORS.INK, width: 4 };
    text.anchor.set(0, 1);
    text.position.set(X, Y);
    text.eventMode = 'none';
    this.container.addChild(text);
    this.live.push({ text, age: 0 });
  }

  public clear(): void {
    for (const { text } of this.live) {
      text.destroy();
    }
    this.live = [];
    this.batched = 0;
  }
}
