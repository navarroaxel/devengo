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
