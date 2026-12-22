import { BOSSES, type BossId } from '../config/bosses';
import { zombieType } from '../config/zombieTypes';

type AnnouncementTone = 'normal' | 'elite' | 'clear';

export interface WaveAnnouncement {
  title: string;
  subtitle: string;
  tone: AnnouncementTone;
}

export interface WaveGroupCount {
  type: string;
  count: number;
  /** A named boss. */
  boss?: BossId;
}

/** Same type listed twice counts once; empty groups are dropped; bosses first, then the biggest. */
function tally(groups: readonly WaveGroupCount[]): WaveGroupCount[] {
  const totals = new Map<string, WaveGroupCount>();
  for (const group of groups) {
    if (group.count > 0) {
      const key = group.boss ?? group.type;
      const seen = totals.get(key);
      totals.set(key, { ...group, count: group.count + (seen?.count ?? 0) });
    }
  }
  return [...totals.values()].sort(
    (a, b) =>
      Number(zombieType(b.type).elite ?? false) - Number(zombieType(a.type).elite ?? false) ||
      b.count - a.count
  );
}

function named({ type, count, boss }: WaveGroupCount): string {
  if (boss) {
    return BOSSES[boss].name;
  }
  const { label } = zombieType(type);
  if (count === 1) {
    return `1 ${label}`;
  }
  const plural = label === 'BOSS' ? 'BOSSES' : label === 'ARMORED' ? label : `${label}S`;
  return `${count} ${plural}`;
}

/** Banner for the start of a wave: its name if it has one, and who is in it. */
export function announceWaveStart(
  wave: number,
  groups: WaveGroupCount[],
  title: string | null = null
): WaveAnnouncement {
  const present = tally(groups);
  const elites = present.filter(g => zombieType(g.type).elite);
  const top = (elites.length > 0 ? elites : present.slice(0, 3)).map(named);
  return {
    title: title ?? `WAVE ${wave}`,
    subtitle: top.length > 0 ? top.join(', ') : 'HOLD THE LINE',
    tone: elites.length > 0 ? 'elite' : 'normal',
  };
}

/** Banner text for a cleared wave. */
export function announceWaveClear(wave: number, livesLost: number): WaveAnnouncement {
  return {
    title: `WAVE ${wave} CLEARED`,
    subtitle:
      livesLost <= 0
        ? 'Nobody got through'
        : `${livesLost} survivor${livesLost === 1 ? '' : 's'} lost`,
    tone: 'clear',
  };
}

export interface BannerPose {
  /** 0 = fully slid out (above), 1 = resting position. */
  slide: number;
  alpha: number;
  done: boolean;
}

const SLIDE_IN_SEC = 0.25;
const FADE_OUT_SEC = 0.4;

/** Timeline for the banner: ease-out slide in, hold fully visible, then fade away. */
export function bannerPose(elapsedSec: number, holdSec: number): BannerPose {
  const holdEnd = SLIDE_IN_SEC + holdSec;
  if (elapsedSec >= holdEnd + FADE_OUT_SEC) {
    return { slide: 1, alpha: 0, done: true };
  }
  const t = Math.min(Math.max(elapsedSec / SLIDE_IN_SEC, 0), 1);
  const slide = 1 - (1 - t) ** 3;
  const alpha = elapsedSec < holdEnd ? 1 : 1 - (elapsedSec - holdEnd) / FADE_OUT_SEC;
  return { slide, alpha, done: false };
}

interface WavePreviewRow {
  type: string;
  boss?: BossId;
  label: string;
  count: number;
  elite: boolean;
}

export interface WavePreview {
  title: string;
  rows: WavePreviewRow[];
  /** True when a Boss or Necro Tank is in it. */
  warning: boolean;
}

const PREVIEW_MAX_ROWS = 4;

/** What the bottom bar shows about the next wave. Null when there is no next wave. */
export function previewWave(
  wave: number,
  groups: WaveGroupCount[],
  totalWaves?: number,
  title: string | null = null
): WavePreview | null {
  if (totalWaves !== undefined && wave > totalWaves) {
    return null;
  }
  const rows = tally(groups)
    .slice(0, PREVIEW_MAX_ROWS)
    .map(({ type, count, boss }) => ({
      type,
      count,
      label: boss ? BOSSES[boss].short : zombieType(type).label,
      elite: zombieType(type).elite ?? false,
      ...(boss ? { boss } : {}),
    }));
  const lead = totalWaves !== undefined && wave === totalWaves ? 'LAST WAVE' : `WAVE ${wave}`;
  return {
    title: title ? `${lead}: ${title}` : lead,
    rows,
    warning: rows.some(row => row.elite),
  };
}
