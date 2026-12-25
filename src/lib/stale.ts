/** How old the dashboard's data may get before coming back to it refreshes it. */
export const STALE_AFTER_MS = 5 * 60_000;

/** Whether data rendered at `renderedAt` is old enough to fetch again at `now`. */
export const isStale = (
  renderedAt: number,
  now: number,
  after = STALE_AFTER_MS,
): boolean => now - renderedAt >= after;
