import { describe, expect, test } from 'vitest';
import { sludgePoolStats } from '../src/config/balanceConstants';
import { towerStatRows } from '../src/ui/towerStatRows';

const now = { damage: 7, range: 210, fireRate: 7 };

describe('tower panel stats', () => {
  test('shows the next level only where it changes', () => {
    const rows = towerStatRows('MachineGun', 1, now, { damage: 8, range: 210, fireRate: 8.54 });
    expect(rows).toEqual([
      { label: 'Damage', value: '7', next: '8' },
      { label: 'Shots', value: '7/s', next: '8.54/s' },
      { label: 'Reach', value: '210' },
    ]);
  });

  test('a maxed tower has nothing next', () => {
    expect(towerStatRows('Sniper', 5, now, null).every(row => row.next === undefined)).toBe(true);
  });

  test('sludge numbers match the pools the game makes', () => {
    const rows = towerStatRows('Sludge', 2, now, now);
    const slow = (level: number): string => `${Math.round(sludgePoolStats(level).slow * 100)}%`;
    expect(rows[0]).toEqual({ label: 'Slows', value: slow(2), next: slow(3) });
  });

  test('grenades list their blast size', () => {
    expect(towerStatRows('Grenade', 1, now, null).map(r => r.label)).toContain('Blast size');
  });
});
