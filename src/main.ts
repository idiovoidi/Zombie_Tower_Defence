import { DevConfig } from './config/devConfig';
import { GameConfig } from './config/gameConfig';
import { LIGHTING } from './config/lightingConstants';
import { createApp } from './core/Application';
import { registerDebugConsoleAPIs } from './core/DebugConsole';
import { bindDebugHotkeys } from './core/DebugHotkeys';
import { startGameLoop } from './core/GameLoop';
import { bindInput } from './core/InputBindings';
import { createUI, setupCampClickCallback, syncGameHud } from './core/UISetup';
import {
  applyUrlDevOverrides,
  PathDebugOverlay,
  registerDevApi,
  TowerRangeDebugOverlay,
} from './debug';
import { GameManager } from './managers/GameManager';
import { InputManager } from './managers/InputManager';
import { TimeControlManager } from './managers/TimeControlManager';
import { parseDayNightSeconds } from './renderers/lighting/dayNightConfig';
import { lightingManager } from './renderers/lighting/LightingManager';
import { DebugUtils } from './utils/DebugUtils';
import { setupMobileShell } from './utils/mobileShell';

function isDevToolsEnabled(): boolean {
  if (import.meta.env.DEV) {
    return true;
  }
  try {
    return new URLSearchParams(window.location.search).get('dev') === '1';
  } catch {
    return false;
  }
}

function isSurfaceShadingRequested(): boolean {
  try {
    return new URLSearchParams(window.location.search).get('shading') !== '0';
  } catch {
    return true;
  }
}

function requestedDayNightSeconds(): number {
  const fallback = LIGHTING.DAY_NIGHT.DEFAULT_CYCLE_SECONDS;
  try {
    return parseDayNightSeconds(window.location.search, fallback);
  } catch {
    return fallback;
  }
}

(async () => {
  // URL cheats (?debug=1, ?god=1, ?money=...) follow the same rule as the dev consoles:
  // always in dev, and on the live site only together with ?dev=1
  if (isDevToolsEnabled()) {
    applyUrlDevOverrides();
  }

  // GPU surface shading on tower bases (needs WebGL); ?shading=0 turns it off
  lightingManager.setSurfaceShadingEnabled(isSurfaceShadingRequested());

  // Day/night cycle (on by default). Each run restarts the day (see GameManager).
  const dayNightSeconds = requestedDayNightSeconds();
  if (dayNightSeconds > 0) {
    lightingManager.setDayNightCycle(dayNightSeconds);
    lightingManager.restartDay();
  }

  DebugUtils.setEnabled(DevConfig.DEBUG.ENABLED);
  DebugUtils.setLogLevel(DevConfig.DEBUG.LOG_LEVEL as 'debug' | 'info' | 'warn' | 'error');
  DebugUtils.info('Initializing game...');

  setupMobileShell();
  const { app, pixelArtRenderer, scaleManager } = await createApp();

  const gameManager = new GameManager(app);
  const timeControlManager = new TimeControlManager();
  const inputManager = new InputManager(app, scaleManager);
  inputManager.setCamera(gameManager.getCamera());
  gameManager.setInputManager(inputManager);

  const worldContainer = gameManager.getWorldContainer();
  const pathOverlay = new PathDebugOverlay(worldContainer);
  const rangeOverlay = new TowerRangeDebugOverlay(worldContainer);

  const refreshPathOverlay = (): void => {
    pathOverlay.refresh(gameManager.getMapManager().getCurrentMap());
  };
  const refreshRangeOverlay = (): void => {
    rangeOverlay.update(gameManager.getTowerCombatManager().getTowers());
  };

  const ui = createUI(app, gameManager, timeControlManager);
  bindInput(inputManager, gameManager, timeControlManager, ui.towerShop, ui.bottomBar, {
    isOpen: () => ui.settingsPanel.isOpen(),
    open: ui.openSettings,
    close: () => ui.settingsPanel.close(),
  });
  bindDebugHotkeys(inputManager, gameManager, scaleManager, {
    refreshPathOverlay,
    refreshRangeOverlay,
  });

  gameManager.init();

  const mapRenderer = gameManager.getMapRenderer();
  mapRenderer?.setOnMapRendered(() => refreshPathOverlay());
  refreshPathOverlay();

  if (DevConfig.TESTING.SKIP_MENU && DevConfig.TESTING.AUTO_START_GAME) {
    DebugUtils.info('Quick start enabled - skipping menus');
    const defaultLevel = DevConfig.TESTING.DEFAULT_LEVEL || 'level1';
    gameManager.startGameWithLevel(defaultLevel);
    ui.uiManager.setState(GameConfig.GAME_STATES.PLAYING);
    setupCampClickCallback(gameManager, ui.campUpgradePanel);
    syncGameHud(gameManager, ui);
    refreshPathOverlay();
  } else {
    // Apply the main-menu visibility set (hides HUD, shop, level select, etc.)
    ui.uiManager.setState(GameConfig.GAME_STATES.MAIN_MENU);
    gameManager.showMenuBackdrop();
    refreshPathOverlay();
  }

  startGameLoop(app, gameManager, timeControlManager, ui, pixelArtRenderer, {
    updateRangeOverlay: refreshRangeOverlay,
    updateCamera: deltaMs => inputManager.updateCamera(deltaMs),
  });
  // Cheat/debug consoles (window.dev, window.timeControl, ...): always in dev builds, and in a
  // production build only when asked for with ?dev=1, so players cannot trivialise a win.
  if (isDevToolsEnabled()) {
    await registerDebugConsoleAPIs(gameManager, timeControlManager);
    registerDevApi({
      gameManager,
      timeControlManager,
      pathOverlay,
      rangeOverlay,
      refreshPathOverlay,
    });

    // Playtest bot (?dev=1&bot=1): plays the campaign through the real UI. Loaded on demand.
    if (new URLSearchParams(window.location.search).get('bot') === '1') {
      const { startPlaytestBot } = await import('./debug/playtestBot');
      startPlaytestBot({ app, gameManager, ui, timeControlManager });
    }
  }
})();
