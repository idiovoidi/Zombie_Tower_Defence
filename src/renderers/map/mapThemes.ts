import { COLORS } from '../../config/visualConstants';

/**
 * What each battlefield looks like: ground and road colours, what stands along the top edge and
 * what lies around. Maps without an entry (custom maps included) keep the classic look.
 */

export type PropKind =
  | 'car'
  | 'barrels'
  | 'crates'
  | 'rubble'
  | 'pine'
  | 'fern'
  | 'log'
  | 'lamp'
  | 'pipes'
  | 'vat'
  | 'server'
  | 'cliff'
  | 'hay'
  | 'cone'
  | 'deadtree'
  | 'sacks';

export type Skyline =
  | 'houses'
  | 'pines'
  | 'city'
  | 'factory'
  | 'lab'
  | 'cliffs'
  | 'highway'
  | 'swamp'
  | 'farm';

export type RoadKind = 'dirt' | 'asphalt' | 'plate';

type Palette = Partial<Record<keyof typeof COLORS, number>>;

export interface MapTheme {
  /** Colours for the level card's thumbnail. */
  ground: { base: number };
  road: { kind: RoadKind; surface: number; edge: number };
  /** Overrides for the renderers' shared palette. */
  colors: Palette;
  /** How much of each ground feature to draw (1 = the classic amount). */
  density: { grass: number; dirt: number; cracks: number; rocks: number };
  skyline: Skyline;
  props: Array<{ kind: PropKind; count: number }>;
  /** Square floor tiles of this size, for indoor and paved maps. */
  tiles?: number;
  trees: number;
  ponds: number;
}

/** Ground from four colours: base, darker, lighter and the odd patch. */
function ground(base: number, dark: number, light: number, patch: number, tip = light): Palette {
  return {
    GROUND_BASE: base,
    GROUND_MOTTLE_DARK: dark,
    GROUND_MOTTLE_LIGHT: light,
    GROUND_DIRT_PATCH: patch,
    GROUND_DIRT_CORE: light,
    GROUND_DEAD_GRASS: light,
    GROUND_DEAD_GRASS_TIP: tip,
    GROUND_BARREN_DIRT: patch,
    GROUND_MUD: dark,
    GROUND_ASH: dark,
    GROUND_STAIN: dark,
    GROUND_STAIN_DARK: dark,
    GROUND_GRASS_TUFT: light,
  };
}

/** Road from an edge, a surface and a worn colour. */
function road(edge: number, surface: number, light: number, inner: number): Palette {
  return {
    PATH_SHOULDER: edge,
    PATH_OUTER: edge,
    PATH_DIRT: surface,
    PATH_DIRT_LIGHT: light,
    PATH_INNER: inner,
    PATH_TRACK: edge,
    PATH_MUD: inner,
    PATH_HIGHLIGHT: light,
    PATH_FOOTPRINT: edge,
    PATH_CRACK: edge,
  };
}

const CLASSIC: MapTheme = {
  ground: { base: COLORS.GROUND_BASE },
  road: { kind: 'dirt', surface: COLORS.PATH_DIRT, edge: COLORS.PATH_OUTER },
  colors: {},
  density: { grass: 1, dirt: 1, cracks: 1, rocks: 1 },
  skyline: 'houses',
  props: [],
  trees: 1,
  ponds: 1,
};

function theme(
  kind: RoadKind,
  g: Palette,
  r: Palette,
  rest: Omit<MapTheme, 'ground' | 'road' | 'colors'>,
  extra: Palette = {}
): MapTheme {
  return {
    ground: { base: g.GROUND_BASE ?? CLASSIC.ground.base },
    road: {
      kind,
      surface: r.PATH_DIRT ?? CLASSIC.road.surface,
      edge: r.PATH_OUTER ?? CLASSIC.road.edge,
    },
    colors: { ...g, ...r, ...extra },
    ...rest,
  };
}

const THEMES: Readonly<Record<string, MapTheme>> = {
  // Training Grounds: dry summer field
  forked: theme(
    'dirt',
    ground(0x59603a, 0x4a5230, 0x6e7446, 0x77693f, 0x959659),
    road(0x4a3b26, 0x8a7048, 0xa3875a, 0x735b39),
    {
      density: { grass: 1.3, dirt: 0.8, cracks: 0.3, rocks: 0.7 },
      skyline: 'houses',
      props: [
        { kind: 'hay', count: 4 },
        { kind: 'sacks', count: 4 },
        { kind: 'crates', count: 3 },
      ],
      trees: 1,
      ponds: 0.5,
    }
  ),
  // Forest Path: deep green, needles on the ground
  forest: theme(
    'dirt',
    ground(0x26392a, 0x1b2b20, 0x34503a, 0x3b3a26, 0x4d6d4a),
    road(0x241d14, 0x57452f, 0x6b5538, 0x453624),
    {
      density: { grass: 1.6, dirt: 0.6, cracks: 0, rocks: 0.8 },
      skyline: 'pines',
      props: [
        { kind: 'pine', count: 16 },
        { kind: 'fern', count: 18 },
        { kind: 'log', count: 5 },
      ],
      trees: 0,
      ponds: 0.5,
    }
  ),
  // The Long Road: desert highway
  highway: theme(
    'asphalt',
    ground(0x9a7d52, 0x866a43, 0xb39464, 0xa88555, 0xc2a877),
    road(0x6d5637, 0x4a4a49, 0x5b5b58, 0x424241),
    {
      density: { grass: 0.4, dirt: 1, cracks: 1.2, rocks: 1.4 },
      skyline: 'highway',
      props: [
        { kind: 'car', count: 9 },
        { kind: 'cone', count: 8 },
        { kind: 'barrels', count: 5 },
      ],
      trees: 0,
      ponds: 0,
    }
  ),
  // The Crossroads: grey-green verge, tarmac
  crossroads: theme(
    'asphalt',
    ground(0x4b5746, 0x3d483a, 0x5f6c57, 0x5c5945, 0x7b8668),
    road(0x34382f, 0x55564f, 0x64655d, 0x4c4d47),
    {
      density: { grass: 0.9, dirt: 0.8, cracks: 0.6, rocks: 0.8 },
      skyline: 'houses',
      props: [
        { kind: 'car', count: 6 },
        { kind: 'lamp', count: 6 },
        { kind: 'cone', count: 6 },
        { kind: 'rubble', count: 4 },
      ],
      trees: 0.6,
      ponds: 0,
    }
  ),
  // Urban Maze: broken concrete
  city: theme(
    'asphalt',
    ground(0x5d5f62, 0x4d4f53, 0x6f7174, 0x666258, 0x7d7f80),
    road(0x2f3134, 0x3c3e41, 0x4a4c4f, 0x35373a),
    {
      density: { grass: 0.12, dirt: 0.5, cracks: 1.8, rocks: 1.2 },
      skyline: 'city',
      props: [
        { kind: 'car', count: 8 },
        { kind: 'rubble', count: 10 },
        { kind: 'lamp', count: 7 },
        { kind: 'cone', count: 4 },
      ],
      tiles: 64,
      trees: 0,
      ponds: 0,
    }
  ),
  // Switchback Hill: red rock
  switchback: theme(
    'dirt',
    ground(0x7c5140, 0x693f31, 0x94644d, 0x885a43, 0xa87a5c),
    road(0x4b2e23, 0xa9805b, 0xbf966d, 0x8f6a4a),
    {
      density: { grass: 0.3, dirt: 0.9, cracks: 1.2, rocks: 2 },
      skyline: 'cliffs',
      props: [
        { kind: 'cliff', count: 12 },
        { kind: 'deadtree', count: 6 },
        { kind: 'crates', count: 3 },
      ],
      trees: 0,
      ponds: 0,
    }
  ),
  // Factory Complex: oily yard
  industrial: theme(
    'plate',
    ground(0x4f4b45, 0x403c37, 0x5f5a52, 0x5b4d3d, 0x6b655b),
    road(0x26282a, 0x5f6466, 0x70767a, 0x565b5d),
    {
      density: { grass: 0.08, dirt: 0.9, cracks: 0.9, rocks: 0.6 },
      skyline: 'factory',
      props: [
        { kind: 'barrels', count: 9 },
        { kind: 'pipes', count: 7 },
        { kind: 'crates', count: 8 },
        { kind: 'lamp', count: 4 },
      ],
      tiles: 96,
      trees: 0,
      ponds: 0,
    }
  ),
  // Twin Forks: burnt autumn farmland
  twinforks: theme(
    'dirt',
    ground(0x6a5230, 0x574226, 0x846739, 0x6f4f2c, 0xb08a47),
    road(0x3a2a18, 0x75583a, 0x8c6c49, 0x614830),
    {
      density: { grass: 1.4, dirt: 1, cracks: 0.4, rocks: 0.7 },
      skyline: 'farm',
      props: [
        { kind: 'hay', count: 9 },
        { kind: 'deadtree', count: 7 },
        { kind: 'log', count: 4 },
        { kind: 'car', count: 2 },
      ],
      trees: 0.4,
      ponds: 0.5,
    },
    { DECAL_TREE_FOLIAGE: 0xb5702c, DECAL_TREE_FOLIAGE_DARK: 0x8a4d1f }
  ),
  // Toxic Swamp: black water and sick green
  swamp: theme(
    'dirt',
    ground(0x2c3a32, 0x202c28, 0x3c4d3c, 0x33402a, 0x66804a),
    road(0x1c231c, 0x55573a, 0x686a47, 0x45472f),
    {
      density: { grass: 1.2, dirt: 0.7, cracks: 0, rocks: 0.4 },
      skyline: 'swamp',
      props: [
        { kind: 'deadtree', count: 14 },
        { kind: 'fern', count: 12 },
        { kind: 'barrels', count: 6 },
        { kind: 'log', count: 6 },
      ],
      trees: 0,
      ponds: 5,
    },
    {
      DECAL_POND_WATER: 0x4b6b2e,
      DECAL_POND_DEEP: 0x25391d,
      DECAL_POND_SHIMMER: 0xa9cc58,
      DECAL_POND_EDGE: 0x1b241a,
      DECAL_REED: 0x7d8f45,
    }
  ),
  // Secret Laboratory: clean floor, not clean any more
  laboratory: theme(
    'plate',
    ground(0x77858a, 0x67757a, 0x87959a, 0x7d8482, 0x93a0a4),
    road(0x3b474c, 0xa9b4b5, 0xbcc6c6, 0x98a4a6),
    {
      density: { grass: 0, dirt: 0.25, cracks: 0.6, rocks: 0.25 },
      skyline: 'lab',
      props: [
        { kind: 'vat', count: 9 },
        { kind: 'server', count: 9 },
        { kind: 'barrels', count: 4 },
        { kind: 'pipes', count: 4 },
      ],
      tiles: 48,
      trees: 0,
      ponds: 0,
    }
  ),
};

export function mapTheme(mapName: string): MapTheme {
  return THEMES[mapName] ?? CLASSIC;
}

/** The shared palette with a map's own colours on top. */
export function mapColors(mapName: string): Record<keyof typeof COLORS, number> {
  return { ...COLORS, ...mapTheme(mapName).colors };
}
