import { Container, Graphics } from 'pixi.js';
import { BOSSES, type BossId } from '../config/bosses';
import { UI_COLORS } from '../config/uiTheme';
import { UI_DIMENSIONS } from '../config/visualConstants';
import { ZombieRendererFactory } from '../renderers/zombies';
import { MetalUI } from './theme/MetalUI';
import { UIComponent } from './UIComponent';

const WIDTH = UI_DIMENSIONS.PLAY_AREA_WIDTH;
const Y = 92;
const HEIGHT = 128;
const TEXT_X = 292;
const IN_SEC = 0.32;
const HOLD_SEC = 4.6;
const OUT_SEC = 0.4;

/** A still of a named boss, feet at (0, 0), `scale` times its size on the map. */
export function bossPortrait(id: BossId, scale: number): Container {
  const portrait = new Container();
  const inner = new Container();
  const renderer = ZombieRendererFactory.create('Boss', id);
  renderer.render(inner, {
    position: { x: 0, y: 0 },
    health: 100,
    maxHealth: 100,
    speed: 0,
    direction: { x: 1, y: 0 },
    isMoving: false,
    isDamaged: false,
    statusEffects: [],
  });
  inner.scale.set(scale);
  inner.position.set(0, -24 * scale);
  portrait.addChild(inner);
  return portrait;
}

/** The entrance of a named boss: who it is and how to beat it, across the map for a few seconds. */
export class BossCard extends UIComponent {
  private card: Container | null = null;
  private startedAt = 0;

  constructor() {
    super();
    this.eventMode = 'none';
    this.position.set(0, Y);
    this.visible = false;
  }

  public announce(id: BossId): void {
    this.card?.destroy({ children: true });
    const boss = BOSSES[id];
    const card = new Container();
    const band = new Graphics();
    band
      .poly([0, 0, WIDTH - 60, 0, WIDTH - 110, HEIGHT, 0, HEIGHT])
      .fill({ color: UI_COLORS.INK, alpha: 0.88 });
    band
      .poly([WIDTH - 52, 0, WIDTH - 40, 0, WIDTH - 90, HEIGHT, WIDTH - 102, HEIGHT])
      .fill(boss.color);
    band.rect(0, 0, WIDTH - 60, 3).fill(boss.color);
    band.rect(0, HEIGHT - 3, WIDTH - 109, 3).fill(boss.color);
    card.addChild(band);

    const portrait = bossPortrait(id, 2.5);
    portrait.position.set(120, HEIGHT + 14);
    card.addChild(portrait);

    const name = MetalUI.createStencilText(boss.name, { fontSize: 50, fill: boss.color });
    name.position.set(TEXT_X, 8);
    const hint = MetalUI.createText(boss.hint, 22, UI_COLORS.TEXT, '600', WIDTH - TEXT_X - 130);
    hint.position.set(TEXT_X, 66);
    card.addChild(name, hint);

    this.addChild(card);
    this.card = card;
    this.startedAt = performance.now();
    this.visible = true;
    this.applyPose();
  }

  public dismiss(): void {
    this.visible = false;
  }

  /** Wall-clock time, like the wave banner: it finishes even if the game is paused. */
  public update(_deltaTime: number): void {
    if (this.visible) {
      this.applyPose();
    }
  }

  private applyPose(): void {
    const t = (performance.now() - this.startedAt) / 1000;
    if (t >= IN_SEC + HOLD_SEC + OUT_SEC) {
      this.visible = false;
      return;
    }
    const slide = 1 - (1 - Math.min(1, t / IN_SEC)) ** 3;
    this.x = -WIDTH * (1 - slide);
    this.alpha = Math.min(1, (IN_SEC + HOLD_SEC + OUT_SEC - t) / OUT_SEC);
  }
}
