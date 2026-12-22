/**
 * EventBus - Centralized pub/sub for decoupled manager / UI communication.
 *
 * Emit/subscribe are keyed by GameEvents with GameEventPayloadMap for payload types.
 * Prefer notifications over command-bus patterns.
 */

import type { DailyChallenge, DailyRun } from '../config/daily';

export type EventCallback<T = unknown> = (payload: T) => void;

export interface EventSubscription {
  unsubscribe: () => void;
}

export const GameEvents = {
  // Wave events
  RUN_START: 'run:start',
  WAVE_START: 'wave:start',
  WAVE_COMPLETE: 'wave:complete',
  WAVE_END: 'wave:end',

  // Game state events
  GAME_START: 'game:start',
  GAME_OVER: 'game:over',
  GAME_VICTORY: 'game:victory',
  DAILY_FINISHED: 'game:daily:finished',
  GAME_PAUSE: 'game:pause',
  GAME_RESUME: 'game:resume',

  // Economy events
  MONEY_EARNED: 'economy:money:earned',
  MONEY_SPENT: 'economy:money:spent',
  LIFE_LOST: 'game:life:lost',
  LIVES_CHANGED: 'game:lives:changed',

  // Combat events
  ZOMBIE_SPAWNED: 'combat:zombie:spawned',
  ZOMBIE_KILLED: 'combat:zombie:killed',
  GIB_DEATH: 'combat:zombie:gib',
  ZOMBIE_REACHED_END: 'combat:zombie:reachedEnd',
  TOWER_PLACED: 'combat:tower:placed',
  TOWER_SOLD: 'combat:tower:sold',
  TOWER_UPGRADED: 'combat:tower:upgraded',
  TOWER_DAMAGED: 'combat:tower:damaged',
  TOWER_SMASHED: 'combat:tower:smashed',
  TOWER_REPAIRED: 'combat:tower:repaired',
  ABILITY_USED: 'combat:ability:used',
  DAMAGE_DEALT: 'combat:damage:dealt',
  COMBO: 'combat:combo',

  // Combat visualization
  TARGET_HIT: 'combat:target:hit',
  LIGHTNING_ARC: 'combat:lightning:arc',
  SNIPER_HIT: 'combat:sniper:hit',
  SHOOTING_EFFECT: 'combat:shooting:effect',
  TOWER_ROTATION: 'combat:tower:rotation',
  FLAME_GROUND_HIT: 'combat:flame:ground:hit',
  SLUDGE_POOL_CREATED: 'combat:sludge:pool:created',
  TOWER_FIRED: 'combat:tower:fired',
  EXPLOSION: 'combat:explosion',
  ZOMBIE_ABILITY: 'combat:zombie:ability',
  BOSS_ACT: 'combat:boss:act',
} as const;

export type GameEventType = (typeof GameEvents)[keyof typeof GameEvents];

/**
 * Payload contract per event. Entity refs stay `unknown` so utils stays a leaf.
 */
export type GameEventPayloadMap = {
  /** A level was set up and its build phase is open (wave 1 hasn't started). */
  [GameEvents.RUN_START]: { levelId: string };
  [GameEvents.WAVE_START]: { wave: number };
  [GameEvents.WAVE_COMPLETE]: { wave: number; zombiesSpawned: number; livesLost: number };
  [GameEvents.WAVE_END]: undefined;
  [GameEvents.GAME_START]: undefined;
  [GameEvents.GAME_OVER]: {
    score: number;
    /** Wave reached. */
    wave?: number;
    /** Best wave on this level, this run included. */
    bestWave?: number;
    /** True when this run set the level's best wave. */
    newBest?: boolean;
  };
  [GameEvents.GAME_VICTORY]: {
    levelId: string;
    wave: number;
    score: number;
    livesRemaining: number;
    /** Level ids newly unlocked by this win. */
    unlockedLevelIds: string[];
    /** 1-3 stars for lives kept. */
    stars: number;
    /** True when this beat the level's previous star rating. */
    newBestStars: boolean;
    /** Stars this win added to the campaign total. */
    starsGained: number;
  };
  [GameEvents.DAILY_FINISHED]: { challenge: DailyChallenge; run: DailyRun };
  [GameEvents.GAME_PAUSE]: undefined;
  [GameEvents.GAME_RESUME]: undefined;
  [GameEvents.MONEY_EARNED]: number;
  [GameEvents.MONEY_SPENT]: number;
  [GameEvents.LIFE_LOST]: { amount: number; lives: number };
  [GameEvents.LIVES_CHANGED]: { lives: number };
  [GameEvents.ZOMBIE_SPAWNED]: undefined;
  [GameEvents.ZOMBIE_KILLED]: { reward: number; type: string };
  [GameEvents.GIB_DEATH]: {
    zombieId: string;
    x: number;
    y: number;
    overkill: number;
    towerType: string;
    gibType: 'small' | 'medium' | 'large' | 'massive';
  };
  [GameEvents.ZOMBIE_REACHED_END]: undefined;
  [GameEvents.TOWER_PLACED]: { type: string; cost: number };
  [GameEvents.TOWER_SOLD]: { type: string; cost: number };
  [GameEvents.TOWER_UPGRADED]: { type: string; cost: number; level: number };
  [GameEvents.TOWER_DAMAGED]: { tower: unknown; damage: number };
  [GameEvents.TOWER_SMASHED]: {
    x: number;
    y: number;
    damage: number;
    zombieType: string;
    /** The hit knocked the tower out (0 health): it stops firing until repaired. */
    wrecked: boolean;
  };
  [GameEvents.TOWER_REPAIRED]: { type: string; cost: number };
  [GameEvents.ABILITY_USED]: { id: string; cost: number };
  [GameEvents.DAMAGE_DEALT]: {
    damage: number;
    towerType: string;
    killed: boolean;
    overkill: number;
    zombieX?: number;
    zombieY?: number;
    zombieId?: string;
  };
  /** Two towers worked together on a zombie (see config/combos). */
  [GameEvents.COMBO]: { kind: string; x: number; y: number };
  [GameEvents.TARGET_HIT]: {
    tower: unknown;
    target: unknown;
    spawnPos: { x: number; y: number };
    targetPos: { x: number; y: number };
    damage: number;
    projectileType: string;
    isFirstHit: boolean;
  };
  [GameEvents.LIGHTNING_ARC]: {
    from: { x: number; y: number };
    to: { x: number; y: number };
    isFirstArc: boolean;
    damage: number;
    chainIndex: number;
  };
  [GameEvents.SNIPER_HIT]: {
    tower: unknown;
    startX: number;
    startY: number;
    targetX: number;
    targetY: number;
    isHeadshot: boolean;
    upgradeLevel: number;
    barrelRotation: number;
  };
  [GameEvents.SHOOTING_EFFECT]: {
    tower: unknown;
    barrel: unknown;
    type: string;
    upgradeLevel: number;
  };
  [GameEvents.TOWER_ROTATION]: {
    tower: unknown;
    targetX: number;
    targetY: number;
    rotation: number;
  };
  [GameEvents.FLAME_GROUND_HIT]: { x: number; y: number; upgradeLevel: number };
  [GameEvents.SLUDGE_POOL_CREATED]: { pool: unknown };
  /** A tower fired one shot (one per trigger pull, not per pellet). */
  [GameEvents.TOWER_FIRED]: { type: string; upgradeLevel: number; x: number; y: number };
  /** A grenade (or other blast) went off. */
  [GameEvents.EXPLOSION]: { x: number; y: number; radius: number };
  /** An elite zombie used an ability: the boss calls a horde, the necro tank raises corpses. */
  /** A named boss arrived, wound up, struck, was broken off, or its move ran out. */
  [GameEvents.BOSS_ACT]: {
    boss: string;
    act: 'arrive' | 'windup' | 'strike' | 'broken' | 'end';
    x: number;
    y: number;
    /** Tower type Patient Zero now shrugs off. */
    learnt: string | null;
  };
  [GameEvents.ZOMBIE_ABILITY]: { kind: ZombieAbilityKind; x: number; y: number; count: number };
};

/** Elite tells: the boss roars on arrival and when it calls a horde; the necro tank raises corpses. */
export type ZombieAbilityKind = 'arrive' | 'horde' | 'raise';

type EmitArgs<K extends GameEventType> = GameEventPayloadMap[K] extends undefined
  ? [event: K, payload?: undefined]
  : [event: K, payload: GameEventPayloadMap[K]];

export class EventBus {
  private static instance: EventBus | null = null;
  private listeners: Map<string, Set<EventCallback>>;

  private constructor() {
    this.listeners = new Map();
  }

  /** Create a bus instance without installing it as the process default. */
  public static create(): EventBus {
    return new EventBus();
  }

  /** Composition root registers the shared bus used by getInstance() callers. */
  public static setInstance(bus: EventBus): void {
    EventBus.instance = bus;
  }

  public static getInstance(): EventBus {
    if (!EventBus.instance) {
      EventBus.instance = new EventBus();
    }
    return EventBus.instance;
  }

  public static resetInstance(): void {
    EventBus.instance = null;
  }

  public on<K extends GameEventType>(
    event: K,
    callback: EventCallback<GameEventPayloadMap[K]>
  ): EventSubscription {
    if (!this.listeners.has(event)) {
      this.listeners.set(event, new Set());
    }
    this.listeners.get(event)?.add(callback as EventCallback);

    return {
      unsubscribe: () => {
        this.off(event, callback);
      },
    };
  }

  public once<K extends GameEventType>(
    event: K,
    callback: EventCallback<GameEventPayloadMap[K]>
  ): EventSubscription {
    const onceCallback = (payload: GameEventPayloadMap[K]) => {
      this.off(event, onceCallback);
      callback(payload);
    };
    return this.on(event, onceCallback);
  }

  public off<K extends GameEventType>(
    event: K,
    callback: EventCallback<GameEventPayloadMap[K]>
  ): void {
    const callbacks = this.listeners.get(event);
    if (callbacks) {
      callbacks.delete(callback as EventCallback);
      if (callbacks.size === 0) {
        this.listeners.delete(event);
      }
    }
  }

  public emit<K extends GameEventType>(...args: EmitArgs<K>): void {
    const [event, payload] = args;
    const callbacks = this.listeners.get(event);
    if (callbacks) {
      callbacks.forEach(callback => {
        try {
          callback(payload);
        } catch (_error) {
          // Event handler error - continue with other callbacks
        }
      });
    }
  }

  public clearAll(): void {
    this.listeners.clear();
  }
}
