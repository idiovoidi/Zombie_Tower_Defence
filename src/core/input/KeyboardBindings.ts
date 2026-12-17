import { ABILITIES, ABILITY_ORDER } from '../../config/abilityConfig';
import { GameConfig } from '../../config/gameConfig';
import type { GameManager } from '../../managers/GameManager';
import type { InputManager } from '../../managers/InputManager';
import { type TimeControlManager, TimeSpeed } from '../../managers/TimeControlManager';
import type { BottomBar } from '../../ui/BottomBar';
import type { TowerShop } from '../../ui/TowerShop';
import { DebugUtils } from '../../utils/DebugUtils';
import { cancelPlacementForAbility } from '../UISetup';

/** Shift+1..4 set game speed (plain 1-7 pick towers). Uses event.code so it works on any layout. */
const SPEED_KEYS: Record<string, TimeSpeed> = {
  Digit1: TimeSpeed.SLOW,
  Digit2: TimeSpeed.NORMAL,
  Digit3: TimeSpeed.FAST,
  Digit4: TimeSpeed.VERY_FAST,
};

/** Open / close the settings and controls screen (the H key, Esc to close). */
export interface SettingsControl {
  isOpen: () => boolean;
  open: () => void;
  close: () => void;
}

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
  timeControlManager: TimeControlManager,
  settings: SettingsControl | null = null
): void {
  inputManager.onKeyDown((key, event) => {
    const plainKey = !event.ctrlKey && !event.metaKey && !event.altKey;
    if (settings && plainKey && key.toLowerCase() === 'h') {
      if (settings.isOpen()) {
        settings.close();
      } else {
        settings.open();
      }
      return;
    }
    // While the settings screen is up, only Esc (close) and V (sound) do anything
    if (settings?.isOpen()) {
      if (key === 'Escape') {
        settings.close();
      } else if (plainKey && key.toLowerCase() === 'v') {
        gameManager.getSoundManager().toggleMute();
      }
      return;
    }

    const currentState = gameManager.getCurrentState();
    const isPlaying = isActivePlayState(currentState);

    const speed = event.shiftKey ? SPEED_KEYS[event.code] : undefined;
    if (speed !== undefined) {
      if (isPlaying) {
        timeControlManager.setSpeed(speed);
      }
      return;
    }

    // Call-ins: Q airstrike, E barricade, R repair crew
    const abilities = gameManager.getAbilityManager();
    const abilityId = plainKey
      ? ABILITY_ORDER.find(id => ABILITIES[id].hotkey === key.toLowerCase())
      : undefined;
    if (abilityId && isPlaying) {
      cancelPlacementForAbility(gameManager, towerShop, timeControlManager);
      abilities.trigger(abilityId);
      return;
    }

    import('../../config/hotkeyConfig').then(({ getTowerTypeFromKey, GAME_HOTKEYS }) => {
      if (isPlaying && trySelectTowerFromHotkey(key, gameManager, towerShop, getTowerTypeFromKey)) {
        abilities.cancel();
        return;
      }

      if (key === GAME_HOTKEYS['ESCAPE'].key || key === 'Escape') {
        if (abilities.isArmed()) {
          abilities.cancel();
          return;
        }
        // Escape cancels placement first, then clears a selected tower; otherwise it pauses / resumes
        if (cancelTowerPlacement(gameManager, towerShop, timeControlManager)) {
          return;
        }
        const placementManager = gameManager.getTowerPlacementManager();
        if (isPlaying && placementManager.getSelectedTower()) {
          placementManager.selectTower(null);
          return;
        }
        if (isPlaying) {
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
