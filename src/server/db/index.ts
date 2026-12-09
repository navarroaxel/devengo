import { neon } from "@neondatabase/serverless";
import { drizzle as drizzleNeon } from "drizzle-orm/neon-http";
import { drizzle as drizzlePg } from "drizzle-orm/node-postgres";
import * as schema from "./schema";

// Lazy so importing this module never fails at build time without a DB.
let _db: ReturnType<typeof create> | undefined;

function create() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  // Neon's HTTP driver only talks to Neon; use plain pg for a local Postgres.
  const isLocal = /@(localhost|127\.0\.0\.1|host\.docker\.internal)[:/]/.test(
    url,
  );
  if (!isLocal) return drizzleNeon(neon(url), { schema });
  // Same query API; cast keeps one concrete type for callers.
  return drizzlePg(url, { schema }) as unknown as ReturnType<
    typeof drizzleNeon<typeof schema>
  >;
}

export function getDb() {
  return (_db ??= create());
}
