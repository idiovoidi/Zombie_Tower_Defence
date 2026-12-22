import { GameConfig } from '../../config/gameConfig';
import { Tower } from '../Tower';

export class ShotgunTower extends Tower {
  private burstCount = 0; // Track shots in current burst
  private readonly shotsPerBurst: number = 2; // Double barrel
  private readonly burstDelay: number = 150; // 150ms between shots in burst
  private lastBurstShotTime = 0;
  private isReloading = false;

  constructor(x: number, y: number) {
    super(GameConfig.TOWER_TYPES.SHOTGUN, x, y);
  }

  /** Two shots then a pause, so the average matches the fire rate on the panel. */
  private reloadDelay(): number {
    return Math.max(this.burstDelay, 2000 / this.getFireRate() - this.burstDelay);
  }

  // Override canShoot to implement burst fire mechanic
  public override canShoot(currentTime: number = this.getGameClock()): boolean {
    // If reloading, check if reload is complete
    if (this.isReloading) {
      const timeSinceLastShot = currentTime - this.lastBurstShotTime;
      if (timeSinceLastShot >= this.reloadDelay()) {
        this.isReloading = false;
        this.burstCount = 0;
        return true;
      }
      return false;
    }

    // If in middle of burst, check burst delay
    if (this.burstCount > 0 && this.burstCount < this.shotsPerBurst) {
      const timeSinceLastShot = currentTime - this.lastBurstShotTime;
      return timeSinceLastShot >= this.burstDelay;
    }

    // If burst complete, start reload
    if (this.burstCount >= this.shotsPerBurst) {
      this.isReloading = true;
      return false;
    }

    // Ready to start new burst
    return true;
  }

  // Override shoot method for shotgun burst behavior
  public override shoot(): void {
    super.shoot();
    this.lastBurstShotTime = this.getGameClock();
    this.burstCount++;
  }

  // Reset burst when tower is sold or destroyed
  public override destroy(): void {
    this.burstCount = 0;
    this.isReloading = false;
    super.destroy();
  }
}
