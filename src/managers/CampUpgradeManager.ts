import type { ProgressStorage } from './CampaignProgress';

/**
 * The camp: permanent upgrades bought with campaign stars. They apply to every level, are saved
 * between visits and can be handed back at any time for a full refund.
 */

export type CampUpgradeId = 'walls' | 'scavengers' | 'cache' | 'workshop' | 'radio';

export interface CampUpgrade {
  id: CampUpgradeId;
  name: string;
  /** What one level does. */
  description: string;
}

export const CAMP_MAX_LEVEL = 3;
/** Stars for level 1, 2 and 3. Everything maxed takes all 30 campaign stars. */
const CAMP_LEVEL_COST: readonly number[] = [1, 2, 3];

const CAMP_EFFECTS = {
  LIVES_PER_WALLS: 10,
  REWARD_PER_SCAVENGERS: 0.08,
  MONEY_PER_CACHE: 75,
  DISCOUNT_PER_WORKSHOP: 0.04,
  CALL_IN_DISCOUNT_PER_RADIO: 0.12,
  CALL_IN_COOLDOWN_PER_RADIO: 0.1,
} as const;

export const CAMP_UPGRADES: readonly CampUpgrade[] = [
  { id: 'walls', name: 'High walls', description: '+10 survivors at the start of a level' },
  { id: 'scavengers', name: 'Scavengers', description: '+8% money from kills' },
  { id: 'cache', name: 'Supply cache', description: '+$75 to start with' },
  { id: 'workshop', name: 'Workshop', description: 'Towers cost 4% less' },
  { id: 'radio', name: 'Radio mast', description: 'Call-ins 12% cheaper, back 10% sooner' },
];

const STORAGE_KEY = 'ztd.camp.v1';

function defaultStorage(): ProgressStorage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null; // blocked storage: upgrades last for this visit only
  }
}

export class CampUpgradeManager {
  private readonly levels = new Map<CampUpgradeId, number>();
  private readonly listeners: Array<() => void> = [];

  constructor(
    /** Stars earned across the campaign. */
    private readonly starsEarned: () => number,
    private readonly storage: ProgressStorage | null = defaultStorage()
  ) {
    this.load();
  }

  public getLevel(id: CampUpgradeId): number {
    return this.levels.get(id) ?? 0;
  }

  /** Every upgrade with its level. */
  public getLevels(): Record<CampUpgradeId, number> {
    return {
      walls: this.getLevel('walls'),
      scavengers: this.getLevel('scavengers'),
      cache: this.getLevel('cache'),
      workshop: this.getLevel('workshop'),
      radio: this.getLevel('radio'),
    };
  }

  /** Stars for the next level, or null at the top. */
  public getNextCost(id: CampUpgradeId): number | null {
    return CAMP_LEVEL_COST[this.getLevel(id)] ?? null;
  }

  public getStarsSpent(): number {
    let spent = 0;
    for (const level of this.levels.values()) {
      for (let i = 0; i < level; i++) {
        spent += CAMP_LEVEL_COST[i];
      }
    }
    return spent;
  }

  public getStarsFree(): number {
    return Math.max(0, this.starsEarned() - this.getStarsSpent());
  }

  public canBuy(id: CampUpgradeId): boolean {
    const cost = this.getNextCost(id);
    return cost !== null && cost <= this.getStarsFree();
  }

  public buy(id: CampUpgradeId): boolean {
    if (!this.canBuy(id)) {
      return false;
    }
    this.levels.set(id, this.getLevel(id) + 1);
    this.changed();
    return true;
  }

  /** Hand everything back and get every star to spend again. */
  public refundAll(): void {
    this.levels.clear();
    this.changed();
  }

  public onChange(listener: () => void): void {
    this.listeners.push(listener);
  }

  public getStartingLivesBonus(): number {
    return this.getLevel('walls') * CAMP_EFFECTS.LIVES_PER_WALLS;
  }

  public getStartingMoneyBonus(): number {
    return this.getLevel('cache') * CAMP_EFFECTS.MONEY_PER_CACHE;
  }

  /** Kill-reward multiplier (1 = no bonus). */
  public getRewardMultiplier(): number {
    return 1 + this.getLevel('scavengers') * CAMP_EFFECTS.REWARD_PER_SCAVENGERS;
  }

  /** Tower price multiplier (1 = full price). */
  public getTowerCostMultiplier(): number {
    return 1 - this.getLevel('workshop') * CAMP_EFFECTS.DISCOUNT_PER_WORKSHOP;
  }

  public getCallInCostMultiplier(): number {
    return 1 - this.getLevel('radio') * CAMP_EFFECTS.CALL_IN_DISCOUNT_PER_RADIO;
  }

  public getCallInCooldownMultiplier(): number {
    return 1 - this.getLevel('radio') * CAMP_EFFECTS.CALL_IN_COOLDOWN_PER_RADIO;
  }

  private changed(): void {
    try {
      this.storage?.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(this.levels)));
    } catch {
      // Quota or blocked storage: the upgrade still counts for this visit
    }
    for (const listener of this.listeners) {
      listener();
    }
  }

  private load(): void {
    try {
      const saved = JSON.parse(this.storage?.getItem(STORAGE_KEY) ?? '{}') as Record<
        string,
        unknown
      >;
      for (const { id } of CAMP_UPGRADES) {
        const level = saved[id];
        if (typeof level === 'number' && Number.isInteger(level) && level > 0) {
          this.levels.set(id, Math.min(CAMP_MAX_LEVEL, level));
        }
      }
    } catch {
      this.levels.clear();
    }
    // Saved levels can't be worth more than the stars behind them (an edited or partial save)
    if (this.getStarsSpent() > this.starsEarned()) {
      this.levels.clear();
    }
  }
}
