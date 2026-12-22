import { Container, Graphics, type Text } from 'pixi.js';
import { GameConfig } from '../config/gameConfig';
import { levelThreat } from '../config/levelThemes';
import { UI_COLORS } from '../config/uiTheme';
import type { LevelData } from '../managers/LevelManager';
import { DIFFICULTY_COLORS } from './levelCardInfo';
import { drawStars } from './theme/icons';
import { type MetalButton, MetalUI } from './theme/MetalUI';
import { UIComponent } from './UIComponent';

/** What the menu shows about the campaign; supplied fresh each time the menu opens. */
export interface MenuProgress {
  /** Next level to play; undefined once every campaign level is cleared. */
  next?: LevelData;
  /** True before the first win (the button then reads START). */
  firstRun: boolean;
  cleared: number;
  total: number;
  stars: number;
  maxStars: number;
  endlessBest: number;
  /** Stars not spent in the camp yet. */
  starsFree?: number;
  /** One line about today's challenge: its sector, or your best score. */
  daily?: string;
}

const PANEL_X = 872;
const PAD = 40;
const INNER = GameConfig.SCREEN_WIDTH - PANEL_X - PAD * 2;

/** Title over the battlefield on the left, everything you can do on the right. */
export class MainMenu extends UIComponent {
  private readonly progressText = MetalUI.createText('', 18, UI_COLORS.TEXT_DIM);
  private readonly starText = MetalUI.createText('', 18, UI_COLORS.ACCENT, '700');
  private readonly progressFill = new Graphics();
  private readonly nextLabel = MetalUI.createText('', 16, UI_COLORS.TEXT_MUTED);
  private readonly nextName = MetalUI.createText('', 32, UI_COLORS.TEXT, '700');
  private readonly nextInfo = MetalUI.createText('', 18, UI_COLORS.TEXT_DIM, '600', INNER);
  private readonly recordText = MetalUI.createText('', 17, UI_COLORS.TEXT_DIM);
  private readonly continueButton: MetalButton;
  private readonly dailyText = MetalUI.createText('', 16, UI_COLORS.TEXT_DIM);
  private readonly campButton: MetalButton;
  private nextLevelId: string | null = null;
  private onStartCallback: (() => void) | null = null;
  private onContinueCallback: ((levelId: string) => void) | null = null;
  private onDailyCallback: (() => void) | null = null;
  private onCampCallback: (() => void) | null = null;
  private onMapCreatorCallback: (() => void) | null = null;
  private onSettingsCallback: (() => void) | null = null;
  private progressProvider: (() => MenuProgress) | null = null;

  constructor() {
    super();
    const { SCREEN_WIDTH: w, SCREEN_HEIGHT: h } = GameConfig;

    // Darkest where the title sits, clear in the middle so the battlefield shows
    const shade = new Graphics();
    const steps = 24;
    for (let i = 0; i < steps; i++) {
      const t = i / (steps - 1);
      shade
        .rect((PANEL_X * i) / steps, 0, PANEL_X / steps + 1, h)
        .fill({ color: UI_COLORS.OVERLAY, alpha: 0.86 - 0.62 * t });
    }
    shade.eventMode = 'static';
    this.addChild(shade);
    this.addChild(this.buildTitle());

    const panel = new Container();
    panel.position.set(PANEL_X, 0);
    const bg = new Graphics();
    bg.rect(0, 0, w - PANEL_X, h).fill(UI_COLORS.PANEL);
    bg.rect(0, 0, 4, h).fill(UI_COLORS.ACCENT);
    bg.eventMode = 'static';
    panel.addChild(bg);
    this.addChild(panel);

    const place = (text: Text, y: number): void => {
      text.position.set(PAD, y);
      panel.addChild(text);
    };
    place(MetalUI.createText('CAMPAIGN', 16, UI_COLORS.TEXT_MUTED), 48);
    place(this.progressText, 70);
    const star = drawStars(new Graphics(), 0, 0, 1, 1, 9);
    star.position.set(PAD + INNER - 58, 82);
    panel.addChild(star);
    this.starText.anchor.set(1, 0);
    this.starText.position.set(PAD + INNER, 70);
    panel.addChild(this.starText);
    const track = new Graphics();
    track.rect(PAD, 102, INNER, 6).fill(UI_COLORS.INK);
    panel.addChild(track, this.progressFill);

    place(this.nextLabel, 148);
    place(this.nextName, 168);
    place(this.nextInfo, 212);

    const button = (
      label: string,
      y: number,
      height: number,
      variant: 'ready' | 'neutral',
      onClick: () => void
    ): MetalButton => {
      const b = MetalUI.createMetalButton({
        label,
        variant,
        width: INNER,
        height,
        fontSize: variant === 'ready' ? 30 : 22,
        onClick,
      });
      b.position.set(PAD, y);
      panel.addChild(b);
      return b;
    };
    this.continueButton = button('CONTINUE', 282, 72, 'ready', () => this.onContinueClicked());
    const daily = button('DAILY CHALLENGE', 368, 52, 'neutral', () => this.onDailyCallback?.());
    daily.labelText.style.fill = UI_COLORS.ACCENT;
    place(this.dailyText, 425);
    button('LEVELS', 462, 48, 'neutral', () => this.onStartCallback?.());
    this.campButton = button('CAMP', 518, 48, 'neutral', () => this.onCampCallback?.());
    button('MAP CREATOR', 574, 48, 'neutral', () => this.onMapCreatorCallback?.());
    button('SETTINGS', 630, 48, 'neutral', () => this.onSettingsCallback?.());

    place(this.recordText, 690);
    place(
      MetalUI.createText(
        'Enter continue, D daily, L levels, C camp, M map creator',
        15,
        UI_COLORS.TEXT_MUTED,
        '400'
      ),
      h - 40
    );
  }

  private buildTitle(): Container {
    const title = new Container();
    const lines: Array<[string, number, number, number]> = [
      ['ZOMBIE', 148, 0, UI_COLORS.TEXT],
      ['TOWER', 104, 146, UI_COLORS.ACCENT],
      ['DEFENCE', 104, 250, UI_COLORS.ACCENT],
    ];
    for (const [text, fontSize, y, fill] of lines) {
      const line = MetalUI.createStencilText(text, { fontSize, fill });
      line.position.set(0, y);
      title.addChild(line);
    }
    title.position.set(72, 190);
    return title;
  }

  public update(_deltaTime: number): void {
    // Static
  }

  public override show(): void {
    super.show();
    this.refresh();
  }

  public setProgressProvider(provider: () => MenuProgress): void {
    this.progressProvider = provider;
    this.refresh();
  }

  public refresh(): void {
    const p = this.progressProvider?.();
    if (!p) {
      return;
    }
    this.progressText.text = `${p.cleared} of ${p.total} sectors held`;
    this.starText.text = `${p.stars}/${p.maxStars}`;
    this.progressFill.clear();
    const fraction = p.total > 0 ? Math.min(1, p.cleared / p.total) : 0;
    if (fraction > 0) {
      this.progressFill.rect(PAD, 102, INNER * fraction, 6).fill(UI_COLORS.ACCENT);
    }

    this.nextLevelId = p.next?.id ?? null;
    if (p.next) {
      this.nextLabel.text = p.firstRun ? 'START HERE' : 'NEXT SECTOR';
      this.nextName.text = p.next.name;
      this.nextInfo.text = levelThreat(p.next.id) ?? p.next.description;
      this.continueButton.labelText.text = p.firstRun ? 'START' : 'CONTINUE';
      this.nextLabel.style.fill = DIFFICULTY_COLORS[p.next.difficulty];
    } else {
      this.nextLabel.text = 'CAMPAIGN WON';
      this.nextLabel.style.fill = UI_COLORS.READY;
      this.nextName.text = 'Every sector held';
      this.nextInfo.text =
        'Go back for the stars you missed, or see how long you last in Endless Siege.';
      this.continueButton.labelText.text = 'PICK A LEVEL';
    }
    const free = p.starsFree ?? 0;
    this.campButton.labelText.text = free > 0 ? `CAMP  (${free} TO SPEND)` : 'CAMP';
    this.campButton.labelText.style.fill = free > 0 ? UI_COLORS.ACCENT : UI_COLORS.TEXT;
    this.dailyText.text = p.daily ?? '';
    this.recordText.text = p.endlessBest > 0 ? `Endless Siege record: wave ${p.endlessBest}` : '';
  }

  private onContinueClicked(): void {
    if (this.nextLevelId) {
      this.onContinueCallback?.(this.nextLevelId);
    } else {
      this.onStartCallback?.();
    }
  }

  /** Keyboard control while the menu is up. Returns true when the key was used. */
  public handleKey(key: string): boolean {
    switch (key.toLowerCase()) {
      case 'enter':
      case ' ':
        this.onContinueClicked();
        return true;
      case 'd':
        this.onDailyCallback?.();
        return true;
      case 'l':
        this.onStartCallback?.();
        return true;
      case 'c':
        this.onCampCallback?.();
        return true;
      case 'm':
        this.onMapCreatorCallback?.();
        return true;
      default:
        return false;
    }
  }

  /** Opens level select. */
  public setStartCallback(callback: () => void): void {
    this.onStartCallback = callback;
  }

  /** Starts a level directly (the Continue button). */
  public setContinueCallback(callback: (levelId: string) => void): void {
    this.onContinueCallback = callback;
  }

  public setDailyCallback(callback: () => void): void {
    this.onDailyCallback = callback;
  }

  public setCampCallback(callback: () => void): void {
    this.onCampCallback = callback;
  }

  public setSettingsCallback(callback: () => void): void {
    this.onSettingsCallback = callback;
  }

  public setMapCreatorCallback(callback: () => void): void {
    this.onMapCreatorCallback = callback;
  }
}
