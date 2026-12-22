/**
 * CombatRenderer - Handles combat visual effects via EventBus
 *
 * This renderer listens to combat events and creates visual effects,
 * allowing combat logic to run headlessly without PixiJS for simulations.
 */

import type { Tower } from '@objects/Tower';
import type { Zombie } from '@objects/Zombie';
import { EventBus, type EventSubscription, GameEvents } from '@utils/EventBus';
import { BOSSES, type BossId } from '../config/bosses';
import { towerInfo } from '../config/towerInfo';
import type { EffectManager } from './effects/EffectManager';

interface TargetHitEventData {
  tower: Tower;
  target: Zombie;
  spawnPos: { x: number; y: number };
  targetPos: { x: number; y: number };
  damage: number;
  projectileType: string;
  isFirstHit: boolean;
}

interface LightningArcEventData {
  from: { x: number; y: number };
  to: { x: number; y: number };
  isFirstArc: boolean;
  damage: number;
  chainIndex: number;
}

export interface SniperHitEventData {
  tower: Tower;
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
  isHeadshot: boolean;
  upgradeLevel: number;
  barrelRotation: number;
}

export interface ShootingEffectEventData {
  tower: Tower;
  barrel: unknown; // Pixi Container - kept as unknown for headless support
  type: string;
  upgradeLevel: number;
}

export interface TowerDamagedEventData {
  tower: Tower;
  damage: number;
}

export interface DamageDealtEventData {
  damage: number;
  towerType: string;
  killed: boolean;
  overkill: number;
  zombieX?: number;
  zombieY?: number;
  zombieId?: string;
}

export interface GibDeathEventData {
  zombieId: string;
  x: number;
  y: number;
  overkill: number;
  towerType: string;
  gibType: 'small' | 'medium' | 'large' | 'massive'; // Based on overkill amount
}

export interface FlameGroundHitEventData {
  x: number;
  y: number;
  upgradeLevel: number;
}

/** What floats over a named boss when something comes of its move. */
export function bossShout(
  move: string,
  shout: string,
  act: string,
  learnt: string | null
): string | null {
  if (act === 'broken') {
    return move === 'charge' ? 'CRASH!' : move === 'plate' ? 'PLATES OFF!' : 'STOPPED!';
  }
  if (act !== 'strike') {
    return null;
  }
  return learnt ? `SHRUGS OFF ${towerInfo(learnt).name.toUpperCase()}` : shout;
}

export class CombatRenderer {
  private effectManager: EffectManager | null = null;
  private eventSubscriptions: EventSubscription[] = [];
  private enabled = true;

  constructor(effectManager?: EffectManager) {
    if (effectManager) {
      this.effectManager = effectManager;
    }
    this.setupEventListeners();
  }

  /**
   * Set the EffectManager for spawning visual effects
   */
  public setEffectManager(effectManager: EffectManager): void {
    this.effectManager = effectManager;
  }

  /**
   * Enable/disable rendering (for headless mode)
   */
  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  /**
   * Check if rendering is enabled
   */
  public isEnabled(): boolean {
    return this.enabled;
  }

  private setupEventListeners(): void {
    const eventBus = EventBus.getInstance();

    this.eventSubscriptions.push(
      eventBus.on(GameEvents.TARGET_HIT, data => {
        if (this.enabled) {
          this.onTargetHit(data as TargetHitEventData);
        }
      })
    );

    this.eventSubscriptions.push(
      eventBus.on(GameEvents.LIGHTNING_ARC, data => {
        if (this.enabled) {
          this.onLightningArc(data);
        }
      })
    );

    this.eventSubscriptions.push(
      eventBus.on(GameEvents.SNIPER_HIT, data => {
        if (this.enabled) {
          this.onSniperHit(data as SniperHitEventData);
        }
      })
    );

    this.eventSubscriptions.push(
      eventBus.on(GameEvents.SHOOTING_EFFECT, data => {
        if (this.enabled) {
          this.onShootingEffect(data as ShootingEffectEventData);
        }
      })
    );

    this.eventSubscriptions.push(
      eventBus.on(GameEvents.TOWER_DAMAGED, data => {
        if (this.enabled) {
          this.onTowerDamaged(data as TowerDamagedEventData);
        }
      })
    );

    this.eventSubscriptions.push(
      eventBus.on(GameEvents.TOWER_SMASHED, data => {
        if (this.enabled) {
          this.effectManager?.spawnImpactFlash(data.x, data.y - 6, data.wrecked);
        }
      })
    );

    this.eventSubscriptions.push(
      eventBus.on(GameEvents.DAMAGE_DEALT, data => {
        if (this.enabled) {
          this.onDamageDealt(data);
        }
      })
    );

    this.eventSubscriptions.push(
      eventBus.on(GameEvents.COMBO, data => {
        if (this.enabled) {
          this.effectManager?.spawnComboLabel(data.x, data.y, data.kind);
        }
      })
    );

    this.eventSubscriptions.push(
      eventBus.on(GameEvents.BOSS_ACT, data => {
        const boss = BOSSES[data.boss as BossId];
        const text = boss ? bossShout(boss.move, boss.shout, data.act, data.learnt) : null;
        if (this.enabled && text) {
          const color = data.act === 'broken' ? 0xffe58a : boss.color;
          this.effectManager?.spawnShout(data.x, data.y, text, color);
        }
      })
    );

    this.eventSubscriptions.push(
      eventBus.on(GameEvents.GIB_DEATH, data => {
        if (this.enabled) {
          this.onGibDeath(data);
        }
      })
    );

    this.eventSubscriptions.push(
      eventBus.on(GameEvents.FLAME_GROUND_HIT, data => {
        if (this.enabled) {
          this.onFlameGroundHit(data);
        }
      })
    );
  }

  private onTargetHit(_data: TargetHitEventData): void {
    // Effects are handled by projectiles in ProjectileManager
    // This event is for future extensibility (e.g., hit markers, damage numbers)
  }

  private onLightningArc(data: LightningArcEventData): void {
    if (!this.effectManager) {
      return;
    }

    // Spawn lightning arc visual
    this.effectManager.spawnLightningArc(
      data.from.x,
      data.from.y,
      data.to.x,
      data.to.y,
      data.isFirstArc
    );

    // Spawn electric particles at target
    if (data.chainIndex === 0) {
      // For the first arc, we'd need the zombie reference
      // This is handled by the tower spawning particles separately
      // or we could extend the event data
    }
  }

  private onSniperHit(data: SniperHitEventData): void {
    if (!this.effectManager) {
      return;
    }

    // Spawn bullet trail
    this.effectManager.spawnBulletTrail(data.startX, data.startY, data.targetX, data.targetY);

    // Spawn impact flash
    this.effectManager.spawnImpactFlash(data.targetX, data.targetY, data.isHeadshot);
  }

  private onShootingEffect(_data: ShootingEffectEventData): void {
    // The actual shooting effect is rendered by the Tower's renderer
    // This event is for additional global effects if needed
  }

  private onTowerDamaged(data: TowerDamagedEventData): void {
    if (!this.effectManager) {
      return;
    }

    // Spawn damage flash effect on tower
    this.effectManager.spawnDamageFlash(data.tower, 30);
  }

  private onDamageDealt(data: DamageDealtEventData): void {
    if (this.effectManager && data.zombieX !== undefined && data.zombieY !== undefined) {
      this.effectManager.spawnDamageNumber(
        data.zombieX,
        data.zombieY,
        data.damage,
        data.towerType,
        data.killed
      );
    }

    // Check for 100%+ overkill (overkill >= damage = zombie gibbed/exploded)
    // This creates satisfying "overkill" moments and prevents corpse spawning
    if (
      data.killed &&
      data.overkill >= data.damage &&
      data.zombieX !== undefined &&
      data.zombieY !== undefined
    ) {
      // Determine gib type based on overkill magnitude
      // 100-199% overkill = small gib, 200-399% = medium, 400-799% = large, 800%+ = massive
      const overkillRatio = data.overkill / data.damage;
      let gibType: GibDeathEventData['gibType'] = 'small';
      if (overkillRatio >= 8) gibType = 'massive';
      else if (overkillRatio >= 4) gibType = 'large';
      else if (overkillRatio >= 2) gibType = 'medium';

      // Emit dedicated GIB_DEATH event for unique death animation
      // This is separate from regular ZOMBIE_KILLED for distinct visual handling
      EventBus.getInstance().emit(GameEvents.GIB_DEATH, {
        zombieId: data.zombieId || 'unknown',
        x: data.zombieX,
        y: data.zombieY,
        overkill: data.overkill,
        towerType: data.towerType,
        gibType,
      });
    }
  }

  private onGibDeath(data: GibDeathEventData): void {
    if (!this.effectManager) {
      return;
    }

    // Play UNIQUE death animation based on gib type
    // This is visually distinct from regular zombie death
    switch (data.gibType) {
      case 'small':
        // Small pop - quick explosion, minimal gibs
        this.effectManager.spawnImpactFlash(data.x, data.y, true);
        break;

      case 'medium':
        // Medium explosion - visible gibs, blood spray
        this.effectManager.spawnImpactFlash(data.x, data.y, true);
        break;

      case 'large':
        // Large explosion - chunks fly everywhere
        this.effectManager.spawnImpactFlash(data.x, data.y, true);
        break;

      case 'massive':
        // Massive overkill - screen shake, huge explosion, no body left
        this.effectManager.spawnImpactFlash(data.x, data.y, true);
        break;
    }

    // Notify corpse manager to NOT spawn a corpse (zombie was vaporized)
    // This is handled by the gibbed event being distinct from regular death
  }

  private onFlameGroundHit(data: FlameGroundHitEventData): void {
    if (!this.effectManager) {
      return;
    }

    // Spawn animated burning ground effect
    this.effectManager.spawnBurningGround(data.x, data.y, data.upgradeLevel);
  }

  /**
   * Clean up event listeners
   */
  public dispose(): void {
    for (const sub of this.eventSubscriptions) {
      sub.unsubscribe();
    }
    this.eventSubscriptions = [];
  }
}
