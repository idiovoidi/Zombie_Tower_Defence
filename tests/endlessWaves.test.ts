import { describe, expect, it } from 'vitest';
import { buildDefaultWaveTable } from '../src/config/waveTable';
import { WaveManager } from '../src/managers/WaveManager';

const total = (groups: { count: number }[]) => groups.reduce((n, g) => n + g.count, 0);

describe('endless waves past the table', () => {
  const table = buildDefaultWaveTable();

  it('keeps sending zombies after the last built-in wave, and more each time', () => {
    const last = table.size;
    const w101 = WaveManager.beyondTable(table, last + 1);
    const w121 = WaveManager.beyondTable(table, last + 21);
    expect(total(w101)).toBeGreaterThan(0);
    expect(total(w121)).toBeGreaterThan(total(w101));
    expect(WaveManager.beyondTable(table, 5)).toEqual([]);
  });

  it('does not change the built-in table', () => {
    const before = total(table.get(table.size) ?? []);
    WaveManager.beyondTable(table, table.size + 40);
    expect(total(table.get(table.size) ?? [])).toBe(before);
  });
});
