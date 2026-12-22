import { Graphics } from 'pixi.js';
import { UI_COLORS } from '../config/uiTheme';
import { mapTheme } from '../renderers/map/mapThemes';
import type { PathPreview } from './levelCardInfo';

/** The level's road over its own ground colours, with the gate in red and the camp in green. */
export function drawMapThumbnail(
  map: string,
  preview: PathPreview | undefined,
  width: number,
  height: number,
  locked = false
): Graphics {
  const theme = mapTheme(map);
  const g = new Graphics();
  g.rect(0, 0, width, height).fill(theme.ground.base);
  if (preview && preview.segments.length > 0) {
    const pad = 8;
    const scale = Math.min((width - pad * 2) / preview.width, (height - pad * 2) / preview.height);
    const ox = (width - preview.width * scale) / 2;
    const oy = (height - preview.height * scale) / 2;
    const px = (x: number): number => ox + x * scale;
    const py = (y: number): number => oy + y * scale;
    const road = Math.max(4, 54 * scale);
    for (const [extra, color] of [
      [3, theme.road.edge],
      [0, theme.road.surface],
    ]) {
      for (const s of preview.segments) {
        g.moveTo(px(s.a.x), py(s.a.y)).lineTo(px(s.b.x), py(s.b.y));
      }
      g.stroke({ width: road + extra, color, cap: 'round', join: 'round' });
    }
    const dot = Math.max(4, width / 34);
    g.circle(px(preview.spawn.x), py(preview.spawn.y), dot).fill(UI_COLORS.ALERT);
    g.circle(px(preview.camp.x), py(preview.camp.y), dot).fill(UI_COLORS.READY);
  }
  if (locked) {
    g.rect(0, 0, width, height).fill({ color: UI_COLORS.INK, alpha: 0.62 });
    const cx = width / 2;
    const cy = height / 2;
    g.roundRect(cx - 12, cy - 3, 24, 19, 3).fill(UI_COLORS.TEXT_MUTED);
    g.moveTo(cx - 7, cy - 3)
      .lineTo(cx - 7, cy - 9)
      .arc(cx, cy - 9, 7, Math.PI, 0)
      .lineTo(cx + 7, cy - 3)
      .stroke({ width: 4, color: UI_COLORS.TEXT_MUTED });
  }
  g.rect(0, 0, width, height).stroke({ width: 1.5, color: UI_COLORS.LINE });
  return g;
}
