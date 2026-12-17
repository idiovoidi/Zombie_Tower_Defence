import { type Container, Text } from 'pixi.js';
import { GameConfig } from '../config/gameConfig';
import { UI_COLORS, UI_FONTS, UI_LAYOUT } from '../config/uiTheme';
import { starText } from '../managers/CampaignProgress';
import { MetalUI } from './theme/MetalUI';
import { UIComponent } from './UIComponent';

export interface VictorySummary {
  score: number;
  wave: number;
  livesRemaining: number;
  /** 1-3 stars for lives kept. */
  stars?: number;
  /** True when this beat the level's previous star rating. */
  newBestStars?: boolean;
  /** Display names of levels unlocked by this win. */
  unlockedLevelNames: string[];
}

/** Shown when the final wave of a level is cleared. */
export class VictoryScreen extends UIComponent {
  private starsText: Text;
  private scoreText: Text;
  private detailText: Text;
  private unlockText: Text;
  private onLevelSelectCallback: (() => void) | null = null;
  private onMainMenuCallback: (() => void) | null = null;
  private onEditMapCallback: (() => void) | null = null;
  private fullMenuButton: Container;
  private halfMenuButton: Container;
  private editMapButton: Container;

  constructor() {
    super();

    const { SCREEN_WIDTH: w, SCREEN_HEIGHT: h } = GameConfig;
    const panelW = 480;
    const panelH = 410;

    this.addChild(MetalUI.createOverlay(w, h, 0.75));

    const panel = MetalUI.createMenuPanel({
      screenWidth: w,
      screenHeight: h,
      width: panelW,
      height: panelH,
      offsetY: -10,
      title: 'CAMP SECURED',
      subtitle: 'ALL WAVES CLEARED',
      titleBarY: 22,
      titleColor: UI_COLORS.READY,
    });
    this.addChild(panel);

    const title = MetalUI.createStencilText('VICTORY', {
      fontSize: 42,
      fill: UI_COLORS.READY,
      letterSpacing: 4,
      strokeWidth: 4,
    });
    title.anchor.set(0.5);
    title.position.set(panelW / 2, 98);
    panel.addChild(title);

    this.starsText = new Text({
      text: '',
      style: {
        fontFamily: UI_FONTS.BODY,
        fontSize: 34,
        fill: UI_COLORS.WARNING,
        letterSpacing: 6,
      },
    });
    this.starsText.anchor.set(0.5);
    this.starsText.position.set(panelW / 2, 140);
    panel.addChild(this.starsText);

    this.scoreText = MetalUI.createMonoText('SCORE: 0', 24, UI_COLORS.WARNING);
    this.scoreText.anchor.set(0.5);
    this.scoreText.position.set(panelW / 2, 178);
    panel.addChild(this.scoreText);

    this.detailText = MetalUI.createMonoText('', 14, UI_COLORS.TEXT_DIM);
    this.detailText.anchor.set(0.5);
    this.detailText.position.set(panelW / 2, 205);
    panel.addChild(this.detailText);

    this.unlockText = MetalUI.createMonoText('', 13, UI_COLORS.READY);
    this.unlockText.anchor.set(0.5);
    this.unlockText.position.set(panelW / 2, 230);
    panel.addChild(this.unlockText);

    const levelsButton = MetalUI.createMetalButton({
      label: 'LEVEL SELECT',
      variant: 'ready',
      width: UI_LAYOUT.BUTTON_WIDTH,
      height: UI_LAYOUT.BUTTON_HEIGHT,
      fontSize: 18,
      onClick: () => this.onLevelSelectCallback?.(),
    });
    levelsButton.position.set((panelW - UI_LAYOUT.BUTTON_WIDTH) / 2, 255);
    panel.addChild(levelsButton);

    const menuButton = MetalUI.createMetalButton({
      label: 'MAIN MENU',
      variant: 'neutral',
      width: UI_LAYOUT.BUTTON_WIDTH,
      height: UI_LAYOUT.BUTTON_HEIGHT,
      fontSize: 18,
      onClick: () => this.onMainMenuCallback?.(),
    });
    menuButton.position.set((panelW - UI_LAYOUT.BUTTON_WIDTH) / 2, 320);
    panel.addChild(menuButton);
    this.fullMenuButton = menuButton;

    // Custom maps: Main Menu and Edit Map share the row
    const halfW = (UI_LAYOUT.BUTTON_WIDTH - 8) / 2;
    const rowX = (panelW - UI_LAYOUT.BUTTON_WIDTH) / 2;
    this.halfMenuButton = MetalUI.createMetalButton({
      label: 'MAIN MENU',
      variant: 'neutral',
      width: halfW,
      height: UI_LAYOUT.BUTTON_HEIGHT,
      fontSize: 15,
      onClick: () => this.onMainMenuCallback?.(),
    });
    this.halfMenuButton.position.set(rowX, 320);
    panel.addChild(this.halfMenuButton);
    this.editMapButton = MetalUI.createMetalButton({
      label: 'EDIT MAP',
      variant: 'ready',
      width: halfW,
      height: UI_LAYOUT.BUTTON_HEIGHT,
      fontSize: 15,
      onClick: () => this.onEditMapCallback?.(),
    });
    this.editMapButton.position.set(rowX + halfW + 8, 320);
    panel.addChild(this.editMapButton);
    this.setEditMapVisible(false);

    const footer = new Text({
      text: 'THE DEAD REST - FOR NOW',
      style: {
        fontFamily: UI_FONTS.BODY,
        fontSize: 9,
        fill: UI_COLORS.TEXT_MUTED,
        letterSpacing: 2,
      },
    });
    footer.anchor.set(0.5);
    footer.position.set(panelW / 2, panelH - 22);
    panel.addChild(footer);

    this.visible = false;
  }

  public update(_deltaTime: number): void {
    // No animations needed
  }

  public showVictory(summary: VictorySummary): void {
    this.starsText.text = summary.stars ? starText(summary.stars) : '';
    this.scoreText.text = `SCORE: ${summary.score}`;
    const best = summary.newBestStars ? '  ·  NEW BEST' : '';
    this.detailText.text = `WAVE ${summary.wave}  ·  ${summary.livesRemaining} SURVIVORS${best}`;
    this.unlockText.text =
      summary.unlockedLevelNames.length > 0
        ? `NEW SECTOR UNLOCKED: ${summary.unlockedLevelNames.join(', ').toUpperCase()}`
        : '';
    this.visible = true;
  }

  public setLevelSelectCallback(callback: () => void): void {
    this.onLevelSelectCallback = callback;
  }

  public setMainMenuCallback(callback: () => void): void {
    this.onMainMenuCallback = callback;
  }

  /** Show Edit Map next to Main Menu (after playing a custom map). */
  public setEditMapVisible(visible: boolean): void {
    this.fullMenuButton.visible = !visible;
    this.halfMenuButton.visible = visible;
    this.editMapButton.visible = visible;
  }

  public setEditMapCallback(callback: () => void): void {
    this.onEditMapCallback = callback;
  }
}
