import type { Graphics } from 'pixi.js';
import { INK, LINE, tint } from './barrierArt';
import type { CampStyle, HomeKind } from './campLayout';

/**
 * The home at the heart of each camp: about 70 px wide, standing on y = 0 around x = 0, with warm
 * windows so it reads as lived in. Lit from the top left like the towers.
 */

const LIT = 0xffd27a;
const HEAVY = { width: 2, color: INK } as const;

function lines(g: Graphics, x: number, y: number, w: number, h: number, gap: number): void {
  for (let ly = y + gap; ly < y + h - 1; ly += gap) {
    g.moveTo(x, ly).lineTo(x + w, ly);
  }
  g.stroke({ width: 1, color: INK, alpha: 0.3 });
}

function pane(g: Graphics, x: number, y: number, w = 10, h = 10): void {
  g.rect(x, y, w, h).fill(LIT).stroke(LINE);
  g.moveTo(x + w / 2, y)
    .lineTo(x + w / 2, y + h)
    .moveTo(x, y + h / 2)
    .lineTo(x + w, y + h / 2)
    .stroke({ width: 1.2, color: INK });
}

function door(g: Graphics, x: number, w: number, h: number, color: number): void {
  g.rect(x - w / 2, -h, w, h)
    .fill(color)
    .stroke(LINE);
  g.circle(x + w / 2 - 2.6, -h / 2, 1.1).fill(LIT);
}

function ribs(g: Graphics, pts: ReadonlyArray<readonly [number, number, number, number]>): void {
  for (const [x1, y1, x2, y2] of pts) {
    g.moveTo(x1, y1).lineTo(x2, y2);
  }
  g.stroke({ width: 1.2, color: INK, alpha: 0.3 });
}

const HOMES: Record<HomeKind, (g: Graphics, s: CampStyle) => void> = {
  house(g) {
    g.rect(-31, -24, 62, 24).fill(0xcdbb93).stroke(HEAVY);
    lines(g, -30, -24, 60, 24, 5);
    g.rect(16, -56, 9, 18).fill(0x8d5646).stroke(LINE);
    g.poly([-37, -23, -27, -46, 27, -46, 37, -23]).fill(0xa04a34).stroke(HEAVY);
    g.poly([-28, -44, 27, -44, 29, -39, -30, -39]).fill(0xc06a4c);
    lines(g, -32, -39, 64, 16, 5);
    pane(g, -25, -17);
    pane(g, 15, -17);
    door(g, 0, 11, 18, 0x5c7a8c);
    g.poly([-10, -18, 0, -26, 10, -18]).fill(0x7b3827).stroke(LINE);
  },
  cabin(g) {
    for (let i = 0; i < 4; i++) {
      g.roundRect(-33, -7 - i * 6, 66, 6.6, 3)
        .fill(i % 2 ? 0x8c6239 : 0x9c7044)
        .stroke(LINE);
      g.circle(-31, -3.7 - i * 6, 1.7).fill(0xcfa871);
      g.circle(31, -3.7 - i * 6, 1.7).fill(0xcfa871);
    }
    g.rect(-24, -58, 11, 24).fill(0x7a7a72).stroke(LINE);
    g.poly([-39, -23, -28, -48, 28, -48, 39, -23]).fill(0x4d6a42).stroke(HEAVY);
    g.poly([-29, -46, 28, -46, 30, -41, -31, -41]).fill(0x6f9058);
    ribs(g, [
      [-18, -40, -23, -24],
      [-6, -40, -8, -24],
      [6, -40, 8, -24],
      [18, -40, 23, -24],
    ]);
    pane(g, -24, -18);
    pane(g, 14, -18);
    door(g, 0, 12, 19, 0x5d3f24);
    // Antlers over the door
    g.moveTo(0, -24).lineTo(-6, -31).moveTo(-4, -28).lineTo(-9, -28);
    g.moveTo(0, -24).lineTo(6, -31).moveTo(4, -28).lineTo(9, -28);
    g.stroke({ width: 2, color: 0xe4dfc8, cap: 'round' });
  },
  diner(g, s) {
    g.roundRect(-35, -27, 70, 27, 5).fill(0xb9c2c2).stroke(HEAVY);
    g.rect(-34, -9, 68, 5).fill(s.cloth);
    for (let i = 0; i < 4; i++) {
      if (i !== 2) {
        pane(g, -30 + i * 16, -21, 11, 10);
      }
    }
    door(g, 7, 10, 21, 0x7e3527);
    g.roundRect(-38, -34, 76, 9, 3).fill(s.cloth).stroke(HEAVY);
    g.rect(-36, -33, 72, 2.4).fill({ color: 0xffffff, alpha: 0.35 });
    // Roadside sign
    g.rect(-23, -46, 4, 13).fill(0x5d6264).stroke(LINE);
    g.rect(17, -46, 4, 13).fill(0x5d6264).stroke(LINE);
    g.roundRect(-29, -58, 58, 14, 4).fill(0x2a4b55).stroke(HEAVY);
    for (let i = 0; i < 6; i++) {
      g.rect(-23 + i * 8, -54.5, 5, 7).fill(i === 4 ? 0x47595c : LIT);
    }
  },
  command(g, s) {
    const c = s.cloth;
    g.poly([-35, 0, -32, -24, 32, -24, 35, 0]).fill(tint(c, -0.22)).stroke(HEAVY);
    g.poly([-40, -20, -27, -47, 27, -47, 40, -20]).fill(c).stroke(HEAVY);
    g.poly([-27, -47, 27, -47, 30, -41, -30, -41]).fill(tint(c, 0.25));
    ribs(g, [
      [-13, -46, -19, -21],
      [13, -46, 19, -21],
    ]);
    for (const [x, y, r] of [
      [-22, -32, 7],
      [4, -28, 9],
      [24, -36, 6],
    ]) {
      g.ellipse(x, y, r, r * 0.45).fill({ color: tint(c, -0.35), alpha: 0.7 });
    }
    g.poly([-11, 0, -8, -20, 8, -20, 11, 0]).fill(LIT).stroke(LINE);
    g.poly([-11, 0, -8, -20, -3, -20, -8, 0]).fill(tint(c, 0.1)).stroke(LINE);
    g.poly([11, 0, 8, -20, 3, -20, 8, 0]).fill(tint(c, 0.1)).stroke(LINE);
    // White star on the roof
    const star: number[] = [];
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const r = i % 2 ? 3 : 7;
      star.push(-1 + Math.cos(a) * r, -33 + Math.sin(a) * r * 0.8);
    }
    g.poly(star).fill(0xe8e2cc);
  },
  shop(g, s) {
    g.rect(-34, -48, 68, 48).fill(0x8d5a48).stroke(HEAVY);
    lines(g, -33, -48, 66, 30, 5);
    g.rect(-37, -53, 74, 7).fill(0xb5a78f).stroke(LINE);
    for (const x of [-27, -6, 15]) {
      if (x === -6) {
        g.rect(x, -41, 12, 11).fill(0x2c2f2c).stroke(LINE);
        g.poly([x - 2, -39, x + 14, -35, x + 14, -31, x - 2, -35])
          .fill(0x9c7a50)
          .stroke({ width: 1, color: INK });
      } else {
        pane(g, x, -41, 12, 11);
      }
    }
    g.rect(-30, -17, 60, 17).fill(0x3a3f40).stroke(LINE);
    g.rect(-27, -14, 20, 12).fill(LIT).stroke(LINE);
    door(g, 0, 11, 17, 0x5a7a66);
    g.rect(9, -14, 18, 12).fill(0x9c7a50).stroke(LINE);
    g.moveTo(9, -8).lineTo(27, -8).stroke({ width: 1.2, color: INK });
    for (let i = 0; i < 8; i++) {
      g.poly([-34 + i * 8.5, -25, -25.5 + i * 8.5, -25, -26.5 + i * 9, -16, -36 + i * 9, -16]).fill(
        i % 2 ? 0xe8e2cc : s.cloth
      );
    }
    g.poly([-34, -25, 34, -25, 36.5, -16, -36, -16]).stroke(LINE);
  },
  adobe(g, s) {
    const c = 0xd0966a;
    g.poly([-33, 0, -30, -30, 30, -30, 33, 0]).fill(c).stroke(HEAVY);
    g.poly([-12, -30, -10, -50, 27, -50, 29, -30]).fill(tint(c, 0.12)).stroke(HEAVY);
    g.rect(-32, -34, 64, 6).fill(tint(c, 0.25)).stroke(LINE);
    g.rect(-12, -53, 41, 5).fill(tint(c, 0.3)).stroke(LINE);
    for (let x = -27; x < 30; x += 9) {
      g.circle(x, -25, 1.8).fill(0x5d3f24);
    }
    pane(g, 3, -45, 11, 9);
    pane(g, -25, -18);
    pane(g, 16, -18);
    g.moveTo(-6, 0)
      .lineTo(-6, -13)
      .quadraticCurveTo(0, -21, 6, -13)
      .lineTo(6, 0)
      .closePath()
      .fill(0x4e7f86)
      .stroke(LINE);
    // Shade cloth and a ladder up to the roof
    g.poly([-37, -26, -13, -33, -13, -28, -34, -20]).fill(s.cloth).stroke(LINE);
    g.moveTo(-22, -34).lineTo(-19, -55).moveTo(-16, -34).lineTo(-13, -55);
    g.moveTo(-21, -39)
      .lineTo(-15, -39)
      .moveTo(-20, -45)
      .lineTo(-14, -45)
      .moveTo(-19, -51)
      .lineTo(-13, -51);
    g.stroke({ width: 1.8, color: 0x5d3f24 });
  },
  depot(g, s) {
    // Two containers with a control room stacked on top
    for (const [x, y, w, c] of [
      [-36, 0, 35, 0x3f6877],
      [1, 0, 35, 0x58703f],
    ]) {
      g.rect(x, y - 23, w, 23)
        .fill(c)
        .stroke(HEAVY);
      g.rect(x + 1, y - 23, w - 2, 4).fill(tint(c, 0.25));
      for (let k = 5; k < w; k += 5) {
        g.moveTo(x + k, y - 18).lineTo(x + k, y - 2);
      }
      g.stroke({ width: 1.4, color: INK, alpha: 0.35 });
    }
    g.rect(-24, -46, 48, 23).fill(s.cloth).stroke(HEAVY);
    g.rect(-27, -51, 54, 6).fill(0x777d80).stroke(LINE);
    g.rect(-20, -41, 25, 11).fill(LIT).stroke(LINE);
    g.moveTo(-11.5, -41)
      .lineTo(-11.5, -30)
      .moveTo(-3.5, -41)
      .lineTo(-3.5, -30)
      .stroke({ width: 1.2, color: INK });
    g.rect(10, -41, 9, 18).fill(0x3d4345).stroke(LINE);
    door(g, -19, 11, 17, LIT);
    g.moveTo(24, -23).lineTo(37, 0).stroke({ width: 5, color: INK });
    g.moveTo(24, -23).lineTo(37, 0).stroke({ width: 2.4, color: 0xb3bbb6 });
    g.rect(14, -60, 6, 10).fill(0x777d80).stroke(LINE);
  },
  barn(g) {
    const c = 0xa03e2c;
    g.poly([-32, 0, -32, -26, -21, -45, 0, -55, 21, -45, 32, -26, 32, 0]).fill(c).stroke(HEAVY);
    lines(g, -31, -27, 62, 27, 6);
    g.moveTo(-35, -24)
      .lineTo(-23, -46)
      .lineTo(0, -57)
      .lineTo(23, -46)
      .lineTo(35, -24)
      .stroke({ width: 7, color: INK, join: 'round' })
      .moveTo(-35, -24)
      .lineTo(-23, -46)
      .lineTo(0, -57)
      .lineTo(23, -46)
      .lineTo(35, -24)
      .stroke({ width: 4, color: 0x7d8386, join: 'round' });
    g.rect(-14, -23, 28, 23).fill(tint(c, -0.3)).stroke({ width: 2.4, color: 0xe8e2cc });
    g.moveTo(-14, -23)
      .lineTo(0, 0)
      .lineTo(0, -23)
      .lineTo(-14, 0)
      .moveTo(14, -23)
      .lineTo(0, 0)
      .moveTo(0, -23)
      .lineTo(14, 0)
      .stroke({ width: 1.8, color: 0xe8e2cc });
    g.rect(-6, -42, 12, 11).fill(LIT).stroke({ width: 2, color: 0xe8e2cc });
    pane(g, -28, -17, 9, 9);
    pane(g, 19, -17, 9, 9);
  },
  stilts(g) {
    // Raised over the wet on posts
    g.ellipse(0, -1, 36, 6).fill(0x2f3f2c).stroke({ width: 1.2, color: INK, alpha: 0.6 });
    for (const x of [-30, -11, 11, 30]) {
      g.rect(x - 2.5, -13, 5, 14)
        .fill(0x5a4a33)
        .stroke(LINE);
    }
    g.rect(-37, -16, 74, 6).fill(0x94784f).stroke(HEAVY);
    g.rect(-29, -36, 58, 20).fill(0x7f7a58).stroke(HEAVY);
    lines(g, -28, -36, 56, 20, 5);
    g.poly([-36, -33, -30, -51, 34, -56, 38, -36]).fill(0x7f8a86).stroke(HEAVY);
    ribs(g, [
      [-20, -51, -23, -34],
      [-8, -52, -9, -34],
      [4, -53, 5, -35],
      [16, -54, 19, -35],
      [27, -55, 30, -36],
    ]);
    g.poly([10, -40, 13, -50, 24, -51, 26, -41]).fill({ color: 0x8b4a24, alpha: 0.75 });
    pane(g, -23, -31);
    pane(g, 14, -31);
    g.rect(-5, -33, 11, 17).fill(LIT).stroke(LINE);
    g.moveTo(-4, -10).lineTo(-7, 3).moveTo(5, -10).lineTo(8, 3);
    g.moveTo(-5, -6).lineTo(6, -6).moveTo(-6, -1).lineTo(7, -1);
    g.stroke({ width: 2, color: 0xb0925f });
  },
  module(g, s) {
    const c = 0xdbe3e4;
    g.roundRect(-36, -30, 72, 30, 9).fill(tint(c, -0.12)).stroke(HEAVY);
    g.roundRect(-34, -29, 68, 9, 5).fill(c);
    g.rect(-36, -10, 72, 4).fill(s.cloth);
    g.moveTo(-20, -30)
      .quadraticCurveTo(-18, -54, 2, -54)
      .quadraticCurveTo(22, -54, 24, -30)
      .closePath()
      .fill(0x9fd8d6)
      .stroke(HEAVY);
    g.moveTo(-14, -31)
      .quadraticCurveTo(-12, -48, 0, -50)
      .quadraticCurveTo(-4, -42, -4, -31)
      .closePath()
      .fill({ color: 0xffffff, alpha: 0.4 });
    ribs(g, [
      [2, -54, 2, -31],
      [-17, -42, 21, -42],
    ]);
    // Seedlings growing under the dome
    for (const x of [-9, -1, 8, 15]) {
      g.ellipse(x, -33, 4.4, 3.6).fill(0x5b9a4c);
    }
    g.roundRect(-8, -20, 16, 20, 4).fill(0x54676d).stroke(LINE);
    g.circle(0, -13, 3.6).fill(LIT).stroke(LINE);
    g.roundRect(-30, -20, 14, 8, 3).fill(LIT).stroke(LINE);
    g.roundRect(16, -20, 14, 8, 3).fill(LIT).stroke(LINE);
  },
};

export function drawCampHome(g: Graphics, style: CampStyle): void {
  HOMES[style.home](g, style);
}
