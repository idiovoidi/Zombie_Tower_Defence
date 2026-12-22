import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { HasWaypoints } from '../src/types/zombie-waypoints';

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
    addChildAt(child: unknown) {
      return this.addChild(child);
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
    circle() {
      return this;
    }
    stroke() {
      return this;
    }
    fill() {
      return this;
    }
  }
  class Text extends Container {}
  return { Container, Graphics, Text };
});

vi.mock('../src/renderers/zombies', () => ({
  ZombieRendererFactory: {
    create: () => ({
      setZombieType: vi.fn(),
      render: vi.fn(),
      update: vi.fn(),
      showDamageEffect: vi.fn(),
      reset: vi.fn(),
      destroy: vi.fn(),
      playAbility: vi.fn(),
    }),
  },
}));

const { BOSSES } = await import('../src/config/bosses');
const { NamedBossZombie } = await import('../src/objects/zombies/NamedBossZombie');
const { FastZombie } = await import('../src/objects/zombies/FastZombie');
const { EventBus } = await import('../src/utils/EventBus');

describe('named boss on the map', () => {
  beforeEach(() => EventBus.setInstance(EventBus.create()));

  it('has its own health, and comes back fresh from the pool', () => {
    const boss = new NamedBossZombie(0, 0, 5, 'zero');
    boss.init(0, 0, 5);
    const full = boss.getMaxHealth();
    const plain = new NamedBossZombie(0, 0, 5, 'landlord');
    plain.init(0, 0, 5);
    expect(full / plain.getMaxHealth()).toBeCloseTo(BOSSES.zero.health / BOSSES.landlord.health, 2);
    boss.takeDamage(100, 'Sniper');
    boss.init(0, 0, 5);
    expect(boss.getMaxHealth()).toBe(full);
    expect(boss.getHealth()).toBe(full);
    expect(boss.getBrain().worstTower()).toBeNull();
  });

  it('a hidden boss can be found again by hitting it', () => {
    const boss = new NamedBossZombie(0, 0, 5, 'antlers');
    boss.init(0, 0, 5);
    expect(boss.isCloaked()).toBe(false);
    boss.cloak(5000);
    expect(boss.isCloaked()).toBe(true);
    boss.takeDamage(1, 'Flame');
    expect(boss.isCloaked()).toBe(false);
  });

  it('gets round every corner, however long the frames are', () => {
    for (const frameMs of [16, 133, 160, 400]) {
      const runner = new FastZombie(0, 0, 9);
      runner.init(0, 0, 9);
      (runner as unknown as HasWaypoints).waypoints = [
        { x: 0, y: 0 },
        { x: 100, y: 0 },
        { x: 100, y: 60 },
        { x: 130, y: 60 },
        { x: 130, y: 200 },
      ];
      let ms = 0;
      while (!runner.hasReachedEnd() && ms < 120_000) {
        runner.update(frameMs);
        ms += frameMs;
      }
      expect(runner.hasReachedEnd(), `${frameMs} ms frames`).toBe(true);
    }
  });
});
