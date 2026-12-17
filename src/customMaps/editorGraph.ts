import type { Waypoint } from '../managers/PathfindingManager';
import { nodesReachingEnd, type PathGraph, resolveRandomPath } from '../path/pathGraph';
import type {
  CustomDecoration,
  CustomMapDocument,
  CustomPathEdge,
  CustomPathGraph,
  CustomPathNode,
} from './types';

/** Road being drawn in the map creator. Spawn and camp are worked out from the roads. */
export interface EditorGraph {
  nodes: CustomPathNode[];
  edges: CustomPathEdge[];
}

/** Where a custom map's spawn must sit so zombies walk out of the graveyard. */
export const SPAWN_ZONE = { maxX: 96, minY: 288, maxY: 480 } as const;
/** Road points must stay inside this box (clear of the bottom bar and the top edge). */
export const ROAD_BOUNDS = { minX: 0, maxX: 1024, minY: 32, maxY: 640 } as const;
/** The camp needs room for its tents and click area. */
export const CAMP_ZONE = { minX: 320, maxX: 960, minY: 128, maxY: 608 } as const;

export const MAX_EDITOR_NODES = 120;
export const MAX_DECORATIONS = 150;

export function cloneGraph(graph: EditorGraph): EditorGraph {
  return {
    nodes: graph.nodes.map(n => ({ ...n })),
    edges: graph.edges.map(e => ({ ...e })),
  };
}

/** Editor graph for a document: its branching road, or its waypoint line. */
export function graphFromDocument(doc: CustomMapDocument): EditorGraph {
  if (doc.map.graph && doc.map.graph.nodes.length > 0) {
    return cloneGraph(doc.map.graph);
  }
  const nodes = doc.map.waypoints.map((wp, i) => ({ id: `n${i}`, x: wp.x, y: wp.y }));
  const edges: CustomPathEdge[] = [];
  for (let i = 0; i < nodes.length - 1; i++) {
    edges.push({ from: nodes[i].id, to: nodes[i + 1].id });
  }
  return { nodes, edges };
}

function nextId(graph: EditorGraph): string {
  let max = -1;
  for (const node of graph.nodes) {
    const n = Number(node.id.replace(/^n/, ''));
    if (Number.isInteger(n) && n > max) {
      max = n;
    }
  }
  return `n${max + 1}`;
}

/** Add a road point, joined from `fromId` when given. */
export function addNode(
  graph: EditorGraph,
  x: number,
  y: number,
  fromId: string | null
): { graph: EditorGraph; id: string } {
  const next = cloneGraph(graph);
  const id = nextId(next);
  next.nodes.push({ id, x, y });
  if (fromId && next.nodes.some(n => n.id === fromId)) {
    next.edges.push({ from: fromId, to: id });
  }
  return { graph: next, id };
}

function successors(graph: EditorGraph, id: string): string[] {
  return graph.edges.filter(e => e.from === id).map(e => e.to);
}

/** True when `target` can be reached by following roads forward from `start`. */
export function leadsTo(graph: EditorGraph, start: string, target: string): boolean {
  const seen = new Set<string>();
  const stack = [start];
  while (stack.length > 0) {
    const id = stack.pop() as string;
    if (id === target) {
      return true;
    }
    if (seen.has(id)) {
      continue;
    }
    seen.add(id);
    stack.push(...successors(graph, id));
  }
  return false;
}

/** A road from → to is allowed when it is new and would not make a loop. */
export function canConnect(graph: EditorGraph, from: string, to: string): boolean {
  if (from === to) {
    return false;
  }
  if (graph.edges.some(e => e.from === from && e.to === to)) {
    return false;
  }
  return !leadsTo(graph, to, from);
}

export function connect(graph: EditorGraph, from: string, to: string): EditorGraph {
  if (!canConnect(graph, from, to)) {
    return graph;
  }
  const next = cloneGraph(graph);
  next.edges.push({ from, to });
  return next;
}

export function moveNode(graph: EditorGraph, id: string, x: number, y: number): EditorGraph {
  const next = cloneGraph(graph);
  const node = next.nodes.find(n => n.id === id);
  if (node) {
    node.x = x;
    node.y = y;
  }
  return next;
}

/** Remove a point. A point in the middle of one road keeps the road joined around it. */
export function removeNode(graph: EditorGraph, id: string): EditorGraph {
  const ins = graph.edges.filter(e => e.to === id).map(e => e.from);
  const outs = graph.edges.filter(e => e.from === id).map(e => e.to);
  let next: EditorGraph = {
    nodes: graph.nodes.filter(n => n.id !== id).map(n => ({ ...n })),
    edges: graph.edges.filter(e => e.from !== id && e.to !== id).map(e => ({ ...e })),
  };
  if (ins.length === 1 && outs.length === 1) {
    next = connect(next, ins[0], outs[0]);
  }
  return next;
}

export function nodeAt(
  graph: EditorGraph,
  x: number,
  y: number,
  radius: number
): CustomPathNode | undefined {
  let best: CustomPathNode | undefined;
  let bestDist = radius;
  for (const node of graph.nodes) {
    const d = Math.hypot(node.x - x, node.y - y);
    if (d <= bestDist) {
      best = node;
      bestDist = d;
    }
  }
  return best;
}

/** Points with no road in (spawn candidates) and no road out (camp candidates). */
export function graphEnds(graph: EditorGraph): { starts: string[]; ends: string[] } {
  const hasIn = new Set(graph.edges.map(e => e.to));
  const hasOut = new Set(graph.edges.map(e => e.from));
  return {
    starts: graph.nodes.filter(n => !hasIn.has(n.id)).map(n => n.id),
    ends: graph.nodes.filter(n => !hasOut.has(n.id)).map(n => n.id),
  };
}

function toPathGraph(graph: EditorGraph, spawnId: string, endId: string): PathGraph {
  return { nodes: graph.nodes, edges: graph.edges, spawnId, endId };
}

export interface PlayCheck {
  ok: boolean;
  label: string;
}

/**
 * Playability checklist shown in the map creator. Save and test play need every check to pass.
 */
export function checkPlayable(graph: EditorGraph): PlayCheck[] {
  const { starts, ends } = graphEnds(graph);
  const byId = new Map(graph.nodes.map(n => [n.id, n]));
  const spawn = starts.length === 1 ? byId.get(starts[0]) : undefined;
  const camp = ends.length === 1 ? byId.get(ends[0]) : undefined;

  const checks: PlayCheck[] = [];
  checks.push({ ok: graph.nodes.length >= 3, label: 'Road has 3+ points' });

  const spawnOk =
    !!spawn &&
    spawn.x <= SPAWN_ZONE.maxX &&
    spawn.y >= SPAWN_ZONE.minY &&
    spawn.y <= SPAWN_ZONE.maxY;
  checks.push({
    ok: spawnOk,
    label:
      starts.length > 1 ? 'Only one road start (graveyard)' : 'Road starts at the graveyard gate',
  });

  const campOk =
    !!camp &&
    camp !== spawn &&
    camp.x >= CAMP_ZONE.minX &&
    camp.x <= CAMP_ZONE.maxX &&
    camp.y >= CAMP_ZONE.minY &&
    camp.y <= CAMP_ZONE.maxY;
  checks.push({
    ok: campOk,
    label: ends.length > 1 ? 'Every branch rejoins (one camp)' : 'Road ends at a camp spot',
  });

  let joined = false;
  if (spawn && camp && spawn !== camp) {
    const pg = toPathGraph(graph, spawn.id, camp.id);
    const reachEnd = nodesReachingEnd(pg);
    joined =
      graph.nodes.every(n => reachEnd.has(n.id) && leadsTo(graph, spawn.id, n.id)) &&
      resolveRandomPath(pg, () => 0).length > 0;
  }
  checks.push({ ok: joined, label: 'Every road leads to camp' });

  const inBounds = graph.nodes.every(
    n =>
      n.x >= ROAD_BOUNDS.minX &&
      n.x <= ROAD_BOUNDS.maxX &&
      n.y >= ROAD_BOUNDS.minY &&
      n.y <= ROAD_BOUNDS.maxY
  );
  checks.push({ ok: graph.nodes.length > 0 && inBounds, label: 'Road clear of the bottom bar' });

  return checks;
}

export function isPlayable(graph: EditorGraph): boolean {
  return checkPlayable(graph).every(c => c.ok);
}

/**
 * Write the editor road and scenery into a document. A playable road is stored as a graph
 * plus its main route as waypoints; an unfinished road keeps its points in draw order.
 */
export function applyToDocument(
  doc: CustomMapDocument,
  graph: EditorGraph,
  decorations: CustomDecoration[]
): CustomMapDocument {
  const { starts, ends } = graphEnds(graph);
  let waypoints: Waypoint[] = graph.nodes.map(n => ({ x: n.x, y: n.y }));
  let storedGraph: CustomPathGraph | undefined;

  if (isPlayable(graph)) {
    const pg = toPathGraph(graph, starts[0], ends[0]);
    waypoints = resolveRandomPath(pg, () => 0);
    const branching =
      graph.edges.length !== graph.nodes.length - 1 || waypoints.length !== graph.nodes.length;
    storedGraph = branching
      ? { ...cloneGraph(graph), spawnId: starts[0], endId: ends[0] }
      : undefined;
  }

  const { graph: _oldGraph, decorations: _oldDecorations, ...base } = doc.map;
  const map: CustomMapDocument['map'] = { ...base, waypoints };
  if (storedGraph) {
    map.graph = storedGraph;
  }
  if (decorations.length > 0) {
    map.decorations = decorations.map(d => ({ ...d }));
  }
  return { ...doc, map };
}
