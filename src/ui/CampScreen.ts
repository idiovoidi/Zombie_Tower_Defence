import { Container, Graphics, type Text } from 'pixi.js';
import { GameConfig } from '../config/gameConfig';
import { UI_COLORS } from '../config/uiTheme';
import {
  CAMP_MAX_LEVEL,
  CAMP_UPGRADES,
  type CampUpgrade,
  type CampUpgradeManager,
} from '../managers/CampUpgradeManager';
import { campBuildingArt, drawStars } from './theme/icons';
import { type MetalButton, MetalUI } from './theme/MetalUI';
import { UIComponent } from './UIComponent';

const CARD_W = 228;
const CARD_H = 420;
const GAP = 14;
const CARDS_X =
  (GameConfig.SCREEN_WIDTH - CAMP_UPGRADES.length * CARD_W - (CAMP_UPGRADES.length - 1) * GAP) / 2;
const CARDS_Y = 190;

/** The camp: spend campaign stars on upgrades that last, or hand them all back. */
export class CampScreen extends UIComponent {
  private readonly cards = new Container();
  private readonly starCount: Text;
  private readonly refundButton: MetalButton;
  private onCloseCallback: (() => void) | null = null;

  constructor(private readonly camp: CampUpgradeManager) {
    super();
    const { SCREEN_WIDTH: w, SCREEN_HEIGHT: h } = GameConfig;
    const overlay = new Graphics();
    overlay.rect(0, 0, w, h).fill({ color: UI_COLORS.OVERLAY, alpha: 0.95 });
    overlay.eventMode = 'static';
    overlay.on('pointerdown', event => event.stopPropagation());
    this.addChild(overlay);

    const title = MetalUI.createStencilText('THE CAMP', { fontSize: 54 });
    title.position.set(CARDS_X, 48);
    const intro = MetalUI.createText(
      'Win sectors to earn stars. What you build here helps in every level.',
      21,
      UI_COLORS.TEXT_DIM
    );
    intro.position.set(CARDS_X, 116);
    this.addChild(title, intro);

    const star = drawStars(new Graphics(), 0, 0, 1, 1, 22);
    star.position.set(w - CARDS_X - 78, 82);
    this.starCount = MetalUI.createText('', 44, UI_COLORS.ACCENT, '700');
    this.starCount.anchor.set(1, 0);
    this.starCount.position.set(w - CARDS_X, 56);
    const starLabel = MetalUI.createText('stars to spend', 18, UI_COLORS.TEXT_DIM);
    starLabel.anchor.set(1, 0);
    starLabel.position.set(w - CARDS_X, 116);
    this.addChild(star, this.starCount, starLabel, this.cards);
    this.cards.position.set(CARDS_X, CARDS_Y);

    const back = MetalUI.createMetalButton({
      label: 'BACK',
      variant: 'neutral',
      width: 180,
      height: 52,
      onClick: () => this.close(),
    });
    back.position.set(CARDS_X, h - 110);
    this.refundButton = MetalUI.createMetalButton({
      label: 'TAKE ALL STARS BACK',
      variant: 'neutral',
      width: 260,
      height: 52,
      fontSize: 20,
      onClick: () => this.camp.refundAll(),
    });
    this.refundButton.position.set(w - CARDS_X - 260, h - 110);
    this.addChild(back, this.refundButton);

    this.camp.onChange(() => this.refresh());
    this.visible = false;
  }

  public open(onClose?: () => void): void {
    this.onCloseCallback = onClose ?? null;
    this.visible = true;
    this.refresh();
  }

  public close(): void {
    if (this.visible) {
      this.visible = false;
      const callback = this.onCloseCallback;
      this.onCloseCallback = null;
      callback?.();
    }
  }

  public isOpen(): boolean {
    return this.visible;
  }

  public handleKey(key: string): boolean {
    if (key === 'Escape' || key === 'Backspace') {
      this.close();
      return true;
    }
    const upgrade = /^[1-5]$/.test(key) ? CAMP_UPGRADES[Number(key) - 1] : undefined;
    return upgrade ? this.camp.buy(upgrade.id) : false;
  }

  private refresh(): void {
    if (!this.visible) {
      return;
    }
    this.starCount.text = `${this.camp.getStarsFree()}`;
    MetalUI.setEnabled(this.refundButton, this.camp.getStarsSpent() > 0);
    for (const child of this.cards.removeChildren()) {
      child.destroy({ children: true });
    }
    CAMP_UPGRADES.forEach((upgrade, i) => {
      const card = this.createCard(upgrade);
      card.position.set(i * (CARD_W + GAP), 0);
      this.cards.addChild(card);
    });
  }

  private createCard(upgrade: CampUpgrade): Container {
    const level = this.camp.getLevel(upgrade.id);
    const cost = this.camp.getNextCost(upgrade.id);
    const card = new Container();
    card.addChild(MetalUI.createPanel(CARD_W, CARD_H, 1));

    const scene = new Graphics();
    scene.rect(12, 12, CARD_W - 24, 158).fill(0x2c3322);
    scene.rect(12, 130, CARD_W - 24, 40).fill(0x43392a);
    card.addChild(scene);
    const art = campBuildingArt(upgrade.id, level);
    art.position.set(CARD_W / 2, 104);
    art.scale.set(1.15);
    art.alpha = level === 0 ? 0.6 : 1;
    card.addChild(art);

    const name = MetalUI.createText(upgrade.name, 27, UI_COLORS.TEXT, '700');
    name.position.set(16, 182);
    const pips = new Graphics();
    for (let i = 0; i < CAMP_MAX_LEVEL; i++) {
      pips
        .rect(16 + i * 42, 222, 36, 8)
        .fill(i < level ? UI_COLORS.ACCENT : UI_COLORS.INK)
        .stroke({ width: 1, color: i < level ? 0x7d5216 : UI_COLORS.LINE });
    }
    const each = MetalUI.createText('Each level', 16, UI_COLORS.TEXT_MUTED);
    each.position.set(16, 246);
    const text = MetalUI.createText(upgrade.description, 21, UI_COLORS.TEXT, '600', CARD_W - 32);
    text.position.set(16, 266);
    card.addChild(name, pips, each, text);

    const button = MetalUI.createMetalButton({
      label:
        cost === null
          ? 'FULLY BUILT'
          : `${level === 0 ? 'BUILD' : 'UPGRADE'}: ${cost} STAR${cost === 1 ? '' : 'S'}`,
      variant: this.camp.canBuy(upgrade.id) ? 'ready' : 'neutral',
      width: CARD_W - 32,
      height: 50,
      fontSize: 20,
      onClick: () => this.camp.buy(upgrade.id),
    });
    button.position.set(16, CARD_H - 66);
    MetalUI.setEnabled(button, this.camp.canBuy(upgrade.id));
    card.addChild(button);
    return card;
  }

  public update(_deltaTime: number): void {
    // Event driven
  }
}
