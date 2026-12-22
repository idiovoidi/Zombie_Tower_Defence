import { BalanceConstants } from '../config/balanceConstants';
import { CLOAK } from '../config/combos';
import { boostAt, FLOODLIGHT } from '../config/floodlight';
import { dealTowerDamage } from '../objects/dealDamage';
import type { Tower } from '../objects/Tower';
import { FloodlightTower } from '../objects/towers/FloodlightTower';
import type { Zombie } from '../objects/Zombie';
import type { ZombieSpatialQuery } from '../types/zombieSpatialQuery';
import { EventBus, GameEvents } from '../utils/EventBus';
import { OptimizationValidator } from '../utils/OptimizationValidator';
import { SpatialGrid } from '../utils/SpatialGrid';
import type { ProjectileManager } from './ProjectileManager';

/** Upper bound on shots one tower fires in a single update (long frames at high speed). */
const MAX_SHOTS_PER_UPDATE = 6;

/** Alive, on the field and, for a hidden Stalker, close enough to be spotted. */
function canAimAt(zombie: Zombie, x: number, y: number): boolean {
  if (zombie.parent === null || zombie.getIsDying()) {
    return false;
  }
  if (!zombie.isCloaked()) {
    return true;
  }
  const dx = zombie.position.x - x;
  const dy = zombie.position.y - y;
  return dx * dx + dy * dy <= CLOAK.SPOT_RANGE ** 2;
}

export class TowerCombatManager implements ZombieSpatialQuery {
  private towers: Tower[] = [];
  private zombies: Zombie[] = [];
  private projectileManager: ProjectileManager | null = null;
  /** Extra fire rate for every tower (a daily twist). */
  private rapid = 0;
  private zombieGrid: SpatialGrid<Zombie & { [key: string]: unknown }>;
  private eventBus: EventBus;

  constructor(worldWidth = 1024, worldHeight = 768, eventBus: EventBus = EventBus.getInstance()) {
    this.zombieGrid = new SpatialGrid<Zombie & { [key: string]: unknown }>(
      worldWidth,
      worldHeight,
      128
    );
    this.eventBus = eventBus;
  }

  /** Resize spatial grid when loading a map with different dimensions. */
  public setWorldSize(worldWidth: number, worldHeight: number): void {
    this.zombieGrid = new SpatialGrid<Zombie & { [key: string]: unknown }>(
      worldWidth,
      worldHeight,
      128
    );
    this.rebuildZombieGrid();
  }

  public setProjectileManager(projectileManager: ProjectileManager): void {
    this.projectileManager = projectileManager;
  }

  public setTowers(towers: Tower[]): void {
    this.towers = towers;
  }

  public setZombies(zombies: Zombie[]): void {
    this.zombies = zombies;
    // Rebuild whenever the zombie array is dirtied — heuristic skips left the grid stale
    this.rebuildZombieGrid();

    if (this.projectileManager) {
      this.projectileManager.setZombies(zombies);
    }
  }

  private rebuildZombieGrid(): void {
    this.zombieGrid.clear();
    for (const zombie of this.zombies) {
      if (zombie.parent && !zombie.getIsDying()) {
        this.zombieGrid.insert(zombie as Zombie & { [key: string]: unknown });
      }
    }
  }

  public queryZombiesInRadius(x: number, y: number, radius: number): Zombie[] {
    const radiusSq = radius * radius;
    const results: Zombie[] = [];
    for (const zombie of this.zombieGrid.queryRange(x, y, radius)) {
      if (!zombie.parent || zombie.getIsDying()) {
        continue;
      }
      const dx = zombie.position.x - x;
      const dy = zombie.position.y - y;
      if (dx * dx + dy * dy <= radiusSq) {
        results.push(zombie);
      }
    }
    return results;
  }

  public queryZombiesInRadiusWithDistance(
    x: number,
    y: number,
    radius: number
  ): Array<{ zombie: Zombie; distance: number }> {
    const radiusSq = radius * radius;
    const results: Array<{ zombie: Zombie; distance: number }> = [];
    for (const zombie of this.zombieGrid.queryRange(x, y, radius)) {
      if (!zombie.parent || zombie.getIsDying()) {
        continue;
      }
      const dx = zombie.position.x - x;
      const dy = zombie.position.y - y;
      const distSq = dx * dx + dy * dy;
      if (distSq <= radiusSq) {
        results.push({ zombie, distance: Math.sqrt(distSq) });
      }
    }
    return results;
  }

  public queryFirstZombieInRadius(x: number, y: number, radius: number): Zombie | null {
    return this.zombieGrid.queryFirst(
      x,
      y,
      radius,
      z => !!(z.parent && !z.getIsDying())
    ) as Zombie | null;
  }

  public getTowers(): Tower[] {
    return this.towers;
  }

  /** Tower animation without any aiming or firing, for the break between waves. */
  public animateTowers(deltaTime: number): void {
    this.shareLight();
    for (const tower of this.towers) {
      tower.update(deltaTime);
      if (tower instanceof FloodlightTower) {
        tower.follow(null);
      }
    }
  }

  public update(deltaTime: number): void {
    // OPTIMIZATION: Use batch update for spatial grid (much faster than individual updates)
    // Filter active zombies once instead of checking in loop
    const activeZombies = this.zombies.filter(z => z.parent && !z.getIsDying());
    if (activeZombies.length > 0) {
      // Type assertion: Zombie satisfies SpatialEntity requirements
      this.zombieGrid.batchUpdate(activeZombies as (Zombie & { [key: string]: unknown })[]);
    }

    this.shareLight();
    for (const tower of this.towers) {
      // Update tower
      tower.update(deltaTime);
      if (tower instanceof FloodlightTower) {
        this.shineLight(tower, deltaTime);
        continue;
      }

      // Wrecked by a Tank or Boss: silent until the player repairs it. Jammed: for a moment
      if (tower.isWrecked() || tower.isJammed()) {
        continue;
      }

      // Find target using spatial grid (O(k) instead of O(n))
      const target = this.findTarget(tower);

      if (target) {
        // Rotate tower to face target
        tower.rotateTowards(target.position.x, target.position.y);

        this.fireVolley(tower, target);
      }
    }

    // Update projectiles
    if (this.projectileManager) {
      this.projectileManager.update(deltaTime);
    }
  }

  public setRapid(rapid: number): void {
    this.rapid = rapid;
  }

  /** Towers beside a working Floodlight fire faster. */
  private shareLight(): void {
    const lights = this.towers
      .filter(t => t instanceof FloodlightTower)
      .filter(t => !t.isWrecked() && !t.isJammed())
      .map(t => ({ x: t.x, y: t.y, stats: t.lightStats() }));
    for (const tower of this.towers) {
      if (!(tower instanceof FloodlightTower)) {
        const light = boostAt(tower, lights);
        tower.setBoost(this.rapid + light, light > 0);
      }
    }
  }

  /** A Floodlight lights everything in reach and follows whatever is nearest. */
  private shineLight(tower: FloodlightTower, deltaTime: number): void {
    if (tower.isWrecked() || tower.isJammed() || !tower.beat(deltaTime)) {
      return;
    }
    const { dazzle } = tower.lightStats();
    let nearest: Zombie | null = null;
    let best = Number.POSITIVE_INFINITY;
    for (const { zombie, distance } of this.queryZombiesInRadiusWithDistance(
      tower.x,
      tower.y,
      tower.getRange()
    )) {
      zombie.light(FLOODLIGHT.LIT_MS, dazzle);
      if (distance < best) {
        best = distance;
        nearest = zombie;
      }
    }
    tower.follow(nearest ? { x: nearest.position.x, y: nearest.position.y } : null);
  }

  private findTarget(tower: Tower): Zombie | null {
    const towerPos = tower.position;
    const range = tower.getRange();

    // Measure target finding performance if validation is enabled
    if (OptimizationValidator.isEnabled() && this.zombies.length > 0) {
      OptimizationValidator.measureTargetFinding(this.zombies, towerPos.x, towerPos.y, range, () =>
        this.zombieGrid.queryClosest(
          towerPos.x,
          towerPos.y,
          range,
          zombie => zombie.parent !== null && !zombie.getIsDying()
        )
      );
    }

    const mode = tower.getTargetMode();
    if (mode !== 'closest') {
      return this.findTargetByMode(towerPos.x, towerPos.y, range, mode);
    }

    // Use spatial grid to query only nearby zombies (O(k) instead of O(n))
    // This reduces from checking ALL zombies to only zombies in nearby grid cells
    const closest = this.zombieGrid.queryClosest(towerPos.x, towerPos.y, range, zombie =>
      canAimAt(zombie, towerPos.x, towerPos.y)
    );

    return closest;
  }

  /** Pick by the tower's rule: furthest along the path ("first") or most health left. */
  private findTargetByMode(
    x: number,
    y: number,
    range: number,
    mode: 'first' | 'strongest'
  ): Zombie | null {
    let best: Zombie | null = null;
    let bestScore = Number.NEGATIVE_INFINITY;
    for (const zombie of this.queryZombiesInRadius(x, y, range)) {
      if (!canAimAt(zombie, x, y)) {
        continue;
      }
      const score = mode === 'first' ? -zombie.getRemainingPathDistance() : zombie.getHealth();
      if (score > bestScore) {
        bestScore = score;
        best = zombie;
      }
    }
    return best;
  }

  private createTargetedProjectile(
    tower: Tower,
    spawnPos: { x: number; y: number },
    targetPos: { x: number; y: number },
    damage: number,
    speed: number,
    projectileType: string,
    target: Zombie | null,
    includeUpgradeLevel = false
  ) {
    if (!this.projectileManager) {
      return null;
    }

    const projectile = this.projectileManager.createProjectile(
      spawnPos.x,
      spawnPos.y,
      targetPos.x,
      targetPos.y,
      damage,
      speed,
      projectileType,
      target
    );
    projectile.setTowerType(tower.getType());
    if (includeUpgradeLevel) {
      projectile.setUpgradeLevel(tower.getUpgradeLevel());
    }
    return projectile;
  }

  /** Shoots as often as this update allows (a long update can cover several shots). */
  private fireVolley(tower: Tower, target: Zombie): void {
    let current: Zombie | null = target;
    for (let shots = 0; current && shots < MAX_SHOTS_PER_UPDATE; shots++) {
      if (!tower.canShoot(tower.getGameClock())) {
        return;
      }
      this.shootAtTarget(tower, current);
      if (current.parent === null || current.getIsDying()) {
        current = this.findTarget(tower);
      }
    }
  }

  private shootAtTarget(tower: Tower, target: Zombie): void {
    tower.shoot();
    tower.showShootingEffect();
    this.eventBus.emit(GameEvents.TOWER_FIRED, {
      type: tower.getType(),
      upgradeLevel: tower.getUpgradeLevel(),
      x: tower.position.x,
      y: tower.position.y,
    });
    this.applyTowerShootingVisuals(tower, target);

    if (!this.projectileManager) {
      return;
    }

    const spawnPos = tower.getProjectileSpawnPosition();
    this.fireProjectileForType(
      tower,
      target,
      spawnPos,
      tower.getDamage(),
      tower.getProjectileType()
    );
  }

  private applyTowerShootingVisuals(tower: Tower, target: Zombie): void {
    if (tower.getType() === 'Sniper' && tower.getUpgradeLevel() >= 3) {
      tower.setTarget(target.position.x, target.position.y);
      tower.setLaserSightEnabled(true);
    }

    if (tower.getType() === 'Sniper') {
      tower.spawnSniperHitEffects(target.position.x, target.position.y, false);
    }
  }

  private fireProjectileForType(
    tower: Tower,
    target: Zombie,
    spawnPos: { x: number; y: number },
    damage: number,
    projectileType: string
  ): void {
    if (projectileType === 'tesla') {
      this.createLightningArc(tower, spawnPos, target, damage);
      return;
    }

    if (projectileType === 'flame') {
      this.createTargetedProjectile(
        tower,
        spawnPos,
        target.position,
        damage,
        400,
        projectileType,
        target
      );
      return;
    }

    if (projectileType === 'grenade') {
      // Land at a random point inside the aim cone (circular scatter), unless a Floodlight shows
      // the crew exactly where to throw
      const impactPos = target.getMarks().lit
        ? { x: target.position.x, y: target.position.y }
        : this.getRandomConeImpact(spawnPos, target.position);
      this.createTargetedProjectile(
        tower,
        spawnPos,
        impactPos,
        damage,
        350,
        projectileType,
        null, // Damage comes only from the explosion at impact
        true
      );
      return;
    }

    if (projectileType === 'sludge') {
      this.createTargetedProjectile(
        tower,
        spawnPos,
        target.position,
        damage,
        300,
        projectileType,
        target,
        true
      );
      return;
    }

    if (projectileType === 'shotgun') {
      this.fireShotgunPellets(tower, target, spawnPos, damage);
      return;
    }

    const speed = projectileType === 'sniper' ? 1000 : 500;
    this.createTargetedProjectile(
      tower,
      spawnPos,
      target.position,
      damage,
      speed,
      projectileType,
      target
    );
  }

  /**
   * Pick a random impact point inside a circular scatter disk around the target,
   * constrained to the aim cone from the tower. Makes grenade blasts less consistent.
   */
  private getRandomConeImpact(
    spawnPos: { x: number; y: number },
    targetPos: { x: number; y: number }
  ): { x: number; y: number } {
    const dx = targetPos.x - spawnPos.x;
    const dy = targetPos.y - spawnPos.y;
    const distanceToTarget = Math.sqrt(dx * dx + dy * dy) || 1;
    const baseAngle = Math.atan2(dy, dx);

    // ~±25° cone; scatter disk grows with range but stays meaningful vs explosion radius
    const coneHalfAngle = 0.44;
    const scatterRadius = Math.min(60, Math.max(35, distanceToTarget * 0.35));

    // Uniform random point in a disk centered on the target
    const r = Math.sqrt(Math.random()) * scatterRadius;
    const theta = Math.random() * Math.PI * 2;
    let impactX = targetPos.x + Math.cos(theta) * r;
    let impactY = targetPos.y + Math.sin(theta) * r;

    // Pull impacts that land outside the cone back onto the cone edge
    const impactDx = impactX - spawnPos.x;
    const impactDy = impactY - spawnPos.y;
    const impactDist = Math.sqrt(impactDx * impactDx + impactDy * impactDy) || 1;
    let angleDiff = Math.atan2(impactDy, impactDx) - baseAngle;
    while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
    while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;

    if (Math.abs(angleDiff) > coneHalfAngle) {
      const clampedAngle = baseAngle + Math.sign(angleDiff) * coneHalfAngle;
      impactX = spawnPos.x + Math.cos(clampedAngle) * impactDist;
      impactY = spawnPos.y + Math.sin(clampedAngle) * impactDist;
    }

    return { x: impactX, y: impactY };
  }

  private fireShotgunPellets(
    tower: Tower,
    target: Zombie,
    spawnPos: { x: number; y: number },
    damage: number
  ): void {
    const baseAngle = Math.atan2(target.position.y - spawnPos.y, target.position.x - spawnPos.x);
    // Slug path fires fewer, heavier pellets; Scattergun more (same total damage per blast)
    const pelletCount = tower.getSpecialty()?.pellets ?? 7;
    const coneSpread = 0.6;
    const shotgunRange = tower.getRange();
    const damagePerPellet = damage / pelletCount;
    const upgradeLevel = tower.getUpgradeLevel();
    const baseKnockbackForce = 10 + (upgradeLevel - 1) * 2;
    const speed = 400;

    for (let i = 0; i < pelletCount; i++) {
      const offset = (i - (pelletCount - 1) / 2) * (coneSpread / (pelletCount - 1));
      const adjustedAngle = baseAngle + offset;
      const targetX = spawnPos.x + Math.cos(adjustedAngle) * shotgunRange;
      const targetY = spawnPos.y + Math.sin(adjustedAngle) * shotgunRange;

      const projectile = this.createTargetedProjectile(
        tower,
        spawnPos,
        { x: targetX, y: targetY },
        damagePerPellet,
        speed,
        'shotgun',
        null
      );

      if (projectile) {
        projectile.setKnockbackForce(baseKnockbackForce);
      }
    }
  }

  private createLightningArc(
    tower: Tower,
    spawnPos: { x: number; y: number },
    target: Zombie,
    damage: number
  ): void {
    // Calculate number of chain jumps based on upgrade level
    // Level 1: 1 target, Level 2: 2 targets, Level 3: 3 targets, etc.
    // Storm Coil adds jumps, Overcharge trades one for stronger bolts
    const maxJumps = Math.max(1, tower.getUpgradeLevel() + (tower.getSpecialty()?.extraChain ?? 0));
    const chainRange = BalanceConstants.TESLA.CHAIN_RANGE;
    const damageReduction = BalanceConstants.TESLA.DAMAGE_PER_HOP;

    // Track hit zombies to avoid hitting the same zombie twice
    const hitZombies = new Set<Zombie>();

    // First target
    let currentDamage = damage;
    let currentSource = spawnPos;
    let currentTarget: Zombie | null = target;

    // Chain through multiple targets
    for (let jump = 0; jump < maxJumps && currentTarget; jump++) {
      dealTowerDamage(currentTarget, tower.getType(), currentDamage, currentSource, {
        eventBus: this.eventBus,
        zombiesNear: (x, y, radius) => this.queryZombiesInRadiusWithDistance(x, y, radius),
      });

      // Mark this zombie as hit
      hitZombies.add(currentTarget);

      // Emit lightning arc event for CombatRenderer to handle visuals
      this.eventBus.emit(GameEvents.LIGHTNING_ARC, {
        from: { x: currentSource.x, y: currentSource.y },
        to: { x: currentTarget.position.x, y: currentTarget.position.y },
        isFirstArc: jump === 0,
        damage: currentDamage,
        chainIndex: jump,
      });

      // Find next target for chain
      if (jump < maxJumps - 1) {
        const nextTarget = this.findNearestZombie(
          currentTarget.position.x,
          currentTarget.position.y,
          chainRange,
          hitZombies
        );

        if (nextTarget) {
          currentSource = { x: currentTarget.position.x, y: currentTarget.position.y };
          currentTarget = nextTarget;
          currentDamage *= damageReduction; // Reduce damage for next jump
        } else {
          break; // No more targets in range
        }
      }
    }
  }

  /**
   * Find the nearest zombie within range that hasn't been hit yet
   */
  private findNearestZombie(
    x: number,
    y: number,
    maxRange: number,
    excludeZombies: Set<Zombie>
  ): Zombie | null {
    return this.zombieGrid.queryClosest(
      x,
      y,
      maxRange,
      z => !!(z.parent && !z.getIsDying() && !excludeZombies.has(z as Zombie))
    ) as Zombie | null;
  }
}
