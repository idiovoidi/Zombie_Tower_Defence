import type { Graphics } from 'pixi.js';
import { CAMP_DETAILS, COLORS } from '../../config/visualConstants';
import {
  CAMP_FIRE,
  CAMP_FLAG_BASE,
  CAMP_FLAG_HEIGHT,
  CAMP_GATE_LANTERNS,
  CAMP_RADIO_LIGHT,
  CAMP_TOWER,
  campBulbs,
} from './campLayout';

/**
 * Animated camp elements: campfire flames, firelight, embers and smoke, flickering gate
 * lanterns and string lights, the waving flag, the radio mast blink and the survivors.
 */
export class CampAnimationRenderer {
  private container: Graphics;
  private time = 0;
  private cx = 0;
  private cy = 0;

  constructor(container: Graphics) {
    this.container = container;
  }

  /** @param time Accumulated camp animation time in seconds. */
  public render(campX: number, campY: number, time: number): void {
    this.time = time;
    this.cx = campX;
    this.cy = campY;
    this.container.clear();
    this.renderFirelight();
    this.renderSmoke();
    this.renderFire();
    this.renderLights();
    this.renderFlag();
    this.renderSurvivors();
  }

  /** Irregular flicker built from three sines so it never looks like a clean pulse. */
  private flicker(seed: number): number {
    const t = this.time;
    return (
      0.5 +
      Math.sin(t * 9.1 + seed) * 0.22 +
      Math.sin(t * 13.7 + seed * 2.3) * 0.16 +
      Math.sin(t * 4.3 + seed * 0.7) * 0.12
    );
  }

  private renderFirelight(): void {
    const a = this.container;
    const fx = this.cx + CAMP_FIRE.x;
    const fy = this.cy + CAMP_FIRE.y;
    const f = this.flicker(0);
    // Warm pool of light on the yard, strongest in the middle
    a.ellipse(fx, fy + 1, 34 + f * 3, 20 + f * 2).fill({
      color: COLORS.FIRE_OUTER,
      alpha: 0.05 + f * 0.02,
    });
    a.ellipse(fx, fy + 1, 22 + f * 2, 13 + f).fill({
      color: COLORS.FIRE_MIDDLE,
      alpha: 0.07 + f * 0.03,
    });
  }

  private renderFire(): void {
    const a = this.container;
    const fx = this.cx + CAMP_FIRE.x;
    const fy = this.cy + CAMP_FIRE.y;
    const f = this.flicker(1);

    // Glowing coals
    a.ellipse(fx, fy + 0.5, 6.5, 3).fill({ color: COLORS.FIRE_OUTER, alpha: 0.75 + f * 0.2 });

    // Three tongues of flame that lean and stretch on their own timing
    const tongues: Array<[number, number, number]> = [
      [-2.6, 7, 0.3],
      [2.4, 6, 1.7],
      [0, 9, 3.1],
    ];
    for (const [ox, height, seed] of tongues) {
      const s = this.flicker(seed);
      const h = height * (0.75 + s * 0.5);
      const lean = Math.sin(this.time * 6 + seed) * 1.6;
      const bx = fx + ox;
      const by = fy + 1;
      a.moveTo(bx - 2.8, by)
        .quadraticCurveTo(bx - 2.2 + lean * 0.4, by - h * 0.55, bx + lean, by - h)
        .quadraticCurveTo(bx + 2.2 + lean * 0.4, by - h * 0.55, bx + 2.8, by)
        .closePath()
        .fill({ color: COLORS.FIRE_OUTER, alpha: 0.9 });
      a.moveTo(bx - 1.6, by)
        .quadraticCurveTo(bx - 1.2 + lean * 0.3, by - h * 0.4, bx + lean * 0.7, by - h * 0.7)
        .quadraticCurveTo(bx + 1.2 + lean * 0.3, by - h * 0.4, bx + 1.6, by)
        .closePath()
        .fill({ color: COLORS.FIRE_MIDDLE, alpha: 0.95 });
    }
    a.ellipse(fx, fy - 0.5, 2.2, 1.6).fill({ color: COLORS.FIRE_INNER, alpha: 0.95 });
    a.ellipse(fx, fy, 1.2, 0.8).fill({ color: COLORS.FIRE_CORE, alpha: 1 });

    // Embers drifting up and sideways
    for (let i = 0; i < 4; i++) {
      const life = (this.time * (0.7 + i * 0.13) + i * 0.27) % 1;
      const ex = fx + Math.sin(this.time * 2 + i * 1.9) * (2 + life * 5);
      const ey = fy - 4 - life * 20;
      a.circle(ex, ey, 0.7).fill({ color: COLORS.FIRE_INNER, alpha: (1 - life) * 0.9 });
    }
  }

  private renderSmoke(): void {
    const a = this.container;
    const fx = this.cx + CAMP_FIRE.x;
    const fy = this.cy + CAMP_FIRE.y;
    for (let i = 0; i < 4; i++) {
      const life = (this.time * 0.22 + i * 0.25) % 1;
      const sx = fx + Math.sin(this.time * 0.8 + i * 2.1) * 3 + life * 10;
      const sy = fy - 10 - life * 26;
      a.circle(sx, sy, 2.5 + life * 5).fill({
        color: COLORS.CAMP_ASH,
        alpha: 0.18 * (1 - life),
      });
    }
  }

  private renderLights(): void {
    const a = this.container;
    // Festoon bulbs: each one wavers a little on its own
    campBulbs().forEach((b, i) => {
      const glow = 0.16 + this.flicker(i * 1.3) * 0.08;
      a.circle(this.cx + b.x, this.cy + b.y, 4.5).fill({
        color: COLORS.CAMP_LIGHT_BULB,
        alpha: glow,
      });
      a.circle(this.cx + b.x, this.cy + b.y, 1.2).fill({ color: COLORS.FIRE_CORE, alpha: 0.9 });
    });

    // Gate lanterns
    CAMP_GATE_LANTERNS.forEach((l, i) => {
      const f = this.flicker(5 + i * 2);
      const lx = this.cx + l.x;
      const ly = this.cy + l.y;
      a.circle(lx, ly + 0.5, 7 + f * 2).fill({ color: COLORS.FIRE_MIDDLE, alpha: 0.1 + f * 0.05 });
      a.ellipse(lx, ly + 0.5, 1.2, 1.8).fill({ color: COLORS.FIRE_INNER, alpha: 0.75 + f * 0.25 });
    });

    // Radio mast warning light: slow blink
    const on = Math.sin(this.time * 2.2) > 0.2;
    if (on) {
      const rx = this.cx + CAMP_RADIO_LIGHT.x;
      const ry = this.cy + CAMP_RADIO_LIGHT.y;
      a.circle(rx, ry, 4).fill({ color: COLORS.CAMP_RADIO_LIGHT, alpha: 0.25 });
      a.circle(rx, ry, 1.6).fill(COLORS.CAMP_RADIO_LIGHT);
    }
  }

  private renderFlag(): void {
    const a = this.container;
    const px = this.cx + CAMP_FLAG_BASE.x;
    const top = this.cy + CAMP_FLAG_BASE.y - CAMP_FLAG_HEIGHT + 1;
    const len = 14;
    const h = 8;
    const segments = 6;
    const wave = (u: number) => Math.sin(this.time * 4 - u * 5) * 1.3 * u;

    // Cloth as a strip of quads so it ripples along its length
    const topEdge: Array<[number, number]> = [];
    const botEdge: Array<[number, number]> = [];
    for (let i = 0; i <= segments; i++) {
      const u = i / segments;
      const x = px + u * len;
      const droop = u * u * 1.5;
      topEdge.push([x, top + wave(u) + droop]);
      botEdge.push([x, top + h + wave(u) * 0.8 + droop]);
    }
    for (let i = 0; i < segments; i++) {
      const lit = Math.cos(this.time * 4 - (i / segments) * 5) * 0.5 + 0.5;
      const color = lit > 0.5 ? CAMP_DETAILS.FLAG : 0x356a32;
      a.moveTo(topEdge[i][0], topEdge[i][1])
        .lineTo(topEdge[i + 1][0], topEdge[i + 1][1])
        .lineTo(botEdge[i + 1][0], botEdge[i + 1][1])
        .lineTo(botEdge[i][0], botEdge[i][1])
        .closePath()
        .fill(color);
    }
    // Pale band through the middle
    a.moveTo(topEdge[0][0], (topEdge[0][1] + botEdge[0][1]) / 2 - 1);
    for (let i = 1; i <= segments; i++) {
      a.lineTo(topEdge[i][0], (topEdge[i][1] + botEdge[i][1]) / 2 - 1);
    }
    a.stroke({ width: 1.8, color: CAMP_DETAILS.FLAG_STRIPE, alpha: 0.9 });
  }

  private renderSurvivors(): void {
    const a = this.container;
    const t = this.time;
    const breathe = Math.sin(t * 2) * 0.3;
    const look = Math.sin(t * 0.7) * 1.2;

    const person = (
      x: number,
      y: number,
      body: number,
      opts?: { rifle?: boolean; armband?: boolean; hat?: number }
    ) => {
      const X = this.cx + x;
      const Y = this.cy + y;
      a.ellipse(X + 1.5, Y + 9.5, 3.8, 1.6).fill({ color: COLORS.CAMP_SHADOW, alpha: 0.3 });
      a.rect(X - 2.3, Y + 6, 1.9, 4).fill(COLORS.CAMP_BOOTS);
      a.rect(X + 0.4, Y + 6, 1.9, 4).fill(COLORS.CAMP_BOOTS);
      a.roundRect(X - 3, Y + 0.5, 6, 6.5, 1.5).fill(body);
      a.rect(X - 3, Y + 0.5, 1.2, 6).fill({ color: 0xffffff, alpha: 0.12 });
      a.circle(X, Y - 1.5, 2.6).fill(COLORS.SURVIVOR_SKIN);
      if (opts?.hat !== undefined) {
        a.ellipse(X, Y - 2.8, 2.9, 1.6).fill(opts.hat);
      }
      if (opts?.rifle) {
        a.moveTo(X + 2.5, Y + 6)
          .lineTo(X + 3.5, Y - 4)
          .stroke({ width: 1, color: COLORS.SURVIVOR_RIFLE });
      }
      if (opts?.armband) {
        a.rect(X - 3, Y + 2.5, 1.8, 1.6).fill(COLORS.SURVIVOR_ARMBAND);
      }
    };

    // Lookout on the watchtower deck, scanning toward the gate
    person(
      CAMP_TOWER.x - 2 + look * 0.6,
      CAMP_TOWER.baseY - CAMP_TOWER.lift - 12 + breathe * 0.2,
      COLORS.SURVIVOR_BROWN_CLOTHES,
      { rifle: true, hat: CAMP_DETAILS.AMMO_BOX }
    );

    // Two sitting on the logs by the fire, one warming their hands
    const sit = (x: number, y: number, body: number, sway: number) => {
      const X = this.cx + x;
      const Y = this.cy + y;
      a.ellipse(X + 1, Y + 5, 4, 1.6).fill({ color: COLORS.CAMP_SHADOW, alpha: 0.25 });
      a.roundRect(X - 3, Y - 0.5 + sway, 6, 5.5, 1.5).fill(body);
      a.circle(X, Y - 2.5 + sway, 2.6).fill(COLORS.SURVIVOR_SKIN);
    };
    sit(CAMP_FIRE.x - 18, CAMP_FIRE.y - 6, COLORS.SURVIVOR_BLUE_CLOTHES, breathe * 0.4);
    sit(CAMP_FIRE.x + 19, CAMP_FIRE.y - 1, COLORS.SURVIVOR_GRAY_CLOTHES, Math.sin(t * 1.7) * 0.3);

    // Gunner in the sandbag nest
    person(46 + look * 0.3, 30 + breathe * 0.2, COLORS.SURVIVOR_BROWN_CLOTHES, {
      hat: CAMP_DETAILS.AMMO_BOX,
    });

    // Quartermaster at the supply heap, bending to the crates
    const bend = Math.abs(Math.sin(t * 1.6)) * 1.5;
    person(28, -32 + bend, COLORS.SURVIVOR_GRAY_CLOTHES);

    // Medic outside the medical tent
    person(-24, 34 + breathe * 0.15, COLORS.SURVIVOR_WHITE_CLOTHES, { armband: true });
  }
}
