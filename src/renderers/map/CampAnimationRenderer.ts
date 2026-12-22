import type { Graphics } from 'pixi.js';
import { INK } from './barrierArt';
import {
  CAMP_FIRE,
  CAMP_FLAG,
  CAMP_LANTERNS,
  CAMP_NEST,
  CAMP_RADIO,
  CAMP_TOWER,
  type CampLevels,
  type CampStyle,
  campStyle,
  NO_CAMP_LEVELS,
  radioMastHeight,
} from './campLayout';

const SKIN = 0xe3b58a;
const FLAG = 0xe0a32c;
const FLAG_DARK = 0xb97c1c;

interface Look {
  jacket: number;
  hat?: number;
  rifle?: boolean;
  /** Walking phase; standing still when left out. */
  step?: number;
}

/**
 * What moves in the camp, drawn around 0,0 like the camp itself: fire, smoke, lanterns, the flag,
 * the radio light and the people.
 */
export class CampAnimationRenderer {
  private time = 0;
  private style: CampStyle = campStyle('');
  private levels: CampLevels = NO_CAMP_LEVELS;
  private active = false;

  constructor(private readonly g: Graphics) {}

  public setCamp(style: CampStyle, levels: CampLevels): void {
    this.style = style;
    this.levels = levels;
    this.active = true;
  }

  public clear(): void {
    this.g.clear();
    this.active = false;
  }

  public update(deltaTime: number): void {
    if (!this.active) {
      return;
    }
    this.time += deltaTime * 0.001;
    this.g.clear();
    this.drawFlag();
    this.drawPeople();
    this.drawFire();
    this.drawLights();
  }

  /** Irregular flicker around 0.5, so it never looks like a clean pulse. */
  private flicker(seed: number): number {
    const t = this.time;
    return 0.5 + Math.sin(t * 9.1 + seed) * 0.24 + Math.sin(t * 13.7 + seed * 2.3) * 0.18;
  }

  private drawFire(): void {
    const g = this.g;
    const { x, y } = CAMP_FIRE;
    const f = this.flicker(0);
    g.ellipse(x, y + 1, 46 + f * 4, 27 + f * 2).fill({
      color: 0xffa500,
      alpha: 0.07 + f * 0.03,
    });
    g.ellipse(x, y + 1, 27 + f * 3, 15 + f * 2).fill({
      color: 0xffa500,
      alpha: 0.12 + f * 0.05,
    });

    const tongue = (
      ox: number,
      height: number,
      half: number,
      color: number,
      seed: number
    ): void => {
      const h = height * (0.75 + this.flicker(seed) * 0.5);
      const lean = Math.sin(this.time * 6 + seed) * 2;
      const bx = x + ox;
      g.moveTo(bx - half, y + 2)
        .quadraticCurveTo(bx - half + lean * 0.4, y + 2 - h * 0.55, bx + lean, y + 2 - h)
        .quadraticCurveTo(bx + half + lean * 0.4, y + 2 - h * 0.55, bx + half, y + 2)
        .closePath()
        .fill(color);
    };
    tongue(-4, 14, 4.4, 0xe2501c, 0.3);
    tongue(4, 13, 4.4, 0xe2501c, 1.7);
    tongue(0, 20, 5.4, 0xf07a22, 3.1);
    tongue(0, 13, 3.6, 0xffc23c, 3.1);
    tongue(0, 7, 2.2, 0xfff3b0, 4.2);

    for (let i = 0; i < 4; i++) {
      const life = (this.time * (0.6 + i * 0.13) + i * 0.27) % 1;
      g.circle(
        x + Math.sin(this.time * 2 + i * 1.9) * (3 + life * 6),
        y - 10 - life * 26,
        1.2
      ).fill({
        color: 0xffc23c,
        alpha: 1 - life,
      });
    }
    // Smoke from the fire, and from the home's chimney
    for (let i = 0; i < 6; i++) {
      const life = (this.time * 0.2 + i * 0.33) % 1;
      const fromHome = i > 2;
      const sx = (fromHome ? 24 : x) + Math.sin(this.time * 0.8 + i * 2.1) * 3 + life * 12;
      const sy = (fromHome ? -68 : y - 18) - life * 28;
      g.circle(sx, sy, 3 + life * 6).fill({ color: 0xc9c5ba, alpha: 0.2 * (1 - life) });
    }
  }

  private drawLights(): void {
    const g = this.g;
    CAMP_LANTERNS.forEach((l, i) => {
      const f = this.flicker(5 + i * 2);
      const y = l.y - 8;
      g.circle(l.x, y, 13 + f * 3).fill({ color: 0xffb53c, alpha: 0.12 + f * 0.05 });
      g.roundRect(l.x - 3.6, y - 5, 7.2, 9.5, 2)
        .fill(0xffd27a)
        .stroke({ width: 1.5, color: INK });
      g.ellipse(l.x, y, 1.5, 2.4 + f).fill(0xfff6d2);
    });

    if (this.levels.radio > 0) {
      const top = CAMP_RADIO.y - radioMastHeight(this.levels.radio);
      const beat = (this.time * 0.7) % 1;
      g.circle(CAMP_RADIO.x, top, 2.8)
        .fill(beat < 0.5 ? 0xff4a36 : 0x7a221a)
        .stroke({ width: 1.2, color: INK });
      for (let i = 0; i < this.levels.radio; i++) {
        const life = (beat + i / this.levels.radio) % 1;
        g.circle(CAMP_RADIO.x, top, 5 + life * 15).stroke({
          width: 1.6,
          color: 0xffd27a,
          alpha: (1 - life) * 0.6,
        });
      }
    }
  }

  private drawFlag(): void {
    const g = this.g;
    const px = CAMP_FLAG.x + 1.8;
    const top = CAMP_FLAG.y - CAMP_FLAG.height + 4;
    const len = 25;
    const height = 15;
    const n = 6;
    const wave = (u: number): number => Math.sin(this.time * 4 - u * 5) * 2.4 * u + u * u * 2;
    const at = (i: number): number => (i / n) * len;

    const outline: number[] = [];
    for (let i = 0; i <= n; i++) {
      outline.push(px + at(i), top + wave(i / n));
    }
    for (let i = n; i >= 0; i--) {
      outline.push(px + at(i), top + height + wave(i / n) * 0.8);
    }
    g.poly(outline).fill(FLAG).stroke({ width: 1.8, color: INK });
    for (let i = 0; i < n; i++) {
      if (Math.cos(this.time * 4 - (i / n) * 5) < -0.2) {
        const [a, b] = [i / n, (i + 1) / n];
        g.poly([
          px + at(i),
          top + wave(a),
          px + at(i + 1),
          top + wave(b),
          px + at(i + 1),
          top + height + wave(b) * 0.8,
          px + at(i),
          top + height + wave(a) * 0.8,
        ]).fill({ color: FLAG_DARK, alpha: 0.7 });
      }
    }
    // A house on it: this is home
    const cx = px + len * 0.46;
    const cy = top + height * 0.5 + wave(0.46);
    g.poly([
      cx - 6,
      cy,
      cx,
      cy - 5.5,
      cx + 6,
      cy,
      cx + 4,
      cy,
      cx + 4,
      cy + 5,
      cx - 4,
      cy + 5,
      cx - 4,
      cy,
    ]).fill(INK);
  }

  private person(x: number, y: number, look: Look): void {
    const g = this.g;
    const swing = look.step === undefined ? 0 : Math.sin(look.step) * 2.4;
    const bob = look.step === undefined ? 0 : Math.abs(Math.cos(look.step)) * 0.9;
    g.ellipse(x + 1, y + 0.5, 6, 2.2).fill({ color: 0x000000, alpha: 0.3 });
    g.moveTo(x - 1.8, y - 6)
      .lineTo(x - 1.8 + swing, y - 0.5)
      .moveTo(x + 1.8, y - 6)
      .lineTo(x + 1.8 - swing, y - 0.5)
      .stroke({ width: 3.2, color: 0x2e2a22, cap: 'round' });
    g.roundRect(x - 4.4, y - 14.5 - bob, 8.8, 10, 2.8)
      .fill(look.jacket)
      .stroke({ width: 1.4, color: INK });
    if (look.rifle) {
      g.moveTo(x - 7, y - 13 - bob)
        .lineTo(x + 5, y - 7 - bob)
        .stroke({ width: 2.4, color: 0x23262a, cap: 'round' });
    }
    this.head(x, y - 17.5 - bob, look.hat);
  }

  private head(x: number, y: number, hat?: number): void {
    this.g.circle(x, y, 3.8).fill(SKIN).stroke({ width: 1.3, color: INK });
    if (hat !== undefined) {
      this.g
        .moveTo(x - 4.4, y - 0.6)
        .quadraticCurveTo(x - 4, y - 5.4, x, y - 5.4)
        .quadraticCurveTo(x + 4, y - 5.4, x + 4.4, y - 0.6)
        .closePath()
        .fill(hat)
        .stroke({ width: 1.3, color: INK });
    }
  }

  private drawPeople(): void {
    const g = this.g;
    const t = this.time;
    const { cloth } = this.style;

    // Lookout in the tower, pacing the deck behind its rail
    const deck = CAMP_TOWER.y - CAMP_TOWER.lift;
    this.person(CAMP_TOWER.x + Math.sin(t * 0.5) * 4, deck + 1, {
      jacket: 0x5b5a34,
      hat: 0x6f7a3e,
      rifle: true,
    });
    g.rect(CAMP_TOWER.x - 15, deck - 8, 30, 9)
      .fill(0x8d6a42)
      .stroke({ width: 1.8, color: INK });
    g.rect(CAMP_TOWER.x - 14, deck - 7, 28, 2.4).fill(0xb58e5f);

    // Two by the fire
    const sit = (x: number, y: number, jacket: number, sway: number): void => {
      g.roundRect(x - 4.4, y - 9 + sway, 8.8, 9.5, 3)
        .fill(jacket)
        .stroke({ width: 1.4, color: INK });
      this.head(x, y - 12 + sway);
    };
    sit(CAMP_FIRE.x - 20, CAMP_FIRE.y + 1, 0x3f6f9a, Math.sin(t * 2) * 0.4);
    sit(CAMP_FIRE.x + 21, CAMP_FIRE.y + 2, 0x8c4a3a, Math.sin(t * 1.7) * 0.4);

    // Somebody carrying boxes from the stockpile to the door and back
    const lap = (t * 0.09) % 1;
    const out = lap < 0.5;
    const along = out ? lap * 2 : 2 - lap * 2;
    const cx = 20 - along * 26;
    const cy = 13 - along * 17;
    this.person(cx, cy, { jacket: cloth, step: t * 7 });
    if (out) {
      g.rect(cx - 5, cy - 13, 10, 7.5)
        .fill(0xa07a4a)
        .stroke({ width: 1.4, color: INK });
    }

    // Gunner in the nest, sweeping the road
    const { x, y } = CAMP_NEST;
    const aim = Math.PI + Math.sin(t * 0.6) * 0.3;
    this.person(x + 5, y + 5, { jacket: 0x4c5a3a, hat: 0x5b6a44 });
    const gunX = x - 2;
    const gunY = y - 7;
    const barrel = (width: number, color: number): void => {
      g.moveTo(gunX, gunY)
        .lineTo(gunX + Math.cos(aim) * 19, gunY + Math.sin(aim) * 9)
        .stroke({ width, color, cap: 'round' });
    };
    barrel(5.4, INK);
    barrel(2.8, 0x8c9496);
    g.roundRect(gunX - 3, gunY - 3.5, 8, 7, 1.5)
      .fill(0x3d4345)
      .stroke({ width: 1.4, color: INK });
  }
}
