import { Container, Graphics, Text } from 'pixi.js';
import { HealthComponent } from '../components/HealthComponent';
import { TransformComponent } from '../components/TransformComponent';
import { TOWER_MAX_LEVEL } from '../config/balanceConstants';
import { DebugConstants } from '../config/debugConstants';
import { GameConfig } from '../config/gameConfig';
import { LIGHTING } from '../config/lightingConstants';
import { getTowerStats, type IdleAnimationType } from '../config/towerConstants';
import {
  applySpecialty,
  findSpecialty,
  getSpecialties,
  SPECIALTY_LEVEL,
  type TowerSpecialty,
} from '../config/towerSpecialties';
import { UI_COLORS, UI_FONTS } from '../config/uiTheme';
import { getTowerRuntime } from '../core/towerRuntime';
import type { TowerManager } from '../managers/TowerManager';
import { BarrelHeatGlow } from '../renderers/effects/BarrelHeatGlow';
import { ambientGlowAlpha, shotGlowAlpha } from '../renderers/lighting/glowMath';
import { lightingManager } from '../renderers/lighting/LightingManager';
import { getTowerLightingFilter } from '../renderers/lighting/TowerLightingFilter';
import { drawTowerShadow } from '../renderers/lighting/TowerShadow';
import { MUZZLE_FLASH_MS, TowerRenderer } from '../renderers/towers/TowerRenderer';
import { muzzleDistance } from '../renderers/towers/towerArt';
import type { TowerEffects } from '../types/tower-internal';
import { EffectCleanupManager } from '../utils/EffectCleanupManager';
import { type EventBus, GameEvents } from '../utils/EventBus';
import { PlayerPrefs } from '../utils/PlayerPrefs';
import type { TowerRangeVisualizer } from '../utils/TowerRangeVisualizer';
import { GameObject } from './GameObject';
import { nextLastShotTime } from './shotTiming';
import type { ITower } from './Tower.interface';

/** Which zombie in range a tower aims at: nearest, furthest along the path, or most health left. */
/** How far (px) each tower's barrel kicks back when it fires, and how fast (per s) it settles. */
const RECOIL: Record<string, { kick: number; settle: number }> = {
  [GameConfig.TOWER_TYPES.SNIPER]: { kick: 4.5, settle: 9 },
  [GameConfig.TOWER_TYPES.SHOTGUN]: { kick: 4, settle: 11 },
  [GameConfig.TOWER_TYPES.GRENADE]: { kick: 3.5, settle: 10 },
  [GameConfig.TOWER_TYPES.SLUDGE]: { kick: 2, settle: 12 },
  [GameConfig.TOWER_TYPES.MACHINE_GUN]: { kick: 1.6, settle: 26 },
  [GameConfig.TOWER_TYPES.FLAME]: { kick: 0.6, settle: 20 },
};
/** Body squash on the heavy hitters: the whole tower dips for a moment. */
const BODY_PUNCH: Record<string, number> = {
  [GameConfig.TOWER_TYPES.SNIPER]: 0.06,
  [GameConfig.TOWER_TYPES.SHOTGUN]: 0.07,
  [GameConfig.TOWER_TYPES.GRENADE]: 0.06,
  [GameConfig.TOWER_TYPES.TESLA]: 0.05,
};

/**
 * Tower scale through a place / upgrade pop, t 0..1. 'place' lands squashed and springs up with
 * one small overshoot; 'upgrade' swells up then settles.
 */
export function popScale(kind: 'place' | 'upgrade', t: number): { x: number; y: number } {
  const decay = (1 - t) ** 2;
  if (kind === 'place') {
    const wobble = Math.cos(t * Math.PI * 2.5) * 0.22 * decay;
    return { x: 1 + wobble, y: 1 - wobble };
  }
  const swell = Math.sin(t * Math.PI * 2) * 0.16 * decay + Math.sin(t * Math.PI) * 0.06;
  return { x: 1 + swell, y: 1 + swell };
}

export type TargetMode = 'closest' | 'first' | 'strongest';
const TARGET_MODES: readonly TargetMode[] = ['closest', 'first', 'strongest'];

/** Aim for newly built towers: the last aim the player chose (remembered between visits). */
export function preferredTargetMode(): TargetMode {
  return PlayerPrefs.getAim(TARGET_MODES) ?? 'closest';
}

/** Short label for a target mode, as shown on the tower panel. */
export function targetModeLabel(mode: TargetMode): string {
  return mode === 'first' ? 'FIRST' : mode === 'strongest' ? 'STRONGEST' : 'CLOSEST';
}

export class Tower extends GameObject implements ITower, TowerEffects {
  private type: string;
  private damage = 0;
  private range = 0;
  private fireRate = 0; // shots per second
  private lastShotTime = Number.NEGATIVE_INFINITY;
  // Game-time clock (ms) advanced by scaled deltaTime, so fire rate follows
  // game speed and pause instead of the wall clock.
  private gameClock = 0;
  /** Length of the last update, so a long frame can fire the shots it covered. */
  private lastStepMs = 0;
  private upgradeLevel = 1;
  private maxUpgradeLevel = TOWER_MAX_LEVEL;
  private upgradeCost = 100;
  private pricePaid = 0;
  private visual: Graphics;
  private shadow: Graphics;
  private shotGlow: Graphics;
  /** Idle light for energy/fire towers (null for the rest); phase is randomised per tower. */
  private ambientGlow: Graphics | null = null;
  private ambientTimeSec = Math.random() * 10;
  /** Additive spill of nearby explosions/arcs/fire; tinted, shifted and faded per frame. */
  private environmentGlow: Graphics;
  /** ms since the last shot, for the brief firing flash (Infinity = no flash). */
  private shotGlowAgeMs = Number.POSITIVE_INFINITY;
  private unsubscribeLight: (() => void) | null = null;
  private barrel: Container; // Separate barrel for rotation
  private readonly renderer = new TowerRenderer();
  private rangeVisualizer: TowerRangeVisualizer;
  private towerManager: TowerManager;
  private currentRotation = 0;
  /** Barrel kick-back in px (game time), eased back to 0 after each shot. */
  private recoil = 0;
  /** Body squash amount (0 = rest), eased back after each heavy shot. */
  private bodyPunch = 0;

  // Idle animation properties
  private idleTime = 0;
  private idleScanDirection = 1; // 1 for right, -1 for left
  private idleScanAngle = 0;
  private lastShootTime = Number.NEGATIVE_INFINITY;

  // Machine gun effects
  private barrelHeatGlow: BarrelHeatGlow | null = null;
  private effectContainer: Container | null = null;

  // Sniper effects
  // biome-ignore lint/suspicious/noExplicitAny: PixiJS Filter API uses complex types
  private laserSight: any = null;
  private currentTarget: { x: number; y: number } | null = null;

  // EventBus for decoupled communication
  private eventBus: EventBus;

  /** Which zombie in range this tower aims at. */
  private targetMode: TargetMode = 'closest';

  // Dynamic effect properties (from TowerEffects interface)
  public selectionHighlight?: Graphics;
  public pulseInterval?: NodeJS.Timeout;
  /** Wall-clock timer for the place / upgrade pop (shows even while the game is paused). */
  private popInterval?: NodeJS.Timeout;
  private popRing: Graphics | null = null;
  /** Upgrade path picked at SPECIALTY_LEVEL (null before then). */
  private specialty: TowerSpecialty | null = null;
  private specialtyBadge: Graphics | null = null;
  /** Small health bar over the tower, shown only once it has taken damage. */
  private healthBar: Graphics | null = null;
  private wreckedLook = false;
  private aimBadge: Container | null = null;
  /** Told to hold fire (the Lollipop Lady's sign) for this much longer. */
  private jammedMs = 0;
  private jamSign: Graphics | null = null;
  /** Fires this much faster beside a Floodlight (0 = no light near). */
  private boost = 0;
  private boostBadge: Graphics | null = null;
  private aimBadgeLabel: Text | null = null;

  // Static animation handler map - Strategy pattern implementation
  // Defined once at class level to avoid recreating on every frame
  private static readonly idleAnimationHandlers: Record<
    IdleAnimationType,
    (tower: Tower, deltaTime: number) => void
  > = {
    none: () => {
      /* no idle animation */
    },
    machineGun: (tower, dt) => tower.idleAnimationMachineGun(dt),
    sniper: (tower, dt) => tower.idleAnimationSniper(dt),
    shotgun: (tower, dt) => tower.idleAnimationShotgun(dt),
    flame: (tower, dt) => tower.idleAnimationFlame(dt),
    tesla: (tower, dt) => tower.idleAnimationTesla(dt),
    grenade: (tower, dt) => tower.idleAnimationGrenade(dt),
    sludge: (tower, dt) => tower.idleAnimationSludge(dt),
  };

  constructor(type: string, x: number, y: number) {
    super();
    const runtime = getTowerRuntime();
    this.type = type;
    this.lastShotTime = Number.NEGATIVE_INFINITY;
    this.rangeVisualizer = runtime.rangeVisualizer;
    this.eventBus = runtime.eventBus;
    this.towerManager = runtime.towerManager;

    // Set the container position
    this.position.set(x, y);

    // Add transform component
    const transform = new TransformComponent(x, y);
    this.addComponent(transform);

    // Soft ground shadow that follows the scene light. Drawn first so it sits under the tower
    // body and gives the sprite weight against the terrain.
    this.shadow = new Graphics();
    drawTowerShadow(this.shadow, lightingManager);
    this.addChild(this.shadow);
    this.unsubscribeLight = lightingManager.subscribe(() =>
      drawTowerShadow(this.shadow, lightingManager)
    );

    // Soft idle light (Tesla pulse, Flame flicker, Sludge glow) under the body
    this.ambientGlow = this.createAmbientGlow();
    if (this.ambientGlow) {
      this.addChild(this.ambientGlow);
    }

    this.environmentGlow = this.createEnvironmentGlow();
    this.addChild(this.environmentGlow);

    // Faint coloured flash around the base while firing (hidden until the first shot)
    this.shotGlow = this.createShotGlow();
    this.addChild(this.shotGlow);

    // Create visual representation
    this.visual = new Graphics();
    this.addChild(this.visual);

    // Pseudo-3D bevel shading (null when lighting is off or unsupported)
    const lightingFilter = getTowerLightingFilter();
    if (lightingFilter) {
      this.visual.filters = [lightingFilter];
    }

    // Create barrel as separate container for rotation (holds graphics + effects)
    this.barrel = new Container();
    this.addChild(this.barrel);

    // Initial render
    this.updateVisual();

    // Initialize tower stats
    this.initializeStats();

    // Initialize machine gun effects if this is a machine gun tower
    if (this.type === GameConfig.TOWER_TYPES.MACHINE_GUN) {
      this.barrelHeatGlow = new BarrelHeatGlow(this.barrel);
    }
  }

  /** White discs (so tint colours them) with additive blending; hidden until a light reaches the tower. */
  private createEnvironmentGlow(): Graphics {
    const { GLOW_RADIUS } = LIGHTING.ENVIRONMENT;
    const glow = new Graphics();
    glow.circle(0, 0, GLOW_RADIUS).fill({ color: 0xffffff, alpha: 0.45 });
    glow.circle(0, 0, GLOW_RADIUS * 0.62).fill({ color: 0xffffff, alpha: 0.4 });
    glow.circle(0, 0, GLOW_RADIUS * 0.3).fill({ color: 0xffffff, alpha: 0.35 });
    glow.blendMode = 'add';
    glow.visible = false;
    return glow;
  }

  private updateEnvironmentGlow(): void {
    if (!lightingManager.hasPointLights()) {
      if (this.environmentGlow.visible) {
        this.environmentGlow.visible = false;
      }
      return;
    }
    const sample = lightingManager.sampleEnvironment(this.position.x, this.position.y);
    if (sample.strength < 0.01) {
      this.environmentGlow.visible = false;
      return;
    }
    const { GLOW_ALPHA, GLOW_OFFSET } = LIGHTING.ENVIRONMENT;
    this.environmentGlow.visible = true;
    this.environmentGlow.tint = sample.color;
    this.environmentGlow.alpha = sample.strength * GLOW_ALPHA;
    // Shift toward the source so the light reads as coming from that side
    this.environmentGlow.position.set(sample.dirX * GLOW_OFFSET, sample.dirY * GLOW_OFFSET + 6);
  }

  /** Soft stacked discs in the tower's light colour; alpha is animated in updateAmbientGlow. */
  private createAmbientGlow(): Graphics | null {
    const config = LIGHTING.AMBIENT_GLOW.TYPES[this.type];
    if (!config) {
      return null;
    }
    const { RADIUS, CENTER_Y } = LIGHTING.AMBIENT_GLOW;
    const glow = new Graphics();
    glow.circle(0, CENTER_Y, RADIUS).fill({ color: config.color, alpha: 0.4 });
    glow.circle(0, CENTER_Y, RADIUS * 0.66).fill({ color: config.color, alpha: 0.35 });
    glow.circle(0, CENTER_Y, RADIUS * 0.33).fill({ color: config.color, alpha: 0.3 });
    glow.alpha = config.minAlpha;
    return glow;
  }

  private updateAmbientGlow(deltaTime: number): void {
    const config = LIGHTING.AMBIENT_GLOW.TYPES[this.type];
    if (!this.ambientGlow || !config) {
      return;
    }
    this.ambientTimeSec += deltaTime / 1000;
    this.ambientGlow.alpha = ambientGlowAlpha(this.ambientTimeSec, config);
  }

  /** Three soft stacked discs tinted for the tower type; alpha is driven in updateShotGlow. */
  private createShotGlow(): Graphics {
    const { COLORS, DEFAULT_COLOR, RADIUS, CENTER_Y } = LIGHTING.SHOT_GLOW;
    const color = COLORS[this.type] ?? DEFAULT_COLOR;
    const glow = new Graphics();
    glow.circle(0, CENTER_Y, RADIUS).fill({ color, alpha: 0.4 });
    glow.circle(0, CENTER_Y, RADIUS * 0.66).fill({ color, alpha: 0.35 });
    glow.circle(0, CENTER_Y, RADIUS * 0.33).fill({ color, alpha: 0.3 });
    glow.alpha = 0;
    glow.visible = false;
    return glow;
  }

  private updateShotGlow(deltaTime: number): void {
    if (this.shotGlowAgeMs === Number.POSITIVE_INFINITY) {
      return;
    }
    this.shotGlowAgeMs += deltaTime;
    if (this.shotGlowAgeMs >= MUZZLE_FLASH_MS) {
      this.renderer.hideFlash(this.barrel);
    }
    const { PEAK_ALPHA, DURATION_MS } = LIGHTING.SHOT_GLOW;
    const alpha = shotGlowAlpha(this.shotGlowAgeMs, PEAK_ALPHA, DURATION_MS);
    this.shotGlow.alpha = alpha;
    this.shotGlow.visible = alpha > 0;
    if (alpha === 0) {
      this.shotGlowAgeMs = Number.POSITIVE_INFINITY;
    }
  }

  /** Level stats from the TowerManager (so debug multipliers apply), then the specialty on top. */
  private recalculateStats(): void {
    const stats = applySpecialty(
      {
        damage: this.towerManager.calculateTowerDamage(this.type, this.upgradeLevel),
        range: this.towerManager.calculateTowerRange(this.type, this.upgradeLevel),
        fireRate: this.towerManager.calculateTowerFireRate(this.type, this.upgradeLevel),
      },
      this.specialty
    );
    this.damage = stats.damage;
    this.range = stats.range;
    this.fireRate = stats.fireRate;
  }

  private initializeStats(): void {
    this.recalculateStats();

    // Add health component for tower durability - use centralized config
    const stats = getTowerStats(this.type);
    const towerHealth = stats?.health ?? 100;
    const healthComponent = new HealthComponent(towerHealth);
    this.addComponent(healthComponent);
  }

  public override update(deltaTime: number): void {
    super.update(deltaTime);
    this.gameClock += deltaTime;
    this.lastStepMs = deltaTime;
    if (this.jammedMs > 0) {
      this.jammedMs -= deltaTime;
      if (this.jammedMs <= 0 && this.jamSign) {
        this.jamSign.visible = false;
      }
    }

    // Update idle animation
    this.updateIdleAnimation(deltaTime);

    this.updateShotGlow(deltaTime);
    this.updateRecoil(deltaTime);
    this.updateAmbientGlow(deltaTime);
    this.updateEnvironmentGlow();

    // Update barrel heat glow for machine gun
    if (this.barrelHeatGlow) {
      this.barrelHeatGlow.update(deltaTime);
    }

    // Update laser sight for sniper (level 3+)
    if (this.laserSight && this.currentTarget) {
      this.laserSight.update(deltaTime);
    }
  }

  private updateIdleAnimation(deltaTime: number): void {
    this.idleTime += deltaTime;

    // Check if tower has been idle for more than 2 seconds
    const timeSinceLastShot = this.gameClock - this.lastShootTime;
    const isIdle = timeSinceLastShot > 2000;

    if (!isIdle) {
      // Reset idle animation when shooting
      this.idleScanAngle = 0;
      return;
    }

    // Use config-based idle animation lookup to eliminate switch statement
    const stats = getTowerStats(this.type);
    const animationType = stats?.idleAnimation ?? 'none';
    this.executeIdleAnimation(animationType, deltaTime);
  }

  private executeIdleAnimation(type: IdleAnimationType, deltaTime: number): void {
    // Use static handler map for O(1) lookup without allocation
    Tower.idleAnimationHandlers[type]?.(this, deltaTime);
  }

  // Grenade: Subtle loading animation
  private idleAnimationGrenade(_deltaTime: number): void {
    // Subtle bob up and down
    const bobSpeed = 0.002;
    const bobAmount = 0.3;

    const bobOffset = Math.sin(this.idleTime * bobSpeed) * bobAmount;
    this.barrel.y = bobOffset;
  }

  // Machine Gun: Scans left and right slowly
  private idleAnimationMachineGun(deltaTime: number): void {
    const scanSpeed = 0.0005; // Slow scanning
    const maxScanAngle = 0.3; // About 17 degrees each way

    this.idleScanAngle += scanSpeed * deltaTime * this.idleScanDirection;

    // Reverse direction at limits
    if (this.idleScanAngle > maxScanAngle) {
      this.idleScanDirection = -1;
    } else if (this.idleScanAngle < -maxScanAngle) {
      this.idleScanDirection = 1;
    }

    // Apply scan rotation to barrel
    this.barrel.rotation = this.currentRotation + this.idleScanAngle;
  }

  // Sniper: Subtle breathing motion (up and down)
  private idleAnimationSniper(_deltaTime: number): void {
    const breathSpeed = 0.002;
    const breathAmount = 0.5; // pixels

    const breathOffset = Math.sin(this.idleTime * breathSpeed) * breathAmount;
    this.barrel.y = breathOffset;
  }

  // Shotgun: Occasional pump/check animation
  private idleAnimationShotgun(_deltaTime: number): void {
    // Every 5 seconds, do a quick check animation
    const checkInterval = 5000;
    const checkDuration = 300;

    const timeMod = this.idleTime % checkInterval;

    if (timeMod < checkDuration) {
      // Quick tilt animation
      const progress = timeMod / checkDuration;
      const tiltAmount = Math.sin(progress * Math.PI) * 0.1;
      this.barrel.rotation = this.currentRotation + tiltAmount;
    } else {
      this.barrel.rotation = this.currentRotation;
    }
  }

  // Flame: Subtle flickering/pilot light effect
  private idleAnimationFlame(_deltaTime: number): void {
    // Small random movements to simulate pilot light
    const flickerAmount = 0.3;

    const flicker = (Math.random() - 0.5) * flickerAmount;
    this.barrel.x = flicker;
    this.barrel.y = flicker * 0.5;
  }

  // Tesla: Capacitor charging glow (handled in visual, but add subtle rotation)
  private idleAnimationTesla(deltaTime: number): void {
    // Slow rotation back and forth
    const rotateSpeed = 0.0003;
    const maxRotation = 0.2;

    this.idleScanAngle += rotateSpeed * deltaTime * this.idleScanDirection;

    if (this.idleScanAngle > maxRotation) {
      this.idleScanDirection = -1;
    } else if (this.idleScanAngle < -maxRotation) {
      this.idleScanDirection = 1;
    }

    this.barrel.rotation = this.currentRotation + this.idleScanAngle;
  }

  // Sludge: Bubbling/dripping animation
  private idleAnimationSludge(_deltaTime: number): void {
    // Subtle drip animation
    const dripSpeed = 0.003;
    const dripAmount = 0.5;

    const dripOffset = Math.sin(this.idleTime * dripSpeed) * dripAmount;
    this.barrel.y = dripOffset;

    // Add slight wobble to simulate liquid sloshing
    const wobbleAmount = 0.05;
    const wobble = Math.sin(this.idleTime * dripSpeed * 1.5) * wobbleAmount;
    this.barrel.rotation = this.currentRotation + wobble;
  }

  /** Game time in ms for this tower (scaled by game speed, frozen while paused). */
  public getGameClock(): number {
    return this.gameClock;
  }

  // Check if tower can shoot (based on fire rate)
  public canShoot(currentTime: number = this.gameClock): boolean {
    const timeSinceLastShot = currentTime - this.lastShotTime;
    return timeSinceLastShot >= this.shotGapMs();
  }

  private shotGapMs(): number {
    return 1000 / (this.fireRate * (1 + this.boost));
  }

  public getBoost(): number {
    return this.boost;
  }

  /** Light from a Floodlight beside it: faster shots and a little lamp on its shoulder. */
  public setBoost(boost: number, lit = boost > 0): void {
    if (boost === this.boost && lit === (this.boostBadge?.visible ?? false)) {
      return;
    }
    this.boost = boost;
    if (!lit && !this.boostBadge) {
      return;
    }
    if (!this.boostBadge) {
      const badge = new Graphics();
      for (const y of [3, -3]) {
        badge.poly([-6, y + 3, 0, y - 3, 6, y + 3, 6, y + 6, 0, y, -6, y + 6]);
      }
      badge.fill(0xffe28a).stroke({ width: 1, color: 0x1a1a1a });
      badge.position.set(27, 10);
      this.addChild(badge);
      this.boostBadge = badge;
    }
    this.boostBadge.visible = lit;
  }

  // Shoot at a target
  public shoot(): void {
    this.lastShotTime = nextLastShotTime(
      this.lastShotTime,
      this.shotGapMs(),
      this.gameClock,
      this.lastStepMs
    );
    this.lastShootTime = this.gameClock; // Track for idle animation

    // Reset idle animation state
    this.idleScanAngle = 0;
    this.barrel.x = 0;
    this.barrel.y = 0;

    // Add heat to machine gun barrel
    if (this.barrelHeatGlow) {
      this.barrelHeatGlow.addHeat();
    }

    // Shooting logic is handled by showShootingEffect()
  }

  // Show shooting visual effects
  public showShootingEffect(): void {
    this.renderer.renderShootingEffect(this.barrel, this.type, this.upgradeLevel);
    this.shotGlowAgeMs = 0;
    this.recoil = RECOIL[this.type]?.kick ?? 0;
    this.bodyPunch = BODY_PUNCH[this.type] ?? 0;
    this.applyRecoil();
  }

  /** Ease the kick and the body squash back to rest (game time, so it pauses with the game). */
  private updateRecoil(deltaTime: number): void {
    if (this.recoil === 0 && this.bodyPunch === 0) {
      return;
    }
    const dt = deltaTime / 1000;
    const settle = RECOIL[this.type]?.settle ?? 15;
    this.recoil *= Math.exp(-settle * dt);
    this.bodyPunch *= Math.exp(-14 * dt);
    if (this.recoil < 0.05) {
      this.recoil = 0;
    }
    if (this.bodyPunch < 0.002) {
      this.bodyPunch = 0;
    }
    this.applyRecoil();
  }

  /**
   * Push the barrel back along its own axis (its local forward is +Y, so backwards in the tower's
   * space is (sin r, -cos r)) and squash the body. Runs after anything that resets the barrel.
   */
  private applyRecoil(): void {
    if (this.recoil > 0) {
      const r = this.barrel.rotation;
      this.barrel.x = Math.sin(r) * this.recoil;
      this.barrel.y = -Math.cos(r) * this.recoil;
    } else if (this.gameClock - this.lastShootTime < 2000) {
      // Settled while still in combat: idle animations aren't running, so rest at the pivot
      this.barrel.x = 0;
      this.barrel.y = 0;
    }
    this.visual.scale.set(1 + this.bodyPunch * 0.6, 1 - this.bodyPunch);
  }

  // Show tower range visualization
  public showRange(container: Container): void {
    const transform = this.getComponent<TransformComponent>('Transform');
    if (transform) {
      const pos = transform.position;
      this.rangeVisualizer.showRange(container, pos.x, pos.y, this.range, this.innerRing());
    }
  }

  /** A second ring inside the reach (a Floodlight's boost), or 0 for none. */
  protected innerRing(): number {
    return 0;
  }

  // Hide tower range visualization
  public hideRange(): void {
    this.rangeVisualizer.hideRange();
  }

  /** What the player paid to build it (sell value follows this). */
  public getPricePaid(): number {
    return this.pricePaid;
  }

  public setPricePaid(price: number): void {
    this.pricePaid = price;
  }

  /**
   * Get the tower type
   * @returns The tower type
   */
  public getType(): string {
    return this.type;
  }

  /**
   * Get the current upgrade level
   * @returns The current upgrade level
   */
  public getUpgradeLevel(): number {
    return this.upgradeLevel;
  }

  /**
   * Get the maximum upgrade level
   * @returns The maximum upgrade level
   */
  public getMaxUpgradeLevel(): number {
    return this.maxUpgradeLevel;
  }

  /**
   * Base upgrade cost constant stored on the tower (legacy; prefer EconomyState.getUpgradeCost).
   */
  public getUpgradeCost(): number {
    return this.upgradeCost;
  }

  /**
   * Check if the tower can be upgraded
   * @returns True if the tower can be upgraded, false otherwise
   */
  public canUpgrade(): boolean {
    return this.upgradeLevel < this.maxUpgradeLevel;
  }

  /**
   * Upgrade the tower
   */
  /** True when the next upgrade is the one that picks an upgrade path. */
  public needsSpecialtyChoice(): boolean {
    return (
      this.canUpgrade() &&
      this.specialty === null &&
      this.upgradeLevel + 1 >= SPECIALTY_LEVEL &&
      getSpecialties(this.type) !== null
    );
  }

  public getSpecialty(): TowerSpecialty | null {
    return this.specialty;
  }

  /**
   * Upgrade one level. The upgrade into SPECIALTY_LEVEL also picks the upgrade path; callers
   * that don't choose (debug tools, AI) get the first path.
   */
  public upgrade(specialtyId?: string): void {
    if (this.canUpgrade()) {
      if (this.needsSpecialtyChoice()) {
        this.specialty =
          findSpecialty(this.type, specialtyId ?? null) ?? getSpecialties(this.type)?.[0] ?? null;
        this.updateSpecialtyBadge();
      }
      this.upgradeLevel++;
      this.applyUpgradeEffects();
      this.playPop('upgrade');
    }
  }

  /**
   * Apply effects of an upgrade
   */
  private applyUpgradeEffects(): void {
    this.recalculateStats();

    // When upgrading, also increase health
    const healthComponent = this.getComponent<HealthComponent>('Health');
    if (healthComponent) {
      // +20% max health per level over the tower type's base health
      const baseHealth = getTowerStats(this.type)?.health ?? 100;
      const newMaxHealth = Math.floor(baseHealth * 1.2 ** (this.upgradeLevel - 1));
      // Heal to full when upgraded
      healthComponent.setMaxHealth(newMaxHealth);
      healthComponent.heal(newMaxHealth); // This will set current health to max
    }

    // Update visual to show upgrade
    this.updateVisual();
    this.updateDamageLook();
  }

  // Apply damage to the tower
  public takeDamage(damage: number): number {
    if (DebugConstants.ENABLED && DebugConstants.INVINCIBLE_TOWERS) {
      return 0;
    }

    const healthComponent = this.getComponent<HealthComponent>('Health');
    if (healthComponent) {
      const actualDamage = healthComponent.takeDamage(damage);

      this.updateDamageLook();

      // Emit TOWER_DAMAGED event for CombatRenderer to handle visuals
      this.eventBus.emit(GameEvents.TOWER_DAMAGED, {
        tower: this,
        damage: actualDamage,
      });

      return actualDamage;
    }
    return 0;
  }

  /** Health the tower is missing (0 when unhurt). */
  public getMissingHealth(): number {
    return Math.max(0, this.getMaxHealth() - this.getHealth());
  }

  /** A tower knocked to 0 health by a smash: it stops firing until repaired. */
  public isWrecked(): boolean {
    return !this.isAlive();
  }

  /** Hold fire for a while, with a stop sign over the tower. */
  public jam(durationMs: number): void {
    this.jammedMs = Math.max(this.jammedMs, durationMs);
    if (!this.jamSign) {
      const sign = new Graphics();
      const points = Array.from({ length: 8 }, (_, i) => Math.PI / 8 + (i * Math.PI) / 4).flatMap(
        a => [Math.cos(a) * 11, Math.sin(a) * 11]
      );
      sign.poly(points).fill(0xd8301f).stroke({ width: 2, color: 0xf6f2e6 });
      sign.rect(-6, -1.8, 12, 3.6).fill(0xf6f2e6);
      sign.position.set(0, -34);
      this.addChild(sign);
      this.jamSign = sign;
    }
    this.jamSign.visible = true;
  }

  public isJammed(): boolean {
    return this.jammedMs > 0;
  }

  /** Back to full health (the player pays for this through EconomyState.repairTower). */
  public repair(): void {
    const healthComponent = this.getComponent<HealthComponent>('Health');
    if (healthComponent) {
      healthComponent.heal(healthComponent.getMaxHealth());
      this.updateDamageLook();
    }
  }

  /** Health bar while hurt; a wrecked tower is dimmed and greyed. */
  private updateDamageLook(): void {
    const max = this.getMaxHealth();
    const ratio = max > 0 ? this.getHealth() / max : 1;
    if (ratio >= 1) {
      if (this.healthBar) {
        this.healthBar.visible = false;
      }
    } else {
      if (!this.healthBar) {
        this.healthBar = new Graphics();
        this.healthBar.position.set(0, -32);
        this.addChild(this.healthBar);
      }
      const width = 28;
      const color = ratio > 0.5 ? 0x66dd44 : ratio > 0.25 ? 0xffcc00 : 0xff3333;
      this.healthBar.clear();
      this.healthBar.rect(-width / 2 - 1, -1, width + 2, 5).fill({ color: 0x111111, alpha: 0.85 });
      if (ratio > 0) {
        this.healthBar.rect(-width / 2, 0, width * ratio, 3).fill(color);
      }
      this.healthBar.visible = true;
    }

    const wrecked = ratio <= 0;
    if (wrecked !== this.wreckedLook) {
      this.wreckedLook = wrecked;
      this.visual.alpha = wrecked ? 0.45 : 1;
      this.barrel.alpha = wrecked ? 0.45 : 1;
      this.visual.tint = wrecked ? 0x777777 : 0xffffff;
      this.barrel.tint = wrecked ? 0x777777 : 0xffffff;
    }
  }

  // Check if tower is still alive
  public isAlive(): boolean {
    const healthComponent = this.getComponent<HealthComponent>('Health');
    return healthComponent ? healthComponent.isAlive() : false;
  }

  // Get current health
  public getHealth(): number {
    const healthComponent = this.getComponent<HealthComponent>('Health');
    return healthComponent ? healthComponent.getHealth() : 0;
  }

  // Get maximum health
  public getMaxHealth(): number {
    const healthComponent = this.getComponent<HealthComponent>('Health');
    return healthComponent ? healthComponent.getMaxHealth() : 0;
  }

  // Get health percentage
  public getHealthPercentage(): number {
    const healthComponent = this.getComponent<HealthComponent>('Health');
    return healthComponent ? healthComponent.getHealthPercentage() : 0;
  }

  // Update visual based on tower type
  public updateVisual(): void {
    this.visual.clear();
    this.renderer.render(this.visual, this.barrel, this.type, this.upgradeLevel);
  }

  // Rotate tower to face target
  public rotateTowards(targetX: number, targetY: number): void {
    const dx = targetX - this.position.x;
    const dy = targetY - this.position.y;
    // Guns now point down (positive Y), so subtract 90 degrees instead of adding
    const angle = Math.atan2(dy, dx) - Math.PI / 2;

    this.currentRotation = angle;
    this.barrel.rotation = angle;

    // Reset idle animation offsets when actively targeting
    this.idleScanAngle = 0;
    this.barrel.x = 0;
    this.barrel.y = 0;
    if (this.recoil > 0) {
      this.applyRecoil();
    }
  }

  /** Where shots leave the drawn muzzle (the barrel's local forward is +Y). */
  public getProjectileSpawnPosition(): { x: number; y: number } {
    const angle = this.currentRotation + Math.PI / 2;
    const reach = muzzleDistance(this.type, this.upgradeLevel);
    return {
      x: this.position.x + Math.cos(angle) * reach,
      y: this.position.y + Math.sin(angle) * reach,
    };
  }

  public getTargetMode(): TargetMode {
    return this.targetMode;
  }

  public setTargetMode(mode: TargetMode): void {
    this.targetMode = mode;
    this.updateAimBadge();
  }

  /** Step to the next aiming rule (closest, first, strongest) and return it. */
  public cycleTargetMode(): TargetMode {
    const i = TARGET_MODES.indexOf(this.targetMode);
    this.setTargetMode(TARGET_MODES[(i + 1) % TARGET_MODES.length]);
    PlayerPrefs.setAim(this.targetMode);
    return this.targetMode;
  }

  /** Diamond on the tower's left shoulder in the path's colour, so specialised towers stand out. */
  private updateSpecialtyBadge(): void {
    if (!this.specialty) {
      if (this.specialtyBadge) {
        this.specialtyBadge.visible = false;
      }
      return;
    }
    if (!this.specialtyBadge) {
      this.specialtyBadge = new Graphics();
      this.specialtyBadge.position.set(-25, 28);
      this.addChild(this.specialtyBadge);
    }
    this.specialtyBadge.clear();
    this.specialtyBadge
      .poly([0, -6, 5, 0, 0, 6, -5, 0])
      .fill(this.specialty.color)
      .stroke({ width: 1, color: 0x1a1a1a });
    this.specialtyBadge.visible = true;
  }

  /**
   * A small tag under the tower when it isn't on the default aim (F = first along the path,
   * S = strongest), so the board shows which towers were set without clicking each one.
   */
  private updateAimBadge(): void {
    if (this.targetMode === 'closest') {
      if (this.aimBadge) {
        this.aimBadge.visible = false;
      }
      return;
    }
    if (!this.aimBadge) {
      const badge = new Container();
      const bg = new Graphics();
      bg.roundRect(-6, -6, 12, 12, 3).fill({ color: 0x1a1a1a, alpha: 0.85 });
      bg.stroke({ width: 1, color: UI_COLORS.ACCENT, alpha: 0.9 });
      const label = new Text({
        text: '',
        style: {
          fontSize: 11,
          fill: UI_COLORS.ACCENT,
          fontFamily: UI_FONTS.BODY,
          fontWeight: '700',
        },
      });
      label.anchor?.set(0.5);
      badge.addChild(bg, label);
      badge.position.set(27, 28);
      this.addChild(badge);
      this.aimBadge = badge;
      this.aimBadgeLabel = label;
    }
    this.aimBadge.visible = true;
    if (this.aimBadgeLabel) {
      this.aimBadgeLabel.text = this.targetMode === 'first' ? 'F' : 'S';
    }
  }

  // Get projectile type for this tower - use config to eliminate switch
  public getProjectileType(): string {
    const stats = getTowerStats(this.type);
    return stats?.projectileType ?? 'bullet';
  }

  // Getters
  public getDamage(): number {
    return this.damage;
  }

  public getRange(): number {
    return this.range;
  }

  public getFireRate(): number {
    return this.fireRate;
  }

  /**
   * A quick squash-and-settle when the tower is built ('place': drops in with a dust ring) or
   * upgraded ('upgrade': swells with a gold ring). Runs on wall-clock time so it shows while paused.
   */
  public playPop(kind: 'place' | 'upgrade'): void {
    this.stopPop();
    const durationMs = kind === 'place' ? 380 : 420;
    const color = kind === 'place' ? 0xb8a58a : 0xffd54a;
    const ring = new Graphics();
    ring.circle(0, 8, 18).stroke({ width: kind === 'place' ? 4 : 3, color, alpha: 0.9 });
    this.addChildAt(ring, 0);
    this.popRing = ring;

    const start = Date.now();
    const step = (): void => {
      const t = Math.min(1, (Date.now() - start) / durationMs);
      const s = popScale(kind, t);
      this.scale.set(s.x, s.y);
      ring.scale.set(0.6 + t * 1.3);
      ring.alpha = (1 - t) * (1 - t);
      if (t >= 1) {
        this.stopPop();
      }
    };
    step();
    this.popInterval = EffectCleanupManager.registerInterval(setInterval(step, 16));
  }

  private stopPop(): void {
    if (this.popInterval) {
      EffectCleanupManager.clearInterval(this.popInterval);
      this.popInterval = undefined;
    }
    if (this.popRing) {
      if (!this.popRing.destroyed) {
        this.removeChild(this.popRing);
        this.popRing.destroy();
      }
      this.popRing = null;
    }
    if (!this.destroyed) {
      this.scale.set(1, 1);
    }
  }

  // Show selection visual effects
  public showSelectionEffect(): void {
    // Clean up any existing selection effect first
    this.hideSelectionEffect();

    // Create a highlight effect around the tower
    const highlight = new Graphics();
    highlight.ellipse(0, 6, 31, 27).fill({ color: UI_COLORS.ACCENT, alpha: 0.22 });
    highlight.stroke({ width: 2.5, color: UI_COLORS.ACCENT });

    // Add highlight as a child but behind the main visual
    this.addChildAt(highlight, 0);

    // Store reference to remove later
    this.selectionHighlight = highlight;

    // Pulsing animation effect
    let scale = 1;
    let growing = true;
    const pulse = () => {
      // Check if highlight still exists before animating
      if (!highlight || highlight.destroyed) {
        if (this.pulseInterval) {
          clearInterval(this.pulseInterval);
          this.pulseInterval = undefined;
        }
        return;
      }

      if (growing) {
        scale += 0.05;
        if (scale >= 1.2) {
          growing = false;
        }
      } else {
        scale -= 0.05;
        if (scale <= 1) {
          growing = true;
        }
      }
      highlight.scale.set(scale);
    };

    // Store interval ID to clear later (tracked to prevent memory leaks)
    this.pulseInterval = EffectCleanupManager.registerInterval(setInterval(pulse, 50));
  }

  // Hide selection visual effects
  public hideSelectionEffect(): void {
    // Clear pulse animation first (tracked to prevent memory leaks)
    if (this.pulseInterval) {
      EffectCleanupManager.clearInterval(this.pulseInterval);
      this.pulseInterval = undefined;
    }

    // Remove highlight if it exists
    if (this.selectionHighlight) {
      const highlight = this.selectionHighlight;
      if (highlight && !highlight.destroyed && highlight.parent) {
        this.removeChild(highlight);
        highlight.destroy();
      }
      this.selectionHighlight = undefined;
    }
  }

  /** Set the container for tower-local effects (e.g. sniper laser sight). */
  public setEffectContainer(container: Container): void {
    this.effectContainer = container;
  }

  /**
   * Spawn bullet trail and impact flash (Sniper)
   * Emits SNIPER_HIT event for CombatRenderer to handle visuals
   */
  public spawnSniperHitEffects(targetX: number, targetY: number, isHeadshot = false): void {
    const { x: startX, y: startY } = this.getProjectileSpawnPosition();

    // Emit event for CombatRenderer to handle visuals (enables headless simulation)
    this.eventBus.emit(GameEvents.SNIPER_HIT, {
      tower: this,
      startX,
      startY,
      targetX,
      targetY,
      isHeadshot,
      upgradeLevel: this.upgradeLevel,
      barrelRotation: this.barrel.rotation,
    });
  }

  /**
   * Enable/disable laser sight (Sniper, level 3+)
   */
  public setLaserSightEnabled(enabled: boolean): void {
    if (this.type !== GameConfig.TOWER_TYPES.SNIPER || this.upgradeLevel < 3) {
      return;
    }

    if (enabled && !this.laserSight && this.currentTarget) {
      import('../renderers/effects/LaserSight')
        .then(({ LaserSight }) => {
          if (!this.effectContainer || !this.currentTarget) {
            return;
          }

          const { x: startX, y: startY } = this.getProjectileSpawnPosition();

          this.laserSight = new LaserSight(
            startX,
            startY,
            this.currentTarget.x,
            this.currentTarget.y
          );
          this.effectContainer.addChild(this.laserSight);
        })
        .catch(() => {
          // Silently fail
        });
    } else if (!enabled && this.laserSight) {
      if (this.effectContainer && this.laserSight.parent) {
        this.effectContainer.removeChild(this.laserSight);
      }
      this.laserSight.destroy();
      this.laserSight = null;
    }
  }

  /**
   * Update target for laser sight
   */
  public setTarget(targetX: number, targetY: number): void {
    this.currentTarget = { x: targetX, y: targetY };

    if (this.laserSight && this.type === GameConfig.TOWER_TYPES.SNIPER) {
      const { x: startX, y: startY } = this.getProjectileSpawnPosition();

      this.laserSight.updatePosition(startX, startY, targetX, targetY);
    }
  }

  /**
   * Clean up effects when tower is destroyed
   */
  public override destroy(): void {
    this.unsubscribeLight?.();
    this.unsubscribeLight = null;

    this.stopPop();

    // CRITICAL: Clear pulse interval to prevent memory leak
    if (this.pulseInterval) {
      clearInterval(this.pulseInterval);
      this.pulseInterval = undefined;
    }

    // Clean up barrel heat glow
    if (this.barrelHeatGlow) {
      this.barrelHeatGlow.destroy();
      this.barrelHeatGlow = null;
    }

    // Clean up laser sight
    if (this.laserSight) {
      if (this.laserSight.parent) {
        this.laserSight.parent.removeChild(this.laserSight);
      }
      this.laserSight.destroy();
      this.laserSight = null;
    }

    // Note: Shell casings and muzzle flashes are managed by EffectManager
    // and will be cleaned up automatically

    // Call parent destroy which will destroy visual and barrel Graphics
    super.destroy();
  }
}
