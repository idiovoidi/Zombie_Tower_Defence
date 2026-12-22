import { describe, expect, test } from 'vitest';
import { COMBOS, litMultiplier } from '../src/config/combos';
import { boostAt, FLOODLIGHT, floodlightStats } from '../src/config/floodlight';
import { getTowerTypeFromKey } from '../src/config/hotkeyConfig';
import { calculateTowerFireRate, getTowerStats } from '../src/config/towerConstants';
import { TOWER_ORDER } from '../src/config/towerInfo';
import { getSpecialties } from '../src/config/towerSpecialties';
import { MarkState } from '../src/objects/zombies/MarkState';
import { towerStatRows } from '../src/ui/towerStatRows';

const light = (x: number, level = 1) => ({ x, y: 0, stats: floodlightStats(level, null) });

describe('Floodlight', () => {
  test('is the eighth tower and never shoots', () => {
    expect(TOWER_ORDER[7]).toBe(FLOODLIGHT.TYPE);
    expect(getTowerTypeFromKey('8')).toBe(FLOODLIGHT.TYPE);
    expect(getTowerStats(FLOODLIGHT.TYPE)?.damage).toBe(0);
    expect(calculateTowerFireRate(FLOODLIGHT.TYPE, 5)).toBe(0);
  });

  test('speeds up towers beside it, and two lights do not add up', () => {
    const one = boostAt({ x: 0, y: 0 }, [light(60)]);
    expect(one).toBeCloseTo(FLOODLIGHT.BOOST);
    expect(boostAt({ x: 0, y: 0 }, [light(60), light(-60)])).toBe(one);
    expect(boostAt({ x: 0, y: 0 }, [light(60), light(-60, 4)])).toBeGreaterThan(one);
    expect(boostAt({ x: 0, y: 0 }, [light(FLOODLIGHT.AURA_RADIUS + 1)])).toBe(0);
  });

  test('its two paths: more boost, or wide light that slows', () => {
    const [post, search] = getSpecialties(FLOODLIGHT.TYPE) ?? [null, null];
    const plain = floodlightStats(3, null);
    expect(floodlightStats(3, post).boost).toBeGreaterThan(plain.boost);
    expect(floodlightStats(3, post).dazzle).toBe(0);
    expect(floodlightStats(3, search).dazzle).toBeGreaterThan(0);
    expect(search?.range).toBeGreaterThan(1);
  });

  test('aimed fire hits lit zombies harder, for as long as they are lit', () => {
    const marks = new MarkState();
    expect(litMultiplier('Sniper', marks)).toBe(1);
    marks.light(FLOODLIGHT.LIT_MS);
    expect(litMultiplier('Sniper', marks)).toBe(COMBOS.LIT_DAMAGE);
    expect(litMultiplier('MachineGun', marks)).toBe(COMBOS.LIT_DAMAGE);
    expect(litMultiplier('Tesla', marks)).toBe(1);
    marks.update(FLOODLIGHT.LIT_MS + 1);
    expect(marks.lit).toBe(false);
  });

  test('the panel shows its boost, not damage', () => {
    const stats = { damage: 1, range: 185, fireRate: 0 };
    const rows = towerStatRows(FLOODLIGHT.TYPE, 1, stats, { ...stats, range: 207 });
    expect(rows.map(r => r.label)).toEqual(['Boost', 'Boosts to', 'Light']);
    expect(rows[0]).toEqual({ label: 'Boost', value: '+10%', next: '+13%' });
  });
});
