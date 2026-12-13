/**
 * When a tower's last shot counts as fired, given the shot it just took.
 *
 * Towers only fire during updates. Restarting the rhythm at "now" rounded every gap up to the
 * next update, so at 4x speed or on a slow device (long updates) fast towers lost much of their
 * fire rate: an 8.5/s machine gun fired about 2.5/s with 400 ms updates. Keeping the rhythm fixes
 * that; the backlog is capped at one update so an idle tower that finds a target doesn't fire a
 * burst for the time it spent idle.
 */
export function nextLastShotTime(
  lastShotTime: number,
  intervalMs: number,
  clockMs: number,
  stepMs: number
): number {
  return Math.max(lastShotTime + intervalMs, clockMs - stepMs);
}
