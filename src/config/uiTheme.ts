/**
 * The look of every screen: worn olive drab, bone-coloured type and one amber accent.
 * Red means danger, green means ready, blue means range. Nothing else gets its own colour.
 */

export const UI_FONTS = {
  /** Stencil display face: screen titles and wave banners only. */
  HEADER: "'Saira Stencil One', Impact, 'Arial Narrow', sans-serif",
  /** Everything else, numbers included. */
  BODY: "'Barlow Condensed', 'Arial Narrow', Arial, sans-serif",
} as const;

/** Faces to wait for before the first Text is drawn (see core/loadFonts). */
export const UI_FONT_FACES: readonly string[] = [
  "400 16px 'Barlow Condensed'",
  "600 16px 'Barlow Condensed'",
  "700 16px 'Barlow Condensed'",
  "400 16px 'Saira Stencil One'",
];

export const UI_COLORS = {
  // Surfaces, darkest first
  INK: 0x12130e,
  PANEL: 0x1e2019,
  RAISED: 0x2d3026,
  RAISED_HOVER: 0x3a3e31,
  LINE: 0x474b3c,
  LINE_BRIGHT: 0x6b705b,

  // Type
  TEXT: 0xece5cf,
  TEXT_DIM: 0xb3ad97,
  TEXT_MUTED: 0x827d69,

  // Meaning
  ACCENT: 0xf2a93b,
  ACCENT_HOVER: 0xffc566,
  ALERT: 0xe2553a,
  DANGER: 0x7c2a1b,
  READY: 0x9ccc52,
  READY_DIM: 0x5d7d33,
  RANGE: 0x7fc0d4,
  OVERLAY: 0x0b0c08,
} as const;

export const UI_LAYOUT = {
  BUTTON_WIDTH: 260,
  BUTTON_HEIGHT: 50,
  /** Cut corner on panels and buttons. */
  CUT: 10,
  TOWER_INFO_WIDTH: 244,
  TOWER_INFO_HEIGHT: 330,
} as const;
