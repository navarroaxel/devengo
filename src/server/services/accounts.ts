import "server-only";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/server/db";
import { financeAccount } from "@/server/db/schema";

type AccountValues = Omit<
  typeof financeAccount.$inferInsert,
  "id" | "userId" | "createdAt" | "updatedAt"
>;

/** Creates the account, or updates it when `id` is given (scoped to the user). */
export async function saveAccountRow(
  userId: string,
  id: string | null,
  values: AccountValues,
) {
  const db = getDb();
  if (id) {
    await db
      .update(financeAccount)
      .set({ ...values, updatedAt: new Date() })
      .where(and(eq(financeAccount.id, id), eq(financeAccount.userId, userId)));
  } else {
    await db.insert(financeAccount).values({ ...values, userId });
  }
}

export const deleteAccountRow = (userId: string, id: string) =>
  getDb()
    .delete(financeAccount)
    .where(and(eq(financeAccount.id, id), eq(financeAccount.userId, userId)));
