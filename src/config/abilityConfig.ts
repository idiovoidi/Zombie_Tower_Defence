/**
 * Call-in abilities: spend spare cash on a one-off strike, a slowing barricade or a repair crew.
 *
 * Each use in a run costs more than the last (baseCost + costStep * uses), so a big bank late on
 * a hard level still has something to buy. Cooldowns run on game time (they stop while paused).
 */

export type AbilityId = 'airstrike' | 'barricade' | 'repair';

export interface AbilityDef {
  id: AbilityId;
  /** Short label on the button. */
  label: string;
  /** Plain-language name for tooltips and the controls list. */
  name: string;
  /** Keyboard key (lower case). */
  hotkey: string;
  baseCost: number;
  /** Added to the price after every use in the current run. */
  costStep: number;
  cooldownMs: number;
  /** True when the player clicks the map to choose where it lands. */
  needsTarget: boolean;
  /** Target circle radius shown while aiming (0 when there is none). */
  radius: number;
}

export const ABILITIES: Readonly<Record<AbilityId, AbilityDef>> = {
  airstrike: {
    id: 'airstrike',
    label: 'AIRSTRIKE',
    name: 'Airstrike',
    hotkey: 'q',
    baseCost: 400,
    costStep: 200,
    cooldownMs: 40_000,
    needsTarget: true,
    radius: 95,
  },
  barricade: {
    id: 'barricade',
    label: 'BARRICADE',
    name: 'Barricade',
    hotkey: 'e',
    baseCost: 250,
    costStep: 125,
    cooldownMs: 30_000,
    needsTarget: true,
    radius: 60,
  },
  repair: {
    id: 'repair',
    label: 'REPAIR',
    name: 'Repair crew',
    hotkey: 'r',
    baseCost: 300,
    costStep: 150,
    cooldownMs: 45_000,
    needsTarget: false,
    radius: 0,
  },
};

export const ABILITY_ORDER: readonly AbilityId[] = ['airstrike', 'barricade', 'repair'];

export const AIRSTRIKE = {
  /** Three bombs land a beat apart around the target. */
  BLASTS: 3,
  BLAST_SPACING_MS: 180,
  /** How far each bomb can land from the aim point. */
  SCATTER: 40,
  /** Damage at the centre of one bomb on wave 1; grows with the run's zombie toughness. */
  BASE_DAMAGE: 260,
  /** Share of damage left at the edge of a bomb's blast. */
  EDGE_DAMAGE: 0.4,
} as const;

export const BARRICADE = {
  DURATION_MS: 10_000,
  /** Zombies inside walk at 25% speed. */
  SLOW: 0.75,
} as const;
