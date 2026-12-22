import type { Graphics } from 'pixi.js';
import { GRAVEYARD } from '../../config/visualConstants';
import { createSeededRandom } from '../../utils/seededRandom';
import { INK } from '../map/barrierArt';
import { GRAVEYARD_LANTERNS, GRAVEYARD_PITS } from '../map/GraveyardRenderer';
import { DOOR } from '../map/graveyardSourceArt';
import { type GraveyardStyle, graveyardStyle } from '../map/graveyardStyles';

interface Bank {
  x: number;
  y: number;
  rx: number;
  ry: number;
  /** Drift in px per second. */
  speed: number;
  alpha: number;
  phase: number;
}

const FOG = { BANKS: 13, SPILL: 26, MOTES: 7 } as const;
const DEAD_SKIN = 0x7f9464;

/**
 * Everything that moves in the graveyard, in the graveyard's own space: light breathing in the
 * doorway and the open graves, hands clawing out, gate lanterns, motes and low fog banks.
 */
export class FogRenderer {
  private readonly banks: Bank[] = [];
  private style: GraveyardStyle = graveyardStyle('');
  private time = 0;

  constructor(private readonly g: Graphics) {
    const rand = createSeededRandom(4711);
    for (let i = 0; i < FOG.BANKS; i++) {
      this.banks.push({
        x: rand() * GRAVEYARD.WIDTH,
        y: 30 + (i / FOG.BANKS) * (GRAVEYARD.HEIGHT - 40) + rand() * 14,
        rx: 24 + rand() * 26,
        ry: 7 + rand() * 7,
        speed: 3 + rand() * 5,
        alpha: 0.07 + rand() * 0.06,
        phase: rand() * Math.PI * 2,
      });
    }
  }

  /** Take on a map's colours. */
  public setMap(mapName: string): void {
    this.style = graveyardStyle(mapName);
  }

  public update(deltaTime: number): void {
    const dt = deltaTime * 0.001;
    this.time += dt;
    const right = GRAVEYARD.WIDTH + FOG.SPILL;
    for (const b of this.banks) {
      b.x += b.speed * dt;
      if (b.x > right) {
        b.x = -FOG.SPILL;
      }
    }
  }

  public render(): void {
    this.g.clear();
    this.drawGlow();
    this.drawHands();
    this.drawFog();
    this.drawMotes();
    this.drawLanterns();
  }

  public clear(): void {
    this.g.clear();
    this.time = 0;
  }

  private drawGlow(): void {
    const { glow } = this.style;
    const breath = 0.5 + Math.sin(this.time * 1.7) * 0.3 + Math.sin(this.time * 4.3) * 0.12;
    this.g
      .ellipse(DOOR.x + 2, DOOR.y + 5, 26 + breath * 5, 9 + breath * 2)
      .fill({ color: glow, alpha: 0.12 + breath * 0.08 });
    this.g
      .ellipse(DOOR.x, DOOR.y - 13, 9 + breath * 2, 15 + breath * 2)
      .fill({ color: glow, alpha: 0.1 + breath * 0.14 });
    GRAVEYARD_PITS.forEach((p, i) => {
      const f = 0.5 + Math.sin(this.time * 2.1 + i * 2) * 0.4;
      this.g.ellipse(p.x, p.y + 1, 16, 7.5).fill({ color: glow, alpha: 0.1 + f * 0.12 });
    });
  }

  /** One arm per open grave: reaches up, claws at the edge, slides back. */
  private drawHands(): void {
    GRAVEYARD_PITS.forEach((p, i) => {
      const cycle = (this.time * 0.16 + i * 0.45) % 1;
      const reach = Math.max(0, Math.sin(cycle * Math.PI * 2)) * 17;
      if (reach < 1) {
        return;
      }
      const x = p.x + (i ? 5 : -4);
      const y = p.y + 4;
      const tipX = x + Math.sin(this.time * 2.6 + i) * 2.5;
      const tipY = y - reach;
      const limb = (width: number, color: number): void => {
        this.g.moveTo(x, y).lineTo(tipX, tipY);
        for (const [dx, dy] of [
          [-4.5, -3],
          [-1.6, -6],
          [1.8, -6],
          [4.6, -2.5],
        ]) {
          this.g
            .moveTo(tipX, tipY)
            .lineTo(tipX + dx, tipY + dy + Math.sin(this.time * 7 + dx) * 0.8);
        }
        this.g.stroke({ width, color, cap: 'round' });
      };
      limb(5, INK);
      limb(2.6, DEAD_SKIN);
    });
  }

  private drawFog(): void {
    const { fog } = this.style;
    for (const b of this.banks) {
      // Fade in and out at the edges so a bank never pops
      const edge = Math.min(1, (b.x + FOG.SPILL) / 30, (GRAVEYARD.WIDTH + FOG.SPILL - b.x) / 30);
      const alpha = b.alpha * Math.max(0, edge) * (0.8 + Math.sin(this.time * 0.6 + b.phase) * 0.2);
      const y = b.y + Math.sin(this.time * 0.4 + b.phase) * 3;
      this.g.ellipse(b.x, y, b.rx, b.ry).fill({ color: fog, alpha });
      this.g.ellipse(b.x + b.rx * 0.2, y + 1, b.rx * 0.62, b.ry * 0.62).fill({ color: fog, alpha });
    }
  }

  private drawMotes(): void {
    for (let i = 0; i < FOG.MOTES; i++) {
      const life = (this.time * (0.12 + i * 0.013) + i * 0.29) % 1;
      const from = i < 4 ? { x: DOOR.x, y: DOOR.y - 4 } : GRAVEYARD_PITS[i % 2];
      const x = from.x + Math.sin(this.time * 0.9 + i * 2.4) * (5 + life * 12) + (i - 3) * 2;
      this.g
        .circle(x, from.y - life * 58, 1.7 - life * 0.6)
        .fill({ color: this.style.glow, alpha: Math.sin(life * Math.PI) * 0.85 });
    }
  }

  private drawLanterns(): void {
    GRAVEYARD_LANTERNS.forEach((l, i) => {
      const f =
        0.7 + Math.sin(this.time * 9.1 + i * 1.7) * 0.15 + Math.sin(this.time * 23 + i) * 0.1;
      this.g.circle(l.x, l.y - 9, 13 * f).fill({ color: this.style.glow, alpha: 0.13 });
      this.g
        .poly([
          l.x - 3.6,
          l.y - 5,
          l.x - 2,
          l.y - 10,
          l.x + Math.sin(this.time * 6 + i) * 1.5,
          l.y - 12 - f * 5,
          l.x + 2,
          l.y - 10,
          l.x + 3.6,
          l.y - 5,
        ])
        .fill(this.style.glow);
      this.g.ellipse(l.x, l.y - 7, 1.7, 2.6).fill(0xffffe0);
    });
  }
}
