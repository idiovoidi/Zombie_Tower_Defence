import type { Graphics } from 'pixi.js';
import type { PropKind } from './mapThemes';

/**
 * Things lying around the battlefield, each about 20-45 px, standing on (x, y).
 * Purely for looks: towers can be built over them.
 */

const INK = 0x1c1a15;
const LINE = { width: 1.2, color: INK, alpha: 0.75 } as const;

type Draw = (g: Graphics, x: number, y: number, rand: () => number) => void;

function shadow(g: Graphics, x: number, y: number, rx: number, ry: number): void {
  g.ellipse(x + 2, y + 1, rx, ry).fill({ color: 0x000000, alpha: 0.28 });
}

function pick<T>(rand: () => number, items: readonly T[]): T {
  return items[Math.floor(rand() * items.length) % items.length];
}

const PROPS: Record<PropKind, Draw> = {
  car(g, x, y, rand) {
    const body = pick(rand, [0x7a3a2c, 0x3f5a66, 0x8a8372, 0x5b6238, 0x6a5a78]);
    const flip = rand() > 0.5 ? 1 : -1;
    const p = (dx: number, dy: number): [number, number] => [x + dx * flip, y + dy];
    shadow(g, x, y, 30, 7);
    g.poly(
      [
        p(-27, -4),
        p(-27, -12),
        p(-15, -14),
        p(-8, -23),
        p(9, -23),
        p(16, -14),
        p(27, -11),
        p(27, -4),
      ].flat()
    )
      .fill(body)
      .stroke(LINE);
    g.poly([p(-12, -14), p(-7, -21), p(-1, -21), p(-1, -14)].flat()).fill(0x23282a);
    g.poly([p(1, -14), p(1, -21), p(8, -21), p(13, -14)].flat()).fill(0x23282a);
    g.poly([p(-27, -9), p(-14, -11), p(-16, -5), p(-27, -5)].flat()).fill({
      color: 0x7a4526,
      alpha: 0.7,
    });
    for (const dx of [-16, 17]) {
      g.circle(x + dx * flip, y - 3, 5.5).fill(0x1b1b18);
      g.circle(x + dx * flip, y - 3, 2.2).fill(0x6e6e68);
    }
  },
  barrels(g, x, y, rand) {
    const color = pick(rand, [0xa8492c, 0x5c6f3a, 0x3f6072, 0xb08a34]);
    shadow(g, x, y, 17, 5);
    for (const [dx, dy] of [
      [7, -3],
      [-7, 0],
    ]) {
      g.roundRect(x + dx - 6.5, y + dy - 18, 13, 18, 3)
        .fill(color)
        .stroke(LINE);
      g.rect(x + dx - 6, y + dy - 13, 12, 1.6).fill({ color: INK, alpha: 0.4 });
      g.rect(x + dx - 6, y + dy - 7, 12, 1.6).fill({ color: INK, alpha: 0.4 });
      g.ellipse(x + dx, y + dy - 18, 6, 2.4).fill({ color: 0xffffff, alpha: 0.18 });
    }
    if (rand() > 0.5) {
      g.ellipse(x + 13, y + 2, 11, 3.6).fill({ color, alpha: 0.4 });
    }
  },
  crates(g, x, y, rand) {
    shadow(g, x, y, 18, 5);
    const box = (dx: number, dy: number, s: number): void => {
      g.rect(x + dx, y + dy - s, s, s)
        .fill(0x8d6c42)
        .stroke(LINE);
      g.moveTo(x + dx, y + dy - s)
        .lineTo(x + dx + s, y + dy)
        .stroke({ width: 1.6, color: 0x5d4326 });
      g.rect(x + dx, y + dy - s, s, 2.5).fill(0xa98654);
    };
    box(-17, 0, 17);
    box(2, 0, 14);
    if (rand() > 0.4) {
      box(-11, -17, 13);
    }
  },
  rubble(g, x, y, rand) {
    shadow(g, x, y, 20, 5);
    g.poly([x - 21, y, x - 13, y - 9, x - 3, y - 6, x + 5, y - 13, x + 14, y - 5, x + 21, y])
      .fill(0x77756f)
      .stroke(LINE);
    for (let i = 0; i < 5; i++) {
      const dx = -15 + i * 7 + rand() * 4;
      const h = 4 + rand() * 7;
      g.poly([x + dx - 4, y, x + dx - 2, y - h, x + dx + 4, y - h * 0.7, x + dx + 5, y])
        .fill(pick(rand, [0x93918a, 0x8a5440, 0x5f5e59]))
        .stroke({ width: 1, color: INK, alpha: 0.5 });
    }
    g.moveTo(x + 6, y - 11)
      .lineTo(x + 13, y - 20)
      .moveTo(x + 2, y - 9)
      .lineTo(x + 1, y - 18)
      .stroke({ width: 1.5, color: 0x6a4a34 });
  },
  pine(g, x, y, rand) {
    const h = 44 + rand() * 24;
    const w = h * 0.52;
    shadow(g, x, y, w * 0.5, 5);
    g.rect(x - 2.5, y - h * 0.24, 5, h * 0.24).fill(0x4a3626);
    for (let i = 0; i < 4; i++) {
      const top = y - h + i * h * 0.17;
      const half = (w / 2) * (0.42 + i * 0.2);
      g.poly([x, top, x - half, top + h * 0.3, x + half, top + h * 0.3])
        .fill(i % 2 ? 0x2e5138 : 0x27462f)
        .stroke({ width: 1, color: 0x142419, alpha: 0.7 });
      g.poly([x, top + 2, x + half * 0.85, top + h * 0.28, x + half * 0.2, top + h * 0.26]).fill({
        color: 0x5c8a56,
        alpha: 0.35,
      });
    }
  },
  fern(g, x, y, rand) {
    const n = 5 + Math.floor(rand() * 3);
    for (let i = 0; i < n; i++) {
      const a = Math.PI * (1.12 + (0.76 * i) / (n - 1));
      const l = 11 + rand() * 7;
      g.moveTo(x, y)
        .quadraticCurveTo(
          x + Math.cos(a) * l * 0.6,
          y + Math.sin(a) * l * 1.1,
          x + Math.cos(a) * l,
          y + Math.sin(a) * l * 0.6
        )
        .stroke({ width: 2.4, color: i % 2 ? 0x55753f : 0x415f36, cap: 'round' });
    }
  },
  log(g, x, y) {
    shadow(g, x, y, 24, 5);
    g.roundRect(x - 23, y - 11, 44, 11, 5)
      .fill(0x5f4830)
      .stroke(LINE);
    g.moveTo(x - 16, y - 7)
      .lineTo(x + 6, y - 7)
      .moveTo(x - 8, y - 3)
      .lineTo(x + 14, y - 3)
      .stroke({ width: 1, color: 0x3d2d1d });
    g.ellipse(x + 20, y - 5.5, 4, 5.5)
      .fill(0xa5854f)
      .stroke(LINE);
    g.ellipse(x + 20, y - 5.5, 2, 2.8).stroke({ width: 1, color: 0x6a5030 });
    g.ellipse(x - 10, y - 11, 7, 2).fill({ color: 0x6b8a45, alpha: 0.8 });
  },
  lamp(g, x, y, rand) {
    const lean = (rand() - 0.5) * 14;
    shadow(g, x, y, 7, 2.5);
    g.moveTo(x, y)
      .lineTo(x + lean, y - 52)
      .lineTo(x + lean + 13, y - 55)
      .stroke({ width: 3, color: 0x3a3d3e });
    g.poly([
      x + lean + 9,
      y - 57,
      x + lean + 20,
      y - 57,
      x + lean + 18,
      y - 52,
      x + lean + 11,
      y - 52,
    ]).fill(0x2a2c2d);
    if (rand() > 0.6) {
      g.circle(x + lean + 14.5, y - 51, 2.5).fill(0xffdf9a);
      g.circle(x + lean + 14.5, y - 51, 9).fill({ color: 0xffdf9a, alpha: 0.16 });
    }
  },
  pipes(g, x, y) {
    shadow(g, x, y, 24, 5);
    for (const [dx, dy] of [
      [0, 0],
      [0, -9],
    ]) {
      g.roundRect(x - 23 + dx, y - 9 + dy, 46, 9, 2)
        .fill(0x767c7c)
        .stroke(LINE);
      g.rect(x - 22 + dx, y - 7.5 + dy, 44, 2).fill({ color: 0xffffff, alpha: 0.2 });
      g.ellipse(x + 22 + dx, y - 4.5 + dy, 2.6, 4.4).fill(0x26292a);
    }
    g.rect(x - 12, y - 18, 4, 18).fill(0x8b4a2a);
    g.rect(x + 8, y - 18, 4, 18).fill(0x8b4a2a);
  },
  vat(g, x, y, rand) {
    const broken = rand() > 0.55;
    shadow(g, x, y, 15, 5);
    g.rect(x - 12, y - 6, 24, 6)
      .fill(0x3d484c)
      .stroke(LINE);
    g.roundRect(x - 10, y - 38, 20, 33, 4)
      .fill({ color: broken ? 0x9db4b4 : 0x88c46a, alpha: broken ? 0.4 : 0.85 })
      .stroke({ width: 1.5, color: 0x33403f });
    if (!broken) {
      // Something is in there
      g.circle(x, y - 26, 4).fill({ color: 0x2f4a2a, alpha: 0.75 });
      g.ellipse(x, y - 15, 4.5, 7).fill({ color: 0x2f4a2a, alpha: 0.75 });
    } else {
      g.poly([x - 9, y - 38, x - 4, y - 25, x, y - 33, x + 4, y - 20, x + 9, y - 38]).fill(
        0x5d6c70
      );
      g.ellipse(x + 4, y + 2, 17, 4).fill({ color: 0x88c46a, alpha: 0.55 });
    }
    g.rect(x - 12, y - 43, 24, 6)
      .fill(0x3d484c)
      .stroke(LINE);
    g.rect(x - 8, y - 35, 2.5, 25).fill({ color: 0xffffff, alpha: 0.35 });
  },
  server(g, x, y, rand) {
    shadow(g, x, y, 15, 4);
    g.rect(x - 13, y - 36, 26, 36)
      .fill(0x39444a)
      .stroke(LINE);
    g.rect(x - 13, y - 36, 26, 4).fill(0x56636a);
    for (let i = 0; i < 4; i++) {
      g.rect(x - 9, y - 28 + i * 7, 18, 4).fill(0x1e262a);
      g.circle(x + 6, y - 26 + i * 7, 1.2).fill(rand() > 0.4 ? 0xe2553a : 0x9ccc52);
    }
  },
  cliff(g, x, y, rand) {
    const w = 20 + rand() * 18;
    const h = 20 + rand() * 20;
    shadow(g, x, y, w, 6);
    g.poly([
      x - w,
      y,
      x - w * 0.8,
      y - h * 0.6,
      x - w * 0.2,
      y - h,
      x + w * 0.4,
      y - h * 0.8,
      x + w * 0.85,
      y - h * 0.35,
      x + w,
      y,
    ])
      .fill(0x8f5c46)
      .stroke(LINE);
    g.poly([
      x - w * 0.8,
      y - h * 0.6,
      x - w * 0.2,
      y - h,
      x + w * 0.4,
      y - h * 0.8,
      x - w * 0.1,
      y - h * 0.62,
    ]).fill(0xb98062);
    g.poly([x + w * 0.4, y - h * 0.8, x + w * 0.85, y - h * 0.35, x + w, y, x + w * 0.25, y]).fill({
      color: 0x4e2f25,
      alpha: 0.55,
    });
  },
  hay(g, x, y) {
    shadow(g, x, y, 17, 5);
    g.circle(x, y - 13, 14)
      .fill(0xc49c4a)
      .stroke(LINE);
    for (const r of [10, 6.5, 3]) {
      g.circle(x, y - 13, r).stroke({ width: 1.3, color: 0x8f6d2c });
    }
    g.moveTo(x - 17, y)
      .lineTo(x - 10, y - 3)
      .moveTo(x + 10, y - 2)
      .lineTo(x + 18, y + 1)
      .stroke({ width: 1.5, color: 0xc49c4a });
  },
  cone(g, x, y) {
    shadow(g, x, y, 7, 2.5);
    g.poly([x - 5, y, x - 1.2, y - 15, x + 1.2, y - 15, x + 5, y])
      .fill(0xd9642a)
      .stroke(LINE);
    g.poly([x - 3.6, y - 5, x - 2.4, y - 9.5, x + 2.4, y - 9.5, x + 3.6, y - 5]).fill(0xe9e2cc);
    g.rect(x - 7, y - 2, 14, 2.5).fill(0xb14c1c);
  },
  deadtree(g, x, y, rand) {
    const h = 40 + rand() * 22;
    const lean = (rand() - 0.5) * 12;
    const bark = 0x43382c;
    shadow(g, x, y, 11, 4);
    g.poly([
      x - 5,
      y,
      x - 2 + lean * 0.5,
      y - h * 0.6,
      x + lean,
      y - h,
      x + 2 + lean * 0.5,
      y - h * 0.6,
      x + 5,
      y,
    ]).fill(bark);
    for (const [at, dir, len] of [
      [0.45, -1, 15],
      [0.58, 1, 17],
      [0.74, -1, 11],
      [0.84, 1, 8],
    ]) {
      const bx = x + lean * at;
      const by = y - h * at;
      const ex = bx + dir * len;
      const ey = by - len * 0.7;
      g.moveTo(bx, by)
        .lineTo(ex, ey)
        .moveTo(bx + dir * len * 0.55, by - len * 0.38)
        .lineTo(ex - dir * 1, by - len * 0.1)
        .stroke({ width: 2, color: bark, cap: 'round' });
    }
  },
  sacks(g, x, y) {
    shadow(g, x, y, 19, 4);
    for (const [dx, dy] of [
      [-11, -4],
      [0, -4],
      [11, -4],
      [-5.5, -11],
      [5.5, -11],
    ]) {
      g.ellipse(x + dx, y + dy, 7, 4.6)
        .fill(0xb29c70)
        .stroke({ width: 1.2, color: 0x5d4d30 });
    }
  },
};

export function drawProp(
  g: Graphics,
  kind: PropKind,
  x: number,
  y: number,
  rand: () => number
): void {
  PROPS[kind](g, x, y, rand);
}
