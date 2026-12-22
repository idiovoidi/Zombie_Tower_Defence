import type { Zombie } from '../objects/Zombie';
import { GooCoatingEffect } from '../renderers/effects/GooCoatingEffect';
import type { SludgePoolEffect } from '../renderers/effects/SludgePoolEffect';
import type { ZombieSpatialQuery } from '../types/zombieSpatialQuery';

const POOL_BEAT_MS = 500;

/**
 * SludgePoolManager - Manages sludge pool effects and zombie slow interactions
 *
 * Handles collision detection between zombies and sludge pools, applies slow effects,
 * and manages goo coating visual effects on slowed zombies.
 */
export class SludgePoolManager {
  private activePools: SludgePoolEffect[] = [];
  private zombieGooEffects: Map<Zombie, GooCoatingEffect> = new Map();
  /** Zombies this manager slowed last frame, so they can be released when they leave. */
  private slowedZombies: Set<Zombie> = new Set();
  private sinceHurtMs = 0;

  /**
   * Add a new sludge pool to track
   */
  public addPool(pool: SludgePoolEffect): void {
    this.activePools.push(pool);
  }

  /**
   * Update sludge pool collisions and effects
   */
  public update(spatialQuery: ZombieSpatialQuery, deltaMs = 0): void {
    // Drop pools that have expired (they destroy themselves on a timer)
    for (let i = this.activePools.length - 1; i >= 0; i--) {
      if (!this.activePools[i].isPoolActive()) {
        this.activePools.splice(i, 1);
      }
    }

    // Clear all affected zombies from pools first
    for (const pool of this.activePools) {
      const poolData = pool.getPoolData();
      poolData.affectedZombies.clear();
    }

    // Query nearby zombies per pool via spatial grid (avoids O(zombies × pools))
    const slowedNow = new Set<Zombie>();
    for (const pool of this.activePools) {
      const poolData = pool.getPoolData();
      const nearby = spatialQuery.queryZombiesInRadius(poolData.x, poolData.y, poolData.radius);

      for (const zombie of nearby) {
        zombie.applySlow(poolData.slowPercent);
        zombie.slime();
        poolData.affectedZombies.add(zombie);
        slowedNow.add(zombie);
        this.applyGooCoating(zombie, poolData.slowPercent);
      }
    }

    this.hurtInPools(deltaMs);

    // Zombies that walked out of every pool get their speed back
    for (const zombie of this.slowedZombies) {
      if (!slowedNow.has(zombie)) {
        zombie.removeSlow();
      }
    }
    this.slowedZombies = slowedNow;

    // Remove goo effects from zombies that are no longer slowed
    this.cleanupGooEffects();
  }

  /** Pools burn whoever stands in them, in beats of half a second (stacked pools don't add up). */
  private hurtInPools(deltaMs: number): void {
    this.sinceHurtMs += deltaMs;
    if (this.sinceHurtMs < POOL_BEAT_MS) {
      return;
    }
    this.sinceHurtMs = 0;
    const worst = new Map<Zombie, number>();
    for (const pool of this.activePools) {
      const { damagePerSecond, affectedZombies } = pool.getPoolData();
      for (const zombie of affectedZombies) {
        worst.set(zombie, Math.max(worst.get(zombie) ?? 0, damagePerSecond));
      }
    }
    for (const [zombie, dps] of worst) {
      if (dps > 0 && !zombie.getIsDying()) {
        zombie.takeDamage((dps * POOL_BEAT_MS) / 1000, 'Sludge');
      }
    }
  }

  /**
   * Apply goo coating effect to a zombie
   */
  private applyGooCoating(zombie: Zombie, slowPercent: number): void {
    // Check if zombie already has goo effect
    if (!this.zombieGooEffects.has(zombie)) {
      const gooEffect = new GooCoatingEffect(slowPercent);

      // Position the goo effect to match the zombie's world position
      gooEffect.position.set(zombie.position.x, zombie.position.y);

      // Add the goo effect to the zombie's parent container (game world)
      // This ensures it appears over the zombie and can be properly masked
      if (zombie.parent) {
        zombie.parent.addChild(gooEffect);

        // Set a high zIndex to ensure it appears over the zombie
        gooEffect.zIndex = 1000;
      }

      // Store reference with position tracking
      this.zombieGooEffects.set(zombie, gooEffect);
    } else {
      // Update existing goo effect intensity
      const existingEffect = this.zombieGooEffects.get(zombie);
      if (existingEffect) {
        existingEffect.updateSlowPercent(slowPercent);
      }
    }
  }

  /**
   * Remove goo effects from zombies that are no longer slowed
   */
  private cleanupGooEffects(): void {
    const zombiesToRemove: Zombie[] = [];

    for (const [zombie, gooEffect] of this.zombieGooEffects) {
      // Update goo effect position to follow zombie
      if (zombie.parent && !zombie.getIsDying()) {
        gooEffect.position.set(zombie.position.x, zombie.position.y);
      }

      // Remove goo if zombie is not slowed or is dead/removed
      if (!zombie.isCurrentlySlowed() || !zombie.parent || zombie.getIsDying()) {
        gooEffect.destroy();
        zombiesToRemove.push(zombie);
      }
    }

    // Clean up the map
    for (const zombie of zombiesToRemove) {
      this.zombieGooEffects.delete(zombie);
    }
  }

  /**
   * Clear all sludge pools and effects
   */
  public clear(): void {
    // Destroy all goo effects
    for (const gooEffect of this.zombieGooEffects.values()) {
      gooEffect.destroy();
    }
    this.zombieGooEffects.clear();
    this.slowedZombies.clear();

    // Clear pool references
    this.activePools.length = 0;
  }

  /**
   * Get statistics about active effects
   */
  public getStats(): { activePools: number; gooEffects: number } {
    return {
      activePools: this.activePools.length,
      gooEffects: this.zombieGooEffects.size,
    };
  }
}
