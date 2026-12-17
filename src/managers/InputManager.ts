import {
  type Application,
  Container,
  type FederatedPointerEvent,
  Graphics,
  Rectangle,
} from 'pixi.js';
import { GameConfig } from '../config/gameConfig';
import { CAMERA, UI_DIMENSIONS } from '../config/visualConstants';
import type { Camera } from '../utils/Camera';
import type { ScaleManager } from '../utils/ScaleManager';

interface InputCoordinates {
  screen: { x: number; y: number };
  /** World-space coordinates (after letterbox + camera). */
  game: { x: number; y: number };
  /** Design-canvas coordinates (after letterbox, before camera). */
  design: { x: number; y: number };
}

export class InputManager {
  private app: Application;
  private scaleManager: ScaleManager;
  private camera: Camera | null = null;
  private worldParent: Container | null = null;
  private callbacks: {
    onPointerDown: ((coords: InputCoordinates, event: FederatedPointerEvent) => void)[];
    onPointerMove: ((coords: InputCoordinates, event: FederatedPointerEvent) => void)[];
    onPointerUp: ((coords: InputCoordinates, event: FederatedPointerEvent) => void)[];
    onRightClick: ((coords: InputCoordinates, event: FederatedPointerEvent) => void)[];
    onKeyDown: ((key: string, event: KeyboardEvent) => void)[];
    onKeyUp: ((key: string, event: KeyboardEvent) => void)[];
  };
  private debugMode = false;
  private campClickArea: Container | null = null;
  private onCampClickCallback: (() => void) | null = null;
  private pressedKeys: Set<string> = new Set();

  private isPanning = false;
  private panLastDesignX = 0;
  private panLastDesignY = 0;

  /**
   * Touch: a finger press is held back until it lifts, so a tap, a drag and a
   * long-press (cancel, like right-click) can be told apart.
   */
  private touch: {
    id: number;
    startX: number;
    startY: number;
    moved: boolean;
    longPressed: boolean;
    timer: ReturnType<typeof setTimeout> | null;
  } | null = null;
  private touchPanAllowed: () => boolean = () => false;
  /** Fingers on the screen, in design pixels, for two-finger pinch zoom. */
  private touchPoints = new Map<number, { x: number; y: number }>();
  private pinch: { startDist: number; startZoom: number; midX: number; midY: number } | null = null;

  constructor(app: Application, scaleManager: ScaleManager) {
    this.app = app;
    this.scaleManager = scaleManager;
    this.callbacks = {
      onPointerDown: [],
      onPointerMove: [],
      onPointerUp: [],
      onRightClick: [],
      onKeyDown: [],
      onKeyUp: [],
    };

    this.setupEventListeners();
    this.setupKeyboardListeners();
    this.setupWheelListener();
  }

  public setCamera(camera: Camera): void {
    this.camera = camera;
  }

  public setWorldParent(container: Container): void {
    this.worldParent = container;
  }

  public isCameraPanning(): boolean {
    return this.isPanning;
  }

  /** Continuous arrow-key pan; call each frame with unscaled delta ms. */
  public updateCamera(deltaMs: number): void {
    if (!this.camera) {
      return;
    }

    let dx = 0;
    let dy = 0;
    if (this.pressedKeys.has('ArrowLeft')) dx += 1;
    if (this.pressedKeys.has('ArrowRight')) dx -= 1;
    if (this.pressedKeys.has('ArrowUp')) dy += 1;
    if (this.pressedKeys.has('ArrowDown')) dy -= 1;

    if (dx === 0 && dy === 0) {
      return;
    }

    const speed = CAMERA.PAN_SPEED * (deltaMs / 1000);
    const len = Math.hypot(dx, dy) || 1;
    this.camera.pan((dx / len) * speed, (dy / len) * speed);
  }

  private setupEventListeners(): void {
    this.app.stage.eventMode = 'static';
    // Hit area is in the stage's own (design) coordinates, not window pixels:
    // app.screen would clip the shop and bottom bar on windows smaller than the design size.
    this.app.stage.hitArea = new Rectangle(0, 0, GameConfig.SCREEN_WIDTH, GameConfig.SCREEN_HEIGHT);

    this.app.stage.on('pointerdown', (event: FederatedPointerEvent) => {
      if (event.button === 1) {
        this.beginPan(event);
        return;
      }
      if (event.pointerType === 'touch') {
        this.trackTouchPoint(event);
        if (this.touchPoints.size >= 2) {
          this.beginPinch();
          return;
        }
        this.beginTouch(event);
        return;
      }

      const coords = this.getCoordinates(event);
      this.callbacks.onPointerDown.forEach(callback => {
        callback(coords, event);
      });
    });

    this.app.stage.on('pointermove', (event: FederatedPointerEvent) => {
      if (event.pointerType === 'touch' && this.touchPoints.has(event.pointerId)) {
        this.trackTouchPoint(event);
        if (this.pinch) {
          this.updatePinch();
          return;
        }
      }
      if (this.isPanning) {
        this.updatePan(event);
        return;
      }
      if (event.pointerType === 'touch' && !this.moveTouch(event)) {
        return;
      }

      const coords = this.getCoordinates(event);
      this.callbacks.onPointerMove.forEach(callback => {
        callback(coords, event);
      });
    });

    this.app.stage.on('pointerup', (event: FederatedPointerEvent) => {
      if (event.pointerType === 'touch') {
        this.touchPoints.delete(event.pointerId);
        if (this.pinch) {
          // The finger left behind after a pinch never counts as a tap
          if (this.touchPoints.size < 2) {
            this.pinch = null;
          }
          return;
        }
        this.endTouch(event);
        return;
      }
      if (this.isPanning && event.button === 1) {
        this.endPan();
        return;
      }

      const coords = this.getCoordinates(event);
      this.callbacks.onPointerUp.forEach(callback => {
        callback(coords, event);
      });
    });

    this.app.stage.on('pointerupoutside', (event: FederatedPointerEvent) => {
      this.touchPoints.delete(event.pointerId);
      if (this.touchPoints.size < 2) {
        this.pinch = null;
      }
      this.clearTouch();
      if (this.isPanning) {
        this.endPan();
      }
    });

    this.app.stage.on('rightdown', (event: FederatedPointerEvent) => {
      const coords = this.getCoordinates(event);
      this.callbacks.onRightClick.forEach(callback => {
        callback(coords, event);
      });
    });

    this.app.canvas.addEventListener('contextmenu', e => {
      e.preventDefault();
    });
  }

  private setupWheelListener(): void {
    this.app.canvas.addEventListener(
      'wheel',
      (event: WheelEvent) => {
        if (!this.camera) {
          return;
        }

        const rect = this.app.canvas.getBoundingClientRect();
        const design = this.scaleManager.screenToGame(
          event.clientX - rect.left,
          event.clientY - rect.top
        );
        if (!this.isInPlayAreaDesign(design.x, design.y)) {
          return;
        }

        event.preventDefault();
        this.camera.zoomAt(event.deltaY, design.x, design.y);
      },
      { passive: false }
    );
  }

  /** Lets one-finger drags pan the map when nothing is being placed or aimed. */
  public setTouchPanAllowed(allowed: () => boolean): void {
    this.touchPanAllowed = allowed;
  }

  private beginTouch(event: FederatedPointerEvent): void {
    this.clearTouch();
    const design = this.scaleManager.screenToGame(event.global.x, event.global.y);
    const touch = {
      id: event.pointerId,
      startX: design.x,
      startY: design.y,
      moved: false,
      longPressed: false,
      timer: null as ReturnType<typeof setTimeout> | null,
    };
    const coords = this.getCoordinates(event);
    touch.timer = setTimeout(() => {
      touch.timer = null;
      if (this.touch === touch && !touch.moved) {
        touch.longPressed = true;
        this.callbacks.onRightClick.forEach(callback => {
          callback(coords, event);
        });
      }
    }, InputManager.LONG_PRESS_MS);
    this.touch = touch;
  }

  /** Returns true when the move should reach the normal pointer-move handlers. */
  private moveTouch(event: FederatedPointerEvent): boolean {
    const touch = this.touch;
    if (!touch || touch.id !== event.pointerId || touch.longPressed) {
      return !touch;
    }
    const design = this.scaleManager.screenToGame(event.global.x, event.global.y);
    if (
      !touch.moved &&
      Math.hypot(design.x - touch.startX, design.y - touch.startY) > InputManager.TAP_SLOP
    ) {
      touch.moved = true;
      if (touch.timer) {
        clearTimeout(touch.timer);
        touch.timer = null;
      }
      if (
        this.touchPanAllowed() &&
        this.camera &&
        this.isInPlayAreaDesign(touch.startX, touch.startY)
      ) {
        this.isPanning = true;
        this.panLastDesignX = design.x;
        this.panLastDesignY = design.y;
        return false;
      }
    }
    // Dragging while placing or aiming moves the preview under the finger
    return true;
  }

  private endTouch(event: FederatedPointerEvent): void {
    const touch = this.touch;
    const wasPanning = this.isPanning;
    this.clearTouch();
    this.endPan();
    // A drag leaves the preview where the finger lifted; only a still tap acts
    if (!touch || touch.id !== event.pointerId || touch.longPressed || wasPanning || touch.moved) {
      return;
    }
    // A tap reaches the game as a primary press
    const coords = this.getCoordinates(event);
    this.callbacks.onPointerDown.forEach(callback => {
      callback(coords, event);
    });
  }

  private trackTouchPoint(event: FederatedPointerEvent): void {
    const design = this.scaleManager.screenToGame(event.global.x, event.global.y);
    this.touchPoints.set(event.pointerId, { x: design.x, y: design.y });
  }

  /** Two fingers on the map: zoom by their spread, pan by their midpoint. */
  private beginPinch(): void {
    const pair = this.pinchPair();
    this.clearTouch();
    this.endPan();
    if (!this.camera || !pair || !this.isInPlayAreaDesign(pair.midX, pair.midY)) {
      // Still swallow the gesture so neither finger builds or cancels anything
      this.pinch = { startDist: 0, startZoom: 1, midX: 0, midY: 0 };
      return;
    }
    this.pinch = {
      startDist: Math.max(1, pair.dist),
      startZoom: this.camera.getZoom(),
      midX: pair.midX,
      midY: pair.midY,
    };
  }

  private updatePinch(): void {
    const pinch = this.pinch;
    const pair = this.pinchPair();
    if (!pinch || !pair || !this.camera || pinch.startDist === 0) {
      return;
    }
    this.camera.pan(pair.midX - pinch.midX, pair.midY - pinch.midY);
    pinch.midX = pair.midX;
    pinch.midY = pair.midY;
    this.camera.setZoom(pinch.startZoom * (pair.dist / pinch.startDist), pair.midX, pair.midY);
  }

  private pinchPair(): { dist: number; midX: number; midY: number } | null {
    const [a, b] = [...this.touchPoints.values()];
    if (!a || !b) {
      return null;
    }
    return {
      dist: Math.hypot(b.x - a.x, b.y - a.y),
      midX: (a.x + b.x) / 2,
      midY: (a.y + b.y) / 2,
    };
  }

  private clearTouch(): void {
    if (this.touch?.timer) {
      clearTimeout(this.touch.timer);
    }
    this.touch = null;
  }

  private static readonly LONG_PRESS_MS = 550;
  /** Design pixels a finger may wander and still count as a tap. */
  private static readonly TAP_SLOP = 14;

  private beginPan(event: FederatedPointerEvent): void {
    if (!this.camera) {
      return;
    }

    const design = this.scaleManager.screenToGame(event.global.x, event.global.y);
    if (!this.isInPlayAreaDesign(design.x, design.y)) {
      return;
    }

    this.isPanning = true;
    this.panLastDesignX = design.x;
    this.panLastDesignY = design.y;
    event.stopPropagation();
  }

  private updatePan(event: FederatedPointerEvent): void {
    if (!this.camera) {
      return;
    }

    const design = this.scaleManager.screenToGame(event.global.x, event.global.y);
    const dx = design.x - this.panLastDesignX;
    const dy = design.y - this.panLastDesignY;
    if (dx !== 0 || dy !== 0) {
      this.camera.pan(dx, dy);
      this.panLastDesignX = design.x;
      this.panLastDesignY = design.y;
    }
  }

  private endPan(): void {
    this.isPanning = false;
  }

  private setupKeyboardListeners(): void {
    window.addEventListener('keydown', (event: KeyboardEvent) => {
      if (this.shouldPreventDefault(event.key)) {
        event.preventDefault();
      }

      // Track physical keys (event.code): Shift changes event.key ('1' vs '!'),
      // so a key released after Shift would otherwise stay "held" forever.
      if (event.repeat || this.pressedKeys.has(event.code)) {
        return;
      }
      this.pressedKeys.add(event.code);

      if (event.key === 'Home' && this.camera) {
        this.camera.reset();
      }

      this.callbacks.onKeyDown.forEach(callback => {
        callback(event.key, event);
      });
    });

    window.addEventListener('keyup', (event: KeyboardEvent) => {
      this.pressedKeys.delete(event.code);

      this.callbacks.onKeyUp.forEach(callback => {
        callback(event.key, event);
      });
    });

    // Keyups are lost while the window is unfocused: forget held keys so the camera stops panning
    const releaseAll = (): void => this.pressedKeys.clear();
    window.addEventListener('blur', releaseAll);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) releaseAll();
    });
  }

  private shouldPreventDefault(key: string): boolean {
    const preventKeys = [
      ' ',
      'Tab',
      'Escape',
      'ArrowLeft',
      'ArrowRight',
      'ArrowUp',
      'ArrowDown',
      'Home',
    ];
    return preventKeys.includes(key);
  }

  private getCoordinates(event: FederatedPointerEvent): InputCoordinates {
    const screenX = event.global.x;
    const screenY = event.global.y;
    const design = this.scaleManager.screenToGame(screenX, screenY);
    const game = this.camera
      ? this.camera.designToWorld(design.x, design.y)
      : { x: design.x, y: design.y };

    return {
      screen: { x: screenX, y: screenY },
      design,
      game,
    };
  }

  public onPointerDown(
    callback: (coords: InputCoordinates, event: FederatedPointerEvent) => void
  ): void {
    this.callbacks.onPointerDown.push(callback);
  }

  public onPointerMove(
    callback: (coords: InputCoordinates, event: FederatedPointerEvent) => void
  ): void {
    this.callbacks.onPointerMove.push(callback);
  }

  public onPointerUp(
    callback: (coords: InputCoordinates, event: FederatedPointerEvent) => void
  ): void {
    this.callbacks.onPointerUp.push(callback);
  }

  public onRightClick(
    callback: (coords: InputCoordinates, event: FederatedPointerEvent) => void
  ): void {
    this.callbacks.onRightClick.push(callback);
  }

  public onKeyDown(callback: (key: string, event: KeyboardEvent) => void): void {
    this.callbacks.onKeyDown.push(callback);
  }

  public onKeyUp(callback: (key: string, event: KeyboardEvent) => void): void {
    this.callbacks.onKeyUp.push(callback);
  }

  public isKeyPressed(key: string): boolean {
    return this.pressedKeys.has(key);
  }

  public isInGameArea(coords: InputCoordinates): boolean {
    return this.isInPlayAreaDesign(coords.design.x, coords.design.y);
  }

  /** True when the pointer is over the visible map, not the shop, info panel or bottom bar. */
  public isOverMapView(coords: InputCoordinates): boolean {
    const { x, y } = coords.design;
    return (
      x >= 0 &&
      x <= UI_DIMENSIONS.PLAY_AREA_WIDTH &&
      y >= 0 &&
      y < GameConfig.SCREEN_HEIGHT - GameConfig.UI_BOTTOM_BAR_HEIGHT
    );
  }

  private isInPlayAreaDesign(x: number, y: number): boolean {
    return x >= 0 && x <= UI_DIMENSIONS.PLAY_AREA_WIDTH && y >= 0 && y <= UI_DIMENSIONS.HEIGHT;
  }

  public getGameCoordinates(screenX: number, screenY: number): { x: number; y: number } {
    const design = this.scaleManager.screenToGame(screenX, screenY);
    return this.camera ? this.camera.designToWorld(design.x, design.y) : design;
  }

  public setDebugMode(enabled: boolean): void {
    this.debugMode = enabled;
  }

  public isDebugMode(): boolean {
    return this.debugMode;
  }

  public getDebugInfo(): string {
    return this.scaleManager.getDebugInfo();
  }

  public setCampClickCallback(callback: () => void): void {
    this.onCampClickCallback = callback;
  }

  public createCampClickArea(campX: number, campY: number): void {
    if (this.campClickArea) {
      this.campClickArea.parent?.removeChild(this.campClickArea);
      this.campClickArea.destroy();
    }

    this.campClickArea = new Container();
    this.campClickArea.eventMode = 'static';
    this.campClickArea.cursor = 'pointer';
    this.campClickArea.zIndex = CAMERA.CAMP_HIT_Z_INDEX;

    const hitbox = new Graphics();
    hitbox.rect(campX - 65, campY - 60, 130, 110).fill({ color: 0x000000, alpha: 0.001 });
    hitbox.eventMode = 'static';
    this.campClickArea.addChild(hitbox);

    const hoverBorder = new Graphics();
    hoverBorder.visible = false;
    this.campClickArea.addChild(hoverBorder);

    this.campClickArea.on('pointerover', () => {
      hoverBorder.clear();
      hoverBorder.rect(campX - 65, campY - 60, 130, 110).stroke({ width: 3, color: 0xffcc00 });
      hoverBorder.visible = true;
    });

    this.campClickArea.on('pointerout', () => {
      hoverBorder.visible = false;
    });

    this.campClickArea.on('pointerdown', event => {
      event.stopPropagation();
      event.preventDefault();
      if (this.onCampClickCallback) {
        this.onCampClickCallback();
      }
    });

    const parent = this.worldParent ?? this.app.stage;
    parent.addChild(this.campClickArea);
  }

  public clearCampClickArea(): void {
    if (this.campClickArea) {
      this.campClickArea.parent?.removeChild(this.campClickArea);
      this.campClickArea.destroy();
      this.campClickArea = null;
    }
  }
}
