import type { BossId } from '../config/bosses';
import type { DailyWaves } from '../config/daily';
import { GameConfig } from '../config/gameConfig';
import {
  ENDLESS_BLOCK,
  ENDLESS_LEVEL,
  ENDLESS_ROTATION,
  LEVEL_THEMES,
  type LevelTheme,
  levelBoss,
  type RosterEntry,
  type SpecialPart,
  type SpecialWave,
} from '../config/levelThemes';
import { zombieType } from '../config/zombieTypes';
import { createSeededRandom, hashString } from '../utils/seededRandom';

/**
 * Turns a level's theme into waves: packs of zombies with breathers between them.
 *
 * A wave is bought from a threat budget (see ZombieTypeStats.threat), so adding a type to a
 * level's roster changes its character without changing how hard it is. Plans are deterministic:
 * the same level and wave always bring the same packs, so the preview never lies and a retry is a
 * fair retry.
 */

/** One pack: `count` zombies of a type, `gapMs` apart, starting `atMs` into the wave. */
export interface Squad {
  type: string;
  count: number;
  atMs: number;
  gapMs: number;
  /** A named boss instead of the plain one. */
  boss?: BossId;
}

export interface WavePlan {
  /** Name of a set-piece wave, or null for an ordinary one. */
  title: string | null;
  squads: Squad[];
}

const T = GameConfig.ZOMBIE_TYPES;
/** A set-piece costs this much more than an ordinary wave. */
const SPECIAL_BUDGET = 1.25;

/** A daily run meets its set-piece early, before the defence has filled out. */
const DAILY_PIECE_BUDGET = 0.92;

const WAVE_BUDGET = {
  /** Threat on wave 1. */
  BASE: 7,
  /** Extra share of BASE per wave after the first. */
  GROWTH: 0.34,
  /** Pause between packs on wave 1, and how short it gets. */
  BREATHER_MS: 4200,
  MIN_BREATHER_MS: 1600,
} as const;

/** True for levels with an authored plan (custom maps keep the shared wave table). */
export function hasLevelPlan(levelId: string): boolean {
  return levelId === ENDLESS_LEVEL || levelId in LEVEL_THEMES;
}

function waveBudget(wave: number, pressure = 1): number {
  return WAVE_BUDGET.BASE * (1 + WAVE_BUDGET.GROWTH * Math.max(0, wave - 1)) * pressure;
}

/** The packs a campaign level sends on a wave. */
export function planWave(levelId: string, wave: number, pressure = 1): WavePlan {
  const rand = createSeededRandom(hashString(`${levelId}:${wave}`));
  if (levelId === ENDLESS_LEVEL) {
    return planEndlessWave(wave, pressure, rand);
  }
  const theme = LEVEL_THEMES[levelId];
  if (!theme) {
    return { title: null, squads: [] };
  }
  const budget = waveBudget(wave, pressure * (theme.pressure ?? 1));
  const special = theme.specials[wave];
  if (special) {
    const parts = buySpecial(special, budget * (special.budget ?? SPECIAL_BUDGET));
    return { title: special.title, squads: schedule(parts, wave, rand) };
  }
  return { title: null, squads: schedule(buyRoster(theme, wave, budget, rand), wave, rand) };
}

/**
 * A daily run squeezes a sector into fewer waves: its whole roster opens up faster, one of its
 * set-pieces (or a visiting boss) comes halfway, and its own boss closes it.
 */
export function planDailyWave(daily: DailyWaves, wave: number, pressure = 1): WavePlan {
  const rand = createSeededRandom(hashString(`daily:${daily.date}:${wave}`));
  const theme = LEVEL_THEMES[daily.sector];
  const pieces = Object.keys(theme.specials)
    .map(Number)
    .sort((a, b) => a - b);
  const last = pieces[pieces.length - 1];
  // Halfway between the sector's own pressure and an ordinary one, where it asks for more
  const own = theme.pressure ?? 1;
  const budget = waveBudget(wave, pressure * Math.min(own, (1 + own) / 2));
  if (wave >= daily.waves) {
    const special = theme.specials[last];
    const share = (special.budget ?? SPECIAL_BUDGET) * DAILY_PIECE_BUDGET;
    const parts = buySpecial(special, budget * share);
    return { title: special.title, squads: schedule(parts, wave, rand) };
  }
  if (wave === Math.floor(daily.waves / 2)) {
    if (daily.visitor) {
      const parts = buySpecial(
        {
          title: '',
          parts: [
            { type: T.BOSS, count: 1, boss: daily.visitor },
            { type: T.BASIC, share: 1 },
          ],
        },
        budget
      );
      return { title: 'UNINVITED GUEST', squads: schedule(parts, wave, rand) };
    }
    const special = theme.specials[pieces[0]];
    return {
      title: special.title,
      squads: schedule(buySpecial(special, budget * DAILY_PIECE_BUDGET), wave, rand),
    };
  }
  const sectorWave = Math.ceil((wave / daily.waves) * last);
  return { title: null, squads: schedule(buyRoster(theme, sectorWave, budget, rand), wave, rand) };
}

function planEndlessWave(wave: number, pressure: number, rand: () => number): WavePlan {
  const block = Math.floor((wave - 1) / ENDLESS_BLOCK);
  const theme = LEVEL_THEMES[ENDLESS_ROTATION[block % ENDLESS_ROTATION.length]];
  const budget = waveBudget(wave, pressure);
  const closesBlock = wave % ENDLESS_BLOCK === 0;
  if (!closesBlock) {
    // Every type is on the table once the siege is under way
    const packs = buyRoster(theme, wave + block * 3, budget, rand);
    return { title: null, squads: schedule(packs, wave, rand) };
  }
  const elite = block % 2 === 0 ? T.BOSS : T.NECRO_TANK;
  const elites = wave < 10 ? 0 : 1 + Math.floor(wave / 25);
  const parts: SpecialPart[] = [{ type: theme.signature, share: 1 }];
  if (zombieType(theme.signature).elite) {
    parts[0] = { type: T.SWARM, share: 1 };
  }
  if (elites > 0) {
    // The borrowed sector lends its boss too
    const boss = levelBoss(ENDLESS_ROTATION[block % ENDLESS_ROTATION.length]) ?? undefined;
    parts.unshift(
      elite === T.BOSS
        ? { type: elite, count: boss === 'twins' ? Math.max(2, elites) : elites, boss }
        : { type: elite, count: elites }
    );
  }
  return {
    title: `SIEGE ${block + 1}`,
    squads: schedule(buySpecial({ title: '', parts }, budget * SPECIAL_BUDGET), wave, rand),
  };
}

interface Pack {
  type: string;
  count: number;
  boss?: BossId;
}

/** An ordinary wave: the signature type leads, the rest of the roster fills in. */
function buyRoster(theme: LevelTheme, wave: number, budget: number, rand: () => number): Pack[] {
  const open = theme.roster.filter(entry => entry.from <= wave);
  // Two or three types a wave reads better than a bit of everything
  const wanted = Math.min(open.length, wave < 4 ? 2 : 3);
  const pool = [...open];
  const picked: RosterEntry[] = [];
  while (picked.length < wanted && pool.length > 0) {
    const total = pool.reduce((sum, entry) => sum + entry.weight, 0);
    let roll = rand() * total;
    let index = 0;
    while (index < pool.length - 1 && roll >= pool[index].weight) {
      roll -= pool[index].weight;
      index++;
    }
    picked.push(...pool.splice(index, 1));
  }
  const weight = picked.reduce((sum, entry) => sum + entry.weight, 0);
  return picked.flatMap(entry => split(entry.type, (budget * entry.weight) / weight, wave));
}

function buySpecial(special: SpecialWave, budget: number): Pack[] {
  const packs: Pack[] = [];
  for (const part of special.parts) {
    if (part.count !== undefined) {
      for (let i = 0; i < part.count; i++) {
        packs.push({ type: part.type, count: 1, boss: part.boss });
      }
    }
  }
  // Heavies are extra, but half their threat comes out of the crowd's budget
  const spent = packs.reduce((sum, pack) => sum + zombieType(pack.type).threat * 0.5, 0);
  const rest = Math.max(budget * 0.5, budget - spent);
  const wave = 10;
  for (const part of special.parts) {
    if (part.share !== undefined) {
      packs.push(...split(part.type, rest * part.share, wave));
    }
  }
  return packs;
}

/** Turn a share of the budget into packs of a size that suits the type. */
function split(type: string, budget: number, wave: number): Pack[] {
  const { threat } = zombieType(type);
  const total = Math.max(1, Math.round(budget / threat));
  const packSize = Math.max(
    1,
    Math.round((threat >= 5 ? 1.5 : 5 / Math.sqrt(threat)) + wave * 0.15)
  );
  const packs = Math.max(1, Math.min(5, Math.round(total / packSize)));
  const out: Pack[] = [];
  let left = total;
  for (let i = packs; i > 0; i--) {
    const count = Math.round(left / i);
    if (count > 0) {
      out.push({ type, count });
    }
    left -= count;
  }
  return out;
}

/** Order the packs and lay them out in time: light ones first, heavies in the middle or last. */
function schedule(packs: Pack[], wave: number, rand: () => number): Squad[] {
  const order = packs
    .map(pack => {
      const stats = zombieType(pack.type);
      const heaviness = stats.elite ? 0.55 : Math.min(0.45, stats.threat * 0.08);
      const roll = rand();
      // A named boss walks mid-wave: most of its moves need company around it
      return { pack, key: pack.boss ? 0.2 + roll * 0.3 : heaviness + roll * 0.6 };
    })
    .sort((a, b) => a.key - b.key)
    .map(entry => entry.pack);

  const breather = Math.max(WAVE_BUDGET.MIN_BREATHER_MS, WAVE_BUDGET.BREATHER_MS - wave * 170);
  const squads: Squad[] = [];
  let at = 0;
  for (const pack of order) {
    const gapMs = Math.round(zombieType(pack.type).packGapMs * Math.max(0.7, 1 - wave * 0.012));
    const squad: Squad = { type: pack.type, count: pack.count, atMs: Math.round(at), gapMs };
    if (pack.boss) {
      squad.boss = pack.boss;
    }
    squads.push(squad);
    // The next pack sets off before this one has fully cleared the gate
    at += pack.count * gapMs * 0.7 + breather * (0.8 + rand() * 0.4);
  }
  return squads;
}

export interface TypeCount {
  type: string;
  count: number;
  boss?: BossId;
}

/** Totals per type (each named boss on its own), in order of first appearance. */
export function countByType(squads: readonly Squad[]): TypeCount[] {
  const totals = new Map<string, TypeCount>();
  for (const { type, count, boss } of squads) {
    const key = boss ?? type;
    const entry = totals.get(key);
    if (entry) {
      entry.count += count;
    } else {
      totals.set(key, boss ? { type, count, boss } : { type, count });
    }
  }
  return [...totals.values()];
}
