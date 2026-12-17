import { Graphics, Text } from 'pixi.js';
import { GameConfig } from '../config/gameConfig';
import { UI_COLORS, UI_FONTS } from '../config/uiTheme';
import type { LevelData } from '../managers/LevelManager';
import { DIFFICULTY_COLORS } from './levelCardInfo';
import { MetalUI } from './theme/MetalUI';
import { UIComponent } from './UIComponent';

/** What the menu shows about the campaign; supplied fresh each time the menu opens. */
export interface MenuProgress {
  /** Next level to play; undefined once every campaign level is cleared. */
  next?: LevelData;
  /** True before the first win (the button then reads START CAMPAIGN). */
  firstRun: boolean;
  cleared: number;
  total: number;
  stars: number;
  maxStars: number;
  endlessBest: number;
}

const PANEL_W = 540;
const PANEL_H = 500;
const BAR_W = 380;
const BAR_Y = 178;

export class MainMenu extends UIComponent {
  private onStartCallback: (() => void) | null = null;
  private onContinueCallback: ((levelId: string) => void) | null = null;
  private onMapCreatorCallback: (() => void) | null = null;
  private onSettingsCallback: (() => void) | null = null;
  private progressProvider: (() => MenuProgress) | null = null;
  private recordText!: Text;
  private progressText!: Text;
  private progressFill!: Graphics;
  private continueButton!: ReturnType<typeof MetalUI.createMetalButton>;
  private continueSub!: Text;
  private nextLevelId: string | null = null;

  constructor() {
    super();
    this.createMenu();
  }

  private createMenu(): void {
    const { SCREEN_WIDTH: w, SCREEN_HEIGHT: h } = GameConfig;

    this.addChild(MetalUI.createOverlay(w, h, 0.6));

    const panel = MetalUI.createMenuPanel({
      screenWidth: w,
      screenHeight: h,
      width: PANEL_W,
      height: PANEL_H,
      offsetY: -14,
      title: 'Z-TD',
      subtitle: 'SURVIVOR COMMAND',
      titleBarY: 24,
    });
    this.addChild(panel);
    const cx = PANEL_W / 2;

    const headline = MetalUI.createStencilText('ZOMBIE TOWER DEFENSE', {
      fontSize: 30,
      fill: UI_COLORS.WARNING,
      letterSpacing: 2,
      strokeWidth: 3,
    });
    headline.anchor.set(0.5);
    headline.position.set(cx, 106);
    panel.addChild(headline);

    const tagline = new Text({
      text: 'HOLD THE CAMP. HOLD THE LINE.',
      style: {
        fontFamily: UI_FONTS.MONO,
        fontSize: 13,
        fill: UI_COLORS.TEXT_DIM,
        letterSpacing: 1,
      },
    });
    tagline.anchor.set(0.5);
    tagline.position.set(cx, 138);
    panel.addChild(tagline);

    // Campaign progress: "4/10 SECTORS CLEARED · ★ 9/30" over a thin bar
    this.progressText = MetalUI.createMonoText('', 12, UI_COLORS.TEXT_DIM);
    this.progressText.anchor.set(0.5);
    this.progressText.position.set(cx, 165);
    panel.addChild(this.progressText);

    const barX = (PANEL_W - BAR_W) / 2;
    const barBack = new Graphics();
    barBack
      .rect(barX, BAR_Y, BAR_W, 8)
      .fill(UI_COLORS.METAL_DARK)
      .stroke({ width: 1, color: UI_COLORS.METAL_LIGHT });
    panel.addChild(barBack);
    this.progressFill = new Graphics();
    panel.addChild(this.progressFill);

    // Primary: straight into the next level
    const bigW = 320;
    const left = (PANEL_W - bigW) / 2;
    this.continueButton = MetalUI.createMetalButton({
      label: 'CONTINUE',
      variant: 'ready',
      width: bigW,
      height: 60,
      fontSize: 22,
      onClick: () => this.onContinueClicked(),
    });
    this.continueButton.position.set(left, 202);
    panel.addChild(this.continueButton);

    this.continueSub = MetalUI.createMonoText('', 12, UI_COLORS.TEXT_DIM);
    this.continueSub.anchor.set(0.5);
    this.continueSub.position.set(cx, 277);
    panel.addChild(this.continueSub);

    const levelsButton = MetalUI.createMetalButton({
      label: 'SELECT LEVEL',
      variant: 'neutral',
      width: bigW,
      height: 48,
      fontSize: 18,
      onClick: () => this.onStartCallback?.(),
    });
    levelsButton.position.set(left, 296);
    panel.addChild(levelsButton);

    const halfW = (bigW - 12) / 2;
    const mapButton = MetalUI.createMetalButton({
      label: 'MAP CREATOR',
      variant: 'neutral',
      width: halfW,
      height: 42,
      fontSize: 14,
      onClick: () => this.onMapCreatorCallback?.(),
    });
    mapButton.position.set(left, 356);
    panel.addChild(mapButton);

    const settingsButton = MetalUI.createMetalButton({
      label: 'SETTINGS',
      variant: 'neutral',
      width: halfW,
      height: 42,
      fontSize: 14,
      onClick: () => this.onSettingsCallback?.(),
    });
    settingsButton.position.set(left + halfW + 12, 356);
    panel.addChild(settingsButton);

    this.recordText = MetalUI.createMonoText('', 12, UI_COLORS.READY);
    this.recordText.anchor.set(0.5);
    this.recordText.position.set(cx, 418);
    panel.addChild(this.recordText);

    const keys = MetalUI.createMonoText(
      'ENTER CONTINUE · L LEVELS · M MAP CREATOR · H SETTINGS',
      10,
      UI_COLORS.TEXT_MUTED
    );
    keys.anchor.set(0.5);
    keys.position.set(cx, 444);
    panel.addChild(keys);

    const footer = new Text({
      text: 'AUTHORIZED PERSONNEL ONLY',
      style: {
        fontFamily: UI_FONTS.BODY,
        fontSize: 10,
        fill: UI_COLORS.WARNING,
        fontWeight: 'bold',
        letterSpacing: 2,
      },
    });
    footer.anchor.set(0.5);
    footer.position.set(cx, PANEL_H - 18);
    panel.addChild(footer);
  }

  public update(_deltaTime: number): void {
    // Main menu is static
  }

  public override show(): void {
    super.show();
    this.refresh();
  }

  /** Supplies campaign progress for the Continue button, progress bar and Endless record. */
  public setProgressProvider(provider: () => MenuProgress): void {
    this.progressProvider = provider;
    this.refresh();
  }

  public refresh(): void {
    const p = this.progressProvider?.();
    if (!p) {
      return;
    }
    this.progressText.text = `${p.cleared}/${p.total} SECTORS CLEARED  ·  ★ ${p.stars}/${p.maxStars}`;
    const barX = (PANEL_W - BAR_W) / 2;
    const fraction = p.total > 0 ? Math.min(1, p.cleared / p.total) : 0;
    this.progressFill.clear();
    if (fraction > 0) {
      this.progressFill
        .rect(barX + 1, BAR_Y + 1, (BAR_W - 2) * fraction, 6)
        .fill(UI_COLORS.READY_DIM);
    }

    this.nextLevelId = p.next?.id ?? null;
    if (p.next) {
      this.continueButton.labelText.text = p.firstRun ? 'START CAMPAIGN' : 'CONTINUE';
      this.continueSub.text = `NEXT: ${p.next.name.toUpperCase()} · ${p.next.difficulty.toUpperCase()}`;
      this.continueSub.style.fill = DIFFICULTY_COLORS[p.next.difficulty];
    } else {
      this.continueButton.labelText.text = 'REPLAY A LEVEL';
      this.continueSub.text = 'CAMPAIGN COMPLETE · TRY ENDLESS SIEGE';
      this.continueSub.style.fill = UI_COLORS.READY;
    }
    this.recordText.text = p.endlessBest > 0 ? `ENDLESS SIEGE RECORD: WAVE ${p.endlessBest}` : '';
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
      case 'l':
        this.onStartCallback?.();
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

  public setSettingsCallback(callback: () => void): void {
    this.onSettingsCallback = callback;
  }

  public setMapCreatorCallback(callback: () => void): void {
    this.onMapCreatorCallback = callback;
  }
}
