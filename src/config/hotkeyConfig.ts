import { TOWER_ORDER } from './towerInfo';

/** Tower for a number key: 1 is the top of the shop. */
export function getTowerTypeFromKey(key: string): string | null {
  return /^[1-9]$/.test(key) ? (TOWER_ORDER[Number(key) - 1] ?? null) : null;
}

export function getHotkeyForTowerType(type: string): string | null {
  const index = TOWER_ORDER.indexOf(type);
  return index < 0 ? null : String(index + 1);
}
