import { GameConfig } from './gameConfig';

const T = GameConfig.TOWER_TYPES;

export interface TowerInfo {
  name: string;
  /** What it's for, in a few words. */
  role: string;
}

const TOWER_INFO: Readonly<Record<string, TowerInfo>> = {
  [T.MACHINE_GUN]: { name: 'Machine Gun', role: 'Steady fire on one target' },
  [T.SNIPER]: { name: 'Sniper', role: 'One big hit, long reach' },
  [T.SHOTGUN]: { name: 'Shotgun', role: 'Clears crowds up close' },
  [T.FLAME]: { name: 'Flame', role: 'Sets the ground on fire' },
  [T.GRENADE]: { name: 'Grenade', role: 'Blasts a whole pack' },
  [T.TESLA]: { name: 'Tesla', role: 'Lightning jumps and stuns' },
  [T.SLUDGE]: { name: 'Sludge', role: 'Slows everything in it' },
  [T.FLOODLIGHT]: { name: 'Floodlight', role: 'Lights zombies, boosts towers' },
};

/** Shop order; hotkeys 1-8 follow it. */
export const TOWER_ORDER: readonly string[] = [
  T.MACHINE_GUN,
  T.SNIPER,
  T.SHOTGUN,
  T.FLAME,
  T.GRENADE,
  T.TESLA,
  T.SLUDGE,
  T.FLOODLIGHT,
];

export function towerInfo(type: string): TowerInfo {
  return TOWER_INFO[type] ?? { name: type, role: '' };
}
