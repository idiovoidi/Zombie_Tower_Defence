/**
 * Upgrade paths. Reaching SPECIALTY_LEVEL, each tower type picks one of two specialties that
 * reshape it for the rest of its upgrades (multipliers on top of the normal level stats).
 */
export const SPECIALTY_LEVEL = 3;

export interface TowerSpecialty {
  id: string;
  name: string;
  /** One short line for the tower panel. */
  blurb: string;
  damage: number;
  range: number;
  fireRate: number;
  /** Tesla: extra chain jumps. */
  extraChain?: number;
  /** Shotgun: pellets per blast (default 7). */
  pellets?: number;
  /** Floodlight: how much stronger its boost to neighbours is. */
  boost?: number;
  /** Floodlight: how much slower lit zombies walk. */
  dazzle?: number;
  /** Badge colour on the tower. */
  color: number;
}

const GOLD = 0xffc23d;
const CYAN = 0x4fd8ff;

const pair = (
  a: Omit<TowerSpecialty, 'color'>,
  b: Omit<TowerSpecialty, 'color'>
): readonly [TowerSpecialty, TowerSpecialty] => [
  { ...a, color: GOLD },
  { ...b, color: CYAN },
];

const TOWER_SPECIALTIES: Readonly<Record<string, readonly [TowerSpecialty, TowerSpecialty]>> = {
  MachineGun: pair(
    {
      id: 'minigun',
      name: 'MINIGUN',
      blurb: 'Fires much faster, lighter rounds',
      damage: 0.85,
      range: 1,
      fireRate: 1.6,
    },
    {
      id: 'ap_rounds',
      name: 'AP ROUNDS',
      blurb: 'Heavy rounds that punch through armor',
      damage: 1.6,
      range: 1.1,
      fireRate: 0.85,
    }
  ),
  Sniper: pair(
    {
      id: 'deadeye',
      name: 'DEADEYE',
      blurb: 'Huge single hits for big targets',
      damage: 1.7,
      range: 1,
      fireRate: 0.85,
    },
    {
      id: 'spotter',
      name: 'SPOTTER',
      blurb: 'Longer reach and quicker reload',
      damage: 1,
      range: 1.15,
      fireRate: 1.3,
    }
  ),
  Shotgun: pair(
    {
      id: 'slug',
      name: 'SLUG',
      blurb: 'Tighter, harder-hitting blasts',
      damage: 1.45,
      range: 1.15,
      fireRate: 0.9,
      pellets: 5,
    },
    {
      id: 'scattergun',
      name: 'SCATTERGUN',
      blurb: 'More pellets, fires faster',
      damage: 1.1,
      range: 0.95,
      fireRate: 1.3,
      pellets: 10,
    }
  ),
  Flame: pair(
    {
      id: 'napalm',
      name: 'NAPALM',
      blurb: 'Hotter fire, more burn damage',
      damage: 1.5,
      range: 1,
      fireRate: 1,
    },
    {
      id: 'wide_nozzle',
      name: 'WIDE NOZZLE',
      blurb: 'Longer flames reach further',
      damage: 1.05,
      range: 1.3,
      fireRate: 1.1,
    }
  ),
  Grenade: pair(
    {
      id: 'heavy_shells',
      name: 'HEAVY SHELLS',
      blurb: 'Bigger blasts, slower reload',
      damage: 1.6,
      range: 1,
      fireRate: 0.85,
    },
    {
      id: 'rapid_launcher',
      name: 'RAPID LAUNCHER',
      blurb: 'Lobs grenades much faster',
      damage: 0.9,
      range: 1.05,
      fireRate: 1.6,
    }
  ),
  Tesla: pair(
    {
      id: 'overcharge',
      name: 'OVERCHARGE',
      blurb: 'Stronger bolts, fewer jumps',
      damage: 1.6,
      range: 1,
      fireRate: 1,
      extraChain: -1,
    },
    {
      id: 'storm_coil',
      name: 'STORM COIL',
      blurb: 'Arcs jump to 2 more zombies',
      damage: 0.95,
      range: 1.15,
      fireRate: 1,
      extraChain: 2,
    }
  ),
  Sludge: pair(
    {
      id: 'toxic',
      name: 'TOXIC SLUDGE',
      blurb: 'Sludge shots hit much harder',
      damage: 1.7,
      range: 1,
      fireRate: 1,
    },
    {
      id: 'rapid_pump',
      name: 'RAPID PUMP',
      blurb: 'Lays sludge faster and further',
      damage: 1,
      range: 1.2,
      fireRate: 1.4,
    }
  ),
  Floodlight: pair(
    {
      id: 'command_post',
      name: 'COMMAND POST',
      blurb: 'Towers beside it fire much faster',
      damage: 1,
      range: 1,
      fireRate: 1,
      boost: 1.6,
    },
    {
      id: 'searchlight',
      name: 'SEARCHLIGHT',
      blurb: 'Far wider light that slows zombies 15%',
      damage: 1,
      range: 1.4,
      fireRate: 1,
      dazzle: 0.15,
    }
  ),
};

export function getSpecialties(type: string): readonly [TowerSpecialty, TowerSpecialty] | null {
  return TOWER_SPECIALTIES[type] ?? null;
}

export function findSpecialty(type: string, id: string | null): TowerSpecialty | null {
  if (!id) {
    return null;
  }
  return getSpecialties(type)?.find(s => s.id === id) ?? null;
}

/** Stats after a specialty's multipliers (damage and range are whole numbers in the game). */
export function applySpecialty(
  stats: { damage: number; range: number; fireRate: number },
  specialty: TowerSpecialty | null
): { damage: number; range: number; fireRate: number } {
  if (!specialty) {
    return stats;
  }
  return {
    damage: Math.max(1, Math.round(stats.damage * specialty.damage)),
    range: Math.round(stats.range * specialty.range),
    fireRate: Math.round(stats.fireRate * specialty.fireRate * 100) / 100,
  };
}
