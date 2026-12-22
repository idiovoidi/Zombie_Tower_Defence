import { COMBOS, type ZombieMarks } from '../../config/combos';

/** The combo marks on one zombie (slimed, stunned, cracked, lit), each on its own game-time timer. */
export class MarkState implements ZombieMarks {
  private slimeMs = 0;
  private stunMs = 0;
  private immuneMs = 0;
  private crackMs = 0;
  private litMs = 0;

  public get slimed(): boolean {
    return this.slimeMs > 0;
  }

  public get stunned(): boolean {
    return this.stunMs > 0;
  }

  public get cracked(): boolean {
    return this.crackMs > 0;
  }

  public get lit(): boolean {
    return this.litMs > 0;
  }

  /** Standing in a Floodlight. */
  public light(durationMs: number): void {
    this.litMs = Math.max(this.litMs, durationMs);
  }

  public slime(durationMs: number = COMBOS.SLIME_MS): void {
    this.slimeMs = Math.max(this.slimeMs, durationMs);
  }

  /** A flare-up burns the slime away. */
  public clearSlime(): void {
    this.slimeMs = 0;
  }

  public crack(durationMs: number = COMBOS.CRACK_MS): void {
    this.crackMs = Math.max(this.crackMs, durationMs);
  }

  /** Returns true when the stun took (a zombie just stunned is immune for a moment). */
  public stun(durationMs: number): boolean {
    if (this.stunMs > 0 || this.immuneMs > 0 || durationMs <= 0) {
      return false;
    }
    this.stunMs = durationMs;
    return true;
  }

  /** A plated boss: grenades have to start over. */
  public seal(): void {
    this.crackMs = 0;
  }

  /** Stunned for at least this long, whatever stun it just had (a boss whose move was broken). */
  public hold(durationMs: number): void {
    this.immuneMs = 0;
    this.stunMs = Math.max(this.stunMs, durationMs);
  }

  /** Count down. Returns true when a stun just ended. */
  public update(deltaMs: number): boolean {
    this.slimeMs = Math.max(0, this.slimeMs - deltaMs);
    this.crackMs = Math.max(0, this.crackMs - deltaMs);
    this.litMs = Math.max(0, this.litMs - deltaMs);
    this.immuneMs = Math.max(0, this.immuneMs - deltaMs);
    if (this.stunMs <= 0) {
      return false;
    }
    this.stunMs -= deltaMs;
    if (this.stunMs > 0) {
      return false;
    }
    this.stunMs = 0;
    this.immuneMs = COMBOS.STUN_IMMUNE_MS;
    return true;
  }

  public reset(): void {
    this.slimeMs = 0;
    this.stunMs = 0;
    this.immuneMs = 0;
    this.crackMs = 0;
    this.litMs = 0;
  }
}
