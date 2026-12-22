import { Container, type Graphics } from 'pixi.js';
import type { HealthComponent } from '../components/HealthComponent';
import type { BossId } from '../config/bosses';
import { GameConfig } from '../config/gameConfig';
import { zombieType } from '../config/zombieTypes';
import type { Zombie } from '../objects/Zombie';
import { ZombieFactory } from '../objects/ZombieFactory';
import type { BossField } from '../objects/zombies/BossBrain';
import { BossZombie } from '../objects/zombies/BossZombie';
import { NamedBossZombie } from '../objects/zombies/NamedBossZombie';
import { NecroTankZombie } from '../objects/zombies/NecroTankZombie';
import type { HasWaypoints } from '../types/zombie-waypoints';
import { BloodParticleSystem } from '../utils/BloodParticleSystem';
import { ObjectPool } from '../utils/ObjectPool';
import { CorpseManager } from './CorpseManager';
import type { MapManager } from './MapManager';
import type { WaveManager } from './WaveManager';

/** The route a pack walks, picked when its first member spawns. */
interface Lane {
  path: Array<{ x: number; y: number }> | null;
}

export class ZombieManager {
  private zombies: Zombie[] = [];
  private container: Container;
  private waveManager: WaveManager;
  private mapManager: MapManager;
  private spawnQueue: Array<{ type: string; delay: number; lane: Lane; boss?: BossId }> = [];
  private spawnTimer = 0;
  private isSpawning = false;
  private bloodParticleSystem: BloodParticleSystem;
  private corpseManager: CorpseManager;
  private zombiesDirty = false; // Track when zombie array changes
  private zombiePools: Map<string, ObjectPool<Zombie>> = new Map();
  private jamTowers: (x: number, y: number, radius: number, ms: number) => number = () => 0;

  constructor(container: Container, waveManager: WaveManager, mapManager: MapManager) {
    this.container = container;
    this.waveManager = waveManager;
    this.mapManager = mapManager;

    // Create separate containers for proper z-ordering
    const corpseContainer = new Container();
    const zombieContainer = new Container();

    // Add containers in correct order (corpses below zombies)
    container.addChild(corpseContainer);
    container.addChild(zombieContainer);

    // Initialize blood and corpse systems with proper containers
    this.bloodParticleSystem = new BloodParticleSystem(corpseContainer); // Blood on ground layer
    this.corpseManager = new CorpseManager(corpseContainer); // Corpses on ground layer

    this.container = zombieContainer;
  }

  /** How a boss silences towers (the towers live elsewhere). */
  public setTowerJammer(jam: (x: number, y: number, radius: number, ms: number) => number): void {
    this.jamTowers = jam;
  }

  private createZombiePool(type: string, boss?: BossId): ObjectPool<Zombie> {
    return new ObjectPool<Zombie>(
      () => ZombieFactory.createZombie(type, 0, 0, 1, boss) as Zombie,
      z => {
        z.visible = false;
        if (z.parent) z.parent.removeChild(z);
        z.removeAllListeners('zombieDeath');
        z.removeAllListeners('zombieCorpse');
        if (z instanceof NecroTankZombie || z instanceof BossZombie) {
          z.setAbilityContext(null);
        } else if (z instanceof NamedBossZombie) {
          z.setField(null);
        }
      },
      200
    );
  }

  private getZombiePool(type: string, boss?: BossId): ObjectPool<Zombie> {
    const key = boss ?? type;
    let pool = this.zombiePools.get(key);
    if (!pool) {
      pool = this.createZombiePool(type, boss);
      this.zombiePools.set(key, pool);
    }
    return pool;
  }

  private release(zombie: Zombie): void {
    this.getZombiePool(zombie.getType(), zombie.getBossId() ?? undefined).release(zombie);
  }

  // Start spawning zombies for the current wave
  public startWave(): void {
    this.isSpawning = true;
    this.spawnQueue = [];
    this.spawnTimer = 0;

    for (const squad of this.waveManager.getSquads(this.waveManager.getCurrentWave())) {
      // A pack picks a lane together, so a fork is a real split and not a trickle down each side
      const lane: Lane = { path: null };
      for (let i = 0; i < squad.count; i++) {
        this.spawnQueue.push({
          type: squad.type,
          delay: squad.atMs + i * squad.gapMs,
          lane,
          boss: squad.boss,
        });
      }
    }
    // update() pops from the front, and packs can overlap
    this.spawnQueue.sort((x, y) => x.delay - y.delay);

    // An empty wave must not leave the manager "spawning" forever.
    this.isSpawning = this.spawnQueue.length > 0;
  }

  // Update zombie spawning and movement
  public update(deltaTime: number): void {
    if (this.isSpawning && this.spawnQueue.length > 0) {
      this.spawnTimer += deltaTime;

      // Spawn zombies from queue
      while (this.spawnQueue.length > 0 && this.spawnQueue[0].delay <= this.spawnTimer) {
        const spawnData = this.spawnQueue.shift();
        if (spawnData) {
          this.spawnZombie(spawnData.type, spawnData.lane, spawnData.boss);
        }
      }

      // Check if wave is complete
      if (this.spawnQueue.length === 0) {
        this.isSpawning = false;
      }
    }

    // Update all zombies
    for (let i = this.zombies.length - 1; i >= 0; i--) {
      const zombie = this.zombies[i];
      zombie.update(deltaTime);

      // Remove dead zombies only after death animation completes
      const healthComponent = zombie.getComponent<HealthComponent>('Health');
      if (healthComponent && !healthComponent.isAlive()) {
        // Check if death animation has finished
        if (zombie.isDeathAnimationComplete()) {
          this.removeZombie(i);
        }
        // If dying but animation not complete, keep zombie alive for animation
      }
    }

    // Update blood particles and corpses
    this.bloodParticleSystem.update(deltaTime);
    this.corpseManager.update(deltaTime);
  }

  /**
   * Advance only zombies in their death animation (and the blood/corpse layer), removing those
   * that finish. Used between waves, when the combat tick is paused but bodies are still falling.
   */
  public updateDyingOnly(deltaTime: number): void {
    for (let i = this.zombies.length - 1; i >= 0; i--) {
      const zombie = this.zombies[i];
      if (!zombie.getIsDying()) {
        continue;
      }
      zombie.update(deltaTime);
      if (zombie.isDeathAnimationComplete()) {
        this.removeZombie(i);
      }
    }
    this.bloodParticleSystem.update(deltaTime);
    this.corpseManager.update(deltaTime);
  }

  // Spawn a single zombie
  private spawnZombie(type: string, lane: Lane = { path: null }, boss?: BossId): void {
    // Get spawn position from map
    const spawnPoint = this.mapManager.getSpawnPoint();
    lane.path ??= this.mapManager.getRandomPath();
    const waypoints = lane.path;

    if (!spawnPoint) {
      return;
    }

    // Add spacing variation to prevent visual clumping
    // Spread zombies across the path width (±15px from center)
    const lateralOffset = (Math.random() - 0.5) * 30;
    // Add small random backward offset to create depth (0-20px behind spawn point)
    const depthOffset = Math.random() * -20;

    const spawnX = spawnPoint.x + lateralOffset;
    const spawnY = spawnPoint.y + depthOffset;

    this.spawnZombieAt(type, spawnX, spawnY, waypoints, boss);
  }

  /**
   * Spawn a zombie at an arbitrary position (wave spawn, necro revival, debug).
   */
  public spawnZombieAt(
    type: string,
    x: number,
    y: number,
    waypoints?: Array<{ x: number; y: number }>,
    boss?: BossId
  ): Zombie | null {
    const path =
      waypoints && waypoints.length > 0
        ? waypoints.map(wp => ({ x: wp.x, y: wp.y }))
        : this.mapManager.getRandomPath().map(wp => ({ x: wp.x, y: wp.y }));

    const pool = this.getZombiePool(type, boss);
    const zombie = pool.acquire();
    zombie.init(x, y, this.waveManager.getCurrentWave());

    if (path.length > 0) {
      (zombie as unknown as HasWaypoints).waypoints = path;
    }

    zombie.on(
      'zombieDeath',
      (data: {
        x: number;
        y: number;
        type: string;
        size: number;
        killerType: string;
        impactAngle?: number;
        ragdollCorpse?: boolean;
      }) => {
        this.onZombieDeath(data);
      }
    );
    zombie.on('zombieCorpse', (data: { x: number; y: number; body: Graphics }) => {
      this.corpseManager.createCorpseFromBody(data.x, data.y, data.body);
    });

    if (zombie instanceof NecroTankZombie) {
      zombie.setAbilityContext({
        findCorpsesNear: (cx, cy, radius, limit) =>
          this.corpseManager.findCorpsesNear(cx, cy, radius, limit),
        consumeCorpse: id => this.corpseManager.consumeCorpse(id),
        spawnSwarmAt: (sx, sy, pathWaypoints) => {
          this.spawnZombieAt(
            GameConfig.ZOMBIE_TYPES.SWARM,
            sx,
            sy,
            pathWaypoints
          )?.emergeFromGround();
        },
      });
    }

    if (zombie instanceof BossZombie) {
      zombie.setAbilityContext({
        spawnSwarmAt: (sx, sy, pathWaypoints) => {
          this.spawnZombieAt(
            GameConfig.ZOMBIE_TYPES.SWARM,
            sx,
            sy,
            pathWaypoints
          )?.emergeFromGround();
        },
      });
    }

    if (zombie instanceof NamedBossZombie) {
      zombie.setField(this.fieldAround(zombie));
    }

    this.zombies.push(zombie);
    this.zombiesDirty = true;
    this.container.addChild(zombie);
    return zombie;
  }

  /** What a named boss's moves can reach from where it stands. */
  private fieldAround(boss: NamedBossZombie): BossField {
    const others = (): Zombie[] => this.zombies.filter(z => z !== boss && !z.getIsDying());
    return {
      company: radius =>
        others()
          .filter(
            z =>
              Math.hypot(z.position.x - boss.position.x, z.position.y - boss.position.y) <= radius
          )
          .map(z => ({
            isElite: () => zombieType(z.getType()).elite === true,
            mend: share => z.mend(share),
            hurry: (pace, ms) => z.hurry(pace, ms),
            cloak: ms => z.cloak(ms),
            swallow: () => z.swallow(),
          })),
      jamTowers: (radius, ms) => this.jamTowers(boss.position.x, boss.position.y, radius, ms),
      summon: count => {
        for (let i = 0; i < count; i++) {
          const angle = (i / count) * Math.PI * 2 + Math.random() * 0.6;
          const r = 16 + Math.random() * 16;
          this.spawnZombieAt(
            GameConfig.ZOMBIE_TYPES.SWARM,
            boss.position.x + Math.cos(angle) * r,
            boss.position.y + Math.sin(angle) * r,
            boss.getRemainingWaypoints()
          )?.emergeFromGround();
        }
      },
      siblings: () => others().filter(z => z.getBossId() === boss.getBossId()).length,
    };
  }

  /** Bosses and Necro Tanks still walking, for the bars at the top of the map. */
  public getElites(): Zombie[] {
    return this.zombies.filter(z => !z.getIsDying() && zombieType(z.getType()).elite === true);
  }

  // Handle zombie death effects
  private onZombieDeath(data: {
    x: number;
    y: number;
    type: string;
    size: number;
    killerType: string;
    impactAngle?: number;
    ragdollCorpse?: boolean;
  }): void {
    const intensity = data.size / 10; // Scale intensity based on zombie size
    const angle = data.impactAngle ?? Math.random() * Math.PI * 2;

    // Use directional blood splatter based on killer type
    switch (data.killerType) {
      case 'Shotgun':
        // Heavy directional spray
        this.bloodParticleSystem.createDirectionalBloodSplatter(
          data.x,
          data.y,
          angle,
          intensity * 2.0,
          0.6 // Tight cone
        );
        break;

      case 'Sniper':
        // Precise blood drip/spray
        this.bloodParticleSystem.createBloodDrip(data.x, data.y, angle, intensity * 1.5);
        break;

      case 'Grenade':
      case 'Tesla':
        // Explosive blood mist + omnidirectional splatter
        this.bloodParticleSystem.createBloodMist(data.x, data.y, 20 * intensity, intensity * 1.5);
        this.bloodParticleSystem.createBloodSplatter(data.x, data.y, intensity * 1.2);
        break;

      case 'Flame':
        // Minimal blood (cauterized) - just a small splatter
        this.bloodParticleSystem.createBloodSplatter(data.x, data.y, intensity * 0.3);
        break;

      default:
        // Default directional splatter
        this.bloodParticleSystem.createDirectionalBloodSplatter(
          data.x,
          data.y,
          angle,
          intensity,
          1.0
        );
        break;
    }

    // Ragdoll deaths leave their own settled body later; others get a posed corpse right away
    if (!data.ragdollCorpse) {
      this.corpseManager.createCorpse(
        data.x,
        data.y,
        data.type,
        data.size,
        data.killerType,
        data.impactAngle
      );
    }
  }

  // Remove zombie from game
  public removeZombie(index: number): Zombie {
    const zombie = this.zombies[index];
    this.container.removeChild(zombie);
    this.release(zombie);
    this.zombies.splice(index, 1);
    this.zombiesDirty = true; // Mark zombies as changed
    return zombie;
  }

  // Get all active zombies
  public getZombies(): Zombie[] {
    return this.zombies;
  }

  // Check if zombies array has changed since last check
  public areZombiesDirty(): boolean {
    return this.zombiesDirty;
  }

  // Reset dirty flag after consuming the change
  public clearZombiesDirty(): void {
    this.zombiesDirty = false;
  }

  // Check if wave is complete (all zombies spawned and killed or through). Zombies still in their
  // death animation don't count: they finish falling between waves (updateDyingOnly).
  public isWaveComplete(): boolean {
    return !this.isSpawning && this.zombies.every(z => z.getIsDying());
  }

  /** Zombies of this wave still to spawn or still walking. */
  public getRemainingCount(): number {
    return this.spawnQueue.length + this.zombies.reduce((n, z) => n + (z.getIsDying() ? 0 : 1), 0);
  }

  // Clear all zombies
  public clear(): void {
    for (const zombie of this.zombies) {
      this.container.removeChild(zombie);
      this.release(zombie);
    }
    this.zombies = [];
    this.zombiesDirty = true; // Mark zombies as changed
    this.spawnQueue = [];
    this.isSpawning = false;
    this.bloodParticleSystem.clear();
    this.corpseManager.clear();
  }

  // Get blood particle system (for external access if needed)
  public getBloodParticleSystem(): BloodParticleSystem {
    return this.bloodParticleSystem;
  }

  // Get corpse manager (for external access if needed)
  public getCorpseManager(): CorpseManager {
    return this.corpseManager;
  }

  // Spawn a specific zombie type (for debugging/testing)
  public spawnZombieType(type: string, boss?: BossId): void {
    this.spawnZombie(type, { path: null }, boss);
  }
}
