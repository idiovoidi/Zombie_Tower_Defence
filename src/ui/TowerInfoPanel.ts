import { type Container, type Graphics, Rectangle, Text } from 'pixi.js';
import { GameConfig } from '../config/gameConfig';
import { applySpecialty, getSpecialties } from '../config/towerSpecialties';
import { UI_COLORS, UI_FONTS, UI_LAYOUT } from '../config/uiTheme';
import { UI_DIMENSIONS } from '../config/visualConstants';
import type { EconomyState } from '../managers/EconomyState';
import { TowerManager } from '../managers/TowerManager';
import { type Tower, targetModeLabel } from '../objects/Tower';
import { MetalUI } from './theme/MetalUI';
import { buildStandardPreview, previewStat } from './towerUpgradePreview';
import { UIComponent } from './UIComponent';

export class TowerInfoPanel extends UIComponent {
  private selectedTower: Tower | null = null;
  private towerManager: TowerManager;
  private economyState: EconomyState | null = null;
  private upgradeButton!: Container & { labelText: Text; frame: Graphics };
  private sellButton!: Container & { labelText: Text; frame: Graphics };
  /** Shown instead of the full-width SELL while the tower is damaged: REPAIR + a half SELL. */
  private repairButton!: Container & { labelText: Text; frame: Graphics };
  private halfSellButton!: Container & { labelText: Text; frame: Graphics };
  private onRepairCallback: (() => void) | null = null;
  private targetButton!: Container & { labelText: Text; frame: Graphics };
  /** Two half-width buttons that replace UPGRADE when the next upgrade picks a path. */
  private pathButtons: Array<Container & { labelText: Text; frame: Graphics }> = [];
  private hoveredPath: 0 | 1 | null = null;
  private pathText!: Text;
  private infoText!: Text;
  private statsText!: Text;
  private previewText!: Text;
  private onUpgradeCallback: ((specialtyId?: string) => void) | null = null;
  private onSellCallback: (() => void) | null = null;

  constructor(towerManager: TowerManager = TowerManager.getInstance()) {
    super();
    this.cullableChildren = false;
    this.towerManager = towerManager;
    this.createPanelUI();
    this.visible = false;
    // The panel sits over the map, so a press on it must not reach the map (which would
    // deselect the tower and close the panel before its button gets the click)
    this.eventMode = 'static';
    this.hitArea = new Rectangle(0, 0, UI_LAYOUT.TOWER_INFO_WIDTH, UI_LAYOUT.TOWER_INFO_HEIGHT);
    this.on('pointerdown', event => {
      event.stopPropagation();
    });
  }

  public setTowerManager(towerManager: TowerManager): void {
    this.towerManager = towerManager;
  }

  public setEconomyState(economyState: EconomyState): void {
    this.economyState = economyState;
  }

  private createPanelUI(): void {
    const width = UI_LAYOUT.TOWER_INFO_WIDTH;
    const height = UI_LAYOUT.TOWER_INFO_HEIGHT;

    const metal = MetalUI.createMetalPanel({
      width,
      height,
      inset: 8,
      rivets: true,
      cautionTop: true,
      cautionBottom: false,
      // Not cached: the panel starts hidden, and the Canvas2D fallback drew the cached
      // background offset up and left over the map (seen by the playtest bot)
      cache: false,
    });
    this.addChild(metal);

    const titleBar = MetalUI.createTitleBar(
      width - 16,
      48,
      'TOWER OPS',
      'UNIT STATUS',
      UI_COLORS.WARNING
    );
    titleBar.position.set(8, 10);
    this.addChild(titleBar);

    this.infoText = new Text({
      text: '',
      style: {
        fontFamily: UI_FONTS.HEADER,
        fontSize: 13,
        fill: UI_COLORS.WARNING,
        letterSpacing: 1,
        wordWrap: true,
        wordWrapWidth: width - 28,
      },
    });
    this.infoText.position.set(14, 66);
    this.addChild(this.infoText);

    this.statsText = MetalUI.createMonoText('', 12, UI_COLORS.TEXT_DIM);
    this.statsText.style.wordWrap = true;
    this.statsText.style.wordWrapWidth = width - 28;
    this.statsText.position.set(14, 110);
    this.addChild(this.statsText);

    // Right-aligned "→ next" column showing what an upgrade would change
    this.previewText = MetalUI.createMonoText('', 12, UI_COLORS.READY);
    this.previewText.anchor.set(1, 0);
    this.previewText.position.set(width - 14, 110);
    this.addChild(this.previewText);

    // Aiming rule: one tap steps closest -> first -> strongest (T does the same)
    this.targetButton = MetalUI.createMetalButton({
      label: 'AIM: CLOSEST',
      variant: 'alert',
      width: width - 28,
      height: 28,
      fontSize: 12,
      onClick: () => {
        this.selectedTower?.cycleTargetMode();
        this.updateInfo();
      },
    });
    this.targetButton.position.set(14, 192);
    this.addChild(this.targetButton);

    this.upgradeButton = MetalUI.createMetalButton({
      label: 'UPGRADE',
      variant: 'ready',
      width: width - 28,
      height: 34,
      fontSize: 14,
      onClick: () => this.onUpgradeCallback?.(),
    });
    this.upgradeButton.position.set(14, 224);
    this.addChild(this.upgradeButton);

    // Upgrade path line: blurb of the hovered path, or the path this tower took
    this.pathText = MetalUI.createMonoText('', 10, UI_COLORS.RANGE);
    this.pathText.style.wordWrap = true;
    this.pathText.style.wordWrapWidth = width - 28;
    this.pathText.position.set(14, 174);
    this.addChild(this.pathText);

    const gap = 6;
    const pathWidth = (width - 28 - gap) / 2;
    for (const index of [0, 1] as const) {
      const button = MetalUI.createMetalButton({
        label: '',
        variant: index === 0 ? 'ready' : 'neutral',
        width: pathWidth,
        height: 34,
        fontSize: 10,
        onClick: () => this.pickPath(index),
      });
      button.labelText.style.letterSpacing = 0;
      button.labelText.style.align = 'center';
      button.position.set(14 + index * (pathWidth + gap), 224);
      button.on('pointerover', () => {
        this.hoveredPath = index;
      });
      button.on('pointerout', () => {
        if (this.hoveredPath === index) {
          this.hoveredPath = null;
        }
      });
      button.visible = false;
      this.addChild(button);
      this.pathButtons.push(button);
    }

    this.sellButton = MetalUI.createMetalButton({
      label: 'SELL',
      variant: 'danger',
      width: width - 28,
      height: 34,
      fontSize: 14,
      onClick: () => this.onSellCallback?.(),
    });
    this.sellButton.position.set(14, 262);
    this.addChild(this.sellButton);

    const halfWidth = (width - 28 - 6) / 2;
    this.repairButton = MetalUI.createMetalButton({
      label: 'REPAIR',
      variant: 'ready',
      width: halfWidth,
      height: 34,
      fontSize: 11,
      onClick: () => this.onRepairCallback?.(),
    });
    this.repairButton.position.set(14, 262);
    this.repairButton.visible = false;
    this.addChild(this.repairButton);

    this.halfSellButton = MetalUI.createMetalButton({
      label: 'SELL',
      variant: 'danger',
      width: halfWidth,
      height: 34,
      fontSize: 11,
      onClick: () => this.onSellCallback?.(),
    });
    this.halfSellButton.position.set(14 + halfWidth + 6, 262);
    this.halfSellButton.visible = false;
    this.addChild(this.halfSellButton);
  }

  /**
   * Where the panel sits for a tower at this screen x: inside the play area on the side away
   * from the tower, just above the bottom bar. It used to sit in the shop column and cover the
   * lower shop buttons (Grenade, Sludge), so towers couldn't be bought while one was selected.
   */
  public static placementFor(towerScreenX: number): { x: number; y: number } {
    const margin = 10;
    const playWidth = UI_DIMENSIONS.PLAY_AREA_WIDTH;
    const bottom = UI_DIMENSIONS.HEIGHT - GameConfig.UI_BOTTOM_BAR_HEIGHT;
    const y = bottom - UI_LAYOUT.TOWER_INFO_HEIGHT - margin;
    const x =
      towerScreenX > playWidth / 2 ? margin : playWidth - UI_LAYOUT.TOWER_INFO_WIDTH - margin;
    return { x, y };
  }

  public showTowerInfo(tower: Tower): void {
    this.selectedTower = tower;
    this.visible = true;
    this.updateInfo();
  }

  public override hide(): void {
    this.visible = false;
    this.selectedTower = null;
    this.hoveredPath = null;
  }

  private pickPath(index: 0 | 1): void {
    const tower = this.selectedTower;
    const paths = tower ? getSpecialties(tower.getType()) : null;
    if (!tower || !paths || !tower.needsSpecialtyChoice()) {
      return;
    }
    this.hoveredPath = null;
    this.onUpgradeCallback?.(paths[index].id);
  }

  /** Upgrade-path buttons, blurb line and which of UPGRADE / path buttons is showing. */
  private updatePathControls(upgradeCost: number): void {
    const tower = this.selectedTower;
    if (!tower) {
      return;
    }
    const choosing = tower.needsSpecialtyChoice();
    const paths = getSpecialties(tower.getType());
    this.upgradeButton.visible = !choosing;
    for (const [index, button] of this.pathButtons.entries()) {
      button.visible = choosing && paths !== null;
      if (button.visible && paths) {
        const label = `${paths[index].name}\n$${upgradeCost}`;
        if (button.labelText.text !== label) {
          button.labelText.text = label;
        }
      }
    }

    let line = '';
    if (choosing && paths) {
      line =
        this.hoveredPath === null
          ? 'PICK AN UPGRADE PATH'
          : `${paths[this.hoveredPath].name}: ${paths[this.hoveredPath].blurb}`;
    } else if (tower.getSpecialty()) {
      line = `PATH: ${tower.getSpecialty()?.name}`;
    }
    if (this.pathText.text !== line) {
      this.pathText.text = line;
    }
  }

  private updateInfo(): void {
    if (!this.selectedTower) {
      return;
    }

    const type = this.selectedTower.getType();
    const level = this.selectedTower.getUpgradeLevel();
    const damage = this.selectedTower.getDamage();
    const range = this.selectedTower.getRange();
    const fireRate = this.selectedTower.getFireRate();

    const status = this.selectedTower.isWrecked() ? '  WRECKED' : '';
    const infoNext = `${this.getTowerDisplayName(type).toUpperCase()}\nLVL ${level}/${this.selectedTower.getMaxUpgradeLevel()}${status}`;
    if (this.infoText.text !== infoNext) {
      this.infoText.text = infoNext;
    }

    if (type === 'Sludge') {
      const slowPercent = Math.round((0.1 + (level - 1) * 0.075) * 100);
      const poolRadius = 35 + (level - 1) * 3;
      const statsNext = `SLOW: ${slowPercent}%\nPOOL: ${poolRadius}px\nRNG: ${range}\nRATE: ${fireRate}/s\nHP: ${this.selectedTower.getHealth()}/${this.selectedTower.getMaxHealth()}`;
      if (this.statsText.text !== statsNext) {
        this.statsText.text = statsNext;
      }
    } else {
      const statsNext = `DMG: ${damage}\nRNG: ${range}\nRATE: ${fireRate}/s\nHP: ${this.selectedTower.getHealth()}/${this.selectedTower.getMaxHealth()}`;
      if (this.statsText.text !== statsNext) {
        this.statsText.text = statsNext;
      }
    }

    this.updatePreview(type, level, { damage, range, fireRate });

    const aimNext = `AIM: ${targetModeLabel(this.selectedTower.getTargetMode())}  [T]`;
    if (this.targetButton.labelText.text !== aimNext) {
      this.targetButton.labelText.text = aimNext;
    }

    const upgradeCost = this.economyState
      ? this.economyState.getUpgradeCost(this.selectedTower)
      : this.towerManager.calculateUpgradeCost(type, level);
    const canUpgrade = this.selectedTower.canUpgrade();
    this.updatePathControls(upgradeCost);

    if (canUpgrade) {
      const upgradeNext = `UPGRADE $${upgradeCost}`;
      if (this.upgradeButton.labelText.text !== upgradeNext) {
        this.upgradeButton.labelText.text = upgradeNext;
      }
      this.upgradeButton.alpha = 1;
      this.upgradeButton.eventMode = 'static';
    } else {
      if (this.upgradeButton.labelText.text !== 'MAX LEVEL') {
        this.upgradeButton.labelText.text = 'MAX LEVEL';
      }
      this.upgradeButton.alpha = 0.5;
      this.upgradeButton.eventMode = 'none';
    }

    const sellValue = this.economyState
      ? this.economyState.getSellValue(this.selectedTower)
      : (() => {
          const baseCost = this.towerManager.getTowerCost(type);
          let totalCost = baseCost;
          for (let i = 1; i < level; i++) {
            totalCost += this.towerManager.calculateUpgradeCost(type, i);
          }
          return Math.floor(totalCost * 0.75);
        })();
    const sellNext = `SELL $${sellValue}`;
    if (this.sellButton.labelText.text !== sellNext) {
      this.sellButton.labelText.text = sellNext;
    }

    const repairCost = this.economyState?.getRepairCost(this.selectedTower) ?? 0;
    const damaged = repairCost > 0;
    this.sellButton.visible = !damaged;
    this.repairButton.visible = damaged;
    this.halfSellButton.visible = damaged;
    if (damaged) {
      const repairNext = `REPAIR $${repairCost}`;
      if (this.repairButton.labelText.text !== repairNext) {
        this.repairButton.labelText.text = repairNext;
      }
      if (this.halfSellButton.labelText.text !== sellNext) {
        this.halfSellButton.labelText.text = sellNext;
      }
      const affordable = (this.economyState?.getMoney() ?? 0) >= repairCost;
      this.repairButton.alpha = affordable ? 1 : 0.5;
    }
  }

  /** Fill the "→ next" column from the stats the tower would have one level up. */
  private updatePreview(
    type: string,
    level: number,
    current: { damage: number; range: number; fireRate: number }
  ): void {
    let lines: string[] = [];
    if (this.selectedTower?.canUpgrade()) {
      const tower = this.selectedTower;
      const paths = getSpecialties(type);
      // The path the next level would have: the tower's own, or the hovered choice
      const path =
        tower.getSpecialty() ??
        (tower.needsSpecialtyChoice() && paths && this.hoveredPath !== null
          ? paths[this.hoveredPath]
          : null);
      const next = applySpecialty(
        {
          damage: this.towerManager.calculateTowerDamage(type, level + 1),
          range: this.towerManager.calculateTowerRange(type, level + 1),
          fireRate: this.towerManager.calculateTowerFireRate(type, level + 1),
        },
        path
      );
      if (type === 'Sludge') {
        // Same rows as the Sludge stats block: SLOW, POOL, RNG, RATE, HP
        const slow = (lvl: number): number => Math.round((0.1 + (lvl - 1) * 0.075) * 100);
        const pool = (lvl: number): number => 35 + (lvl - 1) * 3;
        lines = [
          previewStat(slow(level), slow(level + 1), '%'),
          previewStat(pool(level), pool(level + 1), 'px'),
          previewStat(current.range, next.range),
          previewStat(current.fireRate, next.fireRate, '/s'),
          '',
        ];
      } else {
        lines = buildStandardPreview(current, next);
      }
    }
    const text = lines.join('\n');
    if (this.previewText.text !== text) {
      this.previewText.text = text;
    }
  }

  private getTowerDisplayName(type: string): string {
    switch (type) {
      case 'MachineGun':
        return 'Machine Gun';
      case 'Sniper':
        return 'Sniper';
      case 'Shotgun':
        return 'Shotgun';
      case 'Flame':
        return 'Flame';
      case 'Tesla':
        return 'Tesla';
      case 'Sludge':
        return 'Sludge';
      default:
        return type;
    }
  }

  public setUpgradeCallback(callback: (specialtyId?: string) => void): void {
    this.onUpgradeCallback = callback;
  }

  public setRepairCallback(callback: () => void): void {
    this.onRepairCallback = callback;
  }

  public setSellCallback(callback: () => void): void {
    this.onSellCallback = callback;
  }

  public update(_deltaTime: number): void {
    if (this.selectedTower && this.visible) {
      this.updateInfo();
    }
  }
}
