import { Container, type FederatedPointerEvent, Graphics, type Text } from 'pixi.js';
import { GameConfig } from '../config/gameConfig';
import { UI_COLORS } from '../config/uiTheme';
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
  ['1 - 8', 'Pick a tower, then click to build'],
  ['Right-click / Esc', 'Cancel building'],
  ['Click a tower', 'Upgrade, aim, repair or sell it'],
  ['T', 'Change what the selected tower aims at'],
  ['Space', 'Send the next wave, or pause'],
  ['P', 'Pause and resume'],
  ['Shift + 1 - 4', 'Game speed'],
  ['Q / E / R', 'Airstrike, barricade, repairs'],
  ['V', 'Sound on or off'],
  ['H', 'Open or close this screen'],
  ['Wheel / arrows', 'Zoom and move the map'],
  ['Tap, tap again', 'Touch: aim a tower, then build it'],
  ['Hold', 'Touch: cancel building'],
  ['Drag / pinch', 'Touch: move and zoom the map'],
];

const PANEL_W = 580;
const PANEL_H = 660;
const PAD = 44;
const FOOT_W = 236;
const SLIDER_W = 290;
const SLIDER_H = 10;

/** Slider position (0..1) for a pointer x inside the track, clamped and snapped to 5%. */
export function sliderValueAt(localX: number, trackWidth: number): number {
  const raw = Math.min(1, Math.max(0, localX / trackWidth));
  return Math.round(raw * 20) / 20;
}

/**
 * Settings and controls screen: master volume slider, sound on/off and the list of controls.
 * Opened from the gear button by the level name, the main menu, or the H key.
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
  private closeButton!: Container;
  private leaveButton!: Container & { labelText: Text };
  /** Set while a level is being played: drops it and goes back to the menu. */
  private onLeave: (() => void) | null = null;
  private leaveArmed = false;

  constructor(sound: SettingsSound | null) {
    super();
    this.sound = sound;
    this.visible = false;
    this.build();
    this.sound?.onMuteChange(() => this.refresh());
  }

  public open(onClose?: () => void, onLeave: (() => void) | null = null): void {
    this.onCloseCallback = onClose ?? null;
    this.onLeave = onLeave;
    this.leaveArmed = false;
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
      title: 'SETTINGS',
    });
    panel.eventMode = 'static';
    this.addChild(panel);

    let y = 92;
    panel.addChild(this.makeLabel('Volume', PAD, y, UI_COLORS.TEXT, 20));
    this.buildSlider(panel, 140, y + 8);
    this.volumeText = this.makeLabel('100%', 140 + SLIDER_W + 16, y, UI_COLORS.TEXT, 20);
    panel.addChild(this.volumeText);

    y += 40;
    if (this.sound) {
      const sound = this.sound;
      this.soundButton = MetalUI.createMetalButton({
        label: 'SOUND: ON',
        variant: 'neutral',
        width: 160,
        height: 36,
        fontSize: 18,
        onClick: () => sound.toggleMute(),
      });
      this.soundButton.position.set(140, y);
      panel.addChild(this.soundButton);
    }

    y += 58;
    const line = new Graphics();
    line.rect(PAD, y, PANEL_W - PAD * 2, 1).fill(UI_COLORS.LINE);
    panel.addChild(line);
    y += 16;
    for (const [key, action] of CONTROLS) {
      panel.addChild(this.makeLabel(key, PAD, y, UI_COLORS.ACCENT, 18));
      panel.addChild(this.makeLabel(action, 210, y, UI_COLORS.TEXT, 18));
      y += 25;
    }

    this.closeButton = MetalUI.createMetalButton({
      label: 'CLOSE',
      variant: 'ready',
      width: FOOT_W,
      height: 48,
      onClick: () => this.close(),
    });
    this.leaveButton = MetalUI.createMetalButton({
      label: 'LEAVE LEVEL',
      variant: 'danger',
      width: FOOT_W,
      height: 48,
      fontSize: 20,
      onClick: () => this.leave(),
    });
    this.leaveButton.position.set(PAD, PANEL_H - 72);
    panel.addChild(this.closeButton, this.leaveButton);
  }

  /** Asks once more on the button itself, since the run is lost. */
  private leave(): void {
    if (!this.leaveArmed) {
      this.leaveArmed = true;
      this.refresh();
      return;
    }
    const callback = this.onLeave;
    this.close();
    callback?.();
  }

  private buildSlider(parent: Container, x: number, y: number): void {
    const slider = new Container();
    slider.position.set(x, y);
    parent.addChild(slider);

    this.track = new Graphics();
    this.track
      .roundRect(0, 0, SLIDER_W, SLIDER_H, 4)
      .fill(UI_COLORS.INK)
      .stroke({ width: 2, color: UI_COLORS.LINE_BRIGHT });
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
      .fill(UI_COLORS.ACCENT)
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
    const inLevel = this.onLeave !== null;
    this.leaveButton.visible = inLevel;
    this.leaveButton.labelText.text = this.leaveArmed ? 'SURE? PRESS AGAIN' : 'LEAVE LEVEL';
    this.closeButton.position.set(
      inLevel ? PANEL_W - PAD - FOOT_W : (PANEL_W - FOOT_W) / 2,
      PANEL_H - 72
    );
    const volume = this.sound?.getVolume() ?? 0;
    const muted = this.sound?.isMuted() ?? true;
    this.knob.x = volume * SLIDER_W;
    this.fill.clear();
    if (volume > 0) {
      this.fill
        .roundRect(0, 0, volume * SLIDER_W, SLIDER_H, 4)
        .fill(muted ? UI_COLORS.TEXT_MUTED : UI_COLORS.ACCENT);
    }
    this.volumeText.text = muted ? 'MUTED' : `${Math.round(volume * 100)}%`;
    if (this.soundButton) {
      this.soundButton.labelText.text = muted ? 'SOUND: OFF' : 'SOUND: ON';
    }
  }

  private makeLabel(text: string, x: number, y: number, fill: number, size: number): Text {
    const label = MetalUI.createText(text, size, fill);
    label.position.set(x, y);
    return label;
  }
}
