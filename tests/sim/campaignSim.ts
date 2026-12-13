/**
 * Campaign balance simulator.
 *
 * Plays a whole level headlessly, from the real game data: the level's money and lives, the
 * map's path, the wave table (counts, spawn spacing, difficulty scale), zombie health, speed,
 * reward and camp damage, tower stats, upgrade costs, upgrade paths, damage resistances, boss
 * and necro summons, and tanks smashing towers (with the real TowerSiegeManager).
 *
 * A scripted player builds and upgrades by "damage per pass per dollar" and repairs wrecked
 * towers. It is a model, not the game: no projectile travel or misses, no limb damage, simple
 * splash shapes. Use it to compare levels and spot outliers, then confirm by playing.
 */

import { TOWER_MAX_LEVEL } from '../../src/config/balanceConstants';
import { GameConfig } from '../../src/config/gameConfig';
import {
  calculateGrenadeBlastRadius,
  calculateTowerDamage,
  calculateTowerFireRate,
  calculateTowerRange,
  calculateUpgradeCost,
  getTowerStats,
} from '../../src/config/towerConstants';
import {
  applySpecialty,
  getSpecialties,
  SPECIALTY_LEVEL,
  type TowerSpecialty,
} from '../../src/config/towerSpecialties';
import {
  convertToTowerType,
  convertToZombieType,
  getDamageModifier,
} from '../../src/config/zombieResistances';
import { towerRepairCost } from '../../src/managers/EconomyState';
import type { LevelData } from '../../src/managers/LevelManager';
import { MapManager } from '../../src/managers/MapManager';
import { TowerSiegeManager } from '../../src/managers/TowerSiegeManager';
import { WaveManager } from '../../src/managers/WaveManager';
import { ensurePathGraph, pathGraphToSegments, resolveRandomPath } from '../../src/path/pathGraph';
import { EventBus } from '../../src/utils/EventBus';
import { createSeededRandom } from '../../src/utils/seededRandom';
import { ZombieStats } from '../../src/utils/ZombieStats';

type Rng = () => number;
interface Point {
  x: number;
  y: number;
}

const STEP_MS = 100;
const MAX_WAVE_MS = 20 * 60 * 1000;
const PATH_CLEARANCE = 50; // same rule as tower placement
const TOWER_SPACING = 60;
const SPOT_STEP = 20;
const BURN_DAMAGE = 45; // BurnState: 15/s for 3 s
const BOSS_MAX_CALLS = 5;

const SPEEDS: Record<string, number> = {
  Basic: 25,
  Fast: 50,
  Tank: 12.5,
  Armored: 20,
  Swarm: 30,
  Stealth: 35,
  Mechanical: 27.5,
  Boss: 9,
  NecroTank: 10,
};
const REWARDS: Record<string, number> = {
  Basic: 5,
  Fast: 8,
  Tank: 25,
  Armored: 15,
  Swarm: 3,
  Stealth: 12,
  Mechanical: 20,
  Boss: 75,
  NecroTank: 200,
};
const CAMP_DAMAGE: Record<string, number> = {
  Basic: 1,
  Fast: 1,
  Tank: 5,
  Armored: 3,
  Swarm: 1,
  Stealth: 2,
  Mechanical: 4,
  Boss: 10,
  NecroTank: 8,
};

const SIM_TOWER_TYPES = [
  'MachineGun',
  'Shotgun',
  'Flame',
  'Sludge',
  'Sniper',
  'Grenade',
  'Tesla',
] as const;

class Route {
  private readonly cum: number[] = [0];
  constructor(private readonly pts: Point[]) {
    for (let i = 1; i < pts.length; i++) {
      this.cum.push(this.cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
    }
  }
  get length(): number {
    return this.cum[this.cum.length - 1];
  }
  at(s: number, out: Point): void {
    let i = 1;
    while (i < this.cum.length - 1 && this.cum[i] < s) i++;
    const seg = this.cum[i] - this.cum[i - 1] || 1;
    const t = Math.min(1, Math.max(0, (s - this.cum[i - 1]) / seg));
    out.x = this.pts[i - 1].x + (this.pts[i].x - this.pts[i - 1].x) * t;
    out.y = this.pts[i - 1].y + (this.pts[i].y - this.pts[i - 1].y) * t;
  }
}

class SimZombie {
  public position: Point = { x: 0, y: 0 };
  public travelled = 0;
  public slow = 0;
  public dead = false;
  public timer = 0;
  public calls = 0;
  public nextAbilityMs: number;
  constructor(
    public readonly type: string,
    public health: number,
    public readonly maxHealth: number,
    public readonly speed: number,
    public readonly route: Route,
    rng: Rng
  ) {
    this.nextAbilityMs = type === 'Boss' ? 10000 + rng() * 4000 : 8000 + rng() * 4000;
  }
  getType(): string {
    return this.type;
  }
  getIsDying(): boolean {
    return this.dead;
  }
}

class SimTower {
  public level = 1;
  public specialty: TowerSpecialty | null = null;
  public cooldown = 0;
  public health: number;
  public maxHealth: number;
  public damage = 0;
  public range = 0;
  public fireRate = 0;
  constructor(
    public readonly type: string,
    public readonly position: Point
  ) {
    this.maxHealth = getTowerStats(type)?.health ?? 100;
    this.health = this.maxHealth;
    this.recalc();
  }
  recalc(): void {
    const s = statsAt(this.type, this.level, this.specialty);
    this.damage = s.damage;
    this.range = s.range;
    this.fireRate = s.fireRate;
  }
  upgrade(specialty: TowerSpecialty | null): void {
    if (this.level + 1 === SPECIALTY_LEVEL) {
      this.specialty = specialty;
    }
    this.level++;
    this.recalc();
    this.maxHealth = Math.floor(
      (getTowerStats(this.type)?.health ?? 100) * 1.2 ** (this.level - 1)
    );
    this.health = this.maxHealth;
  }
  invested(): number {
    let total = getTowerStats(this.type)?.cost ?? 0;
    for (let i = 1; i < this.level; i++) total += calculateUpgradeCost(this.type, i);
    return total;
  }
  isAlive(): boolean {
    return this.health > 0;
  }
  takeDamage(d: number): number {
    const dealt = Math.min(this.health, d);
    this.health -= dealt;
    return dealt;
  }
  repairCost(): number {
    return towerRepairCost(
      this.maxHealth - this.health,
      this.maxHealth,
      Math.floor(this.invested() * 0.75),
      this.health <= 0
    );
  }
}

function statsAt(type: string, level: number, specialty: TowerSpecialty | null) {
  return applySpecialty(
    {
      damage: calculateTowerDamage(type, level),
      range: calculateTowerRange(type, level),
      fireRate: calculateTowerFireRate(type, level),
    },
    level >= SPECIALTY_LEVEL ? specialty : null
  );
}

/** Rough damage per second, counting splash and chains, used by the player to compare buys. */
function effectiveDps(type: string, level: number, specialty: TowerSpecialty | null): number {
  const s = statsAt(type, level, specialty);
  switch (type) {
    case 'Tesla': {
      const jumps = Math.max(1, level + (specialty?.extraChain ?? 0));
      let mult = 0;
      for (let j = 0; j < jumps; j++) mult += 0.65 ** j;
      return s.damage * s.fireRate * (1 + (mult - 1) * 0.6);
    }
    case 'Grenade':
      return s.damage * s.fireRate * 2.2;
    case 'Shotgun':
      return s.damage * s.fireRate * 1.2;
    case 'Flame':
      return (s.damage + BURN_DAMAGE) * s.fireRate * 1.2;
    case 'Sludge':
      return 0;
    default:
      return s.damage * s.fireRate;
  }
}

/** The stronger of a tower's two upgrade paths, by the same rough damage estimate. */
function pickSpecialty(type: string): TowerSpecialty | null {
  const paths = getSpecialties(type);
  if (!paths) return null;
  const score = (p: TowerSpecialty) => effectiveDps(type, SPECIALTY_LEVEL, p) * (p.range ?? 1);
  return score(paths[1]) > score(paths[0]) ? paths[1] : paths[0];
}

interface Segment {
  a: Point;
  b: Point;
  weight: number; // share of zombies that walk it
}

function distToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
  return Math.hypot(p.x - (a.x + dx * t), p.y - (a.y + dy * t));
}

export interface SimOptions {
  seed: number;
  /** Builds and upgrades mid-wave as well as between waves. */
  buildsDuringWaves: boolean;
  /** 1 = always takes the best spot; higher picks at random among that many top spots. */
  spotChoice: number;
  /** Extra starting money (for "how much slack is there" checks). */
  moneyDelta?: number;
  /** Most towers the player will build (default: as many as fit). */
  maxTowers?: number;
  /** Highest level the player upgrades to (default: max). */
  maxLevel?: number;
  /** Try another zombie health growth per wave instead of the level's (0.2 = +20% per wave). */
  healthGrowth?: number;
}

export interface SimResult {
  levelId: string;
  won: boolean;
  wavesCleared: number;
  totalWaves: number;
  livesLeft: number;
  startLives: number;
  /** Lives lost on the costliest wave. */
  worstWaveLoss: number;
  worstWave: number;
  towers: number;
  wrecks: number;
  spawned: number;
  killed: number;
  /** Money left unspent at the end. */
  bank: number;
}

export function simulateLevel(level: LevelData, opts: SimOptions): SimResult {
  const rng = createSeededRandom(opts.seed);
  const maps = new MapManager();
  maps.loadMap(level.map);
  const mapData = maps.getCurrentMap();
  if (!mapData) throw new Error(`no map ${level.map}`);
  const graph = ensurePathGraph(mapData);

  // Each segment's weight = share of routes that use it (forked maps split the horde)
  const routes: Route[] = [];
  const routeSamples = 64;
  const segUse = new Map<string, Segment>();
  for (let r = 0; r < routeSamples; r++) {
    const pts = resolveRandomPath(graph, rng);
    routes.push(new Route(pts));
    for (let i = 1; i < pts.length; i++) {
      const key = `${pts[i - 1].x},${pts[i - 1].y}-${pts[i].x},${pts[i].y}`;
      const seg = segUse.get(key) ?? { a: pts[i - 1], b: pts[i], weight: 0 };
      seg.weight += 1 / routeSamples;
      segUse.set(key, seg);
    }
  }
  const segments = [...segUse.values()];
  const allSegments = pathGraphToSegments(graph);

  // Candidate build spots
  const spots: Point[] = [];
  for (let x = 25; x <= mapData.width - 25; x += SPOT_STEP) {
    for (let y = 25; y <= mapData.height - 25; y += SPOT_STEP) {
      const p = { x, y };
      if (allSegments.every(s => distToSegment(p, s.a, s.b) >= PATH_CLEARANCE)) spots.push(p);
    }
  }

  /** Weighted length of path inside a circle (sampled every 10 px). */
  const coverage = (p: Point, range: number): number => {
    let total = 0;
    for (const s of segments) {
      const len = Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y);
      const n = Math.max(1, Math.round(len / 10));
      let inside = 0;
      for (let i = 0; i <= n; i++) {
        const x = s.a.x + ((s.b.x - s.a.x) * i) / n;
        const y = s.a.y + ((s.b.y - s.a.y) * i) / n;
        if ((x - p.x) ** 2 + (y - p.y) ** 2 <= range * range) inside++;
      }
      total += (inside / (n + 1)) * len * s.weight;
    }
    return total;
  };
  const coverageCache = new Map<string, number>();
  const cachedCoverage = (p: Point, range: number): number => {
    const key = `${p.x},${p.y},${range}`;
    let v = coverageCache.get(key);
    if (v === undefined) {
      v = coverage(p, range);
      coverageCache.set(key, v);
    }
    return v;
  };

  const previousGrowth = ZombieStats.getWaveHealthGrowth();
  ZombieStats.setWaveHealthGrowth(
    opts.healthGrowth ?? WaveManager.healthGrowthPerWave(level.difficulty, level.totalWaves)
  );
  const waves = new WaveManager();
  waves.setBaseDifficulty(WaveManager.DIFFICULTY_SCALE[level.difficulty]);
  const totalWaves = level.totalWaves ?? 30;
  const siege = new TowerSiegeManager(EventBus.getInstance());

  let money = level.startingMoney + (opts.moneyDelta ?? 0);
  let lives = level.startingLives;
  const towers: SimTower[] = [];
  let wrecks = 0;
  let spawned = 0;
  let killed = 0;
  let worstWaveLoss = 0;
  let worstWave = 0;

  const isFree = (s: Point): boolean =>
    towers.every(t => (t.position.x - s.x) ** 2 + (t.position.y - s.y) ** 2 >= TOWER_SPACING ** 2);
  // Spots ranked once per tower type by how much path a new tower there would cover
  const rankedSpots = new Map<string, Array<{ p: Point; c: number }>>();
  for (const type of SIM_TOWER_TYPES) {
    const range = calculateTowerRange(type, 1);
    rankedSpots.set(
      type,
      spots.map(p => ({ p, c: cachedCoverage(p, range) })).sort((a, b) => b.c - a.c)
    );
  }
  const topFree = (type: string, n: number): Array<{ p: Point; c: number }> => {
    const out: Array<{ p: Point; c: number }> = [];
    for (const entry of rankedSpots.get(type) ?? []) {
      if (isFree(entry.p)) out.push(entry);
      if (out.length >= n) break;
    }
    return out;
  };

  const typeCount = (type: string): number => towers.filter(t => t.type === type).length;

  // ---- the scripted player ----
  const spend = (): void => {
    for (let guard = 0; guard < 50; guard++) {
      // 1. Repairs first: a wrecked tower is dead weight
      const broken = towers
        .filter(t => t.health < t.maxHealth * 0.6)
        .sort((a, b) => a.health / a.maxHealth - b.health / b.maxHealth);
      const fix = broken.find(t => t.repairCost() <= money);
      if (fix) {
        money -= fix.repairCost();
        fix.health = fix.maxHealth;
        continue;
      }

      interface Option {
        cost: number;
        value: number;
        apply: () => void;
      }
      const options: Option[] = [];
      for (const type of SIM_TOWER_TYPES) {
        if (towers.length >= (opts.maxTowers ?? Number.POSITIVE_INFINITY)) break;
        const cost = getTowerStats(type)?.cost ?? 0;
        const ranked = topFree(type, opts.spotChoice);
        if (ranked.length === 0) continue;
        const pick = ranked[Math.floor(rng() * ranked.length)];
        const variety = 1 / (1 + 0.25 * typeCount(type));
        let value = effectiveDps(type, 1, null) * pick.c * variety;
        if (type === 'Sludge') {
          // Slowing is worth a share of the damage already covering that stretch
          const near = towers
            .filter(t => Math.hypot(t.position.x - pick.p.x, t.position.y - pick.p.y) < t.range)
            .reduce((sum, t) => sum + effectiveDps(t.type, t.level, t.specialty), 0);
          value = typeCount('Sludge') >= Math.floor(towers.length / 6) ? 0 : near * pick.c * 0.12;
        }
        options.push({
          cost,
          value,
          apply: () => {
            towers.push(new SimTower(type, pick.p));
          },
        });
      }
      for (const t of towers) {
        if (t.level >= (opts.maxLevel ?? TOWER_MAX_LEVEL) || t.health <= 0) continue;
        const cost = calculateUpgradeCost(t.type, t.level);
        const nextSpec = t.level + 1 === SPECIALTY_LEVEL ? pickSpecialty(t.type) : t.specialty;
        const gain =
          effectiveDps(t.type, t.level + 1, nextSpec) *
            cachedCoverage(t.position, statsAt(t.type, t.level + 1, nextSpec).range) -
          effectiveDps(t.type, t.level, t.specialty) * cachedCoverage(t.position, t.range);
        const value = t.type === 'Sludge' ? gain + 5 : gain;
        options.push({ cost, value, apply: () => t.upgrade(nextSpec) });
      }
      const ranked = options
        .filter(o => o.value > 0)
        .sort((a, b) => b.value / b.cost - a.value / a.cost);
      if (ranked.length === 0) return;
      const best = ranked[0];
      const choice =
        best.cost <= money
          ? best
          : ranked.find(o => o.cost <= money && o.value / o.cost >= (best.value / best.cost) * 0.6);
      if (!choice) return; // save up for the best move
      money -= choice.cost;
      choice.apply();
    }
  };

  // ---- combat helpers ----
  const hit = (z: SimZombie, towerType: string, amount: number): void => {
    if (z.dead) return;
    const mod =
      towerType === 'Sludge'
        ? 1
        : getDamageModifier(convertToZombieType(z.type), convertToTowerType(towerType));
    z.health -= amount * mod;
  };
  const nearby = (zs: SimZombie[], p: Point, r: number): SimZombie[] =>
    zs.filter(z => !z.dead && (z.position.x - p.x) ** 2 + (z.position.y - p.y) ** 2 <= r * r);

  interface Pool {
    x: number;
    y: number;
    r: number;
    slow: number;
    leftMs: number;
  }

  let wave = 0;
  for (wave = 1; wave <= totalWaves; wave++) {
    spend();
    const startLives = lives;
    // Build the wave the same way ZombieManager.startWave does
    const order: Array<{ type: string; intervalMs: number }> = [];
    for (const g of waves.getZombiesForWave(wave)) {
      const n = waves.calculateZombieCount(g.count, wave, g.type);
      const interval = waves.calculateSpawnRate(g.spawnInterval, wave, g.type) * 1000;
      for (let i = 0; i < n; i++) order.push({ type: g.type, intervalMs: interval });
    }
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    const queue: Array<{ type: string; at: number }> = [];
    let delay = 0;
    for (const o of order) {
      queue.push({ type: o.type, at: delay });
      delay += o.intervalMs;
    }

    const zombies: SimZombie[] = [];
    const corpses: Point[] = [];
    const pools: Pool[] = [];
    const makeZombie = (type: string, route: Route, from = 0): SimZombie => {
      const hp = ZombieStats.calculateZombieHealth(type, wave);
      const z = new SimZombie(
        type,
        hp,
        hp,
        (SPEEDS[type] ?? 25) * (0.85 + rng() * 0.3),
        route,
        rng
      );
      z.travelled = from;
      route.at(from, z.position);
      zombies.push(z);
      spawned++;
      return z;
    };

    let t = 0;
    let lastSpend = 0;
    while ((queue.length > 0 || zombies.some(z => !z.dead)) && t < MAX_WAVE_MS && lives > 0) {
      t += STEP_MS;
      while (queue.length > 0 && queue[0].at <= t) {
        const q = queue.shift();
        if (q) makeZombie(q.type, routes[Math.floor(rng() * routes.length)]);
      }

      // Move, abilities
      for (const z of zombies) {
        if (z.dead) continue;
        z.travelled += z.speed * (1 - z.slow) * (STEP_MS / 1000);
        z.route.at(z.travelled, z.position);
        z.slow = 0;
        if (z.type === 'Boss' || z.type === 'NecroTank') {
          z.timer += STEP_MS;
          if (z.timer >= z.nextAbilityMs) {
            z.timer = 0;
            if (z.type === 'Boss' && z.calls < BOSS_MAX_CALLS) {
              z.calls++;
              z.nextAbilityMs = 10000 + rng() * 4000;
              const hurt = 1 - z.health / z.maxHealth;
              const n = 2 + Math.min(2, Math.floor(hurt * 3));
              for (let i = 0; i < n; i++)
                makeZombie(GameConfig.ZOMBIE_TYPES.SWARM, z.route, z.travelled);
            } else if (z.type === 'NecroTank') {
              z.nextAbilityMs = 8000 + rng() * 4000;
              const near = corpses
                .map((c, i) => ({ i, d: Math.hypot(c.x - z.position.x, c.y - z.position.y) }))
                .filter(c => c.d <= 200)
                .slice(0, 3);
              if (near.length > 0) {
                for (const c of near.sort((a, b) => b.i - a.i)) corpses.splice(c.i, 1);
                for (let i = 0; i <= near.length; i++) {
                  makeZombie(GameConfig.ZOMBIE_TYPES.SWARM, z.route, Math.max(0, z.travelled - 30));
                }
              }
            }
          }
        }
        if (z.travelled >= z.route.length) {
          z.dead = true;
          lives -= CAMP_DAMAGE[z.type] ?? 1;
        }
      }

      // Sludge pools slow
      for (const pool of pools) {
        pool.leftMs -= STEP_MS;
        for (const z of nearby(zombies, pool, pool.r)) z.slow = Math.max(z.slow, pool.slow);
      }
      for (let i = pools.length - 1; i >= 0; i--) if (pools[i].leftMs <= 0) pools.splice(i, 1);

      // Towers fire (default aim: closest)
      for (const tw of towers) {
        tw.cooldown -= STEP_MS;
        if (tw.health <= 0 || tw.cooldown > 0) continue;
        let target: SimZombie | null = null;
        let best = tw.range * tw.range;
        for (const z of zombies) {
          if (z.dead) continue;
          const d = (z.position.x - tw.position.x) ** 2 + (z.position.y - tw.position.y) ** 2;
          if (d <= best) {
            best = d;
            target = z;
          }
        }
        if (!target) {
          tw.cooldown = Math.max(tw.cooldown, 0);
          continue;
        }
        tw.cooldown += 1000 / tw.fireRate;
        switch (tw.type) {
          case 'Tesla': {
            const jumps = Math.max(1, tw.level + (tw.specialty?.extraChain ?? 0));
            let cur: SimZombie | null = target;
            const done = new Set<SimZombie>();
            for (let j = 0; j < jumps && cur; j++) {
              hit(cur, tw.type, tw.damage * 0.65 ** j);
              done.add(cur);
              const from: Point = cur.position;
              cur = nearby(zombies, from, 100).find(z => !done.has(z)) ?? null;
            }
            break;
          }
          case 'Grenade': {
            const d = Math.sqrt(best);
            const scatter = Math.min(60, Math.max(35, d * 0.35)) * Math.sqrt(rng());
            const ang = rng() * Math.PI * 2;
            const impact = {
              x: target.position.x + Math.cos(ang) * scatter,
              y: target.position.y + Math.sin(ang) * scatter,
            };
            const r = calculateGrenadeBlastRadius(tw.level);
            for (const z of nearby(zombies, impact, r)) {
              const dist = Math.hypot(z.position.x - impact.x, z.position.y - impact.y);
              hit(z, tw.type, tw.damage * (1 - (dist / r) * 0.7));
            }
            break;
          }
          case 'Shotgun': {
            const pellets = tw.specialty?.pellets ?? 7;
            const others = nearby(zombies, target.position, 30).filter(z => z !== target);
            const onTarget = Math.ceil(pellets * 0.6);
            hit(target, tw.type, (tw.damage / pellets) * onTarget);
            const spare = pellets - onTarget;
            for (let i = 0; i < spare && others.length > 0; i++) {
              hit(others[i % others.length], tw.type, tw.damage / pellets);
            }
            break;
          }
          case 'Flame':
            hit(target, tw.type, tw.damage + BURN_DAMAGE);
            break;
          case 'Sludge': {
            const level = tw.level;
            pools.push({
              x: target.position.x,
              y: target.position.y,
              r: 35 + (level - 1) * 3,
              slow: 0.1 + (level - 1) * 0.075,
              leftMs: 4000 + ([0, 1000, 1000, 2000, 3000][level - 1] ?? 0),
            });
            if (tw.damage > 0) hit(target, tw.type, tw.damage);
            break;
          }
          default:
            hit(target, tw.type, tw.damage);
        }
      }

      // Deaths pay out
      for (const z of zombies) {
        if (!z.dead && z.health <= 0) {
          z.dead = true;
          money += REWARDS[z.type] ?? 5;
          killed++;
          corpses.push({ x: z.position.x, y: z.position.y });
        }
      }

      // Tanks and bosses smash towers
      const before = towers.filter(x => x.health > 0).length;
      siege.update(
        STEP_MS,
        zombies.filter(z => !z.dead),
        towers
      );
      wrecks += Math.max(0, before - towers.filter(x => x.health > 0).length);

      if (opts.buildsDuringWaves && t - lastSpend >= 1000) {
        lastSpend = t;
        spend();
      }
      for (let i = zombies.length - 1; i >= 0; i--) if (zombies[i].dead) zombies.splice(i, 1);
    }

    const lost = startLives - lives;
    if (lost > worstWaveLoss) {
      worstWaveLoss = lost;
      worstWave = wave;
    }
    if (lives <= 0) break;
    money += 50 + wave * 10;
  }

  ZombieStats.setWaveHealthGrowth(previousGrowth);
  return {
    levelId: level.id,
    won: lives > 0,
    wavesCleared: lives > 0 ? totalWaves : wave - 1,
    totalWaves,
    livesLeft: Math.max(0, lives),
    startLives: level.startingLives,
    worstWaveLoss,
    worstWave,
    towers: towers.length,
    wrecks,
    spawned,
    killed,
    bank: money,
  };
}
