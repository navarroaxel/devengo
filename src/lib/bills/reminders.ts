/**
 * Decides which reminder thresholds to fire for one occurrence.
 *
 * A threshold `d` fires once the due date is `d` or fewer days away, so a
 * missed cron day doesn't lose a reminder. If several are pending at once
 * (cron was down) they're sent as one message and all logged.
 */
export function pendingThresholds(
  daysUntil: number,
  thresholds: number[],
  alreadySent: number[],
): number[] {
  if (daysUntil < 0) return []; // overdue bills are shown in the app, not re-sent
  return thresholds.filter((d) => daysUntil <= d && !alreadySent.includes(d));
}
