import { type EventBus, GameEvents } from '../utils/EventBus';

/**
 * How the heavy zombies smash towers they pass. Reach is centre-to-centre in px; towers can't be
 * built closer than 50 px to the path, so only towers hugging the road are in danger.
 */
interface SmashStats {
  reach: number;
  damage: number;
  cooldownMs: number;
}

// Toned down after the bot playtest (Dec 2026): at 22 damage every 2.2 s, tanks wrecked most
// towers by waves 6-8 on Normal and harder. Now about half the damage per second, with a
// shorter reach so a tower set a little back from the road is safe from plain tanks.
export const SMASHERS: Readonly<Record<string, SmashStats>> = {
  Tank: { reach: 64, damage: 14, cooldownMs: 2800 },
  NecroTank: { reach: 68, damage: 18, cooldownMs: 3000 },
  Boss: { reach: 90, damage: 40, cooldownMs: 2000 },
};

/** The bits of a zombie the siege needs (structural, so tests can use plain objects). */
export interface SiegeZombie {
  position: { x: number; y: number };
  getType(): string;
  getIsDying(): boolean;
  playSmash?(): void;
}

export interface SiegeTower {
  position: { x: number; y: number };
  isAlive(): boolean;
  takeDamage(damage: number): number;
}

/**
 * Tanks, Necro Tanks and Bosses swing at the nearest working tower within reach as they walk
 * past, every few seconds. A tower knocked to 0 health is wrecked: it stops firing until the
 * player repairs it from the tower panel.
 */
export class TowerSiegeManager {
  /** Time until each smasher's next swing (ms of game time). */
  private readonly cooldowns = new WeakMap<object, number>();

  constructor(private readonly eventBus: EventBus) {}

  public update(deltaTimeMs: number, zombies: SiegeZombie[], towers: SiegeTower[]): void {
    if (towers.length === 0) {
      return;
    }
    for (const zombie of zombies) {
      const stats = SMASHERS[zombie.getType()];
      if (!stats || zombie.getIsDying()) {
        continue;
      }
      // First swing comes half a cooldown after the zombie arrives
      const left = (this.cooldowns.get(zombie) ?? stats.cooldownMs * 0.5) - deltaTimeMs;
      if (left > 0) {
        this.cooldowns.set(zombie, left);
        continue;
      }
      const target = this.nearestWorkingTower(zombie, towers, stats.reach);
      if (!target) {
        // Ready to swing at the next tower it reaches
        this.cooldowns.set(zombie, 0);
        continue;
      }
      this.cooldowns.set(zombie, stats.cooldownMs);
      zombie.playSmash?.();
      const dealt = target.takeDamage(stats.damage);
      this.eventBus.emit(GameEvents.TOWER_SMASHED, {
        x: target.position.x,
        y: target.position.y,
        damage: dealt,
        zombieType: zombie.getType(),
        wrecked: !target.isAlive(),
      });
    }
  }

  private nearestWorkingTower(
    zombie: SiegeZombie,
    towers: SiegeTower[],
    reach: number
  ): SiegeTower | null {
    let best: SiegeTower | null = null;
    let bestDistSq = reach * reach;
    for (const tower of towers) {
      if (!tower.isAlive()) {
        continue;
      }
      const dx = tower.position.x - zombie.position.x;
      const dy = tower.position.y - zombie.position.y;
      const distSq = dx * dx + dy * dy;
      if (distSq <= bestDistSq) {
        best = tower;
        bestDistSq = distSq;
      }
    }
    return best;
  }
}
