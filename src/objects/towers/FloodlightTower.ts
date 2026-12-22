import { Graphics } from 'pixi.js';
import { FLOODLIGHT, type FloodlightStats, floodlightStats } from '../../config/floodlight';
import { GameConfig } from '../../config/gameConfig';
import { lightingManager } from '../../renderers/lighting/LightingManager';
import { drawBeam, drawPool } from '../../renderers/towers/floodlightBeam';
import { Tower } from '../Tower';

/** Turns its lamp on the nearest zombie, or sweeps slowly while the road is empty. */
export class FloodlightTower extends Tower {
  private readonly pool = new Graphics();
  private readonly beam = new Graphics();
  private lampAngle = Math.random() * Math.PI * 2;
  private restAngle = this.lampAngle;
  private sweepMs = 0;
  private aim: { x: number; y: number } | null = null;
  private beatMs = 0;
  private drawnRange = 0;

  constructor(x: number, y: number) {
    super(GameConfig.TOWER_TYPES.FLOODLIGHT, x, y);
    this.pool.blendMode = 'add';
    this.beam.blendMode = 'add';
    this.addChildAt(this.pool, 0);
    this.addChildAt(this.beam, 1);
    this.showLight(0);
  }

  public lightStats(): FloodlightStats {
    return floodlightStats(this.getUpgradeLevel(), this.getSpecialty());
  }

  /** True when it is time to light the zombies in reach again. */
  public beat(deltaTime: number): boolean {
    this.beatMs -= deltaTime;
    if (this.beatMs > 0) {
      return false;
    }
    this.beatMs = FLOODLIGHT.BEAT_MS;
    return true;
  }

  /** What the lamp follows (null = nothing about, so sweep). */
  public follow(target: { x: number; y: number } | null): void {
    this.aim = target;
  }

  protected override innerRing(): number {
    return this.lightStats().aura;
  }

  /** It lights everything in reach, so there is nothing to choose. */
  public override setTargetMode(): void {
    // Keeps the default
  }

  public override update(deltaTime: number): void {
    super.update(deltaTime);
    this.showLight(deltaTime);
  }

  private showLight(deltaTime: number): void {
    const lit = !this.isWrecked() && !this.isJammed();
    this.pool.visible = lit;
    this.beam.visible = lit;
    if (!lit) {
      return;
    }
    const range = this.getRange();
    if (range !== this.drawnRange) {
      this.drawnRange = range;
      drawPool(this.pool, range);
      drawBeam(this.beam, range);
    }
    let want: number;
    if (this.aim) {
      want = Math.atan2(this.aim.y - this.y, this.aim.x - this.x);
      this.restAngle = want;
      this.sweepMs = 0;
    } else {
      this.sweepMs += deltaTime;
      want = this.restAngle + Math.sin(this.sweepMs * 0.0005) * 0.9;
    }
    const turn = Math.atan2(Math.sin(want - this.lampAngle), Math.cos(want - this.lampAngle));
    this.lampAngle += turn * Math.min(1, deltaTime / 160);
    this.rotateTowards(this.x + Math.cos(this.lampAngle), this.y + Math.sin(this.lampAngle));
    this.beam.rotation = this.lampAngle;
    // Barely there at noon, the brightest thing on the map at midnight
    const dark = Math.min(1, lightingManager.getAmbientTint().alpha / 0.3);
    this.beam.alpha = 0.45 + 0.55 * dark;
    this.pool.alpha = 0.35 + 0.65 * dark;
  }
}
