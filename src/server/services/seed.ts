import "server-only";
import { eq } from "drizzle-orm";
import { getDb } from "@/server/db";
import { category, currency } from "@/server/db/schema";
import { DEFAULT_CATEGORIES, DEFAULT_CURRENCIES } from "@/server/seed/data";

export async function seedCurrencies() {
  await getDb()
    .insert(currency)
    .values([...DEFAULT_CURRENCIES])
    .onConflictDoNothing();
}

/** Inserts the starter tree only if the user has no categories yet. */
export async function seedCategories(userId: string) {
  const db = getDb();
  const existing = await db
    .select({ id: category.id })
    .from(category)
    .where(eq(category.userId, userId))
    .limit(1);
  if (existing.length) return false;

  for (const c of DEFAULT_CATEGORIES) {
    const [parent] = await db
      .insert(category)
      .values({ userId, nameEn: c.en, nameEs: c.es, kind: c.kind })
      .returning({ id: category.id });
    if (c.children?.length) {
      await db.insert(category).values(
        c.children.map((ch) => ({
          userId,
          nameEn: ch.en,
          nameEs: ch.es,
          kind: c.kind,
          parentId: parent.id,
        })),
      );
    }
  }
  return true;
}
