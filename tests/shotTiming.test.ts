import { describe, expect, it } from 'vitest';
import { nextLastShotTime } from '../src/objects/shotTiming';

/** Fires like TowerCombatManager: in each update, shoot while the interval has passed (max 6). */
function shotsFired(fireRate: number, stepMs: number, totalMs: number): number {
  const interval = 1000 / fireRate;
  let clock = 0;
  let last = Number.NEGATIVE_INFINITY;
  let shots = 0;
  while (clock < totalMs) {
    clock += stepMs;
    for (let n = 0; n < 6 && clock - last >= interval; n++) {
      last = nextLastShotTime(last, interval, clock, stepMs);
      shots++;
    }
  }
  return shots;
}

// Found by the playtest bot: at 4x speed in a slow browser, towers fired far below their rate
describe('tower fire rate does not depend on update length', () => {
  it.each([16.7, 33, 67, 133, 400])('8.5 shots/s with %s ms updates', step => {
    expect(shotsFired(8.5, step, 10_000)).toBeGreaterThanOrEqual(84);
    expect(shotsFired(8.5, step, 10_000)).toBeLessThanOrEqual(87);
  });

  it('slow towers are unchanged', () => {
    const fine = shotsFired(0.8, 16.7, 10_000);
    expect(fine).toBeGreaterThanOrEqual(8);
    expect(fine).toBeLessThanOrEqual(9);
    expect(shotsFired(0.8, 400, 10_000)).toBe(fine);
  });

  it('an idle tower does not fire a burst when a target appears', () => {
    const interval = 1000 / 8.5;
    const last = nextLastShotTime(Number.NEGATIVE_INFINITY, interval, 60_000, 16.7);
    // Next shot is a full interval away, not immediate
    expect(60_000 - last).toBeLessThan(interval);
  });
});
