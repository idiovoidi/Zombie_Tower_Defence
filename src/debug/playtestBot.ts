/**
 * Playtest bot: plays the campaign in a real browser by clicking the canvas and pressing keys,
 * the same way a person does, and keeps a report of errors, stuck states and frame times.
 *
 * Load the game with `?dev=1&bot=1` (dev builds: `?bot=1`). Options:
 *   botlevels=level1,level2   only these levels (default: every campaign level, in order)
 *   botwaves=15               stop a level after this many waves (default: endless levels only)
 *   botspeed=4                game speed key to hold (1-4, default 4 = fastest)
 *   botplay=simple            the old builder (cycles tower types); default is the good-player
 *                             builder, which buys by damage per dollar like the balance sim
 *
 * The report is written to a visually hidden <div id="ztd-bot-report"> (read it from the
 * accessibility tree or `window.ztdBot.report()`). Screenshots of interesting moments are kept
 * in memory and shown one at a time at the end; press F9 to step through them.
 */
import type { Application, Container } from 'pixi.js';
import { GameConfig } from '../config/gameConfig';
import { calculateTowerRange } from '../config/towerConstants';
import { getSpecialties, SPECIALTY_LEVEL } from '../config/towerSpecialties';
import type { UIContext } from '../core/UISetup';
import type { GameManager } from '../managers/GameManager';
import type { TimeControlManager } from '../managers/TimeControlManager';
import type { Tower } from '../objects/Tower';
import {
  distToSegment,
  effectiveDps,
  type Point,
  pathCoverage,
  pickSpecialty,
  statsAt,
  type WeightedSegment,
} from './buildValue';

/** Click spots (px from the tower's centre) tried in turn when selecting a tower. */
const SELECT_OFFSETS: ReadonlyArray<readonly [number, number]> = [
  [0, 0],
  [0, 12],
  [-12, 4],
  [12, 4],
  [0, -10],
];

export interface PlaytestBotContext {
  app: Application;
  gameManager: GameManager;
  ui: UIContext;
  timeControlManager: TimeControlManager;
}

interface LevelResult {
  id: string;
  name: string;
  outcome: 'WON' | 'LOST' | 'STOPPED' | 'STUCK' | 'ERROR';
  wave: number;
  totalWaves: number | null;
  livesLeft: number;
  towers: number;
  maxZombies: number;
  avgFrameMs: number;
  p95FrameMs: number;
  worstFrameMs: number;
  seconds: number;
  repairs: number;
  note: string;
}

interface Snap {
  label: string;
  dataUrl: string;
}

type SmartOption =
  | { kind: 'build'; type: string; spot: Point; cost: number; value: number }
  | { kind: 'upgrade'; tower: Tower; path: string | undefined; cost: number; value: number };

const STATES = GameConfig.GAME_STATES;
const PLAY_W = 1024;
const MAP_VIEW_H = GameConfig.SCREEN_HEIGHT - GameConfig.UI_BOTTOM_BAR_HEIGHT;

interface Sleeper {
  end: number;
  resolve: () => void;
  done: boolean;
}
let sleepers: Sleeper[] = [];

const wake = (s: Sleeper): void => {
  if (!s.done) {
    s.done = true;
    s.resolve();
  }
};

/**
 * Waits ms. The game ticker also wakes sleepers, because a busy or background tab can hold
 * plain timers back for a long time while frames keep coming, which stalled the bot.
 */
const sleep = (ms: number): Promise<void> =>
  new Promise(resolve => {
    const s: Sleeper = { end: performance.now() + ms, resolve, done: false };
    sleepers.push(s);
    setTimeout(() => wake(s), ms);
  });

/** Called every frame: wakes sleepers whose time is up. */
const wakeSleepers = (): void => {
  if (sleepers.length === 0) {
    return;
  }
  const now = performance.now();
  sleepers = sleepers.filter(s => {
    if (!s.done && now >= s.end) {
      wake(s);
    }
    return !s.done;
  });
};

type TextLike = Container & { text: string };
const isText = (obj: Container): obj is TextLike =>
  typeof (obj as unknown as { text?: unknown }).text === 'string' && !obj.children?.length;

function isShown(obj: Container | null): boolean {
  for (let node = obj; node; node = node.parent) {
    if (!node.visible || node.alpha <= 0.01 || node.destroyed) {
      return false;
    }
  }
  return true;
}

function allTexts(root: Container): TextLike[] {
  const out: TextLike[] = [];
  const walk = (node: Container): void => {
    if (isText(node)) {
      out.push(node);
    }
    for (const child of node.children ?? []) {
      walk(child as Container);
    }
  };
  walk(root);
  return out;
}

export class PlaytestBot {
  private readonly ctx: PlaytestBotContext;
  private readonly params: URLSearchParams;
  private lastSeen = { wave: 0, lives: 0, towers: 0 };
  private lastMix = '';
  private repairs = 0;
  private readonly results: LevelResult[] = [];
  private readonly errors: string[] = [];
  private readonly warnings: string[] = [];
  private readonly snaps: Snap[] = [];
  private readonly snapTaken = new Set<string>();
  private readonly notes: string[] = [];
  private status = 'starting';
  private frameTimes: number[] = [];
  private lastFrame = 0;
  private reportEl: HTMLDivElement;
  private galleryIndex = -1;
  private galleryEl: HTMLDivElement | null = null;
  private placementFailures = 0;
  private actionCount = 0;
  private towerTypeCycle = 0;
  private done = false;
  private deltaCaps = 0;
  private readonly smart: boolean;
  /** What the good-player builder last decided, shown in the report. */
  private lastPlan = '';

  constructor(ctx: PlaytestBotContext) {
    this.ctx = ctx;
    this.params = new URLSearchParams(window.location.search);
    this.smart = this.params.get('botplay') !== 'simple';
    ctx.app.ticker.add(wakeSleepers);
    this.reportEl = document.createElement('div');
    this.reportEl.id = 'ztd-bot-report';
    this.reportEl.setAttribute('role', 'log');
    this.reportEl.setAttribute('aria-label', 'ZTD bot report');
    // Visually hidden, still in the accessibility tree
    Object.assign(this.reportEl.style, {
      position: 'absolute',
      width: '1px',
      height: '1px',
      overflow: 'hidden',
      clip: 'rect(0 0 0 0)',
      whiteSpace: 'pre',
    });
    document.body.appendChild(this.reportEl);
    this.hookErrors();
    this.hookFrames();
    (window as unknown as { ztdBot: unknown }).ztdBot = {
      report: () => this.reportText(),
      results: this.results,
      errors: this.errors,
    };
    window.addEventListener('keydown', e => {
      if (e.key === 'F9' && this.galleryIndex >= 0) {
        this.showGallery(this.galleryIndex + 1);
      }
    });
    setInterval(() => this.render(), 1000);
  }

  // ---------------------------------------------------------------- reporting

  private hookErrors(): void {
    const push = (list: string[], msg: string): void => {
      const line = msg.replace(/\s+/g, ' ').slice(0, 600);
      if (list.length < 60 && !list.includes(line)) {
        list.push(`[${this.where()}] ${line}`);
      }
    };
    window.addEventListener('error', e => {
      const stack = e.error instanceof Error ? (e.error.stack ?? '').split('\n')[1] : '';
      push(this.errors, `uncaught: ${e.message} ${stack ?? ''}`);
    });
    window.addEventListener('unhandledrejection', e => {
      const reason =
        e.reason instanceof Error
          ? `${e.reason.message} ${(e.reason.stack ?? '').split('\n')[1] ?? ''}`
          : String(e.reason);
      push(this.errors, `unhandled rejection: ${reason}`);
    });
    const origError = console.error.bind(console);
    const origWarn = console.warn.bind(console);
    console.error = (...args: unknown[]) => {
      push(this.errors, `console.error: ${args.map(String).join(' ')}`);
      origError(...args);
    };
    console.warn = (...args: unknown[]) => {
      const msg = args.map(String).join(' ');
      if (msg.includes('Delta time capped')) {
        this.deltaCaps++;
      } else {
        push(this.warnings, `console.warn: ${msg}`);
      }
      origWarn(...args);
    };
  }

  private hookFrames(): void {
    const tick = (now: number): void => {
      if (this.lastFrame) {
        this.frameTimes.push(now - this.lastFrame);
        if (this.frameTimes.length > 20000) {
          this.frameTimes.splice(0, 10000);
        }
      }
      this.lastFrame = now;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  private frameStats(): { avg: number; p95: number; worst: number } {
    const t = this.frameTimes.slice(5);
    if (!t.length) {
      return { avg: 0, p95: 0, worst: 0 };
    }
    const sorted = [...t].sort((a, b) => a - b);
    const avg = t.reduce((s, v) => s + v, 0) / t.length;
    return {
      avg: Math.round(avg * 10) / 10,
      p95: Math.round(sorted[Math.floor(sorted.length * 0.95)] * 10) / 10,
      worst: Math.round(sorted[sorted.length - 1]),
    };
  }

  private where(): string {
    const gm = this.ctx.gameManager;
    return `${gm.getCurrentLevel()?.id ?? '-'} w${gm.getWave()} ${gm.getCurrentState()}`;
  }

  private reportText(): string {
    const gm = this.ctx.gameManager;
    const fs = this.frameStats();
    const lines = [
      `BOT ${this.done ? 'DONE' : 'RUNNING'} (${this.smart ? 'good-player' : 'simple'} builder) | ${this.status}`,
      `NOW ${this.where()} money=${gm.getMoney()} lives=${gm.getLives()} towers=${gm.getTowerPlacementManager().getPlacedTowers().length} zombies=${gm.getZombieManager().getZombies().length} frame avg=${fs.avg}ms p95=${fs.p95}ms worst=${fs.worst}ms actions=${this.actionCount} objs=${this.objectCounts()}${this.lastPlan ? ` plan=${this.lastPlan}` : ''}`,
      'RESULTS:',
      ...this.results.map(
        r =>
          `  ${r.id} ${r.name}: ${r.outcome} wave ${r.wave}/${r.totalWaves ?? '∞'} lives=${r.livesLeft} towers=${r.towers} maxZombies=${r.maxZombies} repairs=${r.repairs} frame avg=${r.avgFrameMs} p95=${r.p95FrameMs} worst=${r.worstFrameMs} time=${r.seconds}s ${r.note}`
      ),
      `ERRORS (${this.errors.length}):`,
      ...this.errors.map(e => `  ${e}`),
      `WARNINGS (${this.warnings.length}, plus ${this.deltaCaps} slow-frame delta caps):`,
      ...this.warnings.slice(0, 15).map(w => `  ${w}`),
      `NOTES (${this.notes.length}):`,
      ...this.notes.map(n => `  ${n}`),
      `SNAPS (${this.snaps.length}): ${this.snaps.map((s, i) => `${i + 1}.${s.label}`).join(' ')}`,
      this.galleryIndex >= 0
        ? `GALLERY ${this.galleryIndex + 1}/${this.snaps.length}: ${this.snaps[this.galleryIndex]?.label ?? 'end'}`
        : '',
    ];
    return lines.join('\n');
  }

  private render(): void {
    this.reportEl.textContent = this.reportText();
  }

  /** Display objects on stage, and the three biggest layers, to spot effects that pile up. */
  private objectCounts(): string {
    const count = (c: Container): number =>
      1 + (c.children ?? []).reduce((n, ch) => n + count(ch as Container), 0);
    const layers: { name: string; n: number }[] = [];
    const walk = (c: Container, depth: number): void => {
      for (const ch of c.children as Container[]) {
        if (depth < 2 && ch.children?.length) {
          layers.push({ name: ch.label || ch.constructor.name, n: count(ch) });
          walk(ch, depth + 1);
        }
      }
    };
    walk(this.ctx.app.stage, 0);
    const top = layers
      .sort((a, b) => b.n - a.n)
      .slice(1, 4)
      .map(l => `${l.name}:${l.n}`)
      .join(',');
    // Follow the biggest branch down: name/direct children/all below, to find what piles up
    const big = layers.sort((a, b) => b.n - a.n)[1];
    let node: Container | undefined = big
      ? this.findLayer(this.ctx.app.stage, big.name, big.n, count)
      : undefined;
    const path: string[] = [];
    for (let d = 0; node && d < 5; d++) {
      path.push(`${node.label || node.constructor.name}/${node.children.length}/${count(node)}`);
      if (node.children.length > 200) {
        // Many direct children: say what kinds they are
        const kinds = new Map<string, number>();
        for (const ch of node.children as Container[]) {
          const k = `${ch.label || ch.constructor.name}${ch.visible ? '' : '-hidden'}`;
          kinds.set(k, (kinds.get(k) ?? 0) + 1);
        }
        const most = [...kinds.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
        path.push(`[${most.map(([k, n]) => `${k}x${n}`).join(' ')}]`);
      }
      node = (node.children as Container[]).reduce<Container | undefined>(
        (best, ch) => (!best || count(ch) > count(best) ? ch : best),
        undefined
      );
    }
    return `${count(this.ctx.app.stage)}(${top}) big=${path.join('>')}`;
  }

  private findLayer(
    root: Container,
    name: string,
    n: number,
    count: (c: Container) => number
  ): Container | undefined {
    for (const ch of root.children as Container[]) {
      if ((ch.label || ch.constructor.name) === name && count(ch) === n) {
        return ch;
      }
      const found = ch.children?.length ? this.findLayer(ch, name, n, count) : undefined;
      if (found) {
        return found;
      }
    }
    return undefined;
  }

  private notedOnce = new Set<string>();

  private note(msg: string, once = false): void {
    if (once) {
      if (this.notedOnce.has(msg)) {
        return;
      }
      this.notedOnce.add(msg);
    }
    if (this.notes.length < 80) {
      this.notes.push(`[${this.where()}] ${msg}`);
    }
  }

  private async snap(label: string, once = true): Promise<void> {
    if (once && this.snapTaken.has(label)) {
      return;
    }
    this.snapTaken.add(label);
    if (this.snaps.length >= 24) {
      return;
    }
    try {
      const { app } = this.ctx;
      const canvas = app.renderer.extract.canvas({
        target: app.stage,
        frame: app.screen,
      }) as HTMLCanvasElement;
      this.snaps.push({ label, dataUrl: canvas.toDataURL('image/jpeg', 0.85) });
    } catch (err) {
      this.note(`snap ${label} failed: ${String(err)}`);
    }
  }

  private showGallery(index: number): void {
    this.galleryIndex = index;
    if (!this.galleryEl) {
      this.galleryEl = document.createElement('div');
      Object.assign(this.galleryEl.style, {
        position: 'fixed',
        inset: '0',
        background: '#000',
        zIndex: '9999',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        color: '#ff0',
        font: '16px monospace',
      });
      document.body.appendChild(this.galleryEl);
    }
    const snap = this.snaps[index];
    this.galleryEl.innerHTML = '';
    const caption = document.createElement('div');
    caption.textContent = snap
      ? `${index + 1}/${this.snaps.length}  ${snap.label}  (F9 next)`
      : 'End of snaps';
    this.galleryEl.appendChild(caption);
    if (snap) {
      const img = document.createElement('img');
      img.src = snap.dataUrl;
      img.style.maxWidth = '100%';
      img.style.maxHeight = '95vh';
      this.galleryEl.appendChild(img);
    }
    this.render();
  }

  // ---------------------------------------------------------------- input

  private toClient(globalX: number, globalY: number): { x: number; y: number } {
    const { app } = this.ctx;
    const rect = app.canvas.getBoundingClientRect();
    return {
      x: rect.left + (globalX * rect.width) / app.screen.width,
      y: rect.top + (globalY * rect.height) / app.screen.height,
    };
  }

  private worldToGlobal(x: number, y: number): { x: number; y: number } {
    const design = this.ctx.gameManager.getCamera().worldToDesign(x, y);
    return this.ctx.app.stage.toGlobal(design);
  }

  private worldToDesign(x: number, y: number): { x: number; y: number } {
    return this.ctx.gameManager.getCamera().worldToDesign(x, y);
  }

  private pointer(type: string, client: { x: number; y: number }, button = 0): void {
    const canvas = this.ctx.app.canvas;
    const init: PointerEventInit = {
      clientX: client.x,
      clientY: client.y,
      pointerId: 1,
      pointerType: 'mouse',
      isPrimary: true,
      button,
      buttons: type === 'pointerup' ? 0 : button === 2 ? 2 : 1,
      bubbles: true,
      cancelable: true,
      composed: true,
    };
    canvas.dispatchEvent(new PointerEvent(type, init));
  }

  private async clickGlobal(gx: number, gy: number, button = 0): Promise<void> {
    const client = this.toClient(gx, gy);
    this.pointer('pointermove', client);
    await sleep(30);
    this.pointer('pointerdown', client, button);
    await sleep(40);
    this.pointer('pointerup', client, button);
    this.actionCount++;
    await sleep(60);
  }

  /** What the game's own hit test finds at a global point (for notes when a click misses). */
  private describeHit(gx: number, gy: number): string {
    try {
      const hit = this.ctx.app.renderer.events.rootBoundary.hitTest(gx, gy) as Container | null;
      if (!hit) {
        return 'nothing';
      }
      const texts = allTexts(hit)
        .map(t => t.text)
        .slice(0, 3)
        .join('/');
      const chain: string[] = [];
      for (let n: Container | null = hit; n && chain.length < 4; n = n.parent) {
        chain.push(n.label || n.constructor.name);
      }
      return `${chain.join('<')}${texts ? ` "${texts}"` : ''}`;
    } catch (err) {
      return `hitTest failed: ${String(err)}`;
    }
  }

  private async clickObject(obj: Container): Promise<void> {
    const b = obj.getBounds();
    await this.clickGlobal(b.x + b.width / 2, b.y + b.height / 2);
  }

  /** Visible clickable button whose own label matches. */
  private findButton(match: RegExp, root: Container = this.ctx.app.stage): Container | null {
    for (const text of allTexts(root)) {
      if (!match.test(text.text.trim()) || !isShown(text)) {
        continue;
      }
      for (let node: Container | null = text.parent; node; node = node.parent) {
        if (node.eventMode === 'static' || node.eventMode === 'dynamic') {
          return node;
        }
      }
    }
    return null;
  }

  private async clickButton(match: RegExp, root?: Container): Promise<boolean> {
    const button = this.findButton(match, root);
    if (!button) {
      return false;
    }
    await this.clickObject(button);
    return true;
  }

  /** Buttons that show an icon instead of a word. */
  private async clickLabel(label: string): Promise<boolean> {
    const button = this.ctx.app.stage.getChildByLabel(label, true);
    if (!button || !isShown(button)) {
      return false;
    }
    await this.clickObject(button);
    return true;
  }

  private async key(key: string, code: string, opts: KeyboardEventInit = {}): Promise<void> {
    window.dispatchEvent(new KeyboardEvent('keydown', { key, code, bubbles: true, ...opts }));
    await sleep(40);
    window.dispatchEvent(new KeyboardEvent('keyup', { key, code, bubbles: true, ...opts }));
    this.actionCount++;
    // The game's key handlers run after a dynamic import resolves
    await sleep(250);
  }

  private async waitFor(cond: () => boolean, ms: number): Promise<boolean> {
    const end = performance.now() + ms;
    while (performance.now() < end) {
      if (cond()) {
        return true;
      }
      await sleep(100);
    }
    return cond();
  }

  // ---------------------------------------------------------------- game helpers

  private state(): string {
    return this.ctx.gameManager.getCurrentState();
  }

  private towers(): Tower[] {
    return this.ctx.gameManager.getTowerPlacementManager().getPlacedTowers();
  }

  private inPlay(): boolean {
    const s = this.state();
    return s === STATES.PLAYING || s === STATES.WAVE_COMPLETE;
  }

  /** Candidate tower spots on the current map, best coverage of the path first. */
  private spotCache = new Map<string, { x: number; y: number; score: number }[]>();

  private candidateSpots(): { x: number; y: number; score: number }[] {
    const gm = this.ctx.gameManager;
    const levelId = gm.getCurrentLevel()?.id ?? 'none';
    const cached = this.spotCache.get(levelId);
    if (cached) {
      return cached;
    }
    const mapManager = gm.getMapManager();
    const segments = mapManager.getPathSegments();
    const map = mapManager.getCurrentMap();
    const w = map?.width ?? 1024;
    const h = map?.height ?? 768;
    const pathPoints: { x: number; y: number }[] = [];
    for (const seg of segments) {
      const len = Math.hypot(seg.b.x - seg.a.x, seg.b.y - seg.a.y);
      const steps = Math.max(1, Math.round(len / 25));
      for (let i = 0; i <= steps; i++) {
        pathPoints.push({
          x: seg.a.x + ((seg.b.x - seg.a.x) * i) / steps,
          y: seg.a.y + ((seg.b.y - seg.a.y) * i) / steps,
        });
      }
    }
    const spots: { x: number; y: number; score: number }[] = [];
    for (let x = 60; x <= w - 60; x += 20) {
      for (let y = 60; y <= h - 60; y += 20) {
        let nearest = Number.POSITIVE_INFINITY;
        let cover = 0;
        for (const p of pathPoints) {
          const d = Math.hypot(p.x - x, p.y - y);
          nearest = Math.min(nearest, d);
          if (d < 150) {
            cover++;
          }
        }
        if (nearest >= 58 && nearest <= 130) {
          spots.push({ x, y, score: cover });
        }
      }
    }
    spots.sort((a, b) => b.score - a.score);
    this.spotCache.set(levelId, spots);
    return spots;
  }

  private nextFreeSpot(): { x: number; y: number } | null {
    const towers = this.towers().map(t => ({ x: t.x, y: t.y }));
    for (const spot of this.candidateSpots()) {
      if (towers.some(t => Math.hypot(t.x - spot.x, t.y - spot.y) < 68)) {
        continue;
      }
      const d = this.worldToDesign(spot.x, spot.y);
      if (d.x < 10 || d.x > PLAY_W - 10 || d.y < 10 || d.y > MAP_VIEW_H - 10) {
        continue;
      }
      return spot;
    }
    return null;
  }

  private shopButtons(): Container[] {
    const shop = this.ctx.ui.towerShop;
    const out: Container[] = [];
    const walk = (node: Container): void => {
      if (node !== shop && node.eventMode === 'static' && node.parent) {
        out.push(node);
        return;
      }
      for (const c of node.children ?? []) {
        walk(c as Container);
      }
    };
    walk(shop);
    return out.filter(b => allTexts(b).some(t => /^\$\d+/.test(t.text)));
  }

  /** Clicks the shop button for this tower type, on its name label ("MACHINE GUN", "SNIPER", ...). */
  private async selectInShop(type: string): Promise<boolean> {
    const shop = this.ctx.ui.towerShop;
    const label = type.replace(/([a-z])([A-Z])/g, '$1 $2').toUpperCase();
    for (const button of this.shopButtons()) {
      const name = allTexts(button).find(t => t.text.trim().toUpperCase() === label);
      if (!name) {
        continue;
      }
      const b = name.getBounds();
      const x = b.x + b.width / 2;
      const y = b.y + b.height / 2;
      await this.clickGlobal(x, y);
      if (shop.getSelectedTowerType() === type) {
        return true;
      }
      this.note(
        `shop button for ${type} did not select it; hit ${this.describeHit(x, y)}; shop has ${shop.getSelectedTowerType()}`
      );
      if (shop.getSelectedTowerType()) {
        await this.cancelPlacement();
      }
      return false;
    }
    this.note(`no shop button labelled ${label}`);
    return false;
  }

  private chooseTowerType(): string | null {
    const gm = this.ctx.gameManager;
    const tm = gm.getTowerManager();
    const money = gm.getMoney();
    const order = [
      GameConfig.TOWER_TYPES.MACHINE_GUN,
      GameConfig.TOWER_TYPES.SHOTGUN,
      GameConfig.TOWER_TYPES.SNIPER,
      GameConfig.TOWER_TYPES.FLAME,
      GameConfig.TOWER_TYPES.TESLA,
      GameConfig.TOWER_TYPES.GRENADE,
      GameConfig.TOWER_TYPES.SLUDGE,
      GameConfig.TOWER_TYPES.MACHINE_GUN,
      GameConfig.TOWER_TYPES.TESLA,
    ].filter(t => tm.getTowerTypes().includes(t));
    for (let i = 0; i < order.length; i++) {
      const type = order[(this.towerTypeCycle + i) % order.length];
      if (tm.getTowerCost(type) <= money) {
        return type;
      }
    }
    return null;
  }

  private async buildTower(forced?: { type: string; spot: Point }): Promise<boolean> {
    const type = forced?.type ?? this.chooseTowerType();
    const spot = forced?.spot ?? this.nextFreeSpot();
    if (!type || !spot) {
      return false;
    }
    const before = this.towers().length;
    const selected = await this.selectInShop(type);
    if (!selected) {
      await this.cancelPlacement();
      return false;
    }
    const g = this.worldToGlobal(spot.x, spot.y);
    await this.clickGlobal(g.x, g.y);
    if (this.towers().length > before) {
      this.towerTypeCycle++;
      this.placementFailures = 0;
      const tower = this.towers()[this.towers().length - 1];
      if (Math.hypot(tower.x - spot.x, tower.y - spot.y) > 6) {
        this.note(
          `tower landed at ${Math.round(tower.x)},${Math.round(tower.y)}, clicked ${spot.x},${spot.y}`
        );
      }
      await this.snap('tower placed (build bounce)');
      // Click away from the info panel, then pick an aim for some towers
      // New towers start on the last aim the player picked, so check that each press moves
      // the aim on by one step rather than expecting a fixed starting mode.
      if (type === GameConfig.TOWER_TYPES.SNIPER) {
        const selected = await this.selectTower(tower);
        for (let press = 0; press < 3 && tower.getTargetMode() !== 'strongest'; press++) {
          const before = tower.getTargetMode();
          await this.clickButton(/^AIM:/);
          if (tower.getTargetMode() === before) {
            this.note(`AIM button did not change the sniper's aim (selected=${selected})`);
            break;
          }
        }
      } else if (type === GameConfig.TOWER_TYPES.MACHINE_GUN && this.towerTypeCycle % 2 === 0) {
        await this.selectTower(tower);
        const before = tower.getTargetMode();
        await this.key('t', 'KeyT');
        if (tower.getTargetMode() === before) {
          this.note(`T key left machine gun on ${before}`);
        }
      }
      return true;
    }
    this.placementFailures++;
    if (this.placementFailures <= 3) {
      this.note(
        `placing ${type} at ${spot.x},${spot.y} did nothing; placing=${this.ctx.gameManager.getTowerPlacementManager().isInPlacementMode()} hit ${this.describeHit(g.x, g.y)}`
      );
    }
    // Drop the spot so we don't retry it
    for (const spots of [this.candidateSpots(), this.smartSpots()]) {
      const idx = spots.findIndex(s => s.x === spot.x && s.y === spot.y);
      if (idx >= 0) {
        spots.splice(idx, 1);
      }
    }
    await this.cancelPlacement();
    if (this.placementFailures === 5) {
      this.note(`5 placement clicks in a row placed nothing (last ${spot.x},${spot.y} ${type})`);
    }
    return false;
  }

  /** Right-click cancels a placement, like a player would. */
  private async cancelPlacement(): Promise<void> {
    const pm = this.ctx.gameManager.getTowerPlacementManager();
    if (!pm.isInPlacementMode()) {
      return;
    }
    const seg = this.ctx.gameManager.getMapManager().getPathSegments()[0];
    const g = seg
      ? this.worldToGlobal((seg.a.x + seg.b.x) / 2, (seg.a.y + seg.b.y) / 2)
      : this.ctx.app.stage.toGlobal({ x: 500, y: 300 });
    await this.clickGlobal(g.x, g.y, 2);
    if (pm.isInPlacementMode()) {
      this.note('right-click did not cancel tower placement');
      await this.key('Escape', 'Escape');
    }
  }

  private async selectTower(tower: Tower): Promise<boolean> {
    const pm = this.ctx.gameManager.getTowerPlacementManager();
    if (tower.destroyed) {
      return false; // the level ended while the bot was deciding
    }
    if (pm.getSelectedTower() === tower) {
      return true;
    }
    // Close the open tower panel first, like a player would: it can sit over the next tower
    await this.deselect();
    const g = this.worldToGlobal(tower.x, tower.y);
    // A neighbour's aim tag or sprite can sit over the centre, so try a few spots on the tower
    // like a player would before calling it a miss
    for (const [dx, dy] of SELECT_OFFSETS) {
      await this.clickGlobal(g.x + dx, g.y + dy);
      if (pm.getSelectedTower() === tower) {
        return true;
      }
      if (pm.getSelectedTower()) {
        await this.deselect();
      }
    }
    this.note(`clicking a ${tower.getType()} did not select it; hit ${this.describeHit(g.x, g.y)}`);
    return false;
  }

  private async deselect(): Promise<void> {
    const pm = this.ctx.gameManager.getTowerPlacementManager();
    if (!pm.getSelectedTower()) {
      return;
    }
    // Escape clears the selection (it only pauses when nothing is selected)
    const pausedBefore = this.ctx.timeControlManager.getState().isPaused;
    await this.key('Escape', 'Escape');
    if (!pausedBefore && this.ctx.timeControlManager.getState().isPaused) {
      this.note('BUG: Escape paused the game while a tower was selected');
      await this.key('p', 'KeyP');
    }
    if (!pm.getSelectedTower()) {
      this.note('Escape deselect ok', true);
      return;
    }
    this.note('Escape did not clear the tower selection');
    const seg = this.ctx.gameManager.getMapManager().getPathSegments()[0];
    if (seg) {
      const g = this.worldToGlobal((seg.a.x + seg.b.x) / 2, (seg.a.y + seg.b.y) / 2);
      await this.clickGlobal(g.x, g.y);
    }
    if (pm.getSelectedTower()) {
      this.note('clicking empty map did not clear the tower selection');
    }
  }

  private async repairOne(target?: Tower): Promise<boolean> {
    const gm = this.ctx.gameManager;
    const hurt = target ?? this.towers().find(t => t.isWrecked() || t.getHealthPercentage() < 0.5);
    if (!hurt) {
      return false;
    }
    if (hurt.isWrecked()) {
      await this.snap('wrecked tower');
    }
    if (!(await this.selectTower(hurt))) {
      return false;
    }
    await sleep(100);
    const moneyBefore = gm.getMoney();
    const clicked = await this.clickButton(/^REPAIR/, this.ctx.ui.towerInfoPanel);
    if (clicked && gm.getMoney() < moneyBefore) {
      this.repairs++;
      if (hurt.isWrecked()) {
        this.note(`repaired ${hurt.getType()} but it is still wrecked`);
      } else {
        this.note('repair ok', true);
      }
      return true;
    }
    return false;
  }

  private async upgradeOne(target?: Tower, pathName?: string): Promise<boolean> {
    const gm = this.ctx.gameManager;
    const candidates = this.towers()
      .filter(t => t.getUpgradeLevel() < t.getMaxUpgradeLevel() && !t.isWrecked())
      .filter(t => gm.getEconomyState().getUpgradeCost(t) <= gm.getMoney())
      .sort((a, b) => a.getUpgradeLevel() - b.getUpgradeLevel());
    const tower = target ?? candidates[0];
    if (!tower) {
      return false;
    }
    if (!(await this.selectTower(tower))) {
      return false;
    }
    await sleep(80);
    const levelBefore = tower.getUpgradeLevel();
    if (tower.needsSpecialtyChoice()) {
      const paths = getSpecialties(tower.getType());
      await this.snap('upgrade path choice');
      if (paths) {
        const pick = paths.find(p => p.name === pathName) ?? paths[this.actionCount % 2];
        const ok = await this.clickButton(
          new RegExp(`^${pick.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i')
        );
        if (!ok) {
          this.note(`no visible button for path "${pick.name}" on ${tower.getType()}`);
        }
      }
    } else {
      await this.clickButton(/^UPGRADE/, this.ctx.ui.towerInfoPanel);
    }
    if (tower.getUpgradeLevel() > levelBefore) {
      if (tower.getSpecialty()) {
        await this.snap('specialty tower');
      }
      return true;
    }
    return false;
  }

  private async spend(maxTowers: number): Promise<void> {
    if (this.smart) {
      await this.smartSpend(30);
      return;
    }
    for (let i = 0; i < 4 && this.inPlay(); i++) {
      if (await this.repairOne()) {
        continue;
      }
      const count = this.towers().length;
      const wantMore = count < maxTowers;
      if (wantMore && (await this.buildTower())) {
        continue;
      }
      if (await this.upgradeOne()) {
        continue;
      }
      if (!wantMore || this.placementFailures > 0) {
        break;
      }
    }
    await this.deselect();
  }

  // ------------------------------------------------------- good-player builder

  /** Build spots that pass the game's own placement rule, cached per level. */
  private smartSpotCache = new Map<string, Point[]>();
  /** Moves that just failed (a click that did nothing), skipped for a while so the bot doesn't stall. */
  private skipUntil = new Map<Tower | string, number>();
  private coverageCache = new Map<string, number>();

  private smartSpots(): Point[] {
    const gm = this.ctx.gameManager;
    const levelId = gm.getCurrentLevel()?.id ?? 'none';
    const cached = this.smartSpotCache.get(levelId);
    if (cached) {
      return cached;
    }
    const mapManager = gm.getMapManager();
    const segments = mapManager.getPathSegments();
    const map = mapManager.getCurrentMap();
    const w = map?.width ?? 1024;
    const h = map?.height ?? 768;
    const spots: Point[] = [];
    for (let x = 60; x <= w - 60; x += 20) {
      for (let y = 60; y <= h - 60; y += 20) {
        const p = { x, y };
        if (segments.every(seg => distToSegment(p, seg.a, seg.b) >= 54)) {
          spots.push(p);
        }
      }
    }
    this.smartSpotCache.set(levelId, spots);
    this.coverageCache.clear();
    return spots;
  }

  private coverage(p: Point, range: number): number {
    const key = `${p.x},${p.y},${Math.round(range)}`;
    let v = this.coverageCache.get(key);
    if (v === undefined) {
      const segments: WeightedSegment[] = this.ctx.gameManager
        .getMapManager()
        .getPathSegments()
        .map(seg => ({ a: seg.a, b: seg.b, weight: 1 }));
      v = pathCoverage(segments, p, range);
      this.coverageCache.set(key, v);
    }
    return v;
  }

  /** Best free spot for a new tower of this range, judged by path covered. */
  private bestSpot(range: number): { p: Point; c: number } | null {
    const towers = this.towers();
    let best: { p: Point; c: number } | null = null;
    for (const p of this.smartSpots()) {
      if (
        towers.some(t => Math.hypot(t.x - p.x, t.y - p.y) < 62) ||
        this.skipping(`${p.x},${p.y}`)
      ) {
        continue;
      }
      const d = this.worldToDesign(p.x, p.y);
      if (d.x < 20 || d.x > PLAY_W - 20 || d.y < 20 || d.y > MAP_VIEW_H - 20) {
        continue;
      }
      const c = this.coverage(p, range);
      if (!best || c > best.c) {
        best = { p, c };
      }
    }
    return best;
  }

  private towerDps(t: Tower): number {
    return effectiveDps(t.getType(), t.getUpgradeLevel(), t.getSpecialty());
  }

  /** A new tower of each type at its best free spot. */
  private buildOptions(towers: Tower[]): SmartOption[] {
    const tm = this.ctx.gameManager.getTowerManager();
    const count = (type: string) => towers.filter(t => t.getType() === type).length;
    const options: SmartOption[] = [];
    for (const type of tm.getTowerTypes()) {
      const spot = this.bestSpot(calculateTowerRange(type, 1));
      if (!spot) {
        continue;
      }
      let value = effectiveDps(type, 1, null) * spot.c * (1 / (1 + 0.25 * count(type)));
      if (type === GameConfig.TOWER_TYPES.SLUDGE) {
        // Slowing is worth a share of the damage already covering that stretch
        const near = towers
          .filter(t => Math.hypot(t.x - spot.p.x, t.y - spot.p.y) < t.getRange())
          .reduce((sum, t) => sum + this.towerDps(t), 0);
        value = count(type) >= Math.floor(towers.length / 6) ? 0 : near * spot.c * 0.12;
      }
      options.push({ kind: 'build', type, spot: spot.p, cost: tm.getTowerCost(type), value });
    }
    return options;
  }

  /** The next upgrade of a tower, valued by the extra damage per pass it adds. */
  private upgradeOption(t: Tower): SmartOption | null {
    const level = t.getUpgradeLevel();
    if (level >= t.getMaxUpgradeLevel() || t.isWrecked()) {
      return null;
    }
    const p = { x: t.x, y: t.y };
    const choosing = level + 1 === SPECIALTY_LEVEL;
    const next = choosing ? pickSpecialty(t.getType()) : t.getSpecialty();
    const gain =
      effectiveDps(t.getType(), level + 1, next) *
        this.coverage(p, statsAt(t.getType(), level + 1, next).range) -
      this.towerDps(t) * this.coverage(p, t.getRange());
    return {
      kind: 'upgrade',
      tower: t,
      path: choosing ? next?.name : undefined,
      cost: this.ctx.gameManager.getEconomyState().getUpgradeCost(t),
      value: t.getType() === GameConfig.TOWER_TYPES.SLUDGE ? gain + 5 : gain,
    };
  }

  /** Every build and upgrade worth considering, best value per dollar first. */
  private smartOptions(maxTowers: number): SmartOption[] {
    const towers = this.towers();
    const options = towers.length < maxTowers ? this.buildOptions(towers) : [];
    for (const t of towers.filter(tw => !this.skipping(tw))) {
      const option = this.upgradeOption(t);
      if (option) {
        options.push(option);
      }
    }
    return options
      .filter(o => o.value > 0 && o.cost > 0)
      .sort((a, b) => b.value / b.cost - a.value / a.cost);
  }

  /** Repairs the most damaged tower below 60% that we can afford. */
  private async smartRepair(): Promise<'repaired' | 'failed' | 'none'> {
    const gm = this.ctx.gameManager;
    const economy = gm.getEconomyState();
    const hurt = this.towers()
      .filter(t => t.isWrecked() || t.getHealthPercentage() < 0.6)
      .filter(t => !this.skipping(t))
      .sort((a, b) => a.getHealthPercentage() - b.getHealthPercentage())
      .find(t => economy.getRepairCost(t) <= gm.getMoney());
    if (!hurt) {
      return 'none';
    }
    if (await this.repairOne(hurt)) {
      return 'repaired';
    }
    if (hurt.destroyed) {
      return 'failed'; // the level ended while the bot was busy
    }
    this.skip(
      hurt,
      `could not repair ${hurt.getType()} at ${Math.round(hurt.x)},${Math.round(hurt.y)}`
    );
    return 'failed';
  }

  private skipping(key: Tower | string): boolean {
    return (this.skipUntil.get(key) ?? 0) > performance.now();
  }

  /** Leave a move alone for 20 s after it failed, and note why (once per kind of failure). */
  private skip(key: Tower | string, why: string): void {
    if (!this.inPlay()) {
      return; // the level ended while the bot was busy
    }
    this.skipUntil.set(key, performance.now() + 20000);
    this.note(why.replace(/ at -?\d+,-?\d+/, ''), true);
    this.note(`${why} (${this.where()})`);
  }

  /** The best affordable move, or null to save up for the best one. */
  private smartChoice(maxTowers: number): SmartOption | null {
    const money = this.ctx.gameManager.getMoney();
    const ranked = this.smartOptions(maxTowers);
    const best = ranked[0];
    if (!best) {
      this.lastPlan = 'no moves';
      return null;
    }
    const bar = (best.value / best.cost) * 0.6;
    const choice =
      best.cost <= money
        ? best
        : (ranked.find(o => o.cost <= money && o.value / o.cost >= bar) ?? null);
    const name = (o: SmartOption) =>
      o.kind === 'build'
        ? `build ${o.type}`
        : `upgrade ${o.tower.getType()} L${o.tower.getUpgradeLevel()}`;
    this.lastPlan = `${choice ? name(choice) : 'save'} (best ${name(best)} $${best.cost}, ${ranked.length} moves)`;
    return choice;
  }

  /** Makes one build or upgrade; a click that does nothing puts that move aside for a while. */
  private async smartMove(choice: SmartOption): Promise<void> {
    if (choice.kind === 'build') {
      const { type, spot } = choice;
      if (!(await this.buildTower({ type, spot }))) {
        this.skip(`${spot.x},${spot.y}`, `could not build ${type} at ${spot.x},${spot.y}`);
      }
      return;
    }
    const t = choice.tower;
    const from = `${t.getType()} L${t.getUpgradeLevel()}`;
    if (!(await this.upgradeOne(t, choice.path)) && !t.destroyed) {
      const to = choice.path ? ` to ${choice.path}` : '';
      this.skip(t, `could not upgrade ${from}${to} at ${Math.round(t.x)},${Math.round(t.y)}`);
    }
  }

  /** Spends like the balance sim's strong player: repair first, then the best value per dollar. */
  private async smartSpend(maxTowers: number): Promise<void> {
    for (let i = 0; i < 4 && this.inPlay(); i++) {
      const repair = await this.smartRepair();
      if (repair === 'repaired') {
        continue;
      }
      const choice = this.smartChoice(maxTowers);
      if (!choice) {
        break;
      }
      await this.smartMove(choice);
    }
    await this.deselect();
  }

  // ---------------------------------------------------------------- level flow

  private async goToLevelSelect(): Promise<boolean> {
    for (let attempt = 0; attempt < 6; attempt++) {
      const s = this.state();
      if (this.ctx.ui.uiManager.getCurrentState() === STATES.LEVEL_SELECT) {
        return true;
      }
      if (s === STATES.VICTORY && (await this.clickButton(/^LEVELS$/))) {
        continue;
      }
      if (s === STATES.GAME_OVER && (await this.clickButton(/^LEVELS$/))) {
        await sleep(300);
        continue;
      }
      if (await this.clickButton(/^LEVELS$/)) {
        await sleep(300);
        continue;
      }
      await this.clickButton(/^MAIN MENU$/);
      await sleep(300);
    }
    return this.ctx.ui.uiManager.getCurrentState() === STATES.LEVEL_SELECT;
  }

  private async startLevel(levelId: string, name: string): Promise<boolean> {
    if (!(await this.goToLevelSelect())) {
      this.note('could not reach level select');
      return false;
    }
    await sleep(300);
    if (!(await this.clickButton(new RegExp(`^${name}$`, 'i')))) {
      this.note(`no card for ${name}`);
    }
    await sleep(200);
    await this.clickButton(/^DEPLOY$/);
    const started = await this.waitFor(
      () => this.inPlay() && this.ctx.gameManager.getCurrentLevel()?.id === levelId,
      5000
    );
    if (!started) {
      this.note(`clicking the ${name} card did not start it`);
    }
    return started;
  }

  private async setSpeed(): Promise<void> {
    const n = Math.min(4, Math.max(1, Number(this.params.get('botspeed') ?? 4)));
    const symbols = ['!', '@', '#', '$'];
    await this.key(symbols[n - 1], `Digit${n}`, { shiftKey: true });
  }

  /** Right-click on an open spot while placing should only cancel, never build. */
  private async exerciseRightClickCancel(): Promise<void> {
    const spot = this.nextFreeSpot();
    if (!spot || !(await this.selectInShop(GameConfig.TOWER_TYPES.MACHINE_GUN))) {
      this.note('right-click test skipped');
      return;
    }
    const before = this.towers().length;
    const g = this.worldToGlobal(spot.x, spot.y);
    await this.clickGlobal(g.x, g.y, 2);
    const placing = this.ctx.gameManager.getTowerPlacementManager().isInPlacementMode();
    if (this.towers().length > before) {
      this.note(`BUG: right-click to cancel placement built a tower at ${spot.x},${spot.y}`);
    } else if (placing) {
      this.note('right-click did not cancel placement');
    } else {
      this.note('right-click cancel ok');
    }
    await this.cancelPlacement();
  }

  private async exerciseSettings(): Promise<void> {
    // Settings from the gear button, then H to close and reopen, then the CLOSE button
    if (!(await this.clickLabel('settings-button'))) {
      this.note('settings button not found');
    }
    const open = await this.waitFor(() => this.ctx.ui.settingsPanel.isOpen(), 1500);
    if (!open) {
      this.note('the settings button did not open settings');
    }
    await sleep(300);
    await this.snap('settings and controls');
    await this.key('h', 'KeyH');
    if (this.ctx.ui.settingsPanel.isOpen()) {
      this.note('H did not close settings');
    }
    await this.key('h', 'KeyH');
    await this.clickButton(/^CLOSE$/);
    if (this.ctx.ui.settingsPanel.isOpen()) {
      this.note('CLOSE did not close settings');
      await this.key('Escape', 'Escape');
    }
    if (this.ctx.timeControlManager.getState().isPaused) {
      this.note('game still paused after closing settings');
      await this.key('p', 'KeyP');
    }
    // Sound button: off then on again
    if (await this.clickLabel('sound-button')) {
      if (!this.ctx.gameManager.getSoundManager().isMuted()) {
        this.note('sound button did not mute');
      }
      await this.clickLabel('sound-button');
    } else {
      this.note('sound button not found');
    }
  }

  private async playLevel(levelId: string, name: string, totalWaves: number | null): Promise<void> {
    const gm = this.ctx.gameManager;
    const started = performance.now();
    this.frameTimes = [];
    let maxZombies = 0;
    let outcome: LevelResult['outcome'];
    let note = '';
    this.placementFailures = 0;
    this.repairs = 0;

    if (!(await this.startLevel(levelId, name))) {
      this.results.push(
        this.result(levelId, name, 'ERROR', totalWaves, 0, started, 'could not start')
      );
      return;
    }
    this.status = `playing ${name}`;
    await sleep(500);
    await this.snap(`${levelId} start (wave preview)`);
    await this.setSpeed();
    if (this.results.length === 0) {
      await this.exerciseSettings();
      await this.exerciseRightClickCancel();
    }

    const cap =
      Number(this.params.get('botwaves') ?? 0) || (totalWaves ? Number.POSITIVE_INFINITY : 15);
    const maxTowers = (): number => Math.min(34, 6 + gm.getWave() * 2);
    let lastProgressAt = performance.now();
    let lastSig = '';
    let lastSpend = 0;

    while (true) {
      const s = this.state();
      const zombies = gm.getZombieManager().getZombies();
      maxZombies = Math.max(maxZombies, zombies.length);
      if (this.inPlay()) {
        // Victory / game over reset the board, so keep the last in-play numbers for the result
        this.lastSeen = { wave: gm.getWave(), lives: gm.getLives(), towers: this.towers().length };
        this.lastMix = this.towerMix();
      }

      if (s === STATES.VICTORY) {
        outcome = 'WON';
        await sleep(800);
        await this.snap('victory screen');
        break;
      }
      if (s === STATES.GAME_OVER) {
        outcome = 'LOST';
        await sleep(800);
        await this.snap('game over screen');
        break;
      }
      if (!this.inPlay() && s !== STATES.PAUSED) {
        outcome = 'ERROR';
        note = `left play unexpectedly (state ${s})`;
        break;
      }
      if (gm.getWave() > cap || (gm.getWave() >= cap && s === STATES.WAVE_COMPLETE)) {
        outcome = 'STOPPED';
        note = `stopped after wave ${gm.getWave()} (cap)`;
        break;
      }

      // Feature snaps
      if (zombies.length >= 30) {
        await this.snap('big wave (zombie animations)');
      }
      if (zombies.some(z => z.getType() === GameConfig.ZOMBIE_TYPES.BOSS)) {
        if (zombies.some(z => z.getType() === GameConfig.ZOMBIE_TYPES.SWARM)) {
          await this.snap('boss with swarm');
        } else {
          await this.snap('boss arrives');
        }
      }
      if (
        /BOSS/.test(
          allTexts(this.ctx.ui.bottomBar)
            .map(t => t.text)
            .join(' ')
        )
      ) {
        await this.snap('boss incoming preview');
      }

      // Stuck check: nothing changes for 3 real minutes while a wave is running
      const sig = `${gm.getWave()}|${zombies.length}|${gm.getLives()}|${gm.getMoney()}`;
      if (sig !== lastSig) {
        lastSig = sig;
        lastProgressAt = performance.now();
      } else if (performance.now() - lastProgressAt > 180000) {
        outcome = 'STUCK';
        note = `nothing changed for 3 min (${sig}, state ${s})`;
        await this.snap(`stuck on ${levelId}`, false);
        break;
      }

      const tc = this.ctx.timeControlManager.getState();
      if (s === STATES.PAUSED || (tc.isPaused && !tc.isPlacementPause)) {
        // Something paused the game: note it once per level and resume with P
        this.note('game was paused during play; resuming with P');
        await this.key('p', 'KeyP');
      }

      if (performance.now() - lastSpend > 1500 || s === STATES.WAVE_COMPLETE) {
        lastSpend = performance.now();
        await this.spend(maxTowers());
      }

      if (this.state() === STATES.WAVE_COMPLETE) {
        // Alternate between the SEND WAVE button and the Space key
        if (gm.getWave() % 2 === 0 || !(await this.clickButton(/^SEND WAVE$/))) {
          await this.key(' ', 'Space');
        }
        await sleep(200);
      }
      await sleep(250);
    }

    this.results.push(this.result(levelId, name, outcome, totalWaves, maxZombies, started, note));
    this.render();
  }

  private result(
    id: string,
    name: string,
    outcome: LevelResult['outcome'],
    totalWaves: number | null,
    maxZombies: number,
    started: number,
    note: string
  ): LevelResult {
    const gm = this.ctx.gameManager;
    const fs = this.frameStats();
    const ended = outcome === 'WON' || outcome === 'LOST';
    const seen = ended
      ? this.lastSeen
      : { wave: gm.getWave(), lives: gm.getLives(), towers: this.towers().length };
    return {
      id,
      name,
      outcome,
      wave: seen.wave,
      totalWaves,
      livesLeft: seen.lives,
      towers: seen.towers,
      maxZombies,
      avgFrameMs: fs.avg,
      p95FrameMs: fs.p95,
      worstFrameMs: fs.worst,
      seconds: Math.round((performance.now() - started) / 1000),
      repairs: this.repairs,
      note: [note, ended ? this.lastMix : this.towerMix()].filter(Boolean).join(' '),
    };
  }

  /** Tower count and levels by type, e.g. "mix=MachineGun:3(L2.3) Tesla:2(L4.0)". */
  private towerMix(): string {
    const byType = new Map<string, number[]>();
    for (const t of this.towers()) {
      const levels = byType.get(t.getType()) ?? [];
      levels.push(t.getUpgradeLevel());
      byType.set(t.getType(), levels);
    }
    const parts = [...byType].map(
      ([type, levels]) =>
        `${type}:${levels.length}(L${(levels.reduce((a, b) => a + b, 0) / levels.length).toFixed(1)})`
    );
    return parts.length ? `mix=${parts.join(' ')}` : '';
  }

  private async leaveRun(): Promise<void> {
    // There is no quit button mid-run: let the defence fall (sell everything) or wait out
    const s = this.state();
    if (s === STATES.VICTORY || s === STATES.GAME_OVER || !this.inPlay()) {
      return;
    }
    location.reload();
  }

  public async run(): Promise<void> {
    const gm = this.ctx.gameManager;
    const lm = gm.getLevelManager();
    const wanted = (this.params.get('botlevels') ?? '').split(',').filter(Boolean);
    const levels = lm
      .getAllCampaignLevels()
      .filter(l => wanted.length === 0 || wanted.includes(l.id))
      // Endless levels last: they only end at the wave cap, and there is no in-game quit
      .sort((a, b) => Number(!a.totalWaves) - Number(!b.totalWaves));
    // Test setup: open every level for this session only (not saved)
    for (const l of levels) {
      lm.unlockLevel(l.id);
    }
    const startAt = Number(sessionStorage.getItem('ztdBotNext') ?? 0);
    const saved = sessionStorage.getItem('ztdBotResults');
    if (saved) {
      try {
        this.results.push(...(JSON.parse(saved) as LevelResult[]));
        this.errors.push(
          ...(JSON.parse(sessionStorage.getItem('ztdBotErrors') ?? '[]') as string[])
        );
      } catch {
        // ignore
      }
    }
    await sleep(1500);
    for (let i = startAt; i < levels.length; i++) {
      const level = levels[i];
      await this.playLevel(level.id, level.name, level.totalWaves ?? null);
      const last = this.results[this.results.length - 1];
      if (last?.outcome === 'STOPPED' || last?.outcome === 'STUCK') {
        if (i + 1 < levels.length) {
          // No in-game quit: carry results over a reload and continue with the next level
          sessionStorage.setItem('ztdBotNext', String(i + 1));
          sessionStorage.setItem('ztdBotResults', JSON.stringify(this.results));
          sessionStorage.setItem('ztdBotErrors', JSON.stringify(this.errors));
          await this.leaveRun();
          return;
        }
      }
    }
    sessionStorage.removeItem('ztdBotNext');
    sessionStorage.removeItem('ztdBotResults');
    sessionStorage.removeItem('ztdBotErrors');
    this.done = true;
    this.status = 'finished; press F9 to step through snaps';
    this.showGallery(0);
  }
}

export function startPlaytestBot(ctx: PlaytestBotContext): PlaytestBot {
  const bot = new PlaytestBot(ctx);
  bot.run().catch(err => {
    console.error('[bot] crashed', err);
  });
  return bot;
}
