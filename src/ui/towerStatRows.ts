import { sludgePoolStats } from '../config/balanceConstants';
import { floodlightStats } from '../config/floodlight';
import { calculateGrenadeBlastRadius } from '../config/towerConstants';
import type { TowerSpecialty } from '../config/towerSpecialties';

export interface StatRow {
  label: string;
  value: string;
  /** What the next level makes it, when that differs. */
  next?: string;
}

export interface CombatStats {
  damage: number;
  range: number;
  fireRate: number;
}

const round = (n: number): string => String(Math.round(n * 100) / 100);

function rows(
  type: string,
  level: number,
  stats: CombatStats,
  path: TowerSpecialty | null
): Array<[string, string]> {
  if (type === 'Floodlight') {
    const light = floodlightStats(level, path);
    return [
      ['Boost', `+${Math.round(light.boost * 100)}%`],
      ['Boosts to', round(light.aura)],
      ['Light', round(stats.range)],
    ];
  }
  if (type === 'Sludge') {
    const pool = sludgePoolStats(level);
    return [
      ['Slows', `${Math.round(pool.slow * 100)}%`],
      ['Damage', `${round(stats.damage)}/s`],
      ['Pool size', round(pool.radius)],
      ['Reach', round(stats.range)],
    ];
  }
  const out: Array<[string, string]> = [
    ['Damage', round(stats.damage)],
    ['Shots', `${round(stats.fireRate)}/s`],
    ['Reach', round(stats.range)],
  ];
  if (type === 'Grenade') {
    out.push(['Blast size', round(calculateGrenadeBlastRadius(level))]);
  }
  return out;
}

/** The stats that matter for a tower, each with its value one level up. */
export function towerStatRows(
  type: string,
  level: number,
  now: CombatStats,
  next: CombatStats | null,
  path: TowerSpecialty | null = null,
  nextPath: TowerSpecialty | null = path
): StatRow[] {
  const after = next ? rows(type, level + 1, next, nextPath) : [];
  return rows(type, level, now, path).map(([label, value], i) => {
    const later = after[i]?.[1];
    return later !== undefined && later !== value
      ? { label, value, next: later }
      : { label, value };
  });
}

/** "Two bolts per shot": what a finished path does, for the panel. */
export function pathLine(specialty: TowerSpecialty): string {
  return `${specialty.name}: ${specialty.blurb}`;
}
