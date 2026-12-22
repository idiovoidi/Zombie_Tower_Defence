import type { Application } from 'pixi.js';
import { GameConfig } from '../config/gameConfig';
import type { UIComponent } from './UIComponent';

/**
 * Configuration map defining which UI components should be visible for each game state.
 * This data-driven approach eliminates the need for a large switch statement.
 */
type ComponentVisibilityMap = Record<string, boolean>;
type StateVisibilityConfig = Record<string, ComponentVisibilityMap>;

const UI_STATE_CONFIG: StateVisibilityConfig = {
  [GameConfig.GAME_STATES.MAIN_MENU]: {
    bossBar: false,
    mainMenu: true,
    levelSelectMenu: false,
    mapEditorScreen: false,
    bottomBar: false,
    towerShop: false,
    towerInfoPanel: false,
    gameOverScreen: false,
    victoryScreen: false,
    timeControlUI: false,
  },
  [GameConfig.GAME_STATES.LEVEL_SELECT]: {
    bossBar: false,
    mainMenu: false,
    levelSelectMenu: true,
    mapEditorScreen: false,
    bottomBar: false,
    towerShop: false,
    towerInfoPanel: false,
    gameOverScreen: false,
    victoryScreen: false,
    timeControlUI: false,
  },
  [GameConfig.GAME_STATES.MAP_EDITOR]: {
    bossBar: false,
    mainMenu: false,
    levelSelectMenu: false,
    mapEditorScreen: true,
    bottomBar: false,
    towerShop: false,
    towerInfoPanel: false,
    gameOverScreen: false,
    victoryScreen: false,
    timeControlUI: false,
  },
  [GameConfig.GAME_STATES.PLAYING]: {
    bossBar: true,
    mainMenu: false,
    levelSelectMenu: false,
    mapEditorScreen: false,
    bottomBar: true,
    towerShop: true,
    towerInfoPanel: false,
    gameOverScreen: false,
    victoryScreen: false,
    timeControlUI: true,
  },
  [GameConfig.GAME_STATES.WAVE_COMPLETE]: {
    bossBar: true,
    mainMenu: false,
    levelSelectMenu: false,
    mapEditorScreen: false,
    bottomBar: true,
    towerShop: true,
    towerInfoPanel: false,
    gameOverScreen: false,
    victoryScreen: false,
    timeControlUI: true,
  },
  [GameConfig.GAME_STATES.PAUSED]: {
    bossBar: true,
    mainMenu: false,
    levelSelectMenu: false,
    mapEditorScreen: false,
    bottomBar: true,
    towerShop: false,
    towerInfoPanel: false,
    gameOverScreen: false,
    victoryScreen: false,
    timeControlUI: true,
  },
  [GameConfig.GAME_STATES.GAME_OVER]: {
    bossBar: false,
    mainMenu: false,
    levelSelectMenu: false,
    mapEditorScreen: false,
    bottomBar: false,
    towerShop: false,
    towerInfoPanel: false,
    gameOverScreen: true,
    victoryScreen: false,
    timeControlUI: false,
  },
  [GameConfig.GAME_STATES.VICTORY]: {
    bossBar: false,
    mainMenu: false,
    levelSelectMenu: false,
    mapEditorScreen: false,
    bottomBar: false,
    towerShop: false,
    towerInfoPanel: false,
    gameOverScreen: false,
    victoryScreen: true,
    timeControlUI: false,
  },
};

export class UIManager {
  private app: Application;
  private components: Map<string, UIComponent>;
  private currentState: string;

  constructor(app: Application) {
    this.app = app;
    this.components = new Map<string, UIComponent>();
    this.currentState = GameConfig.GAME_STATES.MAIN_MENU;
  }

  // Register a UI component
  public registerComponent(name: string, component: UIComponent): void {
    this.components.set(name, component);
    this.app.stage.addChild(component);
  }

  // Remove a UI component
  public removeComponent(name: string): void {
    const component = this.components.get(name);
    if (component) {
      component.destroy({ children: true });
      this.components.delete(name);
    }
  }

  // Get a UI component by name
  public getComponent<T extends UIComponent>(name: string): T | undefined {
    return this.components.get(name) as T | undefined;
  }

  // Update all components
  public update(deltaTime: number): void {
    for (const component of this.components.values()) {
      if (component.isVisible()) {
        component.update(deltaTime);
      }
    }
  }

  // Show/hide components based on game state
  public setState(state: string): void {
    this.currentState = state;
    this.updateComponentVisibility();
  }

  /**
   * Updates component visibility based on the current game state.
   * Uses a data-driven approach with the UI_STATE_CONFIG map.
   *
   * Complexity: O(n) where n is the number of components
   * Cyclomatic Complexity: 1 (no branching logic)
   */
  private updateComponentVisibility(): void {
    const visibilityConfig = UI_STATE_CONFIG[this.currentState];

    if (!visibilityConfig) {
      return;
    }

    // Apply visibility settings from configuration
    for (const [componentName, shouldBeVisible] of Object.entries(visibilityConfig)) {
      this.setComponentVisibility(componentName, shouldBeVisible);
    }
  }

  private setComponentVisibility(name: string, visible: boolean): void {
    const component = this.components.get(name);
    if (component) {
      if (visible) {
        component.show();
      } else {
        component.hide();
      }
    }
  }

  public getCurrentState(): string {
    return this.currentState;
  }
}
