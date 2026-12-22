import type { Graphics } from 'pixi.js';
import type { MapData } from '../../managers/MapManager';
import { createSeededRandom, hashString } from '../../utils/seededRandom';
import type { Skyline } from './mapThemes';
import { drawProp } from './PropRenderer';

/** Where everything along the top edge stands. */
const GROUND_Y = 112;
const INK = 0x1c1a15;
const LINE = { width: 1.5, color: INK, alpha: 0.85 } as const;

type Draw = (g: Graphics, width: number, rand: () => number) => void;

function shade(g: Graphics, width: number, color: number, alpha: number): void {
  g.rect(0, GROUND_Y - 6, width, 16).fill({ color, alpha });
}

/** Rows from the back to the front, `step` px apart with some wobble. */
function row(
  width: number,
  step: number,
  rand: () => number,
  draw: (x: number, index: number) => void
): void {
  let i = 0;
  for (let x = step * 0.4; x < width; x += step * (0.8 + rand() * 0.4)) {
    draw(x, i++);
  }
}

const DRAW: Partial<Record<Skyline, Draw>> = {
  pines(g, width, rand) {
    g.rect(0, 0, width, 62).fill({ color: 0x14201a, alpha: 0.85 });
    row(width, 24, rand, x => drawProp(g, 'pine', x, 66 + rand() * 8, rand));
    row(width, 34, rand, x => drawProp(g, 'pine', x, 90 + rand() * 8, rand));
    row(width, 58, rand, x => drawProp(g, 'pine', x, 112 + rand() * 14, rand));
  },

  swamp(g, width, rand) {
    g.rect(0, 0, width, 70).fill({ color: 0x18221e, alpha: 0.8 });
    row(width, 40, rand, x => drawProp(g, 'deadtree', x, 76 + rand() * 10, rand));
    // Shacks on stilts, half sunk
    row(width, 300, rand, (x, i) => {
      if (x > width - 220) return;
      const tilt = i % 2 ? 5 : -5;
      g.ellipse(x + 30, 112, 52, 9).fill({ color: 0x1d2b1c, alpha: 0.8 });
      for (const dx of [0, 26, 54]) {
        g.rect(x + dx, 78, 5, 32).fill(0x3d3223);
      }
      g.poly([x - 6, 80 + tilt, x + 66, 80 - tilt, x + 64, 46 - tilt, x - 4, 46 + tilt])
        .fill(0x5c5138)
        .stroke(LINE);
      g.poly([x - 14, 48 + tilt, x + 30, 26, x + 74, 48 - tilt])
        .fill(0x4a5a3a)
        .stroke(LINE);
      g.rect(x + 12, 58, 14, 22).fill(0x15150f);
      g.rect(x + 38, 56, 14, 11).fill(0x9ab84a);
    });
    row(width, 90, rand, x => drawProp(g, 'deadtree', x, 116 + rand() * 12, rand));
    row(width, 60, rand, x => drawProp(g, 'fern', x, 118 + rand() * 10, rand));
  },

  city(g, width, rand) {
    shade(g, width, 0x000000, 0.2);
    // Far blocks, then near ones with bitten-off tops
    row(width, 58, rand, x => {
      const h = 60 + rand() * 40;
      g.rect(x - 32, 100 - h, 60, h).fill(0x3b3e44);
    });
    const walls = [0x7b6656, 0x6b6f73, 0x86756a, 0x59616a];
    row(width, 104, rand, (x, i) => {
      const w = 74 + rand() * 18;
      const h = 74 + rand() * 24;
      const top = GROUND_Y - h;
      const left = x - w / 2;
      const bite = 0.35 + rand() * 0.4;
      g.poly([
        left,
        GROUND_Y,
        left,
        top + rand() * 12,
        left + w * bite - 9,
        top,
        left + w * bite,
        top + 16 + rand() * 12,
        left + w * bite + 13,
        top + 7,
        left + w,
        top + 4 + rand() * 9,
        left + w,
        GROUND_Y,
      ])
        .fill(walls[i % walls.length])
        .stroke(LINE);
      for (let wy = top + 30; wy < GROUND_Y - 14; wy += 18) {
        for (let wx = left + 9; wx < left + w - 12; wx += 17) {
          const lit = rand() > 0.93;
          g.rect(wx, wy, 9, 11).fill(lit ? 0xffcf7a : 0x1f2226);
        }
      }
      g.rect(left, GROUND_Y - 4, w, 4).fill({ color: INK, alpha: 0.4 });
    });
    row(width, 190, rand, x => drawProp(g, 'rubble', x, GROUND_Y + 8, rand));
  },

  factory(g, width, rand) {
    shade(g, width, 0x000000, 0.25);
    row(width, 230, rand, x => {
      // Chimney with banding
      g.poly([x - 9, 80, x - 7, -6, x + 7, -6, x + 9, 80])
        .fill(0x7a4434)
        .stroke(LINE);
      g.rect(x - 7, 6, 14, 8).fill(0xd9d2b8);
      g.rect(x - 7.5, 26, 15, 8).fill(0xd9d2b8);
    });
    row(width, 172, rand, (x, i) => {
      const w = 158;
      const left = x - w / 2;
      const wall = i % 2 ? 0x5c6264 : 0x6d5d4e;
      g.rect(left, 58, w, GROUND_Y - 58)
        .fill(wall)
        .stroke(LINE);
      // Saw-tooth roof
      for (let t = 0; t < 3; t++) {
        const tx = left + (t * w) / 3;
        g.poly([tx, 58, tx, 34, tx + w / 3, 58])
          .fill(0x474c4e)
          .stroke(LINE);
        g.poly([tx + 3, 55, tx + 3, 41, tx + 14, 55]).fill(0x9fb7b8);
      }
      g.rect(left + 14, 76, 34, GROUND_Y - 76).fill(0x2a2c2d);
      for (let s = 0; s < 6; s++) {
        g.rect(left + 14, 78 + s * 6, 34, 1.5).fill(0x4e5355);
      }
      for (let n = 0; n < 4; n++) {
        g.rect(left + 62 + n * 23, 74, 15, 13).fill(rand() > 0.75 ? 0xffb84a : 0x24282a);
      }
      g.rect(left + 56, 98, 98, 5).fill(0x8b4a2a);
    });
    row(width, 210, rand, x => drawProp(g, 'pipes', x, GROUND_Y + 10, rand));
  },

  lab(g, width, rand) {
    g.rect(0, 0, width, 104).fill(0xc6cfce);
    g.rect(0, 0, width, 26).fill(0x4a575c);
    g.rect(0, 100, width, 12).fill(0x56646a);
    g.rect(0, 112, width, 4).fill({ color: 0x000000, alpha: 0.3 });
    for (let x = 0; x < width; x += 128) {
      g.rect(x, 26, 6, 76).fill(0x8d9a9c);
      // Dark glass with the odd handprint, then a vent or a door
      g.rect(x + 18, 40, 62, 38)
        .fill(0x22343a)
        .stroke({ width: 3, color: 0x7c8a8d });
      g.poly([x + 24, 74, x + 40, 44, x + 50, 44, x + 34, 74]).fill({
        color: 0xffffff,
        alpha: 0.12,
      });
      if (rand() > 0.5) {
        g.circle(x + 62, 60, 5).fill({ color: 0x9c2f1c, alpha: 0.8 });
        g.poly([x + 58, 62, x + 60, 78, x + 65, 78, x + 66, 62]).fill({
          color: 0x9c2f1c,
          alpha: 0.6,
        });
      }
      if (rand() > 0.45) {
        g.rect(x + 92, 44, 24, 58)
          .fill(0x6d7b80)
          .stroke({ width: 2, color: 0x3c484c });
        g.rect(x + 103, 44, 2, 58).fill(0x3c484c);
        g.rect(x + 98, 34, 12, 5).fill(0xe2553a);
      } else {
        for (let v = 0; v < 5; v++) {
          g.rect(x + 92, 46 + v * 6, 24, 3).fill(0x7f8c8f);
        }
      }
    }
    g.rect(0, 88, width, 5).fill(0x86a34a);
  },

  cliffs(g, width, rand) {
    g.rect(0, 0, width, 60).fill(0x5e3a2e);
    for (const [y, h, color] of [
      [70, 52, 0x74483a],
      [96, 50, 0x8a5946],
      [122, 40, 0x9d6b52],
    ]) {
      const points = [0, y];
      for (let x = 0; x <= width + 30; x += 34) {
        points.push(x, y - h * (0.55 + rand() * 0.45));
        points.push(x + 17, y - h * (0.35 + rand() * 0.3));
      }
      points.push(width + 30, y);
      g.poly(points).fill(color).stroke({ width: 1.5, color: 0x3a2119, alpha: 0.7 });
      for (let x = 14; x < width; x += 52) {
        const top = y - h * (0.3 + rand() * 0.2);
        g.moveTo(x, top)
          .lineTo(x + 5, y - 3)
          .stroke({ width: 1.5, color: 0x3a2119, alpha: 0.45 });
      }
    }
  },

  highway(g, width, rand) {
    // Mesas, a guard rail and a billboard nobody reads
    g.rect(0, 0, width, 58).fill(0xc79a63);
    row(width, 260, rand, x => {
      const w = 120 + rand() * 70;
      g.poly([x - w / 2, 62, x - w * 0.36, 22, x + w * 0.32, 18, x + w / 2, 62]).fill(0xa8683f);
      g.poly([x + w * 0.05, 20, x + w * 0.32, 18, x + w / 2, 62, x + w * 0.16, 62]).fill({
        color: 0x6e3f26,
        alpha: 0.5,
      });
    });
    g.rect(0, 58, width, 6).fill(0xb08a5a);
    row(width, 520, rand, x => {
      if (x < 120 || x > width - 260) return;
      g.rect(x + 14, 60, 5, 50).fill(0x57432b);
      g.rect(x + 92, 60, 5, 50).fill(0x57432b);
      g.rect(x, 22, 112, 44).fill(0xe0d6b8).stroke(LINE);
      g.circle(x + 24, 44, 13).fill(0xb8472d);
      g.rect(x + 46, 34, 54, 7).fill(0x4a4638);
      g.rect(x + 46, 47, 36, 6).fill(0x4a4638);
      g.poly([x + 78, 66, x + 112, 40, x + 112, 66]).fill(0xb08a5a);
    });
    g.rect(0, 96, width, 7).fill(0xa9adab).stroke({ width: 1, color: INK, alpha: 0.6 });
    for (let x = 12; x < width; x += 46) {
      g.rect(x, 96, 5, 18).fill(0x7a7f7e);
    }
  },

  farm(g, width, rand) {
    g.rect(0, 0, width, 66).fill({ color: 0x8c5f2c, alpha: 0.55 });
    row(width, 9, rand, x => {
      const h = 18 + rand() * 16;
      g.moveTo(x, 80)
        .lineTo(x + (rand() - 0.5) * 6, 80 - h)
        .stroke({ width: 2.4, color: rand() > 0.5 ? 0xb9883c : 0x9a6c2c });
    });
    row(width, 330, rand, (x, i) => {
      if (x > width - 180) return;
      if (i % 2 === 0) {
        // Barn
        g.rect(x, 54, 92, 58).fill(0x8a3a2a).stroke(LINE);
        g.poly([x - 7, 56, x + 12, 28, x + 46, 14, x + 80, 28, x + 99, 56])
          .fill(0x5a4a42)
          .stroke(LINE);
        g.rect(x + 28, 74, 36, 38).fill(0x2a1712);
        g.moveTo(x + 28, 74)
          .lineTo(x + 64, 112)
          .moveTo(x + 64, 74)
          .lineTo(x + 28, 112)
          .stroke({ width: 3, color: 0xd8cbb0 });
      } else {
        // Silo
        g.roundRect(x, 26, 40, 86, 18).fill(0xa8a698).stroke(LINE);
        for (let b = 0; b < 4; b++) {
          g.rect(x, 48 + b * 16, 40, 2).fill({ color: INK, alpha: 0.35 });
        }
        drawProp(g, 'hay', x + 66, 114, rand);
      }
    });
    for (let x = 6; x < width; x += 34) {
      g.rect(x, 96, 4, 20).fill(0x6a5030);
    }
    g.rect(0, 100, width, 3).fill(0x6a5030);
    g.rect(0, 108, width, 3).fill(0x6a5030);
  },
};

/** Draws the strip along the top edge. Returns false for the classic street of houses. */
export function drawSkyline(g: Graphics, skyline: Skyline, mapData: MapData): boolean {
  const draw = DRAW[skyline];
  if (!draw) {
    return false;
  }
  draw(g, mapData.width, createSeededRandom(hashString(`${mapData.name}:skyline`)));
  return true;
}
