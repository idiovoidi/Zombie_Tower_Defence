import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InputManager } from '../src/managers/InputManager';

vi.mock('pixi.js', () => {
  class Shape {}
  return { Rectangle: Shape, Container: Shape, Graphics: Shape, Text: Shape };
});

type Handler = (event: unknown) => void;

function fakeStage() {
  const handlers = new Map<string, Handler[]>();
  return {
    on(type: string, fn: Handler) {
      handlers.set(type, [...(handlers.get(type) ?? []), fn]);
    },
    emit(type: string, event: unknown) {
      for (const fn of handlers.get(type) ?? []) {
        fn(event);
      }
    },
  };
}

function makeInput() {
  const stage = fakeStage();
  const app = {
    stage,
    canvas: { addEventListener: vi.fn(), getBoundingClientRect: () => ({ left: 0, top: 0 }) },
  };
  const scale = { screenToGame: (x: number, y: number) => ({ x, y }) };
  const input = new InputManager(app as never, scale as never);
  const downs: number[] = [];
  const rights: number[] = [];
  input.onPointerDown(c => downs.push(c.game.x));
  input.onRightClick(() => rights.push(1));
  const fire = (type: string, x: number, y = 100) =>
    stage.emit(type, {
      pointerType: 'touch',
      pointerId: 7,
      button: 0,
      global: { x, y },
      stopPropagation: () => undefined,
    });
  return { input, downs, rights, fire };
}

describe('touch input', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('window', { addEventListener: vi.fn() });
    vi.stubGlobal('document', { addEventListener: vi.fn() });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('a quick tap reaches the game when the finger lifts', () => {
    const t = makeInput();
    t.fire('pointerdown', 100);
    expect(t.downs).toEqual([]);
    t.fire('pointerup', 102);
    expect(t.downs).toEqual([102]);
  });

  it('a long press acts like right-click and is not a tap', () => {
    const t = makeInput();
    t.fire('pointerdown', 100);
    vi.advanceTimersByTime(600);
    t.fire('pointerup', 100);
    expect(t.rights).toEqual([1]);
    expect(t.downs).toEqual([]);
  });

  it('a drag is not a tap', () => {
    const t = makeInput();
    t.fire('pointerdown', 100);
    t.fire('pointermove', 160);
    t.fire('pointerup', 160);
    vi.advanceTimersByTime(600);
    expect(t.downs).toEqual([]);
    expect(t.rights).toEqual([]);
  });

  it('two fingers pinch-zoom the map around their midpoint and never tap', () => {
    const t = makeInput();
    let zoom = 1;
    const zooms: Array<[number, number, number]> = [];
    const pans: Array<[number, number]> = [];
    t.input.setCamera({
      getZoom: () => zoom,
      setZoom: (z: number, ax: number, ay: number) => {
        zoom = z;
        zooms.push([z, ax, ay]);
      },
      pan: (dx: number, dy: number) => pans.push([dx, dy]),
      designToWorld: (x: number, y: number) => ({ x, y }),
    } as never);
    const finger = (type: string, id: number, x: number) =>
      t.input['app'].stage.emit(type, {
        pointerType: 'touch',
        pointerId: id,
        button: 0,
        global: { x, y: 200 },
        stopPropagation: () => undefined,
      });
    finger('pointerdown', 1, 300);
    finger('pointerdown', 2, 400);
    finger('pointermove', 2, 500);
    expect(zooms[zooms.length - 1]?.[0]).toBeCloseTo(2);
    expect(zooms[zooms.length - 1]?.[1]).toBeCloseTo(400);
    expect(pans[pans.length - 1]).toEqual([50, 0]);
    finger('pointerup', 2, 500);
    finger('pointerup', 1, 300);
    vi.advanceTimersByTime(600);
    expect(t.downs).toEqual([]);
    expect(t.rights).toEqual([]);
  });

  it('a single tap still works after a pinch ends', () => {
    const t = makeInput();
    t.input.setCamera({
      getZoom: () => 1,
      setZoom: vi.fn(),
      pan: vi.fn(),
      designToWorld: (x: number, y: number) => ({ x, y }),
    } as never);
    const finger = (type: string, id: number, x: number) =>
      t.input['app'].stage.emit(type, {
        pointerType: 'touch',
        pointerId: id,
        button: 0,
        global: { x, y: 200 },
        stopPropagation: () => undefined,
      });
    finger('pointerdown', 1, 300);
    finger('pointerdown', 2, 400);
    finger('pointerup', 1, 300);
    finger('pointerup', 2, 400);
    finger('pointerdown', 3, 250);
    finger('pointerup', 3, 251);
    expect(t.downs).toEqual([251]);
  });
});
