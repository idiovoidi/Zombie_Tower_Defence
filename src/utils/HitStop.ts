import { type EventBus, type EventSubscription, GameEvents } from './EventBus';

/** Game speed while frozen (a crawl, not a full stop, so the moment still reads as motion). */
const FROZEN_SCALE = 0.05;
/** After a pause ends, smaller requests are ignored for this long (real ms), so kills don't stutter. */
const COOLDOWN_MS = 350;

/** Pause length (real ms) for killing each big zombie type. */
const KILL_PAUSE_MS: Record<string, number> = {
  Boss: 140,
  NecroTank: 120,
  Tank: 60,
};

const GIB_PAUSE_MS: Record<string, number> = {
  large: 45,
  massive: 80,
};

/**
 * Hit pause: big moments (a boss falls, a zombie is blown apart) freeze the action for a split
 * second so they land. Runs on real time; the game loop multiplies game speed by step().
 */
export class HitStop {
  private remainingMs = 0;
  private cooldownMs = 0;

  /** Freeze for `durationMs` real ms, unless a longer pause is running or one just ended. */
  public request(durationMs: number): void {
    if (durationMs <= 0) {
      return;
    }
    if (durationMs <= this.remainingMs) {
      return;
    }
    if (this.cooldownMs > 0 && durationMs < 100) {
      return;
    }
    this.remainingMs = Math.max(this.remainingMs, durationMs);
  }

  /** Game-speed multiplier for a frame of `realDeltaMs` (1 = normal). */
  public step(realDeltaMs: number): number {
    if (this.remainingMs <= 0) {
      this.cooldownMs = Math.max(0, this.cooldownMs - realDeltaMs);
      return 1;
    }
    const frozen = Math.min(1, this.remainingMs / Math.max(1, realDeltaMs));
    this.remainingMs -= realDeltaMs;
    if (this.remainingMs <= 0) {
      this.remainingMs = 0;
      this.cooldownMs = COOLDOWN_MS;
    }
    return frozen * FROZEN_SCALE + (1 - frozen);
  }

  public isActive(): boolean {
    return this.remainingMs > 0;
  }

  public reset(): void {
    this.remainingMs = 0;
    this.cooldownMs = 0;
  }

  /** Trigger pauses from game events: big kills and big gibs. */
  public bind(bus: EventBus): EventSubscription[] {
    return [
      bus.on(GameEvents.ZOMBIE_KILLED, e => this.request(KILL_PAUSE_MS[e.type] ?? 0)),
      bus.on(GameEvents.GIB_DEATH, e => this.request(GIB_PAUSE_MS[e.gibType] ?? 0)),
    ];
  }
}
