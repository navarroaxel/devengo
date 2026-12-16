/** Escapes LIKE wildcards so user input is matched literally. */
export const escapeLike = (q: string) => q.replace(/[\\%_]/g, "\\$&");

/** Lowercase and strip accents so "Débito" matches "debito". */
export const normalize = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

/** Every whitespace-separated word of the query must appear in the label. */
export function matchesQuery(label: string, query: string): boolean {
  const words = normalize(query).split(/\s+/).filter(Boolean);
  const hay = normalize(label);
  return words.every((w) => hay.includes(w));
}

export const MIN_SEARCH_LENGTH = 2;

/**
 * Transactions list scoped to one result: that day, narrowed to its
 * description. Distinct per result, so picking a row lands on that row.
 */
export function transactionHref(date: string, description: string): string {
  const p = new URLSearchParams({ from: date, to: date });
  if (description) p.set("q", description);
  return `/transactions?${p}`;
}

/** Splits a list into runs of equal `group`, keeping the order. */
export function groupRuns<T extends { group: string }>(
  items: T[],
): { group: string; items: T[] }[] {
  const runs: { group: string; items: T[] }[] = [];
  for (const item of items) {
    const last = runs[runs.length - 1];
    if (last && last.group === item.group) last.items.push(item);
    else runs.push({ group: item.group, items: [item] });
  }
  return runs;
}
