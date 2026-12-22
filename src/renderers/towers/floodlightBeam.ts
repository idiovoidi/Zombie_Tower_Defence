import type { Graphics } from 'pixi.js';

const WARM = 0xffe9b0;

/** Soft light on the ground out to the tower's reach. */
export function drawPool(g: Graphics, range: number): void {
  g.clear();
  for (const share of [1, 0.82, 0.62, 0.4]) {
    g.circle(0, 0, range * share).fill({ color: WARM, alpha: 0.028 });
  }
  g.circle(0, 0, range).stroke({ width: 1.5, color: WARM, alpha: 0.14 });
}

/** The lamp's beam along +X: a few cones inside each other, brightest close to the lamp. */
export function drawBeam(g: Graphics, range: number): void {
  g.clear();
  const start = 14;
  for (const [length, spread, alpha] of [
    [1, 0.3, 0.07],
    [0.94, 0.22, 0.08],
    [0.8, 0.15, 0.09],
    [0.58, 0.1, 0.1],
  ]) {
    const reach = range * length;
    g.moveTo(start, -5)
      .lineTo(Math.cos(spread) * reach, -Math.sin(spread) * reach)
      .arc(0, 0, reach, -spread, spread)
      .lineTo(start, 5)
      .closePath()
      .fill({ color: WARM, alpha });
  }
}
