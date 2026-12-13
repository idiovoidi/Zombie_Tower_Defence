import { Container, Graphics } from 'pixi.js';

const MAX_PARTICLES = 12;

/**
 * Impact Flash Effect
 * Bright yellow flash with radial burst when bullet hits target.
 *
 * A Container (not a Graphics with children, which Pixi v8 warns about), and the burst
 * particles are made once and reused, so a pooled flash allocates nothing per hit.
 */
export class ImpactFlash extends Container {
  private lifetime = 0;
  private maxLifetime = 200; // Brief but visible
  private readonly core = new Graphics();
  private readonly burstParticles: Graphics[] = [];
  private readonly particleAngles: number[] = [];

  constructor(x: number, y: number, isHeadshot = false) {
    super();
    this.addChild(this.core);
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const particle = new Graphics();
      particle.circle(0, 0, 2).fill({ color: 0xffff00, alpha: 0.8 });
      this.addChild(particle);
      this.burstParticles.push(particle);
      this.particleAngles.push(0);
    }
    this.reset(x, y, isHeadshot);
  }

  private createImpactEffect(isHeadshot: boolean): void {
    // Central flash - brighter for headshots
    const coreAlpha = isHeadshot ? 1.0 : 0.8;
    const coreColor = isHeadshot ? 0xffffff : 0xffff00;

    this.core.clear();
    this.core.circle(0, 0, 4).fill({ color: coreColor, alpha: coreAlpha });
    this.core.circle(0, 0, 7).fill({ color: 0xffff00, alpha: 0.6 });
    this.core.circle(0, 0, 10).fill({ color: 0xff9900, alpha: 0.3 });

    // Cross-shaped flash for headshots
    if (isHeadshot) {
      this.core.rect(-12, -1, 24, 2).fill({ color: 0xffffff, alpha: 0.7 });
      this.core.rect(-1, -12, 2, 24).fill({ color: 0xffffff, alpha: 0.7 });
    }

    // Radial burst particles
    const particleCount = isHeadshot ? 12 : 8;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const particle = this.burstParticles[i];
      particle.visible = i < particleCount;
      if (!particle.visible) {
        continue;
      }
      const angle = (i / particleCount) * Math.PI * 2;
      const distance = 8 + Math.random() * 4;
      this.particleAngles[i] = angle;
      particle.position.set(Math.cos(angle) * distance, Math.sin(angle) * distance);
    }
  }

  /**
   * Update impact flash (expand and fade)
   * @returns true if still alive, false if should be removed
   */
  public update(deltaTime: number): boolean {
    this.lifetime += deltaTime;

    if (this.lifetime >= this.maxLifetime) {
      return false;
    }

    const progress = this.lifetime / this.maxLifetime;

    // Expand
    this.scale.set(1 + progress * 0.5);

    // Fade out
    this.alpha = 1 - progress;

    // Expand burst particles outward
    const step = progress * 8 * (deltaTime / 16);
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const particle = this.burstParticles[i];
      if (!particle.visible) {
        continue;
      }
      const angle = this.particleAngles[i];
      particle.x += Math.cos(angle) * step;
      particle.y += Math.sin(angle) * step;
    }

    return true;
  }

  /**
   * Clean up the flash and its particles
   */
  public override destroy(options?: {
    children?: boolean;
    texture?: boolean;
    textureSource?: boolean;
  }): void {
    super.destroy({ ...options, children: true });
  }

  /**
   * Reset the impact flash for reuse in object pool
   */
  public reset(x: number, y: number, isHeadshot = false): void {
    this.position.set(x, y);
    this.lifetime = 0;
    this.alpha = 1;
    this.scale.set(1);
    this.createImpactEffect(isHeadshot);
  }
}
