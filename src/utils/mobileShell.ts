/**
 * Page-level helpers for phones and tablets: the full screen button and the
 * "play upright anyway" choice on the turn-your-phone screen. Desktop sees neither.
 */

/** Pixel density for the renderer: the device's own on touch screens, 1 elsewhere. */
export function touchScreenResolution(
  dpr: number = globalThis.devicePixelRatio ?? 1,
  coarse: boolean = globalThis.matchMedia?.('(pointer: coarse)').matches ?? false
): number {
  if (!coarse || !Number.isFinite(dpr) || dpr <= 1) {
    return 1;
  }
  return Math.min(dpr, 2);
}

type FullscreenDoc = Document & {
  webkitFullscreenEnabled?: boolean;
  webkitFullscreenElement?: Element | null;
};
type FullscreenEl = HTMLElement & { webkitRequestFullscreen?: () => Promise<void> | void };

/** True when this browser lets a page go full screen (most Android browsers; not iPhone Safari). */
export function canGoFullscreen(doc: FullscreenDoc): boolean {
  return Boolean(doc.fullscreenEnabled || doc.webkitFullscreenEnabled);
}

function isFullscreen(doc: FullscreenDoc): boolean {
  return Boolean(doc.fullscreenElement || doc.webkitFullscreenElement);
}

async function enterFullscreen(): Promise<void> {
  const el = document.documentElement as FullscreenEl;
  try {
    if (el.requestFullscreen) {
      await el.requestFullscreen({ navigationUI: 'hide' });
    } else {
      await el.webkitRequestFullscreen?.();
    }
    // Keep it sideways where the browser allows it (Android Chrome in full screen)
    const orientation = screen.orientation as ScreenOrientation & {
      lock?: (o: string) => Promise<void>;
    };
    await orientation?.lock?.('landscape').catch(() => undefined);
  } catch {
    // Refused (no gesture, or blocked); the button stays for another try
  }
}

export function setupMobileShell(): void {
  const doc = document as FullscreenDoc;
  const touch = window.matchMedia?.('(pointer: coarse)').matches ?? false;

  document.getElementById('rotate-dismiss')?.addEventListener('click', () => {
    document.body.classList.add('rotate-dismissed');
  });

  const button = document.getElementById('fullscreen-button');
  if (!button || !touch || !canGoFullscreen(doc)) {
    return;
  }
  const sync = (): void => {
    button.hidden = isFullscreen(doc);
  };
  button.addEventListener('click', () => {
    enterFullscreen().catch(() => undefined);
  });
  document.addEventListener('fullscreenchange', sync);
  document.addEventListener('webkitfullscreenchange', sync);
  sync();
}
