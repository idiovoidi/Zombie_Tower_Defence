/**
 * Small, safe wrapper over localStorage for choices the player expects to be remembered between
 * visits (volume, game speed, default tower aim). Every read is validated, so a stale or
 * hand-edited value falls back to the default instead of breaking the game.
 */
const KEYS = {
  volume: 'ztd.volume',
  speed: 'ztd.speed',
  aim: 'ztd.aim',
  tipsDone: 'ztd.tipsDone',
} as const;

function read(key: string): string | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage.getItem(key);
  } catch {
    return null; // storage blocked (private mode, sandboxed frame)
  }
}

function write(key: string, value: string): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(key, value);
    }
  } catch {
    // Not being able to remember a preference is never fatal
  }
}

export const PlayerPrefs = {
  /** Master volume 0..1 (default 1). */
  getVolume(): number {
    const raw = read(KEYS.volume);
    const value = raw === null ? Number.NaN : Number(raw);
    return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 1;
  },

  setVolume(volume: number): void {
    write(KEYS.volume, String(Math.min(1, Math.max(0, volume))));
  },

  /** Saved game speed, if it is one of the allowed values. */
  getSpeed(allowed: readonly number[]): number | null {
    const value = Number(read(KEYS.speed));
    return allowed.includes(value) ? value : null;
  },

  setSpeed(speed: number): void {
    write(KEYS.speed, String(speed));
  },

  /** Saved default aim for new towers, if it is one of the allowed modes. */
  getAim<T extends string>(allowed: readonly T[]): T | null {
    const value = read(KEYS.aim);
    return value !== null && (allowed as readonly string[]).includes(value) ? (value as T) : null;
  },

  setAim(mode: string): void {
    write(KEYS.aim, mode);
  },

  /** True once the first-game tips have been seen. */
  getTipsDone(): boolean {
    return read(KEYS.tipsDone) === '1';
  },

  setTipsDone(): void {
    write(KEYS.tipsDone, '1');
  },
};
