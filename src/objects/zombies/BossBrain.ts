import { BOSS_RULES, BOSSES, type BossId, type BossProfile } from '../../config/bosses';

/** The boss's own body, as far as its moves need it (the game's zombie or the simulator's). */
export interface BossBody {
  healthRatio(): number;
  isStunned(): boolean;
  /** In sludge or behind a barricade. */
  isBogged(): boolean;
  /** Armor cracked by a grenade. */
  isCracked(): boolean;
  /** Fresh plates: forget any crack. */
  sealArmor(): void;
  /** Put back a share of full health. */
  mend(share: number): void;
  /** Multiplier on walking speed. */
  setPace(pace: number): void;
  /** Stand helpless this long, whatever stun it just had. */
  stagger(ms: number): void;
  cloak(ms: number): void;
}

/** Another zombie near the boss. */
export interface BossCompany {
  isElite(): boolean;
  mend(share: number): void;
  hurry(pace: number, ms: number): void;
  cloak(ms: number): void;
  /** Swallowed: gone, no reward. */
  swallow(): void;
}

/** What the moves can reach around the boss. */
export interface BossField {
  company(radius: number): BossCompany[];
  /** Silence towers in reach. Returns how many. */
  jamTowers(radius: number, ms: number): number;
  summon(count: number): void;
  /** Others of the same boss still walking. */
  siblings(): number;
}

export type BossAct = 'windup' | 'strike' | 'broken' | 'end';

export type BossPhase = 'walk' | 'windup' | 'active';

interface Move {
  /** Skip this turn when false (checked before the wind-up). */
  ready?(b: BossBrain): boolean;
  /** The player's answer: ends the wind-up with nothing done. */
  brokenBy?(b: BossBrain): boolean;
  strike(b: BossBrain): void;
  /** While a lasting move runs. False = the player ended it early. */
  hold?(b: BossBrain): boolean;
}

const stunned = (b: BossBrain): boolean => b.body.isStunned();

const MOVES: Readonly<Record<BossProfile['move'], Move>> = {
  rally: {
    ready: b => b.field.company(b.profile.radius).length > 0,
    brokenBy: stunned,
    strike: b => {
      for (const zombie of b.field.company(b.profile.radius)) {
        zombie.hurry(BOSS_RULES.RALLY_PACE, b.profile.lastsMs);
      }
    },
  },
  hide: {
    strike: b => {
      b.body.cloak(b.profile.lastsMs);
      for (const zombie of b.field.company(b.profile.radius)) {
        zombie.cloak(b.profile.lastsMs);
      }
    },
  },
  charge: {
    strike: b => b.body.setPace(BOSS_RULES.CHARGE_PACE),
    hold: b => !b.body.isBogged(),
  },
  stop: {
    brokenBy: stunned,
    strike: b => {
      b.field.jamTowers(b.profile.radius, b.profile.lastsMs);
    },
  },
  evict: {
    ready: b => b.strikes < BOSS_RULES.EVICT_MAX_CALLS,
    strike: b => {
      const hurt = 1 - b.body.healthRatio();
      b.field.summon(BOSS_RULES.EVICT_BASE + Math.floor(hurt * 4));
    },
  },
  plate: {
    strike: b => b.body.sealArmor(),
    hold: b => !b.body.isCracked(),
  },
  weld: {
    ready: b => b.body.healthRatio() < 0.97 || b.field.company(b.profile.radius).length > 2,
    brokenBy: b => b.windupStartHealth - b.body.healthRatio() >= BOSS_RULES.WELD_BREAK,
    strike: b => {
      b.body.mend(BOSS_RULES.WELD_SELF);
      for (const zombie of b.field.company(b.profile.radius)) {
        zombie.mend(BOSS_RULES.WELD_OTHERS);
      }
    },
  },
  fury: { strike: b => b.body.setPace(BOSS_RULES.FURY_PACE) },
  devour: {
    ready: b => b.food().length > 0,
    brokenBy: b => b.food().length === 0,
    strike: b => {
      const meal = b.food().slice(0, BOSS_RULES.DEVOUR_MAX);
      for (const zombie of meal) {
        zombie.swallow();
      }
      b.body.mend(BOSS_RULES.DEVOUR_HEAL * meal.length);
    },
  },
  adapt: {
    ready: b => b.worstTower() !== null && b.worstTower() !== b.learnt,
    strike: b => b.learn(),
  },
};

/** Runs one named boss: walk, wind up where the player can see it, strike, walk on. */
export class BossBrain {
  public readonly profile: BossProfile;
  public phase: BossPhase = 'walk';
  /** Moves that landed. */
  public strikes = 0;
  /** Tower type Patient Zero currently shrugs off. */
  public learnt: string | null = null;
  public windupStartHealth = 1;
  private leftMs: number;
  private readonly move: Move;
  private hadSibling = false;
  private readonly hurtBy = new Map<string, number>();

  constructor(
    public readonly id: BossId,
    public readonly body: BossBody,
    public readonly field: BossField,
    private readonly tell: (act: BossAct) => void = () => undefined
  ) {
    this.profile = BOSSES[id];
    this.move = MOVES[this.profile.move];
    this.leftMs = this.profile.firstMs;
  }

  /** 0..1 through the wind-up (0 when not winding up). */
  public windupProgress(): number {
    return this.phase === 'windup'
      ? Math.min(1, Math.max(0, 1 - this.leftMs / this.profile.windupMs))
      : 0;
  }

  /** Multiplier on a hit from this tower. */
  public damageTaken(towerType: string): number {
    if (this.phase === 'active' && this.profile.move === 'plate') {
      return BOSS_RULES.PLATED_DAMAGE;
    }
    return this.learnt === towerType ? BOSS_RULES.ADAPTED_DAMAGE : 1;
  }

  /** Keep score of who is hurting it (Patient Zero learns from this). */
  public noteDamage(towerType: string, amount: number): void {
    this.hurtBy.set(towerType, (this.hurtBy.get(towerType) ?? 0) + amount);
  }

  public worstTower(): string | null {
    let worst: string | null = null;
    let most = 0;
    for (const [type, amount] of this.hurtBy) {
      if (amount > most) {
        worst = type;
        most = amount;
      }
    }
    return worst;
  }

  public learn(): void {
    this.learnt = this.worstTower();
    this.hurtBy.clear();
  }

  public food(): BossCompany[] {
    return this.field.company(this.profile.radius).filter(z => !z.isElite());
  }

  public update(deltaMs: number): void {
    if (this.profile.move === 'fury') {
      this.watchSibling();
      return;
    }
    this.leftMs -= deltaMs;
    switch (this.phase) {
      case 'walk':
        if (this.leftMs <= 0) {
          this.beginWindup();
        }
        break;
      case 'windup':
        if (this.move.brokenBy?.(this)) {
          this.breakOff(BOSS_RULES.BROKEN_MS);
        } else if (this.leftMs <= 0) {
          this.strike();
        }
        break;
      case 'active':
        if (this.move.hold && !this.move.hold(this)) {
          this.breakOff(
            this.profile.move === 'charge' ? BOSS_RULES.CRASH_MS : BOSS_RULES.BROKEN_MS
          );
        } else if (this.leftMs <= 0) {
          this.walkOn();
          this.tell('end');
        }
        break;
    }
  }

  private beginWindup(): void {
    if (this.move.ready && !this.move.ready(this)) {
      this.leftMs = 1000; // look again in a moment
      return;
    }
    this.phase = 'windup';
    this.leftMs = this.profile.windupMs;
    this.windupStartHealth = this.body.healthRatio();
    this.body.setPace(0.12);
    this.tell('windup');
  }

  private strike(): void {
    this.strikes++;
    this.body.setPace(1);
    this.move.strike(this);
    if (this.move.hold) {
      this.phase = 'active';
      this.leftMs = this.profile.lastsMs;
    } else {
      this.phase = 'walk';
      this.leftMs = this.profile.everyMs;
    }
    this.tell('strike');
  }

  private breakOff(staggerMs: number): void {
    this.walkOn();
    this.body.stagger(staggerMs);
    this.tell('broken');
  }

  private walkOn(): void {
    this.phase = 'walk';
    this.leftMs = this.profile.everyMs;
    this.body.setPace(1);
  }

  /** The Twins: the last one standing loses its temper for good. */
  private watchSibling(): void {
    if (this.strikes > 0) {
      return;
    }
    if (this.field.siblings() > 0) {
      this.hadSibling = true;
    } else if (this.hadSibling) {
      this.strikes = 1;
      this.phase = 'active';
      this.move.strike(this);
      this.tell('strike');
    }
  }
}
