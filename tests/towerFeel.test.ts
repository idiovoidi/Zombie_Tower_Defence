import { describe, expect, test, vi } from 'vitest';

vi.mock('pixi.js');

const { popScale } = await import('../src/objects/Tower');

describe('Tower place / upgrade pop', () => {
  test('starts off-scale and settles exactly at rest', () => {
    const place0 = popScale('place', 0);
    expect(place0.x).toBeGreaterThan(1.1); // lands squashed wide
    expect(place0.y).toBeLessThan(0.9);
    expect(popScale('place', 1)).toEqual({ x: 1, y: 1 });

    const peak = Math.max(...[0.1, 0.2, 0.3].map(t => popScale('upgrade', t).x));
    expect(peak).toBeGreaterThan(1.08);
    const end = popScale('upgrade', 1);
    expect(end.x).toBeCloseTo(1);
    expect(end.y).toBeCloseTo(1);
  });

  test('never collapses or balloons', () => {
    for (let t = 0; t <= 1; t += 0.02) {
      for (const kind of ['place', 'upgrade'] as const) {
        const s = popScale(kind, t);
        expect(s.x).toBeGreaterThan(0.7);
        expect(s.x).toBeLessThan(1.3);
        expect(s.y).toBeGreaterThan(0.7);
        expect(s.y).toBeLessThan(1.3);
      }
    }
  });
});
