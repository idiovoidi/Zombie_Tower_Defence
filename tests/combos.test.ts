import { describe, expect, it } from 'vitest';
import { COMBOS, comboFor, hitMultiplier, TOWER_COMBO_TEXT } from '../src/config/combos';
import { TOWER_ORDER } from '../src/config/towerInfo';

const clean = { slimed: false, stunned: false, cracked: false, lit: false };

describe('tower combos', () => {
  it('nothing special happens to an unmarked zombie', () => {
    for (const tower of TOWER_ORDER) {
      expect(comboFor(tower, clean)).toBeNull();
    }
  });

  it('each mark is cashed in by its own towers only', () => {
    const kinds = (marks: typeof clean) =>
      TOWER_ORDER.map(t => comboFor(t, marks)?.kind).filter(Boolean);
    expect(kinds({ ...clean, slimed: true }).sort()).toEqual(['flare', 'shock']);
    expect(kinds({ ...clean, stunned: true })).toEqual(['headshot']);
    expect(kinds({ ...clean, cracked: true })).toEqual(['breach', 'breach']);
  });

  it('a breach ignores what is left of the armor, other combos do not', () => {
    const breach = comboFor('MachineGun', { ...clean, cracked: true });
    const headshot = comboFor('Sniper', { ...clean, stunned: true });
    expect(hitMultiplier(0.4, breach)).toBeCloseTo(COMBOS.BREACH_DAMAGE);
    expect(hitMultiplier(0.5, headshot)).toBeCloseTo(0.5 * COMBOS.HEADSHOT_DAMAGE);
    expect(hitMultiplier(0.4, null)).toBe(0.4);
  });

  it('every tower tells the player what it works with', () => {
    for (const tower of TOWER_ORDER) {
      expect(TOWER_COMBO_TEXT[tower], tower).toBeTruthy();
    }
  });
});
