import "server-only";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/server/db";
import { category } from "@/server/db/schema";

type CategoryValues = Omit<
  typeof category.$inferInsert,
  "id" | "userId" | "createdAt" | "updatedAt"
>;

/** Creates the category, or updates it when `id` is given (scoped to the user). */
export async function saveCategoryRow(
  userId: string,
  id: string | null,
  values: CategoryValues,
) {
  const db = getDb();
  if (id) {
    await db
      .update(category)
      .set({ ...values, updatedAt: new Date() })
      .where(and(eq(category.id, id), eq(category.userId, userId)));
  } else {
    await db.insert(category).values({ ...values, userId });
  }
}

export const deleteCategoryRow = (userId: string, id: string) =>
  getDb()
    .delete(category)
    .where(and(eq(category.id, id), eq(category.userId, userId)));
