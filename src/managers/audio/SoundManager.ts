import { type EventBus, type EventSubscription, GameEvents } from '../../utils/EventBus';
import { PlayerPrefs } from '../../utils/PlayerPrefs';
import { createNoiseBuffer, playRecipe, type SfxName } from './sfx';

/** Shortest gap between two plays of one sound (ms), so a crowd of towers doesn't roar. */
const MIN_GAP_MS: Partial<Record<SfxName, number>> = {
  shot_MachineGun: 45,
  tower_smash: 120,
  shot_Shotgun: 70,
  shot_Sniper: 40,
  shot_Flame: 140,
  shot_Grenade: 80,
  shot_Tesla: 70,
  shot_Sludge: 90,
  hit: 55,
  explosion: 60,
  zombie_death: 50,
  zombie_death_big: 200,
  gib: 70,
  life_lost: 250,
};

/** Relative loudness per sound (the recipes are balanced, this is for taste). */
const VOLUME: Partial<Record<SfxName, number>> = {
  hit: 0.7,
  zombie_death: 0.8,
};

const MAX_VOICES = 24;
const MASTER_GAIN = 0.55;
const MUTE_KEY = 'ztd.soundMuted';
/** Width of the play area in px, for left/right panning. */
const WORLD_WIDTH = 1024;

const BIG_ZOMBIES = new Set(['Boss', 'NecroTank', 'Tank']);

type AudioContextFactory = () => AudioContext | null;

function defaultContextFactory(): AudioContext | null {
  const Ctor =
    typeof window === 'undefined'
      ? undefined
      : (window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext);
  return Ctor ? new Ctor() : null;
}

function readMuted(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(MUTE_KEY) === '1';
  } catch {
    return false;
  }
}

/**
 * Game sound effects. Listens on the event bus (shots, hits, deaths, waves, shop) and plays
 * synthesised sounds; nothing to load. The audio context is created on the first click or key
 * press, because browsers block sound until the player interacts. Without Web Audio (tests,
 * old browsers) every call is a no-op.
 */
export class SoundManager {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = readMuted();
  private volume = PlayerPrefs.getVolume();
  private muteListeners: Array<(muted: boolean) => void> = [];
  private pendingClear: ReturnType<typeof setTimeout> | null = null;
  private voices = 0;
  private lastPlayed = new Map<SfxName, number>();
  private subscriptions: EventSubscription[] = [];
  private readonly createContext: AudioContextFactory;
  private readonly unlockHandler = (): void => this.unlock();

  constructor(eventBus: EventBus, createContext: AudioContextFactory = defaultContextFactory) {
    this.createContext = createContext;
    this.subscribe(eventBus);
    if (typeof window !== 'undefined') {
      window.addEventListener('pointerdown', this.unlockHandler);
      window.addEventListener('keydown', this.unlockHandler);
    }
  }

  /** Create / resume the audio context (must run inside a user gesture the first time). */
  public unlock(): void {
    if (!this.ctx) {
      try {
        this.ctx = this.createContext();
      } catch {
        this.ctx = null;
      }
      if (!this.ctx) {
        return;
      }
      this.master = this.ctx.createGain();
      this.master.gain.value = this.targetGain();
      this.master.connect(this.ctx.destination);
      this.noiseBuffer = createNoiseBuffer(this.ctx);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => undefined);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  /** Master volume 0..1 (remembered between visits). */
  public getVolume(): number {
    return this.volume;
  }

  /** Set the master volume. Moving the slider above zero also turns sound back on. */
  public setVolume(volume: number): void {
    this.volume = Math.min(1, Math.max(0, volume));
    PlayerPrefs.setVolume(this.volume);
    if (this.muted && this.volume > 0) {
      this.toggleMute();
      return;
    }
    this.applyGain();
  }

  private targetGain(): number {
    return this.muted ? 0 : MASTER_GAIN * this.volume;
  }

  private applyGain(): void {
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.targetGain(), this.ctx.currentTime, 0.02);
    }
  }

  /** Called with the new muted state whenever it changes (key or button), so the UI can follow. */
  public onMuteChange(listener: (muted: boolean) => void): void {
    this.muteListeners.push(listener);
  }

  /** Toggle sound on/off (remembered between visits). Returns the new muted state. */
  public toggleMute(): boolean {
    this.muted = !this.muted;
    for (const listener of this.muteListeners) {
      listener(this.muted);
    }
    try {
      localStorage.setItem(MUTE_KEY, this.muted ? '1' : '0');
    } catch {
      // Private mode etc.: the setting just isn't remembered
    }
    this.applyGain();
    return this.muted;
  }

  /**
   * Play a sound. `x` (world px) pans it left/right; repeats inside the sound's minimum gap and
   * anything past the voice limit are dropped.
   */
  public play(name: SfxName, x?: number): boolean {
    const ctx = this.ctx;
    if (!ctx || !this.master || !this.noiseBuffer || this.muted || ctx.state !== 'running') {
      return false;
    }
    const nowMs = ctx.currentTime * 1000;
    const last = this.lastPlayed.get(name);
    if (last !== undefined && nowMs - last < (MIN_GAP_MS[name] ?? 0)) {
      return false;
    }
    if (this.voices >= MAX_VOICES) {
      return false;
    }
    this.lastPlayed.set(name, nowMs);

    let out: AudioNode = this.master;
    const volume = VOLUME[name] ?? 1;
    if (volume !== 1) {
      const g = ctx.createGain();
      g.gain.value = volume;
      g.connect(out);
      out = g;
    }
    if (x !== undefined && typeof ctx.createStereoPanner === 'function') {
      const pan = ctx.createStereoPanner();
      pan.pan.value = Math.max(-0.7, Math.min(0.7, (x / WORLD_WIDTH) * 1.4 - 0.7));
      pan.connect(out);
      out = pan;
    }

    const duration = playRecipe(name, {
      ctx,
      out,
      noise: this.noiseBuffer,
      t: ctx.currentTime + 0.005,
      pitch: 0.92 + Math.random() * 0.16,
    });
    this.voices++;
    setTimeout(
      () => {
        this.voices = Math.max(0, this.voices - 1);
      },
      duration * 1000 + 50
    );
    return true;
  }

  private subscribe(bus: EventBus): void {
    const on = this.subscriptions;
    on.push(
      bus.on(GameEvents.TOWER_FIRED, e => this.play(`shot_${e.type}` as SfxName, e.x)),
      bus.on(GameEvents.EXPLOSION, e => this.play('explosion', e.x)),
      bus.on(GameEvents.DAMAGE_DEALT, e => {
        if (!e.killed && e.damage > 0) {
          this.play('hit', e.zombieX);
        }
      }),
      bus.on(GameEvents.ZOMBIE_KILLED, e =>
        this.play(BIG_ZOMBIES.has(e.type) ? 'zombie_death_big' : 'zombie_death')
      ),
      bus.on(GameEvents.GIB_DEATH, e => this.play('gib', e.x)),
      bus.on(GameEvents.LIFE_LOST, () => this.play('life_lost')),
      bus.on(GameEvents.WAVE_START, () => this.play('wave_start')),
      // Deferred a tick: clearing the last wave also wins the level, and the fanfare replaces it
      bus.on(GameEvents.WAVE_COMPLETE, () => {
        this.pendingClear = setTimeout(() => {
          this.pendingClear = null;
          this.play('wave_clear');
        }, 0);
      }),
      bus.on(GameEvents.TOWER_PLACED, () => this.play('tower_place')),
      bus.on(GameEvents.TOWER_UPGRADED, () => this.play('tower_upgrade')),
      bus.on(GameEvents.TOWER_SOLD, () => this.play('tower_sell')),
      bus.on(GameEvents.TOWER_SMASHED, e =>
        this.play(e.wrecked ? 'tower_wrecked' : 'tower_smash', e.x)
      ),
      bus.on(GameEvents.TOWER_REPAIRED, () => this.play('tower_repair')),
      bus.on(GameEvents.ZOMBIE_ABILITY, e =>
        this.play(e.kind === 'raise' ? 'necro_raise' : 'boss_roar', e.x)
      ),
      bus.on(GameEvents.BOSS_ACT, ({ act, x }) => {
        if (act !== 'end') {
          this.play(act === 'arrive' ? 'boss_roar' : `boss_${act}`, x);
        }
      }),
      bus.on(GameEvents.GAME_VICTORY, () => {
        if (this.pendingClear) {
          clearTimeout(this.pendingClear);
          this.pendingClear = null;
        }
        this.play('victory');
      }),
      bus.on(GameEvents.GAME_OVER, () => this.play('game_over'))
    );
  }

  public dispose(): void {
    for (const s of this.subscriptions) {
      s.unsubscribe();
    }
    this.subscriptions = [];
    if (typeof window !== 'undefined') {
      window.removeEventListener('pointerdown', this.unlockHandler);
      window.removeEventListener('keydown', this.unlockHandler);
    }
    if (this.pendingClear) {
      clearTimeout(this.pendingClear);
      this.pendingClear = null;
    }
    this.ctx?.close().catch(() => undefined);
    this.ctx = null;
  }
}
