const LOCAL_HOSTS = new Set([
  "localhost",
  "127.0.0.1",
  "[::1]",
  "host.docker.internal",
]);

/**
 * The e2e suite creates and deletes users directly in the database it is
 * pointed at, so it must never run against a remote one (production is on
 * Neon). The URL is parsed and its host checked: matching text anywhere in the
 * string would accept `postgres://u@remote/db?application_name=@localhost/`.
 * Parameters that can override the host are refused too.
 */
export function assertLocalDatabase(url: string): string {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error("e2e refuses to run: DATABASE_URL is not a valid URL.");
  }
  const overrides = ["host", "hostaddr", "service"].filter((p) =>
    parsed.searchParams.has(p),
  );
  if (!LOCAL_HOSTS.has(parsed.hostname) || overrides.length > 0) {
    throw new Error(
      "e2e refuses to run: DATABASE_URL is not a local database.",
    );
  }
  return url;
}
