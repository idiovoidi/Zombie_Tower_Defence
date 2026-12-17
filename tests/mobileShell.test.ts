import { describe, expect, it } from 'vitest';
import { canGoFullscreen, touchScreenResolution } from '../src/utils/mobileShell';

describe('phone page helpers', () => {
  it('draws at the screen density on touch screens, capped at 2x', () => {
    expect(touchScreenResolution(3, true)).toBe(2);
    expect(touchScreenResolution(1.5, true)).toBe(1.5);
    expect(touchScreenResolution(1, true)).toBe(1);
  });

  it('keeps desktop drawing as it was', () => {
    expect(touchScreenResolution(2, false)).toBe(1);
    expect(touchScreenResolution(Number.NaN, true)).toBe(1);
  });

  it('offers full screen only where the browser allows it', () => {
    expect(canGoFullscreen({ fullscreenEnabled: true } as never)).toBe(true);
    expect(canGoFullscreen({ webkitFullscreenEnabled: true } as never)).toBe(true);
    expect(canGoFullscreen({ fullscreenEnabled: false } as never)).toBe(false);
  });
});
