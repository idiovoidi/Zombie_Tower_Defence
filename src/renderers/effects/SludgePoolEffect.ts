import { Container, Graphics, Ticker } from 'pixi.js';
import type { Zombie } from '../../objects/Zombie';
import { EffectCleanupManager } from '../../utils/EffectCleanupManager';
import { ResourceCleanupManager } from '../../utils/ResourceCleanupManager';

/**
 * SludgePoolEffect - Animated toxic sludge pool with bubbling/oozing visual effects
 *
 * Creates a toxic pool that slows zombies with animated bubbles that grow, float, and pop.
 * Bubble animation intensity scales with upgrade level.
 */
export class SludgePoolEffect extends Container {
  private poolGraphics: Graphics;
  private bubblesContainer: Container;
  private isActive = true;
  private poolRadius: number;
  private upgradeLevel: number;
  private poolDuration: number;
  private ticker: Ticker;
  private poolData: {
    x: number;
    y: number;
    radius: number;
    slowPercent: number;
    /** Damage per second to anything standing in it. */
    damagePerSecond: number;
    affectedZombies: Set<Zombie>;
  };
  private activeBubbles: Array<{
    graphics: Graphics;
    age: number;
    maxAge: number;
    startX: number;
    startY: number;
    maxSize: number;
  }> = [];

  constructor(
    x: number,
    y: number,
    poolRadius: number,
    upgradeLevel: number,
    poolDuration: number,
    slowPercent: number,
    damagePerSecond = 0
  ) {
    super();

    this.position.set(x, y);
    this.zIndex = -100; // Behind zombies

    this.poolRadius = poolRadius;
    this.upgradeLevel = upgradeLevel;
    this.poolDuration = poolDuration;

    this.poolData = {
      x,
      y,
      radius: poolRadius,
      slowPercent,
      damagePerSecond,
      affectedZombies: new Set<Zombie>(),
    };

    // Create pool graphics
    this.poolGraphics = new Graphics();
    this.addChild(this.poolGraphics);

    // Container for animated bubbles
    this.bubblesContainer = new Container();
    this.addChild(this.bubblesContainer);

    this.ticker = new Ticker();
    this.drawPoolBase();
    this.startAnimation();
    this.registerForCleanup();
  }

  /** The still part of the pool. */
  private drawPoolBase(): void {
    // A puddle with a wobbly edge; the outline is the real reach of the slow
    const puddle = (scale: number, wobble: number): number[] => {
      const points: number[] = [];
      for (let i = 0; i < 28; i++) {
        const angle = (i / 28) * Math.PI * 2;
        const lobes = Math.sin(angle * 3 + 0.6) * 0.6 + Math.sin(angle * 5 + 2) * 0.4;
        const r = this.poolRadius * scale * (1 + lobes * wobble);
        points.push(Math.cos(angle) * r, Math.sin(angle) * r);
      }
      return points;
    };
    this.poolGraphics.poly(puddle(0.96, 0.04)).fill({ color: 0x2f4a1c, alpha: 0.5 });
    this.poolGraphics.poly(puddle(0.8, 0.07)).fill({ color: 0x5c8429, alpha: 0.55 });
    this.poolGraphics.poly(puddle(0.52, 0.12)).fill({ color: 0x8db63e, alpha: 0.4 });
    this.poolGraphics
      .ellipse(-this.poolRadius * 0.24, -this.poolRadius * 0.3, this.poolRadius * 0.2, 5)
      .fill({ color: 0xe0f2a0, alpha: 0.35 });
  }

  /**
   * Spawn a new animated bubble
   */
  private spawnBubble(): void {
    if (!this.isActive) return;

    const bubble = new Graphics();
    const angle = Math.random() * Math.PI * 2;
    const dist = Math.random() * this.poolRadius * 0.85;
    const startX = Math.cos(angle) * dist;
    const startY = Math.sin(angle) * dist;
    const maxSize = 2 + Math.random() * 3 + this.upgradeLevel * 0.5;
    const bubbleColor = Math.random() > 0.5 ? 0xb4d95c : 0xd3ee86;

    // Initial bubble draw
    bubble.circle(0, 0, 0.5).fill({ color: bubbleColor, alpha: 0.8 });
    bubble.position.set(startX, startY);
    this.bubblesContainer.addChild(bubble);

    this.activeBubbles.push({
      graphics: bubble,
      age: 0,
      maxAge: 30 + Math.random() * 40, // Frames to live
      startX,
      startY,
      maxSize,
    });
  }

  /**
   * Animation loop for bubbles
   */
  private animateBubbles(): void {
    if (!this.isActive) return;

    // Spawn new bubbles occasionally (more bubbles at higher levels)
    const spawnChance = 0.1 + this.upgradeLevel * 0.03;
    if (Math.random() < spawnChance) {
      this.spawnBubble();
    }

    // Update existing bubbles
    for (let i = this.activeBubbles.length - 1; i >= 0; i--) {
      const b = this.activeBubbles[i];
      b.age++;

      const progress = b.age / b.maxAge;

      // Grow phase (first 60%), then pop
      if (progress < 0.6) {
        const growProgress = progress / 0.6;
        const currentSize = 0.5 + (b.maxSize - 0.5) * growProgress;
        const alpha = 0.8 - growProgress * 0.3;
        const riseOffset = b.age * 0.3; // Float upward slightly

        b.graphics.clear();
        b.graphics.circle(0, 0, currentSize).fill({
          color: progress < 0.3 ? 0xb4d95c : 0xd3ee86,
          alpha,
        });
        // Add glow ring as bubble grows
        if (growProgress > 0.5) {
          b.graphics.circle(0, 0, currentSize * 1.3).stroke({
            width: 1,
            color: 0x8db63e,
            alpha: alpha * 0.5,
          });
        }
        b.graphics.position.set(b.startX, b.startY - riseOffset);
      } else {
        // Pop phase - fade out and expand
        const popProgress = (progress - 0.6) / 0.4;
        const popSize = b.maxSize * (1 + popProgress * 0.5);
        const alpha = 0.5 * (1 - popProgress);

        b.graphics.clear();
        b.graphics.circle(0, 0, popSize).stroke({
          width: 2 - popProgress,
          color: 0xd3ee86,
          alpha,
        });
      }

      // Remove dead bubbles
      if (b.age >= b.maxAge) {
        if (b.graphics.parent) {
          b.graphics.parent.removeChild(b.graphics);
        }
        b.graphics.destroy();
        this.activeBubbles.splice(i, 1);
      }
    }
  }

  /**
   * Start the bubble animation
   */
  private startAnimation(): void {
    this.ticker.add(() => this.animateBubbles(), this);
    this.ticker.start();
  }

  /**
   * Register this pool for cleanup after duration expires
   */
  private registerForCleanup(): void {
    // Register for persistent effect cleanup
    ResourceCleanupManager.registerPersistentEffect(this as unknown as Graphics, {
      type: 'sludge_pool',
      duration: this.poolDuration,
      onCleanup: () => {
        this.destroy();
      },
    });

    // Store pool data reference for external access
    (this as unknown as Record<string, unknown>)['_poolData'] = this.poolData;

    // Schedule automatic cleanup
    EffectCleanupManager.after(this.poolDuration, () => {
      this.destroy();
    });
  }

  /** False once the pool has expired and been destroyed. */
  public isPoolActive(): boolean {
    return this.isActive;
  }

  /**
   * Get pool data for zombie slow effect tracking
   */
  public getPoolData(): {
    x: number;
    y: number;
    radius: number;
    slowPercent: number;
    damagePerSecond: number;
    affectedZombies: Set<Zombie>;
  } {
    return this.poolData;
  }

  /**
   * Clean up the pool and all its animations
   */
  public override destroy(): void {
    if (!this.isActive) return;

    this.isActive = false;

    // Stop the ticker
    this.ticker.stop();
    this.ticker.destroy();

    // Stop animation flag will let bubbles clean themselves up
    this.activeBubbles.length = 0;

    // Remove slow from all affected zombies
    for (const zombie of this.poolData.affectedZombies) {
      if (zombie.parent) {
        zombie.removeSlow();
      }
    }

    ResourceCleanupManager.unregisterPersistentEffect(this as unknown as Graphics);

    if (this.parent) {
      this.parent.removeChild(this);
    }

    super.destroy({ children: true });
  }
}
