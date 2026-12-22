import { COMBOS, type ComboHit, comboFor, hitMultiplier, litMultiplier } from '../config/combos';
import { type EventBus, GameEvents } from '../utils/EventBus';
import type { Zombie } from './Zombie';

export interface HitContext {
  eventBus: EventBus;
  /** Zombies around a point, for combos that spread (flare-ups). */
  zombiesNear?: (x: number, y: number, radius: number) => Array<{ zombie: Zombie }>;
}

/**
 * The one way a tower hurts a zombie: resistance, combo, damage, DAMAGE_DEALT, then whatever mark
 * the hit leaves behind. Returns true if it was the killing blow.
 */
export function dealTowerDamage(
  zombie: Zombie,
  towerType: string,
  damage: number,
  source: { x: number; y: number },
  ctx: HitContext
): boolean {
  if (!zombie.parent || zombie.getIsDying()) {
    return false;
  }
  const combo = comboFor(towerType, zombie.getMarks());
  const amount =
    damage *
    hitMultiplier(zombie.getDamageModifier(towerType), combo) *
    litMultiplier(towerType, zombie.getMarks());
  const killed = strike(zombie, towerType, amount, source, ctx.eventBus);

  if (combo) {
    ctx.eventBus.emit(GameEvents.COMBO, {
      kind: combo.kind,
      x: zombie.position.x,
      y: zombie.position.y,
    });
  }
  leaveMark(zombie, towerType, combo);
  if (combo?.kind === 'flare') {
    spreadFlare(zombie, amount, ctx);
  }
  return killed;
}

function strike(
  zombie: Zombie,
  towerType: string,
  amount: number,
  source: { x: number; y: number },
  eventBus: EventBus
): boolean {
  const before = zombie.getHealth();
  zombie.takeDamage(amount, towerType, source.x, source.y);
  const after = zombie.getHealth();
  const killed = after <= 0;
  eventBus.emit(GameEvents.DAMAGE_DEALT, {
    damage: before - after,
    towerType,
    killed,
    overkill: killed ? Math.max(0, amount - before) : 0,
    zombieX: zombie.position.x,
    zombieY: zombie.position.y,
  });
  return killed;
}

function leaveMark(zombie: Zombie, towerType: string, combo: ComboHit | null): void {
  if (zombie.getIsDying()) {
    return;
  }
  if (towerType === 'Tesla') {
    zombie.stun(combo ? COMBOS.SHOCK_STUN_MS : COMBOS.STUN_MS);
  } else if (towerType === 'Grenade') {
    zombie.crackArmor();
  }
}

function spreadFlare(center: Zombie, amount: number, ctx: HitContext): void {
  center.burnOffSlime();
  const { x, y } = center.position;
  for (const { zombie } of ctx.zombiesNear?.(x, y, COMBOS.FLARE_RADIUS) ?? []) {
    if (zombie === center || zombie.getIsDying()) {
      continue;
    }
    zombie.burnOffSlime();
    strike(
      zombie,
      'Flame',
      amount * COMBOS.FLARE_SPLASH * zombie.getDamageModifier('Flame'),
      { x, y },
      ctx.eventBus
    );
    zombie.ignite();
  }
  center.ignite();
}
