import type { Graphics } from 'pixi.js';
import { GRAVEYARD_DETAILS } from '../../config/visualConstants';

type MarkerKind = 'cross' | 'headstone' | 'monument';
type HeadstoneShape = 'round' | 'square' | 'gothic';

interface Gravestone {
  x: number;
  y: number;
  type: MarkerKind;
  size: number;
  tilt: number;
  fallen: boolean;
  tone: number;
  variant: number;
}

export interface Pt {
  x: number;
  y: number;
}

// Three tidy columns, three rows above and three below the spawn clearing in the middle.
// Marker type follows a fixed pattern, so the plots read as an old, regimented cemetery that
// has since been disturbed (a couple of fallen and tilted stones), not random scatter.
const COLUMNS = [52, 86, 120];
const ROWS = [272, 304, 336, 446, 478, 510];
const KINDS: MarkerKind[] = ['cross', 'headstone', 'headstone', 'cross', 'monument', 'headstone'];
const STONE_TONES = [0x75736c, 0x666a63, 0x7d776d, 0x5f625e];

function isFallen(row: number, col: number): boolean {
  return (row === 1 && col === 2) || (row === 4 && col === 0);
}

function kindAt(row: number, col: number): MarkerKind {
  return KINDS[(row + col * 2) % KINDS.length];
}

function monumentHeight(size: number): number {
  return size * 1.6;
}

/** Lerp a 0xRRGGBB colour toward white (amount > 0) or black (amount < 0). */
export function tint(color: number, amount: number): number {
  const target = amount > 0 ? 255 : 0;
  const t = Math.abs(amount);
  const ch = (shift: number) => {
    const c = (color >> shift) & 0xff;
    return Math.round(c + (target - c) * t) & 0xff;
  };
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}

/**
 * Points where small flames burn in the graveyard: candles at the foot of each standing
 * monument and the two lanterns on the gate pillars. The fog layer animates their flicker.
 */
export function getGraveyardLightPoints(): Pt[] {
  const lights: Pt[] = [];
  ROWS.forEach((y, row) => {
    COLUMNS.forEach((x, col) => {
      if (kindAt(row, col) !== 'monument' || isFallen(row, col)) {
        return;
      }
      const h = monumentHeight(GRAVEYARD_DETAILS.MONUMENT_SIZE);
      lights.push({ x: x - 9, y: y + h - 4.5 });
      lights.push({ x: x + 9, y: y + h - 2.5 });
    });
  });
  const gateX = GRAVEYARD_DETAILS.X + GRAVEYARD_DETAILS.WIDTH - GRAVEYARD_DETAILS.GATE_WIDTH;
  const lanternY = GRAVEYARD_DETAILS.GATE_Y - 9;
  lights.push({ x: gateX - GRAVEYARD_DETAILS.GATE_PILLAR_WIDTH / 2, y: lanternY });
  lights.push({ x: gateX + GRAVEYARD_DETAILS.GATE_WIDTH + 4, y: lanternY });
  return lights;
}

/**
 * Gravestones in the graveyard: weathered headstones in three shapes, wooden and stone
 * crosses, obelisk monuments with candles, and fallen stones.
 *
 * Each stone is lit from the top left (light edge left, shaded edge right, shadow cast down
 * and right) and carries grime at the base, lichen flecks and the odd chipped corner.
 */
export class GravestoneRenderer {
  private graphics: Graphics;
  private rand: () => number = Math.random;

  constructor(graphics: Graphics) {
    this.graphics = graphics;
  }

  /** @param rand Shared seeded generator so output stays deterministic across sub-renderers. */
  public render(rand: () => number): void {
    this.rand = rand;
    this.renderGravestones();
  }

  private renderGravestones(): void {
    const gravestones: Gravestone[] = [];
    ROWS.forEach((y, row) => {
      COLUMNS.forEach((x, col) => {
        const kind = kindAt(row, col);
        const size =
          kind === 'monument' ? GRAVEYARD_DETAILS.MONUMENT_SIZE : 14 + ((row * 3 + col * 5) % 4);
        gravestones.push({
          x,
          y,
          type: kind,
          size,
          tilt: (this.rand() - 0.5) * 0.26,
          fallen: isFallen(row, col),
          tone: STONE_TONES[(row * 2 + col) % STONE_TONES.length],
          variant: (row + col) % 3,
        });
      });
    });

    for (const stone of gravestones) {
      this.renderPlot(stone);
    }
    for (const stone of gravestones) {
      if (stone.fallen) {
        this.renderFallenStone(stone);
      } else if (stone.type === 'cross') {
        this.renderCross(stone);
      } else if (stone.type === 'headstone') {
        this.renderHeadstone(stone);
      } else {
        this.renderMonument(stone);
      }
    }
  }

  // --------------------------------------------------------------------------
  // Helpers
  // --------------------------------------------------------------------------

  private makeTransform(x: number, y: number, tilt: number) {
    const cos = Math.cos(tilt);
    const sin = Math.sin(tilt);
    return (px: number, py: number): Pt => ({
      x: x + px * cos - py * sin,
      y: y + px * sin + py * cos,
    });
  }

  private poly(pts: Pt[], fill: number, alpha = 1, stroke?: number): void {
    const g = this.graphics;
    g.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) {
      g.lineTo(pts[i].x, pts[i].y);
    }
    g.closePath();
    g.fill({ color: fill, alpha });
    if (stroke !== undefined) {
      g.stroke({ width: 1, color: stroke, alpha: 0.9 });
    }
  }

  /** Soft shadow thrown down and to the right of a marker standing on baseY. */
  private castShadow(x: number, baseY: number, halfW: number, height: number): void {
    const lean = height * 0.45;
    this.poly(
      [
        { x: x - halfW, y: baseY },
        { x: x + halfW, y: baseY },
        { x: x + halfW + lean, y: baseY + height * 0.32 },
        { x: x - halfW + lean, y: baseY + height * 0.32 },
      ],
      GRAVEYARD_DETAILS.SHADOW_COLOR,
      0.28
    );
  }

  /** Pale lichen flecks and a few dark pits of weathering inside a box in local space. */
  private weather(
    t: (px: number, py: number) => Pt,
    left: number,
    right: number,
    top: number,
    bottom: number
  ): void {
    const g = this.graphics;
    for (let i = 0; i < 4; i++) {
      const p = t(left + this.rand() * (right - left), top + this.rand() * (bottom - top));
      const lichen = i % 2 === 0 ? GRAVEYARD_DETAILS.LICHEN_COLOR : GRAVEYARD_DETAILS.MOSS_COLOR;
      g.circle(p.x, p.y, 0.7 + this.rand() * 0.8).fill({ color: lichen, alpha: 0.75 });
    }
    for (let i = 0; i < 2; i++) {
      const p = t(left + this.rand() * (right - left), top + this.rand() * (bottom - top));
      g.circle(p.x, p.y, 0.6).fill({ color: 0x2a2a26, alpha: 0.6 });
    }
  }

  // --------------------------------------------------------------------------
  // Plots
  // --------------------------------------------------------------------------

  /** The mound of earth a marker stands at the head of, edged with tufts and pebbles. */
  private renderPlot(stone: Gravestone): void {
    const g = this.graphics;
    const x = stone.x;
    const baseY =
      stone.type === 'monument'
        ? stone.y + monumentHeight(stone.size) - 8
        : stone.y + stone.size + 2;
    const dirt = GRAVEYARD_DETAILS.DISTURBED_EARTH_COLOR;
    const sunk = stone.fallen ? 0.7 : 0.5;

    g.ellipse(x + 1, baseY + 9, 12, 5.5).fill({ color: 0x0e100c, alpha: 0.35 });
    g.ellipse(x, baseY + 8, 11, 5).fill({ color: dirt, alpha: sunk });
    g.ellipse(x - 2, baseY + 6.5, 7, 2.6).fill({ color: tint(dirt, 0.18), alpha: 0.35 });

    // Grass creeping over the edge of the mound
    for (let i = 0; i < 3; i++) {
      const tx = x - 10 + i * 9 + this.rand() * 3;
      const ty = baseY + 10 + this.rand() * 2;
      this.renderTuft(tx, ty, 0.8);
    }
    // Pebbles
    for (let i = 0; i < 2; i++) {
      g.circle(x - 6 + this.rand() * 12, baseY + 6 + this.rand() * 5, 0.9).fill({
        color: 0x8a8578,
        alpha: 0.7,
      });
    }

    // Small foot marker, with a wilted posy on some graves
    g.rect(x - 2, baseY + 13, 4, 2).fill({ color: tint(stone.tone, -0.1), alpha: 0.8 });
    if (stone.variant === 1 && !stone.fallen) {
      g.moveTo(x + 3, baseY + 6)
        .lineTo(x + 7, baseY + 4)
        .stroke({ width: 1, color: 0x3c4a2a, alpha: 0.9 });
      g.circle(x + 7.5, baseY + 3.8, 1.3).fill({
        color: GRAVEYARD_DETAILS.FLOWER_COLOR,
        alpha: 0.85,
      });
      g.circle(x + 6, baseY + 3.2, 1).fill({ color: GRAVEYARD_DETAILS.FLOWER_COLOR, alpha: 0.7 });
    }
  }

  /** A few blades of rough grass. */
  private renderTuft(x: number, y: number, scale = 1): void {
    const g = this.graphics;
    const color = this.rand() < 0.5 ? 0x3d4a2c : 0x4f5a34;
    for (let b = -1; b <= 1; b++) {
      g.moveTo(x + b * 1.4 * scale, y)
        .lineTo(x + b * 2.6 * scale + (this.rand() - 0.5), y - (3 + this.rand() * 2.5) * scale)
        .stroke({ width: 1, color, alpha: 0.85 });
    }
  }

  // --------------------------------------------------------------------------
  // Markers
  // --------------------------------------------------------------------------

  private renderFallenStone(stone: Gravestone): void {
    const g = this.graphics;
    const { x, y, size } = stone;
    const wooden = stone.type === 'cross';
    const color = wooden ? GRAVEYARD_DETAILS.CROSS_COLOR : stone.tone;
    const w = size * 1.25;
    const h = size * 0.42;
    const top = y + size * 0.2;

    // Empty socket where it stood
    g.ellipse(x - w * 0.35, top - 2, 4, 2).fill({ color: 0x16120c, alpha: 0.8 });
    // Shadow, then the slab lying on its back with its top face lit
    g.ellipse(x + 2, top + h + 1, w * 0.62, h * 0.55).fill({
      color: GRAVEYARD_DETAILS.SHADOW_COLOR,
      alpha: 0.3,
    });
    g.roundRect(x - w / 2, top, w, h, wooden ? 0.5 : 2).fill(tint(color, -0.15));
    g.roundRect(x - w / 2, top, w, h * 0.6, wooden ? 0.5 : 2).fill(color);
    g.rect(x - w / 2 + 1, top + 0.5, w - 2, 1).fill({ color: tint(color, 0.25), alpha: 0.8 });
    // Snapped end
    this.poly(
      [
        { x: x + w / 2 - 3, y: top },
        { x: x + w / 2, y: top + h * 0.4 },
        { x: x + w / 2 - 2, y: top + h },
      ],
      0x1e1a14,
      0.7
    );
    // A broken-off chunk beside it
    g.roundRect(x + w / 2 + 2, top + h * 0.2, 3.5, 2.5, 0.6).fill(tint(color, -0.05));
    if (!wooden) {
      g.circle(x - w * 0.2, top + h * 0.3, 1.1).fill({
        color: GRAVEYARD_DETAILS.LICHEN_COLOR,
        alpha: 0.7,
      });
    }
  }

  private renderCross(stone: Gravestone): void {
    const { x, y, size, tilt } = stone;
    const t = this.makeTransform(x, y, tilt);
    const stoneCross = stone.variant !== 0;
    const color = stoneCross ? stone.tone : GRAVEYARD_DETAILS.CROSS_COLOR;
    const border = stoneCross ? tint(stone.tone, -0.45) : GRAVEYARD_DETAILS.CROSS_BORDER_COLOR;
    const h = size * 1.15;
    const armW = size * 0.72;
    const beam = stoneCross ? size * 0.22 : size * 0.17;
    const armY = h * 0.26;

    this.castShadow(x, y + h, beam, h * 0.8);

    const rect = (l: number, tp: number, r: number, b: number): Pt[] => [
      t(l, tp),
      t(r, tp),
      t(r, b),
      t(l, b),
    ];

    if (stoneCross) {
      // Celtic ring behind the crossing
      const c = t(0, armY + beam / 2);
      this.graphics
        .circle(c.x, c.y, armW * 0.32)
        .stroke({ width: 1.6, color: tint(color, -0.12), alpha: 1 });
      // Stepped plinth
      this.poly(rect(-beam * 1.3, h - 2, beam * 1.3, h + 2), tint(color, -0.08), 1, border);
    }

    this.poly(rect(-beam / 2, 0, beam / 2, h), color, 1, border);
    this.poly(rect(-armW / 2, armY, armW / 2, armY + beam), color, 1, border);

    // Light on the upper-left faces, shade on the right
    this.poly(rect(-beam / 2, 0.5, -beam / 2 + 1, h - 0.5), tint(color, 0.28), 0.8);
    this.poly(rect(-armW / 2 + 0.5, armY, armW / 2 - 0.5, armY + 1), tint(color, 0.28), 0.8);
    this.poly(rect(beam / 2 - 1, armY + beam, beam / 2, h - 0.5), tint(color, -0.3), 0.8);

    if (stoneCross) {
      this.weather(t, -beam / 2, beam / 2, armY, h);
    } else {
      // Wood grain and a nail head where the arms meet
      const a = t(-0.4, h * 0.45);
      const b = t(0.4, h * 0.85);
      this.graphics
        .moveTo(a.x, a.y)
        .lineTo(b.x, b.y)
        .stroke({ width: 1, color: GRAVEYARD_DETAILS.WOOD_GRAIN_COLOR, alpha: 0.7 });
      const n = t(0, armY + beam / 2);
      this.graphics.circle(n.x, n.y, 0.8).fill({ color: GRAVEYARD_DETAILS.RUST_COLOR, alpha: 0.9 });
    }

    // Grime where it meets the earth
    this.poly(rect(-beam / 2, h * 0.82, beam / 2, h), 0x1e1c16, 0.35);
  }

  private renderHeadstone(stone: Gravestone): void {
    const { x, y, size, tilt, tone } = stone;
    const shape: HeadstoneShape = (['round', 'square', 'gothic'] as const)[stone.variant];
    const t = this.makeTransform(x, y, tilt);
    const w = size * 0.86;
    const h = size * 1.05;
    const hw = w / 2;
    const border = tint(tone, -0.45);

    this.castShadow(x, y + h + 2, hw + 1, h);

    // Plinth
    this.poly(
      [t(-hw - 2, h - 1), t(hw + 2, h - 1), t(hw + 2, h + 3), t(-hw - 2, h + 3)],
      tint(tone, -0.12),
      1,
      border
    );
    this.poly(
      [t(-hw - 2, h - 1), t(hw + 2, h - 1), t(hw + 2, h), t(-hw - 2, h)],
      tint(tone, 0.2),
      0.7
    );

    // Outline of the stone face, from bottom left, clockwise
    const outline: Pt[] = [t(-hw, h)];
    if (shape === 'round') {
      const steps = 8;
      outline.push(t(-hw, hw * 0.9));
      for (let i = 0; i <= steps; i++) {
        const a = Math.PI + (i / steps) * Math.PI;
        outline.push(t(Math.cos(a) * hw, hw * 0.9 + Math.sin(a) * hw * 0.9));
      }
    } else if (shape === 'square') {
      outline.push(t(-hw, h * 0.14), t(-hw + 2, h * 0.14), t(-hw + 2, 0));
      outline.push(t(hw - 2, 0), t(hw - 2, h * 0.14), t(hw, h * 0.14));
    } else {
      outline.push(t(-hw, h * 0.38), t(-hw * 0.55, h * 0.1), t(0, -h * 0.06));
      outline.push(t(hw * 0.55, h * 0.1), t(hw, h * 0.38));
    }
    outline.push(t(hw, h));
    this.poly(outline, tone, 1, border);

    // Shaded right side and lit left edge give the slab thickness
    this.poly(
      [t(hw - 2, h * 0.3), t(hw, h * 0.3), t(hw, h), t(hw - 2, h)],
      tint(tone, -0.32),
      0.85
    );
    this.poly(
      [t(-hw + 0.5, h * 0.3), t(-hw + 1.6, h * 0.3), t(-hw + 1.6, h - 0.5), t(-hw + 0.5, h - 0.5)],
      tint(tone, 0.3),
      0.8
    );

    // Engraving: a small cross or a recessed panel, then worn lettering
    const g = this.graphics;
    const engrave = tint(tone, -0.5);
    if (stone.variant === 1) {
      this.poly(
        [t(-hw + 2.5, h * 0.3), t(hw - 3, h * 0.3), t(hw - 3, h * 0.8), t(-hw + 2.5, h * 0.8)],
        tint(tone, -0.12),
        0.8
      );
    } else {
      const c1 = t(0, h * 0.18);
      const c2 = t(0, h * 0.42);
      const c3 = t(-2, h * 0.26);
      const c4 = t(2, h * 0.26);
      g.moveTo(c1.x, c1.y).lineTo(c2.x, c2.y).stroke({ width: 1, color: engrave, alpha: 0.7 });
      g.moveTo(c3.x, c3.y).lineTo(c4.x, c4.y).stroke({ width: 1, color: engrave, alpha: 0.7 });
    }
    for (let i = 0; i < 2; i++) {
      const ly = h * (0.55 + i * 0.13);
      const a = t(-hw * 0.5, ly);
      const b = t(hw * (0.25 + this.rand() * 0.2), ly);
      g.moveTo(a.x, a.y).lineTo(b.x, b.y).stroke({ width: 0.8, color: engrave, alpha: 0.5 });
    }

    // Crack and a chipped corner on some stones
    if (stone.variant !== 1) {
      const c1 = t(hw * 0.2, h * 0.08);
      const c2 = t(-hw * 0.05, h * 0.35);
      const c3 = t(hw * 0.15, h * 0.5);
      g.moveTo(c1.x, c1.y)
        .lineTo(c2.x, c2.y)
        .lineTo(c3.x, c3.y)
        .stroke({ width: 0.8, color: GRAVEYARD_DETAILS.HEADSTONE_CRACK_COLOR, alpha: 0.8 });
    }
    if (shape === 'square') {
      this.poly([t(hw - 2, 0), t(hw - 5, 0), t(hw - 2, 3)], GRAVEYARD_DETAILS.GROUND_COLOR, 1);
    }

    this.weather(t, -hw + 1, hw - 2, h * 0.3, h * 0.95);

    // Damp grime rising from the base
    this.poly([t(-hw, h * 0.78), t(hw, h * 0.78), t(hw, h), t(-hw, h)], 0x1e1c16, 0.3);
    this.poly([t(-hw, h * 0.9), t(hw, h * 0.9), t(hw, h), t(-hw, h)], 0x1e1c16, 0.3);
  }

  /** A tall obelisk on a stepped base, with candles left burning at its foot. */
  private renderMonument(stone: Gravestone): void {
    const { x, y, size, tilt, tone } = stone;
    const t = this.makeTransform(x, y, tilt * 0.3);
    const h = monumentHeight(size);
    const baseW = size * 0.95;
    const shaftBottom = size * 0.36;
    const shaftTop = size * 0.24;
    const capY = size * 0.32;
    const shaftEnd = h - size * 0.36;
    const light = tint(tone, 0.12);
    const border = tint(tone, -0.45);

    this.castShadow(x, y + h, baseW / 2, h * 0.9);

    // Two-step base
    this.poly(
      [t(-baseW / 2, h - 4), t(baseW / 2, h - 4), t(baseW / 2, h), t(-baseW / 2, h)],
      tint(tone, -0.12),
      1,
      border
    );
    this.poly(
      [
        t(-baseW * 0.38, shaftEnd),
        t(baseW * 0.38, shaftEnd),
        t(baseW * 0.38, h - 4),
        t(-baseW * 0.38, h - 4),
      ],
      tone,
      1,
      border
    );
    this.poly(
      [t(-baseW / 2, h - 4), t(baseW / 2, h - 4), t(baseW / 2, h - 3), t(-baseW / 2, h - 3)],
      tint(tone, 0.25),
      0.8
    );

    // Tapered shaft: lit left face, shaded right face
    this.poly(
      [t(-shaftTop, capY), t(0, capY), t(0, shaftEnd), t(-shaftBottom, shaftEnd)],
      light,
      1,
      border
    );
    this.poly(
      [t(0, capY), t(shaftTop, capY), t(shaftBottom, shaftEnd), t(0, shaftEnd)],
      tint(tone, -0.22),
      1,
      border
    );

    // Pyramid cap
    this.poly([t(-shaftTop - 1, capY), t(0, 0), t(0, capY)], tint(tone, 0.25), 1, border);
    this.poly([t(0, 0), t(shaftTop + 1, capY), t(0, capY)], tint(tone, -0.15), 1, border);

    // Carved wreath ring and a dark inscription band
    const ring = t(0, h * 0.42);
    this.graphics
      .circle(ring.x, ring.y, size * 0.13)
      .stroke({ width: 1, color: tint(tone, -0.5), alpha: 0.7 });
    this.poly(
      [
        t(-baseW * 0.28, shaftEnd + 2),
        t(baseW * 0.28, shaftEnd + 2),
        t(baseW * 0.28, shaftEnd + 4),
        t(-baseW * 0.28, shaftEnd + 4),
      ],
      tint(tone, -0.4),
      0.6
    );

    this.weather(t, -shaftBottom + 1, shaftBottom - 1, h * 0.35, h - 2);
    this.poly(
      [t(-baseW / 2, h - 2), t(baseW / 2, h - 2), t(baseW / 2, h), t(-baseW / 2, h)],
      0x1e1c16,
      0.4
    );

    // Candle stubs (their flames flicker in the fog layer)
    const g = this.graphics;
    const candles = [
      { cx: x - 9, cy: y + h - 3, ch: 4 },
      { cx: x + 9, cy: y + h - 1, ch: 3 },
    ];
    for (const c of candles) {
      g.ellipse(c.cx, c.cy + c.ch + 0.5, 2.4, 1).fill({ color: 0xd8d0b8, alpha: 0.5 });
      g.rect(c.cx - 1.2, c.cy, 2.4, c.ch + 0.5).fill(0xe8e0c8);
      g.rect(c.cx + 0.4, c.cy, 0.8, c.ch + 0.5).fill({ color: 0xa89f88, alpha: 0.9 });
    }
  }
}
