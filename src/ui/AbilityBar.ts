import { Container, Graphics, type Text } from 'pixi.js';
import { ABILITIES, ABILITY_ORDER, type AbilityId } from '../config/abilityConfig';
import { UI_COLORS } from '../config/uiTheme';
import type { AbilityManager } from '../managers/AbilityManager';
import { abilityIcon } from './theme/icons';
import { cutRect, MetalUI } from './theme/MetalUI';

const W = 76;
const H = 78;
const GAP = 6;

interface AbilityButton extends Container {
  bg: Graphics;
  icon: Graphics;
  shade: Graphics;
  costText: Text;
  timerText: Text;
}

/** Three call-ins under the towers: airstrike (Q), barricade (E) and repair crew (R). */
export class AbilityBar extends Container {
  private readonly buttons = new Map<AbilityId, AbilityButton>();
  private lastKey = '';

  constructor(
    private readonly abilities: AbilityManager,
    private readonly beforeTrigger: () => void
  ) {
    super();
    ABILITY_ORDER.forEach((id, i) => {
      const button = this.createButton(id);
      button.position.set(i * (W + GAP), 0);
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
    button.icon = abilityIcon(id);
    button.icon.position.set(W / 2, 28);

    const key = MetalUI.createText(def.hotkey.toUpperCase(), 14, UI_COLORS.TEXT_MUTED);
    key.anchor.set(1, 0);
    key.position.set(W - 11, 3);

    const name = MetalUI.createText(def.label, 14, UI_COLORS.TEXT);
    name.anchor.set(0.5, 0);
    name.position.set(W / 2, 44);

    button.costText = MetalUI.createText('', 16, UI_COLORS.ACCENT, '700');
    button.costText.anchor.set(0.5, 0);
    button.costText.position.set(W / 2, 58);

    button.shade = new Graphics();
    button.timerText = MetalUI.createText('', 26, UI_COLORS.TEXT, '700');
    button.timerText.anchor.set(0.5);
    button.timerText.position.set(W / 2, 28);
    button.addChild(button.bg, button.icon, key, name, button.costText);
    button.addChild(button.shade, button.timerText);

    button.on('pointerdown', event => {
      event.stopPropagation();
      this.beforeTrigger();
      this.abilities.trigger(id);
      this.refresh(true);
    });
    return button;
  }

  /** Repaint when anything shown changed (called every frame; cheap when nothing did). */
  public refresh(force = false): void {
    const armed = this.abilities.getArmed();
    const key = ABILITY_ORDER.map(id =>
      [
        id,
        this.abilities.whyUnavailable(id),
        Math.ceil(this.abilities.getCooldownLeft(id) / 1000),
        this.abilities.getCost(id),
        armed === id,
      ].join(':')
    ).join('|');
    if (!force && key === this.lastKey) {
      return;
    }
    this.lastKey = key;
    for (const [id, button] of this.buttons) {
      this.paint(id, button, armed === id);
    }
  }

  private paint(id: AbilityId, button: AbilityButton, armed: boolean): void {
    const why = this.abilities.whyUnavailable(id);
    const ready = why === null || armed;
    button.bg
      .clear()
      .poly(cutRect(0, 0, W, H, 8))
      .fill(armed ? 0x4a3a1c : UI_COLORS.RAISED)
      .stroke({
        width: armed ? 2.5 : 1.5,
        color: armed ? UI_COLORS.ACCENT : ready ? UI_COLORS.LINE_BRIGHT : UI_COLORS.LINE,
      });
    button.icon.alpha = ready ? 1 : 0.35;
    button.costText.text = armed ? 'PICK SPOT' : `$${this.abilities.getCost(id)}`;
    button.costText.style.fill = why === 'money' ? UI_COLORS.ALERT : UI_COLORS.ACCENT;

    // The shade drains from the top as the cooldown runs out
    const left = this.abilities.getCooldownFraction(id);
    button.shade.clear();
    if (left > 0) {
      const h = (H - 4) * Math.min(1, left);
      button.shade.rect(2, H - 2 - h, W - 4, h).fill({ color: UI_COLORS.INK, alpha: 0.55 });
    }
    const seconds = Math.ceil(this.abilities.getCooldownLeft(id) / 1000);
    button.timerText.text = seconds > 0 ? `${seconds}` : '';
  }
}
