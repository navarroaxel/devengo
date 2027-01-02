const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * A UUID from the URL, or undefined: anything else must not reach Postgres.
 * Lower case, as the database returns ids, so it can be compared as text.
 */
export const uuidParam = (v: string | undefined): string | undefined =>
  v !== undefined && UUID.test(v) ? v.toLowerCase() : undefined;

/** A real calendar day (YYYY-MM-DD) from the URL, or undefined. */
export function dateParam(v: string | undefined): string | undefined {
  const m = v?.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return undefined;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d));
  // Feb 30 rolls over to March: a real day survives the round trip.
  return date.getUTCFullYear() === y &&
    date.getUTCMonth() === mo - 1 &&
    date.getUTCDate() === d
    ? v
    : undefined;
}
