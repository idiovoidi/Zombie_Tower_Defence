import { describe, expect, it, vi } from 'vitest';
import { cacheStatic, setStaticCachingAllowed } from '../src/utils/staticCache';

describe('cacheStatic', () => {
  it('caches on GPU renderers and skips it on the Canvas2D fallback', () => {
    const container = { cacheAsTexture: vi.fn() };

    setStaticCachingAllowed(false);
    cacheStatic(container as never);
    expect(container.cacheAsTexture).not.toHaveBeenCalled();

    setStaticCachingAllowed(true);
    cacheStatic(container as never);
    expect(container.cacheAsTexture).toHaveBeenCalledWith(true);
  });
});
