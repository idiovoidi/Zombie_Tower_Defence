import type { Application } from 'pixi.js';
import { DebugConstants } from '../config/debugConstants';
import { DevConfig } from '../config/devConfig';
import { GameConfig } from '../config/gameConfig';
import type { GameManager } from '../managers/GameManager';
import type { TimeControlManager } from '../managers/TimeControlManager';
import { EffectCleanupManager } from '../utils/EffectCleanupManager';
import type { UIContext } from './UISetup';

type PixelArtRenderer = InstanceType<typeof import('../utils/PixelArtRenderer').PixelArtRenderer>;

export interface GameLoopDebugHooks {
  updateRangeOverlay?: () => void;
  updateCamera?: (deltaMs: number) => void;
}

export function startGameLoop(
  app: Application,
  gameManager: GameManager,
  timeControlManager: TimeControlManager,
  ui: UIContext,
  pixelArtRenderer: PixelArtRenderer,
  debugHooks?: GameLoopDebugHooks
): void {
  let lastTime = performance.now();
  let lastDebugWave = -1;
  let lastCapWarning = Number.NEGATIVE_INFINITY;

  app.ticker.add(() => {
    const currentTime = performance.now();
    let deltaTime = currentTime - lastTime;
    lastTime = currentTime;

    const maxDeltaTime = DevConfig.PERFORMANCE.MAX_DELTA_TIME * 1000;
    if (deltaTime > maxDeltaTime) {
      // At most one warning every 5 s: on a slow device this fired every frame
      if (currentTime - lastCapWarning > 5000) {
        lastCapWarning = currentTime;
        console.warn(`⚠️ Delta time capped from ${deltaTime.toFixed(1)}ms to ${maxDeltaTime}ms`);
      }
      deltaTime = maxDeltaTime;
    }

    debugHooks?.updateCamera?.(deltaTime);

    const debugSpeed =
      DebugConstants.ENABLED && DebugConstants.GAME_SPEED_MULTIPLIER > 0
        ? DebugConstants.GAME_SPEED_MULTIPLIER
        : 1;
    const baseMultiplier = timeControlManager.getTimeMultiplier() * debugSpeed;
    // Hit pause runs on real time and only while the game is actually running
    const timeMultiplier =
      baseMultiplier > 0 ? baseMultiplier * gameManager.getHitStop().step(deltaTime) : 0;
    const scaledDeltaTime = deltaTime * timeMultiplier;

    gameManager.getAIPlayerManager().update(deltaTime / 1000);

    // Freeze gameplay while the map editor is open (opened from debug / menu).
    const uiState = ui.uiManager.getCurrentState();
    if (scaledDeltaTime > 0 && uiState !== GameConfig.GAME_STATES.MAP_EDITOR) {
      gameManager.update(scaledDeltaTime);
      // Short-lived effects (flashes, sparks, sludge pools) end on game time
      EffectCleanupManager.tick(scaledDeltaTime);
    }

    ui.moneyAnimation.update(deltaTime);
    ui.uiManager.update(deltaTime / 1000);
    if (ui.towerShop.visible) {
      ui.abilityBar.refresh();
      ui.tips.update(deltaTime);
    }
    ui.tipBox.sync(ui.towerShop.visible);
    ui.sidePlate.visible = ui.bottomBar.visible;

    // HUD / BottomBar / shop affordability refresh on EventBus (see bindGameHudEvents)

    if (DebugConstants.ENABLED) {
      ui.debugTestUIManager.update(deltaTime);
      const wave = gameManager.getWave();
      if (wave !== lastDebugWave) {
        lastDebugWave = wave;
        ui.debugTestUIManager.updateWaveInfo(wave);
      }
      debugHooks?.updateRangeOverlay?.();
    }

    if (pixelArtRenderer.isEnabled()) {
      pixelArtRenderer.render();
    }
  });
}
