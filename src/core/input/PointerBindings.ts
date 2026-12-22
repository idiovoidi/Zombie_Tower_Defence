import { GameConfig } from '../../config/gameConfig';
import type { GameManager } from '../../managers/GameManager';
import type { InputManager } from '../../managers/InputManager';
import type { TimeControlManager } from '../../managers/TimeControlManager';
import type { TowerShop } from '../../ui/TowerShop';
import { DebugUtils } from '../../utils/DebugUtils';
import { canAffordSelectedTower } from '../hud';

/** How close a second tap must land to confirm the previewed spot (game px). */
const TOUCH_CONFIRM_RADIUS = 34;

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
  // Touch has no hover: the first tap shows where a tower or call-in would go, a second tap there confirms
  let touchPreview: { x: number; y: number } | null = null;
  const confirmsPreview = (x: number, y: number): boolean => {
    const hit =
      touchPreview !== null &&
      Math.hypot(x - touchPreview.x, y - touchPreview.y) <= TOUCH_CONFIRM_RADIUS;
    touchPreview = hit ? null : { x, y };
    return hit;
  };

  inputManager.setTouchPanAllowed(
    () =>
      !gameManager.getAbilityManager().isArmed() &&
      !gameManager.getTowerPlacementManager().isInPlacementMode()
  );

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
    const isTouch = event.pointerType === 'touch';
    const abilities = gameManager.getAbilityManager();
    if (abilities.isArmed()) {
      if (isTouch && !confirmsPreview(coords.game.x, coords.game.y)) {
        abilities.aimAt(coords.game.x, coords.game.y);
        return;
      }
      touchPreview = null;
      abilities.useAt(coords.game.x, coords.game.y);
      return;
    }

    const placementManager = gameManager.getTowerPlacementManager();

    if (!placementManager.isInPlacementMode()) {
      touchPreview = null;
      placementManager.selectTower(null);
      return;
    }

    if (isTouch && !confirmsPreview(coords.game.x, coords.game.y)) {
      placementManager.updateGhostPosition(coords.game.x, coords.game.y);
      return;
    }
    touchPreview = null;

    const selectedType = towerShop.getSelectedTowerType();
    if (!selectedType) {
      return;
    }
    const cost = gameManager.getTowerManager().getTowerCost(selectedType);

    const pos = coords.game;
    if (canAffordSelectedTower(towerShop, gameManager)) {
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

  inputManager.onPointerMove((coords, event) => {
    if (!isActivePlayState(gameManager.getCurrentState())) {
      return;
    }
    // A finger dragging the preview leaves it ready to confirm with a tap
    const trackTouch = (): void => {
      if (event.pointerType === 'touch') {
        touchPreview = { x: coords.game.x, y: coords.game.y };
      }
    };

    const abilities = gameManager.getAbilityManager();
    if (abilities.isArmed()) {
      if (inputManager.isOverMapView(coords)) {
        abilities.aimAt(coords.game.x, coords.game.y);
        trackTouch();
      }
      return;
    }

    const placementManager = gameManager.getTowerPlacementManager();
    if (placementManager.isInPlacementMode() && inputManager.isOverMapView(coords)) {
      placementManager.updateGhostPosition(coords.game.x, coords.game.y);
      trackTouch();
    }
  });

  inputManager.onRightClick(() => {
    touchPreview = null;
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
