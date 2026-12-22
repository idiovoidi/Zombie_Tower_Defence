import { UI_FONT_FACES } from '../config/uiTheme';

/**
 * Pixi draws text once into a texture, so the fonts have to be there first. Never holds the game
 * up for long: with no font support or a slow network the fallback faces are used.
 */
export async function loadFonts(timeoutMs = 2500): Promise<void> {
  const fonts = typeof document === 'undefined' ? undefined : document.fonts;
  if (!fonts?.load) {
    return;
  }
  const faces = Promise.allSettled(UI_FONT_FACES.map(face => fonts.load(face)));
  await Promise.race([faces, new Promise(resolve => setTimeout(resolve, timeoutMs))]);
}
