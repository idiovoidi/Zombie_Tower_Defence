/**
 * AbilityManager - call-in abilities paid for with cash (see config/abilityConfig.ts).
 *
 * Game logic only: money, cooldowns, aiming and effects on zombies/towers. Drawing goes through
 * the injected AbilityVisuals so this runs headless in tests.
 */

import {
  ABILITIES,
  ABILITY_ORDER,
  type AbilityId,
  AIRSTRIKE,
  BARRICADE,
} from '../config/abilityConfig';

export interface AbilityZombie {
  position: { x: number; y: number };
  takeDamage(damage: number, source?: string, sourceX?: number, sourceY?: number): number;
  setAbilitySlow(slow: number): void;
}

export interface AbilityTower {
  getMissingHealth(): number;
  repair(): void;
}

export interface AbilityVisuals {
  blast(x: number, y: number, radius: number): void;
  barricade(x: number, y: number, radius: number, durationMs: number): void;
  repair(towers: AbilityTower[]): void;
  /** Aiming circle at (x, y), or hide it with null. */
  preview(spot: { x: number; y: number; radius: number; ok: boolean } | null): void;
}

export interface AbilityDeps {
  canAfford(amount: number): boolean;
  spend(amount: number): boolean;
  zombiesNear(
    x: number,
    y: number,
    radius: number
  ): Array<{ zombie: AbilityZombie; distance: number }>;
  towers(): AbilityTower[];
  /** Run's current zombie toughness (1 on wave 1). */
  toughness(): number;
  /** Camp discounts (1 = full price / full wait). */
  costMultiplier?(): number;
  cooldownMultiplier?(): number;
  visuals?: AbilityVisuals;
  onUsed?(id: AbilityId, cost: number): void;
}

interface PendingBlast {
  x: number;
  y: number;
  inMs: number;
  damage: number;
}

interface BarricadeZone {
  x: number;
  y: number;
  radius: number;
  leftMs: number;
}

export type AbilityUnavailable = 'cooldown' | 'money' | 'nothing-to-do' | null;

export class AbilityManager {
  private readonly deps: AbilityDeps;
  private uses: Record<AbilityId, number> = { airstrike: 0, barricade: 0, repair: 0 };
  private cooldownLeft: Record<AbilityId, number> = { airstrike: 0, barricade: 0, repair: 0 };
  private armed: AbilityId | null = null;
  private blasts: PendingBlast[] = [];
  private zones: BarricadeZone[] = [];
  private slowed = new Set<AbilityZombie>();
  private readonly changeListeners: Array<() => void> = [];

  constructor(deps: AbilityDeps) {
    this.deps = deps;
  }

  /** Fresh run: prices back to base, no cooldowns, nothing on the map. */
  public reset(): void {
    for (const id of ABILITY_ORDER) {
      this.uses[id] = 0;
      this.cooldownLeft[id] = 0;
    }
    this.blasts = [];
    this.zones = [];
    this.releaseSlowed(new Set());
    this.cancel();
    this.notify();
  }

  public onChange(listener: () => void): void {
    this.changeListeners.push(listener);
  }

  public getCost(id: AbilityId): number {
    const def = ABILITIES[id];
    const full = def.baseCost + def.costStep * this.uses[id];
    return Math.round((full * (this.deps.costMultiplier?.() ?? 1)) / 5) * 5;
  }

  public getCooldownLeft(id: AbilityId): number {
    return this.cooldownLeft[id];
  }

  /** 0..1 share of the cooldown still to run (for the button's dark overlay). */
  public getCooldownFraction(id: AbilityId): number {
    return Math.min(1, this.cooldownLeft[id] / this.fullCooldown(id));
  }

  private fullCooldown(id: AbilityId): number {
    return ABILITIES[id].cooldownMs * (this.deps.cooldownMultiplier?.() ?? 1);
  }

  public whyUnavailable(id: AbilityId): AbilityUnavailable {
    if (this.cooldownLeft[id] > 0) {
      return 'cooldown';
    }
    if (!this.deps.canAfford(this.getCost(id))) {
      return 'money';
    }
    if (id === 'repair' && !this.deps.towers().some(t => t.getMissingHealth() > 0)) {
      return 'nothing-to-do';
    }
    return null;
  }

  public isArmed(): boolean {
    return this.armed !== null;
  }

  public getArmed(): AbilityId | null {
    return this.armed;
  }

  /**
   * Button or hotkey press. Targeted abilities wait for a map click (press again to cancel);
   * the repair crew goes straight away. Returns true if anything happened.
   */
  public trigger(id: AbilityId): boolean {
    if (this.armed === id) {
      this.cancel();
      return true;
    }
    if (this.whyUnavailable(id) !== null) {
      return false;
    }
    if (ABILITIES[id].needsTarget) {
      this.armed = id;
      this.notify();
      return true;
    }
    return this.activate(id, 0, 0);
  }

  public cancel(): void {
    if (this.armed !== null) {
      this.armed = null;
      this.deps.visuals?.preview(null);
      this.notify();
    }
  }

  /** Mouse over the map while aiming. */
  public aimAt(x: number, y: number): void {
    if (this.armed === null) {
      return;
    }
    const ok = this.whyUnavailable(this.armed) === null;
    this.deps.visuals?.preview({ x, y, radius: ABILITIES[this.armed].radius, ok });
  }

  /** Map click while aiming: drop the armed ability there. */
  public useAt(x: number, y: number): boolean {
    const id = this.armed;
    if (id === null) {
      return false;
    }
    this.armed = null;
    this.deps.visuals?.preview(null);
    if (this.whyUnavailable(id) !== null) {
      this.notify();
      return false;
    }
    return this.activate(id, x, y);
  }

  private activate(id: AbilityId, x: number, y: number): boolean {
    const cost = this.getCost(id);
    if (!this.deps.spend(cost)) {
      this.notify();
      return false;
    }
    this.uses[id]++;
    this.cooldownLeft[id] = this.fullCooldown(id);

    if (id === 'airstrike') {
      this.callAirstrike(x, y);
    } else if (id === 'barricade') {
      this.zones.push({ x, y, radius: ABILITIES.barricade.radius, leftMs: BARRICADE.DURATION_MS });
      this.deps.visuals?.barricade(x, y, ABILITIES.barricade.radius, BARRICADE.DURATION_MS);
    } else {
      const hurt = this.deps.towers().filter(t => t.getMissingHealth() > 0);
      for (const tower of hurt) {
        tower.repair();
      }
      this.deps.visuals?.repair(hurt);
    }

    this.deps.onUsed?.(id, cost);
    this.notify();
    return true;
  }

  private callAirstrike(x: number, y: number): void {
    const damage = AIRSTRIKE.BASE_DAMAGE * Math.max(1, this.deps.toughness());
    for (let i = 0; i < AIRSTRIKE.BLASTS; i++) {
      // First bomb on the aim point, the rest spread evenly around it
      const angle = (i / AIRSTRIKE.BLASTS) * Math.PI * 2 + 0.6;
      const r = i === 0 ? 0 : AIRSTRIKE.SCATTER;
      this.blasts.push({
        x: x + Math.cos(angle) * r,
        y: y + Math.sin(angle) * r,
        inMs: i * AIRSTRIKE.BLAST_SPACING_MS,
        damage,
      });
    }
  }

  /** Game-time tick (ms). Runs between waves too, so cooldowns finish during the break. */
  public update(deltaMs: number): void {
    let changed = false;
    for (const id of ABILITY_ORDER) {
      if (this.cooldownLeft[id] > 0) {
        const before = Math.ceil(this.cooldownLeft[id] / 1000);
        this.cooldownLeft[id] = Math.max(0, this.cooldownLeft[id] - deltaMs);
        if (Math.ceil(this.cooldownLeft[id] / 1000) !== before) {
          changed = true;
        }
      }
    }

    for (let i = this.blasts.length - 1; i >= 0; i--) {
      const blast = this.blasts[i];
      blast.inMs -= deltaMs;
      if (blast.inMs <= 0) {
        this.blasts.splice(i, 1);
        this.detonate(blast);
      }
    }

    const inZone = new Set<AbilityZombie>();
    for (let i = this.zones.length - 1; i >= 0; i--) {
      const zone = this.zones[i];
      zone.leftMs -= deltaMs;
      if (zone.leftMs <= 0) {
        this.zones.splice(i, 1);
        continue;
      }
      for (const { zombie } of this.deps.zombiesNear(zone.x, zone.y, zone.radius)) {
        zombie.setAbilitySlow(BARRICADE.SLOW);
        inZone.add(zombie);
      }
    }
    this.releaseSlowed(inZone);

    if (changed) {
      this.notify();
    }
  }

  private detonate(blast: PendingBlast): void {
    const radius = ABILITIES.airstrike.radius * 0.75;
    this.deps.visuals?.blast(blast.x, blast.y, radius);
    for (const { zombie, distance } of this.deps.zombiesNear(blast.x, blast.y, radius)) {
      const falloff = 1 - (1 - AIRSTRIKE.EDGE_DAMAGE) * Math.min(1, distance / radius);
      zombie.takeDamage(blast.damage * falloff, 'Grenade', blast.x, blast.y);
    }
  }

  private releaseSlowed(stillSlowed: Set<AbilityZombie>): void {
    for (const zombie of this.slowed) {
      if (!stillSlowed.has(zombie)) {
        zombie.setAbilitySlow(0);
      }
    }
    this.slowed = stillSlowed;
  }

  private notify(): void {
    for (const listener of this.changeListeners) {
      listener();
    }
  }
}
