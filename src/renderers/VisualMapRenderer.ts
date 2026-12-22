import { type Application, Container, Graphics } from 'pixi.js';
import { GRAVEYARD, LAYER_INDICES } from '../config/visualConstants';
import type { MapData, MapManager } from '../managers/MapManager';
import { ensurePathGraph, graveyardShiftY } from '../path/pathGraph';
import { FogRenderer } from './effects/FogRenderer';
import { CampRenderer } from './map/CampRenderer';
import { type CampLevels, NO_CAMP_LEVELS } from './map/campLayout';
import { DecalRenderer } from './map/DecalRenderer';
import { drawGraveyard } from './map/GraveyardRenderer';
import { PathRenderer } from './map/PathRenderer';
import { StructureRenderer } from './map/StructureRenderer';
import { TerrainRenderer } from './map/TerrainRenderer';

export class VisualMapRenderer {
  private mapManager: MapManager;
  private worldContainer: Container;
  private mapRoot: Container;
  private mapMask: Graphics;
  private mapContainer: Graphics;
  private graveyardLayer: Graphics;
  private fogContainer: Graphics;
  private campAnimationContainer: Graphics;
  private decalContainer: Graphics;

  // Sub-renderers
  private terrainRenderer: TerrainRenderer;
  private pathRenderer: PathRenderer;
  private campRenderer: CampRenderer;
  private structureRenderer: StructureRenderer;
  private decalRenderer: DecalRenderer;
  private fogRenderer: FogRenderer;
  private onMapRendered: ((mapData: MapData | null) => void) | null = null;

  constructor(
    _app: Application,
    mapManager: MapManager,
    worldContainer: Container,
    /** Star upgrades to show standing in the camp. */
    private readonly getCampLevels: () => CampLevels = () => NO_CAMP_LEVELS
  ) {
    this.mapManager = mapManager;
    this.worldContainer = worldContainer;

    this.mapRoot = new Container();
    this.mapContainer = new Graphics();
    this.mapMask = new Graphics();
    this.graveyardLayer = new Graphics();
    this.mapRoot.addChild(this.mapContainer);
    this.mapRoot.addChild(this.graveyardLayer);
    this.mapRoot.addChild(this.mapMask);
    this.mapRoot.mask = this.mapMask;

    this.fogContainer = new Graphics();
    this.campAnimationContainer = new Graphics();
    this.decalContainer = new Graphics();

    // Initialize sub-renderers
    this.terrainRenderer = new TerrainRenderer(this.mapContainer);
    this.pathRenderer = new PathRenderer(this.mapContainer);
    this.campRenderer = new CampRenderer(this.campAnimationContainer);
    this.structureRenderer = new StructureRenderer(this.mapContainer);
    this.decalRenderer = new DecalRenderer(this.decalContainer);
    this.fogRenderer = new FogRenderer(this.fogContainer);

    this.mapRoot.zIndex = LAYER_INDICES.MAP_BACKGROUND;
    this.campRenderer.view.zIndex = LAYER_INDICES.PATH;
    this.decalContainer.zIndex = LAYER_INDICES.DECAL_ANIMATIONS;
    this.campAnimationContainer.zIndex = LAYER_INDICES.CAMP_ANIMATIONS;
    this.fogContainer.zIndex = LAYER_INDICES.FOG;

    this.worldContainer.addChild(this.mapRoot);
    this.worldContainer.addChild(this.campRenderer.view);
    this.worldContainer.addChild(this.decalContainer);
    this.worldContainer.addChild(this.campAnimationContainer);
    this.worldContainer.addChild(this.fogContainer);
  }

  public renderMap(_mapName: string): void {
    this.mapContainer.clear();
    this.graveyardLayer.clear();
    this.mapMask.clear();
    this.campRenderer.clear();

    const mapData = this.mapManager.getCurrentMap();
    if (!mapData) {
      this.onMapRendered?.(null);
      return;
    }

    // Clip terrain/structures to map bounds so soft blobs don't create jagged edges
    this.mapMask.rect(0, 0, mapData.width, mapData.height).fill(0xffffff);

    this.terrainRenderer.render(mapData);
    this.structureRenderer.renderBackdrop(mapData);
    this.pathRenderer.render(mapData);
    this.renderForegroundElements(mapData);

    this.onMapRendered?.(mapData);
  }

  private renderForegroundElements(mapData: MapData): void {
    // The graveyard stands wherever this map's road starts
    const shiftY = graveyardShiftY(ensurePathGraph(mapData));
    this.graveyardLayer.position.set(GRAVEYARD.X, GRAVEYARD.Y + shiftY);
    this.fogContainer.position.set(GRAVEYARD.X, GRAVEYARD.Y + shiftY);
    drawGraveyard(this.graveyardLayer, mapData.name);
    this.fogRenderer.setMap(mapData.name);
    this.structureRenderer.render(mapData);
    this.decalRenderer.initialize(mapData);

    const graphEnd = mapData.pathGraph
      ? mapData.pathGraph.nodes.find(n => n.id === mapData.pathGraph?.endId)
      : undefined;
    const endpoint = graphEnd
      ? { x: graphEnd.x, y: graphEnd.y }
      : mapData.waypoints[mapData.waypoints.length - 1];
    this.campRenderer.render(endpoint, mapData.name, this.getCampLevels());
  }

  public clear(): void {
    this.mapContainer.clear();
    this.graveyardLayer.clear();
    this.mapMask.clear();
    this.campRenderer.clear();
    this.decalRenderer.clear();
    this.fogRenderer.clear();
  }

  public updateFog(deltaTime: number): void {
    this.fogRenderer.update(deltaTime);
    this.decalRenderer.update(deltaTime);
    this.campRenderer.updateAnimations(deltaTime);
    this.fogRenderer.render();
  }

  public setOnMapRendered(callback: ((mapData: MapData | null) => void) | null): void {
    this.onMapRendered = callback;
  }
}
