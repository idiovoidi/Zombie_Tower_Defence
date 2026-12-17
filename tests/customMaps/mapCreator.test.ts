import {
  CustomMapStore,
  createEmptyCustomMapDocument,
  type StorageLike,
  validateCustomMap,
} from '../../src/customMaps';
import {
  addNode,
  applyToDocument,
  canConnect,
  checkPlayable,
  connect,
  type EditorGraph,
  graphEnds,
  graphFromDocument,
  isPlayable,
  removeNode,
} from '../../src/customMaps/editorGraph';
import { MapManager } from '../../src/managers/MapManager';
import { pathGraphToSegments } from '../../src/path/pathGraph';

class MemoryStorage implements StorageLike {
  private data = new Map<string, string>();
  getItem(key: string): string | null {
    return this.data.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.data.set(key, value);
  }
  removeItem(key: string): void {
    this.data.delete(key);
  }
}

/** Spawn -> fork -> two lanes -> merge -> camp, drawn the way a player taps it. */
function drawForkedRoad(): EditorGraph {
  let g: EditorGraph = { nodes: [], edges: [] };
  const step = (x: number, y: number, from: string | null): string => {
    const r = addNode(g, x, y, from);
    g = r.graph;
    return r.id;
  };
  const spawn = step(64, 384, null);
  const fork = step(320, 384, spawn);
  const northA = step(480, 192, fork);
  const merge = step(704, 384, northA);
  const camp = step(928, 384, merge);
  // Branch: select the fork, lay the south lane, tap the merge point to join
  const southA = step(480, 576, fork);
  g = connect(g, southA, merge);
  expect(camp).toBeTruthy();
  return g;
}

describe('map creator road graph', () => {
  it('builds a playable forked road', () => {
    const g = drawForkedRoad();
    expect(graphEnds(g)).toEqual({ starts: ['n0'], ends: ['n4'] });
    expect(checkPlayable(g).every(c => c.ok)).toBe(true);
  });

  it('refuses joins that would make a loop', () => {
    const g = drawForkedRoad();
    expect(canConnect(g, 'n4', 'n0')).toBe(false); // camp back to spawn
    expect(canConnect(g, 'n2', 'n1')).toBe(false); // lane back to fork
    expect(canConnect(g, 'n0', 'n0')).toBe(false);
  });

  it('flags a branch that never rejoins', () => {
    const g = addNode(drawForkedRoad(), 480, 640, 'n1').graph;
    expect(isPlayable(g)).toBe(false);
    expect(checkPlayable(g).find(c => !c.ok)?.label).toMatch(/rejoins/);
  });

  it('flags a spawn away from the graveyard and roads under the bottom bar', () => {
    let g: EditorGraph = { nodes: [], edges: [] };
    let r = addNode(g, 300, 384, null);
    g = r.graph;
    r = addNode(g, 500, 384, r.id);
    g = r.graph;
    r = addNode(g, 800, 384, r.id);
    g = r.graph;
    expect(checkPlayable(g)[1].ok).toBe(false);

    const low = addNode(drawForkedRoad(), 600, 704, 'n1');
    const joined = connect(low.graph, low.id, 'n3');
    expect(checkPlayable(joined).find(c => c.label.includes('bottom bar'))?.ok).toBe(false);
  });

  it('keeps the road joined when a middle point is erased', () => {
    const g = removeNode(drawForkedRoad(), 'n2'); // north lane point
    expect(g.edges).toContainEqual({ from: 'n1', to: 'n3' });
    expect(isPlayable(g)).toBe(true);
  });
});

describe('map creator documents', () => {
  it('saves forks and scenery and reloads them', () => {
    const doc = applyToDocument(createEmptyCustomMapDocument({ id: 'fork1' }), drawForkedRoad(), [
      { type: 'tree', x: 200, y: 200, size: 34 },
      { type: 'pond', x: 800, y: 600, size: 36 },
    ]);
    expect(validateCustomMap(doc)).toEqual({ valid: true, errors: [] });
    expect(doc.map.graph?.spawnId).toBe('n0');
    expect(doc.map.graph?.endId).toBe('n4');
    expect(doc.map.waypoints[0]).toEqual({ x: 64, y: 384 });
    expect(doc.map.waypoints[doc.map.waypoints.length - 1]).toEqual({ x: 928, y: 384 });

    const again = graphFromDocument(doc);
    expect(again.edges).toHaveLength(6);
    expect(doc.map.decorations).toHaveLength(2);
  });

  it('stores a straight road as plain waypoints', () => {
    let g: EditorGraph = { nodes: [], edges: [] };
    let id: string | null = null;
    for (const [x, y] of [
      [64, 384],
      [400, 384],
      [400, 200],
      [900, 200],
    ]) {
      const r = addNode(g, x, y, id);
      g = r.graph;
      id = r.id;
    }
    const doc = applyToDocument(createEmptyCustomMapDocument(), g, []);
    expect(doc.map.graph).toBeUndefined();
    expect(doc.map.decorations).toBeUndefined();
    expect(doc.map.waypoints).toHaveLength(4);
  });

  it('rejects broken graphs on import', () => {
    const doc = applyToDocument(createEmptyCustomMapDocument(), drawForkedRoad(), []);
    const looped = structuredClone(doc);
    looped.map.graph?.edges.push({ from: 'n4', to: 'n1' });
    expect(validateCustomMap(looped).valid).toBe(false);

    const badDeco = structuredClone(doc);
    badDeco.map.decorations = [{ type: 'lava' as 'tree', x: 1, y: 1, size: 20 }];
    expect(validateCustomMap(badDeco).valid).toBe(false);
  });

  it('shares a map by code and imports it as a new map', () => {
    const store = new CustomMapStore(new MemoryStorage());
    const doc = applyToDocument(
      createEmptyCustomMapDocument({ id: 'share1', name: 'Zé’s Fork ☠' }),
      drawForkedRoad(),
      [{ type: 'tree', x: 200, y: 200, size: 34 }]
    );
    const code = store.toShareCode(doc);
    expect(code.startsWith('ZTD1-')).toBe(true);
    expect(code).not.toMatch(/[+/=\s]/);

    const imported = store.importFromShareCode(`  ${code}\n`);
    expect(imported.id).not.toBe('share1');
    expect(imported.name).toBe('Zé’s Fork ☠');
    expect(imported.map.graph).toEqual(doc.map.graph);
    expect(store.list()).toHaveLength(1);

    expect(() => store.importFromShareCode('hello')).toThrow(/not a map code/);
    expect(() => store.importFromShareCode('ZTD1-%%%')).toThrow();
  });

  it('gives level select a mini map with both lanes', () => {
    const doc = applyToDocument(createEmptyCustomMapDocument({ id: 'mm' }), drawForkedRoad(), []);
    const maps = new MapManager();
    maps.registerMap({
      name: 'custom_mm',
      width: doc.map.width,
      height: doc.map.height,
      waypoints: doc.map.waypoints,
      pathGraph: doc.map.graph && { ...doc.map.graph },
    });
    const preview = maps.getPathPreview('custom_mm');
    expect(preview?.segments).toHaveLength(6);
    expect(pathGraphToSegments(doc.map.graph as never)).toHaveLength(6);
  });
});
