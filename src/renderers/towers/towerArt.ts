import type { Graphics } from 'pixi.js';
import { UI_COLORS } from '../../config/uiTheme';

/**
 * Every tower's drawing, in one style: a solid emplacement seen from slightly above (`base`) and a
 * crewed weapon that turns on its centre (`gun`, pointing down the +Y axis). Same outline, same
 * light from the top, one colour per tower so the field reads at a glance.
 *
 * Three looks by level: 1-2 salvaged wood and sandbags, 3-4 welded steel, 5 dark armor plate.
 */

export interface TowerArt {
  /** Signature colour, also used for the shop row. */
  color: number;
  base(g: Graphics, tier: Tier): void;
  gun(g: Graphics, tier: Tier): void;
  /** Muzzle distance from the centre per tier. */
  muzzle: readonly [number, number, number];
  flash: { color: number; core: number; size: number };
}

export type Tier = 0 | 1 | 2;

export function towerTier(level: number): Tier {
  return level >= 5 ? 2 : level >= 3 ? 1 : 0;
}

const INK = 0x17180f;
const LINE = { width: 1.5, color: INK } as const;

/** Top face, front face and edge highlight for each tier. */
const PLATE: ReadonlyArray<{ top: number; front: number; edge: number }> = [
  { top: 0x9a7b50, front: 0x66502f, edge: 0xc4a272 },
  { top: 0x7f8784, front: 0x515856, edge: 0xb3bbb6 },
  { top: 0x545c60, front: 0x32383b, edge: 0x8d979c },
];
const BAG = 0xb29c70;
const BAG_DARK = 0x8a7650;
const STEEL = 0x8c9496;
const STEEL_DARK = 0x3d4345;
const SKIN = 0xd9ac82;

/** A slab with a visible front edge. */
function slab(g: Graphics, w: number, h: number, depth: number, tier: Tier, r = 5): void {
  const p = PLATE[tier];
  const x = -w / 2;
  const y = -h / 2;
  g.roundRect(x, y + depth, w, h, r)
    .fill(p.front)
    .stroke(LINE);
  g.roundRect(x, y, w, h, r).fill(p.top).stroke(LINE);
  g.roundRect(x + 2.5, y + 2, w - 5, 2.5, 1).fill({ color: p.edge, alpha: 0.75 });
  if (tier === 0) {
    for (let i = 1; i < 4; i++) {
      const px = x + (w * i) / 4;
      g.moveTo(px, y + 3)
        .lineTo(px, y + h - 2)
        .stroke({ width: 1, color: p.front, alpha: 0.8 });
    }
  } else {
    for (const [bx, by] of [
      [x + 5, y + 7],
      [-x - 5, y + 7],
      [x + 5, -y - 5],
      [-x - 5, -y - 5],
    ]) {
      g.circle(bx, by, 1.4).fill(p.front);
    }
  }
}

/** Round version of the slab. */
function drum(g: Graphics, r: number, depth: number, tier: Tier): void {
  const p = PLATE[tier];
  g.ellipse(0, depth, r, r * 0.9)
    .fill(p.front)
    .stroke(LINE);
  g.ellipse(0, 0, r, r * 0.9)
    .fill(p.top)
    .stroke(LINE);
  g.ellipse(0, 0, r - 4, (r - 4) * 0.9).stroke({ width: 1.5, color: p.edge, alpha: 0.6 });
}

/** Sandbags along an arc (radians, 0 = right, PI/2 = front). */
function bags(g: Graphics, rx: number, ry: number, from: number, to: number, count: number): void {
  for (let i = 0; i < count; i++) {
    const a = from + ((to - from) * i) / (count - 1);
    const x = Math.cos(a) * rx;
    const y = Math.sin(a) * ry;
    g.ellipse(x, y + 2, 6.6, 4.4).fill(BAG_DARK);
    g.ellipse(x, y, 6.6, 4.4).fill(BAG).stroke({ width: 1.2, color: 0x5d4d30 });
  }
}

/** Crew member seen from above, standing behind the weapon. */
function crew(g: Graphics, y: number, jacket: number, helmet: number): void {
  g.ellipse(0, y, 9.5, 6).fill(jacket).stroke(LINE);
  g.moveTo(-7, y + 1)
    .lineTo(-2.5, y + 9)
    .moveTo(7, y + 1)
    .lineTo(2.5, y + 9)
    .stroke({ width: 3.6, color: jacket, cap: 'round' });
  g.circle(-2.5, y + 9, 1.8).fill(SKIN);
  g.circle(2.5, y + 9, 1.8).fill(SKIN);
  g.circle(0, y - 0.5, 5.4)
    .fill(helmet)
    .stroke(LINE);
  g.circle(-1.5, y - 2.3, 1.8).fill({ color: 0xffffff, alpha: 0.28 });
}

function box(g: Graphics, x: number, y: number, w: number, h: number, color: number, r = 1): void {
  g.roundRect(x, y, w, h, r).fill(color).stroke(LINE);
}

const JACKET = [0x5b5a34, 0x4c5a3a, 0x33403a];
const HELMET = [0x6f7a3e, 0x5b6a44, 0x2f3a38];

export const TOWER_ART: Readonly<Record<string, TowerArt>> = {
  MachineGun: {
    color: 0xe0c04a,
    muzzle: [25, 27, 30],
    flash: { color: 0xffb53c, core: 0xfff3c4, size: 6 },
    base(g, tier) {
      drum(g, 21, 6, tier);
      if (tier < 2) {
        bags(g, 22, 19, -0.15, Math.PI + 0.15, tier === 0 ? 7 : 8);
      } else {
        for (let i = 0; i < 7; i++) {
          const a = -0.1 + ((Math.PI + 0.2) * i) / 6;
          box(g, Math.cos(a) * 21 - 5, Math.sin(a) * 18 - 4, 10, 11, 0x454c50, 2);
        }
      }
    },
    gun(g, tier) {
      crew(g, -9, JACKET[tier], HELMET[tier]);
      box(g, -5, -3, 10, 10, STEEL_DARK, 2);
      box(g, 5, -2, 6, 7, 0x6b6a35);
      if (tier === 0) {
        box(g, -1.8, 6, 3.6, 19, STEEL);
      } else if (tier === 1) {
        box(g, -4.6, 6, 3.6, 21, STEEL);
        box(g, 1, 6, 3.6, 21, STEEL);
      } else {
        for (const x of [-6, -1.8, 2.4]) {
          box(g, x, 6, 3.6, 23, STEEL);
        }
        box(g, -7, 16, 14, 4, 0xe0c04a);
      }
      box(g, -9, 5, 18, 3.4, tier === 0 ? 0x7a603a : STEEL_DARK);
    },
  },

  Sniper: {
    color: 0x9fb28a,
    muzzle: [34, 37, 41],
    flash: { color: 0xffd28a, core: 0xffffff, size: 8 },
    base(g, tier) {
      // A raised hide: legs and a ladder under a square deck
      const p = PLATE[tier];
      for (const x of [-15, 11]) {
        box(g, x, 8, 4, 21, p.front);
      }
      g.moveTo(-13, 14)
        .lineTo(13, 27)
        .moveTo(13, 14)
        .lineTo(-13, 27)
        .stroke({ width: 2.5, color: p.front });
      slab(g, 38, 32, 5, tier, 3);
      if (tier === 0) {
        g.poly([-19, -16, -7, -16, -19, -4]).fill({ color: 0x5f7040, alpha: 0.95 });
        g.poly([19, 16, 7, 16, 19, 4]).fill({ color: 0x5f7040, alpha: 0.95 });
      } else {
        box(g, -19, 10, 38, 5, p.front);
      }
    },
    gun(g, tier) {
      crew(g, -8, [0x55643a, 0x46543a, 0x2b3230][tier], [0x4b5a30, 0x3c4a34, 0x222827][tier]);
      box(g, -2.4, -4, 4.8, 13, tier === 0 ? 0x6b4a2a : 0x2f3638);
      const reach = [34, 37, 41][tier];
      box(g, -1.4, 8, 2.8, reach - 10, STEEL_DARK);
      box(g, -2.6, reach - 5, 5.2, 5, STEEL_DARK);
      box(g, -2.2, 0, 4.4, 8 + tier, 0x23282a, 2);
      g.circle(0, 8 + tier, 2).fill(tier === 2 ? UI_COLORS.ALERT : 0x8fc4d6);
    },
  },

  Shotgun: {
    color: 0xd98a4a,
    muzzle: [20, 21, 23],
    flash: { color: 0xff9a3c, core: 0xfff0c0, size: 10 },
    base(g, tier) {
      slab(g, 46, 34, 7, tier, 9);
      if (tier === 0) {
        bags(g, 20, 15, -0.2, Math.PI + 0.2, 6);
      } else {
        // Low steel parapet with a firing gap
        const c = PLATE[tier].front;
        box(g, -23, 8, 15, 9, c, 2);
        box(g, 8, 8, 15, 9, c, 2);
        box(g, -24, -12, 6, 22, c, 2);
        box(g, 18, -12, 6, 22, c, 2);
      }
    },
    gun(g, tier) {
      crew(g, -9, [0x7a4630, 0x6a4030, 0x44302a][tier], [0x8a3a28, 0x7b3a2a, 0x2f2a28][tier]);
      box(g, -4, -4, 8, 8, 0x6b4527, 2);
      const reach = [20, 21, 23][tier];
      const w = 4 + tier * 0.7;
      box(g, -w - 0.4, 3, w, reach - 3, STEEL);
      box(g, 0.4, 3, w, reach - 3, STEEL);
      box(g, -w - 1.5, 8, w * 2 + 3, 4, tier === 2 ? 0xd98a4a : 0x6b4527);
    },
  },

  Flame: {
    color: 0xe8703a,
    muzzle: [22, 23, 25],
    flash: { color: 0xff7a28, core: 0xffe08a, size: 9 },
    base(g, tier) {
      drum(g, 22, 6, tier);
      // Scorch and two fuel drums
      g.ellipse(0, 2, 13, 11).fill({ color: 0x1f1a14, alpha: 0.5 });
      for (const x of [-15, 15]) {
        box(g, x - 5.5, -20, 11, 17, tier === 2 ? 0x6e2f1c : 0xb04a28, 4);
        g.rect(x - 5, -14, 10, 2).fill(0x5e2413);
        g.rect(x - 5, -9, 10, 2).fill(0x5e2413);
        g.ellipse(x, -19.5, 4, 1.8).fill(0xd77a52);
      }
    },
    gun(g, tier) {
      crew(g, -9, [0x6b5a3a, 0x5c4a34, 0x3a332c][tier], [0xc79a4a, 0xb08040, 0x54483a][tier]);
      g.moveTo(6, -6).quadraticCurveTo(13, 0, 4, 5).stroke({ width: 3, color: 0x2a2620 });
      box(g, -3.5, -2, 7, 12, 0xa8482a, 3);
      box(g, -2.2, 8, 4.4, 10 + tier, STEEL_DARK);
      box(g, -4, 16 + tier, 8, 5, STEEL, 2);
      g.circle(0, 22 + tier, 2.4).fill(0xffb347);
      g.circle(0, 22 + tier, 1.2).fill(0xfff0c0);
    },
  },

  Tesla: {
    color: 0x7fc8dc,
    muzzle: [13, 15, 17],
    flash: { color: 0x8fdcf0, core: 0xffffff, size: 10 },
    base(g, tier) {
      const t = Math.max(1, tier) as Tier;
      const p = PLATE[t];
      const hex = (r: number, dy: number): number[] =>
        [0, 1, 2, 3, 4, 5].flatMap(i => {
          const a = (i * Math.PI) / 3;
          return [Math.cos(a) * r, Math.sin(a) * r * 0.88 + dy];
        });
      g.poly(hex(24, 7)).fill(p.front).stroke(LINE);
      g.poly(hex(24, 0)).fill(p.top).stroke(LINE);
      g.poly(hex(18, 0)).stroke({ width: 1.5, color: p.edge, alpha: 0.6 });
      // Batteries on the front corners
      for (const x of [-19, 12]) {
        box(g, x, 9, 7, 11, 0x2c3a40, 2);
        g.rect(x + 1.5, 11, 4, 2 + tier).fill(0x8fdcf0);
      }
      g.moveTo(-15, 9)
        .lineTo(-8, 3)
        .moveTo(15, 9)
        .lineTo(8, 3)
        .stroke({ width: 2, color: 0xb5713a });
    },
    gun(g, tier) {
      // Copper coil with a charged ball, two prongs show where it is aimed
      g.circle(0, 0, 12 + tier)
        .fill(0x2c3438)
        .stroke(LINE);
      for (let i = 0; i < 3; i++) {
        g.circle(0, 0, 10 - i * 2.4).stroke({ width: 1.8, color: i % 2 ? 0x8a4f26 : 0xd08a4c });
      }
      box(g, -6.5, 7, 3, 9 + tier * 2, STEEL);
      box(g, 3.5, 7, 3, 9 + tier * 2, STEEL);
      g.circle(0, 0, 5.5 + tier)
        .fill(0x9fe4f4)
        .stroke({ width: 1.5, color: 0x2b6f80 });
      g.circle(-1.4, -1.6, 2.2).fill(0xffffff);
    },
  },

  Grenade: {
    color: 0x93ad4e,
    muzzle: [16, 17, 19],
    flash: { color: 0xffa040, core: 0xfff0c0, size: 9 },
    base(g, tier) {
      slab(g, 44, 36, 7, tier, 4);
      // Shell crate and a stack of rounds
      box(g, -21, 5, 13, 11, 0x5f7034, 1);
      for (let i = 0; i < 3; i++) {
        g.circle(-17.5 + i * 3.6, 10, 1.7).fill(0xd8b04a);
      }
      for (const [x, y] of [
        [14, 12],
        [19, 12],
        [16.5, 8],
      ]) {
        g.circle(x, y, 2.8).fill(0x55632f).stroke({ width: 1, color: INK });
      }
    },
    gun(g, tier) {
      crew(g, -11, [0x5f6e36, 0x54632f, 0x343d28][tier], [0x7d8f46, 0x65753a, 0x2f3826][tier]);
      box(g, -8, -4, 16, 9, STEEL_DARK, 2);
      const w = 10 + tier;
      const reach = [16, 17, 19][tier];
      box(g, -w / 2, -3, w, reach, 0x6f7f45, 3);
      g.ellipse(0, reach - 3, w / 2, 3.2)
        .fill(INK)
        .stroke({ width: 1.5, color: 0xa9ba6c });
      if (tier === 2) {
        box(g, -w / 2 - 1.5, 3, w + 3, 3, 0x93ad4e);
      }
    },
  },

  Sludge: {
    color: 0x9ac24a,
    muzzle: [19, 21, 23],
    flash: { color: 0xa6d84a, core: 0xe6ffb0, size: 8 },
    base(g, tier) {
      drum(g, 22, 6, tier);
      // Open vat with something in it
      g.ellipse(0, 1, 16, 13).fill(0x3e4a22).stroke(LINE);
      g.ellipse(0, 2, 13, 10).fill(0x86b23a);
      for (const [x, y, r] of [
        [-8, 5, 2.2],
        [7, 6, 1.7],
        [9, -2, 2],
        [-9, -3, 1.5],
      ]) {
        g.circle(x, y, r).fill(0xc6ea72);
      }
      box(g, 12, -21, 11, 15, tier === 2 ? 0x3c4a2a : 0x6c7a34, 3);
      g.rect(12.5, -15, 10, 2).fill(0x2c3318);
    },
    gun(g, tier) {
      crew(g, -9, [0x6f6a3a, 0x5b6238, 0x3b4230][tier], [0xb9b04a, 0x8f9a40, 0x465030][tier]);
      const reach = [19, 21, 23][tier];
      box(g, -4.5, -3, 9, 9, 0x4c5a2c, 3);
      box(g, -2.6, 5, 5.2, reach - 8, STEEL);
      box(g, -4.6, reach - 5, 9.2, 5, 0x6c7a34, 2);
      g.circle(0, reach, 2.4).fill(0xa6d84a);
    },
  },

  Floodlight: {
    color: 0xffe28a,
    muzzle: [14, 15, 17],
    flash: { color: 0xffe9b0, core: 0xffffff, size: 6 },
    base(g, tier) {
      // Three splayed legs, a generator and its cable
      const p = PLATE[tier];
      for (const [x, y] of [
        [-20, 15],
        [20, 15],
        [0, -19],
      ]) {
        g.moveTo(0, 0).lineTo(x, y).stroke({ width: 6, color: INK, cap: 'round' });
        g.moveTo(0, 0).lineTo(x, y).stroke({ width: 3.6, color: p.top, cap: 'round' });
        g.ellipse(x, y + 1, 5, 3.4)
          .fill(p.front)
          .stroke(LINE);
      }
      g.moveTo(-14, -9).quadraticCurveTo(-22, 2, -6, 3).stroke({ width: 2.2, color: 0x23241c });
      box(g, -23, -20, 16, 13, tier === 2 ? 0x3a4144 : 0x9a4a30, 2);
      g.rect(-20, -17, 10, 1.6).fill(INK);
      g.rect(-20, -13.5, 10, 1.6).fill(INK);
      g.circle(-9.5, -10, 1.5).fill(0x8fe06a);
      drum(g, 11, 4, tier);
    },
    gun(g, tier) {
      // A lamp head seen from above: housing, yoke, bright lens. Spare lamps with each tier
      const w = 13 + tier * 2;
      box(g, -w - 2, -4, w * 2 + 4, 5, STEEL_DARK, 2);
      for (const x of tier === 0 ? [0] : tier === 1 ? [-7, 7] : [-10, 0, 10]) {
        const r = tier === 0 ? 9 : 7;
        g.poly([x - r * 0.6, -8, x + r * 0.6, -8, x + r, 8, x - r, 8])
          .fill(tier === 2 ? 0x4a5256 : 0xb9a24a)
          .stroke(LINE);
        g.ellipse(x, 9, r, 3.6).fill(0xfff6d2).stroke({ width: 1.5, color: INK });
        g.ellipse(x, 9, r * 0.5, 1.8).fill(0xffffff);
      }
    },
  },
};

const FALLBACK = TOWER_ART['MachineGun'];

export function towerArt(type: string): TowerArt {
  return TOWER_ART[type] ?? FALLBACK;
}

/** Distance from a tower's centre to its muzzle. */
export function muzzleDistance(type: string, level: number): number {
  return towerArt(type).muzzle[towerTier(level)];
}

/** One lit bar per level under the tower, so upgrades can be counted at normal zoom. */
export function drawLevelPips(g: Graphics, level: number, max = 5): void {
  const w = 5;
  const gap = 2;
  const x0 = -(max * w + (max - 1) * gap) / 2;
  g.roundRect(x0 - 2, 25, max * (w + gap) + 2, 7, 2).fill({ color: INK, alpha: 0.8 });
  for (let i = 0; i < max; i++) {
    g.rect(x0 + i * (w + gap), 27, w, 3).fill(i < level ? UI_COLORS.ACCENT : 0x4a4c3e);
  }
}
