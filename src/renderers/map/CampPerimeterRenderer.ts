import type { Graphics } from 'pixi.js';
import { CAMP_DETAILS, COLORS } from '../../config/visualConstants';
import { CAMP_FENCE, CAMP_GATE_LANTERNS } from './campLayout';
import { tint } from './GravestoneRenderer';

type Material = 'tin' | 'rust' | 'boards';
type Side = 'top' | 'bottom' | 'left' | 'right';

/** Salvaged materials cycle along each wall so the fence reads as scavenged, not factory-made. */
const MATERIALS: Material[] = ['tin', 'boards', 'rust', 'tin', 'rust', 'boards'];

/**
 * Camp perimeter: a salvaged wall of tin, rusted sheet and timber boards between square
 * posts, barbed wire on the outside, an open double gate with lanterns, and wooden
 * spiked barricades either side of the approach. Lit from the top left like the graveyard.
 */
export class CampPerimeterRenderer {
  private pathGraphics: Graphics;

  constructor(pathGraphics: Graphics) {
    this.pathGraphics = pathGraphics;
  }

  public render(campX: number, campY: number): void {
    const { LEFT, RIGHT, TOP, BOTTOM, THICK, GATE } = CAMP_FENCE;
    this.renderBarricade(campX - 88, campY - GATE - 17, 1);
    this.renderBarricade(campX - 88, campY + GATE + 17, -1);

    // Inner shadows the wall throws down and to the right
    const g = this.pathGraphics;
    g.rect(campX + LEFT + THICK, campY + TOP + THICK, RIGHT - LEFT - THICK * 2, 4).fill({
      color: COLORS.CAMP_SHADOW,
      alpha: 0.22,
    });
    g.rect(campX + LEFT + THICK, campY + TOP + THICK, 3, -GATE - TOP - THICK).fill({
      color: COLORS.CAMP_SHADOW,
      alpha: 0.18,
    });
    g.rect(campX + LEFT + THICK, campY + GATE, 3, BOTTOM - GATE - THICK).fill({
      color: COLORS.CAMP_SHADOW,
      alpha: 0.18,
    });
    // Outer shadow below the bottom wall and right of the right wall
    g.rect(campX + LEFT + 2, campY + BOTTOM, RIGHT - LEFT, 3).fill({
      color: COLORS.CAMP_SHADOW,
      alpha: 0.25,
    });
    g.rect(campX + RIGHT, campY + TOP + 2, 3, BOTTOM - TOP).fill({
      color: COLORS.CAMP_SHADOW,
      alpha: 0.25,
    });

    this.renderWall(campX + LEFT, campY + TOP, RIGHT - LEFT, 'top');
    this.renderWall(campX + LEFT, campY + BOTTOM - THICK, RIGHT - LEFT, 'bottom');
    this.renderWall(campX + RIGHT - THICK, campY + TOP, BOTTOM - TOP, 'right');
    this.renderWall(campX + LEFT, campY + TOP, -GATE - TOP, 'left');
    this.renderWall(campX + LEFT, campY + GATE, BOTTOM - GATE, 'left');

    // Corner and gate posts sit on top of the panels
    for (const [px, py] of [
      [LEFT, TOP],
      [RIGHT - THICK, TOP],
      [LEFT, BOTTOM - THICK],
      [RIGHT - THICK, BOTTOM - THICK],
    ]) {
      this.renderPost(campX + px - 1, campY + py - 1, THICK + 2);
    }

    this.renderGate(campX, campY);
  }

  /** One wall run, split into salvaged panels between posts. */
  private renderWall(x: number, y: number, length: number, side: Side): void {
    const horizontal = side === 'top' || side === 'bottom';
    const thick = CAMP_FENCE.THICK;
    const panels = Math.max(1, Math.round(length / 24));
    const step = length / panels;
    const seed = Math.round(x * 3 + y * 7);

    for (let i = 0; i < panels; i++) {
      const material = MATERIALS[(seed + i) % MATERIALS.length];
      const px = horizontal ? x + i * step : x;
      const py = horizontal ? y : y + i * step;
      const w = horizontal ? step : thick;
      const h = horizontal ? thick : step;
      this.renderPanel(px, py, w, h, material, horizontal);
    }

    this.renderWire(x, y, length, side);

    for (let i = 1; i < panels; i++) {
      const px = horizontal ? x + i * step - 3.5 : x - 1;
      const py = horizontal ? y - 1 : y + i * step - 3.5;
      this.renderPost(px, py, 7);
    }
  }

  private renderPanel(
    x: number,
    y: number,
    w: number,
    h: number,
    material: Material,
    horizontal: boolean
  ): void {
    const g = this.pathGraphics;
    const base =
      material === 'tin'
        ? CAMP_DETAILS.TIN
        : material === 'rust'
          ? CAMP_DETAILS.RUST_SHEET
          : CAMP_DETAILS.BOARD;
    g.rect(x, y, w, h).fill(base);

    // Ribs, rivets or plank seams run along the wall
    const ribs = Math.floor((horizontal ? w : h) / 4);
    for (let i = 1; i < ribs; i++) {
      const t = i / ribs;
      if (horizontal) {
        g.moveTo(x + w * t, y + 0.5).lineTo(x + w * t, y + h - 0.5);
      } else {
        g.moveTo(x + 0.5, y + h * t).lineTo(x + w - 0.5, y + h * t);
      }
    }
    if (material === 'boards') {
      g.stroke({ width: 0.8, color: tint(base, -0.4), alpha: 0.7 });
    } else {
      g.stroke({ width: 0.7, color: tint(base, material === 'tin' ? 0.22 : -0.25), alpha: 0.6 });
    }

    if (material === 'rust') {
      // Rust bloom and streaks
      const cx = x + w * 0.4;
      const cy = y + h * 0.5;
      g.ellipse(cx, cy, Math.min(w, h) * 0.45 + 1, Math.min(w, h) * 0.3 + 1).fill({
        color: CAMP_DETAILS.RUST_BLOOM,
        alpha: 0.5,
      });
    } else if (material === 'tin') {
      // Bullet dents
      g.circle(x + w * 0.65, y + h * 0.4, 0.9).fill({
        color: COLORS.CAMP_FENCE_OUTLINE,
        alpha: 0.8,
      });
    }

    // Lit top/left edge, shaded bottom/right edge
    g.moveTo(x, y + h)
      .lineTo(x, y)
      .lineTo(x + w, y)
      .stroke({ width: 0.8, color: tint(base, 0.35), alpha: 0.8 });
    g.moveTo(x + w, y)
      .lineTo(x + w, y + h)
      .lineTo(x, y + h)
      .stroke({ width: 0.8, color: tint(base, -0.45), alpha: 0.9 });
  }

  /** Square timber post seen from above: lit top-left, dark bottom-right, nail head on top. */
  private renderPost(x: number, y: number, size: number): void {
    const g = this.pathGraphics;
    g.rect(x + 1, y + 1, size, size).fill({ color: COLORS.CAMP_SHADOW, alpha: 0.3 });
    g.rect(x, y, size, size).fill(CAMP_DETAILS.POST);
    g.moveTo(x, y + size)
      .lineTo(x, y)
      .lineTo(x + size, y)
      .stroke({ width: 1, color: tint(CAMP_DETAILS.POST, 0.35) });
    g.moveTo(x + size, y)
      .lineTo(x + size, y + size)
      .lineTo(x, y + size)
      .stroke({ width: 1, color: tint(CAMP_DETAILS.POST, -0.45) });
    // End grain ring
    g.circle(x + size / 2, y + size / 2, size * 0.22).stroke({
      width: 0.6,
      color: tint(CAMP_DETAILS.POST, -0.3),
      alpha: 0.7,
    });
  }

  /** Coil of barbed wire just outside the wall. */
  private renderWire(x: number, y: number, length: number, side: Side): void {
    const g = this.pathGraphics;
    const thick = CAMP_FENCE.THICK;
    const loops = Math.floor(length / 5);
    for (let i = 0; i < loops; i++) {
      const t = (i + 0.5) * (length / loops);
      let cx = x + t;
      let cy = y - 1.5;
      if (side === 'bottom') {
        cy = y + thick + 1.5;
      } else if (side === 'left') {
        cx = x - 1.5;
        cy = y + t;
      } else if (side === 'right') {
        cx = x + thick + 1.5;
        cy = y + t;
      }
      g.ellipse(cx, cy, 2.6, 1.8);
    }
    g.stroke({ width: 0.6, color: COLORS.CAMP_BARBED, alpha: 0.65 });
  }

  /** Cheval-de-frise: crossed sharpened logs on a rail, either side of the approach. */
  private renderBarricade(cx: number, cy: number, dir: 1 | -1): void {
    const g = this.pathGraphics;
    const half = 11;
    g.ellipse(cx + 3, cy + 5, half + 4, 4).fill({ color: COLORS.CAMP_SHADOW, alpha: 0.25 });
    // Rail log
    g.roundRect(cx - half, cy - 1.5, half * 2, 3, 1.5).fill(CAMP_DETAILS.LOG_DARK);
    g.moveTo(cx - half, cy - 1.2)
      .lineTo(cx + half, cy - 1.2)
      .stroke({ width: 0.6, color: tint(CAMP_DETAILS.LOG_DARK, 0.35) });
    // Crossed stakes with pale sharpened tips
    for (let i = 0; i < 3; i++) {
      const sx = cx - half + 3 + i * 8;
      for (const lean of [-1, 1]) {
        const tipX = sx + lean * 5;
        const tipY = cy - 7 * dir;
        const footX = sx - lean * 4;
        const footY = cy + 6 * dir;
        g.moveTo(footX, footY)
          .lineTo(tipX, tipY)
          .stroke({ width: 2, color: CAMP_DETAILS.LOG, cap: 'round' });
        g.moveTo(tipX - lean * 1.5, tipY + 1.8 * dir)
          .lineTo(tipX, tipY)
          .stroke({ width: 1.6, color: CAMP_DETAILS.STAKE_TIP, cap: 'round' });
      }
    }
    g.circle(cx - half + 3, cy, 1).fill(COLORS.CAMP_BARBED);
    g.circle(cx + half - 3, cy, 1).fill(COLORS.CAMP_BARBED);
  }

  private renderGate(campX: number, campY: number): void {
    const g = this.pathGraphics;
    const gate = CAMP_FENCE.GATE;
    const hingeX = campX + CAMP_FENCE.LEFT;

    // Two big gate posts
    this.renderPost(hingeX - 3, campY - gate - 5, 9);
    this.renderPost(hingeX - 3, campY + gate - 4, 9);

    // Hanging lanterns on the outside of each post (flame drawn by the animated layer)
    for (const lantern of CAMP_GATE_LANTERNS) {
      const lx = campX + lantern.x;
      const ly = campY + lantern.y;
      g.moveTo(hingeX - 2, ly - 3)
        .lineTo(lx, ly - 3)
        .stroke({ width: 1, color: COLORS.CAMP_FENCE_OUTLINE });
      g.roundRect(lx - 2.5, ly - 2.5, 5, 6, 1)
        .fill(CAMP_DETAILS.LANTERN_GLASS)
        .stroke({ width: 0.8, color: COLORS.CAMP_FENCE_OUTLINE });
      g.rect(lx - 3, ly - 3.5, 6, 1.5).fill(COLORS.CAMP_FENCE_OUTLINE);
    }

    const leafLen = gate * 0.84;
    this.drawOpenGateLeaf(hingeX, campY - gate, leafLen, 7, 'top');
    this.drawOpenGateLeaf(hingeX, campY + gate, leafLen, 7, 'bottom');
  }

  /**
   * Top-down open gate leaf: a timber-framed tin door lying swung outward along -X,
   * toward the path approach.
   */
  private drawOpenGateLeaf(
    hingeX: number,
    hingeY: number,
    leafLen: number,
    thickness: number,
    side: 'top' | 'bottom'
  ): void {
    const g = this.pathGraphics;
    const splay = side === 'top' ? -3 : 3;
    const inward = side === 'top' ? thickness : -thickness;

    const h0 = { x: hingeX - 2, y: hingeY };
    const h1 = { x: hingeX - 2, y: hingeY + inward };
    const t0 = { x: hingeX - 2 - leafLen, y: hingeY + splay };
    const t1 = { x: hingeX - 2 - leafLen, y: hingeY + inward + splay };
    const quad = (a: typeof h0, b: typeof h0, c: typeof h0, d: typeof h0, dx = 0, dy = 0) =>
      g
        .moveTo(a.x + dx, a.y + dy)
        .lineTo(b.x + dx, b.y + dy)
        .lineTo(c.x + dx, c.y + dy)
        .lineTo(d.x + dx, d.y + dy)
        .closePath();

    quad(h0, t0, t1, h1, 2, 3).fill({ color: COLORS.CAMP_SHADOW, alpha: 0.28 });
    quad(h0, t0, t1, h1).fill(CAMP_DETAILS.TIN);
    g.stroke({ width: 1.4, color: CAMP_DETAILS.POST });

    // Timber Z-brace across the face
    const lerp = (a: typeof h0, b: typeof h0, t: number) => ({
      x: a.x + (b.x - a.x) * t,
      y: a.y + (b.y - a.y) * t,
    });
    for (const t of [0.12, 0.88]) {
      const a = lerp(h0, t0, t);
      const b = lerp(h1, t1, t);
      g.moveTo(a.x, a.y).lineTo(b.x, b.y);
    }
    const za = lerp(h0, t0, 0.12);
    const zb = lerp(h1, t1, 0.88);
    g.moveTo(za.x, za.y).lineTo(zb.x, zb.y);
    g.stroke({ width: 1.6, color: CAMP_DETAILS.BOARD });

    // Lit outer edge
    g.moveTo(h0.x, h0.y)
      .lineTo(t0.x, t0.y)
      .stroke({ width: 0.7, color: tint(CAMP_DETAILS.TIN, 0.4) });
    g.circle(h0.x, h0.y + inward * 0.25, 1.3).fill(COLORS.CAMP_FENCE_OUTLINE);
    g.circle(h0.x, h0.y + inward * 0.75, 1.3).fill(COLORS.CAMP_FENCE_OUTLINE);
  }
}
