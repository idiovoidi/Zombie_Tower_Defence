import { upgradeTier } from './balanceConstants';
import type { TowerSpecialty } from './towerSpecialties';

/**
 * The Floodlight never shoots. It lights every zombie in its reach (no more hiding, Machine Guns
 * and Snipers hit harder, Grenades land where they are aimed) and the towers beside it fire faster.
 *
 * Pure numbers, shared by the game, its panels and the balance simulator.
 */
export const FLOODLIGHT = {
  TYPE: 'Floodlight',
  /** A zombie stays lit this long after the light last touched it. */
  LIT_MS: 260,
  /** How often the light looks for zombies. */
  BEAT_MS: 100,
  AURA_RADIUS: 110,
  AURA_PER_TIER: 8,
  BOOST: 0.1,
  BOOST_PER_TIER: 0.03,
} as const;

export interface FloodlightStats {
  /** Towers this close fire faster. */
  aura: number;
  /** How much faster (0.1 = 10%). */
  boost: number;
  /** How much slower lit zombies walk (0 unless it is a Searchlight). */
  dazzle: number;
}

export function floodlightStats(level: number, specialty: TowerSpecialty | null): FloodlightStats {
  const tier = upgradeTier(level);
  return {
    aura: FLOODLIGHT.AURA_RADIUS + tier * FLOODLIGHT.AURA_PER_TIER,
    boost: (FLOODLIGHT.BOOST + tier * FLOODLIGHT.BOOST_PER_TIER) * (specialty?.boost ?? 1),
    dazzle: specialty?.dazzle ?? 0,
  };
}

/** The best boost reaching a spot: lights don't add up, the strongest one counts. */
export function boostAt(
  at: { x: number; y: number },
  lights: ReadonlyArray<{ x: number; y: number; stats: FloodlightStats }>
): number {
  let best = 0;
  for (const { x, y, stats } of lights) {
    if ((x - at.x) ** 2 + (y - at.y) ** 2 <= stats.aura ** 2) {
      best = Math.max(best, stats.boost);
    }
  }
  return best;
}
