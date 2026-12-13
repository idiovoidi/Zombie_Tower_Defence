import { GameConfig } from '../../config/gameConfig';
import type { GameManager } from '../../managers/GameManager';
import type { InputManager } from '../../managers/InputManager';
import { type TimeControlManager, TimeSpeed } from '../../managers/TimeControlManager';
import type { BottomBar } from '../../ui/BottomBar';
import type { TowerShop } from '../../ui/TowerShop';
import { DebugUtils } from '../../utils/DebugUtils';

/** Shift+1..4 set game speed (plain 1-7 pick towers). Uses event.code so it works on any layout. */
const SPEED_KEYS: Record<string, TimeSpeed> = {
  Digit1: TimeSpeed.SLOW,
  Digit2: TimeSpeed.NORMAL,
  Digit3: TimeSpeed.FAST,
  Digit4: TimeSpeed.VERY_FAST,
};

function isActivePlayState(state: string): boolean {
  return state === GameConfig.GAME_STATES.PLAYING || state === GameConfig.GAME_STATES.WAVE_COMPLETE;
}

function trySelectTowerFromHotkey(
  key: string,
  gameManager: GameManager,
  towerShop: TowerShop,
  getTowerTypeFromKey: (hotkey: string) => string | null
): boolean {
  const towerType = getTowerTypeFromKey(key);
  if (!towerType) {
    return false;
  }

  const placementManager = gameManager.getTowerPlacementManager();
  const cost = gameManager.getTowerManager().getTowerCost(towerType);

  if (gameManager.getMoney() < cost) {
    DebugUtils.debug(`Hotkey ${key}: Cannot afford ${towerType} tower (cost: ${cost})`);
    return true;
  }

  if (placementManager.isInPlacementMode()) {
    placementManager.cancelPlacement();
    towerShop.clearSelection();
  }

  placementManager.startPlacement(towerType);
  towerShop.selectTower(towerType);
  DebugUtils.debug(`Hotkey ${key}: Selected ${towerType} tower`);
  return true;
}

/** Returns true if a placement was cancelled. Always lifts the placement auto-pause. */
function cancelTowerPlacement(
  gameManager: GameManager,
  towerShop: TowerShop,
  timeControlManager: TimeControlManager
): boolean {
  const placementManager = gameManager.getTowerPlacementManager();
  const wasPlacing = placementManager.isInPlacementMode();
  if (wasPlacing) {
    placementManager.cancelPlacement();
    towerShop.clearSelection();
  }
  timeControlManager.endPlacement();
  return wasPlacing;
}

function startNextWaveIfReady(
  currentState: string,
  gameManager: GameManager,
  bottomBar: BottomBar
): void {
  if (currentState !== GameConfig.GAME_STATES.WAVE_COMPLETE) {
    return;
  }

  gameManager.startNextWave();
  bottomBar.hideNextWaveButton();
}

export function bindKeyboardInput(
  inputManager: InputManager,
  gameManager: GameManager,
  towerShop: TowerShop,
  bottomBar: BottomBar,
  timeControlManager: TimeControlManager
): void {
  inputManager.onKeyDown((key, event) => {
    const currentState = gameManager.getCurrentState();
    const isPlaying = isActivePlayState(currentState);

    const speed = event.shiftKey ? SPEED_KEYS[event.code] : undefined;
    if (speed !== undefined) {
      if (isPlaying) {
        timeControlManager.setSpeed(speed);
      }
      return;
    }

    import('../../config/hotkeyConfig').then(({ getTowerTypeFromKey, GAME_HOTKEYS }) => {
      if (isPlaying && trySelectTowerFromHotkey(key, gameManager, towerShop, getTowerTypeFromKey)) {
        return;
      }

      if (key === GAME_HOTKEYS['ESCAPE'].key || key === 'Escape') {
        // Escape cancels placement first; otherwise it pauses / resumes
        if (!cancelTowerPlacement(gameManager, towerShop, timeControlManager) && isPlaying) {
          timeControlManager.togglePause();
        }
        return;
      }

      if (key === GAME_HOTKEYS['SPACE'].key && isPlaying) {
        // One owner for Space: start the next wave when it's ready, otherwise pause
        if (currentState === GameConfig.GAME_STATES.WAVE_COMPLETE) {
          startNextWaveIfReady(currentState, gameManager, bottomBar);
        } else {
          timeControlManager.togglePause();
        }
        return;
      }

      if ((key === 'p' || key === GAME_HOTKEYS['P'].key) && isPlaying) {
        timeControlManager.togglePause();
      }

      if (key.toLowerCase() === 'v' && !event.ctrlKey && !event.metaKey) {
        gameManager.getSoundManager().toggleMute();
        return;
      }

      if (key.toLowerCase() === 't' && isPlaying && !event.ctrlKey && !event.metaKey) {
        const tower = gameManager.getTowerPlacementManager().getSelectedTower();
        tower?.cycleTargetMode();
      }
    });
  });
}
