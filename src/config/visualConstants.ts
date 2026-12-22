/**
 * Visual Rendering Constants
 *
 * Centralized configuration for all visual rendering parameters in VisualMapRenderer.
 * Extracted from magic numbers to improve maintainability and tunability.
 */

// ============================================================================
// LAYER Z-INDICES
// ============================================================================
export const LAYER_INDICES = {
  MAP_BACKGROUND: 0,
  PATH: 1,
  CORPSES: 2,
  DECAL_ANIMATIONS: 3,
  CAMP_ANIMATIONS: 4,
  FOG: 5,
  GAME_CONTENT: 10,
} as const;

// ============================================================================
// COLORS
// ============================================================================
export const COLORS = {
  // Ground colors - layered desolate olive / ash / mud
  GROUND_BASE: 0x2a3820,
  GROUND_MOTTLE_DARK: 0x1f2c18,
  GROUND_MOTTLE_LIGHT: 0x354828,
  GROUND_DIRT_PATCH: 0x3d4d32,
  GROUND_DIRT_CORE: 0x455538,
  GROUND_DEAD_GRASS: 0x4a5a3f,
  GROUND_DEAD_GRASS_TIP: 0x5a6a4a,
  GROUND_BARREN_DIRT: 0x5a4a3f,
  GROUND_MUD: 0x4a3a2a,
  GROUND_ASH: 0x4a4a3a,
  GROUND_ROCK: 0x4a4a4a,
  GROUND_ROCK_HIGHLIGHT: 0x6a6a6a,
  GROUND_ROCK_SHADOW: 0x2a2a2a,
  GROUND_PEBBLE: 0x5a5a5a,
  GROUND_CRACK: 0x1a1a12,
  GROUND_CRACK_EDGE: 0x2a2a1a,
  GROUND_STAIN: 0x1f2f15,
  GROUND_STAIN_DARK: 0x151f10,
  GROUND_GRASS_TUFT: 0x3d4d32,

  // UI colors
  UI_PANEL_BG: 0x2a2a2a,
  UI_SEPARATOR: 0x654321,

  // Path colors - layered worn dirt road
  PATH_SHOULDER: 0x3a4a2a, // Soft grass/dirt blend at edges
  PATH_OUTER: 0x2e2218, // Dark packed border
  PATH_DIRT: 0x5c4a3a, // Main worn dirt
  PATH_DIRT_LIGHT: 0x6e5a48, // Sun-bleached / scuffed patches
  PATH_INNER: 0x4a3a2c, // Packed center rut bed
  PATH_TRACK: 0x3a2c20, // Deep cart/rut lines
  PATH_ROCK: 0x6a6a6a,
  PATH_ROCK_SHADOW: 0x2a2a2a,
  PATH_FOOTPRINT: 0x2d1f12,
  PATH_MUD: 0x4a3828,
  PATH_CRACK: 0x1f1610,
  PATH_HIGHLIGHT: 0x7a6a58, // Soft edge scuff

  // Tree colors
  TREE_TRUNK: 0x4a3a2a,
  TREE_TRUNK_OUTLINE: 0x2a1a1a,
  TREE_BARK: 0x3a2a1a,
  TREE_BRANCH: 0x4a3a2a,
  TREE_PINE_TRUNK: 0x5a4a3a,
  TREE_PINE_FOLIAGE: 0x2a4a2a,
  TREE_PINE_FOLIAGE_OUTLINE: 0x1a3a1a,
  TREE_PINE_DETAIL: 0x1a3a1a,

  // Ruined house colors
  HOUSE_WALL: 0xa0826d,
  HOUSE_WALL_BACK: 0x6b5d4f,
  HOUSE_WALL_SIDE: 0x8b7355,
  HOUSE_WALL_TOWNHOUSE: 0x7a6a5a,
  HOUSE_WALL_OUTLINE: 0x654321,
  HOUSE_FOUNDATION: 0x5a5a5a,
  HOUSE_FOUNDATION_OUTLINE: 0x3a3a3a,
  HOUSE_INTERIOR: 0x2a2218,
  HOUSE_ROOF: 0x8b4513,
  HOUSE_ROOF_FARM: 0x7a4a3a,
  HOUSE_ROOF_BEAM: 0x5a3a2a,
  HOUSE_CHIMNEY: 0x6a5a4a,
  HOUSE_CHIMNEY_SOOT: 0x2a2a2a,
  HOUSE_WINDOW: 0x1a1a1a,
  HOUSE_WINDOW_FRAME: 0x654321,
  HOUSE_WINDOW_GLASS: 0x6a8a9a,
  HOUSE_DOOR_FRAME: 0x4a3a2a,
  HOUSE_DOOR: 0x654321,
  HOUSE_DOOR_PLANK: 0x5a4a3a,
  HOUSE_RUBBLE: 0x8b7355,
  HOUSE_RUBBLE_DARK: 0x5a5a5a,
  HOUSE_RUBBLE_MID: 0x7a6a5a,
  HOUSE_BURN_MARK: 0x1a1a1a,
  HOUSE_SMOKE: 0x808080,
  HOUSE_CRACK: 0x2a2a2a,
  HOUSE_MOSS: 0x3a5a3a,
  HOUSE_SHADOW: 0x000000,
  HOUSE_BRICK_LINE: 0x8a7a6a,

  // Decoration colors
  DECOR_DEAD_BUSH: 0x4a3a2a,
  DECOR_ROCK: 0x6a6a6a,
  DECOR_ROCK_OUTLINE: 0x4a4a4a,
  DECOR_STUMP: 0x5a4a3a,
  DECOR_GRASS_PATCH: 0x3a4a2a,
  DECOR_SKULL: 0xf5f5dc,
  DECOR_EYE_SOCKET: 0x1a1a1a,

  // Animated decal colors
  DECAL_TREE_TRUNK: 0x4a3a2a,
  DECAL_TREE_FOLIAGE: 0x3a5a2a,
  DECAL_TREE_FOLIAGE_DARK: 0x2a4a1a,
  DECAL_POND_WATER: 0x2a4a5a,
  DECAL_POND_DEEP: 0x1a3a4a,
  DECAL_POND_SHIMMER: 0x6a9aaa,
  DECAL_POND_EDGE: 0x3a4a2a,
  DECAL_REED: 0x4a5a2a,
  DECAL_BIRD: 0x2a2a2a,
} as const;

// ============================================================================
// GRAVEYARD DIMENSIONS
// ============================================================================
export const GRAVEYARD = {
  X: 20,
  Y: 250,
  WIDTH: 140,
  HEIGHT: 280,
} as const;

// ============================================================================
// GROUND TEXTURE PARAMETERS
// ============================================================================
export const GROUND_TEXTURE = {
  /** Baseline area used to scale feature density with map size. */
  REFERENCE_WIDTH: 1024,
  REFERENCE_HEIGHT: 768,
  /** Keep large soft blobs away from map borders to avoid jagged cutoffs. */
  EDGE_INSET: 48,

  // Large-scale mottling under patch layers
  MOTTLE_COUNT: 45,
  MOTTLE_MIN_SIZE: 50,
  MOTTLE_MAX_SIZE: 140,
  MOTTLE_MIN_ALPHA: 0.12,
  MOTTLE_MAX_ALPHA: 0.28,

  // Dirt/mud patches
  DIRT_PATCH_COUNT: 70,
  DIRT_PATCH_MIN_SIZE: 28,
  DIRT_PATCH_MAX_SIZE: 85,
  DIRT_PATCH_MIN_POINTS: 6,
  DIRT_PATCH_MAX_POINTS: 11,
  DIRT_PATCH_MIN_RADIUS_FACTOR: 0.6,
  DIRT_PATCH_MAX_RADIUS_FACTOR: 1.3,
  DIRT_PATCH_MIN_ALPHA: 0.35,
  DIRT_PATCH_MAX_ALPHA: 0.65,

  // Dead grass patches
  DEAD_GRASS_COUNT: 100,
  DEAD_GRASS_MIN_SIZE: 14,
  DEAD_GRASS_MAX_SIZE: 42,
  DEAD_GRASS_MIN_POINTS: 5,
  DEAD_GRASS_MAX_POINTS: 9,
  DEAD_GRASS_MIN_RADIUS_FACTOR: 0.7,
  DEAD_GRASS_MAX_RADIUS_FACTOR: 1.2,
  DEAD_GRASS_MIN_ALPHA: 0.18,
  DEAD_GRASS_MAX_ALPHA: 0.38,

  // Barren dirt patches
  BARREN_DIRT_COUNT: 55,
  BARREN_DIRT_MIN_SIZE: 22,
  BARREN_DIRT_MAX_SIZE: 65,
  BARREN_DIRT_MIN_POINTS: 4,
  BARREN_DIRT_MAX_POINTS: 8,
  BARREN_DIRT_MIN_RADIUS_FACTOR: 0.5,
  BARREN_DIRT_MAX_RADIUS_FACTOR: 1.3,
  BARREN_DIRT_MIN_ALPHA: 0.28,
  BARREN_DIRT_MAX_ALPHA: 0.55,

  // Mud / damp earth
  MUD_COUNT: 35,
  MUD_MIN_SIZE: 18,
  MUD_MAX_SIZE: 48,
  MUD_MIN_ALPHA: 0.2,
  MUD_MAX_ALPHA: 0.4,

  // Ash / scorched patches
  ASH_COUNT: 20,
  ASH_MIN_SIZE: 16,
  ASH_MAX_SIZE: 40,
  ASH_MIN_ALPHA: 0.15,
  ASH_MAX_ALPHA: 0.32,

  // Rocks and debris
  ROCK_COUNT: 55,
  ROCK_MIN_SIZE: 3,
  ROCK_MAX_SIZE: 14,
  ROCK_MIN_POINTS: 3,
  ROCK_MAX_POINTS: 7,
  ROCK_MIN_RADIUS_FACTOR: 0.7,
  ROCK_MAX_RADIUS_FACTOR: 1.2,
  ROCK_MIN_ALPHA: 0.45,
  ROCK_MAX_ALPHA: 0.85,

  // Pebbles
  PEBBLE_COUNT: 110,
  PEBBLE_MIN_SIZE: 1,
  PEBBLE_MAX_SIZE: 3.5,
  PEBBLE_MIN_ALPHA: 0.45,
  PEBBLE_MAX_ALPHA: 0.8,

  // Ground cracks
  CRACK_COUNT: 40,
  CRACK_MIN_LENGTH: 35,
  CRACK_MAX_LENGTH: 120,
  CRACK_MIN_SEGMENTS: 4,
  CRACK_MAX_SEGMENTS: 9,
  CRACK_ANGLE_VARIATION: 0.65,
  CRACK_MIN_WIDTH: 1.2,
  CRACK_MAX_WIDTH: 2.4,
  CRACK_ALPHA: 0.55,
  CRACK_BRANCH_PROBABILITY: 0.45,
  CRACK_BRANCH_MIN_LENGTH_FACTOR: 0.3,
  CRACK_BRANCH_MAX_LENGTH_FACTOR: 0.7,
  CRACK_BRANCH_WIDTH: 1,
  CRACK_BRANCH_ALPHA: 0.4,

  // Weathering stains
  STAIN_COUNT: 45,
  STAIN_MIN_SIZE: 18,
  STAIN_MAX_SIZE: 55,
  STAIN_MIN_ALPHA: 0.12,
  STAIN_MAX_ALPHA: 0.28,

  // Grass tufts
  GRASS_TUFT_COUNT: 160,
  GRASS_TUFT_MIN_SIZE: 2,
  GRASS_TUFT_MAX_SIZE: 6,
  GRASS_TUFT_MIN_POINTS: 3,
  GRASS_TUFT_MAX_POINTS: 6,
  GRASS_TUFT_MIN_RADIUS_FACTOR: 0.8,
  GRASS_TUFT_MAX_RADIUS_FACTOR: 1.2,
  GRASS_TUFT_MIN_ALPHA: 0.3,
  GRASS_TUFT_MAX_ALPHA: 0.55,
  GRASS_BLADE_COUNT: 3,
} as const;

// ============================================================================
// UI DIMENSIONS
// ============================================================================
export const UI_DIMENSIONS = {
  PLAY_AREA_WIDTH: 1024,
  PANEL_WIDTH: 256,
  TOTAL_WIDTH: 1280,
  HEIGHT: 768,
  SEPARATOR_WIDTH: 4,
} as const;

/** Gameplay camera (world pan/zoom; UI stays untransformed). */
export const CAMERA = {
  MAX_ZOOM: 3,
  /** Multiplier per wheel notch. */
  ZOOM_STEP: 1.1,
  /** Design-space pixels per second when holding arrow keys. */
  PAN_SPEED: 500,
  /** zIndex for gameplay objects inside worldContainer (above map layers). */
  GAME_CONTENT_Z_INDEX: 10,
  DEBUG_OVERLAY_Z_INDEX: 12,
} as const;

// ============================================================================
// PATH PARAMETERS
// ============================================================================
export const PATH = {
  WIDTH: 50,
  CORNER_RADIUS: 30,
  SHOULDER_WIDTH: 14, // soft blend beyond outer border
  SHOULDER_ALPHA: 0.22,
  OUTER_BORDER_WIDTH: 10,
  SURFACE_LIGHT_FACTOR: 0.82, // secondary lighter fill
  SURFACE_LIGHT_ALPHA: 0.35,
  INNER_WIDTH_FACTOR: 0.55,
  INNER_ALPHA: 0.55,
  TRACK_OFFSET_FACTOR: 0.22,
  TRACK_WIDTH: 2.5,
  TRACK_ALPHA: 0.55,
  TRACK_WOBBLE: 1.8,
  DIRT_STEP_SIZE: 12,
  // Spawn chances (0–1)
  DIRT_PATCH_CHANCE: 0.55,
  DIRT_PATCH_MIN_SIZE: 2.5,
  DIRT_PATCH_MAX_SIZE: 7,
  DIRT_PATCH_OFFSET_FACTOR: 0.55,
  DIRT_PATCH_MIN_ALPHA: 0.2,
  DIRT_PATCH_MAX_ALPHA: 0.45,
  ROCK_CHANCE: 0.18,
  ROCK_MIN_SIZE: 1.5,
  ROCK_MAX_SIZE: 4,
  ROCK_OFFSET_FACTOR: 0.48,
  ROCK_MIN_ALPHA: 0.5,
  ROCK_MAX_ALPHA: 0.85,
  FOOTPRINT_CHANCE: 0.14,
  FOOTPRINT_OFFSET_FACTOR: 0.35,
  FOOTPRINT_WIDTH: 2.2,
  FOOTPRINT_HEIGHT: 4.5,
  FOOTPRINT_MIN_ALPHA: 0.18,
  FOOTPRINT_MAX_ALPHA: 0.35,
  MUD_CHANCE: 0.12,
  MUD_MIN_RX: 4,
  MUD_MAX_RX: 10,
  MUD_ALPHA: 0.28,
  CRACK_CHANCE: 0.08,
  CRACK_LENGTH: 10,
  EDGE_BLOB_CHANCE: 0.35,
  EDGE_BLOB_SIZE: 4,
  EDGE_BLOB_ALPHA: 0.3,
  HIGHLIGHT_BORDER_WIDTH: 3,
  HIGHLIGHT_ALPHA: 0.18,
} as const;

// ============================================================================
// ANIMATED MAP DECALS
// ============================================================================
export const DECALS = {
  PATH_CLEARANCE: 55,
  MIN_Y: 160,

  // Swaying leafy trees
  TREE_COUNT: 10,
  TREE_MIN_HEIGHT: 28,
  TREE_MAX_HEIGHT: 44,
  TREE_SWAY_AMPLITUDE: 3.5,
  TREE_SWAY_SPEED: 1.1,

  // Ponds
  POND_COUNT: 2,
  POND_MIN_RX: 28,
  POND_MAX_RX: 42,
  POND_MIN_RY: 14,
  POND_MAX_RY: 22,
  POND_SHIMMER_COUNT: 4,
  POND_SHIMMER_SPEED: 1.4,

  // Reeds near ponds
  REED_PER_POND: 5,
  REED_MIN_HEIGHT: 10,
  REED_MAX_HEIGHT: 18,
  REED_SWAY_AMPLITUDE: 2.5,
  REED_SWAY_SPEED: 1.6,

  // Birds
  BIRD_COUNT: 6,
  BIRD_MIN_SPEED: 18,
  BIRD_MAX_SPEED: 36,
  BIRD_MIN_SIZE: 3,
  BIRD_MAX_SIZE: 5,
  BIRD_BOB_AMPLITUDE: 8,
  BIRD_BOB_SPEED: 1.2,
  BIRD_WING_SPEED: 8,
  BIRD_MIN_Y: 40,
  BIRD_MAX_Y: 220,
} as const;
