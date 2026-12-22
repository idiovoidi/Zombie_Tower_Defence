import { Graphics } from 'pixi.js';
import type { AbilityId } from '../../config/abilityConfig';
import { UI_COLORS } from '../../config/uiTheme';
import type { CampUpgradeId } from '../../managers/CampUpgradeManager';

/** Points of a five-pointed star centred on (x, y). */
export function starPoints(x: number, y: number, size: number): number[] {
  const points: number[] = [];
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? size : size * 0.42;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    points.push(x + Math.cos(a) * r, y + Math.sin(a) * r);
  }
  return points;
}

/** A row of stars, `filled` of them lit, starting at (x, y) as the first star's centre. */
export function drawStars(
  g: Graphics,
  x: number,
  y: number,
  filled: number,
  total = 3,
  size = 8
): Graphics {
  for (let i = 0; i < total; i++) {
    const lit = i < filled;
    g.poly(starPoints(x + i * size * 2.4, y, size))
      .fill(lit ? UI_COLORS.ACCENT : UI_COLORS.INK)
      .stroke({ width: 1.5, color: lit ? 0x6e4710 : UI_COLORS.LINE });
  }
  return g;
}

export function survivorIcon(): Graphics {
  const g = new Graphics();
  g.circle(0, -7, 5).fill(UI_COLORS.TEXT);
  g.poly([-9, 11, -8, 2, -4, -1, 4, -1, 8, 2, 9, 11]).fill(UI_COLORS.TEXT);
  return g;
}

export function cashIcon(): Graphics {
  const g = new Graphics();
  g.roundRect(-12, -8, 24, 16, 2).fill(UI_COLORS.ACCENT);
  g.circle(0, 0, 4.5).fill(0x6e4710);
  g.rect(-10, -6, 3, 3).fill(0x6e4710);
  g.rect(7, 3, 3, 3).fill(0x6e4710);
  return g;
}

export function gearIcon(color: number = UI_COLORS.TEXT): Graphics {
  const g = new Graphics();
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    g.circle(Math.cos(a) * 7.5, Math.sin(a) * 7.5, 2.4).fill(color);
  }
  g.circle(0, 0, 7).fill(color);
  g.circle(0, 0, 3).fill(UI_COLORS.INK);
  return g;
}

export function speakerIcon(on: boolean, color: number = UI_COLORS.TEXT): Graphics {
  const g = new Graphics();
  g.poly([-9, -3, -5, -3, 0, -8, 0, 8, -5, 3, -9, 3]).fill(color);
  if (on) {
    g.moveTo(3, -4).quadraticCurveTo(6, 0, 3, 4).stroke({ width: 2, color });
    g.moveTo(6, -7).quadraticCurveTo(11, 0, 6, 7).stroke({ width: 2, color });
  } else {
    g.moveTo(3, -4).lineTo(10, 4).moveTo(10, -4).lineTo(3, 4).stroke({ width: 2, color });
  }
  return g;
}

interface ZombieLook {
  skin: number;
  /** Head size against a walker. */
  scale: number;
  extra?: (g: Graphics) => void;
}

const ZOMBIE_LOOKS: Readonly<Record<string, ZombieLook>> = {
  Basic: { skin: 0x7f9a5a, scale: 1 },
  Fast: {
    skin: 0xb78a5a,
    scale: 0.92,
    extra: g => g.poly([-11, -4, 11, -7, 11, -4, -11, -1]).fill(0xb2382a),
  },
  Tank: {
    skin: 0x6d8a62,
    scale: 1.18,
    extra: g => g.rect(-10, 5, 20, 4).fill(0x3d4a36),
  },
  Armored: {
    skin: 0x7f9a5a,
    scale: 1,
    extra: g => g.poly([-11, -1, -10, -9, -4, -12, 4, -12, 10, -9, 11, -1]).fill(0x8b9096),
  },
  Swarm: { skin: 0x9aa84e, scale: 0.72 },
  Stealth: {
    skin: 0x5b5f78,
    scale: 0.96,
    extra: g => g.poly([-11, 2, -9, -9, 0, -13, 9, -9, 11, 2, 7, -4, -7, -4]).fill(0x2f3145),
  },
  Mechanical: {
    skin: 0x8f9aa3,
    scale: 1,
    extra: g => {
      g.rect(-1, -15, 2, 5).fill(0x5c656d);
      g.circle(0, -15, 2).fill(0xe2553a);
    },
  },
  Boss: {
    skin: 0x9c4a3c,
    scale: 1.2,
    extra: g => g.poly([-9, -7, -9, -15, -4, -10, 0, -16, 4, -10, 9, -15, 9, -7]).fill(0xf2a93b),
  },
  // Named bosses, by their id
  sergeant: {
    skin: 0x7c9160,
    scale: 1.1,
    extra: g => {
      g.ellipse(0, -8, 15, 3).fill(0x5b4b2a);
      g.poly([-7, -9, -6, -17, 0, -15, 6, -17, 7, -9]).fill(0x6e5c36);
      g.rect(-7, -11, 14, 2).fill(0xb23a28);
    },
  },
  antlers: {
    skin: 0x7d6848,
    scale: 1.05,
    extra: g => {
      for (const s of [-1, 1]) {
        g.moveTo(s * 4, -9)
          .lineTo(s * 9, -17)
          .moveTo(s * 7, -13)
          .lineTo(s * 13, -14)
          .stroke({ width: 2.4, color: 0xd9c79c, cap: 'round' });
      }
    },
  },
  roadkill: {
    skin: 0x9a7f63,
    scale: 1.05,
    extra: g => {
      g.poly([-10, -4, -9, -12, 0, -15, 9, -12, 10, -4]).fill(0xc8452c);
      g.rect(-2, -15, 4, 11).fill(0xf4ead0);
      g.moveTo(-9, -9).lineTo(-14, -16).moveTo(9, -9).lineTo(14, -16);
      g.stroke({ width: 2.6, color: 0xd9d2b8, cap: 'round' });
    },
  },
  lollipop: {
    skin: 0x9bb08a,
    scale: 1,
    extra: g => {
      g.poly([-10, -5, -8, -13, 8, -13, 10, -5]).fill(0xf2efe2);
      g.rect(-10, -7, 23, 2.4).fill(0x2a3a5a);
      g.rect(13, -8, 2, 20).fill(0xf2efe2);
      g.circle(14, -11, 6.5).fill(0xd8301f).stroke({ width: 1.4, color: 0xf6f2e6 });
    },
  },
  landlord: {
    skin: 0xa89a86,
    scale: 1,
    extra: g => {
      g.rect(-12, -9, 24, 2.6).fill(0x1d1a22);
      g.rect(-7, -20, 14, 12).fill(0x26222e);
      g.rect(-7, -12, 14, 2.6).fill(0x8c2f3a);
      g.circle(4, -2, 4).stroke({ width: 1.3, color: 0xe8c45a });
    },
  },
  ironside: {
    skin: 0x87929a,
    scale: 1.1,
    extra: g => {
      g.roundRect(-10, -12, 20, 22, 3).fill(0x87929a).stroke({ width: 1.4, color: 0x2a3034 });
      g.rect(-7, -4, 14, 3.4).fill(0x14150f);
      g.rect(-4, -3.2, 3, 1.6).fill(0xffb03a);
      g.rect(2, -3.2, 3, 1.6).fill(0xffb03a);
    },
  },
  foreman: {
    skin: 0x8f9a86,
    scale: 1.05,
    extra: g => {
      g.poly([-10, -6, -8, -14, 0, -16, 8, -14, 10, -6]).fill(0xffc23d);
      g.rect(-12, -7, 24, 2.6).fill(0xd99a1e);
      g.circle(-4, -1, 3.6).fill(0x1b2a30).stroke({ width: 1.2, color: 0x8a5a2a });
      g.circle(4, -1, 3.6).fill(0x1b2a30).stroke({ width: 1.2, color: 0x8a5a2a });
    },
  },
  twins: {
    skin: 0x8a9a70,
    scale: 1.05,
    extra: g => {
      g.poly([-9, -6, -9, -14, 9, -15, 9, -7]).fill(0x6a3a1c);
      g.rect(-9, 9, 18, 3).fill(0xb8392c);
    },
  },
  bogmother: {
    skin: 0x6d8c42,
    scale: 1.15,
    extra: g => {
      for (const x of [-9, -6, 6, 9]) {
        g.rect(x - 1, -8, 2, 17).fill(0x2f4a1e);
      }
      g.ellipse(0, -10, 11, 3).fill(0x3f7a3a);
      g.circle(0, -12, 3).fill(0xf0b6cf);
    },
  },
  zero: {
    skin: 0xc4cfc0,
    scale: 1.1,
    extra: g => {
      g.ellipse(0, -10, 9, 5.5).fill(0xe08a94);
      for (const x of [-4, 0, 4]) {
        g.rect(x - 0.6, -14, 1.2, 7).fill(0xa84a5a);
      }
    },
  },
  NecroTank: {
    skin: 0x6f5a86,
    scale: 1.2,
    extra: g => g.poly([-9, -7, -12, -15, -4, -10, 4, -10, 12, -15, 9, -7]).fill(0xd9d2b8),
  },
};

/** A zombie's face, so a wave can be read at a glance. About 24 px across. */
export function zombieIcon(type: string): Graphics {
  const look = ZOMBIE_LOOKS[type] ?? ZOMBIE_LOOKS['Basic'];
  const g = new Graphics();
  g.roundRect(-9, -10, 18, 16, 6).fill(look.skin);
  g.roundRect(-6, 2, 12, 8, 2).fill(look.skin);
  g.circle(-4, -2, 2.8).fill(0x14150f);
  g.circle(4, -2, 2.8).fill(0x14150f);
  const eye = type === 'NecroTank' ? 0xb48cff : 0xe2553a;
  g.circle(-4, -2, 1.1).fill(eye);
  g.circle(4, -2, 1.1).fill(eye);
  g.rect(-5, 5, 10, 2).fill(0x14150f);
  g.rect(-3, 5, 1.6, 2).fill(0xece5cf);
  g.rect(1.4, 5, 1.6, 2).fill(0xece5cf);
  look.extra?.(g);
  g.scale.set(look.scale);
  return g;
}

export function abilityIcon(id: AbilityId): Graphics {
  const g = new Graphics();
  if (id === 'airstrike') {
    g.poly([-3, -14, 3, -14, 7, -8, -7, -8]).fill(0x8b9096);
    g.ellipse(0, 1, 6.5, 10).fill(0x5c6b45).stroke({ width: 1.5, color: 0x2c351f });
    g.rect(-6, -3, 12, 3).fill(UI_COLORS.ACCENT);
    g.poly([-11, 15, -4, 11, 0, 16, 4, 11, 11, 15]).fill(UI_COLORS.ALERT);
  } else if (id === 'barricade') {
    for (const [x, y] of [
      [-11, 9],
      [0, 9],
      [11, 9],
      [-5.5, 1],
      [5.5, 1],
      [0, -7],
    ]) {
      g.roundRect(x - 6.5, y - 4, 13, 8, 3.5)
        .fill(0xb39a6c)
        .stroke({ width: 1.5, color: 0x5c4a2a });
    }
  } else {
    g.poly([-13, 9, 3, -7, 7, -3, -9, 13]).fill(0x8a6a42);
    g.poly([-2, -12, 6, -15, 14, -7, 11, 1, 7, -3, 3, -7]).fill(0x9aa0a4);
  }
  return g;
}

/** Drawings for the five camp buildings, about 120 x 90, centred. */
export function campBuildingArt(id: CampUpgradeId, level: number): Graphics {
  const g = new Graphics();
  const wood = 0x7a5c39;
  const woodDark = 0x4f3a22;
  const tin = 0x7d8386;
  const canvas = 0x66743d;
  g.ellipse(0, 40, 62, 9).fill({ color: 0x000000, alpha: 0.35 });
  switch (id) {
    case 'walls': {
      const h = 34 + level * 9;
      for (let i = -5; i <= 5; i++) {
        const top = 38 - h - (i % 2 === 0 ? 4 : 0);
        g.poly([
          i * 11 - 5,
          38,
          i * 11 - 5,
          top + 6,
          i * 11,
          top,
          i * 11 + 5,
          top + 6,
          i * 11 + 5,
          38,
        ])
          .fill(i % 3 === 0 ? tin : wood)
          .stroke({ width: 1.5, color: woodDark });
      }
      g.rect(-60, 38 - h * 0.4, 120, 5).fill(woodDark);
      break;
    }
    case 'scavengers': {
      g.poly([-44, 26, -44, 4, -18, 4, -10, -12, 26, -12, 36, 8, 48, 10, 48, 26])
        .fill(0xa65a2e)
        .stroke({ width: 2, color: 0x4b2512 });
      g.poly([-14, 2, -7, -8, 6, -8, 6, 2]).fill(0x9fc0c4);
      g.poly([10, 2, 10, -8, 23, -8, 28, 2]).fill(0x9fc0c4);
      for (const x of [-26, 30]) {
        g.circle(x, 28, 11).fill(0x1b1b18);
        g.circle(x, 28, 5).fill(tin);
      }
      for (let i = 0; i <= level; i++) {
        g.roundRect(-42 + i * 13, -10 - (i % 2) * 9, 14, 13, 2)
          .fill(i % 2 ? 0x8a6a42 : canvas)
          .stroke({ width: 1.5, color: woodDark });
      }
      break;
    }
    case 'cache': {
      const crates: Array<[number, number]> = [
        [-34, 16],
        [-6, 16],
        [22, 16],
        [-20, -8],
        [8, -8],
        [-6, -32],
      ];
      for (const [x, y] of crates.slice(0, 3 + level)) {
        g.rect(x - 13, y, 26, 23)
          .fill(0x927044)
          .stroke({ width: 2, color: woodDark });
        g.moveTo(x - 13, y)
          .lineTo(x + 13, y + 23)
          .stroke({ width: 2, color: woodDark });
      }
      break;
    }
    case 'workshop': {
      g.rect(-46, -8, 92, 46).fill(0x4a4d44).stroke({ width: 2, color: 0x23251e });
      g.poly([-54, -8, -40, -30, 40, -30, 54, -8]).fill(tin).stroke({ width: 2, color: 0x3a3e40 });
      g.rect(-34, 4, 30, 34).fill(0x23251e);
      g.rect(8, 6, 28, 16).fill(level > 0 ? 0xffd27a : 0x23251e);
      for (let i = 0; i < level; i++) {
        g.rect(-30 + i * 9, 10, 4, 24).fill(0xb9b2a0);
      }
      g.circle(40, -36, 5).fill({ color: 0x9a9a92, alpha: 0.6 });
      g.circle(47, -45, 7).fill({ color: 0x9a9a92, alpha: 0.4 });
      break;
    }
    case 'radio': {
      const top = -26 - level * 7;
      g.moveTo(-18, 38).lineTo(0, top).lineTo(18, 38).stroke({ width: 4, color: tin });
      for (let y = 26; y > top + 16; y -= 14) {
        const half = (18 * (y - top)) / (38 - top);
        g.moveTo(-half, y)
          .lineTo(half, y - 9)
          .stroke({ width: 2, color: tin });
      }
      g.circle(0, top, 5).fill(UI_COLORS.ALERT);
      for (let i = 0; i < level; i++) {
        const r = 14 + i * 9;
        g.moveTo(Math.cos(-0.7) * r, top + Math.sin(-0.7) * r)
          .arc(0, top, r, -0.7, 0.7)
          .stroke({ width: 3, color: UI_COLORS.ACCENT });
      }
      g.rect(-46, 18, 24, 20).fill(canvas).stroke({ width: 2, color: 0x363f1e });
      break;
    }
  }
  return g;
}
