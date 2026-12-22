import { Container, type FederatedPointerEvent, Graphics, type Text } from 'pixi.js';
import { BOSSES } from '../config/bosses';
import { GameConfig } from '../config/gameConfig';
import { LEVEL_THEMES, levelBoss } from '../config/levelThemes';
import { UI_COLORS } from '../config/uiTheme';
import type { LevelData } from '../managers/LevelManager';
import { mapTheme } from '../renderers/map/mapThemes';
import {
  campaignSummary,
  DIFFICULTY_COLORS,
  describeLevelDetail,
  type LevelProgressInfo,
  levelCardStatus,
  type PathPreview,
  wavesText,
} from './levelCardInfo';
import { drawStars, zombieIcon } from './theme/icons';
import { cutRect, type MetalButton, MetalUI } from './theme/MetalUI';
import { UIComponent } from './UIComponent';

const GRID_COLS = 3;
const GRID_ROWS = 4;
const CARDS_PER_PAGE = GRID_COLS * GRID_ROWS;
const CARD_W = 292;
const CARD_H = 132;
const GAP = 12;
const GRID_X = 28;
const GRID_Y = 100;
const THUMB_W = 132;
const SIDE_X = GRID_X + GRID_COLS * (CARD_W + GAP) + 12;
const SIDE_W = GameConfig.SCREEN_WIDTH - SIDE_X - 28;
const SIDE_PAD = 20;

interface CardEntry {
  level: LevelData;
  card: Container;
  locked: boolean;
  setFocus: (on: boolean) => void;
}

/** Every sector as a card with its own map, and a briefing for the one you point at. */
export class LevelSelectMenu extends UIComponent {
  private cards: CardEntry[] = [];
  private readonly cardsLayer = new Container();
  private readonly side = new Container();
  private readonly summary = MetalUI.createText('', 20, UI_COLORS.TEXT_DIM);
  private readonly pageLabel = MetalUI.createText('', 18, UI_COLORS.TEXT_DIM);
  private readonly deployButton: MetalButton;
  private readonly campButton: MetalButton;
  private readonly prevButton: MetalButton;
  private readonly nextButton: MetalButton;
  private page = 0;
  private focusIndex = -1;
  private lastLevels: LevelData[] = [];
  private lastProgress: LevelProgressInfo | undefined;
  private onLevelSelectCallback: ((levelId: string) => void) | null = null;
  private onBackCallback: (() => void) | null = null;
  private onCampCallback: (() => void) | null = null;
  private onEditCustomCallback: ((levelId: string) => void) | null = null;
  private onDeleteCustomCallback: ((levelId: string) => void) | null = null;

  constructor() {
    super();
    const { SCREEN_WIDTH: w, SCREEN_HEIGHT: h } = GameConfig;
    const overlay = new Graphics();
    overlay.rect(0, 0, w, h).fill({ color: UI_COLORS.OVERLAY, alpha: 0.94 });
    overlay.eventMode = 'static';
    this.addChild(overlay);

    const title = MetalUI.createStencilText('SECTORS', { fontSize: 46 });
    title.position.set(GRID_X, 24);
    this.addChild(title);
    this.summary.anchor.set(1, 0);
    this.summary.position.set(SIDE_X - 24, 48);
    this.addChild(this.summary, this.cardsLayer);

    const sideBg = MetalUI.createPanel(SIDE_W, h - GRID_Y - 32, 1);
    this.side.position.set(SIDE_X, GRID_Y);
    this.addChild(sideBg, this.side);
    sideBg.position.set(SIDE_X, GRID_Y);

    this.deployButton = MetalUI.createMetalButton({
      label: 'DEPLOY',
      width: SIDE_W - SIDE_PAD * 2,
      height: 64,
      fontSize: 28,
      onClick: () => this.activate(this.cards[this.focusIndex]),
    });
    this.deployButton.position.set(SIDE_X + SIDE_PAD, h - 32 - SIDE_PAD - 64);
    this.addChild(this.deployButton);

    const small = (label: string, x: number, width: number, onClick: () => void): MetalButton => {
      const button = MetalUI.createMetalButton({
        label,
        variant: 'neutral',
        width,
        height: 44,
        fontSize: 20,
        onClick,
      });
      button.position.set(x, h - 76);
      this.addChild(button);
      return button;
    };
    small('BACK', GRID_X, 130, () => this.onBackCallback?.());
    this.campButton = small('CAMP', GRID_X + 142, 230, () => this.onCampCallback?.());

    // Paging, shown only when there are more levels than fit on one screen
    this.prevButton = small('PREV', SIDE_X - 330, 90, () => this.goToPage(this.page - 1));
    this.nextButton = small('NEXT', SIDE_X - 114, 90, () => this.goToPage(this.page + 1));
    this.pageLabel.anchor.set(0.5);
    this.pageLabel.position.set(SIDE_X - 177, h - 54);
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
    const { cleared, total, stars, maxStars } = campaignSummary(campaign, progress);
    this.summary.text = `${cleared} of ${total} held, ${stars} of ${maxStars} stars`;

    const ordered = [...campaign, ...custom];
    const pageCount = Math.max(1, Math.ceil(ordered.length / CARDS_PER_PAGE));
    this.page = Math.min(Math.max(0, this.page), pageCount - 1);
    const start = this.page * CARDS_PER_PAGE;
    ordered.slice(start, start + CARDS_PER_PAGE).forEach((level, index) => {
      this.createLevelCard(level, index, progress);
    });

    const paged = pageCount > 1;
    this.prevButton.visible = paged && this.page > 0;
    this.nextButton.visible = paged && this.page < pageCount - 1;
    this.pageLabel.text = paged ? `Page ${this.page + 1} of ${pageCount}` : '';

    // Start on the next level to play, so Enter right away continues the campaign
    const next = this.cards.findIndex(
      e =>
        !e.locked &&
        e.level.totalWaves !== undefined &&
        !e.level.id.startsWith('custom_') &&
        !progress?.isCompleted(e.level.id)
    );
    this.focus(next >= 0 ? next : this.cards.length > 0 ? 0 : -1);
  }

  /** Stars waiting to be spent, shown on the camp button. */
  public setStarsFree(free: number): void {
    this.campButton.labelText.text = free > 0 ? `CAMP  (${free} TO SPEND)` : 'CAMP';
    this.campButton.labelText.style.fill = free > 0 ? UI_COLORS.ACCENT : UI_COLORS.TEXT;
  }

  private createLevelCard(level: LevelData, index: number, progress?: LevelProgressInfo): void {
    const isCustom = level.id.startsWith('custom_');
    const locked = progress?.isUnlocked ? !progress.isUnlocked(level.id) : false;
    const card = new Container();
    card.eventMode = 'static';
    card.cursor = locked ? 'default' : 'pointer';
    card.position.set(
      GRID_X + (index % GRID_COLS) * (CARD_W + GAP),
      GRID_Y + Math.floor(index / GRID_COLS) * (CARD_H + GAP)
    );

    const bg = new Graphics();
    card.addChild(bg);
    const thumb = drawMapThumbnail(
      level.map,
      progress?.pathPreview?.(level),
      THUMB_W,
      CARD_H - 20,
      locked
    );
    thumb.position.set(10, 10);
    card.addChild(thumb);

    const x = THUMB_W + 22;
    const name = MetalUI.createText(
      level.name,
      22,
      locked ? UI_COLORS.TEXT_MUTED : UI_COLORS.TEXT,
      '700',
      CARD_W - x - 8
    );
    name.style.lineHeight = 22;
    name.position.set(x, 9);
    const kind = MetalUI.createText(
      isCustom ? 'Your map' : level.difficulty,
      17,
      locked
        ? UI_COLORS.TEXT_MUTED
        : isCustom
          ? UI_COLORS.RANGE
          : DIFFICULTY_COLORS[level.difficulty]
    );
    kind.position.set(x, 57);
    const waves = MetalUI.createText(wavesText(level), 16, UI_COLORS.TEXT_DIM, '400');
    waves.position.set(x, 77);
    card.addChild(name, kind, waves);
    this.addStatus(card, level, x, progress);

    const setFocus = (on: boolean): void => {
      bg.clear()
        .poly(cutRect(0, 0, CARD_W, CARD_H, 10))
        .fill(on ? UI_COLORS.RAISED_HOVER : UI_COLORS.PANEL)
        .stroke({
          width: on ? 3 : 1.5,
          color: on ? (locked ? UI_COLORS.LINE_BRIGHT : UI_COLORS.ACCENT) : UI_COLORS.LINE,
        });
    };
    setFocus(false);

    const entry: CardEntry = { level, card, locked, setFocus };
    card.on('pointerover', () => this.focus(this.cards.indexOf(entry)));
    card.on('pointerdown', (event: FederatedPointerEvent) => {
      event.stopPropagation();
      // A finger can't point first: the first tap opens the briefing, the next one deploys
      const wasFocused = this.cards[this.focusIndex] === entry;
      this.focus(this.cards.indexOf(entry));
      if (event.pointerType !== 'touch' || wasFocused) {
        this.activate(entry);
      }
    });
    if (isCustom) {
      this.addCustomCardButtons(card, level.id, x);
    }
    this.cardsLayer.addChild(card);
    this.cards.push(entry);
  }

  private addStatus(
    card: Container,
    level: LevelData,
    x: number,
    progress?: LevelProgressInfo
  ): void {
    if (level.id.startsWith('custom_')) {
      return; // Edit and delete sit there
    }
    const status = levelCardStatus(level, progress);
    if (status.kind === 'stars') {
      card.addChild(drawStars(new Graphics(), x + 9, 109, status.stars, 3, 9));
      return;
    }
    const color = {
      locked: UI_COLORS.TEXT_MUTED,
      cleared: UI_COLORS.READY,
      best: UI_COLORS.TEXT,
      new: UI_COLORS.ACCENT,
      stars: UI_COLORS.ACCENT,
    }[status.kind];
    const text = MetalUI.createText(status.text, 17, color, '700');
    text.position.set(x, 100);
    card.addChild(text);
  }

  /** Small buttons at the bottom of a custom map's card (they stop the click reaching the card). */
  private addCustomCardButtons(card: Container, levelId: string, x: number): void {
    const add = (
      label: string,
      variant: 'neutral' | 'danger',
      dx: number,
      onClick: () => void
    ): void => {
      const button = MetalUI.createMetalButton({
        label,
        variant,
        width: 60,
        height: 26,
        fontSize: 16,
        onClick,
      });
      button.position.set(x + dx, CARD_H - 34);
      card.addChild(button);
    };
    add('EDIT', 'neutral', 0, () => this.onEditCustomCallback?.(levelId));
    add('DELETE', 'danger', 66, () => this.onDeleteCustomCallback?.(levelId));
  }

  private focus(index: number): void {
    this.focusIndex = index;
    for (const [i, entry] of this.cards.entries()) {
      entry.setFocus(i === index);
    }
    this.fillBriefing(this.cards[index]);
  }

  private fillBriefing(entry: CardEntry | undefined): void {
    for (const child of this.side.removeChildren()) {
      child.destroy({ children: true });
    }
    MetalUI.setEnabled(this.deployButton, entry !== undefined && !entry.locked);
    if (!entry) {
      return;
    }
    const { level, locked } = entry;
    const prevId = level.unlockConditions?.previousLevel;
    const prevName = prevId ? this.lastLevels.find(l => l.id === prevId)?.name : undefined;
    const info = describeLevelDetail(level, locked, prevName);
    const inner = SIDE_W - SIDE_PAD * 2;

    const thumb = drawMapThumbnail(
      level.map,
      this.lastProgress?.pathPreview?.(level),
      inner,
      Math.round(inner * 0.72),
      locked
    );
    thumb.position.set(SIDE_PAD, SIDE_PAD);
    this.side.addChild(thumb);

    let y = SIDE_PAD + Math.round(inner * 0.72) + 14;
    const add = (text: Text, gap: number): void => {
      text.position.set(SIDE_PAD, y);
      this.side.addChild(text);
      y += text.height + gap;
    };
    add(MetalUI.createText(info.title, 30, UI_COLORS.TEXT, '700', inner), 4);
    add(MetalUI.createText(info.description, 18, UI_COLORS.TEXT_DIM, '400', inner), 14);

    info.facts.forEach(([label, value], i) => {
      const x = SIDE_PAD + (i * inner) / 3;
      const labelText = MetalUI.createText(label, 15, UI_COLORS.TEXT_MUTED);
      labelText.position.set(x, y);
      const valueText = MetalUI.createText(value, 24, UI_COLORS.TEXT, '700');
      valueText.position.set(x, y + 16);
      this.side.addChild(labelText, valueText);
    });
    y += 58;

    if (info.advice) {
      const signature = LEVEL_THEMES[level.id]?.signature;
      if (signature && !locked) {
        const face = zombieIcon(signature);
        face.scale.set(face.scale.x * 1.35);
        face.position.set(SIDE_PAD + 18, y + 26);
        this.side.addChild(face);
      }
      const indent = signature && !locked ? 46 : 0;
      const advice = MetalUI.createText(
        info.advice,
        18,
        locked ? UI_COLORS.ALERT : UI_COLORS.ACCENT,
        '600',
        inner - indent
      );
      advice.position.set(SIDE_PAD + indent, y);
      this.side.addChild(advice);
      y += Math.max(advice.height, indent > 0 ? 40 : 0) + 14;
    }
    const boss = locked ? null : levelBoss(level.id);
    if (boss) {
      const face = zombieIcon(boss);
      face.scale.set(face.scale.x * 1.35);
      face.position.set(SIDE_PAD + 18, y + 20);
      const label = MetalUI.createText('BOSS', 15, UI_COLORS.TEXT_MUTED);
      label.position.set(SIDE_PAD + 46, y);
      const name = MetalUI.createText(BOSSES[boss].name, 22, BOSSES[boss].color, '700');
      name.position.set(SIDE_PAD + 46, y + 15);
      this.side.addChild(face, label, name);
    }
  }

  private activate(entry: CardEntry | undefined): void {
    if (entry && !entry.locked) {
      this.onLevelSelectCallback?.(entry.level.id);
    }
  }

  /** Keyboard control while the screen is up. Returns true when the key was used. */
  public handleKey(key: string): boolean {
    const move = (delta: number): void => {
      if (this.cards.length > 0) {
        const from = Math.max(0, this.focusIndex);
        this.focus(Math.min(this.cards.length - 1, Math.max(0, from + delta)));
      }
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
      case ' ':
        this.activate(this.cards[this.focusIndex]);
        return true;
      case 'c':
      case 'C':
        this.onCampCallback?.();
        return true;
      case 'Escape':
      case 'Backspace':
        this.onBackCallback?.();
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
    // Static
  }

  public setLevelSelectCallback(callback: (levelId: string) => void): void {
    this.onLevelSelectCallback = callback;
  }

  public setBackCallback(callback: () => void): void {
    this.onBackCallback = callback;
  }

  public setCampCallback(callback: () => void): void {
    this.onCampCallback = callback;
  }

  public setEditCustomCallback(callback: (levelId: string) => void): void {
    this.onEditCustomCallback = callback;
  }

  public setDeleteCustomCallback(callback: (levelId: string) => void): void {
    this.onDeleteCustomCallback = callback;
  }
}

/** The level's road over its own ground colours, with the gate in red and the camp in green. */
function drawMapThumbnail(
  map: string,
  preview: PathPreview | undefined,
  width: number,
  height: number,
  locked: boolean
): Graphics {
  const theme = mapTheme(map);
  const g = new Graphics();
  g.rect(0, 0, width, height).fill(theme.ground.base);
  if (preview && preview.segments.length > 0) {
    const pad = 8;
    const scale = Math.min((width - pad * 2) / preview.width, (height - pad * 2) / preview.height);
    const ox = (width - preview.width * scale) / 2;
    const oy = (height - preview.height * scale) / 2;
    const px = (x: number): number => ox + x * scale;
    const py = (y: number): number => oy + y * scale;
    const road = Math.max(4, 54 * scale);
    for (const [extra, color] of [
      [3, theme.road.edge],
      [0, theme.road.surface],
    ]) {
      for (const s of preview.segments) {
        g.moveTo(px(s.a.x), py(s.a.y)).lineTo(px(s.b.x), py(s.b.y));
      }
      g.stroke({ width: road + extra, color, cap: 'round', join: 'round' });
    }
    const dot = Math.max(4, width / 34);
    g.circle(px(preview.spawn.x), py(preview.spawn.y), dot).fill(UI_COLORS.ALERT);
    g.circle(px(preview.camp.x), py(preview.camp.y), dot).fill(UI_COLORS.READY);
  }
  if (locked) {
    g.rect(0, 0, width, height).fill({ color: UI_COLORS.INK, alpha: 0.62 });
    const cx = width / 2;
    const cy = height / 2;
    g.roundRect(cx - 12, cy - 3, 24, 19, 3).fill(UI_COLORS.TEXT_MUTED);
    g.moveTo(cx - 7, cy - 3)
      .lineTo(cx - 7, cy - 9)
      .arc(cx, cy - 9, 7, Math.PI, 0)
      .lineTo(cx + 7, cy - 3)
      .stroke({ width: 4, color: UI_COLORS.TEXT_MUTED });
  }
  g.rect(0, 0, width, height).stroke({ width: 1.5, color: UI_COLORS.LINE });
  return g;
}
