import { Container, Graphics, Text } from 'pixi.js';
import { GameConfig } from '../config/gameConfig';
import { UI_COLORS, UI_FONTS } from '../config/uiTheme';
import type { LevelData } from '../managers/LevelManager';
import { TextureGenerator } from '../utils/textureGenerator';
import {
  campaignSummary,
  DIFFICULTY_COLORS,
  describeLevelDetail,
  type LevelProgressInfo,
  levelCardStatus,
  type PathPreview,
} from './levelCardInfo';
import { MetalUI } from './theme/MetalUI';
import { UIComponent } from './UIComponent';

const GRID_COLS = 4;
const GRID_ROWS = 4;
const CARDS_PER_PAGE = GRID_COLS * GRID_ROWS;
const CARD_W = 228;
const CARD_H = 104;
const GAP_X = 14;
const GAP_Y = 10;
const GRID_TOP = 118;
const THUMB_W = 92;
const THUMB_H = 69;

interface CardEntry {
  level: LevelData;
  card: Container;
  locked: boolean;
  setFocus: (on: boolean) => void;
}

export class LevelSelectMenu extends UIComponent {
  private cards: CardEntry[] = [];
  private cardsLayer: Container;
  private sectionLabel: Text;
  private detailName: Text;
  private detailText: Text;
  private pageLabel: Text;
  private prevButton: Container;
  private nextButton: Container;
  private page = 0;
  private focusIndex = -1;
  private lastLevels: LevelData[] = [];
  private lastProgress: LevelProgressInfo | undefined;
  private onLevelSelectCallback: ((levelId: string) => void) | null = null;
  private onBackCallback: (() => void) | null = null;
  private onEditCustomCallback: ((levelId: string) => void) | null = null;
  private onDeleteCustomCallback: ((levelId: string) => void) | null = null;

  constructor() {
    super();

    const { SCREEN_WIDTH: w, SCREEN_HEIGHT: h } = GameConfig;

    this.addChild(MetalUI.createOverlay(w, h, 0.62));

    const headerW = Math.min(720, w - 80);
    const header = MetalUI.createTitleBar(
      headerW,
      52,
      'SELECT DEPLOYMENT',
      'CHOOSE YOUR BATTLEFIELD',
      UI_COLORS.WARNING
    );
    header.position.set((w - headerW) / 2, 22);
    this.addChild(header);

    this.sectionLabel = MetalUI.createMonoText('', 13, UI_COLORS.TEXT_DIM);
    this.sectionLabel.anchor.set(0.5, 0);
    this.sectionLabel.position.set(w / 2, 88);
    this.addChild(this.sectionLabel);

    this.cardsLayer = new Container();
    this.addChild(this.cardsLayer);

    // Briefing strip: name, description and numbers of the hovered / focused level
    const stripW = GRID_COLS * CARD_W + (GRID_COLS - 1) * GAP_X;
    const stripX = (w - stripW) / 2;
    const stripY = GRID_TOP + GRID_ROWS * (CARD_H + GAP_Y) + 2;
    const strip = new Graphics();
    strip
      .rect(0, 0, stripW, 52)
      .fill({ color: UI_COLORS.METAL_DARK, alpha: 0.85 })
      .stroke({ width: 2, color: UI_COLORS.METAL_FRAME });
    strip.rect(0, 0, 6, 52).fill(UI_COLORS.WARNING);
    strip.position.set(stripX, stripY);
    this.addChild(strip);

    this.detailName = MetalUI.createStencilText('', {
      fontSize: 16,
      fill: UI_COLORS.WARNING,
      letterSpacing: 1,
      strokeWidth: 2,
    });
    this.detailName.position.set(stripX + 18, stripY + 6);
    this.addChild(this.detailName);

    this.detailText = MetalUI.createMonoText('', 12, UI_COLORS.TEXT_DIM);
    this.detailText.position.set(stripX + 18, stripY + 30);
    this.addChild(this.detailText);

    const backButton = MetalUI.createMetalButton({
      label: 'BACK',
      variant: 'danger',
      width: 160,
      height: 44,
      fontSize: 16,
      onClick: () => this.onBackClicked(),
    });
    backButton.position.set(stripX, h - 62);
    this.addChild(backButton);

    const keys = MetalUI.createMonoText(
      'ARROWS PICK · ENTER DEPLOY · ESC BACK',
      11,
      UI_COLORS.TEXT_MUTED
    );
    keys.anchor.set(1, 0.5);
    keys.position.set(stripX + stripW, h - 40);
    this.addChild(keys);

    // Paging, shown only when there are more levels than fit on one screen
    this.prevButton = MetalUI.createMetalButton({
      label: '< PREV',
      variant: 'neutral',
      width: 100,
      height: 40,
      fontSize: 14,
      onClick: () => this.goToPage(this.page - 1),
    });
    this.prevButton.position.set(w / 2 - 170, h - 60);
    this.addChild(this.prevButton);

    this.nextButton = MetalUI.createMetalButton({
      label: 'NEXT >',
      variant: 'neutral',
      width: 100,
      height: 40,
      fontSize: 14,
      onClick: () => this.goToPage(this.page + 1),
    });
    this.nextButton.position.set(w / 2 + 70, h - 60);
    this.addChild(this.nextButton);

    this.pageLabel = MetalUI.createMonoText('', 12, UI_COLORS.TEXT_MUTED);
    this.pageLabel.anchor.set(0.5, 0.5);
    this.pageLabel.position.set(w / 2, h - 40);
    this.addChild(this.pageLabel);
  }

  private goToPage(page: number): void {
    this.page = page;
    this.focusIndex = -1;
    this.updateLevels(this.lastLevels, this.lastProgress);
  }

  public updateLevels(levels: LevelData[], progress?: LevelProgressInfo): void {
    this.lastLevels = levels;
    this.lastProgress = progress;
    for (const entry of this.cards) {
      entry.card.destroy({ children: true });
    }
    this.cards = [];
    this.cardsLayer.removeChildren();

    const campaign = levels.filter(l => !l.id.startsWith('custom_'));
    const custom = levels.filter(l => l.id.startsWith('custom_'));

    const summary = campaignSummary(campaign, progress);
    this.sectionLabel.text = `CAMPAIGN   ${summary}${custom.length > 0 ? '   ·   CUSTOM OPS' : ''}`;

    const ordered = [...campaign, ...custom];
    const pageCount = Math.max(1, Math.ceil(ordered.length / CARDS_PER_PAGE));
    this.page = Math.min(Math.max(0, this.page), pageCount - 1);
    const start = this.page * CARDS_PER_PAGE;

    ordered.slice(start, start + CARDS_PER_PAGE).forEach((level, index) => {
      this.createLevelCard(level, index, level.id.startsWith('custom_'), progress);
    });

    const paged = pageCount > 1;
    this.prevButton.visible = paged && this.page > 0;
    this.nextButton.visible = paged && this.page < pageCount - 1;
    this.pageLabel.text = paged ? `PAGE ${this.page + 1} / ${pageCount}` : '';

    // Start on the next level to play, so Enter right away continues the campaign
    const next = this.cards.findIndex(
      e =>
        !e.locked &&
        e.level.totalWaves !== undefined &&
        !e.level.id.startsWith('custom_') &&
        !progress?.isCompleted(e.level.id)
    );
    this.focusIndex = next >= 0 ? next : this.cards.length > 0 ? 0 : -1;
    this.applyFocus();
  }

  private createLevelCard(
    level: LevelData,
    index: number,
    isCustom: boolean,
    progress?: LevelProgressInfo
  ): void {
    const gridWidth = GRID_COLS * CARD_W + (GRID_COLS - 1) * GAP_X;
    const startX = (GameConfig.SCREEN_WIDTH - gridWidth) / 2;
    const col = index % GRID_COLS;
    const row = Math.floor(index / GRID_COLS);

    const locked = progress?.isUnlocked ? !progress.isUnlocked(level.id) : false;
    const accent = isCustom ? UI_COLORS.RANGE : DIFFICULTY_COLORS[level.difficulty];

    const card = new Container();
    card.eventMode = 'static';
    card.cursor = locked ? 'not-allowed' : 'pointer';
    card.position.set(startX + col * (CARD_W + GAP_X), GRID_TOP + row * (CARD_H + GAP_Y));

    const concrete = TextureGenerator.createConcrete(CARD_W, CARD_H);
    concrete.alpha = 0.9;
    card.addChild(concrete);

    const inner = new Graphics();
    inner.rect(8, 6, CARD_W - 14, CARD_H - 12).fill({ color: UI_COLORS.METAL_PANEL, alpha: 0.72 });
    card.addChild(inner);

    const accentBar = new Graphics();
    accentBar.rect(0, 0, 6, CARD_H).fill(locked ? UI_COLORS.METAL_LIGHT : accent);
    card.addChild(accentBar);

    card.addChild(this.drawThumbnail(progress?.pathPreview?.(level), locked));

    const textX = 14 + THUMB_W + 10;
    const textW = CARD_W - textX - 8;
    const title = new Text({
      text: level.name.toUpperCase(),
      style: {
        fontFamily: UI_FONTS.HEADER,
        fontSize: 13,
        fill: locked ? UI_COLORS.TEXT_MUTED : UI_COLORS.WARNING,
        stroke: { color: 0x000000, width: 2 },
        fontWeight: 'bold',
        letterSpacing: 0.5,
        wordWrap: true,
        wordWrapWidth: textW,
        lineHeight: 15,
      },
    });
    title.position.set(textX, 10);
    card.addChild(title);

    const tag = MetalUI.createMonoText(
      isCustom ? 'CUSTOM' : level.difficulty.toUpperCase(),
      10,
      locked ? UI_COLORS.TEXT_MUTED : accent
    );
    tag.position.set(textX, 46);
    card.addChild(tag);

    const waves = MetalUI.createMonoText(
      level.totalWaves === undefined ? 'ENDLESS' : `${level.totalWaves} WAVES`,
      10,
      UI_COLORS.TEXT_DIM
    );
    waves.position.set(textX, 60);
    card.addChild(waves);

    const status = levelCardStatus(level, progress);
    const statusColor =
      status.kind === 'locked'
        ? UI_COLORS.ALERT
        : status.kind === 'new'
          ? UI_COLORS.READY
          : UI_COLORS.WARNING;
    const statusText = MetalUI.createMonoText(
      status.text,
      status.kind === 'stars' ? 15 : 10,
      statusColor
    );
    statusText.position.set(textX, status.kind === 'stars' ? 73 : 77);
    card.addChild(statusText);

    if (locked) {
      card.alpha = 0.6;
    }

    const frame = new Graphics();
    card.addChild(frame);
    MetalUI.addCornerRivets(card, CARD_W, CARD_H, 4, false);

    const setFocus = (on: boolean): void => {
      frame.clear();
      frame
        .rect(0, 0, CARD_W, CARD_H)
        .stroke(
          on
            ? { width: 3, color: locked ? UI_COLORS.TEXT_MUTED : UI_COLORS.WARNING }
            : { width: 2, color: UI_COLORS.METAL_MID }
        );
    };
    setFocus(false);

    const entry: CardEntry = { level, card, locked, setFocus };
    card.on('pointerover', () => {
      this.focusIndex = this.cards.indexOf(entry);
      this.applyFocus();
    });
    card.on('pointerdown', event => {
      event.stopPropagation();
      this.activate(entry);
    });

    if (isCustom) {
      this.addCustomCardButtons(card, level.id);
    }
    this.cardsLayer.addChild(card);
    this.cards.push(entry);
  }

  /** Small map of the road: dark ground, path lines, red spawn and green camp. */
  private drawThumbnail(preview: PathPreview | undefined, locked: boolean): Graphics {
    const g = new Graphics();
    const x0 = 14;
    const y0 = (CARD_H - THUMB_H) / 2;
    g.rect(x0, y0, THUMB_W, THUMB_H)
      .fill(0x1f2418)
      .stroke({ width: 1, color: UI_COLORS.METAL_LIGHT });
    if (!preview || preview.segments.length === 0) {
      return g;
    }
    const scale = Math.min((THUMB_W - 8) / preview.width, (THUMB_H - 8) / preview.height);
    const ox = x0 + (THUMB_W - preview.width * scale) / 2;
    const oy = y0 + (THUMB_H - preview.height * scale) / 2;
    const px = (x: number): number => ox + x * scale;
    const py = (y: number): number => oy + y * scale;
    for (const s of preview.segments) {
      g.moveTo(px(s.a.x), py(s.a.y)).lineTo(px(s.b.x), py(s.b.y));
    }
    g.stroke({
      width: Math.max(3, 50 * scale),
      color: locked ? 0x555555 : 0x8a6a45,
      cap: 'round',
      join: 'round',
    });
    g.circle(px(preview.spawn.x), py(preview.spawn.y), 3.5).fill(0xcc3333);
    g.rect(px(preview.camp.x) - 4, py(preview.camp.y) - 4, 8, 8).fill(0x44bb44);
    return g;
  }

  /** Small EDIT / DEL buttons in the card's bottom-right corner (they stop the click reaching the card). */
  private addCustomCardButtons(card: Container, levelId: string): void {
    const edit = MetalUI.createMetalButton({
      label: 'EDIT',
      variant: 'neutral',
      width: 44,
      height: 20,
      fontSize: 10,
      onClick: () => this.onEditCustomCallback?.(levelId),
    });
    edit.position.set(CARD_W - 98, CARD_H - 26);
    card.addChild(edit);

    const del = MetalUI.createMetalButton({
      label: 'DEL',
      variant: 'danger',
      width: 44,
      height: 20,
      fontSize: 10,
      onClick: () => this.onDeleteCustomCallback?.(levelId),
    });
    del.position.set(CARD_W - 50, CARD_H - 26);
    card.addChild(del);
  }

  private applyFocus(): void {
    this.cards.forEach((entry, i) => {
      entry.setFocus(i === this.focusIndex);
    });
    const focused = this.cards[this.focusIndex];
    if (!focused) {
      this.detailName.text = '';
      this.detailText.text = '';
      return;
    }
    const prevId = focused.level.unlockConditions?.previousLevel;
    const prevName = prevId ? this.lastLevels.find(l => l.id === prevId)?.name : undefined;
    const detail = describeLevelDetail(focused.level, focused.locked, prevName);
    this.detailName.text = detail.title;
    this.detailText.text = detail.body;
  }

  private activate(entry: CardEntry): void {
    if (!entry.locked) {
      this.onLevelSelectCallback?.(entry.level.id);
    }
  }

  /** Keyboard control while the screen is up. Returns true when the key was used. */
  public handleKey(key: string): boolean {
    const count = this.cards.length;
    const move = (delta: number): void => {
      if (count === 0) return;
      const from = Math.max(0, this.focusIndex);
      this.focusIndex = Math.min(count - 1, Math.max(0, from + delta));
      this.applyFocus();
    };
    switch (key) {
      case 'ArrowRight':
        move(1);
        return true;
      case 'ArrowLeft':
        move(-1);
        return true;
      case 'ArrowDown':
        move(GRID_COLS);
        return true;
      case 'ArrowUp':
        move(-GRID_COLS);
        return true;
      case 'Enter':
      case ' ': {
        const entry = this.cards[this.focusIndex];
        if (entry) this.activate(entry);
        return true;
      }
      case 'Escape':
      case 'Backspace':
        this.onBackClicked();
        return true;
      case 'PageDown':
        if (this.nextButton.visible) this.goToPage(this.page + 1);
        return true;
      case 'PageUp':
        if (this.prevButton.visible) this.goToPage(this.page - 1);
        return true;
      default:
        return false;
    }
  }

  public update(_deltaTime: number): void {
    // Level select is static
  }

  private onBackClicked(): void {
    this.onBackCallback?.();
  }

  public setLevelSelectCallback(callback: (levelId: string) => void): void {
    this.onLevelSelectCallback = callback;
  }

  public setBackCallback(callback: () => void): void {
    this.onBackCallback = callback;
  }

  public setEditCustomCallback(callback: (levelId: string) => void): void {
    this.onEditCustomCallback = callback;
  }

  public setDeleteCustomCallback(callback: (levelId: string) => void): void {
    this.onDeleteCustomCallback = callback;
  }
}
