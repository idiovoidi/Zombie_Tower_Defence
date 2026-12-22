import { Container, Graphics } from 'pixi.js';
import type { Waypoint } from '../../path/pathGraph';
import { barrierRow, barrierSide, INK, LINE, tint, wobble } from './barrierArt';
import { CampAnimationRenderer } from './CampAnimationRenderer';
import { drawCampHome } from './campHomeArt';
import {
  CAMP_FIRE,
  CAMP_FLAG,
  CAMP_NEST,
  CAMP_RADIO,
  CAMP_TOWER,
  CAMP_WALL,
  type CampLevels,
  type CampStyle,
  campStyle,
  NO_CAMP_LEVELS,
  radioMastHeight,
} from './campLayout';

const HEAVY = { width: 2, color: INK } as const;
const WOOD = 0x8d6a42;
const STEEL = 0x8c9496;

/**
 * The survivors' camp at the end of the road: a home behind a wall, built from whatever the level
 * offers. Upgrades bought with stars stand in it. Everything is drawn around 0,0 = the road's end;
 * the container carries the position.
 */
export class CampRenderer {
  public readonly view = new Container();
  private readonly ground = new Graphics();
  private readonly home = new Graphics();
  private readonly front = new Graphics();
  private readonly animation: CampAnimationRenderer;

  constructor(private readonly animationLayer: Graphics) {
    this.view.addChild(this.ground, this.home, this.front);
    this.home.position.set(4, -10);
    this.animation = new CampAnimationRenderer(animationLayer);
  }

  public render(endpoint: Waypoint, mapName: string, levels: CampLevels = NO_CAMP_LEVELS): void {
    const style = campStyle(mapName);
    this.clear();
    this.view.position.set(endpoint.x, endpoint.y);
    this.animationLayer.position.set(endpoint.x, endpoint.y);
    this.animation.setCamp(style, levels);

    const wallHeight = 17 + levels.walls * 3;
    drawYard(this.ground, style);
    barrierRow(
      this.ground,
      style.wall,
      CAMP_WALL.LEFT,
      CAMP_WALL.RIGHT,
      CAMP_WALL.TOP,
      wallHeight,
      style.wallColor
    );
    drawCampHome(this.home, style);
    drawFront(this.front, style, levels, wallHeight);
  }

  public clear(): void {
    this.ground.clear();
    this.home.clear();
    this.front.clear();
    this.animation.clear();
  }

  public updateAnimations(deltaTime: number): void {
    this.animation.update(deltaTime);
  }
}

function drawYard(g: Graphics, s: CampStyle): void {
  const { LEFT, RIGHT, TOP, BOTTOM } = CAMP_WALL;
  g.ellipse(2, 10, 86, 72).fill({ color: 0x000000, alpha: 0.14 });
  g.rect(LEFT, TOP - 6, RIGHT - LEFT, BOTTOM - TOP + 4).fill(s.yard);
  for (let i = 0; i < 14; i++) {
    const rx = 6 + wobble(i) * 12;
    g.ellipse(
      LEFT + rx + wobble(i + 20) * (130 - rx * 2),
      TOP + 10 + wobble(i + 40) * 92,
      rx,
      rx * 0.4
    ).fill({
      color: tint(s.yard, i % 2 ? -0.18 : 0.12),
      alpha: 0.5,
    });
  }
  // Worn track from the gate to the fire and the front door
  g.poly([LEFT, -24, -30, -20, -8, -8, 18, -10, 26, 8, 20, 30, -20, 34, -40, 26, LEFT, 24]).fill({
    color: s.worn,
    alpha: 0.85,
  });
  g.ellipse(CAMP_FIRE.x, CAMP_FIRE.y + 1, 25, 14).fill(tint(s.worn, 0.1));
}

/** Everything in front of the home, back to front. */
function drawFront(g: Graphics, s: CampStyle, levels: CampLevels, wallHeight: number): void {
  const { LEFT, RIGHT, TOP, BOTTOM, GATE } = CAMP_WALL;
  watchtower(g, s);
  barrierSide(g, s.wall, LEFT, TOP + 8, -GATE - 6, wallHeight, s.wallColor, 2);
  gatePost(g, -GATE, s);
  flagpole(g);
  radioMast(g, levels.radio);
  if (levels.workshop > 0) {
    workshop(g, 43, 30, levels.workshop);
  } else {
    pupTent(g, 44, 28, s.cloth);
  }
  campfire(g);
  crates(g, 26, 8, levels.cache);
  nest(g);
  medicTent(g, 0, 53);
  if (levels.scavengers > 0) {
    truck(g, 41, 52, levels.scavengers, s.cloth);
  } else {
    pupTent(g, 42, 52, tint(s.cloth, 0.15));
  }
  barrierSide(g, s.wall, RIGHT, TOP + 8, BOTTOM, wallHeight, s.wallColor, 6);
  gatePost(g, GATE + 8, s);
  barrierSide(g, s.wall, LEFT, GATE + 17, BOTTOM, wallHeight, s.wallColor, 9);
  barrierRow(g, s.wall, LEFT, RIGHT, BOTTOM + 3, 12, s.wallColor, 4);
  spikes(g, -GATE - 4, -1);
  spikes(g, GATE + 14, 1);
}

function gatePost(g: Graphics, y: number, s: CampStyle): void {
  const x = CAMP_WALL.LEFT;
  const c = s.home === 'module' ? 0xaebabd : WOOD;
  g.ellipse(x + 2, y + 1, 10, 4).fill({ color: 0x000000, alpha: 0.35 });
  g.rect(x - 6, y - 34, 12, 35)
    .fill(c)
    .stroke(HEAVY);
  g.rect(x - 5, y - 33, 3.5, 33).fill(tint(c, 0.25));
  g.rect(x - 7, y - 22, 14, 4).fill(tint(c, -0.4));
  g.rect(x - 8, y - 38, 16, 6)
    .fill(tint(c, 0.15))
    .stroke(LINE);
}

/** Crossed stakes keeping the dead off the gate posts. */
function spikes(g: Graphics, y: number, dir: number): void {
  const x = CAMP_WALL.LEFT - 13;
  for (let i = 0; i < 2; i++) {
    const cx = x - i * 11;
    const cy = y + dir * 4;
    const legs = (width: number, color: number): void => {
      g.moveTo(cx - 7, cy + 5)
        .lineTo(cx + 6, cy - 11)
        .moveTo(cx + 7, cy + 5)
        .lineTo(cx - 6, cy - 11)
        .stroke({ width, color, cap: 'round' });
    };
    legs(5, INK);
    legs(2.6, 0xb08a5c);
  }
  g.moveTo(x - 20, y + dir * 4 - 3)
    .lineTo(x + 8, y + dir * 4 - 3)
    .stroke({ width: 4.4, color: INK });
  g.moveTo(x - 19, y + dir * 4 - 3)
    .lineTo(x + 7, y + dir * 4 - 3)
    .stroke({ width: 2, color: WOOD });
}

function watchtower(g: Graphics, s: CampStyle): void {
  const { x, y, lift } = CAMP_TOWER;
  const deck = y - lift;
  g.ellipse(x + 2, y + 1, 16, 5).fill({ color: 0x000000, alpha: 0.35 });
  const legs = (width: number, color: number): void => {
    g.moveTo(x - 12, y)
      .lineTo(x - 9, deck)
      .moveTo(x + 12, y)
      .lineTo(x + 9, deck)
      .moveTo(x - 11, y - 5)
      .lineTo(x + 10, deck + 12)
      .moveTo(x + 11, y - 5)
      .lineTo(x - 10, deck + 12)
      .stroke({ width, color });
  };
  legs(5.4, INK);
  legs(2.8, WOOD);
  g.rect(x - 15, deck - 2, 30, 6)
    .fill(WOOD)
    .stroke(HEAVY);
  // Roof first, then the parapet, so the lookout stands between them
  g.rect(x - 13, deck - 30, 3, 28)
    .fill(tint(WOOD, -0.2))
    .stroke({ width: 1, color: INK });
  g.rect(x + 10, deck - 30, 3, 28)
    .fill(tint(WOOD, -0.2))
    .stroke({ width: 1, color: INK });
  g.poly([x - 19, deck - 28, x - 10, deck - 39, x + 10, deck - 39, x + 19, deck - 28])
    .fill(s.cloth)
    .stroke(HEAVY);
  g.poly([x - 11, deck - 38, x + 10, deck - 38, x + 12, deck - 35, x - 13, deck - 35]).fill(
    tint(s.cloth, 0.3)
  );
}

function flagpole(g: Graphics): void {
  const { x, y, height } = CAMP_FLAG;
  g.ellipse(x + 1, y + 1, 6, 2.4).fill({ color: 0x000000, alpha: 0.35 });
  g.rect(x - 1.8, y - height, 3.6, height)
    .fill(0xc9c3b0)
    .stroke({ width: 1.2, color: INK });
  g.circle(x, y - height, 3)
    .fill(0xe0b23c)
    .stroke({ width: 1.2, color: INK });
}

function radioMast(g: Graphics, level: number): void {
  if (level === 0) {
    return;
  }
  const { x, y } = CAMP_RADIO;
  const top = y - radioMastHeight(level);
  const frame = (width: number, color: number): void => {
    g.moveTo(x - 8, y)
      .lineTo(x, top)
      .lineTo(x + 8, y);
    for (let ly = y - 6; ly > top + 10; ly -= 10) {
      const half = (8 * (ly - top)) / (y - top);
      g.moveTo(x - half, ly).lineTo(x + half * 0.8, ly - 8);
    }
    g.stroke({ width, color, join: 'round' });
  };
  frame(4.6, INK);
  frame(2.2, 0xb3bbb6);
  g.ellipse(x - 5, top + 13, 5.5, 6.5)
    .fill(0xdfe3e0)
    .stroke(LINE);
}

function campfire(g: Graphics): void {
  const { x, y } = CAMP_FIRE;
  // Benches either side
  for (const [bx, by] of [
    [x - 20, y + 2],
    [x + 20, y + 3],
  ]) {
    g.roundRect(bx - 5, by - 3, 11, 9, 3)
      .fill(WOOD)
      .stroke(LINE);
    g.rect(bx - 4, by - 2, 9, 2).fill(tint(WOOD, 0.25));
  }
  g.ellipse(x, y + 1, 11, 6).fill(0x1d1a16);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    g.ellipse(x + Math.cos(a) * 10.5, y + 1 + Math.sin(a) * 5.6, 3.6, 2.8)
      .fill(tint(0x8b8d85, (wobble(i) - 0.5) * 0.3))
      .stroke({ width: 1.2, color: INK });
  }
}

/** The stockpile, higher with every level of the supply cache. */
function crates(g: Graphics, x: number, y: number, level: number): void {
  const spots: ReadonlyArray<readonly [number, number]> = [
    [0, 0],
    [12, 1],
    [6, -10],
    [-12, 2],
    [-6, -9],
    [0, -20],
  ];
  g.ellipse(x + 3, y + 2, 20, 4).fill({ color: 0x000000, alpha: 0.3 });
  spots.slice(0, 2 + level + (level > 2 ? 1 : 0)).forEach(([dx, dy], i) => {
    const c = i % 3 === 1 ? 0x5f6e3c : 0xa07a4a;
    g.rect(x + dx - 6, y + dy - 11, 12, 11)
      .fill(c)
      .stroke(LINE);
    g.rect(x + dx - 5, y + dy - 10, 10, 2.4).fill(tint(c, 0.28));
    g.moveTo(x + dx - 6, y + dy)
      .lineTo(x + dx + 6, y + dy - 8)
      .stroke({ width: 1.3, color: INK, alpha: 0.5 });
  });
}

/** Sandbag nest covering the gate; the gun turns with its gunner in the animated layer. */
function nest(g: Graphics): void {
  const { x, y } = CAMP_NEST;
  g.ellipse(x + 1, y + 4, 19, 8).fill({ color: 0x000000, alpha: 0.3 });
  for (let row = 0; row < 2; row++) {
    for (let i = 0; i < 6; i++) {
      const a = Math.PI * (0.45 + (i / 5) * 0.95);
      g.ellipse(x + Math.cos(a) * 16, y + Math.sin(a) * 9 - row * 5 + 3, 6.4, 4.4)
        .fill(tint(0xb29c70, row ? 0.08 : -0.18))
        .stroke({ width: 1.3, color: INK });
    }
  }
}

function pupTent(g: Graphics, x: number, y: number, color: number): void {
  g.ellipse(x + 1, y + 1, 19, 4).fill({ color: 0x000000, alpha: 0.3 });
  g.poly([x - 17, y, x - 8, y - 18, x + 9, y - 18, x + 18, y])
    .fill(color)
    .stroke(HEAVY);
  g.poly([x - 8, y - 17, x + 9, y - 17, x + 12, y - 11, x - 5, y - 11]).fill(tint(color, 0.22));
  g.poly([x - 17, y, x - 8, y - 18, x + 1, y])
    .fill(tint(color, -0.25))
    .stroke(LINE);
  g.poly([x - 12, y, x - 8, y - 11, x - 3, y]).fill(0x1d1a16);
}

function medicTent(g: Graphics, x: number, y: number): void {
  g.ellipse(x + 1, y + 1, 22, 4).fill({ color: 0x000000, alpha: 0.3 });
  g.rect(x - 18, y - 12, 36, 12)
    .fill(0xcfc8b0)
    .stroke(HEAVY);
  g.poly([x - 21, y - 11, x - 13, y - 24, x + 13, y - 24, x + 21, y - 11])
    .fill(0xf0ebda)
    .stroke(HEAVY);
  g.rect(x - 2, y - 23, 4, 11).fill(0xc23a2a);
  g.rect(x - 5.5, y - 19.5, 11, 4).fill(0xc23a2a);
  g.poly([x - 5, y, x - 3, y - 11, x + 3, y - 11, x + 5, y])
    .fill(0xffd27a)
    .stroke(LINE);
}

function workshop(g: Graphics, x: number, y: number, level: number): void {
  g.ellipse(x + 1, y + 1, 21, 4).fill({ color: 0x000000, alpha: 0.3 });
  g.rect(x - 17, y - 17, 34, 17)
    .fill(0x6a6f62)
    .stroke(HEAVY);
  g.poly([x - 20, y - 16, x - 14, y - 26, x + 14, y - 26, x + 20, y - 16])
    .fill(STEEL)
    .stroke(HEAVY);
  g.poly([x - 13, y - 25, x + 13, y - 25, x + 15, y - 22, x - 15, y - 22]).fill(tint(STEEL, 0.35));
  g.rect(x - 13, y - 13, 17, 13)
    .fill(0x2a2a24)
    .stroke(LINE);
  // Orange glow of the forge and one tool on the wall per level
  g.rect(x - 11, y - 5, 7, 5).fill(0xff9a3c);
  for (let i = 0; i < level; i++) {
    g.rect(x + 7 + i * 3.4, y - 12, 1.8, 8).fill(0xe2ddc8);
  }
}

function truck(g: Graphics, x: number, y: number, level: number, cloth: number): void {
  g.ellipse(x, y + 1, 22, 4).fill({ color: 0x000000, alpha: 0.35 });
  g.poly([
    x - 20,
    y - 4,
    x - 20,
    y - 11,
    x - 5,
    y - 11,
    x - 1,
    y - 20,
    x + 11,
    y - 20,
    x + 15,
    y - 11,
    x + 20,
    y - 10,
    x + 20,
    y - 4,
  ])
    .fill(0xb8602f)
    .stroke(HEAVY);
  g.poly([x, y - 11, x + 2, y - 18, x + 10, y - 18, x + 13, y - 11])
    .fill(0xa9cdd0)
    .stroke({ width: 1, color: INK });
  // Haul in the back, one load per level
  for (let i = 0; i < level; i++) {
    g.roundRect(x - 19 + i * 4.6, y - 17 - (i % 2) * 4, 8, 7, 1.5)
      .fill(i % 2 ? 0xa07a4a : cloth)
      .stroke({ width: 1.3, color: INK });
  }
  for (const dx of [-12, 12]) {
    g.circle(x + dx, y - 3, 5)
      .fill(0x202120)
      .stroke(LINE);
    g.circle(x + dx, y - 3, 1.9).fill(STEEL);
  }
}
