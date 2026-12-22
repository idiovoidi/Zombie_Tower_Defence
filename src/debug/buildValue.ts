import {
  calculateTowerDamage,
  calculateTowerFireRate,
  calculateTowerRange,
} from '../config/towerConstants';
import {
  applySpecialty,
  getSpecialties,
  SPECIALTY_LEVEL,
  type TowerSpecialty,
} from '../config/towerSpecialties';

/**
 * How a good player values towers and upgrades. Shared by the campaign balance sim
 * (tests/sim/campaignSim.ts) and the in-game playtest bot, so the two play the same way.
 */

export interface Point {
  x: number;
  y: number;
}

export interface WeightedSegment {
  a: Point;
  b: Point;
  /** Share of zombies that walk this stretch (1 on maps without forks). */
  weight: number;
}

const BURN_DAMAGE = 90; // BurnState: 30/s for 3 s

export function statsAt(type: string, level: number, specialty: TowerSpecialty | null) {
  return applySpecialty(
    {
      damage: calculateTowerDamage(type, level),
      range: calculateTowerRange(type, level),
      fireRate: calculateTowerFireRate(type, level),
    },
    level >= SPECIALTY_LEVEL ? specialty : null
  );
}

/** Rough damage per second, counting splash and chains, used to compare buys. */
export function effectiveDps(
  type: string,
  level: number,
  specialty: TowerSpecialty | null
): number {
  const s = statsAt(type, level, specialty);
  switch (type) {
    case 'Tesla': {
      const jumps = Math.max(1, level + (specialty?.extraChain ?? 0));
      let mult = 0;
      for (let j = 0; j < jumps; j++) {
        mult += 0.65 ** j;
      }
      return s.damage * s.fireRate * (1 + (mult - 1) * 0.6);
    }
    case 'Grenade':
      return s.damage * s.fireRate * 2.2;
    case 'Shotgun':
      return s.damage * s.fireRate * 1.2;
    case 'Flame':
      return (s.damage + BURN_DAMAGE) * s.fireRate * 1.2;
    case 'Sludge':
    case 'Floodlight':
      return 0;
    default:
      return s.damage * s.fireRate;
  }
}

/** The stronger of a tower's two upgrade paths, by the same rough damage estimate. */
export function pickSpecialty(type: string): TowerSpecialty | null {
  const paths = getSpecialties(type);
  if (!paths) {
    return null;
  }
  const score = (p: TowerSpecialty) => effectiveDps(type, SPECIALTY_LEVEL, p) * (p.range ?? 1);
  return score(paths[1]) > score(paths[0]) ? paths[1] : paths[0];
}

export function distToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
  return Math.hypot(p.x - (a.x + dx * t), p.y - (a.y + dy * t));
}

/** Weighted length of path inside a circle (sampled every 10 px). */
export function pathCoverage(segments: WeightedSegment[], p: Point, range: number): number {
  let total = 0;
  for (const s of segments) {
    const len = Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y);
    const n = Math.max(1, Math.round(len / 10));
    let inside = 0;
    for (let i = 0; i <= n; i++) {
      const x = s.a.x + ((s.b.x - s.a.x) * i) / n;
      const y = s.a.y + ((s.b.y - s.a.y) * i) / n;
      if ((x - p.x) ** 2 + (y - p.y) ** 2 <= range * range) {
        inside++;
      }
    }
    total += (inside / (n + 1)) * len * s.weight;
  }
  return total;
}
