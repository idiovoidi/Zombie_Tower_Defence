import { GameConfig } from '../../config/gameConfig';
import type { GameManager } from '../../managers/GameManager';
import type { InputManager } from '../../managers/InputManager';
import type { TimeControlManager } from '../../managers/TimeControlManager';
import type { TowerShop } from '../../ui/TowerShop';
import { DebugUtils } from '../../utils/DebugUtils';
import { canAffordSelectedTower } from '../UISetup';

function isActivePlayState(state: string): boolean {
  return state === GameConfig.GAME_STATES.PLAYING || state === GameConfig.GAME_STATES.WAVE_COMPLETE;
}

export function bindPointerInput(
  inputManager: InputManager,
  gameManager: GameManager,
  timeControlManager: TimeControlManager,
  towerShop: TowerShop,
  isModalOpen: () => boolean = () => false
): void {
  inputManager.onPointerDown((coords, event) => {
    // Only the primary button builds or deselects: right-click cancels placement (onRightClick),
    // and Pixi fires pointerdown for it too
    if (event.defaultPrevented || event.button !== 0 || inputManager.isCameraPanning()) {
      return;
    }
    // A full-screen dialog (settings) owns the click
    if (isModalOpen()) {
      return;
    }
    if (!isActivePlayState(gameManager.getCurrentState())) {
      return;
    }
    // Clicks on HUD backgrounds (or greyed-out shop buttons) must not reach the map
    if (!inputManager.isOverMapView(coords)) {
      return;
    }

    // An armed call-in (airstrike / barricade) lands where the player clicks
    const abilities = gameManager.getAbilityManager();
    if (abilities.isArmed()) {
      abilities.useAt(coords.game.x, coords.game.y);
      return;
    }

    const placementManager = gameManager.getTowerPlacementManager();

    if (!placementManager.isInPlacementMode()) {
      placementManager.selectTower(null);
      return;
    }

    const { affordable, cost, selectedType } = canAffordSelectedTower(towerShop, gameManager);
    if (!selectedType) {
      return;
    }

    const pos = coords.game;
    if (affordable) {
      const tower = placementManager.placeTower(pos.x, pos.y);
      if (tower) {
        gameManager.getStatTracker().trackTowerBuilt(selectedType, cost);
        towerShop.clearSelection();
        timeControlManager.endPlacement();
      }
      return;
    }

    DebugUtils.debug('Not enough money to place tower');
    placementManager.cancelPlacement();
    towerShop.clearSelection();
    timeControlManager.endPlacement();
  });

  inputManager.onPointerMove(coords => {
    if (!isActivePlayState(gameManager.getCurrentState())) {
      return;
    }

    const abilities = gameManager.getAbilityManager();
    if (abilities.isArmed()) {
      if (inputManager.isOverMapView(coords)) {
        abilities.aimAt(coords.game.x, coords.game.y);
      }
      return;
    }

    const placementManager = gameManager.getTowerPlacementManager();
    if (placementManager.isInPlacementMode() && inputManager.isOverMapView(coords)) {
      placementManager.updateGhostPosition(coords.game.x, coords.game.y);
    }
  });

  inputManager.onRightClick(() => {
    const abilities = gameManager.getAbilityManager();
    if (abilities.isArmed()) {
      abilities.cancel();
      return;
    }
    const placementManager = gameManager.getTowerPlacementManager();
    if (!placementManager.isInPlacementMode()) {
      return;
    }

    placementManager.cancelPlacement();
    towerShop.clearSelection();
    timeControlManager.endPlacement();
  });
}
