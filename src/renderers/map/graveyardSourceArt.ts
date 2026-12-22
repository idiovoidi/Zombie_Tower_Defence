import type { Graphics } from 'pixi.js';
import { INK, LINE, tint } from './barrierArt';
import type { GraveyardStyle, SourceKind } from './graveyardStyles';

/**
 * The building each level's horde walks out of, about 76 px wide. All of them share one glowing
 * doorway, standing on DOOR, right where the zombies appear.
 */

export const DOOR = { x: 40, y: 117, w: 24, h: 34 } as const;

/** Black opening with the level's sick light in it. */
function mouth(
  g: Graphics,
  glow: number,
  arched = true,
  w: number = DOOR.w,
  h: number = DOOR.h
): void {
  const { x, y } = DOOR;
  const shape = (grow: number): void => {
    const l = x - w / 2 - grow;
    const t = y - h - grow;
    if (arched) {
      g.moveTo(l, y)
        .lineTo(l, t + w / 2)
        .quadraticCurveTo(l, t, x, t)
        .quadraticCurveTo(x + w / 2 + grow, t, x + w / 2 + grow, t + w / 2)
        .lineTo(x + w / 2 + grow, y)
        .closePath();
    } else {
      g.rect(l, t, w + grow * 2, h + grow);
    }
  };
  shape(0);
  g.fill(0x090c08).stroke({ width: 2, color: INK });
  // Light rising from the stairs below
  for (let i = 0; i < 5; i++) {
    const hh = h * (0.72 - i * 0.14);
    const ww = w - 3 - i * 2;
    g.rect(x - ww / 2, y - hh, ww, hh).fill({ color: glow, alpha: 0.13 });
  }
  for (let i = 0; i < 3; i++) {
    g.rect(x - w / 2 + 2, y - 3 - i * 5, w - 4, 1.6).fill({ color: 0x000000, alpha: 0.45 });
  }
}

/** Rows of joints over a wall. */
function courses(g: Graphics, x: number, y: number, w: number, h: number, row = 8, gap = 13): void {
  for (let r = 1; r * row < h; r++) {
    g.moveTo(x, y + r * row).lineTo(x + w, y + r * row);
    for (let bx = r % 2 ? gap * 0.5 : gap; bx < w; bx += gap) {
      g.moveTo(x + bx, y + (r - 1) * row).lineTo(x + bx, y + r * row);
    }
  }
  g.stroke({ width: 1, color: INK, alpha: 0.28 });
}

function crack(g: Graphics, pts: number[]): void {
  g.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) {
    g.lineTo(pts[i], pts[i + 1]);
  }
  g.stroke({ width: 1.6, color: INK, alpha: 0.7 });
}

function growth(
  g: Graphics,
  color: number,
  spots: ReadonlyArray<readonly [number, number, number]>
): void {
  for (const [x, y, r] of spots) {
    g.ellipse(x, y, r, r * 0.55).fill(tint(color, -0.25));
    g.ellipse(x - 1, y - 1, r * 0.75, r * 0.4).fill(color);
    g.moveTo(x - r * 0.4, y)
      .lineTo(x - r * 0.4, y + r * 1.2)
      .moveTo(x + r * 0.35, y)
      .lineTo(x + r * 0.35, y + r * 0.8)
      .stroke({ width: 1.8, color, cap: 'round' });
  }
}

const SOURCES: Record<SourceKind, (g: Graphics, s: GraveyardStyle) => void> = {
  crypt(g, s) {
    const c = s.stone;
    g.rect(4, 107, 72, 10).fill(tint(c, -0.35)).stroke(LINE);
    g.rect(9, 62, 62, 46).fill(c).stroke(LINE);
    g.rect(10, 62, 60, 6).fill(tint(c, -0.35));
    courses(g, 10, 68, 60, 40);
    g.poly([3, 63, 40, 34, 77, 63]).fill(tint(c, 0.12)).stroke({ width: 2, color: INK });
    g.poly([16, 59, 40, 41, 64, 59]).fill(tint(c, -0.3));
    // Skull in the gable
    g.circle(40, 52, 5).fill(0xe4dfc8).stroke({ width: 1.2, color: INK });
    g.circle(38, 52, 1.3).fill(INK);
    g.circle(42, 52, 1.3).fill(INK);
    for (const x of [11, 61]) {
      g.rect(x, 66, 8, 42).fill(tint(c, 0.2)).stroke(LINE);
      g.rect(x - 2, 63, 12, 5)
        .fill(tint(c, 0.3))
        .stroke(LINE);
      g.rect(x - 2, 104, 12, 5)
        .fill(tint(c, 0.05))
        .stroke(LINE);
    }
    g.rect(38, 27, 4, 12).fill(tint(c, 0.1)).stroke(LINE);
    g.rect(34.5, 30, 11, 3.6).fill(tint(c, 0.1)).stroke(LINE);
    mouth(g, s.glow);
    // The slab that used to seal it
    g.poly([54, 118, 60, 88, 72, 91, 68, 120]).fill(tint(c, -0.1)).stroke(LINE);
    crack(g, [60, 98, 65, 104, 63, 112]);
    crack(g, [22, 66, 26, 74, 23, 82]);
    if (s.growth) {
      growth(g, s.growth, [
        [18, 54, 9],
        [66, 60, 8],
        [12, 105, 7],
      ]);
    }
  },
  barrow(g, s) {
    const turf = s.growth ?? 0x4f7a45;
    g.moveTo(1, 116)
      .quadraticCurveTo(4, 40, 40, 38)
      .quadraticCurveTo(76, 40, 79, 116)
      .closePath()
      .fill(tint(turf, -0.35))
      .stroke({ width: 2, color: INK });
    g.moveTo(8, 92)
      .quadraticCurveTo(14, 47, 40, 43)
      .quadraticCurveTo(60, 46, 67, 70)
      .quadraticCurveTo(40, 50, 8, 92)
      .closePath()
      .fill(turf);
    // Ring stones on the crown
    for (const [x, y, w, h] of [
      [20, 56, 9, 17],
      [40, 45, 11, 21],
      [60, 56, 9, 16],
    ]) {
      g.poly([
        x - w / 2,
        y,
        x - w * 0.4,
        y - h * 0.85,
        x + w * 0.15,
        y - h,
        x + w / 2,
        y - h * 0.7,
        x + w / 2,
        y,
      ])
        .fill(s.stone)
        .stroke(LINE);
    }
    for (const x of [20, 53]) {
      g.poly([x, 118, x + 1, 82, x + 8, 80, x + 9, 118])
        .fill(s.stone)
        .stroke(LINE);
    }
    g.poly([13, 84, 16, 72, 63, 70, 68, 82, 60, 86]).fill(tint(s.stone, 0.14)).stroke(LINE);
    mouth(g, s.glow, false, 23, 32);
    // Roots feeling their way down over the lintel
    for (const [x, dx, len] of [
      [24, -5, 34],
      [46, 4, 20],
      [60, 6, 38],
    ]) {
      g.moveTo(x, 66)
        .quadraticCurveTo(x + dx, 66 + len * 0.5, x + dx * 0.4, 66 + len)
        .stroke({ width: 3.4, color: 0x3b2c1f, cap: 'round' });
    }
    growth(g, turf, [
      [22, 74, 7],
      [57, 73, 6],
    ]);
  },
  bus(g, s) {
    const c = 0xc9932f;
    g.ellipse(42, 118, 42, 6).fill({ color: 0x000000, alpha: 0.35 });
    for (const x of [16, 66]) {
      g.circle(x, 113, 8).fill(0x222322).stroke(LINE);
      g.circle(x, 113, 3.2).fill(0x77756f);
    }
    g.poly([3, 111, 3, 66, 9, 58, 74, 60, 79, 67, 80, 111])
      .fill(c)
      .stroke({ width: 2, color: INK });
    g.poly([5, 66, 10, 60, 73, 62, 77, 68]).fill(tint(c, 0.3));
    g.rect(4, 96, 75, 4).fill(0x2a2a24);
    // Windows, one still in one piece
    for (const [x, whole] of [
      [8, 0],
      [57, 1],
      [68, 0],
    ]) {
      g.rect(x, 72, 10, 15)
        .fill(whole ? 0x7f9c9c : 0x141712)
        .stroke(LINE);
      if (!whole) {
        g.poly([x + 1, 86, x + 1, 80, x + 4, 86]).fill(0x9fb8b6);
        g.poly([x + 9, 73, x + 9, 79, x + 5, 73]).fill(0x9fb8b6);
      }
    }
    g.poly([5, 111, 5, 101, 21, 104, 30, 111]).fill({ color: 0x7a3f1f, alpha: 0.85 });
    g.poly([80, 90, 80, 111, 62, 111, 70, 100]).fill({ color: 0x7a3f1f, alpha: 0.75 });
    mouth(g, s.glow, false, 25, 46);
    // Folding door torn off its track
    g.poly([53, 116, 57, 75, 65, 79, 63, 119]).fill(tint(c, -0.25)).stroke(LINE);
    g.poly([56, 96, 58, 80, 63, 83, 62, 98]).fill(0x141712);
    // Dragging hands all the way down the side
    for (const x of [9, 13, 17]) {
      g.moveTo(x, 88)
        .lineTo(x + 2, 99)
        .stroke({ width: 1.8, color: 0x6d1f18, alpha: 0.85, cap: 'round' });
    }
    g.rect(24, 48, 34, 9).fill(0x26251f).stroke(LINE);
    for (let i = 0; i < 5; i++) {
      g.rect(28 + i * 5.6, 51, 3.6, 3.4).fill({ color: i === 2 ? 0x5a4d28 : 0xe0b23c, alpha: 0.9 });
    }
  },
  morgueTent(g, s) {
    const c = 0x7b8460;
    g.ellipse(40, 118, 42, 6).fill({ color: 0x000000, alpha: 0.3 });
    g.poly([3, 116, 7, 74, 73, 74, 77, 116]).fill(tint(c, -0.2)).stroke({ width: 2, color: INK });
    g.poly([1, 77, 14, 44, 66, 44, 79, 77]).fill(c).stroke({ width: 2, color: INK });
    g.poly([14, 44, 66, 44, 68, 50, 12, 50]).fill(tint(c, 0.22));
    for (const x of [27, 53]) {
      g.moveTo(x, 45)
        .lineTo(x < 40 ? x - 5 : x + 5, 76)
        .stroke({ width: 1.4, color: INK, alpha: 0.4 });
    }
    // Red cross on a white field, crossed out by somebody
    g.roundRect(29, 51, 22, 20, 3).fill(0xe6e1cf).stroke(LINE);
    g.rect(37.5, 54, 5, 14).fill(0xb03325);
    g.rect(33, 58.5, 14, 5).fill(0xb03325);
    g.moveTo(28, 72).lineTo(53, 50).stroke({ width: 3, color: INK });
    mouth(g, s.glow, false, 26, 37);
    g.poly([27, 80, 27, 117, 17, 117]).fill(tint(c, 0.15)).stroke(LINE);
    g.poly([53, 80, 53, 117, 63, 117]).fill(tint(c, 0.15)).stroke(LINE);
    for (const [x, tx] of [
      [3, -1],
      [77, 81],
    ]) {
      g.moveTo(x, 78).lineTo(tx, 116).stroke({ width: 1.6, color: 0xc9bd98 });
    }
    // Quarantine tape
    g.poly([4, 96, 24, 92, 24, 97, 4, 101]).fill(0xe0b23c).stroke({ width: 1, color: INK });
    g.poly([56, 95, 76, 99, 76, 104, 56, 100]).fill(0xe0b23c).stroke({ width: 1, color: INK });
  },
  church(g, s) {
    const c = s.stone;
    // Bell tower with its top gone
    g.poly([4, 116, 4, 34, 10, 28, 14, 38, 20, 26, 26, 36, 26, 116]).fill(tint(c, -0.12)).stroke({
      width: 2,
      color: INK,
    });
    courses(g, 5, 42, 20, 74, 9, 11);
    g.moveTo(10, 62)
      .lineTo(10, 52)
      .quadraticCurveTo(15, 45, 20, 52)
      .lineTo(20, 62)
      .closePath()
      .fill(0x11140f)
      .stroke(LINE);
    g.poly([22, 117, 22, 62, 46, 32, 76, 66, 76, 117]).fill(c).stroke({ width: 2, color: INK });
    g.moveTo(22, 63)
      .lineTo(46, 33)
      .lineTo(76, 67)
      .stroke({ width: 4, color: tint(c, 0.25) });
    g.moveTo(20, 61).lineTo(46, 29).lineTo(78, 65).stroke({ width: 1.5, color: INK });
    courses(g, 23, 82, 52, 34, 9);
    // Rose window, half its glass left
    g.circle(48, 62, 11).fill(0x11140f).stroke({ width: 2, color: INK });
    [0x8c3b4a, 0x3f6f9a, 0xc08a35, 0x11140f, 0x4f7f58, 0x11140f].forEach((color, i) => {
      const a = (i * Math.PI) / 3;
      g.circle(48 + Math.cos(a) * 6, 62 + Math.sin(a) * 6, 3).fill(color);
    });
    g.circle(48, 62, 2.4).fill({ color: s.glow, alpha: 0.9 });
    mouth(g, s.glow);
    g.moveTo(28, 116)
      .lineTo(28, 94)
      .quadraticCurveTo(28, 80, 40, 80)
      .quadraticCurveTo(52, 80, 52, 94)
      .lineTo(52, 116)
      .stroke({ width: 3, color: tint(c, 0.3) });
    crack(g, [66, 60, 62, 72, 68, 84, 63, 96]);
    g.poly([58, 119, 62, 110, 70, 107, 77, 112, 80, 119]).fill(tint(c, -0.2)).stroke(LINE);
  },
  mine(g, s) {
    const c = s.fenceColor;
    g.poly([0, 117, 3, 78, 12, 58, 24, 52, 32, 36, 48, 33, 57, 46, 68, 54, 76, 80, 80, 117])
      .fill(tint(c, -0.15))
      .stroke({ width: 2, color: INK });
    g.poly([12, 58, 24, 52, 32, 36, 48, 33, 44, 48, 30, 62, 20, 76]).fill(tint(c, 0.2));
    g.poly([57, 46, 68, 54, 76, 80, 80, 117, 62, 117, 64, 78]).fill(tint(c, -0.4));
    crack(g, [66, 60, 62, 70, 68, 80]);
    crack(g, [12, 84, 17, 92, 13, 102]);
    mouth(g, s.glow, false, 27, 38);
    // Pit props, one split
    const wood = 0x8d6a42;
    for (const x of [23, 51]) {
      g.rect(x, 76, 7, 42).fill(wood).stroke(LINE);
    }
    g.poly([17, 80, 18, 70, 63, 68, 65, 78]).fill(tint(wood, 0.12)).stroke(LINE);
    g.poly([27, 68, 27, 57, 54, 55, 54, 66]).fill(tint(wood, -0.2)).stroke(LINE);
    // Skull nailed to the board
    g.circle(40, 61, 4.2).fill(0xe4dfc8).stroke({ width: 1.2, color: INK });
    g.circle(38.4, 61, 1.1).fill(INK);
    g.circle(41.6, 61, 1.1).fill(INK);
    // Tipped ore cart
    g.poly([60, 103, 80, 99, 77, 114, 64, 116]).fill(0x5d6264).stroke(LINE);
    g.circle(66, 117, 3.4).fill(0x2b2d2e).stroke(LINE);
    g.circle(75, 115, 3.4).fill(0x2b2d2e).stroke(LINE);
  },
  crematorium(g, s) {
    const c = 0x7c4a3b;
    for (const [x, top, w] of [
      [58, 6, 13],
      [14, 26, 11],
    ]) {
      g.poly([x, 70, x + 1.5, top, x + w - 1.5, top, x + w, 70])
        .fill(tint(c, -0.1))
        .stroke({
          width: 2,
          color: INK,
        });
      g.rect(x - 1, top - 2, w + 2, 6)
        .fill(0x4a4c4b)
        .stroke(LINE);
      for (const at of [0.35, 0.65]) {
        g.rect(x + 0.6, top + (70 - top) * at, w - 1.2, 3).fill(0x3d3f3e);
      }
    }
    g.rect(4, 64, 73, 53).fill(c).stroke({ width: 2, color: INK });
    courses(g, 5, 66, 71, 51, 7, 12);
    g.rect(1, 58, 79, 9).fill(0x6c7073).stroke(LINE);
    g.rect(2, 59, 77, 2.5).fill({ color: 0xffffff, alpha: 0.18 });
    mouth(g, s.glow, true, 28, 40);
    g.moveTo(26, 116)
      .lineTo(26, 90)
      .quadraticCurveTo(26, 74, 40, 74)
      .quadraticCurveTo(54, 74, 54, 90)
      .lineTo(54, 116)
      .stroke({ width: 4, color: 0x54585a });
    // Furnace grates still burning
    for (const x of [9, 60]) {
      g.rect(x, 86, 12, 14).fill(0x1a1310).stroke(LINE);
      g.rect(x + 1, 92, 10, 7).fill({ color: s.glow, alpha: 0.8 });
      for (let k = 1; k < 4; k++) {
        g.rect(x + k * 3 - 0.6, 86, 1.4, 14).fill(INK);
      }
    }
  },
  chapel(g, s) {
    const c = 0xb7a88a;
    g.rect(33, 26, 14, 30).fill(tint(c, -0.1)).stroke(LINE);
    g.rect(36, 32, 8, 11).fill(0x17150f);
    g.ellipse(40, 39, 3, 3.4).fill(0xc08a35);
    g.poly([29, 28, 40, 6, 51, 28]).fill(0x5a4a3c).stroke({ width: 2, color: INK });
    g.moveTo(40, 7).lineTo(42, -3).moveTo(37.5, 1).lineTo(45, 3).stroke({ width: 2.4, color: INK });
    g.rect(9, 68, 62, 49).fill(c).stroke({ width: 2, color: INK });
    for (let y = 74; y < 116; y += 6) {
      g.moveTo(10, y).lineTo(70, y);
    }
    g.stroke({ width: 1, color: INK, alpha: 0.3 });
    g.poly([2, 72, 40, 42, 78, 72, 73, 76, 40, 50, 7, 76]).fill(0x6b5644).stroke(LINE);
    g.poly([14, 71, 40, 51, 66, 71]).fill(tint(c, 0.12));
    g.circle(40, 63, 5).fill({ color: s.glow, alpha: 0.85 }).stroke(LINE);
    for (const x of [13, 57]) {
      g.rect(x, 82, 10, 17).fill({ color: s.glow, alpha: 0.75 }).stroke(LINE);
      g.poly([x - 2, 86, x + 12, 90, x + 12, 94, x - 2, 90])
        .fill(0x7b5b3a)
        .stroke({ width: 1, color: INK });
    }
    mouth(g, s.glow, true, 24, 36);
    g.poly([53, 118, 56, 84, 64, 88, 63, 121]).fill(0x6b4a30).stroke(LINE);
    g.moveTo(16, 60).lineTo(24, 62).lineTo(20, 70).stroke({ width: 1.6, color: INK, alpha: 0.6 });
  },
  vault(g, s) {
    const c = s.stone;
    g.rect(3, 48, 75, 69).fill(tint(c, -0.15)).stroke({ width: 2, color: INK });
    g.rect(4, 48, 73, 8).fill(tint(c, 0.3));
    for (const x of [22, 58]) {
      g.moveTo(x, 57).lineTo(x, 116).stroke({ width: 1.4, color: INK, alpha: 0.4 });
    }
    // Hazard strip
    g.rect(4, 58, 73, 7).fill(0xdba632);
    for (let x = 6; x < 74; x += 10) {
      g.poly([x, 65, x + 5, 65, x + 9, 58, x + 4, 58]).fill(INK);
    }
    g.rect(3, 58, 75, 7).stroke({ width: 1.2, color: INK });
    // Round blast door, burst from the inside
    g.circle(40, 96, 25).fill(tint(c, -0.4)).stroke({ width: 2, color: INK });
    g.circle(40, 96, 21).fill(tint(c, -0.05)).stroke(LINE);
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4 + 0.4;
      g.circle(40 + Math.cos(a) * 23, 96 + Math.sin(a) * 23, 1.6).fill(tint(c, 0.4));
    }
    mouth(g, s.glow, true, 28, 36);
    g.poly([52, 119, 56, 82, 66, 86, 74, 104, 68, 121]).fill(tint(c, 0.1)).stroke(LINE);
    g.circle(63, 103, 5).fill(tint(c, -0.35)).stroke(LINE);
    for (const x of [10, 70]) {
      g.roundRect(x - 4, 40, 8, 8, 2)
        .fill(0xc23a2a)
        .stroke(LINE);
    }
    if (s.growth) {
      growth(g, s.growth, [
        [14, 76, 7],
        [26, 110, 6],
      ]);
    }
  },
};

export function drawGraveyardSource(g: Graphics, style: GraveyardStyle): void {
  SOURCES[style.source](g, style);
}
