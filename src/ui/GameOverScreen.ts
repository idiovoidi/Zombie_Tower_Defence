import { type Container, Text } from 'pixi.js';
import { GameConfig } from '../config/gameConfig';
import { UI_COLORS, UI_FONTS, UI_LAYOUT } from '../config/uiTheme';
import { MetalUI } from './theme/MetalUI';
import { UIComponent } from './UIComponent';

export class GameOverScreen extends UIComponent {
  private scoreText: Text;
  private detailText: Text;
  private onMainMenuCallback: (() => void) | null = null;
  private onEditMapCallback: (() => void) | null = null;
  private fullMenuButton: Container;
  private halfMenuButton: Container;
  private editMapButton: Container;
  private onRestartCallback: (() => void) | null = null;

  constructor() {
    super();

    const { SCREEN_WIDTH: w, SCREEN_HEIGHT: h } = GameConfig;
    const panelW = 480;
    const panelH = 385;

    this.addChild(MetalUI.createOverlay(w, h, 0.82));

    const panel = MetalUI.createMenuPanel({
      screenWidth: w,
      screenHeight: h,
      width: panelW,
      height: panelH,
      offsetY: -10,
      title: 'SIGNAL LOST',
      subtitle: 'CAMP OVERRUN',
      titleBarY: 22,
    });
    this.addChild(panel);

    const title = MetalUI.createStencilText('GAME OVER', {
      fontSize: 42,
      fill: UI_COLORS.ALERT,
      letterSpacing: 4,
      strokeWidth: 4,
    });
    title.anchor.set(0.5);
    title.position.set(panelW / 2, 115);
    panel.addChild(title);

    this.scoreText = MetalUI.createMonoText('SCORE: 0', 22, UI_COLORS.WARNING);
    this.scoreText.anchor.set(0.5);
    this.scoreText.position.set(panelW / 2, 152);
    panel.addChild(this.scoreText);

    this.detailText = MetalUI.createMonoText('', 13, UI_COLORS.TEXT_DIM);
    this.detailText.anchor.set(0.5);
    this.detailText.position.set(panelW / 2, 182);
    panel.addChild(this.detailText);

    const restartButton = MetalUI.createMetalButton({
      label: 'REDEPLOY',
      variant: 'ready',
      width: UI_LAYOUT.BUTTON_WIDTH,
      height: UI_LAYOUT.BUTTON_HEIGHT,
      fontSize: 18,
      onClick: () => this.onRestartClicked(),
    });
    restartButton.position.set((panelW - UI_LAYOUT.BUTTON_WIDTH) / 2, 210);
    panel.addChild(restartButton);

    const menuButton = MetalUI.createMetalButton({
      label: 'MAIN MENU',
      variant: 'neutral',
      width: UI_LAYOUT.BUTTON_WIDTH,
      height: UI_LAYOUT.BUTTON_HEIGHT,
      fontSize: 18,
      onClick: () => this.onMainMenuClicked(),
    });
    menuButton.position.set((panelW - UI_LAYOUT.BUTTON_WIDTH) / 2, 275);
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
      onClick: () => this.onMainMenuClicked(),
    });
    this.halfMenuButton.position.set(rowX, 275);
    panel.addChild(this.halfMenuButton);
    this.editMapButton = MetalUI.createMetalButton({
      label: 'EDIT MAP',
      variant: 'ready',
      width: halfW,
      height: UI_LAYOUT.BUTTON_HEIGHT,
      fontSize: 15,
      onClick: () => this.onEditMapCallback?.(),
    });
    this.editMapButton.position.set(rowX + halfW + 8, 275);
    panel.addChild(this.editMapButton);
    this.setEditMapVisible(false);

    const footer = new Text({
      text: 'THE DEAD DO NOT REST',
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

  public showGameOver(
    score: number,
    record?: { wave?: number; bestWave?: number; newBest?: boolean }
  ): void {
    const next = `SCORE: ${score}`;
    if (this.scoreText.text !== next) {
      this.scoreText.text = next;
    }
    let detail = '';
    if (record?.wave) {
      detail = record.newBest
        ? `WAVE ${record.wave}  ·  NEW BEST`
        : `WAVE ${record.wave}  ·  BEST ${record.bestWave ?? record.wave}`;
    }
    this.detailText.text = detail;
    this.detailText.style.fill = record?.newBest ? UI_COLORS.READY : UI_COLORS.TEXT_DIM;
    this.visible = true;
  }

  private onRestartClicked(): void {
    this.onRestartCallback?.();
  }

  private onMainMenuClicked(): void {
    this.onMainMenuCallback?.();
  }

  public setRestartCallback(callback: () => void): void {
    this.onRestartCallback = callback;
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
