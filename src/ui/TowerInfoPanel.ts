import { type Graphics, Rectangle, type Text } from 'pixi.js';
import { TOWER_COMBO_TEXT } from '../config/combos';
import { GameConfig } from '../config/gameConfig';
import { towerInfo } from '../config/towerInfo';
import { applySpecialty, getSpecialties, type TowerSpecialty } from '../config/towerSpecialties';
import { UI_COLORS, UI_LAYOUT } from '../config/uiTheme';
import { UI_DIMENSIONS } from '../config/visualConstants';
import type { EconomyState } from '../managers/EconomyState';
import { TowerManager } from '../managers/TowerManager';
import { type Tower, targetModeLabel } from '../objects/Tower';
import { towerPortrait } from '../renderers/towers/TowerRenderer';
import { type MetalButton, MetalUI } from './theme/MetalUI';
import { pathLine, towerStatRows } from './towerStatRows';
import { UIComponent } from './UIComponent';

const WIDTH = UI_LAYOUT.TOWER_INFO_WIDTH;
const HEIGHT = UI_LAYOUT.TOWER_INFO_HEIGHT;
const PAD = 14;
const INNER = WIDTH - PAD * 2;
const STATS_Y = 78;
const STAT_H = 22;
const GAP = 6;
const HALF = (INNER - GAP) / 2;

/** The selected tower: what it does, what the next level adds, and what you can do with it. */
export class TowerInfoPanel extends UIComponent {
  private selectedTower: Tower | null = null;
  private economyState: EconomyState | null = null;
  private portrait: Graphics | null = null;
  private portraitKey = '';
  private readonly nameText = MetalUI.createText('', 22, UI_COLORS.TEXT, '700');
  private readonly levelText = MetalUI.createText('', 16, UI_COLORS.TEXT_DIM);
  private readonly statTexts: Array<{ label: Text; value: Text; next: Text }> = [];
  private readonly noteText = MetalUI.createText('', 15, UI_COLORS.TEXT_DIM, '600', INNER);
  private readonly aimButton: MetalButton;
  private readonly upgradeButton: MetalButton;
  /** Replace UPGRADE when the next level picks a path. */
  private readonly pathButtons: MetalButton[] = [];
  private readonly sellButton: MetalButton;
  /** While the tower is hurt, REPAIR and a half-width SELL replace SELL. */
  private readonly repairButton: MetalButton;
  private readonly halfSellButton: MetalButton;
  private hoveredPath: 0 | 1 | null = null;
  private onUpgradeCallback: ((specialtyId?: string) => void) | null = null;
  private onSellCallback: (() => void) | null = null;
  private onRepairCallback: (() => void) | null = null;

  constructor(private readonly towerManager: TowerManager = TowerManager.getInstance()) {
    super();
    this.cullableChildren = false;
    this.visible = false;
    // The panel sits over the map, so a press on it must not reach the map (which would
    // deselect the tower and close the panel before its button gets the click)
    this.eventMode = 'static';
    this.hitArea = new Rectangle(0, 0, WIDTH, HEIGHT);
    this.on('pointerdown', event => event.stopPropagation());

    this.addChild(MetalUI.createPanel(WIDTH, HEIGHT));
    this.nameText.position.set(80, 14);
    this.levelText.position.set(80, 41);
    this.addChild(this.nameText, this.levelText);

    for (let i = 0; i < 4; i++) {
      const y = STATS_Y + i * STAT_H;
      const label = MetalUI.createText('', 16, UI_COLORS.TEXT_DIM);
      label.position.set(PAD, y);
      const value = MetalUI.createText('', 18, UI_COLORS.TEXT, '700');
      value.position.set(PAD + 86, y - 1);
      const next = MetalUI.createText('', 18, UI_COLORS.READY, '700');
      next.anchor.set(1, 0);
      next.position.set(WIDTH - PAD, y - 1);
      this.addChild(label, value, next);
      this.statTexts.push({ label, value, next });
    }
    this.noteText.position.set(PAD, 170);
    this.addChild(this.noteText);

    this.aimButton = this.addButton('', 'neutral', PAD, 212, INNER, 30, 17, () => {
      this.selectedTower?.cycleTargetMode();
      this.updateInfo();
    });
    this.upgradeButton = this.addButton('', 'ready', PAD, 248, INNER, 38, 20, () =>
      this.onUpgradeCallback?.()
    );
    for (const index of [0, 1] as const) {
      const button = this.addButton(
        '',
        'ready',
        PAD + index * (HALF + GAP),
        248,
        HALF,
        38,
        15,
        () => this.pickPath(index)
      );
      button.on('pointerover', () => {
        this.hoveredPath = index;
      });
      button.on('pointerout', () => {
        if (this.hoveredPath === index) {
          this.hoveredPath = null;
        }
      });
      this.pathButtons.push(button);
    }
    const sell = (): void => this.onSellCallback?.();
    this.sellButton = this.addButton('', 'danger', PAD, 292, INNER, 28, 17, sell);
    this.repairButton = this.addButton('', 'neutral', PAD, 292, HALF, 28, 16, () =>
      this.onRepairCallback?.()
    );
    this.halfSellButton = this.addButton('', 'danger', PAD + HALF + GAP, 292, HALF, 28, 16, sell);
  }

  private addButton(
    label: string,
    variant: 'ready' | 'neutral' | 'danger',
    x: number,
    y: number,
    width: number,
    height: number,
    fontSize: number,
    onClick: () => void
  ): MetalButton {
    const button = MetalUI.createMetalButton({
      label,
      variant,
      width,
      height,
      fontSize,
      onClick,
    });
    button.position.set(x, y);
    this.addChild(button);
    return button;
  }

  public setEconomyState(economyState: EconomyState): void {
    this.economyState = economyState;
  }

  /**
   * Where the panel sits for a tower at this screen x: inside the play area on the side away
   * from the tower, just above the bottom bar, so it never covers the shop.
   */
  public static placementFor(towerScreenX: number): { x: number; y: number } {
    const margin = 10;
    const playWidth = UI_DIMENSIONS.PLAY_AREA_WIDTH;
    const bottom = UI_DIMENSIONS.HEIGHT - GameConfig.UI_BOTTOM_BAR_HEIGHT;
    return {
      x: towerScreenX > playWidth / 2 ? margin : playWidth - WIDTH - margin,
      y: bottom - HEIGHT - margin,
    };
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

  private updateInfo(): void {
    const tower = this.selectedTower;
    if (!tower) {
      return;
    }
    const type = tower.getType();
    const level = tower.getUpgradeLevel();
    this.updateHeader(tower, type, level);
    this.updateStats(tower, type, level);
    this.updateNote(tower, type);
    this.aimButton.visible = type !== GameConfig.TOWER_TYPES.FLOODLIGHT;
    this.aimButton.labelText.text = `AIM: ${targetModeLabel(tower.getTargetMode())}  (T)`;
    this.updateUpgrade(tower, type, level);
    this.updateSell(tower);
  }

  private updateHeader(tower: Tower, type: string, level: number): void {
    const key = `${type}:${level}`;
    if (key !== this.portraitKey) {
      this.portraitKey = key;
      this.portrait?.destroy({ children: true });
      this.portrait = towerPortrait(type, level, 56);
      this.portrait.position.set(42, 38);
      this.addChild(this.portrait);
    }
    this.nameText.text = towerInfo(type).name.toUpperCase();
    if (tower.isWrecked()) {
      this.levelText.text = 'Wrecked. Repair to use it.';
      this.levelText.style.fill = UI_COLORS.ALERT;
    } else {
      const hurt = tower.getMissingHealth() > 0;
      this.levelText.text = hurt
        ? `Level ${level}, health ${Math.ceil(tower.getHealthPercentage())}%`
        : tower.getBoost() > 0
          ? `Level ${level}, lit: +${Math.round(tower.getBoost() * 100)}% speed`
          : `Level ${level} of ${tower.getMaxUpgradeLevel()}`;
      this.levelText.style.fill = hurt ? UI_COLORS.ALERT : UI_COLORS.TEXT_DIM;
    }
  }

  /** The path the next level would have: the tower's own, or the one under the pointer. */
  private nextPath(tower: Tower): TowerSpecialty | null {
    const paths = getSpecialties(tower.getType());
    const pointed = this.hoveredPath !== null && paths ? paths[this.hoveredPath] : null;
    return tower.getSpecialty() ?? (tower.needsSpecialtyChoice() ? pointed : null);
  }

  private updateStats(tower: Tower, type: string, level: number): void {
    const next = tower.canUpgrade()
      ? applySpecialty(
          {
            damage: this.towerManager.calculateTowerDamage(type, level + 1),
            range: this.towerManager.calculateTowerRange(type, level + 1),
            fireRate: this.towerManager.calculateTowerFireRate(type, level + 1),
          },
          this.nextPath(tower)
        )
      : null;
    const now = {
      damage: tower.getDamage(),
      range: tower.getRange(),
      fireRate: tower.getFireRate(),
    };
    const rows = towerStatRows(type, level, now, next, tower.getSpecialty(), this.nextPath(tower));
    this.statTexts.forEach((texts, i) => {
      const row = rows[i];
      texts.label.text = row?.label ?? '';
      texts.value.text = row?.value ?? '';
      texts.next.text = row?.next ? `> ${row.next}` : '';
    });
  }

  private updateNote(tower: Tower, type: string): void {
    const paths = getSpecialties(type);
    const specialty = tower.getSpecialty();
    if (tower.needsSpecialtyChoice() && paths) {
      this.noteText.text =
        this.hoveredPath === null
          ? 'Level 3 picks a path. Point at one to see it.'
          : pathLine(paths[this.hoveredPath]);
    } else {
      this.noteText.text = specialty ? pathLine(specialty) : (TOWER_COMBO_TEXT[type] ?? '');
    }
  }

  private updateUpgrade(tower: Tower, type: string, level: number): void {
    const cost =
      this.economyState?.getUpgradeCost(tower) ??
      this.towerManager.calculateUpgradeCost(type, level);
    const affordable = (this.economyState?.getMoney() ?? Number.POSITIVE_INFINITY) >= cost;
    const paths = getSpecialties(type);
    const choosing = tower.needsSpecialtyChoice() && paths !== null;
    this.upgradeButton.visible = !choosing;
    this.upgradeButton.labelText.text = tower.canUpgrade() ? `UPGRADE $${cost}` : 'FULLY UPGRADED';
    MetalUI.setEnabled(this.upgradeButton, tower.canUpgrade() && affordable);
    this.pathButtons.forEach((button, i) => {
      button.visible = choosing;
      if (choosing && paths) {
        button.labelText.text = `${paths[i].name}\n$${cost}`;
        button.alpha = affordable ? 1 : 0.5;
      }
    });
  }

  private updateSell(tower: Tower): void {
    const sell = `SELL $${this.economyState?.getSellValue(tower) ?? 0}`;
    this.sellButton.labelText.text = sell;
    this.halfSellButton.labelText.text = sell;
    const repairCost = this.economyState?.getRepairCost(tower) ?? 0;
    const damaged = repairCost > 0;
    this.sellButton.visible = !damaged;
    this.repairButton.visible = damaged;
    this.halfSellButton.visible = damaged;
    if (damaged) {
      this.repairButton.labelText.text = `REPAIR $${repairCost}`;
      MetalUI.setEnabled(this.repairButton, (this.economyState?.getMoney() ?? 0) >= repairCost);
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
