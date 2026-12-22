import { dayBefore } from '../config/daily';
import { defaultStorage, type ProgressStorage } from './CampaignProgress';

const STORAGE_KEY = 'ztd.daily.v1';
/** Older days are dropped, so the record never grows without end. */
const KEEP_DAYS = 60;

/** Best daily score per date, kept on this device apart from the campaign save. */
export class DailyRecords {
  private readonly best: Record<string, number>;

  constructor(private readonly storage: ProgressStorage | null = defaultStorage()) {
    this.best = this.load();
  }

  public getBest(date: string): number {
    return this.best[date] ?? 0;
  }

  public hasPlayed(date: string): boolean {
    return date in this.best;
  }

  /** Returns true when this is the best score of that date so far. */
  public record(date: string, score: number): boolean {
    const beaten = !this.hasPlayed(date) || score > this.getBest(date);
    if (beaten) {
      this.best[date] = Math.max(0, Math.round(score));
      for (const old of Object.keys(this.best).sort().slice(0, -KEEP_DAYS)) {
        delete this.best[old];
      }
      this.save();
    }
    return beaten;
  }

  /** Days played in a row up to today (or up to yesterday, while today is still open). */
  public getStreak(today: string): number {
    let day = this.hasPlayed(today) ? today : dayBefore(today);
    let streak = 0;
    while (this.hasPlayed(day)) {
      streak++;
      day = dayBefore(day);
    }
    return streak;
  }

  private load(): Record<string, number> {
    const best: Record<string, number> = {};
    try {
      const parsed: unknown = JSON.parse(this.storage?.getItem(STORAGE_KEY) ?? '{}');
      for (const [date, score] of Object.entries(parsed ?? {})) {
        if (/^\d{4}-\d{2}-\d{2}$/.test(date) && typeof score === 'number' && score >= 0) {
          best[date] = score;
        }
      }
    } catch {
      // A broken record starts over
    }
    return best;
  }

  private save(): void {
    try {
      this.storage?.setItem(STORAGE_KEY, JSON.stringify(this.best));
    } catch {
      // Quota or blocked storage: the score still counts for this visit
    }
  }
}
