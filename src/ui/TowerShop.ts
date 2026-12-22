import { Container, Graphics, type Text } from 'pixi.js';
import { sludgePoolStats } from '../config/balanceConstants';
import { TOWER_COMBO_TEXT } from '../config/combos';
import { floodlightStats } from '../config/floodlight';
import { GameConfig } from '../config/gameConfig';
import { getHotkeyForTowerType } from '../config/hotkeyConfig';
import type { TowerStats } from '../config/towerConstants';
import { TOWER_ORDER, towerInfo } from '../config/towerInfo';
import { UI_COLORS } from '../config/uiTheme';
import { TowerManager } from '../managers/TowerManager';
import { towerPortrait } from '../renderers/towers/TowerRenderer';
import { towerArt } from '../renderers/towers/towerArt';
import { gearIcon, speakerIcon, zombieIcon } from './theme/icons';
import { cutRect, MetalUI } from './theme/MetalUI';
import { UIComponent } from './UIComponent';

const WIDTH = GameConfig.UI_SHOP_WIDTH;
const PAD = 8;
const ROW_W = WIDTH - PAD * 2;
const ROW_H = 52;
const ROW_GAP = 4;
const ROWS_Y = 60;
const CARD_Y = ROWS_Y + TOWER_ORDER.length * (ROW_H + ROW_GAP) + 4;
const CARD_H = 142;
/** Where the call-in buttons go (AbilityBar is added by the UI setup). */
export const CALL_INS_Y = CARD_Y + CARD_H + 8;

interface TowerRow extends Container {
  paint: () => void;
  costText: Text;
  hovered: boolean;
  affordable: boolean;
}

/** The bits of the sound manager the header button needs. */
export interface SoundToggle {
  isMuted(): boolean;
  toggleMute(): boolean;
  onMuteChange(listener: (muted: boolean) => void): void;
}

/** What the card under the towers says while no tower is being looked at. */
export interface ShopBriefing {
  levelName: string;
  /** "NORMAL, 12 WAVES" */
  levelLine: string;
  threat: string;
  signature: string;
}

/** The three numbers on a tower's card. */
function cardCells(type: string, stats: TowerStats): Array<[string, string]> {
  const reach: [string, string] = ['REACH', `${stats.range}`];
  if (type === GameConfig.TOWER_TYPES.SLUDGE) {
    const slow = Math.round(sludgePoolStats(1).slow * 100);
    return [['SLOWS', `${slow}%`], reach, ['DAMAGE', `${stats.damage}/s`]];
  }
  if (type === GameConfig.TOWER_TYPES.FLOODLIGHT) {
    const light = floodlightStats(1, null);
    return [['BOOST', `+${Math.round(light.boost * 100)}%`], reach, ['BOOSTS TO', `${light.aura}`]];
  }
  return [['DAMAGE', `${stats.damage}`], reach, ['SHOTS', `${stats.fireRate}/s`]];
}

/** The column right of the map: level name, the towers and a card about the hovered one. */
export class TowerShop extends UIComponent {
  private readonly rows = new Map<string, TowerRow>();
  private readonly card = new Container();
  private readonly levelName = MetalUI.createText('', 21, UI_COLORS.TEXT, '700');
  private readonly levelLine = MetalUI.createText('', 14, UI_COLORS.TEXT_DIM);
  private selectedTowerType: string | null = null;
  private onTowerSelectCallback: ((type: string) => void) | null = null;
  private money = Number.POSITIVE_INFINITY;
  private briefing: ShopBriefing | null = null;
  private cardShows = '';

  constructor(
    private readonly towerManager: TowerManager = TowerManager.getInstance(),
    private readonly sound: SoundToggle | null = null,
    private readonly onSettings: (() => void) | null = null
  ) {
    super();
    this.cullableChildren = false;
    this.addChild(MetalUI.createSidePlate(WIDTH, GameConfig.SCREEN_HEIGHT));
    this.createHeader();
    TOWER_ORDER.forEach((type, i) => {
      const row = this.createRow(type);
      row.position.set(PAD, ROWS_Y + i * (ROW_H + ROW_GAP));
      this.rows.set(type, row);
      this.addChild(row);
    });
    this.card.position.set(PAD, CARD_Y);
    this.addChild(this.card);
    this.refreshCard();
  }

  private createHeader(): void {
    this.levelName.position.set(PAD + 4, 8);
    this.levelLine.position.set(PAD + 4, 33);
    this.addChild(this.levelName, this.levelLine);

    let x = WIDTH - PAD - 32;
    if (this.onSettings) {
      const settings = MetalUI.createIconButton(32, gearIcon(), this.onSettings);
      settings.label = 'settings-button';
      settings.position.set(x, 13);
      this.addChild(settings);
      x -= 38;
    }
    if (this.sound) {
      const sound = this.sound;
      const button = MetalUI.createIconButton(32, speakerIcon(!sound.isMuted()), () => {
        sound.toggleMute();
      });
      button.label = 'sound-button';
      button.position.set(x, 13);
      this.addChild(button);
      sound.onMuteChange(muted =>
        button.setIcon(speakerIcon(!muted, muted ? UI_COLORS.TEXT_MUTED : UI_COLORS.TEXT))
      );
    }
  }

  private createRow(type: string): TowerRow {
    const { name, role } = towerInfo(type);
    const color = towerArt(type).color;
    const row = new Container() as TowerRow;
    row.eventMode = 'static';
    row.cursor = 'pointer';
    row.hovered = false;
    row.affordable = true;

    const bg = new Graphics();
    row.addChild(bg);
    const portrait = towerPortrait(type, 1, 45);
    portrait.position.set(33, 25);
    row.addChild(portrait);

    const nameText = MetalUI.createText(name.toUpperCase(), 19, UI_COLORS.TEXT, '700');
    nameText.position.set(66, 5);
    const roleText = MetalUI.createText(role, 14, UI_COLORS.TEXT_DIM, '400');
    roleText.position.set(66, 28);
    row.costText = MetalUI.createText('', 21, UI_COLORS.ACCENT, '700');
    row.costText.anchor.set(1, 0);
    row.costText.position.set(ROW_W - 10, 4);
    const key = MetalUI.createText(getHotkeyForTowerType(type) ?? '', 14, UI_COLORS.TEXT_MUTED);
    key.anchor.set(1, 0);
    key.position.set(ROW_W - 10, 29);
    row.addChild(nameText, roleText, row.costText, key);

    row.paint = () => {
      const selected = this.selectedTowerType === type;
      bg.clear()
        .poly(cutRect(0, 0, ROW_W, ROW_H, 8))
        .fill(selected ? 0x4a3a1c : row.hovered ? UI_COLORS.RAISED_HOVER : UI_COLORS.RAISED)
        .stroke({
          width: selected ? 2.5 : 1.5,
          color: selected ? UI_COLORS.ACCENT : row.hovered ? UI_COLORS.LINE_BRIGHT : UI_COLORS.LINE,
        });
      bg.rect(1, 11, 3, ROW_H - 20).fill(color);
      row.alpha = row.affordable || selected ? 1 : 0.5;
      row.costText.style.fill = row.affordable ? UI_COLORS.ACCENT : UI_COLORS.ALERT;
    };
    row.costText.text = `$${this.towerManager.getTowerCost(type)}`;
    row.paint();

    row.on('pointerover', () => {
      row.hovered = true;
      row.paint();
      this.refreshCard();
    });
    row.on('pointerout', () => {
      row.hovered = false;
      row.paint();
      this.refreshCard();
    });
    row.on('pointerdown', event => {
      event.stopPropagation();
      if (row.affordable) {
        this.selectTower(type);
      }
    });
    return row;
  }

  /** Level name on top, and what to look out for while no tower is being looked at. */
  public setBriefing(briefing: ShopBriefing): void {
    this.briefing = briefing;
    this.levelName.text = briefing.levelName.toUpperCase();
    // Long names (custom maps) shrink to fit beside the buttons
    const room = WIDTH - PAD * 2 - 82;
    this.levelName.scale.set(1);
    this.levelName.scale.set(Math.min(1, room / Math.max(1, this.levelName.width)));
    this.levelLine.text = briefing.levelLine;
    this.cardShows = '';
    this.refreshCard();
  }

  private refreshCard(): void {
    let type = this.selectedTowerType;
    for (const [rowType, row] of this.rows) {
      if (row.hovered) {
        type = rowType;
      }
    }
    const key = type ? `${type}:${this.towerManager.getTowerCost(type)}` : 'briefing';
    if (key === this.cardShows) {
      return;
    }
    this.cardShows = key;
    for (const child of this.card.removeChildren()) {
      child.destroy({ children: true });
    }
    const bg = new Graphics();
    bg.poly(cutRect(0, 0, ROW_W, CARD_H, 10))
      .fill(UI_COLORS.INK)
      .stroke({ width: 1.5, color: UI_COLORS.LINE });
    this.card.addChild(bg);
    if (type) {
      this.fillTowerCard(type);
    } else if (this.briefing) {
      this.fillBriefingCard(this.briefing);
    }
  }

  private fillTowerCard(type: string): void {
    const stats = this.towerManager.getTowerStats(type);
    if (!stats) {
      return;
    }
    cardCells(type, stats).forEach(([label, value], i) => {
      const x = 12 + i * 78;
      const labelText = MetalUI.createText(label, 13, UI_COLORS.TEXT_MUTED);
      labelText.position.set(x, 9);
      const valueText = MetalUI.createText(value, 24, UI_COLORS.TEXT, '700');
      valueText.position.set(x, 23);
      this.card.addChild(labelText, valueText);
    });
    const line = new Graphics();
    line.rect(12, 60, ROW_W - 24, 1).fill(UI_COLORS.LINE);
    this.card.addChild(line);
    const head = MetalUI.createText('WORKS WITH', 13, UI_COLORS.ACCENT, '700');
    head.position.set(12, 69);
    const combo = MetalUI.createText(
      TOWER_COMBO_TEXT[type] ?? '',
      17,
      UI_COLORS.TEXT,
      '600',
      ROW_W - 24
    );
    combo.position.set(12, 86);
    this.card.addChild(head, combo);
  }

  private fillBriefingCard(briefing: ShopBriefing): void {
    const head = MetalUI.createText('WATCH OUT FOR', 13, UI_COLORS.ALERT, '700');
    head.position.set(12, 10);
    const face = zombieIcon(briefing.signature);
    face.position.set(ROW_W - 28, 28);
    const text = MetalUI.createText(briefing.threat, 18, UI_COLORS.TEXT, '600', ROW_W - 64);
    text.position.set(12, 29);
    this.card.addChild(head, face, text);
  }

  public setTowerSelectCallback(callback: (type: string) => void): void {
    this.onTowerSelectCallback = callback;
  }

  public getSelectedTowerType(): string | null {
    return this.selectedTowerType;
  }

  public clearSelection(): void {
    const type = this.selectedTowerType;
    if (type) {
      this.selectedTowerType = null;
      this.rows.get(type)?.paint();
      this.refreshCard();
    }
  }

  /** Pick a tower to build (a click here or its number key). */
  public selectTower(type: string): void {
    this.clearSelection();
    const row = this.rows.get(type);
    if (row) {
      this.selectedTowerType = type;
      row.paint();
      this.refreshCard();
      this.onTowerSelectCallback?.(type);
    }
  }

  public update(_deltaTime: number): void {
    // Event driven
  }

  /** Prices move with every tower built or sold and with the camp's workshop. */
  public refreshCosts(): void {
    for (const [type, row] of this.rows) {
      const cost = this.towerManager.getTowerCost(type);
      const block = this.towerManager.getBuildBlock(type);
      row.costText.text = block ?? `$${cost}`;
      row.affordable = !block && this.money >= cost;
      row.cursor = row.affordable ? 'pointer' : 'not-allowed';
      row.paint();
    }
    this.refreshCard();
  }

  public updateAffordability(currentMoney: number): void {
    if (this.money !== currentMoney) {
      this.money = currentMoney;
      this.refreshCosts();
    }
  }
}
