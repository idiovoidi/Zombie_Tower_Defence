import { Container, type FederatedPointerEvent, Graphics } from 'pixi.js';
import type { TransformComponent } from '../components/TransformComponent';
import { floodlightStats } from '../config/floodlight';
import { GameConfig } from '../config/gameConfig';
import { UI_COLORS } from '../config/uiTheme';
import type { Tower } from '../objects/Tower';
import { TowerFactory } from '../objects/TowerFactory';
import { towerPortrait } from '../renderers/towers/TowerRenderer';
import type { MapManager } from './MapManager';
import type { TowerManager } from './TowerManager';

export class TowerPlacementManager {
  private container: Container;
  private towerManager: TowerManager;
  private mapManager: MapManager;
  private placedTowers: Tower[] = [];
  private ghostTower: Container | null = null;
  private ghostRing: Graphics | null = null;
  private selectedTowerType: string | null = null;
  private isPlacementMode = false;
  private selectedTower: Tower | null = null;
  private onTowerPlacedCallback: ((tower: Tower) => void) | null = null;
  private onTowerSelectedCallback: ((tower: Tower | null) => void) | null = null;
  private canAffordTower = true;
  private towersDirty = false; // Track when tower array changes
  private effectContainer: Container | null = null;

  constructor(
    container: Container,
    towerManager: TowerManager,
    mapManager: MapManager,
    effectContainer?: Container
  ) {
    this.container = container;
    this.towerManager = towerManager;
    this.mapManager = mapManager;
    this.effectContainer = effectContainer || null;
  }

  // Start placement mode with selected tower type
  public startPlacement(towerType: string): void {
    if (this.towerManager.getBuildBlock(towerType)) {
      return;
    }
    this.selectedTowerType = towerType;
    this.isPlacementMode = true;
    this.createGhostTower(towerType);
  }

  // Cancel placement mode
  public cancelPlacement(): void {
    this.isPlacementMode = false;
    this.selectedTowerType = null;
    if (this.ghostTower) {
      this.container.removeChild(this.ghostTower);
      this.ghostTower.destroy({ children: true });
      this.ghostTower = null;
      this.ghostRing = null;
    }
  }

  /** The tower itself, see-through, with its reach around it. */
  private createGhostTower(towerType: string): void {
    this.ghostTower?.destroy({ children: true });
    const ghost = new Container();
    ghost.eventMode = 'none';
    // Off the map until the pointer says where it goes
    ghost.position.set(-2000, -2000);

    const range = this.towerManager.getTowerStats(towerType)?.range ?? 0;
    this.ghostRing = new Graphics();
    this.ghostRing
      .circle(0, 0, range)
      .fill({ color: 0xffffff, alpha: 0.1 })
      .stroke({ width: 2, color: 0xffffff, alpha: 0.75 });
    if (towerType === GameConfig.TOWER_TYPES.FLOODLIGHT) {
      // The inner ring: towers in here fire faster
      this.ghostRing
        .circle(0, 0, floodlightStats(1, null).aura)
        .fill({ color: 0xffffff, alpha: 0.1 })
        .stroke({ width: 2, color: 0xffffff, alpha: 0.75 });
    }
    this.ghostRing.tint = UI_COLORS.RANGE;
    ghost.addChild(this.ghostRing);

    const tower = towerPortrait(towerType, 1, 58);
    tower.alpha = 0.8;
    ghost.addChild(tower);

    this.ghostTower = ghost;
    this.container.addChild(ghost);
  }

  // Update ghost tower position
  public updateGhostPosition(x: number, y: number): void {
    if (this.ghostTower && this.isPlacementMode) {
      this.ghostTower.position.set(x, y);
      const canPlace = this.isValidPlacement(x, y) && this.canAffordTower;
      this.ghostTower.tint = canPlace ? 0xffffff : 0xff6a55;
      if (this.ghostRing) {
        this.ghostRing.tint = canPlace ? UI_COLORS.RANGE : UI_COLORS.ALERT;
      }
    }
  }

  // Set whether the player can afford the current tower
  public setCanAfford(canAfford: boolean): void {
    this.canAffordTower = canAfford;
  }

  // Check if placement position is valid
  private isValidPlacement(x: number, y: number): boolean {
    // Check if position is on any path segment (should not be)
    const segments = this.mapManager.getPathSegments();
    for (const seg of segments) {
      const dist = this.distanceToSegment(x, y, seg.a.x, seg.a.y, seg.b.x, seg.b.y);
      if (dist < 50) {
        return false;
      }
    }

    // Check if too close to other towers
    for (const tower of this.placedTowers) {
      const transform = tower.getComponent<TransformComponent>('Transform');
      if (transform) {
        const pos = transform.position;
        const distance = Math.sqrt((x - pos.x) ** 2 + (y - pos.y) ** 2);
        if (distance < 60) {
          return false;
        } // Too close to another tower
      }
    }

    // Check if within map bounds (inset so towers aren't on the edge)
    const map = this.mapManager.getCurrentMap();
    const mapWidth = map?.width ?? 1024;
    const mapHeight = map?.height ?? 768;
    const margin = 50;
    if (x < margin || x > mapWidth - margin || y < margin || y > mapHeight - margin) {
      return false;
    }

    return true;
  }

  // Calculate distance from point to line segment
  private distanceToSegment(
    px: number,
    py: number,
    x1: number,
    y1: number,
    x2: number,
    y2: number
  ): number {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lengthSquared = dx * dx + dy * dy;

    if (lengthSquared === 0) {
      return Math.sqrt((px - x1) * (px - x1) + (py - y1) * (py - y1));
    }

    let t = ((px - x1) * dx + (py - y1) * dy) / lengthSquared;
    t = Math.max(0, Math.min(1, t));

    const projX = x1 + t * dx;
    const projY = y1 + t * dy;

    return Math.sqrt((px - projX) * (px - projX) + (py - projY) * (py - projY));
  }

  // Place tower at position
  public placeTower(x: number, y: number): Tower | null {
    if (!this.isPlacementMode || !this.selectedTowerType) {
      return null;
    }
    if (!this.isValidPlacement(x, y) || this.towerManager.getBuildBlock(this.selectedTowerType)) {
      return null;
    }

    const price = this.towerManager.getTowerCost(this.selectedTowerType);
    const tower = TowerFactory.createTower(this.selectedTowerType, x, y);
    if (tower) {
      tower.setPricePaid(price);
      if (this.effectContainer) {
        tower.setEffectContainer(this.effectContainer);
      }
      this.placedTowers.push(tower);
      this.towersDirty = true; // Mark towers as changed
      this.container.addChild(tower);

      // Make tower interactive for selection
      this.setupTowerInteraction(tower);

      if (this.onTowerPlacedCallback) {
        this.onTowerPlacedCallback(tower);
      }

      this.cancelPlacement();
      return tower;
    }

    return null;
  }

  // Set up tower interaction (separated for reusability)
  private setupTowerInteraction(tower: Tower): void {
    tower.eventMode = 'static';
    tower.cursor = 'pointer';

    // Remove any existing listeners to prevent duplicates
    tower.removeAllListeners('pointerdown');

    tower.on('pointerdown', (event: FederatedPointerEvent) => {
      event.stopPropagation();
      this.selectTower(tower);
    });
  }

  // Select a tower
  public selectTower(tower: Tower | null): void {
    // Deselect previous
    if (this.selectedTower) {
      this.selectedTower.hideSelectionEffect();
      this.selectedTower.hideRange();
    }

    this.selectedTower = tower;

    // Select new
    if (this.selectedTower) {
      this.selectedTower.showSelectionEffect();
      this.selectedTower.showRange(this.container);

      // Ensure tower interaction is set up (in case it was lost)
      this.setupTowerInteraction(this.selectedTower);
    }

    if (this.onTowerSelectedCallback) {
      this.onTowerSelectedCallback(tower);
    }
  }

  // Remove selected tower
  public removeSelectedTower(): boolean {
    if (!this.selectedTower) {
      return false;
    }

    const index = this.placedTowers.indexOf(this.selectedTower);
    if (index > -1) {
      this.container.removeChild(this.selectedTower);
      this.selectedTower.hideRange();
      this.selectedTower.destroy();
      this.placedTowers.splice(index, 1);
      this.towersDirty = true; // Mark towers as changed
      this.selectedTower = null;

      if (this.onTowerSelectedCallback) {
        this.onTowerSelectedCallback(null);
      }

      return true;
    }

    return false;
  }

  /**
   * Refresh selection / range visuals after an external upgrade (e.g. EconomyState.upgradeTower).
   */
  public refreshSelectedTowerVisuals(): void {
    if (!this.selectedTower) {
      return;
    }

    this.setupTowerInteraction(this.selectedTower);
    this.selectedTower.hideSelectionEffect();
    this.selectedTower.showSelectionEffect();
    this.selectedTower.hideRange();
    this.selectedTower.showRange(this.container);
  }

  // Getters
  public isInPlacementMode(): boolean {
    return this.isPlacementMode;
  }

  public getSelectedTower(): Tower | null {
    return this.selectedTower;
  }

  public countPlaced(type: string): number {
    return this.placedTowers.reduce((n, tower) => n + (tower.getType() === type ? 1 : 0), 0);
  }

  public getPlacedTowers(): Tower[] {
    return this.placedTowers;
  }

  // Check if towers array has changed since last check
  public areTowersDirty(): boolean {
    return this.towersDirty;
  }

  // Reset dirty flag after consuming the change
  public clearTowersDirty(): void {
    this.towersDirty = false;
  }

  // Callbacks
  public setTowerPlacedCallback(callback: (tower: Tower) => void): void {
    this.onTowerPlacedCallback = callback;
  }

  public setTowerSelectedCallback(callback: (tower: Tower | null) => void): void {
    this.onTowerSelectedCallback = callback;
  }

  // Clear all towers
  public clear(): void {
    // Drop the selection first: the range circle lives in the shared container, not the tower,
    // so it outlived the tower and stayed on screen after game over / level change
    if (this.selectedTower) {
      this.selectTower(null);
    }
    for (const tower of this.placedTowers) {
      this.container.removeChild(tower);
      tower.destroy();
    }
    this.placedTowers = [];
    this.towersDirty = true; // Mark towers as changed
    this.selectedTower = null;
    this.cancelPlacement();
  }
}
