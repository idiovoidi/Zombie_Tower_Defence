import { Graphics } from 'pixi.js';
import { BOSSES, type BossId } from '../../config/bosses';
import { BaseZombieRenderer } from './BaseZombieRenderer';
import { BOSS_BODIES, drawPlates } from './bossCostumes';
import { ParticleType } from './ZombieParticleSystem';

/** A named boss: the shared skeleton in its own build and colours, dressed from bossCostumes. */
export class NamedBossRenderer extends BaseZombieRenderer {
  protected readonly ANIMATOR_TYPE = 'BOSS';
  protected readonly DAMAGE_FLASH_TINT = 0xffc070;
  protected readonly DAMAGE_PARTICLES = [
    { type: ParticleType.BLOOD_SPLATTER, count: 8, velocity: 55, lifetime: 900, size: 3 },
  ];
  protected readonly DEATH_PARTICLES = [
    { type: ParticleType.BLOOD_SPLATTER, count: 30, velocity: 110, lifetime: 2000, size: 4.5 },
  ];
  private plates: Graphics | null = null;

  constructor(private readonly id: BossId) {
    super();
  }

  protected override getAnimatorType(): string {
    return 'BOSS';
  }

  protected initParts(): void {
    const { body, dress } = BOSS_BODIES[this.id];
    this.buildHumanoidParts({ decay: 0.7, strokeAlpha: 0.7, ...body }, { y: 24, size: 17 });
    dress(this.rig);
    if (this.id === 'ironside') {
      this.plates = new Graphics();
      drawPlates(this.plates, this.rig.layout);
      this.plates.visible = false;
    }
    this.finishInitParts();
    if (this.plates) {
      this.rig.torsoRoot.addChild(this.plates);
    }
  }

  showPlates(on: boolean): void {
    if (this.plates) {
      this.plates.visible = on;
    }
  }

  protected updateWounds(healthPercent: number): void {
    this.drawWounds(this.woundsPart, healthPercent, 0, 0x8b0000, 9, 14, 17, 1.6, 2, 0.8);
  }

  /** Bosses keep their colours; they only darken when nearly done. */
  protected override applyHealthTint(healthPercent: number): void {
    this.setTint(healthPercent < 0.25 ? 0xb8a8a8 : 0xffffff);
  }

  public getColor(): number {
    return BOSSES[this.id].color;
  }
}
