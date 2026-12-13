import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

vi.mock('pixi.js');

import { SoundManager } from '../src/managers/audio/SoundManager';
import { TimeControlManager, TimeSpeed } from '../src/managers/TimeControlManager';
import { preferredTargetMode } from '../src/objects/Tower';
import { CONTROLS, sliderValueAt } from '../src/ui/SettingsPanel';
import { EventBus } from '../src/utils/EventBus';
import { PlayerPrefs } from '../src/utils/PlayerPrefs';

function fakeStorage() {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => {
      data.set(k, String(v));
    },
    removeItem: (k: string) => {
      data.delete(k);
    },
    clear: () => data.clear(),
    data,
  };
}

let storage: ReturnType<typeof fakeStorage>;

beforeEach(() => {
  storage = fakeStorage();
  vi.stubGlobal('localStorage', storage);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('PlayerPrefs', () => {
  test('falls back to defaults for missing or bad values', () => {
    expect(PlayerPrefs.getVolume()).toBe(1);
    storage.setItem('ztd.volume', 'loud');
    expect(PlayerPrefs.getVolume()).toBe(1);
    storage.setItem('ztd.volume', '7');
    expect(PlayerPrefs.getVolume()).toBe(1);
    PlayerPrefs.setVolume(0.35);
    expect(PlayerPrefs.getVolume()).toBe(0.35);

    expect(PlayerPrefs.getSpeed([1, 2])).toBeNull();
    storage.setItem('ztd.speed', '3');
    expect(PlayerPrefs.getSpeed([1, 2])).toBeNull();
    PlayerPrefs.setSpeed(2);
    expect(PlayerPrefs.getSpeed([1, 2])).toBe(2);

    storage.setItem('ztd.aim', 'random');
    expect(PlayerPrefs.getAim(['closest', 'first'] as const)).toBeNull();
  });

  test('survives storage that throws', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    });
    expect(PlayerPrefs.getVolume()).toBe(1);
    expect(() => PlayerPrefs.setVolume(0.5)).not.toThrow();
  });
});

describe('remembered choices', () => {
  test('game speed carries over to the next visit', () => {
    const first = new TimeControlManager();
    expect(first.getCurrentSpeed()).toBe(TimeSpeed.NORMAL);
    first.setSpeed(TimeSpeed.FAST);

    const next = new TimeControlManager();
    expect(next.getCurrentSpeed()).toBe(TimeSpeed.FAST);
    expect(next.getTimeMultiplier()).toBe(2);
  });

  test('new towers use the last aim the player picked', () => {
    expect(preferredTargetMode()).toBe('closest');
    PlayerPrefs.setAim('strongest');
    expect(preferredTargetMode()).toBe('strongest');
  });

  test('volume is remembered and moving it up unmutes', () => {
    const bus = EventBus.create();
    const sound = new SoundManager(bus, () => null as unknown as AudioContext);
    expect(sound.getVolume()).toBe(1);
    sound.setVolume(0.4);
    expect(PlayerPrefs.getVolume()).toBe(0.4);

    if (!sound.isMuted()) sound.toggleMute();
    sound.setVolume(0.6);
    expect(sound.isMuted()).toBe(false);
    sound.dispose();

    const again = new SoundManager(EventBus.create(), () => null as unknown as AudioContext);
    expect(again.getVolume()).toBe(0.6);
    again.dispose();
  });
});

describe('settings screen', () => {
  test('slider snaps to 5% steps and clamps', () => {
    expect(sliderValueAt(-20, 300)).toBe(0);
    expect(sliderValueAt(150, 300)).toBe(0.5);
    expect(sliderValueAt(152, 300)).toBe(0.5);
    expect(sliderValueAt(999, 300)).toBe(1);
  });

  test('controls list covers the main keys', () => {
    const keys = CONTROLS.map(([key]) => key).join(' ');
    for (const key of ['1 - 7', 'Space', 'T', 'V', 'H', 'Shift + 1 - 4']) {
      expect(keys).toContain(key);
    }
  });
});
