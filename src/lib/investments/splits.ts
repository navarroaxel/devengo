export interface Split {
  /** First date quoted at the new, post-split price (yyyy-MM-dd). */
  date: string;
  /** New units per old unit: 3 for a 3-for-1 split. */
  ratio: number;
}

/** Parses `metadata.splits`, ignoring anything malformed. */
export function readSplits(metadata: unknown): Split[] {
  const raw = (metadata as { splits?: unknown } | null)?.splits;
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (s): s is Split =>
      !!s &&
      typeof s.date === "string" &&
      /^\d{4}-\d{2}-\d{2}$/.test(s.date) &&
      typeof s.ratio === "number" &&
      s.ratio > 0,
  );
}

/**
 * Providers like data912 return unadjusted history, so a split shows up as a
 * price cliff. Dividing every close before the split by its ratio puts the
 * whole series in today's units, matching quantities entered post-split.
 */
export function adjustForSplits<T extends { date: string; close: string }>(
  quotes: T[],
  splits: Split[],
): T[] {
  if (!splits.length) return quotes;
  return quotes.map((q) => {
    const factor = splits
      .filter((s) => q.date < s.date)
      .reduce((f, s) => f * s.ratio, 1);
    return factor === 1 ? q : { ...q, close: String(Number(q.close) / factor) };
  });
}
