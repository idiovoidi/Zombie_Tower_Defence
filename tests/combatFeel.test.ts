import { beforeEach, describe, expect, test, vi } from 'vitest';

// Minimal Pixi stand-ins with the bits Zombie touches (transform points, children, events)
vi.mock('pixi.js', () => {
  class Point {
    x = 0;
    y = 0;
    set(x: number, y = x) {
      this.x = x;
      this.y = y;
    }
  }
  class Container {
    children: unknown[] = [];
    position = new Point();
    pivot = new Point();
    scale = new Point();
    visible = true;
    alpha = 1;
    parent: unknown = null;
    private handlers = new Map<string, Array<(data: unknown) => void>>();
    addChild(child: unknown) {
      this.children.push(child);
      return child;
    }
    removeChild() {
      return this;
    }
    on(event: string, fn: (data: unknown) => void) {
      this.handlers.set(event, [...(this.handlers.get(event) ?? []), fn]);
      return this;
    }
    emit(event: string, data: unknown) {
      for (const fn of this.handlers.get(event) ?? []) fn(data);
      return true;
    }
    removeAllListeners() {
      this.handlers.clear();
      return this;
    }
    destroy() {
      this.children = [];
    }
  }
  class Graphics extends Container {
    clear() {
      return this;
    }
    rect() {
      return this;
    }
    fill() {
      return this;
    }
  }
  class Text extends Container {}
  return { Container, Graphics, Text };
});

const abilityCalls: string[] = [];
vi.mock('../src/renderers/zombies', () => ({
  ZombieRendererFactory: {
    create: () => ({
      setZombieType: vi.fn(),
      render: vi.fn(),
      update: vi.fn(),
      showDamageEffect: vi.fn(),
      reset: vi.fn(),
      destroy: vi.fn(),
      playAbility: (kind: string) => abilityCalls.push(kind),
    }),
  },
}));

const { BossZombie } = await import('../src/objects/zombies/BossZombie');
const { EventBus, GameEvents } = await import('../src/utils/EventBus');
const { HitStop } = await import('../src/utils/HitStop');
const { damageNumberLook, DAMAGE_NUMBER_MIN } = await import(
  '../src/renderers/effects/DamageNumbers'
);
const { SoundManager } = await import('../src/managers/audio/SoundManager');

/** Web Audio stand-in: every node accepts any call; counts how many sources were started. */
function fakeAudio() {
  let started = 0;
  // Each node is callable and has any property, so `osc.frequency.setValueAtTime(...)` and
  // `src.connect(f).connect(g)` both work; properties are cached so set values stick
  const node = (): Record<string, unknown> => {
    const props = new Map<string | symbol, unknown>();
    return new Proxy(() => undefined, {
      get(_target, prop) {
        if (props.has(prop)) return props.get(prop);
        if (prop === 'then') return undefined;
        if (prop === 'start') return () => started++;
        if (prop === 'getChannelData') return () => new Float32Array(4096);
        if (prop === 'duration') return 2;
        const child = node();
        props.set(prop, child);
        return child;
      },
      set(_target, prop, value) {
        props.set(prop, value);
        return true;
      },
      apply() {
        return node();
      },
    }) as unknown as Record<string, unknown>;
  };
  const ctx = {
    state: 'running',
    currentTime: 1,
    sampleRate: 44100,
    destination: node(),
    resume: () => Promise.resolve(),
  };
  const proxy = new Proxy(ctx as Record<string | symbol, unknown>, {
    get(target, prop) {
      if (prop in target) return target[prop];
      return node();
    },
  });
  return { ctx: proxy as unknown as AudioContext, started: () => started, raw: ctx };
}

/** Same way ZombieManager hands a spawned zombie its path. */
function setPath(z: object, path: Array<{ x: number; y: number }>) {
  (z as { waypoints: Array<{ x: number; y: number }> }).waypoints = path;
}

describe('Boss calls in a horde', () => {
  beforeEach(() => {
    abilityCalls.length = 0;
  });

  test('roars, emits the ability event and spawns swarm zombies on its path', () => {
    const bus = EventBus.create();
    EventBus.setInstance(bus);
    const heard: Array<{ kind: string; count: number }> = [];
    bus.on(GameEvents.ZOMBIE_ABILITY, e => heard.push(e));

    const boss = new BossZombie(100, 100, 5);
    setPath(boss, [
      { x: 100, y: 100 },
      { x: 400, y: 100 },
    ]);
    const spawned: Array<{ x: number; y: number; path: Array<{ x: number; y: number }> }> = [];
    boss.setAbilityContext({
      spawnSwarmAt: (x, y, path) => spawned.push({ x, y, path }),
    });

    boss.update(6000);
    expect(spawned).toHaveLength(0); // not straight away, but it roars as it arrives
    expect(heard).toEqual([expect.objectContaining({ kind: 'arrive' })]);
    boss.update(1500);

    expect(boss.getHordeCallsMade()).toBe(1);
    expect(heard[1]).toEqual(expect.objectContaining({ kind: 'horde', count: 2 }));
    expect(abilityCalls).toEqual(['arrive', 'horde']);
    expect(spawned).toHaveLength(2);
    for (const s of spawned) {
      expect(Math.hypot(s.x - boss.position.x, s.y - boss.position.y)).toBeLessThan(30);
      expect(s.path[s.path.length - 1]).toEqual({ x: 400, y: 100 });
    }
  });

  test('calls at most five times and never without a context', () => {
    EventBus.setInstance(EventBus.create());
    const boss = new BossZombie(0, 0, 5);
    setPath(boss, [
      { x: 0, y: 0 },
      { x: 10_000, y: 0 },
    ]);
    boss.update(20_000);
    expect(boss.getHordeCallsMade()).toBe(0);

    let spawned = 0;
    boss.setAbilityContext({ spawnSwarmAt: () => spawned++ });
    for (let i = 0; i < 40; i++) boss.update(5000);
    expect(boss.getHordeCallsMade()).toBe(5);
    expect(spawned).toBeGreaterThanOrEqual(10);
  });
});

describe('Hit pause', () => {
  test('slows the game for the requested real time, then runs at full speed', () => {
    const stop = new HitStop();
    stop.request(100);
    expect(stop.step(16)).toBeCloseTo(0.05);
    let t = 16;
    while (stop.isActive()) {
      stop.step(16);
      t += 16;
    }
    expect(t).toBeGreaterThanOrEqual(100);
    expect(t).toBeLessThan(140);
    expect(stop.step(16)).toBe(1);
  });

  test('small pauses right after one are ignored so kills do not stutter', () => {
    const stop = new HitStop();
    stop.request(50);
    for (let i = 0; i < 5; i++) stop.step(16);
    stop.request(45);
    expect(stop.isActive()).toBe(false);
    stop.request(140); // a boss still gets its moment
    expect(stop.isActive()).toBe(true);
  });

  test('a boss kill on the bus triggers it', () => {
    const bus = EventBus.create();
    const stop = new HitStop();
    stop.bind(bus);
    bus.emit(GameEvents.ZOMBIE_KILLED, {
      type: 'Basic',
      reward: 1,
    });
    expect(stop.isActive()).toBe(false);
    bus.emit(GameEvents.ZOMBIE_KILLED, {
      type: 'Boss',
      reward: 1,
    });
    expect(stop.isActive()).toBe(true);
  });
});

describe('Damage numbers', () => {
  test('only big hits get a number, and the biggest are larger', () => {
    expect(damageNumberLook(DAMAGE_NUMBER_MIN - 1, 'Sniper', false)).toBeNull();
    const mid = damageNumberLook(45.4, 'Sniper', false);
    const big = damageNumberLook(250, 'Sniper', true);
    expect(mid?.text).toBe('45');
    expect(big?.text).toBe('250!');
    expect(big?.fontSize).toBeGreaterThan(mid?.fontSize ?? 0);
    expect(damageNumberLook(Number.NaN, 'Sniper', false)).toBeNull();
  });
});

describe('Sound effects', () => {
  test('a cleared wave chimes, unless it was the last one and the fanfare plays', async () => {
    const bus = EventBus.create();
    const audio = fakeAudio();
    const sound = new SoundManager(bus, () => audio.ctx);
    sound.unlock();
    if (sound.isMuted()) sound.toggleMute();
    const played: string[] = [];
    const realPlay = sound.play.bind(sound);
    sound.play = (name, x) => {
      played.push(name);
      return realPlay(name, x);
    };

    bus.emit(GameEvents.WAVE_COMPLETE, { wave: 1, zombiesSpawned: 5, livesLost: 0 });
    await new Promise(r => setTimeout(r, 5));
    expect(played).toEqual(['wave_clear']);

    played.length = 0;
    bus.emit(GameEvents.WAVE_COMPLETE, { wave: 10, zombiesSpawned: 5, livesLost: 0 });
    bus.emit(GameEvents.GAME_VICTORY, {
      levelId: 'x',
      wave: 10,
      score: 1,
      livesRemaining: 1,
      unlockedLevelIds: [],
      stars: 3,
      newBestStars: false,
      starsGained: 0,
    });
    await new Promise(r => setTimeout(r, 5));
    expect(played).toEqual(['victory']);
    sound.dispose();
  });

  test('is silent and safe with no Web Audio', () => {
    const bus = EventBus.create();
    const sound = new SoundManager(bus, () => null as unknown as AudioContext);
    sound.unlock();
    expect(sound.play('explosion')).toBe(false);
    bus.emit(GameEvents.EXPLOSION, { x: 0, y: 0, radius: 50 });
    sound.dispose();
  });

  test('plays a shot, drops repeats inside the gap and respects mute', () => {
    const bus = EventBus.create();
    const audio = fakeAudio();
    const sound = new SoundManager(bus, () => audio.ctx);
    sound.unlock();
    if (sound.isMuted()) sound.toggleMute();

    bus.emit(GameEvents.TOWER_FIRED, { type: 'MachineGun', upgradeLevel: 1, x: 100, y: 0 });
    expect(audio.started()).toBeGreaterThan(0);

    expect(sound.play('shot_MachineGun', 100)).toBe(false); // same instant: throttled
    audio.raw.currentTime += 0.1;
    expect(sound.play('shot_MachineGun', 100)).toBe(true);

    const heardMute: boolean[] = [];
    sound.onMuteChange(m => heardMute.push(m));
    sound.toggleMute();
    expect(heardMute).toEqual([true]);
    audio.raw.currentTime += 1;
    expect(sound.play('explosion')).toBe(false);
    sound.toggleMute();
    sound.dispose();
  });
});
