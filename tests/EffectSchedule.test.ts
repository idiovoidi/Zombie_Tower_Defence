import { afterEach, describe, expect, it } from 'vitest';
import { EffectCleanupManager } from '../src/utils/EffectCleanupManager';

describe('EffectCleanupManager.after (game-time effect cleanup)', () => {
  afterEach(() => EffectCleanupManager.clearAll());

  it('runs once enough game time has passed, not before', () => {
    let ran = 0;
    EffectCleanupManager.after(100, () => ran++);
    EffectCleanupManager.tick(60);
    expect(ran).toBe(0);
    EffectCleanupManager.tick(50);
    expect(ran).toBe(1);
    EffectCleanupManager.tick(500);
    expect(ran).toBe(1);
  });

  it('does not age while the game is paused', () => {
    let ran = false;
    EffectCleanupManager.after(100, () => {
      ran = true;
    });
    EffectCleanupManager.tick(0);
    expect(ran).toBe(false);
    expect(EffectCleanupManager.getCounts().scheduled).toBe(1);
  });

  it('a callback may schedule another one', () => {
    const order: string[] = [];
    EffectCleanupManager.after(10, () => {
      order.push('a');
      EffectCleanupManager.after(10, () => order.push('b'));
    });
    EffectCleanupManager.tick(10);
    EffectCleanupManager.tick(10);
    expect(order).toEqual(['a', 'b']);
  });

  it('clearAll drops pending effects (level reset)', () => {
    let ran = false;
    EffectCleanupManager.after(10, () => {
      ran = true;
    });
    EffectCleanupManager.clearAll();
    EffectCleanupManager.tick(100);
    expect(ran).toBe(false);
  });
});
