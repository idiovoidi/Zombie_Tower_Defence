import { Container, Graphics } from 'pixi.js';
import { LIGHTING } from '../../config/lightingConstants';
import type { AbilityTower, AbilityVisuals } from '../../managers/AbilityManager';
import { EventBus, GameEvents } from '../../utils/EventBus';
import { VisualEffects } from '../../utils/VisualEffects';
import { lightingManager } from '../lighting/LightingManager';
import { ExplosionEffect } from './ExplosionEffect';

interface FadingThing {
  view: Container;
  leftMs: number;
  totalMs: number;
  fadeMs: number;
}

/** Pixi drawing for call-in abilities: bomb blasts, sandbag barricades, repair flashes, aim ring. */
export class PixiAbilityVisuals implements AbilityVisuals {
  private readonly layer: Container;
  private readonly shakeTarget: Container;
  private readonly aimRing = new Graphics();
  private readonly fading: FadingThing[] = [];

  constructor(layer: Container, shakeTarget: Container) {
    this.layer = layer;
    this.shakeTarget = shakeTarget;
    this.aimRing.visible = false;
    this.aimRing.zIndex = 9000;
    this.layer.addChild(this.aimRing);
  }

  public blast(x: number, y: number, radius: number): void {
    const effect = new ExplosionEffect(x, y, 5, 450);
    effect.scale.set(radius / effect.getExplosionRadius());
    effect.zIndex = 8000;
    this.layer.addChild(effect);
    const light = LIGHTING.ENVIRONMENT.EXPLOSION;
    lightingManager.addPointLight({ x, y, ...light, radius: light.radius * 1.4 });
    EventBus.getInstance().emit(GameEvents.EXPLOSION, { x, y, radius });
    VisualEffects.triggerScreenShake(this.shakeTarget, 5, 180);
  }

  public barricade(x: number, y: number, radius: number, durationMs: number): void {
    const view = new Container();
    view.position.set(x, y);
    view.zIndex = 50;
    const g = new Graphics();
    // Faint ground mark so the slow area reads
    g.circle(0, 0, radius).fill({ color: 0x8b6b3a, alpha: 0.18 });
    g.circle(0, 0, radius).stroke({ width: 2, color: 0xd9b26a, alpha: 0.5 });
    // Ring of sandbags
    const bags = 12;
    for (let i = 0; i < bags; i++) {
      const a = (i / bags) * Math.PI * 2;
      const bx = Math.cos(a) * radius * 0.82;
      const by = Math.sin(a) * radius * 0.82;
      g.ellipse(bx, by + 2, 9, 5).fill({ color: 0x000000, alpha: 0.3 });
      g.ellipse(bx, by, 9, 6).fill(0xa08a5c).stroke({ width: 1, color: 0x5c4a2a });
    }
    // Crossed planks and spikes in the middle
    for (const [dx, dy] of [
      [-1, -1],
      [1, -1],
    ]) {
      g.moveTo(-radius * 0.45 * dx, -radius * 0.45 * dy)
        .lineTo(radius * 0.45 * dx, radius * 0.45 * dy)
        .stroke({ width: 6, color: 0x6b4a2a });
    }
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.3;
      const sx = Math.cos(a) * radius * 0.5;
      const sy = Math.sin(a) * radius * 0.5;
      g.poly([sx - 3, sy + 3, sx + 3, sy + 3, sx, sy - 7]).fill(0xc9c9c9);
    }
    view.addChild(g);
    this.layer.addChild(view);
    this.fading.push({ view, leftMs: durationMs, totalMs: durationMs, fadeMs: 1500 });
  }

  public repair(towers: AbilityTower[]): void {
    for (const tower of towers) {
      const t = tower as unknown as {
        position?: { x: number; y: number };
        playPop?: (kind: 'place' | 'upgrade') => void;
      };
      t.playPop?.('upgrade');
      if (!t.position) {
        continue;
      }
      const view = new Container();
      view.position.set(t.position.x, t.position.y - 26);
      view.zIndex = 8000;
      const g = new Graphics();
      g.rect(-3, -9, 6, 18).fill(0x4cff6a);
      g.rect(-9, -3, 18, 6).fill(0x4cff6a);
      g.stroke({ width: 1, color: 0x0b3d14 });
      view.addChild(g);
      this.layer.addChild(view);
      this.fading.push({ view, leftMs: 700, totalMs: 700, fadeMs: 700 });
    }
  }

  public preview(spot: { x: number; y: number; radius: number; ok: boolean } | null): void {
    if (!spot) {
      this.aimRing.visible = false;
      return;
    }
    const color = spot.ok ? 0xffcc00 : 0xff4444;
    this.aimRing
      .clear()
      .circle(0, 0, spot.radius)
      .fill({ color, alpha: 0.12 })
      .stroke({ width: 2, color, alpha: 0.9 })
      .moveTo(-10, 0)
      .lineTo(10, 0)
      .moveTo(0, -10)
      .lineTo(0, 10)
      .stroke({ width: 2, color, alpha: 0.9 });
    this.aimRing.position.set(spot.x, spot.y);
    this.aimRing.visible = true;
    // Keep it on top of anything added since
    this.layer.addChild(this.aimRing);
  }

  /** Game-time tick for fading barricades and repair marks. */
  public update(deltaMs: number): void {
    for (let i = this.fading.length - 1; i >= 0; i--) {
      const item = this.fading[i];
      item.leftMs -= deltaMs;
      if (item.leftMs <= 0) {
        this.fading.splice(i, 1);
        item.view.destroy({ children: true });
        continue;
      }
      item.view.alpha = Math.min(1, item.leftMs / item.fadeMs);
      if (item.totalMs === item.fadeMs) {
        item.view.y -= deltaMs * 0.03; // repair mark floats up
      }
    }
  }

  public clear(): void {
    for (const item of this.fading) {
      item.view.destroy({ children: true });
    }
    this.fading.length = 0;
    this.aimRing.visible = false;
  }
}
