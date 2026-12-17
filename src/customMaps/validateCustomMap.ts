/** Biome prefers dot access; TS noPropertyAccessFromIndexSignature requires brackets for Record. */
// biome-ignore-all lint/complexity/useLiteralKeys: Record<string, unknown> requires bracket access under tsc

import { GameConfig } from '../config/gameConfig';
import { type PathGraph, resolveRandomPath } from '../path/pathGraph';
import {
  CUSTOM_MAP_MIN_WAYPOINTS,
  CUSTOM_MAP_SCHEMA_VERSION,
  CUSTOM_MAP_SPAWN_MAX_X,
  type CustomMapDifficulty,
  type CustomMapDocument,
} from './types';

const VALID_DIFFICULTIES: CustomMapDifficulty[] = ['Easy', 'Normal', 'Hard', 'Nightmare'];
const VALID_ZOMBIE_TYPES = new Set(Object.values(GameConfig.ZOMBIE_TYPES));

export interface ValidationResult {
  valid: boolean;
  errors: string[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asString(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

function asNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function validateZombieGroup(group: unknown, wave: number, index: number): string[] {
  const errors: string[] = [];
  const label = `wave ${wave} group ${index + 1}`;

  if (!isRecord(group)) {
    return [`${label}: must be an object`];
  }

  const type = asString(group['type']);
  const count = asNumber(group['count']);
  const spawnInterval = asNumber(group['spawnInterval']);

  if (!type || !VALID_ZOMBIE_TYPES.has(type)) {
    errors.push(`${label}: unknown zombie type "${String(group['type'])}"`);
  }
  if (count === undefined || count < 1) {
    errors.push(`${label}: count must be a positive number`);
  }
  if (spawnInterval === undefined || spawnInterval <= 0) {
    errors.push(`${label}: spawnInterval must be a positive number`);
  }

  return errors;
}

const MAX_GRAPH_NODES = 200;
const MAX_DECORATIONS = 300;
const DECORATION_TYPES = new Set(['tree', 'pond']);

/** Collect node ids, or return an error when a node is malformed. */
function readGraphNodes(
  nodes: unknown[],
  width: number,
  height: number,
  errors: string[]
): Set<string> | null {
  const ids = new Set<string>();
  for (const node of nodes) {
    const rec = isRecord(node) ? node : {};
    const id = asString(rec['id']);
    const x = asNumber(rec['x']);
    const y = asNumber(rec['y']);
    if (!id || x === undefined || y === undefined || ids.has(id)) {
      errors.push('map.graph nodes need a unique id and numeric x,y');
      return null;
    }
    if (x < 0 || y < 0 || x > width || y > height) {
      errors.push(`Road point ${id} is out of bounds`);
    }
    ids.add(id);
  }
  return ids;
}

function edgesJoinNodes(edges: unknown[], ids: Set<string>): boolean {
  return edges.every(edge => {
    const rec = isRecord(edge) ? edge : {};
    const from = asString(rec['from']);
    const to = asString(rec['to']);
    return !!from && !!to && ids.has(from) && ids.has(to);
  });
}

/** True when following roads forward can come back to the same point. */
function hasLoop(edges: { from: string; to: string }[]): boolean {
  const outs = new Map<string, string[]>();
  for (const e of edges) {
    outs.set(e.from, [...(outs.get(e.from) ?? []), e.to]);
  }
  const state = new Map<string, 1 | 2>(); // 1 = on the current walk, 2 = done
  const visit = (id: string): boolean => {
    if (state.get(id) === 1) {
      return true;
    }
    if (state.get(id) === 2) {
      return false;
    }
    state.set(id, 1);
    const looped = (outs.get(id) ?? []).some(visit);
    state.set(id, 2);
    return looped;
  };
  return [...outs.keys()].some(visit);
}

function validateGraph(graph: unknown, width: number, height: number, errors: string[]): void {
  if (!isRecord(graph)) {
    errors.push('map.graph must be an object');
    return;
  }
  const nodes = graph['nodes'];
  const edges = graph['edges'];
  if (!Array.isArray(nodes) || !Array.isArray(edges)) {
    errors.push('map.graph needs nodes and edges arrays');
    return;
  }
  if (nodes.length > MAX_GRAPH_NODES || edges.length > MAX_GRAPH_NODES * 2) {
    errors.push(`map.graph is too big (max ${MAX_GRAPH_NODES} points)`);
    return;
  }
  const ids = readGraphNodes(nodes, width, height, errors);
  if (!ids) {
    return;
  }
  if (!edgesJoinNodes(edges, ids)) {
    errors.push('map.graph edges must join existing points');
    return;
  }
  const spawnId = asString(graph['spawnId']);
  const endId = asString(graph['endId']);
  if (!spawnId || !endId || !ids.has(spawnId) || !ids.has(endId)) {
    errors.push('map.graph needs a spawn and a camp point');
    return;
  }
  if (
    hasLoop(edges as { from: string; to: string }[]) ||
    resolveRandomPath(graph as unknown as PathGraph, () => 0).length === 0
  ) {
    errors.push('map.graph road must lead from spawn to camp without loops');
  }
}

function decorationError(deco: unknown): string | null {
  const rec = isRecord(deco) ? deco : {};
  const type = asString(rec['type']);
  const size = asNumber(rec['size']);
  if (!type || !DECORATION_TYPES.has(type)) {
    return 'Scenery must be a tree or pond';
  }
  if (asNumber(rec['x']) === undefined || asNumber(rec['y']) === undefined) {
    return 'Scenery needs numeric x,y';
  }
  if (size === undefined || size < 8 || size > 80) {
    return 'Scenery size must be between 8 and 80';
  }
  return null;
}

function validateDecorations(decorations: unknown, errors: string[]): void {
  if (!Array.isArray(decorations)) {
    errors.push('map.decorations must be an array');
    return;
  }
  if (decorations.length > MAX_DECORATIONS) {
    errors.push(`Too much scenery (max ${MAX_DECORATIONS})`);
    return;
  }
  const firstError = decorations.map(decorationError).find(e => e !== null);
  if (firstError) {
    errors.push(firstError);
  }
}

/** Optional branching road and scenery (added after schema v1 shipped; both optional). */
function validateMapExtras(
  map: Record<string, unknown>,
  width: number,
  height: number,
  errors: string[]
): void {
  if (map['graph'] !== undefined) {
    validateGraph(map['graph'], width, height, errors);
  }
  if (map['decorations'] !== undefined) {
    validateDecorations(map['decorations'], errors);
  }
}

const MIN_CELL_SIZE = 8;
const MAX_CELL_SIZE = 256;
const MAX_MAP_SIZE = 8192;

function validateMapSection(map: unknown, errors: string[]): void {
  if (!isRecord(map)) {
    errors.push('map is required');
    return;
  }

  const width = asNumber(map['width']);
  const height = asNumber(map['height']);
  const cellSize = asNumber(map['cellSize']);

  if (width === undefined || width <= 0 || width > MAX_MAP_SIZE) {
    errors.push(`map.width must be between 1 and ${MAX_MAP_SIZE}`);
  }
  if (height === undefined || height <= 0 || height > MAX_MAP_SIZE) {
    errors.push(`map.height must be between 1 and ${MAX_MAP_SIZE}`);
  }
  // A tiny cell makes the grid huge and can freeze the import
  if (cellSize === undefined || cellSize < MIN_CELL_SIZE || cellSize > MAX_CELL_SIZE) {
    errors.push(`map.cellSize must be between ${MIN_CELL_SIZE} and ${MAX_CELL_SIZE}`);
  }

  if (!Array.isArray(map['waypoints'])) {
    errors.push('map.waypoints must be an array');
    return;
  }

  const waypoints = map['waypoints'] as unknown[];
  if (waypoints.length < CUSTOM_MAP_MIN_WAYPOINTS) {
    errors.push(`Path needs at least ${CUSTOM_MAP_MIN_WAYPOINTS} waypoints`);
  }

  const boundW = width ?? 0;
  const boundH = height ?? 0;
  waypoints.forEach((wp, i) => {
    if (!isRecord(wp)) {
      errors.push(`Waypoint ${i + 1} must have numeric x,y`);
      return;
    }
    const x = asNumber(wp['x']);
    const y = asNumber(wp['y']);
    if (x === undefined || y === undefined) {
      errors.push(`Waypoint ${i + 1} must have numeric x,y`);
      return;
    }
    if (x < 0 || y < 0 || x > boundW || y > boundH) {
      errors.push(`Waypoint ${i + 1} is out of bounds`);
    }
  });

  validateMapExtras(map, boundW, boundH, errors);

  const first = waypoints[0];
  if (isRecord(first)) {
    const firstX = asNumber(first['x']);
    if (firstX !== undefined && firstX > CUSTOM_MAP_SPAWN_MAX_X) {
      errors.push(
        `First waypoint must be near the left edge (x <= ${CUSTOM_MAP_SPAWN_MAX_X}) for spawn alignment`
      );
    }
  }
}

function validateLevelSection(level: unknown, errors: string[]): void {
  if (!isRecord(level)) {
    errors.push('level is required');
    return;
  }

  const startingMoney = asNumber(level['startingMoney']);
  const startingLives = asNumber(level['startingLives']);
  const difficulty = asString(level['difficulty']);

  if (startingMoney === undefined || startingMoney < 0) {
    errors.push('level.startingMoney must be a non-negative number');
  }
  if (startingLives === undefined || startingLives < 1) {
    errors.push('level.startingLives must be at least 1');
  }
  if (!difficulty || !VALID_DIFFICULTIES.includes(difficulty as CustomMapDifficulty)) {
    errors.push('level.difficulty is invalid');
  }
}

function validateWavesSection(waves: unknown, errors: string[]): void {
  if (!Array.isArray(waves)) {
    errors.push('waves must be an array');
    return;
  }

  const seen = new Set<number>();
  waves.forEach((waveEntry, i) => {
    if (!isRecord(waveEntry)) {
      errors.push(`waves[${i}] must be an object`);
      return;
    }

    const waveNum = asNumber(waveEntry['wave']);
    if (waveNum === undefined || !Number.isInteger(waveNum) || waveNum < 1) {
      errors.push(`waves[${i}].wave must be a positive integer`);
      return;
    }

    if (seen.has(waveNum)) {
      errors.push(`Duplicate wave number ${waveNum}`);
    }
    seen.add(waveNum);

    const groups = waveEntry['groups'];
    if (!Array.isArray(groups) || groups.length === 0) {
      errors.push(`wave ${waveNum} must have at least one group`);
      return;
    }

    groups.forEach((group, gi) => {
      errors.push(...validateZombieGroup(group, waveNum, gi));
    });
  });
}

/**
 * Validate a custom map document. Accepts unknown JSON for import safety.
 */
export function validateCustomMap(input: unknown): ValidationResult {
  const errors: string[] = [];

  if (!isRecord(input)) {
    return { valid: false, errors: ['Document must be an object'] };
  }

  if (input['version'] !== CUSTOM_MAP_SCHEMA_VERSION) {
    errors.push(`Unsupported schema version (expected ${CUSTOM_MAP_SCHEMA_VERSION})`);
  }

  const id = asString(input['id']);
  const name = asString(input['name']);
  if (!id || id.trim().length === 0) {
    errors.push('id is required');
  }
  if (!name || name.trim().length === 0) {
    errors.push('name is required');
  }
  if (typeof input['description'] !== 'string') {
    errors.push('description must be a string');
  }
  if (typeof input['updatedAt'] !== 'string') {
    errors.push('updatedAt must be a string');
  }

  validateMapSection(input['map'], errors);
  validateLevelSection(input['level'], errors);
  validateWavesSection(input['waves'], errors);

  return { valid: errors.length === 0, errors };
}

export function assertValidCustomMap(input: unknown): asserts input is CustomMapDocument {
  const result = validateCustomMap(input);
  if (!result.valid) {
    throw new Error(`Invalid custom map: ${result.errors.join('; ')}`);
  }
}
