import "./load-env";
import { eq } from "drizzle-orm";

// Dynamic imports so env is loaded before the DB module is evaluated.
async function main() {
  const { getDb } = await import("../src/server/db");
  const { user } = await import("../src/server/db/schema");
  const { seedCategories, seedCurrencies } =
    await import("../src/server/services/seed");

  await seedCurrencies();
  console.log("currencies seeded");

  const email = process.env.ALLOWED_EMAIL;
  const [u] = email
    ? await getDb().select().from(user).where(eq(user.email, email))
    : [];
  if (!u) {
    console.log("No user yet: log in once, then re-run to seed categories.");
    return;
  }
  console.log(
    (await seedCategories(u.id)) ? "categories seeded" : "categories exist",
  );
}

main();
