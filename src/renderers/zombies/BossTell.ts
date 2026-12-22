import { Graphics } from 'pixi.js';
import type { BossProfile } from '../../config/bosses';
import type { BossBrain } from '../../objects/zombies/BossBrain';
import { towerArt } from '../towers/towerArt';

/** Ring for moves that only concern the boss itself. */
const SELF_RADIUS = 40;
const HEAD_Y = -52;

/**
 * What a named boss is up to, drawn on the ground under it: a circle that fills while it winds up
 * (as wide as the move reaches), the reach of a move that is running, stars while it is dazed and
 * a ring in the colour of the tower Patient Zero has learnt.
 */
export class BossTell extends Graphics {
  private clock = 0;
  private drawn = false;

  constructor(private readonly profile: BossProfile) {
    super();
    this.eventMode = 'none';
  }

  public override clear(): this {
    this.drawn = false;
    return super.clear();
  }

  public show(brain: BossBrain, dazed: boolean, deltaMs: number): void {
    this.clock += deltaMs;
    const { color, radius, move } = this.profile;
    const ring = radius > 0 ? radius : SELF_RADIUS;
    if (this.drawn) {
      this.clear();
    }
    if (brain.phase === 'windup') {
      const t = brain.windupProgress();
      this.circle(0, 0, ring).fill({ color, alpha: 0.08 });
      this.circle(0, 0, ring * t).fill({ color, alpha: 0.2 });
      this.circle(0, 0, ring).stroke({ width: 3, color, alpha: 0.55 + 0.4 * t });
      this.drawn = true;
    } else if (brain.phase === 'active' && move === 'charge') {
      for (let i = 0; i < 5; i++) {
        const drift = ((this.clock / 260 + i / 5) % 1) * 40;
        this.circle((i - 2) * 9, 20 - drift * 0.3, 4 + drift * 0.16).fill({
          color: 0xb9a88a,
          alpha: 0.5 - drift * 0.011,
        });
      }
      this.drawn = true;
    } else if (brain.phase === 'active' && move === 'fury') {
      this.circle(0, 6, 30 + 3 * Math.sin(this.clock / 90)).stroke({ width: 4, color, alpha: 0.6 });
      this.drawn = true;
    }
    if (brain.learnt !== null) {
      const learnt = towerArt(brain.learnt).color;
      this.circle(0, 6, 34).fill({ color: learnt, alpha: 0.16 });
      this.circle(0, 6, 34).stroke({ width: 3, color: learnt, alpha: 0.85 });
      this.drawn = true;
    }
    if (dazed) {
      for (let i = 0; i < 4; i++) {
        const a = this.clock / 220 + (i * Math.PI) / 2;
        this.circle(Math.cos(a) * 17, HEAD_Y + Math.sin(a) * 5, 2.8).fill(0xffe58a);
      }
      this.drawn = true;
    }
  }
}
