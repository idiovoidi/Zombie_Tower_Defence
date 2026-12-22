import { Container, Graphics } from 'pixi.js';
import { UI_COLORS } from '../config/uiTheme';
import { UI_DIMENSIONS } from '../config/visualConstants';
import { MetalUI } from './theme/MetalUI';
import { UIComponent } from './UIComponent';
import { bannerPose, type WaveAnnouncement } from './waveAnnouncement';

const REST_Y = 84;
const SLIDE_DISTANCE = 90;
const WIDTH = UI_DIMENSIONS.PLAY_AREA_WIDTH;
const HEIGHT = 92;

const TONE_COLORS = {
  normal: UI_COLORS.TEXT,
  elite: UI_COLORS.ALERT,
  clear: UI_COLORS.READY,
} as const;

/**
 * Big, brief announcement across the map: level name, wave names, wave cleared.
 * Non-interactive: it never intercepts clicks meant for towers.
 */
export class WaveBanner extends UIComponent {
  private bar: Container | null = null;
  /** performance.now() when the banner appeared; real time, so pausing the game does not freeze it. */
  private startedAt = 0;
  private holdSec = 2;

  constructor() {
    super();
    this.eventMode = 'none';
    this.position.set(0, REST_Y);
    this.visible = false;
  }

  public announce(announcement: WaveAnnouncement, holdSec?: number): void {
    this.bar?.destroy({ children: true });
    const bar = new Container();
    // A band that fades out at both ends, so it sits on the map without boxing it in
    const band = new Graphics();
    const steps = 16;
    for (let i = 0; i < steps; i++) {
      const edge = Math.min(1, Math.min(i + 0.5, steps - i - 0.5) / 5);
      band
        .rect((WIDTH * i) / steps, 0, WIDTH / steps + 0.5, HEIGHT)
        .fill({ color: UI_COLORS.INK, alpha: 0.8 * edge });
    }
    bar.addChild(band);
    const title = MetalUI.createStencilText(announcement.title, {
      fontSize: 40,
      fill: TONE_COLORS[announcement.tone],
    });
    title.anchor.set(0.5);
    title.position.set(WIDTH / 2, 34);
    const sub = MetalUI.createText(announcement.subtitle, 21, UI_COLORS.TEXT);
    sub.anchor.set(0.5);
    sub.position.set(WIDTH / 2, 70);
    bar.addChild(title, sub);
    this.addChild(bar);
    this.bar = bar;

    // Elite warnings linger so they are not missed
    this.holdSec = holdSec ?? (announcement.tone === 'elite' ? 2.8 : 1.6);
    this.startedAt = performance.now();
    this.visible = true;
    this.applyPose();
  }

  /** Hide immediately (game over, victory, leaving the level). */
  public dismiss(): void {
    this.visible = false;
  }

  /** Driven by wall-clock time (the UI loop's delta is scaled by game speed and is 0 while paused). */
  public update(_deltaTime: number): void {
    if (this.visible) {
      this.applyPose();
    }
  }

  private applyPose(): void {
    const pose = bannerPose((performance.now() - this.startedAt) / 1000, this.holdSec);
    if (pose.done) {
      this.visible = false;
      return;
    }
    this.alpha = pose.alpha;
    this.y = REST_Y - (1 - pose.slide) * SLIDE_DISTANCE;
  }
}
