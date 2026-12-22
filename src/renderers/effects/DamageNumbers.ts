import { Container, Text } from 'pixi.js';
import { UI_FONTS } from '../../config/uiTheme';

/** Hits below this don't get a number (machine-gun chip damage would bury the screen). */
export const DAMAGE_NUMBER_MIN = 30;
/** Hits at or above this get the big, bold number. */
const BIG_HIT = 100;
const MAX_NUMBERS = 28;
const LIFE_MS = 800;
const RISE_PX = 24;
const POP_MS = 120;

const TOWER_COLORS: Record<string, number> = {
  MachineGun: 0xffe08a,
  Sniper: 0xffffff,
  Shotgun: 0xffc266,
  Flame: 0xff8a3d,
  Grenade: 0xffb347,
  Tesla: 0x9fdcff,
  Sludge: 0xb6f07a,
};

export interface DamageNumberLook {
  text: string;
  color: number;
  fontSize: number;
}

/** What a hit's number looks like, or null when the hit is too small to show. */
export function damageNumberLook(
  damage: number,
  towerType: string,
  killed: boolean
): DamageNumberLook | null {
  if (!(damage >= DAMAGE_NUMBER_MIN)) {
    return null;
  }
  const big = damage >= BIG_HIT;
  return {
    text: `${Math.round(damage)}${killed && big ? '!' : ''}`,
    color: TOWER_COLORS[towerType] ?? 0xffffff,
    fontSize: big ? 21 : 16,
  };
}

/** Combo call-outs. Breach goes off on nearly every bullet at cracked armor, so it is rationed. */
const COMBO_LOOKS: Record<string, DamageNumberLook & { gapMs: number }> = {
  flare: { text: 'FLARE-UP!', color: 0xff9a3d, fontSize: 19, gapMs: 260 },
  shock: { text: 'SHOCK!', color: 0x9fe4ff, fontSize: 19, gapMs: 200 },
  headshot: { text: 'HEADSHOT!', color: 0xfff1c4, fontSize: 19, gapMs: 0 },
  breach: { text: 'BREACH', color: 0xe8d28a, fontSize: 16, gapMs: 900 },
};

interface Live {
  label: Text;
  age: number;
  life: number;
  x: number;
  y: number;
}

/**
 * Floating damage numbers over big hits: they pop in, drift up and fade, on game time.
 * Labels are pooled and capped, so a busy wave can't flood the screen or the GPU.
 */
export class DamageNumbers {
  private readonly container = new Container();
  private live: Live[] = [];
  private free: Text[] = [];
  private clock = 0;
  private readonly comboShownAt = new Map<string, number>();

  constructor(private readonly parent: Container) {
    this.container.eventMode = 'none';
    parent.addChild(this.container);
  }

  public spawn(x: number, y: number, damage: number, towerType: string, killed: boolean): void {
    const look = damageNumberLook(damage, towerType, killed);
    if (look) {
      this.show(x + (Math.random() - 0.5) * 12, y - 18, look);
    }
  }

  /** "FLARE-UP!" and friends, above where the damage number starts. */
  public spawnCombo(x: number, y: number, kind: string): void {
    const look = COMBO_LOOKS[kind];
    if (
      !look ||
      this.clock - (this.comboShownAt.get(kind) ?? Number.NEGATIVE_INFINITY) < look.gapMs
    ) {
      return;
    }
    this.comboShownAt.set(kind, this.clock);
    this.show(x, y - 38, look);
  }

  /** A boss's shout: big, and up for longer than a number. */
  public spawnShout(x: number, y: number, text: string, color: number): void {
    this.show(x, y - 62, { text, color, fontSize: 26 }, 1700);
  }

  private show(x: number, y: number, look: DamageNumberLook, life = LIFE_MS): void {
    if (this.live.length >= MAX_NUMBERS) {
      const oldest = this.live.shift();
      if (oldest) {
        this.release(oldest.label);
      }
    }
    // Stay above zombies and effects added to the same layer since
    const siblings = this.parent.children;
    if (siblings && siblings[siblings.length - 1] !== this.container) {
      this.parent.addChild(this.container);
    }
    const label = this.take();
    label.text = look.text;
    label.style.fill = look.color;
    label.style.fontSize = look.fontSize;
    label.alpha = 1;
    label.visible = true;
    this.live.push({ label, age: 0, life, x, y });
    this.place(this.live[this.live.length - 1]);
  }

  public update(deltaTime: number): void {
    this.clock += deltaTime;
    for (let i = this.live.length - 1; i >= 0; i--) {
      const n = this.live[i];
      n.age += deltaTime;
      if (n.age >= n.life) {
        this.release(n.label);
        this.live.splice(i, 1);
        continue;
      }
      this.place(n);
    }
  }

  public clear(): void {
    for (const n of this.live) {
      this.release(n.label);
    }
    this.live = [];
  }

  public destroy(): void {
    this.clear();
    this.container.destroy({ children: true });
  }

  private place(n: Live): void {
    const t = n.age / n.life;
    // Ease-out rise, a quick pop in, and a fade over the last third
    const rise = 1 - (1 - t) * (1 - t);
    n.label.position.set(n.x, n.y - rise * RISE_PX);
    const pop = n.age < POP_MS ? 1.4 - 0.4 * (n.age / POP_MS) : 1;
    n.label.scale.set(pop);
    n.label.alpha = t < 0.66 ? 1 : 1 - (t - 0.66) / 0.34;
  }

  private take(): Text {
    const reused = this.free.pop();
    if (reused) {
      return reused;
    }
    const label = new Text({
      text: '',
      style: {
        fontFamily: UI_FONTS.BODY,
        fontWeight: '700',
        fontSize: 16,
        fill: 0xffffff,
        stroke: { color: 0x000000, width: 3 },
      },
    });
    label.anchor.set(0.5);
    this.container.addChild(label);
    return label;
  }

  private release(label: Text): void {
    label.visible = false;
    this.free.push(label);
  }
}
