import type { BarrierKind } from './barrierArt';

/**
 * Where things stand inside the survivor camp, in camp-local units (0,0 = the end of the road).
 * The wall runs x -68..68, y -60..60 with the gate on the left (y -27..27). The drawing and the
 * animated layer both read these, so flames, lights and people line up with what is under them.
 */

export interface CampPt {
  readonly x: number;
  readonly y: number;
}

export const CAMP_WALL = { LEFT: -66, RIGHT: 66, TOP: -48, BOTTOM: 62, GATE: 28 } as const;
export const CAMP_FIRE: CampPt = { x: -8, y: 18 };
/** Watchtower by the gate: feet on y, deck LIFT above it. */
export const CAMP_TOWER = { x: -48, y: -22, lift: 34 } as const;
export const CAMP_FLAG = { x: -28, y: -12, height: 76 } as const;
export const CAMP_NEST: CampPt = { x: -44, y: 46 };
/** Lanterns on the two gate posts. */
export const CAMP_LANTERNS: readonly CampPt[] = [
  { x: CAMP_WALL.LEFT, y: -62 },
  { x: CAMP_WALL.LEFT, y: 2 },
];
export const CAMP_RADIO: CampPt = { x: 52, y: 2 };

/** Height of the radio mast at each upgrade level. */
export function radioMastHeight(level: number): number {
  return 34 + level * 13;
}

/** Permanent camp upgrades bought with stars, shown standing in the camp. */
export interface CampLevels {
  walls: number;
  scavengers: number;
  cache: number;
  workshop: number;
  radio: number;
}

export const NO_CAMP_LEVELS: CampLevels = {
  walls: 0,
  scavengers: 0,
  cache: 0,
  workshop: 0,
  radio: 0,
};

/** The building everybody is defending. */
export type HomeKind =
  | 'house'
  | 'cabin'
  | 'diner'
  | 'command'
  | 'shop'
  | 'adobe'
  | 'depot'
  | 'barn'
  | 'stilts'
  | 'module';

export interface CampStyle {
  home: HomeKind;
  wall: BarrierKind;
  wallColor: number;
  yard: number;
  /** Where people walk. */
  worn: number;
  /** Tents, awnings and tarps. */
  cloth: number;
}

const CLASSIC: CampStyle = {
  home: 'house',
  wall: 'planks',
  wallColor: 0x9a7448,
  yard: 0x6f6a3c,
  worn: 0x9b8150,
  cloth: 0x66743d,
};

const STYLES: Readonly<Record<string, CampStyle>> = {
  forked: CLASSIC,
  forest: {
    home: 'cabin',
    wall: 'stakes',
    wallColor: 0x8a6238,
    yard: 0x3d4a30,
    worn: 0x6e5636,
    cloth: 0x4f7048,
  },
  highway: {
    home: 'diner',
    wall: 'tyres',
    wallColor: 0x35373a,
    yard: 0xa78150,
    worn: 0xc49e66,
    cloth: 0xb5533a,
  },
  crossroads: {
    home: 'command',
    wall: 'sandbags',
    wallColor: 0xb29c70,
    yard: 0x65654e,
    worn: 0x8a8264,
    cloth: 0x66743d,
  },
  city: {
    home: 'shop',
    wall: 'brick',
    wallColor: 0x9a6a55,
    yard: 0x56565a,
    worn: 0x75726f,
    cloth: 0x3f6f8f,
  },
  switchback: {
    home: 'adobe',
    wall: 'rocks',
    wallColor: 0xb4785a,
    yard: 0x94593f,
    worn: 0xb98058,
    cloth: 0xc79a4a,
  },
  industrial: {
    home: 'depot',
    wall: 'containers',
    wallColor: 0xa4502f,
    yard: 0x4c4843,
    worn: 0x6c665c,
    cloth: 0xb8862f,
  },
  twinforks: {
    home: 'barn',
    wall: 'hay',
    wallColor: 0xc49c4a,
    yard: 0x73542f,
    worn: 0x9a7544,
    cloth: 0x8c5a35,
  },
  swamp: {
    home: 'stilts',
    wall: 'stakes',
    wallColor: 0x7a7350,
    yard: 0x3e4a38,
    worn: 0x6f6845,
    cloth: 0x8a8f4c,
  },
  laboratory: {
    home: 'module',
    wall: 'panel',
    wallColor: 0xc3cdcf,
    yard: 0x6f7e84,
    worn: 0x93a2a7,
    cloth: 0x4fa08f,
  },
};

/** Maps without their own entry (custom maps included) get the farmhouse behind plank walls. */
export function campStyle(mapName: string): CampStyle {
  return STYLES[mapName] ?? CLASSIC;
}
