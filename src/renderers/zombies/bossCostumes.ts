import type { Graphics } from 'pixi.js';
import type { BossId } from '../../config/bosses';
import type { HumanoidPartOptions } from './HumanoidPartBuilder';
import type { HumanoidRigParts, RigLimb } from './rig/HumanoidRig';
import type { HumanoidRigLayout } from './rig/humanoidRigLayout';

/**
 * What the named bosses wear. The rig faces +X; every part is drawn in its own space: the head
 * around its centre, the torso from the hips up, limbs from the joint down (+Y). An arm held out
 * in front has its local +X pointing up, which is how held things are drawn.
 */

interface BossBody {
  body: HumanoidPartOptions;
  dress(rig: HumanoidRigParts): void;
}

const INK = 0x14120f;
const LINE = { width: 1.2, color: INK } as const;

/** Coat over the torso, same outline as the body underneath. */
function coat(rig: HumanoidRigParts, color: number, shade: number): void {
  const { torsoW: W, torsoH: H, scale: s } = rig.layout;
  const g = rig.torso;
  g.poly([
    -W / 2 - 0.6,
    -H + 1.2 * s,
    -W * 0.3,
    -H - 0.4,
    W * 0.36,
    -H - 0.4,
    W / 2 + 1,
    -H + 1.5 * s,
    W * 0.6,
    -H * 0.55,
    W * 0.5,
    -H * 0.2,
    W * 0.56,
    2.4 * s,
    -W * 0.56,
    2.4 * s,
    -W * 0.5,
    -H * 0.2,
    -W * 0.55,
    -H * 0.6,
  ])
    .fill(color)
    .stroke(LINE);
  g.poly([-W * 0.5, -H * 0.6, -W * 0.3, -H, -W * 0.1, -H, -W * 0.2, 2 * s, -W * 0.52, 2 * s]).fill({
    color: shade,
    alpha: 0.75,
  });
}

function sleeve(limb: RigLimb, l: HumanoidRigLayout, color: number, long: boolean): void {
  const w = l.upperArmW * 1.3;
  limb.upper.circle(0, 0, w * 0.62).fill(color);
  limb.upper.roundRect(-w / 2, 0, w, l.upperArmLen * 1.02, w * 0.3).fill(color);
  if (long) {
    const f = l.foreArmW * 1.25;
    limb.lower.roundRect(-f / 2, -1, f, l.foreArmLen * 0.92, f * 0.3).fill(color);
  }
}

function leg(limb: RigLimb, l: HumanoidRigLayout, color: number): void {
  const w = l.thighW * 1.12;
  limb.upper.roundRect(-w / 2, -1, w, l.thighLen + 2, w * 0.35).fill(color);
  const k = l.shinW * 1.12;
  limb.lower.roundRect(-k / 2, -1, k, l.shinLen * 0.9, k * 0.3).fill(color);
}

function outfit(
  rig: HumanoidRigParts,
  top: number,
  shade: number,
  trousers: number,
  longSleeves = true
): void {
  coat(rig, top, shade);
  sleeve(rig.leftArm, rig.layout, shade, longSleeves);
  sleeve(rig.rightArm, rig.layout, top, longSleeves);
  leg(rig.leftLeg, rig.layout, shade === INK ? INK : trousers);
  leg(rig.rightLeg, rig.layout, trousers);
}

/** Hard hat or helmet dome sitting on the skull. */
function dome(rig: HumanoidRigParts, color: number, brim: number): void {
  const { headRx: r, headRy: h } = rig.layout;
  rig.head
    .moveTo(-r * 1.08, -h * 0.28)
    .bezierCurveTo(-r * 1.1, -h * 1.5, r * 0.95, -h * 1.5, r * 0.98, -h * 0.28)
    .lineTo(-r * 1.08, -h * 0.28)
    .fill(color)
    .stroke(LINE);
  rig.head
    .roundRect(-r * 1.15, -h * 0.4, r * 2.15 + brim, h * 0.2, 1.5)
    .fill(color)
    .stroke(LINE);
}

export const BOSS_BODIES: Readonly<Record<BossId, BossBody>> = {
  sergeant: {
    body: {
      primary: 0x7c9160,
      dark: 0x3c4a2c,
      eyeGlow: 0xffc23d,
      scale: 1.75,
      bulky: true,
      armLength: 10,
      legLength: 9,
    },
    dress(rig) {
      const { headRx: r, headRy: h, torsoW: W, torsoH: H } = rig.layout;
      outfit(rig, 0x7a7142, 0x575030, 0x5f5834);
      // Campaign hat
      rig.head
        .ellipse(0, -h * 0.55, r * 1.55, h * 0.24)
        .fill(0x5b4b2a)
        .stroke(LINE);
      rig.head
        .poly([
          -r * 0.75,
          -h * 0.6,
          -r * 0.6,
          -h * 1.5,
          -r * 0.1,
          -h * 1.3,
          r * 0.35,
          -h * 1.5,
          r * 0.65,
          -h * 0.6,
        ])
        .fill(0x6e5c36)
        .stroke(LINE);
      rig.head.rect(-r * 0.76, -h * 0.78, r * 1.42, h * 0.16).fill(0xb23a28);
      // Medals and belt
      for (const [x, y, c] of [
        [0.12, 0.78, 0xe8c45a],
        [0.27, 0.78, 0xd8d8d8],
        [0.12, 0.64, 0xb23a28],
        [0.27, 0.64, 0xe8c45a],
      ]) {
        rig.torso.circle(W * x, -H * y, 1.5).fill(c);
      }
      rig.torso.rect(-W * 0.52, -H * 0.12, W * 1.06, 3.4).fill(0x2f2818);
      rig.torso.rect(W * 0.12, -H * 0.13, 4, 4).fill(0xe8c45a);
      // Whistle on a cord
      rig.rightArm.lower
        .circle(0, rig.layout.foreArmLen + 3, 2.6)
        .fill(0xdfe4e6)
        .stroke(LINE);
    },
  },
  antlers: {
    body: {
      primary: 0x6d5a40,
      dark: 0x3a2d1e,
      eyeGlow: 0xd6ff8a,
      scale: 1.75,
      bulky: true,
      armLength: 12,
      legLength: 10,
    },
    dress(rig) {
      const { headRx: r, headRy: h, torsoW: W, torsoH: H } = rig.layout;
      const g = rig.head;
      for (const side of [-1, 1]) {
        const x = side * r * 0.45 - r * 0.1;
        const out = side * r;
        for (const [width, color] of [
          [4.4, INK],
          [2.8, 0xd9c79c],
        ]) {
          g.moveTo(x, -h * 0.8)
            .quadraticCurveTo(x + out * 0.6, -h * 1.5, x + out * 1.35, -h * 2.5)
            .moveTo(x + out * 0.5, -h * 1.45)
            .lineTo(x + out * 1.5, -h * 1.5)
            .moveTo(x + out * 0.95, -h * 1.95)
            .lineTo(x + out * 0.35, -h * 2.6)
            .stroke({ width, color, cap: 'round', join: 'round' });
        }
      }
      // Moss cloak hanging off the shoulders
      const t = rig.torso;
      t.poly([
        -W * 0.62,
        -H * 0.92,
        -W * 0.2,
        -H * 1.06,
        W * 0.42,
        -H * 1.02,
        W * 0.56,
        -H * 0.8,
        W * 0.3,
        -H * 0.62,
        W * 0.1,
        -H * 0.7,
        -W * 0.05,
        -H * 0.4,
        -W * 0.22,
        H * 0.12,
        -W * 0.4,
        -H * 0.05,
        -W * 0.62,
        H * 0.2,
        -W * 0.78,
        -H * 0.1,
      ])
        .fill(0x4f6b36)
        .stroke(LINE);
      for (const [x, y] of [
        [-0.4, 0.75],
        [0.1, 0.9],
        [-0.5, 0.4],
        [-0.3, 0.55],
        [0.35, 0.85],
      ]) {
        t.circle(W * x, -H * y, 2.2).fill(0x7fa34e);
      }
    },
  },
  roadkill: {
    body: {
      primary: 0x9a7f63,
      dark: 0x4a3428,
      eyeGlow: 0xff5a2a,
      scale: 1.75,
      bulky: true,
      armLength: 10,
      legLength: 9,
    },
    dress(rig) {
      const { headRx: r, headRy: h, torsoW: W, torsoH: H } = rig.layout;
      outfit(rig, 0x2c2b30, 0x1c1b20, 0x35405a);
      // Tyre tracks and a worn tyre round the middle
      for (let i = 0; i < 5; i++) {
        rig.torso.rect(-W * 0.02 + i * 0.8, -H * 0.92 + i * 5, 6.5, 2.4).fill(0x6a6a70);
      }
      rig.torso
        .ellipse(0, -H * 0.12, W * 0.74, H * 0.2)
        .fill(0x16161a)
        .stroke({ width: 1.2, color: 0x4a4a52 });
      rig.torso.ellipse(0, -H * 0.16, W * 0.5, H * 0.09).fill(0x35353c);
      dome(rig, 0xc8452c, 3);
      rig.head.rect(-r * 0.2, -h * 1.22, r * 0.42, h * 0.86).fill(0xf4ead0);
      // Bull bar horns
      rig.head
        .moveTo(-r * 0.95, -h * 0.7)
        .quadraticCurveTo(-r * 1.8, -h * 0.9, -r * 1.7, -h * 1.7)
        .moveTo(r * 0.85, -h * 0.7)
        .quadraticCurveTo(r * 1.7, -h * 0.9, r * 1.6, -h * 1.7)
        .stroke({ width: 3.4, color: 0xd9d2b8, cap: 'round' });
    },
  },
  lollipop: {
    body: {
      primary: 0x9bb08a,
      dark: 0x4a5a44,
      eyeGlow: 0xffe14a,
      scale: 1.7,
      armLength: 10,
      legLength: 10,
    },
    dress(rig) {
      const { headRx: r, headRy: h, torsoW: W, torsoH: H, foreArmLen } = rig.layout;
      outfit(rig, 0xf08a24, 0xc56612, 0x3a4250);
      // Silver bands on the hi-vis coat
      rig.torso.rect(-W * 0.5, -H * 0.5, W * 1.02, 3).fill(0xe8edd8);
      rig.torso.rect(-W * 0.5, -H * 0.2, W * 1.02, 3).fill(0xe8edd8);
      // White cap over grey curls
      for (const [x, y] of [
        [-0.95, 0.1],
        [-0.9, -0.35],
        [-0.7, 0.5],
        [0.6, -0.55],
      ]) {
        rig.head.circle(r * x, h * y, 3.4).fill(0xcfcfc6);
      }
      dome(rig, 0xf2efe2, 5);
      rig.head.rect(-r * 1.1, -h * 0.55, r * 2.1, h * 0.14).fill(0x2a3a5a);
      // The sign: a long pole across the fist, STOP at the top
      const g = rig.rightArm.lower;
      const y = foreArmLen + 2;
      g.rect(-22, y - 1.3, 66, 2.6)
        .fill(0xf2efe2)
        .stroke(LINE);
      const cx = 50;
      const oct: number[] = [];
      for (let i = 0; i < 8; i++) {
        const a = Math.PI / 8 + (i * Math.PI) / 4;
        oct.push(cx + Math.cos(a) * 14, y + Math.sin(a) * 14);
      }
      g.poly(oct).fill(0xd8301f).stroke({ width: 2.4, color: 0xf6f2e6 });
      // STOP, reading upright when the arm is out in front (local +X is up)
      const glyph = (dy: number, strokes: number[][]): void => {
        for (const [x1, y1, x2, y2] of strokes) {
          g.moveTo(cx - y1 * 1.0, y + dy + x1)
            .lineTo(cx - y2 * 1.0, y + dy + x2)
            .stroke({ width: 1.3, color: 0xffffff });
        }
      };
      glyph(-8.6, [
        [2.6, -3, 0, -3],
        [0, -3, 0, 0],
        [0, 0, 2.6, 0],
        [2.6, 0, 2.6, 3],
        [2.6, 3, 0, 3],
      ]);
      glyph(-4.2, [
        [0, -3, 3, -3],
        [1.5, -3, 1.5, 3],
      ]);
      glyph(0.6, [
        [0, -3, 2.8, -3],
        [2.8, -3, 2.8, 3],
        [2.8, 3, 0, 3],
        [0, 3, 0, -3],
      ]);
      glyph(5.4, [
        [0, 3, 0, -3],
        [0, -3, 2.6, -3],
        [2.6, -3, 2.6, 0],
        [2.6, 0, 0, 0],
      ]);
    },
  },
  landlord: {
    body: {
      primary: 0xa89a86,
      dark: 0x54483e,
      eyeGlow: 0xd08aff,
      scale: 1.8,
      bulky: true,
      armLength: 9,
      legLength: 7,
    },
    dress(rig) {
      const { headRx: r, headRy: h, torsoW: W, torsoH: H, foreArmLen } = rig.layout;
      outfit(rig, 0x5a3f6e, 0x3e2b4e, 0x2a2430);
      // Waistcoat stretched over a belly, watch chain
      rig.torso
        .ellipse(W * 0.16, -H * 0.36, W * 0.46, H * 0.36)
        .fill(0x8c2f3a)
        .stroke(LINE);
      for (const y of [0.52, 0.36, 0.2]) {
        rig.torso.circle(W * 0.28, -H * y, 1.4).fill(0xe8c45a);
      }
      rig.torso
        .moveTo(W * 0.28, -H * 0.36)
        .quadraticCurveTo(W * 0.05, -H * 0.18, -W * 0.14, -H * 0.36)
        .stroke({ width: 1.4, color: 0xe8c45a });
      // Top hat, monocle, moustache
      rig.head
        .ellipse(0, -h * 0.72, r * 1.3, h * 0.17)
        .fill(0x1d1a22)
        .stroke(LINE);
      rig.head
        .poly([
          -r * 0.72,
          -h * 0.75,
          -r * 0.82,
          -h * 2.05,
          r * 0.72,
          -h * 2.05,
          r * 0.62,
          -h * 0.75,
        ])
        .fill(0x26222e)
        .stroke(LINE);
      rig.head.rect(-r * 0.75, -h * 1.02, r * 1.38, h * 0.22).fill(0x8c2f3a);
      rig.head.circle(r * 0.62, -h * 0.12, 3.6).stroke({ width: 1.3, color: 0xe8c45a });
      rig.head
        .moveTo(-r * 0.1, h * 0.26)
        .quadraticCurveTo(r * 0.5, h * 0.05, r * 1.15, h * 0.32)
        .stroke({ width: 3, color: 0xd9d3c4, cap: 'round' });
      // Eviction notice
      const g = rig.rightArm.lower;
      g.rect(-2, foreArmLen - 3, 15, 11)
        .fill(0xf0e6c8)
        .stroke(LINE);
      for (const x of [2, 5, 8]) {
        g.rect(x, foreArmLen - 1, 1.2, 7).fill(0x8a3a30);
      }
    },
  },
  ironside: {
    body: {
      primary: 0x6f7a72,
      dark: 0x2f3634,
      eyeGlow: 0xffb03a,
      scale: 1.8,
      bulky: true,
      armLength: 9,
      legLength: 8,
    },
    dress(rig) {
      const { headRx: r, headRy: h, torsoW: W, torsoH: H } = rig.layout;
      outfit(rig, 0x59636a, 0x3c4449, 0x434b50);
      rig.torso
        .poly([
          -W * 0.1,
          -H * 0.95,
          W * 0.5,
          -H * 0.9,
          W * 0.52,
          -H * 0.3,
          W * 0.1,
          -H * 0.18,
          -W * 0.12,
          -H * 0.4,
        ])
        .fill(0x7d898f)
        .stroke(LINE);
      for (const [x, y] of [
        [0, 0.86],
        [0.42, 0.82],
        [0.44, 0.38],
        [0.04, 0.36],
      ]) {
        rig.torso.circle(W * x, -H * y, 1.3).fill(0xc9d2d6);
      }
      for (const limb of [rig.leftArm, rig.rightArm]) {
        limb.upper
          .circle(0, 0, rig.layout.upperArmW * 0.95)
          .fill(0x8b979d)
          .stroke(LINE);
      }
      // Great helm: a riveted bucket with one glowing slit
      rig.head
        .roundRect(-r * 1.02, -h * 1.1, r * 2.04, h * 2.05, 4)
        .fill(0x87929a)
        .stroke(LINE);
      rig.head.rect(-r * 1.02, -h * 1.1, r * 0.55, h * 2.05).fill({ color: 0x3c4449, alpha: 0.5 });
      rig.head.rect(-r * 0.15, -h * 0.2, r * 1.15, h * 0.22).fill(INK);
      rig.head.rect(r * 0.15, -h * 0.14, r * 0.62, h * 0.1).fill(0xffb03a);
      rig.head.rect(r * 0.34, h * 0.12, r * 0.16, h * 0.72).fill(0x5a656c);
      for (const y of [0.3, 0.55]) {
        rig.head.circle(r * 0.75, h * y, 1).fill(INK);
      }
    },
  },
  foreman: {
    body: {
      primary: 0x8f9a86,
      dark: 0x4a5046,
      eyeGlow: 0x66d8ff,
      scale: 1.8,
      bulky: true,
      armLength: 10,
      legLength: 8,
    },
    dress(rig) {
      const { headRx: r, headRy: h, torsoW: W, torsoH: H, foreArmLen } = rig.layout;
      outfit(rig, 0x3f5f8a, 0x2c4464, 0x3f5f8a);
      // Leather apron and tool belt
      rig.torso
        .poly([-W * 0.02, -H * 0.8, W * 0.46, -H * 0.78, W * 0.5, 3, -W * 0.1, 3])
        .fill(0x7a5230)
        .stroke(LINE);
      rig.torso.rect(-W * 0.54, -H * 0.16, W * 1.1, 4).fill(0x3a2614);
      rig.torso.rect(-W * 0.4, -H * 0.14, 3, 8).fill(0xb9c4cc);
      dome(rig, 0xffc23d, 5);
      rig.head.rect(-r * 0.14, -h * 1.22, r * 0.3, h * 0.86).fill(0xd99a1e);
      // Welding goggles
      rig.head
        .circle(r * 0.05, -h * 0.02, 3.4)
        .fill(0x1b2a30)
        .stroke({ width: 1.5, color: 0x8a5a2a });
      rig.head
        .circle(r * 0.72, -h * 0.02, 3)
        .fill(0x1b2a30)
        .stroke({ width: 1.5, color: 0x8a5a2a });
      // Torch with a blue flame
      const g = rig.rightArm.lower;
      g.rect(-3, foreArmLen, 6, 9).fill(0x9aa5ab).stroke(LINE);
      g.rect(-1.4, foreArmLen + 9, 2.8, 7).fill(0xd08a4c);
      g.poly([-2.4, foreArmLen + 16, 2.4, foreArmLen + 16, 0, foreArmLen + 27]).fill(0x66d8ff);
      g.circle(0, foreArmLen + 17, 1.8).fill(0xffffff);
    },
  },
  twins: {
    body: {
      primary: 0x8a9a70,
      dark: 0x465034,
      eyeGlow: 0xff4a3a,
      scale: 1.8,
      bulky: true,
      armLength: 11,
      legLength: 8,
    },
    dress(rig) {
      const { headRx: r, headRy: h, torsoW: W, torsoH: H, foreArmLen } = rig.layout;
      leg(rig.leftLeg, rig.layout, 0x35405a);
      leg(rig.rightLeg, rig.layout, 0x3f4c6c);
      // Red singlet
      rig.torso
        .poly([
          -W * 0.46,
          -H * 0.72,
          -W * 0.26,
          -H * 1.0,
          -W * 0.12,
          -H * 0.98,
          0,
          -H * 0.72,
          W * 0.2,
          -H * 0.72,
          W * 0.28,
          -H * 0.99,
          W * 0.42,
          -H * 0.97,
          W * 0.54,
          -H * 0.66,
          W * 0.5,
          3.4,
          -W * 0.5,
          3.4,
        ])
        .fill(0xb8392c)
        .stroke(LINE);
      rig.torso.rect(-W * 0.5, -H * 0.06, W * 1.0, 3.6).fill(0x2a2018);
      // Flat top and a broken jaw plaster
      rig.head
        .poly([-r * 0.95, -h * 0.35, -r * 0.92, -h * 1.25, r * 0.7, -h * 1.35, r * 0.78, -h * 0.55])
        .fill(0x6a3a1c)
        .stroke(LINE);
      rig.head.rect(r * 0.05, h * 0.62, r * 0.7, h * 0.22).fill(0xe8dcc0);
      // Sledgehammer
      const g = rig.rightArm.lower;
      const y = foreArmLen + 2;
      g.rect(-14, y - 1.5, 46, 3)
        .fill(0x8a6238)
        .stroke(LINE);
      g.roundRect(28, y - 9, 11, 18, 2)
        .fill(0x7d868a)
        .stroke(LINE);
      g.rect(28, y - 9, 3, 18).fill(0xaab3b7);
    },
  },
  bogmother: {
    body: {
      primary: 0x5f7d3a,
      dark: 0x2c3d1a,
      eyeGlow: 0xf6ff7a,
      scale: 1.95,
      bulky: true,
      armLength: 9,
      legLength: 6,
    },
    dress(rig) {
      const { headRx: r, headRy: h, torsoW: W, torsoH: H } = rig.layout;
      // Swollen belly with something in it
      rig.torso
        .ellipse(W * 0.12, -H * 0.3, W * 0.72, H * 0.46)
        .fill(0x7d9c48)
        .stroke(LINE);
      rig.torso
        .ellipse(W * 0.26, -H * 0.28, W * 0.48, H * 0.32)
        .fill({ color: 0xc7e07a, alpha: 0.75 });
      rig.torso.circle(W * 0.2, -H * 0.36, 4).fill({ color: 0xf0ead0, alpha: 0.85 });
      rig.torso.circle(W * 0.26, -H * 0.36, 1.1).fill(INK);
      rig.torso.circle(W * 0.12, -H * 0.36, 1.1).fill(INK);
      rig.torso
        .moveTo(W * 0.34, -H * 0.14)
        .lineTo(W * 0.52, -H * 0.36)
        .stroke({ width: 2, color: 0xf0ead0, alpha: 0.8, cap: 'round' });
      // Weed for hair, a water lily on top
      for (let i = 0; i < 7; i++) {
        const x = -r * 1.0 + i * r * 0.2;
        rig.head
          .moveTo(x, -h * 0.75)
          .quadraticCurveTo(x - r * 0.75, h * 0.1, x - r * 0.45, h * (0.95 + (i % 3) * 0.4))
          .stroke({ width: 2.6, color: i % 2 ? 0x2f4a1e : 0x456a2a, cap: 'round' });
      }
      rig.head
        .ellipse(0, -h * 0.98, r * 1.05, h * 0.26)
        .fill(0x3f7a3a)
        .stroke(LINE);
      for (const [x, y] of [
        [-3, 0],
        [3, 0],
        [0, -3],
        [0, 1.5],
      ]) {
        rig.head.ellipse(x - 1, -h * 1.15 + y, 3, 2.4).fill(0xf0b6cf);
      }
      rig.head.circle(-1, -h * 1.17, 1.6).fill(0xffe14a);
    },
  },
  zero: {
    body: {
      primary: 0xc4cfc0,
      dark: 0x6a7a70,
      eyeGlow: 0x3affd0,
      scale: 1.95,
      armLength: 13,
      legLength: 11,
    },
    dress(rig) {
      const { headRx: r, headRy: h, torsoW: W, torsoH: H, foreArmLen } = rig.layout;
      // Hospital gown, open at the back, stencilled 0
      coat(rig, 0xa9c9d2, 0x7ea3b0);
      rig.torso
        .poly([
          -W * 0.6,
          0,
          W * 0.6,
          0,
          W * 0.72,
          H * 0.3,
          W * 0.4,
          H * 0.22,
          W * 0.1,
          H * 0.34,
          -W * 0.3,
          H * 0.22,
          -W * 0.7,
          H * 0.32,
        ])
        .fill(0xa9c9d2)
        .stroke(LINE);
      rig.torso.ellipse(W * 0.2, -H * 0.5, 4, 5.4).stroke({ width: 2, color: 0x2c4a58 });
      // Brain out in the open
      rig.head
        .ellipse(-0.4, -h * 0.78, r * 0.98, h * 0.6)
        .fill(0xe08a94)
        .stroke(LINE);
      for (const x of [-0.55, -0.15, 0.25, 0.6]) {
        rig.head
          .moveTo(r * x, -h * 1.26)
          .quadraticCurveTo(r * (x + 0.22), -h * 0.95, r * x, -h * 0.55)
          .stroke({ width: 1.4, color: 0xa84a5a });
      }
      // Tubes from the back of the skull to the spine
      for (const [dx, c] of [
        [0, 0x3affd0],
        [2.6, 0x2a9c86],
      ]) {
        rig.head
          .moveTo(-r * 0.8, -h * 0.4 + dx)
          .bezierCurveTo(-r * 2.0, -h * 0.3 + dx, -r * 1.9, h * 1.2, -r * 0.7, h * 1.6 + dx)
          .stroke({ width: 2.4, color: c, cap: 'round' });
      }
      for (const limb of [rig.leftArm, rig.rightArm]) {
        for (const x of [-3, 0, 3]) {
          limb.lower
            .poly([x - 1.2, foreArmLen + 1, x + 1.2, foreArmLen + 1, x, foreArmLen + 9])
            .fill(0xe8efe0)
            .stroke({ width: 0.8, color: INK });
        }
      }
    },
  },
};

/** Ironside's extra plates, bolted over the front while they hold. */
export function drawPlates(g: Graphics, l: HumanoidRigLayout): void {
  const { torsoW: W, torsoH: H } = l;
  g.roundRect(-W * 0.55, -H * 1.12, W * 1.35, H * 1.3, 5)
    .fill(0xb9c4cc)
    .stroke({ width: 2, color: 0x2a3034 });
  g.poly([-W * 0.55, -H * 1.0, -W * 0.1, -H * 1.12, -W * 0.3, H * 0.18, -W * 0.55, H * 0.1]).fill({
    color: 0x5d686e,
    alpha: 0.6,
  });
  g.rect(-W * 0.55, -H * 0.5, W * 1.35, 3).fill(0x5d686e);
  for (const [x, y] of [
    [-0.42, 1.0],
    [0.12, 1.0],
    [0.66, 1.0],
    [-0.42, -0.04],
    [0.12, -0.04],
    [0.66, -0.04],
  ]) {
    g.circle(W * x, -H * y, 2)
      .fill(0xf0f4f6)
      .stroke({ width: 1, color: 0x2a3034 });
  }
}
