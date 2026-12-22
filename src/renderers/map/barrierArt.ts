import type { Graphics } from 'pixi.js';

/**
 * Fences and walls shared by the graveyard and the survivor camp, in the towers' style: chunky
 * pieces with a dark outline, seen from slightly above. A piece stands on its bottom centre.
 */

export const INK = 0x17180f;
export const LINE = { width: 1.5, color: INK } as const;

/** Lerp a 0xRRGGBB colour toward white (amount > 0) or black (amount < 0). */
export function tint(color: number, amount: number): number {
  const target = amount > 0 ? 255 : 0;
  const t = Math.abs(amount);
  const ch = (shift: number): number => {
    const c = (color >> shift) & 0xff;
    return Math.round(c + (target - c) * t) & 0xff;
  };
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}

/** A fixed "random" number in 0..1 for piece i, so a wall looks the same every time. */
export function wobble(i: number): number {
  const v = Math.sin(i * 12.9898 + 4.1) * 43758.5453;
  return v - Math.floor(v);
}

export type BarrierKind =
  | 'iron'
  | 'stakes'
  | 'rails'
  | 'picket'
  | 'chain'
  | 'glass'
  | 'jersey'
  | 'brick'
  | 'rocks'
  | 'planks'
  | 'tyres'
  | 'sandbags'
  | 'containers'
  | 'hay'
  | 'panel';

interface Barrier {
  /** Width of one piece along a row, and spacing of pieces down a side. */
  step: number;
  sideStep: number;
  sideWidth: number;
  /** See-through fences get rails down their sides instead of stacked blocks. */
  open?: boolean;
  piece(g: Graphics, x: number, y: number, w: number, h: number, i: number, color: number): void;
}

/** Block with a lit top face: the base of every solid wall. */
function block(g: Graphics, x: number, y: number, w: number, h: number, color: number): void {
  g.rect(x - w / 2, y - h, w, h)
    .fill(tint(color, -0.25))
    .stroke(LINE);
  g.rect(x - w / 2 + 0.8, y - h, w - 1.6, Math.min(5, h * 0.35)).fill(tint(color, 0.15));
}

function pole(g: Graphics, x: number, y: number, w: number, h: number, color: number): void {
  g.rect(x - w / 2, y - h, w, h)
    .fill(color)
    .stroke(LINE);
  g.rect(x - w / 2 + 0.8, y - h + 1, w * 0.3, h - 2).fill({ color: 0xffffff, alpha: 0.14 });
}

function stake(g: Graphics, x: number, y: number, w: number, h: number, color: number): void {
  g.poly([
    x - w / 2,
    y,
    x - w / 2,
    y - h + w * 0.7,
    x,
    y - h,
    x + w / 2,
    y - h + w * 0.7,
    x + w / 2,
    y,
  ])
    .fill(color)
    .stroke(LINE);
  g.rect(x - w / 2 + 1, y - h + w * 0.7, w * 0.25, h - w * 0.7 - 1).fill({
    color: 0xffffff,
    alpha: 0.14,
  });
}

const BARRIERS: Record<BarrierKind, Barrier> = {
  iron: {
    step: 11,
    sideStep: 22,
    sideWidth: 5,
    open: true,
    piece(g, x, y, w, h, i, color) {
      g.rect(x - w / 2, y - h * 0.72, w, 2.4).fill(color);
      g.rect(x - w / 2, y - h * 0.25, w, 2.4).fill(color);
      if (i % 5 === 3) {
        return; // a bar rusted away
      }
      const lean = i % 7 === 5 ? 3 : 0;
      g.moveTo(x, y)
        .lineTo(x + lean, y - h)
        .stroke({ width: 3, color: INK });
      g.poly([x + lean - 3, y - h + 1, x + lean, y - h - 5, x + lean + 3, y - h + 1]).fill(INK);
      g.moveTo(x - 0.4, y - 1)
        .lineTo(x + lean - 0.4, y - h)
        .stroke({ width: 1, color: tint(color, 0.35) });
    },
  },
  stakes: {
    step: 8,
    sideStep: 11,
    sideWidth: 8,
    piece(g, x, y, w, h, i, color) {
      stake(g, x, y, w, h * (0.85 + wobble(i) * 0.3), tint(color, (wobble(i + 9) - 0.5) * 0.3));
    },
  },
  rails: {
    step: 24,
    sideStep: 26,
    sideWidth: 6,
    open: true,
    piece(g, x, y, w, h, i, color) {
      const drop = i % 3 === 1 ? 5 : 0;
      for (const [at, d] of [
        [0.8, drop],
        [0.42, 0],
      ]) {
        g.moveTo(x - w / 2, y - h * at)
          .lineTo(x + w / 2, y - h * at + d)
          .stroke({ width: 5, color: INK })
          .moveTo(x - w / 2, y - h * at)
          .lineTo(x + w / 2, y - h * at + d)
          .stroke({ width: 2.8, color });
      }
      pole(g, x - w / 2, y, 6, h, tint(color, -0.15));
    },
  },
  picket: {
    step: 9,
    sideStep: 13,
    sideWidth: 7,
    open: true,
    piece(g, x, y, w, h, i, color) {
      g.rect(x - w / 2, y - h * 0.6, w, 3).fill(tint(color, -0.35));
      if (i % 6 !== 4) {
        stake(g, x, y, w - 2.5, h * (0.92 + wobble(i) * 0.16), tint(color, -wobble(i) * 0.2));
      }
    },
  },
  chain: {
    step: 20,
    sideStep: 26,
    sideWidth: 5,
    open: true,
    piece(g, x, y, w, h, i, color) {
      const l = x - w / 2;
      g.rect(l, y - h, w, h).fill({ color: 0x101312, alpha: 0.3 });
      for (let k = 0; k < 4; k++) {
        g.moveTo(l + (k * w) / 4, y - h)
          .lineTo(l + ((k + 1) * w) / 4, y)
          .moveTo(l + ((k + 1) * w) / 4, y - h)
          .lineTo(l + (k * w) / 4, y);
      }
      g.stroke({ width: 1, color, alpha: 0.75 });
      g.rect(l, y - h - 1, w, 2.4).fill(color);
      pole(g, l, y, 4.5, h + 4, color);
      if (i % 4 === 2) {
        g.rect(l + 5, y - h * 0.75, 11, 8)
          .fill(0xe0b23c)
          .stroke({ width: 1.2, color: INK });
      }
    },
  },
  glass: {
    step: 23,
    sideStep: 26,
    sideWidth: 6,
    open: true,
    piece(g, x, y, w, h, i, color) {
      const l = x - w / 2;
      g.rect(l, y - 5, w, 5)
        .fill(tint(color, -0.25))
        .stroke(LINE);
      if (i % 4 === 2) {
        g.poly([l, y - 5, l, y - h, l + 6, y - h * 0.6, l + 10, y - 9, l + w, y - 8, l + w, y - 5]);
      } else {
        g.rect(l, y - h, w, h - 5);
      }
      g.fill({ color: 0x9fd8d6, alpha: 0.34 }).stroke({ width: 1.2, color: INK });
      g.moveTo(l + 6, y - 7)
        .lineTo(l + 12, y - h * 0.7)
        .stroke({ width: 2, color: 0xffffff, alpha: 0.35 });
      pole(g, l, y, 5, h + 2, color);
    },
  },
  jersey: {
    step: 28,
    sideStep: 19,
    sideWidth: 13,
    piece(g, x, y, w, h, i, color) {
      const c = tint(color, (wobble(i) - 0.5) * 0.14);
      g.poly([x - w / 2, y, x - w / 2 + 2, y - h, x + w / 2 - 2, y - h, x + w / 2, y])
        .fill(tint(c, -0.2))
        .stroke(LINE);
      g.rect(x - w / 2 + 2.5, y - h, w - 5, 4.5).fill(tint(c, 0.2));
      if (w > 18 && i % 2 === 0) {
        for (let k = 0; k < 3; k++) {
          const sx = x - 9 + k * 7;
          g.poly([sx, y - 2, sx + 3.5, y - 2, sx + 6, y - h + 6, sx + 2.5, y - h + 6]).fill(
            0xd8a332
          );
        }
      }
    },
  },
  brick: {
    step: 20,
    sideStep: 13,
    sideWidth: 11,
    piece(g, x, y, w, h, i, color) {
      const low = i % 5 === 3 ? 0.7 : 1;
      const hh = h * low;
      block(g, x, y, w, hh, tint(color, (wobble(i) - 0.5) * 0.12));
      for (let r = 1; y - r * 4.5 > y - hh + 5; r++) {
        g.moveTo(x - w / 2 + 1, y - r * 4.5).lineTo(x + w / 2 - 1, y - r * 4.5);
        for (let bx = r % 2 ? 5 : 9; bx < w - 2; bx += 8) {
          g.moveTo(x - w / 2 + bx, y - r * 4.5).lineTo(x - w / 2 + bx, y - (r - 1) * 4.5);
        }
      }
      g.stroke({ width: 1, color: INK, alpha: 0.4 });
    },
  },
  rocks: {
    step: 17,
    sideStep: 12,
    sideWidth: 14,
    piece(g, x, y, w, h, i, color) {
      const hh = h * (0.75 + wobble(i) * 0.4);
      const c = tint(color, (wobble(i + 5) - 0.5) * 0.24);
      const l = x - w / 2 - 1;
      const r = x + w / 2 + 1;
      g.poly([
        l,
        y,
        l + 1,
        y - hh * 0.6,
        x - w * 0.18,
        y - hh,
        x + w * 0.24,
        y - hh * 0.9,
        r,
        y - hh * 0.5,
        r,
        y,
      ])
        .fill(c)
        .stroke(LINE);
      g.poly([
        l + 2,
        y - hh * 0.6,
        x - w * 0.18,
        y - hh + 1,
        x + w * 0.24,
        y - hh * 0.88,
        x,
        y - hh * 0.6,
      ]).fill(tint(c, 0.22));
    },
  },
  planks: {
    step: 13,
    sideStep: 11,
    sideWidth: 9,
    piece(g, x, y, w, h, i, color) {
      const hh = h * (0.9 + wobble(i) * 0.2);
      if (i % 4 === 2) {
        // A sheet of tin over the gap
        block(g, x, y, w, hh, 0x868d8f);
        for (let k = 1; k < 4; k++) {
          g.moveTo(x - w / 2 + (k * w) / 4, y - hh + 5).lineTo(x - w / 2 + (k * w) / 4, y - 1);
        }
        g.stroke({ width: 1.2, color: 0x4b5254 });
        return;
      }
      for (const s of [-1, 1]) {
        stake(g, x + (s * w) / 4, y, w / 2, hh + s, tint(color, (wobble(i * 2 + s) - 0.5) * 0.3));
      }
      g.rect(x - w / 2, y - hh * 0.55, w, 3).fill(tint(color, -0.45));
    },
  },
  tyres: {
    step: 15,
    sideStep: 11,
    sideWidth: 15,
    piece(g, x, y, w, h, i) {
      const n = Math.max(2, Math.round(h / 7));
      for (let k = 0; k < n; k++) {
        const ty = y - 4 - k * 6;
        const tx = x + (wobble(i * 3 + k) - 0.5) * 2;
        g.roundRect(tx - w / 2, ty - 4, w, 8, 4)
          .fill(k % 2 ? 0x35373a : 0x2a2c2e)
          .stroke(LINE);
        g.rect(tx - w / 2 + 3, ty - 2.5, w - 6, 1.5).fill({ color: 0xffffff, alpha: 0.12 });
      }
      const top = y - 8 - (n - 1) * 6;
      g.ellipse(x, top, w / 2, 3.6)
        .fill(0x44474a)
        .stroke(LINE);
      g.ellipse(x, top, w / 4, 1.8).fill(i % 5 === 1 ? 0xd9642a : 0x121314);
    },
  },
  sandbags: {
    step: 14,
    sideStep: 11,
    sideWidth: 13,
    piece(g, x, y, w, h, i, color) {
      const n = Math.max(2, Math.round(h / 6));
      for (let k = 0; k < n; k++) {
        const bx = x + (k % 2 ? w * 0.22 : -w * 0.04);
        g.roundRect(bx - w / 2 - 0.5, y - 7 - k * 5.4, w + 1, 7.5, 3.6)
          .fill(tint(color, -0.12 + (k / n) * 0.2 + (wobble(i + k) - 0.5) * 0.1))
          .stroke({ width: 1.3, color: INK });
      }
    },
  },
  containers: {
    step: 45,
    sideStep: 38,
    sideWidth: 12,
    piece(g, x, y, w, h, i) {
      const c = [0xa4502f, 0x3f6877, 0xa9873a, 0x58703f][i % 4];
      block(g, x, y, w, h, c);
      for (let k = x - w / 2 + 4; k < x + w / 2 - 2; k += 5) {
        g.moveTo(k, y - h + 6).lineTo(k, y - 2);
      }
      g.stroke({ width: 1.5, color: INK, alpha: 0.35 });
      if (w < 20) {
        // Seen end on: the long roof runs away from the viewer
        g.rect(x - w / 2, y - h - 26, w, 27)
          .fill(tint(c, 0.08))
          .stroke(LINE);
        for (let k = 1; k < 5; k++) {
          g.moveTo(x - w / 2 + 1, y - h - 26 + k * 5.4).lineTo(x + w / 2 - 1, y - h - 26 + k * 5.4);
        }
        g.stroke({ width: 1.2, color: INK, alpha: 0.3 });
      }
    },
  },
  hay: {
    step: 22,
    sideStep: 14,
    sideWidth: 14,
    piece(g, x, y, w, h, i, color) {
      const c = tint(color, (wobble(i) - 0.5) * 0.16);
      block(g, x, y, w, h, c);
      for (let k = 0; k < 4; k++) {
        const sx = x - w / 2 + 2 + wobble(i * 5 + k) * (w - 6);
        const sy = y - 3 - wobble(i * 7 + k) * (h - 9);
        g.moveTo(sx, sy).lineTo(sx + 4, sy - 1);
      }
      g.stroke({ width: 1, color: tint(c, 0.35) });
      if (w > 18) {
        for (const s of [-0.22, 0.22]) {
          g.rect(x + w * s - 0.9, y - h, 1.8, h).fill(0x7c4a26);
        }
      }
    },
  },
  panel: {
    step: 27,
    sideStep: 17,
    sideWidth: 9,
    piece(g, x, y, w, h, i, color) {
      block(g, x, y, w, h, color);
      if (w > 18) {
        g.rect(x - w / 2 + 1, y - 5, w - 2, 3).fill(i % 3 === 1 ? 0xd8a332 : 0x4fa08f);
        g.circle(x - w / 2 + 4, y - h * 0.55, 1.1).fill(INK);
        g.circle(x + w / 2 - 4, y - h * 0.55, 1.1).fill(INK);
      }
    },
  },
};

/** A stretch of fence from x1 to x2 standing on y. */
export function barrierRow(
  g: Graphics,
  kind: BarrierKind,
  x1: number,
  x2: number,
  y: number,
  h: number,
  color: number,
  seed = 0
): void {
  const b = BARRIERS[kind];
  const n = Math.max(1, Math.round((x2 - x1) / b.step));
  const w = (x2 - x1) / n;
  g.rect(x1, y - 1, x2 - x1 + 3, 5).fill({ color: 0x000000, alpha: 0.28 });
  for (let i = 0; i < n; i++) {
    b.piece(g, x1 + (i + 0.5) * w, y, w, h, i + seed, color);
  }
}

/** A side running from y1 down to y2 at x, seen end on. */
export function barrierSide(
  g: Graphics,
  kind: BarrierKind,
  x: number,
  y1: number,
  y2: number,
  h: number,
  color: number,
  seed = 0
): void {
  const b = BARRIERS[kind];
  const n = Math.max(1, Math.round((y2 - y1) / b.sideStep));
  const step = (y2 - y1) / n;
  g.rect(x + b.sideWidth / 2, y1 - 2, 5, y2 - y1 + 3).fill({ color: 0x000000, alpha: 0.25 });
  if (b.open) {
    g.rect(x - 1.8, y1 - h * 0.8, 3.6, y2 - y1 + h * 0.4)
      .fill(tint(color, -0.1))
      .stroke({ width: 1.2, color: INK });
    for (let i = 0; i <= n; i++) {
      pole(g, x, y1 + i * step, b.sideWidth, h, tint(color, (wobble(i + seed) - 0.5) * 0.15));
    }
    return;
  }
  for (let i = 0; i <= n; i++) {
    b.piece(g, x, y1 + i * step, b.sideWidth, h, i + seed, color);
  }
}
