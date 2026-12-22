import type { Graphics } from 'pixi.js';
import { GRAVEYARD } from '../../config/visualConstants';
import { createSeededRandom, hashString } from '../../utils/seededRandom';
import { barrierRow, barrierSide, INK, LINE, tint, wobble } from './barrierArt';
import { DOOR, drawGraveyardSource } from './graveyardSourceArt';
import { type GraveyardStyle, graveyardStyle, type MarkerKind } from './graveyardStyles';
import { mapTheme } from './mapThemes';
import { drawProp } from './PropRenderer';

/**
 * The burial ground at the start of every road, in its own space: 0,0 is the top left corner and
 * the road leaves through the gate on the right at GATE_ROW. The horde comes out of the building
 * at the top; graves fill the rest.
 */

const W = GRAVEYARD.WIDTH;
const H = GRAVEYARD.HEIGHT;
const GATE_ROW = 134;
const GATE_HALF = 30;

/** Open graves with something climbing out (the hands are drawn by the animated layer). */
export const GRAVEYARD_PITS: ReadonlyArray<{ x: number; y: number }> = [
  { x: 36, y: 192 },
  { x: 92, y: 236 },
];

/** Lanterns on the two gate posts. */
export const GRAVEYARD_LANTERNS: ReadonlyArray<{ x: number; y: number }> = [
  { x: W, y: GATE_ROW - GATE_HALF - 31 },
  { x: W, y: GATE_ROW + GATE_HALF - 21 },
];

const MARKERS: ReadonlyArray<readonly [number, number]> = [
  [98, 46],
  [122, 58],
  [100, 88],
  [80, 200],
  [112, 200],
  [22, 246],
  [54, 256],
];

type Marker = (g: Graphics, x: number, y: number, s: GraveyardStyle, i: number) => void;

function mound(g: Graphics, x: number, y: number, s: GraveyardStyle): void {
  g.ellipse(x, y + 6, 13, 6)
    .fill(tint(s.soil, -0.35))
    .stroke({ width: 1.2, color: INK, alpha: 0.6 });
  g.ellipse(x - 1, y + 5, 10, 3.6).fill(tint(s.soil, 0.16));
}

const MARKER_ART: Record<MarkerKind, Marker> = {
  slab(g, x, y, s, i) {
    mound(g, x, y, s);
    const c = tint(s.stone, (wobble(i) - 0.5) * 0.2);
    const h = 23 + wobble(i + 3) * 7;
    const lean = (wobble(i + 7) - 0.5) * 7;
    g.moveTo(x - 9, y + 2)
      .lineTo(x - 9 + lean, y - h + 7)
      .quadraticCurveTo(x + lean, y - h - 6, x + 9 + lean, y - h + 7)
      .lineTo(x + 9, y + 2)
      .closePath()
      .fill(tint(c, -0.3))
      .stroke({ width: 2, color: INK });
    g.moveTo(x - 7.5, y + 1)
      .lineTo(x - 7.5 + lean, y - h + 7)
      .quadraticCurveTo(x + lean, y - h - 4, x + 6 + lean, y - h + 7)
      .lineTo(x + 6, y + 1)
      .closePath()
      .fill(c);
    if (i % 2) {
      g.rect(x - 1.5 + lean * 0.6, y - h + 5, 2.6, 11).fill(tint(c, -0.4));
      g.rect(x - 4.5 + lean * 0.6, y - h + 8, 8.6, 2.6).fill(tint(c, -0.4));
    } else {
      for (const dy of [9, 13, 17]) {
        g.rect(x - 4.5 + lean * 0.5, y - h + dy, 9 - (dy % 4), 1.6).fill(tint(c, -0.4));
      }
    }
    if (s.growth) {
      g.ellipse(x - 5, y, 6, 2.6).fill(s.growth);
    }
  },
  standing(g, x, y, s, i) {
    mound(g, x, y, s);
    const c = tint(s.stone, (wobble(i) - 0.5) * 0.24);
    const h = 25 + wobble(i + 2) * 9;
    const lean = (wobble(i + 5) - 0.5) * 9;
    g.poly([
      x - 8,
      y + 2,
      x - 7 + lean,
      y - h * 0.8,
      x - 1 + lean,
      y - h,
      x + 7 + lean,
      y - h * 0.72,
      x + 8,
      y + 2,
    ])
      .fill(c)
      .stroke({ width: 2, color: INK });
    g.poly([x + 2, y + 1, x + 2 + lean, y - h * 0.8, x + 6 + lean, y - h * 0.7, x + 7, y + 1]).fill(
      tint(c, -0.3)
    );
    g.circle(x - 1.5 + lean * 0.6, y - h * 0.5, 3.4).stroke({
      width: 1.6,
      color: s.glow,
      alpha: 0.75,
    });
    g.moveTo(x - 1.5 + lean * 0.6, y - h * 0.5 - 1)
      .lineTo(x - 1.5 + lean * 0.4, y - h * 0.22)
      .stroke({ width: 1.6, color: s.glow, alpha: 0.75 });
    if (s.growth) {
      g.ellipse(x - 2 + lean, y - h * 0.86, 5.5, 3).fill(s.growth);
      g.ellipse(x - 5, y, 6, 2.6).fill(tint(s.growth, -0.15));
    }
  },
  cross(g, x, y, s, i) {
    mound(g, x, y, s);
    const wood = tint(s.fenceColor, (wobble(i) - 0.5) * 0.3);
    const lean = (wobble(i + 5) - 0.5) * 8;
    const draw = (width: number, color: number): void => {
      g.moveTo(x, y + 2)
        .lineTo(x + lean, y - 27)
        .moveTo(x - 9 + lean * 0.6, y - 18 + lean * 0.4)
        .lineTo(x + 9 + lean * 0.6, y - 18 - lean * 0.4)
        .stroke({ width, color });
    };
    draw(7.5, INK);
    draw(4.5, wood);
    if (i % 3 === 0) {
      // A driver's cap left on top
      g.ellipse(x + lean, y - 28, 6, 3.4)
        .fill(0x4f6b73)
        .stroke({ width: 1.2, color: INK });
    }
  },
  cairn(g, x, y, s, i) {
    mound(g, x, y, s);
    for (const [dx, dy, r] of [
      [-7, 0, 6],
      [5, 1, 7],
      [-2, -7, 6.5],
      [4, -12, 5],
      [0, -18, 4],
    ]) {
      g.ellipse(x + dx, y + dy, r, r * 0.72)
        .fill(tint(s.stone, (wobble(i * 3 + r) - 0.5) * 0.3))
        .stroke(LINE);
      g.ellipse(x + dx - 1, y + dy - r * 0.3, r * 0.55, r * 0.25).fill({
        color: 0xffffff,
        alpha: 0.16,
      });
    }
    if (i % 2) {
      g.moveTo(x + 1, y - 19)
        .lineTo(x + 2, y - 33)
        .moveTo(x - 5, y - 28)
        .lineTo(x + 9, y - 29);
      g.stroke({ width: 3.4, color: INK });
    }
  },
  bodybag(g, x, y, _s, i) {
    const flip = i % 2 ? 1 : -1;
    g.ellipse(x + 1, y + 4, 16, 4).fill({ color: 0x000000, alpha: 0.35 });
    const c = i % 3 === 0 ? 0xc9c5b4 : 0x3f4a4c;
    g.poly([
      x - 15 * flip,
      y + 1,
      x - 13 * flip,
      y - 7,
      x - 4 * flip,
      y - 10,
      x + 8 * flip,
      y - 8,
      x + 16 * flip,
      y - 3,
      x + 14 * flip,
      y + 4,
    ])
      .fill(c)
      .stroke({ width: 1.8, color: INK });
    g.moveTo(x - 12 * flip, y - 3)
      .quadraticCurveTo(x, y - 5, x + 13 * flip, y - 1)
      .stroke({ width: 1.6, color: tint(c, i % 3 === 0 ? -0.45 : 0.35) });
    if (i % 3 === 0) {
      g.ellipse(x + 3 * flip, y - 3, 5, 2.6).fill({ color: 0x7c1f17, alpha: 0.75 });
    }
    // Numbered stake
    g.rect(x + 15 * flip - 1, y - 14, 2.4, 15)
      .fill(0x8d6a42)
      .stroke({ width: 1, color: INK });
    g.rect(x + 15 * flip - 5, y - 20, 10, 7)
      .fill(0xe0b23c)
      .stroke({ width: 1.2, color: INK });
  },
  board(g, x, y, s, i) {
    mound(g, x, y, s);
    const wood = tint(0x9c7a50, (wobble(i) - 0.5) * 0.25);
    const lean = (wobble(i + 5) - 0.5) * 8;
    g.poly([
      x - 7,
      y + 2,
      x - 7 + lean,
      y - 20,
      x + lean,
      y - 28,
      x + 7 + lean,
      y - 20,
      x + 7,
      y + 2,
    ])
      .fill(wood)
      .stroke({ width: 2, color: INK });
    g.moveTo(x, y)
      .lineTo(x + lean, y - 25)
      .stroke({ width: 1.2, color: INK, alpha: 0.4 });
    if (i % 2) {
      // Jack-o'-lantern
      g.ellipse(x + 11, y + 2, 7, 5.6)
        .fill(0xd9722a)
        .stroke(LINE);
      g.poly([x + 7.5, y + 1, x + 9.5, y - 2, x + 10.6, y + 1]).fill(s.glow);
      g.poly([x + 11.6, y + 1, x + 13, y - 2, x + 14.8, y + 1]).fill(s.glow);
      g.rect(x + 8, y + 3, 6.5, 1.6).fill(s.glow);
      g.rect(x + 10, y - 6, 2, 3).fill(0x55683a);
    }
  },
  pod(g, x, y, s, i) {
    const c = s.stone;
    const open = i % 3 !== 1;
    g.ellipse(x + 1, y + 4, 13, 4).fill({ color: 0x000000, alpha: 0.35 });
    g.roundRect(x - 10, y - 30, 20, 33, 7)
      .fill(tint(c, -0.25))
      .stroke({ width: 2, color: INK });
    g.roundRect(x - 6.5, y - 26, 13, 23, 5)
      .fill(open ? 0x0d1512 : tint(s.glow, -0.35))
      .stroke({ width: 1.2, color: INK });
    if (open) {
      g.poly([x - 6, y - 4, x - 6, y - 14, x - 1, y - 4]).fill({ color: 0xa8e6df, alpha: 0.75 });
      g.poly([x + 6, y - 25, x + 6, y - 14, x + 1, y - 25]).fill({ color: 0xa8e6df, alpha: 0.6 });
      g.ellipse(x + 3, y + 5, 11, 3.6).fill({ color: s.glow, alpha: 0.6 });
    } else {
      g.circle(x, y - 19, 3.4).fill(0x20463a);
      g.rect(x - 3.4, y - 16, 6.8, 11).fill(0x20463a);
    }
    g.rect(x - 9, y - 1, 18, 4)
      .fill(tint(c, 0.15))
      .stroke({ width: 1.2, color: INK });
    g.circle(x + 6.5, y + 1, 1.2).fill(open ? 0xe2402e : 0x57f2b6);
  },
};

function ground(g: Graphics, s: GraveyardStyle, mapName: string): void {
  const rand = createSeededRandom(hashString(`yard${mapName}`));
  // Dead ground creeping out past the fence
  for (const [x, y, rx, ry] of [
    [70, 20, 88, 40],
    [66, 140, 96, 90],
    [74, 262, 90, 44],
  ]) {
    g.ellipse(x, y, rx, ry).fill({ color: tint(s.soil, -0.45), alpha: 0.2 });
  }
  g.rect(0, 0, W, H).fill(s.soil);
  for (let i = 0; i < 26; i++) {
    const rx = 8 + rand() * 18;
    const x = rx + rand() * (W - rx * 2);
    const y = 8 + rand() * (H - 16);
    g.ellipse(x, y, rx, rx * 0.4).fill({
      color: tint(s.soil, rand() < 0.55 ? -0.25 : 0.14),
      alpha: 0.4,
    });
  }

  // The horde's own track, in the colours of the road it joins
  const road = mapTheme(mapName).road;
  const track = (grow: number): void => {
    g.moveTo(DOOR.x - 24 - grow, DOOR.y - 3)
      .lineTo(DOOR.x + 24 + grow, DOOR.y - 3)
      .quadraticCurveTo(W - 34, GATE_ROW - 26 - grow, W + 6, GATE_ROW - 25 - grow)
      .lineTo(W + 6, GATE_ROW + 25 + grow)
      .quadraticCurveTo(W - 50, GATE_ROW + 27 + grow, DOOR.x, GATE_ROW + 25 + grow)
      .quadraticCurveTo(DOOR.x - 30 - grow, GATE_ROW + 18 + grow, DOOR.x - 24 - grow, DOOR.y - 3)
      .closePath();
  };
  track(4);
  g.fill(tint(road.edge, -0.1));
  track(0);
  g.fill(tint(road.surface, -0.16));
  for (let i = 0; i < 16; i++) {
    const x = DOOR.x - 14 + rand() * 106;
    const y = GATE_ROW - 10 + rand() * 30;
    g.ellipse(x, y, 2 + rand() * 5, 1 + rand() * 2).fill({ color: road.edge, alpha: 0.4 });
  }
  // Drag marks out of the door
  for (const [x, y] of [
    [58, 136],
    [82, 128],
    [104, 144],
  ]) {
    g.moveTo(x, y)
      .quadraticCurveTo(x + 9, y + 2, x + 20, y - 1)
      .stroke({ width: 3, color: 0x5d1a14, alpha: 0.5, cap: 'round' });
  }
}

function pit(g: Graphics, x: number, y: number, s: GraveyardStyle): void {
  g.ellipse(x, y, 27, 15).fill(tint(s.soil, -0.3)).stroke({ width: 1.5, color: INK });
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    g.ellipse(x + Math.cos(a) * 22, y + Math.sin(a) * 11.5, 6.5, 4.2)
      .fill(tint(s.soil, 0.1 + wobble(i + x) * 0.18))
      .stroke({ width: 1.2, color: INK, alpha: 0.6 });
  }
  g.ellipse(x, y, 18, 8.5).fill(0x090c08).stroke({ width: 1.8, color: INK });
  g.ellipse(x, y + 2, 14, 5).fill({ color: s.glow, alpha: 0.22 });
}

function bones(g: Graphics, x: number, y: number): void {
  for (const [dx, dy, ex, ey] of [
    [0, 0, 9, 3],
    [2, 5, 9, -2],
  ]) {
    g.moveTo(x + dx, y + dy)
      .lineTo(x + ex, y + ey)
      .stroke({ width: 4, color: INK, cap: 'round' })
      .moveTo(x + dx, y + dy)
      .lineTo(x + ex, y + ey)
      .stroke({ width: 2.2, color: 0xe4dfc8, cap: 'round' });
  }
}

function gatePost(g: Graphics, y: number, s: GraveyardStyle): void {
  g.ellipse(W + 3, y + 1, 11, 4).fill({ color: 0x000000, alpha: 0.35 });
  g.rect(W - 7, y - 32, 14, 33)
    .fill(tint(s.stone, -0.12))
    .stroke({ width: 2, color: INK });
  g.rect(W - 6, y - 31, 4, 31).fill(tint(s.stone, 0.18));
  g.rect(W - 9, y - 5, 18, 6)
    .fill(tint(s.stone, -0.25))
    .stroke(LINE);
  g.rect(W - 9, y - 36, 18, 6)
    .fill(tint(s.stone, 0.12))
    .stroke(LINE);
  // Skull facing the road
  g.circle(W, y - 19, 5.4)
    .fill(0xe9e4cf)
    .stroke(LINE);
  g.rect(W - 3, y - 16.5, 6, 4.5)
    .fill(0xe9e4cf)
    .stroke({ width: 1.2, color: INK });
  g.circle(W - 2, y - 19.5, 1.7).fill(INK);
  g.circle(W + 2.3, y - 19.5, 1.7).fill(INK);
}

/** Draw a map's graveyard with its top left corner at 0,0. */
export function drawGraveyard(g: Graphics, mapName: string): void {
  const s = graveyardStyle(mapName);
  const rand = createSeededRandom(hashString(mapName));
  const top = GATE_ROW - GATE_HALF;
  const bottom = GATE_ROW + GATE_HALF;

  ground(g, s, mapName);
  barrierRow(g, s.fence, 0, W, 6, 20, s.fenceColor);
  drawGraveyardSource(g, s);

  // Back to front, so nearer things overlap farther ones
  const items: Array<{ y: number; draw(): void }> = [
    ...MARKERS.map(([x, y], i) => ({ y, draw: () => MARKER_ART[s.marker](g, x, y, s, i) })),
    ...s.extras.map(([kind, x, y]) => ({ y, draw: () => drawProp(g, kind, x, y, rand) })),
    ...GRAVEYARD_PITS.map(p => ({ y: p.y, draw: () => pit(g, p.x, p.y, s) })),
    { y: 178, draw: () => bones(g, 64, 172) },
    { y: 228, draw: () => bones(g, 58, 226) },
  ];
  for (const item of items.sort((a, b) => a.y - b.y)) {
    item.draw();
  }

  barrierSide(g, s.fence, 0, 10, H, 20, s.fenceColor, 3);
  barrierSide(g, s.fence, W, 10, top - 4, 20, s.fenceColor, 5);
  gatePost(g, top, s);
  gatePost(g, bottom + 10, s);
  barrierSide(g, s.fence, W, bottom + 18, H, 20, s.fenceColor, 8);
  barrierRow(g, s.fence, 0, W, H, 20, s.fenceColor, 11);
}
