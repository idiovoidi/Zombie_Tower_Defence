import { GameConfig } from '../../config/gameConfig';
import { EventBus, GameEvents } from '../../utils/EventBus';
import { Zombie } from '../Zombie';

/** Hook provided by ZombieManager so the boss can call in its horde. */
export interface BossAbilityContext {
  spawnSwarmAt(x: number, y: number, pathWaypoints: Array<{ x: number; y: number }>): void;
}

/** First call comes a little after the boss appears; then every 10-14 s of game time. */
const FIRST_CALL_MS = 7000;
const MIN_INTERVAL_MS = 10000;
const INTERVAL_SPREAD_MS = 4000;
/** A boss calls at most this many times, so a stalled boss can't flood the map. */
const MAX_CALLS = 5;

/**
 * The boss roars and calls a horde of swarm zombies around itself: two when healthy, up to four
 * once badly hurt. They pick up its path from where it stands.
 */
export class BossZombie extends Zombie {
  private abilityContext: BossAbilityContext | null = null;
  private callTimerMs = 0;
  private nextCallMs = FIRST_CALL_MS;
  private callsMade = 0;
  private announced = false;

  constructor(x: number, y: number, wave: number) {
    super(GameConfig.ZOMBIE_TYPES.BOSS, x, y, wave);
  }

  public setAbilityContext(context: BossAbilityContext | null): void {
    this.abilityContext = context;
  }

  public getHordeCallsMade(): number {
    return this.callsMade;
  }

  public override init(x: number, y: number, wave: number): void {
    super.init(x, y, wave);
    this.callTimerMs = 0;
    this.nextCallMs = FIRST_CALL_MS;
    this.callsMade = 0;
    this.announced = false;
  }

  public override update(deltaTime: number): void {
    super.update(deltaTime);
    if (!this.announced && !this.getIsDying()) {
      // Roar on arrival so the player knows the boss is here before it reaches the towers
      this.announced = true;
      this.playAbilityAnimation('arrive');
      EventBus.getInstance().emit(GameEvents.ZOMBIE_ABILITY, {
        kind: 'arrive',
        x: this.position.x,
        y: this.position.y,
        count: 0,
      });
    }
    if (this.getIsDying() || !this.abilityContext || this.callsMade >= MAX_CALLS) {
      return;
    }
    this.callTimerMs += deltaTime;
    if (this.callTimerMs >= this.nextCallMs) {
      this.callTimerMs = 0;
      this.nextCallMs = MIN_INTERVAL_MS + Math.random() * INTERVAL_SPREAD_MS;
      this.callHorde();
    }
  }

  private callHorde(): void {
    if (!this.abilityContext) {
      return;
    }
    const maxHp = this.getMaxHealth();
    const hurt = maxHp > 0 ? 1 - this.getHealth() / maxHp : 0;
    const count = 2 + Math.min(2, Math.floor(hurt * 3));
    const waypoints = this.getRemainingWaypoints();

    this.callsMade++;
    this.playAbilityAnimation('horde');
    EventBus.getInstance().emit(GameEvents.ZOMBIE_ABILITY, {
      kind: 'horde',
      x: this.position.x,
      y: this.position.y,
      count,
    });

    for (let i = 0; i < count; i++) {
      // In a ring around the boss, so they burst out of the crowd rather than stack
      const angle = (i / count) * Math.PI * 2 + Math.random() * 0.6;
      const r = 14 + Math.random() * 10;
      this.abilityContext.spawnSwarmAt(
        this.position.x + Math.cos(angle) * r,
        this.position.y + Math.sin(angle) * r,
        waypoints
      );
    }
  }
}
