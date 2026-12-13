import { Container, Graphics } from 'pixi.js';
import type { LimbFlags, LimbId } from '../../components/LimbState';
import type { ZombieAbilityKind } from '../../utils/EventBus';
import { createSeededRandom } from '../../utils/seededRandom';
import { multiplyTint } from '../lighting/zombieLighting';
import { getFlashFilter } from './damageFlash';
import { createHumanoidShadow, type HumanoidPartOptions } from './HumanoidPartBuilder';
import {
  calculateDeathImpulses,
  createRagdollConfig,
  createRagdollStyle,
  getDeathBloodConfig,
  getDetachableBones,
} from './RagdollConfig';
import { RagdollGore } from './RagdollGore';
import { RagdollSkeleton } from './RagdollSkeleton';
import { applyHumanoidPose } from './rig/applyHumanoidPose';
import {
  assembleHumanoidRig,
  createHumanoidRig,
  type HumanoidRigParts,
  type RigLimb,
} from './rig/HumanoidRig';
import { computeHumanoidRigLayout, legLength } from './rig/humanoidRigLayout';
import { type AnimationData, ZombieAnimator } from './ZombieAnimator';
import { ParticleType, ZombieParticleSystem } from './ZombieParticleSystem';
import type { IZombieRenderer, ZombieRenderState } from './ZombieRenderer';

export interface DamageEffectConfig {
  particles: Array<{
    type: ParticleType;
    count: number;
    velocity: number;
    lifetime: number;
    size: number;
  }>;
}

export interface DeathParticleConfig {
  particles: Array<{
    type: ParticleType;
    count: number;
    velocity: number;
    lifetime: number;
    size: number;
  }>;
}

/**
 * Abstract base for all zombie renderers.
 * Provides shared constructor, destroy, update, showDamageEffect, playDeathAnimation, getContainer.
 * Subclasses implement render() and supply config via protected readonly properties.
 *
 * Now uses a retained-mode skeletal system compliant with PixiJS v8.
 */
export abstract class BaseZombieRenderer implements IZombieRenderer {
  protected container: Container;
  protected animator: ZombieAnimator;
  protected particles: ZombieParticleSystem;
  protected isInitialized = false;

  /** True from the start of the death animation until reset (pool reuse). */
  protected dying = false;
  /** Resolves the pending playDeathAnimation promise; run on game time in update(). */
  private deathResolve: (() => void) | null = null;
  /** Ms left of the post-settle pause before the ragdoll is handed over as a corpse (-1 = not settled). */
  private settleDelay = -1;
  /** Timed (non-ragdoll) death animation, advanced on game time. */
  private timedDeath: { elapsed: number; duration: number; onUpdate: (ms: number) => void } | null =
    null;

  // Burning effect properties
  protected isBurning = false;
  protected burnParticleTimer = 0;

  // Ragdoll death state
  private ragdoll: RagdollSkeleton | null = null;
  private isInRagdollDeath = false;
  /** Retained ragdoll display: blood pool + pre-drawn bones, moved each frame (no redraws). */
  private ragdollView: Container | null = null;
  private ragdollGore: RagdollGore | null = null;
  private ragdollGroundY = 18;
  /** Final resting pose of the ragdoll, handed to the corpse system once it settles. */
  private restingCorpse: Graphics | null = null;

  // Track last known zombie type for ragdoll config
  private zombieTypeName = 'Basic';

  // Common skeletal parts (shared across all zombie renderers)
  protected shadowPart!: Graphics;
  protected torsoPart!: Graphics;
  protected headPart!: Graphics;
  protected woundsPart!: Graphics;
  /** Articulated skeleton shared by every zombie type (built in buildHumanoidParts). */
  protected rig!: HumanoidRigParts;
  protected lastHealthPercent = 1.0;
  /** 1 = facing +X (the rig's authored direction), -1 = mirrored to face -X. */
  private facing: 1 | -1 = 1;
  /** False until a clear heading is seen, so a new zombie takes its first direction at once. */
  private facingSet = false;
  /** Per-life seed so wounds stay put and accumulate as health drops instead of jumping around. */
  private woundSeed = Math.floor(Math.random() * 0x7fffffff);

  // Tint = body (health greying / phase colour) x status (burning) x light cast (fire, blasts, arcs).
  // Each layer has one owner, so no source overwrites another.
  private bodyTint = 0xffffff;
  private statusTint = 0xffffff;
  private lightCast = 0xffffff;
  private appliedTint = -1;
  /** Ms left on the hit flash (a filter overlay, so it can brighten as well as darken). */
  private flashRemaining = 0;
  /** How the current flash is shown: a colour-matrix filter, or a tint once the filter budget is used. */
  private flashMode: 'none' | 'filter' | 'tint' = 'none';
  /** Flash colour multiplied into the tint when the filter budget is spent (0xffffff = none). */
  private flashTint = 0xffffff;
  /** Body scale.x at the start of a turn; the body eases from it to the new facing. */
  private turnFrom: number = 1;
  /** Turn progress 0..1 (1 = not turning). */
  private turnT = 1;
  /** Rise-from-the-ground progress for summoned zombies: 1 = fully up (the normal state). */
  private emergeT = 1;
  /** Max health seen in the last update, to size hit flinches. */
  private lastMaxHealth = 100;
  private currentLimbs: LimbFlags = {
    leftArm: true,
    rightArm: true,
    leftLeg: true,
    rightLeg: true,
  };

  /** Animator type string passed to ZombieAnimator */
  protected abstract readonly ANIMATOR_TYPE: string;

  /** Tint color flashed on damage */
  protected abstract readonly DAMAGE_FLASH_TINT: number;

  /** Particles emitted on damage */
  protected abstract readonly DAMAGE_PARTICLES: DamageEffectConfig['particles'];

  /** Particles emitted at death */
  protected abstract readonly DEATH_PARTICLES: DeathParticleConfig['particles'];

  constructor() {
    this.container = new Container();
    // ZombieAnimator is constructed after subclass sets ANIMATOR_TYPE
    // We defer via a post-construction init pattern using a getter
    this.animator = new ZombieAnimator(this.getAnimatorType());
    this.particles = new ZombieParticleSystem();
  }

  /** Override if ANIMATOR_TYPE isn't available at super() call time */
  protected getAnimatorType(): string {
    return this.ANIMATOR_TYPE;
  }

  /**
   * Set the zombie type name for ragdoll configuration.
   * Called by subclasses or externally to configure death physics.
   */
  public setZombieType(typeName: string): void {
    this.zombieTypeName = typeName;
  }

  /**
   * Template method for rendering. Handles common logic and delegates to subclass hooks.
   */
  render(container: Container, state: ZombieRenderState): void {
    if (!this.isInitialized) {
      this.initParts();
    }

    // While dying the death animation owns the body (particles are sprites moved in update)
    if (this.dying) {
      return;
    }

    const anim = this.animator.getCurrentFrame();
    const healthPercent = state.health / state.maxHealth;

    if (state.limbs) {
      this.currentLimbs = state.limbs;
    }

    this.updateFacing(state.direction);
    applyHumanoidPose(this.rig, anim.joints, anim.bodyBob, anim.squash);
    this.followShadow(anim);
    this.applyLimbVisibility(this.currentLimbs);

    // Update wounds if health changed significantly
    if (Math.abs(this.lastHealthPercent - healthPercent) > 0.05) {
      this.updateWounds(healthPercent);
      this.lastHealthPercent = healthPercent;
    }

    // Apply health tint (particles are sprites, already moved in update)
    this.applyHealthTint(healthPercent);

    // Allow subclasses to apply custom effects
    this.applyCustomEffects(healthPercent);

    // Add container to parent if needed
    if (this.container.parent !== container) {
      container.addChild(this.container);
    }
  }

  /**
   * Subclasses implement wound update logic.
   */
  protected abstract updateWounds(healthPercent: number): void;

  /**
   * Override to apply custom effects (e.g., stealth fade, mechanical damage). Not called while dying.
   */
  protected applyCustomEffects(_healthPercent: number): void {
    // Default: no custom effects
  }

  /**
   * Subclasses implement this to create their static graphics parts.
   */
  protected abstract initParts(): void;

  /**
   * Build and assign the standard humanoid part set (shadow, legs, torso, head, arms).
   * Callers may tweak parts afterwards, then must call finishInitParts().
   */
  protected buildHumanoidParts(
    palette: HumanoidPartOptions,
    shadow?: { y?: number; size?: number }
  ): void {
    const scale = palette.scale ?? 1;
    const groundY = shadow?.y ?? 15 * scale;
    const layout = computeHumanoidRigLayout(palette, groundY);
    const rig = createHumanoidRig(palette, layout);

    this.rig = rig;
    this.animator.setLimbLengths(legLength(layout), layout.upperArmLen + layout.foreArmLen);
    this.shadowPart = createHumanoidShadow(groundY, shadow?.size ?? 8 * scale);
    // Pivot on the shadow's own centre so it can squash and stretch under the feet
    this.shadowPart.pivot.set(0, groundY);
    this.shadowPart.position.set(0, groundY);
    // Parts that subclasses may still decorate (Stealth draws an aura on the head)
    this.torsoPart = rig.torso;
    this.headPart = rig.head;
  }

  /**
   * Y of the head centre in the wounds layer's space (origin = torso centre), for effects that
   * mark the head. Falls back to the legacy value when there is no rig.
   */
  protected headCenterInWoundsSpace(): number {
    const l = this.rig.layout;
    const headCenterTorsoSpace = l.neckTopY + 0.6 * l.scale - l.headPivotDrop;
    return headCenterTorsoSpace + l.torsoH / 2;
  }

  /** Shared tail for initParts — creates wounds layer and registers skeletal parts. */
  protected finishInitParts(): void {
    this.woundsPart = new Graphics();
    this.addPartsToContainer();
    this.isInitialized = true;
  }

  /** Draw blood wounds with common humanoid defaults. */
  protected updateBloodWounds(
    healthPercent: number,
    bloodColor: number,
    options: { maxWounds?: number; alpha?: number } = {}
  ): void {
    this.drawWounds(
      this.woundsPart,
      healthPercent,
      0,
      bloodColor,
      options.maxWounds ?? 4,
      7,
      9,
      1,
      1.5,
      options.alpha ?? 0.7
    );
  }

  /**
   * Add skeletal parts to container in correct z-order.
   * This is shared across all zombie renderers.
   */
  protected addPartsToContainer(): void {
    this.container.addChild(this.shadowPart);
    assembleHumanoidRig(this.rig, this.woundsPart);
    this.container.addChild(this.rig.body);
    this.container.addChild(this.particles.getGraphics());
  }

  /** Hide detached limbs; keep parts present for pool reuse. */
  protected applyLimbVisibility(limbs: LimbFlags): void {
    if (!this.isInitialized) {
      return;
    }
    const set = (limb: RigLimb, present: boolean) => {
      limb.root.visible = present;
      if (limb.stump) {
        limb.stump.visible = !present;
      }
    };
    set(this.rig.leftArm, limbs.leftArm);
    set(this.rig.rightArm, limbs.rightArm);
    set(this.rig.leftLeg, limbs.leftLeg);
    set(this.rig.rightLeg, limbs.rightLeg);
  }

  /**
   * Mirror the rig to face its direction of travel. Only a clear horizontal heading flips it,
   * so vertical path segments and small wobbles keep the current facing (no flicker).
   */
  private updateFacing(direction: { x: number; y: number } | undefined): void {
    const dx = direction?.x ?? 0;
    const wasSet = this.facingSet;
    const next = nextFacing(this.facing, dx, this.facingSet);
    if (Math.abs(dx) > 0.05) {
      this.facingSet = true;
    }
    if (next !== this.facing) {
      // A clear new heading: ease the body round (it narrows to edge-on and opens the other way)
      // instead of snapping. The very first heading is taken at once.
      this.turnFrom = wasSet ? this.rig.body.scale.x : next;
      this.turnT = wasSet ? 0 : 1;
      this.facing = next;
    }
    if (this.turnT >= 1 && this.rig.body.scale.x !== next) {
      this.rig.body.scale.x = next;
    }
  }

  /**
   * Summoned zombies claw up out of the ground instead of popping in: they start flattened and
   * faded with a spray of dirt and stretch upright over EMERGE_MS of game time.
   */
  playEmerge(): void {
    this.emergeT = 0;
    this.applyEmerge();
    this.particles.emit(ParticleType.BONE_FRAGMENTS, 0, 2, {
      count: 5,
      velocity: 45,
      lifetime: 500,
      size: 2,
    });
    this.particles.emit(ParticleType.SMOKE, 0, 2, {
      count: 4,
      velocity: 20,
      lifetime: 700,
      size: 5,
    });
  }

  private updateEmerge(deltaTime: number): void {
    if (this.emergeT >= 1) {
      return;
    }
    this.emergeT = Math.min(1, this.emergeT + deltaTime / EMERGE_MS);
    this.applyEmerge();
  }

  private applyEmerge(): void {
    const t = this.emergeT;
    // Ease out with a small overshoot, so it lurches up rather than slides
    const up = 1 + 1.6 * (t - 1) ** 3 + 0.6 * (t - 1) ** 2;
    this.container.scale.set(0.75 + 0.25 * t, Math.max(0.05, up));
    this.container.alpha = Math.min(1, 0.25 + t * 1.5);
  }

  /** Finish any rise at once (death or reuse), back to normal scale. */
  private endEmerge(): void {
    if (this.emergeT < 1) {
      this.emergeT = 1;
      this.container.scale.set(1, 1);
      this.container.alpha = 1;
    }
  }

  /** Advance a turn-around on game time. */
  private updateTurn(deltaTime: number): void {
    if (this.turnT >= 1 || !this.isInitialized) {
      return;
    }
    this.turnT = Math.min(1, this.turnT + deltaTime / TURN_MS);
    const t = this.turnT;
    const eased = t * t * (3 - 2 * t);
    this.rig.body.scale.x = this.turnFrom + (this.facing - this.turnFrom) * eased;
  }

  /**
   * Keep the ground shadow under the body: it spreads as the body dips onto a foot, follows the
   * hip sway, and stretches forward under a crawling zombie's torso.
   */
  private followShadow(anim: AnimationData): void {
    const j = anim.joints;
    const groundY = this.rig.layout.groundY;
    const sx = 1 + anim.bodyBob * 0.03 + anim.squash * 0.8 + j.prone * 0.45;
    const sy = 1 + anim.bodyBob * 0.015 + j.prone * 0.15;
    this.shadowPart.scale.set(Math.max(0.6, sx), Math.max(0.6, sy));
    const forward = j.prone * groundY * 0.25 * this.rig.body.scale.x;
    this.shadowPart.position.set(j.pelvisSway * 0.6 + forward, groundY);
  }

  /** Current facing: 1 = towards +X, -1 = towards -X. */
  getFacing(): 1 | -1 {
    return this.facing;
  }

  update(deltaTime: number, state: ZombieRenderState): void {
    // Pass health / crawl / limb info to animator
    this.animator.update(deltaTime, {
      isMoving: state.isMoving,
      health: state.health,
      maxHealth: state.maxHealth,
      isCrawling: state.isCrawling,
      limbs: state.limbs,
      speed: state.speed,
      burning: this.isBurning,
    });
    if (state.limbs) {
      this.currentLimbs = state.limbs;
    }
    if (state.maxHealth > 0) {
      this.lastMaxHealth = state.maxHealth;
    }
    this.updateTurn(deltaTime);
    this.updateEmerge(deltaTime);
    this.particles.update(deltaTime);
    this.updateBurningEffect(deltaTime);
    this.updateFlash(deltaTime);

    // Update ragdoll if active
    if (this.isInRagdollDeath && this.ragdoll) {
      this.ragdoll.update(deltaTime);

      // Move the pre-drawn bones and spread the blood pool (transforms only, nothing redrawn)
      this.ragdollGore?.update(
        deltaTime,
        this.ragdoll.getCenterOfMass().x,
        this.ragdollGroundY,
        this.ragdoll.isSettled()
      );
      this.ragdollGore?.syncView();
      this.ragdoll.syncView();

      // Once settled, hold the pose briefly, then hand it over as the corpse
      if (this.settleDelay < 0) {
        if (this.ragdoll.isSettled()) {
          this.settleDelay = 300;
        }
      } else {
        this.settleDelay -= deltaTime;
        if (this.settleDelay <= 0) {
          this.finishRagdollDeath();
        }
      }
    }

    if (this.timedDeath) {
      this.timedDeath.elapsed += deltaTime;
      if (this.timedDeath.elapsed >= this.timedDeath.duration) {
        this.timedDeath = null;
        this.resolveDeath();
      } else {
        this.timedDeath.onUpdate(this.timedDeath.elapsed);
      }
    }
  }

  /**
   * Flash the whole zombie towards `color` for `durationMs` of game time (hits, Tesla zaps).
   * Uses a shared colour-matrix filter, so it can brighten dark zombies, which tint cannot.
   */
  flash(color: number, durationMs = 100): void {
    if (this.dying || this.container.destroyed) {
      return;
    }
    this.flashRemaining = Math.max(this.flashRemaining, durationMs);
    if (this.flashMode === 'none') {
      // Each filtered zombie costs the GPU its own offscreen pass, so only so many flash with the
      // filter at once; the rest of a crowd flashes with a (cheap) tint instead
      if (activeFilterFlashes < MAX_FILTER_FLASHES) {
        activeFilterFlashes++;
        this.flashMode = 'filter';
      } else {
        this.flashMode = 'tint';
      }
    }
    if (this.flashMode === 'filter') {
      this.container.filters = [getFlashFilter(color)];
    } else {
      this.flashTint = tintFlashColor(color);
      this.applyComposedTint();
    }
  }

  private updateFlash(deltaTime: number): void {
    if (this.flashRemaining <= 0) {
      return;
    }
    this.flashRemaining -= deltaTime;
    if (this.flashRemaining <= 0) {
      this.clearFlash();
    }
  }

  private clearFlash(): void {
    this.flashRemaining = 0;
    if (this.flashMode === 'filter') {
      activeFilterFlashes = Math.max(0, activeFilterFlashes - 1);
      if (!this.container.destroyed) {
        this.container.filters = null;
      }
    } else if (this.flashMode === 'tint') {
      this.flashTint = 0xffffff;
      this.applyComposedTint();
    }
    this.flashMode = 'none';
  }

  /**
   * Hit feedback: flash, a flinch away from the shot and blood thrown out of the far side.
   * @param impactAngle direction the hit travels (from the source towards the zombie), radians
   */
  showDamageEffect(damageType: string, amount: number, impactAngle?: number): void {
    if (this.dying) {
      return;
    }
    this.flash(this.DAMAGE_FLASH_TINT, 100);

    // Flinch: bigger hits (relative to max health) jerk harder; heavy types shrug more off
    if (amount > 0) {
      const strength = 0.35 + Math.min(0.65, (amount / this.lastMaxHealth) * 3);
      // Pushed back when the shot comes from ahead of the facing, shoved forward from behind
      const fromAhead = impactAngle === undefined ? true : Math.cos(impactAngle) * this.facing <= 0;
      this.animator.hit(strength, fromAhead);
    }

    // Blood sprays out along the shot's path when we know it, else in a random cone
    const direction =
      damageType !== 'unknown'
        ? {
            angle: impactAngle ?? Math.random() * Math.PI * 2,
            spread: impactAngle === undefined ? Math.PI * 1.5 : Math.PI * 0.8,
          }
        : undefined;

    for (const p of this.DAMAGE_PARTICLES) {
      this.particles.emit(
        p.type,
        0,
        0,
        {
          count: p.count,
          velocity: p.velocity,
          lifetime: p.lifetime,
          size: p.size,
        },
        direction
      );
    }
  }

  /**
   * Gore burst when a limb is severed while the zombie is still alive.
   */
  onLimbLost(limb: LimbId): void {
    this.currentLimbs = { ...this.currentLimbs, [limb]: false };
    this.applyLimbVisibility(this.currentLimbs);

    const offset = this.getLimbGoreOffset(limb);
    this.particles.emit(ParticleType.BLOOD_SPLATTER, offset.x, offset.y, {
      count: 10,
      velocity: 55,
      lifetime: 700,
      size: 3.5,
    });
    this.particles.emit(ParticleType.GORE_CHUNK, offset.x, offset.y, {
      count: 4,
      velocity: 45,
      lifetime: 900,
      size: 3,
    });
    this.particles.emit(ParticleType.BLOOD_MIST, offset.x, offset.y, {
      count: 5,
      velocity: 30,
      lifetime: 800,
      size: 5,
    });

    // The stump itself is a rig part (shown by applyLimbVisibility), so it scales with the body
    // and survives wound redraws
  }

  /**
   * Where the lost limb joined the body, in the renderer container's space (so particles burst
   * from the shoulder/hip of this zombie's size and facing). "left" limbs are the far side.
   */
  private getLimbGoreOffset(limb: LimbId): { x: number; y: number } {
    if (!this.isInitialized) {
      return { x: 0, y: 4 };
    }
    const l = this.rig.layout;
    const shoulderY = l.hipY + l.shoulderY;
    switch (limb) {
      case 'leftArm':
        return { x: l.shoulderFarX * this.facing, y: shoulderY };
      case 'rightArm':
        return { x: l.shoulderNearX * this.facing, y: shoulderY };
      case 'leftLeg':
        return { x: l.hipFarX * this.facing, y: l.hipY };
      default:
        return { x: l.hipNearX * this.facing, y: l.hipY };
    }
  }

  /**
   * Play death animation using procedural ragdoll physics. Runs on game time (advanced in
   * update), so it respects pause and game speed; resolves once the body settles.
   *
   * @param killerType - The tower type that killed this zombie
   * @param impactAngle - Direction from damage source to zombie (radians)
   */
  playDeathAnimation(killerType?: string, impactAngle?: number): Promise<void> {
    const angle = impactAngle ?? Math.random() * Math.PI * 2;
    const killer = killerType ?? 'unknown';

    this.setupRagdoll(killer, angle);

    // The ragdoll draws between the (hidden) living body and the particles, so death particles
    // and blood trails stay visible above it
    const view = new Container();
    if (this.ragdollGore) {
      view.addChild(this.ragdollGore.buildView());
    }
    if (this.ragdoll) {
      view.addChild(this.ragdoll.buildView());
    }
    this.ragdollView = view;
    const particleLayer = this.particles.getGraphics();
    if (particleLayer.parent === this.container) {
      this.container.addChildAt(view, this.container.getChildIndex(particleLayer));
    } else {
      this.container.addChild(view);
    }
    this.isInRagdollDeath = true;
    this.settleDelay = -1;

    this.beginDeath();
    this.emitDeathBurst(killer, angle);

    return new Promise(resolve => {
      this.deathResolve = resolve;
    });
  }

  /** Build the ragdoll for this zombie type and killer: impulses, detached parts, bleeding, style. */
  private setupRagdoll(killer: string, angle: number): void {
    const config = createRagdollConfig(this.zombieTypeName, 18);
    const ragdoll = new RagdollSkeleton(config);
    this.ragdoll = ragdoll;
    ragdoll.initializeFromPose(0, 0, 0);
    // Fall from the pose the zombie was actually in (mid-stride, hunched or crawling), facing the
    // way it walked, instead of snapping to a default stance first
    if (this.isInitialized) {
      ragdoll.matchPose(this.animator.getCurrentFrame().joints, this.facing);
    }
    ragdoll.applyImpulses(calculateDeathImpulses(killer, angle, this.zombieTypeName));

    // Detach bones for extreme deaths + any limbs already lost while alive
    const detachable = getDetachableBones(killer).filter(b => !this.isLostLimb(b));
    for (const boneName of detachable) {
      ragdoll.detachBone(boneName);
    }

    const bloodConfig = getDeathBloodConfig(killer);
    for (const bp of bloodConfig) {
      ragdoll.addBloodEmitPoint(bp.boneName, bp.boneT, bp.rate, bp.duration);
    }
    // Torn-off parts spurt from both the stump and the severed end
    let bloodAmount = bloodConfig.reduce((sum, bp) => sum + (bp.rate * bp.duration) / 1000, 0);
    for (const boneName of detachable) {
      ragdoll.addBloodEmitPoint(boneName, 0, 18, 900);
      ragdoll.addBloodEmitPoint('torso', stumpPointOnTorso(boneName), 26, 1100);
      bloodAmount += 40;
    }

    // Killer-specific wounds, tint and blood colour; lost limbs stay missing
    const style = createRagdollStyle(this.zombieTypeName, killer);
    ragdoll.setStyle(style);
    for (const boneName of ['arm_l', 'arm_r', 'leg_l', 'leg_r']) {
      if (this.isLostLimb(boneName)) {
        ragdoll.removeLimb(boneName);
      }
    }
    this.ragdollGroundY = config.groundY;
    this.ragdollGore = new RagdollGore(
      style.blood ?? 0x7a0a0a,
      config.bones[0].length,
      bloodAmount
    );
    ragdoll.onGroundHit = (x, y, speed) => this.ragdollGore?.addSplat(x, y, speed);
    ragdoll.onBloodEmit = (x, y, vx, vy) => {
      this.particles.emitWithVelocity(ParticleType.BLOOD_TRAIL, x, y, vx, vy, {
        lifetime: 600,
        size: 2,
      });
    };
  }

  /** Death particles thrown in the impact direction, plus mist and gore for heavy kills. */
  private emitDeathBurst(killer: string, angle: number): void {
    for (const p of this.DEATH_PARTICLES) {
      this.particles.emit(
        p.type,
        0,
        0,
        {
          count: Math.floor(p.count * 1.5),
          velocity: p.velocity * 1.2,
          lifetime: p.lifetime,
          size: p.size,
        },
        { angle, spread: 1.2 }
      );
    }

    const explosive = killer === 'Grenade' || killer === 'Tesla';
    if (explosive) {
      this.particles.emit(ParticleType.BLOOD_MIST, 0, 0, {
        count: 8,
        velocity: 40,
        lifetime: 1200,
        size: 6,
      });
    }
    if (explosive || killer === 'Shotgun') {
      const grenade = killer === 'Grenade';
      this.particles.emit(
        ParticleType.GORE_CHUNK,
        0,
        0,
        { count: grenade ? 6 : 3, velocity: grenade ? 120 : 80, lifetime: 1500, size: 4 },
        { angle, spread: grenade ? 3.0 : 1.5 }
      );
    }
  }

  /**
   * Enter the dying state: the living body hides (particles stay), flashes stop, and render()
   * stops posing the rig. Subclasses with their own death animation call this too.
   */
  protected beginDeath(): void {
    this.endEmerge();
    this.dying = true;
    this.clearFlash();
    if (this.isInitialized) {
      this.rig.body.visible = false;
      this.shadowPart.visible = false;
    }
  }

  /**
   * Timed death animation (no ragdoll) driven by game time: `onUpdate` gets the elapsed ms each
   * frame and the promise resolves after `durationMs`. The body stays visible for the effect.
   */
  protected playTimedDeath(
    durationMs: number,
    onUpdate: (elapsedMs: number) => void
  ): Promise<void> {
    this.endEmerge();
    this.dying = true;
    this.clearFlash();
    for (const p of this.DEATH_PARTICLES) {
      this.particles.emit(p.type, 0, 0, {
        count: p.count,
        velocity: p.velocity,
        lifetime: p.lifetime,
        size: p.size,
      });
    }
    this.timedDeath = { elapsed: 0, duration: durationMs, onUpdate };
    return new Promise(resolve => {
      this.deathResolve = resolve;
    });
  }

  private finishRagdollDeath(): void {
    this.captureRestingCorpse();
    this.isInRagdollDeath = false;
    this.settleDelay = -1;
    this.destroyRagdollView();
    this.ragdoll = null;
    this.resolveDeath();
  }

  private resolveDeath(): void {
    const resolve = this.deathResolve;
    this.deathResolve = null;
    resolve?.();
  }

  private isLostLimb(boneName: string): boolean {
    switch (boneName) {
      case 'arm_l':
        return !this.currentLimbs.leftArm;
      case 'arm_r':
        return !this.currentLimbs.rightArm;
      case 'leg_l':
        return !this.currentLimbs.leftLeg;
      case 'leg_r':
        return !this.currentLimbs.rightLeg;
      default:
        return false;
    }
  }

  private captureRestingCorpse(): void {
    if (!this.ragdoll) {
      return;
    }
    const g = new Graphics();
    this.ragdollGore?.draw(g, 1);
    this.ragdoll.render(g, 1);
    this.restingCorpse = g;
  }

  private destroyRagdollView(): void {
    if (this.ragdollView && !this.ragdollView.destroyed) {
      this.ragdollView.destroy({ children: true });
    }
    this.ragdollView = null;
  }

  /** Renderers with their own death effect (dissolve, flicker) opt out of leaving a ragdoll corpse. */
  public hasRagdollCorpse(): boolean {
    return true;
  }

  /**
   * Take the settled ragdoll as a static drawing (blood pool + body) for the corpse system.
   * Returns null if the renderer had no ragdoll to hand over. Ownership passes to the caller.
   */
  public takeRagdollCorpse(): Graphics | null {
    const corpse = this.restingCorpse;
    this.restingCorpse = null;
    return corpse;
  }

  reset(): void {
    // End any death animation in progress. Its promise resolves now; Zombie ignores a death that
    // finishes after the zombie has been reused.
    this.timedDeath = null;
    this.settleDelay = -1;
    this.dying = false;
    this.resolveDeath();
    // Reset container transform and visibility
    this.container.alpha = 1;
    this.clearFlash();
    this.lightCast = 0xffffff;
    this.statusTint = 0xffffff;
    this.setTint(0xffffff);
    this.container.position.set(0, 0);
    this.container.rotation = 0;
    this.container.scale.set(1, 1);
    if (this.isInitialized) {
      this.rig.body.visible = true;
      this.shadowPart.visible = true;
    }
    // Clear any particles
    this.particles.clear?.();
    // Stop burning effect
    this.stopBurningEffect();

    // Restore all limbs for pool reuse
    this.currentLimbs = {
      leftArm: true,
      rightArm: true,
      leftLeg: true,
      rightLeg: true,
    };
    this.lastHealthPercent = 1.0;
    this.applyLimbVisibility(this.currentLimbs);
    this.animator.reset();
    this.facingSet = false;
    this.turnT = 1;
    this.emergeT = 1;
    this.woundSeed = Math.floor(Math.random() * 0x7fffffff);
    if (this.isInitialized && this.woundsPart && !this.woundsPart.destroyed) {
      this.woundsPart.clear();
    }

    // Clean up ragdoll state
    this.isInRagdollDeath = false;
    this.ragdoll = null;
    this.ragdollGore = null;
    this.destroyRagdollView();
    if (this.restingCorpse && !this.restingCorpse.destroyed) {
      this.restingCorpse.destroy();
    }
    this.restingCorpse = null;
  }

  destroy(): void {
    this.timedDeath = null;
    this.resolveDeath();
    this.clearFlash();
    this.container.destroy({ children: true });
    this.particles.destroy();
    this.ragdollView = null;
  }

  getGraphics(): Container {
    return this.container;
  }

  /** Elite ability tell: the cast pose plus a burst (a decay cloud for the raise, a red spray for the roar). */
  playAbility(kind: ZombieAbilityKind): void {
    this.animator.castAbility();
    if (kind === 'raise') {
      this.particles.emit(ParticleType.DECAY_CLOUD, 0, -4, {
        count: 10,
        velocity: 35,
        lifetime: 1100,
        size: 6,
      });
    } else if (kind === 'horde') {
      this.particles.emit(ParticleType.BLOOD_MIST, 0, -14, {
        count: 12,
        velocity: 70,
        lifetime: 600,
        size: 3,
      });
    }
  }

  /**
   * Show burning effect - emit fire particles from zombie
   */
  showBurningEffect(): void {
    if (this.isBurning) {
      return;
    }
    this.isBurning = true;
    this.burnParticleTimer = 0;

    // Orange status tint while burning (its own layer, so health greying doesn't wipe it)
    this.setStatusTint(BURNING_TINT);

    // Emit initial burst of fire particles
    this.particles.emit(ParticleType.FIRE, 0, -5, {
      count: 8,
      velocity: 40,
      lifetime: 800,
      size: 5,
    });

    // Emit smoke
    this.particles.emit(ParticleType.SMOKE, 0, -10, {
      count: 4,
      velocity: 25,
      lifetime: 1200,
      size: 6,
    });
  }

  /**
   * Stop burning effect
   */
  stopBurningEffect(): void {
    if (!this.isBurning) {
      return;
    }
    this.isBurning = false;
    this.burnParticleTimer = 0;

    this.setStatusTint(0xffffff);
  }

  /**
   * Update burning effect - emit continuous fire particles
   */
  updateBurningEffect(deltaTime: number): void {
    if (!this.isBurning) {
      return;
    }

    // Emit fire particles periodically while burning
    this.burnParticleTimer += deltaTime;
    if (this.burnParticleTimer >= 200) {
      // Every 200ms
      this.burnParticleTimer = 0;

      // Random position around the zombie body
      const offsetX = (Math.random() - 0.5) * 20;
      const offsetY = -5 - Math.random() * 10;

      this.particles.emit(ParticleType.FIRE, offsetX, offsetY, {
        count: 2,
        velocity: 30,
        lifetime: 600,
        size: 4,
      });
    }
  }

  /**
   * Draw wound circles on the zombie body based on health percentage.
   * Now takes a target Graphics object.
   */
  protected drawWounds(
    graphics: Graphics,
    healthPercent: number,
    torsoY: number,
    woundColor: number,
    maxWounds = 4,
    spreadX = 7,
    spreadY = 9,
    baseSize = 1,
    sizeVar = 1.2,
    alpha = 0.7
  ): void {
    graphics.clear();
    const woundCount = Math.floor((1 - healthPercent) * maxWounds);
    // Same seed every redraw: wound i stays where it was, new ones are added as health drops
    const rand = this.woundRandom();
    for (let i = 0; i < woundCount; i++) {
      const x = (rand() - 0.5) * spreadX;
      const y = torsoY + (rand() - 0.5) * spreadY;
      graphics.circle(x, y, baseSize + rand() * sizeVar).fill({ color: woundColor, alpha });
    }
  }

  /**
   * Deterministic random source for this life's damage marks. Start a fresh one per redraw so
   * marks keep their positions and accumulate instead of re-rolling.
   */
  protected woundRandom(salt = 0): () => number {
    return createSeededRandom(this.woundSeed + salt * 7919);
  }

  /**
   * Set the zombie's body tint (health greying, phase colours). Owned by applyHealthTint, which
   * runs every frame; status and light layers are multiplied in, so none overwrites another.
   */
  protected setTint(color: number): void {
    this.bodyTint = color;
    this.applyComposedTint();
  }

  /** Status tint layer (burning orange); 0xffffff = none. */
  protected setStatusTint(color: number): void {
    this.statusTint = color;
    this.applyComposedTint();
  }

  /** Colour cast from nearby point lights (0xffffff = none). Cheap: only touches the tint on change. */
  setLightCast(color: number): void {
    if (color === this.lightCast) {
      return;
    }
    this.lightCast = color;
    this.applyComposedTint();
  }

  private applyComposedTint(): void {
    if (this.container.destroyed) {
      return;
    }
    const tint = composeZombieTint(
      this.bodyTint,
      multiplyTint(this.statusTint, this.flashTint),
      this.lightCast
    );
    // Only touch the display object when the value changes (this runs every frame)
    if (tint !== this.appliedTint) {
      this.container.tint = tint;
      this.appliedTint = tint;
    }
  }

  /**
   * Apply standard grey tint based on health percentage.
   */
  protected applyHealthTint(healthPercent: number): void {
    if (healthPercent < 0.25) {
      this.setTint(0x888888);
    } else if (healthPercent < 0.5) {
      this.setTint(0xaaaaaa);
    } else if (healthPercent < 0.75) {
      this.setTint(0xcccccc);
    } else {
      this.setTint(0xffffff);
    }
  }
}

/** How long a summoned zombie takes to rise out of the ground (game ms). */
const EMERGE_MS = 450;
/** How long a zombie takes to turn round (ms of game time). */
const TURN_MS = 160;

/** Most zombies flashing with the colour-matrix filter at once (each is an offscreen GPU pass). */
export const MAX_FILTER_FLASHES = 16;
let activeFilterFlashes = 0;

/** Zombies currently flashing with the filter (for tests). */
export function getActiveFilterFlashCount(): number {
  return activeFilterFlashes;
}

/**
 * Tint used for a flash once the filter budget is spent. Tint can only darken, so the flash
 * colour is lifted halfway to white: it still reads as a coloured hit without blacking the body out.
 */
export function tintFlashColor(color: number): number {
  const lift = (c: number) => Math.round(c + (255 - c) * 0.5);
  return (lift((color >> 16) & 255) << 16) | (lift((color >> 8) & 255) << 8) | lift(color & 255);
}

/** Horizontal heading needed to turn around; below it the current facing is kept. */
const FACING_FLIP_THRESHOLD = 0.3;

/**
 * Next facing for a heading's x component, with hysteresis: only a clear left/right heading
 * turns the zombie, so near-vertical paths and wobbles don't flicker it. Before the first clear
 * heading (`initialized` false) any horizontal component sets it.
 */
export function nextFacing(current: 1 | -1, dx: number, initialized: boolean): 1 | -1 {
  const threshold = initialized ? FACING_FLIP_THRESHOLD : 0.05;
  if (dx > threshold) {
    return 1;
  }
  if (dx < -threshold) {
    return -1;
  }
  return current;
}

/** Status tint while burning: warm orange, softened so the zombie's own colours still read. */
export const BURNING_TINT = 0xffa060;

/** Final zombie tint: body (health / phase) x status (burning) x nearby-light cast. */
export function composeZombieTint(body: number, status: number, light: number): number {
  return multiplyTint(multiplyTint(body, status), light);
}

/** Where on the torso bone (0 = neck end, 1 = hip end) a part torn off at death leaves its stump. */
function stumpPointOnTorso(boneName: string): number {
  if (boneName === 'head') {
    return 0;
  }
  return boneName.startsWith('leg') ? 1 : 0.1;
}
