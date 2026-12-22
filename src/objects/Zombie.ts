import { Container, Graphics } from 'pixi.js';
import { HealthComponent } from '../components/HealthComponent';
import { LimbState } from '../components/LimbState';
import { TransformComponent } from '../components/TransformComponent';
import type { BossId } from '../config/bosses';
import { CLOAK, COMBOS } from '../config/combos';
import { DebugConstants } from '../config/debugConstants';
import { GameConfig } from '../config/gameConfig';
import {
  convertToTowerType,
  convertToZombieType,
  getDamageModifier,
  type TowerType,
} from '../config/zombieResistances';
import { zombieType } from '../config/zombieTypes';
import { lightingManager } from '../renderers/lighting/LightingManager';
import { lightCastTint } from '../renderers/lighting/zombieLighting';
import { ZombieRendererFactory } from '../renderers/zombies';
import type { BaseZombieRenderer } from '../renderers/zombies/BaseZombieRenderer';
import type { IZombieRenderer, ZombieRenderState } from '../renderers/zombies/ZombieRenderer';
import type { ZombieAbilityKind } from '../utils/EventBus';
import { LateralStagger } from '../utils/WalkStagger';
import { ZombieStats } from '../utils/ZombieStats';
import { GameObject } from './GameObject';
import { BurnState } from './zombies/BurnState';
import {
  DEFAULT_HEALTH_BAR,
  getThreatBarSpec,
  type HealthBarSpec,
  healthBarColor,
  shouldShowHealthBar,
} from './zombies/HealthBarSpec';
import { KnockbackState } from './zombies/KnockbackState';
import { LaneOffset } from './zombies/LaneOffset';
import { MarkState } from './zombies/MarkState';
import {
  getKnockbackResistance,
  getLaneSpread,
  getSwayAmplitude,
} from './zombies/ZombieTypeTraits';

/** Close enough to a corner (px) to turn for the next one. */
const WAYPOINT_REACH = 5;

export class Zombie extends GameObject {
  private type: string;
  private speed = 0;
  private baseSpeed = 0; // Base speed before variation
  private reward = 0;
  private damage = 1; // Damage dealt to survivor camp
  private currentWaypointIndex = 0;
  private waypoints: { x: number; y: number }[] = [];
  private healthBar: Container | null = null;
  private healthBarFg!: Graphics;
  private healthBarSpec: HealthBarSpec = DEFAULT_HEALTH_BAR;
  /** True when this type shows a bar by default (threat types); others need the debug flag. */
  private healthBarByDefault = false;
  private lastBarPercent = -1;
  private healthComponent!: HealthComponent;
  private transformComponent!: TransformComponent;
  private limbState!: LimbState;
  private lateralStagger = new LateralStagger();
  private speedVariation = 1.0; // Random speed multiplier for variation
  /** Additive bonus (e.g. NecroTank rage) preserved across recalc */
  protected speedBonus = 0;
  private isSlowed = false; // Track if zombie is currently slowed
  private currentSlowPercent = 0; // Current slow percentage applied
  /** Slow from a call-in barricade, separate from sludge so neither clears the other. */
  private abilitySlow = 0;
  private renderer: IZombieRenderer | null = null; // Modular renderer
  private lastDamageSource = 'unknown'; // Track tower type that dealt damage
  private lastDamageSourcePosition: { x: number; y: number } | null = null; // Position of last damage source
  private isDying = false; // Track if death animation is in progress
  private deathAnimationComplete = false; // Track if animation finished
  /** Bumped on every init() so a death animation from a previous (pooled) life can't finish this one. */
  private life = 0;
  /** True once the kill reward for this life has been paid out. */
  private killRewardClaimed = false;

  private knockback = new KnockbackState();
  private lane = new LaneOffset();
  /** True while a light colour cast is applied, so it can be cleared once the light is gone. */
  private hasLightCast = false;
  private burn = new BurnState();
  private marks = new MarkState();
  /** Stalkers: game time left in the open after being hit, stunned, slimed or set alight. */
  private revealedMs = 0;
  /** Hidden by Old Antlers for this long, like a Stalker. */
  private cloakMs = 0;
  /** Walking speed set by a boss's own move. */
  private pace = 1;
  /** Spurred on by a boss's whistle. */
  private hurryPace = 1;
  private hurryMs = 0;
  /** Share of its speed lost to a Searchlight. */
  private dazzle = 0;

  constructor(
    type: string,
    x: number,
    y: number,
    wave: number,
    /** Which named boss to draw, for a Boss that is one. */
    private readonly bossId: BossId | null = null
  ) {
    super();
    this.type = type;
    this.currentWaypointIndex = 0;

    // Set the container position
    this.position.set(x, y);

    // Initialize components
    this.transformComponent = new TransformComponent(x, y);
    this.addComponent(this.transformComponent);

    // Initialize waypoints (simplified for now)
    this.waypoints = [
      { x, y },
      { x: x + 100, y: y },
    ]; // Placeholder

    // Initialize health component based on zombie type
    this.initializeHealth(wave);

    // Initialize visual representation
    this.initializeVisual();
  }

  public init(x: number, y: number, wave: number): void {
    this.position.set(x, y);
    this.transformComponent.setPosition(x, y);

    this.currentWaypointIndex = 0;
    this.life++;
    this.isDying = false;
    this.deathAnimationComplete = false;
    this.killRewardClaimed = false;
    this.lastDamageSource = 'unknown';
    this.lastDamageSourcePosition = null;
    this.isSlowed = false;
    this.currentSlowPercent = 0;
    this.abilitySlow = 0;
    this.knockback.reset();
    this.lane.reset(getLaneSpread(this.type));
    this.hasLightCast = false;
    this.pivot.set(0, 0);
    this.visible = true;
    this.alpha = 1;
    this.scale.set(1);
    this.lateralStagger.reset();
    this.speedBonus = 0;
    this.marks.reset();
    this.revealedMs = 0;
    this.cloakMs = 0;
    this.pace = 1;
    this.hurryPace = 1;
    this.hurryMs = 0;
    this.dazzle = 0;
    this.limbState?.reset();

    // Reset Health
    const health = ZombieStats.calculateZombieHealth(this.type, wave);
    if (this.healthComponent) {
      this.healthComponent.reset(health);
    }

    // Restore base speed (limb mult included via recalc)
    this.speedVariation = 0.85 + Math.random() * 0.3;
    this.recalculateSpeed();

    if (this.healthBar) {
      this.healthBar.visible = false;
    }
    this.lastBarPercent = -1;

    // Reset renderer
    if (this.renderer) {
      this.renderer.reset?.();
    }

    this.burn.reset();
  }

  private initializeHealth(wave: number): void {
    const health = ZombieStats.calculateZombieHealth(this.type, wave);

    // Add health component
    this.healthComponent = new HealthComponent(health);
    this.addComponent(this.healthComponent);

    this.limbState = new LimbState(this.type);
    this.addComponent(this.limbState);

    const stats = zombieType(this.type);
    this.baseSpeed = ZombieStats.getSpeed(this.type);
    this.reward = stats.reward;
    this.damage = stats.campDamage;

    // Apply debug speed multiplier, then random variation (±15%)
    if (DebugConstants.ENABLED) {
      this.baseSpeed *= DebugConstants.ZOMBIE_SPEED_MULTIPLIER;
    }
    this.speedVariation = 0.85 + Math.random() * 0.3;
    this.recalculateSpeed();
  }

  /** Recompute speed from base, variation, sludge slow, limb penalties, and bonuses. */
  protected recalculateSpeed(): void {
    if (this.marks.stunned) {
      this.speed = 0;
      return;
    }
    const slowFactor = (this.isSlowed ? 1 - this.currentSlowPercent : 1) * (1 - this.abilitySlow);
    const limbMult = this.limbState ? this.limbState.getSpeedMultiplier(this.getHealthRatio()) : 1;
    this.speed =
      this.baseSpeed *
        this.speedVariation *
        slowFactor *
        (1 - this.dazzle) *
        limbMult *
        this.pace *
        Math.max(1, this.hurryPace) +
      this.speedBonus;
  }

  /** This boss's walking speed against the plain one, for the rest of its life. */
  protected setCharacterPace(multiplier: number): void {
    this.speedVariation = multiplier;
    this.recalculateSpeed();
  }

  protected setPace(pace: number): void {
    this.pace = pace;
    this.recalculateSpeed();
  }

  /** Run for a while (a boss's whistle). */
  public hurry(pace: number, durationMs: number): void {
    this.hurryPace = pace;
    this.hurryMs = durationMs;
    this.recalculateSpeed();
  }

  /** Put back a share of full health (a boss's weld or meal). */
  public mend(share: number): void {
    if (!this.isDying) {
      this.healthComponent.heal(this.healthComponent.getMaxHealth() * share);
    }
  }

  /** Eaten by a boss: dies on the spot and pays nothing. */
  public swallow(): void {
    this.killRewardClaimed = true;
    this.takeDamage(this.healthComponent.getHealth() + 1, 'Boss');
  }

  /** Multiply this life's full health (named bosses differ from the plain one). */
  protected scaleHealth(multiplier: number): void {
    this.healthComponent.reset(Math.round(this.healthComponent.getMaxHealth() * multiplier));
  }

  /** Slowed by sludge or a barricade. */
  protected isBogged(): boolean {
    return this.isSlowed || this.abilitySlow > 0;
  }

  public getBossId(): BossId | null {
    return this.bossId;
  }

  private getHealthRatio(): number {
    const max = this.healthComponent?.getMaxHealth() ?? 0;
    if (max <= 0) {
      return 1;
    }
    return this.healthComponent.getHealth() / max;
  }

  // Initialize modular renderer based on zombie type
  private initializeVisual(): void {
    this.renderer = ZombieRendererFactory.create(this.type, this.bossId);

    // Set zombie type name for ragdoll configuration
    if (this.renderer) {
      (this.renderer as BaseZombieRenderer).setZombieType(this.type);
    }

    // Health bar: shown only once damaged, and by default only on high-HP threat types
    const threatSpec = getThreatBarSpec(this.type);
    this.healthBarByDefault = threatSpec !== null;
    this.healthBarSpec = threatSpec ?? DEFAULT_HEALTH_BAR;
    const { width, height, offsetY } = this.healthBarSpec;

    const barBg = new Graphics();
    barBg
      .rect(-width / 2 - 1, offsetY - 1, width + 2, height + 2)
      .fill({ color: 0x000000, alpha: 0.75 });

    this.healthBarFg = new Graphics();

    this.healthBar = new Container();
    this.healthBar.addChild(barBg);
    this.healthBar.addChild(this.healthBarFg);
    this.healthBar.visible = false; // Hidden until damaged
    this.addChild(this.healthBar);
  }

  public override update(deltaTime: number): void {
    super.update(deltaTime);

    // If dying, only update renderer (for death animation), skip movement/AI
    if (this.isDying) {
      if (this.renderer) {
        const state = this.getRenderState();
        this.renderer.update(deltaTime, state);
        this.renderer.render(this, state);
      }
      return;
    }

    // Update new renderer if using it
    if (this.renderer) {
      const state = this.getRenderState();
      this.renderer.update(deltaTime, state);
      this.renderer.render(this, state);
    }

    this.updateLightCast();
    if (this.marks.update(deltaTime)) {
      this.recalculateSpeed();
    }
    if (this.dazzle > 0 && !this.marks.lit) {
      this.dazzle = 0;
      this.recalculateSpeed();
    }
    if (this.hurryMs > 0) {
      this.hurryMs -= deltaTime;
      if (this.hurryMs <= 0) {
        this.hurryPace = 1;
        this.recalculateSpeed();
      }
    }
    this.updateCloak(deltaTime);

    // Update health bar (threat types by default; debug flag shows it on every type)
    const healthComponent = this.getComponent<HealthComponent>('Health');
    if (healthComponent && this.healthBar) {
      const percent = healthComponent.getHealthPercentage();
      const enabled = this.healthBarByDefault || DebugConstants.SHOW_ZOMBIE_HEALTH_BARS;
      const show = shouldShowHealthBar(percent, enabled);
      this.healthBar.visible = show;
      if (show) {
        this.redrawHealthBar(percent);
      }
    }

    // Move towards next waypoint
    this.moveTowardsWaypoint(deltaTime);

    // Update burn state (apply damage if burning)
    this.updateBurn(deltaTime);

    // Reset fire exposure tracking if not in fire this frame
    // (This will be set to true by the fire pool system if zombie is in fire)
    this.burn.endFrame();
  }

  private getRenderState(): ZombieRenderState {
    const target = this.waypoints[this.currentWaypointIndex] || this.waypoints[0];
    const dx = target.x - this.position.x;
    const dy = target.y - this.position.y;
    const distance = Math.sqrt(dx * dx + dy * dy);
    const healthRatio = this.getHealthRatio();

    return {
      position: { x: this.position.x, y: this.position.y },
      health: this.healthComponent.getHealth(),
      maxHealth: this.healthComponent.getMaxHealth(),
      speed: this.speed,
      direction: distance > 0 ? { x: dx / distance, y: dy / distance } : { x: 0, y: 0 },
      isMoving: this.currentWaypointIndex < this.waypoints.length,
      isDamaged: false,
      statusEffects: [],
      limbs: this.limbState.getLimbs(),
      isCrawling: this.limbState.isCrawling(healthRatio),
    };
  }

  /** The rest of this zombie's path from where it is now (for zombies it summons to follow). */
  public getRemainingWaypoints(): Array<{ x: number; y: number }> {
    const remaining = this.waypoints.slice(Math.max(0, this.currentWaypointIndex));
    if (remaining.length > 0) {
      return remaining.map(wp => ({ x: wp.x, y: wp.y }));
    }
    return [{ x: this.position.x, y: this.position.y }];
  }

  /** Rise out of the ground (for zombies summoned mid-map by an elite). */
  public emergeFromGround(): void {
    this.renderer?.playEmerge?.();
  }

  /** Swing at a tower (TowerSiegeManager): the big arms-up pose, no particles. */
  public playSmash(): void {
    this.renderer?.playAbility?.('arrive');
  }

  /** Ironside's plates on or off, where the look has them. */
  protected showPlates(on: boolean): void {
    this.renderer?.showPlates?.(on);
  }

  /** Play an elite ability tell (pose + particles) on the renderer, if it has one. */
  protected playAbilityAnimation(kind: ZombieAbilityKind): void {
    this.renderer?.playAbility?.(kind);
  }

  /**
   * How far this zombie still has to walk to reach the end of its path (px). Used to find the
   * zombie furthest along ("first") whatever path or waypoint list it is on.
   */
  public getRemainingPathDistance(): number {
    const wps = this.waypoints;
    let i = this.currentWaypointIndex;
    if (!wps || i >= wps.length) {
      return 0;
    }
    let d = Math.hypot(wps[i].x - this.position.x, wps[i].y - this.position.y);
    for (; i < wps.length - 1; i++) {
      d += Math.hypot(wps[i + 1].x - wps[i].x, wps[i + 1].y - wps[i].y);
    }
    return d;
  }

  private moveTowardsWaypoint(deltaTime: number): void {
    if (this.currentWaypointIndex >= this.waypoints.length) {
      return;
    }

    // Handle knockback movement first (takes priority over normal movement)
    if (this.knockback.active) {
      this.updateKnockback(deltaTime);
      return;
    }

    // Walk this frame's whole distance, carrying on round corners. A long frame at 4x speed is
    // tens of pixels, which used to hop back and forth over a corner and never get past it.
    const dt = deltaTime / 1000;
    let left = this.speed * dt;
    let dirX = 0;
    let dirY = 0;
    while (this.currentWaypointIndex < this.waypoints.length) {
      const target = this.waypoints[this.currentWaypointIndex];
      const dx = target.x - this.position.x;
      const dy = target.y - this.position.y;
      const distance = Math.sqrt(dx * dx + dy * dy);
      if (distance < WAYPOINT_REACH) {
        this.currentWaypointIndex++;
        continue;
      }
      dirX = dx / distance;
      dirY = dy / distance;
      const stride = Math.min(left, distance);
      this.position.x += dirX * stride;
      this.position.y += dirY * stride;
      left -= stride;
      if (left <= 0) {
        break;
      }
    }

    // Irregular limp lean (eased random targets), sideways to the way it is walking
    const lean = this.lateralStagger.update(dt, getSwayAmplitude(this.type)) * dt;
    this.position.x -= dirY * lean;
    this.position.y += dirX * lean;

    // Render-only lane offset (pivot shifts the sprite, not the logical position)
    const lane = this.lane.update(dirX, dirY, dt);
    this.pivot.set(-lane.x, -lane.y);

    // Update transform component to stay in sync
    this.transformComponent.setPosition(this.position.x, this.position.y);
  }

  /**
   * Apply knockback to the zombie, pushing it back along the path
   * @param force - The knockback force (distance in pixels)
   * @param sourceX - X position of the knockback source (for direction)
   * @param sourceY - Y position of the knockback source (for direction)
   * @returns True if knockback was applied, false if zombie resists knockback
   */
  public applyKnockback(force: number, sourceX: number, sourceY: number): boolean {
    const actualForce = force * (1 - getKnockbackResistance(this.type));

    // If resistance completely nullifies knockback, don't apply
    if (actualForce <= 0) {
      return false;
    }

    // Direction: away from source
    const dx = this.position.x - sourceX;
    const dy = this.position.y - sourceY;
    const distance = Math.sqrt(dx * dx + dy * dy);

    if (distance === 0) {
      return false;
    }

    this.knockback.start(dx / distance, dy / distance, actualForce);
    return true;
  }

  /**
   * Update knockback movement
   */
  private updateKnockback(deltaTime: number): void {
    const move = this.knockback.step(deltaTime);
    this.position.x += move.x;
    this.position.y += move.y;
    this.transformComponent.setPosition(this.position.x, this.position.y);
  }

  // Show damage indicator when taking damage
  public getHealth(): number {
    return this.healthComponent.getHealth();
  }

  public getMaxHealth(): number {
    return this.healthComponent.getMaxHealth();
  }

  public takeDamage(
    damage: number,
    towerType?: string,
    sourceX?: number,
    sourceY?: number
  ): number {
    // Track damage source for death animation selection
    if (towerType && damage > 0) {
      this.lastDamageSource = towerType;
    }

    if (damage > 0) {
      this.revealedMs = CLOAK.REVEAL_MS;
    }

    // Track source position for directional death effects
    if (sourceX !== undefined && sourceY !== undefined) {
      this.lastDamageSourcePosition = { x: sourceX, y: sourceY };
    }

    const appliedDamage =
      DebugConstants.ENABLED && DebugConstants.ONE_HIT_KILL
        ? this.healthComponent.getHealth()
        : damage;

    const prevRatio = this.getHealthRatio();

    // Apply damage to health component
    const actualDamage = this.healthComponent.takeDamage(appliedDamage);
    const nextRatio = this.getHealthRatio();

    // Visual feedback for damage via renderer (flinch and blood go along the shot's path)
    if (this.renderer) {
      const impactAngle =
        sourceX !== undefined && sourceY !== undefined
          ? Math.atan2(this.position.y - sourceY, this.position.x - sourceX)
          : undefined;
      this.renderer.showDamageEffect(towerType || 'unknown', actualDamage, impactAngle);
    }

    // Check if zombie is dead
    if (!this.healthComponent.isAlive()) {
      this.onDeath();
      return actualDamage;
    }

    // Threshold-based limb loss while alive
    const lostLimb = this.limbState.tryThresholdDismember(prevRatio, nextRatio);
    if (lostLimb) {
      this.renderer?.onLimbLost?.(lostLimb);
    }

    // Recalc for crawl / one-leg / critical HP floor
    this.recalculateSpeed();

    return actualDamage;
  }

  // Method called when zombie dies
  private async onDeath(): Promise<void> {
    // Prevent multiple death triggers
    if (this.isDying) return;
    this.isDying = true;
    this.alpha = 1;
    const life = this.life;
    if (this.healthBar) {
      this.healthBar.visible = false;
    }

    const impactAngle = this.lastDamageSourcePosition
      ? Math.atan2(
          this.position.y - this.lastDamageSourcePosition.y,
          this.position.x - this.lastDamageSourcePosition.x
        )
      : Math.random() * Math.PI * 2;

    // Where the body is drawn: the render-only lane offset (pivot) shifts the sprite off the
    // logical position, so blood and corpses use this to land under the body, not beside it
    const visual = this.getVisualPosition();

    // Emit death event IMMEDIATELY for blood/corpse systems
    // This ensures corpse appears at death location before animation moves the zombie
    this.emit('zombieDeath', {
      x: visual.x,
      y: visual.y,
      type: this.type,
      size: this.getVisualSize(),
      killerType: this.lastDamageSource,
      impactAngle,
      ragdollCorpse: this.renderer?.hasRagdollCorpse?.() === true,
    });

    // Play death animation if using new renderer
    if (this.renderer) {
      await this.renderer.playDeathAnimation(this.lastDamageSource, impactAngle);
      // Reused from the pool before the old death finished: that death belongs to a past life
      if (life !== this.life) {
        return;
      }
      // The settled ragdoll becomes the corpse, exactly where it lies
      const body = this.renderer.takeRagdollCorpse?.();
      if (body) {
        const at = this.getVisualPosition();
        this.emit('zombieCorpse', { x: at.x, y: at.y, body });
      }
    }

    // Mark animation complete so ZombieManager can remove this zombie
    this.deathAnimationComplete = true;
  }

  /** World position the body is drawn at (logical position shifted by the lane-offset pivot). */
  public getVisualPosition(): { x: number; y: number } {
    return { x: this.position.x - this.pivot.x, y: this.position.y - this.pivot.y };
  }

  /**
   * Pay-once guard for the kill reward: true the first time it's called after this zombie dies,
   * false afterwards (dead zombies stay in the list while their death animation plays).
   */
  public claimKillReward(): boolean {
    if (this.killRewardClaimed || this.healthComponent.isAlive()) {
      return false;
    }
    this.killRewardClaimed = true;
    return true;
  }

  /**
   * Check if zombie is currently in death animation
   */
  public isDeathAnimationComplete(): boolean {
    return this.deathAnimationComplete;
  }

  // Get visual size for corpse creation
  /**
   * Colour-cast this zombie by nearby explosions, fire and arcs (multiply tint, so it shifts hue
   * without a per-zombie overlay). Free when no lights exist: one boolean check per frame.
   */
  private updateLightCast(): void {
    if (!this.renderer?.setLightCast) {
      return;
    }
    if (!lightingManager.hasPointLights()) {
      if (this.hasLightCast) {
        this.renderer.setLightCast(0xffffff);
        this.hasLightCast = false;
      }
      return;
    }
    const sample = lightingManager.sampleEnvironment(this.position.x, this.position.y);
    if (sample.strength < 0.02) {
      if (this.hasLightCast) {
        this.renderer.setLightCast(0xffffff);
        this.hasLightCast = false;
      }
      return;
    }
    this.renderer.setLightCast(lightCastTint(sample.strength, sample.color));
    this.hasLightCast = true;
  }

  /** Redraw the fill only when the displayed percentage actually changes. */
  private redrawHealthBar(percent: number): void {
    const rounded = Math.round(percent);
    if (rounded === this.lastBarPercent) {
      return;
    }
    this.lastBarPercent = rounded;
    const { width, height, offsetY } = this.healthBarSpec;
    this.healthBarFg
      .clear()
      .rect(-width / 2, offsetY, (width * rounded) / 100, height)
      .fill(healthBarColor(rounded));
  }

  private getVisualSize(): number {
    switch (this.type) {
      case GameConfig.ZOMBIE_TYPES.BOSS:
        return 20;
      case GameConfig.ZOMBIE_TYPES.NECRO_TANK:
        return 18;
      case GameConfig.ZOMBIE_TYPES.TANK:
        return 15;
      case GameConfig.ZOMBIE_TYPES.ARMORED:
        return 11;
      case GameConfig.ZOMBIE_TYPES.SWARM:
        return 6;
      case GameConfig.ZOMBIE_TYPES.MECHANICAL:
        return 12;
      default:
        return 10;
    }
  }

  // Check if zombie has reached the end
  public hasReachedEnd(): boolean {
    return this.currentWaypointIndex >= this.waypoints.length;
  }

  // Getters
  public getType(): string {
    return this.type;
  }

  /** Flash the body towards a colour for a while of game time (e.g. a Tesla zap). */
  public flash(color: number, durationMs: number): void {
    this.renderer?.flash?.(color, durationMs);
  }

  public getReward(): number {
    return this.reward;
  }

  public getSpeed(): number {
    return this.speed;
  }

  public setSpeed(speed: number): void {
    this.speed = speed;
  }

  /** Set additive speed bonus (rage, etc.) and recalc stack. */
  protected setSpeedBonus(bonus: number): void {
    this.speedBonus = bonus;
    this.recalculateSpeed();
  }

  public applySlow(slowPercent: number): void {
    // Only apply if not already slowed, or if new slow is stronger
    if (!this.isSlowed || slowPercent > this.currentSlowPercent) {
      this.isSlowed = true;
      this.currentSlowPercent = slowPercent;
      this.recalculateSpeed();
    }
  }

  /** Barricade slow (0 = none). Multiplies with sludge. */
  public setAbilitySlow(slow: number): void {
    const next = Math.max(0, Math.min(0.95, slow));
    if (next !== this.abilitySlow) {
      this.abilitySlow = next;
      this.recalculateSpeed();
    }
  }

  public removeSlow(): void {
    if (this.isSlowed) {
      this.isSlowed = false;
      this.currentSlowPercent = 0;
      this.recalculateSpeed();
    }
  }

  public isCurrentlySlowed(): boolean {
    return this.isSlowed;
  }

  public getDamage(): number {
    return this.damage;
  }

  /**
   * Get damage modifier for this zombie type against a specific tower type
   * @param towerType - The type of tower dealing damage (can be string or TowerType)
   * @returns Damage multiplier (e.g., 1.5 = 150% damage, 0.75 = 75% damage)
   */
  public getDamageModifier(towerType: TowerType | string): number {
    const convertedTowerType =
      typeof towerType === 'string' ? convertToTowerType(towerType) : towerType;
    return getDamageModifier(convertToZombieType(this.type), convertedTowerType);
  }

  /**
   * Override destroy to clean up timers and prevent memory leaks
   */
  public override destroy(): void {
    // Destroy renderer if it exists
    if (this.renderer) {
      this.renderer.destroy();
      this.renderer = null;
    }

    // Call parent destroy to clean up components and PixiJS objects
    super.destroy();
  }

  /**
   * Check if zombie is currently dying (animation in progress)
   */
  public getIsDying(): boolean {
    return this.isDying;
  }

  /**
   * Update fire exposure - called when zombie is standing in fire
   * After 1 second of continuous exposure, zombie gets ignited
   */
  public updateFireExposure(deltaTime: number): void {
    if (this.burn.addExposure(deltaTime, !this.isDying)) {
      // Visual feedback via renderer
      this.renderer?.showBurningEffect?.();
    }
  }

  /** Combo marks towers have left on this zombie (see config/combos). */
  public getMarks(): MarkState {
    return this.marks;
  }

  /** Sludge sticks: marks the zombie for Flame and Tesla. */
  public slime(): void {
    this.marks.slime();
    this.revealedMs = CLOAK.REVEAL_MS;
  }

  public burnOffSlime(): void {
    this.marks.clearSlime();
  }

  public crackArmor(): void {
    this.marks.crack();
  }

  /** Caught in a Floodlight: seen by every tower, and slowed while it is a Searchlight. */
  public light(durationMs: number, dazzle: number): void {
    this.marks.light(durationMs);
    this.revealedMs = Math.max(this.revealedMs, durationMs);
    if (dazzle > this.dazzle) {
      this.dazzle = dazzle;
      this.recalculateSpeed();
    }
  }

  /** Freeze on the spot. Elites shake it off faster. */
  public stun(durationMs: number): void {
    const elite = zombieType(this.type).elite === true;
    if (this.marks.stun(durationMs * (elite ? COMBOS.ELITE_STUN : 1))) {
      this.recalculateSpeed();
    }
  }

  /** Set alight straight away (a flare-up), without the usual second standing in fire. */
  public ignite(): void {
    if (!this.isDying && this.burn.ignite()) {
      this.renderer?.showBurningEffect?.();
    }
  }

  /**
   * True while a Stalker (or anyone Old Antlers hides) is hidden: towers further than
   * CLOAK.SPOT_RANGE can't aim at it. Being hit, slimed or set alight gives it away for a moment.
   */
  public isCloaked(): boolean {
    return this.canCloak() && this.revealedMs <= 0 && !this.burn.isBurning;
  }

  private canCloak(): boolean {
    return this.type === GameConfig.ZOMBIE_TYPES.STEALTH || this.cloakMs > 0;
  }

  /** Hide for a while, whoever saw it last. */
  public cloak(durationMs: number): void {
    this.cloakMs = durationMs;
    this.revealedMs = 0;
  }

  private updateCloak(deltaTime: number): void {
    if (!this.canCloak() && this.alpha >= 1) {
      return;
    }
    this.cloakMs = Math.max(0, this.cloakMs - deltaTime);
    this.revealedMs = Math.max(0, this.revealedMs - deltaTime);
    const target = this.isCloaked() ? CLOAK.ALPHA : 1;
    this.alpha += (target - this.alpha) * Math.min(1, deltaTime / 180);
    if (target - this.alpha < 0.01 && target === 1) {
      this.alpha = 1;
    }
  }

  /**
   * Update burn state - apply damage and manage burn duration
   */
  private updateBurn(deltaTime: number): void {
    if (!this.burn.isBurning || this.isDying) {
      return;
    }

    this.takeDamage(this.burn.damageFor(deltaTime), 'Flame');

    if (this.burn.advance(deltaTime)) {
      this.renderer?.stopBurningEffect?.();
    }
  }
}
