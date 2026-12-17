/** Last day of the month of `date` (YYYY-MM-DD). */
const endOfMonth = (date: string) => {
  const [y, m] = date.split("-").map(Number);
  const d = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${date.slice(0, 7)}-${String(d).padStart(2, "0")}`;
};

/**
 * Month-end dates from the month of `first` up to the last one before
 * `today`, then `today` itself: the points of the return chart. Today closes
 * the series so it matches the table, even when the month is half over.
 */
export function chartDates(first: string, today: string): string[] {
  const out: string[] = [];
  let d = endOfMonth(first);
  while (d < today) {
    out.push(d);
    const [y, m] = d.split("-").map(Number);
    d = endOfMonth(new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10));
  }
  out.push(today);
  return out;
}

/** Latest row dated on or before `date`; rows come sorted by date. */
export function lastOnOrBefore<T extends { date: string }>(
  rows: readonly T[],
  date: string,
): T | null {
  let lo = 0;
  let hi = rows.length - 1;
  let found: T | null = null;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (rows[mid].date <= date) {
      found = rows[mid];
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return found;
}
