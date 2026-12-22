import type { BossId } from './bosses';
import { GameConfig } from './gameConfig';

/**
 * What each campaign level throws at the player: its own enemy, its own mix and its own named
 * set-pieces. managers/wavePlanner turns this into packs of zombies.
 */

export interface RosterEntry {
  type: string;
  /** First wave it can turn up on. */
  from: number;
  /** Share of an ordinary wave. */
  weight: number;
}

/** [type, share of the budget] or [type, fixed number of them]. `boss` names a Boss (config/bosses). */
export type SpecialPart = { type: string; share?: number; count?: number; boss?: BossId };

export interface SpecialWave {
  title: string;
  parts: SpecialPart[];
  /** Budget multiplier (default SPECIAL_BUDGET). */
  budget?: number;
}

export interface LevelTheme {
  /** The one thing to plan for, shown on the level card and the briefing. */
  threat: string;
  /** Zombie type the level is known for. */
  signature: string;
  /** Size of its waves against the difficulty's normal (default 1), for maps that flatter or punish. */
  pressure?: number;
  roster: RosterEntry[];
  specials: Readonly<Record<number, SpecialWave>>;
}

const T = GameConfig.ZOMBIE_TYPES;

export const LEVEL_THEMES: Readonly<Record<string, LevelTheme>> = {
  // Training Grounds: one new idea at a time
  level1: {
    threat: 'Walkers and runners. Learn the ropes.',
    signature: T.BASIC,
    pressure: 0.62,
    roster: [
      { type: T.BASIC, from: 1, weight: 5 },
      { type: T.FAST, from: 2, weight: 2 },
      { type: T.SWARM, from: 5, weight: 2 },
      { type: T.TANK, from: 7, weight: 1 },
    ],
    specials: {
      4: { title: 'FIRST SPRINT', parts: [{ type: T.FAST, share: 1 }] },
      6: {
        title: 'HERE COMES A BIG ONE',
        parts: [
          { type: T.TANK, count: 1 },
          { type: T.BASIC, share: 1 },
        ],
      },
      10: {
        title: 'GRADUATION DAY',
        parts: [
          { type: T.BOSS, count: 1, boss: 'sergeant' },
          { type: T.SWARM, share: 0.5 },
          { type: T.BASIC, share: 0.5 },
        ],
      },
    },
  },
  // Forest Path: things you can't see
  level2: {
    threat: 'Stalkers hide until they are close. A Floodlight, slime or a close tower finds them.',
    signature: T.STEALTH,
    pressure: 1.1,
    roster: [
      { type: T.BASIC, from: 1, weight: 3 },
      { type: T.STEALTH, from: 3, weight: 3 },
      { type: T.FAST, from: 2, weight: 1.5 },
      { type: T.TANK, from: 8, weight: 1 },
    ],
    specials: {
      3: { title: 'SHAPES IN THE TREES', parts: [{ type: T.STEALTH, share: 1 }] },
      7: {
        title: 'THE FOG ROLLS IN',
        parts: [
          { type: T.STEALTH, share: 0.7 },
          { type: T.SWARM, share: 0.3 },
        ],
      },
      12: {
        title: 'THE FOREST EMPTIES',
        parts: [
          { type: T.BOSS, count: 1, boss: 'antlers' },
          { type: T.STEALTH, share: 0.5 },
          { type: T.FAST, share: 0.25 },
          { type: T.TANK, share: 0.25 },
        ],
      },
    },
  },
  // The Long Road: speed
  level7: {
    threat: 'Runners in packs. Build where the road doubles back.',
    signature: T.FAST,
    pressure: 0.86,
    roster: [
      { type: T.FAST, from: 1, weight: 4 },
      { type: T.BASIC, from: 1, weight: 2 },
      { type: T.SWARM, from: 4, weight: 2 },
      { type: T.ARMORED, from: 8, weight: 1.5 },
    ],
    specials: {
      5: { title: 'STAMPEDE', parts: [{ type: T.FAST, share: 1 }] },
      10: {
        title: 'ROADBLOCK',
        parts: [
          { type: T.ARMORED, share: 0.6 },
          { type: T.FAST, share: 0.4 },
        ],
      },
      15: {
        title: 'THE BIG STAMPEDE',
        parts: [
          { type: T.BOSS, count: 1, boss: 'roadkill' },
          { type: T.FAST, share: 0.7 },
          { type: T.SWARM, share: 0.3 },
        ],
      },
    },
  },
  // The Crossroads: a bit of everything, on three lanes
  level9: {
    threat: 'Packs pick a lane and stick to it. Cover all three.',
    signature: T.BASIC,
    pressure: 0.86,
    roster: [
      { type: T.BASIC, from: 1, weight: 3 },
      { type: T.FAST, from: 1, weight: 2 },
      { type: T.SWARM, from: 3, weight: 2 },
      { type: T.ARMORED, from: 6, weight: 1.5 },
      { type: T.STEALTH, from: 9, weight: 1.5 },
    ],
    specials: {
      5: {
        title: 'THREE AT ONCE',
        parts: [
          { type: T.SWARM, share: 0.5 },
          { type: T.BASIC, share: 0.5 },
        ],
      },
      9: {
        title: 'HEAVY TRAFFIC',
        parts: [
          { type: T.TANK, share: 0.6 },
          { type: T.FAST, share: 0.4 },
        ],
      },
      14: {
        title: 'GRIDLOCK',
        parts: [
          { type: T.BOSS, count: 1, boss: 'lollipop' },
          { type: T.ARMORED, share: 0.4 },
          { type: T.BASIC, share: 0.6 },
        ],
      },
    },
  },
  // Urban Maze: crowds
  level3: {
    threat: 'Swarms pour out of the buildings. Area damage or nothing.',
    signature: T.SWARM,
    pressure: 0.8,
    roster: [
      { type: T.SWARM, from: 1, weight: 4 },
      { type: T.BASIC, from: 1, weight: 2 },
      { type: T.FAST, from: 3, weight: 1.5 },
      { type: T.ARMORED, from: 7, weight: 1.5 },
    ],
    specials: {
      5: { title: 'EVICTION', parts: [{ type: T.SWARM, share: 1 }] },
      10: {
        title: 'RIOT SQUAD',
        parts: [
          { type: T.ARMORED, share: 0.7 },
          { type: T.SWARM, share: 0.3 },
        ],
      },
      15: {
        title: 'RUSH HOUR',
        budget: 1,
        parts: [
          { type: T.BOSS, count: 1, boss: 'landlord' },
          { type: T.SWARM, share: 0.7 },
          { type: T.FAST, share: 0.3 },
        ],
      },
    },
  },
  // Switchback Hill: armor
  level10: {
    threat: 'Armor bounces bullets. Crack it with grenades first.',
    signature: T.ARMORED,
    pressure: 2.2,
    roster: [
      { type: T.ARMORED, from: 2, weight: 3.5 },
      { type: T.BASIC, from: 1, weight: 2 },
      { type: T.FAST, from: 1, weight: 1.5 },
      { type: T.TANK, from: 9, weight: 1.5 },
    ],
    specials: {
      6: { title: 'IRON COLUMN', parts: [{ type: T.ARMORED, share: 1 }] },
      11: {
        title: 'UPHILL PUSH',
        budget: 1.4,
        parts: [
          { type: T.BOSS, count: 1 },
          { type: T.TANK, share: 0.6 },
          { type: T.ARMORED, share: 0.4 },
        ],
      },
      16: {
        title: 'THE SIEGE TRAIN',
        budget: 1.5,
        parts: [
          { type: T.BOSS, count: 1, boss: 'ironside' },
          { type: T.ARMORED, share: 0.6 },
          { type: T.TANK, share: 0.4 },
        ],
      },
    },
  },
  // Factory Complex: machines
  level4: {
    threat: 'Machines ignore fire. Tesla is worth every dollar here.',
    signature: T.MECHANICAL,
    pressure: 1.25,
    roster: [
      { type: T.MECHANICAL, from: 2, weight: 4 },
      { type: T.BASIC, from: 1, weight: 2 },
      { type: T.SWARM, from: 4, weight: 1.5 },
      { type: T.ARMORED, from: 8, weight: 1.5 },
    ],
    specials: {
      5: { title: 'PRODUCTION LINE', parts: [{ type: T.MECHANICAL, share: 1 }] },
      10: {
        title: 'NIGHT SHIFT',
        parts: [
          { type: T.STEALTH, share: 0.5 },
          { type: T.MECHANICAL, share: 0.5 },
        ],
      },
      14: {
        title: 'OVERTIME',
        parts: [
          { type: T.TANK, share: 0.4 },
          { type: T.MECHANICAL, share: 0.6 },
        ],
      },
      18: {
        title: 'TOTAL RECALL',
        budget: 1,
        parts: [
          { type: T.BOSS, count: 1, boss: 'foreman' },
          { type: T.NECRO_TANK, count: 1 },
          { type: T.MECHANICAL, share: 1 },
        ],
      },
    },
  },
  // Twin Forks: heavies with escorts
  level11: {
    threat: 'Tanks wreck towers, their escorts take the other fork.',
    signature: T.TANK,
    pressure: 0.95,
    roster: [
      { type: T.TANK, from: 3, weight: 3.5 },
      { type: T.BASIC, from: 1, weight: 2 },
      { type: T.FAST, from: 1, weight: 2 },
      { type: T.SWARM, from: 5, weight: 1.5 },
      { type: T.STEALTH, from: 9, weight: 1 },
    ],
    specials: {
      6: {
        title: 'DEMOLITION CREW',
        parts: [
          { type: T.TANK, share: 0.7 },
          { type: T.SWARM, share: 0.3 },
        ],
      },
      12: {
        title: 'PINCER',
        parts: [
          { type: T.FAST, share: 0.5 },
          { type: T.TANK, share: 0.5 },
        ],
      },
      16: {
        title: 'THE GRAVEDIGGER',
        parts: [
          { type: T.NECRO_TANK, count: 1 },
          { type: T.TANK, share: 1 },
        ],
      },
      20: {
        title: 'BOTH ROADS',
        parts: [
          { type: T.BOSS, count: 2, boss: 'twins' },
          { type: T.TANK, share: 0.6 },
          { type: T.FAST, share: 0.4 },
        ],
      },
    },
  },
  // Toxic Swamp: the dead don't stay dead
  level5: {
    threat: 'Necro Tanks raise the bodies around them. Burn them fast.',
    signature: T.NECRO_TANK,
    pressure: 1.42,
    roster: [
      { type: T.SWARM, from: 1, weight: 3 },
      { type: T.BASIC, from: 1, weight: 2 },
      { type: T.STEALTH, from: 4, weight: 2 },
      { type: T.TANK, from: 6, weight: 1.5 },
      { type: T.ARMORED, from: 10, weight: 1 },
    ],
    specials: {
      6: {
        title: 'SOMETHING IN THE WATER',
        parts: [
          { type: T.STEALTH, share: 0.6 },
          { type: T.SWARM, share: 0.4 },
        ],
      },
      10: {
        title: 'THE DEAD RISE',
        parts: [
          { type: T.NECRO_TANK, count: 1 },
          { type: T.SWARM, share: 0.8 },
        ],
      },
      15: {
        title: 'THEY RISE AGAIN',
        parts: [
          { type: T.NECRO_TANK, count: 1 },
          { type: T.BASIC, share: 1 },
        ],
      },
      20: {
        title: 'LOW TIDE',
        parts: [
          { type: T.BOSS, count: 1, boss: 'bogmother' },
          { type: T.NECRO_TANK, count: 1 },
          { type: T.SWARM, share: 0.6 },
          { type: T.STEALTH, share: 0.4 },
        ],
      },
    },
  },
  // Secret Laboratory: every experiment at once
  level6: {
    threat: 'Every experiment they ever ran. Bring every tower you have.',
    signature: T.BOSS,
    pressure: 1.2,
    roster: [
      { type: T.BASIC, from: 1, weight: 1.5 },
      { type: T.FAST, from: 1, weight: 1.5 },
      { type: T.STEALTH, from: 3, weight: 2 },
      { type: T.MECHANICAL, from: 5, weight: 2 },
      { type: T.ARMORED, from: 7, weight: 2 },
      { type: T.SWARM, from: 4, weight: 1.5 },
      { type: T.TANK, from: 10, weight: 1.5 },
    ],
    specials: {
      6: {
        title: 'SUBJECTS ESCAPED',
        parts: [
          { type: T.STEALTH, share: 0.5 },
          { type: T.FAST, share: 0.5 },
        ],
      },
      11: {
        title: 'PROTOTYPE',
        parts: [
          { type: T.BOSS, count: 1 },
          { type: T.MECHANICAL, share: 0.8 },
        ],
      },
      16: {
        title: 'CONTAINMENT LOST',
        parts: [
          { type: T.NECRO_TANK, count: 1 },
          { type: T.ARMORED, share: 1 },
        ],
      },
      22: {
        title: 'PATIENT ZERO',
        parts: [
          { type: T.BOSS, count: 1, boss: 'zero' },
          { type: T.NECRO_TANK, count: 1 },
          { type: T.STEALTH, share: 0.3 },
          { type: T.MECHANICAL, share: 0.3 },
          { type: T.SWARM, share: 0.4 },
        ],
      },
    },
  },
};

/** Endless Siege borrows a different level's enemy every five waves. */
export const ENDLESS_LEVEL = 'level8';
export const ENDLESS_BLOCK = 5;
export const ENDLESS_ROTATION: readonly string[] = [
  'level1',
  'level7',
  'level3',
  'level2',
  'level10',
  'level4',
  'level11',
  'level5',
  'level6',
];

/** The boss a level ends on. */
export function levelBoss(levelId: string): BossId | null {
  const specials = LEVEL_THEMES[levelId]?.specials ?? {};
  const last = Math.max(0, ...Object.keys(specials).map(Number));
  return specials[last]?.parts.find(part => part.boss)?.boss ?? null;
}

export function levelThreat(levelId: string): string | null {
  return levelId === ENDLESS_LEVEL
    ? 'A new enemy every five waves, and no last one.'
    : (LEVEL_THEMES[levelId]?.threat ?? null);
}
