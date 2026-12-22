import { describe, expect, it, vi } from 'vitest';
import { BOSS_RULES, BOSSES, type BossId } from '../src/config/bosses';
import { levelBoss } from '../src/config/levelThemes';
import { CAMPAIGN_ORDER, LevelManager } from '../src/managers/LevelManager';
import { MapManager } from '../src/managers/MapManager';
import { countByType, planWave } from '../src/managers/wavePlanner';
import { type BossAct, BossBrain, type BossCompany } from '../src/objects/zombies/BossBrain';
import { bossShout } from '../src/renderers/CombatRenderer';
import { announceWaveStart, previewWave } from '../src/ui/waveAnnouncement';

vi.mock('pixi.js');

/** A brain with a body and surroundings the test can poke. */
function rig(id: BossId) {
  const body = {
    health: 1,
    stunned: false,
    bogged: false,
    cracked: false,
    pace: 1,
    staggered: 0,
    cloaked: 0,
  };
  const field = { siblings: 0, summoned: 0, jammed: 0 };
  const company: Array<BossCompany & { pace: number; eaten: boolean; hidden: number }> = [];
  const acts: BossAct[] = [];
  const brain = new BossBrain(
    id,
    {
      healthRatio: () => body.health,
      isStunned: () => body.stunned,
      isBogged: () => body.bogged,
      isCracked: () => body.cracked,
      sealArmor: () => {
        body.cracked = false;
      },
      mend: share => {
        body.health = Math.min(1, body.health + share);
      },
      setPace: pace => {
        body.pace = pace;
      },
      stagger: ms => {
        body.staggered = ms;
      },
      cloak: ms => {
        body.cloaked = ms;
      },
    },
    {
      company: () => company.filter(z => !z.eaten),
      jamTowers: () => ++field.jammed,
      summon: count => {
        field.summoned += count;
      },
      siblings: () => field.siblings,
    },
    act => acts.push(act)
  );
  const add = (elite = false) => {
    const z = {
      pace: 1,
      eaten: false,
      hidden: 0,
      isElite: () => elite,
      mend: () => undefined,
      hurry(pace: number) {
        z.pace = pace;
      },
      cloak(ms: number) {
        z.hidden = ms;
      },
      swallow() {
        z.eaten = true;
      },
    };
    company.push(z);
    return z;
  };
  const { firstMs, windupMs } = BOSSES[id];
  return {
    brain,
    body,
    field,
    acts,
    add,
    toWindup: () => brain.update(firstMs),
    toStrike: () => {
      brain.update(firstMs);
      brain.update(windupMs);
    },
  };
}

describe('boss moves', () => {
  it('winds up in the open before it strikes, and slows down to do it', () => {
    const r = rig('landlord');
    r.toWindup();
    expect(r.brain.phase).toBe('windup');
    expect(r.body.pace).toBeLessThan(0.5);
    expect(r.field.summoned).toBe(0);
    r.brain.update(BOSSES.landlord.windupMs);
    expect(r.field.summoned).toBe(BOSS_RULES.EVICT_BASE);
    expect(r.body.pace).toBe(1);
    expect(r.acts).toEqual(['windup', 'strike']);
  });

  it('the whistle speeds the pack up, and a stun in the wind-up stops it', () => {
    const lands = rig('sergeant');
    const runner = lands.add();
    lands.toStrike();
    expect(runner.pace).toBe(BOSS_RULES.RALLY_PACE);

    const stopped = rig('sergeant');
    const walker = stopped.add();
    stopped.toWindup();
    stopped.body.stunned = true;
    stopped.brain.update(100);
    expect(walker.pace).toBe(1);
    expect(stopped.acts).toEqual(['windup', 'broken']);
    expect(stopped.body.staggered).toBe(BOSS_RULES.BROKEN_MS);
  });

  it('waits when a move would do nothing', () => {
    const r = rig('sergeant');
    r.toStrike();
    expect(r.acts).toEqual([]);
  });

  it('Old Antlers hides itself and whoever is close', () => {
    const r = rig('antlers');
    const friend = r.add();
    r.toStrike();
    expect(r.body.cloaked).toBe(BOSSES.antlers.lastsMs);
    expect(friend.hidden).toBe(BOSSES.antlers.lastsMs);
  });

  it('a charge runs its course on a clear road and crashes in sludge', () => {
    const clear = rig('roadkill');
    clear.toStrike();
    expect(clear.body.pace).toBe(BOSS_RULES.CHARGE_PACE);
    clear.brain.update(BOSSES.roadkill.lastsMs);
    expect(clear.body.pace).toBe(1);
    expect(clear.acts).toEqual(['windup', 'strike', 'end']);

    const crash = rig('roadkill');
    crash.toStrike();
    crash.body.bogged = true;
    crash.brain.update(16);
    expect(crash.body.staggered).toBe(BOSS_RULES.CRASH_MS);
    expect(crash.acts.slice(-1)[0]).toBe('broken');
  });

  it('plates soak up hits until a grenade cracks them', () => {
    const r = rig('ironside');
    r.body.cracked = true; // an old crack doesn't count against fresh plates
    r.toStrike();
    expect(r.body.cracked).toBe(false);
    expect(r.brain.damageTaken('Sniper')).toBe(BOSS_RULES.PLATED_DAMAGE);
    r.body.cracked = true;
    r.brain.update(16);
    expect(r.brain.damageTaken('Sniper')).toBe(1);
    expect(r.acts.slice(-1)[0]).toBe('broken');
  });

  it('a hard hit ruins the weld, a light one does not', () => {
    const hard = rig('foreman');
    hard.body.health = 0.6;
    hard.toWindup();
    hard.body.health -= BOSS_RULES.WELD_BREAK + 0.01;
    hard.brain.update(16);
    expect(hard.acts).toEqual(['windup', 'broken']);

    const light = rig('foreman');
    light.body.health = 0.6;
    light.toStrike();
    expect(light.body.health).toBeCloseTo(0.6 + BOSS_RULES.WELD_SELF);
  });

  it('the last twin runs, but only once it has lost the other', () => {
    const r = rig('twins');
    r.brain.update(16);
    expect(r.body.pace).toBe(1);
    r.field.siblings = 1;
    r.brain.update(16);
    r.field.siblings = 0;
    r.brain.update(16);
    expect(r.body.pace).toBe(BOSS_RULES.FURY_PACE);
  });

  it('the Bog Mother eats small ones only, and goes hungry without them', () => {
    const r = rig('bogmother');
    r.body.health = 0.5;
    const tank = r.add(true);
    r.toStrike();
    expect(r.acts).toEqual([]);
    const small = r.add();
    r.brain.update(1000);
    r.brain.update(BOSSES.bogmother.windupMs);
    expect(small.eaten).toBe(true);
    expect(tank.eaten).toBe(false);
    expect(r.body.health).toBeCloseTo(0.5 + BOSS_RULES.DEVOUR_HEAL);
  });

  it('Patient Zero learns the tower that hurt it most, and forgets the last one', () => {
    const r = rig('zero');
    r.brain.noteDamage('Sniper', 300);
    r.brain.noteDamage('Tesla', 100);
    r.toStrike();
    expect(r.brain.damageTaken('Sniper')).toBe(BOSS_RULES.ADAPTED_DAMAGE);
    expect(r.brain.damageTaken('Tesla')).toBe(1);
    r.brain.noteDamage('Tesla', 50);
    r.brain.update(BOSSES.zero.everyMs);
    r.brain.update(BOSSES.zero.windupMs);
    expect(r.brain.damageTaken('Sniper')).toBe(1);
    expect(r.brain.damageTaken('Tesla')).toBe(BOSS_RULES.ADAPTED_DAMAGE);
  });
});

describe('bosses in the campaign', () => {
  const levels = new LevelManager(new MapManager());
  const finite = CAMPAIGN_ORDER.filter(id => levels.getLevel(id)?.totalWaves !== undefined);

  it('every sector ends on its own', () => {
    const bosses = finite.map(id => {
      const last = levels.getLevel(id)?.totalWaves ?? 0;
      const boss = countByType(planWave(id, last, 1).squads).find(g => g.boss)?.boss;
      expect(boss, id).toBe(levelBoss(id));
      return boss;
    });
    expect(new Set(bosses).size).toBe(finite.length);
  });

  it('Endless Siege borrows them', () => {
    const met = new Set<string>();
    for (let wave = 5; wave <= 120; wave += 5) {
      for (const group of countByType(planWave('level8', wave, 1).squads)) {
        if (group.boss) met.add(group.boss);
      }
    }
    expect(met.size).toBeGreaterThan(5);
  });

  it('goes by name in the preview and the banner', () => {
    const groups = [
      { type: 'Swarm', count: 20 },
      { type: 'Boss', count: 1, boss: 'landlord' as const },
    ];
    expect(previewWave(15, groups, 15)?.rows[0]).toMatchObject({ label: 'LANDLORD', elite: true });
    expect(announceWaveStart(15, groups).subtitle).toBe('THE LANDLORD');
  });

  it('shouts what happened', () => {
    expect(bossShout('stop', 'STOP!', 'strike', null)).toBe('STOP!');
    expect(bossShout('charge', 'CHARGE!', 'broken', null)).toBe('CRASH!');
    expect(bossShout('adapt', 'ADAPTED!', 'strike', 'Sniper')).toBe('SHRUGS OFF SNIPER');
    expect(bossShout('stop', 'STOP!', 'windup', null)).toBeNull();
  });
});
