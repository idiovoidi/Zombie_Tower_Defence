import { BOSSES, type BossId } from '../../config/bosses';
import { GameConfig } from '../../config/gameConfig';
import type { TowerType } from '../../config/zombieResistances';
import { BossTell } from '../../renderers/zombies/BossTell';
import { EventBus, GameEvents } from '../../utils/EventBus';
import { Zombie } from '../Zombie';
import { type BossAct, type BossBody, BossBrain, type BossField } from './BossBrain';

const NOBODY: BossField = {
  company: () => [],
  jamTowers: () => 0,
  summon: () => undefined,
  siblings: () => 0,
};

/** One of the bosses in config/bosses: a Boss with its own look, name and move (see BossBrain). */
export class NamedBossZombie extends Zombie {
  private readonly id: BossId;
  private field: BossField = NOBODY;
  private brain: BossBrain;
  private readonly tell: BossTell;
  private arrived = false;

  constructor(x: number, y: number, wave: number, id: BossId) {
    super(GameConfig.ZOMBIE_TYPES.BOSS, x, y, wave, id);
    this.id = id;
    this.tell = new BossTell(BOSSES[id]);
    this.addChildAt(this.tell, 0);
    this.brain = this.newBrain();
  }

  private newBrain(): BossBrain {
    const body: BossBody = {
      healthRatio: () => this.getHealth() / Math.max(1, this.getMaxHealth()),
      isStunned: () => this.getMarks().stunned,
      isBogged: () => this.isBogged(),
      isCracked: () => this.getMarks().cracked,
      sealArmor: () => this.getMarks().seal(),
      mend: share => this.mend(share),
      setPace: pace => this.setPace(pace),
      stagger: ms => {
        this.getMarks().hold(ms);
        this.recalculateSpeed();
      },
      cloak: ms => this.cloak(ms),
    };
    // Read the field through `this`: it is only known once the boss is on the map
    const field: BossField = {
      company: radius => this.field.company(radius),
      jamTowers: (radius, ms) => this.field.jamTowers(radius, ms),
      summon: count => this.field.summon(count),
      siblings: () => this.field.siblings(),
    };
    return new BossBrain(this.id, body, field, act => this.onAct(act));
  }

  public setField(field: BossField | null): void {
    this.field = field ?? NOBODY;
  }

  public getBrain(): BossBrain {
    return this.brain;
  }

  public override init(x: number, y: number, wave: number): void {
    super.init(x, y, wave);
    const { health, speed } = BOSSES[this.id];
    this.scaleHealth(health);
    this.setCharacterPace(speed);
    this.arrived = false;
    this.brain = this.newBrain();
    this.tell.clear();
  }

  public override update(deltaTime: number): void {
    super.update(deltaTime);
    if (this.getIsDying()) {
      this.tell.clear();
      return;
    }
    if (!this.arrived) {
      this.arrived = true;
      this.playAbilityAnimation('arrive');
      this.emitAct('arrive');
    }
    this.brain.update(deltaTime);
    this.showPlates(this.brain.damageTaken('') < 1);
    this.tell.show(this.brain, this.getMarks().stunned, deltaTime);
  }

  public override getDamageModifier(towerType: TowerType | string): number {
    return super.getDamageModifier(towerType) * this.brain.damageTaken(towerType);
  }

  public override takeDamage(
    damage: number,
    towerType?: string,
    sourceX?: number,
    sourceY?: number
  ): number {
    const dealt = super.takeDamage(damage, towerType, sourceX, sourceY);
    if (towerType === 'Grenade') {
      this.crackArmor(); // an airstrike's bombs count too
    }
    if (towerType) {
      this.brain.noteDamage(towerType, dealt);
    }
    return dealt;
  }

  private onAct(act: BossAct): void {
    if (act === 'windup' || act === 'strike') {
      this.playAbilityAnimation('horde');
    }
    this.emitAct(act);
  }

  private emitAct(act: BossAct | 'arrive'): void {
    EventBus.getInstance().emit(GameEvents.BOSS_ACT, {
      boss: this.id,
      act,
      x: this.position.x,
      y: this.position.y,
      learnt: this.brain.learnt,
    });
  }
}
