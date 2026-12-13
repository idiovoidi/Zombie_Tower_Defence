import type { Graphics } from 'pixi.js';
import { CAMP_DETAILS, COLORS } from '../../config/visualConstants';
import {
  CAMP_FIRE,
  CAMP_FLAG_BASE,
  CAMP_FLAG_HEIGHT,
  CAMP_RADIO_LIGHT,
  CAMP_TOWER,
  campBulbs,
  campLightString,
} from './campLayout';
import { tint } from './GravestoneRenderer';

/**
 * Static camp props, laid out so each one has room and a clear outline:
 * watchtower (top left), command tent with the flagpole (top middle), supply corner
 * (top right), generator, campfire (middle), medical tent (bottom left) and a sandbag
 * gun nest (bottom right). Everything is lit from the top left and throws a soft shadow
 * down and to the right. Flames, glow, flag cloth and people are on the animated layer.
 */
export class CampPropsRenderer {
  private g: Graphics;
  private cx = 0;
  private cy = 0;

  constructor(pathGraphics: Graphics) {
    this.g = pathGraphics;
  }

  public render(campX: number, campY: number): void {
    this.cx = campX;
    this.cy = campY;
    this.renderSupplyCorner();
    this.renderCommandTent();
    this.renderMedicalTent();
    this.renderGunNest();
    this.renderGenerator();
    this.renderCampfire();
    this.renderMemorial();
    this.renderPersonalItems();
    this.renderStringLights();
    this.renderWatchtower();
  }

  // ---- helpers --------------------------------------------------------------------------

  private shadow(x: number, y: number, w: number, h: number, alpha = 0.26): void {
    this.g
      .roundRect(this.cx + x + 2, this.cy + y + 2, w, h, Math.min(3, h / 2))
      .fill({ color: COLORS.CAMP_SHADOW, alpha });
  }

  /** Box seen from above and a little in front: lit top face, darker front face. */
  private box(x: number, y: number, w: number, d: number, h: number, color: number): void {
    const g = this.g;
    const X = this.cx + x;
    const Y = this.cy + y;
    this.shadow(x, y + h, w + 1, d * 0.6 + 2);
    g.rect(X, Y + d, w, h).fill(tint(color, -0.28));
    g.rect(X, Y, w, d).fill(color);
    g.moveTo(X, Y + d)
      .lineTo(X, Y)
      .lineTo(X + w, Y)
      .stroke({ width: 0.8, color: tint(color, 0.3) });
    g.rect(X, Y, w, d + h).stroke({ width: 0.8, color: tint(color, -0.55), alpha: 0.9 });
  }

  private sandbag(x: number, y: number, w = 9, h = 5): void {
    const g = this.g;
    const X = this.cx + x;
    const Y = this.cy + y;
    const tone = tint(CAMP_DETAILS.SANDBAG, ((Math.round(x * 7 + y * 3) % 5) - 2) * 0.05);
    g.roundRect(X + 1, Y + 1.5, w, h, 2).fill({ color: COLORS.CAMP_SHADOW, alpha: 0.3 });
    g.roundRect(X, Y, w, h, 2)
      .fill(tone)
      .stroke({ width: 0.7, color: tint(tone, -0.45) });
    g.ellipse(X + w * 0.4, Y + h * 0.35, w * 0.28, h * 0.18).fill({
      color: tint(tone, 0.3),
      alpha: 0.7,
    });
    // Tied ends
    g.moveTo(X + 1.2, Y + 1)
      .lineTo(X + 1.2, Y + h - 1)
      .stroke({ width: 0.6, color: tint(tone, -0.35) });
  }

  // ---- watchtower ---------------------------------------------------------------------

  private renderWatchtower(): void {
    const g = this.g;
    const { x, baseY, legHalf, lift } = CAMP_TOWER;
    const X = this.cx + x;
    const base = this.cy + baseY;
    const top = base - lift;
    const wood = CAMP_DETAILS.LOG;

    // Long shadow of the raised platform
    g.moveTo(X - legHalf + 6, base + 1)
      .lineTo(X + legHalf + 6, base + 1)
      .lineTo(X + legHalf + 14, base + 9)
      .lineTo(X - legHalf + 12, base + 9)
      .closePath()
      .fill({ color: COLORS.CAMP_SHADOW, alpha: 0.24 });

    // Legs and cross bracing (front pair visible below the platform)
    for (const lx of [X - legHalf, X + legHalf - 2.5]) {
      g.rect(lx, top + 4, 2.5, lift).fill(tint(wood, -0.2));
      g.moveTo(lx, top + 4)
        .lineTo(lx, top + 4 + lift)
        .stroke({ width: 0.6, color: tint(wood, 0.3) });
    }
    g.moveTo(X - legHalf + 1, top + 6)
      .lineTo(X + legHalf - 1, base - 1)
      .moveTo(X + legHalf - 1, top + 6)
      .lineTo(X - legHalf + 1, base - 1)
      .stroke({ width: 1.2, color: tint(wood, -0.15) });

    // Ladder down the front
    g.moveTo(X + 2, top + 4)
      .lineTo(X + 2, base + 6)
      .moveTo(X + 6, top + 4)
      .lineTo(X + 6, base + 6);
    for (let i = 0; i < 4; i++) {
      const ry = top + 7 + i * 4;
      g.moveTo(X + 2, ry).lineTo(X + 6, ry);
    }
    g.stroke({ width: 1, color: tint(wood, 0.15) });

    // Platform deck: lit planks, dark rim
    const pw = legHalf * 2 + 6;
    const px = X - pw / 2;
    const py = top - pw + 8;
    g.rect(px, py, pw, pw - 4).fill(CAMP_DETAILS.BOARD);
    for (let i = 1; i < 6; i++) {
      g.moveTo(px + (pw * i) / 6, py + 0.5).lineTo(px + (pw * i) / 6, py + pw - 4.5);
    }
    g.stroke({ width: 0.7, color: tint(CAMP_DETAILS.BOARD, -0.35) });
    g.rect(px, py + pw - 4, pw, 3).fill(tint(CAMP_DETAILS.BOARD, -0.35));

    // Railing around the deck
    g.rect(px, py, pw, pw - 1).stroke({ width: 1.4, color: tint(wood, -0.25) });
    g.moveTo(px, py + pw - 4)
      .lineTo(px, py)
      .lineTo(px + pw, py)
      .stroke({ width: 0.7, color: tint(wood, 0.35) });
    // Sandbag lip facing the gate
    this.sandbag(px - this.cx + 1, py - this.cy + 2, 6, 4);
    this.sandbag(px - this.cx + 1, py - this.cy + 8, 6, 4);

    // Radio mast with its warning light (blink is animated)
    const mx = this.cx + CAMP_RADIO_LIGHT.x;
    const my = this.cy + CAMP_RADIO_LIGHT.y;
    g.moveTo(px + 1.5, py + 1.5)
      .lineTo(mx, my)
      .stroke({ width: 1.2, color: COLORS.CAMP_RADIO_ANTENNA });
    g.moveTo(mx - 3, my + 4)
      .lineTo(mx + 3, my + 4)
      .stroke({ width: 0.8, color: COLORS.CAMP_RADIO_ANTENNA });
    g.circle(mx, my, 1.6).fill(tint(COLORS.CAMP_RADIO_LIGHT, -0.4));
  }

  // ---- tents --------------------------------------------------------------------------

  /**
   * Ridge tent seen from the front and above: a lit roof slope, a darker front wall with
   * an open door, gable ends and guy lines.
   */
  private ridgeTent(
    x: number,
    ridgeY: number,
    w: number,
    roofDepth: number,
    wallH: number,
    color: number,
    door: boolean
  ): void {
    const g = this.g;
    const X = this.cx + x;
    const R = this.cy + ridgeY;
    const eave = R + roofDepth;
    const ground = eave + wallH;

    // Ground shadow
    g.moveTo(X + 2, ground)
      .lineTo(X + w + 2, ground)
      .lineTo(X + w + 9, ground + 6)
      .lineTo(X + 7, ground + 6)
      .closePath()
      .fill({ color: COLORS.CAMP_SHADOW, alpha: 0.26 });

    // Guy lines and pegs
    const rope = tint(COLORS.CAMP_ROPE, 0.2);
    for (const [ax, gx] of [
      [X, X - 6],
      [X + w, X + w + 6],
    ]) {
      g.moveTo(ax, eave).lineTo(gx, ground + 3);
      g.stroke({ width: 0.7, color: rope, alpha: 0.85 });
      g.rect(gx - 0.8, ground + 2, 1.6, 2.5).fill(COLORS.CAMP_STAKE);
    }

    // Roof slope: lit toward the ridge, darker toward the eave
    g.rect(X, R, w, roofDepth).fill(color);
    g.rect(X, R, w, roofDepth * 0.4).fill({ color: tint(color, 0.18), alpha: 0.9 });
    // Sag between the poles
    for (let i = 1; i < 3; i++) {
      g.moveTo(X + (w * i) / 3, R + 1).lineTo(X + (w * i) / 3, eave - 1);
    }
    g.stroke({ width: 0.8, color: tint(color, -0.25), alpha: 0.8 });
    g.moveTo(X, R)
      .lineTo(X + w, R)
      .stroke({ width: 1.4, color: tint(color, 0.35) });

    // Front wall
    g.rect(X + 1, eave, w - 2, wallH).fill(tint(color, -0.22));
    g.rect(X + 1, eave, w - 2, 1.4).fill({ color: COLORS.CAMP_SHADOW, alpha: 0.25 });

    // Gable ends (triangles poking out each side)
    g.moveTo(X, R)
      .lineTo(X - 3, ground)
      .lineTo(X + 1, ground)
      .lineTo(X + 1, eave)
      .closePath()
      .fill(tint(color, -0.1));
    g.moveTo(X + w, R)
      .lineTo(X + w + 3, ground)
      .lineTo(X + w - 1, ground)
      .lineTo(X + w - 1, eave)
      .closePath()
      .fill(tint(color, -0.38));

    if (door) {
      const dw = Math.min(10, w * 0.24);
      const dx = X + w / 2 - dw / 2;
      g.moveTo(dx, eave)
        .lineTo(dx + dw, eave)
        .lineTo(dx + dw + 1, ground)
        .lineTo(dx - 1, ground)
        .closePath()
        .fill(CAMP_DETAILS.TENT_POLE);
      // Tied-back flaps
      g.moveTo(dx, eave)
        .lineTo(dx - 3, ground)
        .lineTo(dx - 0.5, ground)
        .closePath()
        .fill(tint(color, 0.1));
      g.moveTo(dx + dw, eave)
        .lineTo(dx + dw + 3, ground)
        .lineTo(dx + dw + 0.5, ground)
        .closePath()
        .fill(tint(color, -0.05));
    }

    // Outline
    g.rect(X, R, w, roofDepth + wallH).stroke({
      width: 0.9,
      color: tint(color, -0.55),
      alpha: 0.9,
    });
  }

  private renderCommandTent(): void {
    const tentX = -25;
    this.ridgeTent(tentX, -50, 50, 15, 10, CAMP_DETAILS.TENT, true);

    const g = this.g;
    // Repair patches on the roof
    g.rect(this.cx - 18, this.cy - 46, 7, 5).fill({ color: tint(CAMP_DETAILS.TENT, -0.15) });
    g.rect(this.cx + 10, this.cy - 43, 6, 4).fill({ color: tint(CAMP_DETAILS.TENT, 0.12) });
    g.rect(this.cx - 18, this.cy - 46, 7, 5).stroke({
      width: 0.6,
      color: tint(CAMP_DETAILS.TENT, -0.45),
    });

    // Lamp glow inside the open door
    g.ellipse(this.cx, this.cy - 28, 3, 2).fill({ color: COLORS.CAMP_LIGHT_BULB, alpha: 0.35 });

    // Flagpole planted at the ridge (cloth is animated)
    const fx = this.cx + CAMP_FLAG_BASE.x;
    const fy = this.cy + CAMP_FLAG_BASE.y;
    g.moveTo(fx + 1, fy)
      .lineTo(fx + 9, fy + 8)
      .stroke({ width: 1.2, color: COLORS.CAMP_SHADOW, alpha: 0.2 });
    g.moveTo(fx, fy)
      .lineTo(fx, fy - CAMP_FLAG_HEIGHT)
      .stroke({ width: 1.4, color: tint(CAMP_DETAILS.TENT_POLE, 0.3) });
    g.circle(fx, fy - CAMP_FLAG_HEIGHT, 1.3).fill(COLORS.CAMP_BARBED);
  }

  private renderMedicalTent(): void {
    this.ridgeTent(-56, 24, 26, 10, 9, CAMP_DETAILS.CANVAS, true);
    const g = this.g;
    // Red cross on the roof
    const rx = this.cx - 43;
    const ry = this.cy + 29;
    g.rect(rx - 4, ry - 1.3, 8, 2.6).fill(COLORS.CAMP_RED_CROSS);
    g.rect(rx - 1.3, ry - 4, 2.6, 8).fill(COLORS.CAMP_RED_CROSS);
    // Cot and a stained blanket out front
    this.box(-31, 38, 4, 9, 1.5, tint(CAMP_DETAILS.TARP, 0.1));
  }

  // ---- supply corner ------------------------------------------------------------------

  private renderSupplyCorner(): void {
    const g = this.g;
    // Tarp over a heap of supplies, roped down
    const tx = this.cx + 33;
    const ty = this.cy - 34;
    g.ellipse(tx + 14, ty + 12, 15, 4).fill({ color: COLORS.CAMP_SHADOW, alpha: 0.26 });
    g.moveTo(tx, ty + 10)
      .bezierCurveTo(tx + 1, ty - 1, tx + 26, ty - 3, tx + 27, ty + 10)
      .closePath()
      .fill(CAMP_DETAILS.TARP);
    g.moveTo(tx + 4, ty + 2)
      .bezierCurveTo(tx + 10, ty - 2, tx + 18, ty - 2, tx + 23, ty + 2)
      .stroke({ width: 1.2, color: tint(CAMP_DETAILS.TARP, 0.25) });
    g.moveTo(tx + 9, ty - 1)
      .lineTo(tx + 8, ty + 10)
      .moveTo(tx + 18, ty - 1)
      .lineTo(tx + 19, ty + 10)
      .stroke({ width: 0.7, color: COLORS.CAMP_ROPE });

    // Stacked crates behind it
    this.box(34, -54, 12, 7, 6, CAMP_DETAILS.CRATE);
    this.box(47, -52, 11, 6, 6, tint(CAMP_DETAILS.CRATE, -0.08));
    this.box(36, -59, 10, 5, 5, tint(CAMP_DETAILS.CRATE, 0.06));
    for (const [bx, by, bw] of [
      [34, -50, 12],
      [47, -48, 11],
    ]) {
      g.rect(this.cx + bx, this.cy + by, bw, 1.2).fill({
        color: COLORS.CAMP_CRATE_BAND,
        alpha: 0.8,
      });
    }
    // Green ammo box with a stencil stripe
    this.box(50, -40, 9, 4, 3, CAMP_DETAILS.AMMO_BOX);
    g.rect(this.cx + 52, this.cy - 39, 5, 0.9).fill({ color: 0xd8c860, alpha: 0.8 });

    // Blue water barrel
    const bx = this.cx + 59;
    const by = this.cy - 25;
    g.ellipse(bx + 2, by + 6, 5, 2).fill({ color: COLORS.CAMP_SHADOW, alpha: 0.3 });
    g.rect(bx - 4, by - 3, 8, 8).fill(tint(CAMP_DETAILS.BARREL, -0.25));
    g.ellipse(bx, by + 5, 4, 1.5).fill(tint(CAMP_DETAILS.BARREL, -0.25));
    g.ellipse(bx, by - 3, 4, 1.8).fill(CAMP_DETAILS.BARREL);
    g.ellipse(bx - 1, by - 3.4, 2, 0.8).fill({ color: tint(CAMP_DETAILS.BARREL, 0.4), alpha: 0.8 });
  }

  // ---- generator ----------------------------------------------------------------------

  private renderGenerator(): void {
    const g = this.g;
    this.box(46, -10, 13, 7, 6, COLORS.CAMP_GENERATOR);
    // Vent grille and exhaust
    for (let i = 0; i < 3; i++) {
      g.moveTo(this.cx + 48 + i * 3, this.cy - 2.5).lineTo(this.cx + 48 + i * 3, this.cy + 1.5);
    }
    g.stroke({ width: 0.7, color: COLORS.CAMP_GENERATOR_OUTLINE });
    g.rect(this.cx + 55, this.cy - 14, 2, 5).fill(COLORS.CAMP_GENERATOR_EXHAUST);
    // Pole the light string hangs from
    const pole = campLightString().end;
    g.moveTo(this.cx + pole.x, this.cy + pole.y)
      .lineTo(this.cx + pole.x, this.cy - 7)
      .stroke({ width: 1.2, color: CAMP_DETAILS.TENT_POLE });
    // Jerry cans and an oil stain
    g.ellipse(this.cx + 51, this.cy + 9, 7, 3).fill({ color: CAMP_DETAILS.PUDDLE, alpha: 0.45 });
    this.box(53, 3, 5, 3, 5, COLORS.CAMP_FUEL_CAN);
    this.box(58, 4, 4, 3, 4, tint(COLORS.CAMP_FUEL_CAN, -0.2));
  }

  // ---- campfire -----------------------------------------------------------------------

  private renderCampfire(): void {
    const g = this.g;
    const fx = this.cx + CAMP_FIRE.x;
    const fy = this.cy + CAMP_FIRE.y;

    // Scorched ground and ash
    g.ellipse(fx, fy + 1, 17, 9).fill({ color: COLORS.CAMP_ASH, alpha: 0.25 });

    // Stone ring: lit tops, shaded bottoms
    const stones = 11;
    for (let i = 0; i < stones; i++) {
      const a = (i / stones) * Math.PI * 2;
      const sx = fx + Math.cos(a) * 11.5;
      const sy = fy + Math.sin(a) * 6.5;
      const tone = tint(CAMP_DETAILS.STONE, ((i * 7) % 5) * 0.04 - 0.08);
      g.ellipse(sx + 0.6, sy + 1, 3.2, 2.3).fill(tint(tone, -0.45));
      g.ellipse(sx, sy, 3, 2.1).fill(tone);
      g.ellipse(sx - 0.8, sy - 0.6, 1.4, 0.8).fill({ color: tint(tone, 0.35), alpha: 0.9 });
    }
    g.ellipse(fx, fy, 8.5, 4.5).fill(COLORS.CAMP_FIRE_PIT);
    // Teepee of charred sticks (flames drawn on top by the animated layer)
    for (const [ax, bx] of [
      [-6, 2],
      [6, -2],
      [-2, 4],
    ]) {
      g.moveTo(fx + ax, fy + 2.5)
        .lineTo(fx + bx, fy - 3)
        .stroke({ width: 1.5, color: CAMP_DETAILS.LOG_DARK, cap: 'round' });
    }

    // Seating logs either side, round cut ends facing the viewer
    this.seatLog(fx - 25, fy - 3, 15);
    this.seatLog(fx + 13, fy + 2, 13);
    // Upturned crate as a third seat
    this.box(-4, 26, 9, 4, 4, tint(CAMP_DETAILS.CRATE, -0.05));
    // Cooking pot on a stone
    g.ellipse(fx + 14, fy - 7, 2.6, 1.3).fill(COLORS.CAMP_FENCE_OUTLINE);
    g.ellipse(fx + 14, fy - 7.4, 2, 0.8).fill({ color: COLORS.CAMP_ASH, alpha: 0.9 });
  }

  private seatLog(x: number, y: number, len: number): void {
    const g = this.g;
    g.roundRect(x + 1.5, y + 3, len, 4, 2).fill({ color: COLORS.CAMP_SHADOW, alpha: 0.3 });
    g.roundRect(x, y, len, 5, 2.5).fill(CAMP_DETAILS.LOG);
    g.moveTo(x + 2, y + 1.2)
      .lineTo(x + len - 2, y + 1.2)
      .stroke({ width: 0.9, color: tint(CAMP_DETAILS.LOG, 0.3) });
    g.moveTo(x + 4, y + 3.2)
      .lineTo(x + len * 0.6, y + 3.4)
      .stroke({ width: 0.6, color: tint(CAMP_DETAILS.LOG, -0.35) });
    g.ellipse(x + len - 1, y + 2.5, 1.8, 2.5).fill(CAMP_DETAILS.STAKE_TIP);
    g.ellipse(x + len - 1, y + 2.5, 0.7, 1).fill({ color: tint(CAMP_DETAILS.LOG, -0.1) });
  }

  // ---- gun nest -----------------------------------------------------------------------

  private renderGunNest(): void {
    const g = this.g;
    const nx = 40;
    const ny = 40;
    // Packed-earth floor
    g.ellipse(this.cx + nx, this.cy + ny, 13, 9).fill({
      color: CAMP_DETAILS.DIRT_EDGE,
      alpha: 0.5,
    });
    // Horseshoe of sandbags, open toward the fire
    const bags: Array<[number, number]> = [
      [-14, -2],
      [-14, 3],
      [-12, 8],
      [-5, 10],
      [4, 10],
      [10, 6],
      [12, 0],
      [11, -6],
    ];
    for (const [bx, by] of bags) {
      this.sandbag(nx + bx - 4, ny + by - 2.5);
    }
    // Mounted gun on a tripod, pointing out over the south-west wall
    const gx = this.cx + nx - 2;
    const gy = this.cy + ny + 1;
    for (const [lx, ly] of [
      [-3, 3],
      [3, 3],
      [0, -3],
    ]) {
      g.moveTo(gx, gy).lineTo(gx + lx, gy + ly);
    }
    g.stroke({ width: 0.8, color: CAMP_DETAILS.GUN });
    g.moveTo(gx + 3, gy - 2)
      .lineTo(gx - 11, gy + 5)
      .stroke({ width: 2, color: CAMP_DETAILS.GUN, cap: 'round' });
    g.rect(gx - 1, gy - 2.5, 5, 3).fill(tint(CAMP_DETAILS.GUN, 0.2));
    g.rect(gx + 2, gy + 0.5, 3, 2.5).fill(CAMP_DETAILS.AMMO_BOX);
  }

  // ---- small details ------------------------------------------------------------------

  private renderMemorial(): void {
    const g = this.g;
    const mx = this.cx + 12;
    const my = this.cy + 50;
    g.ellipse(mx + 1, my + 1, 6, 2.5).fill({ color: CAMP_DETAILS.DIRT_EDGE, alpha: 0.7 });
    g.moveTo(mx + 1, my)
      .lineTo(mx + 6, my + 3)
      .stroke({ width: 1.5, color: COLORS.CAMP_SHADOW, alpha: 0.25 });
    g.rect(mx - 0.8, my - 9, 1.8, 9).fill(COLORS.CAMP_MEMORIAL_CROSS);
    g.rect(mx - 3.5, my - 7, 7, 1.6).fill(COLORS.CAMP_MEMORIAL_CROSS);
    g.moveTo(mx - 0.8, my - 9)
      .lineTo(mx - 0.8, my)
      .stroke({ width: 0.5, color: tint(COLORS.CAMP_MEMORIAL_CROSS, 0.4) });
    // A helmet hung on the cross and a few flowers
    g.ellipse(mx, my - 9.5, 2.4, 1.6).fill(tint(CAMP_DETAILS.AMMO_BOX, -0.1));
    g.circle(mx - 3, my + 0.5, 1.1).fill(COLORS.CAMP_FLOWER_RED);
    g.circle(mx + 3, my + 1, 1).fill(COLORS.CAMP_FLOWER_YELLOW);
    g.circle(mx + 0.5, my + 1.5, 0.9).fill({ color: 0xffffff, alpha: 0.8 });
  }

  private renderPersonalItems(): void {
    const g = this.g;
    const fx = this.cx + CAMP_FIRE.x;
    const fy = this.cy + CAMP_FIRE.y;
    // Backpack leaning on the left log
    g.roundRect(fx - 31, fy - 5, 5, 7, 1.5)
      .fill(COLORS.CAMP_BACKPACK)
      .stroke({ width: 0.7, color: COLORS.CAMP_BACKPACK_OUTLINE });
    g.rect(fx - 30.5, fy - 3, 4, 1.4).fill({ color: COLORS.CAMP_BACKPACK_OUTLINE, alpha: 0.8 });
    // Guitar on the ground by the right log
    g.ellipse(fx + 25, fy + 10, 3.6, 2.6).fill(COLORS.CAMP_GUITAR_BODY);
    g.ellipse(fx + 22.5, fy + 9.5, 2.4, 2).fill(COLORS.CAMP_GUITAR_BODY);
    g.circle(fx + 24, fy + 9.8, 0.9).fill(COLORS.CAMP_GROUND_DARK);
    g.moveTo(fx + 21, fy + 9.5)
      .lineTo(fx + 14, fy + 12)
      .stroke({ width: 1.2, color: COLORS.CAMP_GUITAR_NECK });
  }

  private renderStringLights(): void {
    const g = this.g;
    const { start, ctrl, end } = campLightString();
    g.moveTo(this.cx + start.x, this.cy + start.y)
      .quadraticCurveTo(this.cx + ctrl.x, this.cy + ctrl.y, this.cx + end.x, this.cy + end.y)
      .stroke({ width: 0.7, color: COLORS.CAMP_CLOTHESLINE, alpha: 0.9 });
    for (const b of campBulbs()) {
      g.circle(this.cx + b.x, this.cy + b.y, 1.4).fill(tint(COLORS.CAMP_LIGHT_BULB, 0.2));
    }
  }
}
