import { Container, Graphics, Rectangle, Text } from 'pixi.js';
import { UI_COLORS, UI_FONTS, UI_LAYOUT } from '../../config/uiTheme';

/** ready = the one thing to press, neutral = everything else, danger = gives something up. */
export type MetalButtonVariant = 'ready' | 'neutral' | 'danger';

export interface MetalButtonOptions {
  width?: number;
  height?: number;
  label: string;
  variant?: MetalButtonVariant;
  fontSize?: number;
  onClick?: () => void;
}

export type MetalButton = Container & { labelText: Text; frame: Graphics };

interface VariantLook {
  fill: number;
  hover: number;
  line: number;
  text: number;
}

const VARIANTS: Record<MetalButtonVariant, VariantLook> = {
  ready: {
    fill: UI_COLORS.ACCENT,
    hover: UI_COLORS.ACCENT_HOVER,
    line: 0x7d5216,
    text: UI_COLORS.INK,
  },
  neutral: {
    fill: UI_COLORS.RAISED,
    hover: UI_COLORS.RAISED_HOVER,
    line: UI_COLORS.LINE_BRIGHT,
    text: UI_COLORS.TEXT,
  },
  danger: {
    fill: 0x351a13,
    hover: UI_COLORS.DANGER,
    line: 0x9c4230,
    text: 0xf0a08c,
  },
};

/** Outline with the top-right and bottom-left corners cut off: the shape of every panel. */
export function cutRect(x: number, y: number, w: number, h: number, cut: number): number[] {
  return [x, y, x + w - cut, y, x + w, y + cut, x + w, y + h, x + cut, y + h, x, y + h - cut];
}

/** Building blocks shared by every screen. */
// biome-ignore lint/complexity/noStaticOnlyClass: one namespace for the UI kit
export class MetalUI {
  static createPanel(width: number, height: number, alpha = 0.96): Graphics {
    const g = new Graphics();
    MetalUI.paintPanel(g, width, height, alpha);
    return g;
  }

  static paintPanel(
    g: Graphics,
    width: number,
    height: number,
    alpha = 0.96,
    line: number = UI_COLORS.LINE
  ): void {
    g.clear();
    g.poly(cutRect(0, 0, width, height, UI_LAYOUT.CUT))
      .fill({ color: UI_COLORS.PANEL, alpha })
      .stroke({ width: 2, color: line });
  }

  /**
   * Panel in the middle of the screen with a title: settings, game over and the like.
   */
  static createMenuPanel(options: {
    screenWidth: number;
    screenHeight: number;
    width: number;
    height: number;
    title: string;
    titleColor?: number;
    titleSize?: number;
  }): Container {
    const panel = new Container();
    panel.position.set(
      Math.round((options.screenWidth - options.width) / 2),
      Math.round((options.screenHeight - options.height) / 2)
    );
    panel.addChild(MetalUI.createPanel(options.width, options.height, 1));
    const title = MetalUI.createStencilText(options.title, {
      fontSize: options.titleSize ?? 34,
      fill: options.titleColor ?? UI_COLORS.TEXT,
    });
    title.anchor.set(0.5, 0);
    title.position.set(options.width / 2, 22);
    panel.addChild(title);
    return panel;
  }

  /** Plain background for the column right of the 1024px map. */
  static createSidePlate(width: number, height: number): Container {
    const plate = new Graphics();
    plate.eventMode = 'none';
    plate.rect(0, 0, width, height).fill(UI_COLORS.PANEL);
    plate.rect(0, 0, 3, height).fill(UI_COLORS.INK);
    plate.rect(3, 0, 1, height).fill(UI_COLORS.LINE);
    return plate;
  }

  /** Title with an optional line under it, centred in a strip of its own. */
  static createTitleBar(
    width: number,
    height: number,
    title: string,
    subtitle?: string,
    titleColor: number = UI_COLORS.TEXT
  ): Container {
    const bar = new Container();
    bar.addChild(MetalUI.createPanel(width, height, 0.94));
    const titleText = MetalUI.createStencilText(title, {
      fontSize: Math.round(height * (subtitle ? 0.4 : 0.5)),
      fill: titleColor,
    });
    titleText.anchor.set(0.5);
    titleText.position.set(width / 2, subtitle ? height * 0.36 : height / 2);
    bar.addChild(titleText);
    if (subtitle) {
      const sub = MetalUI.createText(subtitle, 16, UI_COLORS.TEXT_DIM, '600');
      sub.anchor.set(0.5);
      sub.position.set(width / 2, height * 0.74);
      bar.addChild(sub);
    }
    return bar;
  }

  static createStencilText(text: string, options: { fontSize?: number; fill?: number } = {}): Text {
    return new Text({
      text,
      style: {
        fontFamily: UI_FONTS.HEADER,
        fontSize: options.fontSize ?? 36,
        fill: options.fill ?? UI_COLORS.TEXT,
        letterSpacing: 1,
      },
    });
  }

  static createText(
    text: string,
    fontSize = 16,
    fill: number = UI_COLORS.TEXT,
    fontWeight: '400' | '600' | '700' = '600',
    wordWrapWidth?: number
  ): Text {
    return new Text({
      text,
      style: {
        fontFamily: UI_FONTS.BODY,
        fontSize,
        fill,
        fontWeight,
        ...(wordWrapWidth === undefined
          ? {}
          : { wordWrap: true, wordWrapWidth, lineHeight: Math.round(fontSize * 1.15) }),
      },
    });
  }

  static createOverlay(width: number, height: number, alpha = 0.75): Graphics {
    const overlay = new Graphics();
    overlay.rect(0, 0, width, height).fill({ color: UI_COLORS.OVERLAY, alpha });
    return overlay;
  }

  /** The label is kept as `button.labelText` for later updates. */
  static createMetalButton(options: MetalButtonOptions): MetalButton {
    const width = options.width ?? UI_LAYOUT.BUTTON_WIDTH;
    const height = options.height ?? UI_LAYOUT.BUTTON_HEIGHT;
    const look = VARIANTS[options.variant ?? 'ready'];
    const cut = Math.min(UI_LAYOUT.CUT, Math.round(height * 0.24));

    const button = new Container() as MetalButton;
    button.eventMode = 'static';
    button.cursor = 'pointer';

    const frame = new Graphics();
    const paint = (fill: number): void => {
      frame
        .clear()
        .poly(cutRect(0, 0, width, height, cut))
        .fill(fill)
        .stroke({ width: 2, color: look.line });
    };
    paint(look.fill);
    button.addChild(frame);
    button.frame = frame;

    const labelText = MetalUI.createText(options.label, options.fontSize ?? 22, look.text, '700');
    labelText.style.letterSpacing = 0.5;
    labelText.style.align = 'center';
    labelText.anchor.set(0.5);
    labelText.position.set(width / 2, height / 2);
    button.addChild(labelText);
    button.labelText = labelText;

    button.on('pointerover', () => paint(look.hover));
    button.on('pointerout', () => paint(look.fill));

    if (options.onClick) {
      button.on('pointerdown', event => {
        event.stopPropagation();
        options.onClick?.();
      });
    }
    return button;
  }

  /** Grey a button out (it stops taking clicks) or bring it back. */
  static setEnabled(button: Container, enabled: boolean): void {
    button.alpha = enabled ? 1 : 0.42;
    button.eventMode = enabled ? 'static' : 'none';
    button.cursor = enabled ? 'pointer' : 'default';
  }

  /**
   * Grows a button's tap area past its drawn edge (into the gaps around it),
   * so fingers on small phone screens land on it more easily.
   */
  static padHitArea(
    button: Container,
    width: number,
    height: number,
    padX: number,
    padY: number
  ): void {
    button.hitArea = new Rectangle(-padX, -padY, width + padX * 2, height + padY * 2);
  }

  /** Small square button for one icon. Call `setIcon` again to swap it. */
  static createIconButton(
    size: number,
    icon: Graphics,
    onClick: () => void
  ): Container & { setIcon: (next: Graphics) => void } {
    const button = new Container() as Container & { setIcon: (next: Graphics) => void };
    button.eventMode = 'static';
    button.cursor = 'pointer';
    const bg = new Graphics();
    const paint = (fill: number): void => {
      bg.clear()
        .rect(0, 0, size, size)
        .fill(fill)
        .stroke({ width: 1, color: UI_COLORS.LINE_BRIGHT });
    };
    paint(UI_COLORS.RAISED);
    button.addChild(bg);
    let current = icon;
    icon.position.set(size / 2, size / 2);
    button.addChild(icon);
    button.setIcon = next => {
      button.removeChild(current);
      current.destroy();
      current = next;
      next.position.set(size / 2, size / 2);
      button.addChild(next);
    };
    button.on('pointerover', () => paint(UI_COLORS.RAISED_HOVER));
    button.on('pointerout', () => paint(UI_COLORS.RAISED));
    button.on('pointerdown', event => {
      event.stopPropagation();
      onClick();
    });
    MetalUI.padHitArea(button, size, size, 3, 6);
    return button;
  }
}
