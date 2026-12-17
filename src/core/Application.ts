import { Application, CullerPlugin, extensions } from 'pixi.js';
import { touchScreenResolution } from '../utils/mobileShell';
import { ScaleManager } from '../utils/ScaleManager';
import { setStaticCachingAllowed } from '../utils/staticCache';

export interface AppContext {
  app: Application;
  pixelArtRenderer: Awaited<ReturnType<typeof createPixelArtRenderer>>;
  scaleManager: ScaleManager;
}

type PixelArtRendererClass = InstanceType<
  typeof import('../utils/PixelArtRenderer').PixelArtRenderer
>;

async function createPixelArtRenderer(app: Application): Promise<PixelArtRendererClass> {
  const { PixelArtRenderer } = await import('../utils/PixelArtRenderer');
  return new PixelArtRenderer(app, app.stage);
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
  console.log('🎮 Culling enabled for off-screen objects');

  document.getElementById('pixi-container')?.appendChild(app.canvas);

  console.log('🎮 Pixel-perfect mode: Use PixelArtRenderer for true pixel art');

  const pixelArtRenderer = await createPixelArtRenderer(app);

  // Uncomment to enable pixel art rendering (renders at lower resolution)
  // pixelArtRenderer.enable(3); // 3x scale = 1/3 resolution

  const scaleManager = new ScaleManager(app);

  return { app, pixelArtRenderer, scaleManager };
}
