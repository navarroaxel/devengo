import { eq } from "drizzle-orm";
import { getDb } from "@/server/db";
import { user } from "@/server/db/schema";

/** The user's goal share (0-100) of assets in variable income, if set. */
export async function getVariableIncomeTarget(
  userId: string,
): Promise<number | null> {
  const [row] = await getDb()
    .select({ target: user.variableIncomeTarget })
    .from(user)
    .where(eq(user.id, userId));
  return row?.target == null ? null : Number(row.target);
}
