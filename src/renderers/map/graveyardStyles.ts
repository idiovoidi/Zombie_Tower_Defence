import type { BarrierKind } from './barrierArt';
import type { PropKind } from './mapThemes';

/** The building the horde walks out of. */
export type SourceKind =
  | 'crypt'
  | 'barrow'
  | 'bus'
  | 'morgueTent'
  | 'church'
  | 'mine'
  | 'crematorium'
  | 'chapel'
  | 'vault';

export type MarkerKind = 'slab' | 'standing' | 'cross' | 'cairn' | 'bodybag' | 'board' | 'pod';

/** One map's burial ground: what it is built from and how it glows. */
export interface GraveyardStyle {
  source: SourceKind;
  marker: MarkerKind;
  fence: BarrierKind;
  fenceColor: number;
  /** Turned earth (or broken floor) inside the fence. */
  soil: number;
  stone: number;
  /** Light from the doorway, the pits and whatever drifts about. */
  glow: number;
  fog: number;
  /** Moss, slime or creeper on the stonework. */
  growth?: number;
  /** Things from the level lying in the yard, relative to its top left corner. */
  extras: ReadonlyArray<readonly [PropKind, number, number]>;
}

const CLASSIC: GraveyardStyle = {
  source: 'crypt',
  marker: 'slab',
  fence: 'iron',
  fenceColor: 0x4d4a46,
  soil: 0x39402b,
  stone: 0x8b8d85,
  glow: 0x9be36a,
  fog: 0x9aa79a,
  growth: 0x5d7038,
  extras: [['deadtree', 122, 268]],
};

const STYLES: Readonly<Record<string, GraveyardStyle>> = {
  forked: CLASSIC,
  // An old burial mound under the pines
  forest: {
    source: 'barrow',
    marker: 'standing',
    fence: 'stakes',
    fenceColor: 0x6e5236,
    soil: 0x24352a,
    stone: 0x7b8a80,
    glow: 0x62e6a4,
    fog: 0x8fb0a6,
    growth: 0x4f7a45,
    extras: [
      ['pine', 126, 270],
      ['fern', 60, 270],
      ['fern', 16, 214],
    ],
  },
  // Roadside graves around the bus that never got out
  highway: {
    source: 'bus',
    marker: 'cross',
    fence: 'rails',
    fenceColor: 0x94744c,
    soil: 0x8a6a40,
    stone: 0xa38c66,
    glow: 0xd9ea5e,
    fog: 0xcdb98c,
    extras: [
      ['cone', 124, 172],
      ['rubble', 116, 268],
    ],
  },
  // The field hospital's overflow morgue
  crossroads: {
    source: 'morgueTent',
    marker: 'bodybag',
    fence: 'jersey',
    fenceColor: 0xa3a297,
    soil: 0x4e4d3b,
    stone: 0x9a9b92,
    glow: 0xb6ea5c,
    fog: 0xa9b0a6,
    extras: [
      ['barrels', 118, 270],
      ['cone', 124, 172],
    ],
  },
  // A bombed churchyard between the blocks
  city: {
    source: 'church',
    marker: 'slab',
    fence: 'brick',
    fenceColor: 0x8d5646,
    soil: 0x3c3c3c,
    stone: 0x8f8f94,
    glow: 0x9fd6ff,
    fog: 0x9aa4b2,
    extras: [
      ['rubble', 114, 270],
      ['lamp', 126, 98],
    ],
  },
  // The flooded silver mine they buried the town in
  switchback: {
    source: 'mine',
    marker: 'cairn',
    fence: 'rocks',
    fenceColor: 0xa3664c,
    soil: 0x6f3d2e,
    stone: 0xa4715a,
    glow: 0xffa64a,
    fog: 0xd0a089,
    extras: [['deadtree', 122, 268]],
  },
  // The plant's own crematorium
  industrial: {
    source: 'crematorium',
    marker: 'bodybag',
    fence: 'chain',
    fenceColor: 0x8b9396,
    soil: 0x37342f,
    stone: 0x85807a,
    glow: 0xff7a2e,
    fog: 0x8d8780,
    extras: [
      ['barrels', 118, 270],
      ['pipes', 104, 178],
    ],
  },
  // The village chapel in the burnt fields
  twinforks: {
    source: 'chapel',
    marker: 'board',
    fence: 'picket',
    fenceColor: 0xc9bda0,
    soil: 0x4d3822,
    stone: 0xa08e74,
    glow: 0xffc04a,
    fog: 0xc7ab84,
    extras: [
      ['hay', 118, 268],
      ['deadtree', 20, 270],
    ],
  },
  // A sunken crypt leaking into the water
  swamp: {
    source: 'crypt',
    marker: 'standing',
    fence: 'iron',
    fenceColor: 0x55603f,
    soil: 0x222d22,
    stone: 0x6f7d66,
    glow: 0xa8f03c,
    fog: 0x8fae6a,
    growth: 0x6d8f2e,
    extras: [
      ['deadtree', 122, 268],
      ['fern', 62, 272],
      ['fern', 126, 96],
    ],
  },
  // The cold store for failed subjects
  laboratory: {
    source: 'vault',
    marker: 'pod',
    fence: 'glass',
    fenceColor: 0xb4c0c2,
    soil: 0x4d5a5f,
    stone: 0xa9b7ba,
    glow: 0x57f2b6,
    fog: 0x9fdccb,
    growth: 0x49b88a,
    extras: [['barrels', 118, 270]],
  },
};

/** Maps without their own entry (custom maps included) get the old village cemetery. */
export function graveyardStyle(mapName: string): GraveyardStyle {
  return STYLES[mapName] ?? CLASSIC;
}
