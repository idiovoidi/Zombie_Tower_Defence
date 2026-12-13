import type { Container } from 'pixi.js';

/**
 * Whether static UI parts may be cached as textures.
 *
 * Pixi's Canvas2D fallback (used when the browser has no WebGL) draws cached textures in the
 * wrong place once the stage is scaled to fit the window: the bottom bar and panel
 * backgrounds slid up and left of their text, or vanished at small window sizes.
 * Caching only saves a little drawing, so it is turned off on that renderer.
 */
let cachingAllowed = true;

export function setStaticCachingAllowed(allowed: boolean): void {
  cachingAllowed = allowed;
}

export function isStaticCachingAllowed(): boolean {
  return cachingAllowed;
}

/** Cache a container of static parts as one texture, where the renderer draws that correctly. */
export function cacheStatic(container: Container): void {
  if (cachingAllowed) {
    container.cacheAsTexture(true);
  }
}
