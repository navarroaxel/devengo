export type Age = { value: number; unit: "minute" | "hour" | "day" };

/**
 * How long ago something was, in the coarsest whole unit: minutes under an
 * hour, hours under a day, then days. Null under a minute (the caller says
 * "just now"), and for a browser clock that is behind the server's.
 */
export function age(ms: number): Age | null {
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 1) return null;
  if (minutes < 60) return { value: minutes, unit: "minute" };
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return { value: hours, unit: "hour" };
  return { value: Math.floor(hours / 24), unit: "day" };
}
