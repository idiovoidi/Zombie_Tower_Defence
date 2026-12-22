/**
 * How towers work together. Three towers leave a mark on a zombie and the others cash it in:
 *
 *   Sludge   SLIMES       -> Flame sets it off (FLARE-UP), Tesla conducts (SHOCK)
 *   Tesla    STUNS        -> Sniper lands a HEADSHOT
 *   Grenade  CRACKS armor -> Machine Gun and Shotgun BREACH it
 *
 * And the Floodlight LIGHTS them: Machine Gun and Sniper hit harder, Grenades land true.
 *
 * Pure numbers and rules only, shared by the game and the balance simulator.
 */

type ComboKind = 'flare' | 'shock' | 'headshot' | 'breach';

export interface ZombieMarks {
  slimed: boolean;
  stunned: boolean;
  cracked: boolean;
  lit: boolean;
}

export const COMBOS = {
  /** Slime sticks this long after a zombie leaves the pool. */
  SLIME_MS: 2500,
  /** Armor stays cracked this long after a blast. */
  CRACK_MS: 4500,
  /** A normal tesla bolt stuns its first target briefly; a slimed target much longer. */
  STUN_MS: 280,
  SHOCK_STUN_MS: 1000,
  /** After a stun a zombie can't be stunned again for this long. */
  STUN_IMMUNE_MS: 1100,
  /** Elites shake off stuns this much faster. */
  ELITE_STUN: 0.35,
  FLARE_DAMAGE: 1.5,
  /** Everything this close to a flare-up burns for a share of the hit. */
  FLARE_RADIUS: 62,
  FLARE_SPLASH: 0.6,
  SHOCK_DAMAGE: 1.5,
  HEADSHOT_DAMAGE: 2,
  BREACH_DAMAGE: 1.35,
  LIT_DAMAGE: 1.15,
} as const;

/** Stalkers walk hidden: only towers this close, or a Floodlight, find one. */
export const CLOAK = {
  SPOT_RANGE: 125,
  REVEAL_MS: 2200,
  ALPHA: 0.35,
} as const;

export interface ComboHit {
  kind: ComboKind;
  multiplier: number;
}

/** The combo a hit from this tower sets off on a zombie with these marks, if any. */
export function comboFor(towerType: string, marks: ZombieMarks): ComboHit | null {
  switch (towerType) {
    case 'Flame':
      return marks.slimed ? { kind: 'flare', multiplier: COMBOS.FLARE_DAMAGE } : null;
    case 'Tesla':
      return marks.slimed ? { kind: 'shock', multiplier: COMBOS.SHOCK_DAMAGE } : null;
    case 'Sniper':
      return marks.stunned ? { kind: 'headshot', multiplier: COMBOS.HEADSHOT_DAMAGE } : null;
    case 'MachineGun':
    case 'Shotgun':
      return marks.cracked ? { kind: 'breach', multiplier: COMBOS.BREACH_DAMAGE } : null;
    default:
      return null;
  }
}

/**
 * Damage multiplier for one hit: the type's resistance, then the combo. Breached armor no longer
 * resists, so a cracked target takes at least full damage.
 */
export function hitMultiplier(resistance: number, combo: ComboHit | null): number {
  if (!combo) {
    return resistance;
  }
  const base = combo.kind === 'breach' ? Math.max(1, resistance) : resistance;
  return base * combo.multiplier;
}

/** Aimed fire hits harder on a zombie standing in a Floodlight, on top of any combo. */
export function litMultiplier(towerType: string, marks: ZombieMarks): number {
  const aimed = towerType === 'MachineGun' || towerType === 'Sniper';
  return marks.lit && aimed ? COMBOS.LIT_DAMAGE : 1;
}

/** Shop and panel text: what each tower sets up or cashes in. */
export const TOWER_COMBO_TEXT: Readonly<Record<string, string>> = {
  MachineGun: 'Shreds armor a Grenade has cracked',
  Shotgun: 'Shreds armor a Grenade has cracked',
  Sniper: 'Double damage to stunned zombies',
  Flame: 'Slimed zombies flare up and burn the pack',
  Tesla: 'Stuns. Slimed zombies take a big shock',
  Grenade: 'Cracks armor so bullets get through',
  Sludge: 'Slimes zombies for Flame and Tesla',
  Floodlight: 'Machine Guns, Snipers and Grenades do more to lit zombies',
};
