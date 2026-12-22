import { Container, Graphics } from 'pixi.js';
import { BOSSES } from '../config/bosses';
import { DAILY_WAVES, type DailyChallenge, longDate, type Twist } from '../config/daily';
import { GameConfig } from '../config/gameConfig';
import { levelBoss } from '../config/levelThemes';
import { UI_COLORS } from '../config/uiTheme';
import type { LevelData } from '../managers/LevelManager';
import { bossPortrait } from './BossCard';
import type { PathPreview } from './levelCardInfo';
import { drawMapThumbnail } from './mapThumbnail';
import { cutRect, MetalUI } from './theme/MetalUI';
import { UIComponent } from './UIComponent';

const LEFT = 80;
const TOP = 172;
const MAP_W = 480;
const MAP_H = 356;
const RIGHT = 604;
const RIGHT_W = GameConfig.SCREEN_WIDTH - RIGHT - LEFT;
const CARD_H = 92;

export interface DailyBriefing {
  challenge: DailyChallenge;
  /** The run's level: name, map, cash and survivors. */
  level: LevelData;
  preview?: PathPreview;
  best: number;
  streak: number;
}

/** What today brings, before you take it on. Opens over the main menu. */
export class DailyScreen extends UIComponent {
  private readonly body = new Container();
  private onStartCallback: ((challenge: DailyChallenge) => void) | null = null;
  private challenge: DailyChallenge | null = null;

  constructor() {
    super();
    const { SCREEN_WIDTH: w, SCREEN_HEIGHT: h } = GameConfig;
    const overlay = new Graphics();
    overlay.rect(0, 0, w, h).fill({ color: UI_COLORS.OVERLAY, alpha: 0.95 });
    overlay.eventMode = 'static';
    overlay.on('pointerdown', event => event.stopPropagation());
    const title = MetalUI.createStencilText('DAILY CHALLENGE', { fontSize: 54 });
    title.position.set(LEFT, 44);
    this.addChild(overlay, title, this.body);

    const back = MetalUI.createMetalButton({
      label: 'BACK',
      variant: 'neutral',
      width: 180,
      height: 60,
      onClick: () => this.close(),
    });
    back.position.set(LEFT, h - 112);
    const start = MetalUI.createMetalButton({
      label: 'START',
      width: RIGHT_W,
      height: 60,
      fontSize: 30,
      onClick: () => this.start(),
    });
    start.position.set(RIGHT, h - 112);
    this.addChild(back, start);
    this.visible = false;
  }

  public open(briefing: DailyBriefing): void {
    this.challenge = briefing.challenge;
    for (const child of this.body.removeChildren()) {
      child.destroy({ children: true });
    }
    this.fill(briefing);
    this.visible = true;
  }

  public close(): void {
    this.visible = false;
  }

  public isOpen(): boolean {
    return this.visible;
  }

  public setStartCallback(callback: (challenge: DailyChallenge) => void): void {
    this.onStartCallback = callback;
  }

  public handleKey(key: string): boolean {
    if (key === 'Escape' || key === 'Backspace') {
      this.close();
      return true;
    }
    if (key === 'Enter' || key === ' ') {
      this.start();
      return true;
    }
    return false;
  }

  public update(_deltaTime: number): void {
    // Static
  }

  private start(): void {
    if (this.challenge) {
      this.close();
      this.onStartCallback?.(this.challenge);
    }
  }

  private text(
    words: string,
    x: number,
    y: number,
    size: number,
    fill: number = UI_COLORS.TEXT,
    width?: number
  ): void {
    const bold = size >= 24 ? '700' : '600';
    const line = MetalUI.createText(words, size, fill, bold, width);
    line.position.set(x, y);
    this.body.addChild(line);
  }

  private fill({ challenge, level, preview, best, streak }: DailyBriefing): void {
    const date = longDate(challenge.date);
    this.text(`${date}. Everyone gets the same one.`, LEFT, 114, 21, UI_COLORS.TEXT_DIM);

    const map = drawMapThumbnail(level.map, preview, MAP_W, MAP_H);
    map.position.set(LEFT, TOP);
    this.body.addChild(map);
    this.text(level.name, LEFT, TOP + MAP_H + 16, 34);
    this.text(
      `${DAILY_WAVES} waves, $${level.startingMoney}, ${level.startingLives} survivors`,
      LEFT,
      TOP + MAP_H + 60,
      20,
      UI_COLORS.TEXT_DIM
    );

    challenge.twists.forEach((twist, i) => {
      const card = this.twistCard(twist);
      card.position.set(RIGHT, TOP + i * (CARD_H + 12));
      this.body.addChild(card);
    });
    this.addBoss(challenge.sector, TOP + 2 * (CARD_H + 12));

    const y = TOP + 2 * (CARD_H + 12) + 152;
    this.text('SCORE', RIGHT, y, 15, UI_COLORS.TEXT_MUTED);
    this.text(
      '100 a wave. Hold the camp for 500 more and 25 a survivor. Cash from sending waves early counts too.',
      RIGHT,
      y + 20,
      19,
      UI_COLORS.TEXT_DIM,
      RIGHT_W - 200
    );
    const right = GameConfig.SCREEN_WIDTH - LEFT - 170;
    this.text('BEST TODAY', right, y, 15, UI_COLORS.TEXT_MUTED);
    this.text(
      best > 0 ? best.toLocaleString('en') : 'None yet',
      right,
      y + 18,
      best > 0 ? 34 : 24,
      UI_COLORS.ACCENT
    );
    if (streak > 1) {
      this.text(`${streak} days in a row`, right, y + 62, 18, UI_COLORS.READY);
    }
  }

  private twistCard(twist: Twist): Container {
    const color = twist.good ? UI_COLORS.READY : UI_COLORS.ALERT;
    const card = new Container();
    const bg = new Graphics();
    bg.poly(cutRect(0, 0, RIGHT_W, CARD_H, 10))
      .fill(UI_COLORS.PANEL)
      .stroke({ width: 1.5, color: UI_COLORS.LINE });
    bg.rect(1, 12, 5, CARD_H - 24).fill(color);
    const name = MetalUI.createText(twist.name, 26, color, '700');
    name.position.set(26, 14);
    const line = MetalUI.createText(twist.line, 21, UI_COLORS.TEXT, '600', RIGHT_W - 50);
    line.position.set(26, 48);
    card.addChild(bg, name, line);
    return card;
  }

  private addBoss(sector: string, y: number): void {
    const id = levelBoss(sector);
    if (!id) {
      return;
    }
    const boss = BOSSES[id];
    const bg = new Graphics();
    bg.poly(cutRect(0, 0, RIGHT_W, 136, 10))
      .fill(UI_COLORS.INK)
      .stroke({ width: 1.5, color: UI_COLORS.LINE });
    bg.position.set(RIGHT, y);
    const portrait = bossPortrait(id, 1.9);
    portrait.position.set(RIGHT + 84, y + 134);
    this.body.addChild(bg, portrait);
    this.text('ENDS ON', RIGHT + 176, y + 14, 15, UI_COLORS.TEXT_MUTED);
    this.text(boss.name, RIGHT + 176, y + 30, 28, boss.color);
    this.text(boss.hint, RIGHT + 176, y + 68, 18, UI_COLORS.TEXT_DIM, RIGHT_W - 200);
  }
}
