/**
 * First-game tips: a short run of hints shown once, on the first level.
 * Pure logic; the UI reads getCurrent() and the game feeds it events and time.
 */

export type TipTrigger = 'towerPlaced' | 'towerUpgraded' | 'waveStarted' | 'abilityUsed';

export interface Tip {
  id: string;
  title: string;
  text: string;
  /** Event that completes the tip early. */
  doneOn?: TipTrigger;
  /** Shown at most this long (ms of real time). */
  maxMs: number;
}

export const FIRST_GAME_TIPS: readonly Tip[] = [
  {
    id: 'build',
    title: 'BUILD',
    text: 'Pick a tower on the right, then click the map to build it.',
    doneOn: 'towerPlaced',
    maxMs: 30000,
  },
  {
    id: 'upgrade',
    title: 'UPGRADE',
    text: 'Click one of your towers, then UPGRADE to make it hit harder.',
    doneOn: 'towerUpgraded',
    maxMs: 25000,
  },
  {
    id: 'aim',
    title: 'AIM',
    text: 'Press T on a selected tower to shoot the closest, first or strongest.',
    maxMs: 9000,
  },
  {
    id: 'callins',
    title: 'CALL-INS',
    text: 'Q airstrike, E barricade, R repair crew. Spare cash buys them.',
    doneOn: 'abilityUsed',
    maxMs: 12000,
  },
  {
    id: 'wave',
    title: 'NEXT WAVE',
    text: 'When a wave is cleared, press NEXT WAVE or Space to send the next.',
    doneOn: 'waveStarted',
    maxMs: 30000,
  },
];

export interface TipsStore {
  isDone(): boolean;
  markDone(): void;
}

/** Gap between one tip closing and the next appearing. */
const GAP_MS = 1200;

export class TipsManager {
  private index = -1;
  private shownMs = 0;
  private gapMs = 0;

  constructor(
    private readonly store: TipsStore,
    private readonly tips: readonly Tip[] = FIRST_GAME_TIPS
  ) {}

  /** Starts the tips if this is the first level and they have not been seen. */
  public begin(isFirstLevel: boolean): void {
    this.index = -1;
    if (!isFirstLevel || this.store.isDone()) {
      return;
    }
    this.index = 0;
    this.shownMs = 0;
    this.gapMs = 0;
  }

  /** Ends the tips without marking them seen (run ended early). */
  public stop(): void {
    this.index = -1;
  }

  public getCurrent(): Tip | null {
    if (this.index < 0 || this.index >= this.tips.length || this.gapMs > 0) {
      return null;
    }
    return this.tips[this.index] ?? null;
  }

  public notify(trigger: TipTrigger): void {
    const tip = this.getCurrent();
    if (tip?.doneOn === trigger) {
      this.next();
    }
  }

  /** Player clicked the tip away. */
  public dismiss(): void {
    if (this.getCurrent()) {
      this.next();
    }
  }

  /** Real-time step in ms. */
  public update(deltaMs: number): void {
    if (this.index < 0) {
      return;
    }
    if (this.gapMs > 0) {
      this.gapMs = Math.max(0, this.gapMs - deltaMs);
      return;
    }
    const tip = this.getCurrent();
    if (!tip) {
      return;
    }
    this.shownMs += deltaMs;
    if (this.shownMs >= tip.maxMs) {
      this.next();
    }
  }

  private next(): void {
    this.index += 1;
    this.shownMs = 0;
    if (this.index >= this.tips.length) {
      this.index = -1;
      this.store.markDone();
      return;
    }
    this.gapMs = GAP_MS;
  }
}
