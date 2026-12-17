import { Container, Graphics, Text } from 'pixi.js';
import { ABILITIES, ABILITY_ORDER, type AbilityId } from '../config/abilityConfig';
import type { AbilityManager } from '../managers/AbilityManager';

const BUTTON_W = 58;
const BUTTON_H = 58;
const GAP = 5;

interface AbilityButton extends Container {
  bg: Graphics;
  shade: Graphics;
  costText: Text;
  timerText: Text;
}

const ICON_COLORS: Record<AbilityId, number> = {
  airstrike: 0xff7a2a,
  barricade: 0xd9b26a,
  repair: 0x4cff6a,
};

/**
 * Three call-in buttons under the armory: AIR (Q), WALL (E), FIX (R).
 * Shows price, cooldown and whether it can be used right now. Lives inside the tower shop.
 */
export class AbilityBar extends Container {
  private readonly abilities: AbilityManager;
  private readonly beforeTrigger: () => void;
  private readonly buttons = new Map<AbilityId, AbilityButton>();
  private lastKey = '';

  constructor(abilities: AbilityManager, beforeTrigger: () => void) {
    super();
    this.abilities = abilities;
    this.beforeTrigger = beforeTrigger;

    const title = new Text({
      text: 'CALL-INS',
      style: {
        fontFamily: 'Arial',
        fontSize: 9,
        fill: 0xcccccc,
        fontWeight: 'bold',
        letterSpacing: 1,
      },
    });
    title.position.set(2, -12);
    this.addChild(title);

    ABILITY_ORDER.forEach((id, i) => {
      const button = this.createButton(id);
      button.position.set(i * (BUTTON_W + GAP), 0);
      this.buttons.set(id, button);
      this.addChild(button);
    });
    abilities.onChange(() => this.refresh(true));
  }

  private createButton(id: AbilityId): AbilityButton {
    const def = ABILITIES[id];
    const button = new Container() as AbilityButton;
    button.eventMode = 'static';
    button.cursor = 'pointer';

    button.bg = new Graphics();
    button.addChild(button.bg);

    const icon = new Graphics();
    this.drawIcon(icon, id);
    icon.position.set(BUTTON_W / 2, 26);
    button.addChild(icon);

    const label = new Text({
      text: def.label,
      style: {
        fontFamily: 'Impact, Arial Black, sans-serif',
        fontSize: 11,
        fill: 0xffcc00,
        stroke: { color: 0x000000, width: 2 },
      },
    });
    label.position.set(4, 2);
    button.addChild(label);

    const key = new Text({
      text: def.hotkey.toUpperCase(),
      style: { fontFamily: 'Arial', fontSize: 10, fill: 0xffffff, fontWeight: 'bold' },
    });
    key.anchor.set(1, 0);
    key.position.set(BUTTON_W - 4, 3);
    button.addChild(key);

    button.costText = new Text({
      text: '',
      style: { fontFamily: 'Arial', fontSize: 11, fill: 0x00ff00, fontWeight: 'bold' },
    });
    button.costText.anchor.set(0.5, 0);
    button.costText.position.set(BUTTON_W / 2, BUTTON_H - 15);
    button.addChild(button.costText);

    button.shade = new Graphics();
    button.addChild(button.shade);

    button.timerText = new Text({
      text: '',
      style: {
        fontFamily: 'Impact, Arial Black, sans-serif',
        fontSize: 18,
        fill: 0xffffff,
        stroke: { color: 0x000000, width: 3 },
      },
    });
    button.timerText.anchor.set(0.5);
    button.timerText.position.set(BUTTON_W / 2, 26);
    button.addChild(button.timerText);

    button.on('pointerdown', event => {
      event.stopPropagation();
      this.beforeTrigger();
      this.abilities.trigger(id);
      this.refresh(true);
    });
    return button;
  }

  private drawIcon(g: Graphics, id: AbilityId): void {
    const c = ICON_COLORS[id];
    if (id === 'airstrike') {
      // Falling bomb
      g.ellipse(0, 0, 6, 10).fill(0x3a3a3a).stroke({ width: 1, color: c });
      g.poly([-6, -8, 6, -8, 0, -15]).fill(c);
      g.circle(0, 13, 3).fill({ color: c, alpha: 0.8 });
    } else if (id === 'barricade') {
      // Stacked sandbags
      const bags: Array<[number, number]> = [
        [-9, 6],
        [0, 6],
        [9, 6],
        [-4.5, -1],
        [4.5, -1],
      ];
      for (const [x, y] of bags) {
        g.ellipse(x, y, 5, 3.5).fill(c).stroke({ width: 1, color: 0x5c4a2a });
      }
    } else {
      g.rect(-3, -10, 6, 20).fill(c);
      g.rect(-10, -3, 20, 6).fill(c);
    }
  }

  /** Repaint when anything shown changed (called every frame; cheap when nothing did). */
  public refresh(force = false): void {
    const armed = this.abilities.getArmed();
    const key = ABILITY_ORDER.map(id => {
      const why = this.abilities.whyUnavailable(id);
      const secs = Math.ceil(this.abilities.getCooldownLeft(id) / 1000);
      return [id, why, secs, this.abilities.getCost(id), armed === id].join(':');
    }).join('|');
    if (!force && key === this.lastKey) {
      return;
    }
    this.lastKey = key;

    for (const id of ABILITY_ORDER) {
      const button = this.buttons.get(id);
      if (!button) {
        continue;
      }
      const why = this.abilities.whyUnavailable(id);
      const isArmed = armed === id;
      const ready = why === null;
      const border = isArmed ? 0xffcc00 : ready ? 0x3fae4a : 0x555555;
      button.bg
        .clear()
        .roundRect(0, 0, BUTTON_W, BUTTON_H, 4)
        .fill({ color: isArmed ? 0x4a3d14 : 0x2e2e2e, alpha: 0.95 })
        .stroke({ width: isArmed ? 3 : 2, color: border });
      button.costText.text = `$${this.abilities.getCost(id)}`;
      button.costText.style.fill = why === 'money' ? 0xff5555 : 0x00ff00;

      const left = this.abilities.getCooldownLeft(id);
      button.shade.clear();
      if (left > 0) {
        const fraction = this.abilities.getCooldownFraction(id);
        button.shade
          .rect(0, BUTTON_H * (1 - fraction), BUTTON_W, BUTTON_H * fraction)
          .fill({ color: 0x000000, alpha: 0.6 });
        button.timerText.text = `${Math.ceil(left / 1000)}`;
      } else {
        button.timerText.text = '';
      }
      button.alpha = ready || isArmed ? 1 : 0.65;
    }
  }
}
