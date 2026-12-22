import { describe, expect, it } from 'vitest';
import { TipsManager } from '../src/managers/TipsManager';

function store(done = false) {
  const s = {
    done,
    isDone: () => s.done,
    markDone: () => {
      s.done = true;
    },
  };
  return s;
}

describe('first-game tips', () => {
  it('only runs on the first level, once', () => {
    const s = store();
    const tips = new TipsManager(s);
    tips.begin(false);
    expect(tips.getCurrent()).toBeNull();
    tips.begin(true);
    expect(tips.getCurrent()?.id).toBe('build');
    s.done = true;
    tips.begin(true);
    expect(tips.getCurrent()).toBeNull();
  });

  it('advances on the right event, after a short gap', () => {
    const tips = new TipsManager(store());
    tips.begin(true);
    tips.notify('towerUpgraded');
    expect(tips.getCurrent()?.id).toBe('build');
    tips.notify('towerPlaced');
    expect(tips.getCurrent()).toBeNull();
    tips.update(2000);
    expect(tips.getCurrent()?.id).toBe('mix');
    tips.notify('towerPlaced');
    tips.update(2000);
    expect(tips.getCurrent()?.id).toBe('wave');
    tips.notify('waveStarted');
    tips.update(2000);
    expect(tips.getCurrent()?.id).toBe('upgrade');
  });

  it('times out, can be skipped, and marks done at the end', () => {
    const s = store();
    const tips = new TipsManager(s);
    tips.begin(true);
    for (let i = 0; i < 10 && !s.done; i++) {
      tips.dismiss();
      tips.update(2000);
    }
    expect(s.done).toBe(true);
    expect(tips.getCurrent()).toBeNull();

    const t2 = new TipsManager(store());
    t2.begin(true);
    t2.update(61000);
    t2.update(2000);
    expect(t2.getCurrent()?.id).toBe('mix');
  });
});
