import "./load-env";

// Rebuilds net worth history for every user. Usage: npm run networth:backfill
async function main() {
  const { businessToday } = await import("../src/lib/dates");
  const { rebuildSnapshots } = await import("../src/server/services/networth");
  const { getDb } = await import("../src/server/db");
  const { user } = await import("../src/server/db/schema");
  const today = businessToday();
  for (const u of await getDb().select({ id: user.id }).from(user)) {
    console.log(u.id, await rebuildSnapshots(u.id, today));
  }
  process.exit(0);
}
main();
