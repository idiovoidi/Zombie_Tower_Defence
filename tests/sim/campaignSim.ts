/**
 * Campaign balance simulator.
 *
 * Plays a whole level headlessly, from the real game data: the level's money and lives, the
 * map's path, the wave table (counts, spawn spacing, difficulty scale), zombie health, speed,
 * reward and camp damage, tower stats, upgrade costs, upgrade paths, damage resistances, boss
 * and necro summons, the named bosses' moves (with the real BossBrain), and tanks smashing towers (with the real TowerSiegeManager).
 *
 * A scripted player builds and upgrades by "damage per pass per dollar" and repairs wrecked
 * towers. It is a model, not the game: no projectile travel or misses, no limb damage, simple
 * splash shapes. Use it to compare levels and spot outliers, then confirm by playing.
 */

import {
  priceForCopy,
  sludgePoolStats,
  TOWER_MAX_LEVEL,
  waveClearBonus,
} from '../../src/config/balanceConstants';
import { BOSSES, type BossId } from '../../src/config/bosses';
import { CLOAK, COMBOS, comboFor, hitMultiplier, litMultiplier } from '../../src/config/combos';
import { type DailyChallenge, PLAIN_RULES } from '../../src/config/daily';
import { boostAt, FLOODLIGHT, floodlightStats } from '../../src/config/floodlight';
import { GameConfig } from '../../src/config/gameConfig';
import {
  calculateGrenadeBlastRadius,
  calculateTowerRange,
  calculateUpgradeCost,
  getTowerStats,
} from '../../src/config/towerConstants';
import { SPECIALTY_LEVEL, type TowerSpecialty } from '../../src/config/towerSpecialties';
import {
  convertToTowerType,
  convertToZombieType,
  getDamageModifier,
} from '../../src/config/zombieResistances';
import { zombieType } from '../../src/config/zombieTypes';
import {
  distToSegment,
  effectiveDps,
  pathCoverage,
  pickSpecialty,
  statsAt,
} from '../../src/debug/buildValue';
import { dailyWaves } from '../../src/managers/dailyLevel';
import { towerRepairCost } from '../../src/managers/EconomyState';
import type { LevelData } from '../../src/managers/LevelManager';
import { MapManager } from '../../src/managers/MapManager';
import { TowerSiegeManager } from '../../src/managers/TowerSiegeManager';
import { WaveManager } from '../../src/managers/WaveManager';
import { BossBrain } from '../../src/objects/zombies/BossBrain';
import { BurnState } from '../../src/objects/zombies/BurnState';
import { MarkState } from '../../src/objects/zombies/MarkState';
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
const BURN_DAMAGE = BurnState.DAMAGE_PER_SECOND * (BurnState.BURN_MS / 1000);
const BOSS_MAX_CALLS = 5;

const SIM_TOWER_TYPES = [
  'MachineGun',
  'Shotgun',
  'Flame',
  'Sludge',
  'Sniper',
  'Grenade',
  'Tesla',
  'Floodlight',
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
  public readonly marks = new MarkState();
  public revealedMs = 0;
  public cloakMs = 0;
  public hurryMs = 0;
  public hurryPace = 1;
  public pace = 1;
  public brain: BossBrain | null = null;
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
  hiddenFrom(p: Point): boolean {
    return (
      (this.type === 'Stealth' || this.cloakMs > 0) &&
      this.revealedMs <= 0 &&
      (p.x - this.position.x) ** 2 + (p.y - this.position.y) ** 2 > CLOAK.SPOT_RANGE ** 2
    );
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
  public jammedMs = 0;
  public health: number;
  public maxHealth: number;
  public damage = 0;
  public range = 0;
  public fireRate = 0;
  constructor(
    public readonly type: string,
    public readonly position: Point,
    public readonly paid: number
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
    let total = this.paid;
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

interface Segment {
  a: Point;
  b: Point;
  weight: number; // share of zombies that walk it
}

export interface SimOptions {
  seed: number;
  /** Builds and upgrades mid-wave as well as between waves. */
  buildsDuringWaves: boolean;
  /** 1 = always takes the best spot; higher picks at random among that many top spots. */
  spotChoice: number;
  /** Extra starting money (for "how much slack is there" checks). */
  moneyDelta?: number;
  /** Play this day's challenge (pass the level dailyLevel makes from it). */
  daily?: DailyChallenge;
  /** Most towers the player will build (default: as many as fit). */
  maxTowers?: number;
  /** Highest level the player upgrades to (default: max). */
  maxLevel?: number;
  /** Only these tower types (default: all), to test one-tower strategies. */
  types?: readonly string[];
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
  /** How the named bosses did: moves landed and broken, and how far down the road the last fell. */
  boss: { strikes: number; broken: number; reached: number };
  /** Money left unspent at the end. */
  bank: number;
  /** Damage dealt per tower type. */
  damageBy: Record<string, number>;
  /** Towers standing at the end, per type. */
  builtBy: Record<string, number>;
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

  const coverage = (p: Point, range: number): number => pathCoverage(segments, p, range);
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
  const rules = opts.daily?.rules ?? PLAIN_RULES;
  waves.setBaseDifficulty(WaveManager.DIFFICULTY_SCALE[level.difficulty] * rules.crowd);
  waves.setLevel(level.id);
  if (opts.daily) waves.setDaily(dailyWaves(opts.daily));
  ZombieStats.setTwist(rules.zombieHealth, rules.zombieSpeed);
  const totalWaves = level.totalWaves ?? 30;
  const siege = new TowerSiegeManager(EventBus.getInstance());

  let money = level.startingMoney + (opts.moneyDelta ?? 0);
  let lives = level.startingLives;
  const towers: SimTower[] = [];
  let wrecks = 0;
  let spawned = 0;
  let killed = 0;
  const boss = { strikes: 0, broken: 0, reached: 0 };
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

  /** Damage per pass a Floodlight here adds to the towers beside it. */
  const lightGain = (p: Point, level: number, path: SimTower['specialty']): number => {
    const { aura, boost } = floodlightStats(level, path);
    return towers
      .filter(
        t => t.type !== 'Floodlight' && Math.hypot(t.position.x - p.x, t.position.y - p.y) <= aura
      )
      .reduce(
        (sum, t) =>
          sum +
          effectiveDps(t.type, t.level, t.specialty) * cachedCoverage(t.position, t.range) * boost,
        0
      );
  };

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
        if (type === rules.banned) continue;
        if (towers.length >= Math.min(opts.maxTowers ?? 99, rules.maxTowers ?? 99)) break;
        if (opts.types && !opts.types.includes(type)) continue;
        const cost = Math.floor(
          priceForCopy(getTowerStats(type)?.cost ?? 0, typeCount(type)) * rules.prices
        );
        const ranked = topFree(type, opts.spotChoice);
        if (ranked.length === 0) continue;
        const pick = { ...ranked[Math.floor(rng() * ranked.length)] };
        const variety = 1 / (1 + 0.2 * typeCount(type));
        let value = effectiveDps(type, 1, null) * pick.c * variety;
        if (type === 'Sludge') {
          // Slowing is worth a share of the damage already covering that stretch
          const near = towers
            .filter(t => Math.hypot(t.position.x - pick.p.x, t.position.y - pick.p.y) < t.range)
            .reduce((sum, t) => sum + effectiveDps(t.type, t.level, t.specialty), 0);
          value = typeCount('Sludge') >= Math.floor(towers.length / 6) ? 0 : near * pick.c * 0.12;
        }
        if (type === 'Floodlight') {
          // Worth the extra shots of everything already standing beside a spot
          let best = 0;
          for (const spot of spots) {
            if (!isFree(spot)) continue;
            const gain = lightGain(spot, 1, null);
            if (gain > best) {
              best = gain;
              pick.p = spot;
            }
          }
          value = typeCount('Floodlight') >= Math.floor(towers.length / 6) ? 0 : best * variety;
        }
        options.push({
          cost,
          value,
          apply: () => {
            towers.push(new SimTower(type, pick.p, cost));
          },
        });
      }
      for (const t of towers) {
        if (t.level >= (opts.maxLevel ?? TOWER_MAX_LEVEL) || t.health <= 0) continue;
        const cost = calculateUpgradeCost(t.type, t.level);
        const nextSpec = t.level + 1 === SPECIALTY_LEVEL ? pickSpecialty(t.type) : t.specialty;
        const gain =
          t.type === 'Floodlight'
            ? lightGain(t.position, t.level + 1, nextSpec) -
              lightGain(t.position, t.level, t.specialty)
            : effectiveDps(t.type, t.level + 1, nextSpec) *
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
  let zombies: SimZombie[] = [];
  const damageBy: Record<string, number> = {};
  const strike = (z: SimZombie, amount: number, by: string): void => {
    damageBy[by] = (damageBy[by] ?? 0) + Math.min(amount, Math.max(0, z.health));
    z.health -= amount;
    z.brain?.noteDamage(by, amount);
    z.revealedMs = CLOAK.REVEAL_MS;
  };
  const resistance = (z: SimZombie, towerType: string): number =>
    towerType === 'Sludge'
      ? 1
      : getDamageModifier(convertToZombieType(z.type), convertToTowerType(towerType));
  /** Same rules as objects/dealDamage. */
  const hit = (z: SimZombie, towerType: string, amount: number): void => {
    if (z.dead) return;
    const combo = comboFor(towerType, z.marks);
    const resist = resistance(z, towerType) * (z.brain?.damageTaken(towerType) ?? 1);
    const dealt = amount * hitMultiplier(resist, combo) * litMultiplier(towerType, z.marks);
    strike(z, dealt, towerType);
    if (towerType === 'Tesla') {
      const elite = zombieType(z.type).elite ? COMBOS.ELITE_STUN : 1;
      z.marks.stun((combo ? COMBOS.SHOCK_STUN_MS : COMBOS.STUN_MS) * elite);
    } else if (towerType === 'Grenade') {
      z.marks.crack();
    }
    if (combo?.kind === 'flare') {
      z.marks.clearSlime();
      for (const other of nearby(zombies, z.position, COMBOS.FLARE_RADIUS)) {
        if (other === z) continue;
        other.marks.clearSlime();
        strike(
          other,
          dealt * COMBOS.FLARE_SPLASH * resistance(other, 'Flame') + BURN_DAMAGE,
          'Flame'
        );
      }
    }
  };
  const nearby = (zs: SimZombie[], p: Point, r: number): SimZombie[] =>
    zs.filter(z => !z.dead && (z.position.x - p.x) ** 2 + (z.position.y - p.y) ** 2 <= r * r);

  interface Pool {
    x: number;
    y: number;
    r: number;
    slow: number;
    dps: number;
    leftMs: number;
  }

  let wave = 0;
  for (wave = 1; wave <= totalWaves; wave++) {
    spend();
    const startLives = lives;
    const queue: Array<{ type: string; at: number; route: Route; boss?: BossId }> = [];
    for (const squad of waves.getSquads(wave)) {
      const route = routes[Math.floor(rng() * routes.length)];
      for (let i = 0; i < squad.count; i++) {
        queue.push({
          type: squad.type,
          at: squad.atMs + i * squad.gapMs,
          route,
          boss: squad.boss,
        });
      }
    }
    queue.sort((a, b) => a.at - b.at);

    zombies = [];
    const corpses: Point[] = [];
    const pools: Pool[] = [];
    /** The real boss brain, given the simulator's zombies and towers to work on. */
    const makeBrain = (z: SimZombie, id: BossId): BossBrain =>
      new BossBrain(
        id,
        {
          healthRatio: () => z.health / z.maxHealth,
          isStunned: () => z.marks.stunned,
          isBogged: () => z.slow > 0,
          isCracked: () => z.marks.cracked,
          sealArmor: () => z.marks.seal(),
          mend: share => {
            z.health = Math.min(z.maxHealth, z.health + z.maxHealth * share);
          },
          setPace: pace => {
            z.pace = pace;
          },
          stagger: ms => z.marks.hold(ms),
          cloak: ms => {
            z.cloakMs = ms;
            z.revealedMs = 0;
          },
        },
        {
          company: radius =>
            nearby(zombies, z.position, radius)
              .filter(other => other !== z)
              .map(other => ({
                isElite: () => zombieType(other.type).elite === true,
                mend: share => {
                  other.health = Math.min(other.maxHealth, other.health + other.maxHealth * share);
                },
                hurry: (pace, ms) => {
                  other.hurryPace = pace;
                  other.hurryMs = ms;
                },
                cloak: ms => {
                  other.cloakMs = ms;
                  other.revealedMs = 0;
                },
                swallow: () => {
                  other.dead = true;
                },
              })),
          jamTowers: (radius, ms) => {
            const near = towers.filter(
              tw => Math.hypot(tw.position.x - z.position.x, tw.position.y - z.position.y) <= radius
            );
            for (const tw of near) tw.jammedMs = ms;
            return near.length;
          },
          summon: count => {
            for (let i = 0; i < count; i++) {
              makeZombie(GameConfig.ZOMBIE_TYPES.SWARM, z.route, z.travelled);
            }
          },
          siblings: () =>
            zombies.filter(other => other !== z && !other.dead && other.brain?.id === id).length,
        },
        act => {
          if (act === 'strike') boss.strikes++;
          if (act === 'broken') boss.broken++;
        }
      );
    const makeZombie = (type: string, route: Route, from = 0, bossId?: BossId): SimZombie => {
      const hp =
        ZombieStats.calculateZombieHealth(type, wave) * (bossId ? BOSSES[bossId].health : 1);
      const z = new SimZombie(
        type,
        hp,
        hp,
        ZombieStats.getSpeed(type) * (bossId ? BOSSES[bossId].speed : 0.85 + rng() * 0.3),
        route,
        rng
      );
      z.travelled = from;
      route.at(from, z.position);
      zombies.push(z);
      spawned++;
      if (bossId) z.brain = makeBrain(z, bossId);
      return z;
    };

    let t = 0;
    let lastSpend = 0;
    while ((queue.length > 0 || zombies.some(z => !z.dead)) && t < MAX_WAVE_MS && lives > 0) {
      t += STEP_MS;
      while (queue.length > 0 && queue[0].at <= t) {
        const q = queue.shift();
        if (q) makeZombie(q.type, q.route, 0, q.boss);
      }

      // Move, abilities
      for (const z of zombies) {
        if (z.dead) continue;
        z.marks.update(STEP_MS);
        z.revealedMs -= STEP_MS;
        z.cloakMs -= STEP_MS;
        z.hurryMs -= STEP_MS;
        const pace = z.pace * (z.hurryMs > 0 ? z.hurryPace : 1);
        if (!z.marks.stunned) z.travelled += z.speed * pace * (1 - z.slow) * (STEP_MS / 1000);
        z.route.at(z.travelled, z.position);
        z.brain?.update(STEP_MS);
        if (z.brain) boss.reached = Math.max(boss.reached, z.travelled / z.route.length);
        z.slow = 0;
        if (!z.brain && (z.type === 'Boss' || z.type === 'NecroTank')) {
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
          lives -= zombieType(z.type).campDamage;
        }
      }

      // Sludge pools slow
      for (const pool of pools) {
        pool.leftMs -= STEP_MS;
        for (const z of nearby(zombies, pool, pool.r)) {
          z.slow = Math.max(z.slow, pool.slow);
          z.marks.slime();
          strike(z, (pool.dps * STEP_MS) / 1000, 'Sludge');
        }
      }
      for (let i = pools.length - 1; i >= 0; i--) if (pools[i].leftMs <= 0) pools.splice(i, 1);

      // Floodlights light what they reach and speed up their neighbours
      const lights = towers
        .filter(tw => tw.type === 'Floodlight' && tw.health > 0 && tw.jammedMs <= 0)
        .map(tw => ({
          x: tw.position.x,
          y: tw.position.y,
          range: tw.range,
          stats: floodlightStats(tw.level, tw.specialty),
        }));
      for (const light of lights) {
        for (const z of nearby(zombies, light, light.range)) {
          z.marks.light(FLOODLIGHT.LIT_MS);
          z.revealedMs = Math.max(z.revealedMs, FLOODLIGHT.LIT_MS);
          z.slow = 1 - (1 - z.slow) * (1 - light.stats.dazzle);
        }
      }

      // Towers fire (default aim: closest)
      for (const tw of towers) {
        tw.cooldown -= STEP_MS;
        tw.jammedMs -= STEP_MS;
        if (tw.jammedMs > 0) tw.cooldown = Math.max(tw.cooldown, 0);
        if (tw.type === 'Floodlight') continue;
        if (tw.health <= 0 || tw.cooldown > 0 || tw.jammedMs > 0) continue;
        let target: SimZombie | null = null;
        let best = tw.range * tw.range;
        for (const z of zombies) {
          if (z.dead || z.hiddenFrom(tw.position)) continue;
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
        tw.cooldown += 1000 / (tw.fireRate * (1 + rules.rapid + boostAt(tw.position, lights)));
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
            const scatter = target.marks.lit
              ? 0
              : Math.min(60, Math.max(35, d * 0.35)) * Math.sqrt(rng());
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
            const pool = sludgePoolStats(tw.level);
            pools.push({
              x: target.position.x,
              y: target.position.y,
              r: pool.radius,
              slow: pool.slow,
              dps: tw.damage,
              leftMs: pool.durationMs,
            });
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
          money += Math.round(zombieType(z.type).reward * rules.bounty);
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
    money += waveClearBonus(wave);
  }

  ZombieStats.setWaveHealthGrowth(previousGrowth);
  ZombieStats.setTwist(1, 1);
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
    boss,
    bank: money,
    damageBy,
    builtBy: Object.fromEntries(SIM_TOWER_TYPES.map(type => [type, typeCount(type)])),
  };
}
