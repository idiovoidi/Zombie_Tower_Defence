import type { GameManager } from '../managers/GameManager';
import type { InputManager } from '../managers/InputManager';
import type { TimeControlManager } from '../managers/TimeControlManager';
import type { BottomBar } from '../ui/BottomBar';
import type { TowerShop } from '../ui/TowerShop';
import { bindKeyboardInput, type SettingsControl } from './input/KeyboardBindings';
import { bindPointerInput } from './input/PointerBindings';

export function bindInput(
  inputManager: InputManager,
  gameManager: GameManager,
  timeControlManager: TimeControlManager,
  towerShop: TowerShop,
  bottomBar: BottomBar,
  settings: SettingsControl
): void {
  bindPointerInput(inputManager, gameManager, timeControlManager, towerShop, settings.isOpen);
  bindKeyboardInput(inputManager, gameManager, towerShop, bottomBar, timeControlManager, settings);
}
