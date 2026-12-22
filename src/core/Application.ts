import { Application, CullerPlugin, extensions } from 'pixi.js';
import { touchScreenResolution } from '../utils/mobileShell';
import { ScaleManager } from '../utils/ScaleManager';
import { setStaticCachingAllowed } from '../utils/staticCache';

export interface AppContext {
  app: Application;
  scaleManager: ScaleManager;
}

export async function createApp(): Promise<AppContext> {
  const app = new Application();

  await app.init({
    background: '#101010',
    width: 1280,
    height: 768,
    // Phones show the game at about half size, so draw at the screen's own
    // pixel density (capped at 2x) to keep small text sharp
    resolution: touchScreenResolution(),
    autoDensity: true,
  });

  // The Canvas2D fallback draws cached textures out of place once the stage is scaled
  setStaticCachingAllowed(app.renderer.name !== 'canvas');

  extensions.add(CullerPlugin);

  document.getElementById('pixi-container')?.appendChild(app.canvas);

  const scaleManager = new ScaleManager(app);

  return { app, scaleManager };
}
