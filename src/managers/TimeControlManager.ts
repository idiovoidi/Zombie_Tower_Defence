import { EventBus, GameEvents } from '../utils/EventBus';
import { PlayerPrefs } from '../utils/PlayerPrefs';

export enum TimeSpeed {
  SLOW = 0.5,
  NORMAL = 1,
  FAST = 2,
  VERY_FAST = 4,
}

export interface TimeControlState {
  speed: TimeSpeed;
  isPaused: boolean;
  isPlacementPause: boolean;
}

/**
 * TimeControlManager - Manages tactical time control for the game
 *
 * Features:
 * - Pause/Resume with Space key
 * - 0.5x slow motion speed
 * - Auto-pause when placing towers (pause-with-placement)
 * - Time multiplier applied to deltaTime in game loop
 */
const ALL_SPEEDS: readonly number[] = [
  TimeSpeed.SLOW,
  TimeSpeed.NORMAL,
  TimeSpeed.FAST,
  TimeSpeed.VERY_FAST,
];

export class TimeControlManager {
  /** Starts at the speed the player last picked (remembered between visits). */
  private currentSpeed: TimeSpeed =
    (PlayerPrefs.getSpeed(ALL_SPEEDS) as TimeSpeed | null) ?? TimeSpeed.NORMAL;
  private isPaused = false;
  private isPlacementPause = false;
  private prePlacementSpeed: TimeSpeed = this.currentSpeed;
  private onStateChangeCallback: ((state: TimeControlState) => void) | null = null;

  // Keyboard shortcuts (Space / P to pause) are bound in core/input/KeyboardBindings
  // so they don't clash with the tower hotkeys 1-7 or the Space "next wave" key.

  /**
   * Get the current time multiplier (0, 0.5, or 1)
   * Apply this to deltaTime before passing to game systems
   */
  public getTimeMultiplier(): number {
    if (this.isPaused) return 0;
    return this.currentSpeed;
  }

  /**
   * Toggle between paused and the previous speed
   */
  public togglePause(): void {
    if (this.isPaused) {
      this.resume();
    } else {
      this.pause();
    }
  }

  /**
   * Pause the game (manual pause, not placement-related)
   */
  public pause(): void {
    if (!this.isPaused) {
      this.isPaused = true;
      this.isPlacementPause = false;
      this.notifyStateChange();
      EventBus.getInstance().emit(GameEvents.GAME_PAUSE);
    }
  }

  /**
   * Resume from pause
   */
  public resume(): void {
    if (this.isPaused && !this.isPlacementPause) {
      this.isPaused = false;
      this.notifyStateChange();
      EventBus.getInstance().emit(GameEvents.GAME_RESUME);
    }
  }

  /**
   * Start placement mode - auto-pause if setting enabled
   * Returns true if auto-pause was triggered
   */
  public startPlacement(autoPauseEnabled = true): boolean {
    if (autoPauseEnabled && !this.isPaused) {
      this.prePlacementSpeed = this.currentSpeed;
      this.isPaused = true;
      this.isPlacementPause = true;
      this.notifyStateChange();
      EventBus.getInstance().emit(GameEvents.GAME_PAUSE);
      return true;
    }
    return false;
  }

  /**
   * End placement mode - resume if we were in placement pause
   */
  public endPlacement(): void {
    if (this.isPlacementPause) {
      this.isPaused = false;
      this.isPlacementPause = false;
      this.currentSpeed = this.prePlacementSpeed;
      this.notifyStateChange();
      EventBus.getInstance().emit(GameEvents.GAME_RESUME);
    }
  }

  /**
   * Set the game speed (affects time multiplier when not paused)
   */
  public setSpeed(speed: TimeSpeed): void {
    this.currentSpeed = speed;
    PlayerPrefs.setSpeed(speed);
    // Keep the choice when placement ends (endPlacement restores prePlacementSpeed)
    if (this.isPlacementPause) {
      this.prePlacementSpeed = speed;
    }
    // If we were paused (manually), resume when setting speed
    if (this.isPaused && !this.isPlacementPause) {
      this.isPaused = false;
    }
    this.notifyStateChange();
  }

  /**
   * Cycle through available speeds: Normal -> Slow -> Fast -> Very Fast -> Normal
   */
  public cycleSpeed(): void {
    switch (this.currentSpeed) {
      case TimeSpeed.NORMAL:
        this.setSpeed(TimeSpeed.SLOW);
        break;
      case TimeSpeed.SLOW:
        this.setSpeed(TimeSpeed.FAST);
        break;
      case TimeSpeed.FAST:
        this.setSpeed(TimeSpeed.VERY_FAST);
        break;
      default:
        this.setSpeed(TimeSpeed.NORMAL);
        break;
    }
  }

  /**
   * Get current state for UI display
   */
  public getState(): TimeControlState {
    return {
      speed: this.currentSpeed,
      isPaused: this.isPaused,
      isPlacementPause: this.isPlacementPause,
    };
  }

  /**
   * Check if currently paused
   */
  public getIsPaused(): boolean {
    return this.isPaused;
  }

  /**
   * Check if in placement pause mode
   */
  public getIsPlacementPause(): boolean {
    return this.isPlacementPause;
  }

  /**
   * Get current speed setting (even if paused)
   */
  public getCurrentSpeed(): TimeSpeed {
    return this.currentSpeed;
  }

  /**
   * Set callback for state changes (for UI updates)
   */
  public setOnStateChangeCallback(callback: (state: TimeControlState) => void): void {
    this.onStateChangeCallback = callback;
  }

  private notifyStateChange(): void {
    if (this.onStateChangeCallback) {
      this.onStateChangeCallback(this.getState());
    }
  }
}
