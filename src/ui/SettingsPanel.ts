import { Container, type FederatedPointerEvent, Graphics, Text } from 'pixi.js';
import { GameConfig } from '../config/gameConfig';
import { UI_COLORS, UI_FONTS } from '../config/uiTheme';
import { MetalUI } from './theme/MetalUI';
import { UIComponent } from './UIComponent';

/** The parts of the sound manager the panel needs (structural, so the UI doesn't own audio). */
export interface SettingsSound {
  getVolume(): number;
  setVolume(volume: number): void;
  isMuted(): boolean;
  toggleMute(): boolean;
  onMuteChange(listener: (muted: boolean) => void): void;
}

/** Key, what it does. Shown on the controls list. */
export const CONTROLS: ReadonlyArray<readonly [string, string]> = [
  ['1 - 7', 'Pick a tower to build'],
  ['Click map', 'Build the picked tower'],
  ['Right-click / Esc', 'Cancel building'],
  ['Click tower', 'Upgrade, sell, aim; Esc closes'],
  ['T', 'Change aim of the selected tower'],
  ['Space', 'Start next wave / pause'],
  ['P / Esc', 'Pause and resume'],
  ['Shift + 1 - 4', 'Speed 0.5x / 1x / 2x / 4x'],
  ['V', 'Sound on / off'],
  ['H', 'Open or close this screen'],
  ['Q / E / R', 'Airstrike / barricade / repair crew'],
  ['Click camp', 'Camp upgrades'],
  ['Tap, tap again', 'Touch: aim a tower, then build it'],
  ['Hold', 'Touch: cancel building'],
  ['Drag / pinch', 'Touch: move and zoom the map'],
];

const PANEL_W = 560;
const PANEL_H = 626;
const SLIDER_W = 300;
const SLIDER_H = 10;

/** Slider position (0..1) for a pointer x inside the track, clamped and snapped to 5%. */
export function sliderValueAt(localX: number, trackWidth: number): number {
  const raw = Math.min(1, Math.max(0, localX / trackWidth));
  return Math.round(raw * 20) / 20;
}

/**
 * Settings and controls screen: master volume slider, sound on/off and the list of controls.
 * Opened from the gear button on the speed rail, the main menu, or the H key.
 */
export class SettingsPanel extends UIComponent {
  private readonly sound: SettingsSound | null;
  private onCloseCallback: (() => void) | null = null;
  private knob!: Graphics;
  private fill!: Graphics;
  private track!: Graphics;
  private volumeText!: Text;
  private soundButton: (Container & { labelText: Text }) | null = null;
  private dragging = false;

  constructor(sound: SettingsSound | null) {
    super();
    this.sound = sound;
    this.visible = false;
    this.build();
    this.sound?.onMuteChange(() => this.refresh());
  }

  public open(onClose?: () => void): void {
    this.onCloseCallback = onClose ?? null;
    this.refresh();
    this.visible = true;
  }

  public close(): void {
    if (!this.visible) {
      return;
    }
    this.visible = false;
    this.dragging = false;
    const callback = this.onCloseCallback;
    this.onCloseCallback = null;
    callback?.();
  }

  public isOpen(): boolean {
    return this.visible;
  }

  public update(_deltaTime: number): void {
    // Event driven
  }

  private build(): void {
    const { SCREEN_WIDTH: w, SCREEN_HEIGHT: h } = GameConfig;

    // Full-screen dimmer swallows clicks so nothing underneath reacts
    const overlay = MetalUI.createOverlay(w, h, 0.6);
    overlay.eventMode = 'static';
    overlay.on('pointerdown', event => event.stopPropagation());
    this.addChild(overlay);

    const panel = MetalUI.createMenuPanel({
      screenWidth: w,
      screenHeight: h,
      width: PANEL_W,
      height: PANEL_H,
      offsetY: 0,
      title: 'SETTINGS',
      subtitle: 'SOUND AND CONTROLS',
      titleBarY: 20,
      titleColor: UI_COLORS.WARNING,
    });
    panel.eventMode = 'static';
    this.addChild(panel);

    let y = 88;
    panel.addChild(this.makeLabel('VOLUME', 40, y));
    this.buildSlider(panel, 140, y + 4);
    this.volumeText = this.makeLabel('100%', 140 + SLIDER_W + 14, y, UI_COLORS.TEXT);
    panel.addChild(this.volumeText);

    y += 34;
    if (this.sound) {
      const sound = this.sound;
      this.soundButton = MetalUI.createMetalButton({
        label: 'SOUND: ON',
        variant: 'neutral',
        width: 160,
        height: 34,
        fontSize: 14,
        onClick: () => sound.toggleMute(),
      });
      this.soundButton.position.set(140, y);
      panel.addChild(this.soundButton);
      const hint = this.makeLabel('(or press V)', 312, y + 9, UI_COLORS.TEXT_MUTED, 12);
      panel.addChild(hint);
    }

    y += 52;
    panel.addChild(this.makeLabel('CONTROLS', 40, y, UI_COLORS.WARNING));
    y += 24;
    for (const [key, action] of CONTROLS) {
      panel.addChild(this.makeLabel(key, 48, y, UI_COLORS.READY, 13));
      panel.addChild(this.makeLabel(action, 220, y, UI_COLORS.TEXT_DIM, 13));
      y += 21;
    }

    y += 6;
    panel.addChild(
      this.makeLabel('Game speed and tower aim are remembered.', 48, y, UI_COLORS.TEXT_MUTED, 12)
    );

    const closeButton = MetalUI.createMetalButton({
      label: 'CLOSE',
      variant: 'ready',
      width: 180,
      height: 40,
      fontSize: 16,
      onClick: () => this.close(),
    });
    closeButton.position.set((PANEL_W - 180) / 2, PANEL_H - 58);
    panel.addChild(closeButton);
  }

  private buildSlider(parent: Container, x: number, y: number): void {
    const slider = new Container();
    slider.position.set(x, y);
    parent.addChild(slider);

    this.track = new Graphics();
    this.track
      .roundRect(0, 0, SLIDER_W, SLIDER_H, 4)
      .fill(UI_COLORS.METAL_DARK)
      .stroke({ width: 2, color: UI_COLORS.METAL_LIGHT });
    // Taller invisible hit area so the thin track is easy to grab
    this.track.rect(0, -10, SLIDER_W, SLIDER_H + 20).fill({ color: 0x000000, alpha: 0.001 });
    this.track.eventMode = 'static';
    this.track.cursor = 'pointer';
    slider.addChild(this.track);

    this.fill = new Graphics();
    this.fill.eventMode = 'none';
    slider.addChild(this.fill);

    this.knob = new Graphics();
    this.knob
      .circle(0, SLIDER_H / 2, 9)
      .fill(UI_COLORS.WARNING)
      .stroke({ width: 2, color: 0 });
    this.knob.eventMode = 'none';
    slider.addChild(this.knob);

    const setFromPointer = (event: FederatedPointerEvent): void => {
      const local = event.getLocalPosition(this.track);
      this.sound?.setVolume(sliderValueAt(local.x, SLIDER_W));
      this.refresh();
    };
    this.track.on('pointerdown', event => {
      event.stopPropagation();
      this.dragging = true;
      setFromPointer(event);
    });
    this.track.on('globalpointermove', event => {
      if (this.dragging) {
        setFromPointer(event);
      }
    });
    const stop = (): void => {
      this.dragging = false;
    };
    this.track.on('pointerup', stop);
    this.track.on('pointerupoutside', stop);
  }

  private refresh(): void {
    const volume = this.sound?.getVolume() ?? 0;
    const muted = this.sound?.isMuted() ?? true;
    this.knob.x = volume * SLIDER_W;
    this.fill.clear();
    if (volume > 0) {
      this.fill
        .roundRect(0, 0, volume * SLIDER_W, SLIDER_H, 4)
        .fill(muted ? UI_COLORS.TEXT_MUTED : UI_COLORS.READY_DIM);
    }
    this.volumeText.text = muted ? 'MUTED' : `${Math.round(volume * 100)}%`;
    if (this.soundButton) {
      this.soundButton.labelText.text = muted ? 'SOUND: OFF' : 'SOUND: ON';
    }
  }

  private makeLabel(
    text: string,
    x: number,
    y: number,
    fill: number = UI_COLORS.TEXT_DIM,
    size = 15
  ): Text {
    const t = new Text({
      text,
      style: { fontFamily: UI_FONTS.MONO, fontSize: size, fill, fontWeight: 'bold' },
    });
    t.position.set(x, y);
    return t;
  }
}
