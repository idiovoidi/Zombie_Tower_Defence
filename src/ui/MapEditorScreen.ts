import { Container, type FederatedPointerEvent, Graphics, Text } from 'pixi.js';
import { GameConfig } from '../config/gameConfig';
import { UI_COLORS, UI_FONTS } from '../config/uiTheme';
import { COLORS, GRAVEYARD, PATH, UI_DIMENSIONS } from '../config/visualConstants';
import {
  type CustomMapDocument,
  type CustomWaveOverride,
  createEmptyCustomMapDocument,
  customMapStore,
  validateCustomMap,
} from '../customMaps';
import {
  addNode,
  applyToDocument,
  CAMP_ZONE,
  canConnect,
  checkPlayable,
  cloneGraph,
  connect,
  type EditorGraph,
  graphEnds,
  graphFromDocument,
  isPlayable,
  MAX_DECORATIONS,
  MAX_EDITOR_NODES,
  moveNode,
  nodeAt,
  ROAD_BOUNDS,
  removeNode,
  SPAWN_ZONE,
} from '../customMaps/editorGraph';
import { snapWaypoint } from '../customMaps/gridSnap';
import { pickJsonFileText } from '../customMaps/pickJsonFile';
import type { CustomDecoration } from '../customMaps/types';
import type { ZombieGroup } from '../managers/WaveManager';
import { type MetalButtonVariant, MetalUI } from './theme/MetalUI';
import { UIComponent } from './UIComponent';

type EditorTab = 'build' | 'waves' | 'maps';
type EditorTool = 'road' | 'erase' | 'tree' | 'pond';

/** Sidebar column beside the 1024px playfield (matches the in-game shop column). */
const SIDEBAR_WIDTH = 256;
const SIDEBAR_PADDING = 12;
const SIDEBAR_INNER_WIDTH = SIDEBAR_WIDTH - SIDEBAR_PADDING * 2;
const BTN_W = 112;
const BTN_H = 30;
const TAB_W = 74;

const NODE_HIT_RADIUS = 20;
const DRAG_THRESHOLD = 6;
const TREE_SIZE = 34;
const POND_SIZE = 36;
/** Scenery is kept this far from the road centre so it never covers the road. */
const SCENERY_ROAD_CLEARANCE = PATH.WIDTH / 2 + 14;
const MAPS_PER_PAGE = 7;
const UNDO_LIMIT = 60;

interface Snapshot {
  graph: EditorGraph;
  decorations: CustomDecoration[];
}

interface PointerState {
  x: number;
  y: number;
  nodeId: string | null;
  dragging: boolean;
}

function distToSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/**
 * Map creator: draw roads (with forks and merges), place the camp and scenery,
 * check the map is playable, test play it, keep several maps and share them by code or file.
 * Works with mouse and touch: tap to place, drag a point to move it.
 */
export class MapEditorScreen extends UIComponent {
  private doc: CustomMapDocument;
  private graph: EditorGraph = { nodes: [], edges: [] };
  private decorations: CustomDecoration[] = [];
  private selectedId: string | null = null;
  private tool: EditorTool = 'road';
  private tab: EditorTab = 'build';
  private selectedWave = 1;
  private statusMessage = '';
  private undoStack: Snapshot[] = [];
  private pointer: PointerState | null = null;
  private mapsPage = 0;
  /** True once the map has unsaved changes. */
  private dirty = false;

  private playArea: Graphics;
  private groundGfx: Graphics;
  private zoneGfx: Graphics;
  private sceneryGfx: Graphics;
  private pathGfx: Graphics;
  private waypointGfx: Graphics;
  private tabMarker: Graphics;
  private toolMarker: Graphics;
  private zoneLabels: Container;
  private mapListLayer: Container;

  private buildControls: Container[] = [];
  private waveControls: Container[] = [];
  private mapsControls: Container[] = [];

  private statusText: Text;
  private metaText: Text;
  private checkText: Text;
  private waveInfoText: Text;
  private mapsLabel: Text;
  private hintText: Text;

  private onBackCallback: (() => void) | null = null;
  private onPlayCallback: ((doc: CustomMapDocument) => void) | null = null;
  private onGetDefaultWave: ((wave: number) => ZombieGroup[]) | null = null;

  private readonly zombieTypes: string[];

  constructor() {
    super();
    this.zombieTypes = Object.values(GameConfig.ZOMBIE_TYPES);
    this.doc = createEmptyCustomMapDocument();

    this.playArea = new Graphics();
    this.groundGfx = new Graphics();
    this.zoneGfx = new Graphics();
    this.sceneryGfx = new Graphics();
    this.pathGfx = new Graphics();
    this.waypointGfx = new Graphics();
    this.tabMarker = new Graphics();
    this.toolMarker = new Graphics();
    this.zoneLabels = new Container();
    this.mapListLayer = new Container();

    const mono = (size: number, fill: number): Text =>
      new Text({
        text: '',
        style: {
          fontFamily: UI_FONTS.MONO,
          fontSize: size,
          fill,
          wordWrap: true,
          wordWrapWidth: SIDEBAR_INNER_WIDTH,
          lineHeight: size + 5,
        },
      });
    this.statusText = new Text({
      text: '',
      style: {
        fontFamily: UI_FONTS.BODY,
        fontSize: 13,
        fill: UI_COLORS.WARNING,
        wordWrap: true,
        wordWrapWidth: SIDEBAR_INNER_WIDTH,
      },
    });
    this.metaText = mono(12, UI_COLORS.TEXT_DIM);
    this.checkText = mono(12, UI_COLORS.TEXT);
    this.waveInfoText = mono(12, UI_COLORS.TEXT);
    this.mapsLabel = mono(12, UI_COLORS.TEXT_DIM);
    this.hintText = new Text({
      text: '',
      style: {
        fontFamily: UI_FONTS.BODY,
        fontSize: 13,
        fill: 0xffffff,
        stroke: { color: 0x000000, width: 3 },
      },
    });

    this.buildLayout();
    this.drawGround();
    this.refreshView();
  }

  // ---------------------------------------------------------------------------
  // Public API
  // ---------------------------------------------------------------------------

  public loadDocument(doc: CustomMapDocument): void {
    this.doc = {
      ...doc,
      map: { ...doc.map, waypoints: doc.map.waypoints.map(wp => ({ ...wp })) },
      level: { ...doc.level },
      waves: doc.waves.map(w => ({ wave: w.wave, groups: w.groups.map(g => ({ ...g })) })),
    };
    this.graph = graphFromDocument(doc);
    this.decorations = (doc.map.decorations ?? []).map(d => ({ ...d }));
    const { ends } = graphEnds(this.graph);
    this.selectedId = ends[0] ?? null;
    this.undoStack = [];
    this.dirty = false;
    this.selectedWave = this.doc.waves[0]?.wave ?? 1;
    this.statusMessage = `Opened "${this.doc.name}"`;
    this.refreshView();
  }

  public newDocument(): void {
    this.doc = createEmptyCustomMapDocument();
    this.graph = { nodes: [], edges: [] };
    this.decorations = [];
    this.selectedId = null;
    this.undoStack = [];
    this.dirty = false;
    this.selectedWave = 1;
    this.tab = 'build';
    this.tool = 'road';
    this.statusMessage = 'New map. Tap the green gate by the graveyard to start the road.';
    this.refreshView();
  }

  public getDocument(): CustomMapDocument {
    return applyToDocument(this.doc, this.graph, this.decorations);
  }

  public setBackCallback(cb: () => void): void {
    this.onBackCallback = cb;
  }

  public setPlayCallback(cb: (doc: CustomMapDocument) => void): void {
    this.onPlayCallback = cb;
  }

  public setDefaultWaveProvider(cb: (wave: number) => ZombieGroup[]): void {
    this.onGetDefaultWave = cb;
  }

  public update(_deltaTime: number): void {
    // Static editor UI
  }

  /** Keyboard shortcuts while the creator is open. Returns true when the key was used. */
  public handleKey(key: string): boolean {
    switch (key.toLowerCase()) {
      case 'r':
        this.setTool('road');
        return true;
      case 'e':
        this.setTool('erase');
        return true;
      case 't':
        this.setTool('tree');
        return true;
      case 'p':
        this.setTool('pond');
        return true;
      case 'z':
        this.undo();
        return true;
      case 'delete':
      case 'backspace':
        if (this.selectedId) {
          this.eraseNode(this.selectedId);
        }
        return true;
      case 'escape':
        if (this.selectedId) {
          this.selectedId = null;
          this.statusMessage = 'Nothing selected';
          this.refreshView();
          return true;
        }
        return false;
      default:
        return false;
    }
  }

  // ---------------------------------------------------------------------------
  // Layout
  // ---------------------------------------------------------------------------

  private buildLayout(): void {
    const playW = UI_DIMENSIONS.PLAY_AREA_WIDTH;
    const playH = UI_DIMENSIONS.HEIGHT;
    const panelX = playW;

    this.playArea.rect(0, 0, playW, playH).fill({ color: 0x000000, alpha: 0.001 });
    this.playArea.eventMode = 'static';
    this.playArea.cursor = 'crosshair';
    this.playArea.on('pointerdown', e => this.onPointerDown(e));
    this.playArea.on('globalpointermove', e => this.onPointerMove(e));
    this.playArea.on('pointerup', e => this.onPointerUp(e));
    this.playArea.on('pointerupoutside', e => this.onPointerUp(e));

    this.addChild(this.groundGfx);
    this.addChild(this.zoneGfx);
    this.addChild(this.zoneLabels);
    this.addChild(this.sceneryGfx);
    this.addChild(this.pathGfx);
    this.addChild(this.waypointGfx);
    this.addChild(this.playArea);
    this.hintText.position.set(12, playH - 30);
    this.addChild(this.hintText);

    const plate = MetalUI.createSidePlate(SIDEBAR_WIDTH, playH);
    plate.position.set(panelX, 0);
    this.addChild(plate);

    const left = panelX + SIDEBAR_PADDING;
    const col2 = left + BTN_W + 8;

    const titleBar = MetalUI.createTitleBar(
      SIDEBAR_INNER_WIDTH,
      46,
      'MAP CREATOR',
      'DESIGN YOUR BATTLEFIELD',
      UI_COLORS.WARNING,
      { fontSize: 10, fill: UI_COLORS.TEXT }
    );
    titleBar.position.set(left, 14);
    this.addChild(titleBar);

    // Tabs
    const tabs: [EditorTab, string][] = [
      ['build', 'Build'],
      ['waves', 'Waves'],
      ['maps', 'My Maps'],
    ];
    tabs.forEach(([tab, label], i) => {
      this.addButton(left + i * (TAB_W + 5), 66, TAB_W, BTN_H, label, 'neutral', () => {
        this.tab = tab;
        this.refreshView();
      });
    });
    this.addChild(this.tabMarker);
    this.addChild(this.toolMarker);

    // --- Build tab ---
    const tool = (x: number, y: number, label: string, t: EditorTool): void => {
      this.addTo(this.buildControls, x, y, BTN_W, BTN_H, label, 'neutral', () => this.setTool(t));
    };
    tool(left, 112, 'Road', 'road');
    tool(col2, 112, 'Erase', 'erase');
    tool(left, 148, 'Tree', 'tree');
    tool(col2, 148, 'Pond', 'pond');
    this.addTo(this.buildControls, left, 184, BTN_W, BTN_H, 'Undo', 'neutral', () => this.undo());
    this.addTo(this.buildControls, col2, 184, BTN_W, BTN_H, 'Clear All', 'danger', () => {
      if (this.graph.nodes.length === 0 && this.decorations.length === 0) {
        return;
      }
      this.pushUndo();
      this.graph = { nodes: [], edges: [] };
      this.decorations = [];
      this.selectedId = null;
      this.statusMessage = 'Cleared. Undo brings it back.';
      this.markChanged();
    });

    this.metaText.position.set(left, 226);
    this.addChild(this.metaText);
    this.buildControls.push(this.metaText);

    this.addTo(this.buildControls, left, 316, BTN_W, BTN_H, 'Rename', 'neutral', () =>
      this.rename()
    );
    this.addTo(this.buildControls, col2, 316, BTN_W, BTN_H, 'Money', 'neutral', () => {
      const n = this.promptNumber('Starting money', this.doc.level.startingMoney, 0);
      if (n !== null) {
        this.doc.level.startingMoney = n;
        this.markChanged();
      }
    });
    this.addTo(this.buildControls, left, 352, BTN_W, BTN_H, 'Lives', 'neutral', () => {
      const n = this.promptNumber('Starting lives', this.doc.level.startingLives, 1);
      if (n !== null) {
        this.doc.level.startingLives = n;
        this.markChanged();
      }
    });
    this.addTo(this.buildControls, col2, 352, BTN_W, BTN_H, 'Difficulty', 'neutral', () => {
      const order: CustomMapDocument['level']['difficulty'][] = [
        'Easy',
        'Normal',
        'Hard',
        'Nightmare',
      ];
      const idx = order.indexOf(this.doc.level.difficulty);
      this.doc.level.difficulty = order[(idx + 1) % order.length];
      this.markChanged();
    });

    this.checkText.position.set(left, 398);
    this.addChild(this.checkText);
    this.buildControls.push(this.checkText);

    // --- Waves tab ---
    this.addTo(this.waveControls, left, 112, 40, BTN_H, 'W-', 'neutral', () => {
      this.selectedWave = Math.max(1, this.selectedWave - 1);
      this.refreshView();
    });
    this.addTo(this.waveControls, left + 44, 112, 40, BTN_H, 'W+', 'neutral', () => {
      this.selectedWave += 1;
      this.refreshView();
    });
    this.addTo(this.waveControls, left + 88, 112, 144, BTN_H, 'Copy Default', 'ready', () =>
      this.copyDefaultWave()
    );
    this.waveInfoText.position.set(left, 156);
    this.addChild(this.waveInfoText);
    this.waveControls.push(this.waveInfoText);

    this.addTo(this.waveControls, left, 392, BTN_W, BTN_H, 'Add Group', 'ready', () => {
      const entry = this.ensureWaveEntry();
      entry.groups.push({ type: GameConfig.ZOMBIE_TYPES.BASIC, count: 5, spawnInterval: 2 });
      this.markChanged();
    });
    this.addTo(this.waveControls, col2, 392, BTN_W, BTN_H, 'Del Group', 'danger', () => {
      const entry = this.getSelectedWaveEntry();
      if (entry && entry.groups.length > 0) {
        entry.groups.pop();
        if (entry.groups.length === 0) {
          this.doc.waves = this.doc.waves.filter(w => w.wave !== this.selectedWave);
        }
        this.markChanged();
      }
    });
    this.addTo(this.waveControls, left, 430, BTN_W, BTN_H, 'Cycle Type', 'neutral', () =>
      this.editLastGroup(g => {
        const idx = this.zombieTypes.indexOf(g.type);
        g.type = this.zombieTypes[(idx + 1) % this.zombieTypes.length];
      })
    );
    this.addTo(this.waveControls, col2, 430, BTN_W, BTN_H, 'Count +5', 'neutral', () =>
      this.editLastGroup(g => {
        g.count += 5;
      })
    );
    this.addTo(this.waveControls, left, 468, BTN_W, BTN_H, 'Count -1', 'neutral', () =>
      this.editLastGroup(g => {
        g.count = Math.max(1, g.count - 1);
      })
    );
    this.addTo(this.waveControls, col2, 468, BTN_W, BTN_H, 'Interval', 'neutral', () => {
      const entry = this.getSelectedWaveEntry();
      const group = entry?.groups[entry.groups.length - 1];
      if (group) {
        const raw = window.prompt('Spawn interval (seconds)', String(group.spawnInterval));
        const n = raw === null ? Number.NaN : Number(raw);
        if (Number.isFinite(n) && n > 0) {
          group.spawnInterval = n;
          this.markChanged();
        }
      }
    });

    // --- My Maps tab ---
    this.addTo(this.mapsControls, left, 112, BTN_W, BTN_H, 'New Map', 'ready', () =>
      this.newDocument()
    );
    this.addTo(this.mapsControls, col2, 112, BTN_W, BTN_H, 'Duplicate', 'neutral', () =>
      this.duplicate()
    );
    this.addTo(this.mapsControls, left, 148, BTN_W, BTN_H, 'Copy Code', 'neutral', () =>
      this.copyShareCode()
    );
    this.addTo(this.mapsControls, col2, 148, BTN_W, BTN_H, 'Paste Code', 'neutral', () =>
      this.pasteShareCode()
    );
    this.addTo(this.mapsControls, left, 184, BTN_W, BTN_H, 'Export File', 'neutral', () =>
      this.exportDoc()
    );
    this.addTo(this.mapsControls, col2, 184, BTN_W, BTN_H, 'Import File', 'neutral', () => {
      this.importDoc().catch(() => {
        // importDoc reports its own errors
      });
    });
    this.mapsLabel.position.set(left, 226);
    this.addChild(this.mapsLabel);
    this.mapsControls.push(this.mapsLabel);
    this.addChild(this.mapListLayer);
    this.mapsControls.push(this.mapListLayer);
    this.addTo(this.mapsControls, left, 490, 56, BTN_H, '<', 'neutral', () => {
      this.mapsPage = Math.max(0, this.mapsPage - 1);
      this.refreshView();
    });
    this.addTo(this.mapsControls, left + 60, 490, 56, BTN_H, '>', 'neutral', () => {
      this.mapsPage += 1;
      this.refreshView();
    });
    this.addTo(this.mapsControls, col2, 490, BTN_W, BTN_H, 'Delete Map', 'danger', () =>
      this.deleteCurrent()
    );

    // --- Always visible ---
    this.statusText.position.set(left, 560);
    this.addChild(this.statusText);
    this.addButton(left, 642, BTN_W, BTN_H, 'Save', 'ready', () => this.saveDoc());
    this.addButton(col2, 642, BTN_W, BTN_H, 'Test Play', 'ready', () => this.playDoc());
    this.addButton(left, 680, SIDEBAR_INNER_WIDTH, BTN_H, 'Back', 'danger', () => {
      if (this.dirty && !window.confirm('Leave without saving your changes?')) {
        return;
      }
      this.onBackCallback?.();
    });
  }

  private addButton(
    x: number,
    y: number,
    w: number,
    h: number,
    label: string,
    variant: MetalButtonVariant,
    onClick: () => void,
    parent: Container = this
  ): Container {
    const button = MetalUI.createMetalButton({
      label: label.toUpperCase(),
      variant,
      width: w,
      height: h,
      fontSize: 12,
      onClick,
    });
    // Rows sit 6 px apart and columns at least 4 px: fill half of each gap for fingers
    MetalUI.padHitArea(button, w, h, 2, 3);
    button.position.set(x, y);
    parent.addChild(button);
    return button;
  }

  private addTo(group: Container[], ...args: Parameters<MapEditorScreen['addButton']>): void {
    group.push(this.addButton(...args));
  }

  // ---------------------------------------------------------------------------
  // Pointer input (mouse and touch)
  // ---------------------------------------------------------------------------

  private localPoint(e: FederatedPointerEvent): { x: number; y: number } {
    return e.getLocalPosition(this.playArea);
  }

  private onPointerDown(e: FederatedPointerEvent): void {
    if (this.tab === 'waves') {
      return;
    }
    const p = this.localPoint(e);
    const hit = this.tool === 'road' ? nodeAt(this.graph, p.x, p.y, NODE_HIT_RADIUS) : undefined;
    this.pointer = { x: p.x, y: p.y, nodeId: hit?.id ?? null, dragging: false };
  }

  private onPointerMove(e: FederatedPointerEvent): void {
    const ptr = this.pointer;
    if (!ptr?.nodeId) {
      return;
    }
    const p = this.localPoint(e);
    if (!ptr.dragging) {
      if (Math.hypot(p.x - ptr.x, p.y - ptr.y) < DRAG_THRESHOLD) {
        return;
      }
      ptr.dragging = true;
      this.pushUndo();
      this.selectedId = ptr.nodeId;
    }
    const snapped = this.snap(p.x, p.y);
    this.graph = moveNode(this.graph, ptr.nodeId, snapped.x, snapped.y);
    this.statusMessage = 'Moving point';
    this.refreshView();
  }

  private onPointerUp(e: FederatedPointerEvent): void {
    const ptr = this.pointer;
    this.pointer = null;
    if (!ptr) {
      return;
    }
    if (ptr.dragging) {
      this.statusMessage = 'Point moved';
      this.markChanged();
      return;
    }
    const p = this.localPoint(e);
    if (Math.hypot(p.x - ptr.x, p.y - ptr.y) > DRAG_THRESHOLD * 2) {
      return;
    }
    this.tap(ptr.x, ptr.y);
  }

  private snap(x: number, y: number): { x: number; y: number } {
    return snapWaypoint(x, y, this.doc.map.cellSize, {
      width: this.doc.map.width,
      height: this.doc.map.height,
    });
  }

  private tap(x: number, y: number): void {
    switch (this.tool) {
      case 'road':
        this.tapRoad(x, y);
        break;
      case 'erase':
        this.tapErase(x, y);
        break;
      case 'tree':
      case 'pond':
        this.tapScenery(x, y, this.tool);
        break;
    }
  }

  private tapRoad(x: number, y: number): void {
    const hit = nodeAt(this.graph, x, y, NODE_HIT_RADIUS);
    if (hit) {
      const sel = this.selectedId;
      const selIsTip = !!sel && !this.graph.edges.some(edge => edge.from === sel);
      if (sel && selIsTip && sel !== hit.id && canConnect(this.graph, sel, hit.id)) {
        this.pushUndo();
        this.graph = connect(this.graph, sel, hit.id);
        this.selectedId = hit.id;
        this.statusMessage = 'Roads joined';
        this.markChanged();
        return;
      }
      this.selectedId = hit.id;
      this.statusMessage =
        'Point selected. Tap empty ground to branch from it, or drag to move it.';
      this.refreshView();
      return;
    }

    if (this.graph.nodes.length >= MAX_EDITOR_NODES) {
      this.statusMessage = `Road is at the ${MAX_EDITOR_NODES} point limit`;
      this.refreshView();
      return;
    }
    const snapped = this.snap(x, y);
    if (nodeAt(this.graph, snapped.x, snapped.y, 4)) {
      return;
    }
    const from = this.selectedId;
    this.pushUndo();
    const result = addNode(this.graph, snapped.x, snapped.y, from);
    this.graph = result.graph;
    this.selectedId = result.id;
    this.statusMessage =
      this.graph.nodes.length === 1
        ? 'Road started. Keep tapping to lay it toward your camp spot.'
        : from
          ? `Point ${this.graph.nodes.length} placed`
          : 'New road start placed (nothing was selected)';
    this.markChanged();
  }

  private tapErase(x: number, y: number): void {
    const hit = nodeAt(this.graph, x, y, NODE_HIT_RADIUS);
    if (hit) {
      this.eraseNode(hit.id);
      return;
    }
    const idx = this.decorationAt(x, y);
    if (idx >= 0) {
      this.pushUndo();
      this.decorations.splice(idx, 1);
      this.statusMessage = 'Scenery removed';
      this.markChanged();
    }
  }

  private eraseNode(id: string): void {
    this.pushUndo();
    const before = this.graph.edges.filter(e => e.to === id).map(e => e.from);
    this.graph = removeNode(this.graph, id);
    if (this.selectedId === id) {
      this.selectedId = before[0] ?? null;
    }
    this.statusMessage = 'Point removed';
    this.markChanged();
  }

  private tapScenery(x: number, y: number, type: 'tree' | 'pond'): void {
    if (this.decorations.length >= MAX_DECORATIONS) {
      this.statusMessage = `Scenery is at the ${MAX_DECORATIONS} piece limit`;
      this.refreshView();
      return;
    }
    const size = type === 'tree' ? TREE_SIZE : POND_SIZE;
    const clearance = SCENERY_ROAD_CLEARANCE + (type === 'pond' ? size * 0.6 : 0);
    if (this.distanceToRoad(x, y) < clearance) {
      this.statusMessage = 'Too close to the road';
      this.refreshView();
      return;
    }
    if (y > ROAD_BOUNDS.maxY + 40) {
      this.statusMessage = 'That spot is under the bottom bar';
      this.refreshView();
      return;
    }
    this.pushUndo();
    this.decorations.push({ type, x: Math.round(x), y: Math.round(y), size });
    this.statusMessage = type === 'tree' ? 'Tree planted' : 'Pond dug';
    this.markChanged();
  }

  private decorationAt(x: number, y: number): number {
    for (let i = this.decorations.length - 1; i >= 0; i--) {
      const d = this.decorations[i];
      if (Math.hypot(d.x - x, d.y - y) <= Math.max(18, d.size * 0.8)) {
        return i;
      }
    }
    return -1;
  }

  private distanceToRoad(x: number, y: number): number {
    const byId = new Map(this.graph.nodes.map(n => [n.id, n]));
    let best = Number.POSITIVE_INFINITY;
    for (const node of this.graph.nodes) {
      best = Math.min(best, Math.hypot(node.x - x, node.y - y));
    }
    for (const edge of this.graph.edges) {
      const a = byId.get(edge.from);
      const b = byId.get(edge.to);
      if (a && b) {
        best = Math.min(best, distToSegment(x, y, a.x, a.y, b.x, b.y));
      }
    }
    return best;
  }

  // ---------------------------------------------------------------------------
  // Editing helpers
  // ---------------------------------------------------------------------------

  private setTool(tool: EditorTool): void {
    this.tool = tool;
    this.tab = 'build';
    const hints: Record<EditorTool, string> = {
      road: 'Road: tap to lay points, tap a point to branch from it, drag to move',
      erase: 'Erase: tap a road point or a piece of scenery',
      tree: 'Tree: tap open ground to plant',
      pond: 'Pond: tap open ground to dig',
    };
    this.statusMessage = hints[tool];
    this.refreshView();
  }

  private pushUndo(): void {
    this.undoStack.push({
      graph: cloneGraph(this.graph),
      decorations: this.decorations.map(d => ({ ...d })),
    });
    if (this.undoStack.length > UNDO_LIMIT) {
      this.undoStack.shift();
    }
  }

  private undo(): void {
    const prev = this.undoStack.pop();
    if (!prev) {
      this.statusMessage = 'Nothing to undo';
      this.refreshView();
      return;
    }
    this.graph = prev.graph;
    this.decorations = prev.decorations;
    if (this.selectedId && !this.graph.nodes.some(n => n.id === this.selectedId)) {
      this.selectedId = this.graph.nodes[this.graph.nodes.length - 1]?.id ?? null;
    }
    this.statusMessage = 'Undone';
    this.markChanged();
  }

  private markChanged(): void {
    this.dirty = true;
    this.refreshView();
  }

  private rename(): void {
    const name = window.prompt('Map name', this.doc.name);
    if (name?.trim()) {
      this.doc.name = name.trim().slice(0, 40);
      this.markChanged();
    }
  }

  private promptNumber(label: string, current: number, min: number): number | null {
    const raw = window.prompt(label, String(current));
    if (raw === null) {
      return null;
    }
    const n = Number(raw);
    return Number.isFinite(n) && n >= min ? Math.floor(n) : null;
  }

  private editLastGroup(fn: (g: ZombieGroup) => void): void {
    const entry = this.getSelectedWaveEntry();
    const group = entry?.groups[entry.groups.length - 1];
    if (group) {
      fn(group);
      this.markChanged();
    }
  }

  private getSelectedWaveEntry(): CustomWaveOverride | undefined {
    return this.doc.waves.find(w => w.wave === this.selectedWave);
  }

  private ensureWaveEntry(): CustomWaveOverride {
    let entry = this.getSelectedWaveEntry();
    if (!entry) {
      entry = { wave: this.selectedWave, groups: [] };
      this.doc.waves.push(entry);
      this.doc.waves.sort((a, b) => a.wave - b.wave);
    }
    return entry;
  }

  private copyDefaultWave(): void {
    const groups = this.onGetDefaultWave?.(this.selectedWave) ?? [];
    if (groups.length === 0) {
      this.statusMessage = `No default mix for wave ${this.selectedWave}`;
      this.refreshView();
      return;
    }
    this.ensureWaveEntry().groups = groups.map(g => ({ ...g }));
    this.statusMessage = `Copied default wave ${this.selectedWave}`;
    this.markChanged();
  }

  // ---------------------------------------------------------------------------
  // Drawing
  // ---------------------------------------------------------------------------

  /** Static ground in the game's palette, with the graveyard and the bottom bar zone. */
  private drawGround(): void {
    const w = UI_DIMENSIONS.PLAY_AREA_WIDTH;
    const h = UI_DIMENSIONS.HEIGHT;
    const g = this.groundGfx;
    g.rect(0, 0, w, h).fill(COLORS.GROUND_BASE);

    let seed = 7;
    const rand = (): number => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    for (let i = 0; i < 90; i++) {
      const color = rand() < 0.5 ? COLORS.GROUND_MOTTLE_DARK : COLORS.GROUND_MOTTLE_LIGHT;
      g.ellipse(rand() * w, rand() * h, 20 + rand() * 60, 10 + rand() * 30).fill({
        color,
        alpha: 0.5,
      });
    }

    // Grid
    const cell = this.doc.map.cellSize;
    for (let x = 0; x <= w; x += cell) {
      g.moveTo(x, 0).lineTo(x, h);
    }
    for (let y = 0; y <= h; y += cell) {
      g.moveTo(0, y).lineTo(w, y);
    }
    g.stroke({ width: 1, color: 0x000000, alpha: 0.12 });

    // Graveyard (zombies always walk out of here)
    const gy = GRAVEYARD;
    g.rect(gy.X, gy.Y, gy.WIDTH, gy.HEIGHT).fill({ color: 0x1c2416, alpha: 0.9 });
    g.rect(gy.X, gy.Y, gy.WIDTH, gy.HEIGHT).stroke({ width: 3, color: 0x3a3a3a });
    for (let i = 0; i < 9; i++) {
      const sx = gy.X + 30 + (i % 3) * 40;
      const sy = gy.Y + 40 + Math.floor(i / 3) * 80;
      g.roundRect(sx - 7, sy - 12, 14, 18, 6).fill(0x6a6a62);
      g.rect(sx - 9, sy + 5, 18, 4).fill(0x3a3a32);
    }

    // Bottom bar zone (covered by the in-game HUD)
    const barTop = GameConfig.SCREEN_HEIGHT - GameConfig.UI_BOTTOM_BAR_HEIGHT;
    g.rect(0, barTop, w, h - barTop).fill({ color: 0x000000, alpha: 0.45 });
    for (let x = -h; x < w; x += 24) {
      g.moveTo(x, h).lineTo(x + (h - barTop), barTop);
    }
    g.stroke({ width: 6, color: 0xffcc00, alpha: 0.08 });

    const label = (text: string, x: number, y: number, color: number): void => {
      const t = new Text({
        text,
        style: {
          fontFamily: UI_FONTS.BODY,
          fontSize: 11,
          fill: color,
          letterSpacing: 2,
          stroke: { color: 0x000000, width: 3 },
        },
      });
      t.anchor.set(0.5, 0);
      t.position.set(x, y);
      this.zoneLabels.addChild(t);
    };
    label('GRAVEYARD', gy.X + gy.WIDTH / 2, gy.Y + 6, 0xaaaaaa);
    label('BOTTOM BAR - KEEP ROADS ABOVE', w / 2, barTop + 6, 0xffcc00);
  }

  private drawZones(): void {
    const g = this.zoneGfx;
    g.clear();
    const { starts, ends } = graphEnds(this.graph);
    // Spawn gate: highlighted until the road has a start inside it
    const spawnZoneH = SPAWN_ZONE.maxY - SPAWN_ZONE.minY;
    const spawnPulse = starts.length === 1 ? 0.12 : 0.3;
    g.rect(0, SPAWN_ZONE.minY - 16, SPAWN_ZONE.maxX + 16, spawnZoneH + 32)
      .fill({ color: 0x44ff44, alpha: spawnPulse })
      .stroke({ width: 2, color: 0x44ff44, alpha: 0.6 });

    // Camp area hint while the road has no single camp
    if (ends.length !== 1 || this.graph.nodes.length < 2) {
      g.rect(
        CAMP_ZONE.minX,
        CAMP_ZONE.minY,
        CAMP_ZONE.maxX - CAMP_ZONE.minX,
        CAMP_ZONE.maxY - CAMP_ZONE.minY
      ).stroke({ width: 1, color: 0xff6644, alpha: 0.25 });
    }
  }

  private drawScenery(): void {
    const g = this.sceneryGfx;
    g.clear();
    for (const d of this.decorations) {
      if (d.type === 'pond') {
        g.ellipse(d.x, d.y, d.size + 4, d.size * 0.5 + 3).fill(COLORS.DECAL_POND_EDGE);
        g.ellipse(d.x, d.y, d.size, d.size * 0.5).fill(0x2a4a5a);
        g.ellipse(d.x - d.size * 0.25, d.y - d.size * 0.1, d.size * 0.35, d.size * 0.12).fill({
          color: COLORS.DECAL_POND_SHIMMER,
          alpha: 0.6,
        });
      } else {
        const r = d.size * 0.45;
        g.ellipse(d.x + 4, d.y + r * 0.9, r, r * 0.35).fill({ color: 0x000000, alpha: 0.3 });
        g.rect(d.x - 2, d.y, 4, r * 0.9).fill(0x3a2a1a);
        g.circle(d.x, d.y - r * 0.2, r).fill(0x1f3a18);
        g.circle(d.x - r * 0.3, d.y - r * 0.45, r * 0.6).fill(0x2a4a22);
      }
    }
  }

  private drawRoads(): void {
    this.pathGfx.clear();
    this.waypointGfx.clear();
    const byId = new Map(this.graph.nodes.map(n => [n.id, n]));
    const segments = this.graph.edges
      .map(e => [byId.get(e.from), byId.get(e.to)] as const)
      .filter((s): s is readonly [NonNullable<(typeof s)[0]>, NonNullable<(typeof s)[1]>] =>
        Boolean(s[0] && s[1])
      );

    if (segments.length > 0) {
      const trace = (): void => {
        for (const [a, b] of segments) {
          this.pathGfx.moveTo(a.x, a.y).lineTo(b.x, b.y);
        }
      };
      trace();
      this.pathGfx.stroke({ width: PATH.WIDTH + 10, color: 0x2a2018, join: 'round', cap: 'round' });
      trace();
      this.pathGfx.stroke({ width: PATH.WIDTH, color: 0x6a5a4a, join: 'round', cap: 'round' });
      for (const [a, b] of segments) {
        this.drawGuide(a, b);
      }
    }

    const { starts, ends } = graphEnds(this.graph);
    const outCount = new Map<string, number>();
    for (const e of this.graph.edges) {
      outCount.set(e.from, (outCount.get(e.from) ?? 0) + 1);
    }
    const singleCamp = ends.length === 1 && this.graph.nodes.length > 1 ? ends[0] : null;

    for (const node of this.graph.nodes) {
      this.drawNode(node, {
        isStart: starts.includes(node.id),
        isCamp: node.id === singleCamp,
        isFork: (outCount.get(node.id) ?? 0) > 1,
        isDeadEnd: ends.includes(node.id) && node.id !== singleCamp && this.graph.nodes.length > 1,
      });
    }
  }

  private drawNode(
    node: { id: string; x: number; y: number },
    kind: { isStart: boolean; isCamp: boolean; isFork: boolean; isDeadEnd: boolean }
  ): void {
    const g = this.waypointGfx;
    if (node.id === this.selectedId) {
      g.circle(node.x, node.y, 16).stroke({ width: 3, color: 0xffffff });
    }
    if (kind.isCamp) {
      this.drawCampMarker(node.x, node.y);
      return;
    }
    const color = kind.isStart
      ? 0x44ff44
      : kind.isDeadEnd
        ? 0xff4444
        : kind.isFork
          ? 0xff9933
          : 0xffdd44;
    const radius = kind.isStart ? 9 : kind.isFork ? 8 : 6;
    g.circle(node.x, node.y, radius + 2).fill({ color: 0x000000, alpha: 0.6 });
    g.circle(node.x, node.y, radius).fill(color);
    g.circle(node.x, node.y, radius).stroke({ width: 2, color: 0xffffff, alpha: 0.85 });
  }

  /** Tent and flag where the camp will stand. */
  private drawCampMarker(x: number, y: number): void {
    const g = this.waypointGfx;
    g.roundRect(x - 40, y - 34, 80, 62, 8).fill({ color: 0x000000, alpha: 0.35 });
    g.poly([x - 26, y + 16, x, y - 18, x + 26, y + 16]).fill(0x5a6a3a);
    g.poly([x - 6, y + 16, x, y + 2, x + 6, y + 16]).fill(0x2a2a1a);
    g.rect(x + 22, y - 30, 2, 30).fill(0x8a8a8a);
    g.poly([x + 24, y - 30, x + 40, y - 25, x + 24, y - 20]).fill(0xcc3333);
    g.circle(x, y, 5).fill(0xff4444).stroke({ width: 2, color: 0xffffff });
  }

  /** Dashed centre line plus a chevron showing travel direction. */
  private drawGuide(a: { x: number; y: number }, b: { x: number; y: number }): void {
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len < 1) {
      return;
    }
    const ux = (b.x - a.x) / len;
    const uy = (b.y - a.y) / len;
    for (let d = 0; d < len; d += 24) {
      const end = Math.min(d + 14, len);
      this.pathGfx.moveTo(a.x + ux * d, a.y + uy * d).lineTo(a.x + ux * end, a.y + uy * end);
    }
    this.pathGfx.stroke({ width: 2, color: 0xffee88, alpha: 0.5 });
    if (len >= 48) {
      const mx = (a.x + b.x) / 2;
      const my = (a.y + b.y) / 2;
      const s = 8;
      this.pathGfx
        .moveTo(mx - ux * s - uy * s, my - uy * s + ux * s)
        .lineTo(mx + ux * s, my + uy * s)
        .lineTo(mx - ux * s + uy * s, my - uy * s - ux * s)
        .stroke({ width: 3, color: 0xffee88, alpha: 0.85, join: 'round', cap: 'round' });
    }
  }

  private refreshMapList(): void {
    for (const child of this.mapListLayer.removeChildren()) {
      child.destroy({ children: true });
    }
    const maps = customMapStore.list();
    const pages = Math.max(1, Math.ceil(maps.length / MAPS_PER_PAGE));
    this.mapsPage = Math.min(this.mapsPage, pages - 1);
    this.mapsLabel.text =
      maps.length === 0
        ? 'SAVED MAPS\n  none yet - press Save'
        : `SAVED MAPS (${maps.length})  page ${this.mapsPage + 1}/${pages}`;
    const left = UI_DIMENSIONS.PLAY_AREA_WIDTH + SIDEBAR_PADDING;
    maps
      .slice(this.mapsPage * MAPS_PER_PAGE, (this.mapsPage + 1) * MAPS_PER_PAGE)
      .forEach((m, i) => {
        const current = m.id === this.doc.id;
        const name = m.name.length > 24 ? `${m.name.slice(0, 23)}…` : m.name;
        this.addButton(
          left,
          248 + i * 34,
          SIDEBAR_INNER_WIDTH,
          BTN_H,
          current ? `> ${name}` : name,
          current ? 'ready' : 'neutral',
          () => {
            if (
              this.dirty &&
              m.id !== this.doc.id &&
              !window.confirm('Open it without saving this map?')
            ) {
              return;
            }
            this.loadDocument(m);
            this.tab = 'build';
            this.refreshView();
          },
          this.mapListLayer
        );
      });
  }

  private applyTabState(): void {
    const show = (list: Container[], on: boolean): void => {
      for (const c of list) {
        c.visible = on;
      }
    };
    show(this.buildControls, this.tab === 'build');
    show(this.waveControls, this.tab === 'waves');
    show(this.mapsControls, this.tab === 'maps');

    const left = UI_DIMENSIONS.PLAY_AREA_WIDTH + SIDEBAR_PADDING;
    const idx = this.tab === 'build' ? 0 : this.tab === 'waves' ? 1 : 2;
    this.tabMarker
      .clear()
      .rect(left + idx * (TAB_W + 5), 66 + BTN_H + 3, TAB_W, 4)
      .fill(UI_COLORS.WARNING);

    const toolPos: Record<EditorTool, [number, number]> = {
      road: [0, 112],
      erase: [1, 112],
      tree: [0, 148],
      pond: [1, 148],
    };
    const [col, y] = toolPos[this.tool];
    this.toolMarker.clear();
    if (this.tab === 'build') {
      this.toolMarker
        .roundRect(left + col * (BTN_W + 8) - 3, y - 3, BTN_W + 6, BTN_H + 6, 5)
        .stroke({ width: 2, color: UI_COLORS.WARNING });
    }
  }

  private refreshView(): void {
    this.drawZones();
    this.drawScenery();
    this.drawRoads();
    this.applyTabState();

    const trees = this.decorations.filter(d => d.type === 'tree').length;
    const ponds = this.decorations.length - trees;
    this.metaText.text = [
      `NAME   ${this.doc.name}${this.dirty ? ' *' : ''}`,
      `ROAD   ${this.graph.nodes.length} points`,
      `SCENE  ${trees} trees, ${ponds} ponds`,
      `FUNDS  $${this.doc.level.startingMoney}   LIVES ${this.doc.level.startingLives}`,
      `LEVEL  ${this.doc.level.difficulty.toUpperCase()}`,
    ].join('\n');

    const checks = checkPlayable(this.graph);
    const allOk = checks.every(c => c.ok);
    this.checkText.text = [
      allOk ? 'READY TO PLAY' : 'TO MAKE IT PLAYABLE',
      ...checks.map(c => `${c.ok ? '[x]' : '[ ]'} ${c.label}`),
    ].join('\n');
    this.checkText.style.fill = allOk ? UI_COLORS.READY : UI_COLORS.TEXT;

    const entry = this.getSelectedWaveEntry();
    const groupLines = entry?.groups.map(
      (g, i) => `  ${i + 1}. ${g.type} x${g.count} @${g.spawnInterval}s`
    ) ?? ['  (built-in default)'];
    this.waveInfoText.text = [
      `WAVE ${this.selectedWave}`,
      ...groupLines,
      '',
      'Buttons below change the',
      'last group of this wave.',
    ].join('\n');

    if (this.tab === 'maps') {
      this.refreshMapList();
    }

    const hint =
      this.tool === 'road'
        ? this.graph.nodes.length === 0
          ? 'Tap inside the green gate by the graveyard to start the road'
          : 'Tap to extend  ·  tap a point to branch from it  ·  tap another road to join it  ·  drag to move'
        : this.tool === 'erase'
          ? 'Tap a point or scenery to remove it'
          : 'Tap open ground to place';
    this.hintText.text = this.tab === 'waves' ? '' : hint;

    this.statusText.text = this.statusMessage;
  }

  // ---------------------------------------------------------------------------
  // Save, share, play
  // ---------------------------------------------------------------------------

  /** Build the document, or report the first problem and return null. */
  private readyDocument(): CustomMapDocument | null {
    if (!isPlayable(this.graph)) {
      const first = checkPlayable(this.graph).find(c => !c.ok);
      this.statusMessage = `Not playable yet: ${first?.label ?? 'check the road'}`;
      this.tab = 'build';
      this.refreshView();
      return null;
    }
    const doc = applyToDocument(this.doc, this.graph, this.decorations);
    const result = validateCustomMap(doc);
    if (!result.valid) {
      this.statusMessage = `Fix: ${result.errors[0]}`;
      this.refreshView();
      return null;
    }
    return doc;
  }

  private saveDoc(): boolean {
    const doc = this.readyDocument();
    if (!doc) {
      return false;
    }
    try {
      this.doc = customMapStore.save(doc);
      this.dirty = false;
      this.statusMessage = `Saved "${this.doc.name}". It is in Level Select under Custom.`;
    } catch (err) {
      this.statusMessage = err instanceof Error ? err.message : 'Save failed';
    }
    this.refreshView();
    return !this.dirty;
  }

  private playDoc(): void {
    const doc = this.readyDocument();
    if (!doc) {
      return;
    }
    try {
      this.doc = customMapStore.save(doc);
      this.dirty = false;
    } catch {
      this.doc = doc; // play without saving if storage is unavailable
    }
    this.onPlayCallback?.(this.doc);
  }

  private duplicate(): void {
    const copy = createEmptyCustomMapDocument({
      name: `${this.doc.name} copy`.slice(0, 40),
      description: this.doc.description,
      level: { ...this.doc.level },
      waves: this.doc.waves.map(w => ({ wave: w.wave, groups: w.groups.map(g => ({ ...g })) })),
    });
    this.doc = copy;
    this.dirty = true;
    this.statusMessage = 'Copy made. Press Save to keep it.';
    this.tab = 'build';
    this.refreshView();
  }

  private deleteCurrent(): void {
    if (!customMapStore.get(this.doc.id)) {
      this.statusMessage = 'This map is not saved yet';
      this.refreshView();
      return;
    }
    if (!window.confirm(`Delete "${this.doc.name}"? This can't be undone.`)) {
      return;
    }
    customMapStore.delete(this.doc.id);
    this.newDocument();
    this.tab = 'maps';
    this.statusMessage = 'Map deleted';
    this.refreshView();
  }

  private copyShareCode(): void {
    const doc = this.readyDocument();
    if (!doc) {
      return;
    }
    const code = customMapStore.toShareCode(doc);
    const fallback = (): void => {
      window.prompt('Copy this map code and send it to a friend', code);
      this.statusMessage = 'Map code shown to copy';
      this.refreshView();
    };
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(code).then(() => {
        this.statusMessage = `Map code copied (${code.length} characters). Paste it in a message.`;
        this.refreshView();
      }, fallback);
    } else {
      fallback();
    }
  }

  private pasteShareCode(): void {
    const code = window.prompt('Paste a map code');
    if (!code?.trim()) {
      return;
    }
    try {
      const doc = customMapStore.importFromShareCode(code);
      this.loadDocument(doc);
      this.tab = 'build';
      this.statusMessage = `Added "${doc.name}" to your maps`;
    } catch (err) {
      this.statusMessage = err instanceof Error ? err.message : 'That code did not work';
    }
    this.refreshView();
  }

  private exportDoc(): void {
    const doc = this.readyDocument();
    if (!doc) {
      return;
    }
    try {
      customMapStore.exportToFile(doc);
      this.statusMessage = 'Map file downloaded';
    } catch (err) {
      this.statusMessage = err instanceof Error ? err.message : 'Export failed';
    }
    this.refreshView();
  }

  private async importDoc(): Promise<void> {
    try {
      const text = await pickJsonFileText();
      if (text === null) {
        return;
      }
      const imported = customMapStore.importFromJson(text, { newId: true });
      this.loadDocument(imported);
      this.tab = 'build';
      this.statusMessage = `Imported "${imported.name}"`;
    } catch (err) {
      this.statusMessage = err instanceof Error ? err.message : 'Import failed';
    }
    this.refreshView();
  }
}
