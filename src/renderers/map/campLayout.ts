/**
 * Where things sit inside the survivor camp, in camp-local units (camp centre = 0,0).
 * The fence runs x -68..68, y -60..60 with the gate on the left (y -25..25).
 * Static props and the animated layer both read these, so the flame, lights and
 * survivors always line up with what is drawn under them.
 */
export interface CampPt {
  x: number;
  y: number;
}

export const CAMP_FENCE = { LEFT: -68, RIGHT: 68, TOP: -60, BOTTOM: 60, THICK: 6, GATE: 25 };

export const CAMP_FIRE: CampPt = { x: 2, y: 12 };

export const CAMP_TOWER = { x: -49, baseY: -34, legHalf: 9, lift: 12 };

export const CAMP_FLAG_BASE: CampPt = { x: 0, y: -51 };
export const CAMP_FLAG_HEIGHT = 22;

export const CAMP_RADIO_LIGHT: CampPt = { x: -60, y: -76 };

/** Lanterns hung on the outside of the two gate posts. */
export const CAMP_GATE_LANTERNS: CampPt[] = [
  { x: -74, y: -CAMP_FENCE.GATE - 8 },
  { x: -74, y: CAMP_FENCE.GATE + 8 },
];

const LIGHT_START: CampPt = { x: -40, y: -27 };
const LIGHT_CTRL: CampPt = { x: 4, y: -4 };
const LIGHT_END: CampPt = { x: 46, y: -15 };

/** The festoon string sagging from the watchtower leg to the generator pole. */
export function campLightString(): { start: CampPt; ctrl: CampPt; end: CampPt } {
  return { start: LIGHT_START, ctrl: LIGHT_CTRL, end: LIGHT_END };
}

/** Bulb positions along the festoon string (quadratic curve). */
export function campBulbs(): CampPt[] {
  const bulbs: CampPt[] = [];
  const count = 7;
  for (let i = 1; i <= count; i++) {
    const t = i / (count + 1);
    const u = 1 - t;
    bulbs.push({
      x: u * u * LIGHT_START.x + 2 * u * t * LIGHT_CTRL.x + t * t * LIGHT_END.x,
      y: u * u * LIGHT_START.y + 2 * u * t * LIGHT_CTRL.y + t * t * LIGHT_END.y + 1.5,
    });
  }
  return bulbs;
}
